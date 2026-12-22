// @sys sim/green [material]: founding the village (VB-058; Kim, 30 Oct and 2 Dec): its green laid out and cleared, and its well, a well as a
import type { Goal } from './methods.ts';
import type {
  State,
  Agent,
  Village,
  VillagePlan,
  ProjectPlan,
  Job,
  PlanStep,
  OwnerRef,
  Party,
  Command,
} from '../types.ts';
import type { Cal } from './rules.ts';
import { B } from '../world/biomes.ts';
import { FRESH, NO_WELL, band, bandMid, wellHours, wellStone } from '../world/water.ts';
import { kindAt } from '../world/landmarks.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import { BUILD } from './rules.ts';
import * as M_sim_methods from './methods.ts';
import { emit, on } from './events.ts';
import { bfs } from './hex.ts';
import { walkable } from './walking.ts';
import { wellDug } from './water.ts';
import { setOwner } from './ownership.ts';
import { log } from './records.ts';
import * as Projects from './projects.ts';
import { freeFor, reckonWood } from './territory.ts';
import * as Stores from './stores.ts';
import * as Records from './facilityrecords.ts';
import * as VB from '../vb.ts';
import { WELL_KEEP } from './wells.ts';
import type { Post } from './kinds.ts';
import { setStones } from './ground.ts';
import { kind, jobs, sharedRule } from './tasks.ts';
import * as Land from './land.ts';
import { register, issue } from './commands.ts';
import { declareRoutine } from './routinekinds.ts';
import { agentWhy } from './questions.ts';
import { makeProject } from './projectplans.ts';
// The data of the events this module emits (sim/events), declared beside their emits (a field's type is the subscribers' contract).
declare module './events.ts' {
  interface EventData {
    centreMoved: { v: Village }; // a village's centre moved (sim/green): its way out is chosen again (sim/grazing)
  }
}
// The village fields this module owns, declared beside their code (the shared record is src/types.ts's Village; TypeScript merges them).
declare module '../types.ts' {
  interface Village {
    center: number;
  }
}
// household's (sim/wells), dug on the green at its alderman's order. A village of two or more occupied farms and no green may choose to
// found the village as a routine at its meeting (VB-257), or its alderman lays the green out by his own call; its review then makes it
// a project plan of the village (VB-123): the green's tile chosen and taken, the green cleared; then the village has its green, its
// centre on it. At his next review the alderman orders its well there (verb digWell, sim/routines): the stone carried to it from the
// households' heaps, the well dug and lined in its depth's hours (world/water's one rule, VB-1584), the sweep raised; once dug it is a
// facility of the village (villagewell), kept, silted up and rebuilt as a household's well. The green lies where the villagers reckon the
// water shallowest; a green whose ground has no well has none

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/green', {
  green: { group: 'land' }, // the village's green and its well begun and done (VB-058)
});

// @state village.center: described with st.villages[] (sim/scenarios); written here
// @state the green's project plan (st.plans.projects.village; sim/projects): {what: 'green', started (game hours), steps: [{kind 'green',
//   place, hours}]}, at most one a village. Its tile is the village's (st.owner) and in use (st.used) from the plan's making; v.center
//   and v.green change when it is cleared (sim/layout and sim/byhand set them at seeding); v.center also when a lone farm's house moves
//   (VB-1667).
// @state the well's project plan (st.plans.projects.village): {what: 'villagewell', started, steps: [{kind 'well', place, hours, stone
//   (the loads its lining takes: both by the depth of the tile, VB-1584), brought (loads of stone carried to the green)}, {kind 'sweep',
//   place, hours}]} (a rebuilding: the well's step alone, at WELL_KEEP.rebuild of the hours), at most one a village, on its green; v.well
//   is set when it stands.
// A lone farm's village follows its house (VB-1667): in a village of one farm and no green, its centre is that farm's house (sim/layout
// seeds it so); when the house moves (sim/camp's placing), the centre moves with it, the old tile free to graze and farm again, the
// village's wood reckoned again from the new centre, and its next meeting claims outland round it (sim/territory claimOutland).
on('houseMoved', 'sim/green', (st: State, { f, from }) => {
  const v = st.villages[f.village];
  if (v.green || v.farmsteads.length !== 1 || v.center !== from) return;
  v.center = f.house;
  emit(st, 'centreMoved', { v });
  reckonWood(st, v);
  st.visualDirty = true;
});
const STONES_PER_LOAD = 25; // as clearing and picking load them (sim/fields, sim/building)
const VILLAGE = (v: Village): Party => ({ type: 'village', id: v.id });
// The village's green under way, or null.
function greenOf(st: State, v: Village) {
  for (const p of Projects.projectsOf(st, 'village', v.id)) if (p.what === 'green') return p;
  return null;
}
// The village's well under way (dug, or rebuilt), or null.
function wellPlanOf(st: State, v: Village) {
  for (const p of Projects.projectsOf(st, 'village', v.id)) if (p.what === 'villagewell') return p;
  return null;
}
// The occupied farms' houses of the village.
function houses(st: State, v: Village) {
  const out = [];
  for (const id of v.farmsteads) if (st.farmsteads[id].household !== null) out.push(st.farmsteads[id].house);
  return out;
}
// Whether the village has the work: no green yet, and two or more occupied farms or the green under way (the routine's `available`).
const wanted = (st: State, v: Village) => !v.green && (!!greenOf(st, v) || houses(st, v).length >= 2);
// Ground a green may lie on: open meadow or heath, not water or a river's course, no natural landmark, not in use (a house, field, meadow, plot), not in the
// village's wood, and land the village may take in (its outland, or wilderness nobody claims; sim/territory).
const OPEN = new Set([B.MEADOW, B.HEATH]);
const open = (st: State, v: Village, t: number, wood: Set<number>) => {
  const w = st.w;
  return (
    OPEN.has(w.biome[t]) &&
    !w.water[t] &&
    !w.river[t] &&
    !kindAt(w, t) &&
    !w.dev[t] &&
    !st.used.has(t) &&
    !wood.has(t) &&
    t !== v.center &&
    freeFor(st, t, v.id)
  );
};
// The green's tile: of the open tiles within BUILD.greenReach walking steps of an occupied farm's house, none beside a field, the one
// where the water is shallowest as the villagers reckon it, by the ground's band (world/water: the estimate, never the metres;
// VB-1584); within a band the nearest to the houses' mean position (so it lies between them), the lowest id between equals; -1 for
// none, or fewer than two farms. With `at` (a tile, Kim 2 Dec: the alderman names it): `at` where it may lie, else -1.
function greenSite(st: State, v: Village, at = -1) {
  const w = st.w,
    hs = houses(st, v);
  if (hs.length < 2) return -1;
  let mx = 0,
    my = 0;
  for (const h of hs) {
    mx += w.hx[h] / hs.length;
    my += w.hy[h] / hs.length;
  }
  const wood = new Set(v.wood);
  // tiles beside a field of any farm: a field is next to no green (VB-109)
  const byField = new Set();
  for (const f of st.farmsteads)
    for (const fd of f.fields) for (let k = 0; k < 6; k++) byField.add(w.nb[fd.tile * 6 + k]);
  let best = -1,
    bk = Infinity,
    bd = Infinity;
  for (const h of hs)
    for (const t of bfs(w, h, BUILD.greenReach, walkable(w)).dist.keys()) {
      if (byField.has(t) || !open(st, v, t, wood)) continue;
      if (at >= 0) {
        if (t === at) return at;
        continue;
      }
      const k = band(w.waterDepth[t]),
        d = (w.hx[t] - mx) ** 2 + (w.hy[t] - my) ** 2;
      if (k < bk || (k === bk && (d < bd || (d === bd && t < best)))) {
        best = t;
        bk = k;
        bd = d;
      }
    }
  return at >= 0 ? -1 : best;
}
// The green's project plan for the village, as sim/plans makes it (makeProject), or null: none while the village has no such work, has
// one under way, or finds no tile. The clearing alone: its well is the village's next project (wellProject, Kim, 2 Dec).
function greenProject(st: State, v: Village, at = -1) {
  if (v.green || greenOf(st, v) || houses(st, v).length < 2) return null;
  const t = greenSite(st, v, at);
  if (t < 0) return null;
  return { what: 'green', started: st.t, steps: [{ kind: 'green', place: t, hours: BUILD.greenHours }] };
}
// ---- the village's well (Kim, 2 Dec): a well as a household's (sim/wells), dug on the green by the village through its alderman, who
// orders it at his first review after the green is cleared; its hours and stone by the depth (world/water's one rule); a facility of
// the village once dug (villagewell): silting as its condition wears (sim/wells siltOf: its water drawn the slower) and maintained as
// its upkeep (sim/facilities villageUpkeep, the alderman's), silted up at the end of its structure and rebuilt at WELL_KEEP.rebuild of
// the hours with its own lining's stone. The village has no heap: its households carry the first lining's stone to the green. The
// first digging ends with the sweep ----
// The village's well, dug once (standing, or silted up), or null (the page's wellCare asks it too, sim/routines).
function dugOnce(st: State, v: Village) {
  const fac = v.well === null ? null : Records.at(st, v.well);
  return fac && fac.kind === 'villagewell' ? fac : null;
}
// The village's well project, as sim/plans makes it, or null: none before its green, where its ground has no well, while one stands
// or is under way. On the green's tile (laid out where the water was reckoned shallowest), or where its silted-up well is.
function wellProject(st: State, v: Village) {
  if (!v.green || wellPlanOf(st, v) || greenOf(st, v)) return null;
  const t = v.well ?? v.center,
    depth = st.w.waterDepth[t];
  if (!(depth < NO_WELL) || (v.well !== null && st.w.fresh[t] === FRESH.WELL)) return null;
  const again = !!dugOnce(st, v),
    steps: PlanStep[] = [
      {
        kind: 'well',
        place: t,
        hours: wellHours(depth) * (again ? WELL_KEEP.rebuild : 1),
        stone: again ? 0 : wellStone(depth), // rebuilt with its own lining's stone (Kim, 14 Dec)
        brought: 0,
      },
    ];
  if (!again) steps.push({ kind: 'sweep', place: t, hours: BUILD.sweepHours });
  return { what: 'villagewell', started: st.t, steps };
}
// The well's plan made (the alderman's order, digWell): told on the village's log.
function wellBegun(st: State, v: Village, plan: ProjectPlan) {
  const again = plan.steps.length === 1;
  log(st, `${v.name} sets out to ${again ? 'rebuild its silted-up well' : 'dig a well on its green'}.`, {
    kind: 'green',
    village: v.id,
  });
}
// The well on tile t stands from now: the village's well, a source on the map (its farms find their sources again), and a facility
// of the village, whole.
function wellStands(st: State, v: Village, t: number, again: boolean) {
  v.well = t;
  wellDug(st, t, v); // a source on the map: the village's farms find their sources again (VB-1582)
  Records.standsWhole(st, 'villagewell', t, VILLAGE(v));
  st.visualDirty = true;
  log(
    st,
    again
      ? `${v.name} has rebuilt its well: the farms draw their water at it again.`
      : `The well sweep is raised on the green of ${v.name}: the farms draw their water at one well.`,
    { kind: 'green', village: v.id },
  );
}
// The village's well kept as a household's (sim/facilityrecords): silted up at the end of its structure, no source until rebuilt.
Records.declareFacility('villagewell', {
  name: 'village well',
  stages: [{ hours: bandMid(1), name: 'digging and lining the well' }],
  may: () => 'a village well is dug at the order of its alderman (sim/green)',
  unseen: true,
  fallsAs: 'has silted up; it gives no water until it is rebuilt',
  fell: (st: State, fac) => {
    wellDug(st, fac.tile, Records.villageOf(st, fac), null, false);
    st.visualDirty = true;
  },
});
// The village wells standing at the start (sim/layout sets village.well), each a facility of its village of an age of its own; also an
// older save's.
function seedVillageWells(st: State) {
  for (const v of st.villages)
    if (v.well !== null && st.w.fresh[v.well] === FRESH.WELL && !Records.at(st, v.well))
      Records.make(st, 'villagewell', v.well, VILLAGE(v), st.t);
}
VB.migration(147, seedVillageWells); // an older save's village wells: facilities of their villages (VB-2137 part 5b)
// The loads of stone the well's step takes.
const stoneOf = (s: PlanStep) => s.stone ?? 0;
// A green job's `step` is its plan step: the post's extra sets it over the number Job names (sim/jobs put).
const isStep = (x: unknown): x is PlanStep => typeof x === 'object' && x !== null && 'kind' in x;
function stepOf(j: Job): PlanStep {
  const s: unknown = j.step;
  if (!isStep(s)) throw new Error(`green job ${j.key} has no plan step`);
  return s;
}
// a village holds its green once laid out (sim/land held)
Land.holds('sim/green', (st, ref) => {
  const v = ref.type === 'village' ? st.villages[ref.id] : null;
  return v && v.green ? { green: v.center } : null;
});
// The plan made: its tile is the village's and in use from now, and the village's log tells it.
function laidOut(st: State, v: Village, plan: ProjectPlan) {
  const t = plan.steps[0].place;
  if (t === undefined) throw new Error(`village ${v.id}'s green is laid out with no tile`);
  setOwner(st, t, VILLAGE(v));
  Land.take(st, t);
  st.visualDirty = true;
  log(st, `${v.name} sets out to lay out a green between its farms.`, { kind: 'green', village: v.id });
}
// The open step done: told to the village's plan (sim/plans advances it).
const stepDone = (st: State, v: Village, plan: ProjectPlan) =>
  emit(st, 'stepDone', { type: 'village', id: v.id, plan });
// The green cleared: open ground that the ways cross (sim/paths: no path wears on it; sim/routes walk it as meadow).
function cleared(st: State, j: Job) {
  if (j.village === undefined) throw new Error(`green job ${j.key} has no village`);
  const v = st.villages[j.village],
    plan = greenOf(st, v);
  const step: unknown = j.step;
  if (!plan || plan.steps[plan.open] !== step) return;
  Land.ground(st, j.site, Land.GROUND.green);
  // the green cleared: the village has its green from now, its centre on it; its well is the alderman's next order (wellProject)
  v.center = j.site;
  v.green = true;
  emit(st, 'centreMoved', { v });
  st.visualDirty = true;
  const none = !(st.w.waterDepth[j.site] < NO_WELL);
  log(st, `${v.name} has laid out its green${none ? '; no well can be dug in its ground' : ''}.`, {
    kind: 'green',
    village: v.id,
  });
  stepDone(st, v, plan);
}
// A load of stone laid at the green: the well's, or, once it has all it takes, left lying on the green (stones in the ground, which a
// meadow keeps; never more than a tile holds).
function stoneLaid(st: State, j: Job) {
  const s = stepOf(j);
  if (s.brought !== undefined && s.brought < stoneOf(s)) s.brought++;
  else {
    if (s.place === undefined) throw new Error(`green job ${j.key} has no place to lay stone at`);
    setStones(st.w, s.place, Math.min(255, st.w.stones[s.place] + STONES_PER_LOAD));
    st.biomeDirty.add(s.place);
  }
}
// A load taken off a household's heap for the well, at its house: 1, or 0 when the heap no longer holds one free, or the well has its stone.
const stoneFree = (st: State, j: Job) => {
  const hh = j.from === undefined ? undefined : st.households[j.from],
    s = stepOf(j);
  return (
    !!hh &&
    !hh.dissolved &&
    s.brought !== undefined &&
    s.brought < stoneOf(s) &&
    Stores.heldOf(hh, 'stone') - Stores.reserved(st, hh, 'stone') >= 1
  );
};
function stoneTaken(st: State, j: Job) {
  if (j.from === undefined || !stoneFree(st, j)) return 0;
  Stores.take(st, st.households[j.from], 'stone', 1, 'well');
  return 1;
}
// The well's plan whose open step job j is, or null for a job left over.
function planOfJob(st: State, v: Village, j: Job) {
  const step: unknown = j.step,
    plan = wellPlanOf(st, v);
  return plan && plan.steps[plan.open] === step ? plan : null;
}
// The well dug and lined with its stone; a rebuilding, its plan's last step, and the well stands again.
function dug(st: State, j: Job) {
  if (j.village === undefined) throw new Error(`green job ${j.key} has no village`);
  const v = st.villages[j.village],
    plan = planOfJob(st, v, j);
  if (!plan) return;
  if (plan.open === plan.steps.length - 1) wellStands(st, v, j.site, true);
  stepDone(st, v, plan);
}
// The sweep raised: the village has its well from now (its farms may draw there, sim/water; the map draws the sweep on the green).
function raised(st: State, j: Job) {
  if (j.village === undefined) throw new Error(`green job ${j.key} has no village`);
  const v = st.villages[j.village],
    plan = planOfJob(st, v, j);
  if (!plan) return;
  wellStands(st, v, j.site, false);
  stepDone(st, v, plan);
}
// The households whose heaps hold stone the well may take, most first, then by id.
function heaps(st: State, v: Village) {
  const out: [number, number, number][] = [];
  for (const id of v.farmsteads) {
    const f = st.farmsteads[id],
      hh = f.household === null ? null : st.households[f.household];
    const n = hh ? Stores.heldOf(hh, 'stone') - Stores.reserved(st, hh, 'stone') : 0;
    if (hh && n >= 1) out.push([n, hh.id, f.house]);
  }
  return out.sort((a, b) => b[0] - a[0] || a[1] - b[1]);
}
// Asked at the village's review while its routines hold founding (sim/jobs): the clearing of its green, owned by the village.
function greenWork(st: State, v: Village, at: number, c: Cal, post: Post) {
  const plan = greenOf(st, v);
  if (plan) stepWork(st, v, plan, post);
}
// Asked at every village's review, whatever its routines (the alderman's order, not the meeting's): the open step of its well's plan.
function wellWork(st: State, v: Village, at: number, c: Cal, post: Post) {
  const plan = wellPlanOf(st, v);
  if (plan) stepWork(st, v, plan, post);
}
// The open step of plan, the village's, posted; while the well lacks stone, a trip to carry a load to the green from each of the two
// fullest heaps (one when one load is lacking), in place of the digging. Nothing while no heap holds stone: the well waits for it.
function stepWork(st: State, v: Village, plan: ProjectPlan, post: Post) {
  const s = plan.steps[plan.open],
    own = VILLAGE(v);
  if (s.kind === 'well' && s.brought !== undefined && s.brought < stoneOf(s)) {
    const from = heaps(st, v),
      n = Math.min(2, stoneOf(s) - s.brought, from.length);
    for (let k = 0; k < n; k++)
      post(
        `wellstone:v${v.id}${k ? 'b' : ''}`,
        from[k][2],
        { village: v.id, step: s, from: from[k][1], dest: s.place },
        'wellstone',
        own,
      );
    return;
  }
  if (s.place === undefined) throw new Error(`green ${v.name}'s ${s.kind} has no place`);
  post(`${s.kind}:v${v.id}`, s.place, { village: v.id, step: s, hours: s.hours }, s.kind, own);
}
// Where the pawn stands at the green's work: round the tile's middle, the well a little below it (where the page draws the sweep).
const spot = (dy: number) => (st: State, a: Agent, j: Job) => [
  st.w.hx[j.site] + a.ox * 0.5,
  st.w.hy[j.site] + dy + a.oy * 0.3,
];
// The job kinds (sim/kinds takes them in), a village duty (ROLES' `duty`, sim/roles).
const KINDS = {
  green: kind({
    words: {
      verb: 'Clearing the village green',
      go: 'Going to clear the green',
      name: 'Clear the green',
      label: 'Green',
    },
    where: {
      at: ['green'],
      needs: [],
      gives: ['green'],
      anim: 'hoe',
      spot: spot(0),
    },
    work: {
      hours: BUILD.greenHours,
      hands: 3,
      type: 'duty',
    },
    find: {
      available: greenWork,
    },
    ends: {
      done: cleared,
    },
  }),
  wellstone: kind({
    words: {
      verb: 'Loading stone for the well',
      go: 'Going for stone for the well',
      name: 'Carry stone to the well',
      label: 'Stone',
    },
    where: {
      at: ['green'],
      needs: ['stone'],
      gives: [],
      anim: 'gather',
    },
    work: {
      hours: 0.25,
      hands: 1,
      type: 'duty',
    },
    find: {
      available: wellWork,
    },
  }),
  well: kind({
    words: {
      verb: 'Digging and lining the well',
      go: 'Going to dig the well',
      name: 'Dig the well',
      label: 'Well',
    },
    where: {
      at: ['green'],
      needs: ['stone'],
      gives: ['well'],
      anim: 'hoe',
      spot: spot(10),
    },
    work: {
      hours: bandMid(1), // a job's are its step's, by the depth
      hands: 2,
      type: 'duty',
    },
    find: {
      available: wellWork,
    },
    ends: {
      done: dug,
    },
  }),
  sweep: kind({
    words: {
      verb: 'Raising the well sweep',
      go: 'Going to raise the well sweep',
      name: 'Raise the well sweep',
      label: 'Sweep',
    },
    where: {
      at: ['green'],
      needs: [],
      gives: ['well'],
      anim: 'mallet',
      spot: spot(10),
    },
    work: {
      hours: BUILD.sweepHours,
      hands: 3,
      type: 'duty',
      craft: 'building', // VB-360
    },
    find: {
      available: wellWork,
    },
    ends: {
      done: raised,
    },
  }),
};
// The stone for the well as a goal (VB-1812; design.md section 7, The task as a plan): a load taken off the household's heap at its
// house, carried to the well (`j.dest`) and laid there; one that falls lies as the village's pile, which the stray method fetches.
M_sim_methods.carry(KINDS.wellstone, 'wellstone', {
  look: 'basket',
  words: 'Carrying stone to the well',
  deliver: (st: State, j: Job) => stoneLaid(st, j),
  name: 'to the well',
  op: 'take',
  source: true,
  why: 'no stone free on the heap',
  to: 'well',
  run: (st: State, j: Job, g, at: number, a: Agent) => {
    a.load = stoneTaken(st, j);
  },
  met: (st: State, g: Goal) => (g.job.made || 0) > 0,
});
Object.assign(KINDS.wellstone, {
  places: { well: (st: State, g: Goal) => g.job.dest },
  can: { source: (st: State, g: Goal) => stoneFree(st, g.job) },
});
jobs('sim/green', KINDS, { green: [400, ['village', 20]], wellstone: 410, well: 420, sweep: 430 });
// ---- founding the village: the routine its meeting may choose (declared to sim/routines), and the well the alderman orders ----
// found the village (Kim, 2 Dec: the meeting chooses to found the village, not "the green and well"): its green laid out and cleared
// (VB-058), while the village has two or more occupied farms and no green, or its green is under way; weighed by the farms that would
// gather there. The alderman may lay it out though the meeting has not chosen it (`ownCall`: the routine then joins the village's).
// `review`: the village's review, its alderman acting: he lays out its green where a tile is found while its routines hold founding,
// and, the green cleared, orders its well dug (or its silted-up well rebuilt) by the verb digWell, no routine asked.
declareRoutine('found', 20, {
  label: 'Found the village',
  kinds: Object.freeze(['green']),
  available: (st: State, v: Village) => wanted(st, v),
  need: (st: State, v: Village) => houses(st, v).length,
  ownCall: (st: State, v: Village) => wanted(st, v),
  layout: {
    name: 'green',
    project: (st: State, v: Village, at = -1) => greenProject(st, v, at),
    made: (st: State, v: Village, plan: ProjectPlan) => laidOut(st, v, plan),
  },
  review: (st: State, chosen: boolean, plan: VillagePlan, v: Village, a: number | null) => {
    if (a === null) return;
    if (chosen && greenProject(st, v))
      issue(st, { actor: a, verb: 'layOut', target: v.id, args: { what: 'found' }, source: 'pawn' });
    if (wellProject(st, v)) issue(st, { actor: a, verb: 'digWell', target: v.id, args: {}, source: 'pawn' });
  },
});
// The arguments of this module's verbs (sim/commands), declared beside their handlers: rows of src/types.ts's VerbArgs.
declare module '../types.ts' {
  interface VerbArgs {
    digWell: Record<string, never>;
  }
}
// digWell(village) (Kim, 2 Dec): the alderman orders the village's well dug on its green once the green is cleared, or its silted well
// rebuilt (wellProject): the village's own project, as a household's well is its head's; no meeting's routine asked.
register('digWell', {
  name: 'Dig the well',
  does: "The alderman orders the village's well dug or rebuilt.",
  check: (st, c) =>
    agentWhy(st, c.target, c.actor) ||
    (wellProject(st, st.villages[c.target]) ? null : `village ${c.target} has no well to dig`),
  run: (st, c) => {
    const v = st.villages[c.target],
      spec = wellProject(st, v);
    if (!spec) throw new Error(`digWell: ${v.name} has no well to dig`);
    const made = makeProject(st, 'village', v.id, spec);
    if (made) wellBegun(st, v, made);
  },
});
sharedRule('sim/green', 'village', 70, wellWork);
export {
  KINDS,
  greenWork,
  wellWork,
  greenOf,
  greenSite,
  greenProject,
  houses,
  wellProject,
  dugOnce as wellOf,
  seedVillageWells,
};

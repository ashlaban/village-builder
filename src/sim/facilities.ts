// @sys sim/facilities [material]: built things on sites (VB-361; target-v2 4.3, Facility, cut to slice 6): a facility's condition, found,
import type { State, Job, Village, Facility, ProjectPlan, Farmstead, OwnerRef } from '../types.ts';
import type { Post } from './kinds.ts';
import type { Cal } from './rules.ts';
import { onTile } from '../world/grid.ts';
import * as VB from '../vb.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import { YEAR } from './rules.ts';
import { emit } from './events.ts';
import { register, issue } from './commands.ts';
import { agentWhy } from './questions.ts';
import { log, atFarm } from './records.ts';
import * as Projects from './projects.ts';
import * as Stores from './stores.ts';
import { wordOf } from './goods.ts';
import * as R from './facilityrecords.ts';
import { makeProject } from './projectplans.ts';
import { trustOf } from './ownership.ts';
import { lastsOf, upkeepArea, structureWorn, belongingOf } from './belongings.ts';
import { jobs, sharedRule } from './tasks.ts';
import { toRef } from './party.ts';
import type { PartyRef } from './party.ts';
// the verb `found`, a facility's stages as the steps of its owner's project plan (the job kind raisestage), and its upkeep offered on the
// owner's planning day (the verb `upkeep`, the job kind mendfacility), and the tile panel's view; the records (st.facilities, the registry
// FACILITY of the kinds each craft's module declares, a farm's outbuildings) are sim/facilityrecords' (VB-1911).
// Design: design.md, Goods, production and animals (The mill and the loom, the kiln and the quarry: Facilities). A facility owns its
// building progress, so a half-built one outlives a dropped plan and is taken up again by founding it anew on its tile. A farm's
// outbuildings (the barn, the byre and the storehouse, VB-1911) are kinds of it too (`farm`), owned by their farm and begun as its
// household's making; houses, wells, fences and the fishing boat stay where they are (a task for each when a slice needs it).
// Cost (docs/cost.md, rule 9): facilities are few (one or two a household that crafts, one mill a village); nothing walks them all: they
// are read by tile and by owner through the index, their condition in closed form, and upkeep is weighed on the owner's planning day
// among its own facilities only.

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/facilities', {
  facilityBuilt: {}, // a facility's last stage raised (VB-361)
  facilityFell: { group: 'land' }, // a farm's outbuilding or a village's mill fallen in at the end of its structure (VB-2137)
});

const { FACILITY, at, ofOwner, make } = R;
// @tunable FACILITIES: a built facility's upkeep (VB-361); its wear and the hours that mend it are its belongings row's (sim/belongings).
// `mend`: below this condition, or its row's own `mend`, its owner is offered its upkeep on its planning day (mendBelow). `held`: below
// this a trustee mends the outbuildings of a farm it holds in trust (Kim, 1 Dec: told of their state, it acts only when it gets really
// bad).
const FACILITIES = { mend: 0.6, held: 0.3 };
const ownerKey = (ref: { type: string; id: number }) => `${ref.type}:${ref.id}`;
const all = (st: State) => st.facilities || [];
// A facility's condition now: as it was at condAt, less its kind's wear for the years since once it stands. Allocates nothing.
function conditionOf(st: State, fac: Facility) {
  if (fac.built === null) return fac.condition ?? 1;
  const F = FACILITY[fac.kind];
  return Math.max(0, (fac.condition ?? 1) - ((F ? (F.wear ?? 0) : 0) * (st.t - (fac.condAt ?? 0))) / YEAR);
}
// fac's structure now (VB-2137 part 2): fac.structure at fac.condAt, worn since at its kind's `lasts` times 1 + STRUCTURE.neglect (1 -
// upkeep), over its upkeep's line (sim/belongings); whole as it stood while it is being raised.
function structureOf(st: State, fac: Facility) {
  if (fac.built === null) return fac.structure ?? 1;
  const hours = Math.max(0, st.t - (fac.condAt ?? 0)),
    area = upkeepArea(fac.condition ?? 1, (FACILITY[fac.kind]?.wear ?? 0) / YEAR, hours);
  return structureWorn(fac.structure ?? 1, hours, area, lastsOf(fac.kind));
}
// The plan building facility fac, or null.
function buildPlan(st: State, fac: Facility) {
  if (!fac.owner) return null; // a farm's outbuilding: none asks (it stands on no tile of the index)
  for (const plan of Projects.projectsOf(st, fac.owner.type, fac.owner.id))
    if (plan.what === 'facility' && plan.facility === fac.id) return plan;
  return null;
}
// The loads of each good the stages from fac's open one on still take (fac null: the whole kind's).
function loadsLeft(F: R.FacilityKind, from: number) {
  const need: Record<string, number> = {};
  for (let i = from; i < F.stages.length; i++) {
    const loads: Record<string, number> = F.stages[i].loads || {};
    for (const g in loads) need[g] = (need[g] || 0) + loads[g];
  }
  return need;
}
// Why `kind` may not be founded on tile `tile` for owner {type, id} now, or null. A household lives and holds a farm of its own (its
// project's steps are posted at its farm); a village is one. The tile has no facility, but a half-built one of the kind and owner whose
// plan was dropped, which is taken up again. The owner's stores hold, free of other plans, the loads its stages still take. The kind's
// own test of the tile.
function foundWhy(st: State, kind: string, tile: number, ref: { type: string; id: number }) {
  const F = Object.hasOwn(FACILITY, kind) ? FACILITY[kind] : null;
  if (!F) return `there is no facility ${kind}`;
  if (F.farm) return `a ${F.name} is begun as its farm's own project`;
  if (!Number.isInteger(tile) || tile < 0 || tile >= st.w.biome.length) return `there is no tile ${tile}`;
  if (!ref || (ref.type !== 'household' && ref.type !== 'village'))
    return 'a facility is owned by a household or a village';
  const o = ref.type === 'household' ? st.households[ref.id] : st.villages[ref.id];
  if (!o || o.dissolved) return `there is no ${ref.type} ${ref.id}`;
  if (
    ref.type === 'household' &&
    (st.households[ref.id].farmstead === null || st.farmsteads[st.households[ref.id].farmstead].household !== o.id)
  )
    return 'the household has no farm of its own';
  const there = at(st, tile);
  let from = 0;
  if (there) {
    const again =
      there.kind === kind && there.built === null && !!there.owner && ownerKey(there.owner) === ownerKey(ref);
    if (!again) return `${FACILITY[there.kind] ? FACILITY[there.kind].name : there.kind} stands on the tile`;
    if (buildPlan(st, there)) return `the ${F.name} is being built`;
    from = there.stage;
  }
  const need = loadsLeft(F, from);
  for (const g in need) {
    const free = Stores.heldOf(o, g) - Stores.reserved(st, o, g);
    if (free + 1e-9 < need[g])
      return `the ${F.name} takes ${need[g]} loads of ${wordOf(g)}, and the stores hold ${Math.floor(free)} free`;
  }
  if (there) return null;
  if (!F.may) throw new Error(`Facility ${kind} needs may (where it may stand)`);
  return F.may(st, tile, ref);
}
// `kind` founded on `tile` for owner {type, id}: the facility (or the half-built one there, taken up again) and its owner's project
// plan of its stages, whose loads are reserved now. The facility, or why not (foundWhy; the plan refused by the stores).
function found(st: State, kind: string, tile: number, ref: PartyRef) {
  const why = foundWhy(st, kind, tile, ref);
  if (why) return why;
  const F = FACILITY[kind];
  const fac = at(st, tile) || make(st, kind, tile, ref);
  const plan = makeProject(st, ref.type, ref.id, {
    what: 'facility',
    facility: fac.id,
    steps: R.stepsOn(st, kind, null, fac).steps,
    ...(F.small ? { small: true } : {}),
  });
  if (!plan) return `the stores no longer hold the loads of the ${F.name}`;
  st.visualDirty = true;
  return fac;
}
// Why the actor may not act for owner ref: a household's head, a village's alderman (a household acts through its head: Kim, 4 Dec 2026, VB-2130).
function actsFor(st: State, actor: number, ref: { type: string; id: number } | null) {
  if (!ref || !Number.isInteger(ref.id)) return 'the owner is not named';
  if (ref.type === 'village')
    return st.villages[ref.id] ? agentWhy(st, ref.id, actor) : `there is no village ${ref.id}`;
  const hh = ref.type === 'household' ? st.households[ref.id] : null;
  if (!hh || hh.dissolved) return `there is no household ${ref.id}`;
  return hh.holder === actor ? null : `pawn ${actor} is not the head of the household: only its head builds for it`;
}
// Who keeps facility fac, as a project's holder: a farm's outbuilding its household on the farm (fixed property is kept by whoever
// lives on the land; its trustee while the farm is held in trust; null on an empty farm), else its owner (buildings own nothing).
function keeper(st: State, fac: Facility): PartyRef | null {
  if (fac.farm === undefined) return fac.owner;
  const f = st.farmsteads[fac.farm];
  if (!f || f.household === null) return null;
  const t = trustOf(st, f.household); // a farm held in trust: its trustee keeps it (VB-2137)
  return { type: 'household', id: t ? t.trustee : f.household };
}
// The arguments of this module's verbs (sim/commands), declared beside their handlers: rows of src/types.ts's VerbArgs.
declare module '../types.ts' {
  interface VerbArgs {
    found: { kind?: any; owner?: any };
    upkeep: Record<string, any>;
  }
}
// found(tile, {kind, owner: {type, id}}): the owner's head (or alderman) founds a facility of `kind` on the tile, its stages the steps
// of the owner's plan.
register('found', {
  name: 'Found',
  does: 'The head or the alderman founds a facility on a tile.',
  check: (st, c) => {
    const a = c.args || {};
    return actsFor(st, c.actor, a.owner) || foundWhy(st, a.kind, c.target, a.owner);
  },
  run: (st, c) => {
    found(st, c.args.kind, c.target, c.args.owner);
  },
});
// ---- upkeep (offered on the owner's planning day) ----
function mending(st: State, fac: Facility) {
  const by = keeper(st, fac);
  return (
    !!by &&
    Projects.projectsOf(st, by.type, by.id).some(
      (plan: ProjectPlan) => plan.what === 'upkeep' && plan.facility === fac.id,
    )
  );
}
// Why facility id may not be mended now, or null: it stands, worn below whole, its kind asks upkeep, none under way.
function upkeepWhy(st: State, id: number) {
  const fac = Number.isInteger(id) ? all(st)[id] : null;
  if (!fac) return `there is no facility ${id}`;
  if (fac.built === null) return 'it is still being built';
  if (!(FACILITY[fac.kind] && (FACILITY[fac.kind].upkeep ?? 0) > 0)) return 'it asks no upkeep';
  if (conditionOf(st, fac) >= 1) return 'it is whole';
  return mending(st, fac) ? 'it is being mended' : null;
}
// upkeep(facility id): its owner's head (or alderman) begins its mending, a small project of one step of the job kind mendfacility, of its
// kind's upkeep hours for the share worn.
register('upkeep', {
  name: 'Mend',
  does: 'The owner begins mending a worn facility.',
  check: (st, c) => {
    const fac = Number.isInteger(c.target) ? all(st)[c.target] : null;
    return (fac ? actsFor(st, c.actor, keeper(st, fac)) : null) || upkeepWhy(st, c.target);
  },
  run: (st, c) => {
    const fac = st.facilities[c.target],
      hours = (FACILITY[fac.kind].upkeep ?? 0) * (1 - conditionOf(st, fac)),
      by = keeper(st, fac);
    if (!by) return; // the check found its household
    makeProject(st, by.type, by.id, {
      what: 'upkeep',
      facility: fac.id,
      small: true,
      steps: [{ kind: 'mendfacility', place: fac.tile, hours }],
    });
  },
});
VB.counter(
  'facilityAsk',
  "An owner's facilities read on its planning day for their upkeep (sim/facilities offerUpkeep, VB-361)",
);
// The condition below which a facility of `kind` is mended: its row's own `mend` (sim/belongings), else FACILITIES.mend.
const mendBelow = (kind: string) => belongingOf(kind)?.mend ?? FACILITIES.mend;
// The owner's planning day: each of its facilities worn below `below` (mendBelow; a trustee's FACILITIES.held) is offered to its
// head, who begins the upkeep through the verb. The owner's few facilities, by the index.
function offerUpkeep(st: State, of: PartyRef | Farmstead, actor: number, below?: number) {
  for (const id of 'house' in of ? R.onFarm(st, of) : ofOwner(st, of)) {
    VB.count.facilityAsk++;
    const fac = st.facilities[id];
    const at = below ?? mendBelow(fac.kind);
    if (fac.built === null || conditionOf(st, fac) >= at || upkeepWhy(st, id)) continue;
    issue(st, { actor, verb: 'upkeep', target: id, args: {}, source: 'pawn' });
  }
}
VB.reviewStage({
  at: 90,
  owner: 'sim/facilities',
  on: ['day'],
  note: "the outbuildings' upkeep",
  run: (st: State, d) => {
    if (d.plan.holder.type !== 'household' || !st.facilities || !st.facilities.length) return;
    const hh = st.households[d.plan.holder.id];
    if (Projects.heldOff(st, hh.id)) return;
    const actor = hh.holder;
    if (actor === null) return; // a household acts through its head (VB-2130); a live one always has one
    offerUpkeep(st, d.plan.holder, actor);
    // its farm's outbuildings, fixed property its household keeps (VB-2137: everything wears, so it is mended; at the end of its
    // structure one falls in, to be built again where it stood)
    if (hh.farmstead === null) return;
    fallen(st, st.farmsteads[hh.farmstead]);
    offerUpkeep(st, st.farmsteads[hh.farmstead], actor);
  },
});
// Farm f's outbuildings at the end of their structure fall in (VB-2137 part 2c): each stands no more, built again from its first stage
// where it stood once its household takes it up (sim/facilityrecords fallIn), as a half-built one. Told on the record.
function fallen(st: State, f: Farmstead) {
  for (const id of R.onFarm(st, f)) {
    const fac = st.facilities[id];
    if (fac.built === null || structureOf(st, fac) > 0) continue;
    R.fallIn(st, fac);
    log(
      st,
      `The ${FACILITY[fac.kind].name} at ${f.name} ${FACILITY[fac.kind].fallsAs ?? 'has fallen in; it is to be built again'}.`,
      {
        kind: 'facilityFell',
        ...atFarm(f),
      },
    );
  }
}
// Village v's facilities at the end of their structure fall in as a farm's do (VB-2137 part 4), to be built again where they stood
// (a mill by the village's round, sim/mill). Told on the record.
function villageFallen(st: State, v: Village) {
  for (const id of ofOwner(st, { type: 'village', id: v.id })) {
    const fac = st.facilities[id];
    if (fac.built === null || structureOf(st, fac) > 0) continue;
    R.fallIn(st, fac);
    log(
      st,
      `The ${FACILITY[fac.kind].name} of ${v.name} ${FACILITY[fac.kind].fallsAs ?? 'has fallen in; it is to be built again'}.`,
      {
        kind: 'facilityFell',
        village: v.id,
      },
    );
  }
}
// A village's review (a stage of it, below), its alderman acting: its facilities fallen in at the end of their structure, and their
// upkeep.
function villageUpkeep(st: State, v: Village, a: number) {
  if (!st.facilities || !st.facilities.length) return;
  villageFallen(st, v);
  offerUpkeep(st, { type: 'village', id: v.id }, a);
}
// Facility fac stands no more and nobody is building it: fallen in, or left half-built.
const fallenIn = (st: State, fac: Facility) => fac.built === null && !buildPlan(st, fac);
// ---- the work: a stage raised, a facility mended ----
// The owner's plan whose open step job j is (sim/projects planAt), a facility's by its kind, or null.
const planOf = (st: State, j: Job) =>
  j.owner ? Projects.planAt(st, j.owner.type, j.owner.id, j.kind, j.site, j.project) : null;
// The job's step is done: effect runs and the owner's plan is told (sim/projectplans takes the stage's loads and opens the next).
function ends(st: State, j: Job, effect: (st: State, fac: Facility, plan: ProjectPlan) => void) {
  const plan = planOf(st, j);
  if (!plan) return;
  if (plan.facility === undefined) throw new Error(`Facility step of plan ${plan.id} names no facility`);
  effect(st, st.facilities[plan.facility], plan);
  emit(st, 'stepDone', { type: plan.holder.type, id: plan.holder.id, plan });
}
// A stage raised: the next opens; after the last the facility stands, whole.
function raised(st: State, fac: Facility, plan: ProjectPlan) {
  const F = FACILITY[fac.kind];
  if (!R.raiseOn(st, plan)) return;
  const hh = fac.owner?.type === 'household' ? st.households[fac.owner.id] : null,
    f = hh && hh.farmstead !== null ? st.farmsteads[hh.farmstead] : null,
    farm = fac.farm !== undefined ? st.farmsteads[fac.farm] : null,
    village = fac.owner?.type === 'village' ? st.villages[fac.owner.id] : null;
  const where = hh
    ? { household: hh.id, ...(f ? { farm: f.id, village: f.village } : {}) }
    : farm // a farm's own raised by its household's plan (the bloomery, VB-364)
      ? { farm: farm.id, village: farm.village, ...(farm.household !== null ? { household: farm.household } : {}) }
      : { village: (fac.owner as PartyRef).id };
  log(st, `${f ? f.name : farm ? farm.name : village ? village.name : undefined} has built a ${F.name}.`, {
    kind: 'facilityBuilt',
    facility: fac.id,
    ...where,
  });
}
const mended = (st: State, fac: Facility) => R.mend(st, fac, structureOf(st, fac));
// The hours worked on the open stage, kept on the facility as the task is reckoned (sim/work): the stage's hours less the step's,
// where it was taken up again half-built, and the job's hours done.
function worked(st: State, j: Job) {
  const plan = planOf(st, j);
  if (!plan || plan.facility === undefined) return;
  const fac = st.facilities[plan.facility],
    s = FACILITY[fac.kind].stages[fac.stage];
  if (j.hours === undefined) throw new Error(`Job ${j.key} has no hours for its raisestage step`);
  if (s) R.workedOn(fac, Math.min(s.hours, s.hours - j.hours + j.done));
}
// A village's facility steps (asked at the village, sim/kinds ASK): the open step of each of its plans that names a facility, owned by
// the village. A household's are posted with its other project steps (sim/projects landProject).
function villageWork(st: State, v: Village, at: number, c: Cal, post: Post) {
  for (const plan of Projects.projectsOf(st, 'village', v.id)) {
    const s = plan.facility !== undefined ? plan.steps[plan.open] : null;
    if (!s) continue;
    const { kind, place, hours } = Projects.workStep(s);
    post(`${kind}:v${v.id}.p${plan.id}`, place, { village: v.id, hours, project: plan.id }, kind, {
      type: 'village',
      id: v.id,
    });
  }
}
const spot = onTile('front');
const kind = (
  verb: string,
  go: string,
  name: string,
  label: string,
  anim: string,
  gives: string[],
  done: (st: State, fac: Facility, plan: ProjectPlan) => void,
  more = {},
) => ({
  at: ['site'],
  needs: [],
  gives,
  verb,
  go,
  name,
  label,
  anim,
  hours: 10,
  hands: Infinity,
  type: 'wood', // as a cart's building, a tar pit's digging and a well's
  project: true,
  spot,
  done: (st: State, j: Job) => ends(st, j, done),
  ...more,
});
// The job kinds (sim/kinds registers them): their hours are each step's.
const KINDS = {
  raisestage: kind(
    'Raising a building',
    'Going to the building site',
    'Raise a building',
    'Building',
    'lift',
    ['facility'],
    raised,
    {
      worked,
    },
  ),
  mendfacility: kind(
    'Mending a building',
    'Going to mend a building',
    'Mend a building',
    'Mending',
    'mallet',
    [],
    mended,
  ),
};
// What the tile panel says of facility fac: its kind's name, its owner's name and its stage.
function view(st: State, fac: Facility) {
  const F = FACILITY[fac.kind],
    o = fac.owner,
    who =
      fac.farm !== undefined
        ? `${st.farmsteads[fac.farm].name} farm`
        : o && o.type === 'village'
          ? `${st.villages[o.id].name} village`
          : o && st.households[o.id].farmstead !== null
            ? `${st.farmsteads[st.households[o.id].farmstead].name} household`
            : 'a household';
  const s = fac.built === null ? F.stages[fac.stage] : null,
    named = s && s.name ? `, ${s.name}` : '';
  const stage = s
    ? `being built: stage ${fac.stage + 1} of ${F.stages.length}${named}, ${Math.round(fac.done)} of ${s.hours} hours`
    : `standing, in ${Math.round(conditionOf(st, fac) * 100)}% condition`;
  return { name: F ? F.name : fac.kind, owner: who, stage };
}
jobs('sim/facilities', KINDS, { raisestage: 990, mendfacility: 1000 });
sharedRule('sim/facilities', 'village', 60, villageWork);
export {
  FACILITIES,
  KINDS,
  conditionOf,
  structureOf,
  fallenIn,
  foundWhy,
  found,
  mendBelow,
  offerUpkeep,
  upkeepWhy,
  villageUpkeep,
  villageWork,
  view,
};
VB.reviewStage({
  at: 1040,
  owner: 'sim/facilities',
  body: ['village'],
  note: "the village's facilities fallen in at the end of their structure, and their upkeep",
  run: (st, { plan, actor }) => {
    if (actor !== null && actor !== undefined) villageUpkeep(st, st.villages[plan.holder.id], actor);
  },
});

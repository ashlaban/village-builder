// @sys sim/churchstone [material]: a church's walls laid in stone (Kim, 27 Dec 2026: "All versions of the churches should be available in stone, and
import type { Facility, Job, State, Village, Household, Farmstead, OwnerRef, PlanStep, ProjectPlan } from '../types.ts';
import type { Post } from './kinds.ts';
import type { Cal } from './rules.ts';
import type { Goal } from './methods.ts';
import * as VB from '../vb.ts';
import { BUILD, SPEED, YEAR } from './rules.ts';
import { onTile } from '../world/grid.ts';
import * as Methods from './methods.ts';
import * as Projects from './projects.ts';
import * as Records from './facilityrecords.ts';
import { quarry } from './building.ts';
import { bears } from './goods.ts';
import { emit } from './events.ts';
import { bfs } from './hex.ts';
import { walkable } from './walking.ts';
import { findRoute } from './routes.ts';
import { log, fullName, personEvent } from './records.ts';
import { kind, jobs, sharedRule } from './tasks.ts';
// be more prestigious"). A church is raised in timber; then its walls are taken down and laid anew in stone and clay, as a farm's buildings'
// are (sim/stonewalls), under the same roof frame. The stone is broken in the nearest rock and carried to the churchyard load by load, and
// lies there until it is all home. Who may ask for it, and the standing it gives, are sim/works' (a farm's gift) and sim/parish's (a village's
// vote); this module holds the stone, the work and the record.
declare module '../types.ts' {
  interface Facility {
    stones?: number;
    walled?: { by: number; from: number };
    masons?: Record<number, number>;
  }
}
// @state st.facilities[].stones: of a church alone: the loads of stone lying in its yard for its walls, absent for none. A smaller stone church
//   taken down for a larger, or one fallen in, leaves its stone there. Written only here.
// @state st.facilities[].walled: of a church whose stone walls a farm gave: {by: the pawn who gave them, from: the farm}. Written only here.
// @state st.facilities[].masons: of a church whose stone walls its village laid: {pawn id: hours it worked on them}, who share the standing
//   they give. Written only here.
// @tunable CHURCHSTONE: a row a size of church: `stone`, the loads its walls take, about one a cubic metre (a chapel 18 m of wall 2.7 m high and 0.8
//   thick, a small church 30 by 3 by 0.9, the big one 48 by 3.6 by 1); `hours`, the laying, four a load, as the walls of a farmhouse take
//   (sim/stonewalls); `grain`, the rations to spare a head wants before it gives them, reckoned as sim/works WORKS.grain is. Proposed.
const CHURCHSTONE: Record<string, { stone: number; hours: number; grain: number }> = {
  chapel: { stone: 40, hours: 160, grain: 27 },
  'church/small': { stone: 80, hours: 320, grain: 54 },
  church: { stone: 170, hours: 680, grain: 115 },
};
// @tunable STOOD: the years a church has stood in timber before a village or a head left to its own rule thinks of stone (Proposed); a player may at once.
const STOOD = 5;
const due = (st: State, fac: Facility) => fac.built != null && st.t - fac.built >= STOOD * YEAR;
const WHAT = 'stonechurch'; // the making, and the plan's `what`
const lying = (fac: Facility) => fac.stones ?? 0;
// The plan by which someone lays the walls of fac in stone, or null: a few plans an island
function planOf(st: State, fac: Facility): ProjectPlan | null {
  let found: ProjectPlan | null = null;
  Projects.forEach(st, (plan) => {
    if (plan.what === WHAT && plan.facility === fac.id) found = plan;
  });
  return found;
}
VB.counter('churchRock', 'Searches for the rock a church takes its stone from (sim/churchstone rockFor)');
// Whether stone for a church of village v may be broken on tile t: rock nobody holds, or the village's own
const free = (st: State, v: number, t: number) =>
  quarry(st.w, t) && !st.used.has(t) && (st.owner?.[t] === 0 || st.owner?.[t] === -v - 1);
// The nearest rock to tile t where village v may break stone, as far as a household goes for its foundation's; -1 for none
function rockFor(st: State, t: number, v: number) {
  VB.count.churchRock++;
  const near: [number, number][] = [];
  for (const [i, d] of bfs(st.w, t, BUILD.stoneReach, walkable(st.w)).dist) if (free(st, v, i)) near.push([d, i]);
  near.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return near.slice(0, 6).find((x) => findRoute(st.w, t, x[1], BUILD.stoneWalk * SPEED) !== null)?.[1] ?? -1;
}
// Why the walls of church fac, village v's, may not be laid in stone now, or null
function wallsWhy(st: State, fac: Facility | null, v: number) {
  if (!fac || !CHURCHSTONE[fac.kind] || fac.built === null) return 'no church stands there';
  if (fac.walls === 'stone') return 'its walls are of stone already';
  if (planOf(st, fac)) return 'its walls are being laid in stone';
  return rockFor(st, fac.tile, v) < 0 ? 'there is no rock to break near the church' : null;
}
// The work left on them, as a plan's one step: the stone it still waits for, then the laying
const steps = (fac: Facility): PlanStep[] => {
  const { stone, hours } = CHURCHSTONE[fac.kind];
  return [{ kind: 'wallchurch', place: fac.tile, hours, stone, brought: lying(fac) }];
};
// The hours of breaking and carrying a load, without the way
const LOAD = BUILD.quarryHours;
// n loads of stone lie in the yard of church `id` from now
function heap(st: State, id: number, n: number) {
  const fac = st.facilities[id];
  if (n > 0) fac.stones = n;
  else delete fac.stones;
}
// The stone in the walls of fac
const inWalls = (fac: Facility) => (fac.walls === 'stone' ? CHURCHSTONE[fac.kind].stone : 0);
// The stone of `old`, taken down for the larger church `to`, left in its yard
const leave = (st: State, old: Facility, to: Facility) => heap(st, to.id, lying(to) + lying(old) + inWalls(old));
// Church fac fallen in: its stone lies in its yard, and the name of who gave or laid the walls is gone with them
function fallen(st: State, id: number) {
  const fac = st.facilities[id];
  heap(st, id, lying(fac) + inWalls(fac));
  delete fac.walled;
  delete fac.masons;
}

// ---- the work ----
// The next trips for the stone of plan's open step, two at a time
VB.counter('churchStone', 'Plans asked for the stone their church lacks (sim/churchstone stoneFor)');
function stoneFor(st: State, plan: ProjectPlan, v: number, key: string, owner: OwnerRef, extra: object, post: Post) {
  const s = plan.steps[plan.open],
    short = s?.kind === 'wallchurch' ? Projects.stoneShort(s) : 0;
  if (!s || short <= 0) return;
  VB.count.churchStone++;
  if (s.rock === undefined || s.rock < 0 || !free(st, v, s.rock)) s.rock = rockFor(st, s.place as number, v);
  if (s.rock < 0) return;
  for (let i = 0; i < Math.min(2, short); i++)
    post(`${key}${i ? 'b' : ''}`, s.rock, { ...extra, dest: s.place, project: plan.id }, 'churchstone', owner);
}
const farmStone = (st: State, hh: Household, f: Farmstead, c: Cal, post: Post) => {
  for (const plan of Projects.projectsOf(st, 'household', hh.id))
    if (plan.what === WHAT)
      stoneFor(st, plan, f.village, stoneKey(f.id, plan), { type: 'household', id: hh.id }, { farm: f }, post);
};
const stoneKey = (farm: number, plan: ProjectPlan) => `churchstone:b${farm}.${plan.id}`;
const villageStone = (st: State, v: Village, at: unknown, c: Cal, post: Post) => {
  for (const plan of Projects.projectsOf(st, 'village', v.id))
    if (plan.what === WHAT)
      stoneFor(
        st,
        plan,
        v.id,
        `churchstone:v${v.id}.p${plan.id}`,
        { type: 'village', id: v.id },
        { village: v.id },
        post,
      );
};
// A load set down in the churchyard: it lies there whatever becomes of the plan
function laidDown(st: State, j: Job) {
  const fac = j.dest === undefined ? null : Records.at(st, j.dest);
  if (!fac || !CHURCHSTONE[fac.kind]) return;
  heap(st, fac.id, lying(fac) + 1);
  const plan = planOf(st, fac);
  if (plan) plan.steps[plan.open].brought = fac.stones;
}
// The church a plan lays the walls of
// @reads plan.facility, st.facilities: the record its own plan names
const churchOf = (st: State, plan: ProjectPlan | null) =>
  plan?.facility === undefined ? null : st.facilities[plan.facility];
const jobPlan = (st: State, j: Job) =>
  j.owner ? Projects.planAt(st, j.owner.type, j.owner.id, j.kind, j.site, j.project) : null;
// The hours pawn id works on walls its village lays, kept on the church for the name of them
function worked(st: State, j: Job, dt: number, a: { id: number } | null) {
  if (!a || j.owner?.type !== 'village') return;
  const plan = jobPlan(st, j),
    fac = churchOf(st, plan);
  if (!fac) return;
  const at = st.facilities[fac.id];
  at.masons = { ...fac.masons, [a.id]: (fac.masons?.[a.id] ?? 0) + dt };
}
// The walls laid: the church stands whole, in stone
function laid(st: State, j: Job) {
  const plan = jobPlan(st, j),
    fac = churchOf(st, plan);
  if (!plan || !fac) return;
  if (fac.built !== null && fac.replaced === undefined) {
    const name = Records.FACILITY[fac.kind].name;
    heap(st, fac.id, lying(fac) - CHURCHSTONE[fac.kind].stone);
    Records.wallIn(st, fac);
    st.visualDirty = true;
    const hh = plan.holder.type === 'household' ? st.households[plan.holder.id] : null;
    if (hh && hh.holder !== null && hh.farmstead !== null) {
      const p = st.pawns[hh.holder],
        f = st.farmsteads[hh.farmstead],
        text = `${fullName(p)} of ${f.name} has given the ${name} of ${st.villages[f.village].name} walls of stone.`;
      const at = st.facilities[fac.id];
      at.walled = { by: p.id, from: f.id };
      log(st, text, { kind: 'workGiven', pawn: p.id, farm: f.id, village: f.village });
      personEvent(st, p.id, 'workGiven', text, false);
    } else if (!hh) {
      const v = st.villages[plan.holder.id];
      log(st, `${v.name} has laid the walls of its ${name} in stone.`, { kind: 'workGiven', village: v.id });
    }
  }
  emit(st, 'stepDone', { type: plan.holder.type, id: plan.holder.id, plan });
}
const KINDS = {
  churchstone: kind({
    words: {
      verb: 'Breaking stone for the church',
      go: 'Going to break stone for the church',
      name: 'Break stone for the church',
      label: 'Church stone',
    },
    where: {
      at: ['hills'],
      needs: [],
      gives: ['stone'],
      anim: 'pick',
    },
    work: {
      hours: LOAD,
      hands: 1,
      type: 'tilling',
    },
  }),
  wallchurch: kind({
    words: {
      verb: 'Laying the church walls',
      go: 'Going to lay the church walls',
      name: 'Lay the church walls in stone',
      label: 'Church walls',
    },
    where: {
      at: ['site'],
      needs: ['stone'],
      gives: ['facility'],
      anim: 'heave',
      spot: onTile('front'),
    },
    work: {
      hours: CHURCHSTONE.church.hours,
      hands: Infinity,
      type: 'wood',
      craft: 'building',
      project: true,
    },
    ends: {
      worked,
      done: laid,
    },
  }),
};
Methods.carry(KINDS.churchstone, 'churchstone', {
  look: 'basket',
  words: 'Carrying stone to the church',
  deliver: (st: State, j: Job) => laidDown(st, j),
  name: 'broken for the church',
  op: 'break',
  to: 'church',
  run: () => bears('stone'),
  met: (st: State, g: Goal) => (g.job.made || 0) > 0,
});
KINDS.churchstone.places = { church: (st: State, g: Goal) => g.job.dest };
jobs('sim/churchstone', KINDS, { churchstone: 992, wallchurch: 993 });
sharedRule('sim/churchstone', 'farmAfterPlans', 15, farmStone);
sharedRule('sim/churchstone', 'village', 95, villageStone);
export { CHURCHSTONE, due, WHAT, KINDS, LOAD, planOf, rockFor, wallsWhy, steps, leave, fallen, stoneKey };

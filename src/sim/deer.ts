// @sys sim/deer [material]: roe deer (VB-139), the one wild grazer: a stock in each region with forest, growing towards a capacity set by its
import type { Household, State, World, Job, Agent, Farmstead, Village } from '../types.ts';
import type { Post, GoalKind } from './kinds.ts';
import * as Hand from './hand.ts';
import type { Cal } from './rules.ts';
import { anyNeighbour, onTile } from '../world/grid.ts';
import * as VB from '../vb.ts';
import { wooded } from '../world/biomes.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import * as M_sim_customs from './customs.ts';
import * as M_sim_rules from './rules.ts';
import { DEER, HERD, DAY, YEAR_DAYS } from './rules.ts';
import * as M_sim_methods from './methods.ts';
import { next as rnd } from './rng.ts';
import { hexSteps } from './hex.ts';
import { reachTiles } from './walking.ts';
import { plansIn, taskAt, goalGot } from './steps.ts';
import * as M_sim_ownership from './ownership.ts';
import { log, atFarm } from './records.ts';
import { graze } from './grazing.ts';
import { addFood } from './larder.ts';
import * as Stores from './stores.ts';
import { spareUrgency } from './hunger.ts';
import { trample } from './fields.ts';
import { isStanding } from './landyear.ts';
import { fenceCondition } from './belongings.ts';
import { jobs, goals } from './tasks.ts';
import { AGES } from './ages.ts';
// The village fields this module owns, declared beside their code (the shared record is src/types.ts's Village; TypeScript merges them).
declare module '../types.ts' {
  interface Village {
    huntNoLeave?: boolean;
  }
}
// forest-edge tiles; their grazing at the edges, their browsing of crops through a broken fence, and hunting them in autumn and winter

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/deer', {
  deerInCrop: { keep: 'generation' },
  hunt: { keep: 'short' }, // leave to hunt given, or no alderman to give it (VB-713)
});

// The deer live by the woods and graze the open land beside them (design.md, Animals: forest edges and meadows). A region's deer are one
// stock, as fish are a water tile's (sim/fish): no deer is followed, and none walks from one region to another (they are counted where
// they live; a region with no forest edge has none, and one that gains its first edge gains no deer until deer can move, later).
// @state st.deer: {head[], since[], cap[], edges[][]}, one entry a region of w.regions: head the region's deer as of the game day in
//   since, read in closed form as logistic growth towards cap at DEER.growth a year (stock; Rules for cost, 3); cap DEER.perEdge a forest-edge tile;
//   edges the region's forest-edge tiles in tile order, the year's (recounted at the year's first step, recount). Written here only.
// A forest-edge tile: a wood tile with open land (not wood, not water) beside it.
function edgeTile(w: World, i: number) {
  if (!wooded(w, i)) return false;
  for (let k = 0; k < 6; k++) {
    const j = w.nb[i * 6 + k];
    if (j >= 0 && !w.water[j] && !wooded(w, j)) return true;
  }
  return false;
}
// A tile with a wood tile beside it.
const byWood = (w: World, i: number) => anyNeighbour(w, i, (j) => wooded(w, j));
const today = (st: State) => Math.floor(st.t / DAY);
// Region r's deer now: logistic growth from head towards cap since the day they were set, in years.
function stock(st: State, r: number) {
  const D = st.deer,
    K = D.cap[r],
    n0 = D.head[r];
  if (!(K > 0) || !(n0 > 0)) return 0;
  return K / (1 + (K / n0 - 1) * Math.exp((-DEER.growth * (today(st) - D.since[r])) / YEAR_DAYS));
}
// Region r's deer against its capacity, from 0 to 1: how often they are met, in a crop or on a hunt.
function density(st: State, r: number) {
  const K = st.deer.cap[r];
  return K > 0 ? Math.min(1, stock(st, r) / K) : 0;
}
// The forest edges counted again, once a year: a felled or cleared wood moves them, and the capacity with them; the deer of each region
// are what they were, towards the new capacity (none where it has no edge left).
function recount(st: State) {
  const w = st.w,
    D = st.deer,
    R = w.regions.length,
    found = Array.from({ length: R }, (): number[] => []);
  for (let i = 0; i < w.N; i++) if (edgeTile(w, i)) found[w.region[i]].push(i); // lint-allow: owner a list of this call's own
  for (let r = 0; r < R; r++) {
    const s = stock(st, r);
    D.cap[r] = found[r].length * DEER.perEdge;
    D.head[r] = D.cap[r] > 0 ? s : 0;
    D.since[r] = today(st);
  }
  D.edges = found;
}
// The deer of a new run (sim/scenarios) or of a save made before them (sim/saves): every region at its capacity, as wild woods are.
function initDeer(st: State) {
  const R = st.w.regions.length;
  st.deer = { head: new Array(R).fill(0), since: new Array(R).fill(0), cap: new Array(R).fill(0), edges: [] };
  recount(st);
  for (let r = 0; r < R; r++) st.deer.head[r] = st.deer.cap[r];
}
// Each day the deer of a region graze DEER.graze cow-hours a deer over DEER.spots of its edge tiles, in turn through the year.
function deerGraze(st: State, c: Cal) {
  const D = st.deer,
    S = DEER.spots;
  for (let r = 0; r < D.edges.length; r++) {
    const e = D.edges[r];
    if (!e.length) continue;
    const n = stock(st, r);
    if (!(n > 0)) continue;
    for (let k = 0; k < S; k++)
      graze(st, e[(((c.day * S + k) % e.length) + e.length) % e.length], (n * DEER.graze) / S);
  }
}
VB.counter(
  'deerCrop',
  'Fields of villages with a broken fence stretch tested for roe deer in the crop, once a summer day (sim/deer; VB-139)',
);
// In summer (sim/clock, CALENDAR): a standing crop beside a wood and beside a broken stretch of its village's fence (below
// DEER.crop.below) is browsed with DEER.crop.chance times its region's deer against the capacity; it loses DEER.crop.loss of its yield
// (sim/fields). Nobody is blamed: the deer are nobody's (the fence's keeper answers for cattle, sim/byre).
function browseCrops(st: State) {
  const w = st.w;
  for (const v of st.villages) {
    const broken = v.fence.filter((s) => fenceCondition(st, s) < DEER.crop.below);
    if (!broken.length) continue;
    for (const fid of v.farmsteads) {
      const g = st.farmsteads[fid];
      if (g.household === null) continue;
      for (const fd of g.fields) {
        VB.count.deerCrop++;
        if (!isStanding(fd) || !byWood(w, fd.tile)) continue;
        if (!broken.some((s) => s.edges.some((e) => hexSteps(w, e.tile, fd.tile) <= 1))) continue;
        const d = density(st, w.region[fd.tile]);
        if (!(d > 0) || rnd(st.rng.deer) >= DEER.crop.chance * d) continue;
        trample(fd, true);
        log(st, `Roe deer got into the crop at ${g.name} through a broken fence.`, {
          kind: 'deerInCrop',
          ...atFarm(g),
        });
      }
    }
  }
}
VB.counter(
  'deerGround',
  'Tiles within reach of a house searched for its hunting ground, when its hunting is asked for in autumn and winter (sim/deer; VB-139)',
);
// ---- hunting ----
// The hunting ground of a house: the nearest forest-edge tile within DEER.hunt.reach walking steps, not built on, whose region holds
// DEER.hunt.least deer or more (ties by the search's order), or -1.
// Whether household hh of farm f may hunt on tile t under its culture's rule of hunting (VB-713): under `landed` only a tile its household
// or its village holds; under `leave` those, and only with the village's leave for the year (v.huntRights, given by its alderman at the
// autumn meeting); with no alderman `leave` acts as `landed`, said in the log once a village (tellNoLeave).
function mayHunt(st: State, f: Farmstead, hh: Household, t: number, rule: string) {
  if (rule === 'free') return true;
  const o = M_sim_ownership.ownerOf(st, t);
  return !!o && ((o.type === 'household' && o.id === hh.id) || (o.type === 'village' && o.id === f.village));
}
// Household hh holds a `hunt` right this year: its village's alderman has given leave (sim/meetings grantHunt).
function holdsLeave(st: State, v: Village, hh: Household) {
  const g = v.huntRights;
  return !!g && g.year === M_sim_rules.cal(st.t).year && g.hh.includes(hh.id);
}
const leaveless = (v: Village) => v.alderman === undefined || v.alderman === null;
// The option of farm f's culture for hunting, as it stands.
function customOf(st: State, f: Farmstead): string {
  const s = st.cenv && st.cenv.settlements[f.village];
  return s ? M_sim_customs.practiceOf(st.cenv.cultures[s.culture], 'hunting') : 'free';
}
// The hunting rule in force for farm f: 'free', 'landed' or 'leave' (a `leave` with no alderman acts as `landed`).
function ruleFor(st: State, f: Farmstead) {
  const rule = customOf(st, f);
  return rule === 'leave' && leaveless(st.villages[f.village]) ? 'landed' : rule;
}
// Told once a village, as its households look for game: its custom asks for leave and it has no alderman to give it.
function tellNoLeave(st: State, f: Farmstead) {
  const v = st.villages[f.village];
  if (v.huntNoLeave || !leaveless(v) || customOf(st, f) !== 'leave') return;
  v.huntNoLeave = true;
  log(st, `${v.name} has no alderman to give leave to hunt: its own land only.`, { kind: 'hunt', village: v.id });
}
function ground(st: State, house: number, hh: Household | null = null, f: Farmstead | null = null) {
  const rule = hh && f ? ruleFor(st, f) : 'free',
    leave = rule === 'leave' && !!hh && !!f && holdsLeave(st, st.villages[f.village], hh);
  if (rule === 'leave' && !leave) return -1;
  const w = st.w,
    tiles = reachTiles(w, house, DEER.hunt.reach);
  for (let n = 0; n < tiles.length; n++) {
    const t = tiles[n];
    VB.count.deerGround++;
    if (
      edgeTile(w, t) &&
      !w.dev[t] &&
      stock(st, w.region[t]) >= DEER.hunt.least &&
      (rule === 'free' || (!!hh && !!f && mayHunt(st, f, hh, t, rule)))
    )
      return t;
  }
  return -1;
}
// A hunt at tile `site`, as its work ends (VB-1748: the game is made where the work is done): a kill with DEER.hunt.chance times the
// region's deer against its capacity (none below DEER.hunt.least), `frac` of it for a hunt cut at that share of its hours; one deer
// fewer. The kills, 0 or 1.
function kill(st: State, site: number, frac = 1) {
  const D = st.deer,
    r = st.w.region[site],
    s = stock(st, r);
  if (s < DEER.hunt.least || rnd(st.rng.deer) >= frac * DEER.hunt.chance * Math.min(1, s / D.cap[r])) return 0;
  D.head[r] = s - 1;
  D.since[r] = today(st);
  return 1;
}
// Game brought home: `n` rations of fresh meat in the larder, to be salted as the slaughter's is (sim/byre), and the hides with it, for
// leather (VB-424): a carcass's hides, whole, for each carcass begun (game lying out loses meat, not its hide: sim/lying, since #1016).
function game(st: State, hh: Household, n: number) {
  if (!(n > 0)) return;
  addFood(st, hh, 'meat', n);
  Stores.record(st, hh, 'meat', n, 'hunt');
  Stores.put(st, hh, 'hide', DEER.hunt.hide * Math.ceil(n / DEER.hunt.meat - 1e-9), 'hunt');
}
// A hunt at `site` for household hh, made and brought home at once (the tests' whole trip): the kills, 0 or 1.
function hunt(st: State, hh: Household, site: number) {
  const k = kill(st, site);
  game(st, hh, k * DEER.hunt.meat);
  return k;
}
// ---- hunting as a task of the plan (Kim, 11 Dec 2026: an act on a tile with deer near, "hunt 3 trips", that ends when they are done) ----
const HUNTING_MAX = 20;
const huntKey = (hid: number, tile: number) => `hunt:h${hid}:${tile}`; // the rule's own key at that tile: one job, whoever posts it
// Why household hh of farm f may not hunt at tile t, or null: a forest edge not built on, within DEER.hunt.reach walking steps of the
// house, deer enough in its region, and the hunting rule of its culture (mayHunt, the village's leave).
function huntWhy(st: State, hh: Household, f: Farmstead, t: number) {
  const w = st.w;
  if (!edgeTile(w, t) || w.dev[t]) return 'deer are hunted at the edge of a wood, on a tile not built on';
  if (!reachTiles(w, f.house, DEER.hunt.reach).includes(t))
    return `it lies beyond ${DEER.hunt.reach} steps of the house`;
  if (stock(st, w.region[t]) < DEER.hunt.least) return 'no deer are left near it';
  const rule = ruleFor(st, f);
  if (rule === 'leave' && !holdsLeave(st, st.villages[f.village], hh))
    return 'the village has given no leave to hunt this year';
  if (rule !== 'free' && !mayHunt(st, f, hh, t, rule))
    return "the custom lets the household hunt only on its own or its village's land";
  return null;
}
// The hunting tasks of household hid's members' plans with trips left.
const huntingTasks = (st: State, hid: number) =>
  plansIn(st, hid).flatMap((pp) =>
    pp.tasks.filter(
      (t) => t.key === undefined && t.kind === 'hunting' && t.n !== undefined && t.got !== undefined && t.got < t.n,
    ),
  );
const huntSeason = (c: Cal) => c.season >= 2;
// hunting: n trips to a tile with deer near (the task's tile), each a hunt of the kind hunt there, the pawn home with or without a kill;
// its trips home are counted on the task (goalGot, as the trip delivers). Its jobs are its own by key (`keyed`).
const huntingGoal: GoalKind = {
  noun: 'hunting',
  mark: null,
  kinds: ['hunt'],
  which: ['hunted', 'gone'],
  keyed: true,
  args: (g) => {
    const n = g.n === undefined || g.n === null ? 1 : g.n;
    return Number.isInteger(n) && n >= 1 && n <= HUNTING_MAX
      ? { n, got: 0 }
      : `cannot plan ${g.n} hunting trips (1 to ${HUNTING_MAX})`;
  },
  at: (st: State, hid: number, tile: number, task) => {
    const hh = st.households[hid],
      f = hh.farmstead === null ? null : st.farmsteads[hh.farmstead];
    if (!f || hh.dissolved || !edgeTile(st.w, tile)) return null;
    const t = task || taskAt(st, hid, 'hunting', tile);
    return { f, hh, tile, n: t ? t.n : 1, got: t ? t.got : 0 };
  },
  none: (tile: number) => `${tile} is no forest edge where deer are met`,
  why: (st: State, { f, hh, tile }) => huntWhy(st, hh, f, tile),
  steps: (st: State, hid: number, { tile, n, got }) =>
    got < n ? [{ kind: 'hunt', n: n - got, from: -Infinity, keys: [huntKey(hid, tile)] }] : [],
  gone: (st: State, { n, got }) => (got >= n ? 'hunted' : null),
  deadline: () => null,
  hold: (st: State) => (huntSeason(M_sim_rules.cal(st.t)) ? null : ['season', 'hunting']),
  ask: (st: State, hid: number, task) =>
    !!task && huntSeason(M_sim_rules.cal(st.t)) && !st.jobs.has(huntKey(hid, task.site)),
};
goals('sim/deer', { hunting: [huntingGoal, 2090] });
// The job kind (sim/kinds registers it, with the urgency of the household's spare food, fishing's until it took its worth from
// sim/value): in autumn and winter, a trip to the house's hunting ground; foraging work for the men alone (ROLES' exceptions), from
// AGES.youth (sim/ages). The pawn comes home with or without a kill.
const KIND = {
  verb: 'Hunting roe deer',
  go: 'Going hunting',
  name: 'Go hunting',
  at: ['woods'],
  needs: [],
  gives: ['meat'],
  label: 'Hunting',
  anim: 'bow',
  hours: DEER.hunt.hours,
  hands: 1,
  type: 'foraging',
  minAge: AGES.youth,
  spot: onTile('roaming'),
  // by the household's spare food (sim/hunger; fishing's until it took its worth, sim/value)
  urgency: (st: State, j: Job, c: Cal, U: Record<string, number>) => spareUrgency(st, j, U),
  accrues: true,
  make: (st: State, a: Agent, j: Job, frac: number | undefined) => kill(st, j.site, frac) * DEER.hunt.meat,
  // the key names the tile, so a ground whose region is hunted out is left for the next one at the following review
  available: (st: State, hh: Household, f: Farmstead, c: Cal, post: Post) => {
    if (!huntSeason(c)) return;
    tellNoLeave(st, f);
    // the trips of the hunting tasks of its plans, at each task's tile while it may be hunted
    for (const x of huntingTasks(st, hh.id))
      if (huntWhy(st, hh, f, x.site) === null) post(huntKey(hh.id, x.site), x.site, { farm: f });
    const t = ground(st, f.house, hh, f);
    if (t >= 0) post(`hunt:h${hh.id}:${t}`, t, { farm: f });
  },
};
// the trips that make their good at the work go on from the world (VB-1749: sim/methods trip)
M_sim_methods.trip(KIND, 'game', {
  look: 'game',
  words: 'Coming home from the hunt',
  // the game home; a trip of a hunting task counted on it, kill or none
  deliver: (st: State, j: Job, hh: Household, f: Farmstead, a: Agent) => {
    if (j.key === huntKey(hh.id, j.site)) goalGot(st, hh.id, 'hunting', j.site);
    game(st, hh, Hand.held(a));
  },
});
jobs('sim/deer', { hunt: KIND }, { hunt: [590, ['farmAfterPlans', 190]] });
export { edgeTile, stock, density, recount, initDeer, deerGraze, browseCrops, ground, hunt, KIND, HUNTING_MAX };

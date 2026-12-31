// @sys sim/dig [material]: digging clay, bog iron and peat (VB-359, VB-367): the loads a deposit tile has left, bog iron growing back, and a household's
import type { Household, State, World, Job, Agent, Farmstead } from '../types.ts';
import type { Post, GoalKind } from './kinds.ts';
import * as Hand from './hand.ts';
import type { Cal } from './rules.ts';
import { onTile } from '../world/grid.ts';
import * as VB from '../vb.ts';
import { DEPOSIT, ENDLESS } from '../world/geology.ts';
import { YEAR_DAYS, DAY, PEAT, SPEED, cal } from './rules.ts';
import * as M_sim_methods from './methods.ts';
import { targetOf, plansIn, taskAt, goalGot } from './steps.ts';
import { bfs, hexSteps } from './hex.ts';
import { canWalk } from './routes.ts';
import { walkable, reachRings, reachTiles } from './walking.ts';
import { isOutland } from './territory.ts';
import * as Stores from './stores.ts';
import * as Goods from './goods.ts';
import * as Carts from './carts.ts';
import * as Targets from './targets.ts';
import * as Rules from './registry.ts';
import { jobs, goals } from './tasks.ts';
// The household fields this module owns, declared beside their code (the shared record is src/types.ts's Household; TypeScript merges them).
declare module '../types.ts' {
  interface Household {
    digAt?: DigAt;
  }
}
//   digging ground
// What shows at the surface and needs no facility is dug: clay, bog iron and peat. The hidden ores, flint, amber and salt wait for their goods
// (design.md, Goods of place and side crafts, In the ground). The loads go into the household's store (sim/stores dig) and nothing uses clay
// and bog iron until slice 6 (VB-185), so a household digs those in its slack, and only up to DIG.stock loads of each. Peat is fuel (VB-367):
// cut in summer into the peat stack, where it dries, and burnt in place of wood (sim/hunger warmHouse); it never grows back.

/** A household's digging ground (sim/dig search): the house and game year it was searched from, the nearest tile it may dig for each good (-1 with none),
 *  and whether its village's wood lies far (VB-367). */
export interface DigAt {
  house: number;
  year: number;
  clay: number;
  'ore/bog': number;
  'ore/iron': number;
  'ore/copper': number;
  peat: number;
  far: boolean;
  distant?: number;
}

// Proposed (VB-359, 11 Nov), until slice 6's plan gives the goods a use: hours a load; reach, walking steps from the house; stock,
// the loads of each good a household keeps (the default of its head's target, VB-698); regrow, the loads a worked bog iron tile regains
// a year, up to its first amount; urgency, the job's weight in a bid (MATCH.urgency's scale): the house's upkeep's, so that it is
// done in the household's slack; blooms, the most blooms' ore a household keeps for its iron target (22 Dec 2026, Proposed); bare, the
// weight of the first load of clay of a household with no pot to cook in (VB-2227); distant, the walking steps (a day's walk, there and
// back) a household with no clay in reach goes for the few loads a lasting thing takes (distantClay; VB-2233, Proposed); ore, the walking
// steps an ore a furnace takes is fetched from (Kim, 27 Dec 2026: "fetch it from farther away"; the number Proposed: by the fifteenth year a
// third of the smelters had emptied the bog they may dig within 12); waited, the urgency of ore a furnace waits for (Kim, 27 Dec 2026; the
// number is a burning's, sim/charcoal).
const DIG = {
  hours: 3,
  reach: 12,
  ore: 20,
  stock: 4,
  regrow: 1,
  urgency: 0.5,
  waited: 1.5,
  blooms: 3,
  bare: 2,
  distant: 27,
};
// @tunable MINE: rock ore dug from a found vein by fire-setting (VB-736; Proposed, the plan of VB-702): a load takes `hours` and `wood`
// units of firewood from the household's pile (the pile's unit, a third of a back load, as a firing of pots takes one) at the surface,
// `deepHours` and `deepWood` once the tile holds less than `deep` of what it began with (the pit goes down).
const MINE = { hours: 3, wood: 1, deepHours: 6, deepWood: 1.5, deep: 0.5 };
// The goods dug, by deposit: the household's store (sim/stores: goods by name, ore by kind in its heap, peat its own field) and the
// ledger's good. Every vein is known to all (Kim, 21 Dec: veins are open knowledge).
const GOODS = {
  [DEPOSIT.CLAY]: 'clay',
  [DEPOSIT.BOG_IRON]: 'ore/bog',
  [DEPOSIT.IRON]: 'ore/iron',
  [DEPOSIT.COPPER]: 'ore/copper',
  [DEPOSIT.TIN]: 'ore/tin',
  [DEPOSIT.LEAD_SILVER]: 'ore/leadSilver',
  [DEPOSIT.PEAT]: 'peat',
} as const;
type Dug = (typeof GOODS)[keyof typeof GOODS];
// The goods a head wants dug, each to the stock its use takes: clay, bog ore, rock iron ore and copper ore, which the farm's smelting takes,
// and peat last. Tin and lead-silver ore wait for their furnace (VB-738): with no one to smelt them none is wanted, though a task of the plan
// digs them (the act is always there; the want is the head's).
const DUG = ['clay', 'ore/bog', 'ore/iron', 'ore/copper', 'peat'] as const;
export type Good = (typeof DUG)[number];
const wanted = (g: string | undefined): g is Good => DUG.some((d) => d === g);
const dugGood = (g: string | undefined): g is Dug => Object.values(GOODS).some((d) => d === g);
// The walking steps from the house within which good g is dug
const reachOf = (g: string) => (g.startsWith('ore/') ? DIG.ore : DIG.reach);
// a world made without the ground layers has nothing to dig
const goodOf = (w: World, i: number): Dug | null => (w.deposit ? GOODS[w.deposit[i]] || null : null);
// A rock ore, dug by fire-setting (MINE).
const isRock = (g: string) => g === 'ore/iron' || g === 'ore/copper' || g === 'ore/tin' || g === 'ore/leadSilver';
// The hours and the firewood a load of tile i's deposit takes: a rock ore's by MINE, deeper once the tile is half spent; else DIG.hours.
function cost(st: State, i: number) {
  const g = goodOf(st.w, i);
  if (!g || !isRock(g)) return { hours: DIG.hours, wood: 0 };
  const full = st.w.depositFull && st.w.depositFull[i] ? st.w.depositFull[i] : st.w.depositLeft[i],
    deep = left(st, i) < MINE.deep * full;
  return { hours: deep ? MINE.deepHours : MINE.hours, wood: deep ? MINE.deepWood : MINE.wood };
}
// Whether household hh has the firewood free that a load of tile i's deposit takes: without it the rock does not crack.
const fireHome = (st: State, hh: Household, i: number) => {
  const { wood } = cost(st, i);
  return wood === 0 || Stores.freeOf(st, hh, 'wood') >= wood;
};
// Whether household hh's head wants iron: it holds less than its target of blooms (sim/ironwork's need, by the tools' wear and whether
// iron pays). Rock iron ore is dug only for a smelting that would take it: with no iron wanted, none (VB-736).
const ironWanted = (st: State, hh: Household) =>
  Stores.heldOf(hh, 'metal/iron') < Targets.target(st, hh, 'metal/iron') - 1e-9;
// Copper ore likewise only for a smelting that would take it: while the household holds less copper than its target (sim/copper: the
// bars of the kettles it means to have beaten).
const copperWanted = (st: State, hh: Household) =>
  Stores.heldOf(hh, 'metal/copper') < Targets.target(st, hh, 'metal/copper') - 1e-9;
// Whether the head wants rock ore of good g dug at all now
const rockWanted = (st: State, hh: Household, g: Good) =>
  g === 'ore/iron' ? ironWanted(st, hh) : g === 'ore/copper' ? copperWanted(st, hh) : true;
// The smeltings household hh's ore of good g is kept for: one, or, for an iron or copper ore, the whole blooms or bars its metal falls short
// of its target, at most DIG.blooms (with what it placed of others' orders, sim/asks: 21 Dec 2026, makers kept one bloom's ore and smelted
// short of their orders; 22 Dec, the same of copper)
const bloomsShort = (st: State, hh: Household, g: Good) => {
  const metal = g === 'ore/bog' || g === 'ore/iron' ? 'metal/iron' : g === 'ore/copper' ? 'metal/copper' : null;
  return metal
    ? Math.min(DIG.blooms, Math.max(1, Math.ceil(Targets.target(st, hh, metal) - Stores.heldOf(hh, metal) - 1e-9)))
    : 1;
};
// The loads of good g a household keeps: a smelting's loads of rock ore (sim/goods ORE: one over its richness), else DIG.stock.
const stockOf = (g: Good) => {
  if (g !== 'ore/iron' && g !== 'ore/copper') return DIG.stock;
  const r = Goods.kindRow('ore', g.slice(4))?.richness;
  return typeof r === 'number' ? Math.round(1 / r) : DIG.stock;
};
const today = (st: State) => Math.floor(st.t / DAY);
// @state w.depositLeft: the loads left in the tile's deposit (gen/geology describes it); written here once dug
// @state w.depositFull: Uint16Array per tile; the loads the tile's deposit began with (gen/geology's amount), set at its first digging,
//   0 on a tile never dug; made with w.dugDay at the first digging of the run (a world never dug has neither)
// @state w.dugDay: Int32Array per tile; the game day of the tile's last digging plus 1, 0 on a tile never dug
function marks(w: World): { dugDay: Int32Array; depositFull: Uint16Array } {
  if (!w.dugDay) {
    w.dugDay = new Int32Array(w.N);
    w.depositFull = new Uint16Array(w.N);
  }
  if (!w.depositFull) throw new Error('sim/dig: a world with dug tiles has no depositFull');
  return { dugDay: w.dugDay, depositFull: w.depositFull };
}
// The loads tile i has left now: w.depositLeft as of its last digging, and for bog iron DIG.regrow a whole year since, up to its first
// amount (rule 3: read in closed form, no yearly pass). Clay does not grow back; an ENDLESS tile never falls.
function left(st: State, i: number) {
  const w = st.w,
    n = w.depositLeft ? w.depositLeft[i] : 0;
  if (n === ENDLESS || w.deposit[i] !== DEPOSIT.BOG_IRON || !w.dugDay || !w.dugDay[i]) return n;
  if (!w.depositFull) throw new Error('sim/dig: a world with dug tiles has no depositFull');
  const years = Math.floor((today(st) - (w.dugDay[i] - 1)) / YEAR_DAYS);
  return Math.min(w.depositFull[i], n + years * DIG.regrow);
}
// One load is dug from tile i: its loads left fall by 1 (a tile at 0 keeps its deposit's kind: it is spent, not gone). Returns the
// loads got, 1 or 0 when the tile was spent meanwhile. The only writer of w.depositLeft, w.depositFull and w.dugDay.
function digLoad(st: State, i: number) {
  const w = st.w,
    n = left(st, i);
  if (!goodOf(w, i) || n <= 0) return 0;
  if (n === ENDLESS) return 1;
  const { dugDay, depositFull } = marks(w);
  if (!dugDay[i]) depositFull[i] = w.depositLeft[i];
  w.depositLeft[i] = n - 1;
  dugDay[i] = today(st) + 1;
  return 1;
}
// Whether the household may dig on tile t: its own land, its village's outland, or wilderness.
const mayDig = (st: State, hh: Household, f: Farmstead, t: number) => {
  if (!st.owner) throw new Error('sim/dig: the tiles have no owners yet (sim/ownership seeds them)');
  const o = st.owner[t];
  return o === 0 || o === hh.id + 1 || isOutland(st, t, f.village);
};
const diggable = (st: State, hh: Household, f: Farmstead, t: number, good: Dug) =>
  goodOf(st.w, t) === good && left(st, t) > 0 && mayDig(st, hh, f, t);
// The trips of peat the household still wants (VB-367): in summer, the shortfall of its fuel pile (wood and peat at PEAT.worth, all
// peat held, wet or dry) against the winter's goal, in the trips that would fill it; 0 otherwise.
function peatTrips(st: State, hh: Household) {
  const c = cal(st.t),
    plan = st.plans.households.get(hh.id);
  if (c.season !== 1 || !plan) return 0;
  const short = targetOf(plan, 'wood').seasons[1] - Stores.fuelFree(st, hh);
  return short > 1e-9 ? Math.ceil(short / (PEAT.worth * Goods.bears('peat'))) : 0;
}
// The goods the household still wants, below its head's target for each (VB-698): clay and bog iron while it holds fewer loads (by
// default DIG.stock); peat while it holds less than the target and is short of fuel, or, in summer, while the head chose a target (by
// default none of its own: the fuel pile's goal is the woodpile's, sim/plans).
function wants(st: State, hh: Household, good: Good) {
  const T = Targets.target(st, hh, good),
    held = Stores.heldOf(hh, good);
  if (good !== 'peat' || held >= T) return held < T;
  return peatTrips(st, hh) > 0 || (T < Infinity && cal(st.t).season === 1);
}
// The back loads of `good` the household still wants: up to its head's target, peat's by its fuel too.
const lacks = (st: State, hh: Household, good: Good) => {
  const short = (Targets.target(st, hh, good) - Stores.heldOf(hh, good)) / Goods.bears(good);
  return good === 'peat' && peatTrips(st, hh) > 0 ? Math.min(short, peatTrips(st, hh)) : short;
};
// The dug goods as made goods: clay and bog iron by DIG.stock loads, peat by the fuel pile; beyond that, what the household's spare
// hours dig (a trip of peat brings ECON.woodPerTrip units), where its digging ground has the good (as last searched: the view reads
// no new search; a ground not yet searched is taken to have it).
// The hours a load of clay takes household hh to bring home: the digging, and the walk to its nearest and back (none known yet: no walk)
function clayHours(st: State, hh: Household) {
  const f = hh.farmstead === null ? null : st.farmsteads[hh.farmstead],
    t = hh.digAt ? hh.digAt.clay : -1;
  return DIG.hours + (f && t >= 0 ? (2 * hexSteps(st.w, f.house, t)) / SPEED : 0);
}
// Whether household hh's digging ground, as last searched from its house, has good `good`: unlike inReach, a ground not searched has none.
const found = (st: State, hh: Household, good: Good) => {
  const f = hh.farmstead === null ? null : st.farmsteads[hh.farmstead];
  return !!f && !!hh.digAt && hh.digAt.house === f.house && hh.digAt[good] >= 0;
};
const inReach = (hh: Household, f: Farmstead, good: Good) =>
  !hh.digAt || !f || hh.digAt.house !== f.house || hh.digAt[good] >= 0;
for (const good of DUG)
  Targets.made({
    good,
    unit: good === 'peat' ? 'unit' : 'load',
    whole: good !== 'peat',
    need: (st: State, hh: Household) =>
      good === 'peat' ? Infinity : !rockWanted(st, hh, good) ? 0 : stockOf(good) * bloomsShort(st, hh, good),
    most: (st: State, hh: Household, f: Farmstead, spare: number) =>
      inReach(hh, f, good) ? Math.floor(spare / (isRock(good) ? MINE.hours : DIG.hours)) * Goods.bears(good) : 0,
    held: (st: State, hh: Household) => Stores.heldOf(hh, good),
  });
VB.counter(
  'digGround',
  'Tiles within reach of a house searched for its digging ground, when its want opens, at most once a year (sim/dig; VB-359)',
);
// @state household.digAt: {house, year, clay, 'ore/bog', 'ore/iron', 'ore/copper', peat, far, distant} or undefined: the household's digging ground, searched
//   from its house in the game year named, for each good the nearest tile it may dig within reachOf walking steps (-1 with none). Searched
//   when the want opens and kept (rule 4): again only for a new house, a new year with a good not found, or a tile no longer to be dug.
function search(st: State, hh: Household, f: Farmstead): DigAt {
  const w = st.w,
    { dist } = bfs(w, f.house, Math.max(DIG.reach, DIG.ore), walkable(w)),
    at: DigAt = {
      house: f.house,
      year: Math.floor(today(st) / YEAR_DAYS),
      clay: -1,
      'ore/bog': -1,
      'ore/iron': -1,
      'ore/copper': -1,
      peat: -1,
      far: false,
    };
  VB.count.digGround += dist.size;
  // the village's wood is far when none of it lies within PEAT.far steps of the house (VB-367)
  const wood = st.villages[f.village].wood || [];
  at.far = !wood.some((t) => dist.has(t) && (dist.get(t) ?? Infinity) <= PEAT.far);
  for (const [t, d] of dist) {
    const good = goodOf(w, t);
    if (good && wanted(good) && at[good] < 0 && d <= reachOf(good) && diggable(st, hh, f, t, good)) at[good] = t;
  }
  hh.digAt = at;
  return at;
}
// The nearest tile household hh may dig good `good` on, by the walk, its steps and the loads the reachable ground has left of it, or
// null (`within`: other steps than the good's own reach): a question, read only (it neither searches into hh.digAt nor
// counts as the household's own look; sim/ways and sim/goalpath read it).
function nearestDig(
  st: State,
  hh: Household,
  f: Farmstead,
  good: Good,
  within = reachOf(good),
): { tile: number; steps: number; loads: number } | null {
  // the list out to the ore's reach serves the nearer goods too
  const { tiles, ends } = reachRings(st.w, f.house, Math.max(within, DIG.ore)),
    last = ends[within];
  let best: { tile: number; steps: number; loads: number } | null = null,
    loads = 0,
    d = 0; // the steps to the tile looked at
  for (let h = 0; h < last; h++) {
    while (h >= ends[d]) d++;
    if (!diggable(st, hh, f, tiles[h], good)) continue;
    loads += left(st, tiles[h]);
    best ??= { tile: tiles[h], steps: d, loads: 0 }; // the nearest comes first
  }
  if (best) best.loads = loads;
  return best;
}
// ---- clay from a day's walk away (VB-2233): for the few loads of a lasting thing (a bloomery's), never for pots, which a household with
// no clay in reach orders of a neighbour who has it ----
// What wants such clay, registered at load by its module: each (st, hh) => the loads it takes, or 0
const DISTANT: ((st: State, hh: Household) => number)[] = [];
function distantClay(fn: (st: State, hh: Household) => number) {
  Rules.atLoad();
  DISTANT.push(fn);
}
// The loads of clay household hh keeps for them, wherever it is dug: none of it is fired to pots
const clayKept = (st: State, hh: Household) => DISTANT.reduce((n, fn) => n + fn(st, hh), 0);
// Whether household hh, with no clay in its digging ground as last searched, is short of what it keeps for them (whatever its head's target)
const distantWanted = (st: State, hh: Household) =>
  !!hh.digAt && hh.digAt.clay < 0 && Stores.heldOf(hh, 'clay') < clayKept(st, hh);
// The nearest clay within DIG.distant walking steps household hh may dig, or -1; searched once a digging ground (household.digAt distant)
function distantTile(st: State, hh: Household, f: Farmstead) {
  const at = hh.digAt!;
  if (at.distant === undefined || (at.distant >= 0 && !diggable(st, hh, f, at.distant, 'clay'))) {
    at.distant = -1;
    const { dist } = bfs(st.w, f.house, DIG.distant, walkable(st.w));
    VB.count.digGround += dist.size;
    for (const t of dist.keys())
      if (diggable(st, hh, f, t, 'clay')) {
        at.distant = t;
        break;
      }
  }
  return at.distant;
}
// ---- ore a furnace waits for (Kim, 27 Dec 2026) ----
// Whether household hh's furnace stands still for want of ore `good`, registered at load by the crafts that smelt (sim/ironwork, sim/copper)
type Waits = (st: State, hh: Household, good: string) => boolean;
const WAITS: Waits[] = [];
function waitedBy(fn: Waits) {
  Rules.atLoad();
  WAITS.push(fn);
}
const waited = (st: State, hh: Household, good: string) => WAITS.some((w) => w(st, hh, good));
// The hours a bloom's ore of kind g still takes household hh from tile t: the loads it lacks, each dug and carried home
const oreHours = (st: State, hh: Household, f: Farmstead, g: Good, t: number) =>
  Math.max(1, stockOf(g) - Stores.heldOf(hh, g)) * (cost(st, t).hours + (2 * hexSteps(st.w, f.house, t)) / SPEED);
// The iron ore household hh leaves lying, of the bog's and the rock's: with both wanted and in reach, the one whose bloom takes more hours,
// so that it mines the rock where that pays and never gathers two halves of a bloom; null with one or none
function leaves(st: State, hh: Household, f: Farmstead, want: Good[], at: DigAt): Good | null {
  const can = (g: Good) => want.includes(g) && at[g] >= 0 && fireHome(st, hh, at[g]);
  if (!can('ore/bog') || !can('ore/iron')) return null;
  return oreHours(st, hh, f, 'ore/iron', at['ore/iron']) <= oreHours(st, hh, f, 'ore/bog', at['ore/bog'])
    ? 'ore/bog'
    : 'ore/iron';
}
// The tile the household would dig next, and its good, or null: the clay a workshop it is to build lacks (28 Dec 2026: ore from a day's walk
// off, for a furnace not built for want of a load of clay by the door), then the ore its furnace waits for (28 Dec 2026: clay, fired to pots as it came
// home, was always the good held least, and no ore was dug), else the good it holds fewer loads of among those it wants and has in reach (a
// rock ore only with the firewood it burns at home).
function digSite(st: State, hh: Household, f: Farmstead): { tile: number; good: Good } | null {
  const want = DUG.filter((g) => wants(st, hh, g));
  if (!want.length) return null;
  const known = hh.digAt;
  const year = Math.floor(today(st) / YEAR_DAYS);
  const stale =
    !known ||
    known.house !== f.house ||
    want.some((g) => (known[g] >= 0 ? !diggable(st, hh, f, known[g], g) : known.year !== year)) ||
    (want.includes('peat') && known.year !== year); // far is read again a year on
  const at = stale ? search(st, hh, f) : known;
  // a ground reached over winter's ice is out of reach once it thaws (Kim, 28 Dec 2026)
  const there = (g: Good) => at[g] >= 0 && canWalk(st, f.house, at[g]);
  // peat first, when the wood is far or summer is ending; else the good it holds fewest loads of
  if (want.includes('peat') && (at.far || cal(st.t).sday >= PEAT.late) && there('peat'))
    return { tile: at.peat, good: 'peat' };
  const passed = leaves(st, hh, f, want, at),
    can = want.filter((g) => g !== 'peat' && g !== passed && fireHome(st, hh, at[g]) && there(g)),
    late =
      can.includes('clay') && Stores.heldOf(hh, 'clay') < clayKept(st, hh)
        ? (['clay'] as Good[])
        : can.filter((g) => waited(st, hh, g));
  let best: Good | null = null;
  for (const g of late.length ? late : can) if (!best || Stores.heldOf(hh, g) < Stores.heldOf(hh, best)) best = g;
  return best ? { tile: at[best], good: best } : null;
}
// ---- digging as a task of the plan (Kim, 14 Dec 2026: "Fix it!", an act on any tile with clay, bog iron or peat, as Fell is on any
// forest: the action always there, the want the head's; n loads dug there, each a trip of the kind dig, carried home) ----
const DIGGING_MAX = 20;
const digKey = (hid: number, tile: number) => `dig:h${hid}:${tile}`; // the rule's own key at that tile: one job, whoever posts it
// Why household hh of farm f may not dig at tile t, or null: a deposit it digs with loads left, ground it may dig, within reachOf steps.
function digWhy(st: State, hh: Household, f: Farmstead, t: number) {
  const g = goodOf(st.w, t);
  if (!g) return 'there is no clay, ore or peat here';
  if (left(st, t) <= 0) return 'it is dug out';
  if (!mayDig(st, hh, f, t)) return "it is another's land";
  if (!reachTiles(st.w, f.house, reachOf(g)).includes(t)) return `it lies beyond ${reachOf(g)} steps of the house`;
  return null;
}
// The digging tasks of household hid's members' plans with loads left.
const diggingTasks = (st: State, hid: number) =>
  plansIn(st, hid).flatMap((pp) =>
    pp.tasks.filter(
      (t) => t.key === undefined && t.kind === 'digging' && t.n !== undefined && t.got !== undefined && t.got < t.n,
    ),
  );
const diggingGoal: GoalKind = {
  noun: 'digging',
  mark: null,
  kinds: ['dig'],
  which: ['dug', 'gone'],
  keyed: true,
  args: (g) => {
    const n = g.n === undefined || g.n === null ? 1 : g.n;
    return Number.isInteger(n) && n >= 1 && n <= DIGGING_MAX
      ? { n, got: 0 }
      : `cannot plan ${g.n} loads of digging (1 to ${DIGGING_MAX})`;
  },
  at: (st: State, hid: number, tile: number, task) => {
    const hh = st.households[hid],
      f = hh.farmstead === null ? null : st.farmsteads[hh.farmstead];
    if (!f || hh.dissolved || !goodOf(st.w, tile)) return null;
    const t = task || taskAt(st, hid, 'digging', tile);
    return { f, hh, tile, n: t ? t.n : 1, got: t ? t.got : 0 };
  },
  none: (tile: number) => `there is no clay, ore or peat at ${tile}`,
  why: (st: State, { f, hh, tile }) => digWhy(st, hh, f, tile),
  steps: (st: State, hid: number, { tile, n, got }) =>
    got < n ? [{ kind: 'dig', n: n - got, from: -Infinity, keys: [digKey(hid, tile)] }] : [],
  gone: (st: State, { n, got, tile }) => (got >= n ? 'dug' : left(st, tile) <= 0 ? 'gone' : null),
  deadline: () => null,
  // a rock ore's trip waits for the firewood it burns
  hold: (st: State, hid: number, { hh, tile }) => (fireHome(st, hh, tile) ? null : ['firewood']),
  // the plan asks its head at once for a trip it would post but has not, so a task added is dug the same day
  ask: (st: State, hid: number, task) =>
    !!task && !st.jobs.has(digKey(hid, task.site)) && fireHome(st, st.households[hid], task.site),
};
goals('sim/dig', { digging: [diggingGoal, 2095] });
// Whether household hh has no pot to cook in and no clay to fire one (VB-2227)
const bare = (st: State, hh: Household) => Stores.heldOf(hh, 'clay') < 1 && Targets.madeOf('cookpot').held(st, hh) < 1;
// A trip to tile t, as it is posted: the loads it is for (on the back one, sim/carts loadsFor), and their hours.
function trip(st: State, hh: Household, t: number, good: string, want: number) {
  const { hours } = cost(st, t),
    n = Carts.loadsFor(hh, good, hours, Math.min(want, left(st, t)));
  return { loads: n, hours: n * hours };
}
// The job kind (sim/kinds registers it as KINDS.dig; its fields are described there): a load a trip, carried home, in the slack.
const KIND = {
  verb: 'Digging',
  go: 'Going to dig',
  name: 'Dig clay, ore or peat',
  at: ['bog'],
  needs: [],
  gives: ['clay', 'ore', 'peat'],
  per: { gives: { peat: () => Goods.bears('peat') } }, // a trip of peat (wants); clay and bog iron a load, not yet read
  label: 'Digging',
  anim: 'hoe',
  hours: DIG.hours,
  hands: 1,
  type: 'upkeep',
  spot: onTile('pit'),
  // peat weighs the pile's shortfall of its goal, as the firewood does, but never less than the upkeep's
  urgency: (st: State, j: Job) => {
    if (j.good === 'clay') return bare(st, st.households[j.farm.household]) ? DIG.bare : DIG.urgency;
    const hh = st.households[j.farm.household];
    if (j.good !== 'peat') return j.good && waited(st, hh, j.good) ? DIG.waited : DIG.urgency;
    const goal = targetOf(st.plans.households.get(hh.id), 'wood').seasons[1],
      free = Stores.fuelFree(st, hh);
    return goal > 0 ? Math.max(DIG.urgency, (goal - free) / goal) : DIG.urgency; // (the player may set a goal of none)
  },
  orders: (j: Job) => (j.good ? [j.good] : []),
  // the load, dug as the work ends (VB-1748): the tile falls by one, and the basket holds what it gave (none if the tile was spent
  // meanwhile, or the stock is full); a trip brings what the back bears of the good (sim/goods weight): a load of clay or ore, three units of peat
  make: (st: State, a: Agent, j: Job, frac: number, hh: Household) => {
    if (!dugGood(j.good)) throw new Error('sim/dig: a digging job names no dug good');
    const planned = !!taskAt(st, hh.id, 'digging', j.site), // a task of the plan digs whatever the stock (Kim: the want is the head's)
      // a cart takes no more than is still wanted, which may be less than when the trip was posted
      short = !planned && wanted(j.good) && wants(st, hh, j.good) ? Math.ceil(lacks(st, hh, j.good)) : 0,
      want = planned || short > 0 || (j.good === 'clay' && distantWanted(st, hh)),
      most = Math.min(Carts.loadsOf(j), short || Infinity);
    // a rock ore's fire-setting burns its firewood from the pile (MINE): without the wood the rock does not crack and nothing is got
    let loads = 0;
    for (; want && loads < most; loads++) {
      const { wood } = cost(st, j.site);
      if (wood > 0 && !(left(st, j.site) > 0 && fireHome(st, hh, j.site))) break;
      if (wood > 0) Stores.take(st, hh, 'wood', wood, 'dig');
      if (!digLoad(st, j.site)) break;
    }
    return loads * Goods.bears(j.good);
  },
  // the household's digging ground: the nearest tile within reach of the good it holds fewest loads of, while it wants one
  available: (st: State, hh: Household, f: Farmstead, c: Cal, post: Post) => {
    // the trips of the digging tasks of its plans, at each task's tile while it may be dug and its firewood is home
    for (const x of diggingTasks(st, hh.id)) {
      const good = goodOf(st.w, x.site);
      if (good && digWhy(st, hh, f, x.site) === null && fireHome(st, hh, x.site))
        post(digKey(hh.id, x.site), x.site, {
          farm: f,
          good,
          ...trip(st, hh, x.site, good, (x.n ?? 1) - (x.got ?? 0)),
        });
    }
    const at = digSite(st, hh, f);
    if (at) {
      const { tile, good } = at;
      post(digKey(hh.id, tile), tile, { farm: f, good, ...trip(st, hh, tile, good, lacks(st, hh, good)) });
    }
    if (distantWanted(st, hh)) {
      const t = distantTile(st, hh, f);
      if (t >= 0 && canWalk(st, f.house, t)) post(`dig:h${hh.id}:${t}`, t, { farm: f, good: 'clay', hours: DIG.hours });
    }
  },
};
// the trips that make their good at the work go on from the world (VB-1749: sim/methods trip)
M_sim_methods.trip(KIND, 'earth', {
  look: 'basket',
  words: 'Carrying the load home',
  setOut: Carts.cartOut,
  // home with the basket: its load into the store
  deliver: (st: State, j: Job, hh: Household, f: Farmstead, a: Agent) => {
    if (Hand.held(a) > 0) {
      if (!dugGood(j.good)) throw new Error('sim/dig: a digging job names no dug good');
      Stores.dug(st, hh, j.good, Hand.held(a));
    }
    if (j.key === digKey(hh.id, j.site))
      goalGot(st, hh.id, 'digging', j.site, Hand.held(a) / Goods.bears(j.good as Good)); // the loads of a digging task counted on it
  },
});
// A save from before VB-736 (or before copper ore was dug, 22 Dec 2026) kept its digging ground under old goods' names: it is searched
// again at the household's next want.
VB.migration(62, (st: State) => {
  for (const hh of st.households) if (hh.digAt && !('ore/copper' in hh.digAt)) hh.digAt = undefined;
});
// PAGE: what it gives the page through the Sim facade (src/sim.ts joins the lists, VB-1944)
const X_PAGE = [['depositLeftNow', 'left']] as const;
jobs('sim/dig', { dig: KIND }, { dig: [500, ['farmAfterPlans', 150]] });
export {
  inReach,
  clayHours,
  distantClay,
  waitedBy,
  clayKept,
  found,
  DIG,
  MINE,
  cost,
  stockOf,
  digWhy,
  DIGGING_MAX,
  KIND,
  GOODS,
  DUG,
  goodOf,
  left,
  nearestDig,
  digLoad,
  mayDig,
  wants,
  digSite,
  X_PAGE as PAGE,
};

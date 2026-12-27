// @sys sim/drying [material]: dried fish (VB-300), the first good of place: a village's reach to fishing water, refreshed when its farms change;
import type { JobKind, GoalKind } from './kinds.ts';
import * as Hand from './hand.ts';
import type { Household, State, Job, Agent, Farmstead, Village, ProjectPlan, PlanStep } from '../types.ts';
import type { Cal } from './rules.ts';
import { onTile } from '../world/grid.ts';
import * as VB from '../vb.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import { on } from './events.ts';
import { FISH, FIELDS, SEASON_DAYS, YEAR, YEAR_DAYS, cal } from './rules.ts';
import { FOODS } from './goods.ts';
import { boatJourney } from './pose.ts';
import { atLoad, afterLoad, byName } from './registry.ts';
import { lastsOf, upkeepArea, structureWorn } from './belongings.ts';
import * as M_sim_methods from './methods.ts';
import { bfs } from './hex.ts';
import { walkable } from './walking.ts';
import { isWater, lakeSizes, ground, landCatch } from './fish.ts';
import { reachTiles } from './walking.ts';
import { plansIn, taskAt, goalGot } from './steps.ts';
import { age, log, atFarm } from './records.ts';
import * as Projects from './projects.ts';
import { declareMaking } from './makings.ts';
import * as Stores from './stores.ts';
import * as Targets from './targets.ts';
import * as Pot from './pot.ts';
import { dailyNeed, floorOf, spareDays } from './hunger.ts';
import { margin } from './spare.ts';
import * as Value from './value.ts';
import { stock, expected } from './fish.ts';
import { kind, jobs, goals } from './tasks.ts';
// The village fields this module owns, declared beside their code (the shared record is src/types.ts's Village; TypeScript merges them).
declare module '../types.ts' {
  interface Village {
    fishing?: any;
  }
}
// The household fields this module owns, declared beside their code (the shared record is src/types.ts's Household; TypeScript merges them).
declare module '../types.ts' {
  interface Household {
    boat: any;
  }
}
// fishing for the drying rack and hanging the catch, a side craft of spring to autumn; the fishing boat, a household's facility on
// a shore built as a project plan (the cook puts dried fish in the winter's pot: sim/pot, VB-119)
// Design: design.md, Goods of place and side crafts (Goods of place, First goods, Side crafts, The fishing boat; Agreed, 10 Nov). Fish are
// split and hung on racks in the dry winds of spring to autumn (stockfish, klippfisk), and keep a year or more: here through winter
// and spring, to the next summer (the good's keepsDays, sim/stores). Nobody travels in a boat (slice 10). VB-301: a boat wants a barrel
// of tar every BOAT.tarYears (sim/tar spends it); untarred that long it fishes at BOAT.leaky of its catch, and after BOAT.lostYears it is lost.
// VB-388 (Kim, 12 Nov): the catch for the pot a household cannot eat before it spoils goes to the rack while the rack has room.
// Herring (Kim, 5 and 6 Dec): fish caught in the sea are herring, which keep only salted: they are not hung on the rack but gutted and
// packed in salt as they are landed, FISH.saltPerHerring a ration, as far as the household's salt goes; the rest is eaten fresh or lost.
// Dried fish and salt herring are one store for the winter's pot (sim/pot) and for the head's target of dried fish.

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/drying', {
  boatLost: { keep: 'generation' }, // a fishing boat lost for want of tar (VB-301)
});

const { hands } = Targets;
// Proposed (VB-300, the orchestrator's starting values for Kim): a household dries enough fish for the winter's fish share of its pot
// (sim/pot's WINTER_FISH, VB-388) over the days without fresh fish (the winter and spring's first FISH.from days, under the ice), in
// whole lots of `lot` rations; it fishes for the rack from spring day FISH.from + 1 to the end of autumn (VB-388: the season of fishing
// for the pot), one catch waiting at a time; splitting and hanging a catch takes `hours` at the rack by the house, at `hang` urgency (as
// salting meat: the catch does not wait), the trip is fishing's (3 hours) at `urgency` (a side craft's, as ale and digging: the
// household's slack). Out of the fishing season the cook puts dried fish in for that share of the pot (sim/pot, VB-119), so it lasts the winter.
const DRY = { lot: 10, hours: 1, hang: 1.6, urgency: 0.5 };
// The fishing boat (design.md, The fishing boat; Agreed, 10 Nov): `hours` of work at the shore, `timber` loads of the village's wood
// felled and carried to it (two trees, at 3 loads a tree as VB-328's timber trip), a trip in it brings `catch` times the bank's (4 rations
// where the bank gives 2). A household with `hands` working hands (14 to 59) may build one, at the start of the drying season.
// Tar (VB-301; design.md, The fishing boat; Agreed, 10 Nov): a boat is tarred as it is built and wants a barrel every `tarYears`;
// untarred that long it leaks and fishes at `leaky` of its catch (4 rations a trip to 2), and untarred `lostYears` it is lost.
const BOAT = { hours: 20, timber: 6, catch: 2, hands: 2, tarYears: 2, leaky: 0.5, lostYears: 4 };
const winterDays = SEASON_DAYS + FISH.from;
VB.counter(
  'fishReach',
  "Tiles within reach of a house searched for fishing water: a village's reach test when it has a new farm, a household's shore " +
    'for a boat (sim/drying; VB-300)',
);
// ---- the village's reach (the reach test, as VB-117's): fishing water (a river, a lake or the sea) next to a bank within FISH.reach
// walking steps of one of its houses. The world's water does not change in play, so the test changes only with the village's farms and
// where their houses stand. ----
// @state village.fishing @cache: {farms, near}: the reach test as of the village's farms (farms: how many it had when tested; near: whether
//   fishing water was in reach of one of their houses); a cache, written only here, tested again when the village has a new farm, and
//   emptied when a house of its moves (sim/camp's placing).
// @notstock village.fishing: land, buildings and their records (fields, meadows, a site's timber)
function nearWater(st: State, house: number) {
  const w = st.w,
    { dist } = bfs(w, house, FISH.reach, walkable(w));
  VB.count.fishReach += dist.size;
  for (const t of dist.keys()) {
    if (w.river[t]) continue;
    for (let k = 0; k < 6; k++) if (isWater(w, w.nb[t * 6 + k])) return true;
  }
  return false;
}
function villageFishes(st: State, v: Village) {
  const n = v.farmsteads.length;
  if (v.fishing && v.fishing.farms === n) return v.fishing.near;
  let near = false;
  for (const id of v.farmsteads)
    if (nearWater(st, st.farmsteads[id].house)) {
      near = true;
      break;
    }
  v.fishing = { farms: n, near };
  return near;
}
on('houseMoved', 'sim/drying', (st: State, { f }) => {
  st.villages[f.village].fishing = undefined;
});
// ---- where a household fishes: from its boat while it lies in reach of the house it was built for, else from its fishing ground ----
// @state household.boat: {tile, water, house, built, tarred, structure} or null: the household's fishing boat, kept on shore tile `tile`
//   by water tile `water`, built for the house on tile `house` (a household that moves leaves it behind), at game hour `built`, last
//   tarred at game hour `tarred` (VB-301; tarred as it is built), its structure at that hour (boatStructure, VB-2137). Written only here.
interface Boat {
  tile: number;
  water: number;
  house: number;
  built: number;
  tarred?: number;
  structure?: number;
}
// Years since the boat was last tarred (read in closed form: no pass ages it).
const untarred = (st: State, b: Boat) => (st.t - (b.tarred ?? b.built)) / YEAR;
// The boat's structure now (VB-2137 part 3): b.structure at its last tarring, worn since at the boat's `lasts` (sim/belongings, 30 years
// kept tarred) times 1 + STRUCTURE.neglect (1 - upkeep), its upkeep the tar's, whole at the tarring and gone in BOAT.lostYears. A boat of
// a save from before reads as whole at its last tarring.
function boatStructure(st: State, b: Boat) {
  const hours = Math.max(0, st.t - (b.tarred ?? b.built));
  return structureWorn(b.structure ?? 1, hours, upkeepArea(1, 1 / (BOAT.lostYears * YEAR), hours), lastsOf('boat'));
}
// The boat is past saving: untarred BOAT.lostYears, or at the end of its structure (the yearly round takes it away; until then nobody
// fishes from it).
const boatGone = (st: State, b: Boat) => untarred(st, b) >= BOAT.lostYears || boatStructure(st, b) <= 0;
// The household's boat is due a barrel of tar: untarred for BOAT.tarYears less `lead` years (tarred in the season before it leaks).
const boatDue = (st: State, hh: Household, f: Farmstead, lead = 0) =>
  !!hh.boat && hh.boat.house === f.house && !boatGone(st, hh.boat) && untarred(st, hh.boat) >= BOAT.tarYears - lead;
// The household's boat is out on a journey to another island (sim/boating): nobody fishes from it.
const boatOut = (st: State, hh: Household) => !!hh.boat && boatJourney(st, hh) !== undefined;
// The household's boat may put out for another island: a sound one for its house, at its shore. Who fishes from it then goes on from the
// bank (catchOf).
const boatAfloat = (st: State, hh: Household, f: Farmstead) =>
  !!hh.boat && hasBoat(st, hh, f) && untarred(st, hh.boat) < BOAT.tarYears && !boatOut(st, hh);
// The shore tile household hh's boat puts out to sea from, or -1 with no boat that goes to sea.
const seaShore = (st: State, hh: Household) =>
  hh.boat && hasBoat(st, hh, st.farmsteads[hh.farmstead]) && st.w.ocean[hh.boat.water] ? hh.boat.tile : -1;
// Household `from`'s boat goes with those who settle over the sea to their new household `to`, which has none: kept from now on shore tile
// `shore` by its house. The shore it was kept on, or -1 with no boat to give.
function boatWith(st: State, from: number, to: number, shore: number) {
  const w = st.w,
    hh = st.households[to],
    b = st.households[from].boat,
    water = [0, 1, 2, 3, 4, 5].map((k) => w.nb[shore * 6 + k]).find((t) => t >= 0 && w.ocean[t]);
  if (!b || hh.boat || water === undefined) return -1;
  hh.boat = { ...b, tile: shore, water, house: st.farmsteads[hh.farmstead].house };
  st.households[from].boat = null;
  return b.tile;
}
// The household's boat is gone: `how` it was lost.
function boatLost(st: State, hh: Household, how: string) {
  if (!hh.boat) return;
  hh.boat = null;
  const f = st.farmsteads[hh.farmstead];
  log(st, `${f.name}'s boat is lost, ${how}.`, { kind: 'boatLost', ...atFarm(f) });
}
function fishingPlace(st: State, hh: Household, f: Farmstead) {
  const b = boatOut(st, hh) ? null : hh.boat;
  if (b && b.house === f.house && !boatGone(st, b))
    return { shore: b.tile, water: b.water, boat: true, leaky: untarred(st, b) >= BOAT.tarYears };
  const g = ground(st, f.house);
  return g ? { shore: g.shore, water: g.water, boat: false, leaky: false } : null;
}
// ---- fishing as a task of the plan (Kim, 11 Dec 2026: an act on a water tile, "fish 3 trips", that ends when they are done) ----
// The bank household hh fishes water tile `water` from: its boat where the boat lies on that water, else the nearest bank (walkable
// land, not a river) next to it within FISH.reach walking steps of the house; or null.
function bankFor(st: State, hh: Household, f: Farmstead, water: number) {
  const b = boatOut(st, hh) ? null : hh.boat;
  if (b && b.house === f.house && !boatGone(st, b) && b.water === water)
    return { shore: b.tile, water, boat: true, leaky: untarred(st, b) >= BOAT.tarYears };
  const w = st.w,
    tiles = reachTiles(w, f.house, FISH.reach);
  for (const t of tiles) {
    if (w.river[t] || isWater(w, t)) continue;
    for (let k = 0; k < 6; k++) if (w.nb[t * 6 + k] === water) return { shore: t, water, boat: false, leaky: false };
  }
  return null;
}
const FISHING_MAX = 20;
const fishKey = (hid: number, water: number) => `fish:h${hid}:w${water}`;
// The fishing tasks of household hid's members' plans with trips left (a goal task at a water tile).
const fishingTasks = (st: State, hid: number) =>
  plansIn(st, hid).flatMap((pp) =>
    pp.tasks.filter(
      (t) => t.key === undefined && t.kind === 'fishing' && t.n !== undefined && t.got !== undefined && t.got < t.n,
    ),
  );
// fishing: n trips from a water tile (the task's tile), each a trip of the kind fish from its bank, its catch home; the trips home are
// counted on the task (goalGot, as the trip delivers). Its jobs are its own by key (`keyed`): the rule's own fishing stays a suggestion.
const fishingGoal: GoalKind = {
  noun: 'fishing',
  mark: null,
  kinds: ['fish'],
  which: ['caught', 'gone'],
  keyed: true,
  args: (g) => {
    const n = g.n === undefined || g.n === null ? 1 : g.n;
    return Number.isInteger(n) && n >= 1 && n <= FISHING_MAX
      ? { n, got: 0 }
      : `cannot plan ${g.n} fishing trips (1 to ${FISHING_MAX})`;
  },
  at: (st: State, hid: number, tile: number, task) => {
    const hh = st.households[hid],
      f = hh.farmstead === null ? null : st.farmsteads[hh.farmstead];
    if (!f || hh.dissolved || !isWater(st.w, tile)) return null;
    const t = task || taskAt(st, hid, 'fishing', tile);
    return { f, hh, tile, n: t ? t.n : 1, got: t ? t.got : 0, bank: bankFor(st, hh, f, tile) };
  },
  none: (tile: number) => `there is no water the household may fish at ${tile}`,
  why: (st: State, { bank, tile }) =>
    !bank
      ? `no bank within ${FISH.reach} steps of the house borders the water at ${tile}`
      : stock(st, tile) < FISH.least
        ? `the water at ${tile} is fished out`
        : null,
  steps: (st: State, hid: number, { tile, n, got }) =>
    got < n ? [{ kind: 'fish', n: n - got, from: -Infinity, keys: [fishKey(hid, tile)] }] : [],
  gone: (st: State, { n, got, bank }) => (got >= n ? 'caught' : bank ? null : 'gone'),
  deadline: () => null,
  hold: (st: State) => (fishing(cal(st.t)) ? null : ['season', 'fishing']),
  // the plan asks its head at once for a trip it would post but has not, so a task added is fished the same day
  ask: (st: State, hid: number, task) => !!task && fishing(cal(st.t)) && !st.jobs.has(fishKey(hid, task.site)),
};
goals('sim/drying', { fishing: [fishingGoal, 2080] });
// A trip's catch, in rations: the bank's (sim/fish, lowering the stock of water that runs down), BOAT.catch times it from a boat, and
// BOAT.leaky of that from a boat untarred too long (VB-301).
// A trip under way as the boat goes out on a journey is fished from the bank.
// `frac`: the share of the trip's hours fished (VB-1748: a trip cut at its work brings what its hours so far have yielded)
const catchOf = (st: State, j: Job, frac = 1) => {
  if (j.water === undefined) throw new Error('a fishing job has no water');
  const from = j.farm?.household,
    boat = j.boat && !(from !== null && from !== undefined && boatOut(st, st.households[from]));
  return landCatch(st, j.water, frac) * (boat ? BOAT.catch * (j.leaky ? BOAT.leaky : 1) : 1);
};
// A fishing trip's worth to its household (sim/value): the catch its water gives now (as catchOf, drawing nothing), in days of
// food, over the trip's hours.
function fishWorth(st: State, j: Job) {
  const hh = st.households[j.farm.household],
    n = j.water === undefined ? 0 : expected(st, j.water) * (j.boat ? BOAT.catch * (j.leaky ? BOAT.leaky : 1) : 1);
  return Value.worth(Value.foodDays(st, hh, n), KINDS.fish.hours);
}
// ---- drying ----
// The fish put by for the winter: dried, and herring salted (sim/pot's).
const kept = (hh: Household) => Pot.driedHeld(hh);
// Herring: a catch from the sea.
const isSea = (st: State, water: number | undefined) => water !== undefined && st.w.ocean[water] === 1;
// The rations of herring the household's salt salts.
const herringSalt = (hh: Household) => Stores.heldOf(hh, 'salt') / FISH.saltPerHerring;
// Up to n rations of herring salted, as far as the household's salt goes: salt and rations booked; returns the rations salted.
function saltHerring(st: State, hh: Household, n: number) {
  const salted = Math.min(n, Stores.heldOf(hh, 'salt') / FISH.saltPerHerring);
  if (!(salted > 1e-9)) return 0;
  Stores.take(st, hh, 'salt', salted * FISH.saltPerHerring, 'salting');
  Stores.put(st, hh, 'salt herring', salted, 'salting');
  return salted;
}
// The dried fish a household wants in store: the winter pot's fish share of its need over the days without fresh fish, in whole lots.
const wanted = (st: State, hh: Household) =>
  Math.ceil((Pot.WINTER_FISH * dailyNeed(st, hh) * winterDays) / DRY.lot - 1e-9) * DRY.lot;
// The drying season: from spring day FISH.from + 1 to the end of autumn (VB-388).
const drying = (c: Cal) => (c.season === 0 && c.sday >= FISH.from) || c.season === 1 || c.season === 2;
// The catch for the pot (sim/kinds' fish): fresh fish (sim/pot), and the fresh fish held beyond what the household eats before it spoils
// (its need over the fish's keeps) laid by the rack, the oldest first, while the drying season is open and the rack has room (the dried
// fish wanted, less what is held and what waits by the rack). One comparison a catch (VB-388).
// It returns the catch (VB-1118: the played pawn's sheet tells it); toRack returns what went to the rack.
function potCatch(st: State, j: Job, hh: Household, n = catchOf(st, j)) {
  Pot.putFresh(st, hh, 'fish', n, 'catch');
  if (drying(cal(st.t))) toRack(st, hh, isSea(st, j.water));
  return n;
}
// `sea`: the catch is herring, salted as it comes in (as far as the salt goes) and not hung
function toRack(st: State, hh: Household, sea = false) {
  const need = dailyNeed(st, hh),
    room = Targets.target(st, hh, 'dried fish') - kept(hh) - Stores.heldOf(hh, 'rackFish');
  let n = Math.min(room, Pot.freshHeld(st, hh, 'fish') - need * (FOODS.fish.keeps ?? 0));
  if (sea) n = Math.min(n, Stores.heldOf(hh, 'salt') / FISH.saltPerHerring);
  if (!(n > 1e-9)) return 0;
  const got = Pot.takeFresh(st, hh, n, sea ? 'salting' : 'drying', 'fish').fish || 0;
  if (!(got > 0)) return 0;
  if (sea) saltHerring(st, hh, got);
  else Stores.put(st, hh, 'rackFish', got, 'drying');
  return got;
}
// ---- the boat's project (VB-123's project plan: one step at the shore, which waits for its timber; sim/building fells it) ----
// The bank nearest the house within FISH.reach walking steps by the sea or a lake of FISH.bigLake tiles or more: {shore, water}, or null.
function boatShore(st: State, house: number) {
  const w = st.w,
    { dist } = bfs(w, house, FISH.reach, walkable(w)),
    size = lakeSizes(w);
  VB.count.fishReach += dist.size;
  for (const t of dist.keys()) {
    // a bank is land, as for a fishing ground (sim/fish): the walk may cross a frozen lake (a populous game, seed 7, year 30: a boat on the ice)
    if (w.river[t] || w.water[t]) continue;
    for (let k = 0; k < 6; k++) {
      const j = w.nb[t * 6 + k];
      if (j >= 0 && w.water[j] === 1 && (w.ocean[j] || size[j] >= FISH.bigLake)) return { shore: t, water: j };
    }
  }
  return null;
}
// VB-393 (Kim, 12 Nov): a boat is built only by a household that can spare it: grain above its floor (which holds the seed reserve)
// and a year's need besides, and BOAT.hands working hands that its fields do not need (FIELDS.perHand fields a hand).
function boatable(st: State, hh: Household, f: Farmstead) {
  const free = hands(st, hh) - Math.ceil(f.fields.length / FIELDS.perHand);
  return free >= BOAT.hands && margin(st, hh, 'pay') >= dailyNeed(st, hh) * YEAR_DAYS;
}
// The uses a household has for a boat beyond fishing (over the sea: sim/visits' suitor), each given at load by the module that knows it:
// what the household would do with a boat put out from shore tile `shore`, in words, or null.
type BoatUse = (st: State, hh: Household, shore: number) => string | null;
const USES = new Map<string, BoatUse>();
const boatUse = (what: string, use: BoatUse) => void (atLoad(), USES.set(what, use));
afterLoad('sim/drying', 0, () => byName(USES)); // in the order of the names, never the load order
// Whether household hh wants a boat to cross the sea: fed (grain above its floor), and one of the uses holds from its shore.
function wantedOver(st: State, hh: Household, f: Farmstead) {
  if (Stores.grainOf(hh) < floorOf(st, hh)) return false;
  const s = boatShore(st, f.house);
  if (!s || !st.w.ocean[s.water]) return false;
  for (const use of USES.values()) if (use(st, hh, s.shore) !== null) return true;
  return false;
}
VB.counter(
  'tarAsk',
  "Farms asked once a year whether a boat is lost for want of tar or a tar pit is begun, and pine tiles of a village's wood walked " +
    'for tar (sim/drying, sim/tar; VB-301)',
);
// At the start of the drying season a boat untarred BOAT.lostYears is lost (VB-301): the yearly round takes it away and tells it. No boat
// is begun here (VB-678): the head weighs one at its look (the making below).
function boatsRot(st: State) {
  for (const v of st.villages)
    for (const id of v.farmsteads) {
      const f = st.farmsteads[id],
        hh = f.household === null ? null : st.households[f.household];
      VB.count.tarAsk++;
      if (hh && hh.boat && boatGone(st, hh.boat)) {
        const old = untarred(st, hh.boat) < BOAT.lostYears;
        hh.boat = null;
        log(
          st,
          `${f.name}'s fishing boat, ${old ? 'grown old' : `untarred for ${BOAT.lostYears} years`}, has rotted and is lost.`,
          {
            kind: 'boatLost',
            ...atFarm(f),
          },
        );
      }
    }
}
// The household has a boat for its house still to be saved.
const hasBoat = (st: State, hh: Household, f: Farmstead) =>
  !!hh.boat && hh.boat.house === f.house && !boatGone(st, hh.boat);
VB.counter(
  'boatAsk',
  'Farms of villages by fishing water asked whether their household begins a boat, once a year (sim/drying; VB-300)',
);
// The boat, a making the head begins through the verb project (VB-678; sim/projects' declare): possible with no boat for the house nor
// one under way, a village wood to fell its timber in, fishing water in the village's reach and a shore by the sea or a large lake in
// the house's; the head weighs it once a year from the start of the drying season, when the fishing is ahead, and wants it with grain
// and hands to spare (boatable), or a use for one over the sea (wantedOver). A small construction, beside any other project (VB-1414).
declareMaking('boat', {
  small: true,
  why: (st: State, hh: Household, f: Farmstead) => {
    const v = st.villages[f.village];
    if (hasBoat(st, hh, f)) return `${f.name} has a fishing boat`;
    if (Projects.underWay(st, hh.id, 'boat')) return `the household has a boat under way`;
    if (!v.wood.length) return `${v.name} has no wood to fell its timber in`;
    if (!villageFishes(st, v) || !boatShore(st, f.house))
      return `${f.name} has no shore by the sea or a large lake in reach`;
    return null;
  },
  begin: (st: State, hh: Household, f: Farmstead) => {
    const s = boatShore(st, f.house);
    if (!s) throw new Error(`${f.name} has no shore by the sea or a large lake in reach to begin a boat on`);
    return {
      water: s.water,
      steps: [{ kind: 'boat', place: s.shore, hours: BOAT.hours, wood: 0, timber: BOAT.timber }],
    };
  },
  look: {
    from: FISH.from,
    want: (st: State, hh: Household, f: Farmstead) => {
      VB.count.boatAsk++;
      const v = st.villages[f.village];
      return !hasBoat(st, hh, f) &&
        v.wood.length &&
        villageFishes(st, v) &&
        (boatable(st, hh, f) || wantedOver(st, hh, f))
        ? {}
        : null;
    },
  },
});
// The boat built: the household's, at the plan's shore; the plan is finished (sim/plans).
function boatBuilt(st: State, j: Job, hh: Household, plan: ProjectPlan, s: PlanStep) {
  const f = st.farmsteads[hh.farmstead];
  if (s.place === undefined || plan.water === undefined) throw new Error(`${f.name}'s boat plan has no shore or water`);
  hh.boat = { tile: s.place, water: plan.water, house: f.house, built: st.t, tarred: st.t, structure: 1 };
}
// The boat is tarred (VB-301; sim/tar spends the barrel).
function boatTarred(st: State, hh: Household) {
  if (!hh.boat) return;
  hh.boat.structure = boatStructure(st, hh.boat); // its long life carried to the tarring
  hh.boat.tarred = st.t;
}
// ---- the job kinds (sim/kinds registers them; their fields are described there) ----
const nearHouse = (dx: number, dy: number) => (st: State, a: Agent, j: Job) => [
  st.w.hx[j.farm.house] + dx + a.ox * 0.3,
  st.w.hy[j.farm.house] + dy + a.oy * 0.2,
];
// Fishing: from spring day FISH.from + 1 to the end of autumn; the water is ice in winter.
const fishing = (c: Cal) => (c.season === 0 && c.sday >= FISH.from) || c.season === 1 || c.season === 2;
// A fisher stands on the bank (j.site) at its edge toward the water j.water, never on the water's tile: 0.4 of the way from the bank's
// centre to the water's, the edge lying at 0.5 (the rule in world/grid: a spot stays on its tile).
const byWater = (st: State, a: Agent, j: Job) => {
  const w = st.w,
    x = w.hx[j.site],
    y = w.hy[j.site];
  if (j.water === undefined) throw new Error(`a fisher's job at tile ${j.site} has no water`);
  return [x + (w.hx[j.water] - x) * 0.4 + a.ox * 0.15, y + (w.hy[j.water] - y) * 0.4 + a.oy * 0.1];
};
const KINDS: Record<string, JobKind> = {
  rackfish: kind({
    words: {
      verb: 'Fishing for the drying rack',
      go: 'Going fishing for the rack',
      name: 'Fish for the rack',
      label: 'Fishing',
    },
    where: {
      at: ['shore'],
      needs: [],
      gives: ['fish'],
      anim: 'fish',
      spot: byWater,
    },
    work: {
      hours: 3,
      hands: 1,
      type: 'foraging',
      // the catch, made as the fishing ends (VB-1748), is laid by the rack, to be split and hung
      accrues: true,
    },
    find: {
      // in the drying season, in a village by fishing water, while the household holds less dried fish than its head's target (by default
      // the dried fish wanted, VB-698) and no catch waits; from the sea, only with the salt for a trip's herring (Kim, 6 Dec)
      available: (st: State, hh: Household, f: Farmstead, c: Cal, post) => {
        if (
          !drying(c) ||
          Stores.heldOf(hh, 'rackFish') > 0 ||
          kept(hh) >= Targets.target(st, hh, 'dried fish') ||
          !villageFishes(st, st.villages[f.village])
        )
          return;
        const g = fishingPlace(st, hh, f);
        if (
          g &&
          isSea(st, g.water) &&
          Stores.heldOf(hh, 'salt') < FISH.trip * (g.boat ? BOAT.catch : 1) * FISH.saltPerHerring
        )
          return;
        if (g)
          post(`rackfish:h${hh.id}:${g.shore}`, g.shore, { farm: f, water: g.water, boat: g.boat, leaky: g.leaky });
      },
    },
    value: {
      urgency: () => DRY.urgency,
    },
    ends: {
      make: (st: State, a: Agent, j: Job, frac) => {
        return catchOf(st, j, frac);
      },
    },
  }),
  dry: kind({
    words: {
      verb: 'Splitting and hanging fish to dry',
      go: 'Going to the drying rack',
      name: 'Hang fish to dry',
      label: 'Drying',
    },
    where: {
      at: ['shore'],
      needs: ['fish'],
      gives: ['dried fish'],
      anim: 'gather',
      spot: nearHouse(18, 4),
    },
    work: {
      hours: DRY.hours,
      hands: 1,
      type: 'household',
    },
    find: {
      available: (st: State, hh: Household, f: Farmstead, c: Cal, post) => {
        if (Stores.heldOf(hh, 'rackFish') > 0) post(`dry:h${hh.id}`, f.house, { farm: f });
      },
    },
    value: {
      urgency: () => DRY.hang,
    },
    ends: {
      done: (st: State, j: Job, hh: Household) => {
        Stores.dry(st, hh);
      },
    },
  }),
  boat: kind({
    words: {
      verb: 'Building a fishing boat',
      go: 'Going to the boat on the shore',
      name: 'Build a fishing boat',
      label: 'Boat',
    },
    where: {
      at: ['shore'],
      needs: ['timber'],
      gives: ['boat'],
      anim: 'mallet',
      spot: onTile('site'),
    },
    work: {
      hours: BOAT.hours,
      hands: 2,
      type: 'wood',
      craft: 'building', // VB-360
      project: true,
    },
    ends: {
      done: (st: State, j: Job, hh: Household) => Projects.stepEnds(st, j, hh, boatBuilt),
    },
  }),
  fish: kind({
    words: {
      verb: 'Fishing',
      go: 'Going fishing',
      name: 'Go fishing',
      label: 'Fishing',
    },
    where: {
      at: ['shore'],
      needs: [],
      gives: ['fish'],
      anim: 'fish',
      spot: byWater,
    },
    work: {
      hours: 3,
      hands: 1,
      type: 'foraging',
      // the catch (twice the bank's from a boat, VB-300) is fresh food, cooked in the pot (sim/pot, VB-119); beyond it, to the rack (VB-388)
      accrues: true,
    },
    find: {
      // in the fishing season, from its boat or the house's fishing ground (sim/drying): one trip, two while spare food is under FISH.secondDays
      available: (st: State, hh: Household, f: Farmstead, c: Cal, post) => {
        if (!fishing(c)) return;
        // the trips of the fishing tasks of its plans, whatever the pot holds (the plan says so), from the bank of each task's water
        for (const t of fishingTasks(st, hh.id)) {
          const g = bankFor(st, hh, f, t.site);
          if (g && stock(st, t.site) >= FISH.least)
            post(fishKey(hh.id, t.site), g.shore, { farm: f, water: t.site, boat: g.boat, leaky: g.leaky });
        }
        if (Pot.fishCovered(st, hh, dailyNeed(st, hh))) return; // none while fresh fish covers 2 days (VB-388)
        const g = fishingPlace(st, hh, f);
        if (!g) return;
        // the key names the bank, so a ground fished out is left for the next one at the following review
        post(`fish:h${hh.id}:${g.shore}`, g.shore, { farm: f, water: g.water, boat: g.boat, leaky: g.leaky });
        if (spareDays(st, hh) < FISH.secondDays)
          post(`fish:h${hh.id}:${g.shore}b`, g.shore, { farm: f, water: g.water, boat: g.boat, leaky: g.leaky });
      },
    },
    value: {
      // its worth (sim/value, Kim 4 Dec): the catch the water holds now in days of food, over the trip
      worth: (st: State, j: Job) => fishWorth(st, j),
    },
    ends: {
      make: (st: State, a: Agent, j: Job, frac) => {
        return catchOf(st, j, frac); // the catch made as the fishing ends (VB-1748)
      },
    },
  }),
};
// Dried fish as a made good (VB-698): its default target the dried fish wanted; its top bound, in a village by fishing water (as last
// tested: the view reads no new test), what the household's spare hours bring at a bank's catch a trip (twice from a boat), each trip
// fished and hung.
Targets.made({
  good: 'dried fish',
  unit: 'ration',
  whole: false,
  need: (st: State, hh: Household) => wanted(st, hh),
  most: (st: State, hh: Household, f: Farmstead, spare: number) => {
    const v = f && st.villages[f.village];
    if (!v || (v.fishing && !v.fishing.near)) return 0;
    return Math.floor((spare * FISH.trip * (hasBoat(st, hh, f) ? BOAT.catch : 1)) / (KINDS.rackfish.hours + DRY.hours));
  },
  held: (st: State, hh: Household) => kept(hh),
});
// the trips that make their good at the work go on from the world (VB-1749: sim/methods trip)
M_sim_methods.trip(KINDS.fish, 'fish', {
  look: 'fish',
  words: 'Carrying the catch home',
  // the catch, for the played pawn's sheet (VB-1118); a trip of a fishing task counted on it
  deliver: (st: State, j: Job, hh: Household, f: Farmstead, a: Agent) => {
    if (j.water !== undefined && j.key === fishKey(hh.id, j.water)) goalGot(st, hh.id, 'fishing', j.water);
    return potCatch(st, j, hh, Hand.held(a));
  },
});
M_sim_methods.trip(KINDS.rackfish, 'fish', {
  look: 'fish',
  words: 'Carrying the catch to the rack',
  // herring is salted as it is landed, what the salt does not reach eaten fresh; other fish wait by the rack to be hung
  deliver: (st: State, j: Job, hh: Household, f: Farmstead, a: Agent) => {
    if (!(Hand.held(a) > 0)) return;
    if (!isSea(st, j.water)) return Stores.put(st, hh, 'rackFish', Hand.held(a), 'catch');
    Pot.putFresh(st, hh, 'fish', Hand.held(a), 'catch');
    const n = Math.min(Hand.held(a), Stores.heldOf(hh, 'salt') / FISH.saltPerHerring);
    if (n > 1e-9) saltHerring(st, hh, Pot.takeFresh(st, hh, n, 'salting', 'fish').fish || 0);
  },
});
const X_PAGE = [['boatUntarred', 'untarred']] as const;
jobs('sim/drying', KINDS, {
  fish: [480, ['farmAfterPlans', 120]],
  rackfish: [600, ['farmAfterPlans', 160]],
  dry: [610, ['farmAfterPlans', 170]],
  boat: 620,
});
export {
  X_PAGE as PAGE,
  DRY,
  BOAT,
  KINDS,
  FISHING_MAX,
  herringSalt,
  villageFishes,
  fishingPlace,
  catchOf,
  potCatch,
  wanted,
  drying,
  boatShore,
  boatUse,
  boatsRot,
  boatAfloat,
  boatLost,
  boatWith,
  seaShore,
  untarred,
  boatDue,
  boatTarred,
  hands,
};

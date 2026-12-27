// @sys sim/stores [material]: food quantities, paid stakes, movements and three-year household and village ledgers, routine movements as yearly totals;
import type { Holder, Household, Pawn, State, Store, Village } from '../types.ts';
import * as VB from '../vb.ts';
import { DAY, YEAR, YEAR_DAYS, TICKS, BREW, PEAT, cal } from './rules.ts';
import { CROPS } from './crops.ts';
import { MATCH } from './roles.ts';
import { emit, on } from './events.ts';
import * as Projects from './projects.ts';
import * as Yields from './yields.ts';
import {
  goodOf,
  dayLoss,
  GRAIN,
  CROP_LIST,
  CROP_GOOD,
  GOOD_CROP,
  isGrain,
  grainGood,
  kindRow,
  baseOf,
  kindIn,
  GOODS,
  stored,
  FOODS,
} from './goods.ts';
import { addFood, takeFood, takeAll, larderOf } from './larder.ts';
import type { PartyKind } from './party.ts';
import type { Tool } from './toolset.ts';
// The data of the events this module emits (sim/events), declared beside their emits (a field's type is the subscribers' contract).
declare module './events.ts' {
  interface EventData {
    storeShort: { type: PartyKind; id: number; good: string };
  }
}
// The village fields this module owns, declared beside their code (the shared record is src/types.ts's Village; TypeScript merges them).
declare module '../types.ts' {
  interface Village {
    grain: any;
    ledger: any[];
    totals: any[];
  }
}
// The pawn fields this module owns, declared beside their code (the shared record is src/types.ts's Pawn; TypeScript merges them).
declare module '../types.ts' {
  interface Pawn {
    stake?: number;
    stakeAt?: Record<number, number>;
  }
}
// The household fields this module owns, declared beside their code (the shared record is src/types.ts's Household; TypeScript merges them).
declare module '../types.ts' {
  interface Household {
    grain: any;
    goods: Record<string, number>; // the counted goods by name, each declaring store 'goods' (sim/goods)
    whetstones: any;
    stone: any;
    ore: Record<string, number>; // the ore heap by kind (VB-736)
    metal: Record<string, number>; // the metal by kind (Kim, 21 Dec 2026: iron under the kinds umbrella)
    ledger: any[];
    totals: any[];
    unthreshed: number[];
    aleSour: number; // the souring ale's tally (spoilAle)
    poured: { t: number; n: number }[];
    spoilt: number;
    threshed?: number;
    sheafCrops?: string[];
    cloth?: number[];
    cookpots?: number[];
    claysets?: number[];
    kettles?: number[];
    ironpots?: number[];
    hangings?: number[];
    peatCut?: any;
  }
}
// reservations, grain by crop, a good by kind (the stone heap by rock, VB-733) and ale brewed, poured and spoiling (VB-305)

const WOOD_LOW = MATCH.urgency.woodLow;

const STAKE_CROP = 'barley';

// The kinds of movement, each with how it is booked: 'entry', an entry of its own in the holder's ledger; 'total', a routine kind (95% of
// movements, VB-204), added to a yearly total per holder, kind and good instead.
const MOVEMENTS: Record<string, 'entry' | 'total'> = {
  harvest: 'entry',
  gift: 'entry',
  keep: 'entry',
  meat: 'entry',
  milk: 'total',
  butter: 'total',
  seed: 'entry',
  meal: 'total',
  seedMeal: 'total',
  cooking: 'total',
  raw: 'total', // grain eaten uncooked (sim/hunger, VB-119)
  spoilage: 'total',
  lying: 'total', // a share of what lies out of a holder's lost after the frost (sim/lying decay, VB-1910), never in its store
  share: 'entry',
  handingOn: 'entry',
  provisions: 'entry',
  away: 'entry', // the pack of a pawn who goes from home, on a journey or to lodge (sim/journeys), and what it carried back into the meals
  start: 'entry', // a new household's first wood (VB-328)
  moving: 'entry', // what a household left lying at its landing when its house moved, and fetched home (sim/camp, VB-1667)
  feast: 'entry', // the food a host lays out at a wedding or a funeral ale, eaten there by those who came (sim/occasions, VB-458)
  brew: 'entry',
  pour: 'entry',
  thresh: 'total',
  grind: 'total', // grain ground to flour on the hand quern (sim/quern, VB-009)
  toll: 'entry', // the toll of 1 in 16 left at another village's mill (sim/mill, VB-093)
  gathering: 'total',
  // debts and dues, trade
  loan: 'entry', // grain lent, and repaid at the harvest (sim/loans, VB-312)
  rent: 'entry', // the avrad of land let, paid at the year's reckoning by the household that works it (sim/paying, VB-034)
  wage: 'entry', // a servant's wage, paid from its master's grain into its stake (sim/service, VB-637)
  sale: 'entry', // timber or firewood sold at a woodpile, and its price paid in grain (sim/woodsale)
  party: 'entry', // a trading party's goods shared out by stake, and its carriers' food paid from the stakes (sim/tradeparty)
  fair: 'entry', // a dealer's load, packed for the fair and put back with what it got there (sim/fair, VB-302)
  // fish, game and the larder
  catch: 'total',
  drying: 'total', // a catch hung on the drying rack, out of the rack's store into the larder (sim/drying, VB-300)
  hunt: 'total', // a roe deer's meat, brought home from a hunt (sim/deer, VB-139)
  salting: 'total', // fresh meat salted or, with no salt, smoked in the larder, and the salt it took (sim/byre, VB-683, VB-700)
  saltboil: 'entry', // salt boiled at a spring and carried home (sim/saltpan, VB-700); it is used up by the salting
  // herds and hay
  milkbite: 'total', // the milk a crowded pasture cost (sim/byre, VB-709), never a movement of goods
  mow: 'total', // hay mown and carried home (sim/meadows, VB-1706)
  fodder: 'total', // hay, and grain to spare, fed to the herds in the stall (sim/fodder, VB-1706)
  droving: 'entry', // hay left with a herd that goes to another household (sim/droving, VB-1706)
  slaughter: 'entry', // the hide of a slaughtered beast of the cattle (sim/byre, VB-911)
  shear: 'entry', // fleeces shorn at the fold (sim/byre, VB-362)
  // wood, in loads
  firewood: 'total', // a firewood trip (VB-328)
  burn: 'total', // the day's burning
  plot: 'entry', // a plot's wood
  timber: 'entry', // timber left over
  felling: 'total', // timber felled in the woods and carried home (sim/wood, VB-1653)
  cutting: 'total', // timber cut into firewood there, out of 'timber' and into 'wood'
  poles: 'entry', // fence poles cut in the village's wood and carried home (sim/ironwork, VB-121)
  mend: 'entry', // a pole used by a mending of the fence
  charburn: 'entry', // charcoal burnt in the village's wood and carried home (sim/charcoal, VB-2246)
  tarburn: 'entry', // a barrel of tar burnt at the household's pit (sim/tar, VB-301)
  tarring: 'entry', // a barrel of tar laid on its house or its boat
  build: 'entry', // what a project plan's step spends, taken from the store when the step is done (sim/projects, VB-123)
  // stone, in loads of 25 stones, clay and ore
  clear: 'entry', // cleared from a field or meadow (VB-332)
  pick: 'entry',
  quarry: 'entry',
  foundation: 'entry', // taken by a stone foundation
  well: 'entry', // a load carried from the heap to the village's well (sim/green, VB-058)
  memorial: 'entry', // a load carved into a memorial stone (sim/memorial, VB-745)
  quern: 'entry', // a load off the heap for a new quern (sim/quern, VB-009)
  mill: 'entry', // stone hewn into millstones (sim/mill, VB-093)
  whet: 'entry', // whetstones cut and set in use (sim/whetstone, VB-743)
  grindstone: 'entry', // a grindstone hewn
  dig: 'entry', // loads of clay and bog iron ore dug into a household's store (sim/dig, VB-359)
  // metal, tools and vessels
  smelt: 'entry', // a bloom smelted at the household's pit, out of bog ore and charcoal (sim/smelting, VB-701)
  mendtools: 'entry', // the iron a mending of its tools takes
  forge: 'entry', // the iron a forging takes, the tool made and the old ironwork's scrap (sim/ironwork, VB-762)
  toolinuse: 'entry', // a tool taken into use (sim/toolset)
  beatpot: 'entry', // an iron cooking pot made of a bloom (sim/ironpot, VB-2229)
  smeltcopper: 'entry', // copper smelted (sim/copper, VB-738)
  beatkettle: 'entry', // a kettle beaten (sim/copper, VB-739)
  wornthrough: 'entry', // a kettle or a hanging worn through
  fire: 'entry', // pots fired at the household's pit (sim/pottery, VB-366)
  breakpots: 'entry', // the share of them that break a year
  fireware: 'entry', // crockery fired (sim/crockery, VB-2226)
  carve: 'entry', // bowls carved
  breakware: 'entry', // a spare clay set put to use
  tilefire: 'entry', // roof tiles fired at the tile kiln (sim/tilery, VB-368)
  stonewalls: 'entry', // stone laid in a building's walls (sim/stonewalls, VB-370)
  layroof: 'entry', // tiles laid on the house (sim/roof, VB-369)
  // cloth and leather
  spin: 'entry', // fleeces spun to yarn (sim/textile, VB-362)
  weave: 'entry', // yarn woven to cloth
  stitch: 'entry', // yarn stitched into a hanging, and the hanging finished (sim/hangings, VB-2280)
  dress: 'entry', // a length of cloth taken for a person's dress (sim/dress, VB-363)
  leather: 'entry', // a hide cut into shoes or harness at home (sim/leather, VB-911)
  wear: 'total', // a day's wear of the household's shoes (sim/leather wearDay, VB-1620)
  carried: 'entry', // the shoes a member takes with them when they move to another household (sim/leather carry)
};
const KINDS = Object.keys(MOVEMENTS),
  ROUTINE = KINDS.filter((k) => MOVEMENTS[k] === 'total');
// The calendar year (as cal(hour).year) of the hour the clock is working through (sim/clock, st.tick): midnight's work belongs to the day it starts.
const yearNow = (st: State) => Math.floor(st.tick / (YEAR * TICKS)) + 1;
// What a holder is, as type tells it.
type HolderKind = 'household' | 'village' | 'pawn';
// Why a store moves: a kind of MOVEMENTS, or {kind, ...} with the reason's detail (a harvest's crop, cloth's grade).
type Why = string | { kind: string; [detail: string]: any };
// Grain by crop: {[crop]: rations}, a take's `into` or a put's parts.
type Parts = Record<string, number>;
// A plan that holds back goods (a standing plan or a project plan): its reservations and their reasons, by good.
type Reserving = { reserved: Record<string, number>; reasons: Record<string, string> };
// The fields of a household's store that hold one count of a good (field's answer, beside grain, the stores by kind and cloth); 'goods':
// the counted goods by name (household.goods), each declaring store 'goods' (sim/goods).
export type CountField = 'goods';
// Adds to the year's total; this year's totals are the last ones, so the search stops at the first earlier year.
function fold(holder: Store, year: number, kind: string, good: string, n: number) {
  const T = holder.totals;
  for (let i = T.length - 1; i >= 0 && T[i].year === year; i--) {
    const x = T[i];
    if (x.kind === kind && x.good === good) {
      x.n += n;
      x.count++;
      return;
    }
  }
  T.push({ year, kind, good, n, count: 1 });
}
function amount(n: number) {
  if (!Number.isFinite(n) || n < 0) throw new Error(`stores: invalid amount ${n}`);
}
function type(holder: Holder): HolderKind {
  if (!holder || ('dissolved' in holder && holder.dissolved)) throw new Error('stores: missing or dissolved holder');
  // A pawn is told by `given` (a person on record has it, no other holder does); anything else is refused.
  if ('farmstead' in holder) return 'household';
  if ('center' in holder) return 'village';
  if ('given' in holder) return 'pawn';
  throw new Error('stores: not a holder');
}
// The store of grain, the ledger and the totals are a household's or a village's, never a pawn's (field gives a pawn 'stake'); these
// two say so to the types (VB-383) and throw where the code never goes.
function storeOf(holder: Holder): Store {
  if ('given' in holder) throw new Error('stores: a pawn keeps no store');
  return holder;
}
function householdOf(holder: Holder): Household {
  if (!('farmstead' in holder)) throw new Error('stores: only a household keeps ' + holder.id);
  return holder;
}
function pawnOf(holder: Holder): Pawn {
  if (!('given' in holder)) throw new Error('stores: only a pawn holds a stake');
  return holder;
}
// What a count field holds (a pawn's stake, a household's store of a good), undefined where nothing was ever put.
const countOf = (holder: Holder, k: CountField | 'stake', good: string) =>
  k === 'stake'
    ? 'given' in holder
      ? holder.stake
      : undefined
    : !('farmstead' in holder)
      ? undefined
      : holder.goods[good];
function villageEntry(v: Village, entry: Record<string, any>) {
  if (!v.ledger) v.ledger = [];
  v.ledger.push(entry);
}
// A movement of nothing is not recorded (VB-239): no ledger entry or yearly total moves 0.
function record(st: State, holder: Holder, good: string, n: number, why: Why, kind = type(holder)) {
  amount(Math.abs(n));
  if (n === 0) return;
  if (good !== GRAIN && GOOD_CROP[good] !== undefined)
    good = GRAIN; // the ledger counts grain whatever its crop
  else if (good.indexOf('/') > 0) good = baseOf(good); // and a good of kinds whatever its kind (VB-733)
  const detail = typeof why === 'string' ? { kind: why } : why,
    booked = detail && MOVEMENTS[detail.kind];
  if (!booked) throw new Error('stores: unknown reason');
  const of = 'given' in holder ? (holder.household === null ? null : st.households[holder.household]) : holder, // kind === 'pawn'
    // a pawn's own stake put back while its household is dissolved (rehomed on a journey, sim/journeys): no ledger of a household gone
    hh = of && 'dissolved' in of && of.dissolved && 'given' in holder ? null : of;
  if ('farmstead' in holder) Yields.book(holder, good, n, detail); // kind === 'household' // the head's remembered yield of each source (VB-767)
  if (hh && kind !== 'pawn' && booked === 'total') fold(hh, yearNow(st), detail.kind, good, n);
  else if (hh) {
    const entry = { ...detail, t: st.t, n, good, ...(kind === 'pawn' ? { pawn: holder.id, stake: true } : {}) };
    if (kind === 'village' && 'center' in holder) villageEntry(holder, entry);
    else {
      if (!hh.ledger) hh.ledger = [];
      hh.ledger.push(entry);
    }
  }
}
// What moved in household hh's stores after hour `t` for one of the reasons `kinds` (none of them routine), as fn(good, n), latest first:
// read from the ledger's end back, so it costs the entries since (sim/surprise).
function movedSince(hh: Household, t: number, kinds: Set<string>, fn: (good: string, n: number) => void) {
  const L = hh.ledger ?? [];
  for (let i = L.length - 1; i >= 0 && L[i].t > t; i--) if (!L[i].stake && kinds.has(L[i].kind)) fn(L[i].good, L[i].n);
}
// The household's stores of one count of a good, by the good (field's answer for a household): a new store is a row here, and every view
// of what a household holds (heldGoods: the stores panel, Kim 10 Dec: each resource stored shown, new ones by themselves) reads this.
// The field of a household's stores that counts a good, as the good declares it (sim/goods `store`), or undefined.
const countField = (good: string) => (GOODS.get(good)?.store ?? undefined) as CountField | undefined;
// Every good household hh holds in its stores, but its grain (grainOf), each [good, amount] with an amount above 0: its counts
// (the goods' `store`, sim/goods), its heaps by kind (stone, whetstones) and its goods by grade. For the page's stores (Kim, 10 Dec).
function heldGoods(hh: Household) {
  const out: [string, number][] = [];
  for (const good of [...stored().map((g) => g.id), 'stone', 'whetstone', ...Object.keys(GRADED)]) {
    const n = heldOf(hh, good);
    if (n > 0) out.push([good, n]);
  }
  for (const heap of ['ore', 'metal'] as const) out.push(...heldKinds(hh, heap)); // by kind: bog ore apart from iron ore, iron from copper
  return out;
}
const COUNTED_AS = new Map<string, StoreField>(); // lint-allow: the field of a household that counts each good, worked out once
type StoreField = CountField | 'stake' | 'grain' | KindField | GradedField;
function field(holder: Holder, good: string, kind = type(holder)): StoreField {
  if (kind !== 'household') return fieldOf(good, kind);
  let f = COUNTED_AS.get(good);
  if (f === undefined) COUNTED_AS.set(good, (f = fieldOf(good, kind)));
  return f;
}
function fieldOf(good: string, kind: ReturnType<typeof type>): StoreField {
  if (isGrain(good)) return kind === 'pawn' ? 'stake' : 'grain';
  if (kind === 'household') {
    if (good === 'stone' || baseOf(good) === 'stone') return 'stone'; // the stone heap (VB-332), by rock (VB-733)
    if (baseOf(good) === 'whetstone') return 'whetstones'; // the spare whetstones, by kind (VB-743)
    if (good === 'ore' || baseOf(good) === 'ore') return 'ore'; // the ore heap, by kind (VB-736)
    if (good === 'metal' || baseOf(good) === 'metal') return 'metal'; // the metal, by kind (Kim, 21 Dec 2026)
    const by = gradedField(good); // cloth and cooking pots, by grade
    if (by !== undefined) return by;
    const f = countField(good);
    if (f !== undefined) return f;
  }
  throw new Error(`stores: ${kind} cannot hold ${good}`);
}
// ---- grain by crop (VB-347; design.md, Goods, recipes and facilities: goods in subtypes): a household's and a village's grain is
// {[crop]: rations}, a crop of CROPS each, a row with seed (fallow is a course, not a grain; VB-348) (none held: no key, or 0). The good
// 'grain/<crop>' is one crop's grain, 'grain' any crop's: a take of 'grain' falls on each crop in proportion to what is held of it
// (takeSpare: to what is held of it above its reservation), and a put of 'grain' names its crops, as a take's `into` gave them. The
// ledger counts grain as 'grain' whatever its crop. A pawn's stake is one number of no crop; it goes into a store as STAKE_CROP (VB-352
// gives stakes and starts their crops).
// @state household.goods, unthreshed, ledger, totals, spoilt, village.ledger, totals, pawn.stake: written here; described with
//   st.households[], st.villages[] and st.pawns[] (sim/scenarios)
// @state plan.reasons: see plan.reserved
// @state household.grain, village.grain: {[crop]: rations >= 0}, crops of CROPS; their sum, grainOf, is the grain the readers see
// The grain a household or a village holds, of every crop or of one (VB-347): the one reader of the store's grain. Allocates nothing; the
// crops are added in CROPS' order, so that grain of one crop is its number itself.
function grainOf(holder: Store, crop?: string) {
  const g = holder.grain;
  if (crop !== undefined) return g[crop] || 0;
  let n = 0;
  for (let i = 0; i < CROP_LIST.length; i++) {
    const x = g[CROP_LIST[i]];
    if (x !== undefined) n += x;
  }
  return n;
}
// The grain a holder has beyond its seed (and what else it holds back of it), 0 when it has less: what may be eaten, packed or ground.
// How much it can spare for another purpose is sim/spare's to say.
const aboveSeed = (st: State, holder: Store) => Math.max(0, grainOf(holder) - reserved(st, holder, 'grain'));
// Grain by crop as a take's `into` gave it, or as a constructor names it: an object of crops of CROPS, each a number >= 0.
const partsOk = (parts: unknown): parts is Parts =>
  !!parts &&
  typeof parts === 'object' &&
  Object.entries(parts).every(([c, x]) => CROP_GOOD[c] && x >= 0 && x < Infinity);
const partsSum = (parts: Parts) => {
  let n = 0;
  for (const c of CROP_LIST) if (parts[c] !== undefined) n += parts[c];
  return n;
};
// Explicit writes keep the ownership scan aware of every stored quantity.
const setStake = (p: Pawn, n: number) => {
  p.stake = n;
};
const setHouseholdGrain = (hh: Household, crop: string, n: number) => {
  hh.grain[crop] = n;
};
const setVillageGrain = (v: Village, crop: string, n: number) => {
  v.grain[crop] = n;
};
const setGrain = (holder: Store, crop: string, n: number) =>
  'center' in holder ? setVillageGrain(holder, crop, n) : setHouseholdGrain(holder, crop, n);
// ---- a good by kind (VB-733; design.md, The metals and the stones: Kind in state; design.md, "A good, its material and its kind"): a store of a good
// with kinds is
// {[kind]: n}, as grain is by crop (none held: no key, or 0). A put names the kind ('stone/granite'); a take of a kind takes it; a take of
// the good, any kind, falls on the kind of least customary worth first (the registry's `cheapest`; D13: a head spends the common stone
// and keeps the one with a use of its own). The ledger counts the good whatever its kind. Today the household's stone heap alone.
// @state household.stone: {[rock]: loads >= 0}, rocks of the good 'stone' (sim/goods): the stone heap, a load of 25 stones (VB-332) by
//   the rock it is of (VB-733); its sum, heldOf(hh, 'stone'), is what the foundation and the well read
// @state household.ore: {[kind]: loads >= 0}, the ore heap by kind of the good 'ore' (sim/goods: bog, iron, copper, tin, leadSilver), dug
//   by sim/dig (VB-359, VB-736) and smelted by sim/ironwork; {} until the first put
// @state household.metal: {[kind]: blooms or bars >= 0}, the metal by kind of the good 'metal' (sim/goods: iron, copper, tin, lead,
//   bronze; Kim, 21 Dec 2026), smelted by sim/ironwork and spent on mending tools; {} until the first put
type KindField = 'stone' | 'whetstones' | 'ore' | 'metal';
const isKindField = (k: string): k is KindField => k === 'stone' || k === 'whetstones' || k === 'ore' || k === 'metal';
const setStone = (hh: Household, kind: string, n: number, k: KindField = 'stone') => {
  if (k === 'stone') hh.stone[kind] = n;
  else if (k === 'whetstones') (hh.whetstones ||= {})[kind] = n;
  else if (k === 'ore') (hh.ore ||= {})[kind] = n;
  else (hh.metal ||= {})[kind] = n;
};
// What household hh holds of each kind of a good of kinds ('stone', 'ore', 'metal'): [good/kind, n] for each kind it holds any of.
function heldKinds(hh: Household, good: 'stone' | 'ore' | 'metal') {
  const store: Record<string, number> = (good === 'stone' ? hh.stone : good === 'ore' ? hh.ore : hh.metal) || NONE,
    out: [string, number][] = [];
  for (const kind in store) if (store[kind] > 1e-9) out.push([good + '/' + kind, store[kind]]);
  return out;
}
// The fields that are a store by kind, and the good each is of (VB-743: the spare whetstones beside the stone heap).
// @state household.whetstones: {[kind]: whole pieces >= 0}, the household's spare whetstones by kind (slate, sandstone); the one in use is
//   household.whetstone (sim/whetstone)
const NONE = Object.freeze({});
const BY_KIND: Record<KindField, string> = { stone: 'stone', whetstones: 'whetstone', ore: 'ore', metal: 'metal' };
// A save from before VB-733 held the heap as one number of no rock: it becomes granite, the commonest kind. One from before VB-736 held
// its bog ore as a counted good, goods.bogOre: it moves into the ore heap as 'ore/bog', so that no load vanishes. One from before 21 Dec
// 2026 held its iron as a counted good, goods.iron: it moves into the metal as 'metal/iron'.
function heapsLoaded(st: State) {
  for (const hh of st.households) {
    if (typeof hh.stone === 'number') hh.stone = hh.stone > 0 ? { granite: hh.stone } : {};
    if (!hh.ore) hh.ore = {};
    if (hh.goods && hh.goods.bogOre !== undefined) {
      if (hh.goods.bogOre > 0) hh.ore.bog = (hh.ore.bog || 0) + hh.goods.bogOre;
      delete hh.goods.bogOre;
    }
    if (!hh.metal) hh.metal = {};
    if (hh.goods && hh.goods.iron !== undefined) {
      if (hh.goods.iron > 0) hh.metal.iron = (hh.metal.iron || 0) + hh.goods.iron;
      delete hh.goods.iron;
    }
  }
}
// What a household's store holds of its food beside the threshed grain (grainOf), in rations: its flour, its cooked meals, and the
// sheaves in its barn (grain once threshed). sim/foodneed's foodSum adds them, with the larder and the fresh food, into the one reading
// of a household's food; nobody else reads the fields.
// The lots of `crop`'s sheaves waiting in the barn to be threshed (sim/projectview: the threshing still owed)
const sheafLots = (hh: Household, crop: string) =>
  (hh.unthreshed || []).filter((_, i) => (hh.sheafCrops ? hh.sheafCrops[i] : 'barley') === crop).length;
function sheavesOf(hh: Household) {
  let n = 0;
  if (hh.unthreshed) for (let i = 0; i < hh.unthreshed.length; i++) n += +hh.unthreshed[i] || 0;
  return n;
}
// The fuel pile in wood loads: the woodpile less what a project plan holds back, and the peat held at PEAT.worth (VB-367). The one
// reading of fuel on hand: sim/wood, sim/dig, sim/outlook and sim/reasons ask it.
// What a household may use of a good now: what it holds less what its plans hold back (a project's wood, the seed).
const freeOf = (st: State, hh: Household, good: string) => heldOf(hh, good) - reserved(st, hh, good);
// The fuel a household may burn, in firewood's units: its free wood and its peat at PEAT.worth (Kim 14 Dec: peat is a resource like all
// others). Every 'enough firewood?' question reads this (the season's target, the project menu, the plan strip, the peat diggers).
const fuelFree = (st: State, hh: Household) =>
  hh.goods.wood - reserved(st, hh, 'wood') + PEAT.worth * (hh.goods.peat || 0);
// What a holder's single store holds of a good: of a good with kinds, of one kind ('stone/granite') or of all ('stone'). Grain is read by
// grainOf. Allocates nothing.
function heldOf(holder: Holder, good: string) {
  const k = field(holder, good);
  if (isGraded(k)) return gradedHeld(householdOf(holder), good);
  if (k === 'grain') return storeOf(holder).grain || 0; // read by grainOf, not here
  if (!isKindField(k)) return countOf(holder, k, good) || 0;
  const store: Record<string, number> = householdOf(holder)[k] || NONE;
  if (good !== BY_KIND[k]) return store[kindIn(good) || ''] || 0;
  let n = 0;
  for (const kind in store) n += store[kind];
  return n;
}
// Takes up to n of a good with kinds: of its kind, or of any, the least worth first.
function takeKinds(holder: Household, good: string, n: number, k: KindField = 'stone') {
  const store: Record<string, number> = holder[k] || NONE; // the store by kind (field: 'stone', 'whetstones', 'ore' or 'metal')
  if (good !== BY_KIND[k]) {
    const kind = kindIn(good) || '',
      got = Math.min(store[kind] || 0, n);
    if (got > 0) setStone(holder, kind, store[kind] - got, k);
    return got;
  }
  let got = 0;
  for (const kind of goodOf(BY_KIND[k]).cheapest) {
    if (got >= n) break;
    const x = Math.min(store[kind] || 0, n - got);
    if (x > 0) setStone(holder, kind, store[kind] - x, k);
    got += x;
  }
  return got;
}
// All of household hh's hay, out of its barn and returned: taken with a reason while it lives, and from a household already dissolved
// (its herds passed at its end, sim/droving passHerds) set to none, as its close counted what it held (VB-1706)
function takeHay(st: State, hh: Household, why: Why) {
  const n = hh.goods.hay || 0;
  if (!(n > 0)) return 0;
  if (!hh.dissolved) return take(st, hh, 'hay', n, why);
  hh.goods.hay = 0;
  return n;
}
// @state household.goods: {good: count}, a household's counted goods by name (every good sim/goods declares with store 'goods'): meals
//   (rations cooked, sim/pot) and flour (ground on the quern, VB-009, sim/quern; cooked, sim/pot), wood (the woodpile, VB-328, in its
//   units; a newly formed household starts with none, sim/membership) and timber (loads felled and carried home, not yet cut into
//   firewood, VB-1653, sim/wood), hay (the barn's, VB-1706: carried home by sim/meadows, fed and spoilt by sim/byre, left by sim/droving
//   and sim/camp), peat (units held, wet or dry, VB-367; a unit burns as PEAT.worth of wood), salt (measures, boiled at a spring,
//   sim/saltpan, used by the salting, sim/byre), tar (barrels, sim/tar), hide (sim/deer, sim/byre; cut by sim/leather), pot (fired at the
//   pit, sim/pottery), iron (blooms, sim/smelting, used by mending), poles (fence poles, sim/ironwork), clay (loads dug, sim/dig),
//   wool (fleeces, sim/byre; spun, sim/textile), yarn (hanks, sim/textile), fish (rations of the catch laid by the drying rack, waiting to
//   be split and hung, VB-300, sim/drying), shoes (pairs by the wear left, sim/leather's count, VB-911: put when cut, taken by wear, moved
//   with their wearers, VB-1620; absent for a household placed at the start until its first day's wear, 0 for one formed later); clay,
//   tar, hide, wool and fish 0 at the start, the others absent (none) until first put
// The goods kept by grade of workmanship (VB-761): each in a field of its own, five whole counts in the order of sim/workmanship's grades
// (shoddy to masterwork), undefined (none) until the first put. A put names the grade in its reason ({kind, grade}; sound when none); a
// take that names a grade spends that one, else the least worth first (custom's worth rises with the grade).
// @state household.cloth: lengths of woollen cloth by grade (VB-362: a length draws its grade at the weaving)
// @state household.cookpots: spare cooking pots by grade (VB-2223: a pot keeps its potter's grade when it changes hands)
// @state household.claysets: spare sets of clay crockery by grade (VB-2226)
// @state household.kettles: copper kettles by grade, the one in use among them (VB-739)
// @state household.spareTools: {[tool]: spare iron tools by grade} (sim/toolset; VB-2243), the ones in use not among them
// @state household.ironpots: iron cooking pots by grade, the one in use among them (VB-2229)
// @state household.hangings: embroidered hangings by grade (sim/hangings, VB-2280)
const GRADED = Object.freeze({
  cloth: 'cloth',
  cookpot: 'cookpots',
  'crockery/clay': 'claysets',
  kettle: 'kettles',
  'cookpot/iron': 'ironpots',
  hanging: 'hangings',
  'tool/ploughshare': 'spareTools',
  'tool/spade': 'spareTools',
  'tool/sickle': 'spareTools',
  'tool/scythe': 'spareTools',
  'tool/axe': 'spareTools',
} as const);
type GradedField = (typeof GRADED)[keyof typeof GRADED];
const gradedField = (good: string): GradedField | undefined =>
  Object.hasOwn(GRADED, good) ? GRADED[good as keyof typeof GRADED] : undefined;
const isGraded = (k: string): k is GradedField =>
  k === 'cloth' ||
  k === 'cookpots' ||
  k === 'claysets' ||
  k === 'kettles' ||
  k === 'ironpots' ||
  k === 'hangings' ||
  k === 'spareTools';
// The counts by grade household hh holds of a graded good, or undefined: a field of its own, but the tools', which are in one, by tool
const gradesOf = (hh: Household, good: string): number[] | undefined => {
  const k = gradedField(good);
  if (k === undefined) return undefined;
  return k === 'spareTools' ? hh.spareTools?.[toolIn(good)] : hh[k];
};
const toolIn = (good: string) => good.slice('tool/'.length) as Tool;
function gradedHeld(hh: Household, good: string) {
  const c = gradesOf(hh, good);
  return c ? c[0] + c[1] + c[2] + c[3] + c[4] : 0;
}
// Adds n (below 0: takes) to a good's count of grade g; each field written by its name, for the owners' scan
function addGrade(hh: Household, good: string, g: number, n: number) {
  const k = gradedField(good);
  if (k === 'spareTools') {
    if (!hh.spareTools) hh.spareTools = {};
    (hh.spareTools[toolIn(good)] ||= [0, 0, 0, 0, 0])[g] += n;
  } else if (k === 'cloth') {
    if (!hh.cloth) hh.cloth = [0, 0, 0, 0, 0];
    hh.cloth[g] += n;
  } else if (k === 'claysets') {
    if (!hh.claysets) hh.claysets = [0, 0, 0, 0, 0];
    hh.claysets[g] += n;
  } else if (k === 'kettles') {
    if (!hh.kettles) hh.kettles = [0, 0, 0, 0, 0];
    hh.kettles[g] += n;
  } else if (k === 'ironpots') {
    if (!hh.ironpots) hh.ironpots = [0, 0, 0, 0, 0];
    hh.ironpots[g] += n;
  } else if (k === 'hangings') {
    if (!hh.hangings) hh.hangings = [0, 0, 0, 0, 0];
    hh.hangings[g] += n;
  } else {
    if (!hh.cookpots) hh.cookpots = [0, 0, 0, 0, 0];
    hh.cookpots[g] += n;
  }
}
function putGraded(hh: Household, good: string, n: number, why: Why) {
  const g = typeof why === 'object' && why.grade != null ? why.grade : 1;
  if (!(Number.isInteger(g) && g >= 0 && g < 5)) throw new Error(`stores: ${good} of no grade ${g}`);
  addGrade(hh, good, g, n);
}
function takeGraded(hh: Household, good: string, n: number, why: Why) {
  const c = gradesOf(hh, good),
    only = typeof why === 'object' && why.grade != null ? why.grade : null;
  let got = 0;
  for (let g = 0; g < 5 && got < n && c; g++) {
    if (only !== null && g !== only) continue;
    const x = Math.min(c[g], n - got);
    addGrade(hh, good, g, -x);
    got += x;
  }
  return got;
}
// Whether household hh holds a piece of grade g of a good kept by grade
const holdsGrade = (hh: Household, good: string, g: number) => {
  const c = gradesOf(hh, good);
  return !!c && c[g] >= 1;
};
// The pieces of grade g or better household hh holds of a good kept by grade
function heldFrom(hh: Household, good: string, g: number) {
  const c = gradesOf(hh, good);
  let n = 0;
  if (c) for (let i = g; i < 5; i++) n += c[i];
  return n;
}
// The best grade household hh holds of a good kept by grade, or -1 for none
// How many pieces of grade g of a graded good household hh holds (0 for a good not graded)
function gradeHeld(hh: Household, good: string, g: number) {
  const c = gradesOf(hh, good);
  return c ? c[g] || 0 : 0;
}
function bestGrade(hh: Household, good: string) {
  const c = gradesOf(hh, good);
  if (c) for (let g = 4; g >= 0; g--) if (c[g] > 0) return g;
  return -1;
}
function set(holder: Holder, good: string, n: number, kind: string) {
  if (kind === 'pawn') return setStake(pawnOf(holder), n);
  const hh = householdOf(holder); // field holds no other good of a village's
  hh.goods[good] = n;
}
// VB-249: a store crossing a target wakes its household's plan for a review (sim/plans reads and clears the flag, at most one such review
// a day): the grain above the seed reserve running out or coming back, sheaves coming into an empty barn. The one call from the stores
// to the plans is this flag.
// @state plan.dirty: true when a store of the plan's household crossed a target since the plan's last review, or the player's plan
//   asked for work its head posts at a review, or animals were marked for slaughter (the event planAsks, VB-1661); set only here.
function wake(st: State, hh: Holder) {
  const plan = st.plans && st.plans.households.get(hh.id);
  if (plan) plan.dirty = true;
}
// A share of a load lying out lost after the frost (sim/lying decay, VB-1910): booked to its owner as a store's spoilage is, a routine
// total, under its own reason (lying: nothing is taken from a store, it was never in one, so the food account reads no movement of
// a store in it). Nobody's, once its household is gone.
on('lyingSpoilt', 'sim/stores', (st: State, { owner, good, n }) => {
  const holder = owner.type === 'village' ? st.villages[owner.id] : st.households[owner.id];
  if (holder && !holder.dissolved) record(st, holder, good, -n, 'lying', owner.type);
});
// A start's hay in the barn (sim/herds startHay, VB-1706): what it held before is replaced by the start's.
on('hayStart', 'sim/stores', (st: State, { household, n }) => {
  const hh = st.households[household];
  if ((hh.goods.hay || 0) > 0) take(st, hh, 'hay', hh.goods.hay, 'start');
  put(st, hh, 'hay', n, 'start');
});
// The player's plan asks its head for work the head's rule posts at a review (sim/controller, the event planAsks: a firewood task's
// cutting, VB-1661): the plan is woken as by a store crossing a target, the stores it reads having changed since its review.
on('planAsks', 'sim/stores', (st: State, { household }) => {
  const hh = household === null ? null : st.households[household];
  if (hh && !hh.dissolved) wake(st, hh);
});
function crossed(st: State, holder: Store, kind: HolderKind, before: number) {
  if (kind !== 'household' || !st.plans) return;
  const r = reserved(st, holder, GRAIN);
  if (before > r !== grainOf(holder) > r) wake(st, holder);
}
// Puts n of a good. Grain: 'grain/<crop>' into its crop; 'grain' by `parts` ({[crop]: n}, summing to n: a take's `into`); a stake: any crop.
function put(st: State, holder: Holder, good: string, n: number, why: Why, parts?: Parts) {
  amount(n);
  const kind = type(holder),
    k = field(holder, good, kind);
  if (k === GRAIN) {
    if (good === GRAIN && !(partsOk(parts) && Math.abs(partsSum(parts) - n) <= 1e-9 * Math.max(1, n))) {
      throw new Error('stores: grain is put by its crops');
    }
    const store = storeOf(holder),
      before = grainOf(store);
    record(st, holder, good, n, why, kind);
    if (good !== GRAIN) setGrain(store, GOOD_CROP[good], (store.grain[GOOD_CROP[good]] || 0) + n);
    else if (parts) for (const c of CROP_LIST) if (parts[c] > 0) setGrain(store, c, (store.grain[c] || 0) + parts[c]);
    crossed(st, store, kind, before);
    return n;
  }
  if (isKindField(k)) {
    const row = kindRow(BY_KIND[k], kindIn(good) || ''),
      hh = householdOf(holder);
    if (!row) throw new Error('stores: ' + BY_KIND[k] + ' is put by its ' + (k === 'stone' ? 'rock' : 'kind'));
    record(st, holder, good, n, why, kind);
    setStone(hh, row.kind, ((hh[k] && hh[k][row.kind]) || 0) + n, k);
    return n;
  }
  if (isGraded(k)) {
    record(st, holder, good, n, why, kind);
    putGraded(householdOf(holder), good, n, why);
    return n;
  }
  const before = countOf(holder, k, good) || 0;
  record(st, holder, good, n, why, kind);
  set(holder, good, before + n, kind);
  if (kind === 'pawn') stakeIn(st, pawnOf(holder), n);
  return n;
}
// Takes up to n of a good and says how much it got. Grain: 'grain/<crop>' from its crop, 'grain' from each crop in proportion to what is
// held of it; `into`, when given, has the amounts by crop added (a pawn's stake gives STAKE_CROP).
// `how` (a take of 'grain' only, VB-352): 'seedFirst' gives a field's seed of each crop above its reservation before the rest (a start in
// life, settlers' provisions); 'seedLast' eats reserved seed the crop with most of it first, the last field's seed of each crop last of all.
function take(st: State, holder: Holder, good: string, n: number, why: Why, into?: Parts, how?: string) {
  amount(n);
  const kind = type(holder),
    k = field(holder, good, kind);
  if (k === GRAIN) return takeGrain(st, storeOf(holder), good, n, why, into, kind, false, undefined, how);
  if (isKindField(k)) {
    if (good !== BY_KIND[k] && !kindRow(BY_KIND[k], kindIn(good) || ''))
      throw new Error('stores: unknown kind ' + good);
    const got = takeKinds(householdOf(holder), good, n, k);
    record(st, holder, good, -got, why, kind);
    if (got > 0) {
      short(st, holder, kind, BY_KIND[k], heldOf(holder, BY_KIND[k]));
      // a plan that reserves the kind itself ('metal/iron': a smithy's or a mill's iron) is reviewed for that kind
      if (good !== BY_KIND[k]) short(st, holder, kind, good, heldOf(holder, good));
    }
    return got;
  }
  if (isGraded(k)) {
    const got = takeGraded(householdOf(holder), good, n, why);
    record(st, holder, good, -got, why, kind);
    return got;
  }
  const before = countOf(holder, k, good) || 0,
    got = Math.min(before, n);
  record(st, holder, good, -got, why, kind);
  set(holder, good, before - got, kind);
  if (kind === 'pawn') stakeOut(pawnOf(holder), got, before);
  const after = countOf(holder, k, good);
  if (got > 0) short(st, holder, kind, good, after);
  // a woodpile that falls under the low mark wakes the head (VB-466: the day is allotted anew, and a hand may be called to the woods)
  if (kind === 'household' && good === 'wood' && before >= WOOD_LOW && (after ?? Infinity) < WOOD_LOW) wake(st, holder);
  if (into && k === 'stake') into[STAKE_CROP] = (into[STAKE_CROP] || 0) + got;
  return got;
}
// Takes up to n of a household's unreserved grain, whatever its crop (the cook, the meal, the brewer): by what each crop holds above its reservation.
// `skip`: a crop left out (the pot's grain is not its pulses, VB-349).
function takeSpare(st: State, hh: Household, n: number, why: Why, into?: Parts, skip?: string) {
  amount(n);
  if (type(hh) !== 'household') throw new Error("stores: spare grain is a household's");
  return takeGrain(st, hh, GRAIN, n, why, into, 'household', true, skip);
}
function takeGrain(
  st: State,
  holder: Store,
  good: string,
  n: number,
  why: Why,
  into: Parts | undefined,
  kind: HolderKind,
  spare: boolean,
  skip?: string,
  how?: string,
) {
  const before = grainOf(holder);
  let got;
  if (good !== GRAIN) {
    const c = GOOD_CROP[good],
      x = holder.grain[c] || 0;
    got = Math.min(x, n);
    setGrain(holder, c, x - got);
    if (into) into[c] = (into[c] || 0) + got;
  } else {
    got = Math.min(before - (skip ? holder.grain[skip] || 0 : 0), n);
    if (how === 'seedFirst') seedFirst(st, holder, got, into);
    else if (how === 'seedLast') seedLast(holder, got, into);
    else split(st, holder, got, spare, into, skip);
  }
  record(st, holder, good, -got, why, kind);
  crossed(st, holder, kind, before);
  if (got > 0) short(st, holder, kind, GRAIN, grainOf(holder));
  return got;
}
// A crop's weight in a take of 'grain': what is held of it, or what is held above its reservation.
const weight = (st: State, holder: Store, c: string, spare: boolean, skip?: string) => {
  const x = c === skip ? 0 : holder.grain[c] || 0; // a crop not held is not asked for its reservation
  return spare && x > 0 ? Math.max(0, x - reserved(st, holder, CROP_GOOD[c])) : x;
};
// Takes n (at most what is held) from the crops by their weights; the last crop with weight takes what is left, so that one crop gives
// exactly n, and what the weights could not place is taken from the crops in order. Allocates nothing but `into`.
function split(st: State, holder: Store, n: number, spare: boolean, into?: Parts, skip?: string) {
  let total = 0,
    last = -1;
  for (let i = 0; i < CROP_LIST.length; i++) {
    const w = weight(st, holder, CROP_LIST[i], spare, skip);
    if (w > 0) {
      total += w;
      last = i;
    }
  }
  if (last < 0) {
    if (spare) split(st, holder, n, false, into, skip);
    return;
  }
  let left = n;
  for (let i = 0; i <= last; i++) {
    const c = CROP_LIST[i],
      w = weight(st, holder, c, spare, skip),
      x = holder.grain[c];
    if (w > 0) left -= takeCrop(holder, c, i === last ? Math.min(x, left) : Math.min(x, left, (n * w) / total), into);
  }
  for (let i = 0; i < CROP_LIST.length && left > 0; i++) {
    if (CROP_LIST[i] === skip) continue;
    left -= takeCrop(holder, CROP_LIST[i], Math.min(holder.grain[CROP_LIST[i]] || 0, left), into);
  }
}
// A field's seed of each crop held above its reservation, in the order of CROP_LIST, up to n; the rest by the crops' weights.
function seedFirst(st: State, holder: Store, n: number, into?: Parts) {
  let left = n;
  for (const c of CROP_LIST) {
    const x = holder.grain[c] || 0;
    if (left > 0 && x > 0)
      left -= takeCrop(
        holder,
        c,
        Math.min(left, CROPS[c].seed ?? 0, Math.max(0, x - reserved(st, holder, CROP_GOOD[c]))), // a grain's crop has seed
        into,
      );
  }
  if (left > 0) split(st, holder, left, false, into);
}
// Seed eaten in hunger: first what each crop holds above its last field's seed, the crop with most of it first, then the last fields' seed,
// the crop with most first.
function seedLast(holder: Store, n: number, into?: Parts) {
  let left = n;
  for (const keep of [true, false]) {
    const order = CROP_LIST.filter((c) => holder.grain[c] > 0).sort(
      (a, b) => over(holder, b, keep) - over(holder, a, keep) || (a < b ? -1 : 1),
    );
    for (const c of order) if (left > 0) left -= takeCrop(holder, c, Math.min(left, over(holder, c, keep)), into);
  }
}
const over = (holder: Store, c: string, keep: boolean) =>
  (holder.grain[c] || 0) - (keep ? Math.min(holder.grain[c] || 0, CROPS[c].seed ?? 0) : 0);
function takeCrop(holder: Store, c: string, k: number, into?: Parts) {
  if (k > 0) {
    setGrain(holder, c, holder.grain[c] - k);
    if (into) into[c] = (into[c] || 0) + k;
  }
  return k;
}
// Moves up to n of a good between holders; grain keeps its crops (in the proportion the giver holds them, for 'grain').
function move(st: State, from: Holder, to: Holder, good: string, n: number, why: Why) {
  amount(n);
  field(from, good);
  field(to, good);
  const parts = isGrain(good) ? {} : undefined;
  const got = take(st, from, good, n, why, parts);
  putAt = 'given' in to ? placeOf(st, from) : null; // a stake paid lies at the payer's house (VB-1696)
  try {
    put(st, to, good, got, why, parts);
  } finally {
    putAt = null;
  }
  return got;
}
// ---- where a pawn's stake lies (VB-1696; design.md, Nothing teleports: title moves at once, custody by a journey) ----
// pawn.stakeAt: {[farmstead]: n}: a stake is title to grain lying at the houses it was paid at, its parts summing to pawn.stake. A stake
// paid (move from a household) lies at the payer's house; one put with no payer, at the pawn's home (a fetched load: sim/gifts
// fetchStakes). A take falls on the part named by takeStakeAt, else on every part alike (a settler's provisions, the stake at death,
// which read stakeParts first). The holder's household fetches a part lying at another house (sim/gifts fetchStakes).
// @state pawn.stakeAt: written here; described with st.pawns[] (sim/scenarios)
let putAt: number | null = null, // the house a put to a pawn lies at, while move or putStakeAt says it
  takeAt: number | null = null; // the part a take from a pawn falls on, while takeStakeAt says it
const homeFarm = (st: State, p: Pawn) => (p.household === null ? null : st.households[p.household].farmstead);
const placeOf = (st: State, holder: Holder) =>
  'farmstead' in holder ? holder.farmstead : 'given' in holder ? homeFarm(st, holder) : null;
const setStakeAt = (p: Pawn, f: number, n: number) => {
  if (!p.stakeAt) p.stakeAt = {};
  if (n > 1e-9) p.stakeAt[f] = n;
  else delete p.stakeAt[f];
};
// The grain pawn p holds as its own stake (a servant's wages, a share paid out, a project wage), in rations
const stakeOf = (p: Pawn) => p.stake || 0;
function stakeIn(st: State, p: Pawn, n: number) {
  const f = putAt ?? homeFarm(st, p);
  if (f === null) throw new Error(`stores: pawn ${p.id}'s stake lies at no house`);
  setStakeAt(p, f, ((p.stakeAt && p.stakeAt[f]) || 0) + n);
}
function stakeOut(p: Pawn, got: number, before: number) {
  if (!(got > 0) || !p.stakeAt) return;
  if (takeAt !== null) return setStakeAt(p, takeAt, (p.stakeAt[takeAt] || 0) - got);
  const k = before > 0 ? Math.min(1, got / before) : 1;
  for (const f in p.stakeAt) setStakeAt(p, +f, k >= 1 ? 0 : p.stakeAt[f] * (1 - k));
}
// The parts of pawn p's stake: [[farmstead, n]], where each lies.
const stakeParts = (p: Pawn): Array<[number, number]> =>
  p.stakeAt ? Object.keys(p.stakeAt).map((f) => [+f, (p.stakeAt as Record<string, number>)[f]]) : [];
// Takes the part of pawn p's stake lying at farmstead f (all of it), by crop into `into`; what it got.
function takeStakeAt(st: State, p: Pawn, f: number, why: Why, into?: Parts) {
  takeAt = f;
  try {
    return take(st, p, GRAIN, (p.stakeAt && p.stakeAt[f]) || 0, why, into);
  } finally {
    takeAt = null;
  }
}
// A start in life holds a field's seed of each crop (VB-2155; Kim, 4 Dec, VB-356 q1): a stake taken from the house of household hh is of
// no crop (STAKE_CROP); hh trades it, grain for grain, a field's seed of each other crop it holds above its reservation, so that the new
// farm keeps the old one's rotation; a field's seed of the stake's own crop stays. The totals of both stay as they were.
function seedSwap(st: State, hh: Household, into: Parts) {
  for (const c of CROP_LIST) {
    if (c === STAKE_CROP) continue;
    const k = Math.min(
      (CROPS[c].seed ?? 0) - (into[c] || 0),
      (hh.grain[c] || 0) - reserved(st, hh, CROP_GOOD[c]),
      (into[STAKE_CROP] || 0) - (CROPS[STAKE_CROP].seed ?? 0), // its own field's seed kept first
    );
    if (!(k > 1e-9)) continue;
    setGrain(hh, c, hh.grain[c] - k);
    setGrain(hh, STAKE_CROP, (hh.grain[STAKE_CROP] || 0) + k);
    into[c] = (into[c] || 0) + k;
    into[STAKE_CROP] -= k;
  }
}
// The whole of pawn p's stake taken, by crop into `into` ('provisions': a settler's, a founder's): [[household, n]], each part with the
// household of the house it lies at (sim/gifts layStart lays it there, to be borne or fetched), the pawn's own where none is.
function takeStakes(st: State, p: Pawn, into: Parts): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (const [f, n0] of stakeParts(p)) {
    const n = takeStakeAt(st, p, f, 'provisions', into),
      h = st.farmsteads[f].household,
      at = h !== null && !st.households[h].dissolved ? h : p.household;
    if (n > 0 && h !== null && !st.households[h].dissolved) seedSwap(st, st.households[h], into);
    if (n > 0 && at !== null) out.push([at, n]);
    else if (n0 > 0 && at === null) throw new Error(`stores: pawn ${p.id}'s stake lies at no household`);
  }
  return out;
}
// Puts n grain into pawn p's stake, lying at farmstead f.
function putStakeAt(st: State, p: Pawn, f: number, n: number, why: Why) {
  putAt = f;
  try {
    return put(st, p, GRAIN, n, why, { [STAKE_CROP]: n });
  } finally {
    putAt = null;
  }
}
// A save from before VB-1696 held a stake as a number only: it lies at its holder's home (or nowhere, with none: an empty title).
function stakesLoaded(st: State) {
  for (const p of st.pawns)
    if ((p.stake || 0) > 0 && !p.stakeAt) {
      const f = homeFarm(st, p);
      p.stakeAt = f === null ? {} : { [f]: p.stake as number };
    }
}
// Meals, in rations, from n units of a food (VB-259): its worth in FOODS. The one place a food becomes meals.
const mealsFrom = (food: string, n: number) => n * FOODS[food].worth;
// The cook takes up to n of a food from the household's store and makes meals of what it got (today: grain, 1 to 1).
function cook(st: State, hh: Household, food: string, n: number) {
  const got = food === GRAIN ? takeSpare(st, hh, n, 'cooking') : take(st, hh, food, n, 'cooking');
  put(st, hh, 'meals', mealsFrom(food, got), 'cooking');
}
// ---- dried fish (VB-300; sim/drying): a count in household.goods, a share lost a year (sim/goods keeping) ----
// The fish waiting by the rack are split and hung: they leave the rack's store and are dried fish from now (the weeks on the rack are not
// told apart: fish hanging is food in store). Returns the rations hung.
function dry(st: State, hh: Household) {
  const n = take(st, hh, 'rackFish', hh.goods.rackFish || 0, 'drying');
  if (!(n > 0)) return 0;
  put(st, hh, 'dried fish', n, 'drying');
  return n;
}
// ---- the larder's counted foods (Kim, 14 Dec 2026: one keeping rule for the larder and the grain): a larder food that does not spoil by
// date (FOODS keeps null: salted butter) is one count in household.goods, lost by a yearly share in tiers (sim/goods keeping), not a lot
// of sim/larder. The readers of the whole larder ask here, the lots and the counts together. ----
const COUNTED: readonly string[] = Object.freeze(
  Object.keys(FOODS).filter((k) => FOODS[k].held === 'larder' && FOODS[k].keeps === null),
);
// The rations household hh holds in its larder, lots and counted foods, of one kind or of all.
function larderFood(hh: Household, kind?: string) {
  let n = larderOf(hh, kind);
  for (const k of COUNTED) if (!kind || k === kind) n += hh.goods[k] || 0;
  return n;
}
// Takes up to `want` rations of the counted larder foods (after the lots: sim/larder takeFood), booked with `why`; returns what it got.
function takeCounted(st: State, hh: Household, want: number, why: Why) {
  let got = 0;
  for (const k of COUNTED) if (got < want && (hh.goods[k] || 0) > 0) got += take(st, hh, k, want - got, why);
  return got;
}
// The cook takes up to n rations of a larder food (dried fish), the lots that spoil first first, and makes meals of it, 1 to 1.
function cookLarder(st: State, hh: Household, kind: string | undefined, n: number) {
  amount(n);
  if (kind === undefined) return 0;
  const counted = COUNTED.includes(kind),
    got = counted ? take(st, hh, kind, n, 'cooking') : takeFood(st, hh, n, Infinity, kind);
  if (!(got > 0)) return 0;
  if (!counted) record(st, hh, kind, -got, 'cooking');
  put(st, hh, 'meals', got * goodOf(kind).rations, 'cooking');
  return got;
}
// @state household.threshed: entries of unthreshed threshed so far (absent: 0); seq numbers a field's entry
// @state household.sheafCrops: absent while every entry of unthreshed is barley's; else the crop of each entry, in its order (VB-348)
function sheaf(st: State, hh: Household, n: number, seq = -1, crop: string = 'barley') {
  const th = hh.threshed || 0,
    i = seq - th,
    old = i >= 0 && i < hh.unthreshed.length; // a field's loads add to its entry
  // first: its first load; crop: a crop other than barley (VB-350: the balance reads the harvest by crop)
  const first = seq < 0 ? { first: true } : null;
  record(
    st,
    hh,
    'sheaves',
    n,
    crop === 'barley' ? (first ? { kind: 'harvest', ...first } : 'harvest') : { kind: 'harvest', ...first, crop },
  );
  if (!hh.unthreshed.length) wake(st, hh);
  if (old) {
    hh.unthreshed[i] += n;
    return seq;
  }
  grainGood(crop); // an unknown crop throws
  if (crop !== 'barley' && !hh.sheafCrops) hh.sheafCrops = hh.unthreshed.map(() => 'barley');
  if (hh.sheafCrops) hh.sheafCrops.push(crop);
  return th + hh.unthreshed.push(n) - 1;
}
// The barn's first entry is threshed into grain of its crop.
function thresh(st: State, hh: Household) {
  type(hh);
  const entry = hh.unthreshed.length ? 1 : 0, // counted though threshPart has emptied it: a field's later loads find theirs by the count
    n = hh.unthreshed.shift() || 0,
    crop = hh.sheafCrops ? hh.sheafCrops.shift() || 'barley' : 'barley';
  if (hh.sheafCrops && !hh.sheafCrops.some((c) => c !== 'barley')) hh.sheafCrops = undefined;
  hh.threshed = (hh.threshed || 0) + entry;
  record(st, hh, 'sheaves', -n, 'thresh');
  put(st, hh, grainGood(crop), n, 'thresh');
}
// Part of the barn's first entry threshed (Kim, 12 Dec 2026: threshing gives grain as its hours are worked, so a short session puts food on
// the table): n rations of its sheaves become grain of its crop, the entry staying first until its task's end threshes what is left.
function threshPart(st: State, hh: Household, n: number) {
  type(hh);
  const k = Math.min(n, hh.unthreshed[0] || 0);
  if (!(k > 0)) return;
  hh.unthreshed[0] -= k;
  record(st, hh, 'sheaves', -k, 'thresh');
  put(st, hh, grainGood(hh.sheafCrops ? hh.sheafCrops[0] || 'barley' : 'barley'), k, 'thresh');
}
// ---- dug goods (VB-359, VB-736; sim/dig): whole loads of clay, and of ore by its kind ('ore/bog'), in a household's store; peat ----
const DUG = ['clay'];
// @state household.peatCut: {key, n} or undefined: the units cut in the season keyed year * 4 + season, which are still drying: peat cut in
//   a season burns from the next (rule 3: read in closed form against the clock, no pass that dries it)
const seasonKey = (st: State) => {
  const c = cal(st.t);
  return c.year * 4 + c.season;
};
const peatCut = (st: State, hh: Household) => (hh.peatCut && hh.peatCut.key === seasonKey(st) ? hh.peatCut.n : 0);
// The peat that burns today: what is held less what was cut this season.
const peatDry = (st: State, hh: Household) => Math.max(0, (hh.goods.peat || 0) - peatCut(st, hh));
function dug(st: State, hh: Household, good: string, n: number) {
  amount(n);
  const ore = baseOf(good) === 'ore' ? kindRow('ore', kindIn(good) || '') : undefined;
  if (type(hh) !== 'household' || !(DUG.includes(good) || good === 'peat' || ore))
    throw new Error(`stores: cannot dig ${good}`);
  record(st, hh, good, n, 'dig');
  if (ore) {
    setStone(hh, ore.kind, ((hh.ore && hh.ore[ore.kind]) || 0) + n, 'ore');
    return n;
  }
  if (good === 'peat') {
    hh.peatCut = { key: seasonKey(st), n: peatCut(st, hh) + n };
  }
  hh.goods[good] = (hh.goods[good] || 0) + n;
  return n;
}
// Only a newly constructed household, before its members move in. Constructor supplies are replaced, not consumed. grain: by crop (a
// take's `into`).
// The shoes of a dissolved household pass to another by hand: its ledger is shut, no movement can reach it (VB-1620).
function passShoes(from: Household, hh: Household, n: number) {
  from.goods.shoes = (from.goods.shoes || 0) - n;
  hh.goods.shoes = (hh.goods.shoes || 0) + n;
}
function start(st: State, hh: Household, grain: Parts, meals = 0) {
  if (!partsOk(grain)) throw new Error("stores: a start's grain is by crop");
  amount(meals);
  type(hh);
  hh.grain = { ...grain };
  hh.goods.meals = meals;
  hh.goods.shoes = 0; // none from nothing (VB-1620): it has the pairs its members bring (sim/leather carry)
  hh.goods.wood = 0; // its first wood comes from somewhere (sim/membership, VB-328)
  record(st, hh, 'grain', partsSum(grain), 'provisions');
  record(st, hh, 'meals', meals, 'provisions');
}
// Grain spoiling in store, n in all, on each crop in proportion to what is held of it (sim/hunger reckons n).
function spoil(st: State, hh: Household, n: number) {
  const lost = take(st, hh, 'grain', n, 'spoilage');
  hh.spoilt = (hh.spoilt || 0) + lost;
}
VB.counter('storeWalk', 'Village stores and retained ledger entries visited for spoilage and pruning');
function villageDay(st: State) {
  VB.count.storeWalk += st.villages.length;
  for (const v of st.villages) {
    const g = grainOf(v);
    if (g > 0) take(st, v, GRAIN, dayLoss(st, GRAIN, g), 'spoilage'); // grain's keeping (sim/goods)
  }
}
// At the new year: entries and totals older than three years go. Only live holders are walked (rule 1); a dissolved household's
// ledger was emptied when it dissolved (close).
function prune(st: State) {
  const keep = yearNow(st) - 3,
    recent = (e: { t: number }) => st.t - e.t < YEAR * 3,
    kept = (x: { year: number }) => x.year >= keep,
    live = st.liveHouseholds || []; // rebuilt at seed and load
  VB.count.storeWalk += live.length + st.villages.length;
  for (const id of live) {
    const hh = st.households[id];
    VB.count.storeWalk += hh.ledger.length + hh.totals.length;
    hh.ledger = hh.ledger.filter(recent);
    hh.totals = hh.totals.filter(kept);
    hh.poured = hh.poured.filter((x) => st.t - x.t < YEAR * BREW.years);
  }
  for (const v of st.villages) {
    VB.count.storeWalk += v.ledger.length + v.totals.length;
    v.ledger = v.ledger.filter(recent);
    v.totals = v.totals.filter(kept);
  }
}
// What moved in household hh's stores: its goods brought in by one kind of movement since hour `since`, and its totals of the calendar
// year of the kinds named (three years back at most: prune)
const broughtIn = (hh: Household, kind: string, since: number) =>
  hh.ledger.filter((e) => e.kind === kind && e.n > 0 && e.t >= since);
const yearTotals = (hh: Household, year: number, ...kinds: string[]) =>
  hh.totals.filter((x) => x.year === year && kinds.includes(x.kind));
// A household's ledger ends when it dissolves: no movement can reach it afterwards (type refuses a dissolved holder).
function close(st: State, hh: Household) {
  if (!hh.dissolved) throw new Error('stores: close a dissolved household only');
  hh.ledger = [];
  hh.totals = [];
  hh.aleSour = 0;
  hh.poured = [];
}
// The sum of a holder's totals of one routine kind in a calendar year (its entries are read from the ledger as before).
function yearSum(holder: Store, kind: string, year: number) {
  let n = 0;
  for (const x of holder.totals) if (x.year === year && x.kind === kind) n += x.n;
  return n;
}
// ---- ale (VB-305; design.md, Goods, Ale and standing): whole barrels, one count in household.goods (Kim, 14 Dec 2026; a household
// holds ale and no other holder does); BREW.grain rations of grain make a barrel. Ale keeps as every stored good does, a share a year of
// all held (BREW.aleLoss, sim/goods), but a barrel sours whole: the days' shares are summed in hh.aleSour, and each time the tally
// reaches one a barrel is lost (the tally starts afresh when none is held). hh.poured: when it poured for guests in the last
// BREW.years years and how many it served, pruned at the year's turn. ----
// @state household.aleSour: number: the souring tally of the ale held, from 0 up to below 1, 0 when no barrel is held
// @state household.poured: {t, n}[]: the game hour of each pouring and the guests of other households it served (1 or more), oldest
//   first; those over BREW.years old pruned
// The barrels the household holds now.
const aleOf = (st: State, hh: Household) => heldOf(hh, 'ale');
// Brews a barrel from the household's grain (sim/kinds checks that it is surplus: grain above the floor); 0 if the grain is not there.
function brew(st: State, hh: Household) {
  type(hh);
  if (grainOf(hh) < BREW.grain) return 0;
  takeSpare(st, hh, BREW.grain, 'brew');
  put(st, hh, 'ale', 1, 'brew');
  return 1;
}
// The ale's day of souring (sim/clock): the day's share of the barrels held added to the tally, a whole barrel lost each time it reaches one.
function spoilAle(st: State, hh: Household) {
  const held = aleOf(st, hh);
  if (!(held > 0)) {
    hh.aleSour = 0;
    return;
  }
  hh.aleSour += dayLoss(st, 'ale', held);
  const lost = Math.min(held, Math.floor(hh.aleSour + 1e-9));
  if (lost > 0) {
    take(st, hh, 'ale', lost, 'spoilage');
    hh.aleSour = Math.max(0, hh.aleSour - lost);
  }
  if (aleOf(st, hh) <= 0) hh.aleSour = 0;
}
// ---- the lots of a household that dies out (VB-1697, sim/heirs): its larder's, taken out whole and put into the farm's next household
// as they are, each keeping its date (its counted goods, the ale among them, pass as goods) ----
// Takes every lot out, booked with `why`: {larder: [{kind, n, until}]}, an empty list when it holds none.
function estateLots(st: State, hh: Household, why: Why) {
  const larder = hh.larder.filter((l) => l.n > 1e-9).map((l) => ({ ...l }));
  for (const kind of new Set(larder.map((l) => l.kind))) record(st, hh, kind, -takeAll(hh, kind), why);
  return { larder };
}
// Puts the lots of estateLots into household hh, booked with `why`: a lot already past its date is put in to spoil at the day's turn.
function putLots(st: State, hh: Household, { larder }: ReturnType<typeof estateLots>, why: Why) {
  for (const l of larder || []) {
    if (!(l.n > 1e-9)) continue;
    record(st, hh, l.kind, l.n, why);
    addFood(st, hh, l.kind, l.n, (l.until - st.t) / DAY);
  }
}
// Pours up to n barrels for `guests` of other households and says how many barrels (the host's standing counts the guests served, at most
// BREW.guests a barrel, sim/society); used up with its reason.
function pour(st: State, hh: Household, n: number, guests: number) {
  type(hh);
  const got = Math.min(Math.floor(n), Math.floor(aleOf(st, hh) + 1e-9));
  if (!(got > 0)) return 0;
  take(st, hh, 'ale', got, 'pour');
  if (aleOf(st, hh) <= 0) hh.aleSour = 0;
  const served = Math.min(guests, got * BREW.guests);
  if (served > 0) hh.poured.push({ t: st.t, n: served });
  return got;
}
// The host's standing from its pours: BREW.standing a guest served in the last BREW.years years, without a cap (Kim, 26 Dec
// 2026).
function aleStanding(st: State, hh: Household) {
  let n = 0;
  for (const x of hh.poured) if (st.t - x.t < BREW.years * YEAR) n += x.n;
  return n * BREW.standing;
}
// ---- reservations (VB-248; design.md section 7, Reservations): a plan holds back a count of a good in its holder's store, so that
// two plans do not spend it twice and the holder's free stock is the rest. A count per holder, good and plan, kept on the plan (st.plans,
// whose records sim/plans makes and drops: a reservation goes with its plan); only these operations write it.
// @state plan.reserved: {[good]: n}: the plan's reservation of a good, as counted at its last reserve (the plan's review); plan.reasons:
//   {[good]: why}, one of RESERVE. A reservation whose reason follows the plan's needs between reviews (FOLLOWS) is counted at read by its rule.
//   A project plan's (VB-123, sim/projects) is one of two: `field`, the seed held back for the new field it makes (as the seed of the
//   standing plan, it may exceed the stock: a hungry household eats its seed), and `build`, what its steps will spend, which is made only
//   from the holder's free stock (its stock less what its plans hold back) and is reviewed at once when the stock falls below it.
//   A plan may hold several reservations of one good for different ends: each under its own key, `good:end` (the household's timber
//   its buildings count on, `timber:walls`, reason walls, and the timber a planned cutting will cut, `timber:cut`, reason cut, each
//   following its plan; Kim, 17 Dec 2026: no piece of timber booked twice), all
//   counted as the good's.
const RESERVE = ['seed', 'field', 'build', 'walls', 'cut'],
  CHECKED = 'build';
// Rules that count a following reservation at read, by reason, given before the first seed (like sim/registry's): seed follows the
// fields as they are sown (sim/hunger). Stored counts lag a sowing or a stage change by up to an hour, and the readers of the seed
// (the cook, the meal, help, deals, provisions, the means to marry) read it within the hour, so the count is read where it is wanted.
const FOLLOWS: Record<string, (...a: any[]) => number> = {};
function follow(why: string, count: (typeof FOLLOWS)[string]) {
  if (!RESERVE.includes(why) || FOLLOWS[why]) throw new Error(`stores: cannot follow ${why}`);
  FOLLOWS[why] = count;
}
// Grain a household holds back that no plan reserves (VB-2097: its retired members' own, of their keep; sim/obligations): counted in
// reserved(holder, 'grain'), the sum, and in none of its crops', given before the first seed. Code, never saved.
const HOLDS: Array<(st: State, hh: Household) => number> = [];
function holdBack(count: (st: State, hh: Household) => number) {
  HOLDS.push(count);
}
function reason(why: string) {
  if (!RESERVE.includes(why)) throw new Error(`stores: unknown reservation ${why}`);
}
// The plans of a holder's that a reservation is kept on: its standing plan (sim/plans; a pawn has none) and its project plans (sim/projects,
// st.plans.projects: a list per holder, none for most).
const planFor = (st: State, holder: Holder, kind = type(holder)): Reserving | undefined =>
  kind === 'household'
    ? st.plans.households.get(holder.id)
    : kind === 'village'
      ? st.plans.villages.get(holder.id)
      : undefined;
const projectsFor = (st: State, holder: Holder, kind = type(holder)): Reserving[] =>
  Projects.projectsOf(st, kind, holder.id);
const isPlanOf = (st: State, holder: Holder, plan: Reserving) =>
  plan === planFor(st, holder) || projectsFor(st, holder).includes(plan);
// A plan holds back n of a good. A `build` reservation is refused (false) beyond the holder's free stock, so that two plans do not count
// on the same timber; the others are not checked. True when made.
// The good a reservation's key names: the key itself, or the good before its end (`timber:walls`).
const goodOfKey = (key: string) => {
  const i = key.indexOf(':');
  return i < 0 ? key : key.slice(0, i);
};
function reserve(st: State, holder: Holder, plan: Reserving, key: string, n: number, why: string) {
  amount(n);
  reason(why);
  const good = goodOfKey(key),
    k = field(holder, good);
  if (k === GRAIN && good === GRAIN) throw new Error('stores: grain is reserved by its crop');
  if (!isPlanOf(st, holder, plan)) throw new Error("stores: a reservation names its holder's plan");
  if (
    why === CHECKED &&
    n > heldOf(holder, good) - reserved(st, holder, good) + (plan.reasons[key] ? plan.reserved[key] : 0) + 1e-9
  ) {
    return false;
  }
  plan.reserved[key] = n;
  plan.reasons[key] = why;
  return true;
}
function release(st: State, holder: Holder, plan: Reserving, good: string, why: string) {
  reason(why);
  if (!isPlanOf(st, holder, plan) || plan.reasons[good] !== why) throw new Error('stores: no such reservation');
  delete plan.reserved[good];
  delete plan.reasons[good];
}
// Every reservation of a plan that ends (sim/projects: done, or dropped; its holder may be gone, so it is not asked).
function releaseAll(plan: Reserving) {
  for (const good of Object.keys(plan.reasons)) {
    delete plan.reserved[good];
    delete plan.reasons[good];
  }
}
// What the holder's plans hold back of a good; a following reservation counted now. Grain is reserved by crop ('grain/<crop>', VB-347):
// 'grain' reads the sum of its crops'. Allocates nothing (the review reads it hourly).
const counts = (key: string, good: string) =>
  key === good ||
  (good === GRAIN && GOOD_CROP[key] !== undefined) ||
  (key.length > good.length && key[good.length] === ':' && key.startsWith(good));
function reserved(st: State, holder: Holder, good: string) {
  if (!st.plans) return 0;
  const kind = type(holder),
    plan = planFor(st, holder, kind);
  let n = 0;
  if (plan)
    for (const key in plan.reasons) {
      if (!counts(key, good)) continue;
      const why = plan.reasons[key];
      n += FOLLOWS[why] ? FOLLOWS[why](st, holder, GOOD_CROP[key]) : plan.reserved[key];
    }
  const list = projectsFor(st, holder, kind);
  for (let i = 0; i < list.length; i++)
    for (const key in list[i].reasons) if (counts(key, good)) n += list[i].reserved[key];
  if (good === GRAIN && kind === 'household')
    for (let i = 0; i < HOLDS.length; i++) n += HOLDS[i](st, holder as Household);
  return n;
}
// After a take: a holder whose stock of a good fell below what its project plans' steps will spend has those plans reviewed at once
// (design.md section 7, Reservations): sim/plans hears it. The one call from the stores to the project plans is this event.
function short(st: State, holder: Holder, kind: HolderKind, good: string, left: number | undefined) {
  const list = projectsFor(st, holder, kind);
  if (!list.length) return;
  let n = 0;
  for (let i = 0; i < list.length; i++) if (list[i].reasons[good] === CHECKED) n += list[i].reserved[good];
  if (left !== undefined && left < n - 1e-9) emit(st, 'storeShort', { type: kind, id: holder.id, good });
}
// An older save's pours, the game hours of the barrels alone: each as the 10 guests who give what a barrel gave then (0.05).
function poursLoaded(st: State) {
  for (const hh of st.households)
    hh.poured = hh.poured.map((x: unknown) =>
      typeof x === 'number' ? { t: x, n: 10 } : (x as { t: number; n: number }),
    );
}
VB.migration(63, poursLoaded);
VB.migration(60, heapsLoaded); // an older save's heap of no rock, and its quern's `rock` (VB-733); its bog ore (VB-736)
VB.migration(61, stakesLoaded); // an older save's stakes: lying at their holders' homes (VB-1696)
const X_PAGE = ['grainOf', 'heldGoods', 'larderFood'] as const;
export {
  X_PAGE as PAGE,
  COUNTED,
  broughtIn,
  yearTotals,
  larderFood,
  takeCounted,
  takeHay,
  passShoes,
  dug,
  peatDry,
  dry,
  cookLarder,
  grainOf,
  aboveSeed,
  heldGoods,
  GRADED,
  holdsGrade,
  bestGrade,
  gradeHeld,
  gradesOf,
  heldFrom,
  heldKinds,
  heldOf,
  fuelFree,
  freeOf,
  sheavesOf,
  sheafLots,
  heapsLoaded,
  grainGood,
  partsOk,
  partsSum,
  takeSpare,
  stakeOf,
  CROP_LIST,
  STAKE_CROP,
  KINDS,
  ROUTINE,
  RESERVE,
  yearNow,
  close,
  yearSum,
  movedSince,
  record,
  put,
  take,
  move,
  stakeParts,
  takeStakeAt,
  takeStakes,
  putStakeAt,
  stakesLoaded,
  mealsFrom,
  cook,
  sheaf,
  thresh,
  threshPart,
  start,
  spoil,
  villageDay,
  prune,
  follow,
  reserve,
  holdBack,
  release,
  releaseAll,
  reserved,
  aleOf,
  estateLots,
  putLots,
  brew,
  spoilAle,
  pour,
  aleStanding,
};

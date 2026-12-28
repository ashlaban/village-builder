// @sys sim/targets [material]: the head's target on each stored good a household makes (VB-698): the goods with a maker, declared at load by the
import type { Household, State, Farmstead } from '../types.ts';
import type { NeedCtx } from './foodneed.ts';
import type { WorthCtx } from './goods.ts';
import { BREW } from './rules.ts';
import * as Rules from './registry.ts';
import { targetOf } from './steps.ts';
import { age } from './records.ts';
import * as Stores from './stores.ts';
import { isHand } from './ages.ts';
// module that makes each; the target a household's plan holds for a good (sim/plans compiles it at the head's review), its default (the
// household's need, as the maker's rule sets it) and its bounds (what the place and the hands allow); the working hands of a household
// Design: AGENTS.md, Deciding without Kim (7, 9, 16); design.md, Goods, production and animals. What a household makes of each good is its
// head's target: its own need by default, plus what the head means to give or exchange (VB-699 reads the asks); the played head sets it by
// the verb `target` (sim/commands, sim/plans' setTarget), within the bounds. A made good's maker reads the target where it asked its own
// constant before (DIG.stock, BREW.stock, the dried fish wanted, the barrels a pit's household keeps): a held stock below the target is
// work to post. A target is on a good, never on a grade of workmanship (Kim, 16 Nov; VB-702).

// Proposed (VB-698): spareHours, the hours of a year a working hand can give to a side craft beyond what its household needs (about
// a month of days in the slack: the hay, the harvest and the sowing take the rest); a good's top bound is its need and what the hands
// make besides in those hours. A tunable for the tuning run, not a limit on any work: it bounds only what a head may choose.
const TARGET = { spareHours: 200 };
// ---- the registry: a good a household makes (code, never saved state; closed when the rules registry seals) ----
// A made good: good (its id: the store's field or the larder's kind, 'dried fish', 'tar', 'peat'), unit (what is counted), whole (whether
// its target is a whole number), need(st, hh, f) (the default target: what the household's rule wants held now; Infinity where the
// maker has no cap of its own: butter and salt meat are what the milk and the meat give, peat what the fuel pile's goal asks),
// most(st, hh, f, spare) (what may be held beyond a finite need, or in all beside an infinite one: what the place allows, and the hands
// in `spare` hours; 0 where the place has none), held(st, hh) (what the household holds of it now).
// (Method signatures: the makers declare the farmstead they are given as a Farmstead, while farmOf gives null where a household has none.)
type MadeSpec = {
  good: string;
  unit: string;
  whole: boolean;
  need(st: State, hh: Household, f: Farmstead | null): number;
  most(st: State, hh: Household, f: Farmstead | null, spare: number): number;
  held(st: State, hh: Household): number;
  // the level made with no choice of the head's, where it is not the need (butter: all the milk gives, as far as the salt goes,
  // though the need is the winter's; Kim, 14 Dec 2026); absent: the need
  level?: (st: State, hh: Household) => number;
  // what a unit of the household's own making is worth against a sound one, by its best hand's skill: whom an asker orders it from
  // (sim/asks); absent: a good of no grade, each maker's alike
  skilled?: (st: State, hh: Household) => number;
  // what a piece of a grade is worth against a sound one, where the good is kept by grade (sim/stores GRADED); absent: all alike
  gradeWorth?: (grade: number) => number;
  // the grade of the piece household hh made to buyer `to`'s order, handed over before any other (sim/asks freeGrade); null or absent: the best
  // piece no other buyer waits for
  madeFor?: (st: State, hh: Household, to: Household) => number | null;
  // the hours a unit of the household's own making takes, its stuffs brought home with it: what a head weighs against a better maker's
  // price (sim/asks, VB-2219); absent: made at home wherever it can be
  hours?: (st: State, hh: Household) => number;
  // a craft of spare time (spinning, weaving, pot firing; Kim, 25 Dec 2026): the kind of its work and the hours it takes to make `lack`
  // units more of what the household has to make them of. Its hours are counted in the season's work and shown (sim/estimate), but never
  // make the season too short (sim/levies shortOf); absent: its work, if any, is the season's as any other's
  spare?: { kind: string; hours: (st: State, hh: Household, lack: number) => number };
  // what a finished piece of a maker's costs a buyer: its work, and the metal in it (the good, the units, rations each), which a buyer
  // that brings it does not pay (sim/asks, VB-2244); absent: custom's worth, or by `hours`
  quote?: () => { hours: number; work: number; metal: { good: string; n: number; each: number } };
  // the metal its buyer holds for mending the old one, which it no longer needs once it has this
  frees?: (st: State, hh: Household) => number;
  // the farm whose maker it goes to for such work (the forge in its reach), asked first, or null for none
  near?: (st: State, hh: Household) => Farmstead | null;
  // whether an order of it is read as it is made, and worked in any season (the smith's wares: Kim, 24 Dec 2026, smithing all year);
  // absent: the orders are read once a year, after the harvest
  anyDay?: boolean;
  // the years an order of it stays open unmet (a hanging is stitched over some winters); absent: one
  years?: number;
  // whether an order a maker has taken stands though its buyer would do without by now: it keeps the piece for later (the smith's tools)
  stands?: boolean;
  // of its need, the units a household that buys can wait for till the gathering (a pot's spare): the rest it makes itself when short
  waits?: number;
  // whether a household that lacks it has something else that does its work (a wooden set for a clay one, a clay pot for an iron one):
  // its lack is then a wish, not a want (sim/market wantLevel); absent: never. Every food is a wish, as another feeds as well
  wish?: (st: State, hh: Household) => boolean;
  // what it goes without for making one more now: each good, what one takes and what of it is free for it; empty when it can be begun (the
  // orders' list, sim/selling tradeView); absent: not told
  lacks?: (st: State, hh: Household) => Lack[];
  // the units a maker of it keeps beyond its own use for whoever needs it, not for one who saves (leftFor); absent: none
  reserve?: (st: State, hh: Household) => number;
  // whether it is ordered from a better maker even where the household could make it (cloth for good clothes, VB-2221); absent: it makes
  // its own, or weighs that by the hours
  seeks?: boolean;
};
type Lack = { good: string; need: number; have: number };
// Of the stuffs a piece takes, those the household is short of
const short = (stuffs: Lack[]): Lack[] => stuffs.filter((x) => x.have < x.need - 1e-9);
const MADE = new Map<string, Readonly<MadeSpec>>();
Rules.afterLoad('sim/targets', 0, () => Rules.byName(MADE)); // in the order of the names, never the load order (VB-2123)
function made(spec: MadeSpec) {
  Rules.atLoad();
  const ok =
    spec &&
    typeof spec.good === 'string' &&
    !MADE.has(spec.good) &&
    typeof spec.unit === 'string' &&
    typeof spec.whole === 'boolean' &&
    typeof spec.need === 'function' &&
    typeof spec.most === 'function' &&
    typeof spec.held === 'function';
  if (!ok) throw new Error('sim/targets: invalid or duplicate made good ' + (spec && spec.good));
  MADE.set(spec.good, Object.freeze({ ...spec }));
}
const isMade = (good: string) => MADE.has(good);
// The spec of a good some household makes, for a caller that knows it is one
function madeOf(good: string) {
  const M = MADE.get(good);
  if (!M) throw new Error('sim/targets: no made good ' + good);
  return M;
}
const madeGoods = () => [...MADE.keys()];
const farmOf = (st: State, hh: Household) => (hh.farmstead === null ? null : st.farmsteads[hh.farmstead]);
// The working hands of household hh: its living members from 14 to 59 who are not retired.
function hands(st: State, hh: Household) {
  let n = 0;
  for (const id of hh.members) {
    if (isHand(st, st.pawns[id])) n++;
  }
  return n;
}
// The household's rule's target for a good now: its need (the default target).
// ---- holds: one reservation of a sale from the moment it is agreed until it is bought (Kim, 23 Dec 2026). The goods stay in the
// seller's store, held for the buyer: a trading party's from its call (sim/tradeparty), any sale set aside to be fetched until its fetcher
// takes it up at the seller's door (sim/journeys). A household's need of a good counts what it holds for others, so no other buyer (a
// door, a party, a gathering, an order) is sold them; a hold is no lack of its own (lackWorth). Declared at load by the modules that hold.
type Hold = (st: State, hh: Household, good: string, grade?: number) => number;
const HOLDS: Hold[] = [];
const holds = (fn: Hold) => {
  Rules.atLoad();
  HOLDS.push(fn);
};
// What household hh holds of a good for others (of one grade, given one)
const heldFor = (st: State, hh: Household, good: string, grade?: number) => {
  let n = 0;
  for (const fn of HOLDS) n += fn(st, hh, good, grade);
  return n;
};
// ---- savings: what a head means to lay by of a good beyond its household's use of it (sim/chest; Kim, 27 Dec 2026: those who need the
// good are served before those who save it). They are part of its need and its target, so they are made, ordered and bought as the good
// is, once its use is served; a household that lacks only its savings is served last (saves): it takes nothing a maker keeps for
// whoever needs it (leftFor), and a maker lays by only what it holds beyond that. Declared at load by the module that saves.
type Saving = (hh: Household, good: string) => number;
const SAVINGS: Saving[] = [];
const savings = (fn: Saving) => {
  Rules.atLoad();
  SAVINGS.push(fn);
};
const savedOf = (hh: Household, good: string) => {
  let n = 0;
  for (const fn of SAVINGS) n += fn(hh, good);
  return n;
};
// What household hh keeps of a good for its use and for its buyers, its savings not counted
const useOf = (st: State, hh: Household, good: string) =>
  madeOf(good).need(st, hh, farmOf(st, hh)) + heldFor(st, hh, good);
// What a maker of the good keeps beyond its own use for whoever needs it
const reserveOf = (st: State, hh: Household, good: string) => madeOf(good).reserve?.(st, hh) ?? 0;
// What household hh saves of a good now: nothing while its own use lacks it, so what it orders or buys then is for use alone
function savingsNow(st: State, hh: Household, good: string, use = useOf(st, hh, good)) {
  const saved = savedOf(hh, good);
  return saved > 0 && madeOf(good).held(st, hh) >= use - 1e-9 ? saved : 0;
}
function need(st: State, hh: Household, good: string) {
  const use = useOf(st, hh, good),
    saved = savingsNow(st, hh, good, use);
  if (!saved) return use;
  const kept = reserveOf(st, hh, good);
  return use + (kept > 0 ? Math.min(saved, Math.max(0, madeOf(good).held(st, hh) - use - kept)) : saved);
}
// Whether household hh lacks of a good only what it means to save
const saves = (st: State, hh: Household, good: string) =>
  savedOf(hh, good) > 0 && !hh.dissolved && savingsNow(st, hh, good) > 0;
// Of the `n` units maker o spares of a good, those buyer hh may have
const leftFor = (st: State, hh: Household, o: Household, good: string, n: number) =>
  saves(st, hh, good) ? Math.max(0, n - reserveOf(st, o, good)) : n;
// The target household hh holds for a good: the one its plan compiled at its head's last review (sim/plans), else, before a first
// review or with no plan, its need now. One read; allocates nothing.
function target(st: State, hh: Household, good: string) {
  const P = st.plans && st.plans.households,
    plan = P && P.get && P.get(hh.id),
    G = targetOf(plan, good);
  const n = G ? G.level : undefined;
  return n !== undefined ? n : levelOf(st, hh, good);
}
// The level a good is made to with no choice of the head's: the maker's own level where it declares one (butter), else the need.
function levelOf(st: State, hh: Household, good: string) {
  const M = MADE.get(good);
  return M && M.level ? M.level(st, hh) + (savedOf(hh, good) > 0 ? savingsNow(st, hh, good) : 0) : need(st, hh, good);
}
// The bounds of a good's target for household hh, [least, most]: 0 to its need (where finite) and what the place and the hands allow
// beyond it; null for a good no household makes. Read by the head's verb and the page's view, never in a step.
function bounds(st: State, hh: Household, good: string) {
  const M = MADE.get(good);
  if (!M) return null;
  const f = farmOf(st, hh),
    n = M.need(st, hh, f) + savedOf(hh, good),
    most = M.most(st, hh, f, hands(st, hh) * TARGET.spareHours);
  return [0, Number.isFinite(n) ? n + most : most];
}
// What the page shows of the goods' targets: each made good's held stock, the target now, the household's rule's (its need), the
// head's choice (null for none), its bounds and what the head reckons it can place of the asks it read beyond its need (VB-699: its
// estimate, from plan.placed; 0 for none). Plain data.
type GoodView = {
  held: number;
  now: number;
  custom: number;
  chosen: number | null;
  bounds: number[] | null;
  unit: string;
  placed: number;
};
function view(
  st: State,
  hh: Household,
  chosen: Record<string, number | null> | null | undefined,
  placed: Record<string, number> | null | undefined,
) {
  const out: Record<string, GoodView> = {};
  for (const [good, M] of MADE)
    out[good] = {
      held: M.held(st, hh),
      now: target(st, hh, good),
      custom: need(st, hh, good),
      chosen: (chosen && chosen[good]) ?? null,
      bounds: bounds(st, hh, good),
      unit: M.unit,
      placed: (placed && placed[good]) || 0,
    };
  return out;
}
// Ale as a made good: brewed in sim/stores and posted by sim/kinds (both at their size baselines: VB-416, VB-418 split them), so its
// entry is here. BREW.stock barrels by default; beyond that, the barrels the spare hours brew (the grain above the floor is asked at
// the brewing, sim/kinds' brewWanted).
made({
  good: 'ale',
  unit: 'barrel',
  whole: true,
  need: () => BREW.stock,
  most: (st: State, hh: Household, f: Farmstead, spare: number) => Math.floor(spare / BREW.hours),
  held: (st: State, hh: Household) => Stores.aleOf(st, hh),
});
// The need term (the rule sim/foodneed declares) of a good a household keeps a target of, bought at the fair or given when it has none
// of its own to make (salt, iron): what it lacks of its target (`heldOf` its stock) is worth the good's customary worth a measure, or
// what its head reckons a measure worth to it (`worthOf`, rations a quantum: iron's, sim/ironwork); beyond the target it is a keeping
// good only (sim/exchange). The term allocates nothing (one context, reused).
function lackWorth(
  good: string,
  heldOf: (hh: Household) => number,
  worthOf?: (st: State, hh: Household) => number,
  keptFor?: (st: State, hh: Household) => number, // what of the target is kept for others (sim/ironwork's reserve), no lack of its own
) {
  const ctx: WorthCtx = { good: null },
    lack = (due: number, n: number) => (due > n ? due - n : 0);
  return (st: State, c: NeedCtx) => {
    if (!c.good) throw new Error('need of a target good read without a good');
    if (c.good.id !== good || !c.hh) return 0;
    // what it holds for buyers is off both: the target counts it (need), and it lies in the store, theirs, until fetched
    const held = heldFor(st, c.hh, good),
      due = target(st, c.hh, good) - (keptFor ? keptFor(st, c.hh) : 0) - held,
      n = Math.max(0, heldOf(c.hh) - held);
    ctx.good = c.good;
    // savings are worth custom's worth, whatever the good's use is worth
    const worth = worthOf && !saves(st, c.hh, good) ? worthOf(st, c.hh) : Rules.value(st, 'worth', ctx);
    return (worth / c.good.quantum) * (lack(due, n) - lack(due, Math.max(0, n + c.n)));
  };
}
// ---- needs (Kim, 3 Dec 2026; design.md section 7, One planning interface for heads and the player): an order names a need, not a
// good; a target is an order on the need its store serves, in its tier ----
// The tiers, in the order a head fills them: survival, comfort (variety, mood), status and trade.
const TIERS = Object.freeze(['survival', 'comfort', 'status']);
// @tunable NEEDS (Proposed, 3 Dec: a start to refine with Kim): each need's tier and the stores whose targets order it (a season target's
// store, or a made good). Firewood serves warmth (Kim), hay fodder; sowing is the
// grain the plan holds back as seed (one good, grain, two needs: food eats it, sowing holds it; Kim, 3 Dec). Clothes orders the yarn
// spun (sim/textile; sim/dress wears the cloth); fields and the cow are means, not needs. What a head means to place beyond its own need (plan.placed,
// VB-699) is the status and trade tier of the same store.
const NEEDS: Readonly<Record<string, { tier: number; stores: readonly string[] }>> = Object.freeze({
  food: Object.freeze({
    tier: 0,
    stores: Object.freeze(['butter', 'salt meat', 'dried fish', 'salt', 'cookpot', 'cookpot/iron', 'crockery/clay']),
  }),
  warmth: Object.freeze({ tier: 0, stores: Object.freeze(['wood', 'peat']) }),
  fodder: Object.freeze({ tier: 0, stores: Object.freeze(['hay']) }),
  sowing: Object.freeze({ tier: 0, stores: Object.freeze(['seed']) }),
  clothes: Object.freeze({ tier: 0, stores: Object.freeze(['yarn', 'wool', 'cloth', 'sheep']) }),
  tools: Object.freeze({
    tier: 0,
    stores: Object.freeze([
      'quern',
      'whetstone',
      'grindstone',
      ...['ploughshare', 'spade', 'sickle', 'scythe', 'axe'].map((t) => 'tool/' + t),
      'metal/iron',
      'ore/bog',
      'ore/iron',
      'charcoal',
      'clay',
      'tar',
      'ironware',
    ]),
  }),
  drink: Object.freeze({ tier: 1, stores: Object.freeze(['ale', 'kettle', 'metal/copper', 'ore/copper']) }),
  standing: Object.freeze({ tier: 2, stores: Object.freeze(['rooftile', 'hanging']) }), // what a house shows (VB-369)
});
let BY_STORE: Map<string, string> | null = null;
// The need the target of `store` orders, or null (a means: fields, the cow).
function needOf(store: string) {
  if (!BY_STORE) {
    BY_STORE = new Map();
    for (const [n, N] of Object.entries(NEEDS)) for (const x of N.stores) BY_STORE.set(x, n);
  }
  return BY_STORE.get(store) ?? null;
}
// A household's orders by need, as the page reads them (sim/plans headView): for each need its tier and its orders, each a store with
// its target now, the household's own need (custom), the head's choice, what it means to place beyond it (the status and trade tier),
// what the household's plans reserve of it (reservedOf: a project's) and so what the head plans to hold (wanted: now + reserved).
// `targets` and `goods` are headView's own (its season targets, view's made goods). Plain data.
type OrderRow = {
  store: string;
  now: number | null;
  custom: number | null;
  chosen: number | null;
  placed: number;
  reserved: number;
  wanted: number | null;
};
function ordersView(
  targets: Record<string, { now: number; custom: number | null; chosen: number | null }>,
  goods: Record<string, GoodView>,
  reservedOf: (store: string) => number,
) {
  const out: Record<string, { tier: string; orders: OrderRow[] }> = {};
  for (const [n, N] of Object.entries(NEEDS)) out[n] = { tier: TIERS[N.tier], orders: [] };
  // no cap of its own (Infinity: butter and salt meat are what the milk and the meat give, peat what the fuel's goal asks): null
  const fin = (v: number | null) => (v === null || Number.isFinite(v) ? v : null);
  const row = (store: string, x: { now: number; custom: number | null; chosen: number | null }, placed = 0) => {
    const n = needOf(store);
    if (!n) return;
    const now = fin(x.now),
      reserved = reservedOf(store);
    // what the head plans to hold: its order and what other plans reserve of the store (Kim, 3 Dec: fodder X and roofing Y, Z = X + Y)
    out[n].orders.push({
      store,
      now,
      custom: fin(x.custom),
      chosen: x.chosen,
      placed,
      reserved,
      wanted: now === null ? null : now + reserved,
    });
  };
  for (const [store, x] of Object.entries(targets)) row(store, x);
  for (const [good, g] of Object.entries(goods)) row(good, g, g.placed);
  return out;
}
export {
  TARGET,
  holds,
  heldFor,
  savings,
  useOf,
  saves,
  leftFor,
  MADE,
  made,
  madeOf,
  isMade,
  madeGoods,
  hands,
  need,
  short,
  target,
  levelOf,
  lackWorth,
  bounds,
  view,
  TIERS,
  NEEDS,
  needOf,
  ordersView,
};

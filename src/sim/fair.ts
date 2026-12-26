// @sys sim/fair [agency]: the fair (VB-302; design.md, The fair: barter between villages): a dealer of each household at a gathering carries its
import type {
  State,
  Household,
  Pawn,
  Offer,
  OfferSide,
  Load,
  Lot,
  FairDay,
  FairRecord,
  Quanta,
  SwapSide,
  CommandOf,
} from '../types.ts';
import type { Cal } from './rules.ts';
import * as VB from '../vb.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import * as Norms from './norms.ts';
import { DAY, TRAVEL, GATHERING, cal } from './rules.ts';
import * as Rules from './registry.ts';
import { on, emit } from './events.ts';
import { issue, register } from './commands.ts';
import { next as rnd } from './rng.ts';
import { log, personEvent, fullName, living, age, played, unplanned } from './records.ts';
import { book, remember, balancesOf } from './relations.ts';
import { herdOf, makeHerd, hasTeam } from './herds.ts';
import * as Lying from './lying.ts';
import * as Goods from './goods.ts';
import * as Targets from './targets.ts';
import { takeFood, addFood, larderOf } from './larder.ts';
import * as Stores from './stores.ts';
import * as Yields from './yields.ts';
import { passed } from './traffic.ts';
import { floorOf } from './hunger.ts';
import { margin } from './spare.ts';
import * as Offers from './offers.ts';
import { propriety, spares } from './exchange.ts';
import * as Deal from './deal.ts';
import { needValue, KEEPING } from './deal.ts';
import * as Carts from './carts.ts';
import { retune } from './work.ts';
import { onDealing } from './journeyplan.ts';
import { bed, travelling, placeOf, tileAt } from './pose.ts';
import { ofAge } from './ages.ts';
// The pawn fields this module owns, declared beside their code (the shared record is src/types.ts's Pawn; TypeScript merges them).
declare module '../types.ts' {
  interface Pawn {
    load?: Load | null;
  }
}
//   household's margin as a load, swaps it in whole quanta with the dealers it meets there (need accepts, customary worth books the
//   residual as goodwill), and carries what it holds home; the swap (an offer on the basis `swap` of sim/offers, settled by the verb
//   `swap`), the fair's counts and its log line
// @state pawn.load: absent or null, else {household (the household whose goods it carries), until (the game hour the gathering ends:
//   from then the load goes into that household's store once its dealer is home), lots[] ({good, n (units: rations, barrels, hides), parts
//   (grain: rations by crop), until (a larder good's: when it spoils), head (an animal's: its record in the herd it left, the lot one
//   head), got (true: taken in a swap, to be passed on)}), cap (what the load may weigh: the back's, or the cart's it has out, VB-1478)}:
//   what the pawn carries to exchange. Written only here; plain data, saved with the pawn.
// @state st.fair: absent until the first load, else {loads[] (ids of the pawns with a load, in the order they were loaded), fairs[] (the
//   fairs held this year: {host (village), year, dealers, proposals, deals, worth ({good: rations of customary worth that changed hands}),
//   noChange (refused deals both sides would have taken at a ratio whole quanta cannot make), hard (hard bargains), told (its log line is
//   written)}), goods ({good: {packed, home, laid, lost}}: units packed from the stores, put back, laid where a dealer fell on the road (sim/lying),
//   and lost with it)}.
//   Written only here; plain data, saved.

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/fair', {
  fair: {}, // the fair at a gathering: its deals, what changed hands, those that failed for want of change (VB-302)
  swap: { keep: 'short' }, // a deal at the fair, each side's (VB-302)
});

// The tunables (the agent's starting values; design.md, The fair): the goods a load may hold (an animal walks beside its dealer and weighs nothing, VB-1478);
// the most animals a dealer leads (animals); the weight of a lump in rations of a back load (3 sacks or lots, or 2 barrels, a back; a
// hide is light); the hours of a fair's day in
// which dealers propose, a slice of them each hour, [from, to); the others it proposes to after its partners; the most quanta of a good
// on either side of a deal haggled over (haggle); a quantum is packed while
// giving it up costs its household at most `bring` times its customary worth (its margin), and `room` of the back load is left for
// what it takes (a sack, or a lot); the played pawn's hours to answer.
const ANIMALS = ['cattle/heifer', 'cattle/steer', 'cattle/cow']; // an ox is the team's, and stays
// The weight in rations of a back load of each lump (goods' lump name); a lump not listed here weighs nothing (sim/asks carried).
const WEIGHT: Record<string, number> = {
  sack: 10,
  lot: 10,
  barrel: 15,
  hide: 5,
  bloom: 5,
  bar: 5,
  kettle: 3,
  cauldron: 3,
  whetstone: 1,
  tool: 1,
  pot: 3,
  fleeces: 3,
  crockery: 6,
  length: 3,
  load: 30, // charcoal, a back's all; roof tiles, two to a back
  head: 0,
};
const FAIR = {
  goods: [
    'grain',
    'butter',
    'salt meat',
    'dried fish',
    'salt herring',
    'tar',
    'hide',
    'salt',
    'metal/iron',
    'charcoal', // for the smithy and the furnaces (VB-2246)
    'metal/copper', // a bar of the copper furnace (VB-738)
    'kettle', // a copper kettle (VB-739; Kim, 22 Dec 2026: a household with no copper gets one at the door)
    'cookpot/iron', // a smith's iron cooking pot (VB-2229)
    'tool/ploughshare', // the smith's tools (VB-2244)
    'tool/spade',
    'tool/sickle',
    'tool/scythe',
    'tool/axe',
    'whetstone/slate',
    'whetstone/sandstone',
    'cookpot', // the cooking pot (VB-2216; Kim, 21 Dec: a household with clay fires for sale), a pot 3 of a back load
    'wool', // two fleeces, beyond what its household spins for its own dress (VB-1976)
    'cloth', // a length of cloth (VB-2221), woven to order for a well-off house's dress
    'crockery/clay', // clay crockery (VB-2226), a set of bowls, plates and jars
    'rooftile', // roof tiles, a back load of them (VB-368)
    ...ANIMALS,
  ],
  animals: 2,
  weight: WEIGHT,
  hours: [10, 16],
  others: 4,
  haggle: 3,
  bring: 1,
  room: 10,
  answerHours: 1,
};
const TOLERANCE = 1e-9;
const worth = (good: string) => Norms.norm('worth', good);
const quantum = (good: string) => Goods.goodOf(good).quantum;
const weightOf = (good: string) => FAIR.weight[Goods.goodOf(good).lump as keyof typeof FAIR.weight];
const isAnimal = (good: string) => Goods.goodOf(good).unit === 'head';
// a larder food kept in lots by date; a counted one (salted butter, Kim 14 Dec 2026) is in the stores' counts
const inLarder = (good: string) =>
  good !== 'grain' && Goods.goodOf(good).class === 'food' && Goods.goodOf(good).store === null;
// Rations of food in lots of a load
const foodIn = (lots: Lot[]) => lots.reduce((s, x) => s + (Goods.goodOf(x.good).class === 'food' ? x.n : 0), 0);
// The load dealer id carries: read where a swap's check has already found both carry one (swapWhy).
function loadOf(st: State, id: number): Load {
  const l = st.pawns[id].load;
  if (!l) throw new Error(`pawn ${id} deals without a load`);
  return l;
}
const fairOf = (st: State): FairRecord => st.fair || (st.fair = { loads: [], fairs: [], goods: {} });
const tally = (st: State, good: string) => {
  const g = fairOf(st).goods;
  return g[good] || (g[good] = { packed: 0, home: 0, laid: 0, lost: 0 });
};
// ---- a load: lots of goods in a pawn's custody ----
// Units of `good` in load l; its weight in rations of a back load; the customary worth of the keeping goods it took to pass on.
function held(l: Load, good: string) {
  let n = 0;
  for (const x of l.lots) if (x.good === good) n += x.n;
  return n;
}
function weight(l: Load) {
  let w = 0;
  for (const x of l.lots) w += (x.n / quantum(x.good)) * weightOf(x.good);
  return w;
}
function kept(l: Load) {
  let v = 0;
  for (const x of l.lots) if (x.got && Goods.goodOf(x.good).keeping) v += (x.n / quantum(x.good)) * worth(x.good);
  return v;
}
// The goods load l holds, each once, in FAIR.goods' order
const goodsIn = (l: Load) => FAIR.goods.filter((g) => held(l, g) >= quantum(g) - TOLERANCE);
// n units of `good` taken out of load l, the lots that spoil first first (grain's crops in proportion): the lots taken
function takeOut(l: Load, good: string, n: number) {
  const out: Lot[] = [];
  const lots = l.lots
    .filter((x) => x.good === good)
    .sort((a, b) => (a.until ?? Infinity) - (b.until ?? Infinity) || (b.grade ?? 0) - (a.grade ?? 0)); // the best made first
  for (const x of lots) {
    if (n <= TOLERANCE) break;
    const k = Math.min(x.n, n),
      part: Lot = { good, n: k };
    if (x.parts) {
      const parts: Record<string, number> = {};
      for (const c in x.parts) {
        parts[c] = (x.parts[c] * k) / x.n;
        x.parts[c] -= parts[c];
      }
      part.parts = parts;
    }
    if (x.until !== undefined) part.until = x.until;
    if (x.head) part.head = x.head;
    if (x.grade !== undefined) part.grade = x.grade;
    x.n -= k;
    n -= k;
    out.push(part);
  }
  l.lots = l.lots.filter((x) => x.n > TOLERANCE);
  return out;
}
// The goods of which a household keeps its own need and spares the rest
const NEEDED = new Set([
  'charcoal',
  'cloth',
  'cookpot',
  'cookpot/iron',
  'crockery/clay',
  'wool',
  'kettle',
  'metal/copper',
  'rooftile',
]);
// What household hh can spare of a good for the load: grain above its floor, the rest what it holds
function spare(st: State, hh: Household, good: string) {
  if (good === 'grain') return margin(st, hh, 'pay');
  if (isAnimal(good)) {
    const subtype = Goods.goodOf(good).subtype;
    return hh.farmstead !== null && subtype !== null && spares(st, hh, subtype) ? 1 : 0;
  }
  if (good === 'tar') return Stores.heldOf(hh, 'tar');
  if (good === 'hide') return Stores.heldOf(hh, 'hide');
  if (good === 'salt') return Stores.heldOf(hh, 'salt'); // boiled at a spring (VB-700)
  // smelted from bog ore (VB-701): beyond what its own tools' mending needs (21 Dec 2026: an order took a maker's own)
  if (good === 'metal/iron') return Math.max(0, Stores.heldOf(hh, 'metal/iron') - Targets.need(st, hh, 'metal/iron'));
  // the smith's wares and copper beyond the household's own need (VB-2229: read as larder food, they were never packed)
  // cooking pots and crockery beyond the household's need (VB-2216): one in use, or its spare, is not for the fair;
  // nor is the wool its people's dress takes (VB-1976)
  if (NEEDED.has(good) || good.startsWith('tool/'))
    return Math.max(0, Targets.MADE.get(good).held(st, hh) - Targets.need(st, hh, good));
  if (Goods.kindIn(good) !== null && Goods.baseOf(good) === 'whetstone') return Stores.heldOf(hh, good); // VB-743
  return Stores.larderFood(hh, good); // a larder food: its lots, or its count (salted butter, salt meat, kept fish: Kim, 14 Dec 2026)
}
VB.counter(
  'fairPack',
  "A good weighed for a dealer's load as it sets out for the gathering, once a year (sim/fair, VB-302)",
);
// What giving up a quantum of `good` costs household hh by need, against its customary worth; null when it has none to spare
function cost(st: State, hh: Household, good: string) {
  VB.count.fairPack++;
  return spare(st, hh, good) + TOLERANCE < quantum(good) ? null : -needValue(st, hh, good, -1) / worth(good);
}
// A quantum of `good` taken from household hh's store into a lot, through sim/stores with the reason 'fair'
function packLot(st: State, hh: Household, good: string): Lot {
  const n = quantum(good),
    why = { kind: 'fair', to: 'the fair' };
  if (isAnimal(good)) {
    // the head leaves its herd (as sim/droving's giveAnimal takes it; its hay stays in the barn, the beast is back in days)
    const src = herdOf(st, hh, 'cattle');
    if (!src) throw new Error(`${good} packed without a herd`); // spare counts a head only in a herd
    const [head] = src.head.splice(
      src.head.findIndex((h) => h.kind === Goods.goodOf(good).subtype),
      1,
    );
    src.cull = src.cull.filter((e) => src.head.some((h) => h.id === e.head));
    return { good, n: 1, head };
  }
  if (good === 'grain') {
    const parts: Record<string, number> = {};
    return { good, n: Stores.takeSpare(st, hh, n, why, parts), parts };
  }
  const grade = Stores.bestGrade(hh, good); // a good kept by grade: its best is sold, and keeps its grade
  if (grade >= 0) return { good, n: Stores.take(st, hh, good, n, { ...why, grade }), grade };
  if (!inLarder(good)) return { good, n: Stores.take(st, hh, good, n, why) };
  let until = Infinity;
  for (const x of hh.larder) if (x.kind === good && x.n > TOLERANCE) until = Math.min(until, x.until);
  const got = takeFood(st, hh, n, Infinity, good);
  Stores.record(st, hh, good, -got, why);
  return { good, n: got, until };
}
// Lot x goes into household hh's store (a larder good spoils by its own date)
function unpackLot(st: State, hh: Household, x: Lot) {
  const why = { kind: 'fair', from: 'the fair' };
  const herd = x.head ? herdOf(st, hh, 'cattle') || makeHerd(st, hh, 'cattle') : null;
  if (herd && x.head)
    herd.head.push(x.head); // led home by the dealer who got it
  else if (x.good === 'grain') Stores.put(st, hh, 'grain', x.n, why, x.parts);
  else if (!inLarder(x.good)) Stores.put(st, hh, x.good, x.n, x.grade === undefined ? why : { ...why, grade: x.grade });
  else {
    addFood(st, hh, x.good, x.n, Math.max(0, ((x.until ?? Infinity) - st.t) / DAY));
    Stores.record(st, hh, x.good, x.n, why);
  }
  tally(st, x.good).home += x.n;
}
// The dealer of household hh sets out for the gathering (sim/gathering's 'gatheringSetOut', as it takes its pack): the household's first
// goer of age (sim/ages) loads its margin, the goods that cost it least by need against their worth first, a quantum while
// giving it up costs no more than FAIR.bring times its worth, up to a back load (TRAVEL.load) less FAIR.room for what it takes. One with
// nothing to spare carries none.
function loadUp(st: State, d: { pawn: number; household: number | null; until: number }) {
  if (d.household === null) return; // a pawn of no household deals for none
  const p = st.pawns[d.pawn],
    hh = st.households[d.household];
  if (!p.alive || p.load || !ofAge(st, p) || hh.dissolved) return;
  const f = fairOf(st);
  if (f.loads.some((id: number) => st.pawns[id].load?.household === hh.id)) return;
  const order: [number, string][] = [];
  for (const g of FAIR.goods) {
    const c = cost(st, hh, g);
    if (c !== null && c <= FAIR.bring) order.push([c, g]);
  }
  order.sort((a, b) => a[0] - b[0] || FAIR.goods.indexOf(a[1]) - FAIR.goods.indexOf(b[1]));
  // what others have ordered of its household goes in before all else (sim/asks: makers work to order)
  const due = new Map<string, number>();
  emit(st, 'fairPacks', { household: hh.id, due });
  order.sort((a, b) => (due.has(b[1]) ? 1 : 0) - (due.has(a[1]) ? 1 : 0));
  const lots: Lot[] = [];
  // what it carries: the household's best cart free, an ox cart if its team is (sim/carts), else the back's load
  let w = 0,
    animals = 0;
  const cap = hh.farmstead === null ? TRAVEL.load : Carts.lend(st, hh, p.id, hasTeam(st, hh));
  // what was ordered goes in first, whatever giving it up costs by need: the order is a promise (21 Dec 2026: blooms beyond the
  // household's need cost more than their worth to part with, so ordered iron stayed home)
  for (const [g, n] of due)
    for (let k = 0; k < n - TOLERANCE && spare(st, hh, g) + TOLERANCE >= quantum(g); k += quantum(g)) {
      if (isAnimal(g) || w + weightOf(g) > cap - FAIR.room + TOLERANCE) break;
      const x = packLot(st, hh, g);
      tally(st, g).packed += x.n;
      lots.push(x);
      w += weightOf(g);
    }
  for (const [, g] of order)
    while (w + weightOf(g) <= cap - FAIR.room + TOLERANCE) {
      if (isAnimal(g) && animals >= FAIR.animals) break;
      const c = cost(st, hh, g);
      if (c === null || c > FAIR.bring) break;
      const x = packLot(st, hh, g);
      tally(st, g).packed += x.n;
      lots.push(x);
      w += weightOf(g);
      if (isAnimal(g)) animals++;
    }
  if (!lots.length) {
    Carts.unlend(st, hh, p.id, false);
    return;
  }
  p.load = { household: hh.id, until: d.until, lots, cap };
  retune(st, hh); // the team is off with the cart, at no plough
  f.loads.push(p.id);
}
on('gatheringSetOut', 'sim/fair', loadUp);
// The load goes home: its lots into the household's store (the one it was packed for, else the dealer's own), or lost with nobody to
// take them; the dealer carries none. The swaps it offered or was offered that are still open lapse with the load they were to be
// made from (VB-1598: the played pawn's answer was waited for; the question leaves its prompt with the offer), before the goods go.
function unload(st: State, p: Pawn, lost = false) {
  const l = p.load,
    f = fairOf(st);
  if (!l) return;
  for (const o of st.offers.filter((x) => x.basis === 'swap' && (x.from === p.id || x.to === p.id)))
    Offers.conclude(st, o, p.alive ? 'the fair is over' : `${fullName(p)} has died`);
  let hh: Household | null = st.households[l.household];
  if (hh.dissolved)
    hh = p.household === null || st.households[p.household].dissolved ? null : st.households[p.household];
  for (const x of l.lots)
    if (hh && !lost && (!x.head || hh.farmstead !== null)) unpackLot(st, hh, x);
    else tally(st, x.good).lost += x.n;
  const owner = st.households[l.household];
  if (!owner.dissolved) {
    Carts.unlend(st, owner, p.id); // the cart and its team are home
    retune(st, owner);
  }
  p.load = null;
  f.loads.splice(f.loads.indexOf(p.id), 1);
}
// A dealer is home: in its house for the night, not away, at no occasion
function atHome(st: State, p: Pawn) {
  const a = st.agents[p.id];
  if (!a || a.away !== undefined || a.occasion != null || !a.inside || p.household === null) return false;
  const hh = st.households[p.household];
  return !hh.dissolved && hh.farmstead !== null && bed(st, a) === st.farmsteads[hh.farmstead].house;
}
// A dealer who sets out on a stay that is not its gathering's (a lodge, a fetch's journey: sim/journeys open), or on any once its gathering
// is over, leaves the load at home, set down as it sets out: the goods go to a gathering with their dealer or not at all. Without this a
// load rode along (the 40-year save, Extended checks 10-11 Dec: a dealer lodged away nine days after its fair; another, loaded at home,
// went on a fetch of many days in place of the gathering).
// A dealer with its load packed is sent on no haul nor fetch before the fair (sim/gifts haulerOf): the trip set its load down.
onDealing((st: State, id: number) => !!st.pawns[id].load);
on('leftDay', 'sim/fair', (st: State, s: { pawn: number; why?: string }) => {
  const p = st.pawns[s.pawn];
  if (s.why !== undefined && p && p.alive && p.load && (st.t >= p.load.until || s.why !== 'gathering')) unload(st, p);
});
// A dealer who dies: at home its load goes into the store; on the road its grain lies where it fell, for its household to fetch
// (sim/lying), and the rest is lost (counted)
on('died', 'sim/fair', (st: State, d: { pawn: number }) => {
  const p = st.pawns[d.pawn],
    l = p.load;
  if (!l) return;
  if (atHome(st, p)) return unload(st, p);
  const a = st.agents[p.id],
    hh = st.households[l.household];
  if (a && !hh.dissolved)
    for (const x of takeOut(l, 'grain', held(l, 'grain'))) {
      const [px, py] = travelling(a) ? placeOf(st, a) : [a.x, a.y];
      Lying.leave(
        st,
        'leftGrain',
        x.n,
        tileAt(st, px, py),
        { type: 'household', id: hh.id },
        { x: px, y: py, of: { parts: x.parts } },
      );
      tally(st, 'grain').laid += x.n;
    }
  // an animal on the road is found by its household's own: it goes back to the herd it left
  if (a && !hh.dissolved && hh.farmstead !== null)
    for (const x of l.lots)
      if (x.head) {
        unpackLot(st, hh, x);
        x.n = 0;
      }
  l.lots = l.lots.filter((x) => x.n > TOLERANCE);
  unload(st, p, true);
});
// ---- the swap ----
// Whether pawns a and b are in one place: at one occasion, or on one tile and neither on the road (Kim, 16 Nov: a swap is never agreed
// at a distance)
function together(st: State, a: number, b: number) {
  const x = st.agents[a],
    y = st.agents[b];
  if (!x || !y) return false;
  if (x.occasion != null) return x.occasion === y.occasion;
  return !travelling(x) && !travelling(y) && tileAt(st, ...placeOf(st, x)) === tileAt(st, ...placeOf(st, y));
}
// The lots of a swap's side: of one good named alone, or of several (Kim, 26 Dec 2026: the fair is bargained at the one table)
const lotsOf = (x: SwapSide): Quanta[] => ('lots' in x ? x.lots : [x]);
// Whole quanta of goods a load may hold, each good once
const termsOk = (x: SwapSide | undefined): x is SwapSide => {
  if (!x) return false;
  const lots = lotsOf(x);
  return (
    Array.isArray(lots) &&
    lots.length > 0 &&
    lots.every((t) => !!t && FAIR.goods.includes(t.good) && Number.isInteger(t.n) && t.n > 0) &&
    new Set(lots.map((t) => t.good)).size === lots.length
  );
};
const weightIn = (lots: readonly Quanta[]) => lots.reduce((s, t) => s + t.n * weightOf(t.good), 0);
// Why pawns `from` and `to` could swap nothing, whatever the goods, wherever they stand, or null (swapWhy's first part)
function dealersWhy(st: State, from: number, to: number | OfferSide) {
  const q = typeof to === 'number' && Number.isInteger(to) ? st.pawns[to] : null;
  if (!q || !q.alive || from === to) return `there is no other pawn ${to} to deal with`;
  const pl = st.pawns[from].load,
    ql = q.load;
  if (!pl || !ql) return 'each deals from a load it carries';
  if (pl.household === ql.household) return 'one does not deal with its own household';
  if (st.households[pl.household].dissolved || st.households[ql.household].dissolved)
    return 'one deals for a household that is gone';
  return null;
}
// Whether load l, of weight w, would be more than its dealer carries once `out` of its weight is given and `got` taken
const tooHeavy = (l: Load, w: number, out: number, got: number) => w - out + got > l.cap + TOLERANCE;
// Whether custom allows `give` for `take`, from both sides: how much food a household has makes a deal hard, never forbidden, so none is read
const allowed = (give: string, take: string) => {
  const a = Goods.goodOf(give).class,
    b = Goods.goodOf(take).class;
  return Norms.norm('proper', a, b, Infinity) !== 'none' && Norms.norm('proper', b, a, Infinity) !== 'none';
};
// Why dealer p does not carry the lots it would give, or null
function lacks(p: Pawn, l: Load, lots: readonly Quanta[]) {
  for (const t of lots) {
    const n = t.n * quantum(t.good);
    if (held(l, t.good) + TOLERANCE < n) return `${fullName(p)} carries no ${n} ${t.good}`;
  }
  return null;
}
// Why pawn `from` may not swap `gives` (quanta of goods from its load) for `wants` (quanta from pawn to's), or null: both living with a
// load, in one place, the goods held, custom allows them (land is never offered), and both loads still within a back load after.
function swapWhy(
  st: State,
  from: number,
  to: number | OfferSide,
  gives: SwapSide | undefined,
  wants: SwapSide | undefined,
) {
  const why = dealersWhy(st, from, to);
  if (why || typeof to !== 'number') return why;
  const p = st.pawns[from],
    q = st.pawns[to],
    pl = loadOf(st, from),
    ql = loadOf(st, to);
  if (!termsOk(gives) || !termsOk(wants)) return `cannot swap ${JSON.stringify(gives)} for ${JSON.stringify(wants)}`;
  const a = lotsOf(gives),
    b = lotsOf(wants);
  if (a.some((x) => b.some((y) => x.good === y.good)))
    return `cannot swap ${JSON.stringify(gives)} for ${JSON.stringify(wants)}`;
  if (!together(st, from, to)) return `${fullName(p)} and ${fullName(q)} are not in one place`;
  const short = lacks(p, pl, a) || lacks(q, ql, b);
  if (short) return short;
  const wg = weightIn(a),
    wt = weightIn(b);
  if (tooHeavy(pl, weight(pl), wg, wt) || tooHeavy(ql, weight(ql), wt, wg))
    return 'it would load one of them beyond its load';
  if (a.some((x) => b.some((y) => !allowed(x.good, y.good)))) return 'custom does not allow it';
  return null;
}
const ctx: { giver: number | null; receiver: number | null; from: Household | null; to: Household | null } = {
  giver: null,
  receiver: null,
  from: null,
  to: null,
}; // reused, so the allowance allocates nothing
VB.counter(
  'fairWeigh',
  'A swap weighed by a dealer at the fair: the dealers present times their proposals, three days a year (sim/fair, VB-302)',
);
// The swap's value of a lot (sim/deal LotValue): by need, but a keeping good is given up at its worth at least, as anyone takes it at its
// worth (design.md, Keeping goods): it passes for need, not round the green.
const swapValue: Deal.LotValue = (st, hh, lot, sign) => {
  const v = Deal.byNeed(st, hh, lot, sign);
  return sign > 0 || !Goods.goodOf(lot.good).keeping ? v : -Math.max(-v, lot.n * worth(lot.good));
};
// A lot as one dealer weighs it, given or taken: its value to that dealer (swapValue) and its need alone, with no room left for goods to
// pass on (needAlone), each reckoned when first read and kept with the lot, for a meeting weighs the same lot in many swaps and nothing
// changes hands before its offer. Made for one meeting or one weighing, never saved.
type Weighed = Deal.DealLot & { value?: number; need?: number };
const lotValue = (st: State, hh: Household, x: Weighed, sign: 1 | -1) => (x.value ??= swapValue(st, hh, x, sign));
const needAlone = (st: State, hh: Household, x: Weighed, sign: 1 | -1) =>
  (x.need ??= needValue(st, hh, x.good, sign * x.n, sign > 0 ? KEEPING.cap : 0));
// reused by weighAs, so a swap's weighing allocates only its verdict
const NO_LOTS: Weighed[] = [],
  side: Deal.Side = {
    hh: null as unknown as Household,
    gives: NO_LOTS,
    gets: NO_LOTS,
    allowance: 0,
    floorOk: true,
    value: lotValue,
  };
// A dealer toward another, the same for every swap between the two: its load's household, its allowance toward the other (rations), the
// grain that household has with what the dealer carries, the floor it keeps (reckoned when it first gives grain), and the customary worth
// it carries to pass on (kept).
type Dealer = { hh: Household; allowance: number; grain: number; floor?: number; kept: number };
function dealerOf(st: State, me: number, other: number): Dealer {
  const l = loadOf(st, me),
    hh = st.households[l.household];
  ctx.giver = me;
  ctx.receiver = other;
  ctx.from = hh;
  ctx.to = st.households[loadOf(st, other).household];
  const allowance = Rules.value(st, 'dealAllowance', ctx);
  ctx.from = ctx.to = null;
  return { hh, allowance, grain: Stores.grainOf(hh) + held(l, 'grain'), kept: kept(l) };
}
// How dealer d weighs giving lots `gives` for lots `wants`: {gain (by need), allowance (toward the other: goodwill and opinion, near zero
// between strangers), both in days of survival (sim/deal), floorOk, accept}.
function weighAs(st: State, d: Dealer, gives: Weighed[], wants: Weighed[]) {
  VB.count.fairWeigh++;
  side.gives = gives;
  side.gets = wants;
  side.hh = d.hh;
  side.allowance = d.allowance;
  // food given from the load leaves the household its floor, counting what it carries (the store itself is not touched by a deal)
  const grain = gives.find((x) => x.good === 'grain');
  side.floorOk = !grain || d.grain - grain.n * quantum('grain') >= (d.floor ??= floorOf(st, d.hh)) - TOLERANCE;
  return Deal.weigh(st, side); // gain and allowance in days of survival of hh (sim/deal)
}
// How pawn `me` (dealing for its load's household) weighs giving `gives` for `wants` from pawn `other` (weighAs). The quanta may be
// fractional, to ask what a deal at an exact ratio would do (the count of deals that failed for want of change).
function weigh(st: State, me: number, other: number, gives: SwapSide, wants: SwapSide) {
  const d = dealerOf(st, me, other);
  return weighAs(st, d, given(gives), taken(wants, d.kept));
}
const given = (x: SwapSide): Weighed[] => lotsOf(x).map((t) => ({ good: t.good, n: t.n }));
const taken = (x: SwapSide, kept: number): Weighed[] => lotsOf(x).map((t) => ({ good: t.good, n: t.n, kept }));
const words = (x: SwapSide) =>
  lotsOf(x)
    .map((t) => {
      const g = Goods.goodOf(t.good);
      return `${t.n} ${g.lump}${t.n === 1 ? '' : 's'}${g.lump === t.good ? '' : ` of ${Goods.wordOf(t.good)}`}`;
    })
    .join(', ')
    .replace(/, ([^,]*)$/, ' and $1');
// The fair at the occasion pawn id stands at (a day of a gathering), or null
function fairAt(st: State, id: number) {
  const a = st.agents[id],
    o = a && a.occasion != null ? st.occasions.find((x) => x.id === a.occasion) : null;
  if (!o || o.kind !== 'gathering') return null;
  const year = cal(st.t).year,
    f = fairOf(st);
  let r: FairDay | undefined = f.fairs.find((x) => x.host === o.village && x.year === year);
  if (!r) {
    r = { host: o.village, year, dealers: 0, proposals: 0, deals: 0, worth: {}, noChange: 0, hard: 0, told: false };
    f.fairs.push(r);
  }
  return r;
}
// The verb's act (only the verb `swap` calls it): the goods change loads, custody to custody, and the residual in customary worth is
// booked between the two who dealt; a hard bargain is remembered against the side that drove it.
function swapLoads(st: State, c: CommandOf<'swap'>) {
  const from = c.actor,
    to: number = c.target,
    { gives, wants } = c.args;
  if (!gives || !wants) return; // the check has found both
  const p = st.pawns[from],
    q = st.pawns[to];
  const pl = loadOf(st, from),
    ql = loadOf(st, to);
  const mine = lotsOf(gives),
    its = lotsOf(wants),
    a = mine.flatMap((t) => takeOut(pl, t.good, t.n * quantum(t.good))),
    b = its.flatMap((t) => takeOut(ql, t.good, t.n * quantum(t.good)));
  for (const x of a) ql.lots.push({ ...x, got: true });
  for (const x of b) pl.lots.push({ ...x, got: true });
  const { give: wg, get: wt } = worthOf(gives, wants);
  const food = foodIn(b) - foodIn(a); // what the swap brings p's household in food, and costs q's (sim/yields)
  Yields.dealt(st.households[pl.household], food);
  Yields.dealt(st.households[ql.household], -food);
  const hp = st.households[pl.household],
    hq = st.households[ql.household],
    fair = fairAt(st, from);
  for (const t of mine) passed(st, hp, hq, t.good, t.n * quantum(t.good));
  for (const t of its) passed(st, hq, hp, t.good, t.n * quantum(t.good));
  if (wg > wt) book(st, from, to, wg - wt);
  else if (wt > wg) book(st, to, from, wt - wg);
  let hard = false;
  if (mine.some((x) => its.some((y) => propriety(st, hp, x.good, y.good) === 'hard'))) {
    remember(st, from, to, 'hardBargain'); // the side that gave its animal for food in want remembers the one who drove it
    hard = true;
  }
  if (its.some((x) => mine.some((y) => propriety(st, hq, x.good, y.good) === 'hard'))) {
    remember(st, to, from, 'hardBargain');
    hard = true;
  }
  if (fair) {
    fair.deals++;
    if (hard) fair.hard++;
    for (const t of [...mine, ...its]) fair.worth[t.good] = (fair.worth[t.good] || 0) + t.n * worth(t.good);
  }
  const text = (x: SwapSide, y: SwapSide, other: number) =>
    `Swapped ${words(x)} for ${words(y)} with ${fullName(st.pawns[other])}`;
  personEvent(st, from, 'swap', text(gives, wants, to), { other: to, n: Math.round(wg) });
  personEvent(st, to, 'swap', text(wants, gives, from), false);
}
// The arguments of this module's verbs (sim/commands), declared beside their handlers: rows of src/types.ts's VerbArgs.
declare module '../types.ts' {
  interface VerbArgs {
    swap: { gives?: SwapSide; wants?: SwapSide };
  }
}
// swap(target, {gives, wants}): the actor gives `gives` ({good, n quanta}, or lots of them) from its load for `wants` from the target's, settling an offer
// on the basis `swap` both said yes to: everything changes or nothing (target-v2, 4.1)
register('swap', {
  name: 'Swap',
  does: "Give goods from one's load for goods from another's.",
  check: (st: State, c: CommandOf<'swap'>) =>
    living(st, c.actor) ||
    (c.source !== 'offer' ? 'a swap is settled from an offer both said yes to' : null) ||
    swapWhy(st, c.actor, c.target, c.args && c.args.gives, c.args && c.args.wants),
  run: (st: State, c: CommandOf<'swap'>) => swapLoads(st, c),
});
// The basis `swap` (VB-690): the maker offers goods from its load for goods from the other's, and weighs it first (the played pawn is not
// bound by its allowance: The gift, The player's gift); the other answers by its need and allowance. A no is no slight: nobody
// remembers it, and the fair counts it.
Offers.basis('swap', {
  books: 'goodwill',
  proposal: true,
  // it stands while both still carry their loads at the fair (unload ends it), and is carried out where the two stand together
  wait: (st: State, o: Offer) => {
    const l = st.pawns[Offers.pawnSide(o.to, 'swap')].load;
    return Math.max(FAIR.answerHours, l ? l.until - st.t : 0) / DAY;
  },
  ready: (st: State, o: Offer) => together(st, Offers.pawnSide(o.from, 'swap'), Offers.pawnSide(o.to, 'swap')),
  memory: false,
  what: (st: State, o: Offer) => `a swap of ${words(o.gives)} for ${words(o.wants)}`,
  check: (st: State, o: Offer, c) => {
    const from = Offers.pawnSide(o.from, 'swap');
    const why = swapWhy(st, from, o.to, o.gives, o.wants);
    if (why) return why;
    if (c.source !== 'player' && !weigh(st, from, Offers.pawnSide(o.to, 'swap'), o.gives, o.wants).accept)
      return `${fullName(st.pawns[from])} would not gain by it`;
    return {};
  },
  answers: (st: State, o: Offer) => [{ key: 'to', by: Offers.pawnSide(o.to, 'swap'), yes: null }],
  // both still carry their loads: an open swap lapses when either is unpacked (unload)
  weigh: (st: State, o: Offer) =>
    weigh(st, Offers.pawnSide(o.to, 'swap'), Offers.pawnSide(o.from, 'swap'), o.wants, o.gives).accept,
  refused: () => {},
  settle: (st: State, o: Offer) =>
    issue(st, {
      actor: Offers.pawnSide(o.from, 'swap'),
      verb: 'swap',
      target: Offers.pawnSide(o.to, 'swap'),
      args: { gives: o.gives, wants: o.wants },
      source: 'offer',
    }),
});
// What the played pawn is told before it gives grain below its household's floor in a swap (The gift, The player's gift): null, or the
// rations under the floor after it. Reads only.
function swapWarning(st: State, id: number, gives: SwapSide | undefined) {
  const l = st.pawns[id].load,
    grain = gives && lotsOf(gives).find((t) => t.good === 'grain');
  if (!l || !grain) return null;
  const hh = st.households[l.household],
    below = floorOf(st, hh) - (Stores.grainOf(hh) + held(l, 'grain') - grain.n * quantum('grain'));
  return below > TOLERANCE ? { below } : null;
}
// ---- the player's swap (VB-303; design.md, The gathering, What the player sees) ----
// A swap's customary worth, in rations: {give, get}, of what the actor gives and of what it gets; the residual booked is give less get.
// One reckoning, for the swap (swapLoads) and for what its table says would be booked (swapTable).
const worthIn = (x: SwapSide) => lotsOf(x).reduce((s, t) => s + t.n * worth(t.good), 0);
const worthOf = (gives: SwapSide, wants: SwapSide) => ({ give: worthIn(gives), get: worthIn(wants) });
// A load's goods as the table shows them: each good it holds a quantum of, {good, n (whole quanta), lump, worth (rations of
// customary worth a quantum)}
const sideOf = (l: Load) =>
  goodsIn(l).map((g) => ({
    good: g,
    n: Math.floor(held(l, g) / quantum(g) + TOLERANCE),
    lump: Goods.goodOf(g).lump,
    worth: worth(g),
  }));
// The fair pawn id is at, as the page shows it: null when it carries no load or stands at no gathering; else {mine (its load's
// goods), dealers[] ({id, household, goods}: those at the same gathering, in one place with it by swapWhy's measure, with a load of another
// household, by id)}. Reads only.
function fairSides(st: State, id: number) {
  const p = st.pawns[id],
    a = st.agents[id],
    l = p && p.load;
  if (!p || !p.alive || !l || !a || a.occasion == null || !st.fair) return null;
  const o = st.occasions.find((x) => x.id === a.occasion);
  if (!o || o.kind !== 'gathering') return null;
  const dealers: { id: number; household: number; goods: ReturnType<typeof sideOf> }[] = [];
  for (const d of st.fair.loads) {
    const ql = st.pawns[d].load,
      b = st.agents[d];
    if (d === id || !st.pawns[d].alive || !ql || ql.household === l.household || !b || b.occasion !== o.id) continue;
    dealers.push({ id: d, household: ql.household, goods: sideOf(ql) });
  }
  dealers.sort((x, y) => x.id - y.id);
  return { mine: sideOf(l), dealers };
}
// The bargaining table of a swap (page/ui2table; Kim, 26 Dec 2026: the fair is bargained where a marriage is), as pawn `id` sees it, giving
// `gives` for `wants` (lots, either may be empty while it is laid out) to dealer `other`; null when one of them deals no more there. Reads
// only. them; goods and spare ({you, they}: quanta by good, named and held); how the other weighs it, in days of its household's food
// (weigh, the one its answer reads): `asked` what giving `wants` costs it, `parts` what each lot it gets is worth to it, `bond` what it allows
// this one, floorOk; `yes`, whether it would take it as it stands; why (null, or why it cannot be offered: swapWhy); residual (what is given
// less what is got at customary worth: booked as goodwill, below 0 owed); warning (swapWarning: the pawn's own grain under its floor).
function swapTable(st: State, id: number, other: number, gives: Quanta[], wants: Quanta[]) {
  const S = fairSides(st, id),
    D = S && S.dealers.find((x) => x.id === other);
  if (!S || !D) return null;
  const byGood = (xs: readonly Quanta[]) => Object.fromEntries(xs.map((x) => [x.good, x.n])) as Record<string, number>,
    d = dealerOf(st, other, id),
    get = taken({ lots: gives }, d.kept),
    all = weighAs(st, d, given({ lots: wants }), get);
  let had = 0;
  const parts = get.map((x, i) => {
      const n = weighAs(st, d, NO_LOTS, get.slice(0, i + 1)).gain,
        part = { good: x.good, n: n - had };
      had = n;
      return part;
    }),
    { give, get: got } = worthOf({ lots: gives }, { lots: wants }),
    why = gives.length && wants.length ? swapWhy(st, id, other, { lots: gives }, { lots: wants }) : null;
  return {
    them: other,
    goods: { you: byGood(gives), they: byGood(wants) },
    spare: { you: byGood(S.mine), they: byGood(D.goods) },
    asked: had - all.gain,
    parts,
    bond: all.allowance,
    floorOk: all.floorOk,
    yes: all.accept && !why && gives.length > 0 && wants.length > 0,
    why,
    residual: give - got,
    warning: swapWarning(st, id, { lots: gives }),
  };
}
// ---- finding deals (design.md, The fair: Trade partners; Cost) ----
// Whether a deal would only pass one keeping good for another: household hh needs what it would take (its need alone, with no room left
// for goods to pass on) no more than what it would give. Such a deal moves no need, only lumps between friends; nobody proposes it.
function passesOnly(st: State, hh: Household, gives: Weighed, wants: Weighed) {
  if (!Goods.goodOf(gives.good).keeping || !Goods.goodOf(wants.good).keeping) return false;
  return needAlone(st, hh, wants, 1) <= -needAlone(st, hh, gives, -1) + TOLERANCE;
}
// The goods of load l to haggle over with a dealer that carries `keeps` to pass on: of each, 1 to FAIR.haggle whole quanta it holds, with
// their weight, as the holder weighs giving them (given) and as the other weighs taking them (taken).
const haggled = (l: Load, keeps: number) =>
  goodsIn(l).map((good) => {
    const has = held(l, good),
      most = Math.min(FAIR.haggle, Math.floor(has / quantum(good) + TOLERANCE)),
      lots: { n: number; weight: number; given: Weighed[]; taken: Weighed[] }[] = [];
    for (let n = 1; n <= most && has + TOLERANCE >= n * quantum(good); n++)
      lots.push({ n, weight: n * weightOf(good), given: [{ good, n }], taken: [{ good, n, kept: keeps }] });
    return { good, lots };
  });
// Dealer `me` haggles with `other` (Kim, 4 Dec: offers go back and forth until one both take): among whole quanta of each of its goods
// for whole quanta of each of the other's, 1 to FAIR.haggle on each side, it offers the deal best for itself that the other would take,
// and the other answers. A pawn its controller answers for (the player's) is offered the deal best for the proposer alone, as before
// haggling, since its answer cannot be read ahead. Where no deal in whole quanta suits both but the proposer's own best would at the
// exact ratio of worth, the meeting failed for want of change (counted; no offer is made).
// What a swap's check asks (swapWhy) is asked here a part at a time, of the two, of the goods and of the quanta: the offer asks it whole.
function propose(st: State, fair: FairDay, me: number, other: number) {
  const pl = st.pawns[me].load,
    ql = st.pawns[other].load;
  if (!pl || !ql || dealersWhy(st, me, other) || !together(st, me, other)) return;
  const asks = played(st, other); // its controller answers: the proposer cannot haggle with it
  // one swap at a time: while it thinks of one, no other dealer proposes, and one agreed to is not proposed again
  if (asks && st.offers.some((o) => o.basis === 'swap' && o.to === other && (o.from === me || Offers.waiting(st, o))))
    return;
  let best: { gives: Quanta; wants: Quanta; score: number } | null = null,
    mine: { gives: Quanta; wants: Quanta; score: number } | null = null;
  const i = dealerOf(st, me, other),
    it = dealerOf(st, other, me),
    its = haggled(ql, i.kept),
    wp = weight(pl),
    wq = weight(ql);
  for (const g of haggled(pl, it.kept))
    for (const t of its) {
      if (g.good === t.good || !allowed(g.good, t.good)) continue;
      for (const a of g.lots)
        for (const b of t.lots) {
          if (tooHeavy(pl, wp, a.weight, b.weight) || tooHeavy(ql, wq, b.weight, a.weight)) continue;
          if (passesOnly(st, i.hh, a.given[0], b.taken[0])) continue;
          const w = weighAs(st, i, a.given, b.taken);
          if (!w.accept) continue;
          const score = w.gain + w.allowance,
            better = !asks && (!best || score > best.score) && weighAs(st, it, b.given, a.taken).accept;
          if (mine && score <= mine.score && !better) continue;
          const deal = { gives: { good: g.good, n: a.n }, wants: { good: t.good, n: b.n }, score };
          if (!mine || score > mine.score) mine = deal;
          if (better) best = deal;
        }
    }
  const offer = asks ? mine : best;
  if (!offer) {
    if (!mine) return;
    // at the ratio of worth, with no lump left over: what the other would give for what it is offered
    const exact = { good: mine.wants.good, n: (mine.gives.n * worth(mine.gives.good)) / worth(mine.wants.good) };
    if (weigh(st, me, other, mine.gives, exact).accept && weigh(st, other, me, exact, mine.gives).accept)
      fair.noChange++;
    return;
  }
  fair.proposals++;
  issue(st, {
    actor: me,
    verb: 'offer',
    target: other,
    args: { basis: 'swap', gives: offer.gives, wants: offer.wants },
    source: 'pawn',
  });
}
// What the members of household hh carry of a good in their loads for it
function carriedBy(st: State, hh: Household, good: string) {
  if (!fairOf(st).loads.length) return 0;
  let n = 0;
  for (const id of hh.members) {
    const l = st.pawns[id].load;
    if (l && l.household === hh.id) n += held(l, good);
  }
  return n;
}
// What pawn id carries of a good in its load for the fair, 0 with none
const inHand = (st: State, id: number, good: string) => {
  const l = st.pawns[id].load;
  return l ? held(l, good) : 0;
};
// The goods handed over to order at the fair (sim/asks): up to n of `good` out of dealer `from`'s load into the custody of pawn `to`, who
// stands there with it: into the load it carries, else a load of its own, taken home as any dealer's. Returns the lots handed.
function handTo(st: State, from: number, to: number, good: string, n: number) {
  const l = loadOf(st, from),
    q = st.pawns[to];
  if (q.household === null) return [];
  const lots = takeOut(l, good, n);
  if (!q.load) {
    q.load = { household: q.household, until: l.until, lots: [], cap: TRAVEL.load };
    fairOf(st).loads.push(to);
  }
  for (const x of lots) q.load.lots.push({ ...x, got: true });
  return lots;
}
declare module './events.ts' {
  interface EventData {
    // the dealers who stand with a load at one gathering, each hour of its fair, before they deal
    fairMeets: { dealers: number[] };
    // a household's load is about to be packed: `due` is filled with the units ordered of it, by good
    fairPacks: { household: number; due: Map<string, number> };
  }
}
// Each hour of a fair's day (FAIR.hours): at each gathering, the dealers present with a load, in seeded order, each in one hour of the
// day (its place among them by id), propose to every dealer present it holds a goodwill balance with, then to FAIR.others others drawn
// at random (sim/rng's stream `fair`). The work grows with the dealers present, not with their pairs (rule 2): VB.count.fairWeigh.
function dealHour(st: State, fr: FairRecord, slot: number, slots: number) {
  const by = new Map<number, number[]>();
  for (const id of fr.loads) {
    const a = st.agents[id];
    if (!st.pawns[id].alive || !a || a.occasion == null) continue;
    if (!by.has(a.occasion)) by.set(a.occasion, []);
    by.get(a.occasion)!.push(id);
  }
  for (const ids of by.values()) {
    const fair = fairAt(st, ids[0]);
    if (!fair) continue;
    if (slot === 0) fair.dealers = Math.max(fair.dealers, ids.length);
    ids.sort((x: number, y: number) => x - y);
    const mine = ids.filter((id: number, i: number) => i % slots === slot && !unplanned(st, id)); // its own rule, not its controller's
    for (let i = mine.length - 1; i > 0; i--) {
      const j = Math.floor(rnd(st.rng.fair) * (i + 1));
      [mine[i], mine[j]] = [mine[j], mine[i]];
    }
    emit(st, 'fairMeets', { dealers: ids });
    const here = new Set(ids);
    for (const me of mine) {
      const m = balancesOf(st, me),
        asked = new Set([me]);
      if (m) for (const b of m.keys()) if (here.has(b) && !asked.has(b)) asked.add(b) && propose(st, fair, me, b);
      for (let k = 0; k < FAIR.others && asked.size < ids.length; k++) {
        const b = ids[Math.floor(rnd(st.rng.fair) * ids.length)];
        if (!asked.has(b)) asked.add(b) && propose(st, fair, me, b);
      }
    }
  }
}
// The fair's log line, at the last hour of a gathering's last day: who dealt, the deals and what changed hands by good, the deals that
// failed for want of change, the hard bargains
function tell(st: State) {
  for (const r of fairOf(st).fairs) {
    if (r.told || st.occasions.some((o) => o.kind === 'gathering' && o.village === r.host && o.start > st.t)) continue;
    r.told = true; // its count is told in the gathering's report (sim/gathering, VB-303), at the end of the last day
  }
}
// Each hour while loads are out (sim/clock): at a fair's hours its dealers deal, at its last its line is told; at any hour a dealer
// home again once its gathering is over puts its load into its household's store.
function fairHour(st: State, c: Cal) {
  const [h0, h1] = FAIR.hours;
  const fr = fairOf(st);
  if (st.offers.length) Offers.agreed(st, 'swap'); // the swaps a played pawn agreed to while the two stood apart
  if (c.hour >= h0 && c.hour < h1) dealHour(st, fr, c.hour - h0, h1 - h0);
  if (c.hour === h1) tell(st);
  for (const id of [...fr.loads]) {
    const p = st.pawns[id];
    if (p.alive && p.load && st.t >= p.load.until && atHome(st, p)) unload(st, p);
  }
  const year = cal(st.t).year;
  fr.fairs = fr.fairs.filter((r) => r.year === year || !r.told);
}
// PAGE: what it gives the page through the Sim facade (src/sim.ts joins the lists, VB-1944)
const X_PAGE = ['fairSides', 'swapTable'] as const;
export {
  FAIR,
  fairHour,
  swapWhy,
  swapWarning,
  held,
  spare,
  weight,
  loadOf,
  carriedBy,
  inHand,
  handTo,
  packLot,
  unpackLot,
  fairSides,
  swapTable,
  X_PAGE as PAGE,
};

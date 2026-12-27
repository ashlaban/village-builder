// @sys sim/foodbuy [agency]: grain bought by a household short of the year ahead (Kim, 13 Dec 2026: "Buying food is one more way for a
//   household to feed itself, weighed against working the land"; design.md section 9, Buying food against working the land): its head asks
//   a neighbour with grain to spare for some, an offer on the basis `food`, and pays with goods it can do without, at customary worth, and
//   with days of work, 3 rations a day (the worth table's day's work). One of its household carries the goods out and the grain home (a
//   fetch: sim/gifts setAside, sim/journeys carryOut); the days are owed from when the grain is taken up, an outer levy of the source
//   `debt` its new creditor calls in by season (sim/levies). No grain is promised here: grain now for grain later is a loan (sim/loans).
import type { Household, Offer, State } from '../types.ts';
import * as VB from '../vb.ts';
import * as Deal from './deal.ts';
import * as Fair from './fair.ts';
import * as Board from './board.ts';
import * as Goods from './goods.ts';
import * as Lying from './lying.ts';
import * as Norms from './norms.ts';
import * as Obligations from './obligations.ts';
import * as Offers from './offers.ts';
import * as Stores from './stores.ts';
import * as Targets from './targets.ts';
import * as Yields from './yields.ts';
import { atLeast } from './ages.ts';
import { fetchWalk } from './asks.ts';
import { issue } from './commands.ts';
import { LOAN } from './credit.ts';
import { OUTER } from './days.ts';
import { on } from './events.ts';
import { foodHeld, foodReach } from './foodneed.ts';
import { fetcherOf, setAside } from './gifts.ts';
import { spare } from './spare.ts';
import { dailyNeed } from './hunger.ts';
import { carryOut, outFetching } from './journeys.ts';
import { hourWorth } from './levies.ts';
import { coming } from './loans.ts';
import { refOf } from './party.ts';
import { holdingOf, unplanned } from './records.ts';
import { opinionOf } from './relations.ts';
import { TRAVEL, WEEK_DAYS, WORK, YEAR } from './rules.ts';
import { passed } from './traffic.ts';
import { byLand, withinDay } from './villagehours.ts';

/** Goods a buyer hands over for food: units of a good, of one grade where the good has grades. */
export interface FoodLot {
  good: string;
  n: number;
  grade?: number;
}
/** What a buyer gives for food: goods, and days of work. */
export interface FoodPrice {
  lots: FoodLot[];
  days: number;
}
// @tunable FOODBUY (Proposed, 24 Dec 2026): least, the rations of grain worth a walk (a sack); days, the most days of work a household owes
//   for food at once, a grown member.
const FOODBUY = { least: 10, days: 4 };
const TOLERANCE = 1e-9;
VB.counter(
  'foodSellers',
  'Households weighed as sellers of grain by a household short of the year ahead (sim/foodbuy)',
);
VB.counter('foodBought', 'Loads of grain taken up by a buyer and paid for, in goods or days of work (sim/foodbuy)');
VB.counter('foodBoughtRations', 'Rations of grain so bought (sim/foodbuy)');
VB.counter('foodBoughtDays', 'Days of work promised for grain so bought (sim/foodbuy)');

// The goods that buy food: what is carried to the fair, but food itself and the beasts
const pays = (good: string) =>
  Fair.FAIR.goods.includes(good) && Goods.goodOf(good).class !== 'food' && Goods.goodOf(good).unit !== 'head';
// The grain household hh lacks to reach the next harvest with its seed and its head's reserve, counting what is on its way
function shortOf(st: State, hh: Household) {
  const { need, held, reach } = foodReach(st, hh);
  return need > 0 ? Math.max(0, reach - held - coming(st, hh)) : 0;
}
// Rations a quantum of a good of a grade passes for: custom's worth, by the grade of its work
function worthOf(good: string, grade?: number) {
  const by = Targets.MADE.get(good)?.gradeWorth;
  return Norms.norm('worth', good) * (by && grade !== undefined ? by(grade) : 1);
}
const priceOf = (p: FoodPrice) =>
  p.lots.reduce((s, x) => s + (x.n / Goods.goodOf(x.good).quantum) * worthOf(x.good, x.grade), 0) +
  p.days * OUTER.worth;
// The keeping goods household hh holds beyond its own need, at customary worth: those it has already to pass on (sim/deal KEEPING)
function keptBy(st: State, hh: Household) {
  let w = 0;
  for (const good of Fair.FAIR.goods) {
    if (!pays(good) || !Goods.goodOf(good).keeping) continue;
    const held = Stores.heldOf(hh, good);
    if (!(held > 0)) continue;
    const need = Targets.MADE.has(good) ? Targets.need(st, hh, good) : 0,
      over = held - (Number.isFinite(need) ? need : 0);
    if (over > 0) w += (over / Goods.goodOf(good).quantum) * Norms.norm('worth', good);
  }
  return w;
}
Board.sells('grain', (st, hh) => spare(st, hh, 'sell'));
Board.sells('kept', (st, hh) => (spare(st, hh, 'sell') > 0 ? keptBy(st, hh) : 0)); // read of a seller of grain alone
// How a side weighs its lots: goods by need (sim/deal); a day of work given at what its hours and its walk are worth to its household, one
// taken at what its hours are worth to the taker's; `walk` the hours there and back of the way between the two houses
const DAYS = 'days',
  WALK = 'walk';
const valuing =
  (walk: number): Deal.LotValue =>
  (st, hh, lot, sign) =>
    lot.good === DAYS
      ? sign * lot.n * (OUTER.hours + (sign < 0 ? walk : 0)) * hourWorth(st, hh)
      : lot.good === WALK
        ? sign * lot.n * hourWorth(st, hh)
        : Deal.byNeed(st, hh, lot, sign);
const lotsOf = (p: FoodPrice, kept = 0): Deal.DealLot[] => [
  ...p.lots.map((x) => ({ good: x.good, n: x.n / Goods.goodOf(x.good).quantum, kept })),
  ...(p.days ? [{ good: DAYS, n: p.days }] : []),
];
const grainLot = (n: number): Deal.DealLot => ({ good: 'grain', n: n / Goods.goodOf('grain').quantum });
// What the seller makes of n rations of its grain for the price
const sellerWeighs = (st: State, from: Household, n: number, p: FoodPrice, kept = keptBy(st, from)) =>
  Deal.weigh(st, {
    hh: from,
    gives: [grainLot(n)],
    gets: lotsOf(p, kept),
    allowance: 0,
    floorOk: spare(st, from, 'sell') + TOLERANCE >= n,
    value: valuing(0),
  });
// What the buyer makes of it, its walk there and back counted
const buyerWeighs = (st: State, hh: Household, n: number, p: FoodPrice, walk: number) =>
  Deal.weigh(st, {
    hh,
    gives: [...lotsOf(p), { good: WALK, n: walk }],
    gets: [grainLot(n)],
    allowance: 0,
    floorOk: true,
    value: valuing(walk),
  });
// The days of work household hh may still promise for food: FOODBUY.days a grown member, less the days it owes already for
// debts
function daysLeft(st: State, hh: Household) {
  let n = FOODBUY.days * hh.members.filter((id) => st.pawns[id].alive && atLeast(st, st.pawns[id], 'youth')).length;
  for (const o of Obligations.due(st, { type: 'household', id: hh.id }, 'debtor', 'days'))
    if (o.source === 'debt') n -= Obligations.left(o);
  return Math.max(0, Math.floor(n + TOLERANCE));
}
type PayRow = { good: string; grade?: number; worth: number; cost: number; free: number };
// The goods household hh can pay with, those that cost it least against their worth first: the same whoever sells
function payRows(st: State, hh: Household) {
  const rows: PayRow[] = [];
  for (const good of Fair.FAIR.goods) {
    if (!pays(good)) continue;
    const q = Goods.goodOf(good).quantum,
      best = Stores.bestGrade(hh, good),
      grade = best >= 0 ? best : undefined,
      over = Math.min(Fair.spare(st, hh, good), grade === undefined ? Infinity : Stores.gradeHeld(hh, good, grade)),
      free = Math.floor(over / q + TOLERANCE),
      worth = worthOf(good, grade);
    if (free > 0 && worth > 0) rows.push({ good, grade, worth, cost: -Deal.needValue(st, hh, good, -1) / worth, free });
  }
  rows.sort((a, b) => a.cost - b.cost || Fair.FAIR.goods.indexOf(a.good) - Fair.FAIR.goods.indexOf(b.good));
  return rows;
}
// What household hh would give `from` for up to `most` rations: first the goods that cost it least against their worth, a quantum at a
// time while both sides gain by it and one can carry them; then days of work for the rest, where a day can be worked there and back
// (`rows`, hh's payRows, and `kept`, from's keptBy, given by a caller that weighs many sellers)
function priceFor(
  st: State,
  hh: Household,
  from: Household,
  most: number,
  walk: number,
  rows = payRows(st, hh),
  kept = keptBy(st, from),
): FoodPrice {
  const p: FoodPrice = { lots: [], days: 0 };
  let paid = 0,
    load = 0,
    full = kept; // and what it takes of the goods before: one room for them all (sim/deal fills)
  for (const r of rows) {
    const g = Goods.goodOf(r.good),
      weight = g.weight * g.quantum;
    let n = 0;
    for (; n < r.free && paid + r.worth <= most + TOLERANCE && load + weight <= TRAVEL.load; n++) {
      const brings =
          Deal.needValue(st, hh, 'grain', (paid + r.worth) / 10) - Deal.needValue(st, hh, 'grain', paid / 10),
        costs = -(Deal.needValue(st, hh, r.good, -(n + 1)) - (n ? Deal.needValue(st, hh, r.good, -n) : 0)),
        takes = Deal.needValue(st, from, r.good, n + 1, full) - (n ? Deal.needValue(st, from, r.good, n, full) : 0),
        gives = -Deal.needValue(st, from, 'grain', -r.worth / 10);
      if (costs > brings || gives > takes) break;
      paid += r.worth;
      load += weight;
    }
    if (n) full += Deal.fills(st, from, r.good, n, full);
    if (n) p.lots.push({ good: r.good, n: n * g.quantum, ...(r.grade === undefined ? {} : { grade: r.grade }) });
  }
  if (OUTER.hours + walk > WORK[1] - WORK[0]) return p;
  const day = (OUTER.hours + walk) * hourWorth(st, hh);
  for (let left = daysLeft(st, hh); left > 0 && paid + OUTER.worth <= most + TOLERANCE; left--) {
    const at = (n: number) => (n > 0 ? Deal.needValue(st, hh, 'grain', n / 10) : 0);
    if (day > at(paid + OUTER.worth) - at(paid)) break;
    paid += OUTER.worth;
    p.days++;
  }
  return p;
}
const isLive = (hh: Household | undefined): hh is Household =>
  !!hh && !hh.dissolved && hh.farmstead !== null && hh.holder !== null;
type FoodDeal = { from: Household; n: number; price: FoodPrice; gain: number };
// What household hh, `short` rations of grain short, would give seller o for some of it, by what o counted this night (sim/board; its store
// is looked in before it says yes), and what the deal is worth to hh, its walk counted; null where they make none. `rows`: hh's payRows
function dealWith(st: State, hh: Household, o: Household, short: number, rows: () => PayRow[]): FoodDeal | null {
  if (o === hh || !isLive(o)) return null;
  const v = st.farmsteads[hh.farmstead!].village,
    a = st.farmsteads[o.farmstead].village,
    land = byLand(st, a, v);
  if (land && !withinDay(st, a, v)) return null;
  VB.count.foodSellers++;
  const most = Board.offered(o, 'grain');
  if (most < FOODBUY.least || opinionOf(st, o.holder!, hh.holder!) < LOAN.enmity) return null;
  if (Offers.turnedDown(st, { basis: 'food', from: hh.holder!, to: o.holder!, gives: null, wants: { good: 'grain' } }))
    return null;
  const walk = fetchWalk(st, hh, o);
  if (!land && walk === Infinity) return null;
  const kept = Board.offered(o, 'kept'),
    price = priceFor(st, hh, o, Math.min(short, most, TRAVEL.load), walk, rows(), kept),
    n = priceOf(price);
  if (n < FOODBUY.least - TOLERANCE) return null;
  const { gain } = buyerWeighs(st, hh, n, price, walk);
  return gain > 0 && sellerWeighs(st, o, n, price, kept).accept ? { from: o, n, price, gain } : null;
}
// The best purchase household hh can propose now: of the households a day's walk by land away, or over the sea by its own boat,
// that sell grain and hold it in no enmity, the one whose deal is worth most to it, its walk counted; or null
function bestBuy(st: State, hh: Household, short: number) {
  let rows: PayRow[] | null = null,
    best: FoodDeal | null = null;
  const mine = () => (rows ??= payRows(st, hh));
  for (const id of st.liveHouseholds ?? []) {
    const deal = dealWith(st, hh, st.households[id], short, mine);
    if (deal && (!best || deal.gain > best.gain)) best = deal;
  }
  return best;
}
// Whether household hh can go for grain now: nothing asked and not yet answered, and one free to fetch it
const canBuy = (st: State, hh: Household) =>
  isLive(hh) &&
  !st.offers.some((o) => o.basis === 'food' && o.from === hh.holder) &&
  !outFetching(st, hh) &&
  fetcherOf(st, hh) >= 0;
// The grain it would buy now, on the board for whoever has some to sell (sim/board)
Board.wants('grain', (st, hh) => {
  const short = shortOf(st, hh);
  return short >= FOODBUY.least && canBuy(st, hh) ? short : 0;
});
// The offer by which household hh buys as `deal` says
const askFood = (st: State, hh: Household, deal: Pick<FoodDeal, 'from' | 'n' | 'price'>) =>
  issue(st, {
    actor: hh.holder!,
    verb: 'offer',
    target: deal.from.holder!,
    args: { basis: 'food', wants: { good: 'grain', n: deal.n }, gives: deal.price },
    source: 'planner',
  }) === true;
// On its planning day a head whose household is a sack or more short of the year ahead asks the best seller for grain; one played, or on
// its own commands, asks for itself, by the same offer
function buyFood(st: State, hh: Household) {
  const by = hh.holder;
  if (!isLive(hh) || by === null || unplanned(st, by)) return false;
  const short = shortOf(st, hh);
  if (short < FOODBUY.least || !canBuy(st, hh)) return false;
  const buy = bestBuy(st, hh, short);
  return !!buy && askFood(st, hh, buy);
}
// ---- the basis `food` (sim/offers): the buyer's holder wants n rations of grain and gives {lots, days}; both sides weigh it by the one
// check (sim/deal). A no is an honest cannot, remembered by nobody. ----
const headed = (st: State, id: unknown) => {
  const hh = typeof id === 'number' ? holdingOf(st, id) : null;
  return hh && isLive(hh) ? hh : null;
};
const whole = (n: unknown, q: number) =>
  typeof n === 'number' && n > 0 && Math.abs(n / q - Math.round(n / q)) < TOLERANCE;
// Why buyer hh cannot give price p for n rations from `from` as things stand, or null
function buyWhy(st: State, hh: Household, from: Household, n: number, p: FoodPrice) {
  if (!Array.isArray(p?.lots) || !(Number.isInteger(p.days) && p.days >= 0))
    return 'food is paid for in goods and days of work';
  if (new Set(p.lots.map((x) => x.good)).size < p.lots.length) return 'a good is named once';
  let load = 0;
  for (const x of p.lots) {
    if (!pays(x.good)) return `${x.good} buys no food`;
    const g = Goods.goodOf(x.good);
    if (!whole(x.n, g.quantum)) return `cannot pay ${x.n} ${x.good}`;
    if (Stores.bestGrade(hh, x.good) >= 0 !== (x.grade !== undefined)) return `${x.good} is not kept so`;
    const held = x.grade === undefined ? Stores.heldOf(hh, x.good) : Stores.gradeHeld(hh, x.good, x.grade);
    if (held + TOLERANCE < x.n) return `the buyer holds no ${x.n} ${x.good}`;
    load += x.n * g.weight;
  }
  if (load > TRAVEL.load + TOLERANCE) return 'it is more than one can carry';
  if (p.days > daysLeft(st, hh)) return 'the buyer owes too many days of work already';
  if (!(n > 0) || n > TRAVEL.load + TOLERANCE) return `one cannot carry ${n} rations home`;
  if (Math.abs(priceOf(p) - n) > 0.01) return 'the price is not what custom asks';
  if (!Number.isFinite(fetchWalk(st, hh, from))) return 'no way leads there now, by land or by its boat';
  if (p.days && OUTER.hours + fetchWalk(st, hh, from) > WORK[1] - WORK[0]) return 'it is too far to work there';
  if (outFetching(st, hh)) return 'one of the household is out to fetch already';
  if (fetcherOf(st, hh) < 0) return 'no one of the household can fetch it';
  return null;
}
const countOf = (x: FoodLot) => {
  const g = Goods.goodOf(x.good),
    n = Math.round(x.n / g.quantum);
  return `${n} ${g.lump}${n === 1 ? '' : 's'}${g.lump === x.good ? '' : ` of ${Goods.wordOf(x.good)}`}`;
};
const priceWords = (p: FoodPrice) =>
  [...p.lots.map(countOf), ...(p.days ? [`${p.days} ${p.days === 1 ? 'day' : 'days'} of work`] : [])].join(', ');
Offers.basis('food', {
  books: 'nothing',
  proposal: true,
  wait: () => Offers.PROPOSAL.days,
  check: (st: State, o: Offer) => {
    const hh = headed(st, o.from),
      from = headed(st, o.to);
    if (!hh || !from) return 'food is bought by one household head of another';
    if (hh === from) return "one cannot buy from one's own household";
    if (hh.farmstead === from.farmstead) return 'the two live on one farm';
    if (!o.wants || o.wants.good !== 'grain') return 'only grain is bought so';
    const why = buyWhy(st, hh, from, o.wants.n, o.gives);
    return why ?? { parties: { from: refOf(hh), to: refOf(from) } };
  },
  answers: (st: State, o: Offer) => [{ key: 'to', by: o.to as number, yes: null }],
  weigh: (st: State, o: Offer) => {
    const from = headed(st, o.to);
    return !!from && sellerWeighs(st, from, o.wants.n, o.gives).accept;
  },
  refused: () => {},
  memory: false,
  what: (st: State, o: Offer) => `${Math.round(o.wants.n)} grain, for ${priceWords(o.gives)}`,
  settle: (st: State, o: Offer) => {
    const hh = headed(st, o.from),
      from = headed(st, o.to);
    if (!hh || !from) return 'the buyer or the seller is gone';
    const why = buyWhy(st, hh, from, o.wants.n, o.gives);
    if (why) return why;
    if (spare(st, from, 'eat') + TOLERANCE < o.wants.n) return 'the grain is no longer there';
    return handOver(st, hh, from, o.wants.n, o.gives);
  },
});
// n rations set aside at the seller's house for household hh, whose fetcher sets out with the goods
function handOver(st: State, hh: Household, from: Household, n: number, p: FoodPrice) {
  const by = fetcherOf(st, hh),
    set = setAside(st, from, hh, n, { kind: 'sale' });
  if (set !== true) return set;
  Board.count(st, from); // what is promised it no longer has to sell
  const to = st.farmsteads[from.farmstead].name;
  for (const x of p.lots)
    Stores.take(st, hh, x.good, x.n, { kind: 'sale', to, ...(x.grade === undefined ? {} : { grade: x.grade }) });
  if (
    !carryOut(st, by, hh.id, st.farmsteads[from.farmstead].house, {
      to: from.id,
      n: 0,
      parts: {},
      lots: p.lots,
      days: p.days,
    })
  )
    throw new Error('sim/foodbuy: grain set aside with no one on the way for it');
  return true;
}
// The grain is taken up at the seller's house: the goods brought are the seller's (its village's, if it is gone: they lie there), and the
// days of work are owed from now, a year long
on('fetchPaid', 'sim/foodbuy', (st: State, { buyer, seller, lots, days, n }) => {
  const f = st.farmsteads[seller.farmstead];
  for (const x of lots) {
    if (seller.dissolved) {
      Lying.leaveGoods(st, x, x.n, f.house, { type: 'village', id: f.village });
      continue;
    }
    Stores.put(st, seller, x.good, x.n, {
      kind: 'sale',
      from: st.farmsteads[buyer.farmstead].name,
      ...(x.grade === undefined ? {} : { grade: x.grade }),
    });
    passed(st, buyer, seller, x.good, x.n);
  }
  Yields.dealt(buyer, n);
  if (!seller.dissolved) Yields.dealt(seller, -n);
  VB.count.foodBought++;
  VB.count.foodBoughtRations += n;
  if (!days || seller.dissolved || seller.holder === null || buyer.dissolved) return;
  const args = {
    debtor: { type: 'household', id: buyer.id },
    creditor: { type: 'household', id: seller.id },
    source: 'debt',
    days,
    due: st.t + YEAR,
  };
  if (issue(st, { actor: seller.holder, verb: 'levy', args, source: 'planner' }) === true)
    VB.count.foodBoughtDays += days;
});
VB.reviewStage({
  at: 45,
  owner: 'sim/foodbuy',
  on: ['day', 'week'],
  note: 'grain bought of a neighbour when short of the year ahead: looked for once a week, or with less than a week of food held',
  run: (st: State, d) => {
    const hh = st.households[d.plan.holder.id];
    if (d.due?.week || foodHeld(hh, st) < WEEK_DAYS * dailyNeed(st, hh)) buyFood(st, hh);
  },
});
export { FOODBUY, buyFood, bestBuy, dealWith, payRows, canBuy, askFood, shortOf, priceFor, priceOf };

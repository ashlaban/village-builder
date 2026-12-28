// @sys sim/selling [agency]: a maker's round with ordered goods (VB-2224; Kim, 22 Dec 2026: ordered goods change hands on any day, "the
//   trade-off is time lost to making other things"): a head plans that one of its household carries what is finished of the orders made of
//   it (sim/asks) from buyer to buyer, and how each pays: in the grain it can spare, on credit, or with goodwill for a gift (the verb
//   `sell`). The round is a journey in the household's plan (sim/journeyplan), for the next morning; the goods leave the store as the
//   seller does, those named first served first, are handed over at each door and paid into the seller's own hands (sim/credit payInHand),
//   and what was paid and what nobody took come home with it (sim/journeys, the kind `sell`). saleTrip reckons a round before it is
//   planned: its hours, its food, its load and what it brings.
import type { Household, SaleDone, SaleLot, SalePay, SaleRound, SaleStop, State, Stay } from '../types.ts';
import * as VB from '../vb.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import { SPEED, TRAVEL, YEAR } from './rules.ts';
import { on } from './events.ts';
import { issue, register } from './commands.ts';
import { atLeast, rationOf } from './ages.ts';
import { fullName, leaves, notLivingWhy, personEvent, unplanned, farmerOf } from './records.ts';
import * as Goods from './goods.ts';
import * as Lying from './lying.ts';
import * as Stores from './stores.ts';
import { margin } from './spare.ts';
import { passed } from './traffic.ts';
import * as Road from './roadpots.ts';
import * as Targets from './targets.ts';
import { agreed, handed, metalFor, orderHour, ordersOf, sooner, type AskOpen } from './asks.ts';
import { LOAN, CREDIT, owing, inHand, payInHand, trusts } from './credit.ts';
import { inForce } from './customs.ts';
import { FAIR } from './fair.ts';
import { fetcherOf } from './gifts.ts';
import { stepsApart } from './farmways.ts';
import { hexSteps } from './hex.ts';
import { sellRound, walkHours, walkOn } from './journeys.ts';
import { callOff, journey, journeyOf, planJourney } from './journeyplan.ts';
import { byHand, startsAt } from './steps.ts';
import { hourWorth } from './levies.ts';
import { book } from './relations.ts';
import { hasRoute, ROUTE } from './routes.ts';

/** A round planned and not yet set out, read off its task in the plan: the selling household, who goes, the game hour it sets out, and
 *  the buyers in the order they are seen, each with how it is to pay. */
export interface SalePlan {
  household: number;
  pawn: number;
  due: number;
  stops: { household: number; pay: SalePay }[];
}
/** A household's last round (sim/selling, @state household.sold): who went, the game hours it left and came home, what each buyer took
 *  and gave, and what came home unsold. */
export interface SaleReport {
  pawn: number;
  out: number;
  home: number;
  done: SaleDone[];
  unsold: SaleLot[];
}
// The fields this module owns, declared beside their code (the shared records are in src/types.ts; TypeScript merges them).
declare module '../types.ts' {
  interface PawnTask {
    stops?: SalePlan['stops']; // a selling round's: its buyers in turn
  }
  interface Household {
    sold?: SaleReport;
  }
  interface VerbArgs {
    sell: { stops?: { household: number; pay: SalePay }[] };
  }
}
// @state household.sold: absent until its first, else its last round (SaleReport), overwritten by the next. Written only here.
// @notstock household.sold: an account of goods handed over, none of them held
M_sim_eventkinds.eventKinds('sim/selling', {
  sold: { keep: 'short' }, // a maker's round with ordered goods is over
});
VB.counter('saleRounds', 'Rounds set out with ordered goods, from buyer to buyer (sim/selling)');
VB.counter('saleStops', 'Buyers dealt with on a round with ordered goods (sim/selling)');

const TOLERANCE = 1e-9;
const PAYS: readonly SalePay[] = ['grain', 'debt', 'gift'];
const houseOf = (st: State, hh: Household) => st.farmsteads[hh.farmstead].house;
const weightOf = (x: SaleLot) => x.n * Goods.weightOf(x.good);
const weigh = (lots: SaleLot[]) => lots.reduce((w, x) => w + weightOf(x), 0);
// What a lot costs its buyer, in rations: the price agreed, by the grade of its work where the good has grades (as sim/asks at the door)
function priceOf(x: SaleLot) {
  const by = Targets.madeOf(x.good).gradeWorth;
  return (x.n / Goods.goodOf(x.good).quantum) * x.price * (by && x.grade !== undefined ? by(x.grade) : 1);
}
const price = (lots: SaleLot[]) => lots.reduce((w, x) => w + priceOf(x), 0);
// The goods maker m has ready for orders now: what it holds beyond its own need, as given out to one buyer after another; nothing is
// written. `lots(ask)`: the whole quanta of an order still to be had, the best pieces first, one lot a grade; they are then given out.
function stockOf(st: State, m: Household) {
  const spare = new Map<string, number>(),
    grades = new Map<string, number[]>();
  return (good: string, a: AskOpen): SaleLot[] => {
    const q = Goods.goodOf(good).quantum,
      price = agreed(good, a),
      graded = Object.hasOwn(Stores.GRADED, good);
    if (!spare.has(good)) {
      spare.set(good, Math.floor((Targets.madeOf(good).held(st, m) - Targets.need(st, m, good)) / q + TOLERANCE));
      if (graded) grades.set(good, [...(Stores.gradesOf(m, good) || [])]);
    }
    let left = Math.min(spare.get(good)!, Math.ceil(a.n / q - TOLERANCE));
    if (left <= 0) return [];
    const out: SaleLot[] = [],
      by = grades.get(good);
    if (by)
      for (let g = by.length - 1; g >= 0 && left > 0; g--) {
        const n = Math.min(by[g], left);
        if (n <= 0) continue;
        by[g] -= n;
        left -= n;
        out.push({ good, n: n * q, price, grade: g });
      }
    else {
      out.push({ good, n: left * q, price });
      left = 0;
    }
    spare.set(good, spare.get(good)! - out.reduce((s, x) => s + x.n / q, 0));
    return out;
  };
}
/** A round reckoned: each buyer's lots, what they cost, how it pays, and the walking hours from home to its door; and the round's hours,
 *  the days they take, the rations eaten on the way, the weight set out with, and the grain, debt and goodwill it brings. */
export interface SaleTrip {
  stops: {
    household: number;
    pay: SalePay;
    lots: SaleLot[];
    at: number;
    grain: number;
    ware?: { good: string; n: number }[]; // the goods paid beside the grain (sim/tender)
    debt: number;
    gift: number;
  }[];
  hours: number;
  days: number;
  food: number;
  load: number;
  grain: number;
  ware?: { good: string; n: number }[];
  debt: number;
  gift: number;
}
// The round of maker m to `stops`, in their order, with pawn `who`, as it would be if it set out now: what each buyer would get (those
// first served first) and give. Read-only; the hours are Infinity where no way leads. A debt is what the buyer will owe, custom's
// addition with it; what a seller does not trust the buyer for is goodwill.
function saleTrip(st: State, m: Household, who: number, stops: SalePlan['stops']): SaleTrip {
  const give = stockOf(st, m),
    orders = ordersOf(st, m),
    T: SaleTrip = { stops: [], hours: 0, days: 0, food: 0, load: 0, grain: 0, debt: 0, gift: 0 };
  // the metal each buyer gives, and what comes off its price for it (sim/asks metalFor)
  const off: ReturnType<typeof metalFor>[] = [];
  let at = houseOf(st, m);
  const walk = (to: number) => {
    T.hours += hasRoute(st, at, to) ? walkHours(st, at, to) : Infinity;
    at = to;
  };
  for (const s of stops) {
    const b = st.households[s.household],
      took: [AskOpen, number][] = [],
      lots = orders
        .filter((o) => o.ask.household === b.id)
        .flatMap((o) => {
          const L = give(o.good, o.ask);
          if (L.length) took.push([o.ask, L.reduce((n, x) => n + x.n, 0) / Goods.goodOf(o.good).quantum]);
          return L;
        });
    off.push(metalFor(st, b, took));
    walk(houseOf(st, b));
    T.load += weigh(lots);
    T.stops.push({ household: b.id, pay: s.pay, lots, at: T.hours, grain: 0, debt: 0, gift: 0 });
  }
  let left = T.load; // the weight on the back beside the grain: the wares still to sell, the metal taken and the goods paid
  for (const x of T.stops) {
    const b = st.households[x.household],
      metal = off.shift()!,
      due = Math.max(0, price(x.lots) - metal.worth);
    left += weigh(metal.ware as SaleLot[]) - weigh(x.lots);
    let inGoods = 0;
    if (x.pay === 'grain') {
      const p = inHand(st, m, b, due, Math.max(0, TRAVEL.load - left - T.grain));
      x.grain = p.grain;
      inGoods = p.inGoods;
      left += p.load;
      if (p.ware.length) ((x.ware = p.ware), (T.ware ??= []).push(...p.ware));
    }
    const rest = due - inGoods - x.grain,
      trust = x.pay === 'gift' ? 0 : trusts(st, m, b),
      lent = trust >= CREDIT.least ? Math.min(rest, trust) : 0;
    x.debt = lent * (1 + LOAN.adds[inForce(st, 'loans', st.farmsteads[b.farmstead].village)]);
    x.gift = rest - lent;
    T.grain += x.grain;
    T.debt += x.debt;
    T.gift += x.gift;
  }
  if (stops.length) walk(houseOf(st, m));
  T.days = Math.max(1, Math.ceil(T.hours / TRAVEL.dayWalk));
  T.food = T.days * rationOf(st, st.pawns[who]);
  return T;
}
/** The orders of one good with a maker, as its Trade tab lists them. */
export interface OrdersOf {
  good: string;
  /** in whole pieces: all that is ordered, and what of it is ready */
  n: number;
  ready: number;
  /** what sound pieces for all of it bring, in rations, the metal a buyer brings itself taken off */
  pay: number;
  /** each buyer's: the pieces, what they bring, the hours it has waited and the hours until it lapses */
  orders: { household: number; n: number; pay: number; waited: number; left: number }[];
  /** what the maker goes without for making one more (sim/targets lacks); null of a good that is all ready, or whose maker names no stuffs */
  lacks: { good: string; need: number; have: number }[] | null;
}
// What is ordered of maker m, good by good, the most pieces first. Read-only.
function tradeView(st: State, m: Household): OrdersOf[] {
  const by = new Map<string, OrdersOf>();
  for (const { good, ask } of ordersOf(st, m)) {
    const b = st.households[ask.household];
    if (b.holder === null) continue;
    const g = by.get(good) ?? { good, n: 0, ready: 0, pay: 0, orders: [], lacks: null },
      n = ask.n / Goods.goodOf(good).quantum,
      pay = Math.max(0, n * agreed(good, ask) - metalFor(st, b, [[ask, n]]).worth);
    g.orders.push({ household: b.id, n, pay, waited: st.t - ask.made, left: ask.made + YEAR - st.t });
    g.n += n;
    g.pay += pay;
    by.set(good, g);
  }
  for (const g of by.values()) {
    const M = Targets.madeOf(g.good),
      spare = Math.floor((M.held(st, m) - Targets.need(st, m, g.good)) / Goods.goodOf(g.good).quantum + TOLERANCE);
    g.ready = Math.max(0, Math.min(Math.ceil(g.n - TOLERANCE), spare));
    if (g.ready < g.n - TOLERANCE && M.lacks) g.lacks = M.lacks(st, m);
  }
  return [...by.values()].sort((a, b) => b.n - a.n || (a.good < b.good ? -1 : 1));
}
// The households that have orders with maker m, each once, in the order a round from its house would see them: the nearest door each time.
// The doors are tried from the least their walk could be, so no way is looked for to one that cannot be nearer than the best found.
function buyersOf(st: State, m: Household) {
  const left = [...new Set(ordersOf(st, m).map((o) => o.ask.household))].filter(
      (id) => st.households[id].farmstead !== null && st.households[id].farmstead !== m.farmstead,
    ),
    out: number[] = [];
  let at = houseOf(st, m);
  while (left.length) {
    let best = 0,
      near = Infinity;
    const order = left.map((id, i) => ({
      i,
      least: (hexSteps(st.w, at, houseOf(st, st.households[id])) * ROUTE.minStep) / SPEED,
    }));
    order.sort((a, b) => a.least - b.least || a.i - b.i);
    for (const { i, least } of order) {
      if (least > near + TOLERANCE) break;
      const to = houseOf(st, st.households[left[i]]),
        h = hasRoute(st, at, to) ? walkHours(st, at, to) : Infinity;
      if (h < near || (h === near && h < Infinity && i < best)) {
        near = h;
        best = i;
      }
    }
    const [id] = left.splice(best, 1);
    out.push(id);
    at = houseOf(st, st.households[id]);
  }
  return out;
}
// The members of household m who could go on a round: 14 or more, and none a small child would be left alone by (sim/records leaves)
const sellersOf = (st: State, m: Household) =>
  m.members.filter((id) => st.pawns[id].alive && atLeast(st, st.pawns[id], 'youth') && leaves(st, id));
const farmName = (st: State, id: number) => st.farmsteads[st.households[id].farmstead].name;
// Why the round (household m, pawn `who`, stops) cannot be made as things stand, or null
function roundWhy(st: State, m: Household, who: number, stops: SalePlan['stops']) {
  if (!sellersOf(st, m).includes(who))
    return `${st.pawns[who] ? fullName(st.pawns[who]) : `Pawn ${who}`} cannot go from ${st.farmsteads[m.farmstead].name}`;
  for (const s of stops) {
    const b = st.households[s.household];
    if (!b || b.dissolved || b.farmstead === null || b.id === m.id) return 'there is no such buyer';
  }
  const T = saleTrip(st, m, who, stops),
    none = T.stops.find((s) => !s.lots.length);
  if (none) return `nothing ordered is ready for ${farmName(st, none.household)}`;
  if (!Number.isFinite(T.hours)) return 'no way by land leads there now';
  if (T.load > TRAVEL.load + TOLERANCE) return 'it is more than one can carry';
  const spare = margin(st, m, 'eat');
  if (spare * Road.packRate(st, null) + TOLERANCE < T.food) return 'there is no food to spare for the way';
  return null;
}
// Why head `actor` cannot plan the round (the verb `sell`'s check), or null
function sellWhy(st: State, actor: number, who: number, stops: SalePlan['stops'] | undefined) {
  const m = farmerOf(st, actor);
  if (!m) return `${fullName(st.pawns[actor])} heads no household with a farm`;
  if (!Array.isArray(stops)) return 'the round names no buyers';
  if (!stops.length) return planOf(st, m.id) ? null : 'no round is planned';
  if (stops.some((s) => !s || !PAYS.includes(s.pay))) return 'a buyer pays in grain, on credit, or with goodwill';
  if (new Set(stops.map((s) => s.household)).size < stops.length) return 'a buyer is seen once a round';
  if (outOf(st, m.id)) return 'one of the household is out selling';
  return roundWhy(st, m, who, stops);
}
// The round household id has planned, and the stay of its member out on one (for the page too)
function planOf(st: State, id: number): SalePlan | undefined {
  const s = journeyOf(st, id, 'sell');
  return s
    ? { household: id, pawn: s.who[0] ?? st.households[id].holder, due: startsAt(s), stops: s.what.goal.stops }
    : undefined;
}
const outOf = (st: State, id: number) => st.away.find((j) => j.sell && j.sell.seller === id);
// The round is planned in place of any the household had: it sets out the next morning; with no buyers, the one planned is called off.
function planRound(st: State, actor: number, who: number, stops: SalePlan['stops']) {
  const m = farmerOf(st, actor)!;
  if (!stops.length) return callOff(st, m.id, 'sell');
  const site = houseOf(st, st.households[stops[0].household]),
    goal = { kind: 'sell', site, stops: stops.map((s) => ({ household: s.household, pay: s.pay })) };
  planJourney(st, m.id, who, goal, byHand(st, m.id));
  return true;
}
// ---- a round of a maker's own, no player's (Kim, 27 Nov 2026: whatever a player can do, a pawn can) ----
VB.counter(
  'roundsWeighed',
  'A round with ordered goods weighed by a maker not played, a set of buyers each (sim/selling, VB-2224)',
);
// What an hour of maker m's is worth to it now, in rations: at least what an hour of the season is (sim/levies hourWorth: little in a slack
// one), and what one at the orders it has still to make pays, where that is more (Kim, 22 Dec 2026: "the trade-off is time lost to making
// other things")
const makerHour = (st: State, m: Household) => Math.max(hourWorth(st, m), orderHour(st, m));
// What the round `stops` brings maker m over waiting for the gathering, in rations: each buyer's grain and debt, as much sooner as its
// orders are paid, less the walking hours at what an hour is worth to m now (makerHour). What a
// buyer can neither pay nor owe is goodwill, which it would have at the gathering too, and counts for nothing here.
function roundGain(
  st: State,
  m: Household,
  who: number,
  stops: SalePlan['stops'],
  share: Map<number, number>,
  hour: number,
) {
  VB.count.roundsWeighed++;
  const T = saleTrip(st, m, who, stops);
  if (!Number.isFinite(T.hours) || T.load > TRAVEL.load + TOLERANCE) return { gain: -Infinity, T };
  return {
    gain: T.stops.reduce((s, x) => s + (x.grain + x.debt) * share.get(x.household)!, 0) - T.hours * hour,
    T,
  };
}
// At maker m's review: with ordered goods ready it weighs a round to its buyers, the nearest door next, and leaves out, one by one, a
// buyer the round is worth more without; one that brings more than its hours are worth is planned for the next morning (the verb `sell`),
// each to pay in grain, what is missing on credit.
function ownRound(st: State, m: Household) {
  if (m.farmstead === null || m.holder === null || unplanned(st, m.holder) || planOf(st, m.id) || outOf(st, m.id))
    return;
  const orders = ordersOf(st, m);
  if (!orders.length) return;
  const village = st.farmsteads[m.farmstead].village,
    give = stockOf(st, m),
    share = new Map<number, number>();
  let most = 0; // what the ready goods would bring at best: with less than the nearest door's walk, no way is looked for
  for (const { good, ask } of orders) {
    const b = st.households[ask.household],
      due = b.farmstead === null || b.farmstead === m.farmstead ? 0 : price(give(good, ask));
    if (!due) continue;
    share.set(b.id, Math.max(share.get(b.id) || 0, sooner(st, village, good, ask)));
    most += due * share.get(b.id)!;
  }
  const near = Math.min(
    ...[...share.keys()].map((id) =>
      stepsApart(st, st.farmsteads[m.farmstead!], st.farmsteads[st.households[id].farmstead!]),
    ),
  );
  if (!share.size) return;
  const hour = makerHour(st, m);
  if (most <= ((2 * near) / SPEED) * hour) return;
  const who = fetcherOf(st, m);
  if (who < 0 || st.agents[who].away !== undefined || !sellersOf(st, m).includes(who)) return;
  let stops = buyersOf(st, m)
      .filter((id) => share.has(id))
      .map((household) => ({ household, pay: 'grain' as SalePay })),
    best = roundGain(st, m, who, stops, share, hour);
  while (stops.length > 1) {
    let top = best,
      left = stops;
    for (const s of stops) {
      const rest = stops.filter((x) => x !== s),
        g = roundGain(st, m, who, rest, share, hour);
      if (g.gain > top.gain) [top, left] = [g, rest];
    }
    if (left === stops) {
      if (best.gain > -Infinity) break;
      left = stops.slice(0, -1); // too heavy, or a door with no way there: the furthest is left out
      top = roundGain(st, m, who, left, share, hour);
    }
    [best, stops] = [top, left];
  }
  if (best.gain <= 0 || roundWhy(st, m, who, stops)) return;
  VB.count.roundsOwn++;
  issue(st, { actor: m.holder, verb: 'sell', target: who, args: { stops }, source: 'pawn' });
}
VB.counter('roundsOwn', 'Rounds with ordered goods planned by a maker not played (sim/selling, VB-2224)');
VB.reviewStage({
  at: 165,
  owner: 'sim/selling',
  on: ['week'],
  note: 'round planned with ordered goods',
  run: (st: State, d) => {
    if (d.plan.holder.type !== 'household') return;
    const m = st.households[d.plan.holder.id];
    if (m && !m.dissolved) ownRound(st, m);
  },
});
// The round as a journey of the plan. As it sets out a buyer gone, or with nothing ready for it any more, is left out.
journey('sim/selling', 'sell', 2073, {
  noun: 'selling trip',
  name: 'Selling trip',
  icon: 'act:walk',
  off: 'Stayed at home and sold nothing',
  goer: (st, m) => sellersOf(st, m).find((id) => st.agents[id].away === undefined) ?? -1,
  hours: (st, m, who, goal) => saleTrip(st, m, who, goal.stops!).hours,
  setOut: (st, m, who, goal) => {
    const known = new Set(buyersOf(st, m)),
      stops = saleTrip(
        st,
        m,
        who,
        goal.stops!.filter((s) => known.has(s.household)),
      ).stops.filter((s) => s.lots.length);
    const why = stops.length ? roundWhy(st, m, who, stops) : 'nothing ordered is ready';
    if (why === null) setOutSelling(st, m, who, stops);
    return why;
  },
});
// Pawn `who` of household m takes the goods of the round out of the store and leaves with them
function setOutSelling(st: State, m: Household, who: number, stops: SalePlan['stops']) {
  const T = saleTrip(st, m, who, stops),
    to = (s: { household: number }) => farmName(st, s.household);
  for (const s of T.stops)
    for (const x of s.lots) Stores.take(st, m, x.good, x.n, { kind: 'sale', to: to(s), ...gradeOf(x) });
  const sell: SaleRound = {
    seller: m.id,
    out: st.t,
    hours: T.hours,
    stops: T.stops.map((s): SaleStop => ({ household: s.household, pay: s.pay, lots: s.lots })),
    done: [],
    grain: 0,
    parts: {},
    unsold: [],
  };
  VB.count.saleRounds++;
  sellRound(st, st.agents[who], sell, houseOf(st, st.households[stops[0].household]), T.hours);
}
const gradeOf = (x: SaleLot) => (x.grade === undefined ? {} : { grade: x.grade });
// The seller stands at a buyer's door: the goods it still wants are handed over, each piece with its grade, and paid for the way the head
// chose; what it no longer wants goes on. Then the way leads to the next buyer's door, or home.
on('sellerArrives', 'sim/selling', (st: State, { stay: j }) => {
  const S = j.sell!,
    m = st.households[S.seller],
    s = S.stops.shift()!,
    b = st.households[s.household];
  if (b.dissolved || b.farmstead === null || m.dissolved) S.unsold.push(...s.lots);
  else sellAt(st, S, m, b, s);
  const next = S.stops.find((x) => !st.households[x.household].dissolved);
  while (S.stops.length && S.stops[0] !== next) S.unsold.push(...S.stops.shift()!.lots);
  walkOn(j, houseOf(st, next ? st.households[next.household] : m), !next);
});
// The hand-over at buyer b's door, of what its orders with the seller still lack
function sellAt(st: State, S: SaleRound, m: Household, b: Household, s: SaleStop) {
  const took: SaleLot[] = [],
    of = new Map<AskOpen, number>();
  for (const x of s.lots) {
    const q = Goods.goodOf(x.good).quantum,
      ask = ordersOf(st, m).find((o) => o.good === x.good && o.ask.household === b.id)?.ask,
      n = ask ? Math.min(x.n, Math.ceil(ask.n / q - TOLERANCE) * q) : 0;
    if (n < x.n - TOLERANCE) S.unsold.push({ ...x, n: x.n - n });
    if (!ask || n <= TOLERANCE) continue;
    Stores.put(st, b, x.good, n, { kind: 'sale', from: st.farmsteads[m.farmstead].name, ...gradeOf(x) });
    handed(st, x.good, ask, n);
    of.set(ask, (of.get(ask) || 0) + n / q);
    passed(st, m, b, x.good, n);
    took.push({ ...x, n });
  }
  if (!took.length) return;
  // the metal it gives for a smith's wares, for that much less (VB-2244), goes on with the seller
  const metal = metalFor(st, b, [...of]);
  for (const x of metal.ware) {
    Stores.take(st, b, x.good, x.n, { kind: 'sale', to: st.farmsteads[m.farmstead].name });
    passed(st, b, m, x.good, x.n);
    (S.got ??= []).push(x);
    VB.count.metalBrought++;
  }
  const due = Math.max(0, price(took) - metal.worth),
    room =
      TRAVEL.load -
      S.grain -
      weigh((S.got ?? []) as SaleLot[]) -
      weigh(S.unsold) -
      S.stops.reduce((w, x) => w + weigh(x.lots), 0);
  let paid = 0,
    lent = 0,
    grain = 0,
    ware: { good: string; n: number }[] = [];
  if (s.pay === 'grain') {
    const got = payInHand(st, m, b, due, Math.max(0, room), S.parts);
    paid = got.paid;
    lent = got.promised;
    grain = got.grain;
    ware = got.ware;
    S.grain += grain;
    if (ware.length) (S.got ??= []).push(...ware);
  } else if (s.pay === 'debt') lent = owing(st, m, b, due);
  else if (m.holder !== null && b.holder !== null) book(st, m.holder, b.holder, due);
  S.done.push({
    household: b.id,
    lots: took,
    grain,
    ...(ware.length ? { ware } : {}),
    debt: lent,
    gift: Math.max(0, due - paid - lent),
  });
  VB.count.saleStops++;
}
// The seller is home: the grain paid and what nobody took go into its household's store (left at the house for the village, if the
// household is no more), and the round is told.
on('sellerHome', 'sim/selling', (st: State, { stay: j }) => {
  const S = j.sell!,
    m = st.households[S.seller];
  if (m.dissolved) {
    const owner = { type: 'village' as const, id: st.farmsteads[m.farmstead].village };
    if (S.grain > TOLERANCE) Lying.leave(st, 'leftGrain', S.grain, houseOf(st, m), owner, { of: { parts: S.parts } });
    for (const x of [...S.unsold, ...(S.got ?? [])]) Lying.leaveGoods(st, x, x.n, houseOf(st, m), owner);
    return;
  }
  if (S.grain > TOLERANCE) Stores.put(st, m, 'grain', S.grain, { kind: 'sale' }, S.parts);
  for (const x of S.unsold) Stores.put(st, m, x.good, x.n, { kind: 'sale', ...gradeOf(x) });
  for (const x of S.got ?? []) Stores.put(st, m, x.good, x.n, { kind: 'sale' });
  m.sold = { pawn: j.pawn, out: S.out, home: st.t, done: S.done, unsold: S.unsold };
  const n = S.done.length;
  personEvent(
    st,
    j.pawn,
    'sold',
    n ? `Came home from selling to ${n === 1 ? farmName(st, S.done[0].household) : `${n} farms`}` : 'Came home unsold',
    { household: m.id },
  );
});
// A seller whose pack is short eats of the grain it was paid (as a carrier of a gift does: sim/journeys eatFromLoad)
on(
  'packShort',
  'sim/selling',
  (st: State, { stay: j, need, give }: { stay: Stay; need: number; give: (n: number) => void }) => {
    const S = j.sell;
    if (!S || !(S.grain > TOLERANCE)) return;
    const R = Road.packRate(st, j), // cooked on the road (sim/roadpots)
      n = Math.min(S.grain, need / R);
    for (const c in S.parts) S.parts[c] -= (S.parts[c] * n) / S.grain;
    S.grain -= n;
    give(n * R);
  },
);
// sell(target: who goes; args.stops: the buyers in turn, each {household, pay: 'grain' | 'debt' | 'gift'}): a head plans a round with its
// ordered goods for the next morning, or, with no buyers named, calls off the one planned
register('sell', {
  name: 'Sell ordered goods',
  does: 'A head sends one of the household round to its buyers with the goods they ordered, the next morning.',
  check: (st: State, c) =>
    notLivingWhy(st, c.actor) || sellWhy(st, c.actor, c.target ?? c.actor, c.args && c.args.stops),
  run: (st: State, c) => planRound(st, c.actor, c.target ?? c.actor, c.args.stops!),
});
// PAGE: what it gives the page through the Sim facade (src/sim.ts joins the lists, VB-1944)
const X_PAGE = ['saleTrip', 'tradeView', 'buyersOf', 'sellersOf', 'sellWhy', 'salePlanOf', 'saleOutOf'] as const;
export {
  X_PAGE as PAGE,
  saleTrip,
  tradeView,
  buyersOf,
  sellersOf,
  sellWhy,
  planOf as salePlanOf,
  outOf as saleOutOf,
  ownRound,
};

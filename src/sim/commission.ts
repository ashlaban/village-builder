// @sys sim/commission [agency]: iron ordered of a neighbour who can make it (VB-2411; Kim, 28 Dec 2026): it builds the bloomery the order
// takes, smelts the iron, keeps it for the one who ordered, and that one's household fetches it. Every order is an offer (the basis
// `orderMade`): a head not played orders for the smithy it means to build (VB-2417), and a played one is asked before it takes one on.
import type { Farmstead, Household, Offer, State } from '../types.ts';
import * as VB from '../vb.ts';
import * as Records from './facilityrecords.ts';
import * as Iron from './ironwork.ts';
import * as Norms from './norms.ts';
import * as Offers from './offers.ts';
import * as Goods from './goods.ts';
import * as Projects from './projects.ts';
import * as Stores from './stores.ts';
import * as Workshops from './workshops.ts';
import { stoneSource } from './building.ts';
import * as Dig from './dig.ts';
import { BUY } from './woodsale.ts';
import { SPEED, YEAR } from './rules.ts';
import { byLand } from './villagehours.ts';
import { fetcherOf } from './gifts.ts';
import { handAtDoor, madeBy, payOut, withdraw } from './asks.ts';
import { issue, register } from './commands.ts';
import { makingOf } from './makings.ts';
import { neighbours } from './farmways.ts';
import { outFetching } from './journeys.ts';
import { farmerOf, headedBy, played, unplanned } from './records.ts';
import { buyable } from './trading.ts';

// The orders heads make each other by themselves (sim/asks) go to those who smelt already. Here one household asks a neighbour that has the
// ground for it and no furnace yet, and pays for the furnace where the iron alone would not repay it. The order is a goal handed to the
// neighbour (sim/workshops commission): its loads are gathered, its workshop is begun and its iron smelted as for a goal of its own.

// @tunable COMMISSION (Proposed, 28 Dec 2026): years, the game years a neighbour has for an order before it lapses, unpaid (2: the bloomery
//   and the first bloom took from a quarter of a year to a whole one in six orders on small worlds, the busiest season for season).
const COMMISSION = { years: 2 };
const IRON = 'metal/iron',
  BLOOMERY = 'furnace/bloomery';
const farmOf = (st: State, hh: Household) => {
  const f = hh.dissolved || hh.farmstead === null ? null : st.farmsteads[hh.farmstead];
  return f && f.household === hh.id ? f : null;
};
// The hours n loads of a good of the ground take household o on farm f, there and back with each: 0 of what it holds; Infinity with none lying
// within `within` steps
function digHours(st: State, o: Household, f: Farmstead, good: Dig.Good, n: number, within?: number) {
  const short = n - Stores.heldOf(o, good);
  if (short <= 0) return 0;
  const at = Dig.nearestDig(st, o, f, good) ?? (within ? Dig.nearestDig(st, o, f, good, within) : null);
  return at ? short * (Dig.cost(st, at.tile).hours + (2 * at.steps) / SPEED) : Infinity;
}
// The hours n blooms take household o on farm f, with a bloomery to build or none (`builds`), of the ore that takes it fewest; Infinity where
// the ground does not give them
function hoursOf(st: State, o: Household, f: Farmstead, n: number, builds: boolean) {
  const { hours, stone, clay } = Iron.BLOOM,
    short = stone - Stores.heldOf(o, 'stone');
  if (builds && short > 0 && !stoneSource(st, f, null).kind) return Infinity;
  const ore = Math.min(...Iron.IRON_ORES.map((k) => digHours(st, o, f, `ore/${k}`, n * Iron.oreLoads(k))));
  const furnace = builds
    ? hours + Math.max(0, short) * Dig.DIG.hours + digHours(st, o, f, 'clay', clay, Dig.DIG.distant)
    : 0;
  return ore + n * Iron.IRON.hours + furnace;
}
// What n blooms cost, in rations: custom's worth, or, of one who builds for it, what the bloomery and the charcoal cost where that is more
function priceOf(n: number, builds: boolean) {
  const coal = (Iron.IRON.charcoal * Norms.norm('worth', 'charcoal')) / Goods.goodOf('charcoal').quantum,
    cost = builds ? Workshops.costOf(Workshops.SHOPS.get(BLOOMERY)!) : 0;
  return Math.max(n * Norms.norm('worth', IRON), n * coal + cost);
}
VB.counter('makersAsked', 'Neighbours looked at by a household that would order iron made (sim/commission)');
/** Iron a neighbour would make to order: `from`, that household; `builds`, whether it builds a bloomery for it; `price`, rations in all. */
export type MadeToOrder = { good: string; from: number; n: number; price: number; builds: boolean };
// What household o could take on for n blooms, or null: it has no order yet, the ground gives them, and its hands have the hours beside its
// fields within the year
function wouldMake(st: State, o: Household, n: number): MadeToOrder | null {
  const f = farmOf(st, o);
  if (!f || Workshops.commissionOf(o) || o.holder === null) return null;
  VB.count.makersAsked++;
  const builds = !Records.standing(st, f, BLOOMERY);
  if (hoursOf(st, o, f, n, builds) > Workshops.spareHours(st, o)) return null;
  return { good: IRON, from: o.id, n, price: priceOf(n, builds), builds };
}
function* near(st: State, hh: Household) {
  const f = farmOf(st, hh);
  if (f) for (const [o, g] of neighbours(st, f, BUY.reach)) if (byLand(st, f.village, g.village)) yield o;
}
// The order x of household hh as an offer from head to head
const offerOf = (st: State, hh: Household, x: MadeToOrder) => ({
  actor: hh.holder!,
  verb: 'offer' as const,
  target: st.households[x.from].holder!,
  args: { basis: 'orderMade', wants: { good: x.good, n: x.n }, gives: { good: 'grain', n: x.price, builds: x.builds } },
  source: 'planner' as const,
});
// The nearest farm within a day's walk that could make household hh n blooms, a furnace standing before one to build, or null; one whose
// played head said no lately, or is thinking of another's order, is passed by
function makerFor(st: State, hh: Household, short: number): MadeToOrder | null {
  let first: MadeToOrder | null = null;
  const n = Math.ceil(short - 1e-9);
  for (const o of near(st, hh)) {
    const x = wouldMake(st, o, n);
    if (!x || (first && x.builds)) continue;
    if (played(st, o.holder) && typeof Offers.drafted(st, offerOf(st, hh, x)) === 'string') continue;
    if (!x.builds) return x;
    first = x;
  }
  return first;
}
// How far household o is with its order, in words
function progress(st: State, o: Household) {
  const f = farmOf(st, o);
  if (Projects.underWay(st, o.id, BLOOMERY)) return 'the bloomery is being built';
  return f && Records.standing(st, f, BLOOMERY) ? 'the iron is being smelted' : 'gathering for a bloomery';
}
// The order household hh has out with a neighbour, and how it stands, or null
function makingFor(st: State, hh: Household) {
  const asked = st.offers.find((x) => x.basis === 'orderMade' && x.from === hh.holder),
    maker = asked ? headedBy(st, asked.to as number) : null;
  if (asked && maker) {
    const { gives: g, wants: w } = asked,
      order: MadeToOrder = { good: w.good, from: maker.id, n: w.n, price: g.n, builds: g.builds };
    return { order, stands: 'not answered yet' };
  }
  for (const o of near(st, hh)) {
    const c = Workshops.commissionOf(o);
    if (c?.to !== hh.id) continue;
    const order: MadeToOrder = { good: c.good, from: o.id, n: c.n, price: c.price, builds: c.what !== null };
    return { order, stands: progress(st, o) };
  }
  return null;
}
// Once a day: the order ended where either has no farm more or its years are gone, its workshop begun once its loads are home, and the iron, all
// of it there, set aside for the buyer, whose fetcher takes the pay along
function serve(st: State, o: Household) {
  const c = Workshops.commissionOf(o)!,
    f = farmOf(st, o),
    to = st.households[c.to];
  if (!f || !farmOf(st, to) || st.t >= c.made + COMMISSION.years * YEAR) return Workshops.commission(o, undefined);
  const what = Records.standing(st, f, BLOOMERY) || Projects.underWay(st, o.id, BLOOMERY) ? null : BLOOMERY;
  if (what !== c.what) Workshops.commission(o, { ...c, what });
  if (
    what &&
    o.holder !== null &&
    !unplanned(st, o.holder) &&
    Projects.mayBegin(st, o, what) &&
    !makingOf(what)!.why(st, o, f, {})
  )
    issue(st, { actor: o.holder, verb: 'project', target: o.id, args: { what }, source: 'pawn' });
  if (Stores.heldOf(o, c.good) < c.n - 1e-9 || outFetching(st, to) || fetcherOf(st, to) < 0) return;
  Workshops.commission(o, undefined); // what is set aside is held as a sale from here on
  handAtDoor(st, o, to, c.good, c.n, (c.price / c.n) * Goods.goodOf(c.good).quantum);
  payOut(st, o, to, c.price, []);
}
VB.reviewStage({
  at: 161,
  owner: 'sim/commission',
  on: ['day'],
  note: 'the work ordered of it by a neighbour: its workshop begun, what is made handed over',
  run: (st: State, d) => {
    const hh = d.plan.holder.type === 'household' ? st.households[d.plan.holder.id] : null;
    if (hh && Workshops.commissionOf(hh)) serve(st, hh);
  },
});
// ---- the basis `orderMade` (sim/offers): the buyer's holder wants {good, n} made by the maker's holder, for {grain, n} as it is fetched, a
// bloomery built for it first where `builds`. One who can take it on does: the price covers what it costs. A played one answers itself. ----
Offers.basis('orderMade', {
  books: 'nothing',
  proposal: true,
  wait: () => Offers.PROPOSAL.days,
  check: (st: State, o: Offer) => {
    const buyer = headedBy(st, o.from),
      maker = typeof o.to === 'number' ? headedBy(st, o.to) : null;
    if (!buyer || !farmOf(st, buyer)) return 'only the head of a farm orders for it';
    if (!maker || maker === buyer || !farmOf(st, maker)) return 'an order is made of the head of another farm';
    if (o.wants?.good !== IRON || !Number.isInteger(o.wants.n) || o.wants.n < 1) return 'order a whole bloom at least';
    if (!(o.gives?.good === 'grain' && o.gives.n > 0)) return 'an order is paid in grain';
    return { parties: { from: { type: 'household', id: buyer.id }, to: { type: 'household', id: maker.id } } };
  },
  answers: (st: State, o: Offer) => [{ key: 'to', by: o.to as number, yes: null }],
  weigh: (st: State, o: Offer) => {
    const maker = headedBy(st, o.to as number);
    return !!maker && wouldMake(st, maker, o.wants.n) !== null;
  },
  refused: () => {}, // an honest cannot: nobody remembers it
  memory: false,
  what: (st: State, o: Offer) => `an order of ${o.wants.n} iron, made for it`,
  settle: (st: State, o: Offer) => {
    const buyer = headedBy(st, o.from),
      maker = headedBy(st, o.to as number),
      f = maker && farmOf(st, maker);
    if (!buyer || !maker || !f) return 'the buyer or the maker is gone';
    if (Workshops.commissionOf(maker)) return 'the maker has another order';
    const { good, n } = o.wants;
    const what = Records.standing(st, f, BLOOMERY) ? null : BLOOMERY;
    Workshops.commission(maker, { good, n, to: buyer.id, price: o.gives.n, made: st.t, what });
    withdraw(st, buyer, good); // it asks no other for the same iron
    VB.count.ironOrdered++;
    return true;
  },
});
VB.counter('ironOrdered', 'Orders for iron to be made taken on by a neighbour (sim/commission)');
// ---- a head not played orders iron (VB-2417; Kim, 28 Dec 2026: "Other farms order iron too") ----
// Once a week one that means to build a workshop and lacks only a bought good's iron for it, which nobody sells and no smelter has room
// to make, orders it of a neighbour where the workshop repays the dearer iron too. One order at a time among neighbours: the first
// bloomery serves them all.
function seek(st: State, hh: Household) {
  if (hh.holder === null || unplanned(st, hh.holder)) return;
  const lack = Workshops.lacksFor(st, hh, IRON);
  if (!lack || makingFor(st, hh)) return;
  if (madeBy(st, hh, IRON) !== null || buyable(st, hh, IRON)) return;
  for (const o of near(st, hh)) if (Workshops.commissionOf(o)) return;
  const x = makerFor(st, hh, lack.n);
  if (x && x.price - x.n * Norms.norm('worth', IRON) <= lack.over) issue(st, offerOf(st, hh, x));
}
VB.reviewStage({
  at: 164,
  owner: 'sim/commission',
  on: ['week'],
  note: 'iron ordered of a neighbour for a workshop it means to build',
  run: (st: State, d) => {
    const hh = d.plan.holder.type === 'household' ? st.households[d.plan.holder.id] : null;
    if (hh && !hh.dissolved) seek(st, hh);
  },
});
// The verb: a head orders n blooms of a neighbour that would make them
declare module '../types.ts' {
  interface VerbArgs {
    orderMade: { n: number };
  }
}
register('orderMade', {
  name: 'Order iron made',
  does: 'Order iron of a neighbour with ore and clay; it builds the bloomery it takes, and one of the household fetches the iron.',
  check: (st: State, c) => {
    const hh = farmerOf(st, c.actor),
      o = st.households[c.target],
      n = c.args?.n;
    if (!hh || !farmOf(st, hh)) return 'only the head of a farm orders for it';
    if (!Number.isInteger(n) || n < 1) return 'order a whole bloom at least';
    if (makingFor(st, hh)) return 'the last order is not done yet';
    if (!o || o === hh || ![...near(st, hh)].includes(o)) return 'no such farm lies within a day of walking';
    const x = wouldMake(st, o, n),
      open = x && Offers.drafted(st, offerOf(st, hh, x));
    return !x ? 'that farm would not take it on now' : typeof open === 'string' ? open : null;
  },
  run: (st: State, c) => {
    issue(st, offerOf(st, farmerOf(st, c.actor)!, wouldMake(st, st.households[c.target], c.args.n)!));
  },
});
export { COMMISSION, makerFor, makingFor };

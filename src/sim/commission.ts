// @sys sim/commission [agency]: iron ordered of a neighbour who can make it (VB-2411; Kim, 28 Dec 2026): it builds the bloomery the order
// takes, smelts the iron, keeps it for the one who ordered, and that one's household fetches it.
import type { Farmstead, Household, State } from '../types.ts';
import * as VB from '../vb.ts';
import * as Records from './facilityrecords.ts';
import * as Iron from './ironwork.ts';
import * as Norms from './norms.ts';
import * as Goods from './goods.ts';
import * as Projects from './projects.ts';
import * as Stores from './stores.ts';
import * as Workshops from './workshops.ts';
import { stoneSource } from './building.ts';
import { DIG, nearestDig, type Good } from './dig.ts';
import { BUY } from './woodsale.ts';
import { YEAR } from './rules.ts';
import { byLand } from './villagehours.ts';
import { fetcherOf } from './gifts.ts';
import { handAtDoor, payOut } from './asks.ts';
import { issue, register } from './commands.ts';
import { makingOf } from './makings.ts';
import { neighbours } from './farmways.ts';
import { outFetching } from './journeys.ts';
import { farmerOf, unplanned } from './records.ts';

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
// Whether household o on farm f gets a good of the ground: it holds n loads, or some lies within `within` steps
const gets = (st: State, o: Household, f: Farmstead, good: Good, n: number, within?: number) =>
  Stores.heldOf(o, good) >= n || !!nearestDig(st, o, f, good) || (!!within && !!nearestDig(st, o, f, good, within));
// The hours n blooms take household o on farm f, with a bloomery to build or none (`builds`); Infinity where the ground does not give them
function hoursOf(st: State, o: Household, f: Farmstead, n: number, builds: boolean) {
  const ore = Iron.IRON_ORES.find((k) => gets(st, o, f, `ore/${k}`, n * Iron.oreLoads(k)));
  if (!ore) return Infinity;
  const { hours, stone, clay } = Iron.BLOOM;
  if (builds && !gets(st, o, f, 'clay', clay, DIG.distant)) return Infinity;
  if (builds && Stores.heldOf(o, 'stone') < stone && !stoneSource(st, f, null).kind) return Infinity;
  return n * (Iron.IRON.hours + Iron.oreLoads(ore) * DIG.hours) + (builds ? hours + (stone + clay) * DIG.hours : 0);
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
// What household o would take on for n blooms, or null: it has no order yet, its head is not played, the ground gives them, and its hands
// have the hours beside its fields within the year
function wouldMake(st: State, o: Household, n: number): MadeToOrder | null {
  const f = farmOf(st, o);
  if (!f || Workshops.commissionOf(o) || o.holder === null || unplanned(st, o.holder)) return null;
  VB.count.makersAsked++;
  const builds = !Records.standing(st, f, BLOOMERY);
  if (hoursOf(st, o, f, n, builds) > Workshops.spareHours(st, o)) return null;
  return { good: IRON, from: o.id, n, price: priceOf(n, builds), builds };
}
function* near(st: State, hh: Household) {
  const f = farmOf(st, hh);
  if (f) for (const [o, g] of neighbours(st, f, BUY.reach)) if (byLand(st, f.village, g.village)) yield o;
}
// The nearest farm within a day's walk that would make household hh n blooms, a furnace standing before one to build, or null
function makerFor(st: State, hh: Household, short: number): MadeToOrder | null {
  let first: MadeToOrder | null = null;
  const n = Math.ceil(short - 1e-9);
  for (const o of near(st, hh)) {
    const x = wouldMake(st, o, n);
    if (x && !x.builds) return x;
    first ??= x;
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
    return wouldMake(st, o, n) ? null : 'that farm would not take it on now';
  },
  run: (st: State, c) => {
    const o = st.households[c.target],
      x = wouldMake(st, o, c.args.n)!;
    Workshops.commission(o, {
      good: x.good,
      n: x.n,
      to: farmerOf(st, c.actor)!.id,
      price: x.price,
      made: st.t,
      what: x.builds ? BLOOMERY : null,
    });
  },
});
export { COMMISSION, makerFor, makingFor };

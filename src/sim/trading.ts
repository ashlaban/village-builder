// @sys sim/trading [agency]: the goods on the notice board as one household reads it: what it could buy, and who wants what it has (sim/board)
import type { State, Household } from '../types.ts';
import * as VB from '../vb.ts';
import * as Board from './board.ts';
import * as Foodbuy from './foodbuy.ts';
import * as Woodsale from './woodsale.ts';
import type { FoodPrice } from './foodbuy.ts';
import { unmade } from './asks.ts';
import { TRAVEL } from './rules.ts';
import { hoursApart, neighbours, stepsApart } from './farmways.ts';
import { byLand } from './villagehours.ts';
import { farmerOf, fullName, notLivingWhy } from './records.ts';
import { issue, register } from './commands.ts';
import * as Offers from './offers.ts';
import * as Goods from './goods.ts';
import * as Norms from './norms.ts';
// The heads of the island buy and sell off the board by their own rules, on their planning days (sim/woodsale, sim/foodbuy). One who wants to
// look for itself reads the same notices here, at any hour, at the same customary prices: it buys by the offer they make each other, and
// answers a neighbour's want with what it has to spare, by which the neighbour orders it of it. Nothing is kept here.

/** A good for sale, as household hh could buy it now: of the nearest that sells it (grain: of the one whose terms are best for it). */
export interface ForSale {
  good: string;
  sellers: number; // the farms within a day's walk that sell it
  from: number; // the household it would buy of
  n: number; // the units of one order
  price: number; // rations for them, at customary worth
  walk: number; // the hours there and back
  pays: FoodPrice | null; // the goods and days of work given for grain; null: paid as it is fetched, in grain, else on credit
}
/** A good wanted: by how many farms within a day's walk, and the order one of them would make of household hh now, if hh has some to sell. */
export interface Wanted {
  good: string;
  farms: number;
  units: number; // all they want of it
  price: number; // rations for a unit, at customary worth
  sale: { to: number; n: number; price: number; pays: FoodPrice | null } | null;
}
VB.counter('tradeRead', "Neighbours' notices of goods read by a household looking for itself (sim/trading)");
const unitWorth = (good: string) => Norms.norm('worth', good) / Goods.goodOf(good).quantum;
const DOOR = ['wood', 'timber', ...Woodsale.BUY.goods];
// The households whose notices household hh reads: those a day's walk by land away, nearest first, each with the walk there and back
function* near(st: State, hh: Household) {
  const f = st.farmsteads[hh.farmstead!];
  for (const [o, g] of neighbours(st, f, Woodsale.BUY.reach)) {
    if (o.holder === null || !byLand(st, f.village, g.village)) continue;
    VB.count.tradeRead++;
    yield { o, walk: 2 * hoursApart(st, f, g) };
  }
}
// The household a pawn trades for: the one it heads, with a farm; or null
const tradesFor = (st: State, id: number) => {
  const hh = farmerOf(st, id);
  return hh && hh.farmstead !== null ? hh : null;
};
// Why household hh cannot buy a good of the door now, or null: one order at a time
const busyWhy = (st: State, hh: Household) =>
  Woodsale.purchaseOf(st, hh)
    ? 'the last order is not home yet'
    : Woodsale.asking(st, hh)
      ? 'the last order is not answered yet'
      : null;
// What household hh could buy of a good of the door at household o's now, or null: none kept for those who need it is sold to one who saves
function rowOf(st: State, hh: Household, o: Household, good: string, walk: number): ForSale | null {
  if (!Woodsale.sells(st, o, good)) return null;
  const n = Woodsale.lotFor(st, hh, o, good, Infinity);
  return n > 0 ? { good, sellers: 1, from: o.id, n, price: Woodsale.unitPrice(st, good) * n, walk, pays: null } : null;
}
// A good of the door for household hh to buy (sim/goalpath): what it has on order of it (`due`, units not home yet), else the nearest farm's
// row, with why it cannot order it now (`why`), or null; null with none on order and none for sale
function buyable(st: State, hh: Household, good: string) {
  const due = Woodsale.onOrder(st, hh, good);
  if (due > 0) return { due, row: null, why: 'ordered, and not home yet' };
  if (hh.holder === null || hh.farmstead === null) return null;
  for (const { o, walk } of near(st, hh)) {
    const row = rowOf(st, hh, o, good, walk);
    if (row) return { due, row, why: busyWhy(st, hh) };
  }
  return null;
}
// The goods pawn id could buy for its household now
function forSale(st: State, id: number): ForSale[] {
  const hh = tradesFor(st, id),
    by = new Map<string, ForSale>();
  if (!hh) return [];
  let rows: ReturnType<typeof Foodbuy.payRows> | null = null,
    top = 0;
  const mine = () => (rows ??= Foodbuy.payRows(st, hh));
  for (const { o, walk } of near(st, hh)) {
    for (const good of DOOR) {
      const row = rowOf(st, hh, o, good, walk),
        had = by.get(good);
      if (!row) continue;
      if (had) had.sellers++;
      else by.set(good, row);
    }
    if (!Foodbuy.canBuy(st, hh)) continue;
    const deal = Foodbuy.dealWith(st, hh, o, TRAVEL.load, mine);
    if (!deal) continue;
    const had = by.get('grain'),
      sellers = (had?.sellers ?? 0) + 1;
    if (deal.gain > top) {
      top = deal.gain;
      by.set('grain', { good: 'grain', sellers, from: o.id, n: deal.n, price: deal.n, walk, pays: deal.price });
    } else had!.sellers = sellers;
  }
  return [...by.values()];
}
// The order household o would make of household hh now for what it wants of `good`, by its own rule for whom it buys of; or null
function orderOf(st: State, o: Household, hh: Household, good: string, wants: number): Wanted['sale'] {
  if (good === 'grain') {
    const deal = Foodbuy.dealWith(st, o, hh, wants, () => Foodbuy.payRows(st, o));
    return deal && { to: o.id, n: deal.n, price: deal.n, pays: deal.price };
  }
  const f = st.farmsteads[o.farmstead!],
    g = st.farmsteads[hh.farmstead!];
  if (!DOOR.includes(good) || !Woodsale.wouldOrder(st, o, f, hh, g, stepsApart(st, f, g), good)) return null;
  const n = Woodsale.lotFor(st, o, hh, good, wants);
  return n > 0 ? { to: o.id, n, price: Woodsale.unitPrice(st, good) * n, pays: null } : null;
}
// What the neighbours of pawn id's household want, what it could sell them first, then what most of them want
function wantedNear(st: State, id: number): Wanted[] {
  const hh = tradesFor(st, id),
    by = new Map<string, Wanted>();
  if (!hh) return [];
  for (const { o } of near(st, hh)) {
    const wants = Board.wanted(st, o),
      ordered = unmade(st, o).filter(([good]) => !DOOR.includes(good)); // orders of made goods no maker has taken on
    for (const [good, n] of [...wants, ...ordered]) {
      const sale = orderOf(st, o, hh, good, n);
      if (!sale && (good === 'wood' || good === 'timber')) continue; // it fells its own
      let w = by.get(good);
      if (!w) {
        const price = DOOR.includes(good) ? Woodsale.unitPrice(st, good) : good === 'grain' ? 1 : unitWorth(good);
        by.set(good, (w = { good, farms: 0, units: 0, price, sale: null }));
      }
      w.farms++;
      w.units += n;
      w.sale ??= sale;
    }
  }
  return [...by.values()].sort((x, y) => +!!y.sale - +!!x.sale || y.farms - x.farms || (x.good < y.good ? -1 : 1));
}
// ---- the verbs: a head buys what is for sale, or sells a neighbour what it wants ----
declare module '../types.ts' {
  interface VerbArgs {
    buyGood: { good: string };
    sellWanted: { good: string };
  }
}
const wantIn = (st: State, hh: Household, good: string) => Board.wanted(st, hh).find(([g]) => g === good)?.[1] ?? 0;
const saleRow = (st: State, id: number, from: number, good: string) =>
  forSale(st, id).find((x) => x.good === good && x.from === from);
function headWhy(st: State, id: number) {
  return (
    notLivingWhy(st, id) ?? (tradesFor(st, id) ? null : `${fullName(st.pawns[id])} heads no household with a farm`)
  );
}
register('buyGood', {
  name: 'Buy off the notice board',
  does: 'Order a good a neighbour has for sale; one of the household fetches it.',
  check: (st: State, c) => {
    const why = headWhy(st, c.actor) ?? (c.args?.good === 'grain' ? null : busyWhy(st, tradesFor(st, c.actor)!));
    return why ?? (saleRow(st, c.actor, c.target, c.args?.good) ? null : 'that farm has none for sale now');
  },
  run: (st: State, c) => {
    const x = saleRow(st, c.actor, c.target, c.args.good)!,
      hh = tradesFor(st, c.actor)!,
      from = st.households[x.from];
    return x.pays
      ? Foodbuy.askFood(st, hh, { from, n: x.n, price: x.pays })
      : Woodsale.order(st, hh, from, x.good, x.n, true);
  },
});
register('sellWanted', {
  name: 'Sell to a neighbour in want',
  does: 'Offer a neighbour a good it wants; it orders it and fetches it.',
  check: (st: State, c) => {
    const why = headWhy(st, c.actor);
    if (why) return why;
    const o = st.households[c.target],
      good = c.args?.good;
    if (![...near(st, tradesFor(st, c.actor)!)].some((x) => x.o === o))
      return 'no such farm lies within a day of walking';
    const n = wantIn(st, o, good);
    if (!(n > 0)) return 'that farm wants none of it now';
    return orderOf(st, o, tradesFor(st, c.actor)!, good, n) ? null : 'it would order none of you now';
  },
  // the buyer orders it, as it would on its planning day, and the seller, who asked, says yes
  run: (st: State, c) => {
    const hh = tradesFor(st, c.actor)!,
      o = st.households[c.target],
      x = orderOf(st, o, hh, c.args.good, wantIn(st, o, c.args.good))!;
    if (x.pays) Foodbuy.askFood(st, o, { from: hh, n: x.n, price: x.pays });
    else Woodsale.order(st, o, hh, c.args.good, x.n);
    const basis = x.pays ? 'food' : 'sale', // this order alone: another of the same buyer's waits for its own answer
      good = c.args.good,
      open = st.offers.find(
        (y) => y.basis === basis && y.from === o.holder && y.to === c.actor && y.wants.good === good,
      );
    if (open && Offers.waiting(st, open))
      issue(st, { actor: c.actor, verb: 'answer', target: open.id, args: { yes: true }, source: 'planner' });
  },
});
// PAGE: what it gives the page through the Sim facade (src/sim.ts joins the lists, VB-1944)
const X_PAGE = ['forSale', 'wantedNear'] as const;
export { forSale, wantedNear, buyable, X_PAGE as PAGE };

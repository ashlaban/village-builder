// @sys sim/seabuy [agency]: a made good bought on another island by the household's own boat (Kim, 25 Dec 2026: islands trade; design.md
// section 2, Over the sea by the household's own boat): a household that lacks a good of the door (sim/woodsale BUY.goods), cannot make it
// and finds none on foot orders it, by the same offer, of the nearest household over the sea that spares it, where the good is worth
// the hours at the oars. One of it takes the price over in the boat and comes home with the good; nothing is
// bought on credit there, for the seller could not come for its pay. Such a lack is also a reason to build a boat (sim/drying boatUse).
import type { Household, State } from '../types.ts';
import * as VB from '../vb.ts';
import * as Goods from './goods.ts';
import { BUY, dropBuy, notOnFoot, order, orderMet, purchaseOf, sells, spare, unitPrice } from './woodsale.ts';
import { canMake, payOut, unmade } from './asks.ts';
import { passage, seaLink, wayFrom } from './boating.ts';
import { landingOf, rowHours, seaWay } from './sea.ts';
import { payable } from './credit.ts';
import { needValue } from './deal.ts';
import { boatUse } from './drying.ts';
import { FAIR } from './fair.ts';
import { fetcherOf, setAside } from './gifts.ts';
import { outFetching } from './journeys.ts';
import { hourWorth } from './levies.ts';
import { unplanned } from './records.ts';
import { TRAVEL } from './rules.ts';
import { byLand } from './villagehours.ts';

const TOLERANCE = 1e-9;
// @reads plan.buy: the order sim/woodsale hands over (purchaseOf), which this module carries out over the sea
VB.counter('seaSellers', 'Households weighed as sellers of a made good over the sea (sim/seabuy)');
VB.counter('seaBought', "Loads of a made good fetched from another island by the buyer's boat (sim/seabuy)");
VB.counter('seaBoughtRations', 'What those loads were worth, in rations (sim/seabuy)');

const villageOf = (st: State, hh: Household) => st.farmsteads[hh.farmstead].village;
// What a trip fetches from o of a good `lack` is wanted of, in units: whole quanta that o spares, one can carry and `grain` pays for
function tripOf(st: State, o: Household, good: string, lack: number, grain: number) {
  const q = Goods.goodOf(good).quantum,
    price = unitPrice(st, good) * q,
    whole = (n: number) => Math.floor(n + TOLERANCE);
  return (
    q *
    Math.max(
      0,
      Math.min(
        Math.ceil(lack / q - TOLERANCE),
        whole(spare(st, o, good) / q),
        whole(TRAVEL.load / (FAIR.weight[Goods.goodOf(good).lump] || TRAVEL.load)),
        whole(Math.min(grain, TRAVEL.load) / price),
      ),
    )
  );
}
// Whether n of a good is worth `hours` there and back to household hh: what it needs of it, against what an hour of its work brings (its
// price is customary worth, no loss to weigh: as an order fetched, sim/asks fetchGain)
const pays = (st: State, hh: Household, good: string, n: number, hours: number) =>
  n > 0 && needValue(st, hh, good, n / Goods.goodOf(good).quantum) > hours * hourWorth(st, hh);
// The nearest household over the sea hh would buy a good of, and how much: `hours(o)` there and back to it, Infinity where no way leads
function sellerOver(st: State, hh: Household, good: string, lack: number, hours: (o: Household) => number) {
  const home = villageOf(st, hh),
    grain = payable(st, hh);
  let best: { from: Household; n: number } | null = null,
    near = Infinity;
  for (const v of st.villages) {
    if (v.id === home || byLand(st, home, v.id)) continue;
    for (const fid of v.farmsteads) {
      const id = st.farmsteads[fid].household,
        o = id === null ? null : st.households[id];
      if (!o || o.dissolved || o.holder === null) continue;
      VB.count.seaSellers++;
      if (!sells(st, o, good)) continue;
      const h = hours(o);
      if (h >= near) continue;
      const n = tripOf(st, o, good, lack, grain);
      if (!pays(st, hh, good, n, h)) continue;
      near = h;
      best = { from: o, n };
    }
  }
  return best;
}
// On its planning day a head whose household has a boat at home orders the first good it lacks and finds on no farm it can walk to
function orderOver(st: State, hh: Household) {
  if (!st.villages.some((v) => seaLink(st, hh, v.id))) return;
  const hours = (o: Household) => 2 * (passage(st, hh, o.farmstead as number)?.hours ?? Infinity);
  for (const [good, lack] of notOnFoot(st, hh)) {
    const found = sellerOver(st, hh, good, lack, hours);
    if (!found) continue;
    order(st, hh, found.from, good, found.n);
    return;
  }
}
// The order it has over the sea is fetched once the boat can go and the price is at hand: set aside at the seller's, the price in the
// boat; let go with no boat to fetch it.
function fetchOver(st: State, hh: Household) {
  const b = purchaseOf(st, hh);
  if (!b) return;
  const from = st.households[b.from];
  if (from.dissolved || byLand(st, villageOf(st, hh), villageOf(st, from))) return; // sim/woodsale's
  if (!seaLink(st, hh, villageOf(st, from)))
    return dropBuy(st, st.plans.households.get(hh.id)!, 'no boat to fetch it with');
  if (outFetching(st, hh) || fetcherOf(st, hh) < 0 || !passage(st, hh, from.farmstead)) return;
  const n = Math.min(b.n, tripOf(st, from, b.good, b.n, payable(st, hh)));
  if (n <= TOLERANCE || setAside(st, from, hh, n, { kind: 'sale', good: b.good }) !== true) return;
  payOut(st, from, hh, unitPrice(st, b.good) * n, []);
  VB.count.seaBought++;
  VB.count.seaBoughtRations += unitPrice(st, b.good) * n;
  orderMet(st, hh, b, n);
}
VB.reviewStage({
  at: 162,
  owner: 'sim/seabuy',
  on: ['day'],
  note: 'a good lacked ordered and fetched over the sea',
  run: (st: State, { plan }) => {
    const hh = st.households[plan.holder.id];
    if (hh.dissolved || hh.farmstead === null || hh.holder === null || unplanned(st, hh.holder)) return;
    orderOver(st, hh);
    fetchOver(st, hh);
  },
});
// A good is a reason to build a boat (sim/drying boatUse): one lacked that no farm on foot spares and one over the sea does, or one asked
// for that no maker on foot takes on and one over the sea could make, where the trip pays.
boatUse('goods', (st, hh, shore) => {
  const f = st.farmsteads[hh.farmstead],
    over = (v: number) => {
      const p = wayFrom(st, shore, v) && seaWay(st.w, shore, landingOf(st.w, st.villages[v].center));
      return p ? 2 * rowHours(p) : Infinity;
    };
  for (const [good, lack] of notOnFoot(st, hh))
    if (sellerOver(st, hh, good, lack, (o) => over(villageOf(st, o)))) return `${good} is to be had only over the sea`;
  for (const [good, n] of unmade(st, hh)) {
    if (BUY.goods.includes(good)) continue;
    const makes = (id: number) => {
      const o = st.farmsteads[id].household;
      return o !== null && !st.households[o].dissolved && canMake(st, st.households[o], good);
    };
    for (const v of st.villages)
      if (!byLand(st, f.village, v.id) && pays(st, hh, good, n, over(v.id)) && v.farmsteads.some(makes))
        return `${good} is made only over the sea`;
  }
  return null;
});
export { orderOver, fetchOver, sellerOver };

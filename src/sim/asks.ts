// @sys sim/asks [agency]: the asks for goods (VB-699; principle "Place matters"; principle "The future is someone's estimate"; principle "Every act is a
import type { Farmstead, Household, State, HouseholdPlan } from '../types.ts';
import type { Cal } from './rules.ts';
import * as VB from '../vb.ts';
import { YEAR, TRAVEL, cal } from './rules.ts';
import * as Goods from './goods.ts';
import * as Targets from './targets.ts';
import { hoursApart, stepsApart } from './farmways.ts';
import { passage, seaLink } from './boating.ts';
import { district, whenHeld } from './gathering.ts';
import * as Fair from './fair.ts';
import { FAIR } from './fair.ts';
import { on } from './events.ts';
import { inHand, payInHand, settle } from './credit.ts';
import { outFetching, payFor } from './journeys.ts';
import { passed } from './traffic.ts';
import { unplanned } from './records.ts';
import * as Norms from './norms.ts';
import { goodTargets } from './seasonal.ts';
import { hourWorth } from './levies.ts';
import { larderFood } from './stores.ts';
import * as Stores from './stores.ts';
import { needValue } from './deal.ts';
import { landRate } from './crops.ts';
import { byLand } from './villagehours.ts';
import { setAside, fetcherOf } from './gifts.ts';
import { BUY } from './woodsale.ts';
import { journeyOf } from './journeyplan.ts';
import { dueTo, readsAsks } from './workshops.ts';
//   pawn's"):
//   a household that lacks a good it needs and
//   cannot make where it lives asks for it, an ask open until met or a year old, and orders it from the one maker of the villages it
//   gathers with that serves it best; a maker reads, once a year after the harvest, the orders made of it, and makes them beyond its need
// Principle "Place matters" by mechanism (Kim, 16 Nov): place decides who can make, the asks decide who does. An ask is met by its maker at the
// gathering (handOver), by a swap at the fair (sim/fair) or a gift, and is closed when the asker next finds it holds its need. The reckoning is the
// head's: the orders made of it, within its spare hands and a back load. An ask goes to one maker (Kim, 21 Dec: makers work to order for
// neighbours who lack, and buyers know every maker's skill), so what is made matches what is asked, the most skilled maker wins the orders,
// and the next best gets those it has no room for.
// @state st.asks: absent until the first ask, else {open ({[good]: [{household, n (units wanted), made (game hours), basis ('swap' or
//   'gift'), maker (the household it is ordered from, null while none has room), sought (the season it last looked for one, counted from
//   the start), price (rations a quantum of a sound piece, agreed as it is ordered), metal (a smith's ware: {good, n (units a quantum),
//   each (rations a unit), brings (whether the asker means to bring it, for that much less)})}]}: the open asks
//   indexed by good, at most ASKS.cap a household, none older than a year once its asker or a reader has looked;
//   tally ({[good]: {asked, met, lapsed}}: counts since the start)}. Written only here; plain data, saved.
// @state plan.placed (a household's standing plan): absent until its head first reads the asks, else {year (the year it read them), goods
//   ({[good]: n}: what the head reckons it can place beyond its need, read by sim/seasonal's goodTargets), pay ({[good]: rations}: what those
//   orders pay for sound pieces, read by sim/potter), heard (orders made of it)}.

/** An ask open for a good (sim/asks, @state st.asks.open): the household asking, its lack in units, the hour made, the basis it is met
 *  on, the maker it is ordered from and the season it last looked for one. */
export interface AskOpen {
  household: number;
  n: number;
  made: number;
  basis: string;
  maker: number | null;
  sought: number;
  /** the price agreed, rations a quantum of a sound piece (absent: custom's worth) */
  price?: number;
  /** the metal in a quantum of it, a smith's ware (sim/targets quote): the good, its units and what one is worth, taken off the price
   *  where the asker brings it, as it means to while it spares it */
  metal?: { good: string; n: number; each: number; brings: boolean };
}

// @tunable ASKS (VB-699; the agent's starting values): cap, the open asks a household holds at once (one a good it cannot make: there are
//   eighteen such goods today: roof tiles, tar, charcoal, dried fish, salt, iron, copper, kettles, cooking pots, iron pots, clay crockery, wool, cloth and the
//   five iron tools); season, the season from
//   whose first review the head reads the asks (autumn: after the harvest, before the gathering its dealer carries the goods to).
const ASKS = Object.freeze({ cap: 18, season: 2 });
// @state plan.bought (a household's standing plan): null until its head first weighs making against buying, else {at (the season it did,
//   counted from the start), goods (those it could make and buys)}, read by sim/seasonal's goodTargets. Written only here.
// @tunable BARGAIN (VB-2219; Proposed): gain, the least part of its own cost a household must save to buy what it could make; share, how far
//   from the maker's cost to the buyer's the price goes at most, where custom's worth asks more (0.5, as sim/hands HIRE.share);
//   from, the season from which it orders what it could make (summer: the gathering of winter hands it over; what it still lacks in spring,
//   most of a year before the next, it makes itself).
const BARGAIN = Object.freeze({ gain: 0.1, share: 0.5, from: 1 });
const TOLERANCE = 1e-9;
// The price ask a is met at: rations a quantum of a sound piece, as agreed, or custom's worth
const agreed = (good: string, a: AskOpen) => a.price ?? Norms.norm('worth', good);
const farmOf = (st: State, hh: Household) => (hh.farmstead === null ? null : st.farmsteads[hh.farmstead]);
const villageOf = (st: State, hh: Household) => {
  const f = farmOf(st, hh);
  return f ? f.village : null;
};
const live = (st: State, id: number) => !!st.households[id] && !st.households[id].dissolved;
// A made good is asked for only where it is carried to the fair (where an ask is met): a good of FAIR.goods with a finite need.
const traded = (good: string) => FAIR.goods.includes(good);
const asksOf = (st: State) => st.asks || (st.asks = { open: {}, tally: {} });
const tally = (st: State, good: string) => {
  const T = asksOf(st).tally;
  return T[good] || (T[good] = { asked: 0, met: 0, lapsed: 0 });
};
const listOf = (st: State, good: string) => {
  const O = asksOf(st).open;
  return O[good] || (O[good] = []);
};
// What the household holds of a good, and what it needs (sim/targets' rule); whether it can make the good where it lives (the place's
// bound beyond the need: 0 where there is no shore, no pit or no pine in reach).
// (with what a member carries home from the fair)
const heldOf = (st: State, hh: Household, good: string) =>
  Targets.madeOf(good).held(st, hh) + Fair.carriedBy(st, hh, good);
const needOf = (st: State, hh: Household, good: string) => Targets.need(st, hh, good);
const canMake = (st: State, hh: Household, good: string) =>
  Targets.madeOf(good).most(st, hh, farmOf(st, hh), Targets.hands(st, hh) * Targets.TARGET.spareHours) > 0;
// The ask at index i of a good's list closes: met or lapsed.
function close(st: State, good: string, i: number, how: 'met' | 'lapsed') {
  listOf(st, good).splice(i, 1);
  tally(st, good)[how]++;
}
// An ask still open: its household live, not a year old
const stale = (st: State, a: AskOpen, good: string) => !live(st, a.household) || lapsesAt(a, good) <= st.t;
// The game hour an ask of a good lapses at, unmet: a year on, or its `years` (sim/targets)
const lapsesAt = (a: AskOpen, good: string) => a.made + YEAR * (Targets.MADE.get(good)?.years ?? 1);
// The maker household hh has its ask of a good ordered from, or null: none asked, or none with room for it
const madeBy = (st: State, hh: Household, good: string) =>
  openOf(st, good).find((a) => a.household === hh.id)?.maker ?? null;
// Household hh asks for a good no longer: a neighbour makes it to order (sim/commission). It is not counted as asked.
function withdraw(st: State, hh: Household, good: string) {
  const L = st.asks?.open[good] ?? [],
    i = L.findIndex((a) => a.household === hh.id);
  if (i < 0) return;
  L.splice(i, 1);
  tally(st, good).asked--;
}
// At household hh's review: its asks that are met (it holds its need) or a year old close; then it asks for each traded good it needs,
// lacks and cannot make, one ask a good, up to ASKS.cap, each for at most a back load (carried: 22 Dec 2026, a smith's copper for all its
// kettles, 13 to 21 bars, was more than one maker could carry, so none took it); the rest is asked once it is met. A few reads a made good.
function review(st: State, hh: Household, all = true) {
  // first its open asks, closed or counted, so that the cap counts all it holds whatever the goods' order
  let mine = 0;
  const asked = new Set<string>(),
    told = new Set<number>(); // the makers to hear of an order, once all are made: their reading closes stale asks of the lists walked here
  for (const good of Targets.MADE.keys()) {
    if (!traded(good)) continue;
    const L = st.asks && st.asks.open[good];
    if (L)
      for (let i = L.length - 1; i >= 0; i--) {
        const a = L[i];
        if (a.household !== hh.id) continue;
        const held = heldOf(st, hh, good),
          stands = Targets.madeOf(good).stands && a.maker !== null && held < 1 - TOLERANCE,
          lack = stands ? 1 : needOf(st, hh, good) - held;
        if (lack <= TOLERANCE) close(st, good, i, 'met');
        else if (lapsesAt(a, good) <= st.t) close(st, good, i, 'lapsed');
        else {
          a.n = lotOf(good, lack); // what it lacks now, up to a back load: a second pot broken since is ordered with the first
          if (a.sought !== seasonNo(st) && !serves(st, a.maker, good) && !brings(st, a.maker, hh.id)) {
            order(st, hh, good, a);
            if (a.maker !== null && Targets.madeOf(good).anyDay) told.add(a.maker);
          } else if (a.metal) a.metal.brings = sparesMetal(st, hh, good, a);
          asked.add(good);
          mine++;
        }
      }
  }
  weigh(st, hh, asked);
  for (const good of Targets.MADE.keys()) {
    if (!traded(good) || asked.has(good) || mine >= ASKS.cap) continue;
    // between its weekly looks (`all`), only what it has none of and cannot make: a pot broken, the salt used up
    if (!all && (heldOf(st, hh, good) > TOLERANCE || canMake(st, hh, good))) continue;
    const need = needOf(st, hh, good);
    if (!Number.isFinite(need) || need <= 0) continue;
    let lack = need - heldOf(st, hh, good);
    if (lack > TOLERANCE) lack -= dueTo(st, hh, good); // what a neighbour makes for it is asked of no other
    const makes = canMake(st, hh, good);
    if (lack <= TOLERANCE || (makes && !buys(st, hh, good) && !Targets.madeOf(good).seeks)) continue;
    const a: AskOpen = {
      household: hh.id,
      n: lotOf(good, lack),
      made: st.t,
      basis: basisOf(st, hh),
      maker: null,
      sought: -1,
    };
    order(st, hh, good, a);
    // none with room for it now: it makes its own next season (what is sought for its quality stays asked, and looks again then)
    if (makes && a.maker === null && !Targets.madeOf(good).seeks) continue;
    listOf(st, good).push(a);
    if (a.maker !== null && Targets.madeOf(good).anyDay) told.add(a.maker);
    tally(st, good).asked++;
    mine++;
  }
  for (const id of told) heard(st, st.households[id]);
}
// What a unit of good costs household hh to make, in rations a sound piece's worth: its hours at what an hour is worth to it, over what
// its best hand's piece is worth; 0 for a good whose hours no maker declares
function costOf(st: State, hh: Household, good: string) {
  const M = Targets.madeOf(good);
  if (!M.hours) return 0;
  return (
    (M.hours(st, hh) * Goods.goodOf(good).quantum * hourWorth(st, hh)) /
    Math.max(TOLERANCE, M.skilled ? M.skilled(st, hh) : 1)
  );
}
// The price of a sound piece between a maker whose cost is `lo` and a buyer whose own is `hi` (Infinity: it cannot make it), or null
// where buying saves it too little: custom's worth, or the work and the metal in a smith's ware (sim/targets quote), is the
// opening ask, moved into the range where it lies outside
function priceOf(good: string, lo: number, hi: number) {
  const Q = Targets.MADE.get(good)?.quote?.(),
    ask = Math.max(lo, Q ? Q.work + Q.metal.n * Q.metal.each : Norms.norm('worth', good));
  if (hi === Infinity) return ask;
  return lo > hi * (1 - BARGAIN.gain) ? null : Math.min(ask, lo + BARGAIN.share * (hi - lo));
}
// Whether household hh buys a good it could make
const buys = (st: State, hh: Household, good: string) => {
  const B = st.plans.households.get(hh.id)?.bought;
  return !!B && B.goods.includes(good);
};
VB.counter('makeOrBuy', 'Goods a head weighed making against buying, once a season each (sim/asks, VB-2219)');
// Once a season the head of household hh weighs, for each good it can make whose hours are known, making its own against the best maker's
// price (order), and buys where that saves it enough: it then makes only what it cannot wait for (sim/targets waits). A household others
// have ordered the good from makes its own, one with an order out stands by it, and a head played or on its own commands decides itself.
function weigh(st: State, hh: Household, asked: Set<string>) {
  const plan = st.plans.households.get(hh.id);
  if (!plan || (plan.bought && plan.bought.at === seasonNo(st))) return;
  const goods: string[] = [];
  const waits = seasonNo(st) % 4 >= BARGAIN.from;
  if (waits && hh.holder !== null && !unplanned(st, hh.holder))
    for (const [good, M] of Targets.MADE) {
      if (!M.hours || !traded(good) || !canMake(st, hh, good)) continue;
      VB.count.makeOrBuy++;
      if (listOf(st, good).some((a) => a.maker === hh.id)) continue;
      let a = asked.has(good) ? listOf(st, good).find((x) => x.household === hh.id) : undefined;
      if (!a) {
        a = { household: hh.id, n: M.waits || 0, made: st.t, basis: 'swap', maker: null, sought: -1 };
        order(st, hh, good, a);
      }
      if (a.maker !== null) goods.push(good);
    }
  // an order not met by the spring is withdrawn where the household makes its own again, but for one on its way
  if (!waits)
    for (const good of asked)
      if (Targets.madeOf(good).hours && canMake(st, hh, good)) {
        const L = listOf(st, good),
          i = L.findIndex((x) => x.household === hh.id);
        if (!brings(st, L[i].maker, hh.id)) close(st, good, i, 'lapsed');
      }
  plan.bought = { at: seasonNo(st), goods };
  goodTargets(st, plan, hh);
}
// The basis an ask is met on: a swap where the household has something to carry to the fair, else a gift.
function basisOf(st: State, hh: Household) {
  if ((hh.grain || 0) > 0 || (hh.goods.tar || 0) > 0 || (hh.goods.hide || 0) > 0) return 'swap';
  if (larderFood(hh) > TOLERANCE) return 'swap';
  return 'gift';
}
// The villages household hh deals with: its own and those its village gathers with (the district of the gathering it went to or goes to),
// where a made good changes hands, and those over the sea its own boat reaches (Kim, 25 Dec 2026). An array of village ids.
function dealsWith(st: State, hh: Household) {
  const near = gathersWith(st, hh),
    v = near[0] === undefined ? null : villageOf(st, hh);
  if (v === null) return near;
  return [
    ...near,
    ...st.villages.map((x) => x.id).filter((w) => !near.includes(w) && seaLink(st, hh, w) && !byLand(st, v, w)),
  ];
}
function gathersWith(st: State, hh: Household) {
  const v = villageOf(st, hh);
  if (v === null) return [];
  const g = st.villages[v].gathering,
    h = g ? g.host : null;
  if (h === null || h === undefined) return [v];
  const d = district(st, h);
  return d.includes(v) ? d : [v, ...d];
}
// What a back load holds of a good, in its units, less the room left for what the dealer takes (sim/fair's packing)
function carried(good: string) {
  const G = Goods.goodOf(good),
    per = G.weight * G.quantum;
  return per ? Math.floor((TRAVEL.load - FAIR.room + TOLERANCE) / per) * G.quantum : 0;
}
// Whether maker `id` is on its way to household `to`, or has a round planned that sees it (sim/selling): it waits for the maker then, and
// neither fetches its order nor orders elsewhere
const sells = (st: State, id: number, to: number) =>
  !!journeyOf(st, id, 'sell')?.what.goal.stops.some((s: { household: number }) => s.household === to);
const brings = (st: State, id: number | null, to: number) =>
  (id !== null && live(st, id) && sells(st, id, to)) ||
  st.away.some((j) => !!j.sell && j.sell.seller === id && j.sell.stops.some((s) => s.household === to));
// What an ask is for of a lack: at most a back load (carried), where the good has a weight
const lotOf = (good: string, lack: number) => (carried(good) > 0 ? Math.min(lack, carried(good)) : lack);
// The season now, counted from the start (an ask with no maker looks again once a season)
const seasonNo = (st: State) => Math.floor(st.t / (YEAR / 4));
// Whether household id can still serve an order of a good
const serves = (st: State, id: number | null, good: string) =>
  id !== null && live(st, id) && canMake(st, st.households[id], good);
// What household hh can make to order of a good in a year: what its spare hands make beyond its need, within a back load of its dealer's
const roomOf = (st: State, hh: Household, good: string) =>
  Math.min(
    Targets.madeOf(good).most(st, hh, farmOf(st, hh), Targets.hands(st, hh) * Targets.TARGET.spareHours),
    carried(good),
  );
VB.counter(
  'makersWeighed',
  'Households weighed as the maker of an ask, when it opens and once a season while it has none (sim/asks)',
);
// Ask a of household hh for a good is ordered from the maker that serves it best among the households it deals with (dealsWith; a
// smith's ware first of the forge its own tools go to) that can make the good and have room for the order: the one whose work is worth most
// (the made good's `skilled`; 1 for a good of no grade), the nearest of equals, then the first. A household that could make its own orders
// only where the price saves it enough (priceOf), and no maker that buys the good itself is asked. The walk weighs only between equals:
// the good is fetched where all gather. None with room: null.
function order(st: State, hh: Household, good: string, a: AskOpen) {
  const M = Targets.madeOf(good),
    f = farmOf(st, hh),
    booked = new Map<number, number>();
  a.maker = null;
  const own = M.hours && canMake(st, hh, good) ? costOf(st, hh, good) : Infinity;
  a.sought = seasonNo(st);
  if (!f) return;
  const Q = M.quote?.(),
    saving = Targets.saves(st, hh, good);
  // the units of it each maker has taken on; of a smith's wares, the hours of all of them together, which one of it, its best smith,
  // makes in the hours a hand can give a side craft
  for (const [g, G] of Q ? Targets.MADE : [[good, M] as const]) {
    const each = Q ? G.quote?.().hours : 1;
    if (each && st.asks?.open[g])
      for (const x of st.asks.open[g])
        // (who needs it is served before who saves it, so an order for savings holds no room from one for use)
        if (x !== a && x.maker !== null && (saving || !Targets.saves(st, st.households[x.household], g)))
          booked.set(x.maker, (booked.get(x.maker) || 0) + x.n * each);
  }
  const skillOf = (h: Household) => (M.skilled ? M.skilled(st, h) : 1);
  let top = M.seeks && canMake(st, hh, good) ? skillOf(hh) : 0, // (sought for its quality: no maker worse than its own hands)
    near = Infinity;
  const offer = (g: Farmstead | null) => {
    const o = g && g.household !== null ? st.households[g.household] : null;
    if (!g || !o || o === hh || o.dissolved) return;
    VB.count.makersWeighed++;
    const room = roomOf(st, o, good),
      had = booked.get(o.id) || 0;
    if (room <= 0 || (Q ? had + a.n * Q.hours > Targets.TARGET.spareHours + TOLERANCE : had + a.n > room + TOLERANCE))
      return;
    const price = buys(st, o, good) ? null : priceOf(good, costOf(st, o, good), own);
    if (price === null) return;
    const w = skillOf(o),
      d = stepsApart(st, f, g);
    if (w <= 0 || w < top || (w === top && d >= near)) return; // (0: no maker of it for others, one with no smithy of its own)
    top = w;
    near = d;
    a.maker = o.id;
    a.price = price;
  };
  // a smith's ware of the forge its tools go to, chosen by the work, the price and the walk (sim/ironwork forgeOf), while it has the hours
  offer(M.near?.(st, hh) ?? null);
  if (a.maker === null)
    for (const v of dealsWith(st, hh)) for (const fid of st.villages[v].farmsteads) offer(st.farmsteads[fid]);
  if (Q) {
    const metal = { ...Q.metal, brings: false };
    a.metal = metal;
    metal.brings = sparesMetal(st, hh, good, a);
  }
}
// Whether household hh holds the metal its order a takes beyond its own need, what it keeps to mend the old one not counted: it then
// means to bring it, for that much less (VB-2244)
const sparesMetal = (st: State, hh: Household, good: string, a: AskOpen) =>
  Fair.spare(st, hh, a.metal!.good) + (Targets.madeOf(good).frees?.(st, hh) ?? 0) >=
    a.metal!.n * Math.ceil(a.n - TOLERANCE) - TOLERANCE &&
  Stores.heldOf(hh, a.metal!.good) >= a.metal!.n * Math.ceil(a.n - TOLERANCE) - TOLERANCE;
// The metal household hh brings for what it takes of its orders ([ask, quanta]), of what it holds free now, all of an order's or none;
// and what comes off its price for it, in rations. Read-only.
function metalFor(st: State, hh: Household, took: [AskOpen, number][], held?: (good: string) => number) {
  const used = new Map<string, number>();
  let worth = 0;
  for (const [{ metal: m }, q] of took) {
    if (!m || !m.brings) continue;
    const n = m.n * q,
      had = used.get(m.good) || 0;
    if (had + n > (held ? held(m.good) : Stores.heldOf(hh, m.good) - Targets.heldFor(st, hh, m.good)) + TOLERANCE)
      continue;
    used.set(m.good, had + n);
    worth += n * m.each;
  }
  return { ware: [...used].map(([good, n]) => ({ good, n })), worth };
}
// What the households hh deals with ask of a good that no maker has room for: in units, and what they would pay (sim/workshops: what a
// furnace would earn its household)
readsAsks((st: State, hh: Household, good: string) => {
  const L = st.asks && st.asks.open[good],
    out = { n: 0, pay: 0 };
  if (!L || !L.length) return out;
  const near = gathersWith(st, hh),
    home = villageOf(st, hh);
  for (const a of L) {
    if (a.maker !== null || a.household === hh.id || stale(st, a, good)) continue;
    const asker = st.households[a.household],
      v = villageOf(st, asker);
    // one over the sea whose boat reaches here fetches it (a maker brings nothing over)
    if (v === null || home === null || !(near.includes(v) || (!byLand(st, v, home) && seaLink(st, asker, home))))
      continue;
    out.n += a.n;
    out.pay += (a.n / Goods.goodOf(good).quantum) * agreed(good, a);
  }
  return out;
});
VB.counter('asksRead', 'Open asks for a good passed by a head reading them, once a year a head (sim/asks, VB-699)');
// The head of household hh reads the orders made of it for each good it can make, once a year from its first review of autumn (stale asks
// close as lapsed as it passes them), within its room (roomOf). Each ask passed is VB.count.asksRead. Its targets are made again with what
// it reckons.
// (but an order for a smith's wares, which are worked in any season, is heard as it is made: sim/targets anyDay; Kim, 24 Dec 2026)
function heard(st: State, m: Household) {
  const plan = st.plans.households.get(m.id);
  if (plan) place(st, plan, m, plan.placed ? plan.placed.year : cal(st.t).year - 1);
}
function read(st: State, plan: HouseholdPlan, hh: Household, c: Cal) {
  if (c.season < ASKS.season || (plan.placed && plan.placed.year === c.year)) return;
  place(st, plan, hh, c.year);
}
// The orders made of household hh as they stand, placed in its plan for `year`: at its yearly reading, and again when one is handed over
function place(st: State, plan: HouseholdPlan, hh: Household, year: number) {
  const goods: Record<string, number> = {},
    pay: Record<string, number> = {};
  let heard = 0;
  for (const good of Targets.MADE.keys()) {
    if (!traded(good) || !st.asks || !st.asks.open[good] || !canMake(st, hh, good)) continue;
    const L = st.asks.open[good];
    let want = 0,
      due = 0;
    for (let i = L.length - 1; i >= 0; i--) {
      VB.count.asksRead++;
      const a = L[i];
      if (stale(st, a, good)) {
        close(st, good, i, 'lapsed');
        continue;
      }
      if (a.maker !== hh.id) continue;
      // in whole quanta, as it is handed over (21 Dec 2026: a third of a bloom ordered was placed as a third, and no whole bloom made)
      const n = a.n - onTheWay(st, hh, good, a.household);
      want += Math.ceil(n / Goods.goodOf(good).quantum - TOLERANCE) * Goods.goodOf(good).quantum;
      due += (a.n / Goods.goodOf(good).quantum) * agreed(good, a);
      heard++;
    }
    if (want <= TOLERANCE) continue;
    let n = Math.min(want, roomOf(st, hh, good));
    n = Targets.madeOf(good).whole ? Math.floor(n + TOLERANCE) : Math.round(n * 10) / 10;
    if (n > 0) {
      goods[good] = n;
      pay[good] = (due * n) / want;
    }
  }
  plan.placed = { year, goods, pay, heard };
  goodTargets(st, plan, hh);
}
VB.counter('ordersHanded', 'Orders handed over by a maker to its asker at the gathering (sim/asks)');
// Maker m, if it has read its orders this year, reads them again after a handover: what was handed over is made no second time
function placeAgain(st: State, m: Household) {
  const plan = st.plans.households.get(m.id);
  if (plan && plan.placed) place(st, plan, m, plan.placed.year);
}
// The orders are handed over at the gathering (Kim, 21 Dec: crafted goods change hands there, so the buyer's walk is shared): each hour of
// the fair, a maker's dealer gives the asker's household, if a member of it stands there, what it ordered, in whole quanta, as far as the
// load goes and the taker's has room. It is paid as at the door (sim/credit settle): the buyer's grain above its floor at the price agreed (priceOf),
// times what the piece's grade is worth (the made good's `gradeWorth`), less the metal it brings (metalFor), the rest on credit or
// goodwill. A household whose holder is played deals for itself (the swap's dialog).
function handOver(st: State, d: { dealers: number[] }) {
  if (!st.asks) return;
  const by = new Map<number, number>();
  for (const id of d.dealers) by.set(Fair.loadOf(st, id).household, id);
  const at = st.agents[d.dealers[0]].occasion;
  for (const good of Object.keys(st.asks.open)) {
    const q = Goods.goodOf(good).quantum,
      here = listOf(st, good).filter((x) => x.maker !== null && by.has(x.maker) && !stale(st, x, good)),
      late = new Set(here.filter((x) => Targets.saves(st, st.households[x.household], good)));
    // those who need it before those who save it (sim/targets saves)
    for (const ask of [...here.filter((x) => late.has(x)), ...here.filter((x) => !late.has(x))].reverse()) {
      const dealer = by.get(ask.maker!)!;
      const whole = Math.floor(Fair.held(Fair.loadOf(st, dealer), good) / q + TOLERANCE) * q,
        most = Math.min(whole, Math.ceil(ask.n / q - TOLERANCE) * q);
      if (most <= 0) continue;
      const hh = st.households[ask.household],
        from = st.households[ask.maker!];
      if (from.dissolved || hh.farmstead === null || from.farmstead === null) continue;
      if (hh.holder === null || from.holder === null || unplanned(st, hh.holder) || unplanned(st, from.holder))
        continue;
      const there = hh.members.filter((id) => st.pawns[id].alive && st.agents[id] && st.agents[id].occasion === at),
        // the one who holds the metal it brings, if any does (packed for it: fairPacks)
        taker = there.find((id) => ask.metal && Fair.inHand(st, id, ask.metal.good) > TOLERANCE) ?? there[0];
      if (taker === undefined) continue;
      // no more than the taker can carry home: the rest stays ordered, to be fetched on any day (founders seed 42, year 26: a load of 248)
      const n = Math.min(most, Fair.roomFor(st, taker, good));
      if (n <= 0) continue;
      const M = Targets.madeOf(good);
      let got = 0,
        due = 0;
      for (const x of Fair.handTo(st, dealer, taker, good, n)) {
        got += x.n;
        due += (x.n / q) * agreed(good, ask) * (M.gradeWorth && x.grade !== undefined ? M.gradeWorth(x.grade) : 1);
      }
      const M2 = metalFor(st, hh, [[ask, got / q]], (x) =>
        Math.min(Fair.inHand(st, taker, x), Fair.roomFor(st, dealer, x)),
      );
      for (const x of M2.ware) {
        Fair.handTo(st, taker, dealer, x.good, x.n);
        passed(st, hh, from, x.good, x.n);
        VB.count.metalBrought++;
      }
      passed(st, from, hh, good, got);
      settle(st, from, hh, Math.max(0, due - M2.worth));
      VB.count.ordersHanded++;
      handed(st, good, ask, got);
    }
  }
}
on('fairMeets', 'sim/asks', handOver);
VB.counter('ordersFetched', "Orders fetched by their asker at the maker's door (sim/asks)");
VB.counter('orderWalk', 'Walking hours, there and back, of the orders fetched (sim/asks)');
// ---- an order fetched on any day (Kim, 22 Dec 2026: ordered goods change hands on any day, "the trade-off is time lost to making other
// things"; VB-2224) ----
// The units of a good that one of household m carries to household `to` now, on its round (sim/selling): ordered still, until it is there
function onTheWay(st: State, m: Household, good: string, to: number) {
  let n = 0;
  for (const j of st.away)
    if (j.sell && j.sell.seller === m.id)
      for (const s of j.sell.stops) if (s.household === to) for (const x of s.lots) if (x.good === good) n += x.n;
  return n;
}
// The whole quanta of a good that maker m has ready beyond its own need for ask a
function ready(st: State, m: Household, good: string, a: AskOpen) {
  const q = Goods.goodOf(good).quantum;
  return Math.max(
    0,
    Math.min(
      Math.floor((Targets.madeOf(good).held(st, m) - needOf(st, m, good)) / q + TOLERANCE),
      Math.ceil((a.n - onTheWay(st, m, good, a.household)) / q - TOLERANCE),
    ) * q,
  );
}
// The hours from now to the next gathering's first day, where the order would change hands without a walk of its own (0 while one is on)
function untilGathering(st: State, v: number) {
  const y = cal(st.t).year;
  for (const year of [y, y + 1]) {
    const [start, end] = whenHeld(st, v, year);
    if (st.t < end) return Math.max(0, start - st.t);
  }
  return YEAR;
}
// How much sooner ask a of a maker in village v is paid now than at the gathering, as a share of its price: the part of a year the
// gathering is off, as a buyer weighs its fetching (fetchGain); all of it where the ask lapses before then
function sooner(st: State, v: number, good: string, a: AskOpen) {
  const until = untilGathering(st, v);
  return lapsesAt(a, good) < st.t + until ? 1 : Math.min(1, until / YEAR);
}
// The way from household hh's house to household m's and back, in hours: over land (sim/farmways); with no way by land, by hh's own boat
// over the sea (sim/boating passage), and Infinity where that cannot go either
function fetchWalk(st: State, hh: Household, m: Household) {
  const f = farmOf(st, hh)!,
    g = farmOf(st, m)!;
  const land = hoursApart(st, f, g);
  return 2 * (land < Infinity ? land : (passage(st, hh, g.id)?.hours ?? Infinity));
}
// What household hh gains by fetching its orders ready at maker m now, in rations: what they save it (its need's worth, a year's) over the
// part of a year the gathering is off, less the hours of the walk at what an hour of land work brings. The price is paid either way.
function fetchGain(st: State, hh: Household, m: Household, lots: [string, AskOpen, number][]) {
  let worth = 0;
  for (const [good, , n] of lots) worth += needValue(st, hh, good, n);
  return worth * Math.min(1, untilGathering(st, farmOf(st, hh)!.village) / YEAR) - fetchWalk(st, hh, m) * landRate();
}
// Over the sea nothing is owed: the creditor could not fetch what is paid later. Whether hh can pay for its orders ready at m as it takes
// them up, in grain, butter and the metal it brings; true where a way leads by land.
function paidOver(st: State, hh: Household, m: Household, lots: [string, AskOpen, number][]) {
  if (byLand(st, farmOf(st, hh)!.village, farmOf(st, m)!.village)) return true;
  const took = lots.map(([good, ask, n]): [AskOpen, number] => [ask, n / Goods.goodOf(good).quantum]),
    price = lots.reduce((s, [good, ask], i) => s + took[i][1] * agreed(good, ask), 0);
  const due = price - metalFor(st, hh, took).worth;
  if (due <= TOLERANCE) return true;
  const { inGoods, grain } = inHand(st, m, hh, due, TRAVEL.load);
  return due <= inGoods + grain + TOLERANCE;
}
// At household hh's review: the maker whose ready orders are most worth the walk now, if any is, is fetched from by a member of hh
// (sim/gifts setAside), all it has ready for hh in one trip; what pays it goes out with the one who fetches it (VB-2244: nothing
// teleports), the metal hh brings and its spare grain as far as a back holds, handed over at the maker's door; the rest on credit.
// The goods of the door (sim/woodsale BUY.goods) are fetched there, from whoever spares them. A household whose holder is
// played, on either side, deals for itself.
function fetchOrders(st: State, hh: Household) {
  if (!st.asks || hh.farmstead === null || hh.holder === null || unplanned(st, hh.holder)) return;
  if (outFetching(st, hh)) return; // what pays goes with the one who leaves home
  const by = new Map<number, [string, AskOpen, number][]>();
  for (const good of Object.keys(st.asks.open)) {
    if (BUY.goods.includes(good)) continue;
    for (const a of listOf(st, good)) {
      if (a.household !== hh.id || a.maker === null || stale(st, a, good) || !live(st, a.maker)) continue;
      const m = st.households[a.maker];
      if (m.farmstead === null || m.holder === null || unplanned(st, m.holder) || brings(st, m.id, hh.id)) continue;
      const n = ready(st, m, good, a);
      if (n <= 0) continue;
      const lots = by.get(m.id) || [];
      lots.push([good, a, n]);
      by.set(m.id, lots);
    }
  }
  let best: Household | null = null,
    top = 0;
  for (const [id, lots] of by) {
    if (!paidOver(st, hh, st.households[id], lots)) continue;
    const gain = fetchGain(st, hh, st.households[id], lots);
    if (gain > top) {
      top = gain;
      best = st.households[id];
    }
  }
  if (!best || fetcherOf(st, hh) < 0) return;
  let due = 0;
  const metal = metalFor(
    st,
    hh,
    by.get(best.id)!.map(([good, ask, n]) => [ask, n / Goods.goodOf(good).quantum]),
  );
  for (const [good, ask, n] of by.get(best.id)!) {
    due += handAtDoor(st, best, hh, good, n, agreed(good, ask));
    handed(st, good, ask, n);
    VB.count.ordersFetched++;
  }
  VB.count.orderWalk += fetchWalk(st, hh, best);
  payOut(st, best, hh, Math.max(0, due - metal.worth), metal.ware);
}
// Household hh pays maker m `due` rations and the metal it brings, `ware`: carried out by the one who left to fetch the order (sim/journeys
// payFor), or, on one farmstead, over the yard
function payOut(st: State, m: Household, hh: Household, due: number, ware: { good: string; n: number }[]) {
  const to = st.farmsteads[m.farmstead],
    near = m.farmstead === hh.farmstead;
  let room = TRAVEL.load;
  for (const x of ware) {
    Stores.take(st, hh, x.good, x.n, { kind: 'sale', to: to.name });
    if (near) Stores.put(st, m, x.good, x.n, { kind: 'sale', from: to.name });
    passed(st, hh, m, x.good, x.n);
    room -= x.n * Goods.weightOf(x.good);
    VB.count.metalBrought++;
  }
  if (near) {
    settle(st, m, hh, due);
    return;
  }
  const parts: Record<string, number> = {},
    got = payInHand(st, m, hh, due, Math.max(0, room), parts),
    all = [...ware, ...got.ware];
  if (got.grain > TOLERANCE || all.length) payFor(st, hh.id, to.house, { to: m.id, n: got.grain, parts, ware: all });
}
VB.counter('metalBrought', 'Metals brought by a client to a smith for the ware it ordered (sim/asks, VB-2244)');
// n units of an ask handed over: it is met, or lacks that much less; and its maker reads its orders again (placeAgain)
function handed(st: State, good: string, ask: AskOpen, n: number) {
  const L = listOf(st, good),
    i = L.indexOf(ask),
    a = L[i];
  if (n >= a.n - TOLERANCE) close(st, good, i, 'met');
  else a.n -= n;
  if (a.maker !== null) placeAgain(st, st.households[a.maker]);
}
// The orders made of household m, open now: [{good, ask}], for its round (sim/selling) and the page
function ordersOf(st: State, m: Household) {
  const out: { good: string; ask: AskOpen }[] = [];
  if (st.asks)
    for (const good of Object.keys(st.asks.open))
      for (const ask of st.asks.open[good]) if (ask.maker === m.id && !stale(st, ask, good)) out.push({ good, ask });
  return out;
}
// The grade of the piece maker m hands buyer hh: the one it made to that order (sim/targets madeFor), else the best it holds that is not held
// for another buyer (sim/targets holds), else the best it holds
function freeGrade(st: State, m: Household, hh: Household, good: string) {
  const made = Targets.madeOf(good).madeFor?.(st, m, hh) ?? null;
  if (made !== null) return made;
  for (let g = 4; g >= 0; g--)
    if (Stores.gradeHeld(m, good, g) - Targets.heldFor(st, m, good, g) > 1 - TOLERANCE) return g;
  return Stores.bestGrade(m, good);
}
// n units of a good set aside at maker m's house for household hh, the best pieces first, each grade by itself; what they cost, by grade,
// at `ask` rations a quantum of a sound piece (the price agreed, priceOf)
function handAtDoor(st: State, m: Household, hh: Household, good: string, n: number, ask: number) {
  const M = Targets.madeOf(good),
    price = ask / Goods.goodOf(good).quantum;
  if (!M.gradeWorth) {
    setAside(st, m, hh, n, { kind: 'sale', good, hold: true }); // held in the maker's store until taken up
    return n * price;
  }
  let due = 0;
  for (let left = n; left > TOLERANCE; left--) {
    const grade = freeGrade(st, m, hh, good);
    setAside(st, m, hh, 1, { kind: 'sale', good, grade, hold: true });
    due += price * M.gradeWorth(grade);
  }
  return due;
}
// The units ordered of a household, by good, as its dealer packs (sim/fair loadUp: they go in first)
on('fairPacks', 'sim/asks', (st, d) => {
  if (!st.asks) return;
  const local = d.due;
  for (const good of Object.keys(st.asks.open))
    for (const a of st.asks.open[good]) {
      if (a.maker === d.household) local.set(good, (local.get(good) || 0) + a.n);
      // and the metal it brings for a smith's ware it ordered itself (VB-2244)
      else if (a.household === d.household && a.maker !== null && a.metal?.brings)
        local.set(a.metal.good, (local.get(a.metal.good) || 0) + a.metal.n * a.n);
    }
});
// What household hh's head reckons it can place of a good beyond its need (0 for none): the panel's line
const placedOf = (plan: HouseholdPlan, good: string) => (plan && plan.placed && plan.placed.goods[good]) || 0;
// The wares a material goes into: the work of getting it serves the orders for them
const TOOLWARE = [
  'tool/ploughshare',
  'tool/spade',
  'tool/sickle',
  'tool/scythe',
  'tool/axe',
  'cookpot/iron',
  'ironware',
];
const GOES_INTO: Readonly<Record<string, readonly string[]>> = Object.freeze({
  clay: ['cookpot', 'crockery/clay', 'rooftile'],
  'ore/bog': ['metal/iron', ...TOOLWARE],
  'ore/iron': ['metal/iron', ...TOOLWARE],
  'metal/iron': TOOLWARE,
  'ore/copper': ['metal/copper', 'kettle'],
  'metal/copper': ['kettle'],
  charcoal: ['metal/iron', ...TOOLWARE, 'metal/copper', 'kettle'],
});
// What an hour of its work on a unit of `good` pays household hh at price `pays` a quantum of a sound piece, in rations: over the hours it
// declares, by its own work's grade; of a smith's ware the work's part, the metal's left out; of a good with neither, its price against
// custom's worth, which is set at BUY.perHour rations an hour of its making
function hourPays(st: State, hh: Household, good: string, pays: number) {
  const M = Targets.madeOf(good),
    graded = pays * (M.skilled ? M.skilled(st, hh) : 1);
  if (M.hours) return graded / Math.max(TOLERANCE, M.hours(st, hh) * Goods.goodOf(good).quantum);
  const Q = M.quote?.();
  if (Q) return Math.max(0, graded - Q.metal.n * Q.metal.each) / Q.hours;
  return (BUY.perHour * graded) / Norms.norm('worth', good);
}
// What an hour at the orders household hh has placed and not yet made pays at best, in rations: of all of them, or of those that `goods`
// or what is made of them would meet; 0 with none left to make
function orderHour(st: State, hh: Household, goods?: readonly string[]) {
  const placed = st.plans.households.get(hh.id)?.placed;
  if (!placed) return 0;
  let top = 0;
  for (const good in placed.goods) {
    const n = placed.goods[good];
    if (goods && !goods.some((g) => g === good || GOES_INTO[g]?.includes(good))) continue;
    if (heldOf(st, hh, good) - needOf(st, hh, good) >= n - TOLERANCE) continue;
    top = Math.max(top, hourPays(st, hh, good, (placed.pay[good] / n) * Goods.goodOf(good).quantum));
  }
  return top;
}
VB.reviewStage({
  at: 160,
  owner: 'sim/asks',
  on: ['day', 'week'],
  note: 'asks for goods closed or opened',
  run: (st: State, d) => {
    const plan = d.plan;
    if (plan.holder.type !== 'household') return;
    const hh = st.households[plan.holder.id];
    if (!hh || hh.dissolved) return;
    review(st, hh, !!d.due?.week);
    read(st, plan, hh, d.c);
    fetchOrders(st, hh);
  },
});
// The open asks of a good, live ones (for the page and the measures); allocates.
const openOf = (st: State, good: string) => ((st.asks && st.asks.open[good]) || []).filter((a) => !stale(st, a, good));
// The orders of household hh that no maker has taken on: [good, units]
const unmade = (st: State, hh: Household): [string, number][] =>
  Object.keys(st.asks?.open ?? {}).flatMap((good) =>
    listOf(st, good)
      .filter((a) => a.household === hh.id && a.maker === null)
      .map((a): [string, number] => [good, a.n]),
  );
export {
  madeBy,
  withdraw,
  unmade,
  ASKS,
  fetchOrders,
  handAtDoor,
  payOut,
  fetchGain,
  fetchWalk,
  agreed,
  handed,
  metalFor,
  ordersOf,
  orderHour,
  sooner,
  BARGAIN,
  costOf,
  priceOf,
  buys,
  review,
  read,
  placedOf,
  openOf,
  canMake,
  dealsWith,
  roomOf,
  carried,
};

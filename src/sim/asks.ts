// @sys sim/asks [agency]: the asks for goods (VB-699; principle "Place matters"; principle "The future is someone's estimate"; principle "Every act is a
import type { Household, State, HouseholdPlan } from '../types.ts';
import type { Cal } from './rules.ts';
import * as VB from '../vb.ts';
import { YEAR, TRAVEL, SPEED, cal } from './rules.ts';
import * as Goods from './goods.ts';
import * as Targets from './targets.ts';
import { hexSteps } from './hex.ts';
import { district, whenHeld } from './gathering.ts';
import * as Fair from './fair.ts';
import { FAIR } from './fair.ts';
import { on } from './events.ts';
import { settle } from './credit.ts';
import { unplanned } from './records.ts';
import * as Norms from './norms.ts';
import { goodTargets } from './seasonal.ts';
import { larderFood } from './stores.ts';
import * as Stores from './stores.ts';
import { needValue } from './deal.ts';
import { landRate } from './crops.ts';
import { hoursBetween } from './villagehours.ts';
import { setAside, fetcherOf } from './gifts.ts';
import { BUY } from './woodsale.ts';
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
//   the start)}]}: the open asks indexed by good, at most ASKS.cap a household, none older than a year once its asker or a reader has looked;
//   tally ({[good]: {asked, met, lapsed}}: counts since the start)}. Written only here; plain data, saved.
// @state plan.placed (a household's standing plan): absent until its head first reads the asks, else {year (the year it read them), goods
//   ({[good]: n}: what the head reckons it can place beyond its need, read by sim/seasonal's goodTargets), heard (orders made of it)}.

/** An ask open for a good (sim/asks, @state st.asks.open): the household asking, its lack in units, the hour made, the basis it is met
 *  on, the maker it is ordered from and the season it last looked for one. */
export interface AskOpen {
  household: number;
  n: number;
  made: number;
  basis: string;
  maker: number | null;
  sought: number;
}

// @tunable ASKS (VB-699; the agent's starting values): cap, the open asks a household holds at once (one a good it cannot make: there are
//   seven such goods today: tar, dried fish, salt, iron, cooking pots, clay crockery and wool); season, the season from whose first
//   review the head reads the asks (autumn: after the harvest, before the gathering its dealer carries the goods to).
const ASKS = Object.freeze({ cap: 7, season: 2 });
const TOLERANCE = 1e-9;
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
  Targets.MADE.get(good).held(st, hh) + Fair.carriedBy(st, hh, good);
const needOf = (st: State, hh: Household, good: string) => Targets.need(st, hh, good);
const canMake = (st: State, hh: Household, good: string) =>
  Targets.MADE.get(good).most(st, hh, farmOf(st, hh), Targets.hands(st, hh) * Targets.TARGET.spareHours) > 0;
// The ask at index i of a good's list closes: met or lapsed.
function close(st: State, good: string, i: number, how: 'met' | 'lapsed') {
  listOf(st, good).splice(i, 1);
  tally(st, good)[how]++;
}
// An ask still open: its household live, not a year old
const stale = (st: State, a: AskOpen) => !live(st, a.household) || a.made + YEAR <= st.t;
// At household hh's review: its asks that are met (it holds its need) or a year old close; then it asks for each traded good it needs,
// lacks and cannot make, one ask a good, up to ASKS.cap. A few reads a made good.
function review(st: State, hh: Household) {
  // first its open asks, closed or counted, so that the cap counts all it holds whatever the goods' order
  let mine = 0;
  const asked = new Set<string>();
  for (const good of Targets.MADE.keys()) {
    if (!traded(good)) continue;
    const L = st.asks && st.asks.open[good];
    if (L)
      for (let i = L.length - 1; i >= 0; i--) {
        const a = L[i];
        if (a.household !== hh.id) continue;
        const lack = needOf(st, hh, good) - heldOf(st, hh, good);
        if (lack <= TOLERANCE) close(st, good, i, 'met');
        else if (a.made + YEAR <= st.t) close(st, good, i, 'lapsed');
        else {
          a.n = lack; // what it lacks now: a second pot broken since is ordered with the first
          if (a.sought !== seasonNo(st) && !serves(st, a.maker, good) && !brings(st, a.maker, hh.id))
            order(st, hh, good, a);
          asked.add(good);
          mine++;
        }
      }
  }
  for (const good of Targets.MADE.keys()) {
    if (!traded(good) || asked.has(good) || mine >= ASKS.cap) continue;
    const need = needOf(st, hh, good);
    if (!Number.isFinite(need) || need <= 0) continue;
    const lack = need - heldOf(st, hh, good);
    if (lack <= TOLERANCE || canMake(st, hh, good)) continue;
    const a: AskOpen = { household: hh.id, n: lack, made: st.t, basis: basisOf(st, hh), maker: null, sought: -1 };
    order(st, hh, good, a);
    listOf(st, good).push(a);
    tally(st, good).asked++;
    mine++;
  }
}
// The basis an ask is met on: a swap where the household has something to carry to the fair, else a gift.
function basisOf(st: State, hh: Household) {
  if ((hh.grain || 0) > 0 || (hh.goods.tar || 0) > 0 || (hh.goods.hide || 0) > 0) return 'swap';
  if (larderFood(hh) > TOLERANCE) return 'swap';
  return 'gift';
}
// The villages household hh deals with: its own and those its village gathers with (the district of the gathering it went to or goes to),
// where a made good changes hands. An array of village ids.
function dealsWith(st: State, hh: Household) {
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
    per = FAIR.weight[G.lump];
  return per ? Math.floor((TRAVEL.load - FAIR.room + TOLERANCE) / per) * G.quantum : 0;
}
// Whether maker `id` is on its way to household `to`, or has a round planned that sees it (sim/selling): it waits for the maker then, and
// neither fetches its order nor orders elsewhere
const brings = (st: State, id: number | null, to: number) =>
  (st.sales !== undefined && st.sales.some((x) => x.household === id && x.stops.some((s) => s.household === to))) ||
  st.away.some((j) => !!j.sell && j.sell.seller === id && j.sell.stops.some((s) => s.household === to));
// The season now, counted from the start (an ask with no maker looks again once a season)
const seasonNo = (st: State) => Math.floor(st.t / (YEAR / 4));
// Whether household id can still serve an order of a good
const serves = (st: State, id: number | null, good: string) =>
  id !== null && live(st, id) && canMake(st, st.households[id], good);
// What household hh can make to order of a good in a year: what its spare hands make beyond its need, within a back load of its dealer's
const roomOf = (st: State, hh: Household, good: string) =>
  Math.min(
    Targets.MADE.get(good).most(st, hh, farmOf(st, hh), Targets.hands(st, hh) * Targets.TARGET.spareHours),
    carried(good),
  );
VB.counter(
  'makersWeighed',
  'Households weighed as the maker of an ask, when it opens and once a season while it has none (sim/asks)',
);
// Ask a of household hh for a good is ordered from the maker that serves it best among the households it deals with (dealsWith) that can
// make the good and have room for the order: the one whose work is worth most (the made good's `skilled`; 1 for a good of no grade), the
// nearest of equals, then the first. The walk weighs only between equals: the good is fetched where all gather. None with room: null.
function order(st: State, hh: Household, good: string, a: AskOpen) {
  const M = Targets.MADE.get(good),
    f = farmOf(st, hh),
    booked = new Map<number, number>();
  a.maker = null;
  a.sought = seasonNo(st);
  if (!f) return;
  for (const x of listOf(st, good))
    if (x !== a && x.maker !== null) booked.set(x.maker, (booked.get(x.maker) || 0) + x.n);
  let top = 0,
    near = Infinity;
  for (const v of dealsWith(st, hh))
    for (const fid of st.villages[v].farmsteads) {
      const g = st.farmsteads[fid],
        o = g && g.household !== null ? st.households[g.household] : null;
      if (!o || o === hh || o.dissolved) continue;
      VB.count.makersWeighed++;
      const room = roomOf(st, o, good);
      if (room <= 0 || (booked.get(o.id) || 0) + a.n > room + TOLERANCE) continue;
      const w = M.skilled ? M.skilled(st, o) : 1,
        d = hexSteps(st.w, f.house, g.house);
      if (w < top || (w === top && d >= near)) continue;
      top = w;
      near = d;
      a.maker = o.id;
    }
}
VB.counter('asksRead', 'Open asks for a good passed by a head reading them, once a year a head (sim/asks, VB-699)');
// The head of household hh reads the orders made of it for each good it can make, once a year from its first review of autumn (stale asks
// close as lapsed as it passes them), within its room (roomOf). Each ask passed is VB.count.asksRead. Its targets are made again with what
// it reckons.
function read(st: State, plan: HouseholdPlan, hh: Household, c: Cal) {
  if (c.season < ASKS.season || (plan.placed && plan.placed.year === c.year)) return;
  place(st, plan, hh, c.year);
}
// The orders made of household hh as they stand, placed in its plan for `year`: at its yearly reading, and again when one is fetched
function place(st: State, plan: HouseholdPlan, hh: Household, year: number) {
  const goods: Record<string, number> = {};
  let heard = 0;
  for (const good of Targets.MADE.keys()) {
    if (!traded(good) || !st.asks || !st.asks.open[good] || !canMake(st, hh, good)) continue;
    const L = st.asks.open[good];
    let want = 0;
    for (let i = L.length - 1; i >= 0; i--) {
      VB.count.asksRead++;
      const a = L[i];
      if (stale(st, a)) {
        close(st, good, i, 'lapsed');
        continue;
      }
      if (a.maker !== hh.id) continue;
      // in whole quanta, as it is handed over (21 Dec 2026: a third of a bloom ordered was placed as a third, and no whole bloom made)
      const n = a.n - onTheWay(st, hh, good, a.household);
      want += Math.ceil(n / Goods.goodOf(good).quantum - TOLERANCE) * Goods.goodOf(good).quantum;
      heard++;
    }
    if (want <= TOLERANCE) continue;
    let n = Math.min(want, roomOf(st, hh, good));
    n = Targets.MADE.get(good).whole ? Math.floor(n + TOLERANCE) : Math.round(n * 10) / 10;
    if (n > 0) goods[good] = n;
  }
  plan.placed = { year, goods, heard };
  goodTargets(st, plan, hh);
}
VB.counter('ordersHanded', 'Orders handed over by a maker to its asker at the gathering (sim/asks)');
// The orders are handed over at the gathering (Kim, 21 Dec: crafted goods change hands there, so the buyer's walk is shared): each hour of
// the fair, a maker's dealer gives the asker's household, if a member of it stands there, what it ordered, in whole quanta, as far as the
// load goes. It is paid as at the door (sim/credit settle): the buyer's grain above its floor at customary worth,
// times what the piece's grade is worth (the made good's `gradeWorth`), the rest on credit or
// goodwill. A household whose holder is played deals for itself (the swap's dialog).
function handOver(st: State, d: { dealers: number[] }) {
  if (!st.asks) return;
  const by = new Map<number, number>();
  for (const id of d.dealers) by.set(Fair.loadOf(st, id).household, id);
  const at = st.agents[d.dealers[0]].occasion;
  for (const good of Object.keys(st.asks.open)) {
    const q = Goods.goodOf(good).quantum,
      L = listOf(st, good);
    for (let i = L.length - 1; i >= 0; i--) {
      const a = L[i],
        dealer = a.maker === null ? undefined : by.get(a.maker);
      if (dealer === undefined || stale(st, a)) continue;
      const whole = Math.floor(Fair.held(Fair.loadOf(st, dealer), good) / q + TOLERANCE) * q,
        n = Math.min(whole, Math.ceil(a.n / q - TOLERANCE) * q);
      if (n <= 0) continue;
      const hh = st.households[a.household],
        from = st.households[a.maker!];
      if (from.dissolved || hh.farmstead === null || from.farmstead === null) continue;
      if (hh.holder === null || from.holder === null || unplanned(st, hh.holder) || unplanned(st, from.holder))
        continue;
      const taker = hh.members.find((id) => st.pawns[id].alive && st.agents[id] && st.agents[id].occasion === at);
      if (taker === undefined) continue;
      const M = Targets.MADE.get(good);
      let got = 0,
        due = 0;
      for (const x of Fair.handTo(st, dealer, taker, good, n)) {
        got += x.n;
        due +=
          (x.n / q) * Norms.norm('worth', good) * (M.gradeWorth && x.grade !== undefined ? M.gradeWorth(x.grade) : 1);
      }
      settle(st, from, hh, due);
      VB.count.ordersHanded++;
      if (got >= a.n - TOLERANCE) close(st, good, i, 'met');
      else a.n -= got;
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
      Math.floor((Targets.MADE.get(good).held(st, m) - needOf(st, m, good)) / q + TOLERANCE),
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
// The walk from household hh's house to household m's and back, in hours: over land between their villages, at least the crow's between
// the houses (Infinity by no land route)
function fetchWalk(st: State, hh: Household, m: Household) {
  const f = farmOf(st, hh)!,
    g = farmOf(st, m)!;
  return 2 * Math.max(hoursBetween(st, f.village, g.village, 'land'), hexSteps(st.w, f.house, g.house) / SPEED);
}
// What household hh gains by fetching its orders ready at maker m now, in rations: what they save it (its need's worth, a year's) over the
// part of a year the gathering is off, less the hours of the walk at what an hour of land work brings. The price is paid either way.
function fetchGain(st: State, hh: Household, m: Household, lots: [string, AskOpen, number][]) {
  let worth = 0;
  for (const [good, , n] of lots) worth += needValue(st, hh, good, n);
  return worth * Math.min(1, untilGathering(st, farmOf(st, hh)!.village) / YEAR) - fetchWalk(st, hh, m) * landRate();
}
// At household hh's review: the maker whose ready orders are most worth the walk now, if any is, is fetched from by a member of hh
// (sim/gifts setAside), all it has ready for hh in one trip, paid as at the gathering. The goods of the door (sim/woodsale BUY.goods) are
// fetched there, from whoever spares them. A household whose holder is played, on either side, deals for itself.
function fetchOrders(st: State, hh: Household) {
  if (!st.asks || hh.farmstead === null || hh.holder === null || unplanned(st, hh.holder)) return;
  const by = new Map<number, [string, AskOpen, number][]>();
  for (const good of Object.keys(st.asks.open)) {
    if (BUY.goods.includes(good)) continue;
    for (const a of listOf(st, good)) {
      if (a.household !== hh.id || a.maker === null || stale(st, a) || !live(st, a.maker)) continue;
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
    const gain = fetchGain(st, hh, st.households[id], lots);
    if (gain > top) {
      top = gain;
      best = st.households[id];
    }
  }
  if (!best || fetcherOf(st, hh) < 0) return;
  let due = 0;
  for (const [good, ask, n] of by.get(best.id)!) {
    due += handAtDoor(st, best, hh, good, n);
    handed(st, good, ask, n);
    VB.count.ordersFetched++;
  }
  VB.count.orderWalk += fetchWalk(st, hh, best);
  settle(st, best, hh, due);
  readAgain(st, best);
}
// n units of an ask handed over: it is met, or lacks that much less
function handed(st: State, good: string, ask: AskOpen, n: number) {
  const L = listOf(st, good),
    i = L.indexOf(ask),
    a = L[i];
  if (n >= a.n - TOLERANCE) close(st, good, i, 'met');
  else a.n -= n;
}
// The orders of a maker that has read them this year, read again: what was handed over is made no second time
function readAgain(st: State, m: Household) {
  const plan = st.plans.households.get(m.id);
  if (plan && plan.placed) place(st, plan, m, plan.placed.year);
}
// The orders made of household m, open now: [{good, ask}], for its round (sim/selling) and the page
function ordersOf(st: State, m: Household) {
  const out: { good: string; ask: AskOpen }[] = [];
  if (st.asks)
    for (const good of Object.keys(st.asks.open))
      for (const ask of st.asks.open[good]) if (ask.maker === m.id && !stale(st, ask)) out.push({ good, ask });
  return out;
}
// n units of a good set aside at maker m's house for household hh, the best pieces first, each grade by itself; what they cost, by grade
function handAtDoor(st: State, m: Household, hh: Household, good: string, n: number) {
  const M = Targets.MADE.get(good),
    price = Norms.norm('worth', good) / Goods.goodOf(good).quantum;
  if (!M.gradeWorth) {
    setAside(st, m, hh, n, 'sale', good);
    return n * price;
  }
  let due = 0;
  for (let left = n; left > TOLERANCE; left--) {
    const grade = Stores.bestGrade(m, good);
    setAside(st, m, hh, 1, 'sale', good, grade);
    due += price * M.gradeWorth(grade);
  }
  return due;
}
// The units ordered of a household, by good, as its dealer packs (sim/fair loadUp: they go in first)
on('fairPacks', 'sim/asks', (st, d) => {
  if (!st.asks) return;
  const local = d.due;
  for (const good of Object.keys(st.asks.open))
    for (const a of st.asks.open[good]) if (a.maker === d.household) local.set(good, (local.get(good) || 0) + a.n);
});
// What household hh's head reckons it can place of a good beyond its need (0 for none): the panel's line
const placedOf = (plan: HouseholdPlan, good: string) => (plan && plan.placed && plan.placed.goods[good]) || 0;
VB.reviewStage({
  at: 160,
  owner: 'sim/asks',
  note: 'asks for goods closed or opened',
  run: (st: State, d) => {
    const plan = d.plan;
    if (plan.holder.type !== 'household') return;
    const hh = st.households[plan.holder.id];
    if (!hh || hh.dissolved) return;
    review(st, hh);
    read(st, plan, hh, d.c);
    fetchOrders(st, hh);
  },
});
// The open asks of a good, live ones (for the page and the measures); allocates.
const openOf = (st: State, good: string) => ((st.asks && st.asks.open[good]) || []).filter((a) => !stale(st, a));
export {
  ASKS,
  fetchOrders,
  fetchGain,
  handed,
  readAgain,
  ordersOf,
  untilGathering,
  review,
  read,
  placedOf,
  openOf,
  dealsWith,
  roomOf,
  carried,
};

// @sys sim/ways [agency]: the needs graph (Kim, 17 Dec 2026: design 07, The needs graph): goods its nodes and the kinds its edges, read
// from each kind's own record (`at`, `needs`, `gives` and their amounts `per`), and the mix of ways by which a head would meet a need's
// shortfall, stock first and cheapest first; an automatic head plans its household's warmth by it at each review (plan, below).
import type { Household, State, Farmstead } from '../types.ts';
import type { Amount } from './kinds.ts';
import { KINDS } from './kinds.ts';
import { FILLS } from './ends.ts';
import { PEAT, SPEED } from './rules.ts';
import { stepsApart } from './farmways.ts';
import { hexSteps } from './hex.ts';
import { nearestWood } from './woodpick.ts';
import { fuelFree } from './stores.ts';
import { timberFree, cutDue, goalNow, FELL_MAX } from './wood.ts';
import { cutOwed, felling } from './cutting.ts';
import * as Steps from './steps.ts';
import { targetOf, householdTasks, byHead } from './steps.ts';
import { nearestDig, goodOf, DIGGING_MAX } from './dig.ts';
import { payable } from './credit.ts';
import { BUY, seek, unitPrice, order, onOrder } from './woodsale.ts';
import * as VB from '../vb.ts';
import { landRate } from './hands.ts';

// @tunable WAYS (Proposed, 17 Dec 2026): `depth`, the steps of ways below a need the price reads (a guard against loops: timber sold to
//   buy peat to ...); `tasks`, the most tasks one mix lays out (a review's bound); `hours`, the most hours of trips a felling the head
//   plans holds (half a working day, walks included): a longer one would take every hour of a hand's day from the daily chores (the
//   water, and the meal after it); the rest at its next review.
const WAYS = Object.freeze({ depth: 4, tasks: 40, hours: 4 });
// A way to a good: kind k gives n of it a task, using `uses` (a good and how much a task); `at` its place.
export type Way = { kind: string; good: string; n: number; uses: { good: string; n: number }[]; at: string };
// A task of a mix: kind k making n of good, its hours (walk and work) and pay (in hours), what it took from stock, the way each of its
// other inputs comes by (timber: 'wood', felled), and a purchase's seller.
export type MixTask = {
  kind: string;
  good: string;
  n: number;
  hours: number;
  pay: number;
  fromStock: Record<string, number>;
  via: Record<string, string>;
  from?: number;
};
export type Mix = {
  need: string;
  goal: number;
  have: number;
  short: number;
  tasks: MixTask[];
  hours: number;
  left: number;
};

const amount = (st: State, a: Amount | undefined) => (a === undefined ? 0 : typeof a === 'function' ? a(st) : a);
// The ways to good g: every kind whose record gives an amount of it (`per.gives`), in the kinds' order.
function waysTo(st: State, g: string): Way[] {
  const out: Way[] = [];
  for (const k in KINDS) {
    const K = KINDS[k], // no list of the kinds made: asked hundreds of times a mix
      n = amount(st, K.per?.gives?.[g]);
    if (!(n > 0)) continue;
    const uses = Object.entries(K.per?.needs ?? {}).map(([u, a]) => ({ good: u, n: amount(st, a) }));
    out.push({ kind: k, good: g, n, uses, at: K.at[0] });
  }
  return out;
}
// The goods that fill need `need` when used up (sim/ends FILLS), and how much of the need a unit fills: the dynamic part (Kim, 17 Dec:
// firewood to warmth is reckoned, not a table): peat burns as PEAT.worth of firewood (sim/hunger warmHouse).
function servesOf(need: string): { good: string; per: number }[] {
  return Object.keys(FILLS)
    .filter((g) => FILLS[g].includes(need))
    .map((g) => ({ good: g, per: need === 'warmth' && g === 'peat' ? PEAT.worth : 1 }));
}
// A household's store of a thing of the graph: firewood is the store's wood.
const storeName = (g: string) => (g === 'firewood' ? 'wood' : g);

// ---- the places: the walk there and back to the nearest place of a way, in hours, and how many tasks it has room for (Infinity:
// unbounded); Infinity hours: none in reach. Read once a mix. ----
const PEAT_PLANNED = false; // (Kim's call: peat's season into the graph is the next step)
type Place = { hours: number; room: number; pay: number; tile?: number; from?: number };
function placeOf(st: State, hh: Household, f: Farmstead, way: Way): Place {
  const none = { hours: Infinity, room: 0, pay: 0 };
  // a trade way (the kind bought): its price paid in the hours of the
  // household's own land work it stands for (sim/hands landRate: design 09, Buying food against working the land)
  if (way.kind === 'buy') {
    // the seller sim/woodsale seeks (the nearest in reach that takes the order and whose load, its walk to it included, costs less
    // than the household's own): one choice of seller for every buyer
    const good = storeName(way.good);
    // one order at a time, of up to BUY.most: none while one is out (its units count as coming)
    // and as many loads as it can pay for in grain at the door (sim/credit payable: a sale is paid as it is fetched)
    const price = unitPrice(st, good) * way.n,
      room =
        onOrder(st, hh, good) > 0 ? 0 : Math.min(Math.floor(BUY.most / way.n), Math.floor(payable(st, hh) / price));
    if (room < 1) return none; // no seller is sought for what it cannot order
    const o = seek(st, hh, f, good);
    if (!o || o.farmstead === null) return none;
    const d = stepsApart(st, f, st.farmsteads[o.farmstead]);
    return { hours: (2 * d) / SPEED, room, pay: price / landRate(), from: o.id };
  }
  if (way.at === 'farm' || way.at === 'house') return { hours: 0, room: Infinity, pay: 0 };
  if (way.at === 'woods') {
    const w = nearestWood(st, st.villages[f.village], f.house); // the nearest it can walk to, as the head picks it (plan, below)
    return w ? { hours: (2 * w.steps) / SPEED, room: Infinity, pay: 0 } : none;
  }
  // peat: not yet planned by the head (its season, cut in summer and dried a season, is the rule's, sim/dig wants): no place for now
  if (way.at === 'bog' && way.good === 'peat' && PEAT_PLANNED) {
    const n = nearestDig(st, hh, f, 'peat');
    return n ? { hours: (2 * n.steps) / SPEED, room: Math.floor(n.loads), pay: 0, tile: n.tile } : none;
  }
  return none;
}

// The cost a mix reads: the place of each way (read once a mix), a good's price (the cheapest way to one more unit of it, its inputs at
// their own price, to WAYS.depth) with the way it comes by, and the next task of a way, its inputs taken from the household's free stock
// first; a task laid out spends its place's room.
function costs(st: State, hh: Household, f: Farmstead, stock: Record<string, number>) {
  // (a way is known by its kind and good: waysTo makes its records afresh each call)
  const id = (way: Way) => `${way.kind}:${way.good}`,
    places = new Map<string, Place>(),
    used = new Map<string, number>(),
    memo = new Map<string, number>(),
    via = new Map<string, Way>();
  const place = (way: Way) => places.get(id(way)) ?? places.set(id(way), placeOf(st, hh, f, way)).get(id(way))!;
  const open = (way: Way) => place(way).hours < Infinity && (used.get(id(way)) ?? 0) < place(way).room;
  const price = (g: string, depth: number): number => {
    if (depth > WAYS.depth) return Infinity;
    const key = `${g}:${depth}`;
    if (memo.has(key)) return memo.get(key)!;
    memo.set(key, Infinity); // a loop reads none
    let best = Infinity;
    for (const way of waysTo(st, g)) {
      if (!open(way)) continue;
      const p = place(way);
      let c = p.hours + KINDS[way.kind].hours + p.pay;
      for (const u of way.uses) c += u.n * price(u.good, depth + 1);
      if (c / way.n < best) {
        best = c / way.n;
        if (depth === 1) via.set(g, way);
      }
    }
    memo.set(key, best);
    return best;
  };
  const next = (way: Way) => {
    if (!open(way)) return null;
    const p = place(way);
    let c = p.hours + KINDS[way.kind].hours + p.pay;
    const take: Record<string, number> = {},
      by: Record<string, string> = {};
    for (const u of way.uses) {
      const s = Math.min(stock[u.good] ?? 0, u.n);
      if (s > 0) take[u.good] = s;
      if (u.n - s > 1e-9) {
        c += (u.n - s) * price(u.good, 1);
        const v = via.get(u.good);
        if (v) by[u.good] = v.kind;
      }
    }
    return c < Infinity ? { c, take, pay: p.pay, via: by, from: p.from } : null;
  };
  const take = (way: Way, from: Record<string, number>, by: Record<string, string>) => {
    for (const [g, n] of Object.entries(from)) stock[g] -= n;
    used.set(id(way), (used.get(id(way)) ?? 0) + 1);
    for (const g of Object.keys(by)) {
      const v = via.get(g);
      if (v) used.set(id(v), (used.get(id(v)) ?? 0) + 1);
    }
    memo.clear(); // a place's room spent changes the prices
    via.clear();
  };
  return { next, take };
}
type Best = {
  way: Way;
  by: number;
  per: number;
  c: number;
  pay: number;
  take: Record<string, number>;
  via: Record<string, string>;
  from?: number;
};
// The mix of tasks by which household hh's head would meet need `need` this season (the pilot: warmth, the season's goal of its wood
// target, as today's rules read it), less what its plan already has `coming`: what it holds and has free counts first; then, a task at
// a time, the way whose next task costs least per unit of the need (costs); ways mix as stock and places run out. Null with no farm or
// no target.
function mix(st: State, hh: Household, need = 'warmth', coming = 0): Mix | null {
  if (need !== 'warmth' || hh.farmstead === null || hh.dissolved) return null;
  const f = st.farmsteads[hh.farmstead],
    T = targetOf(st.plans.households.get(hh.id), 'wood');
  if (!T) return null;
  const goal = goalNow(st, hh), // the season's goal with the firewood promised buyers (sim/woodsale plan.sold)
    have = fuelFree(st, hh);
  const out: Mix = { need, goal, have, short: Math.max(0, goal - have - coming), tasks: [], hours: 0, left: 0 };
  const C = costs(st, hh, f, { timber: timberFree(st, hh) }),
    serves = servesOf(need);
  let short = out.short;
  while (short > 1e-9 && out.tasks.length < WAYS.tasks) {
    let best: Best | null = null;
    for (const s of serves)
      for (const way of waysTo(st, s.good)) {
        const t = C.next(way);
        const per = t ? t.c / (way.n * s.per) : Infinity;
        if (t && (!best || per < best.per)) best = { way, by: s.per, per, ...t };
      }
    if (!best) break;
    const { way } = best;
    C.take(way, best.take, best.via);
    out.tasks.push({
      kind: way.kind,
      good: way.good,
      n: way.n,
      hours: best.c - best.pay,
      pay: best.pay,
      fromStock: best.take,
      via: best.via,
      ...(best.from !== undefined ? { from: best.from } : {}),
    });
    out.hours += best.c - best.pay;
    short -= way.n * best.by;
  }
  out.left = Math.max(0, short);
  return out;
}

// ---- the head plans its household's warmth (Kim, 17 Dec 2026: the head orchestrates its own plan from its own valuation): at each
// review, an automatic head (sim/steps byHead) lays the mix for the fuel its plan does not yet bring as tasks of the household's plan,
// the same tasks a player adds by hand: a felling of so many trips at the tile of the wood it picks, a cutting at the house, a digging
// of peat of so many trips, an order of firewood from a neighbour. Their work is posted from the tasks (sim/wood, sim/dig, sim/woodsale);
// a cutting has an amount, as the player's has, and holds back that timber from buildings and sales (Kim, 30 Dec 2026: "make the
// reservation work for npc as well"; sim/cutting). ----
// The fuel household hh's plan already brings, in units of firewood: its fellings' trips left (a tree's load each, cut once home), its
// peat diggings' trips left (at PEAT.worth), and the firewood it ordered.
function coming(st: State, hh: Household) {
  const P = st.ECON.woodPerTrip,
    hp = householdTasks(st, hh.id, false);
  let n = 0;
  for (const t of hp ? hp.tasks : []) {
    const left = Math.max(0, (t.n ?? 1) - (t.got ?? 0));
    if (t.key === undefined && t.kind === 'wood') n += left * P;
    else if (t.kind === 'digging' && goodOf(st.w, t.site) === 'peat') n += left * P * PEAT.worth;
  }
  return n + onOrder(st, hh, 'wood');
}
// The cutting at the house laid for `cuts` more firewood than the plan brought before, or the one laid before raised to it: what its fellings
// were bringing with it, and no more than is home to cut or will be felled, so that it holds back no timber it was not planned on. It
// cuts what else is to spare too (`all`): with its amount alone timber lay uncut in cold houses until the head's next planning day.
function planCut(st: State, hh: Household, house: number, cuts: number, before: number) {
  const n = Math.floor(Math.min(cuts + before, timberFree(st, hh) + felling(st, hh.id)) + 1e-6);
  if (n < 1) return;
  const due = cutDue(st, hh, n);
  const i = (householdTasks(st, hh.id, false)?.tasks ?? []).findIndex(
    (t) => t.key === undefined && t.kind === 'firewood' && t.site === house,
  );
  if (i < 0) Steps.headTask(st, hh.id, { kind: 'firewood', site: house, n, got: 0, all: true, due }, WAYS_BY);
  else if (n > cutOwed(st, hh)) Steps.countTask(st, { type: 'household', id: hh.id }, i, n, due);
}
const WAYS_BY = 'ways'; // the why of the head's tasks planned here (sim/steps headTask)
// The tasks of the mix written into the plan: the trips of each kind summed, a task each where the plan holds none of its kind. A head that
// holds the plan it has (sim/surprise) lets it be while a felling and a cutting laid before are still under way.
function plan(st: State, hid: number, held: boolean) {
  const hh = st.households[hid];
  if (!byHead(st, hid) || hh.farmstead === null || hh.dissolved) return;
  const f = st.farmsteads[hh.farmstead],
    hp = householdTasks(st, hid, false),
    has = (k: string, tile?: number) =>
      !!hp && hp.tasks.some((t) => t.key === undefined && t.kind === k && (tile === undefined || t.site === tile));
  if (held && has('wood') && has('firewood', f.house)) return;
  const m = mix(st, hh, 'warmth', coming(st, hh));
  if (!m || !m.tasks.length) return;
  const before = felling(st, hid);
  let trips = 0,
    peat = 0,
    cuts = 0,
    buy: { from: number; n: number } | null = null;
  for (const t of m.tasks) {
    if (t.kind === 'firewood') cuts += t.n;
    if (t.via.timber === 'wood') trips++;
    if (t.kind === 'dig') peat++;
    if (t.kind === 'buy' && t.from !== undefined) buy = { from: t.from, n: (buy ? buy.n : 0) + t.n };
  }
  if (trips && !has('wood')) {
    // at the nearest wood by the walk (a review draws nothing, sim/rng), of as many trips as fit WAYS.hours (the rest at its next review)
    const w = nearestWood(st, st.villages[f.village], f.house);
    if (w) {
      const per = (2 * w.steps) / SPEED + KINDS.wood.hours,
        n = Math.min(trips, FELL_MAX, Math.max(1, Math.floor(WAYS.hours / per)));
      Steps.headTask(st, hid, { kind: 'wood', site: w.tile, n, got: 0 }, WAYS_BY);
    }
  }
  if (cuts) planCut(st, hh, f.house, cuts, before);
  const bog = peat ? nearestDig(st, hh, f, 'peat') : null;
  if (bog && !has('digging', bog.tile))
    Steps.headTask(st, hid, { kind: 'digging', site: bog.tile, n: Math.min(peat, DIGGING_MAX), got: 0 }, WAYS_BY);
  if (buy && !onOrder(st, hh, 'wood')) order(st, hh, st.households[buy.from], 'wood', buy.n);
}
VB.reviewStage({
  at: 7,
  owner: 'sim/ways',
  on: ['day', 'store', 'rethink'],
  note: "the head's warmth: the fuel its plan does not yet bring, planned as tasks by the needs graph (fell, cut, dig peat, buy)",
  run: (st: State, d) => {
    if (d.plan && d.plan.holder && d.plan.holder.type === 'household') plan(st, d.plan.holder.id, !d.due?.rethink);
  },
});
export { WAYS, waysTo, servesOf, mix, coming };

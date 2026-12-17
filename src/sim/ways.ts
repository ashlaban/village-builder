// @sys sim/ways [agency]: the needs graph (Kim, 17 Dec 2026: design 07, The needs graph): goods its nodes and the kinds its edges, read
// from each kind's own record (`at`, `needs`, `gives` and their amounts `per`), and the mix of ways by which a head would meet a need's
// shortfall, stock first and cheapest first. Read only: the pilot reads warmth beside what today's rules post (tools/ways.js); nothing
// in the simulation reads it yet.
import type { Household, State, Farmstead } from '../types.ts';
import type { Amount } from './kinds.ts';
import { KINDS } from './kinds.ts';
import { FILLS } from './ends.ts';
import { PEAT, SPEED, cal } from './rules.ts';
import { hexSteps } from './hex.ts';
import { fuelFree } from './stores.ts';
import { timberFree } from './wood.ts';
import { targetOf } from './steps.ts';
import { nearestDig } from './dig.ts';
import { BUY, takes, unitPrice } from './woodsale.ts';
import { landRate } from './hands.ts';

// @tunable WAYS (Proposed, 17 Dec 2026): `depth`, the steps of ways below a need the price reads (a guard against loops: timber sold to
//   buy peat to ...); `tasks`, the most tasks one mix lays out (a review's bound).
const WAYS = Object.freeze({ depth: 4, tasks: 40 });
// A way to a good: kind k gives n of it a task, using `uses` (a good and how much a task); `at` its place.
export type Way = { kind: string; good: string; n: number; uses: { good: string; n: number }[]; at: string };
// A task of a mix: kind k making n of good, its hours (walk and work) and pay (in hours), what it took from stock.
export type MixTask = {
  kind: string;
  good: string;
  n: number;
  hours: number;
  pay: number;
  fromStock: Record<string, number>;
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
  for (const [k, K] of Object.entries(KINDS)) {
    const n = amount(st, K.per?.gives?.[g]);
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
type Place = { hours: number; room: number; pay: number };
function placeOf(st: State, hh: Household, f: Farmstead, way: Way): Place {
  const none = { hours: Infinity, room: 0, pay: 0 };
  // a trade way (the kind bought): the nearest household in reach that takes an order of it; its price paid in the hours of the
  // household's own land work it stands for (sim/hands landRate: design 09, Buying food against working the land)
  if (way.kind === 'buy') {
    const good = storeName(way.good);
    let best = Infinity;
    for (const id of st.liveHouseholds ?? []) {
      const o = st.households[id];
      if (id === hh.id || o.farmstead === null) continue;
      const d = hexSteps(st.w, f.house, st.farmsteads[o.farmstead].house);
      if (d <= BUY.reach && d < best && takes(st, o, good)) best = d;
    }
    if (best === Infinity) return none;
    return { hours: (2 * best) / SPEED, room: 1, pay: (unitPrice(st, good) * way.n) / landRate() };
  }
  if (way.at === 'farm' || way.at === 'house') return { hours: 0, room: Infinity, pay: 0 };
  if (way.at === 'woods') {
    const wood = st.villages[f.village].wood;
    if (!wood.length) return none;
    let d = Infinity;
    for (const t of wood) d = Math.min(d, hexSteps(st.w, f.house, t));
    return { hours: (2 * d) / SPEED, room: wood.length, pay: 0 };
  }
  if (way.at === 'bog' && way.good === 'peat') {
    const n = nearestDig(st, hh, f, 'peat');
    return n ? { hours: (2 * n.steps) / SPEED, room: n.loads, pay: 0 } : none;
  }
  return none;
}

// The cost a mix reads: the place of each way (read once a mix), a good's price (the cheapest way to one more unit of it, its inputs at
// their own price, to WAYS.depth), and the next task of a way, its inputs taken from the household's free stock first.
function costs(st: State, hh: Household, f: Farmstead, stock: Record<string, number>) {
  const places = new Map<Way, Place>(),
    used = new Map<Way, number>(),
    memo = new Map<string, number>();
  const place = (way: Way) => places.get(way) ?? places.set(way, placeOf(st, hh, f, way)).get(way)!;
  const price = (g: string, depth: number): number => {
    if (depth > WAYS.depth) return Infinity;
    const key = `${g}:${depth}`;
    if (memo.has(key)) return memo.get(key)!;
    memo.set(key, Infinity); // a loop reads none
    let best = Infinity;
    for (const way of waysTo(st, g)) {
      const p = place(way);
      if (!(p.hours < Infinity)) continue;
      let c = p.hours + KINDS[way.kind].hours + p.pay;
      for (const u of way.uses) c += u.n * price(u.good, depth + 1);
      best = Math.min(best, c / way.n);
    }
    memo.set(key, best);
    return best;
  };
  const next = (way: Way) => {
    const p = place(way);
    if (!(p.hours < Infinity) || (used.get(way) ?? 0) >= p.room) return null;
    let c = p.hours + KINDS[way.kind].hours + p.pay;
    const take: Record<string, number> = {};
    for (const u of way.uses) {
      const s = Math.min(stock[u.good] ?? 0, u.n);
      if (s > 0) take[u.good] = s;
      c += (u.n - s) * price(u.good, 1);
    }
    return c < Infinity ? { c, take, pay: p.pay } : null;
  };
  const take = (way: Way, from: Record<string, number>) => {
    for (const [g, n] of Object.entries(from)) stock[g] -= n;
    used.set(way, (used.get(way) ?? 0) + 1);
  };
  return { next, take };
}
// The mix of tasks by which household hh's head would meet need `need` this season (the pilot: warmth, the season's goal of its wood
// target, as today's rules read it): what it holds and has free counts first; then, a task at a time, the way whose next task costs
// least per unit of the need (costs); ways mix as stock and places run out. Null with no farm or no target.
function mix(st: State, hh: Household, need = 'warmth'): Mix | null {
  if (need !== 'warmth' || hh.farmstead === null || hh.dissolved) return null;
  const f = st.farmsteads[hh.farmstead],
    T = targetOf(st.plans.households.get(hh.id), 'wood');
  if (!T) return null;
  const goal = T.seasons[cal(st.t).season],
    have = fuelFree(st, hh);
  const out: Mix = { need, goal, have, short: Math.max(0, goal - have), tasks: [], hours: 0, left: 0 };
  const C = costs(st, hh, f, { timber: timberFree(st, hh) }),
    serves = servesOf(need);
  let short = out.short;
  while (short > 1e-9 && out.tasks.length < WAYS.tasks) {
    let best: { way: Way; by: number; per: number; c: number; pay: number; take: Record<string, number> } | null = null;
    for (const s of serves)
      for (const way of waysTo(st, s.good)) {
        const t = C.next(way);
        const per = t ? t.c / (way.n * s.per) : Infinity;
        if (t && (!best || per < best.per)) best = { way, by: s.per, per, ...t };
      }
    if (!best) break;
    const { way } = best;
    C.take(way, best.take);
    out.tasks.push({
      kind: way.kind,
      good: way.good,
      n: way.n,
      hours: best.c - best.pay,
      pay: best.pay,
      fromStock: best.take,
    });
    out.hours += best.c - best.pay;
    short -= way.n * best.by;
  }
  out.left = Math.max(0, short);
  return out;
}
export { WAYS, waysTo, servesOf, mix };

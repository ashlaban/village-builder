// @sys sim/smallhex [kernel]: the ways inside the tiles: the search over their small hexes (world/nested), and a walk's line along the way found
import type { World } from '../types.ts';
import * as VB from '../vb.ts';
import { cliffSide } from '../world/cliffs.ts';
import { MID, FINE, cellAt, placeOf } from '../world/nested.ts';
import { seat } from '../world/groups.ts';
import { axialOf } from '../world/grid.ts';
import { otherHalf, isCourt } from '../world/yards.ts';
import type { Level } from '../world/nested.ts';
import { through, stepCost } from './walking.ts';
import { gatePoint } from './entrances.ts';
import { treadCell, layCell, fadeFoot, costsOf, price } from './foot.ts';
import { FOOTWAYS, waysTo, endKept, keepWay } from './footways.ts';
import type { Footways } from './footways.ts';
// ===== A route is found tile by tile (sim/routes); then, in the tiles it takes and the open ones beside them, over their sevens; then over
// the 49 in the sevens it takes and those beside them (Kim, 23 Dec 2026: "the recursive hexagon grid and the recursive search"). That is a
// fifth to near half quicker than searching the 49 at once, for ways at most 1.5% dearer. =====

// What a tile's width of the straight line still to go counts for in the searches: above the cheapest small hex there is (0.36), so a way may
// be a little dearer than the best (0.1% in the runs of 23 Dec 2026), for a fifth fewer hexes looked at.
const PULL = 0.65;
const GATE = 7; // how far from a gate's middle, in map units, a yard is still entered by it
// @reads w.gate: per step of the search over a yard's side; sim/entrances gatePoint gives the place

// ---- the search, a level at a time ----
VB.counter('smallSearch', 'Routes looked for over the small hexes (sim/smallhex)');
VB.counter('smallExpand', 'Hexes of the two small levels taken from the queue (sim/smallhex)');
VB.counter('smallJoined', 'Walks that joined ways already walked to one of their ends (sim/footways)');
VB.counter('smallMissed', 'Routes over the small hexes not found: the walk goes by the tiles (sim/smallhex)');
// The searches' queue: the nodes waiting, by their keys in buckets a share of a step wide, so that taking the least is a look at the
// lowest bucket and no sorting (Kim, 27 Dec 2026: "if the bucket priority queue saves 10% on searches we should build it"; a heap took
// 12 to 15% longer over the same walks, 25 Dec). Within a bucket the last put in is the first out, so a way found may be dearer than the
// best by a bucket's width a step at the most. A bucket is a chain: `head` of each, -1 for an empty one, and `next` from entry to entry.
const BUCKETS = 32; // buckets to a unit of cost: a step over open ground (a seventh of a tile's width at cost 1) spans four or five
const Q = {
  head: new Int32Array(1024).fill(-1),
  next: new Int32Array(1024),
  node: new Int32Array(1024),
  n: 0, // entries given out since it was cleared
  size: 0, // entries waiting
  at: 0, // no bucket below this one holds any
  low: 0, // the buckets used since it was cleared lie from `low` to `top`
  top: -1,
};
function qClear() {
  if (Q.top >= Q.low) Q.head.fill(-1, Q.low, Q.top + 1);
  Q.n = Q.size = Q.at = 0;
  Q.low = Q.head.length;
  Q.top = -1;
}
// room for bucket k, and for one entry more
function qGrow(k: number) {
  if (k >= Q.head.length) {
    const head = new Int32Array(Math.max(k + 1, Q.head.length * 2)).fill(-1);
    head.set(Q.head);
    Q.head = head;
  }
  if (Q.n === Q.node.length) {
    const next = new Int32Array(Q.n * 2),
      node = new Int32Array(Q.n * 2);
    next.set(Q.next);
    node.set(Q.node);
    Q.next = next;
    Q.node = node;
  }
}
function qPush(key: number, e: number) {
  const k = (key * BUCKETS) | 0;
  if (k >= Q.head.length || Q.n === Q.node.length) qGrow(k);
  const i = Q.n++;
  Q.node[i] = e;
  Q.next[i] = Q.head[k];
  Q.head[k] = i;
  if (Q.size++ === 0 || k < Q.at) Q.at = k;
  if (k < Q.low) Q.low = k;
  if (k > Q.top) Q.top = k;
}
// The least key waiting, to a bucket's width (its lower edge); only while some wait.
function qLeast() {
  const { head } = Q;
  let a = Q.at;
  while (head[a] < 0) a++;
  Q.at = a;
  return a / BUCKETS;
}
function qPop() {
  qLeast();
  const i = Q.head[Q.at];
  Q.head[Q.at] = Q.next[i];
  Q.size--;
  return Q.node[i];
}
// The queue as one thing, for the tests.
const Buckets = { clear: qClear, push: qPush, least: qLeast, pop: qPop, size: () => Q.size };
// Scratch, by slot: the tiles a search may use are numbered as it opens them, so it grows with the route and not the map. Of each slot: its
// tile, its middle (in tile widths), the slots beside it (-1 none, or barred), and whether a side is a house's gate. `loaded` and `sound`:
// whether a search has come to it, and whether the kept ways through it still hold (joinWays). `left`, of its 49: what is left from there
// along the kept ways (leftFrom), -1 until worked out.
const S = {
  n: 0,
  room: 0,
  tile: new Int32Array(0),
  x: new Float64Array(0),
  y: new Float64Array(0),
  to: new Int32Array(0),
  gate: new Uint8Array(0),
  open: new Uint8Array(0),
  loaded: new Uint8Array(0),
  sound: new Uint8Array(0),
  g: new Float64Array(0),
  left: new Float64Array(0),
  prev: new Int32Array(0),
  shut: new Uint8Array(0),
};
function grow() {
  const n = Math.max(64, S.room * 2),
    longer = <T extends Float64Array | Int32Array | Uint8Array>(was: T, each: number): T => {
      const a = new (was.constructor as new (n: number) => T)(n * each);
      a.set(was);
      return a;
    };
  S.room = n;
  S.tile = longer(S.tile, 1);
  S.x = longer(S.x, 1);
  S.y = longer(S.y, 1);
  S.to = longer(S.to, 6);
  S.gate = longer(S.gate, 6);
  S.open = longer(S.open, 7);
  S.loaded = longer(S.loaded, 1);
  S.sound = longer(S.sound, 1);
  S.g = longer(S.g, 49);
  S.left = longer(S.left, 49);
  S.prev = longer(S.prev, 49);
  S.shut = longer(S.shut, 49);
}
// The slot of each tile of a world, good where `at` is the search's own number, `run`; `may` likewise: the tiles a walk may use (joinWays).
const SLOTS = new WeakMap<World, { slot: Int32Array; at: Int32Array; may: Int32Array; run: number }>(); // lint-allow: scratch, as sim/routes buffers
function slotsOf(w: World) {
  let s = SLOTS.get(w);
  if (!s) SLOTS.set(w, (s = { slot: new Int32Array(w.N), at: new Int32Array(w.N), may: new Int32Array(w.N), run: 0 }));
  return s;
}
// Tile t's slot in the search now running, given it with its costs.
function slotFor(w: World, t: number) {
  const { at, slot, run } = slotsOf(w);
  if (S.n === S.room) grow();
  const i = S.n++;
  at[t] = run;
  slot[t] = i;
  S.tile[i] = t;
  S.x[i] = w.hx[t] / w.HW;
  S.y[i] = w.hy[t] / w.HW;
  price(w, costsOf(w), t);
  return i;
}
// The tiles a walk along route p may use, for a search now begun: its own, then the open ones beside them; marked in `may`.
function tilesFor(w: World, p: number[]) {
  const s = slotsOf(w),
    { may } = s,
    run = ++s.run,
    out: number[] = [],
    use = (t: number) => {
      may[t] = run;
      out.push(t);
    };
  S.n = 0;
  for (const t of p) if (may[t] !== run) use(t);
  for (const t of p) {
    const c = otherHalf(w, t); // a farm's court belongs to its yard
    if (c >= 0 && may[c] !== run) use(c);
  }
  for (const t of p)
    for (let k = 0; k < 6; k++) {
      const u = w.nb[t * 6 + k];
      if (u >= 0 && may[u] !== run && !w.water[u] && through(w, u)) use(u);
    }
  return out;
}
// The slots beside slot i, by slotAt (which may open them); -1 for a side barred, or onto a tile the walk may not use.
function linkSides(w: World, i: number, slotAt: (w: World, t: number) => number) {
  const t = S.tile[i],
    { may, run } = slotsOf(w);
  for (let k = 0; k < 6; k++) {
    const u = w.nb[t * 6 + k],
      in_ = u >= 0 && may[u] === run && !barred(w, t, k),
      j = in_ ? slotAt(w, u) : -1; // first: opening may grow the scratch, and S.to is then another array
    S.to[i * 6 + k] = j;
    S.gate[i * 6 + k] = in_ && (w.dev[t] === 3 || w.dev[u] === 3) ? 1 : 0;
  }
}
const slotOf = (w: World, t: number) => slotsOf(w).slot[t];
// All of them opened and linked.
function openTiles(w: World, p: number[]) {
  for (const t of tilesFor(w, p)) slotFor(w, t);
  for (let i = 0; i < S.n; i++) linkSides(w, i, slotOf);
}
// Whether the step from tile t over its side k is barred: a cliff, or a house's side that is not its gate; with a point, away from the gate.
function barred(w: World, t: number, k: number, x?: number, y?: number) {
  if (cliffSide(w, t, k)) return true;
  const u = w.nb[t * 6 + k];
  if (w.dev[t] !== 3 && w.dev[u] !== 3) return false;
  if (otherHalf(w, t) === u) return false; // the open side between a farm's yard and its court
  if (isCourt(w, t) || isCourt(w, u)) return true; // a court is entered from its own yard alone
  for (const [h, o] of [
    [t, u],
    [u, t],
  ]) {
    if (w.dev[h] !== 3 || !w.gate || w.gate[h] < 0) continue;
    const g = w.nb[h * 6 + w.gate[h]];
    if (g !== o) {
      if (through(w, g) && !cliffSide(w, h, w.gate[h])) return true;
      continue; // a gate onto closed ground is missed by nobody (sim/walking gateOff)
    }
    if (x === undefined || y === undefined) continue;
    const p = gatePoint(w, h);
    if (p && Math.hypot(x - p[0], y - p[1]) > GATE) return true;
  }
  return false;
}
// A* over one level's hexes in the tiles of S (and, where `within`, only in the sevens marked open), from node a to b; nodes are slot x n + seat.
// Its step to a hex's neighbours is also spreadJoin's.
function search(w: World, L: Level, a: number, b: number, within: boolean): number[] | null {
  const { n, side, seat, step, x: LX, y: LY } = L,
    { g, prev, shut, x: X, y: Y, to: beyond, gate, open } = S,
    size = S.n * n,
    small = n === 49,
    { slot, fine, mid } = costsOf(w), // every tile of S was priced as it was opened
    cost = small ? fine : mid,
    tile = S.tile,
    bx = X[(b / n) | 0] + LX[b % n],
    by = Y[(b / n) | 0] + LY[b % n];
  if (!within) {
    g.fill(Infinity, 0, size);
    shut.fill(0, 0, size);
  } // within: openMids has made ready the tiles it opened
  qClear();
  g[a] = 0;
  prev[a] = -1;
  qPush(0, a);
  let taken = 0,
    found = false;
  while (Q.size) {
    const c = qPop();
    if (shut[c]) continue;
    shut[c] = 1;
    taken++;
    if (c === b) {
      found = true;
      break;
    }
    const i = (c / n) | 0,
      s = c - i * n,
      gc = g[c],
      from = slot[tile[i]] * n,
      here = cost[from + s];
    for (let q = s * 6, end = q + 6; q < end; q++) {
      const k = side[q],
        j = k < 0 ? i : beyond[i * 6 + k];
      if (j < 0) continue;
      const f = seat[q],
        e = j * n + f;
      if (shut[e] || (within && !open[j * 7 + ((f / 7) | 0)])) continue;
      const to = gc + (step * (here + cost[(j === i ? from : slot[tile[j]] * n) + f])) / 2;
      if (to >= g[e]) continue;
      const x = X[j] + LX[f],
        y = Y[j] + LY[f];
      if (small && k >= 0 && gate[i * 6 + k]) {
        const mx = (X[i] + LX[s] + x) / 2,
          my = (Y[i] + LY[s] + y) / 2;
        if (barred(w, S.tile[i], k, mx * w.HW, my * w.HW)) continue;
      }
      g[e] = to;
      prev[e] = c;
      const dx = x - bx,
        dy = y - by;
      qPush(to + PULL * Math.sqrt(dx * dx + dy * dy), e);
    }
  }
  VB.count.smallExpand += taken;
  return found ? traced(b) : null;
}
// The way the search found to node b, from its start.
function traced(b: number) {
  const p: number[] = [];
  for (let x = b; x >= 0; x = S.prev[x]) p.push(x);
  return p.reverse();
}
// The sevens of the way found over them, and those beside them, marked open for the 49.
function openMids(mids: number[]) {
  const { open, loaded } = S;
  open.fill(0, 0, S.n * 7);
  loaded.fill(0, 0, S.n);
  const load = (i: number) => {
    if (loaded[i]) return;
    loaded[i] = 1;
    S.g.fill(Infinity, i * 49, i * 49 + 49);
    S.shut.fill(0, i * 49, i * 49 + 49);
  };
  for (const m of mids) {
    open[m] = 1;
    const i = (m / 7) | 0,
      s = m - i * 7;
    load(i);
    for (let q = s * 6; q < s * 6 + 6; q++) {
      const k = MID.side[q],
        j = k < 0 ? i : S.to[i * 6 + k];
      if (j < 0) continue;
      load(j);
      open[j * 7 + MID.seat[q]] = 1;
    }
  }
}
// The small hex (x, y) lies in at a route's end t: in its tile, or in the other half of the yard there.
function cellBy(w: World, t: number, x: number, y: number) {
  const c = otherHalf(w, t);
  return cellAt(w, c >= 0 && Math.hypot(x - w.hx[c], y - w.hy[c]) < Math.hypot(x - w.hx[t], y - w.hy[t]) ? c : t, x, y);
}
// The small hexes from (ax, ay) to (bx, by) along the tiles of route p, both ends included; null if there is no way (counted).
function smallRoute(w: World, p: number[], ax: number, ay: number, bx: number, by: number): number[] | null {
  VB.count.smallSearch++;
  openTiles(w, p);
  const { slot } = slotsOf(w),
    node = (c: number) => slot[Math.floor(c / 49)] * 49 + (c % 49),
    a = node(cellBy(w, p[0], ax, ay)),
    b = node(cellBy(w, p[p.length - 1], bx, by)),
    mids = search(w, MID, (b / 7) | 0, (a / 7) | 0, false);
  let cells: number[] | null = null;
  if (mids) {
    openMids(mids);
    cells = search(w, FINE, a, b, true);
  }
  if (!cells) cells = search(w, FINE, a, b, false);
  if (!cells) {
    VB.count.smallMissed++;
    return null;
  }
  for (let k = 0; k < cells.length; k++) {
    const i = (cells[k] / 49) | 0;
    cells[k] += (S.tile[i] - i) * 49;
  }
  return cells;
}
// ---- joining the ways of others ----
// As smallRoute, but by the ways already walked to one of its ends (sim/footways), where the walk meets them; its own is kept with them.
function sharedRoute(w: World, p: number[], ax: number, ay: number, bx: number, by: number): number[] | null {
  const a = cellBy(w, p[0], ax, ay),
    b = cellBy(w, p[p.length - 1], bx, by),
    end = endKept(w, a, b),
    kept = waysTo(w, end),
    turned = (way: number[]) => (end === b ? way : way.slice().reverse()),
    joined = kept ? joinWays(w, p, end === b ? a : b, end, kept) : null;
  if (joined) return turned(joined);
  const cells = smallRoute(w, p, ax, ay, bx, by);
  if (cells) keepWay(w, end, turned(cells), (t) => costsOf(w).key[t]);
  return cells;
}
// The search now running for joinWays: its own number, the ways kept to `end`, and the end's place in tile widths.
const J = { run: 0, end: -1, x: 0, y: 0, kept: { days: 0, next: new Map(), ground: new Map() } as Footways };
// Its tiles: those a walk along route p may use, opened as the search comes to them.
function startJoin(w: World, p: number[], end: number, kept: Footways) {
  const t = Math.floor(end / 49);
  tilesFor(w, p);
  Object.assign(J, {
    run: slotsOf(w).run,
    end,
    kept,
    x: w.hx[t] / w.HW + FINE.x[end - t * 49],
    y: w.hy[t] / w.HW + FINE.y[end - t * 49],
  });
  qClear();
}
// Tile t's slot in it, opened now if it was not.
function openJoin(w: World, t: number) {
  const { at, slot } = slotsOf(w);
  if (at[t] === J.run) return slot[t];
  const i = slotFor(w, t);
  S.loaded[i] = 0;
  S.sound[i] = J.kept.ground.get(t) === costsOf(w).key[t] ? 1 : 0;
  S.g.fill(Infinity, i * 49, i * 49 + 49);
  S.left.fill(-1, i * 49, i * 49 + 49);
  S.shut.fill(0, i * 49, i * 49 + 49);
  return i;
}
// What is left from small hex c along the kept ways; Infinity where they leave the walk's tiles, or no longer hold. The ways run together,
// so it is noted for every hex passed, and the next to come this way goes only as far as the first of them.
const PASSED: number[] = []; // the nodes passed, and what the step to each cost
const STEPS: number[] = [];
function leftFrom(w: World, c: number) {
  const { may } = slotsOf(w),
    costs = costsOf(w);
  let at = -1, // the tile the way is in, and its slot
    i = -1,
    n = 0,
    was = 0,
    last = -1,
    left = Infinity;
  for (;;) {
    const t = Math.floor(c / 49);
    if (may[t] !== J.run || (last >= 0 && !gated(w, last, c))) break;
    if (t !== at) {
      i = openJoin(w, t);
      at = t;
    }
    const s = c - t * 49,
      cost = costs.fine[costs.slot[t] * 49 + s]; // read off the tables now: opening a tile may have replaced them
    PASSED[n] = i * 49 + s;
    STEPS[n++] = last >= 0 ? (FINE.step * (was + cost)) / 2 : 0;
    if (S.left[i * 49 + s] >= 0) {
      left = S.left[i * 49 + s];
      break;
    }
    if (c === J.end) {
      left = 0;
      break;
    }
    const next = S.sound[i] ? J.kept.next.get(c) : undefined;
    if (next === undefined) break;
    was = cost;
    last = c;
    c = next;
  }
  for (let k = n - 1; k >= 0; k--) {
    S.left[PASSED[k]] = left;
    left += STEPS[k];
  }
  return left;
}
// Node c's neighbours reached from it, each kept with its cost so far and put in the queue, but not one the search would stop at (`stop`).
// The same step as in search, where one function for both made the search a tenth slower: a change to the gates' rule or PULL goes in both.
function spreadJoin(w: World, c: number, stop: number) {
  const { side, seat, step, x: LX, y: LY } = FINE,
    { g, prev, shut, x: X, y: Y, to: beyond, gate, tile } = S,
    i = (c / 49) | 0,
    s = c - i * 49,
    { slot, fine } = costsOf(w),
    from = slot[tile[i]] * 49,
    here = fine[from + s];
  for (let q = s * 6, end = q + 6; q < end; q++) {
    const k = side[q],
      j = k < 0 ? i : beyond[i * 6 + k];
    if (j < 0) continue;
    const f = seat[q],
      e = j * 49 + f;
    if (shut[e]) continue;
    const to = g[c] + (step * (here + fine[(j === i ? from : slot[tile[j]] * 49) + f])) / 2;
    if (to >= g[e]) continue;
    const x = X[j] + LX[f],
      y = Y[j] + LY[f];
    if (k >= 0 && gate[i * 6 + k]) {
      const mx = (X[i] + LX[s] + x) / 2,
        my = (Y[i] + LY[s] + y) / 2;
      if (barred(w, tile[i], k, mx * w.HW, my * w.HW)) continue;
    }
    g[e] = to;
    prev[e] = c;
    const dx = x - J.x,
      dy = y - J.y,
      key = to + PULL * Math.sqrt(dx * dx + dy * dy);
    if (key * (1 + FOOTWAYS.join) < stop) qPush(key, e);
  }
}
// The ways kept from small hex `from` all the way to `end`, where they hold and stay in the walk's tiles, with no search: most walks
// start on a way kept (64% of them on a populous island, 26 Dec 2026), and for those the search had only this to find. Null otherwise.
function followed(w: World, from: number, end: number, kept: Footways): number[] | null {
  const { may } = slotsOf(w),
    costs = costsOf(w),
    cells = [from];
  for (let c = from, last = -1, at = -1; ;) {
    const t = Math.floor(c / 49);
    if (t !== at) {
      if (may[t] !== J.run || (last >= 0 && !gated(w, last, c))) return null;
      price(w, costs, t); // its key is as the ground now stands
      if (kept.ground.get(t) !== costs.key[t]) return null;
      at = t;
    }
    if (c === end) return cells;
    const next = kept.next.get(c);
    if (next === undefined) return null;
    cells.push(next);
    last = c;
    c = next;
  }
}
// The small hexes from `from` to `end` in the tiles a walk along route p may use: a search until it has met the ways kept to `end` where
// that is cheapest (nearly: FOOTWAYS), then those ways. Its part is kept with them. Null: no way.
function joinWays(w: World, p: number[], from: number, end: number, kept: Footways): number[] | null {
  VB.count.smallSearch++;
  startJoin(w, p, end, kept);
  const all = followed(w, from, end, kept);
  if (all) {
    VB.count.smallExpand++;
    VB.count.smallJoined++;
    return all;
  }
  const ft = Math.floor(from / 49),
    first = openJoin(w, ft) * 49 + from - ft * 49;
  S.g[first] = 0;
  S.prev[first] = -1;
  qPush(0, first);
  let best = Infinity,
    met = -1;
  while (Q.size) {
    const near = qLeast(),
      c = qPop();
    if (near * (1 + FOOTWAYS.join) >= best) break;
    if (S.shut[c]) continue;
    S.shut[c] = 1;
    VB.count.smallExpand++;
    const i = (c / 49) | 0,
      own = S.tile[i] * 49 + (c % 49);
    if (own === end || (S.sound[i] && kept.next.has(own))) {
      const all = S.g[c] + (1 - FOOTWAYS.share) * leftFrom(w, own);
      if (all < best) {
        // the search does not go on over this hex, so no way kept later leads back to itself
        best = all;
        met = c;
        continue;
      }
    }
    if (!S.loaded[i]) {
      S.loaded[i] = 1;
      linkSides(w, i, openJoin);
    }
    spreadJoin(w, c, best);
  }
  if (met < 0) return null;
  VB.count.smallJoined++;
  const cells = traced(met).map((c) => S.tile[(c / 49) | 0] * 49 + (c % 49));
  keepWay(w, end, cells, (t) => costsOf(w).key[t]);
  for (let c = cells[cells.length - 1]; c !== end;) cells.push((c = kept.next.get(c) as number));
  return cells;
}
// ---- a long walk, a stretch at a time ----
// A search with no kept way to meet looks at most small hexes of the tiles it may use, so a long walk's costs by its length times their
// width (26 Dec 2026: a tenth of the walks took a third of the searching). A walk along route p longer than a stretch is therefore found
// in stretches, each making for the middle of its last tile and ending where it comes into that tile, and joined: of FOOTWAYS.stretch
// tiles at most, ending sooner at the middle tile of a seven of tiles (world/groups), a few to a walk and the same for every walker, so
// that the ways of many run together there. Null: a stretch has no way (the whole is then looked for at once).
function inStretches(w: World, p: number[], ax: number, ay: number, bx: number, by: number): number[] | null {
  const { stretch, rest } = FOOTWAYS,
    n = p.length - 1,
    middle = (t: number) => seat(axialOf(w, t), Math.floor(t / w.COLS)) === 0;
  let out: number[] = [],
    x = ax,
    y = ay;
  for (let i = 0; i < n;) {
    let j = Math.min(i + stretch, n);
    for (let k = i + rest; k < j; k++)
      if (middle(p[k])) {
        j = k;
        break;
      }
    if (n - j < rest) j = n;
    const tx = j === n ? bx : w.hx[p[j]],
      ty = j === n ? by : w.hy[p[j]],
      cells = sharedRoute(w, p.slice(i, j + 1), x, y, tx, ty);
    if (!cells) return null;
    // a stretch between ends where the walk comes into its last tile, not at the middle it made for: no walk is bent to a middle
    const into = j === n ? -1 : cells.findIndex((c) => Math.floor(c / 49) === p[j]),
      part = into < 0 ? cells : cells.slice(0, into + 1);
    out = out.length ? out.concat(part.slice(1)) : part;
    [x, y] = j === n ? [tx, ty] : placeOf(w, part[part.length - 1]);
    i = j;
  }
  return out;
}
// The small hexes of a walk from (ax, ay) to (bx, by) along route p: a long one in stretches, any other, or one with a stretch that has no
// way, at once.
const wayOver = (w: World, p: number[], ax: number, ay: number, bx: number, by: number) =>
  (p.length > FOOTWAYS.stretch + FOOTWAYS.rest ? inStretches(w, p, ax, ay, bx, by) : null) ??
  sharedRoute(w, p, ax, ay, bx, by);
// Whether the step between two small hexes beside each other is open where it goes into or out of a house's yard: by its gate.
function gated(w: World, a: number, b: number) {
  const t = Math.floor(a / 49),
    u = Math.floor(b / 49);
  if (t === u || (w.dev[t] !== 3 && w.dev[u] !== 3)) return true;
  const mx = w.hx[t] + w.hx[u] + (FINE.x[a - t * 49] + FINE.x[b - u * 49]) * w.HW,
    my = w.hy[t] + w.hy[u] + (FINE.y[a - t * 49] + FINE.y[b - u * 49]) * w.HW;
  return !barred(w, t, w.nb.indexOf(u, t * 6) - t * 6, mx / 2, my / 2);
}
// A walk along route p over the small hexes, for the same walk from tile to tile (`way`, sim/legs tileWay): its points, [x, y, cost, tile or
// -1, small hex or -1], or null where there is no such way. The tiles decide how long a walk takes, the small hexes only where it goes:
// each step's cost is its tiles', all scaled alike so that the whole takes the hours of `way`, which the plans reckon with. Each tile
// between is entered, as sim/paths counts it, where the way comes nearest its middle.
type TilePoint = [number, number, number?, number?, number?];
function smallWay(w: World, p: number[], way: TilePoint[]): TilePoint[] | null {
  const from = way[0],
    to = way[way.length - 1],
    cells = wayOver(w, p, from[0], from[1], to[0], to[1]);
  if (!cells || cells.length < p.length + 1) return null;
  const { X, Y, C } = lineOf(w, cells, from, to);
  ease(X, Y, C);
  const end = X.length - 1,
    n = p.length - 1,
    out: TilePoint[] = [from];
  C[end] = cells[cells.length - 1];
  let k = 1;
  for (let s = 1; s <= n; s++) {
    const stop = s < n ? nearest(X, Y, k, end - (n - s), w.hx[p[s]], w.hy[p[s]]) : end,
      c = stepCost(w, p[s - 1], p[s]);
    for (; k <= stop; k++) out.push([X[k], Y[k], c, k === stop ? p[s] : -1, C[k]]);
  }
  const scale = effort(way) / (effort(out) || 1);
  for (let q = 1; q < out.length; q++) out[q][2] = (out[q][2] ?? 1) * scale;
  return out;
}
// The points of the way over the small hexes `cells`: its ends, the gates it goes through, the middles between; and by each its small hex,
// or -1 where the point is held.
function lineOf(w: World, cells: number[], from: TilePoint, to: TilePoint) {
  const X = [from[0]],
    Y = [from[1]],
    C = [-1],
    put = (x: number, y: number, c: number) => {
      X.push(x);
      Y.push(y);
      C.push(c);
    };
  for (let k = 1; k < cells.length - 1; k++) {
    const c = cells[k],
      h = Math.floor(cells[k - 1] / 49),
      i = Math.floor(c / 49),
      house = h === i || otherHalf(w, h) === i ? -1 : w.dev[h] === 3 ? h : w.dev[i] === 3 ? i : -1,
      g = house >= 0 ? gatePoint(w, house) : null;
    if (g) put(g[0], g[1], -1);
    put(w.hx[i] + FINE.x[c - i * 49] * w.HW, w.hy[i] + FINE.y[c - i * 49] * w.HW, c);
  }
  put(to[0], to[1], -1);
  return { X, Y, C };
}
// The line smoothed in two rounds (Kim, 2 Jan 2027; as the roads drawn, draw/roads ROADS.ease), each point not held halfway to the middle of its neighbours.
function ease(X: number[], Y: number[], C: number[]) {
  for (let n = 0; n < 2; n++) {
    let bx = X[0],
      by = Y[0];
    for (let k = 1; k < X.length - 1; k++) {
      const x = X[k],
        y = Y[k];
      if (C[k] >= 0) {
        X[k] = x / 2 + (bx + X[k + 1]) / 4;
        Y[k] = y / 2 + (by + Y[k + 1]) / 4;
      }
      bx = x;
      by = y;
    }
  }
}
// The point from the k-th to the last-th nearest (x, y).
function nearest(X: number[], Y: number[], k: number, last: number, x: number, y: number) {
  let best = k,
    far = Infinity;
  for (let e = k; e <= last; e++) {
    const d = (X[e] - x) ** 2 + (Y[e] - y) ** 2;
    if (d < far) {
      far = d;
      best = e;
    }
  }
  return best;
}
// What a walk along these points takes, in map units of meadow.
function effort(way: TilePoint[]) {
  let sum = 0;
  for (let k = 1; k < way.length; k++)
    sum += Math.hypot(way[k][0] - way[k - 1][0], way[k][1] - way[k - 1][1]) * (way[k][2] ?? 1);
  return sum;
}
// The small hexes of the way from middle to middle along route p.
const wayAlong = (w: World, p: number[]) =>
  smallRoute(w, p, w.hx[p[0]], w.hy[p[0]], w.hx[p[p.length - 1]], w.hy[p[p.length - 1]]) ?? [];
// The wear a new village starts with, over the small hexes: its trips (a route's tiles and its crossings a day, sim/paths wearIn) in a
// few rounds, so that the later follow the earlier; `days`: how many days' crossings are left of it.
function wearInSmall(w: World, trips: { p: number[]; n: number }[], days: number) {
  const rounds = 3;
  for (let r = 0; r < rounds; r++) {
    for (const { p, n } of trips) for (const c of wayAlong(w, p)) treadCell(w, c, (n * days) / rounds);
    fadeFoot(w, 1);
  }
}
// A way laid or blazed along route p, each small hex of it worn by n crossings at the least (sim/paths).
function laySmall(w: World, p: number[], n: number) {
  for (const c of wayAlong(w, p)) layCell(w, c, n);
}
export { Buckets, smallRoute, sharedRoute, wayOver, smallWay, wearInSmall, laySmall };

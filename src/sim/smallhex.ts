// @sys sim/smallhex [kernel]: the ways inside the tiles: the search over their small hexes (world/nested), and a walk's line along the way found
import type { World } from '../types.ts';
import * as VB from '../vb.ts';
import { cliffSide } from '../world/cliffs.ts';
import { MID, FINE, cellAt } from '../world/nested.ts';
import type { Level } from '../world/nested.ts';
import { through, stepCost } from './walking.ts';
import { gatePoint } from './entrances.ts';
import { Heap } from './routes.ts';
import { treadCell, layCell, fadeFoot, costsOf, price } from './foot.ts';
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
VB.counter('smallExpand', 'Hexes of the two small levels taken from the heap (sim/smallhex)');
VB.counter('smallMissed', 'Routes over the small hexes not found: the walk goes by the tiles (sim/smallhex)');
// Scratch, by slot: the tiles a search may use are numbered as it opens them, so it grows with the route and not the map. Of each slot: its
// tile, its middle (in tile widths), the slots beside it (-1 none, or barred), and whether a side is a house's gate.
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
  g: new Float64Array(0),
  prev: new Int32Array(0),
  shut: new Uint8Array(0),
  heap: new Heap(),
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
  S.g = longer(S.g, 49);
  S.prev = longer(S.prev, 49);
  S.shut = longer(S.shut, 49);
}
// The slot of each tile of a world, good where `run` is the search's own number.
const SLOTS = new WeakMap<World, { slot: Int32Array; at: Int32Array; run: number }>(); // lint-allow: scratch, as sim/routes buffers
function slotsOf(w: World) {
  let s = SLOTS.get(w);
  if (!s) SLOTS.set(w, (s = { slot: new Int32Array(w.N), at: new Int32Array(w.N), run: 0 }));
  return s;
}
// The tiles a walk along route p may use: its own, then the open ones beside them; -1 for a side barred.
function openTiles(w: World, p: number[]) {
  const M = slotsOf(w),
    run = ++M.run,
    C = costsOf(w);
  S.n = 0;
  const open = (t: number) => {
    if (M.at[t] === run) return;
    if (S.n === S.room) grow();
    const i = S.n++;
    M.at[t] = run;
    M.slot[t] = i;
    S.tile[i] = t;
    S.x[i] = w.hx[t] / w.HW;
    S.y[i] = w.hy[t] / w.HW;
    price(w, C, t);
  };
  for (const t of p) open(t);
  for (const t of p)
    for (let k = 0; k < 6; k++) {
      const u = w.nb[t * 6 + k];
      if (u >= 0 && M.at[u] !== run && !w.water[u] && through(w, u)) open(u);
    }
  for (let i = 0; i < S.n; i++) {
    const t = S.tile[i];
    for (let k = 0; k < 6; k++) {
      const u = w.nb[t * 6 + k],
        in_ = u >= 0 && M.at[u] === run;
      S.to[i * 6 + k] = in_ && !barred(w, t, k) ? M.slot[u] : -1;
      S.gate[i * 6 + k] = in_ && (w.dev[t] === 3 || w.dev[u] === 3) ? 1 : 0;
    }
  }
}
// Whether the step from tile t over its side k is barred: a cliff, or a house's side that is not its gate; with a point, away from the gate.
function barred(w: World, t: number, k: number, x?: number, y?: number) {
  if (cliffSide(w, t, k)) return true;
  const u = w.nb[t * 6 + k];
  if (w.dev[t] !== 3 && w.dev[u] !== 3) return false;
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
function search(w: World, L: Level, a: number, b: number, within: boolean): number[] | null {
  const { n, side, seat, step, x: LX, y: LY } = L,
    { g, prev, shut, x: X, y: Y, to: beyond, gate, open, heap } = S,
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
  heap.clear();
  g[a] = 0;
  prev[a] = -1;
  heap.push(0, a);
  let taken = 0,
    found = false;
  while (heap.size) {
    const c = heap.pop();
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
      heap.push(to + PULL * Math.sqrt(dx * dx + dy * dy), e);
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
// The small hexes from (ax, ay) to (bx, by) along the tiles of route p, both ends included; null if there is no way (counted).
function smallRoute(w: World, p: number[], ax: number, ay: number, bx: number, by: number): number[] | null {
  VB.count.smallSearch++;
  openTiles(w, p);
  const last = p.length - 1,
    a = cellAt(w, p[0], ax, ay) - p[0] * 49,
    b = cellAt(w, p[last], bx, by) - p[last] * 49,
    end = slotsOf(w).slot[p[last]],
    mids = search(w, MID, end * 7 + ((b / 7) | 0), (a / 7) | 0, false);
  let cells: number[] | null = null;
  if (mids) {
    openMids(mids);
    cells = search(w, FINE, a, end * 49 + b, true);
  }
  if (!cells) cells = search(w, FINE, a, end * 49 + b, false);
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
// A walk along route p over the small hexes, for the same walk from tile to tile (`way`, sim/legs tileWay): its points, [x, y, cost, tile or
// -1, small hex or -1], or null where there is no such way. The tiles decide how long a walk takes, the small hexes only where it goes:
// each step's cost is its tiles', all scaled alike so that the whole takes the hours of `way`, which the plans reckon with. Each tile
// between is entered, as sim/paths counts it, where the way comes nearest its middle.
type TilePoint = [number, number, number?, number?, number?];
function smallWay(w: World, p: number[], way: TilePoint[]): TilePoint[] | null {
  const from = way[0],
    to = way[way.length - 1],
    cells = smallRoute(w, p, from[0], from[1], to[0], to[1]);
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
      house = h === i ? -1 : w.dev[h] === 3 ? h : w.dev[i] === 3 ? i : -1,
      g = house >= 0 ? gatePoint(w, house) : null;
    if (g) put(g[0], g[1], -1);
    put(w.hx[i] + FINE.x[c - i * 49] * w.HW, w.hy[i] + FINE.y[c - i * 49] * w.HW, c);
  }
  put(to[0], to[1], -1);
  return { X, Y, C };
}
// The line smoothed in three rounds, each point not held halfway to the middle of its neighbours.
function ease(X: number[], Y: number[], C: number[]) {
  for (let n = 0; n < 3; n++) {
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
export { smallRoute, smallWay, wearInSmall, laySmall };

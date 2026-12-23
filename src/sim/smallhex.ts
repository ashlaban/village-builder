// @sys sim/smallhex [kernel]: the ways inside the tiles: 49 small hexes nested in every tile, the search down through them, and their wear
import type { World } from '../types.ts';
import * as VB from '../vb.ts';
import { NX, NY } from '../world/grid.ts';
import { B } from '../world/biomes.ts';
import { cliffSide } from '../world/cliffs.ts';
import { lines as riverLines } from '../draw/rivers.ts';
import { through, terrainCost, iced } from './walking.ts';
import { gatePoint } from './entrances.ts';
// ===== TRIAL (Kim, 23 Dec 2026). A tile is seven hexes, a middle one and the six round it, and each of those is seven again: every small
// hex lies in one tile, and its six neighbours are equally far. A route is found tile by tile (sim/routes), then over the seven
// within the tiles it takes and those beside them, then over the 49 within the sevens it takes and those beside them. =====

// @tunable SMALL: at: the crossings from which a small hex is worn to stage 1, 2, 3, 4 (halving as PATHS), set once a game day; ease: the
// share of the ground's cost each stage takes off, so that walkers follow each other's way; strip: the unploughed edge of a field, in map
// units; field and crop: what a small hex inside a field costs, bare and with its crop standing; wild: the share of rough ground's extra
// cost that counts; water and ford: a small hex in the river, and one at its ford; gate: how far from a gate's middle a yard is entered.
const SMALL = {
  at: [0, 5, 20, 80, 320],
  ease: [0, 0.1, 0.25, 0.42, 0.52],
  strip: 5,
  field: 2.5,
  crop: 4,
  wild: 0.6,
  water: 14,
  ford: 2.5,
  gate: 7,
  mids: true, // whether the seven are searched before the 49
};
const MOST = 0.75 * (1 - SMALL.ease[4]); // the cheapest small hex there is, for the searches' bound
const SQ3 = Math.sqrt(3);
type Axial = [number, number];
const DIRS: Axial[] = [
  [1, 0],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [0, -1],
  [1, -1],
];
const SEAT: Axial[] = [
  [0, 0],
  [1, 0],
  [0, 0],
  [0, 0],
  [0, 0],
  [0, 0],
  [0, 0],
];
for (const [q, r] of DIRS) SEAT[(((q + 5 * r) % 7) + 7) % 7] = [q, r];
const seatOf = (q: number, r: number) => (((q + 5 * r) % 7) + 7) % 7;
const middle = ([q, r]: Axial): Axial => [2 * q - r, q + 3 * r];
function parent([q, r]: Axial): Axial {
  const [u, v] = SEAT[seatOf(q, r)];
  return [(3 * (q - u) + (r - v)) / 7, (2 * (r - v) - (q - u)) / 7];
}
// The place of axial (q, r) a level (or two) below the tiles, in tile widths from the tile (0, 0)'s middle: divided by 2 + e^(i60) a level.
function placed([q, r]: Axial, levels: number): [number, number] {
  let x = q + r / 2,
    y = (r * SQ3) / 2;
  for (let k = 0; k < levels; k++) [x, y] = [(2.5 * x + (SQ3 / 2) * y) / 7, (2.5 * y - (SQ3 / 2) * x) / 7];
  return [x, y];
}
// One level's hexes in a tile: their places, and each one's six neighbours as [the side of the tile it lies over, or -1; its seat there].
type Level = { n: number; x: Float64Array; y: Float64Array; side: Int8Array; seat: Uint8Array; step: number };
function level(levels: number): Level {
  const n = 7 ** levels,
    seats: Axial[] = [];
  for (let k = 0; k < n; k++) {
    let a: Axial = [0, 0];
    for (let l = levels - 1; l >= 0; l--) {
      const [u, v] = SEAT[Math.floor(k / 7 ** l) % 7],
        m = middle(a);
      a = [m[0] + u, m[1] + v];
    }
    seats.push(a);
  }
  const L: Level = {
    n,
    x: new Float64Array(n),
    y: new Float64Array(n),
    side: new Int8Array(n * 6),
    seat: new Uint8Array(n * 6),
    step: 1 / Math.sqrt(7) ** levels,
  };
  seats.forEach((a, k) => {
    [L.x[k], L.y[k]] = placed(a, levels);
    DIRS.forEach(([u, v], d) => {
      let b: Axial = [a[0] + u, a[1] + v],
        s = 0;
      for (let l = 0; l < levels; l++) {
        s += seatOf(b[0], b[1]) * 7 ** l;
        b = parent(b);
      }
      const [x, y] = placed(b, 0);
      let side = -1;
      if (b[0] || b[1]) for (let i = 0; i < 6; i++) if (Math.hypot(x - NX[i], y - NY[i]) < 0.1) side = i;
      if ((b[0] || b[1]) && side < 0) throw new Error('a small hex borders a tile that is not beside its own');
      L.side[k * 6 + d] = side;
      L.seat[k * 6 + d] = s;
    });
  });
  return L;
}
const MID = level(1),
  FINE = level(2);
// How far each small hex's middle lies from its tile's edge, in tile widths.
const EDGE = Float64Array.from(
  FINE.x,
  (x, k) => 0.5 - Math.max(Math.abs(x), Math.abs(x) / 2 + (Math.abs(FINE.y[k]) * SQ3) / 2),
);
const placeOf = (w: World, c: number): [number, number] => {
  const t = Math.floor(c / 49),
    s = c - t * 49;
  return [w.hx[t] + FINE.x[s] * w.HW, w.hy[t] + FINE.y[s] * w.HW];
};
// The small hex beside c in direction d, or -1 off the map.
function beside(w: World, c: number, d: number) {
  const t = Math.floor(c / 49),
    k = (c - t * 49) * 6 + d,
    side = FINE.side[k],
    to = side < 0 ? t : w.nb[t * 6 + side];
  return to < 0 ? -1 : to * 49 + FINE.seat[k];
}
// The small hex of tile t whose middle is nearest the point (x, y).
function cellAt(w: World, t: number, x: number, y: number) {
  let best = 0,
    far = Infinity;
  for (let s = 0; s < 49; s++) {
    const d = (w.hx[t] + FINE.x[s] * w.HW - x) ** 2 + (w.hy[t] + FINE.y[s] * w.HW - y) ** 2;
    if (d < far) {
      far = d;
      best = s;
    }
  }
  return t * 49 + best;
}

// ---- the wear ----
// A tile's small hexes: their crossings and their stage, set once a day.
type Foot = { n: Float32Array; stage: Uint8Array };
declare module '../types.ts' {
  interface World {
    foot?: Map<number, Foot>;
  }
}
// @state w.foot: a Map of tile to {n, stage}: the crossings of its 49 small hexes, fading as w.wear does, and their stage (SMALL.at), set once
//   a game day; a tile nobody crosses has none
// @notstock w.foot: ways (the wear of walking, fords and bridges, passage, the ground compiled, a house's gate)
const footOf = (w: World) => w.foot || (w.foot = new Map());
function treadCell(w: World, c: number, n = 1) {
  const t = Math.floor(c / 49);
  if (w.dev[t] === 3 || w.water[t]) return;
  const F = footOf(w);
  let f = F.get(t);
  if (!f) F.set(t, (f = { n: new Float32Array(49), stage: new Uint8Array(49) }));
  f.n[c - t * 49] += n;
}
function fadeFoot(w: World, f: number) {
  for (const [t, { n, stage }] of footOf(w)) {
    let any = false,
      moved = false;
    for (let s = 0; s < 49; s++) {
      if (!n[s]) continue;
      const v = w.dev[t] === 3 ? 0 : n[s] * f;
      n[s] = v < 0.5 ? 0 : v;
      if (n[s]) any = true;
      let k = 4;
      while (k > 0 && n[s] < SMALL.at[k]) k--;
      if (k !== stage[s]) {
        stage[s] = k;
        moved = true;
      }
    }
    if (moved || !any) COSTS.get(footOf(w))?.delete(t);
    if (!any) footOf(w).delete(t);
  }
}

// ---- what a small hex costs ----
function hash(x: number, y: number, s: number) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function rough(x: number, y: number, l: number, s: number) {
  const ix = Math.floor(x / l),
    iy = Math.floor(y / l),
    a = x / l - ix,
    b = y / l - iy,
    u = a * a * (3 - 2 * a),
    v = b * b * (3 - 2 * b);
  return (
    (hash(ix, iy, s) * (1 - u) + hash(ix + 1, iy, s) * u) * (1 - v) +
    (hash(ix, iy + 1, s) * (1 - u) + hash(ix + 1, iy + 1, s) * u) * v
  );
}
// A tile's costs: of its 49, of its seven (the mean of the three cheapest in each: a way crosses about three), and what they were worked
// out from. Derived from the world alone: worked out again when the tile's ground or stages change.
type Costs = { key: number; fine: Float64Array; mid: Float64Array };
const COSTS = new WeakMap<Map<number, Foot>, Map<number, Costs>>(); // lint-allow: derived from the world alone, kept by its w.foot: a world laid or loaded again has a new one
function costsOf(w: World, t: number): Costs {
  const feet = footOf(w);
  let all = COSTS.get(feet);
  if (!all) COSTS.set(feet, (all = new Map()));
  const ice = iced(w, t),
    key =
      w.dev[t] +
      (w.shut && w.shut[t] ? 8 : 0) +
      (ice ? 16 : 0) +
      32 * (w.crossing ? w.crossing[t] : 0) +
      256 * w.biome[t] +
      65536 * ((w.soil ? w.soil[t] : 0) * 16 + (w.veg ? w.veg[t] : 0)),
    had = all.get(t);
  if (had && had.key === key) return had;
  const c: Costs = { key, fine: new Float64Array(49), mid: new Float64Array(7) },
    stage = w.foot?.get(t)?.stage,
    ground = w.dev[t] || w.water[t] ? 1 : Math.min(6, 1 + (terrainCost(w, t) - 1) * SMALL.wild),
    wood = w.dev[t] === 0 && (w.biome[t] === B.FOREST || w.biome[t] === B.PINE),
    river = w.river && w.river[t] && !w.water[t] && !ice ? riverLines(w, t) : [];
  for (let s = 0; s < 49; s++) {
    const x = w.hx[t] + FINE.x[s] * w.HW,
      y = w.hy[t] + FINE.y[s] * w.HW;
    let v = ground;
    if (w.dev[t] === 1 && EDGE[s] * w.HW >= SMALL.strip) v = w.shut && w.shut[t] ? SMALL.crop : SMALL.field;
    v *= 0.75 + 0.5 * rough(x, y, 22, 7) + (wood ? 0.7 * rough(x, y, 11, 9) : 0);
    v *= 1 - SMALL.ease[stage ? stage[s] : 0];
    for (const l of river) {
      for (let q = 1; q < l.length; q++) {
        const [ax, ay, wide] = l[q - 1],
          dx = l[q][0] - ax,
          dy = l[q][1] - ay,
          p = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
        if (Math.hypot(x - ax - p * dx, y - ay - p * dy) >= wide / 2 + 3.5) continue;
        const mid = l[l.length >> 1]; // a river's one ford is at the middle of its tile (draw/rivers)
        v = Math.max(v, w.crossing[t] && Math.hypot(x - mid[0], y - mid[1]) < wide / 2 + 6 ? SMALL.ford : SMALL.water);
      }
    }
    c.fine[s] = v;
  }
  for (let m = 0; m < 7; m++) {
    const v = [...c.fine.subarray(m * 7, m * 7 + 7)].sort((a, b) => a - b);
    c.mid[m] = (v[0] + v[1] + v[2]) / 3;
  }
  all.set(t, c);
  return c;
}

// ---- the search, a level at a time ----
VB.counter('smallSearch', 'Routes looked for over the small hexes (sim/smallhex)');
VB.counter('smallExpand', 'Hexes of the two small levels taken from the heap (sim/smallhex)');
VB.counter('smallMissed', 'Routes over the small hexes not found: the walk goes by the tiles (sim/smallhex)');
// Scratch, by slot: the tiles a search may use are numbered as it opens them, so it grows with the route and not the map.
const S = {
  slot: new Map<number, number>(),
  tiles: [] as number[],
  costs: [] as Costs[],
  x: [] as number[], // the tiles' middles, in tile widths
  y: [] as number[],
  g: new Float64Array(0),
  prev: new Int32Array(0),
  shut: new Uint8Array(0),
  open: new Uint8Array(0),
  key: [] as number[],
  node: [] as number[],
};
function push(key: number, node: number) {
  const { key: K, node: N } = S;
  let c = K.length;
  K.push(key);
  N.push(node);
  while (c) {
    const p = (c - 1) >> 1;
    if (K[p] < key || (K[p] === key && N[p] <= node)) break;
    K[c] = K[p];
    N[c] = N[p];
    c = p;
  }
  K[c] = key;
  N[c] = node;
}
function pop() {
  const { key: K, node: N } = S,
    top = N[0],
    key = K.pop() as number,
    node = N.pop() as number,
    n = K.length;
  if (!n) return top;
  let c = 0;
  for (;;) {
    let m = 2 * c + 1;
    if (m >= n) break;
    if (m + 1 < n && (K[m + 1] < K[m] || (K[m + 1] === K[m] && N[m + 1] < N[m]))) m++;
    if (key < K[m] || (key === K[m] && node <= N[m])) break;
    K[c] = K[m];
    N[c] = N[m];
    c = m;
  }
  K[c] = key;
  N[c] = node;
  return top;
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
    if (p && Math.hypot(x - p[0], y - p[1]) > SMALL.gate) return true;
  }
  return false;
}
// A* over one level's hexes in the tiles of S.slot (and, where `within`, only those marked open), from node a to b; nodes are slot x n + seat.
function search(w: World, L: Level, a: number, b: number, within: boolean): number[] | null {
  const { n } = L,
    size = S.tiles.length * n,
    small = n === 49;
  if (S.g.length < size) {
    S.g = new Float64Array(size * 2);
    S.prev = new Int32Array(size * 2);
    S.shut = new Uint8Array(size * 2);
  }
  const { g, prev, shut, tiles, x: X, y: Y } = S;
  g.fill(Infinity, 0, size);
  shut.fill(0, 0, size);
  S.key.length = 0;
  S.node.length = 0;
  const bx = X[(b / n) | 0] + L.x[b % n],
    by = Y[(b / n) | 0] + L.y[b % n];
  g[a] = 0;
  prev[a] = -1;
  push(0, a);
  while (S.key.length) {
    const c = pop();
    if (shut[c]) continue;
    shut[c] = 1;
    VB.count.smallExpand++;
    if (c === b) {
      const p: number[] = [];
      for (let x = b; x >= 0; x = prev[x]) p.push(x);
      return p.reverse();
    }
    const i = (c / n) | 0,
      t = tiles[i],
      s = c - i * n,
      C = S.costs[i],
      here = small ? C.fine[s] : C.mid[s];
    for (let d = 0; d < 6; d++) {
      const side = L.side[s * 6 + d],
        u = side < 0 ? t : w.nb[t * 6 + side],
        j = side < 0 ? i : u < 0 ? undefined : S.slot.get(u);
      if (j === undefined) continue;
      const seat = L.seat[s * 6 + d],
        e = j * n + seat;
      if (shut[e] || (within && !S.open[j * 7 + ((seat / 7) | 0)])) continue;
      if (side >= 0) {
        if (small) {
          const mx = (X[i] + L.x[s] + X[j] + L.x[seat]) / 2,
            my = (Y[i] + L.y[s] + Y[j] + L.y[seat]) / 2;
          if (barred(w, t, side, mx * w.HW, my * w.HW)) continue;
        } else if (barred(w, t, side)) continue;
      }
      const D = S.costs[j],
        to = g[c] + (L.step * (here + (small ? D.fine[seat] : D.mid[seat]))) / 2;
      if (to >= g[e]) continue;
      g[e] = to;
      prev[e] = c;
      const dx = X[j] + L.x[seat] - bx,
        dy = Y[j] + L.y[seat] - by;
      push(to + MOST * Math.sqrt(dx * dx + dy * dy), e);
    }
  }
  return null;
}
// The small hexes from (ax, ay) to (bx, by) along the tiles of route p, both ends included; null if there is no way (counted).
function smallRoute(w: World, p: number[], ax: number, ay: number, bx: number, by: number): number[] | null {
  VB.count.smallSearch++;
  S.slot.clear();
  S.tiles.length = 0;
  S.costs.length = 0;
  S.x.length = 0;
  S.y.length = 0;
  const open = (t: number) => {
    if (S.slot.has(t)) return;
    S.slot.set(t, S.tiles.length);
    S.tiles.push(t);
    S.costs.push(costsOf(w, t));
    S.x.push(w.hx[t] / w.HW);
    S.y.push(w.hy[t] / w.HW);
  };
  for (const t of p) open(t);
  for (const t of p)
    for (let k = 0; k < 6; k++) {
      const u = w.nb[t * 6 + k];
      if (u >= 0 && through(w, u) && !w.water[u]) open(u);
    }
  const last = p.length - 1,
    a = cellAt(w, p[0], ax, ay) - p[0] * 49,
    b = cellAt(w, p[last], bx, by) - p[last] * 49,
    end = S.slot.get(p[last]) as number,
    mids = SMALL.mids ? search(w, MID, end * 7 + ((b / 7) | 0), (a / 7) | 0, false) : null;
  let cells: number[] | null = null;
  if (mids) {
    const size = S.tiles.length * 7;
    if (S.open.length < size) S.open = new Uint8Array(size * 2);
    S.open.fill(0, 0, size);
    for (const m of mids) {
      S.open[m] = 1;
      const i = (m / 7) | 0,
        s = m % 7;
      for (let d = 0; d < 6; d++) {
        const side = MID.side[s * 6 + d],
          j = side < 0 ? i : S.slot.get(w.nb[S.tiles[i] * 6 + side]);
        if (j !== undefined) S.open[j * 7 + MID.seat[s * 6 + d]] = 1;
      }
    }
    cells = search(w, FINE, a, end * 49 + b, true);
  }
  if (!cells) cells = search(w, FINE, a, end * 49 + b, false);
  if (!cells) {
    VB.count.smallMissed++;
    return null;
  }
  return cells.map((c) => S.tiles[(c / 49) | 0] * 49 + (c % 49));
}
// The points of a walk along route p (sim/legs setOut), from the pawn's place to (bx, by): [x, y, cost, tile or -1, small hex or -1]. The pace
// is the tiles' (cost(k): of the step into p[k]); each tile between is entered, as sim/paths counts it, where the way comes nearest its middle.
type Step = [number, number, number, number, number];
function smallWalk(
  w: World,
  p: number[],
  from: [number, number],
  to: [number, number],
  cost: (k: number) => number,
): Step[] | null {
  const cells = smallRoute(w, p, from[0], from[1], to[0], to[1]);
  if (!cells || cells.length < p.length + 1) return null;
  const pts: { x: number; y: number; c: number; held: boolean }[] = [{ x: from[0], y: from[1], c: -1, held: true }];
  for (let k = 1; k < cells.length - 1; k++) {
    const h = Math.floor(cells[k - 1] / 49),
      i = Math.floor(cells[k] / 49),
      house = h === i ? -1 : w.dev[h] === 3 ? h : w.dev[i] === 3 ? i : -1,
      g = house >= 0 ? gatePoint(w, house) : null;
    if (g) pts.push({ x: g[0], y: g[1], c: -1, held: true });
    const [x, y] = placeOf(w, cells[k]);
    pts.push({ x, y, c: cells[k], held: false });
  }
  pts.push({ x: to[0], y: to[1], c: cells[cells.length - 1], held: true });
  for (let n = 0; n < 3; n++) {
    let [bx, by] = [pts[0].x, pts[0].y];
    for (let k = 1; k < pts.length - 1; k++) {
      const q = pts[k],
        [x, y] = [q.x, q.y];
      if (!q.held) {
        q.x = x / 2 + (bx + pts[k + 1].x) / 4;
        q.y = y / 2 + (by + pts[k + 1].y) / 4;
      }
      [bx, by] = [x, y];
    }
  }
  const out: Step[] = [],
    n = p.length - 1;
  let k = 1;
  for (let s = 1; s <= n; s++) {
    let stop = pts.length - 1;
    if (s < n) {
      const most = pts.length - 1 - (n - s);
      let far = Infinity;
      for (let e = k; e <= most; e++) {
        const d = (pts[e].x - w.hx[p[s]]) ** 2 + (pts[e].y - w.hy[p[s]]) ** 2;
        if (d < far) {
          far = d;
          stop = e;
        }
      }
    }
    for (; k <= stop; k++) out.push([pts[k].x, pts[k].y, cost(s), k === stop ? p[s] : -1, pts[k].c]);
  }
  return out;
}
// The wear a new village starts with, over the small hexes: its trips (a route's tiles and its crossings a day, sim/paths wearIn) in a
// few rounds, so that the later follow the earlier; `days`: how many days' crossings are left of it.
function wearInSmall(w: World, trips: { p: number[]; n: number }[], days: number) {
  const rounds = 3;
  for (let r = 0; r < rounds; r++) {
    for (const { p, n } of trips) {
      const a = p[0],
        b = p[p.length - 1];
      for (const c of smallRoute(w, p, w.hx[a], w.hy[a], w.hx[b], w.hy[b]) || []) treadCell(w, c, (n * days) / rounds);
    }
    fadeFoot(w, 1);
  }
}
export { SMALL, treadCell, fadeFoot, smallRoute, smallWalk, wearInSmall, placeOf, beside, cellAt, costsOf };

// @sys sim/smallhex [kernel]: the ways inside the tiles: 49 small hexes nested in every tile, the search down through them, and their wear
import type { World } from '../types.ts';
import * as VB from '../vb.ts';
import { NX, NY } from '../world/grid.ts';
import { B } from '../world/biomes.ts';
import { cliffSide } from '../world/cliffs.ts';
import { lines as riverLines } from '../world/courses.ts';
import { through, terrainCost, iced, stepCost } from './walking.ts';
import { gatePoint } from './entrances.ts';
import { Heap } from './routes.ts';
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
// What a tile's width of the straight line still to go counts for in the searches: above the cheapest small hex there is (0.36), so a way may
// be a little dearer than the best (0.1% in the runs of 23 Dec 2026), for a fifth fewer hexes looked at.
const PULL = 0.65;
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
    if (moved || !any) costsOf(w).key[t] = -1;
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
// The costs of a world, a level a table, each in the order of the nested grid, so a small hex's number is its place: the 49 of tile t from
// t x 49, its seven (the mean of the three cheapest in each: a way crosses about three) from t x 7, and what a tile's were worked out from.
// Derived from the world alone: a tile's are worked out when first asked for, and again when its ground or its stages change.
type Costs = { key: Int32Array; fine: Float64Array; mid: Float64Array };
const COSTS = new WeakMap<Map<number, Foot>, Costs>(); // lint-allow: derived, kept by the world's w.foot: a world laid or loaded again has a new one
function costsOf(w: World): Costs {
  const feet = footOf(w);
  let c = COSTS.get(feet);
  if (!c) {
    c = { key: new Int32Array(w.N).fill(-1), fine: new Float64Array(w.N * 49), mid: new Float64Array(w.N * 7) };
    COSTS.set(feet, c);
  }
  return c;
}
// Tile t's costs in the tables are those of its ground as it stands.
function price(w: World, c: Costs, t: number) {
  const ice = iced(w, t),
    key =
      w.dev[t] +
      (w.shut && w.shut[t] ? 8 : 0) +
      (ice ? 16 : 0) +
      32 * (w.crossing ? w.crossing[t] : 0) +
      256 * w.biome[t] +
      65536 * ((w.soil ? w.soil[t] : 0) * 16 + (w.veg ? w.veg[t] : 0));
  if (c.key[t] === key) return;
  c.key[t] = key;
  const at = t * 49,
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
        const mid = l[l.length >> 1]; // a river's one ford is at the middle of its tile (draw/roads)
        v = Math.max(v, w.crossing[t] && Math.hypot(x - mid[0], y - mid[1]) < wide / 2 + 6 ? SMALL.ford : SMALL.water);
      }
    }
    c.fine[at + s] = v;
  }
  for (let m = 0; m < 7; m++) {
    const v = [...c.fine.subarray(at + m * 7, at + m * 7 + 7)].sort((a, b) => a - b);
    c.mid[t * 7 + m] = (v[0] + v[1] + v[2]) / 3;
  }
}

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
    if (p && Math.hypot(x - p[0], y - p[1]) > SMALL.gate) return true;
  }
  return false;
}
// A* over one level's hexes in the tiles of S (and, where `within`, only in the sevens marked open), from node a to b; nodes are slot x n + seat.
function search(w: World, L: Level, a: number, b: number, within: boolean): number[] | null {
  const { n, side, seat, step, x: LX, y: LY } = L,
    { g, prev, shut, x: X, y: Y, to: beyond, gate, open, heap } = S,
    size = S.n * n,
    small = n === 49,
    cost = small ? costsOf(w).fine : costsOf(w).mid,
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
      from = tile[i] * n,
      here = cost[from + s];
    for (let q = s * 6, end = q + 6; q < end; q++) {
      const k = side[q],
        j = k < 0 ? i : beyond[i * 6 + k];
      if (j < 0) continue;
      const f = seat[q],
        e = j * n + f;
      if (shut[e] || (within && !open[j * 7 + ((f / 7) | 0)])) continue;
      const to = gc + (step * (here + cost[(j === i ? from : tile[j] * n) + f])) / 2;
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
  if (!found) return null;
  const p: number[] = [];
  for (let x = b; x >= 0; x = prev[x]) p.push(x);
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
    mids = SMALL.mids ? search(w, MID, end * 7 + ((b / 7) | 0), (a / 7) | 0, false) : null;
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
  const X = [from[0]],
    Y = [from[1]],
    C = [-1]; // the small hex at each point, or -1 where the point is held: an end, a gate
  for (let k = 1; k < cells.length - 1; k++) {
    const c = cells[k],
      h = Math.floor(cells[k - 1] / 49),
      i = Math.floor(c / 49),
      house = h === i ? -1 : w.dev[h] === 3 ? h : w.dev[i] === 3 ? i : -1,
      g = house >= 0 ? gatePoint(w, house) : null;
    if (g) {
      X.push(g[0]);
      Y.push(g[1]);
      C.push(-1);
    }
    X.push(w.hx[i] + FINE.x[c - i * 49] * w.HW);
    Y.push(w.hy[i] + FINE.y[c - i * 49] * w.HW);
    C.push(c);
  }
  X.push(to[0]);
  Y.push(to[1]);
  C.push(-1);
  const end = X.length - 1;
  for (let n = 0; n < 3; n++) {
    let bx = X[0],
      by = Y[0];
    for (let k = 1; k < end; k++) {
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
  C[end] = cells[cells.length - 1];
  const out: TilePoint[] = [from],
    n = p.length - 1;
  let k = 1;
  for (let s = 1; s <= n; s++) {
    let stop = end;
    if (s < n) {
      const most = end - (n - s);
      const mx = w.hx[p[s]],
        my = w.hy[p[s]];
      let far = Infinity;
      for (let e = k; e <= most; e++) {
        const d = (X[e] - mx) ** 2 + (Y[e] - my) ** 2;
        if (d < far) {
          far = d;
          stop = e;
        }
      }
    }
    const c = stepCost(w, p[s - 1], p[s]);
    for (; k <= stop; k++) out.push([X[k], Y[k], c, k === stop ? p[s] : -1, C[k]]);
  }
  const scale = effort(way) / (effort(out) || 1);
  for (let q = 1; q < out.length; q++) out[q][2] = (out[q][2] ?? 1) * scale;
  return out;
}
// What a walk along these points takes, in map units of meadow.
function effort(way: TilePoint[]) {
  let sum = 0;
  for (let k = 1; k < way.length; k++)
    sum += Math.hypot(way[k][0] - way[k - 1][0], way[k][1] - way[k - 1][1]) * (way[k][2] ?? 1);
  return sum;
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
export { SMALL, treadCell, fadeFoot, smallRoute, smallWay, wearInSmall, placeOf, beside, cellAt, costsOf };

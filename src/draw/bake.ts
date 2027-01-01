// @sys draw/bake [presentation]: rasterizing the map into levels of detail, including land, water and decorations
import type { World } from '../types.ts';
import { hexLocator, hexAt, tileOn, rowOf, colOf, tintAt, csample, inside } from '../world/grid.ts';
import { cliffBetween, cliffed } from '../world/cliffs.ts';
import { B, treeStage } from '../world/biomes.ts';
import { LANDMARK, kindAt } from '../world/landmarks.ts';
import { mulberry32 } from '../gen/noise.ts';
import { PIGMENTS, SEA, LAKE } from './pigments.ts';
import * as Season from './season.ts';
import * as M_draw_paths from './paths.ts';
import type { Network } from './roads.ts';
import * as M_draw_rivers from './rivers.ts';
import * as M_draw_marks from './marks.ts';
import type { Ctx, Mark, Sprites } from './marks.ts';
import { soften, type Paint } from './paint.ts';
import { shoreLocator, dryItems } from '../coast/paint.ts';
import { isFine } from '../coast/shape.ts';

// Level-of-detail pyramid: every chunk is TEX x TEX texels; each level up covers 3x3 chunks of the one below.
const TEX = 512;
const LV = [
  { size: 512, scale: 1 },
  { size: 1536, scale: 1 / 3 },
  { size: 4608, scale: 1 / 9 },
];
// The tiles' season looks (a code a tile), or none (summer's).
type Looks = Uint8Array | null;
// Stops the bake where its data is missing, rather than painting a tile wrong.
const missing = (what: string): never => {
  throw new Error(`missing ${what}`);
};
const byY = (a: Mark, b: Mark) => a.y - b.y;

// The open sea's depth, mid band SEA[3]: what the far sea mostly is, and the colour past the map's edge (page/setup's background).
const OPEN = 0.75;

// The sea's depth on each coarse cell, 0 by the land to 1: by the distance to the land and the sea floor, smoothed so that the bands' edges
// run in curves.
// Toward the map's edge the sea settles into the open sea's band (OPEN), the stage's background beyond the edge (page/setup), so the map
// blends into the sea the camera may look out on (page/setup clampCam): the last EDGE map units inside its outline (world/grid inside,
// a rectangle or a hexagon), in a smooth ramp.
function seaDepth(w: World, P: Paint) {
  const { CW, CH, elev, KS, STEP } = w,
    EDGE = 900 * KS,
    raw = new Float32Array(CW * CH),
    depth = new Float32Array(CW * CH);
  for (let k = 0; k < raw.length; k++) {
    const e = Math.max(0, 1 - Math.max(0, inside(w, (k % CW) * STEP, ((k / CW) | 0) * STEP)) / EDGE),
      t = e * e * (3 - 2 * e),
      sea =
        0.85 * (1 - Math.exp(-P.cdist[k] / ((120 + tintAt(w, (k % CW) * STEP, ((k / CW) | 0) * STEP) * 70) * KS))) +
        0.15 * Math.min(1, Math.max(0, -elev[k]) * 1.5);
    raw[k] = sea + (OPEN - sea) * t;
  }
  soften(raw, depth, CW, CH);
  return depth;
}
// Whether the water under tile i is a lake's: the lake itself, or land by a lake and no sea, whose texels show along the lake's shore.
function lakeside(w: World, i: number) {
  if (w.water[i]) return w.biome[i] === B.LAKE;
  let lake = false;
  for (let d = 0; d < 6; d++) {
    const j = w.nb[i * 6 + d];
    if (j < 0 || !w.water[j]) continue;
    if (w.biome[j] !== B.LAKE) return false;
    lake = true;
  }
  return lake;
}
// The water colour layer, `fine` by `fine` texels a coarse cell (the page's SEA_FINE): a painted sea, in flat bands of blue-grey that darken
// away from the land, each blended into the next over a narrow edge, never less than a texel or two; a lake is one flat colour.
// P: the world's paint (draw/paint).
// One texel a cell: two took 14 MB on a medium map, here and on the graphics card, and looked the same (1 Jan 2027).
const SEA_FINE = 1;
function bakeWater(w: World, P: Paint, ctx: CanvasRenderingContext2D, fine = 1) {
  const { CW, CH, STEP } = w,
    TW = CW * fine,
    TH = CH * fine;
  const img = ctx.createImageData(TW, TH),
    D = img.data,
    depth = seaDepth(w, P),
    bands = SEA.length - 1;
  const u = new Float32Array(TW * TH); // the depth in bands
  for (let k = 0; k < u.length; k++) {
    const x = (((k % TW) + 0.5) / fine - 0.5) * STEP,
      y = ((((k / TW) | 0) + 0.5) / fine - 0.5) * STEP,
      stray = (noiseAt(P.tile, x * 0.05, y * 0.05) - 0.5) * 0.24; // the brush's own hand along the bands' edges
    u[k] = Math.max(0, Math.min(bands, csample(w, depth, x, y) * bands + stray));
  }
  for (let k = 0; k < u.length; k++) {
    const px = k % TW,
      py = (k / TW) | 0,
      i = P.chex[((py / fine) | 0) * CW + ((px / fine) | 0)];
    if (i >= 0 && lakeside(w, i)) for (let m = 0; m < 3; m++) D[k * 4 + m] = LAKE[m];
    else {
      // between band n and the next, half way between their depths
      const n = Math.min(bands - 1, Math.floor(u[k])),
        steep = Math.abs(u[px + 1 < TW ? k + 1 : k] - u[k]) + Math.abs(u[py + 1 < TH ? k + TW : k] - u[k]),
        q = Math.max(0, Math.min(1, 0.5 + (u[k] - n - 0.5) / Math.max(0.14, 1.5 * steep))),
        near = SEA[n],
        deep = SEA[n + 1];
      for (let m = 0; m < 3; m++) D[k * 4 + m] = near[m] + (deep[m] - near[m]) * q;
    }
    D[k * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}

const INK = [44, 32, 28]; // the contour's colour (page/farmart's MP.line)
// How the relief's light tells on the land (Kim, 21 Dec 2026): it nears `most` in a smooth curve instead of stopping at a limit, so that a
// steep side keeps its biome's colour; `half` is the slope of the light where the curve bends; `tint` is the colour it leans to, by `lean`
// of its strength: a cool shadow, a warm lit side.
const LIGHT = Object.freeze({
  dark: { most: 0.42, half: 0.42, tint: [70, 84, 116], lean: 0.45 },
  lit: { most: 0.13, half: 0.3, tint: [255, 236, 190], lean: 0.3 },
});
// The hyperbolic tangent of v >= 0, read from its values at every 64th of a unit up to TANH_END by a cubic between them: within 1e-9 of
// Math.tanh, at a fraction of its time (every texel of land asks).
const TANH_END = 8,
  TANH = Float64Array.from({ length: TANH_END * 64 + 1 }, (_, k) => Math.tanh(k / 64));
function tanh(v: number) {
  if (!(v < TANH_END)) return Math.tanh(v);
  const q = v * 64,
    k = q | 0,
    t = q - k,
    u = 1 - t,
    a = TANH[k],
    b = TANH[k + 1];
  return u * u * (a * (1 + 2 * t) + (t * (1 - a * a)) / 64) + t * t * (b * (3 - 2 * t) - (u * (1 - b * b)) / 64);
}
// The colour rgb (three numbers, changed in place) under the light sh (the relief's, less 1), which tells on its biome by `shade`.
function lightOn(rgb: number[], sh: number, shade: number) {
  const side = sh < 0 ? LIGHT.dark : LIGHT.lit,
    told = side.most * tanh(Math.abs(sh) / side.half) * shade,
    lean = told * side.lean,
    f = (sh < 0 ? 1 - told : 1 + told) * (1 - lean);
  for (let n = 0; n < 3; n++) rgb[n] = rgb[n] * f + side.tint[n] * lean;
}
// The brush texture `tile` (draw/paint) at x, y, bilinear.
function noiseAt(tile: Float32Array, x: number, y: number) {
  const xf = Math.floor(x),
    yf = Math.floor(y),
    tx = x - xf,
    ty = y - yf;
  const x0 = xf & 255,
    y0 = yf & 255,
    x1 = (x0 + 1) & 255,
    y1 = (y0 + 1) & 255;
  const a = tile[y0 * 256 + x0],
    b = tile[y0 * 256 + x1],
    c = tile[y1 * 256 + x0],
    d = tile[y1 * 256 + x1];
  return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
}
// Two kinds of ground meet on a wandering line, not on the hexagon's side (Kim, 21 Dec 2026): how far it strays from the side at most, in
// map units, and how far off the water it begins, so that the coast keeps its contour.
const WANDER = Object.freeze({ far: 13, shore: 3 });
// Whether land tile i's ground may run into its neighbour j's, or j's into it: not over water, a cliff, or a field's or yard's straight side.
const runsInto = (w: World, i: number, j: number) =>
  j >= 0 && !w.water[j] && !(w.dev && (w.dev[i] || w.dev[j])) && !cliffBetween(w, i, j);
// Whether tile i meets another kind of ground, or the same in another season's look.
function meetsOther(w: World, i: number, look: Looks) {
  for (let d = 0; d < 6; d++) {
    const j = w.nb[i * 6 + d];
    if (!runsInto(w, i, j)) continue;
    if (w.biome[j] !== w.biome[i] || (look && Season.tintOf(look[j]) !== Season.tintOf(look[i]))) return true;
  }
  return false;
}
// The tile whose ground is painted at x, y, which lies in land tile i, dx, dy from its middle: i itself, or a neighbour it wanders into;
// -1 by the shore, where the coast's own jitter holds. strayX, strayY: how far the line strays there, by the brush (0 to 1, half is not at all).
function groundAt(w: World, i: number, x: number, y: number, dx: number, dy: number, strayX: number, strayY: number) {
  const a = dx,
    b = 0.5 * dx - 0.866 * dy,
    c = -0.5 * dx - 0.866 * dy,
    edge = w.AP - Math.max(Math.abs(a), Math.abs(b), Math.abs(c));
  if (edge > WANDER.far) return i;
  if (edge < WANDER.shore)
    for (let d = 0; d < 6; d++) {
      const off = d % 3 === 0 ? a : d % 3 === 1 ? b : c,
        j = w.nb[i * 6 + d];
      if (w.AP - (d < 3 ? off : -off) < WANDER.shore && (j < 0 || w.water[j])) return -1;
    }
  const j = hexAt(w, x + (strayX - 0.5) * 2 * WANDER.far, y + (strayY - 0.5) * 2 * WANDER.far);
  return j !== i && runsInto(w, i, j) ? j : i;
}
// The ice on water tile i by its own look: a lake's from the frost, the sea's by its own dates (sim/climate seaIce).
const iceOf = (w: World, i: number, looks: Uint8Array) =>
  w.ocean[i] ? Season.seaOf(looks[i]) : Season.lakeOf(looks[i]);
function nearIce(w: World, i: number, looks: Uint8Array) {
  if (iceOf(w, i, looks)) return true;
  for (let d = 0; d < 6; d++) {
    const j = w.nb[i * 6 + d];
    if (j >= 0 && w.water[j] && iceOf(w, j, looks)) return true;
  }
  return false;
}
// The ice painted at x, y in water tile i, close up: its kind, less than 0 on a floe's pale rim or a crack, 0 on open water. As the grounds do
// (groundAt), ice strays over the tiles' sides, and toward open water it breaks up into floes over the last FLOES.reach map units.
const FLOES = Object.freeze({ reach: 20, open: 0.95, rim: 0.07, scale: 0.8, crack: 0.012 });
const local = [0, 0];
function iceAt(w: World, tile: Float32Array, i: number, x: number, y: number, looks: Uint8Array) {
  const wx = x + (noiseAt(tile, x * 1.3, y * 1.3) - 0.5) * 2 * WANDER.far,
    wy = y + (noiseAt(tile, x * 1.3 + 97, y * 1.3 + 31) - 0.5) * 2 * WANDER.far;
  let j = hexAt(w, wx, wy);
  const own = j < 0 || !w.water[j] || w.ocean[j] !== w.ocean[i]; // strayed on land or into another water: as the tile itself has it
  if (own) j = i;
  const kind = iceOf(w, j, looks);
  if (!kind) return 0;
  local[0] = (own ? x : wx) - w.hx[j];
  local[1] = (own ? y : wy) - w.hy[j];
  let gap = Infinity; // how far off the nearest side to open water
  for (let d = 0; d < 6; d++) {
    const n = w.nb[j * 6 + d];
    if (n < 0 || !w.water[n] || iceOf(w, n, looks)) continue;
    const a = local[0] * SIDE[d % 3][0] + local[1] * SIDE[d % 3][1];
    gap = Math.min(gap, w.AP - (d < 3 ? a : -a));
  }
  // ice that does not bear is cracked through
  const cracked = kind === Season.ICE.weak && Math.abs(noiseAt(tile, x * 0.35 + 7, y * 0.35 + 61) - 0.5) < FLOES.crack;
  if (gap >= FLOES.reach) return cracked ? -kind : kind;
  const over = noiseAt(tile, x * FLOES.scale + 41, y * FLOES.scale + 13) - FLOES.open * (1 - gap / FLOES.reach);
  return over < 0 ? 0 : over < FLOES.rim || cracked ? -kind : kind;
}
// The directions of a hexagon's sides 0 to 2, in w.nb's order; 3 to 5 are their opposites.
const SIDE = [
  [1, 0],
  [0.5, -0.866],
  [-0.5, -0.866],
];
// ---- a chunk's land ----
// A chunk is 262,144 texels, so what holds for more than one of them is worked out once: along the chunk's columns and rows (Reading), for a
// tile (Facts), and the tile of a run of texels (tilesOfRow). None of it changes a byte of the picture (tools/samepixels.js).

// A grid of numbers read between its points, at the texels of a chunk: the same as reading it point by point (noiseAt, world/grid csample),
// with each column's and each row's place in it worked out once.
class Reading {
  readonly grid: Float32Array;
  readonly left = new Int32Array(TEX);
  readonly right = new Int32Array(TEX);
  readonly part = new Float64Array(TEX);
  readonly place: (v: number, down: boolean, to: Reading, k: number) => void;
  up = 0;
  low = 0;
  partY = 0;
  // place(v, down): of a column at x = v, or a row at y = v, the points before and after it, as steps into the grid, and how far between.
  constructor(grid: Float32Array, xs: Float64Array, place: Reading['place']) {
    this.grid = grid;
    this.place = place;
    for (let k = 0; k < TEX; k++) place(xs[k], false, this, k);
  }
  row(y: number) {
    this.place(y, true, this, 0);
  }
  put(down: boolean, k: number, before: number, after: number, part: number) {
    if (down) {
      this.up = before;
      this.low = after;
      this.partY = part;
    } else {
      this.left[k] = before;
      this.right[k] = after;
      this.part[k] = part;
    }
  }
  at(k: number) {
    const { grid, up, low, partY: ty } = this,
      l = this.left[k],
      r = this.right[k],
      tx = this.part[k],
      a = grid[up + l],
      b = grid[up + r],
      c = grid[low + l],
      d = grid[low + r];
    return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
  }
}
// The brush texture at x * sx + ox, y * sy + oy, as noiseAt.
const brushed = (tile: Float32Array, xs: Float64Array, [sx, sy]: number[], [ox, oy]: number[]) =>
  new Reading(tile, xs, (v, down, to, i) => {
    const q = down ? v * sy + oy : v * sx + ox,
      f = Math.floor(q),
      step = down ? 256 : 1;
    to.put(down, i, (f & 255) * step, ((f + 1) & 255) * step, q - f);
  });
// A coarse-cell array, as csample.
const coarse = (w: World, arr: Float32Array, xs: Float64Array) =>
  new Reading(arr, xs, (v, down, to, i) => {
    const most = (down ? w.CH : w.CW) - 1.001,
      g = Math.min(Math.max(v / w.STEP, 0), most),
      k = g | 0,
      step = down ? w.CW : 1;
    to.put(down, i, k * step, (k + 1) * step, g - k);
  });

// What the painting of a tile's texels needs of it. shown: whether anything is painted (open water off the shore is not); meets: whether
// its ground meets another kind; coast: its sides with water, on water those with land, a bit a side; r, g, b: its colour in its season.
type Facts = {
  i: number;
  wet: boolean;
  shown: boolean;
  meets: boolean;
  coast: number;
  x: number;
  y: number;
  r: number;
  g: number;
  b: number;
  shade: number;
  wood: boolean;
};
function factsOf(w: World, P: Paint, i: number, far: boolean, look: Looks): Facts {
  const wet = !!w.water[i],
    bt = w.biome[i],
    m = !wet && look ? Season.MIX[Season.tintOf(look[i])][bt] : undefined,
    own = [P.tr[i], P.tg[i], P.tb[i]],
    [r, g, b] = m ? own.map((v, n) => v + (m[n] - v) * m[3]) : own,
    row = rowOf(w, i);
  let coast = 0;
  for (let d = 0; d < 6; d++) {
    const j = w.nb[i * 6 + d];
    if (j >= 0 && !!w.water[j] !== wet) coast |= 1 << d;
  }
  return {
    i,
    wet,
    shown: !wet || !((far || w.landDist[i] > 1) && !(look && nearIce(w, i, look))),
    meets: !far && !wet && meetsOther(w, i, look),
    coast,
    x: w.HW * (colOf(w, i) + 0.5 * (row & 1)) + w.AP, // its middle, as hexLocator's
    y: 1.5 * w.R * row + w.R,
    r,
    g,
    b,
    shade: wet ? 0 : (PIGMENTS[bt] ?? missing(`pigment ${bt}`)).shade,
    wood: bt === B.FOREST || bt === B.PINE,
  };
}
// The tile under each texel of a row from `first` to `last`, into `out`, -1 off the map, looked up `run` texels apart, less than a tile's
// width, and between two that differ: a tile has no dents, so where both ends of a run lie in one tile, all of the run does.
function tilesOfRow(w: World, xs: Float64Array, y: number, run: number, out: Int32Array, [first, last]: number[]) {
  const between = (a: number, b: number) => {
    if (b - a < 2) return;
    if (out[a] === out[b] && out[a] >= 0) {
      for (let k = a + 1; k < b; k++) out[k] = out[a];
      return;
    }
    const m = (a + b) >> 1;
    out[m] = hexAt(w, xs[m], y);
    between(a, m);
    between(m, b);
  };
  out[first] = hexAt(w, xs[first], y);
  for (let from = first; from < last; from += run) {
    const to = Math.min(last, from + run);
    out[to] = hexAt(w, xs[to], y);
    between(from, to);
  }
}

// The same where the finer coast's trial (src/coast) is on, point by point, and in `offs` how far each lies from the coast.
function fineRow(
  find: ReturnType<typeof shoreLocator>,
  xs: Float64Array,
  y: number,
  out: Int32Array,
  offs: Float64Array,
) {
  const o = [0, 0];
  for (let k = 0; k < TEX; k++) {
    out[k] = find(xs[k], y, o);
    offs[k] = find.off ?? 0;
  }
}

// ---- a chunk's land painted again ----
// What the land of each tile was painted by, a number a tile (signOf), in the paint P: kept beside a chunk's picture, it tells which tiles
// must be painted again (bakeChunk `last`), whatever changed them: the season, a clearing, a field.
type LandSigns = { P: Paint; signs: Uint32Array };
// The tiles whose land shows in a chunk of level l or tells on it, as [first column, last column, first row, last row].
function tilesUnder(w: World, l: number, cx: number, cy: number) {
  const s = LV[l].size,
    spare = 3;
  return [
    Math.max(0, Math.floor((cx * s) / w.HW) - spare),
    Math.min(w.COLS - 1, Math.ceil(((cx + 1) * s) / w.HW) + spare),
    Math.max(0, Math.floor((cy * s) / (1.5 * w.R)) - spare),
    Math.min(w.ROWS - 1, Math.ceil(((cy + 1) * s) / (1.5 * w.R)) + spare),
  ];
}
// Everything the land layer reads of a tile that can change: its cover and that a field or yard lies on it, its tint on land or its ice on
// water, and, for the editor's brush, whether it is water, the sea's and by the shore, and its cliffs.
function signOf(w: World, i: number, look: Looks) {
  const wet = w.water[i],
    shown = !look ? 0 : wet ? iceOf(w, i, look) : Season.tintOf(look[i]);
  return (
    w.biome[i] |
    (shown << 5) |
    ((w.dev && w.dev[i] ? 1 : 0) << 8) |
    ((wet ? 1 : 0) << 9) |
    ((w.ocean[i] ? 1 : 0) << 10) |
    ((w.landDist[i] > 1 ? 1 : 0) << 11) |
    ((w.cliff ? w.cliff[i] : 0) << 12)
  );
}
// The signs of the tiles `under` a chunk, row by row.
function signsOf(w: World, P: Paint, look: Looks, [c0, c1, r0, r1]: number[]): LandSigns {
  const signs = new Uint32Array((c1 - c0 + 1) * (r1 - r0 + 1));
  let n = 0;
  for (let row = r0; row <= r1; row++)
    for (let col = c0; col <= c1; col++) signs[n++] = signOf(w, tileOn(w, col, row), look);
  return { P, signs };
}
// The tiles to paint again between two signs, 1 each: those changed and their neighbours, whose grounds run into each other, and round one
// that alone changed its tint no more; round any other the next ring too, as ice strays over a side and breaks up toward open water beyond.
const LAND_TINT = 7 << 5;
function repainted(w: World, was: LandSigns, now: LandSigns, [c0, c1, r0, r1]: number[]) {
  const out = new Uint8Array(w.N);
  const round = (i: number, rings: number) => {
    out[i] = 1;
    for (let d = 0; d < 6 && rings > 0; d++) {
      const j = w.nb[i * 6 + d];
      if (j >= 0) round(j, rings - 1);
    }
  };
  let n = 0;
  for (let row = r0; row <= r1; row++)
    for (let col = c0; col <= c1; col++, n++) {
      const change = was.signs[n] ^ now.signs[n],
        i = tileOn(w, col, row);
      if (change) round(i, !w.water[i] && (change & ~LAND_TINT) === 0 ? 1 : 2);
    }
  return out;
}

// One chunk of the land layer at level l (0 = full detail), in the world's paint P. Transparent over open water.
// Generator: yields every 16 texel rows so the caller can spread work across frames. look: the tiles' season looks (draw/season
// tileLooks), or none for summer's: the land tinted and under snow, the water iced, a tile at a time (VB-083). last: what an earlier call
// returned, where img still holds the picture it painted of the same chunk: only the tiles changed since are painted.
function* bakeChunk(
  w: World,
  P: Paint,
  l: number,
  cx: number,
  cy: number,
  img: ImageData,
  look: Looks = null,
  last: LandSigns | null = null,
): Generator<number, LandSigns> {
  const { W, H, AP } = w,
    { tile } = P,
    lv = LV[l],
    inv = 1 / lv.scale,
    x0 = cx * lv.size,
    y0 = cy * lv.size,
    full = l === 0,
    far = l === 2,
    D = img.data,
    xs = Float64Array.from({ length: TEX }, (_, k) => x0 + (k + 0.5) * inv),
    tiles = new Int32Array(TEX),
    run = Math.max(1, Math.floor(w.HW / 3 / inv));
  const brush = (scale: number[], from: number[]) => brushed(tile, xs, scale, from),
    plaster = brush([0.045, 0.045], [7, 3]),
    grain = far ? brush([0.12, 0.12], [0, 0]) : brush([0.8, 0.8], [0, 0]),
    strayX = brush([1.3, 1.3], [0, 0]),
    strayY = brush([1.3, 1.3], [97, 31]),
    jitterX = brush([0.09, 0.09], [0, 0]),
    jitterY = brush([0.09, 0.09], [97, 31]),
    light = coarse(w, far ? P.shade : P.soft, xs),
    rows = [plaster, grain, strayX, strayY, jitterX, jitterY, light];
  const find = shoreLocator(w, l),
    offs = isFine(w) ? new Float64Array(TEX) : null; // only in the finer coast's trial (src/coast)
  const under = tilesUnder(w, l, cx, cy),
    now = signsOf(w, P, look, under),
    again = last && last.P === P && !offs ? repainted(w, last, now, under) : null,
    part = [0, TEX - 1],
    texels = new Uint32Array(D.buffer, D.byteOffset, TEX * TEX);
  const known = new Map<number, Facts>();
  const facts = (i: number) => {
    let f = known.get(i);
    if (!f) known.set(i, (f = factsOf(w, P, i, far, look)));
    return f;
  };
  // the contour of the coast, in map units: at least most of a texel wide, blended over half a texel
  const COAST = Math.max(1.5, 0.8 * inv),
    SOFT = 0.5 * inv,
    wide = xs.findIndex((x) => x >= W),
    end = wide < 0 ? TEX : wide,
    rgb = [0, 0, 0];
  for (let ty = 0; ty < TEX; ty++) {
    const y = y0 + (ty + 0.5) * inv;
    if (y < H && (!again || onLine(w, again, xs, y, part))) {
      for (const r of rows) r.row(y);
      if (offs) fineRow(find, xs, y, tiles, offs);
      else tilesOfRow(w, xs, y, run, tiles, part);
      let at: Facts | null = null; // the tile of the last texel, and the one whose ground was painted there
      let other: Facts | null = null;
      for (let tx = part[0], p = (ty * TEX + tx) * 4; tx < end && tx <= part[1]; tx++, p += 4) {
        const i = tiles[tx];
        if (i < 0) continue;
        if (again) {
          if (!again[i]) continue;
          texels[p >> 2] = 0;
        }
        if (!at || at.i !== i) at = facts(i);
        if (!at.shown) continue;
        const x = xs[tx];
        let f: Facts = at,
          dx = x - f.x,
          dy = y - f.y,
          ed = AP - Math.max(Math.abs(dx), Math.abs(0.5 * dx - 0.866 * dy), Math.abs(-0.5 * dx - 0.866 * dy));
        const ground =
          offs || !f.meets ? -1 : ed > WANDER.far ? i : groundAt(w, i, x, y, dx, dy, strayX.at(tx), strayY.at(tx));
        if (offs) ed = offs[tx];
        else if (ground >= 0) {
          if (ground !== i) {
            f = other = other && other.i === ground ? other : facts(ground);
            dx = dy = 0; // inside the neighbour's ground, clear of its sides
            ed = AP;
          }
        } else if (full && ed < 7.6) {
          // hand-painted tile edges: jitter only matters near an edge, and only re-locates within 2.4 units of one
          const jx = (jitterX.at(tx) - 0.5) * 3.2,
            jy = (jitterY.at(tx) - 0.5) * 3.2;
          if (ed < 2.4) {
            const j = hexAt(w, x + jx, y + jy);
            if (j < 0) continue;
            if (j !== i) f = other = other && other.i === j ? other : facts(j);
            dx = x + jx - f.x;
            dy = y + jy - f.y;
          } else {
            dx += jx;
            dy += jy;
          }
          ed = AP - Math.max(Math.abs(dx), Math.abs(0.5 * dx - 0.866 * dy), Math.abs(-0.5 * dx - 0.866 * dy));
        }
        if (f.wet) {
          const off = offs ? Math.max(0, -ed) : landOff(AP, f, dx, dy);
          waterTexel(w, tile, f, x, y, off, far, inv, look, D, p);
          continue;
        }
        // Land, as a mural's ground: the tile's flat pigment with the mottling of old plaster, under the light of the land's own relief
        // (so that height reads), with no bevel round a tile: one dark contour along the coast.
        let m = 1 + (plaster.at(tx) - 0.5) * 0.07;
        if (!far) m += (grain.at(tx) - 0.5) * 0.035;
        else if (f.wood) m *= grain.at(tx) > 0.5 ? 1.04 : 0.9; // far view: canopy stands in for the trees
        rgb[0] = f.r * m;
        rgb[1] = f.g * m;
        rgb[2] = f.b * m;
        lightOn(rgb, light.at(tx) - 1, f.shade);
        if (ed < COAST && (offs || (f.coast && (f.coast >> sideOf(dx, dy)) & 1))) {
          const k = Math.min(1, Math.max(0, (COAST - ed) / SOFT)) * (far ? 0.8 : 1);
          for (let n = 0; n < 3; n++) rgb[n] += (INK[n] - rgb[n]) * k;
        }
        D[p] = rgb[0];
        D[p + 1] = rgb[1];
        D[p + 2] = rgb[2];
        D[p + 3] = 255;
      }
    }
    if ((ty & 15) === 15) yield ty / TEX;
  }
  return now;
}
// The part of a row of texels, at height y, that may lie in tiles marked in `again`, set in `part` as its first and last; false for none.
function onLine(w: World, again: Uint8Array, xs: Float64Array, y: number, part: number[]) {
  const row = Math.floor(y / (1.5 * w.R)),
    c0 = Math.max(0, Math.floor(xs[0] / w.HW) - 1),
    c1 = Math.min(w.COLS - 1, Math.ceil(xs[TEX - 1] / w.HW));
  let first = Infinity,
    last = -Infinity;
  for (let r = Math.max(0, row - 1); r <= Math.min(w.ROWS - 1, row); r++)
    // the two rows of tiles that reach y
    for (let c = c0; c <= c1; c++) {
      const i = tileOn(w, c, r);
      if (!again[i]) continue;
      first = Math.min(first, w.hx[i]);
      last = Math.max(last, w.hx[i]);
    }
  const texel = xs[1] - xs[0];
  part[0] = Math.max(0, Math.floor((first - w.AP - xs[0]) / texel) - 1);
  part[1] = Math.min(TEX - 1, Math.ceil((last + w.AP - xs[0]) / texel) + 1);
  return part[0] <= part[1];
}
// The side of its tile that a point dx, dy from the middle lies toward.
function sideOf(dx: number, dy: number) {
  const pb = 0.5 * dx - 0.866 * dy,
    pc = -0.5 * dx - 0.866 * dy,
    aa = Math.abs(dx),
    ab = Math.abs(pb),
    ac = Math.abs(pc);
  if (aa >= ab && aa >= ac) return dx > 0 ? 0 : 3;
  if (ab >= ac) return pb > 0 ? 1 : 4;
  return pc > 0 ? 2 : 5;
}
// How far the point dx, dy from the middle of water tile f lies from the nearest of its sides with land; 99 where it has none.
function landOff(AP: number, f: Facts, dx: number, dy: number) {
  let off = 99;
  for (let d = 0; d < 6 && f.coast; d++) {
    if (!((f.coast >> d) & 1)) continue;
    // in short numbers, as the shore has always been drawn
    const v = Math.fround(d % 3 === 0 ? dx : d % 3 === 1 ? 0.5 * dx - 0.866 * dy : -0.5 * dx - 0.866 * dy);
    off = Math.min(off, AP - (d < 3 ? v : -v));
  }
  return off;
}
// One texel of water at x, y in tile f, `off` map units off the land, into D at p: ice, or the shore's lines on open water, or nothing.
function waterTexel(
  w: World,
  tile: Float32Array,
  f: Facts,
  x: number,
  y: number,
  off: number,
  far: boolean,
  inv: number,
  look: Looks,
  D: Uint8ClampedArray,
  p: number,
) {
  const at = !look ? 0 : far ? iceOf(w, f.i, look) : iceAt(w, tile, f.i, x, y, look),
    ic = Math.abs(at);
  if (ic) {
    // ice: flat, mottled, with streaks along the wind; the land's contour runs round it as round open water
    const c = Season.ICE_RGB[ic] ?? missing(`ice colour ${ic}`),
      s = Season.ICE_STREAK[ic] ?? missing(`ice streak ${ic}`),
      m = 1 + (noiseAt(tile, x * 0.05 + 5, y * 0.05 + 11) - 0.5) * 0.08,
      q = at < 0 ? 1 : noiseAt(tile, x * 0.03 + 17, y * 0.22 + 3) > 0.66 ? 0.7 : 0;
    for (let n = 0; n < 3; n++) D[p + n] = (c[n] + (s[n] - c[n]) * q) * m;
    D[p + 3] = 255;
    return;
  }
  if (far) return;
  // the shore: a band of limewash along the land and, on the closer levels, one fine line off it
  const A =
    Math.max(off < 3.2 ? 0.86 : 0, Math.max(0, 1 - Math.abs(off - 7.6) / (0.55 * Math.max(1, inv * 0.6))) * 0.5) *
    (w.ocean[f.i] ? 1 : 0.7);
  if (A <= 0.002) return;
  D[p] = 238;
  D[p + 1] = 238;
  D[p + 2] = 222;
  D[p + 3] = A * 255;
}
// A wood's trees (Kim, 21 Dec 2026: a wood, not an orchard): the fewest on a full tile, how far from its middle they stand, in tile radii,
// so that the wood runs on over the tiles' sides, and a tree's size, the least and the most more. By a field, a yard or a cliff they keep in,
// for those are drawn over a crown that leans across the side.
const WOOD = Object.freeze({ trees: 9, room: 0.86, edged: 0.62, least: 0.72, more: 0.5 });
function edged(w: World, i: number) {
  if (cliffed(w, i)) return true;
  if (w.dev) for (let d = 0; d < 6; d++) if (w.nb[i * 6 + d] >= 0 && w.dev[w.nb[i * 6 + d]]) return true;
  return false;
}
// The trees of wooded tile i, as many of its full count as its trees' stage shows, into items; each tree is drawn from rnd whether or not
// it is shown, so that the others stand still as the wood is felled.
type Spot = (radii: number) => number[];
function woodOn(w: World, i: number, pines: boolean, tint: number, rnd: () => number, spot: Spot, items: Mark[]) {
  const n = WOOD.trees + ((rnd() * 2.4) | 0),
    room = edged(w, i) ? WOOD.edged : WOOD.room,
    shown = w.trees ? Math.max(1, Math.round((n * treeStage(w, i)) / 4)) : n;
  for (let k = 0; k < n; k++) {
    const [x, y] = spot(room),
      t = rnd() < (pines ? 0.92 : 0.15) ? 'pine' : 'broad',
      item: Mark = { t, x, y, sc: WOOD.least + rnd() * WOOD.more, v: (rnd() * 10) | 0, k: tint };
    if (k < shown) items.push(item);
  }
}
// Bare rock: most of it is low and lies bare by its slope (gen's landCover), so it is drawn as knolls, heaps of angular blocks. A peak
// stands only on a summit: a tile over `peak` metres with no neighbour higher than it by more than `level` of its height.
const CRAGS = { peak: 170, level: 0.04 };
function summit(w: World, i: number) {
  if (w.he[i] * w.metres <= CRAGS.peak) return false;
  for (let k = 0; k < 6; k++) {
    const j = w.nb[i * 6 + k];
    if (j >= 0 && w.he[j] > w.he[i] * (1 + CRAGS.level)) return false;
  }
  return true;
}
function rockOn(w: World, i: number, snow: boolean, rnd: () => number, spot: Spot, items: Mark[]) {
  const { R, hx, hy } = w;
  if (summit(w, i)) {
    items.push({
      t: 'crag',
      x: hx[i],
      y: hy[i] + R * 0.6,
      wd: R * (0.85 + rnd() * 0.3),
      h: R * (1.15 + rnd() * 0.3),
      snow,
      v: rnd(),
    });
    return;
  }
  const [x, y] = spot(0.5);
  if (rnd() < 0.85) items.push({ t: 'knoll', x, y, r: R * (0.18 + rnd() * 0.12), s: (rnd() * 1e9) >>> 0, snow });
  else items.push({ t: 'stone', snow, x, y, r: 2.5 + rnd() * 2.5 });
}
// The fells of tundra: one or two peaks a tile; their snow is the winter's, as on any ground (draw/season).
function fellOn(w: World, i: number, snow: boolean, rnd: () => number, spot: Spot, items: Mark[]) {
  for (let k = 1 + ((rnd() * 2) | 0); k > 0; k--) {
    const [x, y] = spot(0.5),
      wd = w.R * (0.48 + rnd() * 0.23);
    items.push({ t: 'crag', x, y: y + w.R * 0.3, wd, h: wd * (1.25 + rnd() * 0.35), snow, v: rnd() });
  }
}
// A meadow: here and there a lone tree or bush, and close up its flowers and stones.
function meadowOn(w: World, i: number, tint: number, full: boolean, rnd: () => number, spot: Spot, items: Mark[]) {
  const snow = tint === Season.TINT.snow;
  const u = rnd();
  if (u < 0.07) {
    const [x, y] = spot(0.4);
    items.push({ t: 'broad', x, y, sc: 0.95, v: (rnd() * 10) | 0, k: tint });
  } else if (u < 0.13) {
    const [x, y] = spot(0.5);
    items.push({ t: 'shrub', snow, x, y, v: (rnd() * 4) | 0 });
  }
  const s = (rnd() * 1e9) >>> 0; // drawn whether or not the flowers are out, so the stones fall alike in every season
  if (full && tint <= Season.TINT.spring) items.push({ t: 'flowers', x: w.hx[i], y: w.hy[i], s });
  if (full && w.stones) {
    for (let k = Math.ceil(w.stones[i] / 70); k > 0; k--) {
      const [x, y] = spot(0.6);
      items.push({ t: 'stone', snow, x, y, r: 1.8 + rnd() * 2 });
    }
  }
}
// Fewer decorations (Kim, 22 Dec 2026; page/options): of what tile i has added to items from `from` on, only `share` of each kind stays,
// spread evenly over the kind's own, the same in every chunk and season. What tells the ground (humps, crags, marsh) always stays.
const STAYS = new Set<Mark['t']>(['hump', 'crag', 'marsh']);
function fewer(items: Mark[], from: number, i: number, share: number) {
  if (share >= 1) return;
  const phase = ((i * 2654435761) >>> 0) / 4294967296,
    count: Partial<Record<Mark['t'], number>> = {};
  let n = from;
  for (let k = from; k < items.length; k++) {
    const it = items[k],
      q = count[it.t] ?? 0;
    count[it.t] = q + 1;
    if (STAYS.has(it.t) || M_draw_marks.kept(q, share, phase)) items[n++] = it;
  }
  items.length = n;
}
// What a landmark's figure keeps clear about its foot, in map units for a hex of circumradius 28: so far to either side, up the map and
// down it. The tile's own trees, stones and grass stand on round it (Kim, 22 Dec 2026: the landmarks blend into the land).
type Figure = { t: 'oak' | 'boulder' | 'seals' | 'spring' | 'blooms'; side: number; up: number; down: number };
const FIGURE: Record<number, Figure> = {
  [LANDMARK.OAK]: { t: 'oak', side: 17, up: 12, down: 11 },
  [LANDMARK.BOULDER]: { t: 'boulder', side: 25, up: 17, down: 13 },
  [LANDMARK.SEAL]: { t: 'seals', side: 28, up: 30, down: 20 },
  [LANDMARK.SPRING]: { t: 'spring', side: 25, up: 17, down: 15 },
  [LANDMARK.MEADOW]: { t: 'blooms', side: 25, up: 26, down: 15 },
};
// A chunk's items made ready to draw: none on rivers or paths, then the landmarks of its rows and columns [r0, r1, c0, c1] added
// (world/landmarks: each one large figure a little below its tile's centre, in its season by look; none thinned away by what runs past),
// each in a clearing among the others, all sorted by y.
function placeItems(w: World, items: Mark[], [r0, r1, c0, c1]: number[], look: Looks, roads?: Network) {
  M_draw_paths.thin(w, M_draw_rivers.thin(w, items, hexLocator(w)), hexLocator(w), roads);
  const sc = w.R / 28;
  let kept = items;
  for (let row = r0; row <= r1; row++)
    for (let col = c0; col <= c1; col++) {
      const i = tileOn(w, col, row),
        fig = FIGURE[kindAt(w, i)];
      if (!fig) continue;
      const x = w.hx[i],
        y = w.hy[i] + w.R * 0.3;
      kept = kept.filter((o) => Math.abs(o.x - x) > fig.side * sc || o.y < y - fig.up * sc || o.y > y + fig.down * sc);
      kept.push({ t: fig.t, x, y, sc, k: look ? Season.tintOf(look[i]) : 0 });
    }
  return kept.sort(byY);
}
// A heath: bushes, and close up a stone here and there.
function heathOn(snow: boolean, full: boolean, rnd: () => number, spot: Spot, items: Mark[]) {
  const n = 2 + ((rnd() * 2) | 0);
  for (let k = 0; k < n; k++) {
    const [x, y] = spot(0.65);
    items.push({ t: 'shrub', snow, x, y, v: (rnd() * 4) | 0 });
  }
  if (full && rnd() < 0.5) {
    const [x, y] = spot(0.6);
    items.push({ t: 'stone', snow, x, y, r: 2 + rnd() * 2 });
  }
}
// Hills: a pine now and then, the humps that tell them, and close up their stones, drawn last so that the rest stands alike at every level.
function hillsOn(R: number, tint: number, full: boolean, rnd: () => number, spot: Spot, items: Mark[]) {
  const snow = tint === Season.TINT.snow;
  if (rnd() < 0.12) {
    const [x, y] = spot(0.5);
    items.push({ t: 'pine', x, y, sc: 0.85, v: (rnd() * 8) | 0, k: tint });
  }
  for (let k = 1 + ((rnd() * 2) | 0); k > 0; k--) {
    const [x, y] = spot(0.5);
    items.push({ t: 'hump', snow, x, y, wd: R * (0.36 + rnd() * 0.2), h: R * (0.17 + rnd() * 0.1) });
  }
  if (full) {
    const n = 1 + ((rnd() * 3) | 0);
    for (let k = 0; k < n; k++) {
      const [x, y] = spot(0.65);
      items.push({ t: 'stone', snow, x, y, r: 2 + rnd() * 3 });
    }
  }
}
// What stands on tile i, painted as biome b, added to items: by its own seed, the same in every chunk.
function marksOn(w: World, i: number, b: number, look: Looks, full: boolean, items: Mark[]) {
  const { R, hx, hy } = w;
  const rnd = mulberry32((w.seed * 31 + i * 2654435761) >>> 0),
    tint = look ? Season.tintOf(look[i]) : 0,
    snow = tint === Season.TINT.snow;
  const spot = (rr: number) => {
    const a = rnd() * Math.PI * 2,
      d = Math.sqrt(rnd()) * rr * R;
    return [hx[i] + Math.cos(a) * d, hy[i] + Math.sin(a) * d * 0.9];
  };
  if (b === B.FOREST || b === B.PINE) {
    woodOn(w, i, b === B.PINE, tint, rnd, spot, items);
  } else if (b === B.MEADOW) {
    meadowOn(w, i, tint, full, rnd, spot, items);
  } else if (b === B.HEATH) {
    heathOn(snow, full, rnd, spot, items);
  } else if (b === B.HILLS) {
    if (!w.dev || w.dev[i] !== 3) hillsOn(w.R, tint, full, rnd, spot, items);
  } else if (b === B.MOUNTAIN) {
    rockOn(w, i, snow, rnd, spot, items);
  } else if (b === B.TUNDRA) {
    fellOn(w, i, snow, rnd, spot, items);
  } else if (b === B.MARSH) {
    items.push({ t: 'marsh', x: hx[i], y: hy[i], s: (rnd() * 1e9) >>> 0 });
  } else if (b === B.BEACH || b === B.ROCKS) {
    for (let k = b === B.ROCKS ? 2 + ((rnd() * 2) | 0) : full && rnd() < 0.15 ? 1 : 0; k > 0; k--) {
      const [x, y] = spot(0.5);
      items.push({ t: 'stone', snow, x, y, r: b === B.ROCKS ? 2.5 + rnd() * 3 : 1.8 + rnd() * 2 });
    }
  }
}
// The trees and bushes among items that stand off the fields and meadows (w.dev 1) and reach over one, and the tiles they reach over. The
// page draws the fields above the chunks, which would cut a crown off along the field's side (Kim, 30 Dec 2026).
const REACH: Partial<Record<Mark['t'], number[]>> = { broad: [10, 19], pine: [7, 23], shrub: [6, 7] }; // to either side and up, at sc 1
function overFields(w: World, items: Mark[]) {
  const tall: Mark[] = [],
    fields = new Set<number>();
  if (!w.dev) return { tall, fields };
  for (const it of items) {
    const reach = REACH[it.t];
    if (!reach) continue;
    const foot = hexAt(w, it.x, it.y);
    if (foot < 0 || w.dev[foot] === 1) continue;
    const sc = it.t === 'broad' || it.t === 'pine' ? it.sc : 1,
      side = reach[0] * sc,
      up = reach[1] * sc,
      had = tall.length;
    for (const x of [it.x - side, it.x, it.x + side])
      for (const y of [it.y, it.y - up / 2, it.y - up]) {
        const j = hexAt(w, x, y);
        if (j < 0 || w.dev[j] !== 1) continue;
        fields.add(j);
        if (tall.length === had) tall.push(it);
      }
  }
  return { tall, fields };
}
// Decorations for one chunk. Items come from every tile near the chunk, so objects that straddle
// a chunk edge are drawn identically on both sides.
// look: the rows' season looks, as bakeChunk's: a broadleaf tree in its season's leaves or bare, no flowers out of their season.
// share: the share of the decorations drawn, 1 for all of them (fewer). roads: the network they are kept off, the world's now if not given.
// over: asked, where trees reach over a field or meadow, for the canvas the page draws above those (draw/paths drawOver), to draw them there too.
// box: widened by the fields drawn over so (draw/paths widen).
// Generator: yields between its steps, as bakeChunk does.
function* decorateSteps(
  w: World,
  ctx: Ctx,
  l: number,
  cx: number,
  cy: number,
  S: Sprites,
  look: Looks = null,
  share = 1,
  roads?: Network,
  over?: () => Ctx,
  box?: M_draw_paths.Box,
) {
  if (l >= 2) return;
  const { R, HW, AP, COLS, ROWS, hx, hy, biome } = w;
  const lv = LV[l],
    sc = lv.scale,
    x0 = cx * lv.size,
    y0 = cy * lv.size,
    x1 = x0 + lv.size,
    y1 = y0 + lv.size;
  const full = l === 0,
    M = 36,
    items: Mark[] = [];
  const r0 = Math.max(0, Math.floor((y0 - M - R) / (1.5 * R)) - 1),
    r1 = Math.min(ROWS - 1, Math.ceil((y1 + M - R) / (1.5 * R)) + 1);
  const c0 = Math.max(0, Math.floor((x0 - M - AP) / HW) - 1),
    c1 = Math.min(COLS - 1, Math.ceil((x1 + M - AP) / HW) + 1);
  for (let row = r0; row <= r1; row++)
    for (let col = c0; col <= c1; col++) {
      const i = tileOn(w, col, row),
        b = w.trees && w.trees[i] > 0 && biome[i] < B.FOREST ? B.FOREST : biome[i]; // scrub drawn as wood (VB-091)
      if (hx[i] < x0 - M - R || hx[i] > x1 + M + R || hy[i] < y0 - M - R || hy[i] > y1 + M + R) continue;
      const from = items.length;
      marksOn(w, i, b, look, full, items);
      fewer(items, from, i, share);
    }
  const placed = placeItems(w, dryItems(w, items), [r0, r1, c0, c1], look, roads);
  ctx.setTransform(sc, 0, 0, sc, -x0 * sc, -y0 * sc);
  yield;
  yield* M_draw_marks.draw(ctx, placed, S, R, full, mulberry32);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (!over) return;
  const { tall, fields } = overFields(w, placed);
  if (!tall.length) return;
  const above = over();
  if (box) M_draw_paths.widen(box, w, fields, [-Infinity, -Infinity, Infinity, Infinity]);
  above.save();
  above.setTransform(sc, 0, 0, sc, -x0 * sc, -y0 * sc);
  M_draw_paths.panes(above, w, fields);
  above.clip();
  yield* M_draw_marks.draw(above, tall, S, R, full, mulberry32);
  above.restore();
}
// All of it at once.
function decorateChunk(...args: Parameters<typeof decorateSteps>) {
  for (const _ of decorateSteps(...args));
}

export type { LandSigns };
export { bakeWater, SEA_FINE, bakeChunk, groundAt, summit, decorateChunk, decorateSteps, LV, TEX };

// @sys gen [kernel]: assembly of the seeded archipelago's terrain, tile and region data, and the public ArchGen API
import type { World } from './types.ts';
import * as Grid from './world/grid.ts';
import { B, BIOMES } from './world/biomes.ts';
import { mulberry32, makeSimplex, fbm, smooth } from './gen/noise.ts';
import { COVER as BASE_COVER } from './gen/biomes.ts';
import * as M_gen_rivers from './gen/rivers.ts';
import * as M_gen_climate from './gen/climate.ts';
import * as M_gen_relief from './gen/relief.ts';
import * as M_gen_geology from './gen/geology.ts';
import * as M_gen_landmarks from './gen/landmarks.ts';
import * as M_gen_esker from './gen/esker.ts';
import * as M_gen_water from './gen/water.ts';
import * as M_gen_cover from './gen/cover.ts';
import { layersOf, slopeOf, coastal, julyOf, biomeOf, SOIL, VEG } from './world/terrain.ts';

const { DIR_EVEN, DIR_ODD, toAxial, hexDist } = Grid;
const SQ3 = Math.sqrt(3);

const SYL_A = ['Ska', 'Ul', 'Ve', 'Ar', 'Tor', 'Mal', 'Sig', 'Bre', 'Hal', 'Ost', 'Fje', 'Lun', 'Rå', 'Gry', 'Ny'];
const SYL_B = ['ra', 'vi', 'no', 'sa', 'ke', 'li', '', '', 'de'];
const SYL_C = ['holm', 'ö', 'skär', 'nes', 'vik', 'sund', 'ey', 'land', 'by'];

type CoverThresholds = typeof BASE_COVER;
// the options generate takes, each optional (the page's loader and editor, the tools and the tests pass some of them)
interface GenOptions {
  cover?: Partial<CoverThresholds>;
  R?: number;
  cols?: number;
  rows?: number;
  regionRadius?: number;
  landFrac?: number;
  // the map's outline: 'rect' (the default) or 'hex', a hexagon holding the same land as the cols by rows rectangle (world/grid outline)
  shape?: 'rect' | 'hex';
  lat?: number;
  // passes of erosion laid on the relief after the generator's own (the archipelago editor's Erosion buttons, page/editor)
  erosion?: { water?: number; wind?: number };
  airLayer?: number;
  // how much more the wind goes round land than over it, 1 (neutral air) up (gen/climate airflow)
  stability?: number;
  // the height model: 'noise', the generator's own relief (1.0 = 120 m), or 'provinces', plains, uplands and mountains (gen/relief,
  // 1.0 = 350 m)
  heightModel?: 'noise' | 'provinces';
  // the sea band along the border, in hex widths (gen.ts BORDER.tiles when not given, none on a small map; 0: none)
  border?: number;
  // the way the prevailing wind blows from, in compass degrees (0 north, 90 east); the seed's own when not given
  windFrom?: number;
}
// the height model of a world when the options name none (Kim, 17 Dec 2026: provinces)
const HEIGHT_MODEL = 'provinces';
// @tunable BORDER: the sea along the map's border (Kim, 19 Dec 2026): no land within `tiles` hex widths of the border (the rectangle's
// edge or the hexagon's, world/grid inside), and the sea there at least `depth` metres deep from halfway out to the border, as if the
// water past the border were deep sea. The sea floor is on the land's own scale (w.elev -1 is `metres` below the sea as +1 is `metres`
// above it). The noise is lowered before the sea level is set, so the land mass stays the asked share and the coast bends away by the
// terrain's own shape rather than along a straight line: by up to `lower` from `fade` hex widths further in, and by `sink` more across
// the band; once the relief is shaped, the floor in the band is held under 0 at its inner edge, falling to -`depth` halfway out (borderCap).
// A map under `from` tiles on its shorter side (the page's demo island, the tests' and tools' small islands) has no band: 8 tiles would
// take most of it.
const BORDER = { tiles: 8, depth: 30, fade: 6, lower: 0.15, sink: 0.5, from: 130 };
// The border band of a world: dist(x, y), map units inside its outline (world/grid inside: the rectangle's edge or the hexagon's,
// negative outside it); m, f: the band's and the fade's widths in map units (0 with no band: opt.border 0, or a small map, BORDER.from).
type Band = { dist: (x: number, y: number) => number; m: number; f: number };
function borderBand(o: { W: number; H: number; shape: 'rect' | 'hex' }, HW: number, opt: GenOptions): Band {
  const small = Math.min(opt.cols || 280, opt.rows || 200) < BORDER.from,
    tiles = opt.border !== undefined ? opt.border : small ? 0 : BORDER.tiles;
  return { dist: (x, y) => Grid.inside(o, x, y), m: tiles * HW, f: tiles > 0 ? BORDER.fade * HW : 0 };
}
// The sea floor's cap at (x, y) in w.elev units (Infinity beyond the band): 0 at the band's inner edge, falling smoothly to
// -depth/metres halfway out, and held there to the border and past it.
function borderCap(b: Band, x: number, y: number, metres: number) {
  const d = b.dist(x, y);
  return d >= b.m ? Infinity : -(BORDER.depth / metres) * (1 - smooth(b.m / 2, b.m, d));
}
// How much the noise at (x, y) is lowered toward the border band b before the sea level is set (BORDER lower, sink).
function bandLower(b: Band, x: number, y: number) {
  if (b.m <= 0) return 0;
  const d = b.dist(x, y);
  return BORDER.lower * (1 - smooth(b.m, b.m + b.f, d)) + BORDER.sink * (1 - smooth(b.m / 2, b.m, d));
}
// Caps the coarse relief z in the border band b once it is shaped (borderCap).
function capBand(z: Float32Array, g: { CW: number; CH: number; STEP: number }, b: Band, metres: number) {
  for (let k = 0; k < g.CW * g.CH; k++)
    z[k] = Math.min(z[k], borderCap(b, (k % g.CW) * g.STEP, ((k / g.CW) | 0) * g.STEP, metres));
}
// a hex patch of the regions that tile the world: its centre in axial coordinates, its tiles, its land tiles, and its label (land patches only)
type Region = { cq: number; cr: number; tiles: number; land: number; label?: number };

// The coarse relief's final shape, in place: in the provinces model its land's heights by province (gen/relief), then valleys cut and
// basins ponded (gen/climate shape, with the model's erosion), the whole kept off the map's border (BORDER). Returns the metres w.he 1
// stands for, above the sea and below it.
// @state w.heightModel,metres: 'noise' | 'provinces', number; the height model the world was raised by, and the metres w.he 1 stands for
// @notstock w.heightModel, w.metres: the generated world
// Also returns crest (layEskers).
function shapeRelief(
  elev: Float32Array,
  g: { CW: number; CH: number; STEP: number; S: number; HW: number },
  seed: number,
  opt: GenOptions,
  band: Band,
) {
  const provinces = (opt.heightModel || HEIGHT_MODEL) === 'provinces';
  const metres = provinces ? M_gen_relief.RELIEF.metres : M_gen_climate.CLIMATE.metres;
  if (provinces) M_gen_relief.provinces(elev, g, seed);
  const how = provinces ? M_gen_relief.RELIEF : undefined;
  M_gen_climate.shape(elev, g.CW, g.CH, opt.erosion, () => mulberry32(seed ^ 0xc11a7e), how, opt.windFrom, {
    layer: opt.airLayer,
    metres,
    stability: opt.stability,
  }); // the Wind passes follow the prevailing wind of the world's own air layer and stability
  if (band.m > 0) capBand(elev, g, band, metres); // held off the border, which the noise was lowered toward (bandLower)
  return { metres, crest: layEskers(elev, g, seed, band, metres) };
}
// The eskers laid into the finished relief (gen/esker), young ground the erosion has not worn, before the rivers, the moisture and the
// cover are read from it; kept a few tile widths inside the border's band. Returns crest: per coarse cell, how much ridge stands there.
function layEskers(
  elev: Float32Array,
  g: { CW: number; CH: number; STEP: number; S: number; HW: number },
  seed: number,
  band: Band,
  metres: number,
) {
  const R = g.HW / SQ3,
    W = (g.CW - 2) * g.STEP;
  let land = 0;
  for (let k = 0; k < elev.length; k++) if (elev[k] > 0) land++;
  const tiles = (land * g.STEP * g.STEP) / (g.HW * 1.5 * R),
    inside = (x: number, y: number) => band.dist(x, y) > band.m + 2 * g.HW;
  return M_gen_esker.lay(elev, { CW: g.CW, CH: g.CH, STEP: g.STEP, W, H: g.S, R, metres, seed }, tiles, inside).crest;
}
// What the biomes read for each land tile, hp: its height rank among the land tiles, or in the provinces model its height put on that
// scale (gen/relief heightRank). Sorts `land`.
function heightRanks(he: Float32Array, land: number[], hp: Float32Array, provinces: boolean) {
  if (provinces) for (const i of land) hp[i] = M_gen_relief.heightRank(he[i]);
  else
    land
      .sort((a, b) => he[a] - he[b])
      .forEach((i, r) => {
        hp[i] = r / Math.max(1, land.length - 1);
      });
}

// The biome of a land tile (gen/biomes COVER, which tells the order): p its height rank, m its moisture, slope metres a metre to its
// steepest neighbour, july its July mean, coast whether it touches water, sand the slow noise of the ground's sand (-1 to 1).
// byRank: the noise model's bands of height rank for the high ground in place of slope (its 120 m relief has no steep ground; the
// tests' probe islands were set on it).
function landCover(
  COVER: CoverThresholds,
  p: number,
  m: number,
  slope: number,
  july: number,
  coast: boolean,
  sand: number,
  byRank: boolean,
) {
  if (july < COVER.tundraJuly) return B.TUNDRA;
  if (byRank ? p > COVER.mountain : slope > COVER.rock) return B.MOUNTAIN;
  if (coast && p < COVER.shore) return m > COVER.shoreMarsh ? B.MARSH : sand > COVER.sand ? B.BEACH : B.ROCKS;
  if (byRank && p > COVER.upland) return m > COVER.uplandPine ? B.PINE : B.HILLS;
  if (!byRank && slope > COVER.hills && m < COVER.hillsDry) return B.HILLS;
  const up = !byRank && p > COVER.upland;
  if (m < COVER.heath) return B.HEATH;
  if (m < COVER.meadow) return up ? B.PINE : B.MEADOW;
  if (m < COVER.forest) return up ? B.PINE : B.FOREST;
  return p < COVER.marshLow && m > COVER.marshWet ? B.MARSH : B.PINE;
}

// The cover of every tile: water's by its kind and its distance from land; a land tile's biome by its July mean, slope, height rank,
// moisture (hm, written here: a little wetter on the coast and drier with height) and, on the coast, a slow noise of the ground's sand
// (its own stream, so the other draws stay as they were); and its layers, soil and vegetation (world/terrain), as that biome lays them.
type CoverWorld = Pick<
  World,
  'N' | 'nb' | 'he' | 'hp' | 'hm' | 'water' | 'ocean' | 'landDist' | 'hx' | 'hy' | 'metres' | 'lat'
> &
  Pick<World, 'ROWS' | 'COLS'> & { S: number; heightModel: boolean };
// ridge(x, y): how much of an esker stands at a map point (gen/esker), its crest laid with gravel under open pine heath.
function layCover(t: CoverWorld, COVER: CoverThresholds, seed: number, ridge: (x: number, y: number) => number) {
  const { N, hp, hm, water, ocean, landDist, hx, hy, S } = t,
    provinces = t.heightModel,
    w = { ...t, heightModel: provinces ? ('provinces' as const) : ('noise' as const) },
    biome = new Uint8Array(N),
    soil = new Uint8Array(N),
    veg = new Uint8Array(N),
    nSand = makeSimplex(mulberry32(seed ^ 0x5a4d));
  for (let i = 0; i < N; i++) {
    if (water[i]) {
      biome[i] = !ocean[i] ? B.LAKE : landDist[i] <= 2 ? B.SHALLOW : landDist[i] <= 12 ? B.SEA : B.DEEP;
      continue;
    }
    const coast = coastal(w, i),
      p = hp[i],
      slope = slopeOf(w, i),
      m = Math.max(0, Math.min(1, hm[i] + (coast ? 0.05 : 0) - p * 0.15));
    hm[i] = m;
    const sand = coast ? fbm(nSand, (hx[i] / S) * 6, (hy[i] / S) * 6, 2) : 0;
    biome[i] = landCover(COVER, p, m, slope, julyOf(w, i), coast, sand, !provinces);
    [soil[i], veg[i]] = layersOf(biome[i], provinces ? slope > COVER.hills : p > COVER.upland);
    if (ridge(hx[i], hy[i]) > ESKER_CREST && soil[i] !== SOIL.ROCK) {
      soil[i] = SOIL.GRAVEL;
      veg[i] = VEG.SHRUB;
      biome[i] = biomeOf({ ...w, soil, veg }, i);
    }
  }
  return { biome, soil, veg };
}

// How much of an esker's ridge must stand at a tile's centre for its crest's gravel to lie there (gen/esker crest).
const ESKER_CREST = 0.7;
// The region lattice: its two basis vectors (axial) and the regions' radius.
type Lattice = { v1q: number; v1r: number; v2q: number; v2r: number; RR: number };
// The cell of the region lattice L that holds axial tile (aq, ar), searched about its lattice coordinates (fa, fb): [a, b, cq, cr].
function regionCell(L: Lattice, aq: number, ar: number, fa: number, fb: number) {
  const { v1q, v1r, v2q, v2r, RR } = L;
  let best: [number, number, number, number] | null = null;
  for (let da = -1; da <= 2 && !best; da++)
    for (let db = -1; db <= 2; db++) {
      const a = Math.floor(fa) + da,
        b = Math.floor(fb) + db;
      const cq = a * v1q + b * v2q,
        cr = a * v1r + b * v2r;
      if (hexDist(aq, ar, cq, cr) <= RR) {
        best = [a, b, cq, cr];
        break;
      }
    }
  if (best === null) throw new Error(`no region of radius ${RR} covers tile (${aq}, ${ar})`);
  return best;
}
// ---- stones: every meadow tile has at least 30; up to +100 more next to hills, fading to nothing beyond 2 tiles ----
function layStones(
  { N, nb, biome, hx, hy }: { N: number; nb: Int32Array; biome: Uint8Array; hx: Float32Array; hy: Float32Array },
  macro: Float32Array,
  csample: (arr: Float32Array, x: number, y: number) => number,
  seed: number,
) {
  const stones = new Uint8Array(N),
    hillDist = new Uint8Array(N).fill(9),
    hq: number[] = [];
  for (let i = 0; i < N; i++)
    if (biome[i] === B.HILLS) {
      hillDist[i] = 0;
      hq.push(i);
    }
  for (let h = 0; h < hq.length; h++) {
    const i = hq[h];
    if (hillDist[i] >= 3) continue;
    for (let d = 0; d < 6; d++) {
      const j = nb[i * 6 + d];
      if (j >= 0 && hillDist[j] > hillDist[i] + 1) {
        hillDist[j] = hillDist[i] + 1;
        hq.push(j);
      }
    }
  }
  for (let i = 0; i < N; i++) {
    if (biome[i] !== B.MEADOW) continue;
    stones[i] = M_gen_cover.meadowStones(seed, i, csample(macro, hx[i], hy[i]), hillDist[i]);
  }
  return stones;
}
// The map's outline and grid (Kim, 19 Dec 2026): a rectangle of the asked cols by rows, or a hexagon on a taller grid with that
// rectangle's area inside it (world/grid hexGrid). landShare: the asked rectangle's share of the grid, which the share of land is of,
// so that a hexagon holds the same land mass as the rectangle.
function outlineOf(opt: GenOptions, R: number) {
  const shape: 'rect' | 'hex' = opt.shape === 'hex' ? 'hex' : 'rect',
    asked = { cols: opt.cols || 280, rows: opt.rows || 200 },
    grid = shape === 'hex' ? Grid.hexGrid(asked.cols, asked.rows, R) : asked,
    area = (g: { cols: number; rows: number }) => (g.cols + 0.5) * (1.5 * (g.rows - 1) + 2);
  return { shape, COLS: grid.cols, ROWS: grid.rows, landShare: area(asked) / area(grid) };
}
// How far map point x, y lies inside the outline, as a share of the map across (0 at the edge, 1/2 in the middle): the land falls
// away toward the edge by it. The rectangle's is by its width across and its height down.
function edgeShare(o: { W: number; H: number; shape: 'rect' | 'hex' }, x: number, y: number) {
  if (o.shape === 'hex') return Grid.inside(o, x, y) / (2 * Grid.hexInner(o));
  const nx = x / o.W,
    ny = y / o.H;
  return Math.min(nx, 1 - nx, ny, 1 - ny);
}
// The coarse relief h falls away toward the map's edge, by the share e inside it (edgeShare); outside a hexagon's outline it is open sea.
function fallAway(h: number, e: number, shape: 'rect' | 'hex') {
  const v = h * 0.9 - (1 - smooth(0.0, 0.17, e)) * 0.55;
  return shape === 'hex' && e < 0 ? Math.min(v, -0.6) : v;
}
// Each tile's steps to the nearest land tile (0 on land, 999 if none), outward from the land over the neighbours.
function landDistance(N: number, nb: Int32Array, water: Uint8Array) {
  const landDist = new Int16Array(N).fill(999),
    q2: number[] = [];
  for (let i = 0; i < N; i++)
    if (!water[i]) {
      landDist[i] = 0;
      q2.push(i);
    }
  for (let h = 0; h < q2.length; h++) {
    const i = q2[h];
    for (let d = 0; d < 6; d++) {
      const j = nb[i * 6 + d];
      if (j >= 0 && landDist[j] > landDist[i] + 1) {
        landDist[j] = landDist[i] + 1;
        q2.push(j);
      }
    }
  }
  return landDist;
}
function* generate(seed: number, opt: GenOptions = {}) {
  // opt.cover: thresholds that replace COVER's for this world (the tests' probe islands keep the open island's, tests/lib/probe.js)
  const COVER = opt.cover ? { ...BASE_COVER, ...opt.cover } : BASE_COVER;
  const R = opt.R || 28,
    { shape, COLS, ROWS, landShare } = outlineOf(opt, R),
    RR = opt.regionRadius || 7;
  const HW = SQ3 * R,
    AP = (SQ3 / 2) * R;
  const W = Math.ceil(HW * (COLS + 0.5)),
    H = Math.ceil(1.5 * R * (ROWS - 1) + 2 * R);
  const KS = W / 3264, // relative to the first prototype, for features tuned in map units
    band = borderBand({ W, H, shape }, HW, opt);
  const rand = mulberry32(seed);
  const n1 = makeSimplex(rand),
    n2 = makeSimplex(rand),
    n3 = makeSimplex(rand),
    n4 = makeSimplex(rand);
  const STEP = 16,
    CW = Math.ceil(W / STEP) + 2,
    CH = Math.ceil(H / STEP) + 2,
    CN = CW * CH;
  const S = H;
  const h0 = new Float32Array(CN),
    wxa = new Float32Array(CN),
    wya = new Float32Array(CN);
  for (let cy = 0; cy < CH; cy++) {
    for (let cx = 0; cx < CW; cx++) {
      const x = cx * STEP,
        y = cy * STEP,
        u = x / S,
        v = y / S;
      const wx = fbm(n2, u * 1.4 + 11.3, v * 1.4 - 4.1, 2) * 0.2;
      const wy = fbm(n2, u * 1.4 - 7.7, v * 1.4 + 9.2, 2) * 0.2;
      // warp bends the coastlines; applying it fully to fine octaves would smear them into streaks
      let h = 0,
        a = 1,
        f = 2.3,
        t = 0;
      for (let o = 0; o < 8; o++) {
        const wk = o < 3 ? 1 : 0.12;
        h += a * n1((u + wx * wk) * f, (v + wy * wk) * f);
        t += a;
        a *= 0.5;
        f *= 2.03;
      }
      h /= t;
      const e = edgeShare({ W, H, shape }, x, y);
      const k = cy * CW + cx;
      h0[k] = fallAway(h, e, shape) - bandLower(band, x, y);
      wxa[k] = wx;
      wya[k] = wy;
    }
  }
  yield 0.3;
  const sorted = Float32Array.from(h0).sort();
  const landFrac = (opt.landFrac || 0.36) * landShare;
  const sea = sorted[Math.floor((1 - landFrac) * CN)];
  const hf = new Float32Array(CN);
  let mx = -Infinity,
    mn = Infinity;
  for (let k = 0; k < CN; k++) {
    const land = smooth(sea, sea + 0.14, h0[k]);
    let m = 0;
    if (land > 0) {
      const cx = k % CW,
        cy = (k / CW) | 0,
        u = (cx * STEP) / S,
        v = (cy * STEP) / S;
      const mm = smooth(0.2, 0.5, fbm(n3, u * 1.5 + 40, v * 1.5 + 40, 3));
      if (mm > 0) {
        let sr = 0,
          a = 1,
          f = 4.2,
          t = 0,
          wt = 1;
        for (let o = 0; o < 6; o++) {
          const wk = o < 2 ? 1 : 0.15;
          let r = 1 - Math.abs(n3((u + wxa[k] * wk) * f, (v + wya[k] * wk) * f));
          r *= r;
          r *= wt;
          wt = Math.min(1, r * 1.6);
          sr += a * r;
          t += a;
          a *= 0.5;
          f *= 2.1;
        }
        m = (mm * sr) / t;
      }
    }
    const v = h0[k] + land * (m * 0.5 + 0.03);
    hf[k] = v;
    if (v > mx) mx = v;
    if (v < mn) mn = v;
  }
  yield 0.55;
  const elev = new Float32Array(CN);
  for (let k = 0; k < CN; k++) {
    const v = hf[k];
    elev[k] = v >= sea ? Math.pow((v - sea) / (mx - sea), 0.9) : -Math.pow((sea - v) / (sea - mn), 0.7);
  }
  const provinces = (opt.heightModel || HEIGHT_MODEL) === 'provinces',
    { metres, crest } = shapeRelief(elev, { CW, CH, STEP, S: H, HW }, seed, opt, band);
  const moist = new Float32Array(CN),
    macro = new Float32Array(CN);
  for (let cy = 0; cy < CH; cy++) {
    for (let cx = 0; cx < CW; cx++) {
      const k = cy * CW + cx;
      const u = (cx * STEP) / S,
        v = (cy * STEP) / S;
      moist[k] = 0.5 + 0.8 * fbm(n4, u * 2.6 + 70, v * 2.6 - 30, 4);
      macro[k] = 0.5 + 0.9 * fbm(n4, u * 9 + 3, v * 9 + 8, 3);
    }
  }
  const csample = (arr: Float32Array, x: number, y: number) => Grid.csample({ STEP, CW, CH }, arr, x, y);
  yield 0.75;

  // ---- tiles ----
  const N = COLS * ROWS;
  const hx = new Float32Array(N),
    hy = new Float32Array(N),
    he = new Float32Array(N),
    hm = new Float32Array(N);
  const water = new Uint8Array(N),
    hrnd = new Float32Array(N),
    nb = new Int32Array(N * 6);
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      const i = row * COLS + col;
      hx[i] = HW * (col + 0.5 * (row & 1)) + AP;
      hy[i] = 1.5 * R * row + R;
      let s = 2 * csample(elev, hx[i], hy[i]);
      for (let d = 0, a = Math.PI / 6; d < 6; d++, a += Math.PI / 3)
        s += csample(elev, hx[i] + Math.cos(a) * R * 0.6, hy[i] + Math.sin(a) * R * 0.6);
      he[i] = Math.min(s / 8, borderCap(band, hx[i], hy[i], metres)); // no land tile in the border band (BORDER)
      const u = hx[i] / S,
        v = hy[i] / S;
      hm[i] = csample(moist, hx[i], hy[i]) + 0.14 * fbm(n4, u * 30 + 5, v * 30 - 9, 2);
      water[i] = he[i] <= 0 ? 1 : 0;
      hrnd[i] = rand();
      const dirs = row & 1 ? DIR_ODD : DIR_EVEN;
      for (let d = 0; d < 6; d++) {
        const c2 = col + dirs[d][0],
          r2 = row + dirs[d][1];
        nb[i * 6 + d] = c2 >= 0 && c2 < COLS && r2 >= 0 && r2 < ROWS ? r2 * COLS + c2 : -1;
      }
    }
  }
  // Drop single-tile ponds and specks: they read as noise at this scale.
  for (let i = 0; i < N; i++) {
    let same = 0,
      tot = 0;
    for (let d = 0; d < 6; d++) {
      const j = nb[i * 6 + d];
      if (j >= 0) {
        tot++;
        if (water[j] === water[i]) same++;
      }
    }
    if (tot === 6 && same === 0 && !(water[i] && band.dist(hx[i], hy[i]) < band.m)) {
      water[i] = 1 - water[i];
      he[i] = water[i] ? -0.01 : 0.01;
    }
  }
  const ocean = new Uint8Array(N),
    q: number[] = [];
  for (let i = 0; i < N; i++) {
    const row = (i / COLS) | 0,
      col = i % COLS;
    if (water[i] && (row === 0 || col === 0 || row === ROWS - 1 || col === COLS - 1)) {
      ocean[i] = 1;
      q.push(i);
    }
  }
  for (let h = 0; h < q.length; h++) {
    const i = q[h];
    for (let d = 0; d < 6; d++) {
      const j = nb[i * 6 + d];
      if (j >= 0 && water[j] && !ocean[j]) {
        ocean[j] = 1;
        q.push(j);
      }
    }
  }
  const landDist = landDistance(N, nb, water);
  const landIdx: number[] = [],
    hp = new Float32Array(N);
  for (let i = 0; i < N; i++) if (!water[i]) landIdx.push(i);
  // moisture, noise so far, is dealt out again by the rain of the seed's wind (gen/climate)
  const air = { layer: opt.airLayer, metres, windFrom: opt.windFrom, stability: opt.stability }; // the wind's options (gen/climate tiles)
  const { drain, ...climate } = M_gen_climate.tiles(
    { elev, CW, CH, csample, hx, hy, hm, N, land: landIdx, HW, STEP, ...air },
    mulberry32(seed ^ 0xc11a7e),
  );
  heightRanks(he, landIdx, hp, provinces);
  const lat = typeof opt.lat === 'number' ? opt.lat : 59,
    { biome, soil, veg } = layCover(
      { N, nb, he, hp, hm, water, ocean, landDist, hx, hy, S, metres, lat, ROWS, COLS, heightModel: provinces },
      COVER,
      seed,
      (x: number, y: number) => csample(crest, x, y),
    );

  // ---- trees: a count per forest tile, +-20% around 60 (broadleaf) or 80 (pine) at full cover ----
  const trees = new Float32Array(N),
    treesMax = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    if (biome[i] !== B.FOREST && biome[i] !== B.PINE) continue;
    trees[i] = treesMax[i] = M_gen_cover.fullTrees(seed, i, biome[i]);
  }

  const stones = layStones({ N, nb, biome, hx, hy }, macro, csample, seed);
  const rivers = M_gen_rivers.lay({ N, nb, he, water, ocean, soil, R, COLS, ROWS, AP, CW, STEP, drain }, seed);

  // ---- regions: hexagonal patches of radius RR (3RR(RR+1)+1 tiles) that tile the plane exactly ----
  const v1q = RR + 1,
    v1r = RR,
    v2q = -RR,
    v2r = 2 * RR + 1,
    det = v1q * v2r - v2q * v1r;
  const region = new Int32Array(N),
    regKey = new Map<string, number>(),
    regions: Region[] = [];
  for (let i = 0; i < N; i++) {
    const [aq, ar] = toAxial(i % COLS, (i / COLS) | 0);
    const fa = (aq * v2r - ar * v2q) / det,
      fb = (v1q * ar - v1r * aq) / det;
    const best = regionCell({ v1q, v1r, v2q, v2r, RR }, aq, ar, fa, fb);
    const key = best[0] + ',' + best[1];
    let id = regKey.get(key);
    if (id === undefined) {
      id = regions.length;
      regKey.set(key, id);
      regions.push({ cq: best[2], cr: best[3], tiles: 0, land: 0 });
    }
    region[i] = id;
    regions[id].tiles++;
    if (!water[i]) regions[id].land++;
  }
  // number land regions in reading order of their centres, so labels are stable and meaningful
  const order = regions
    .map((r, id) => id)
    .filter((id) => regions[id].land > 0)
    .sort((a, b) => regions[a].cr - regions[b].cr || regions[a].cq - regions[b].cq);
  order.forEach((id, k) => {
    regions[id].label = k + 1;
  });

  const name =
    SYL_A[(rand() * SYL_A.length) | 0] + SYL_B[(rand() * SYL_B.length) | 0] + SYL_C[(rand() * SYL_C.length) | 0];
  const ground = M_gen_geology.lay({ N, nb, hx, hy, hp, hm, water, biome, river: rivers.river, W, H, R, seed });
  const landmark = M_gen_landmarks.lay({ N, nb, water, soil, veg, hm, hp, river: rivers.river, seed });
  // @state w.lat: number; the world's latitude, degrees north at its middle row: the climate it was made in (sim/climate CLIMATE.worlds,
  //   VB-807), not drawn from the seed, so a seed's island is the same in every climate; 59, the middle world's, where none is given
  // @notstock w.lat: the generated world
  // @state w.seed,name: number, string; the generator seed and the map's name
  // @notstock w.seed, w.name: the generated world
  // @state w.shape: 'rect' | 'hex'; the map's outline (world/grid inside): a hexagon's tiles outside it are open sea
  // @notstock w.shape: the generated world
  // @state w.R,COLS,ROWS,RR: numbers; hex circumradius (map units), grid columns, grid rows, region radius (tiles)
  // @notstock w.R, w.COLS, w.ROWS, w.RR: the generated world
  // @state w.W,H,HW,AP: numbers; map width and height, hex width and hex apothem (map units)
  // @notstock w.W, w.H, w.HW, w.AP: the generated world
  // @state w.N,STEP,CW,CH,KS: numbers; tile count COLS*ROWS, coarse-grid step (map units), coarse grid size, scale vs the first prototype
  // @notstock w.N, w.STEP, w.CW, w.CH, w.KS: the generated world
  // @state w.elev,macro: Float32Array per coarse cell (CW*CH); elevation, 0..1 land and -1..0 sea floor on one scale (w.metres a unit,
  //   up or down), tint (the map's colours, the light of the relief and the distance to the land are the page's paint, draw/paint, VB-1504)
  // @notstock w.elev, w.macro: the generated world
  // @state w.hx,hy: Float32Array per tile; tile centre in map units
  // @notstock w.hx, w.hy: the generated world
  // @state w.he,hp,hm: Float32Array per tile; elevation (<=0 water), land elevation rank 0..1, moisture 0..1
  // @notstock w.he, w.hp, w.hm: the generated world
  // @state w.wind,rain,shelter,airLayer,airStability,flow,pressure: the seed's wind, a unit [x, y]; per tile rain, shelter 0..1 (0 on
  //   water); the air layer's depth (m) and stability (options); per tile wind x, y in open winds, pressure hPa (gen/climate tiles)
  // @notstock w.wind, w.rain, w.shelter, w.airLayer, w.airStability, w.flow, w.pressure: the generated world
  // @state w.biome: Uint8Array per tile; B.* code, worked out from the layers below (world/terrain biomeOf)
  // @notstock w.biome: the generated world
  // @state w.water,ocean: Uint8Array per tile; 1 = water, 1 = open sea (0 for lakes)
  // @notstock w.water, w.ocean: the generated world
  // @state w.hrnd: Float32Array per tile; fixed random number 0..1
  // @notstock w.hrnd: the generated world
  // @state w.landDist: Int16Array per tile; steps to the nearest land tile (0 on land, 999 if none)
  // @notstock w.landDist: the generated world
  // @state w.nb: Int32Array, 6 per tile; neighbour tile indexes in direction order, -1 off the map
  // @notstock w.nb: the generated world
  // @state w.region: Int32Array per tile; index into w.regions
  // @notstock w.region: the generated world
  // @state w.regions[]: {cq, cr, tiles, land, label}; hex patch centre, tile count, land tile count, 1.. label for land regions
  // @notstock w.regions: the generated world
  // @state w.trees,treesMax: Float32Array, Uint8Array per tile; trees standing and at full cover (forest tiles only, 0 elsewhere)
  // @state w.stones: Uint8Array per tile; stones on meadow tiles, 30..255 (few < 85, some < 170, many above); 0 elsewhere and on fields
  return {
    seed,
    lat,
    heightModel: provinces ? 'provinces' : 'noise',
    metres,
    name,
    shape,
    R,
    COLS,
    ROWS,
    RR,
    W,
    H,
    HW,
    AP,
    N,
    STEP,
    CW,
    CH,
    KS,
    elev,
    macro,
    hx,
    hy,
    he,
    hp,
    hm,
    ...climate,
    biome,
    soil,
    veg,
    water,
    ocean,
    hrnd,
    nb,
    landDist,
    region,
    regions,
    trees,
    treesMax,
    stones,
    landmark,
    ...rivers,
    ...ground,
    ...M_gen_water.lay({ N, nb, he, hm, water, ocean, biome, soil, river: rivers.river, rock: ground.rock }, metres),
  };
}

export { generate, BIOMES, BASE_COVER as COVER };
const ArchGen = { generate, BIOMES, COVER: BASE_COVER };
type ArchGenAPI = typeof ArchGen;
declare global {
  var ArchGen: ArchGenAPI;
}

if (typeof globalThis !== 'undefined') globalThis.ArchGen = ArchGen; // the page script reads it (VB-374)

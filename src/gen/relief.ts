// @sys gen/relief [kernel]: the "provinces" height model of a generated world (Kim, 17 Dec 2026): plains, uplands and mountains as
// large patches with heights of their own, in place of the noise's own relief; the coastline is the noise's, so the land stays where it was
import { mulberry32, makeSimplex, fbm, ridged, smooth } from './noise.ts';
// ===== Terrain provinces =====
// The land is split by a slow noise, ranked over the land cells, into `share` of plains, uplands and mountains (Kim: 50/40/10), blended
// over `blend` of the rank at each border. Each has its heights in metres: plains a gentle `plains` (squared noise: mostly low), uplands
// rolling `uplands` and rising towards their middle, mountains `mountains` from ridged noise and rising towards theirs. The model is
// Höga kusten, the Swedish archipelago with mountains: Skuleberget 295 m, Skuleskogen 280 m (Kim: 350 m at most). Land may not rise
// more steeply from the sea than `slope` of its class (metres a metre), so plains meet the sea in flat shores and mountains in cliffs,
// and a small island cannot hold a whole mountain. `metres`: what w.he 1 stands for in this model. `scale`: the patches' size (cycles
// over the map's height); `rounds`, `k`: the stronger erosion the steep relief takes (gen/climate erode, CLIMATE's are for the noise's).
const RELIEF = {
  share: [0.5, 0.4, 0.1],
  blend: 0.12,
  plains: [2, 20],
  uplands: [30, 100],
  mountains: [120, 350],
  slope: [0.03, 0.12, 0.4],
  scale: 2.2,
  metres: 350,
  rounds: 40,
  k: 0.03,
};
// @tunable LAYOUT: where the mountains form (Kim, 20 Dec 2026; the archipelago editor's "Mountains form"). The provinces are ranked by
// the slow noise plus `pull` times a pull field of 0 to 1 over the map, so the uplands and mountains gather where it is high and the
// shares hold whatever the layout: 'normal' none (the noise alone), 'core' the land nearest the map's middle, 'rim' the land nearest
// its edge, 'arch' a curved belt `width` wide (map heights) through the middle, bending round a centre `radius` off it in a direction
// the seed picks.
const LAYOUT = { pull: 2.5, arch: { radius: 0.9, width: 0.12 } };
type Layout = 'normal' | 'core' | 'rim' | 'arch';
const LAYOUTS: Layout[] = ['normal', 'core', 'rim', 'arch'];
// the shape of a world's relief the options may ask for: the provinces' shares (plains, uplands, mountains; RELIEF.share when not
// given) and where the mountains form (LAYOUT)
type ReliefShape = { share?: number[]; layout?: Layout };
// The shares asked for, made whole: none below 0, uplands and mountains together at most the land, plains the rest.
function sharesOf(share?: number[]) {
  if (!share) return RELIEF.share;
  const m = Math.max(0, Math.min(1, share[2] || 0)),
    u = Math.max(0, Math.min(1 - m, share[1] || 0));
  return [1 - u - m, u, m];
}
// The pull field of a layout at a cell's map position u, v (map heights; the map is `wide` map heights across), 0 to 1. a: the
// arch's direction in radians.
function pullOf(layout: Layout, u: number, v: number, wide: number, a: number) {
  const dx = u - wide / 2,
    dy = v - 0.5;
  if (layout === 'core') return Math.max(0, 1 - Math.hypot(dx, dy) / Math.hypot(wide / 2, 0.5));
  if (layout === 'rim') return 1 - Math.min(u, wide - u, v, 1 - v) / Math.min(wide / 2, 0.5);
  if (layout === 'arch') {
    const { radius: r, width: s } = LAYOUT.arch,
      d = Math.hypot(dx - r * Math.cos(a), dy - r * Math.sin(a)) - r;
    return Math.exp(-(d * d) / (2 * s * s));
  }
  return 0;
}
const CHAMFER = [
  [-1, 0, 1],
  [0, -1, 1],
  [-1, -1, Math.SQRT2],
  [1, -1, Math.SQRT2],
];

// Each cell's distance to the nearest water cell (z <= 0), in cells: a two-pass chamfer.
function shoreDistance(z: Float32Array, CW: number, CH: number) {
  const N = CW * CH,
    D = new Float32Array(N).fill(1e9);
  for (let k = 0; k < N; k++) if (z[k] <= 0) D[k] = 0;
  for (const dir of [1, -1])
    for (let i = 0; i < N; i++) {
      const k = dir > 0 ? i : N - 1 - i,
        x = k % CW,
        y = (k / CW) | 0;
      for (const [dx, dy, c] of CHAMFER) {
        const X = x + dx * dir,
          Y = y + dy * dir;
        if (X < 0 || Y < 0 || X >= CW || Y >= CH) continue;
        const v = D[Y * CW + X] + c;
        if (v < D[k]) D[k] = v;
      }
    }
  return D;
}

// The rank of each land cell (z > 0) by a slow noise and the layout's pull (LAYOUT), 0 to 1 over the land: which province it lies in.
// u, v: a cell's map position over the map's height; pull: the layout's field there.
function provinceRank(
  z: Float32Array,
  CW: number,
  CH: number,
  uv: (k: number) => number[],
  n: ReturnType<typeof makeSimplex>,
  pull: (u: number, v: number) => number,
) {
  const land: number[] = [],
    pv = new Float32Array(CW * CH),
    rank = new Float32Array(CW * CH);
  for (let k = 0; k < CW * CH; k++)
    if (z[k] > 0) {
      const [u, v] = uv(k);
      pv[k] = fbm(n, u * RELIEF.scale + 3, v * RELIEF.scale - 7, 3) + LAYOUT.pull * pull(u, v);
      land.push(k);
    }
  land.sort((a, b) => pv[a] - pv[b] || a - b);
  land.forEach((k, i) => (rank[k] = i / Math.max(1, land.length - 1)));
  return { land, rank };
}

// Rewrites the land of z (the coarse relief, CW by CH cells STEP map units apart, land above 0) with the provinces' heights, in w.he
// units (RELIEF.metres to 1); the sea is left as it is. S: the map's height in map units; HW: a hex's width (150 m); seed: the world's;
// shape: the shares and layout asked for (ReliefShape).
function provinces(
  z: Float32Array,
  g: { CW: number; CH: number; STEP: number; S: number; HW: number },
  seed: number,
  shape: ReliefShape = {},
) {
  const R = RELIEF,
    { CW, CH } = g,
    rand = mulberry32(seed ^ 0x9e0c5),
    np = makeSimplex(rand),
    nd = makeSimplex(rand),
    nr = makeSimplex(rand),
    // drawn after the noises, so a world asked for no layout is raised as before
    dir = mulberry32(seed ^ 0xa7c4)() * 2 * Math.PI,
    layout = shape.layout || 'normal',
    wide = (CW * g.STEP) / g.S,
    share = sharesOf(shape.share),
    // no blend at a border with no land on one side of it, so a province asked for none is not blended in
    bl1 = share[0] > 0 && share[0] < 1 ? R.blend : 0,
    bl2 = share[2] > 0 && share[2] < 1 ? R.blend : 0,
    cellM = (g.STEP / g.HW) * 150,
    uv = (k: number) => [((k % CW) * g.STEP) / g.S, (((k / CW) | 0) * g.STEP) / g.S],
    D = shoreDistance(z, CW, CH),
    { land, rank } = provinceRank(z, CW, CH, uv, np, (u, v) => pullOf(layout, u, v, wide, dir)),
    t1 = share[0],
    t2 = share[0] + share[1],
    step = (t: number, bl: number, q: number) =>
      bl > 0 ? smooth(t - bl, t + bl, q) : t <= 0 || (t < 1 && q >= t) ? 1 : 0,
    span = (r: number[], f: number) => r[0] + (r[1] - r[0]) * f;
  for (const k of land) {
    const [u, v] = uv(k),
      q = rank[k],
      a = step(t1, bl1, q), // 0 on the plains, 1 from the uplands on
      b = share[2] > 0 ? step(t2, bl2, q) : 0, // 1 in the mountains
      wU = t2 > t1 ? Math.max(0, Math.min(1, (q - t1) / (t2 - t1))) : 0,
      wM = t2 < 1 ? Math.max(0, Math.min(1, (q - t2) / (1 - t2))) : 0,
      fP = 0.5 + 0.5 * fbm(nd, u * 18, v * 18, 3),
      fU = 0.5 + 0.5 * fbm(nd, u * 9 + 50, v * 9, 5),
      fM = ridged(nr, u * 7, v * 7, 6);
    const h =
        span(R.plains, fP * fP) * (1 - a) +
        span(R.uplands, 0.45 * wU + 0.55 * fU) * (a - b) +
        span(R.mountains, Math.min(1, 0.45 * Math.sqrt(wM) + 0.75 * fM)) * b,
      steep = R.slope[0] * (1 - a) + R.slope[1] * (a - b) + R.slope[2] * b;
    z[k] = Math.min(h, 1 + D[k] * cellM * steep) / R.metres;
  }
}

// What the biomes read for a land tile of this model, in place of its height rank (gen.ts hp): its height in metres put on the rank's
// scale at the rank thresholds of gen/biomes COVER, so shore and upland fall at fixed heights (6 and 60 m; the marks above
// keep the scale smooth to the top: bare rock goes by slope and tundra by the July mean, not by height). `marks`: [metres, p].
const MARKS = [
  [0, 0],
  [6, 0.16],
  [60, 0.76],
  [160, 0.9],
  [300, 0.975],
  [350, 1],
];
function heightRank(he: number) {
  const m = Math.max(0, he) * RELIEF.metres;
  for (let i = 1; i < MARKS.length; i++)
    if (m <= MARKS[i][0]) {
      const [m0, p0] = MARKS[i - 1],
        [m1, p1] = MARKS[i];
      return p0 + ((p1 - p0) * (m - m0)) / (m1 - m0);
    }
  return 1;
}

export type { Layout, ReliefShape };
export { RELIEF, LAYOUT, LAYOUTS, MARKS, sharesOf, shoreDistance, provinces, heightRank };

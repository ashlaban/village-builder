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
// shares hold whatever the layout. Map scale: 'normal' none (the noise alone); 'core' the land nearest the map's middle; 'rim' the land
// nearest its edge; 'arch' a curved belt `arch.width` wide (map heights) through the middle, round a centre `arch.radius` behind it,
// bulging toward the direction; 'spine' one straight range `spine` wide through the middle, running along the direction; 'tilt' high
// on the direction's side of the map, falling to the other; 'rift' a lowland valley `rift` wide through the middle along the
// direction, high ground either side. Each island's own: 'inland' its interior, by the distance to the shore over the farthest any
// land lies from it; 'coast' a belt along its shores, `coast.at` coarse cells (some 115 m each) inland and
// `coast.width` wide, as far in as mountains may rise from the sea no steeper than RELIEF.slope (so mostly uplands unless
// the shores are let rise more steeply, ReliefShape steep), broken where a noise `gaps` cycles over the map's height falls below 0, so
// the interiors drain to the sea through the gaps rather than pond behind an unbroken wall into lakes. 'scattered': no pull, but the
// ranking noise `scattered` times finer, so many small massifs. The direction is a compass bearing the options give (ReliefShape dir), else the seed's own.
const LAYOUT = {
  pull: 2.5,
  arch: { radius: 0.9, width: 0.12 },
  spine: 0.12,
  rift: 0.1,
  coast: { at: 4, width: 2, gaps: 6 },
  scattered: 3,
};
type Layout = 'normal' | 'core' | 'rim' | 'arch' | 'spine' | 'tilt' | 'rift' | 'inland' | 'coast' | 'scattered';
const LAYOUTS: Layout[] = ['normal', 'core', 'rim', 'arch', 'spine', 'tilt', 'rift', 'inland', 'coast', 'scattered'];
// the layouts that go by a direction (LAYOUT)
const DIRECTED: Layout[] = ['arch', 'spine', 'tilt', 'rift'];
// the shape of a world's relief the options may ask for: the provinces' shares (plains, uplands, mountains; RELIEF.share when not
// given), where the mountains form (LAYOUT), the direction of a directed layout, in compass degrees (0 north, 90 east; the seed's
// own when not given), and how much more steeply than RELIEF.slope uplands and mountains may rise from the sea (1, the default, as
// RELIEF.slope; plains keep their flat shores)
// downs: whether a stretch of its coast stands high as chalk cliffs over the sea (gen/downs; the seed's own word when not given).
type ReliefShape = { share?: number[]; layout?: Layout; dir?: number; steep?: number; downs?: boolean };
// The shares asked for, made whole: none below 0, uplands and mountains together at most the land, plains the rest.
function sharesOf(share?: number[]) {
  if (!share) return RELIEF.share;
  const m = Math.max(0, Math.min(1, share[2] || 0)),
    u = Math.max(0, Math.min(1 - m, share[1] || 0));
  const p = 1 - u - m; // under a rounding's crumb: none asked for
  return [p < 1e-9 ? 0 : p, u, m];
}
// Where a cell lies for a layout's pull: its map position u, v (map heights; the map is `wide` map heights across), e the direction
// as a unit vector on the map (v grows southward), d its distance to the shore in coarse cells and dMax the farthest any land lies;
// gap: a noise of -1 to 1 that breaks the coast's belt (LAYOUT coast gaps).
type Where = { u: number; v: number; wide: number; e: number[]; d: number; dMax: number; gap: number };
// The pull field of a layout at a cell (Where), 0 to 1.
function pullOf(layout: Layout, at: Where) {
  const { u, v, wide, e } = at,
    dx = u - wide / 2,
    dy = v - 0.5,
    across = Math.abs(dx * e[1] - dy * e[0]), // from the line through the middle along the direction
    bell = (d: number, s: number) => Math.exp(-(d * d) / (2 * s * s));
  switch (layout) {
    case 'core':
      return Math.max(0, 1 - Math.hypot(dx, dy) / Math.hypot(wide / 2, 0.5));
    case 'rim':
      return 1 - Math.min(u, wide - u, v, 1 - v) / Math.min(wide / 2, 0.5);
    case 'arch': {
      const r = LAYOUT.arch.radius;
      return bell(Math.hypot(dx + r * e[0], dy + r * e[1]) - r, LAYOUT.arch.width);
    }
    case 'spine':
      return bell(across, LAYOUT.spine);
    case 'rift':
      return 1 - bell(across, LAYOUT.rift);
    case 'tilt': {
      const half = (Math.abs(e[0]) * wide) / 2 + Math.abs(e[1]) / 2;
      return Math.max(0, Math.min(1, 0.5 + (dx * e[0] + dy * e[1]) / (2 * half)));
    }
    case 'inland':
      return at.dMax > 0 ? at.d / at.dMax : 0;
    case 'coast':
      return bell(at.d - LAYOUT.coast.at, LAYOUT.coast.width) * smooth(-0.15, 0.15, at.gap);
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
      const k = dir > 0 ? i : N - 1 - i;
      if (D[k] === 0) continue; // water
      const x = k % CW,
        y = (k / CW) | 0;
      for (let n = 0; n < CHAMFER.length; n++) {
        const c = CHAMFER[n], // by index: taking each apart was most of the cost
          X = x + c[0] * dir,
          Y = y + c[1] * dir;
        if (X < 0 || Y < 0 || X >= CW || Y >= CH) continue;
        const v = D[Y * CW + X] + c[2];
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
  pull: (k: number, u: number, v: number) => number,
  scale: number,
) {
  const land: number[] = [],
    pv = new Float32Array(CW * CH),
    rank = new Float32Array(CW * CH);
  for (let k = 0; k < CW * CH; k++)
    if (z[k] > 0) {
      const [u, v] = uv(k);
      pv[k] = fbm(n, u * scale + 3, v * scale - 7, 3) + LAYOUT.pull * pull(k, u, v);
      land.push(k);
    }
  land.sort((a, b) => pv[a] - pv[b] || a - b);
  land.forEach((k, i) => (rank[k] = i / Math.max(1, land.length - 1)));
  return { land, rank };
}

// The pull of the layout shape asks for at land cell k (map position u, v) and the scale of the ranking noise (LAYOUT). D: each
// cell's distance to the shore (shoreDistance); g.tall: the map's height over S, 1 but on an island's window (gen/isles).
// Its noises are drawn apart from the provinces', so a world asked for no layout is raised
// as before.
function layoutPull(
  z: Float32Array,
  g: { CW: number; STEP: number; S: number; tall?: number },
  seed: number,
  shape: ReliefShape,
  D: Float32Array,
) {
  const ng = makeSimplex(mulberry32(seed ^ 0x6a95)),
    bearing = typeof shape.dir === 'number' ? shape.dir : mulberry32(seed ^ 0xa7c4)() * 360,
    e = [Math.sin((bearing * Math.PI) / 180), -Math.cos((bearing * Math.PI) / 180)],
    layout = shape.layout || 'normal',
    tall = g.tall || 1,
    wide = (g.CW * g.STEP) / g.S / tall,
    dMax = D.reduce((m, d, k) => (z[k] > 0 && d > m ? d : m), 0),
    gaps = LAYOUT.coast.gaps,
    pull = (k: number, u: number, v: number) =>
      pullOf(layout, {
        u: u / tall,
        v: v / tall,
        wide,
        e,
        d: D[k],
        dMax,
        gap: layout === 'coast' ? fbm(ng, u * gaps, v * gaps, 2) : 0,
      });
  return { pull, scale: layout === 'scattered' ? RELIEF.scale * LAYOUT.scattered : RELIEF.scale };
}

// Rewrites the land of z (the coarse relief, CW by CH cells STEP map units apart, land above 0) with the provinces' heights, in w.he
// units (RELIEF.metres to 1); the sea is left as it is. S: the map's height in map units; HW: a hex's width (150 m); seed: the world's;
// shape: the shares and layout asked for (ReliefShape).
function provinces(
  z: Float32Array,
  g: { CW: number; CH: number; STEP: number; S: number; HW: number; tall?: number },
  seed: number,
  shape: ReliefShape = {},
) {
  const R = RELIEF,
    { CW, CH } = g,
    rand = mulberry32(seed ^ 0x9e0c5),
    np = makeSimplex(rand),
    nd = makeSimplex(rand),
    nr = makeSimplex(rand),
    share = sharesOf(shape.share),
    // no blend at a border with no land on one side of it, so a province asked for none is not blended in
    bl1 = share[0] > 0 && share[0] < 1 ? R.blend : 0,
    bl2 = share[2] > 0 && share[2] < 1 ? R.blend : 0,
    cellM = (g.STEP / g.HW) * 150,
    uv = (k: number) => [((k % CW) * g.STEP) / g.S, (((k / CW) | 0) * g.STEP) / g.S],
    D = shoreDistance(z, CW, CH),
    { pull, scale } = layoutPull(z, g, seed, shape, D),
    { land, rank } = provinceRank(z, CW, CH, uv, np, pull, scale),
    t1 = share[0],
    t2 = share[0] + share[1],
    step = (t: number, bl: number, q: number) =>
      bl > 0 ? smooth(t - bl, t + bl, q) : t <= 0 || (t < 1 && q >= t) ? 1 : 0,
    span = (r: number[], f: number) => r[0] + (r[1] - r[0]) * f,
    relax = Math.max(1, shape.steep || 1);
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
      steep = R.slope[0] * (1 - a) + (R.slope[1] * (a - b) + R.slope[2] * b) * relax;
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
export { RELIEF, LAYOUT, LAYOUTS, DIRECTED, MARKS, sharesOf, shoreDistance, provinces, heightRank };

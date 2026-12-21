// @sys gen/downs [kernel]: now and then a stretch of open coast that stands high to the very edge, as chalk downs over the sea
import { mulberry32, makeSimplex, fbm, smooth } from './noise.ts';
import { shoreDistance } from './relief.ts';
import { edgeSea } from './climate.ts';

// @tunable DOWNS: the sea cliffs of some worlds (Kim, 21 Dec 2026: "sometimes ... like the cliffs of Dover"; nearer by, Møns Klint and
// Rügen). In a share `often` of the seeds one stretch of open coast is lifted to `height` metres ([least, most], swelling and sinking
// by a noise `swell` cycles over the map's height) right to the shore, and slopes gently down inland: whole for `flat` tiles, gone at
// `dip` tiles from the sea. The stretch reaches `reach` of the map's height each way from its middle, whole within `core` of that and
// sinking to the common shore at its ends. Its middle is, of `tries` places on the open shore, the one with the straightest coast, sea
// on one side and land on the other (`least`: how one-sided it must be; 0.42 is a straight line; `north` below). Where it lifts the land `chalk` metres or
// more the bedrock is limestone (gen/geology) and the ground thin, dry and open: grass, with a wood where it is wettest (`thirst`: the
// moisture there, [least, share of its own]).
const DOWNS = {
  often: 0.35,
  height: [55, 105],
  swell: 14,
  flat: 3,
  dip: 13,
  reach: 0.09,
  core: 0.6,
  tries: 90,
  least: 0.22,
  north: 0.5,
  chalk: 25,
  thirst: [0.15, 0.12],
};
type Grid = { CW: number; CH: number; STEP: number; S: number; HW: number };

// How one-sided the coast about cell c is, within r cells: the pull of its land one way and its sea the other, 0 to 0.42; up to `north`
// of it less where the coast looks north, as a face toward the viewer (south on the map) is the one that is seen.
function oneSided(land: Uint8Array, g: Grid, c: number, r: number) {
  const x0 = c % g.CW,
    y0 = (c / g.CW) | 0;
  let sx = 0,
    sy = 0,
    n = 0;
  for (let dy = -r; dy <= r; dy += 3)
    for (let dx = -r; dx <= r; dx += 3) {
      const x = x0 + dx,
        y = y0 + dy;
      if (dx * dx + dy * dy > r * r || x < 0 || y < 0 || x >= g.CW || y >= g.CH) continue;
      const s = land[y * g.CW + x] ? 1 : -1;
      sx += s * dx;
      sy += s * dy;
      n++;
    }
  const pull = Math.hypot(sx, sy);
  return (pull * (1 - (DOWNS.north * (1 + sy / (pull || 1))) / 2)) / (Math.max(1, n) * r);
}
// The middle of the stretch: a cell on the open shore, or -1 where no coast is straight enough.
function middle(land: Uint8Array, D: Float32Array, g: Grid, r: number, rand: () => number) {
  const shore: number[] = [];
  for (let k = 0; k < land.length; k++) if (land[k] && D[k] <= 1) shore.push(k);
  let best = -1,
    bs = DOWNS.least;
  for (let t = 0; t < DOWNS.tries && shore.length; t++) {
    const c = shore[(rand() * shore.length) | 0],
      s = oneSided(land, g, c, r);
    if (s > bs) {
      bs = s;
      best = c;
    }
  }
  return best;
}
// The downs of a world: `was` its relief before them, `lift` per coarse cell the height, in w.he units, its land stands at least.
type Downs = { was: Float32Array; lift: Float32Array };
// Lifts the coarse relief z, in place, into the world's downs; null for a world without (`asked` for or not
// by the options, else by the seed). The lift is told over the sea beside the shore
// too: a tile is land or sea by the relief as it was, and a tile of land on the shore stands at the lift, not at a mean of land and sea.
function raise(z: Float32Array, g: Grid, seed: number, metres: number, asked?: boolean): Downs | null {
  const rand = mulberry32(seed ^ 0xd07e5);
  const own = rand() < DOWNS.often;
  if (!(asked ?? own)) return null;
  const { CW, CH } = g,
    N = CW * CH,
    sea = edgeSea(z, CW, CH),
    land = new Uint8Array(N),
    side = new Float32Array(N);
  for (let k = 0; k < N; k++) side[k] = (land[k] = sea[k] ? 0 : 1) ? 1 : -1;
  const D = shoreDistance(side, CW, CH),
    r = Math.round((DOWNS.reach * g.S) / g.STEP),
    c = middle(land, D, g, r, rand);
  if (c < 0) return null;
  const tile = g.HW / g.STEP, // cells to a tile's width
    n = makeSimplex(rand),
    out = new Float32Array(N),
    [low, high] = DOWNS.height;
  for (let k = 0; k < N; k++) {
    const x = k % CW,
      y = (k / CW) | 0,
      far = Math.hypot(x - (c % CW), y - ((c / CW) | 0)) / r;
    if (far >= 1) continue;
    const u = (x * g.STEP) / g.S,
      v = (y * g.STEP) / g.S,
      h = low + (high - low) * (0.5 + 0.5 * fbm(n, u * DOWNS.swell, v * DOWNS.swell, 2)),
      inland = 1 - smooth(DOWNS.flat, DOWNS.dip, D[k] / tile);
    out[k] = ((h * inland) / metres) * (1 - smooth(DOWNS.core, 1, far));
  }
  const was = z.slice();
  for (let k = 0; k < N; k++) if (land[k]) z[k] = Math.max(z[k], out[k]);
  return { was, lift: out };
}
export type { Downs };
// The tiles of the downs, 1 where the lift is DOWNS.chalk metres or more, their moisture hm drained in place; null for a world without.
// at: the lift at tile i, in w.he units.
function chalk(N: number, water: Uint8Array, hm: Float32Array, metres: number, at: ((i: number) => number) | null) {
  if (!at) return null;
  const out = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    if (water[i] || at(i) * metres < DOWNS.chalk) continue;
    out[i] = 1;
    hm[i] = DOWNS.thirst[0] + DOWNS.thirst[1] * Math.max(0, Math.min(1, hm[i]));
  }
  return out;
}
export { DOWNS, raise, chalk };

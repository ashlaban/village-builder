// @sys gen/esker [kernel]: eskers (rullstensåsar, Kim 19 Dec 2026): long winding ridges of sand and gravel that the rivers under the
// melting ice left, laid into the relief before the rivers, the moisture and the cover are worked out from it, so that they shade, drain
// and are named like any other ground
// design.md section 17, Natural landmarks (an esker, Proposed). An esker runs with the ice's flow (over Sweden from the north-north-west
// to the south-south-east), keeps to the low ground (the ice's rivers ran in its valleys), is some 10 to 30 m high and a few hundred metres
// wide, beaded where the ice stood still, and runs out into the sea as a chain of skerries. Listed before gen.ts, which calls lay.
import { mulberry32 as rng } from './noise.ts';

// @tunable ESKER: one esker for every `per` land tiles, at least `least` and at most `most`; its course in tile widths, `length` long at
// most (a course shorter than `shortest` is not laid), bending at most `turn` radians a step toward the lowest ground ahead (`look` tile
// widths on) from its axis `axis` (radians from north, clockwise: the ice's flow); its height in metres (`height`, with beads of
// `bead` metres every `beadEvery` tile widths), half as wide as `width` tile radii at the foot, tapering over `taper` tile widths at each
// end; it starts on land lower than `startBelow` metres, ends where the land rises above `stopAbove` metres, and runs on under the sea
// while the floor is shallower than `sea` metres. Proposed, 19 Dec 2026 (no source beyond the descriptions of Swedish eskers).
const ESKER = {
  per: 6000,
  least: 1,
  most: 2,
  length: 45,
  shortest: 14,
  turn: 0.35,
  look: 2,
  axis: (160 * Math.PI) / 180,
  height: 18,
  bead: 6,
  beadEvery: 5,
  width: 1.3,
  taper: 4,
  startBelow: 60,
  stopAbove: 140,
  sea: 12,
};

type Grid = { CW: number; CH: number; STEP: number; W: number; H: number; R: number; metres: number; seed: number };
// The relief's height in metres at map point x, y (bilinear over the coarse cells; below the sea negative).
function metresAt(elev: Float32Array, g: Grid, x: number, y: number) {
  const gx = Math.max(0, Math.min(g.CW - 1.001, x / g.STEP)),
    gy = Math.max(0, Math.min(g.CH - 1.001, y / g.STEP)),
    ix = gx | 0,
    iy = gy | 0,
    tx = gx - ix,
    ty = gy - iy,
    k = iy * g.CW + ix;
  const v =
    (elev[k] * (1 - tx) + elev[k + 1] * tx) * (1 - ty) + (elev[k + g.CW] * (1 - tx) + elev[k + g.CW + 1] * tx) * ty;
  return v * g.metres;
}
// The course of an esker from x, y: points a tile radius apart, each step turned toward the lowest ground `look` tile widths ahead
// among three headings (the axis's pull keeps it from wandering back), with a slow meander of its own; on while the land stays below
// `stopAbove` and the sea shallower than `sea`, never into the border's band (inside).
function course(
  elev: Float32Array,
  g: Grid,
  x: number,
  y: number,
  rand: () => number,
  inside: (x: number, y: number) => boolean,
) {
  const step = g.R,
    pts: [number, number][] = [[x, y]];
  let a = ESKER.axis + (rand() - 0.5) * 0.4,
    phase = rand() * 6.283;
  for (let s = 0; s < ESKER.length * 2; s++) {
    let best = a,
      low = Infinity;
    for (const d of [-ESKER.turn, 0, ESKER.turn]) {
      const b = a + d,
        ax = x + Math.sin(b) * step * 2 * ESKER.look,
        ay = y - Math.cos(b) * step * 2 * ESKER.look,
        h = metresAt(elev, g, ax, ay) + Math.abs(b - ESKER.axis) * 25; // the axis pulls
      if (h < low) ((low = h), (best = b));
    }
    phase += 0.35 + rand() * 0.2;
    a = best + Math.sin(phase) * 0.12;
    x += Math.sin(a) * step;
    y -= Math.cos(a) * step;
    const h = metresAt(elev, g, x, y);
    if (!inside(x, y) || h > ESKER.stopAbove || h < -ESKER.sea) break;
    pts.push([x, y]);
  }
  return pts;
}
// The share of land along a course (its points on land), and its land points.
const landOf = (elev: Float32Array, g: Grid, pts: [number, number][]) =>
  pts.filter(([x, y]) => metresAt(elev, g, x, y) > 0).length;
// An esker raised along a course into the relief: every coarse cell within reach of the line raised by the ridge's height there (beads,
// tapered ends) times its cross-section (a rounded ridge, flat-topped, its flanks easing out). Writes `crest`: per coarse cell, how much
// of the ridge stands there (0 to 1), for the ground laid on it. Returns the cells raised.
function raise(elev: Float32Array, g: Grid, pts: [number, number][], crest: Float32Array, rand: () => number) {
  const len = [0];
  for (let k = 1; k < pts.length; k++)
    len.push(len[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
  const total = len[len.length - 1],
    half = ESKER.width * g.R,
    reach = half * 2.2,
    beadAt = 2 * g.R * ESKER.beadEvery,
    beadPhase = rand() * 6.283;
  const near = (x: number, y: number): [number, number] => {
    let bd = Infinity,
      at = 0;
    for (let k = 1; k < pts.length; k++) {
      const [ax, ay] = pts[k - 1],
        vx = pts[k][0] - ax,
        vy = pts[k][1] - ay,
        L2 = vx * vx + vy * vy || 1,
        t = Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / L2)),
        d = Math.hypot(x - ax - t * vx, y - ay - t * vy);
      if (d < bd) ((bd = d), (at = len[k - 1] + t * Math.sqrt(L2)));
    }
    return [bd, at];
  };
  const xs = pts.map((p) => p[0]),
    ys = pts.map((p) => p[1]);
  const c0 = Math.max(0, Math.floor((Math.min(...xs) - reach) / g.STEP)),
    c1 = Math.min(g.CW - 1, Math.ceil((Math.max(...xs) + reach) / g.STEP)),
    r0 = Math.max(0, Math.floor((Math.min(...ys) - reach) / g.STEP)),
    r1 = Math.min(g.CH - 1, Math.ceil((Math.max(...ys) + reach) / g.STEP));
  let raised = 0;
  for (let cy = r0; cy <= r1; cy++)
    for (let cx = c0; cx <= c1; cx++) {
      const [d, at] = near(cx * g.STEP, cy * g.STEP);
      if (d >= reach) continue;
      const ends = Math.min(1, at / (2 * g.R * ESKER.taper), (total - at) / (2 * g.R * ESKER.taper)),
        top = ESKER.height + ESKER.bead * Math.sin((at / beadAt) * 6.283 + beadPhase),
        across = Math.exp(-((d / half) ** 2.6)), // rounded, flat-topped, the flanks easing out
        k = cy * g.CW + cx;
      const rise = (top * Math.max(0, ends) ** 0.7 * across) / g.metres;
      if (rise <= 0) continue;
      elev[k] += rise;
      crest[k] = Math.max(crest[k], across * Math.min(1, ends * 2));
      raised++;
    }
  return raised;
}
// The eskers of a world in the making, laid into its coarse relief elev (w.elev units, metres of g.metres a unit): of each a few starts
// tried, low land picked by the seed, and the course with the most land kept. Returns crest: per coarse cell, how much of a ridge stands
// there (0 to 1; the cover reads it, gen.ts), and the courses laid.
function lay(elev: Float32Array, g: Grid, landTiles: number, inside: (x: number, y: number) => boolean) {
  const rand = rng((g.seed ^ 0x35ce7a) >>> 0),
    crest = new Float32Array(g.CW * g.CH),
    courses: [number, number][][] = [],
    count = Math.max(ESKER.least, Math.min(ESKER.most, Math.round(landTiles / ESKER.per)));
  for (let n = 0; n < count; n++) {
    let best: [number, number][] = [],
      bestLand = 0;
    for (let tries = 0; tries < 60; tries++) {
      const x = rand() * g.W,
        y = rand() * g.H * 0.6, // from the upper part of the map, so that the course has room to the south
        h = metresAt(elev, g, x, y);
      if (
        h <= 2 ||
        h > ESKER.startBelow ||
        !inside(x, y) ||
        crest[Math.round(y / g.STEP) * g.CW + Math.round(x / g.STEP)] > 0
      )
        continue;
      const pts = course(elev, g, x, y, rand, inside),
        land = landOf(elev, g, pts);
      if (land > bestLand) ((best = pts), (bestLand = land));
    }
    if (bestLand * 0.5 < ESKER.shortest) continue; // points are a tile radius apart: two to a tile width
    raise(elev, g, best, crest, rand);
    courses.push(best);
  }
  return { crest, courses };
}

export { lay, ESKER };

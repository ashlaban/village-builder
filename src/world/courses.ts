// @sys world/courses [kernel]: where the water of a river tile runs: its bend, its width, and its course as lines of points
import type { World } from '../types.ts';
import { KIND } from './rivers.ts';
// The one shape of a river's course, by tile and seed: drawn (draw/rivers) and walked beside and forded (sim/smallhex).

// A point of a line: [x, y, width, dry, inland]; dry falls to 0 out in a lake or the sea, inland already on the way to its shore.
type Point = [number, number, number, number, number];
// A map position: [x, y].
type Vec2 = [number, number];
// The points of a river line, and the tile it runs through, whether it rises at a spring, and whether it is a tributary.
type Line = Point[] & { tile: number; spring: boolean; trib: boolean };

// ---- each river tile holds a line from the joint upstream, past a bend near its centre, to the joint downstream ----
// Width of the river through tile i, in map units: a brook at its source, at most half a hex wide (a hex side is
// longer than that, so a river and its banks pass through one); with the root of the
// catchment, 8 where a brook ends (world/rivers KIND.brook) and 16 where a stream does (KIND.stream), the names' drawn widths at R = 28.
const WIDE = 8 / (Math.sqrt(KIND.stream) - Math.sqrt(KIND.brook));
const width = (w: World, i: number) => Math.min(0.5 * w.HW, 8 + WIDE * (Math.sqrt(w.river[i]) - Math.sqrt(KIND.brook)));
// A fixed point near tile i's centre, at most `reach` R from it, its angle and distance hashed from i with the caller's own salt and
// multiplier (the salts are the bends' own).
function offsetIn(w: World, i: number, salt: number, mul: number, reach: number): [number, number] {
  const h = Math.imul(i ^ salt, mul) >>> 0,
    a = ((h & 1023) / 1024) * 2 * Math.PI,
    d = (((h >>> 10) & 1023) / 1024) * reach * w.R;
  return [w.hx[i] + Math.cos(a) * d, w.hy[i] + Math.sin(a) * d];
}
// Where the river bends in tile i: near the centre on land (a fixed offset by tile, up to 0.2 R), the centre on water.
function bend(w: World, i: number): Vec2 {
  if (w.water[i]) return [w.hx[i], w.hy[i]];
  return offsetIn(w, i, 0x5bd1e995, 2654435761, 0.2);
}
// Smooth value noise in [-1, 1] on a unit lattice, seeded by the world and s; it bends the courses and roughens the banks.
function noise(w: World, x: number, y: number, s: number) {
  const ix = Math.floor(x),
    iy = Math.floor(y),
    fx = x - ix,
    fy = y - iy,
    u = fx * fx * (3 - 2 * fx),
    v = fy * fy * (3 - 2 * fy);
  const h = (a: number, b: number) => {
    let k = Math.imul(a, 374761393) ^ Math.imul(b, 668265263) ^ Math.imul(s + w.seed, 2246822519);
    k = Math.imul(k ^ (k >>> 13), 1274126177);
    return ((k ^ (k >>> 16)) >>> 0) / 2147483648 - 1;
  };
  const a = h(ix, iy),
    b = h(ix + 1, iy),
    c = h(ix, iy + 1),
    d = h(ix + 1, iy + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
// The tiles that flow into tile i, and the one that carries most water (a lake always does): the river's own course; the rest join it.
function inflows(w: World, i: number) {
  const r: number[] = [];
  for (let k = 0; k < 6; k++) {
    const j = w.nb[i * 6 + k];
    if (j >= 0 && w.riverTo[j] === i) r.push(j);
  }
  return r;
}
const carries = (w: World, k: number) => (w.water[k] ? Infinity : w.river[k]);
const mainInflow = (w: World, i: number) =>
  inflows(w, i).reduce((m, k) => (m < 0 || carries(w, k) > carries(w, m) ? k : m), -1);
// The joint where water passes from tile a to tile b, halfway between their bends (so on their shared edge), and the river's width
// there: a mouth or lake outlet opens to 1.6 times the river, at most MOUTH of the hex side it passes through (Kim, 22 Dec 2026), and lies
// at the middle of that side; the main course takes the mean of the two tiles, a tributary its own.
const MOUTH = 0.72;
const joint = (w: World, a: number, b: number): Vec2 => {
  if (w.water[a] || w.water[b]) return [(w.hx[a] + w.hx[b]) / 2, (w.hy[a] + w.hy[b]) / 2];
  const p = bend(w, a),
    q = bend(w, b);
  return [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
};
function jointWidth(w: World, a: number, b: number) {
  if (w.water[a] || w.water[b]) return Math.min(MOUTH * w.R, 1.6 * width(w, w.water[a] ? b : a));
  return mainInflow(w, b) === a ? (width(w, a) + width(w, b)) / 2 : width(w, a);
}
// Meanders: a smooth warp of the plane at two scales, weaker for wide rivers. Lines that meet at a point of one width move alike there.
// inland: 1 on land, less toward a shore, where the course must hit the middle of the hex side.
function meander(w: World, x: number, y: number, wd: number, inland: number): Vec2 {
  const a = inland * 0.4 * w.R * Math.max(0.3, 1 - wd / (0.75 * w.HW));
  return [
    x + a * (noise(w, x / 70, y / 70, 1) + 0.45 * noise(w, x / 24, y / 24, 3)),
    y + a * (noise(w, x / 70, y / 70, 2) + 0.45 * noise(w, x / 24, y / 24, 4)),
  ];
}
// The river through land tile i as lines of points: one per inflow, from its joint (or one from the spring at a
// source), past the bend to the joint downstream. A line runs on into a lake or the sea and widens there, dry falling from 1 to 0,
// so the banks stop at the shore and the channel fades out.
function lines(w: World, i: number): Line[] {
  if (!w.river[i] || w.water[i]) return [];
  const b = bend(w, i),
    wi = width(w, i),
    to = w.riverTo[i],
    c = joint(w, i, to),
    wc = jointWidth(w, i, to),
    main = mainInflow(w, i);
  const q = (u: number, v: number, z: number, t: number) => (1 - t) * (1 - t) * u + 2 * t * (1 - t) * v + t * t * z;
  const into = (pts: Line, p: Vec2, wd: number, before: boolean) => {
    // three points on from p, straight across the hex side, into the water
    const l = Math.hypot(p[0] - w.hx[i], p[1] - w.hy[i]) || 1,
      dx = (p[0] - w.hx[i]) / l,
      dy = (p[1] - w.hy[i]) / l;
    for (let s = 1; s <= 3; s++) {
      const e = (s / 3) * 0.45 * w.R,
        pt: Point = [p[0] + dx * e, p[1] + dy * e, wd * (1 + s / 20), 1 - s / 3, 0];
      if (before) pts.unshift(pt);
      else pts.push(pt);
    }
  };
  const from = inflows(w, i),
    res: Line[] = [];
  for (const k of from.length ? from : [-1]) {
    const a = k < 0 ? b : joint(w, k, i),
      wa = k < 0 ? 0.8 : jointWidth(w, k, i),
      wm = k < 0 || k === main ? wi : wa,
      pts: Line = Object.assign([], { tile: i, spring: k < 0, trib: k >= 0 && k !== main }); // a tributary line runs inside the main course near its end
    for (let s = 0; s <= 10; s++) {
      const t = s / 10,
        wd = q(wa, wm, wc, t),
        inland = Math.min(1, w.water[to] ? 2 * (1 - t) : 1, k >= 0 && w.water[k] ? 2 * t : 1);
      pts.push([...meander(w, q(a[0], b[0], c[0], t), q(a[1], b[1], c[1], t), wd, inland), wd, 1, inland]);
    }
    if (k >= 0 && w.water[k]) into(pts, a, wa, true);
    if (w.water[to]) into(pts, c, wc, false);
    res.push(pts);
  }
  return res;
}
// The tiles where a stream or river of `least` tiles of catchment begins, those furthest from the water first.
function heads(w: World, least: number): number[] {
  const has = (i: number) => w.river[i] >= least && !w.water[i],
    found: Vec2[] = []; // [tile, tiles to the water]
  for (let i = 0; i < w.N; i++) {
    if (!has(i) || inflows(w, i).some(has)) continue;
    let n = 0;
    for (let j = i; !w.water[j]; j = w.riverTo[j]) n++;
    found.push([i, n]);
  }
  return found.sort((a, b) => b[1] - a[1]).map(([i]) => i);
}
// A course whole, a point a tile, from `head` to the water or to a tile in `seen` (a longer course it joins), marking its tiles there: its
// points, the tile of each on land, and whether it ends in the water.
function downstream(w: World, head: number, seen: Uint8Array): { pts: Point[]; tiles: number[]; ends: boolean } {
  const up = mainInflow(w, head),
    pts: Point[] = up >= 0 && w.water[up] ? [[...joint(w, up, head), width(w, head), 1, 0]] : [],
    tiles = pts.map(() => head);
  let i = head,
    last = head;
  for (; !w.water[i]; i = w.riverTo[i]) {
    pts.push([...bend(w, i), seen[i] ? pts[pts.length - 1][2] : width(w, i), 1, 1]);
    tiles.push(i);
    last = i;
    if (seen[i]) break; // it joins a longer course here
    seen[i] = 1;
  }
  if (w.water[i]) {
    const [x, y] = joint(w, last, i),
      wd = pts[pts.length - 1][2];
    pts.push([x, y, wd, 1, 0], [(x + w.hx[i]) / 2, (y + w.hy[i]) / 2, wd, 0, 0]);
    tiles.push(last, last);
  }
  return { pts, tiles, ends: !!w.water[i] };
}
export type { Point, Line };
export { width, noise, lines, heads, downstream };

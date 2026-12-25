// @sys world/courses [kernel]: where the water of a river tile runs: its bend, its width, and its course as lines of points
import type { World } from '../types.ts';
import { KIND } from './rivers.ts';
import { csample } from './grid.ts';
import { FINE, EDGE, beside, cellAt, placeOf } from './nested.ts';
// The one shape of a river's course, by tile and seed: drawn (draw/rivers) and walked beside and forded (sim/smallhex). Which tiles a river
// takes is the generator's (gen/rivers), and every rule reads those; where in them the water runs is found here over their 49 small hexes
// (Kim, 25 Dec 2026: as the roads do), by the low ground. Nothing of it is stored: it is worked out from the land.

// A point of a line: [x, y, width, dry, inland]; dry falls to 0 out in a lake or the sea, inland already on the way to its shore.
type Point = [number, number, number, number, number];
// A map position: [x, y].
type Vec2 = [number, number];
// The points of a river line, and the tile it runs through, whether it rises at a spring, whether it is a tributary, which ends in the
// middle of the course it joins, and the index of the first of its STEPS + 1 points on that tile: not 0 where it begins out in a lake.
type Line = Point[] & { tile: number; spring: boolean; trib: boolean; first: number };

// ---- how wide it is, and what flows into what ----
// Width of the river through tile i, in map units: a brook at its source, at most half a hex wide (a hex side is
// longer than that, so a river and its banks pass through one); with the root of the
// catchment, 8 where a brook ends (world/rivers KIND.brook) and 16 where a stream does (KIND.stream), the names' drawn widths at R = 28.
const WIDE = 8 / (Math.sqrt(KIND.stream) - Math.sqrt(KIND.brook));
const width = (w: World, i: number) => Math.min(0.5 * w.HW, 8 + WIDE * (Math.sqrt(w.river[i]) - Math.sqrt(KIND.brook)));
// Smooth value noise in [-1, 1] on a unit lattice, seeded by the world and s; it turns the courses and roughens the banks.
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
// The middle of the side between tiles a and b: where a course meets a lake or the sea.
const sideOf = (w: World, a: number, b: number): Vec2 => [(w.hx[a] + w.hx[b]) / 2, (w.hy[a] + w.hy[b]) / 2];
// The river's width where water passes from tile a to tile b: a mouth or lake outlet opens to 1.6 times the river, at most MOUTH of the hex
// side it passes through (Kim, 22 Dec 2026); the main course takes the mean of the two tiles, a tributary its own.
const MOUTH = 0.72;
function jointWidth(w: World, a: number, b: number) {
  if (w.water[a] || w.water[b]) return Math.min(MOUTH * w.R, 1.6 * width(w, w.water[a] ? b : a));
  return mainInflow(w, b) === a ? (width(w, a) + width(w, b)) / 2 : width(w, a);
}

// ---- the small hexes a river takes ----
// A course follows the ground (Kim, 25 Dec 2026). What makes a small hex dear to it: `high`, for the highest of its tile, falling to nothing at
// the lowest; `level`, the difference in height, in metres, under which a tile counts as near level and height tells less; `climb`, each
// metre it would have to rise from the small hex before; `rim`, for a river whose bank, `bank` map units past its water, would pass its
// tile's edge, since the tile beside it may hold a house or a field. `stray`, chance over `far` map units, settles only level ground.
const BED = { high: 30, level: 1, climb: 40, stray: 1.5, far: 13, rim: 12, bank: 2.5 };
const heightAt = (w: World, x: number, y: number) => csample(w, w.elev, x, y) * w.metres;
const chance = (w: World, x: number, y: number) => (noise(w, x / BED.far, y / BED.far, 61) + 1) / 2;
// The small hex of tile a from which water passes to tile b, and the one of b it comes to: the lowest place on their side, by chance
// where the side is level, and nearer its middle the wider the river.
function passes(w: World, a: number, b: number): [number, number] {
  const [mx, my] = sideOf(w, a, b),
    room = Math.max(3, w.R / 2 - width(w, a) / 2 - BED.bank);
  let best: [number, number] = [-1, -1],
    least = Infinity;
  for (let c = a * 49; c < a * 49 + 49; c++)
    for (let d = 0; d < 6; d++) {
      const e = beside(w, c, d);
      if (e < 0 || Math.floor(e / 49) !== b) continue;
      const p = placeOf(w, c),
        q = placeOf(w, e),
        x = (p[0] + q[0]) / 2,
        y = (p[1] + q[1]) / 2,
        off = Math.hypot(x - mx, y - my) / room,
        dear = heightAt(w, x, y) * BED.climb + BED.stray * chance(w, x, y) + 2 * off * off;
      if (dear >= least) continue;
      least = dear;
      best = [c, e];
    }
  return best;
}
// Tile i's small hexes: their heights in metres, and what each costs its river (BED).
type Ground = { high: Float64Array; cost: Float64Array };
function groundOf(w: World, i: number): Ground {
  const cost = new Float64Array(49),
    high = Float64Array.from(cost, (_, s) => heightAt(w, ...placeOf(w, i * 49 + s))),
    low = Math.min(...high),
    range = Math.max(BED.level, Math.max(...high) - low),
    needs = width(w, i) / 2 + BED.bank;
  for (let s = 0; s < 49; s++) {
    const rim = Math.max(0, 1 - (EDGE[s] * w.HW) / needs);
    cost[s] =
      1 + (BED.high * (high[s] - low)) / range + BED.stray * chance(w, ...placeOf(w, i * 49 + s)) + BED.rim * rim;
  }
  return { high, cost };
}
// The cheapest way down inside tile i from its small hex `from` to the first of `to` it comes to, both included.
function wayIn(w: World, i: number, { high, cost }: Ground, from: number, to: number[]): number[] {
  const at = i * 49,
    far = new Float64Array(49).fill(Infinity),
    prev = new Int32Array(49).fill(-1),
    done = new Uint8Array(49);
  far[from - at] = 0;
  for (;;) {
    let s = -1;
    for (let k = 0; k < 49; k++) if (!done[k] && far[k] < Infinity && (s < 0 || far[k] < far[s])) s = k;
    if (s < 0) return [from]; // never: a tile's small hexes hang together
    if (to.includes(at + s)) {
      const way: number[] = [];
      for (let k = s; k >= 0; k = prev[k]) way.push(at + k);
      return way.reverse();
    }
    done[s] = 1;
    for (let d = 0; d < 6; d++) {
      const k = beside(w, at + s, d) - at;
      if (k < 0 || k >= 49) continue;
      const there = far[s] + (cost[s] + cost[k]) / 2 + BED.climb * Math.max(0, high[k] - high[s]);
      if (there >= far[k]) continue;
      far[k] = there;
      prev[k] = s;
    }
  }
}
// The river in tile i: its main inflow (-1 at a source), and by inflow the small hexes its water takes, to the way out for the main one and to
// the small hex where it joins the main one for the rest; the lines made of them, once asked for (lines); and what they were worked out from.
type Bed = { key: number; main: number; ways: Map<number, number[]>; lines: Line[] | null };
const BEDS = new WeakMap<World, Map<number, Bed>>(); // lint-allow: derived from the land alone, kept for the drawing and the walks
function bed(w: World, i: number): Bed {
  let kept = BEDS.get(w);
  if (!kept) BEDS.set(w, (kept = new Map()));
  const from = inflows(w, i),
    key = [i, ...from].reduce(
      (h, j) => Math.imul(h ^ (j * 131071 + w.river[j] * 2 + w.water[j]), 2654435761),
      w.riverTo[i],
    ),
    had = kept.get(i);
  if (had && had.key === key) return had;
  const to = w.riverTo[i],
    main = mainInflow(w, i),
    ground = groundOf(w, i),
    shore = (j: number) => cellAt(w, i, ...sideOf(w, i, j)),
    enters = (k: number) => (w.water[k] ? shore(k) : passes(w, k, i)[1]),
    out = w.water[to] ? shore(to) : passes(w, i, to)[0],
    trunk = wayIn(w, i, ground, main < 0 ? riseIn(w, i) : enters(main), [out]),
    ways = new Map([[main, trunk]]);
  for (const k of from) if (k !== main) ways.set(k, wayIn(w, i, ground, enters(k), trunk));
  const made = { key, main, ways, lines: null };
  kept.set(i, made);
  return made;
}
// The small hex of tile i where its river rises: the highest of those about its middle.
function riseIn(w: World, i: number) {
  let best = i * 49,
    top = -Infinity;
  for (let s = 0; s < 49; s++) {
    if (Math.hypot(FINE.x[s], FINE.y[s]) > 0.24) continue;
    const h = heightAt(w, ...placeOf(w, i * 49 + s));
    if (h > top) ((top = h), (best = i * 49 + s));
  }
  return best;
}

// ---- the lines: a river tile's small hexes joined and eased into curves ----
// Rounds of easing, each moving a point halfway to the middle of its neighbours. A tile's line is eased together with REACH small hexes of the
// tiles above and below it, so that the two lines that meet at a side meet in one point and one direction.
const EASE = 2,
  REACH = EASE + 2;
// The small hexes the water that enters tile i from k passes there, to its way out.
function throughBed(w: World, i: number, k: number): readonly number[] {
  const { ways, main } = bed(w, i),
    way = ways.get(k) ?? [],
    trunk = ways.get(main) ?? [];
  return k === main ? way : [...way, ...trunk.slice(trunk.indexOf(way[way.length - 1]) + 1)];
}
// REACH places up the main course from tile i's inflow k, the furthest first; fewer where it leaves a lake, at the shore, or rises.
function above(w: World, i: number, k: number) {
  const res: Vec2[] = [];
  for (let b = i, a = k; a >= 0 && res.length < REACH; b = a, a = mainInflow(w, a)) {
    if (w.water[a]) {
      res.push(sideOf(w, a, b));
      break;
    }
    res.push(
      ...throughBed(w, a, mainInflow(w, a))
        .map((c) => placeOf(w, c))
        .reverse(),
    );
  }
  return res.slice(0, REACH).reverse();
}
// REACH places down the course from tile i; fewer where it meets the water, at the shore.
function below(w: World, i: number) {
  const res: Vec2[] = [];
  for (let a = i, b = w.riverTo[i]; res.length < REACH; a = b, b = w.riverTo[b]) {
    if (w.water[b]) {
      res.push(sideOf(w, a, b));
      break;
    }
    res.push(...throughBed(w, b, a).map((c) => placeOf(w, c)));
  }
  return res.slice(0, REACH);
}
const halfway = (a: Vec2, b: Vec2): Vec2 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
// The course of the water that enters tile i from k, from side to side (a tributary's to where it joins), as points evenly spaced.
function coursed(w: World, i: number, k: number): Vec2[] {
  const { ways, main } = bed(w, i),
    own = (ways.get(k) ?? []).length,
    up = above(w, i, k),
    down = below(w, i),
    whole = [...up, ...throughBed(w, i, k).map((c) => placeOf(w, c)), ...down];
  let pts = whole;
  for (let r = 0; r < EASE; r++)
    pts = pts.map((p, n) => (n && n < pts.length - 1 ? halfway(p, halfway(pts[n - 1], pts[n + 1])) : p));
  const last = up.length + own - 1,
    way = pts.slice(up.length, last + 1),
    shoreIn = k >= 0 && w.water[k],
    shoreOut = w.water[w.riverTo[i]];
  if (up.length) way.unshift(shoreIn ? up[0] : halfway(pts[up.length - 1], pts[up.length]));
  if (k === main) way.push(shoreOut ? down[0] : halfway(pts[last], pts[last + 1]));
  return even(way, STEPS);
}
// n + 1 points evenly spaced along a line, its ends included.
const STEPS = 10;
function even(line: Vec2[], n: number): Vec2[] {
  const far = [0];
  for (let k = 1; k < line.length; k++)
    far.push(far[k - 1] + Math.hypot(line[k][0] - line[k - 1][0], line[k][1] - line[k - 1][1]));
  const long = far[far.length - 1],
    res: Vec2[] = [];
  for (let s = 0, k = 1; s <= n; s++) {
    const d = (long * s) / n;
    while (k < line.length - 1 && far[k] < d) k++;
    const t = Math.min(1, (d - far[k - 1]) / (far[k] - far[k - 1] || 1)),
      [a, b] = [line[k - 1], line[k] ?? line[k - 1]];
    res.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  }
  return res;
}
// The river through land tile i as lines of points, one per inflow (or one from the spring at a source), kept: not to be written to. The main
// one runs from side to side, a tributary to the middle of it. A line runs on into a lake or the sea and widens there, dry falling from 1 to 0,
// so the banks stop at the shore and the channel fades out.
function lines(w: World, i: number): Line[] {
  if (!w.river[i] || w.water[i] || w.riverTo[i] < 0) return [];
  const b = bed(w, i);
  return (b.lines ??= [...b.ways.keys()].map((k) => lineOf(w, i, k, k === b.main)));
}
function lineOf(w: World, i: number, k: number, main: boolean): Line {
  const to = w.riverTo[i],
    wi = width(w, i),
    wa = k < 0 ? 0.8 : jointWidth(w, k, i),
    wm = main ? wi : wa,
    wc = main ? jointWidth(w, i, to) : Math.min(wa, wi),
    fromLake = k >= 0 && !!w.water[k],
    toWater = main && !!w.water[to],
    pts: Line = Object.assign([], { tile: i, spring: k < 0, trib: !main, first: 0 }),
    way = coursed(w, i, k);
  way.forEach(([x, y], s) => {
    const t = s / STEPS,
      inland = Math.min(1, toWater ? 2 * (1 - t) : 1, fromLake ? 2 * t : 1);
    pts.push([x, y, (1 - t) * (1 - t) * wa + 2 * t * (1 - t) * wm + t * t * wc, 1, inland]);
  });
  // three points on from a shore, straight across the hex side, into the water
  const into = (p: Vec2, wd: number): Point[] => {
    const l = Math.hypot(p[0] - w.hx[i], p[1] - w.hy[i]) || 1;
    return [1, 2, 3].map((s) => {
      const e = ((s / 3) * 0.45 * w.R) / l;
      return [p[0] + (p[0] - w.hx[i]) * e, p[1] + (p[1] - w.hy[i]) * e, wd * (1 + s / 20), 1 - s / 3, 0];
    });
  };
  if (fromLake) pts.first = pts.unshift(...into(way[0], wa).reverse()) - way.length;
  if (toWater) pts.push(...into(way[STEPS], wc));
  return pts;
}
// The tiles where a stream or river of `least` tiles of catchment begins, those furthest from the water first.
function heads(w: World, least: number): number[] {
  const has = (i: number) => w.river[i] >= least && !w.water[i],
    found: Vec2[] = []; // [tile, tiles to the water]
  for (let i = 0; i < w.N; i++) {
    if (!has(i) || (inflows(w, i).some(has) && !w.water[mainInflow(w, i)])) continue; // out of a lake it begins, whatever joins it there
    let n = 0;
    for (let j = i; !w.water[j]; j = w.riverTo[j]) n++;
    found.push([i, n]);
  }
  return found.sort((a, b) => b[1] - a[1]).map(([i]) => i);
}
// A course whole, three points a tile, from `head` to the water or to where it joins a longer course, whose tiles are in `seen`, marking its
// own tiles there: its points, the tile of each on land, and whether it ends in the water.
function downstream(w: World, head: number, seen: Uint8Array): { pts: Point[]; tiles: number[]; ends: boolean } {
  const pts: Point[] = [],
    tiles: number[] = [];
  let i = head,
    from = mainInflow(w, head);
  if (from >= 0 && w.water[from]) {
    pts.push([...sideOf(w, from, head), width(w, head), 1, 0]);
    tiles.push(head);
  }
  for (; !w.water[i]; from = i, i = w.riverTo[i]) {
    const line = lines(w, i)[[...bed(w, i).ways.keys()].indexOf(from)].filter((p) => p[3] === 1),
      joins = !!seen[i], // it joins a longer course here
      wide = joins ? pts[pts.length - 1][2] : width(w, i);
    for (const s of joins ? [2, 6, STEPS] : [2, 5, 8]) {
      pts.push([line[s][0], line[s][1], wide, 1, 1]);
      tiles.push(i);
    }
    if (joins) break;
    seen[i] = 1;
  }
  if (w.water[i]) {
    const [x, y] = sideOf(w, from, i),
      wd = pts[pts.length - 1][2];
    pts.push([x, y, wd, 1, 0], [(x + w.hx[i]) / 2, (y + w.hy[i]) / 2, wd, 0, 0]);
    tiles.push(from, from);
  }
  return { pts, tiles, ends: !!w.water[i] };
}
export type { Point, Line };
export { width, noise, throughBed, lines, heads, downstream };

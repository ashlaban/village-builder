// @sys draw/rivers [presentation]: rivers drawn on the map, each river tile a curve from joint to joint, its banks, springs and reeds
import type { World } from '../types.ts';
import * as M_draw_season from './season.ts';
import { SEA, LAKE } from './pigments.ts';
import { KIND, whiteOf } from '../world/rivers.ts';
import { width, noise, lines, heads, downstream } from '../world/courses.ts';
import type { Point, Line } from '../world/courses.ts';
import { LANDMARK, kindAt } from '../world/landmarks.ts';
import { tileOn } from '../world/grid.ts';
import type { hexLocator } from '../world/grid.ts';
// ===== Rivers on the map: width by catchment, bends, lines per tile, drawn per chunk; items kept off them =====
// Listed after sim.js, in the presentation layer, before draw/bake, whose decorateChunk calls thin; the page draws each chunk with
// drawChunk (VB-1502, from gen/rivers).

// A map position: [x, y].
type Vec2 = [number, number];
// A chunk's draw level (draw/bake LV).
type Level = { size: number; scale: number };
type Ctx = CanvasRenderingContext2D;
// The tiles' season looks (draw/season tileLooks), or none.
type TileLooks = Uint8Array | null;

// A fixed random number in [0, 1) for a point of the map (to a quarter unit) and a purpose s: places springs, reeds and glints.
function dot(w: World, x: number, y: number, s: number) {
  let k =
    Math.imul(Math.round(x * 4), 73856093) ^ Math.imul(Math.round(y * 4), 19349663) ^ Math.imul(s + w.seed, 83492791);
  k = Math.imul(k ^ (k >>> 13), 1274126177);
  return ((k ^ (k >>> 16)) >>> 0) / 4294967296;
}
// Of each point of the line outline draws: the line's direction there and its half-width.
let T = new Float64Array(3 * 256); // lint-allow: scratch of outline, filled anew by each call
// Adds to the current path the outline of a line at half-width h(point), with round ends, but cut straight at a shore. Every outline winds the same way, so one
// fill of many outlines paints their union, and where lines overlap the colour does not build up.
function outline(ctx: Ctx, pts: Point[], h: (p: Point) => number) {
  const n = pts.length;
  if (T.length < 3 * n) T = new Float64Array(6 * n);
  for (let k = 0; k < n; k++) {
    const p = pts[Math.max(0, k - 1)],
      q = pts[Math.min(n - 1, k + 1)],
      l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    T[3 * k] = (q[0] - p[0]) / l;
    T[3 * k + 1] = (q[1] - p[1]) / l;
    T[3 * k + 2] = Math.max(0, h(pts[k]));
  }
  ctx.moveTo(pts[0][0] - T[1] * T[2], pts[0][1] + T[0] * T[2]);
  for (let k = 1; k < n; k++) ctx.lineTo(pts[k][0] - T[3 * k + 1] * T[3 * k + 2], pts[k][1] + T[3 * k] * T[3 * k + 2]);
  if (pts[n - 1][4]) cap(ctx, pts[n - 1], n - 1, 1);
  for (let k = n - 1; k >= 0; k--)
    ctx.lineTo(pts[k][0] + T[3 * k + 1] * T[3 * k + 2], pts[k][1] - T[3 * k] * T[3 * k + 2]);
  if (pts[0][4]) cap(ctx, pts[0], 0, -1); // left open: a fill closes it, and closePath costs more the longer the path
}
// Half a circle from one side round the end to the other.
function cap(ctx: Ctx, p: Point, k: number, sgn: number) {
  const a0 = Math.atan2(sgn * T[3 * k], -sgn * T[3 * k + 1]),
    r = T[3 * k + 2];
  for (let j = 1; j < 6; j++)
    ctx.lineTo(p[0] + Math.cos(a0 - (Math.PI * j) / 6) * r, p[1] + Math.sin(a0 - (Math.PI * j) / 6) * r);
}
// Adds to the current path an uneven round pool of radius r at (x, y), wound like the outlines.
function pool(w: World, ctx: Ctx, x: number, y: number, r: number) {
  for (let j = 0; j < 14; j++) {
    const a = (-2 * Math.PI * j) / 14,
      rr = r * (1 + 0.2 * noise(w, x / 3 + Math.cos(a), y / 3 + Math.sin(a), 21));
    if (j) ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    else ctx.moveTo(x + rr, y);
  }
  ctx.closePath();
}
// The s-th point of a line's course on its own tile (0 to 10): 5 is its middle.
const pointOf = (pts: Line, s: number) => pts[pts.first + s];
// Close-zoom life on the water: glints along the current of streams and rivers and, at full detail, reeds on lowland banks.
function details(w: World, ctx: Ctx, all: Line[], full: boolean) {
  ctx.lineCap = 'round';
  chevrons(ctx, all);
  for (const pts of all)
    for (let s = 1; s < pts.length - 1; s++) {
      const p = pts[s],
        q = pts[s + 1],
        o = pts[s - 1],
        l = Math.hypot(q[0] - o[0], q[1] - o[1]) || 1,
        tx = (q[0] - o[0]) / l,
        ty = (q[1] - o[1]) / l;
      const hw = p[2] / 2,
        inside = pts.trib && s - pts.first > 7; // a tributary's end lies in the main course
      if (hw > 3 && p[3] === 1 && !inside && dot(w, p[0], p[1], 31) < 0.45) {
        // a glint: a short light streak with the current
        const off = (dot(w, p[0], p[1], 32) - 0.5) * hw,
          len = 2 + 3 * dot(w, p[0], p[1], 33),
          x = p[0] - ty * off,
          y = p[1] + tx * off;
        ctx.strokeStyle = 'rgba(222,242,240,0.5)';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(x - tx * len, y - ty * len);
        ctx.lineTo(x + tx * len, y + ty * len);
        ctx.stroke();
      }
      if (!full || inside || p[3] < 1 || s % 2 || w.hp[pts.tile] > 0.7) continue; // reeds grow on the lowland
      for (const side of [-1, 1]) {
        if (dot(w, p[0], p[1], 34 + side) > 0.55) continue;
        const d = hw + 2 + 1.5 * dot(w, p[0], p[1], 36 + side),
          bx = p[0] - ty * d * side,
          by = p[1] + tx * d * side;
        for (let k = 0; k < 4; k++) {
          // a tuft of blades, darker at the foot
          const lean = (dot(w, bx, by, 40 + k) - 0.5) * 3,
            h = 3 + 2.5 * dot(w, bx, by, 44 + k),
            fx = bx + (k - 1.5) * 0.9;
          ctx.strokeStyle = k % 2 ? 'rgba(96,104,50,0.9)' : 'rgba(138,140,70,0.9)';
          ctx.lineWidth = 0.7;
          ctx.beginPath();
          ctx.moveTo(fx, by);
          ctx.lineTo(fx + lean, by - h);
          ctx.stroke();
        }
      }
    }
}
// The way the water flows (Kim, 16 Dec 2026): a pale chevron down the middle of each tile's main line, at its bend, pointing downstream (a
// line's points run from the joint upstream to the joint downstream). Drawn at the close zooms only, with the glints and the reeds.
const CHEVRON = { at: 5, arm: 0.9, min: 3.2, max: 6, width: 1.3 };
function chevrons(ctx: Ctx, all: Line[]) {
  ctx.strokeStyle = 'rgba(232,244,240,0.85)';
  ctx.lineWidth = CHEVRON.width;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (const pts of all) {
    const s = CHEVRON.at;
    if (pts.trib) continue;
    const p = pointOf(pts, s),
      q = pointOf(pts, s + 1),
      o = pointOf(pts, s - 1);
    const l = Math.hypot(q[0] - o[0], q[1] - o[1]) || 1,
      tx = (q[0] - o[0]) / l,
      ty = (q[1] - o[1]) / l,
      a = Math.min(CHEVRON.max, Math.max(CHEVRON.min, (CHEVRON.arm * p[2]) / 2));
    ctx.moveTo(p[0] - tx * a - ty * a, p[1] - ty * a + tx * a);
    ctx.lineTo(p[0], p[1]);
    ctx.lineTo(p[0] - tx * a + ty * a, p[1] - ty * a - tx * a);
  }
  ctx.stroke();
}
// White water where the river drops steeply (world/rivers whiteOf): rapids, broken water between boulders; a fall, a white sill over a
// pool of foam. Not under ice. Salmon rapids (world/landmarks) run white whatever their drop.
// The point u to the side of a line's point s, and `ahead` down its course.
function acrossOf(pts: Line, s: number, u: number, ahead: number): Vec2 {
  const p = pointOf(pts, s),
    o = pointOf(pts, s - 1),
    q = pointOf(pts, s + 1),
    l = Math.hypot(q[0] - o[0], q[1] - o[1]) || 1,
    tx = (q[0] - o[0]) / l,
    ty = (q[1] - o[1]) / l;
  return [p[0] - ty * u + tx * ahead, p[1] + tx * u + ty * ahead];
}
const isSalmon = (w: World, i: number) => kindAt(w, i) === LANDMARK.RAPIDS;
function whiteWater(w: World, ctx: Ctx, courses: Course[], all: Line[], full: boolean) {
  const lw = full ? 1 : 1.8;
  all.forEach((pts, n) => {
    const white = whiteOf(w, pts.tile) || (isSalmon(w, pts.tile) ? 1 : 0);
    if (courses[n].ice || pts.trib || !white) return;
    const across = (s: number, u: number, ahead: number) => acrossOf(pts, s, u, ahead);
    for (let s = 1; s < 10; s++) {
      const p = pointOf(pts, s),
        hw = p[2] / 2 - 0.4,
        r = (k: number) => dot(w, p[0], p[1], 60 + k);
      // broken water: short crests bowed downstream, unevenly across
      for (let k = 0; k < 3; k++) {
        const u = (k - 1) * hw * 0.62 + (r(k) - 0.5) * hw * 0.5,
          d = hw * (0.2 + 0.16 * r(k + 3)),
          a = across(s, u - d, (r(k + 6) - 0.5) * 5),
          b = across(s, u + d, (r(k + 6) - 0.5) * 5),
          m = across(s, u, (r(k + 6) - 0.5) * 5 + 2.2);
        ctx.beginPath();
        ctx.moveTo(a[0], a[1]);
        ctx.quadraticCurveTo(m[0], m[1], b[0], b[1]);
        ctx.strokeStyle = 'rgba(246,250,248,0.92)';
        ctx.lineWidth = (0.9 + 0.7 * r(k + 9)) * lw;
        ctx.stroke();
      }
      if (s % 3 === 1) {
        const [x, y] = across(s, (r(13) < 0.5 ? -1 : 1) * hw * (0.55 + 0.5 * r(14)), 0);
        boulder(ctx, x, y, 1.5 + 1.1 * r(15), lw);
      }
    }
    if (white === 2) sill(ctx, across, pts, lw);
  });
}
function boulder(ctx: Ctx, x: number, y: number, r: number, lw: number) {
  ctx.beginPath();
  ctx.ellipse(x, y, r * 1.1, r * 0.85, 0, 0, 7);
  ctx.fillStyle = 'rgb(176,166,154)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(60,46,40,0.85)';
  ctx.lineWidth = 0.6 * lw;
  ctx.stroke();
}
// Salmon rapids (world/landmarks; Kim, 22 Dec 2026): great boulders in the white water and along its banks, seen under the ice too, and
// in the summer's look salmon leaping up between them. [point of the line, side in half widths, radius] of each boulder; [point, side,
// half its length] of each fish.
const SILL_STONES = [
  [2, -1.25, 3.6],
  [3, 0.5, 2.2],
  [4, 1.4, 4.4],
  [6, -1.35, 4],
  [6, -0.1, 2.4],
  [8, 1.2, 3.4],
  [8, -0.9, 2.3],
];
const LEAPS = [
  [3, 0, 7],
  [7, 0.1, 7.5],
];
function salmonRapids(w: World, ctx: Ctx, courses: Course[], all: Line[], look: TileLooks, lw: number) {
  all.forEach((pts, n) => {
    if (pts.trib || !isSalmon(w, pts.tile)) return;
    const hw = pointOf(pts, 5)[2] / 2,
      tint = look ? M_draw_season.tintOf(look[pts.tile]) : M_draw_season.TINT.summer,
      snow = tint === M_draw_season.TINT.snow;
    for (const [s, u, r] of SILL_STONES) {
      const [x, y] = acrossOf(pts, s, u * hw, 0);
      boulder(ctx, x, y, r, lw);
      ctx.beginPath(); // its lit crown, or the snow on it
      ctx.ellipse(x - r * 0.2, y - r * 0.32, r * 0.72, r * 0.4, 0, 0, 7);
      ctx.fillStyle = snow ? 'rgb(246,249,252)' : 'rgb(208,199,186)';
      ctx.fill();
    }
    if (courses[n].ice || tint !== M_draw_season.TINT.summer) return;
    const way = pointOf(pts, 8)[0] < pointOf(pts, 2)[0] ? 1 : -1; // they leap up the river
    for (const [s, u, half] of LEAPS) salmon(ctx, acrossOf(pts, s, u * hw, 0), half, way, lw);
  });
}
// One salmon in its leap, over the foam it left: a silver body bent like a bow, a dark back, a forked tail; way 1 faces right.
function salmon(ctx: Ctx, [x, y]: Vec2, half: number, way: number, lw: number) {
  const P = (dx: number, dy: number): Vec2 => [x + dx * half * way, y - 2 + dy * half],
    curve = (from: Vec2, over: Vec2, to: Vec2) => {
      ctx.lineTo(...from);
      ctx.quadraticCurveTo(...over, ...to);
    };
  ctx.strokeStyle = 'rgba(246,250,248,0.95)';
  ctx.lineWidth = 1.1 * lw;
  ctx.beginPath();
  ctx.ellipse(...P(-0.8, 0.95), half * 0.55, half * 0.2, 0, 0, 7);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(...P(-0.86, 0.5));
  curve(P(-0.86, 0.5), P(-0.35, -1), P(1, -0.72));
  curve(P(1, -0.62), P(0.35, 0.36), P(-0.72, 0.66));
  curve(P(-0.72, 0.62), P(-0.9, 0.8), P(-0.8, 1.05));
  curve(P(-1, 0.72), P(-1.2, 0.6), P(-1.34, 0.56));
  ctx.closePath();
  ctx.strokeStyle = 'rgba(44,32,28,0.9)';
  ctx.lineWidth = 1.1 * lw;
  ctx.stroke();
  ctx.fillStyle = 'rgb(232,206,196)';
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(...P(-0.74, 0.36));
  ctx.quadraticCurveTo(...P(-0.3, -0.72), ...P(0.86, -0.64));
  ctx.strokeStyle = 'rgb(104,124,138)';
  ctx.lineWidth = half * 0.2;
  ctx.stroke();
}
// A fall at the middle of the tile: a dark lip across the course, white water combed down from it, and foam where it lands.
function sill(ctx: Ctx, across: (s: number, u: number, ahead: number) => Vec2, pts: Line, lw: number) {
  const s = 5,
    wide = pointOf(pts, s)[2],
    hw = wide / 2 - 0.3,
    long = 5 + wide * 0.25,
    n = Math.max(5, Math.round(hw * 1.1));
  const side = (ahead: number, rev: boolean) =>
    Array.from({ length: n + 1 }, (_, k) => {
      const v = (k / n) * 2 - 1;
      return across(s, (rev ? -v : v) * hw, ahead + 1.6 * (1 - v * v));
    });
  const fill = (ring: Vec2[], css: string) => {
    ctx.beginPath();
    ring.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    ctx.fillStyle = css;
    ctx.fill();
  };
  fill([...side(0, false), ...side(long, true)], 'rgb(240,246,246)');
  ctx.strokeStyle = 'rgba(112,152,162,0.85)';
  ctx.lineWidth = 0.7 * lw;
  ctx.beginPath();
  for (let k = 1; k < n; k++) {
    const u = ((k / n) * 2 - 1) * hw,
      a = across(s, u, 1.5),
      b = across(s, u, long * (k % 2 ? 0.95 : 0.7));
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
  }
  ctx.stroke();
  for (let k = 0; k <= n; k++) {
    const [x, y] = across(s, ((k / n) * 2 - 1) * hw * 0.95, long + 1.2 + (k % 2));
    ctx.beginPath();
    ctx.arc(x, y, 1.5 + (k % 3) * 0.35, 0, 7);
    ctx.fillStyle = 'rgba(248,252,250,0.95)';
    ctx.fill();
  }
  const lip = side(0, false);
  ctx.beginPath();
  lip.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.strokeStyle = 'rgba(70,84,88,0.9)';
  ctx.lineWidth = 1.1 * lw;
  ctx.stroke();
}
// Fords at the two closest zooms: a riffle of pale gravel across the main course at the middle of the tile, and stepping stones on it.
function crossings(w: World, ctx: Ctx, all: Line[]) {
  for (const pts of all) {
    // @reads w.crossing: per river tile, as the fords are drawn
    if (pts.trib || w.crossing[pts.tile] !== 1 || w.river[pts.tile] < KIND.brook) continue; // a brook is waded anywhere: no mark
    const p = pointOf(pts, 5),
      o = pointOf(pts, 4),
      q = pointOf(pts, 6),
      l = Math.hypot(q[0] - o[0], q[1] - o[1]) || 1,
      tx = (q[0] - o[0]) / l,
      ty = (q[1] - o[1]) / l;
    const half = p[2] / 2 + 3,
      n = Math.max(3, Math.round(p[2] / 3)),
      ang = Math.atan2(tx, -ty);
    ctx.fillStyle = 'rgba(184,198,170,0.75)';
    ctx.beginPath();
    ctx.ellipse(p[0], p[1], half, 6, ang, 0, 2 * Math.PI);
    ctx.fill();
    ctx.fillStyle = 'rgba(206,212,186,0.6)';
    ctx.beginPath();
    ctx.ellipse(p[0], p[1], half - 2, 3.5, ang, 0, 2 * Math.PI);
    ctx.fill();
    for (let k = 0; k < n; k++) {
      // the stones, each with a shadow on its downstream side
      const u = ((k + 0.5) / n) * 2 - 1,
        j = (dot(w, p[0] + k, p[1], 50) - 0.5) * 2.4,
        x = p[0] - ty * u * (half - 2) + tx * j;
      const y = p[1] + tx * u * (half - 2) + ty * j,
        r = 1.9 + 0.9 * dot(w, x, y, 51);
      ctx.fillStyle = 'rgba(40,60,60,0.45)';
      ctx.beginPath();
      ctx.ellipse(x + tx * 0.9 + 0.3, y + ty * 0.9 + 0.6, r, r * 0.8, 0, 0, 2 * Math.PI);
      ctx.fill();
      ctx.fillStyle = 'rgb(148,144,132)';
      ctx.beginPath();
      ctx.ellipse(x, y, r, r * 0.8, 0, 0, 2 * Math.PI);
      ctx.fill();
      ctx.fillStyle = 'rgba(214,210,196,0.7)';
      ctx.beginPath();
      ctx.ellipse(x - r * 0.3, y - r * 0.3, r * 0.4, r * 0.3, 0, 0, 2 * Math.PI);
      ctx.fill();
    }
  }
}
// The lines drawn for tile i: a brook shows at the closest zoom (full) only, so the overview keeps to streams and rivers (Kim, 15 Dec 2026).
const shown = (w: World, i: number, full: boolean) => (full || w.river[i] >= KIND.brook ? lines(w, i) : []);
// The look of a river (Kim, 22 Dec 2026): sandy banks with no contour, damp ground along them, the lakes' own water, and a deeper middle.
// Each layer over the one before: its colours open and under the ices (draw/season ICE: weak, bears), under which no damp shows and
// the banks are the snow's shade; whether it is a bank, which stops at the shore; and how far it reaches from the middle, by the water's half-width there.
const ICES = M_draw_season.ICE_CSS;
const DAMP = ['rgba(74,112,70,0.2)', '', ''];
const SAND = ['rgb(206,190,146)', 'rgb(158,168,182)', 'rgb(166,178,194)'];
const WATER = [`rgb(${LAKE.join()})`, ICES[1], ICES[2]];
const DEEP = ['rgb(112,152,158)', '', ''];
// A drawn course: its points, whether it runs out into the sea, whether it rises at a spring, and its ice.
type Course = { pts: Point[]; sea: boolean; spring: boolean; ice: number };
type Reach = (p: Point) => number;
type Layer = { css: string[]; bank: boolean; reach: Reach };
function layersNear(w: World, sc: number): Layer[] {
  const wave = (p: Point, d: number, s: number) => noise(w, p[0] / d, p[1] / d, s),
    half = (p: Point) => Math.max(0.5 / sc, p[2] / 2 + 0.5 * wave(p, 5, 9)),
    sand = (p: Point) => Math.min(2.4, 0.9 + 0.12 * p[2]);
  return [
    ...[11, 8, 5.5].map((far) => ({
      css: DAMP,
      bank: true,
      reach: (p: Point) => half(p) + Math.min(1, p[2] / 9) * (far + 2.5 * wave(p, 9, 12)),
    })),
    { css: SAND, bank: true, reach: (p) => half(p) + sand(p) * (1 + 0.35 * wave(p, 6, 14)) },
    { css: WATER, bank: false, reach: half },
    { css: DEEP, bank: false, reach: (p) => (p[2] > 7 ? half(p) * 0.55 * p[4] : 0) },
  ];
}
// Far off, a river is drawn wider than it is and swells more than it does, from a hair where a stream begins to five texels where a river
// is `full` wide, its banks with it, so that it can be seen to grow on its way (Kim, 22 Dec 2026). `px` is a texel in map units.
// No layer reaches further than `most` texels from a course's middle (layersFar: 6), an edge's blending included.
const FAR = { hair: 7, full: 20, most: 8 };
function layersFar(px: number): Layer[] {
  const grown = (p: Point) => Math.max(0, Math.min(1, (p[2] - FAR.hair) / (FAR.full - FAR.hair))),
    half = (p: Point) => px * (0.4 + 2.2 * grown(p));
  return [
    { css: DAMP, bank: true, reach: (p) => half(p) + px * (0.8 + 2.6 * grown(p)) },
    { css: DAMP, bank: true, reach: (p) => half(p) + px * (0.6 + 1.6 * grown(p)) },
    { css: SAND, bank: true, reach: (p) => half(p) + px * (0.3 + 0.6 * grown(p)) },
    { css: WATER, bank: false, reach: half },
  ];
}
// Fills one layer of all the courses, those of one ice in one path. A course's spring is a small pool.
function fillLayer(w: World, ctx: Ctx, courses: Course[], { css, bank, reach }: Layer) {
  for (let ice = 0; ice < 3; ice++) {
    let any = false;
    if (!css[ice]) continue;
    ctx.beginPath();
    for (const c of courses) {
      if (c.ice !== ice) continue;
      const pts = bank ? c.pts.filter((p) => p[3] === 1) : c.pts;
      if (pts.length > 1) {
        outline(ctx, pts, reach);
        any = true;
      }
      if (!c.spring) continue;
      const [x, y] = c.pts[0],
        r = reach([x, y, 2 * (3.5 + 2.5 * dot(w, x, y, 30)), 1, 1]);
      if (r > 0) {
        pool(w, ctx, x, y, r);
        any = true;
      }
    }
    if (!any) continue;
    ctx.fillStyle = css[ice];
    ctx.fill();
  }
}
// Out toward the sea open water takes the shallows' colour, over a course's last `n` points.
function fadeOut(ctx: Ctx, courses: Course[], reach: Reach, n: number) {
  const shallow = SEA[0].join();
  for (const { pts, sea, ice } of courses) {
    if (!sea || ice) continue;
    const from = Math.max(0, pts.length - n),
      a = pts[from],
      b = pts.findLast((p) => p[3] === 1) ?? pts[pts.length - 1],
      g = ctx.createLinearGradient(a[0], a[1], b[0], b[1]);
    g.addColorStop(0, `rgba(${shallow},0)`);
    g.addColorStop(1, `rgb(${shallow})`);
    ctx.beginPath();
    outline(ctx, pts.slice(from), reach);
    ctx.fillStyle = g;
    ctx.fill();
  }
}
const iceOf = (look: TileLooks, i: number) => (look ? M_draw_season.lakeOf(look[i]) : 0);
const toSea = (w: World, i: number) => !!w.water[w.riverTo[i]] && !!w.ocean[w.riverTo[i]];
// The overview's courses: each stream and river whole, from its head to the water or to the course it joins, the longest first, smoothed
// over its tiles' turns, and cut where its ice changes.
// Kept for the looks they were last asked in, as the overview's chunks are painted one after another in the same: a world's rivers never
// change, and a new season's looks are a new array (page/chunks refreshSeason). boxes: what each course lies in (boxOf).
const FAR_COURSES = new WeakMap<World, { look: TileLooks; courses: Course[]; boxes: number[][] }>(); // lint-allow: derived from the world
function coursesFar(w: World, look: TileLooks) {
  const had = FAR_COURSES.get(w);
  if (had && had.look === look) return had;
  const seen = new Uint8Array(w.N),
    courses = heads(w, KIND.brook).flatMap((head) => course(w, head, seen, look)),
    made = { look, courses, boxes: courses.map(boxOf) };
  FAR_COURSES.set(w, made);
  return made;
}
// The box a course's points lie in: [left, top, right, bottom].
function boxOf({ pts }: Course) {
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of pts) {
    if (x < box[0]) box[0] = x;
    if (y < box[1]) box[1] = y;
    if (x > box[2]) box[2] = x;
    if (y > box[3]) box[3] = y;
  }
  return box;
}
// Those of them that show in the chunk (x0, y0, size units wide), a texel `px` units.
function coursesIn(w: World, look: TileLooks, x0: number, y0: number, size: number, px: number) {
  const { courses, boxes } = coursesFar(w, look),
    m = FAR.most * px;
  return courses.filter((_, n) => {
    const [a, b, c, d] = boxes[n];
    return c > x0 - m && a < x0 + size + m && d > y0 - m && b < y0 + size + m;
  });
}
function course(w: World, head: number, seen: Uint8Array, look: TileLooks): Course[] {
  const { pts: raw, tiles, ends: wet } = downstream(w, head, seen),
    ices = tiles.map((t) => iceOf(look, t)),
    last = tiles[tiles.length - 1];
  let pts = raw;
  const mix = (a: Point, b: Point, t: number) => a.map((v, m) => v + (b[m] - v) * t) as Point,
    ends = (k: number) => k === 0 || k >= pts.length - (wet ? 2 : 1); // these stay: the mouth lies in its hex side
  for (let r = 0; r < 2; r++) pts = pts.map((p, k) => (ends(k) ? p : mix(p, mix(pts[k - 1], pts[k + 1], 0.5), 0.5)));
  const res: Course[] = [];
  for (let a = 0; a < pts.length - 1;) {
    let b = a + 1;
    while (b < pts.length - 1 && ices[b] === ices[a]) b++;
    res.push({
      pts: rounded(pts.slice(a, b + 1), mix),
      sea: b === pts.length - 1 && toSea(w, last),
      spring: false,
      ice: ices[a],
    });
    a = b;
  }
  return res;
}
// The line with its corners cut twice (Chaikin), its ends where they were.
function rounded(pts: Point[], mix: (a: Point, b: Point, t: number) => Point) {
  for (let r = 0; r < 2; r++) {
    const cut = [pts[0]];
    for (let k = 1; k < pts.length; k++) cut.push(mix(pts[k - 1], pts[k], 0.25), mix(pts[k - 1], pts[k], 0.75));
    cut.push(pts[pts.length - 1]);
    pts = cut;
  }
  return pts;
}
// The lines of the river tiles in or near a chunk (x0, y0 to x1, y1).
function linesNear(w: World, x0: number, y0: number, size: number, full: boolean) {
  const { R, HW, AP, COLS, ROWS } = w,
    M = 2 * R,
    all: Line[] = [];
  const r0 = Math.max(0, Math.floor((y0 - M - R) / (1.5 * R))),
    r1 = Math.min(ROWS - 1, Math.ceil((y0 + size + M - R) / (1.5 * R)));
  const c0 = Math.max(0, Math.floor((x0 - M - AP) / HW)),
    c1 = Math.min(COLS - 1, Math.ceil((x0 + size + M - AP) / HW));
  for (let row = r0; row <= r1; row++)
    for (let col = c0; col <= c1; col++) all.push(...shown(w, tileOn(w, col, row), full));
  return all;
}
// Paints the rivers of one map chunk onto ctx, over the baked land and under the decorations. lv: draw/bake LV[level]; full: level 0,
// the only level that draws brooks.
// The paint only takes where the chunk already holds land (or the foam along a shore), so a river ends at the painted coastline.
// look: the tiles' season looks (draw/season tileLooks), or none: a river is iced as a lake is, by its tile's look (VB-083).
function drawChunk(w: World, ctx: Ctx, lv: Level, cx: number, cy: number, full: boolean, look: TileLooks = null) {
  const sc = lv.scale,
    x0 = cx * lv.size,
    y0 = cy * lv.size,
    far = sc < 1 / 3, // the overview
    all = far ? [] : linesNear(w, x0, y0, lv.size, full),
    courses = far
      ? coursesIn(w, look, x0, y0, lv.size, 1 / sc)
      : all.map((pts) => ({
          pts,
          sea: !pts.trib && toSea(w, pts.tile),
          spring: pts.spring,
          ice: iceOf(look, pts.tile),
        }));
  if (!courses.length) return;
  ctx.setTransform(sc, 0, 0, sc, -x0 * sc, -y0 * sc);
  ctx.globalCompositeOperation = 'source-atop';
  const layers = far ? layersFar(1 / sc) : layersNear(w, sc);
  for (const layer of layers) fillLayer(w, ctx, courses, layer);
  for (const { css, reach } of layers) if (css === WATER) fadeOut(ctx, courses, reach, far ? 12 : 11);
  if (!far) {
    crossings(w, ctx, all);
    details(w, ctx, all, full);
    whiteWater(w, ctx, courses, all, full);
    salmonRapids(w, ctx, courses, all, look, full ? 1 : 1.6);
  }
  ctx.globalCompositeOperation = 'source-over';
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

// Squared distance from point (x, y) to the segment a-b.
function dist2(x: number, y: number, a: Point, b: Point) {
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l2)) : 0,
    px = a[0] + t * dx - x,
    py = a[1] + t * dy - y;
  return px * px + py * py;
}
// Drops the decoration items ({t, x, y, ...}) that stand in a river or on its bank, or whose crown (a tree's, 10 units above its foot)
// would hide one, in place, and returns the array. loc: world/grid's hexLocator(w).
function thin<T extends { t: string; x: number; y: number }>(
  w: World,
  items: T[],
  loc: ReturnType<typeof hexLocator>,
): T[] {
  const o = [0, 0],
    cache = new Map<number, Line[]>(),
    near = (x: number, y: number) => {
      const t = loc(x, y, o);
      if (t < 0) return false;
      for (let k = -1; k < 6; k++) {
        const i = k < 0 ? t : w.nb[t * 6 + k];
        if (i < 0 || !w.river[i]) continue;
        let ls = cache.get(i);
        if (!ls) {
          ls = lines(w, i);
          cache.set(i, ls);
        }
        for (const pts of ls)
          for (let s = 1; s < pts.length; s++) {
            const r = Math.max(pts[s - 1][2], pts[s][2]) / 2 + 5;
            if (dist2(x, y, pts[s - 1], pts[s]) < r * r) return true;
          }
      }
      return false;
    };
  let n = 0;
  for (const it of items)
    if (!near(it.x, it.y) && !((it.t === 'broad' || it.t === 'pine') && near(it.x, it.y - 10))) items[n++] = it;
  items.length = n;
  return items;
}
export { width, lines, drawChunk, thin };

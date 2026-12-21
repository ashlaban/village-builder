// @sys draw/marks [presentation]: what stands on the land in the map chunks, drawn as a church mural: trees, stones, flowers, marsh pools, hill humps and crags
// ===== The marks of the land. draw/bake chooses what stands on each tile (decorateChunk); this module only draws the items it is given. =====
// One dark contour round flat earth colours, as in page/farmart, so that the ground and the farms on it are of one hand. Relief that the
// light of the bake cannot show at a tile's size is drawn as a figure: a hump for a hill, a peaked crag washed thinly over the ground, with a lit
// and a shaded face for a
// mountain, capped with limewash where the snow lies.
// Listed after sim.js, in the presentation layer, before draw/bake, which calls it.

import type { mulberry32 } from '../gen/noise.ts';
import { TINT } from './season.ts';

// The canvas a mark is drawn on, a point of two numbers, gen's seeded generator and its numbers, and the sprites of trees and shrubs.
type Ctx = CanvasRenderingContext2D;
type Vec2 = [number, number];
type Rnd = ReturnType<typeof mulberry32>;
type At = (dx: number, dy: number) => [number, number]; // a landmark's point from its own units
type Sprites = Record<string, CanvasImageSource[]>;
// The items draw/bake gives, by their kind t: trees and shrubs, stones, flowers and marshes (each with its seed s), hills and crags, and the
// landmarks (world/landmarks): a giant oak in its season's leaves (k, draw/season TINT) and an erratic boulder.
type Mark =
  | { t: 'broad'; x: number; y: number; sc: number; v: number; k: number }
  | { t: 'pine'; x: number; y: number; sc: number; v: number; k?: number }
  | { t: 'shrub'; x: number; y: number; v: number; snow: boolean }
  | { t: 'stone'; x: number; y: number; r: number; snow: boolean }
  | { t: 'flowers'; x: number; y: number; s: number }
  | { t: 'marsh'; x: number; y: number; s: number }
  | { t: 'hump'; x: number; y: number; wd: number; h: number; snow: boolean }
  | { t: 'crag'; x: number; y: number; wd: number; h: number; v: number; snow: boolean }
  | { t: 'oak'; x: number; y: number; sc: number; k: number }
  | { t: 'boulder'; x: number; y: number; sc: number }
  | { t: 'seals'; x: number; y: number; sc: number }
  | { t: 'spring'; x: number; y: number; sc: number };

const ROCK = 'rgba(84,66,58,0.7)'; // a crag's contour: softer than the ink, so that a range reads as ground, not as figures
const INK = 'rgb(44,32,28)',
  SNOW = 'rgb(246,249,252)',
  LEAF = 'rgb(84,116,70)',
  PETALS = ['rgb(250,246,232)', 'rgb(232,190,70)', 'rgb(190,64,46)'];
const path = (ctx: Ctx, pts: Vec2[]) => {
  ctx.beginPath();
  pts.forEach(([x, y], k: number) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
};
// a point of the tile round (x, y), within k tile radii
const strew = (rnd: Rnd, x: number, y: number, R: number, k: number): Vec2 => {
  const a = rnd() * 6.283,
    d = Math.sqrt(rnd()) * R * k;
  return [x + Math.cos(a) * d, y + Math.sin(a) * d * 0.9];
};

function stone(ctx: Ctx, it: Extract<Mark, { t: 'stone' }>) {
  ctx.beginPath();
  ctx.ellipse(it.x, it.y, it.r * 1.05, it.r * 0.74, 0, 0, 7);
  ctx.fillStyle = it.snow ? 'rgb(190,192,196)' : 'rgb(222,214,198)';
  ctx.fill();
  if (it.snow) {
    // a cap on its upper half, inside the contour
    ctx.beginPath();
    ctx.ellipse(it.x, it.y, it.r * 1.05, it.r * 0.74, 0, Math.PI, 0);
    ctx.fillStyle = SNOW;
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(it.x, it.y, it.r * 1.05, it.r * 0.74, 0, 0, 7);
  }
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.75;
  ctx.stroke();
}
// sprigs of three strokes in green earth, and flowers as trefoils of three dots on a stalk
function flowers(ctx: Ctx, it: Extract<Mark, { t: 'flowers' }>, R: number, rnd: Rnd) {
  const c0 = PETALS[(rnd() * 3) | 0];
  ctx.strokeStyle = LEAF;
  ctx.lineWidth = 0.8;
  for (let k = 0; k < 6; k++) {
    const [x, y] = strew(rnd, it.x, it.y, R, 0.72);
    ctx.beginPath();
    ctx.moveTo(x - 1.8, y - 2.6);
    ctx.lineTo(x, y);
    ctx.lineTo(x, y - 3.4);
    ctx.moveTo(x, y);
    ctx.lineTo(x + 1.8, y - 2.6);
    ctx.stroke();
  }
  for (let k = 0; k < 4; k++) {
    const [x, y] = strew(rnd, it.x, it.y, R, 0.7);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x, y - 3);
    ctx.stroke();
    ctx.fillStyle = rnd() < 0.75 ? c0 : PETALS[(rnd() * 3) | 0];
    for (const [ox, oy] of [
      [-1.1, -3.4],
      [1.1, -3.4],
      [0, -5],
    ]) {
      ctx.beginPath();
      ctx.arc(x + ox, y + oy, 1.05, 0, 7);
      ctx.fill();
    }
  }
}
// pools inside a contour with one pale ripple, and up close reeds with red-brown heads
function marsh(ctx: Ctx, it: Extract<Mark, { t: 'marsh' }>, R: number, rnd: Rnd, full: boolean, lw: number) {
  for (let k = 1 + ((rnd() * 2) | 0); k > 0; k--) {
    const [x, y] = strew(rnd, it.x, it.y, R, 0.45),
      rw = 4.5 + rnd() * 5;
    ctx.beginPath();
    ctx.ellipse(x, y, rw, rw * 0.48, 0, 0, 7);
    ctx.fillStyle = 'rgb(124,160,164)';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.8 * lw;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x - rw * 0.5, y);
    ctx.quadraticCurveTo(x - rw * 0.25, y - 1.4, x, y);
    ctx.quadraticCurveTo(x + rw * 0.25, y + 1.4, x + rw * 0.5, y);
    ctx.strokeStyle = 'rgb(232,236,222)';
    ctx.lineWidth = 0.7;
    ctx.stroke();
  }
  if (!full) return;
  for (let k = 0; k < 5; k++) {
    const [x, y] = strew(rnd, it.x, it.y, R, 0.7);
    ctx.strokeStyle = LEAF;
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    for (let s = -1; s <= 1; s++) {
      ctx.moveTo(x + s * 1.1, y);
      ctx.lineTo(x + s * 2.2, y - 5);
    }
    ctx.stroke();
    ctx.fillStyle = 'rgb(150,70,48)';
    for (let s = -1; s <= 1; s++) {
      ctx.beginPath();
      ctx.ellipse(x + s * 2.2, y - 5.6, 0.7, 1.3, 0, 0, 7);
      ctx.fill();
    }
  }
}
// a hill: a pale hump under one contour, hatched on its far side
function hump(ctx: Ctx, it: Extract<Mark, { t: 'hump' }>, lw: number) {
  const { x, y, wd, h } = it,
    top = () => {
      ctx.beginPath();
      ctx.moveTo(x - wd, y);
      ctx.quadraticCurveTo(x - wd * 0.1, y - h * 2.3, x + wd, y);
    };
  top();
  ctx.closePath();
  ctx.fillStyle = it.snow ? 'rgb(238,242,246)' : 'rgb(222,210,146)';
  ctx.fill();
  top();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.2 * lw;
  ctx.stroke();
  ctx.beginPath();
  for (let q = 0; q < 3; q++) {
    const a = x + wd * (0.25 + q * 0.22),
      b = y - h * (0.78 - q * 0.26);
    ctx.moveTo(a, b);
    ctx.lineTo(a + wd * 0.1, b + h * 0.5);
  }
  ctx.strokeStyle = it.snow ? 'rgb(140,152,168)' : 'rgb(140,110,70)';
  ctx.lineWidth = 0.8 * lw;
  ctx.stroke();
}
// a mountain: a peak of straight edges, its ridge running down from the summit between a lit face and a shaded one
function crag(ctx: Ctx, it: Extract<Mark, { t: 'crag' }>, lw: number) {
  const { x, y, wd, h, v } = it,
    top = y - h;
  const edge: Vec2[] = [
    [x - wd, y],
    [x - wd * 0.58, y - h * (0.4 + v * 0.1)],
    [x - wd * 0.3, y - h * 0.66],
    [x, top],
    [x + wd * 0.36, y - h * (0.5 + v * 0.1)],
    [x + wd * 0.62, y - h * 0.3],
    [x + wd, y],
  ];
  const ridge: Vec2[] = [
    [x, top],
    [x + wd * 0.1, y - h * 0.64],
    [x - wd * 0.08, y - h * 0.36],
    [x + wd * 0.14, y],
  ];
  path(ctx, edge);
  ctx.closePath();
  ctx.fillStyle = 'rgba(236,228,212,0.42)';
  ctx.fill();
  path(ctx, [...ridge, ...edge.slice(3).reverse()]);
  ctx.closePath();
  ctx.fillStyle = v < 0.5 ? 'rgba(96,80,74,0.3)' : 'rgba(110,78,66,0.28)';
  ctx.fill();
  if (it.snow) {
    const line: Vec2[] = [];
    for (let q = 0; q <= 8; q++) line.push([x - wd + (q * wd) / 4, y - h * (0.5 + (q % 2 ? 0.1 : 0))]);
    ctx.save();
    path(ctx, edge);
    ctx.closePath();
    ctx.clip();
    path(ctx, [[x - wd, top - 2], ...line, [x + wd, top - 2]]);
    ctx.closePath();
    ctx.fillStyle = 'rgba(250,248,238,0.8)';
    ctx.fill();
    path(ctx, [...ridge.slice(0, 2), ...edge.slice(3, 5).reverse()]);
    ctx.closePath();
    ctx.fillStyle = 'rgba(120,130,140,0.3)';
    ctx.fill();
    path(ctx, line);
    ctx.strokeStyle = ROCK;
    ctx.lineWidth = 0.5 * lw;
    ctx.stroke();
    ctx.restore();
  }
  path(ctx, ridge);
  ctx.strokeStyle = ROCK;
  ctx.lineWidth = 0.6 * lw;
  ctx.stroke();
  path(ctx, edge);
  ctx.lineWidth = 0.95 * lw;
  ctx.stroke();
}

// ---- the landmarks: one large figure each, in map units for a hex of circumradius 28 times sc ----
// The giant oak's crown by the season (draw/season TINT): summer, spring, autumn, then bare (winter and snow): [leaf, light] or null.
const OAK_LEAF: ([string, string] | null)[] = [
  ['rgb(70,104,58)', 'rgb(112,146,78)'],
  ['rgb(98,138,66)', 'rgb(148,180,96)'],
  ['rgb(150,102,48)', 'rgb(198,146,66)'],
  null,
  null,
];
// a giant oak: a broad trunk on spreading roots under a crown of lobes, wider than any tree of the wood; bare in winter, its limbs drawn
function oak(ctx: Ctx, it: Extract<Mark, { t: 'oak' }>, lw: number) {
  const q = 0.62 * it.sc,
    P: At = (dx, dy) => [it.x + dx * q, it.y + dy * q];
  ctx.fillStyle = 'rgba(28,36,24,0.3)';
  ctx.beginPath();
  ctx.ellipse(it.x + 6 * q, it.y + 3 * q, 36 * q, 12 * q, 0, 0, 7);
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.1 * lw;
  ctx.fillStyle = 'rgb(112,84,60)';
  path(ctx, [P(-10, 2), P(-5, -8), P(-5, -22), P(5, -22), P(5, -8), P(11, 2), P(0, -1)]);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  const leaf = OAK_LEAF[it.k] ?? null;
  if (leaf) oakCrown(ctx, P, q, leaf, lw);
  else oakLimbs(ctx, P, q, lw);
}
// the bare limbs: forks out from the top of the trunk
function oakLimbs(ctx: Ctx, P: At, q: number, lw: number) {
  ctx.lineWidth = 2.2 * q * lw;
  ctx.strokeStyle = 'rgb(92,70,52)';
  for (const [a, b, c, d] of [
    [-3, -20, -24, -44],
    [3, -20, 22, -46],
    [0, -22, -4, -58],
    [-14, -32, -30, -30],
    [12, -34, 30, -28],
    [-2, -40, 10, -60],
  ]) {
    ctx.beginPath();
    ctx.moveTo(...P(a, b));
    ctx.lineTo(...P(c, d));
    ctx.stroke();
  }
}
const OAK_LOBES = [
  [-22, -34, 15],
  [22, -34, 15],
  [-12, -48, 16],
  [12, -50, 16],
  [0, -38, 18],
  [-26, -22, 11],
  [26, -22, 11],
  [0, -58, 12],
];
// the crown: lobes under one contour (each outlined, then filled again inside so that the inner lines go), lit patches on top
function oakCrown(ctx: Ctx, P: At, q: number, leaf: [string, string], lw: number) {
  ctx.fillStyle = leaf[0];
  ctx.lineWidth = 1.1 * lw;
  for (const [dx, dy, r] of OAK_LOBES) {
    ctx.beginPath();
    ctx.arc(...P(dx, dy), r * q, 0, 7);
    ctx.fill();
    ctx.stroke();
  }
  for (const [dx, dy, r] of OAK_LOBES) {
    ctx.beginPath();
    ctx.arc(...P(dx, dy), r * q - 0.9 * lw, 0, 7);
    ctx.fill();
  }
  ctx.fillStyle = leaf[1];
  for (const [dx, dy, r] of [
    [-14, -52, 7],
    [6, -56, 6],
    [-24, -38, 6],
    [16, -40, 6],
  ]) {
    ctx.beginPath();
    ctx.arc(...P(dx, dy), r * q, 0, 7);
    ctx.fill();
  }
}
// an erratic boulder: a great rounded stone with a lit and a shaded face, a crack and lichen, a small stone beside it
function boulder(ctx: Ctx, it: Extract<Mark, { t: 'boulder' }>, lw: number) {
  const q = 0.6 * it.sc,
    { x, y } = it,
    P = (dx: number, dy: number): [number, number] => [x + dx * q, y + dy * q];
  ctx.fillStyle = 'rgba(28,36,24,0.3)';
  ctx.beginPath();
  ctx.ellipse(x + 6 * q, y + 3 * q, 34 * q, 10 * q, 0, 0, 7);
  ctx.fill();
  const out = [P(-30, 0), P(-32, -12), P(-24, -28), P(-8, -36), P(10, -34), P(24, -24), P(31, -10), P(28, 0)];
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.2 * lw;
  path(ctx, out);
  ctx.closePath();
  ctx.fillStyle = 'rgb(206,198,184)';
  ctx.fill();
  path(ctx, [P(6, -34), P(24, -24), P(31, -10), P(28, 0), P(4, 0), P(10, -16)]);
  ctx.closePath();
  ctx.fillStyle = 'rgb(160,150,138)';
  ctx.fill();
  path(ctx, out);
  ctx.closePath();
  ctx.stroke();
  ctx.lineWidth = 0.8 * lw;
  path(ctx, [P(-6, -35), P(-2, -24), P(-8, -12)]);
  ctx.stroke();
  ctx.fillStyle = 'rgb(196,180,92)';
  for (const [dx, dy, r] of [
    [-18, -20, 3],
    [-14, -26, 2],
    [14, -20, 2.5],
    [-22, -8, 2],
  ]) {
    ctx.beginPath();
    ctx.arc(...P(dx, dy), r * q, 0, 7);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.ellipse(...P(38, -2), 6 * q, 4 * q, 0, 0, 7);
  ctx.fillStyle = 'rgb(222,214,198)';
  ctx.fill();
  ctx.lineWidth = 0.75 * lw;
  ctx.stroke();
}
// a seal skerry: a low bare rock awash at its foot, three grey seals hauled out on it (one head up), drawn over the skerry's own rock
function seals(ctx: Ctx, it: Extract<Mark, { t: 'seals' }>, lw: number) {
  const q = 0.95 * it.sc,
    { x, y } = it,
    P = (dx: number, dy: number): [number, number] => [x + dx * q, y + dy * q];
  ctx.fillStyle = 'rgba(236,242,244,0.7)'; // the swell breaking round it
  ctx.beginPath();
  ctx.ellipse(x, y + 2 * q, 40 * q, 9 * q, 0, 0, 7);
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.1 * lw;
  path(ctx, [P(-34, 2), P(-28, -12), P(-10, -20), P(12, -19), P(29, -10), P(35, 2)]);
  ctx.closePath();
  ctx.fillStyle = 'rgb(150,146,140)';
  ctx.fill();
  ctx.stroke();
  for (const [dx, dy, len, up] of [
    [-14, -14, 11, 0],
    [5, -19, 12, 1],
    [19, -10, 9, 0],
  ]) {
    ctx.beginPath();
    ctx.ellipse(...P(dx, dy), len * q, 4.2 * q, -0.08, 0, 7);
    ctx.fillStyle = 'rgb(96,100,104)';
    ctx.fill();
    ctx.lineWidth = 0.8 * lw;
    ctx.stroke();
    ctx.beginPath(); // the head, raised or resting, at the body's left end
    ctx.arc(...P(dx - len + 1, dy - (up ? 5 : 1.5)), 3.2 * q, 0, 7);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath(); // the tail flippers
    ctx.moveTo(...P(dx + len - 1, dy));
    ctx.lineTo(...P(dx + len + 4, dy - 2.5));
    ctx.moveTo(...P(dx + len - 1, dy));
    ctx.lineTo(...P(dx + len + 4, dy + 2));
    ctx.stroke();
  }
}
// a never-freezing spring: a round pool ringed with stones, its water welling (rings), a rill running off, rushes at its lip; open water
// in every season, as the spring never freezes
function spring(ctx: Ctx, it: Extract<Mark, { t: 'spring' }>, lw: number) {
  const q = 0.6 * it.sc,
    { x, y } = it,
    P = (dx: number, dy: number): [number, number] => [x + dx * q, y + dy * q];
  ctx.strokeStyle = 'rgb(96,150,176)'; // the rill
  ctx.lineWidth = 2.4 * lw;
  path(ctx, [P(14, -6), P(26, -2), P(32, 6), P(42, 9)]);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(...P(0, -8), 18 * q, 10 * q, 0, 0, 7);
  ctx.fillStyle = 'rgb(120,174,198)';
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.1 * lw;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(236,246,250,0.85)'; // welling rings
  ctx.lineWidth = 0.8 * lw;
  for (const r of [3.5, 7]) {
    ctx.beginPath();
    ctx.ellipse(...P(-2, -9), r * q, r * 0.55 * q, 0, 0, 7);
    ctx.stroke();
  }
  ctx.strokeStyle = INK;
  for (let k = 0; k < 11; k++) {
    const a = (k / 11) * Math.PI * 2 + 0.3,
      [sx, sy] = P(Math.cos(a) * 19, -8 + Math.sin(a) * 11);
    ctx.beginPath();
    ctx.ellipse(sx, sy, 3.2 * q, 2.2 * q, a, 0, 7);
    ctx.fillStyle = k % 3 ? 'rgb(176,170,160)' : 'rgb(150,144,134)';
    ctx.fill();
    ctx.lineWidth = 0.6 * lw;
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgb(70,110,52)'; // rushes
  ctx.lineWidth = 1 * lw;
  for (const [dx, h] of [
    [-22, 12],
    [-19, 15],
    [-16, 11],
  ]) {
    ctx.beginPath();
    ctx.moveTo(...P(dx, -14));
    ctx.lineTo(...P(dx + 1.5, -14 - h));
    ctx.stroke();
  }
}

// Draws items ({t, x, y, ...}, sorted by y) on a context already set to map units. S: the sprites of trees and shrubs (page/farmart's
// landSprites); rng(seed): gen's generator, for the items that scatter their own parts.
const BROAD_SET = [null, 'broadSpring', 'broadAutumn', 'bare', 'bare'];
function draw(ctx: Ctx, items: Mark[], S: Sprites, R: number, full: boolean, rng: typeof mulberry32) {
  const lw = full ? 1 : 1.9; // on the middle level a line needs its width in texels
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.fillStyle = 'rgba(28,36,24,0.26)';
  for (const it of items) {
    if (it.t === 'broad' || it.t === 'pine') {
      ctx.beginPath();
      ctx.ellipse(it.x + 3, it.y + 1, 6 * it.sc, 2.8 * it.sc, -0.3, 0, 7);
      ctx.fill();
    }
  }
  for (const it of items) {
    if (it.t === 'broad') {
      const k = it.sc * 0.74;
      // in its season's leaves (draw/season TINT: spring's fresh, autumn's turned, bare in winter), the summer's where none is drawn
      const key = BROAD_SET[it.k];
      const set = (it.k && key && S[key]) || S.broad;
      ctx.drawImage(set[it.v], it.x - 14 * k, it.y - 26 * k, 28 * k, 30 * k);
    } else if (it.t === 'pine') {
      const k = it.sc * 0.72;
      ctx.drawImage(
        ((it.k === TINT.snow && S.pineSnow) || S.pine)[it.v % 8],
        it.x - 10 * k,
        it.y - 32 * k,
        20 * k,
        34 * k,
      );
    } else if (it.t === 'shrub') ctx.drawImage(((it.snow && S.shrubSnow) || S.shrub)[it.v], it.x - 6, it.y - 7, 12, 10);
    else if (it.t === 'stone') stone(ctx, it);
    else if (it.t === 'flowers') flowers(ctx, it, R, rng(it.s));
    else if (it.t === 'marsh') marsh(ctx, it, R, rng(it.s), full, lw);
    else if (it.t === 'hump') hump(ctx, it, lw);
    else if (it.t === 'crag') crag(ctx, it, lw);
    else if (it.t === 'oak') oak(ctx, it, lw);
    else if (it.t === 'boulder') boulder(ctx, it, lw);
    else if (it.t === 'seals') seals(ctx, it, lw);
    else if (it.t === 'spring') spring(ctx, it, lw);
  }
}
export { draw };
export type { Ctx, Mark, Sprites };

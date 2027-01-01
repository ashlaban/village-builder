// @sys draw/marks [presentation]: what stands on the land in the map chunks, drawn as a church mural: trees, stones, flowers, marsh, humps, knolls and crags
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
// The items draw/bake gives, by their kind t: trees and shrubs, stones, flowers and marshes (each with its seed s), hills, knolls and crags,
// and the landmarks (world/landmarks).
type Mark =
  | { t: 'broad'; x: number; y: number; sc: number; v: number; k: number }
  | { t: 'pine'; x: number; y: number; sc: number; v: number; k: number }
  | { t: 'shrub'; x: number; y: number; v: number; snow: boolean }
  | { t: 'stone'; x: number; y: number; r: number; snow: boolean }
  | { t: 'flowers'; x: number; y: number; s: number }
  | { t: 'marsh'; x: number; y: number; s: number }
  | { t: 'hump'; x: number; y: number; wd: number; h: number; snow: boolean }
  | { t: 'knoll'; x: number; y: number; r: number; s: number; snow: boolean }
  | { t: 'crag'; x: number; y: number; wd: number; h: number; v: number; snow: boolean }
  | { t: 'oak'; x: number; y: number; sc: number; k: number }
  | { t: 'boulder'; x: number; y: number; sc: number; k: number }
  | { t: 'seals'; x: number; y: number; sc: number; k: number }
  | { t: 'spring'; x: number; y: number; sc: number; k: number }
  | { t: 'blooms'; x: number; y: number; sc: number; k: number; mown?: boolean; part?: 'flowers' | 'ash' };

const ROCK = 'rgba(84,66,58,0.7)'; // a crag's contour: softer than the ink, so that a range reads as ground, not as figures
const CONTOUR = 'rgba(60,46,40,0.85)'; // a knoll's
const SPRING = { sand: 'rgb(206,190,146)', water: 'rgb(126,164,164)', deep: 'rgb(112,152,158)' };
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
// low bare rock: angular blocks heaped together, the greatest (r) in the middle and small ones about its foot, each with a lit face and
// a shaded one
function knoll(ctx: Ctx, it: Extract<Mark, { t: 'knoll' }>, rnd: Rnd, lw: number) {
  const blocks: { x: number; y: number; r: number }[] = [];
  for (let k = 0, n = 5 + rnd() * 3; k < n; k++) {
    const far = k ? rnd() : 0,
      a = rnd() * 6.283,
      d = far * it.r * 2.2;
    blocks.push({
      x: it.x + Math.cos(a) * d,
      y: it.y + Math.sin(a) * d * 0.5,
      r: it.r * (1 - far * 0.6) * (0.8 + rnd() * 0.4),
    });
  }
  blocks.sort((p, q) => p.y - q.y);
  for (const { x, y, r } of blocks) {
    const foot: Vec2[] = [
      [x + r * 0.4, y + r * 0.3],
      [x - r * 0.5, y + r * 0.3],
    ];
    const top: Vec2 = [x - r * 0.1, y - r * 1.15],
      lee: Vec2[] = [
        [x + r * 0.7, y - r * 0.75],
        [x + r, y],
      ];
    const edge: Vec2[] = [[x - r, y], [x - r * 0.75, y - r * 0.8], top, ...lee, ...foot];
    path(ctx, edge);
    ctx.closePath();
    ctx.fillStyle = it.snow ? 'rgb(240,243,247)' : 'rgb(214,203,190)';
    ctx.fill();
    path(ctx, [top, ...lee, foot[0], [x + r * 0.05, y + r * 0.3], [x + r * 0.15, y - r * 0.45]]);
    ctx.closePath();
    ctx.fillStyle = it.snow ? 'rgb(166,168,176)' : 'rgb(152,136,127)';
    ctx.fill();
    path(ctx, edge);
    ctx.closePath();
    ctx.strokeStyle = CONTOUR;
    ctx.lineWidth = 0.7 * lw;
    ctx.stroke();
  }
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

// ---- the landmarks: one large figure each, in map units for a hex of circumradius 28 times sc, in the hand of the marks round it: the
// wood's leaves and twigs, the knolls' lit and shaded rock, the rivers' water and sand; k is its season (TINT) ----
const BARK = 'rgb(82,68,62)', // as the wood's bare trees (page/farmart landSprites)
  MOSS = 'rgb(134,146,92)';
const shade = (c: number[], f: number) => `rgb(${c.map((v) => Math.min(255, v * f) | 0).join()})`;
type Figure = { x: number; y: number; sc: number; k: number };
// a figure's shadow on the ground, cast as the trees': to the right and a little up
function cast(ctx: Ctx, it: Figure, dx: number, rx: number, ry: number) {
  ctx.fillStyle = 'rgba(28,36,24,0.24)';
  ctx.beginPath();
  ctx.ellipse(it.x + dx * it.sc, it.y, rx * it.sc, ry * it.sc, -0.12, 0, 7);
  ctx.fill();
}
// a closed outline through the middles of its sides, so that its corners are worn
function worn(ctx: Ctx, pts: Vec2[]) {
  const mid = (k: number): Vec2 => {
    const [a, b] = [pts[k % pts.length], pts[(k + 1) % pts.length]];
    return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  };
  ctx.beginPath();
  ctx.moveTo(...mid(0));
  for (let k = 1; k <= pts.length; k++) ctx.quadraticCurveTo(...pts[k % pts.length], ...mid(k));
  ctx.closePath();
}
// grass against a figure's foot: a tuft of three blades at each point, straw where the ground has turned, none in snow
function tufts(ctx: Ctx, P: At, k: number, at: Vec2[]) {
  if (k === TINT.snow) return;
  ctx.strokeStyle = k === TINT.summer || k === TINT.spring ? LEAF : 'rgb(128,112,66)';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  for (const [dx, dy] of at)
    for (const s of [-1, 0, 1]) {
      ctx.moveTo(...P(dx + s * 0.5, dy));
      ctx.lineTo(...P(dx + s * 1.8, dy - 3.4 + Math.abs(s) * 0.8));
    }
  ctx.stroke();
}
// The giant oak's leaves by the season, and its crown: [dx, dy, r] of each round of leaves, the low and outer ones first.
const OAK_LEAF: (number[] | null)[] = [[100, 142, 78], [150, 190, 96], [186, 134, 60], null, null];
const OAK_CROWN = [
  [-20, -17, 5.4],
  [20, -18, 5.6],
  [-13, -15, 5],
  [13, -15.5, 5.2],
  [-23, -24, 5.6],
  [23.5, -25, 5.4],
  [-6, -18, 6],
  [6, -18.5, 6],
  [-16, -24, 6.4],
  [16, -25, 6.6],
  [-19, -31, 6],
  [19, -32, 5.8],
  [0, -26, 7],
  [-9, -31, 6.8],
  [9.5, -32, 6.6],
  [-12, -38, 5.8],
  [12, -39, 5.6],
  [1, -36, 6.4],
  [-3.5, -42, 5.6],
  [5, -42.5, 5],
];
// a giant oak: a thick short trunk on spreading roots under a crown far wider than any tree's of the wood; bare in winter
function oak(ctx: Ctx, it: Extract<Mark, { t: 'oak' }>, lw: number, rnd: Rnd) {
  const q = it.sc,
    P: At = (dx, dy) => [it.x + dx * q, it.y + dy * q],
    leaf = OAK_LEAF[it.k] ?? null;
  cast(ctx, it, 7, leaf ? 25 : 17, leaf ? 7.5 : 5);
  if (!leaf) oakLimbs(ctx, it, rnd, lw);
  worn(ctx, [
    P(-9, 2.4),
    P(-4.2, -1),
    P(-3.4, -8),
    P(-5, -17),
    P(5, -17),
    P(3.6, -8),
    P(4.6, -1),
    P(9.5, 1.8),
    P(3, 1.2),
    P(-1, 3),
  ]);
  ctx.fillStyle = leaf ? 'rgb(128,84,56)' : BARK;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.8 * lw;
  ctx.stroke();
  if (leaf) oakCrown(ctx, P, q, leaf, lw);
  tufts(ctx, P, it.k, [
    [-9, 3],
    [8, 3.4],
    [14, 0],
  ]);
}
// the crown, painted as the wood's crowns are: rounds of leaves in one contour, each with its shaded lower edge and a light on it, the
// upper ones paler
function oakCrown(ctx: Ctx, P: At, q: number, leaf: number[], lw: number) {
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.5 * lw;
  for (const [dx, dy, r] of OAK_CROWN) {
    ctx.beginPath();
    ctx.arc(...P(dx, dy), r * q, 0, 7);
    ctx.stroke();
  }
  for (const [dx, dy, r] of OAK_CROWN) {
    const f = 0.86 - dy * 0.0055 - 0.12 * (dx > 8 ? 1 : 0);
    ctx.beginPath();
    ctx.arc(...P(dx, dy), r * q, 0, 7);
    ctx.fillStyle = shade(leaf, f);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(...P(dx, dy + 0.4), r * 0.62 * q, 0.5, 2.7);
    ctx.strokeStyle = shade(leaf, f * 0.74);
    ctx.lineWidth = 0.8;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(...P(dx - r * 0.3, dy - r * 0.42), 0.9 * q, 0, 7);
    ctx.fillStyle = shade(leaf, f * 1.28);
    ctx.fill();
  }
}
// the bare crown: limbs forking to twigs in the haze the finest of them make, snow along the great limbs where it lies
function oakLimbs(ctx: Ctx, it: Extract<Mark, { t: 'oak' }>, rnd: Rnd, lw: number) {
  const q = it.sc,
    limbs: Vec2[][] = [[], [], [], []]; // by order, the great limbs first: from, to, from, to...
  const grow = (x: number, y: number, a: number, len: number, order: number) => {
    const to: Vec2 = [x + Math.sin(a) * len, y - Math.cos(a) * len * 0.86];
    limbs[order].push([x, y], to);
    if (order < 3)
      for (const f of order ? [-0.5, 0.42] : [-0.52, 0, 0.5])
        grow(...to, a * 0.94 + f + (rnd() - 0.5) * 0.3, len * 0.68, order + 1);
  };
  for (const a of [-1.25, -0.66, -0.1, 0.5, 1.2]) grow(it.x + a * 2 * q, it.y - 14 * q, a, (12 + rnd() * 2) * q, 0);
  ctx.beginPath();
  ctx.ellipse(it.x, it.y - 27 * q, 25 * q, 17 * q, 0, 0, 7);
  ctx.fillStyle = 'rgba(120,108,104,0.2)';
  ctx.fill();
  const lines = (order: number, lift: number) => {
    ctx.beginPath();
    for (let k = 0; k < limbs[order].length; k += 2) {
      ctx.moveTo(limbs[order][k][0], limbs[order][k][1] - lift);
      ctx.lineTo(limbs[order][k + 1][0], limbs[order][k + 1][1] - lift);
    }
    ctx.stroke();
  };
  ctx.strokeStyle = BARK;
  [3, 1.7, 0.9, 0.55].forEach((wd, order) => {
    ctx.lineWidth = wd * q * (order > 1 ? lw : 1);
    lines(order, 0);
  });
  if (it.k !== TINT.snow) return;
  ctx.strokeStyle = SNOW;
  ctx.lineWidth = 0.8;
  lines(0, 1.4 * q);
}
// an erratic boulder: one great worn stone sunk in the turf, of the knolls' rock, with a lit crown, a shaded side and a crack; mossy, or
// capped with snow; small stones and grass about its foot. page/settlement's runeBand is painted on its lit face.
function boulder(ctx: Ctx, it: Extract<Mark, { t: 'boulder' }>, lw: number) {
  const q = it.sc,
    snow = it.k === TINT.snow,
    P: At = (dx, dy) => [it.x + dx * q, it.y + dy * q];
  const out = [
    P(-20, 1),
    P(-22.5, -8),
    P(-17, -18),
    P(-8, -23),
    P(2, -23.5),
    P(13, -20.5),
    P(19, -12),
    P(22, -2),
    P(16, 3),
    P(6, 2),
    P(-8, 4.4),
  ];
  cast(ctx, it, 8, 20, 6);
  boulderFaces(ctx, P, out, snow);
  ctx.strokeStyle = CONTOUR;
  ctx.lineWidth = 0.7 * lw;
  path(ctx, [P(9, -14), P(7, -9), P(10, -5), P(8, -1)]);
  ctx.stroke();
  worn(ctx, out);
  ctx.lineWidth = 0.95 * lw;
  ctx.stroke();
  for (const [dx, dy, r] of [
    [21, 3, 3],
    [15.5, 5.6, 2],
    [-22, 3.6, 2.3],
  ])
    stone(ctx, { t: 'stone', x: it.x + dx * q, y: it.y + dy * q, r: r * q, snow });
  tufts(ctx, P, it.k, [
    [-15, 4.6],
    [-3, 5],
    [6, 5.4],
    [25, 2],
  ]);
}
// its faces inside its outline: the lit one, the shaded side, the damp foot, and the moss or the snow on its crown
function boulderFaces(ctx: Ctx, P: At, out: Vec2[], snow: boolean) {
  ctx.save();
  worn(ctx, out);
  ctx.fillStyle = snow ? 'rgb(204,202,204)' : 'rgb(206,196,184)';
  ctx.fill();
  ctx.clip();
  worn(ctx, [P(5, -26), P(24, -24), P(26, 8), P(-2, 8), P(3, -3), P(9, -9)]);
  ctx.fillStyle = snow ? 'rgb(150,146,150)' : 'rgb(152,136,127)';
  ctx.fill();
  worn(ctx, [P(-24, 8), P(-20, -3), P(-10, 0), P(2, -2), P(12, -1), P(24, -4), P(24, 8)]);
  ctx.fillStyle = 'rgba(96,84,78,0.35)'; // damp and shaded where it meets the ground
  ctx.fill();
  worn(ctx, [
    P(-20, -30),
    P(-19, -14),
    P(-12, -17.5),
    P(-5, -16),
    P(1, -18.5),
    P(7, -16),
    P(12, -17),
    P(16, -13),
    P(20, -30),
  ]);
  ctx.fillStyle = snow ? SNOW : MOSS;
  ctx.fill();
  ctx.restore();
}
// a seal skerry: a low knoll of the skerry's own rock, and grey seals hauled out below it, one with its head up. HAULED: [dx, dy, half its
// length, whether its head is up, which way it faces].
const HAULED: [number, number, number, boolean, number][] = [
  [12, -9, 5.6, false, -1],
  [-9, -2, 6.6, true, 1],
  [7, 3, 6.2, false, 1],
];
function seals(ctx: Ctx, it: Extract<Mark, { t: 'seals' }>, lw: number, rnd: Rnd) {
  const q = it.sc,
    snow = it.k === TINT.snow;
  knoll(ctx, { t: 'knoll', x: it.x - 2 * q, y: it.y - 16 * q, r: 7.5 * q, s: 0, snow }, rnd, Math.min(lw, 1.4));
  for (const [dx, dy, len, up, way] of HAULED) {
    const P: At = (a, b) => [it.x + (dx + a * way * len) * q, it.y + (dy + b * len) * q];
    ctx.beginPath();
    ctx.ellipse(...P(0.15 * way, 0.2), 1.25 * len * q, 0.34 * len * q, 0, 0, 7);
    ctx.fillStyle = 'rgba(28,36,24,0.26)';
    ctx.fill();
    seal(ctx, P, up, lw);
  }
}
// one seal lying with its head to the left, its length two units: a plump body tapering to the hind flippers, a round head raised or
// resting, a light along its back
function seal(ctx: Ctx, P: At, up: boolean, lw: number) {
  const head = up ? -0.95 : -0.3,
    r = Math.abs(P(0.36, 0)[0] - P(0, 0)[0]);
  const shape = () => {
    worn(ctx, [
      P(-1.1, head),
      P(-0.6, up ? -1 : -0.62),
      P(0, -0.74),
      P(0.6, -0.5),
      P(1, -0.02),
      P(0.6, 0.4),
      P(-0.3, 0.44),
      P(-1.15, 0.4),
    ]);
    ctx.moveTo(P(-1, head)[0] + r, P(-1, head)[1]);
    ctx.arc(...P(-1, head), r, 0, 7);
    const tail = [P(0.8, 0.1), P(1.5, -0.4), P(1.35, -0.02), P(1.6, 0.22), P(0.8, 0.26)];
    ctx.moveTo(...tail[0]);
    for (const c of tail) ctx.lineTo(...c);
    ctx.closePath();
  };
  shape();
  ctx.strokeStyle = CONTOUR;
  ctx.lineWidth = 1.5 * lw;
  ctx.stroke();
  ctx.fillStyle = 'rgb(134,132,132)';
  ctx.fill();
  path(ctx, [P(-0.4, -0.3), P(0.3, -0.24)]);
  ctx.strokeStyle = 'rgb(180,176,170)';
  ctx.lineWidth = 1.1;
  ctx.stroke();
  ctx.fillStyle = INK; // its eye
  ctx.fillRect(P(-1.12, head)[0] - 0.4, P(0, head - 0.1)[1] - 0.4, 0.8, 0.8);
}
// a never-freezing spring: an uneven pool in the rivers' water and sand, welling in its middle, green about it in every season, a rill
// that sinks away in the grass, mossy stones on one side and rushes on the other
// prettier-ignore
const POOL: Vec2[] = [[-13, -4], [-9, -9.5], [-1, -10.5], [6, -9], [12, -7.5], [14, -2.5], [9, 1.6], [2, 1], [-5, 3], [-11, 1.4]];
// the wet green about it: [dx, dy, r] of each patch
// prettier-ignore
const WET = [
  [-13, -6, 9], [-6, -10, 10], [5, -9, 11], [13, -3, 9], [3, 0, 13],
  [-10, 1, 9], [18, 5, 7], [-19, -1, 5], [24, 8, 4.5], [-2, 6, 7],
];
function spring(ctx: Ctx, it: Extract<Mark, { t: 'spring' }>, lw: number) {
  const q = it.sc,
    P: At = (dx, dy) => [it.x + dx * q, it.y + dy * q],
    pool = (k: number, css: string) => {
      worn(
        ctx,
        POOL.map(([dx, dy]) => P(dx * k, -4 + (dy + 4) * k)),
      );
      ctx.fillStyle = css;
      ctx.fill();
    },
    rill = (more: number, css: string) => {
      ctx.strokeStyle = css;
      [P(11, -1), P(15, 2), P(18, 3), P(21, 6), P(23, 7)].forEach((to, k, at) => {
        if (!k) return;
        ctx.lineWidth = (3.4 - k * 0.6 + more) * q;
        path(ctx, [at[k - 1], to]);
        ctx.stroke();
      });
    };
  ctx.fillStyle = 'rgba(112,146,78,0.24)'; // the wet green about it, in patches that run together
  for (const [dx, dy, r] of WET) {
    ctx.beginPath();
    ctx.ellipse(...P(dx, dy), r * q, r * 0.62 * q, 0, 0, 7);
    ctx.fill();
  }
  rill(2.4, 'rgba(112,142,78,0.45)');
  pool(1.16, SPRING.sand);
  rill(1.4, SPRING.sand);
  pool(1, SPRING.water);
  rill(0, SPRING.water);
  pool(0.56, SPRING.deep);
  ctx.strokeStyle = 'rgba(232,236,222,0.85)'; // it wells
  ctx.lineWidth = 0.7;
  for (const r of [2, 4.6]) {
    ctx.beginPath();
    ctx.ellipse(...P(-1, -5), r * q, r * 0.5 * q, 0, r, r + 4.6);
    ctx.stroke();
  }
  springEdge(ctx, it, P, lw);
}
// the mossy stones and the rushes at its edge
function springEdge(ctx: Ctx, it: Extract<Mark, { t: 'spring' }>, P: At, lw: number) {
  const q = it.sc;
  for (const [dx, dy, r] of [
    [1, -11.6, 3.8],
    [6.8, -9.6, 2.4],
    [-17, 4, 2.6],
    [10, 5, 1.9],
  ]) {
    stone(ctx, { t: 'stone', x: it.x + dx * q, y: it.y + dy * q, r: r * q, snow: false });
    ctx.beginPath();
    ctx.ellipse(...P(dx - r * 0.2, dy - r * 0.35), r * 0.6 * q, r * 0.26 * q, 0, 0, 7);
    ctx.fillStyle = MOSS;
    ctx.fill();
  }
  ctx.strokeStyle = LEAF;
  ctx.lineWidth = 0.8 * Math.min(lw, 1.4);
  ctx.beginPath();
  for (const [dx, dy, h] of [
    [-15, -5, 6],
    [-14, -4, 8],
    [-12.6, -5, 7],
    [-15.6, -1, 6],
    [-13.6, 0, 6.6],
    [13.4, -6, 6],
    [15, -5, 5],
    [5, 4.4, 4],
    [6.6, 4.6, 3.4],
  ]) {
    ctx.moveTo(...P(dx, dy));
    ctx.lineTo(...P(dx + (dx < 0 ? -0.8 : 1), dy - h));
  }
  ctx.stroke();
}

// a flower meadow: cowslips, orchids and daisies thick over the whole tile while the grass stands in spring and summer, in drifts of one
// kind that run together, and at its edge an old ash pollarded for its leaves, by which it is known all year, its crown inside the tile, so
// that no neighbour's fence or field cuts it. `part`: that part alone (page/fieldart bloomTex). Its colours, in turn.
const BLOOMS = ['rgb(238,204,72)', 'rgb(158,84,146)', 'rgb(238,204,72)', 'rgb(250,246,232)'],
  DRIFTS = 17;
function blooms(ctx: Ctx, it: Extract<Mark, { t: 'blooms' }>, lw: number, rnd: Rnd) {
  const q = it.sc,
    P: At = (dx, dy) => [it.x + dx * q, it.y + dy * q],
    heads: { css: string; at: Vec2; r: number }[] = [];
  if (!it.mown && it.part !== 'ash' && (it.k === TINT.summer || it.k === TINT.spring))
    for (let k = 0; k < DRIFTS; k++) {
      // spread evenly over the tile, by the golden angle outwards
      const css = BLOOMS[k % BLOOMS.length],
        d = 23 * Math.sqrt((k + 0.5) / DRIFTS),
        mid: Vec2 = [Math.cos(k * 2.4) * d, -8.4 + Math.sin(k * 2.4) * d * 0.9];
      ctx.beginPath(); // the drift's tint on the grass, seen from afar
      ctx.ellipse(...P(...mid), 8 * q, 5 * q, 0, 0, 7);
      ctx.fillStyle = css.replace(')', ',0.2)').replace('rgb', 'rgba');
      ctx.fill();
      for (let f = 0; f < 10; f++) heads.push({ css, at: strew(rnd, ...mid, 8, 1), r: 0.6 + rnd() * 0.4 });
    }
  heads.sort((a, b) => a.at[1] - b.at[1]);
  const front = heads.findIndex(({ at }) => at[1] > ASH[1]), // from here on they stand before the ash
    split = front < 0 ? heads.length : front;
  bloomHeads(ctx, P, heads.slice(0, split), q, lw);
  if (it.part !== 'flowers') pollard(ctx, it, lw);
  bloomHeads(ctx, P, heads.slice(split), q, lw);
}
// flowers on their stalks, the farthest first
function bloomHeads(ctx: Ctx, P: At, heads: { css: string; at: Vec2; r: number }[], q: number, lw: number) {
  ctx.strokeStyle = LEAF;
  ctx.lineWidth = 0.55;
  ctx.beginPath();
  for (const { at } of heads) {
    ctx.moveTo(...P(...at));
    ctx.lineTo(...P(at[0], at[1] - 2.6));
  }
  ctx.stroke();
  for (const { css, at, r } of heads) {
    ctx.beginPath();
    ctx.ellipse(...P(at[0], at[1] - 3), r * q * Math.min(lw, 1.4), r * 1.3 * q, 0, 0, 7);
    ctx.fillStyle = css;
    ctx.fill();
  }
}
// The pollarded ash's knuckles where it was cut, [dx, dy, r] from the foot of its trunk: young shoots stand on each.
const ASH = [-11.5, 0]; // its foot, from the figure's
const KNUCKLES = [
  [-5.5, -13, 5],
  [5.5, -13.5, 5],
  [-2.5, -17.5, 5.4],
  [3, -18.5, 5],
];
function pollard(ctx: Ctx, it: Extract<Mark, { t: 'blooms' }>, lw: number) {
  const q = it.sc,
    P: At = (dx, dy) => [it.x + (dx + ASH[0]) * q, it.y + (dy + ASH[1]) * q],
    leaf = OAK_LEAF[it.k] ?? null;
  cast(ctx, { ...it, x: it.x + ASH[0] * q, y: it.y + ASH[1] * q }, 4, leaf ? 9 : 6, 3);
  worn(ctx, [
    P(-4, 1),
    P(-2.4, -2),
    P(-2.4, -8),
    P(-6, -13),
    P(0, -11),
    P(6, -13.5),
    P(2.6, -8),
    P(2.6, -2),
    P(4.4, 1),
  ]);
  ctx.fillStyle = leaf ? 'rgb(128,104,84)' : BARK;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.7 * lw;
  ctx.stroke();
  if (leaf) {
    for (const pass of [0, 1])
      for (const [dx, dy, r] of KNUCKLES) {
        ctx.beginPath();
        ctx.arc(...P(dx, dy), r * q, 0, 7);
        ctx.fillStyle = shade(leaf, 1.02 - dy * 0.004 - (dx > 4 ? 0.14 : 0));
        if (pass) ctx.fill();
        else ((ctx.lineWidth = 1.4 * lw), ctx.stroke());
      }
    return;
  }
  ctx.beginPath(); // bare: the straight shoots of the years since it was cut
  for (const [dx, dy, r] of KNUCKLES)
    for (const a of [-0.6, -0.2, 0.2, 0.6]) {
      ctx.moveTo(...P(dx * 0.8, dy + 2));
      ctx.lineTo(...P(dx + Math.sin(a) * r * 1.5, dy - Math.cos(a) * r * 1.3));
    }
  ctx.strokeStyle = BARK;
  ctx.lineWidth = 0.7 * Math.min(lw, 1.4);
  ctx.stroke();
}

// Whether the q-th of a row of things stays when only `share` of them are drawn: evenly along the row, from its own phase (0 to 1).
const kept = (q: number, share: number, phase: number) =>
  Math.floor((q + 1) * share + phase) > Math.floor(q * share + phase);
// Draws items ({t, x, y, ...}, sorted by y) on a context already set to map units. S: the sprites of trees and shrubs (page/farmart's
// landSprites); rng(seed): gen's generator, for the items that scatter their own parts. Generator: yields every STEP items, as a wood on the
// middle level has thousands, so the caller can spread them across frames.
const STEP = 128;
const BROAD_SET = [null, 'broadSpring', 'broadAutumn', 'bare', 'bare'];
// Which sprite of S a tree or shrub is drawn with, S[key][v], and where, in map units: its upper left corner, width and height.
type Tree = Extract<Mark, { t: 'broad' | 'pine' | 'shrub' }>;
const isTree = (it: Mark): it is Tree => it.t === 'broad' || it.t === 'pine' || it.t === 'shrub';
function treeArt(it: Tree, S: Record<string, unknown>) {
  if (it.t === 'broad') {
    // in its season's leaves (draw/season TINT: spring's fresh, autumn's turned, bare in winter), the summer's where none is drawn
    const k = it.sc * 0.74,
      set = BROAD_SET[it.k];
    return {
      key: it.k && set && S[set] ? set : 'broad',
      v: it.v,
      x: it.x - 14 * k,
      y: it.y - 26 * k,
      wide: 28 * k,
      high: 30 * k,
    };
  }
  if (it.t === 'pine') {
    const k = it.sc * 0.72,
      key = it.k === TINT.snow && S.pineSnow ? 'pineSnow' : 'pine';
    return { key, v: it.v % 8, x: it.x - 10 * k, y: it.y - 32 * k, wide: 20 * k, high: 34 * k };
  }
  return { key: it.snow && S.shrubSnow ? 'shrubSnow' : 'shrub', v: it.v, x: it.x - 6, y: it.y - 7, wide: 12, high: 10 };
}
// A tree's shadow, at its foot, in units of its size sc: an ellipse its middle dx, dy off the foot; a shrub has none.
const SHADOW = Object.freeze({ dx: 3, dy: 1, rx: 6, ry: 2.8, turn: -0.3, colour: 'rgba(28,36,24,0.26)' });
function* draw(ctx: Ctx, items: Mark[], S: Sprites, R: number, full: boolean, rng: typeof mulberry32) {
  const lw = full ? 1 : 1.9; // on the middle level a line needs its width in texels
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.fillStyle = SHADOW.colour;
  for (const it of items) {
    if (it.t === 'broad' || it.t === 'pine') {
      ctx.beginPath();
      ctx.ellipse(it.x + SHADOW.dx, it.y + SHADOW.dy, SHADOW.rx * it.sc, SHADOW.ry * it.sc, SHADOW.turn, 0, 7);
      ctx.fill();
    }
  }
  let n = 0;
  for (const it of items) {
    if (++n % STEP === 0) yield;
    if (isTree(it)) {
      const { key, v, x, y, wide, high } = treeArt(it, S);
      ctx.drawImage(S[key][v], x, y, wide, high);
    } else if (it.t === 'stone') stone(ctx, it);
    else if (it.t === 'flowers') flowers(ctx, it, R, rng(it.s));
    else if (it.t === 'marsh') marsh(ctx, it, R, rng(it.s), full, lw);
    else if (it.t === 'hump') hump(ctx, it, lw);
    else if (it.t === 'knoll') knoll(ctx, it, rng(it.s), full ? 1 : 1.4);
    else if (it.t === 'crag') crag(ctx, it, lw);
    else if (it.t === 'oak') oak(ctx, it, lw, rng(29));
    else if (it.t === 'boulder') boulder(ctx, it, lw);
    else if (it.t === 'seals') seals(ctx, it, lw, rng(11));
    else if (it.t === 'spring') spring(ctx, it, lw);
    else if (it.t === 'blooms') blooms(ctx, it, lw, rng(17));
  }
}
export { draw, kept, isTree, treeArt, SHADOW };
export type { Ctx, Mark, Sprites, Tree };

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
type Sprites = Record<string, CanvasImageSource[]>;
// The items draw/bake gives, by their kind t: trees and shrubs, stones, flowers and marshes (each with its seed s), hills, knolls and crags.
type Mark =
  | { t: 'broad'; x: number; y: number; sc: number; v: number; k: number }
  | { t: 'pine'; x: number; y: number; sc: number; v: number; k?: number }
  | { t: 'shrub'; x: number; y: number; v: number; snow: boolean }
  | { t: 'stone'; x: number; y: number; r: number; snow: boolean }
  | { t: 'flowers'; x: number; y: number; s: number }
  | { t: 'marsh'; x: number; y: number; s: number; tint: number }
  | { t: 'hump'; x: number; y: number; wd: number; h: number; snow: boolean }
  | { t: 'knoll'; x: number; y: number; r: number; s: number; snow: boolean }
  | { t: 'crag'; x: number; y: number; wd: number; h: number; v: number; snow: boolean };

const ROCK = 'rgba(84,66,58,0.7)'; // a crag's contour: softer than the ink, so that a range reads as ground, not as figures
const CONTOUR = 'rgba(60,46,40,0.85)'; // a knoll's
const INK = 'rgb(44,32,28)',
  SNOW = 'rgb(246,249,252)',
  LEAF = 'rgb(84,116,70)',
  STRAW = 'rgb(182,150,88)',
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
    ctx.fillStyle = it.tint === TINT.snow ? 'rgb(214,226,234)' : 'rgb(124,160,164)';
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
    ctx.strokeStyle = it.tint >= TINT.autumn ? STRAW : LEAF;
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    for (let s = -1; s <= 1; s++) {
      ctx.moveTo(x + s * 1.1, y);
      ctx.lineTo(x + s * 2.2, y - 5);
    }
    ctx.stroke();
    for (let s = -1; s <= 1; s++) {
      ctx.beginPath();
      ctx.ellipse(x + s * 2.2, y - 5.6, 0.7, 1.3, 0, 0, 7);
      ctx.fillStyle = it.tint >= TINT.autumn ? 'rgb(122,88,58)' : 'rgb(150,70,48)';
      ctx.fill();
      if (it.tint !== TINT.snow) continue;
      ctx.beginPath(); // a cap of snow on the head
      ctx.ellipse(x + s * 2.2, y - 6.7, 0.9, 0.6, 0, 0, 7);
      ctx.fillStyle = SNOW;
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
    else if (it.t === 'knoll') knoll(ctx, it, rng(it.s), full ? 1 : 1.4);
    else if (it.t === 'crag') crag(ctx, it, lw);
  }
}
export { draw };
export type { Ctx, Mark, Sprites };

// @sys draw/paths [presentation]: how the roads look: the network's curves (draw/roads) painted into the map chunks and over the fields, items kept off them
import type { World } from '../types.ts';
import * as M_draw_season from './season.ts';
import { network } from './roads.ts';
import type { Curve, Ford, Network } from './roads.ts';
import { hexLocator, tileOn } from '../world/grid.ts';
// ===== Worn paths on the map (VB-094). The simulation counts and fades the wear (sim/paths), draw/roads makes a network of it; here it is
// painted, as bare earth (Kim, 22 Dec 2026). Before draw/bake: the chunk bake keeps trees and stones off the roads through `thin`. =====

// A draw level (draw/bake LV[l]); the tiles' looks (draw/season tileLooks), or none.
type Level = { size: number; scale: number };
type TileLooks = Uint8Array | null;
type Ctx = CanvasRenderingContext2D;
// The colours of a road: the shade it lies in, its broken edge, its earth, and where that is trodden paler and littered.
type Palette = { shade: string; edge: string; earth: string; pale: string; dark: string; light: string; tuft: string };

const LOOK = {
  coarsest: 1, // the coarsest level (draw/bake LV) that shows the roads; the overview shows none, so a change never repaints it
  far: 1.35, // how much wider they are there, to stay in sight
  // Each layer by its half width added to the road's own, how far its edge wanders (a share of the half width) and over what length.
  // The shade is a dark glaze, never a colour of its own: it takes the ground's (Kim: a grass edge stood out on a ripe field).
  shade: { add: 2, wander: 0.22, length: 8, salt: 3 },
  edge: { add: 0.75, wander: 0.2, length: 6, salt: 5 },
  earth: { add: 0, wander: 0.2, length: 6, salt: 5 },
  step: 2.2, // map units between the points an edge is drawn through, up close
  bare: {
    shade: 'rgba(58,44,20,0.20)',
    edge: 'rgba(98,72,42,0.85)',
    earth: 'rgb(188,156,108)',
    pale: 'rgba(214,188,140,0.75)',
    dark: 'rgba(110,80,48,0.45)',
    light: 'rgba(230,208,166,0.6)',
    tuft: 'rgba(52,56,22,0.5)',
  } as Palette,
};
// A ford: the road's bed seen through shallow water, the ripple the stream breaks in along its lower side, and stones to step on.
const FORD = {
  bed: { add: 1.2, wander: 0.2, length: 6, salt: 5, colour: 'rgba(138,140,116,0.5)' },
  gravel: { add: -0.4, wander: 0.25, length: 5, salt: 9, colour: 'rgba(206,188,146,0.5)' },
  shore: 1, // how far the road's dry earth reaches into the water from each bank
  ripple: 'rgba(240,248,246,0.75)',
  stones: 4.2, // map units between the stones
};
const STONE = { shadow: 'rgba(60,46,30,0.45)', top: 'rgb(196,186,168)' };
// Smooth value noise in [-0.5, 0.5], a point of the map every `length` units, by purpose `salt`: an edge wanders alike in every chunk.
const lattice = (x: number, y: number, salt: number) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(salt, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
function noise(x: number, y: number, length: number, salt: number) {
  const ix = Math.floor(x / length),
    iy = Math.floor(y / length),
    fx = x / length - ix,
    fy = y / length - iy,
    u = fx * fx * (3 - 2 * fx),
    v = fy * fy * (3 - 2 * fy);
  const top = lattice(ix, iy, salt) * (1 - u) + lattice(ix + 1, iy, salt) * u,
    low = lattice(ix, iy + 1, salt) * (1 - u) + lattice(ix + 1, iy + 1, salt) * u;
  return top * (1 - v) + low * v - 0.5;
}
// ---- the roads of a chunk ----
// The curves that reach the chunk at (x0, y0), those on snow apart, and its fields and meadows a road runs over or beside.
function chunkCurves(w: World, lv: Level, cx: number, cy: number, look: TileLooks, roads = network(w)) {
  const { R, HW, AP, COLS, ROWS } = w,
    x0 = cx * lv.size,
    y0 = cy * lv.size,
    M = 2 * R; // a curve's middle lies on its tile, and it is under a tile long
  const r0 = Math.max(0, Math.floor((y0 - M - R) / (1.5 * R))),
    r1 = Math.min(ROWS - 1, Math.ceil((y0 + lv.size + M - R) / (1.5 * R))),
    c0 = Math.max(0, Math.floor((x0 - M - AP) / HW)),
    c1 = Math.min(COLS - 1, Math.ceil((x0 + lv.size + M - AP) / HW));
  const { byTile, fords } = roads,
    wet: [number, Ford][] = [],
    curves: Curve[] = [],
    snowy: Curve[] = [],
    sown = new Set<number>();
  for (let row = r0; row <= r1; row++)
    for (let col = c0; col <= c1; col++) {
      const i = tileOn(w, col, row),
        here = byTile.get(i);
      for (const f of fords.get(i) ?? []) wet.push([i, f]);
      if (!here) continue;
      (look && M_draw_season.tintOf(look[i]) === M_draw_season.TINT.snow ? snowy : curves).push(...here);
      if (w.dev[i] === 1) sown.add(i);
      for (let k = 0; k < 6; k++) if (w.dev[w.nb[i * 6 + k]] === 1) sown.add(w.nb[i * 6 + k]);
    }
  return { curves, snowy, sown, wet };
}
// ---- the paint ----
// A curve sampled for painting: its points with the way's direction there, [x, y, dx, dy], and its half width.
type Line = { points: number[]; half: number }; // four numbers a point
function sampled(c: Curve, step: number, wider: number): Line {
  const n = Math.max(1, Math.ceil(Math.hypot(c[4] - c[0], c[5] - c[1]) / step)),
    points: number[] = [];
  for (let k = 0; k <= n; k++) {
    const t = k / n,
      u = 1 - t,
      dx = u * (c[2] - c[0]) + t * (c[4] - c[2]),
      dy = u * (c[3] - c[1]) + t * (c[5] - c[3]),
      l = Math.hypot(dx, dy) || 1;
    points.push(
      u * u * c[0] + 2 * u * t * c[2] + t * t * c[4],
      u * u * c[1] + 2 * u * t * c[3] + t * t * c[5],
      dx / l,
      dy / l,
    );
  }
  return { points, half: (c[6] * wider) / 2 };
}
// One layer under all the lines: their outlines, each edge wandering by a noise of the place, with round ends. Every outline winds the
// same way, so one fill paints their union and no overlap shows.
function band(
  ctx: Ctx,
  lines: Line[],
  layer: { add: number; wander: number; length: number; salt: number },
  colour: string,
) {
  ctx.fillStyle = colour;
  ctx.beginPath();
  for (const { points, half } of lines) {
    const h = half + layer.add,
      n = points.length / 4;
    // out along one side and back along the other, told to ctx as they are worked out: kept in lists first, they were a sixth of all the
    // memory the page made and threw away in a populous game (31 Dec 2026)
    for (let k = 0; k < 2 * n; k++) {
      const q = 4 * (k < n ? k : 2 * n - 1 - k),
        x = points[q],
        y = points[q + 1],
        dx = points[q + 2],
        dy = points[q + 3],
        s = h * (k < n ? 1 : -1),
        e = s * (1 + 2 * layer.wander * noise(x - dy * s, y + dx * s, layer.length, layer.salt));
      if (k) ctx.lineTo(x - dy * e, y + dx * e);
      else ctx.moveTo(x - dy * e, y + dx * e);
    }
    // no closePath: the fill closes each outline itself, and in Chromium each call measures the whole path so far, which froze the
    // page for seconds where many roads were in view
    const r = h * (1 - 0.6 * layer.wander);
    for (let q = 0; q <= 4 * (n - 1); q += Math.max(1, 4 * (n - 1))) {
      const x = points[q],
        y = points[q + 1];
      ctx.moveTo(x + r, y);
      ctx.arc(x, y, r, 0, 2 * Math.PI, true);
    }
  }
  ctx.fill();
}
// Paler earth along the middle where the most feet go, in broken stretches.
function treading(ctx: Ctx, lines: Line[], colour: string) {
  ctx.strokeStyle = colour;
  ctx.lineCap = 'butt';
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (const { points } of lines) {
    let on = false;
    for (let q = 0; q < points.length; q += 4) {
      const x = points[q],
        y = points[q + 1],
        dx = points[q + 2],
        dy = points[q + 3],
        off = 2.4 * noise(x, y, 9, 27),
        shown = noise(x, y, 11, 34) > 0;
      if (shown && on) ctx.lineTo(x - dy * off, y + dx * off);
      else if (shown) ctx.moveTo(x - dy * off, y + dx * off);
      on = shown;
    }
  }
  ctx.stroke();
}
// Grit on the earth, and tufts and a few stones along its edge; each placed by a random number of its point of the map, and filled a
// colour at a time.
function litter(ctx: Ctx, lines: Line[], c: Palette) {
  const spots = new Map<string, number[][]>([c.dark, c.light, STONE.shadow, STONE.top].map((colour) => [colour, []])),
    spot = (colour: string, x: number, y: number, rx: number, ry: number) => spots.get(colour)?.push([x, y, rx, ry]);
  ctx.strokeStyle = c.tuft;
  ctx.lineCap = 'round';
  ctx.lineWidth = 0.75;
  ctx.beginPath();
  for (const { points, half } of lines)
    for (let k = 0; 4 * k < points.length - 4; k++) {
      const x = points[4 * k],
        y = points[4 * k + 1],
        dx = points[4 * k + 2],
        dy = points[4 * k + 3],
        X7 = Math.round(x * 7),
        Y7 = Math.round(y * 7),
        off = (lattice(X7, Y7, 41) - 0.5) * 1.6 * half;
      if (lattice(X7, Y7, 40) < 0.55)
        spot(lattice(X7, Y7, 42) < 0.5 ? c.dark : c.light, x - dy * off, y + dx * off, 0.8, 0.5);
      if (k % 3 || lattice(X7, Y7, 43) > 0.62) continue;
      const e = (lattice(X7, Y7, 44) < 0.5 ? 1 : -1) * (half + 0.6 + 1.6 * lattice(X7, Y7, 45)),
        X = x - dy * e,
        Y = y + dx * e,
        size = 0.9 + 0.5 * lattice(X7, Y7, 46);
      if (lattice(X7, Y7, 43) > 0.5) {
        spot(STONE.shadow, X + 0.3, Y + 0.5, size, 0.75 * size);
        spot(STONE.top, X, Y, size, 0.75 * size);
        continue;
      }
      for (const s of [-0.9, 0, 0.9]) {
        ctx.moveTo(X + 0.4 * s * size, Y + 1);
        ctx.lineTo(X + s * size, Y + 1 - (s ? 1.7 : 2.3) * size);
      }
    }
  ctx.stroke();
  for (const [colour, list] of spots) {
    ctx.fillStyle = colour;
    ctx.beginPath();
    for (const [x, y, rx, ry] of list) {
      ctx.moveTo(x + rx, y);
      ctx.ellipse(x, y, rx, ry, 0, 0, 2 * Math.PI);
    }
    ctx.fill();
  }
}
// Paints the curves; ctx is set to map units, sc texels each. The coarser level has the bands alone.
function paint(ctx: Ctx, curves: Curve[], sc: number, c: Palette) {
  if (!curves.length) return;
  const close = sc >= 1,
    lines = curves.map((q) => sampled(q, close ? LOOK.step : 3 * LOOK.step, close ? 1 : LOOK.far));
  band(ctx, lines, LOOK.shade, c.shade);
  band(ctx, lines, LOOK.edge, c.edge);
  band(ctx, lines, LOOK.earth, c.earth);
  if (!close) return;
  treading(ctx, lines, c.pale);
  litter(ctx, lines, c);
}
// The straight stretch of a way across its ford, from `from` to `to` map units off the middle of the river.
function across({ x, y, dir, width }: Ford, from: number, to: number, wider: number): Line {
  const points: number[] = [],
    n = Math.max(1, Math.ceil(Math.abs(to - from) / LOOK.step));
  for (let k = 0; k <= n; k++) {
    const e = from + ((to - from) * k) / n;
    points.push(x + dir[0] * e, y + dir[1] * e, dir[0], dir[1]);
  }
  return { points, half: (width * wider) / 2 };
}
// Adds the strips of water the fords lead through to ctx's path, from a little out from one bank to a little off the other.
function strips(ctx: Ctx, fords: Ford[]) {
  for (const { x, y, dir, wide, width } of fords) {
    const e = wide / 2 - FORD.shore;
    [
      [-e, -1],
      [e, -1],
      [e, 1],
      [-e, 1],
    ].forEach(([u, s], k) => {
      const X = x + dir[0] * u - dir[1] * s * width,
        Y = y + dir[1] * u + dir[0] * s * width;
      if (k) ctx.lineTo(X, Y);
      else ctx.moveTo(X, Y);
    });
    ctx.closePath();
  }
}
// Stones to step on in a row over each ford, and the ripple along the side the water leaves by.
function steps(ctx: Ctx, fords: Ford[]) {
  ctx.lineCap = 'round';
  ctx.lineWidth = 0.9;
  for (const f of fords) {
    const { x, y, dir, wide, width } = f,
      down = [dir[1], -dir[0]],
      n = Math.max(2, Math.round(wide / FORD.stones));
    ctx.strokeStyle = FORD.ripple;
    ctx.beginPath();
    for (let k = 0; k < 2 * n; k++) {
      const e = ((k + 0.5) / (2 * n) - 0.5) * wide,
        off = width / 2 + 1 + 1.6 * noise(x + e, y, 3, 61),
        X = x + dir[0] * e + down[0] * off,
        Y = y + dir[1] * e + down[1] * off;
      if (k % 2) continue;
      ctx.moveTo(X - dir[0] * 1.3, Y - dir[1] * 1.3);
      ctx.quadraticCurveTo(X + down[0] * 1.2, Y + down[1] * 1.2, X + dir[0] * 1.3, Y + dir[1] * 1.3);
    }
    ctx.stroke();
    for (const [colour, dx, dy, big] of [
      [STONE.shadow, 0.4, 0.7, 1],
      [STONE.top, 0, 0, 1],
    ] as [string, number, number, number][]) {
      ctx.fillStyle = colour;
      ctx.beginPath();
      for (let k = 0; k < n; k++) {
        const e = ((k + 0.5) / n - 0.5) * wide,
          off = 1.8 * noise(x + 7 * k, y, 5, 62),
          r = big * (1.5 + 0.8 * lattice(Math.round(x) + k, Math.round(y), 63)),
          X = x + dir[0] * e + down[0] * off + dx,
          Y = y + dir[1] * e + down[1] * off + dy;
        ctx.moveTo(X + r, Y);
        ctx.ellipse(X, Y, r, 0.78 * r, 0, 0, 2 * Math.PI);
      }
      ctx.fill();
    }
  }
}
// Paints the roads of one chunk onto ctx, over the rivers and under the decorations. lv: draw/bake LV[level]; l: the level. look: the
// tiles' season looks, or none: a road under snow stays in sight as brown, trodden snow (Worn paths, 6). At a ford the earth stops at
// the water's edge and its bed goes on through the shallow water; over ice the trodden snow goes straight on.
// roads, here, in drawOver and in thin: the network a chunk is painted from, asked for once by whoever paints all three; the world's now if not given.
function drawChunk(
  w: World,
  ctx: Ctx,
  lv: Level,
  cx: number,
  cy: number,
  l: number,
  look: TileLooks = null,
  roads?: Network,
) {
  if (!w.worn || l > LOOK.coarsest) return;
  const { curves, snowy, wet } = chunkCurves(w, lv, cx, cy, look, roads);
  if (!curves.length && !snowy.length) return;
  const sc = lv.scale,
    open = wet.filter(([i]) => !look || !M_draw_season.lakeOf(look[i])).map(([, f]) => f);
  ctx.setTransform(sc, 0, 0, sc, -cx * lv.size * sc, -cy * lv.size * sc);
  ctx.globalCompositeOperation = 'source-atop'; // only on land already painted
  ctx.save();
  ctx.beginPath();
  ctx.rect(cx * lv.size, cy * lv.size, lv.size, lv.size);
  ctx.clip();
  for (const f of open) {
    ctx.beginPath(); // all but the open water, a ford at a time: of two strips that overlap, both are cut out
    ctx.rect(cx * lv.size, cy * lv.size, lv.size, lv.size);
    strips(ctx, [f]);
    ctx.clip('evenodd');
  }
  paint(ctx, curves, sc, LOOK.bare);
  paint(ctx, snowy, sc, M_draw_season.TRODDEN);
  ctx.restore();
  if (open.length) {
    const beds = open.map((f) => across(f, -f.wide / 2, f.wide / 2, sc >= 1 ? 1 : LOOK.far));
    ctx.save();
    ctx.beginPath();
    strips(ctx, open);
    ctx.clip();
    for (const layer of [FORD.bed, FORD.gravel]) band(ctx, beds, layer, layer.colour);
    ctx.restore();
    if (sc >= 1) steps(ctx, open);
  }
  ctx.globalCompositeOperation = 'source-over';
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}
// The same roads where they cross fields and meadows, which the page draws over the chunks: painted on a clear canvas of the chunk's
// size (from make(), asked for only if a road touches a field or meadow of the chunk) and kept only inside those tiles' panes (FIELD_PANE of
// the tile's radius, as the field art is cut). The canvas, or null. A pane reaches a little past its tile, where the field fades out over
// what lies beside it (page/fieldart softEdge; Kim, 2 Jan 2027: the seams between fields and other tiles as seamless as possible).
const FIELD_PANE = 1.14;
// The panes of `tiles` as one path on ctx, in map units.
function panes(ctx: Ctx, w: World, tiles: Iterable<number>) {
  ctx.beginPath();
  for (const i of tiles)
    for (let k = 0; k < 6; k++) {
      const a = (Math.PI / 180) * (30 + 60 * k),
        x = w.hx[i] + Math.cos(a) * w.R * FIELD_PANE,
        y = w.hy[i] + Math.sin(a) * w.R * FIELD_PANE;
      if (k) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
      if (k === 5) ctx.closePath();
    }
}
// What a picture over the fields covers, in map units: [x0, y0, x1, y1], from NO_BOX on widened by each thing painted, so that the page
// keeps no more of the picture than has something on it.
type Box = [number, number, number, number];
const NO_BOX: Readonly<Box> = [Infinity, Infinity, -Infinity, -Infinity];
// Widened by what of `part`, a box, lies within the panes of `tiles`, each taken as the box about it.
function widen(box: Box, w: World, tiles: Iterable<number>, part: Box) {
  const high = w.R * FIELD_PANE,
    side = w.AP * FIELD_PANE;
  for (const i of tiles) {
    const x0 = Math.max(part[0], w.hx[i] - side),
      y0 = Math.max(part[1], w.hy[i] - high),
      x1 = Math.min(part[2], w.hx[i] + side),
      y1 = Math.min(part[3], w.hy[i] + high);
    if (x0 >= x1 || y0 >= y1) continue;
    box[0] = Math.min(box[0], x0);
    box[1] = Math.min(box[1], y0);
    box[2] = Math.max(box[2], x1);
    box[3] = Math.max(box[3], y1);
  }
}
// The box about a curve at its widest: its shade, its edge wandering out, and the tufts beside it.
function curveBox([ax, ay, bx, by, cx, cy, width]: Curve): Box {
  const out = width * LOOK.far + 8;
  return [
    Math.min(ax, bx, cx) - out,
    Math.min(ay, by, cy) - out,
    Math.max(ax, bx, cx) + out,
    Math.max(ay, by, cy) + out,
  ];
}
// box: widened by what is painted (widen).
function drawOver(
  w: World,
  lv: Level,
  cx: number,
  cy: number,
  l: number,
  make: () => HTMLCanvasElement,
  look: TileLooks = null,
  roads?: Network,
  box?: Box,
): HTMLCanvasElement | null {
  if (!w.worn || l > LOOK.coarsest) return null;
  const { curves, snowy, sown } = chunkCurves(w, lv, cx, cy, look, roads);
  if (!sown.size) return null;
  const canvas = make(),
    ctx = canvas.getContext('2d'),
    sc = lv.scale;
  if (!ctx) throw new Error('drawOver: the canvas has no 2d context');
  if (box) for (const c of [...curves, ...snowy]) widen(box, w, sown, curveBox(c));
  ctx.setTransform(sc, 0, 0, sc, -cx * lv.size * sc, -cy * lv.size * sc);
  paint(ctx, curves, sc, LOOK.bare);
  paint(ctx, snowy, sc, M_draw_season.TRODDEN);
  ctx.globalCompositeOperation = 'destination-in';
  panes(ctx, w, sown);
  ctx.fillStyle = '#000';
  ctx.fill();
  ctx.globalCompositeOperation = 'source-over';
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  return canvas;
}
// Squared distance from (x, y) to the segment (ax, ay)-(bx, by).
function dist2(x: number, y: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax,
    dy = by - ay,
    l2 = dx * dx + dy * dy,
    t = l2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2)) : 0;
  const px = ax + t * dx - x,
    py = ay + t * dy - y;
  return px * px + py * py;
}
// Drops, in place, the decoration items ({t, x, y, ...}) that stand on a road (a tree by its foot), and returns the array.
// loc: world/grid's hexLocator(w).
function thin<T extends { t: string; x: number; y: number }>(
  w: World,
  items: T[],
  loc: ReturnType<typeof hexLocator>,
  roads?: Network,
): T[] {
  if (!w.worn) return items;
  const { byTile } = roads ?? network(w),
    o = [0, 0];
  const on = (x: number, y: number) => {
    const t = loc(x, y, o);
    if (t < 0) return false;
    for (let k = -1; k < 6; k++)
      for (const c of byTile.get(k < 0 ? t : w.nb[t * 6 + k]) ?? []) {
        const mx = (c[0] + 2 * c[2] + c[4]) / 4,
          my = (c[1] + 2 * c[3] + c[5]) / 4,
          r2 = (c[6] / 2 + 3) ** 2;
        if (dist2(x, y, c[0], c[1], mx, my) < r2 || dist2(x, y, mx, my, c[4], c[5]) < r2) return true;
      }
    return false;
  };
  let n = 0;
  for (const it of items) if (!on(it.x, it.y)) items[n++] = it;
  items.length = n;
  return items;
}
export { LOOK, FIELD_PANE, NO_BOX, drawChunk, drawOver, thin };
export type { Box };

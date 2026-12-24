// @sys draw/cliffs [presentation]: the cliffs drawn on the map as a paper cut: the top's hard shadow, a thin rock edge, fallen stones
import type { World } from '../types.ts';
import { ROCK as BEDROCK } from '../world/geology.ts';
import { tileOn } from '../world/grid.ts';
import { kept } from './marks.ts';
import { cliffSide, cliffTop, cliffHeight } from '../world/cliffs.ts';
// ===== Cliffs on the map (Kim, 21 Dec 2026: the paper cut with scree) =====
// The upper level is drawn as a sheet lifted off the map: its edge throws a hard, short shadow on the ground below (the light of the
// relief is the upper left's, draw/paint), shows a thin edge of rock where the face looks toward the viewer, an ink line along the top
// and a pale one where the light catches it, and a few fallen stones lie at the foot. A side that faces the light throws no shadow and
// shows no face, so a band of broken rock stands along its low side instead (Kim, 21 Dec 2026: B, broken rock). Drawn a chunk at a time over the baked land and
// the rivers, under the decorations, so that trees stand in front of it.
// A cliff lies on the side between two tiles (world/cliffs); drawn along the sides it would be a zigzag of hexagon sides, so the line
// runs from the middle of one side to the middle of the next, rounded at the corner where two meet. A cliff on a shore keeps to the
// sides, as the coast is drawn, with rocks standing in the water; and a line that ends thins out over its last half side. Everything is worked out from the
// tiles beside a side, so a chunk draws its part of a long cliff exactly as its neighbour draws the rest.

type Ctx = CanvasRenderingContext2D;
type Level = { size: number; scale: number };
type Vec2 = [number, number];
// A point of a cliff's line, the way down from it (a unit vector toward the foot) and the share of the cliff's full size there (`f`,
// below 1 where the line thins out to its end).
type Sample = { x: number; y: number; nx: number; ny: number; f: number };
// A stretch of the line: its points in order, the drop in metres, a number of its own for what is scattered along it, and whether it
// stands on a shore.
type Stretch = { pts: Sample[]; m: number; key: number; wet: boolean; stone: Stone };

// @tunable CLIFF_ART: the drawing's measures, in shares of the hex radius R unless said: `shadow` the cast shadow's length (base, a
// metre of drop's addition, the most) along `light`, the way the shadow falls on the map; `edge` the rock edge's height down the
// screen (base, a metre's, the most); `stones` fallen stones a stretch at the most and `reach` how far from the foot they lie; `lit`
// how far a side may turn from the light (the share of its way down that runs along it) and still get the broken rock; `blocks` map
// units from one block to the next, inland and on a shore; `least` the drop in metres a cliff
// is drawn by where the land falls less, as under one laid by hand; `rocks` the share of a shore's stretches with a rock in the water.
const CLIFF_ART = {
  light: [0.62, 0.78],
  shadow: [0.25, 0.0035, 0.6],
  shadowAlpha: 0.36,
  edge: [0.06, 0.0045, 0.55],
  stones: 3,
  reach: 0.42,
  lit: 0.1,
  least: 35,
  blocks: [5.6, 9],
  rocks: 0.4,
};
const INK = 'rgba(44,32,28,0.9)';
// The rock by its bedrock: the common grey, and limestone's white, as chalk cliffs stand white over the sea (Kim, 21 Dec 2026: Dover):
// the edge's colour, its light and how much of it is lost turned from the sun, a block's lit and shaded faces, and those of a rock in the water.
type Stone = { edge: number[]; lum: number; dim: number; lit: string; shade: string; wetLit: string; wetShade: string };
const GREY: Stone = {
  edge: [150, 140, 126],
  lum: 0.9,
  dim: 0.28,
  lit: 'rgb(186,174,158)',
  shade: 'rgb(118,106,94)',
  wetLit: 'rgb(140,130,118)',
  wetShade: 'rgb(92,82,74)',
};
const WHITE: Stone = {
  edge: [255, 252, 242],
  lum: 0.96,
  dim: 0.1,
  lit: 'rgb(244,239,226)',
  shade: 'rgb(190,183,168)',
  wetLit: 'rgb(222,216,202)',
  wetShade: 'rgb(160,152,140)',
};
const stoneOf = (w: World, top: number) => (w.rock && w.rock[top] === BEDROCK.LIMESTONE ? WHITE : GREY);

// The one cliff that carries on from the side (i, d) round its corner toward direction e (d - 1 or d + 1, mod 6), as [top, d] of that
// side, 'fork' where two carry on, or null where the line ends.
function onward(w: World, i: number, d: number, e: number): [number, number] | 'fork' | null {
  const j = w.nb[i * 6 + d],
    k = w.nb[i * 6 + e];
  if (j < 0 || k < 0) return null;
  const a = cliffSide(w, i, e), // the side between i and k
    dj = (e - d + 6) % 6 === 1 ? (d + 2) % 6 : (d + 4) % 6, // from j, the direction of k
    b = w.nb[j * 6 + dj] === k && cliffSide(w, j, dj);
  if (a === b) return a ? 'fork' : null;
  return a ? [i, e] : [j, dj];
}
// A side's geometry: its middle, its two corners (toward d - 1 and toward d + 1) and the unit vector down from its top.
function side(w: World, i: number, d: number) {
  const j = w.nb[i * 6 + d],
    ax = w.hx[i],
    ay = w.hy[i],
    l = Math.hypot(w.hx[j] - ax, w.hy[j] - ay),
    ux = (w.hx[j] - ax) / l,
    uy = (w.hy[j] - ay) / l,
    mx = (ax + w.hx[j]) / 2,
    my = (ay + w.hy[j]) / 2,
    h = w.R / 2;
  // w.nb turns counter-clockwise on the screen (east, north-east, ...): the corner toward d + 1 lies to the left of the way out
  const up = cliffTop(w, i, d) ? 1 : -1;
  return {
    m: [mx, my] as Vec2,
    next: [mx + uy * h, my - ux * h] as Vec2,
    prev: [mx - uy * h, my + ux * h] as Vec2,
    down: [ux * up, uy * up] as Vec2,
  };
}
// A small fixed random number 0..1 for a key and a turn, by the world's seed.
function chance(w: World, key: number, n: number) {
  let x = (Math.imul(key + 1, 2654435761) ^ Math.imul(n + 7, 40503) ^ Math.imul(w.seed | 0, 97)) >>> 0;
  x ^= x >>> 15;
  x = Math.imul(x, 2246822519) >>> 0;
  x ^= x >>> 13;
  return (x >>> 0) / 4294967296;
}
type Side = ReturnType<typeof side>;
// The line straight from a side's middle to one of its corners, falling the side's way; `ends`: it thins out to nothing there.
function straight(g: Side, corner: Vec2, ends: boolean) {
  const pts: Sample[] = [];
  for (let q = 0; q <= 8; q++) {
    const t = q / 8;
    pts.push({
      x: g.m[0] + (corner[0] - g.m[0]) * t,
      y: g.m[1] + (corner[1] - g.m[1]) * t,
      nx: g.down[0],
      ny: g.down[1],
      f: ends ? 1 - t * t * (3 - 2 * t) : 1,
    });
  }
  return pts;
}
// The line from side s's middle round the corner to side o's middle (a curve bent at the corner), its fall turning from the one's to
// the other's.
function rounded(s: Side, corner: Vec2, o: Side) {
  const pts: Sample[] = [],
    N = 8;
  for (let q = 0; q <= N; q++) {
    const t = q / N,
      a = (1 - t) * (1 - t),
      b = 2 * t * (1 - t),
      c = t * t,
      nx = s.down[0] * (1 - t) + o.down[0] * t,
      ny = s.down[1] * (1 - t) + o.down[1] * t,
      nl = Math.hypot(nx, ny) || 1;
    pts.push({
      x: a * s.m[0] + b * corner[0] + c * o.m[0],
      y: a * s.m[1] + b * corner[1] + c * o.m[1],
      nx: nx / nl,
      ny: ny / nl,
      f: 1,
    });
  }
  return pts;
}
// A side named once: by its lower-numbered tile and the direction from it.
const named = (w: World, i: number, d: number): [number, number] => {
  const j = w.nb[i * 6 + d];
  return i < j ? [i, d] : [j, (d + 3) % 6];
};
// Whether the side (i, d) lies on a shore.
const shore = (w: World, i: number, d: number) => w.water[i] === 1 || w.water[w.nb[i * 6 + d]] === 1;
// The stretches of the cliffs' line that belong to tile i's sides (each side is its lower-numbered tile's): for each cliff side its two
// halves, each from the side's middle to a corner (straight, where the line ends or forks there, the next cliff falls the other way or
// either stands on a shore) or round the corner to the next side's middle (a curve, drawn by the side with the lower key of the two).
function stretches(w: World, i: number, out: Stretch[]) {
  if (!w.cliff || !w.cliff[i]) return;
  for (let d = 0; d < 6; d++) {
    const j = w.nb[i * 6 + d];
    if (j < i || !cliffSide(w, i, d)) continue;
    const s = side(w, i, d),
      key = i * 6 + d,
      wet = shore(w, i, d),
      stone = stoneOf(w, cliffTop(w, i, d) ? i : j),
      m = Math.max(CLIFF_ART.least, Math.abs(cliffHeight(w, i) - cliffHeight(w, j)) * w.metres);
    const ends: [number, Vec2][] = [
      [(d + 5) % 6, s.prev],
      [(d + 1) % 6, s.next],
    ];
    ends.forEach(([e, corner], n) => {
      const on = onward(w, i, d, e),
        [oi, od] = on && on !== 'fork' ? named(w, on[0], on[1]) : [-1, 0],
        o = oi >= 0 && !wet && !shore(w, oi, od) ? side(w, oi, od) : null;
      if (o && o.down[0] * s.down[0] + o.down[1] * s.down[1] >= -0.2) {
        if (oi * 6 + od > key) out.push({ pts: rounded(s, corner, o), m, key: key * 2 + n, wet, stone });
      } else out.push({ pts: straight(s, corner, !on), m, key: key * 2 + n, wet, stone });
    });
  }
}
const line = (ctx: Ctx, pts: Vec2[]) => {
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k][0], pts[k][1]);
};
const grow = (v: number[], m: number, R: number) => R * Math.min(v[2], v[0] + v[1] * m);

// The shadow: the top's line swept along the light, where the ground below lies on the shadow's side; one shape, so it is one tone.
function shadow(ctx: Ctx, all: Stretch[], R: number) {
  const A = CLIFF_ART;
  ctx.beginPath();
  for (const s of all) {
    const len = grow(A.shadow, s.m, R),
      sx = A.light[0] * len,
      sy = A.light[1] * len;
    for (let k = 0; k < s.pts.length - 1; k++) {
      let a = s.pts[k],
        b = s.pts[k + 1];
      if (a.nx * sx + a.ny * sy <= 0 && b.nx * sx + b.ny * sy <= 0) continue;
      // wound one way whichever way the stretch runs, so that the overlapping pieces fill as one
      if ((b.x - a.x) * sy - (b.y - a.y) * sx <= 0) [a, b] = [b, a];
      line(ctx, [
        [a.x, a.y],
        [b.x, b.y],
        [b.x + sx * b.f, b.y + sy * b.f],
        [a.x + sx * a.f, a.y + sy * a.f],
      ]);
      ctx.closePath();
    }
  }
  ctx.fillStyle = `rgba(0,0,0,${A.shadowAlpha})`;
  ctx.fill('nonzero');
}
// The rock's edge: the line swept straight down the screen where the face looks toward the viewer, lit by how it faces the light; its
// foot in ink and, at the closest level (`full`), a crack or two.
function rock(ctx: Ctx, w: World, all: Stretch[], lw: number, full: boolean) {
  const A = CLIFF_ART;
  for (const s of all) {
    const H = grow(A.edge, s.m, w.R);
    for (let k = 0; k < s.pts.length - 1; k++) {
      const a = s.pts[k],
        b = s.pts[k + 1];
      if (a.ny <= 0.05 && b.ny <= 0.05) continue;
      const away = a.nx * A.light[0] + a.ny * A.light[1], // 1: turned full away from the light
        f = s.stone.lum - s.stone.dim * Math.max(-0.4, Math.min(1, away));
      ctx.beginPath();
      line(ctx, [
        [a.x, a.y],
        [b.x, b.y],
        [b.x, b.y + H * b.f],
        [a.x, a.y + H * a.f],
      ]);
      ctx.closePath();
      ctx.fillStyle = ctx.strokeStyle = `rgb(${s.stone.edge.map((v) => (v * f) | 0).join(',')})`;
      ctx.lineWidth = 0.3 * lw;
      ctx.fill();
      ctx.stroke();
    }
    const foot = s.pts.filter((p) => p.ny > 0.05).map((p): Vec2 => [p.x, p.y + H * p.f]);
    if (foot.length > 1) {
      ctx.beginPath();
      line(ctx, foot);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 0.85 * lw;
      ctx.stroke();
    }
    for (let c = 0; full && c < 2; c++) {
      const p = s.pts[1 + ((chance(w, s.key, c) * (s.pts.length - 2)) | 0)];
      if (!p || p.ny <= 0.1) continue;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y + 0.8);
      ctx.lineTo(p.x + chance(w, s.key, 10 + c) - 0.5, p.y + H * (0.5 + 0.5 * chance(w, s.key, 20 + c)));
      ctx.strokeStyle = 'rgba(44,32,28,0.5)';
      ctx.lineWidth = 0.6;
      ctx.stroke();
    }
  }
}
// One line along the top, `off` map units in from the edge; a stretch that thins out is drawn piece by piece, ever finer.
function along(ctx: Ctx, all: Stretch[], style: string, width: number, off: number) {
  const at = (p: Sample): Vec2 => [p.x - p.nx * off, p.y - p.ny * off];
  ctx.strokeStyle = style;
  ctx.lineWidth = width;
  ctx.beginPath();
  for (const s of all) if (s.pts[s.pts.length - 1].f === 1) line(ctx, s.pts.map(at));
  ctx.stroke();
  for (const s of all) {
    if (s.pts[s.pts.length - 1].f === 1) continue;
    for (let k = 0; k < s.pts.length - 1; k++) {
      ctx.lineWidth = width * Math.max(0.15, (s.pts[k].f + s.pts[k + 1].f) / 2);
      ctx.beginPath();
      line(ctx, [at(s.pts[k]), at(s.pts[k + 1])]);
      ctx.stroke();
    }
  }
}
// The top's line in ink, and a pale line just inside it.
function top(ctx: Ctx, all: Stretch[], lw: number) {
  along(ctx, all, INK, 1.3 * lw, 0);
  along(ctx, all, 'rgba(250,244,226,0.85)', 1.1 * lw, 1.25 * lw);
}
// Whether the cliff faces the light at a point: no shadow to speak of falls from it, and its face is hidden behind the top.
const lit = (p: Sample) => p.nx * CLIFF_ART.light[0] + p.ny * CLIFF_ART.light[1] <= CLIFF_ART.lit;
// The point a share t of the way along a stretch.
function pointAt(pts: Sample[], t: number): Sample {
  const u = t * (pts.length - 1),
    k = Math.min(pts.length - 2, u | 0),
    a = pts[k],
    b = pts[k + 1],
    mix = (x: number, y: number) => x + (y - x) * (u - k);
  return { x: mix(a.x, b.x), y: mix(a.y, b.y), nx: mix(a.nx, b.nx), ny: mix(a.ny, b.ny), f: mix(a.f, b.f) };
}
// A soft tone on the low ground along the sides that face the light, under the broken rock; one shape, so it is one tone.
function litTone(ctx: Ctx, all: Stretch[], R: number) {
  ctx.beginPath();
  for (const s of all) {
    const L = grow([0.2, 0.002, 0.42], s.m, R);
    for (let k = 0; k < s.pts.length - 1; k++) {
      let a = s.pts[k],
        b = s.pts[k + 1];
      if (!lit(a) && !lit(b)) continue;
      if ((b.x - a.x) * a.ny - (b.y - a.y) * a.nx <= 0) [a, b] = [b, a];
      line(ctx, [
        [a.x, a.y],
        [b.x, b.y],
        [b.x + b.nx * L * b.f, b.y + b.ny * L * b.f],
        [a.x + a.nx * L * a.f, a.y + a.ny * L * a.f],
      ]);
      ctx.closePath();
    }
  }
  ctx.fillStyle = 'rgba(60,44,36,0.24)';
  ctx.fill('nonzero');
}
// One block of rock standing on its foot at (x, y): `P` its outline from the left foot round to the right, the peak at P[at]; the part
// right of the peak lies in shade, as the mountains' (draw/marks).
function block(ctx: Ctx, P: Vec2[], at: number, mid: Vec2, light: string, shade: string) {
  const part = (pts: Vec2[]) => {
    ctx.beginPath();
    line(ctx, pts);
    ctx.closePath();
  };
  part(P);
  ctx.fillStyle = light;
  ctx.fill();
  part([...P.slice(at), mid]);
  ctx.fillStyle = shade;
  ctx.fill();
  part(P);
  ctx.strokeStyle = 'rgb(44,32,28)';
  ctx.lineWidth = 0.75;
  ctx.stroke();
}
// The broken rock along the low side of a cliff that faces the light, the farthest up the screen first. share: the share of the blocks that
// are drawn, with the map's other decorations (draw/bake fewer), each a little larger the fewer they are.
function broken(ctx: Ctx, w: World, all: Stretch[], share: number) {
  const blocks: { x: number; y: number; hw: number; h: number; c: number; stone: Stone }[] = [];
  const larger = 1 + 0.3 * (1 - share);
  for (const s of all) {
    const phase = chance(w, s.key, 500);
    let len = 0;
    for (let k = 1; k < s.pts.length; k++) len += Math.hypot(s.pts[k].x - s.pts[k - 1].x, s.pts[k].y - s.pts[k - 1].y);
    const n = Math.max(1, Math.round(len / CLIFF_ART.blocks[s.wet ? 1 : 0]));
    for (let q = 0; q < n; q++) {
      const p = pointAt(s.pts, (q + 0.2 + 0.6 * chance(w, s.key, 100 + q)) / n);
      if (!lit(p) || p.f < 0.12 || !kept(q, share, phase)) continue;
      const c = chance(w, s.key, 200 + q),
        z = (0.4 + 0.6 * p.f) * larger,
        out = 1 + 3 * c;
      blocks.push({
        x: p.x + p.nx * out,
        y: p.y + p.ny * out + (p.ny < -0.3 ? 1.2 : 2),
        hw: (3.4 + 2.6 * c) * z,
        h: (4.6 + 4.2 * chance(w, s.key, 300 + q)) * z,
        c,
        stone: s.stone,
      });
    }
  }
  blocks.sort((a, b) => a.y - b.y);
  for (const { x, y, hw, h, c, stone } of blocks) {
    const k = (c - 0.5) * hw * 0.8;
    const P: Vec2[] = [
      [x - hw, y],
      [x - hw * 0.75, y - h * 0.7],
      [x + k, y - h],
      [x + hw * 0.8, y - h * 0.55],
      [x + hw, y],
    ];
    block(ctx, P, 2, [x + k * 0.4, y], stone.lit, stone.shade);
  }
}
// Rocks standing in the water at the foot of a shore's cliff, each in a ring of broken water.
function rocks(ctx: Ctx, w: World, all: Stretch[], share: number) {
  for (const s of all) {
    if (!s.wet || chance(w, s.key, 400) > CLIFF_ART.rocks * share) continue;
    const p = pointAt(s.pts, 0.2 + 0.6 * chance(w, s.key, 401)),
      far = 5 + 5 * chance(w, s.key, 402),
      hw = 2.4 + 1.8 * chance(w, s.key, 403),
      h = hw * 1.3,
      x = p.x + p.nx * far,
      y = p.y + p.ny * far + (p.ny > 0.05 ? grow(CLIFF_ART.edge, s.m, w.R) : 0);
    ctx.beginPath();
    ctx.ellipse(x, y, hw * 1.6, hw * 0.75, 0, 0, 7);
    ctx.strokeStyle = 'rgba(232,242,236,0.8)';
    ctx.lineWidth = 0.9;
    ctx.stroke();
    const P: Vec2[] = [
      [x - hw, y],
      [x - hw * 0.5, y - h * 0.8],
      [x + hw * 0.2, y - h],
      [x + hw, y],
    ];
    block(ctx, P, 2, [x + hw * 0.1, y], s.stone.wetLit, s.stone.wetShade);
  }
}
// Fallen stones at the foot, in the marks' manner (draw/marks stone), thinning away from it.
function scree(ctx: Ctx, w: World, all: Stretch[], share: number) {
  const A = CLIFF_ART,
    R = w.R,
    stones: [number, number, number][] = [];
  for (const s of all) {
    if (s.wet) continue; // rocks in the water instead
    const H = grow(A.edge, s.m, R);
    for (let n = 0; n < A.stones; n++) {
      if (chance(w, s.key, 30 + n) > 0.55 * share) continue;
      const p = s.pts[(chance(w, s.key, 40 + n) * s.pts.length) | 0],
        far = R * A.reach * Math.pow(chance(w, s.key, 50 + n), 1.8) + 2.2,
        r = 1.3 + 2.3 * chance(w, s.key, 60 + n) * (1 - far / (R * A.reach + 3));
      stones.push([p.x + p.nx * far, p.y + p.ny * far + (p.ny > 0.05 ? H : 0), r]);
    }
  }
  stones.sort((a, b) => a[1] - b[1]);
  for (const [x, y, r] of stones) {
    ctx.beginPath();
    ctx.ellipse(x, y, r * 1.05, r * 0.74, 0, 0, 7);
    ctx.fillStyle = 'rgb(222,214,198)';
    ctx.fill();
    ctx.strokeStyle = 'rgb(44,32,28)';
    ctx.lineWidth = 0.75;
    ctx.stroke();
  }
}
// Paints the cliffs of one map chunk onto ctx, over the baked land and the rivers and under the decorations. lv: draw/bake LV[level];
// l: the level, 0 the closest (the only one with stones, blocks and the rock's cracks).
// share: the share of the loose rock that is drawn.
function drawChunk(w: World, ctx: Ctx, lv: Level, cx: number, cy: number, l: number, share = 1) {
  if (!w.cliff) return;
  const { R, HW, AP, COLS, ROWS } = w,
    sc = lv.scale,
    x0 = cx * lv.size,
    y0 = cy * lv.size,
    M = 2 * R;
  const r0 = Math.max(0, Math.floor((y0 - M - R) / (1.5 * R))),
    r1 = Math.min(ROWS - 1, Math.ceil((y0 + lv.size + M - R) / (1.5 * R)));
  const c0 = Math.max(0, Math.floor((x0 - M - AP) / HW)),
    c1 = Math.min(COLS - 1, Math.ceil((x0 + lv.size + M - AP) / HW));
  const all: Stretch[] = [];
  for (let row = r0; row <= r1; row++) for (let col = c0; col <= c1; col++) stretches(w, tileOn(w, col, row), all);
  if (!all.length) return;
  const lw = Math.max(1, 0.7 / sc);
  ctx.save();
  ctx.setTransform(sc, 0, 0, sc, -x0 * sc, -y0 * sc);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  shadow(ctx, all, R);
  litTone(ctx, all, R);
  if (l === 0) broken(ctx, w, all, share);
  rock(ctx, w, all, lw, l === 0);
  top(ctx, all, lw);
  if (l === 0) {
    scree(ctx, w, all, share);
    rocks(ctx, w, all, share);
  }
  ctx.restore();
}
export { CLIFF_ART, drawChunk };

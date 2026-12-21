// @sys draw/cliffs [presentation]: the cliffs drawn on the map as a paper cut: the top's hard shadow, a thin rock edge, fallen stones
import type { World } from '../types.ts';
import { cliffSide, cliffHeight } from '../world/cliffs.ts';
// ===== Cliffs on the map (Kim, 21 Dec 2026: the paper cut with scree) =====
// The upper level is drawn as a sheet lifted off the map: its edge throws a hard, short shadow on the ground below (the light of the
// relief is the upper left's, draw/paint), shows a thin edge of rock where the face looks toward the viewer, an ink line along the top
// and a pale one where the light catches it, and a few fallen stones lie at the foot. Drawn a chunk at a time over the baked land and
// the rivers, under the decorations, so that trees stand in front of it.
// A cliff lies on the side between two tiles (world/cliffs); drawn along the sides it would be a zigzag of hexagon sides, so the line
// runs from the middle of one side to the middle of the next, rounded at the corner where two meet. Everything is worked out from the
// tiles beside a side, so a chunk draws its part of a long cliff exactly as its neighbour draws the rest.

type Ctx = CanvasRenderingContext2D;
type Level = { size: number; scale: number };
type Vec2 = [number, number];
// A point of a cliff's line and the way down from it (a unit vector toward the foot).
type Sample = { x: number; y: number; nx: number; ny: number };
// A stretch of the line: its points in order, the drop in metres, and a number of its own for what is scattered along it.
type Stretch = { pts: Sample[]; m: number; key: number };

// @tunable CLIFF_ART: the drawing's measures, in shares of the hex radius R unless said: `shadow` the cast shadow's length (base, a
// metre of drop's addition, the most) along `light`, the way the shadow falls on the map; `edge` the rock edge's height down the
// screen (base, a metre's, the most); `stones` fallen stones a stretch at the most and `reach` how far from the foot they lie.
const CLIFF_ART = {
  light: [0.62, 0.78],
  shadow: [0.3, 0.002, 0.5],
  shadowAlpha: 0.36,
  edge: [0.13, 0.001, 0.24],
  stones: 3,
  reach: 0.42,
};
const INK = 'rgba(44,32,28,0.9)',
  ROCK = [150, 140, 126];

// The one cliff that carries on from the side (i, d) round its corner toward direction e (d - 1 or d + 1, mod 6), as [top, d] of that
// side, or null where the line ends there (no cliff beyond, or two: a fork is drawn as ends).
function onward(w: World, i: number, d: number, e: number): [number, number] | null {
  const j = w.nb[i * 6 + d],
    k = w.nb[i * 6 + e];
  if (j < 0 || k < 0) return null;
  const a = cliffSide(w, i, e), // the side between i and k
    dj = (e - d + 6) % 6 === 1 ? (d + 2) % 6 : (d + 4) % 6, // from j, the direction of k
    b = w.nb[j * 6 + dj] === k && cliffSide(w, j, dj);
  if (a === b) return null;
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
  const up = cliffHeight(w, i) > cliffHeight(w, j) || (cliffHeight(w, i) === cliffHeight(w, j) && i < j) ? 1 : -1;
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
// The line straight from a side's middle to one of its corners, falling the side's way.
function straight(g: Side, corner: Vec2) {
  const pts: Sample[] = [];
  for (let q = 0; q <= 4; q++) {
    const t = q / 4;
    pts.push({
      x: g.m[0] + (corner[0] - g.m[0]) * t,
      y: g.m[1] + (corner[1] - g.m[1]) * t,
      nx: g.down[0],
      ny: g.down[1],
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
    });
  }
  return pts;
}
// A side named once: by its lower-numbered tile and the direction from it.
const named = (w: World, i: number, d: number): [number, number] => {
  const j = w.nb[i * 6 + d];
  return i < j ? [i, d] : [j, (d + 3) % 6];
};
// The stretches of the cliffs' line that belong to tile i's sides (each side is its lower-numbered tile's): for each cliff side its two
// halves, each from the side's middle to a corner (straight, where the line ends there or the next cliff falls the other way) or
// round the corner to the next side's middle (a curve, drawn by the side with the lower key of the two).
function stretches(w: World, i: number, out: Stretch[]) {
  if (!w.cliff || !w.cliff[i]) return;
  for (let d = 0; d < 6; d++) {
    const j = w.nb[i * 6 + d];
    if (j < i || !cliffSide(w, i, d)) continue;
    const s = side(w, i, d),
      key = i * 6 + d,
      m = Math.abs(cliffHeight(w, i) - cliffHeight(w, j)) * w.metres;
    const ends: [number, Vec2][] = [
      [(d + 5) % 6, s.prev],
      [(d + 1) % 6, s.next],
    ];
    ends.forEach(([e, corner], n) => {
      const on = onward(w, i, d, e),
        [oi, od] = on ? named(w, on[0], on[1]) : [-1, 0],
        o = on ? side(w, oi, od) : null;
      if (o && o.down[0] * s.down[0] + o.down[1] * s.down[1] >= -0.2) {
        if (oi * 6 + od > key) out.push({ pts: rounded(s, corner, o), m, key: key * 2 + n });
      } else out.push({ pts: straight(s, corner), m, key: key * 2 + n });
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
        [b.x + sx, b.y + sy],
        [a.x + sx, a.y + sy],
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
        f = 0.9 - 0.28 * Math.max(-0.4, Math.min(1, away));
      ctx.beginPath();
      line(ctx, [
        [a.x, a.y],
        [b.x, b.y],
        [b.x, b.y + H],
        [a.x, a.y + H],
      ]);
      ctx.closePath();
      ctx.fillStyle = ctx.strokeStyle = `rgb(${ROCK.map((v) => (v * f) | 0).join(',')})`;
      ctx.lineWidth = 0.3 * lw;
      ctx.fill();
      ctx.stroke();
    }
    const foot = s.pts.filter((p) => p.ny > 0.05).map((p): Vec2 => [p.x, p.y + H]);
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
// The top's line in ink, and a pale line just inside it.
function top(ctx: Ctx, all: Stretch[], lw: number) {
  ctx.beginPath();
  for (const s of all)
    line(
      ctx,
      s.pts.map((p): Vec2 => [p.x, p.y]),
    );
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.3 * lw;
  ctx.stroke();
  ctx.beginPath();
  for (const s of all)
    line(
      ctx,
      s.pts.map((p): Vec2 => [p.x - p.nx * 1.25 * lw, p.y - p.ny * 1.25 * lw]),
    );
  ctx.strokeStyle = 'rgba(250,244,226,0.85)';
  ctx.lineWidth = 1.1 * lw;
  ctx.stroke();
}
// Fallen stones at the foot, in the marks' manner (draw/marks stone), thinning away from it.
function scree(ctx: Ctx, w: World, all: Stretch[]) {
  const A = CLIFF_ART,
    R = w.R,
    stones: [number, number, number][] = [];
  for (const s of all) {
    const H = grow(A.edge, s.m, R);
    for (let n = 0; n < A.stones; n++) {
      if (chance(w, s.key, 30 + n) > 0.55) continue;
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
// l: the level, 0 the closest (the only one with stones and the rock's cracks).
function drawChunk(w: World, ctx: Ctx, lv: Level, cx: number, cy: number, l: number) {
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
  for (let row = r0; row <= r1; row++) for (let col = c0; col <= c1; col++) stretches(w, row * COLS + col, all);
  if (!all.length) return;
  const lw = Math.max(1, 0.7 / sc);
  ctx.save();
  ctx.setTransform(sc, 0, 0, sc, -x0 * sc, -y0 * sc);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  shadow(ctx, all, R);
  rock(ctx, w, all, lw, l === 0);
  top(ctx, all, lw);
  if (l === 0) scree(ctx, w, all);
  ctx.restore();
}
export { CLIFF_ART, drawChunk };

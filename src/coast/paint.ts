// @sys coast/paint [presentation]: TRIAL (coast/shape): where a point of the map lies on the finer coast, for the ground's painter (draw/bake)
import type { World } from '../types.ts';
import { hexLocator, NX, NY } from '../world/grid.ts';
import { FINE, MID, beside } from '../world/nested.ts';
import { noise } from '../world/courses.ts';
import { isFine, marks } from './shape.ts';

const Q3 = Math.sqrt(3);
// The hexes of one size about a tile's middle by their place on the grid of such hexes (axial, from the middle's): the tile's side a place
// lies over (-1 for the tile itself) and its seat there. `span` places either way hold the tile whole and a ring round it.
type Size = { levels: number; span: number; over: Int8Array; seat: Uint8Array };
// A step from a tile's middle, in tile widths, on that grid: each level below the tiles turns it and makes it sqrt 7 as long.
function toGrid(x: number, y: number, levels: number): [number, number] {
  for (let k = 0; k < levels; k++) [x, y] = [2.5 * x - (Q3 / 2) * y, 2.5 * y + (Q3 / 2) * x];
  const r = y / (Q3 / 2);
  return [x - r / 2, r];
}
// The place of the hex (q, r) from a tile's middle in a size's tables.
const placeOf = (z: Size, q: number, r: number) => (r + z.span) * (2 * z.span + 1) + q + z.span;
function sizeOf(levels: number, span: number, at: { n: number; x: Float64Array; y: Float64Array }): Size {
  const all = (2 * span + 1) ** 2,
    z = { levels, span, over: new Int8Array(all).fill(-2), seat: new Uint8Array(all) };
  for (let d = -1; d < 6; d++)
    for (let s = 0; s < at.n; s++) {
      const [dx, dy] = d < 0 ? [0, 0] : [NX[d], (Math.sign(NY[d]) * Q3) / 2],
        [q, r] = toGrid(at.x[s] + dx, at.y[s] + dy, levels).map(Math.round);
      if (Math.abs(q) > span || Math.abs(r) > span) continue;
      z.over[placeOf(z, q, r)] = d;
      z.seat[placeOf(z, q, r)] = s;
    }
  return z;
}
const SMALL = sizeOf(2, 6, FINE),
  SEVENS = sizeOf(1, 3, MID);

// What one chunk's painter has worked out of the coast, kept for that chunk alone, so that a chunk painted again sees the land as it is then:
// each tile's small hexes (coast/shape), how far each lies from the coast, and whether the coast runs by the tile.
type Book = {
  w: World;
  land: Map<number, Uint8Array | null>;
  rows: Map<number, Float32Array>;
  near: Map<number, boolean>;
};
function landAt(b: Book, c: number) {
  const t = Math.floor(c / 49);
  let m = b.land.get(t);
  if (m === undefined) b.land.set(t, (m = marks(b.w, t)));
  return m ? m[c - t * 49] === 1 : !b.w.water[t];
}
// The rows of small hexes from c, whose kind is `land`, to the coast: a half beside it, one and a half behind that, two and a half beyond.
function rowsOff(b: Book, c: number, land: boolean) {
  let far = 2.5;
  for (let d = 0; d < 6; d++) {
    const n = beside(b.w, c, d);
    if (n < 0) continue;
    if (landAt(b, n) !== land) return 0.5;
    for (let e = 0; e < 6 && far > 1.5; e++) {
      const m = beside(b.w, n, e);
      if (m >= 0 && landAt(b, m) !== land) far = 1.5;
    }
  }
  return far;
}
// Whether tile t and all its neighbours are of one kind to their last small hex: the coast is then two rows off at the least.
function isWhole(b: Book, t: number) {
  const { nb, water } = b.w;
  for (let d = -1; d < 6; d++) {
    const j = d < 0 ? t : nb[t * 6 + d];
    if (j < 0) continue;
    if (water[j] !== water[t]) return false;
    landAt(b, j * 49);
    if (b.land.get(j)) return false;
  }
  return true;
}
// Tile t's small hexes by their rows to the coast, less than 0 in the water.
function rowsOf(b: Book, t: number) {
  let a = b.rows.get(t);
  if (a) return a;
  b.rows.set(t, (a = new Float32Array(49)));
  if (isWhole(b, t)) return a.fill(b.w.water[t] ? -2.5 : 2.5);
  for (let s = 0; s < 49; s++) {
    const land = landAt(b, t * 49 + s);
    a[s] = rowsOff(b, t * 49 + s, land) * (land ? 1 : -1);
  }
  return a;
}
// The same of its sevens, each as the small hex in its middle: enough where the map is drawn small.
function sevensOf(b: Book, t: number) {
  let a = b.rows.get(t);
  if (a) return a;
  b.rows.set(t, (a = new Float32Array(7)));
  for (let s = 0; s < 7; s++) {
    const land = landAt(b, t * 49 + s * 7);
    a[s] = rowsOff(b, t * 49 + s * 7, land) * (land ? 1 : -1);
  }
  return a;
}
// Whether a tile within two steps of tile i is of the other kind: the coast may run in it.
function isNear(b: Book, i: number) {
  const { nb, water } = b.w,
    known = b.near.get(i);
  if (known !== undefined) return known;
  let near = false;
  for (let d = 0; d < 6 && !near; d++) {
    const j = nb[i * 6 + d];
    for (let e = 0; e < 6 && !near && j >= 0; e++) {
      const k = nb[j * 6 + e];
      near = water[j] !== water[i] || (k >= 0 && water[k] !== water[i]);
    }
  }
  b.near.set(i, near);
  return near;
}
// The tile that holds the small hex about (q, r) from tile i's middle.
function holder(w: World, i: number, q: number, r: number) {
  const p = Math.round(q),
    n = Math.round(r),
    m = Math.round(-q - r),
    dp = Math.abs(p - q),
    dn = Math.abs(n - r),
    dm = Math.abs(m + q + r),
    d = SMALL.over[placeOf(SMALL, dp > dn && dp > dm ? -n - m : p, dn >= dp && dn > dm ? -p - m : n)];
  return d < 0 || w.nb[i * 6 + d] < 0 ? i : w.nb[i * 6 + d];
}
function rowsAt(b: Book, z: Size, i: number, q: number, r: number) {
  const k = placeOf(z, q, r),
    d = z.over[k],
    j = d < 0 ? i : b.w.nb[i * 6 + d];
  return j < 0 || d < -1 ? -2.5 : (z === SMALL ? rowsOf : sevensOf)(b, j)[z.seat[k]];
}
// How many rows (q, r) lies from the coast: between the middles of the three hexes of that size about it, so that the coast runs in a line and not
// round each hex.
function rowsTo(b: Book, z: Size, i: number, q: number, r: number) {
  const x = Math.floor(q),
    y = Math.floor(r),
    u = q - x,
    v = r - y,
    sides = rowsAt(b, z, i, x + 1, y) * (u + v < 1 ? u : 1 - v) + rowsAt(b, z, i, x, y + 1) * (u + v < 1 ? v : 1 - u);
  return sides + (u + v < 1 ? rowsAt(b, z, i, x, y) * (1 - u - v) : rowsAt(b, z, i, x + 1, y + 1) * (u + v - 1));
}
// The tile beside i of the other kind that lies most the way of (dx, dy), or -1.
function other(w: World, i: number, dx: number, dy: number) {
  let best = -1,
    most = -Infinity;
  for (let d = 0; d < 6; d++) {
    const j = w.nb[i * 6 + d],
      a = dx * NX[d] + dy * NY[d];
    if (j < 0 || w.water[j] === w.water[i] || a <= most) continue;
    most = a;
    best = j;
  }
  return best;
}

// The tile whose ground or water shows at a point of the map, as hexLocator finds it: o is set to the point from that tile's middle. In a
// world with the finer coast it is the tile that holds the small hex there, so that a tile's outline is that of its small hexes, a Gosper
// island (Kim, 25 Dec 2026); by the coast it is the nearest tile of the kind that shows. `off` is then how far the point lies from the
// coast in map units, less than 0 out in the water and FAR where none is near; any other world has no `off`.
type Locator = { (x: number, y: number, o: number[]): number; off?: number };
const FAR = 99;
// `level` is the painter's zoom level: close up (0) the coast runs by the small hexes; zoomed out, by the sevens alone, seven to a tile, and
// without the tiles' own outlines and the brush's tremble, which are too small to see there (Kim, 25 Dec 2026).
function shoreLocator(w: World, level = 0): Locator {
  const plain = hexLocator(w);
  if (!isFine(w)) return plain;
  const b: Book = { w, land: new Map(), rows: new Map(), near: new Map() },
    row = ((w.HW / 7) * Q3) / 2; // how far apart the rows of small hexes lie
  const z = level ? SEVENS : SMALL;
  let last = -1, // the tile last asked about, and whether the coast may run in it
    near = false;
  const find: Locator = (x, y, o) => {
    const i = plain(x, y, o);
    if (i < 0) return i;
    if (i !== last) near = isNear(b, (last = i));
    if (level && !near) {
      find.off = w.water[i] ? -FAR : FAR;
      return i;
    }
    const dx = o[0],
      dy = o[1],
      [q, r] = toGrid(dx / w.HW, dy / w.HW, z.levels),
      own = level ? i : holder(w, i, q, r);
    let at = own;
    find.off = w.water[own] ? -FAR : FAR;
    if (near) {
      const rows = rowsTo(b, z, i, q, r);
      find.off = rows * row + (!level && Math.abs(rows) < 2.4 ? noise(w, x * 0.3, y * 0.3, 47) : 0);
      const land = find.off > 0;
      if (land === !!w.water[own]) at = land === !w.water[i] ? i : other(w, i, dx, dy);
      if (at < 0) {
        at = own;
        find.off = w.water[own] ? -row : row;
      }
    }
    o[0] = x - w.hx[at];
    o[1] = y - w.hy[at];
    return at;
  };
  return find;
}
// The items that stand on dry ground: all of them but where the finer coast has put some in the water.
function dryItems<T extends { x: number; y: number }>(w: World, items: T[]): T[] {
  if (!isFine(w)) return items;
  const find = shoreLocator(w),
    o = [0, 0];
  return items.filter((m) => find(m.x, m.y, o) < 0 || (find.off ?? 0) > 1);
}

// Tile t's outline over its sides 1, 2 and 3 (its other three are its neighbours' to draw), as the lines [x1, y1, x2, y2] between its small
// hexes and theirs, for the map's grid (page/chunks); null where w has no finer coast, whose grid is of plain hexagons.
function outline(w: World, t: number): number[][] | null {
  if (!isFine(w)) return null;
  const out: number[][] = [],
    half = 1 / (2 * Q3); // half a small hex's side, by the step to the hex beyond it
  for (let s = 0; s < 49; s++)
    for (let d = 0; d < 6; d++) {
      const side = FINE.side[s * 6 + d];
      if (side < 1 || side > 3) continue;
      // the small hex beyond, in its own tile
      const n = FINE.seat[s * 6 + d],
        ax = FINE.x[s],
        ay = FINE.y[s],
        ex = FINE.x[n] + NX[side] - ax,
        ey = FINE.y[n] + (Math.sign(NY[side]) * Q3) / 2 - ay,
        mx = w.hx[t] + (ax + ex / 2) * w.HW,
        my = w.hy[t] + (ay + ey / 2) * w.HW,
        px = -ey * half * w.HW,
        py = ex * half * w.HW;
      out.push([mx - px, my - py, mx + px, my + py]);
    }
  return out;
}

export { shoreLocator, dryItems, outline };

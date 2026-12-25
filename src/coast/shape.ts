// @sys coast/shape [kernel]: TRIAL, off unless a world asks for it: the coast on the 49 small hexes of each tile (world/nested), land or water
import type { World } from '../types.ts';
import { csample, NX, NY } from '../world/grid.ts';
import { FINE, beside } from '../world/nested.ts';
import { noise } from '../world/courses.ts';
import { cliffed } from '../world/cliffs.ts';
import { kindAt } from '../world/landmarks.ts';
// ===== Kim, 25 Dec 2026: a trial of a finer coast, kept apart from the game so that it can be tried on one map and taken out again. All of it
// is in src/coast/; how to take it out is in src/coast/README.md, and tests/coast.js holds the list of the places that name it.
// A tile stays land or water, and every rule reads that. Only where a land tile and a water tile meet does the line between them run finer:
// each may give some of its small hexes to the other. A tile's middle, and the way from it to a neighbour of its own kind, never change, so
// what was joined stays joined and what was parted stays parted. Nothing here is stored or saved: it is worked out from the land as it is. =====

// @tunable COAST: heart: how far, in map units, a small hex may lie from a tile's middle or from the way to a neighbour of its own kind and
// still be the tile's own; stray: how far the coast is moved about below the steps of the height grid, at each length in map units; speck:
// the fewest small hexes of an islet.
const COAST = Object.freeze({
  heart: 7.2,
  stray: [
    [22, 6],
    [10, 3],
  ],
  speck: 3,
});
const worlds = new WeakSet<World>(); // lint-allow: a choice of the world's options (`coast`), told again whenever it is made or loaded
// A world just generated: whether its options ask for the finer coast (page/loader, page/editor).
function begin(w: World, opt: { coast?: string } | null | undefined) {
  if (opt && opt.coast === 'fine') worlds.add(w);
}
const isFine = (w: World) => worlds.has(w);

// A tile whose coast stays as the tile's side: what stands or runs there is made to the tile's shape.
const kept = (w: World, t: number) =>
  !!(w.dev && w.dev[t]) || (!w.water[t] && !!w.river[t]) || cliffed(w, t) || kindAt(w, t) !== 0;
const isLake = (w: World, t: number) => !!w.water[t] && !w.ocean[t];

// How surely the point (x, y) about tile t is land, over 0 land: by the generator's height grid, or, where that says nothing (a lake has its
// own level, and a hand may have painted the tile), by how near the middles of the land and the water tiles about it lie.
function byHeight(w: World, x: number, y: number) {
  return csample(w, w.elev, x, y);
}
function byTiles(w: World, t: number, x: number, y: number) {
  let land = 0,
    all = 0;
  for (let d = -1; d < 6; d++) {
    const j = d < 0 ? t : w.nb[t * 6 + d];
    if (j < 0) continue;
    const g = Math.exp(-((x - w.hx[j]) ** 2 + (y - w.hy[j]) ** 2) / (2 * (0.42 * w.HW) ** 2));
    all += g;
    if (!w.water[j]) land += g;
  }
  return land / all - 0.5;
}
// Whether the small hex at (dx, dy) from tile t's middle is the tile's own whatever the heights say (COAST.heart).
function heart(w: World, t: number, dx: number, dy: number) {
  if (Math.hypot(dx, dy) < COAST.heart) return true;
  for (let d = 0; d < 6; d++) {
    const j = w.nb[t * 6 + d];
    if (j < 0 || w.water[j] !== w.water[t]) continue;
    const len = Math.hypot(NX[d], NY[d]),
      along = (dx * NX[d] + dy * NY[d]) / len;
    if (along > 0 && Math.abs(dx * NY[d] - dy * NX[d]) / len < COAST.heart * 0.6) return true;
  }
  return false;
}
// The small hexes that tile t gives away are taken back where they lie loose: water shut in by the tile's own land, or a speck of land.
function rooted(w: World, t: number, land: Uint8Array) {
  const own = w.water[t] ? 0 : 1,
    seen = new Uint8Array(49);
  for (let s = 0; s < 49; s++) {
    if (land[s] === own || seen[s]) continue;
    const part = [s];
    let open = false;
    seen[s] = 1;
    for (let k = 0; k < part.length; k++)
      for (let d = 0; d < 6; d++) {
        const c = beside(w, t * 49 + part[k], d),
          j = Math.floor(c / 49);
        if (c < 0) continue;
        if (j !== t) open ||= w.water[j] !== w.water[t];
        else if (!seen[c - t * 49] && land[c - t * 49] !== own) {
          seen[c - t * 49] = 1;
          part.push(c - t * 49);
        }
      }
    if (!open && (own || part.length < COAST.speck)) for (const p of part) land[p] = own;
  }
}
// Tile t's 49 small hexes, 1 for land and 0 for water, or null where they are all as the tile is.
function marks(w: World, t: number): Uint8Array | null {
  if (!worlds.has(w) || kept(w, t)) return null;
  let shore = false,
    lake = isLake(w, t);
  for (let d = 0; d < 6; d++) {
    const j = w.nb[t * 6 + d];
    if (j < 0) return null;
    if (w.water[j] !== w.water[t]) shore = true;
    if (isLake(w, j)) lake = true;
  }
  if (!shore) return null;
  const own = w.water[t] ? 0 : 1,
    tiles = lake || byHeight(w, w.hx[t], w.hy[t]) > 0 !== !!own,
    land = new Uint8Array(49);
  let given = 0;
  for (let s = 0; s < 49; s++) {
    const dx = FINE.x[s] * w.HW,
      dy = FINE.y[s] * w.HW;
    if (heart(w, t, dx, dy)) {
      land[s] = own;
      continue;
    }
    let x = w.hx[t] + dx,
      y = w.hy[t] + dy;
    for (const [l, far] of COAST.stray) {
      const a = noise(w, x / l, y / l, 41),
        b = noise(w, x / l, y / l, 43);
      x += a * far;
      y += b * far;
    }
    land[s] = (tiles ? byTiles(w, t, x, y) : byHeight(w, x, y)) > 0 ? 1 : 0;
    if (land[s] !== own) given++;
  }
  if (!given) return null;
  rooted(w, t, land);
  return land.some((v) => v !== own) ? land : null;
}

export { COAST, begin, isFine, marks };

// @sys world/nested [kernel]: the small hexes inside the tiles: 7 to a tile and 49, their places, and which lie side by side
import type { World } from '../types.ts';
import { NX, NY } from './grid.ts';
import { seat, SEATS, groupOf, membersOf } from './groups.ts';

// world/groups the other way, below the tiles (Kim, 23 Dec 2026): a tile is seven hexes, a middle one and the six round it, and each of
// those is seven again. So every small hex lies in one tile, and its six neighbours are equally far. The small hexes of a world are
// numbered tile x 49 + place, the place 7 x (its seven's seat) + its own seat (world/groups seat); a tile's sevens, tile x 7 + seat.
const SQ3 = Math.sqrt(3);
const STEPS = SEATS.slice(1); // to the six beside a hex, the first three and the last three opposite, so each pair is met once by the first
// The place of the hex (q, r) so many levels below the tiles, in tile widths from tile (0, 0)'s middle: a level divides by 2 + Z.
function placed(q: number, r: number, levels: number): [number, number] {
  let x = q + r / 2,
    y = (r * SQ3) / 2;
  for (let k = 0; k < levels; k++) [x, y] = [(2.5 * x + (SQ3 / 2) * y) / 7, (2.5 * y - (SQ3 / 2) * x) / 7];
  return [x, y];
}
// One level's hexes in a tile: their places, and each one's six neighbours as [the side of the tile it lies over, or -1; its seat there].
type Level = { n: number; x: Float64Array; y: Float64Array; side: Int8Array; seat: Uint8Array; step: number };
function level(levels: number): Level {
  const all = membersOf(0, 0, levels),
    n = all.length,
    side = new Int8Array(n * 6),
    seats = new Uint8Array(n * 6);
  all.forEach(([q, r], k) =>
    STEPS.forEach(([u, v], d) => {
      const tile = groupOf(q + u, r + v, levels),
        [x, y] = placed(tile[0], tile[1], 0);
      let s = 0;
      for (let l = 0; l < levels; l++) s += seat(...groupOf(q + u, r + v, l)) * 7 ** l;
      side[k * 6 + d] = NX.findIndex((nx, i) => Math.hypot(x - nx, y - NY[i]) < 0.1);
      seats[k * 6 + d] = s;
    }),
  );
  const at = all.map(([q, r]) => placed(q, r, levels));
  return {
    n,
    x: Float64Array.from(at, (p) => p[0]),
    y: Float64Array.from(at, (p) => p[1]),
    side,
    seat: seats,
    step: 1 / Math.sqrt(7) ** levels,
  };
}
const MID = level(1),
  FINE = level(2);
// How far each small hex's middle lies from its tile's edge, in tile widths.
const EDGE = Float64Array.from(
  FINE.x,
  (x, k) => 0.5 - Math.max(Math.abs(x), Math.abs(x) / 2 + (Math.abs(FINE.y[k]) * SQ3) / 2),
);
const placeOf = (w: World, c: number): [number, number] => {
  const t = Math.floor(c / 49),
    s = c - t * 49;
  return [w.hx[t] + FINE.x[s] * w.HW, w.hy[t] + FINE.y[s] * w.HW];
};
// The small hex beside c in direction d, or -1 off the map.
function beside(w: World, c: number, d: number) {
  const t = Math.floor(c / 49),
    k = (c - t * 49) * 6 + d,
    side = FINE.side[k],
    to = side < 0 ? t : w.nb[t * 6 + side];
  return to < 0 ? -1 : to * 49 + FINE.seat[k];
}
// The small hex of tile t whose middle is nearest the point (x, y).
function cellAt(w: World, t: number, x: number, y: number) {
  let best = 0,
    far = Infinity;
  for (let s = 0; s < 49; s++) {
    const d = (w.hx[t] + FINE.x[s] * w.HW - x) ** 2 + (w.hy[t] + FINE.y[s] * w.HW - y) ** 2;
    if (d < far) {
      far = d;
      best = s;
    }
  }
  return t * 49 + best;
}

export type { Level };
export { MID, FINE, EDGE, placeOf, beside, cellAt };

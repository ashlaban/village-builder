// @sys world/groups [kernel]: the tiles' groups of seven: a tile and its six neighbours, seven such groups again a group, and so on up
import type { World } from '../types.ts';
import { axialOf, rowOf } from './grid.ts';

// The nested grid (Kim, 23 Dec 2026: a coordinate system other systems are free to use). Read a tile's axial coordinates as the number
// z = q + r Z, Z a step turned 60 degrees (Z Z = Z - 1). The middles of the groups are the multiples of 2 + Z: a hex grid again, sqrt 7
// times as wide and turned 19.1 degrees, one tile in seven. So a group has axial coordinates of its own, groups group in the same way, and
// every tile has one group at each level: 7 tiles at level 1, 49 at 2, 343 at 3. All of it is whole numbers, with no rounding.
// The outline of a group is ragged: use groups to count, to label and to search, not as borders on the land.
type Hex = [number, number];

// A tile's (or a group's) seat in its group: 0 the middle, 1 to 6 those round it; a tile and its six neighbours hold all seven, once each.
const seat = (q: number, r: number) => (((q + 5 * r) % 7) + 7) % 7;
// Each seat's place from the middle, in axial steps.
const SEATS: readonly Hex[] = [
  [0, 0],
  [1, 0],
  [0, -1],
  [1, -1],
  [-1, 1],
  [0, 1],
  [-1, 0],
];
// The group of (q, r), `levels` up.
function groupOf(q: number, r: number, levels = 1): Hex {
  for (let k = 0; k < levels; k++) {
    const [u, v] = SEATS[seat(q, r)],
      a = q - u,
      b = r - v;
    q = (3 * a + b) / 7;
    r = (2 * b - a) / 7;
  }
  return [q, r];
}
// The middle of group (q, r), `levels` down.
function middleOf(q: number, r: number, levels = 1): Hex {
  for (let k = 0; k < levels; k++) [q, r] = [2 * q - r, q + 3 * r];
  return [q, r];
}
// The 7 ** levels tiles of group (q, r), its middle first.
function membersOf(q: number, r: number, levels = 1): Hex[] {
  let out: Hex[] = [[q, r]];
  for (let k = 0; k < levels; k++)
    out = out.flatMap(([a, b]) => {
      const [m, n] = middleOf(a, b);
      return SEATS.map(([u, v]): Hex => [m + u, n + v]);
    });
  return out;
}

type Ground = Pick<World, 'COLS' | 'HW' | 'R' | 'AP'>;
// The middle of group (q, r) on the map, in map units
function middleAt(w: Ground, q: number, r: number, level: number) {
  const [mq, mr] = middleOf(q, r, level);
  return { x: w.HW * (mq + mr / 2) + w.AP, y: 1.5 * w.R * mr + w.R };
}
// The group of tile i alone, its key and its middle, without the whole map's being worked out
function groupAt(w: Ground, i: number, level: number) {
  const [q, r] = groupOf(axialOf(w, i), rowOf(w, i), level);
  return { key: `${q},${r}`, ...middleAt(w, q, r, level) };
}
// A world's groups at a level: of, per tile the index of its group in list; each group's middle on the map (x, y in map units; it may lie
// on water or just off the map) and its tiles on the map, in the order of their index.
type Group = { x: number; y: number; tiles: number[] };
type Groups = { of: Int32Array; list: Group[] };
const made = new WeakMap<object, Groups[]>();
function tileGroups(w: Ground & Pick<World, 'N'>, level: number): Groups {
  let levels = made.get(w);
  if (!levels) made.set(w, (levels = []));
  if (levels[level]) return levels[level];
  const of = new Int32Array(w.N),
    list: Group[] = [],
    at = new Map<string, number>();
  for (let i = 0; i < w.N; i++) {
    const [q, r] = [axialOf(w, i), rowOf(w, i)],
      g = groupOf(q, r, level),
      key = g.join();
    let k = at.get(key);
    if (k === undefined) {
      at.set(key, (k = list.length));
      list.push({ ...middleAt(w, g[0], g[1], level), tiles: [] });
    }
    of[i] = k;
    list[k].tiles.push(i);
  }
  return (levels[level] = { of, list });
}

export type { Group, Groups };
export { seat, SEATS, groupOf, middleOf, membersOf, groupAt, tileGroups };

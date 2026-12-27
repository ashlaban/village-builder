// @sys world/yards [kernel]: a farm's yard inside its tile: where each building and pile stands, by the side its gate was first set on
import type { World } from '../types.ts';

// ===== Kim, 27 Dec 2026: the farm laid out by the 49 small hexes of its tile (world/nested). The way in from the gate and the middle of the
// yard stay open; the buildings stand round them, no two on one small hex; walkers go between them (sim/foot). =====

// What stands in a yard; `booth`, the settlers' shelter while the house is raised; `forge` and `kiln`, two places for the craft buildings.
type Place =
  | 'house'
  | 'barn'
  | 'byre'
  | 'storehouse'
  | 'forge'
  | 'kiln'
  | 'wood'
  | 'stack'
  | 'heap'
  | 'curb'
  | 'cart'
  | 'booth'
  | 'stones';
type Yard = Record<Place, readonly [number, number]>;
// Each place's foot, in map units from the tile's middle (its side is 28), for a gate to the east, the north-east and the south-east; a gate
// to the west has the same yard mirrored. The dwelling and its storehouse stand toward the viewer, the beasts and the hay behind.
const EAST: Yard = {
  house: [-10, 14],
  barn: [9, -5.5],
  byre: [-9.5, -5.5],
  storehouse: [15, 15],
  forge: [3.5, 22.3],
  kiln: [0, -17],
  wood: [-12, 18.8],
  stack: [20.5, -5],
  heap: [-20.5, -2],
  curb: [-5.5, 20.5],
  cart: [6.5, 8],
  booth: [8, 8],
  stones: [1, 17],
};
const SOUTH_EAST: Yard = {
  ...EAST,
  house: [-11, 14],
  barn: [9, -3.5],
  byre: [-9.5, -3.5],
  storehouse: [18.5, 10],
  forge: [-6.5, -13.5],
  kiln: [7.5, -16],
  wood: [16.5, 15.5],
  cart: [4, 7],
  booth: [7, 7],
  stones: [-3, 18],
};
const NORTH_EAST: Yard = {
  house: [7, 13.5],
  barn: [-8.5, -8],
  byre: [-15, 5],
  storehouse: [19.5, 0],
  forge: [-10, 18.5],
  kiln: [0.5, 23],
  wood: [17, 16.5],
  stack: [21, 7.5],
  heap: [-20.5, 9],
  curb: [10.5, 19],
  cart: [1, 2],
  booth: [2, 4],
  stones: [9.5, 18.5],
};
const mirrored = (y: Yard): Yard =>
  Object.fromEntries(Object.entries(y).map(([k, [px, py]]) => [k, [-px, py]])) as unknown as Yard;
// By side, in the order of w.nb: E, NE, NW, W, SW, SE.
const YARDS: readonly Yard[] = [
  EAST,
  NORTH_EAST,
  mirrored(NORTH_EAST),
  mirrored(EAST),
  mirrored(SOUTH_EAST),
  SOUTH_EAST,
];
// The ground each building covers from its foot: its width, and its depth back from the foot. A craft building's is not kept: few farms have one.
const GROUND: Partial<Record<Place, readonly [number, number]>> = {
  house: [20, 9],
  barn: [17, 8],
  byre: [13, 7],
  storehouse: [8, 6],
};

// @reads w.yard: per small hex priced and per spot asked for; set with the gate (sim/entrances)
// The side the yard of the house on tile t was laid by, east where it has none. It stays when the gate is turned: buildings do not move.
const sideOf = (w: Partial<Pick<World, 'yard'>>, t: number) => (w.yard && w.yard[t] >= 0 ? w.yard[t] : 0);
// Whether a yard is laid on tile t: a churchyard has a house's gate and no yard (sim/entrances noYard).
const hasYard = (w: Partial<Pick<World, 'yard'>>, t: number) => !!w.yard && w.yard[t] >= 0;
// Where `place` stands in the yard of the house on tile t, from the tile's middle.
const placeIn = (w: Partial<Pick<World, 'yard'>>, t: number, place: Place) => YARDS[sideOf(w, t)][place];
// The place whose ground the point (x, y), from its tile's middle, lies in, in a yard laid by `side`; null in the open yard.
function onGround(side: number, x: number, y: number): Place | null {
  for (const k in GROUND) {
    const place = k as Place,
      [px, py] = YARDS[side][place],
      [wide, deep] = GROUND[place]!;
    if (Math.abs(x - px) <= wide / 2 && y <= py && y >= py - deep) return place;
  }
  return null;
}

export type { Place, Yard };
export { YARDS, GROUND, placeIn, sideOf, hasYard, onGround };

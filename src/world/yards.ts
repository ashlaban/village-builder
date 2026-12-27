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

// ---- a second hex (Kim, 27 Dec 2026: "one open yard") ----
// A farm's great house stands on a hex of its own beside the yard, its court: the side between the two is open, and nothing else stands
// there. The farm's address stays its house's tile, so who stands in the court counts as at the farm (homeTile). w.court names the side
// open to the other half, on both tiles; w.yard on the court's own tile is COURT.open until the great house stands, then COURT.hall.
const COURT = { open: 6, hall: 7 } as const;
const HALL_FOOT: readonly [number, number] = [0, 8]; // the great house's foot in its court, and the ground it covers
const HALL_GROUND: readonly [number, number] = [34, 11];
type Laid = Partial<Pick<World, 'yard' | 'court' | 'nb'>>;
// @reads w.court: per step in or out of a yard and per place asked for; set as the court is laid (sim/entrances)
// The other half of the yard on tile t: a house's court, a court's house; -1 where it has one hex.
const otherHalf = (w: Laid, t: number) => (w.court && w.nb && w.court[t] >= 0 ? w.nb[t * 6 + w.court[t]] : -1);
// Whether tile t is a court, not a house's own tile.
const isCourt = (w: Laid, t: number) => !!w.yard && w.yard[t] >= COURT.open;
// The tile that stands for t: a court's is its farm's house, any other its own.
const homeTile = (w: Laid, t: number) => (t >= 0 && isCourt(w, t) ? otherHalf(w, t) : t);

// @reads w.yard: per small hex priced and per spot asked for; set with the gate (sim/entrances)
// The side the yard of the house on tile t was laid by, east where it has none. It stays when the gate is turned: buildings do not move.
const sideOf = (w: Partial<Pick<World, 'yard'>>, t: number) => (w.yard && w.yard[t] >= 0 ? w.yard[t] : 0);
// Whether a yard is laid on tile t: a churchyard has a house's gate and no yard (sim/entrances noYard).
const hasYard = (w: Partial<Pick<World, 'yard'>>, t: number) => !!w.yard && w.yard[t] >= 0;
// Where `place` stands in the yard of the house on tile t, from the tile's middle.
const placeIn = (w: Partial<Pick<World, 'yard'>>, t: number, place: Place) => YARDS[sideOf(w, t)][place];
// Where the farm on tile t lives, from that tile's middle: its great house's foot in the court once it stands (`raising`: or is being
// raised there), else its house's.
function dwellingIn(
  w: Laid & Partial<Pick<World, 'hx' | 'hy'>>,
  t: number,
  raising = false,
): readonly [number, number] {
  const c = otherHalf(w, t);
  if (c < 0 || !w.hx || !w.hy || !(raising || sideOf(w, c) === COURT.hall)) return placeIn(w, t, 'house');
  return [w.hx[c] - w.hx[t] + HALL_FOOT[0], w.hy[c] - w.hy[t] + HALL_FOOT[1]];
}
const covers = ([px, py]: readonly [number, number], [wide, deep]: readonly [number, number], x: number, y: number) =>
  Math.abs(x - px) <= wide / 2 && y <= py && y >= py - deep;
// The place whose ground the point (x, y), from its tile's middle, lies in, in a yard laid by `side`; null in the open yard.
function onGround(side: number, x: number, y: number): Place | null {
  if (side >= COURT.open) return side === COURT.hall && covers(HALL_FOOT, HALL_GROUND, x, y) ? 'house' : null;
  for (const k in GROUND) {
    const place = k as Place;
    if (covers(YARDS[side][place], GROUND[place]!, x, y)) return place;
  }
  return null;
}

export type { Place, Yard };
export {
  YARDS,
  GROUND,
  COURT,
  HALL_FOOT,
  placeIn,
  dwellingIn,
  sideOf,
  hasYard,
  onGround,
  otherHalf,
  isCourt,
  homeTile,
};

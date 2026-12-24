// The manor of the look mock (see manor.js): a seat of three tiles in a row on a headland, cliffs to the north, west and south (Kim, 20 Dec:
// "a manor on a patch with sharp cliffs on three sides"), the way in from the land in the east. Two tiles hold the court: the great house
// at the back, a long range down either side. The third is the farmyard. After Hultaby (c. 1280-1390; docs/future/big-man-estate/
// research.md, section 3): a rocky point on a lake, one great house on a stone cellar, a court between two timber ranges, a yard outside.
// Points are [col, row, dx, dy], dx and dy in map units from the tile's middle (a tile is 48.5 wide, rows 42 apart).
module.exports = ({ seed, at: [c, r], look }) => {
  const A = (dx, dy) => [c, r, dx, dy], // the court's west tile
    M = (dx, dy) => [c, r, dx + 24.25, dy], // from the middle of the court
    Y = (dx, dy) => [c + 2, r, dx, dy]; // the farmyard
  // what the ranges are built of follows the great house
  const range = { A: [{ roof: 'turf' }, { roof: 'thatch' }], B: [{ roof: 'shingle' }, { roof: 'thatch' }], C: [{ roof: 'tile', wall: 'daub' }, { roof: 'tile', wall: 'daub' }] }[look];
  return {
    seed,
    seat: [[c, r], [c + 1, r], [c + 2, r]],
    ground: [
      { pts: [M(-40, -4), M(-22, -9), M(22, -9), M(40, -6), Y(-20, -10), Y(16, -14), Y(24, -4), Y(23, 14), Y(8, 20), Y(-14, 17), M(42, 19), M(28, 22), M(-28, 22), M(-42, 18)], a: 0.75 },
    ],
    cobbles: [{ at: M(0, 9), rx: 21, ry: 11, seed: 4 }],
    streets: [{ pts: [M(20, 13), Y(-14, 11), Y(26, 9), [c + 3, r, 2, 6], [c + 3, r, 20, -4], [c + 4, r, 2, -12]], w: 4.5 }],
    stoneWalls: [],
    fences: [[Y(22, -22), Y(26, -14), Y(26, 0)], [Y(26, 13), Y(24, 20), Y(4, 26)]],
    gardens: [{ at: Y(-19, 15), w: 12, h: 7, seed: 4 }],
    things: [
      { k: 'hall' + look, at: M(0, -3) },
      { k: 'range', v: 0, o: { ...range[0], len: 104, use: 'dwell' }, at: M(-33, 19) },
      { k: 'range', v: 1, o: { ...range[1], len: 104, use: 'stable' }, at: M(33, 19) },
      { k: 'wellhouse', at: M(-14, 12) },
      { k: 'greatbarn', at: Y(3, -6) },
      { k: 'art', name: 'byre', at: Y(9, 18) },
      { k: 'art', name: 'harbre', at: Y(-11, 9) },
      { k: 'art', name: 'haystack', v: 3, at: Y(22, -1) },
      { k: 'manorgate', at: Y(26, 12) },
      { k: 'hops', at: M(3, 24), sc: 0.9 },
      ...[[-19, 21], [-13, 25], [17, 22]].map(([x, y], v) => ({ k: 'apple', v, at: M(x, y), sc: 0.9 })),
    ],
    people: [
      { at: M(1, 4), seed: 30 }, { at: M(6, 6), seed: 12 }, { at: M(10, 17), seed: 7 }, { at: Y(2, 4), seed: 21 }, { at: Y(7, 6), seed: 22 }, { at: [c + 3, r, -4, 3], seed: 5 },
    ],
    cows: [],
    smoke: [],
    shots: [
      { name: 'near', at: [c + 1, r], dx: 6, dy: -4, zoom: 5 },
      { name: 'farm', at: [c + 7, r + 2], dx: 0, dy: 0, zoom: 5 }, // an ordinary farm of the village, for the scale
      { name: 'far', at: [c + 4, r], dx: 0, dy: 10, zoom: 1.35 },
    ],
  };
};

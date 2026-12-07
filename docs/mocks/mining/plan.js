// The mining village, placed by hand on one generated island (seed 11, 48 by 34 tiles), on the hills south of the river, with a
// farming village to the east for contrast. Points are [col, row, dx, dy]: dx, dy world units from the tile's middle.
// After research.md (project files mining-village/): the mine in the rock (bergmalm, fire-set), the furnace on the stream below it
// (water for the bellows), roasting and slag beside the furnace, the charcoal woods clear-felled upstream, the ore and charcoal ways
// running down to the furnace, and the iron's way down the river to the coast and the town; small fields, large forest.
const H = (c, r, dx = 0, dy = 0) => [c, r, dx, dy];
module.exports = {
  seed: 11,
  cols: 48,
  rows: 34,
  summer: 18,
  villages: [
    { at: [24, 23], farms: 5, fields: 1 }, // the bergsmän: one small field a farm
    { at: [31, 21], farms: 6 }, // the farming village, for contrast
  ],
  tiles: {
    works: [[23, 21], [23, 20], [24, 20], [22, 20], [22, 21]],
    mine: [[25, 18], [26, 18], [25, 19], [24, 19]],
    charcoal: [[24, 14], [25, 14], [24, 15], [25, 15], [24, 16], [20, 19]],
    landing: [[20, 13]],
  },
  roads: [
    [[25, 14], [24, 15], [24, 16], [23, 17], [23, 18], [23, 19], [23, 20], [23, 21]], // the charcoal way from the woods
    [[22, 20], [21, 19], [21, 18], [21, 17], [21, 16], [20, 15], [20, 14], [20, 13]], // the iron's way down the river to the coast
    [[23, 21], [24, 22], [24, 23]], // home
  ],
  // the ore way, mine to furnace: a drawn track (the game's lanes hook round the pit's built-on tiles)
  streets: [{ pts: [H(25, 18, -14, 18), H(25, 19, -14, 0), H(24, 20, 4, -6), H(23, 21, 26, -10)], w: 7 }],
  stumps: [
    { at: [24, 14], n: 12, seed: 3 },
    { at: [24, 16], n: 10, seed: 5 },
    { at: [25, 15], n: 10, seed: 9 },
    { at: [25, 14], n: 10, seed: 7 },
    { at: [24, 15], n: 10, seed: 11 },
    { at: [20, 19], n: 8, seed: 13 },
  ],
  things: [
    // the mine
    { k: 'pit', at: H(25, 18, 0, 6), sc: 2.64 },
    { k: 'heap', v: 2, at: H(26, 18, -6, 8), sc: 2.60 },
    { k: 'heap', v: 2, at: H(26, 18, 12, -4), sc: 2.00 },
    { k: 'heap', v: 0, at: H(25, 19, -8, -6), sc: 2.00 },
    { k: 'heap', v: 0, at: H(24, 19, 12, -2), sc: 1.60 },
    { k: 'woodpile', at: H(25, 18, -20, -10), sc: 1.28 }, // fuel for the fire-setting
    // the furnace and its yard
    { k: 'hytta', at: H(23, 21, -2, 2), sc: 2.30 },
    { k: 'kolhus', at: H(23, 20, -16, 4), sc: 1.10 },
    { k: 'rost', at: H(23, 20, 14, 12), sc: 1.70 },
    { k: 'heap', v: 0, at: H(24, 20, 8, -2), sc: 2.00 },
    { k: 'heap', v: 1, at: H(22, 21, -4, -10), sc: 2.40 },
    { k: 'heap', v: 1, at: H(22, 20, 10, 10), sc: 2.00 },
    { k: 'smithy', at: H(24, 20, -10, 14), sc: 0.90 }, // the osmund hearth, where the pig is refined to osmunds
    { k: 'barrels', v: 4, at: H(24, 20, 14, 18) },
    // the charcoal woods: a stack burning, one being built, one opened; billets drying
    { k: 'kolmila', v: 0, at: H(24, 14, 0, 2), sc: 2.20 },
    { k: 'kolmila', v: 1, at: H(24, 16, -4, 6), sc: 2.00 },
    { k: 'kolmila', v: 2, at: H(25, 15, 6, 0), sc: 2.00 },
    { k: 'kolmila', v: 0, at: H(25, 14, -2, 4), sc: 2.00 },
    { k: 'kolmila', v: 0, at: H(20, 19, 0, 4), sc: 2.00 },
    { k: 'woodpile', at: H(24, 16, 14, -8), sc: 1.60 },
    { k: 'woodpile', at: H(24, 15, -6, 4), sc: 1.60 },
    { k: 'woodpile', at: H(20, 19, -16, -6), sc: 1.28 },
    // the landing at the river mouth, where the osmunds go on to the town
    { k: 'barrels', v: 5, at: H(20, 13, 4, 6) },
    { k: 'boat', v: 1, at: H(20, 13, -14, -12), flip: true },
  ],
  people: [
    ...[[25, 18, -4, 2], [25, 18, 14, 4], [26, 18, -2, 0], [25, 19, -2, -2]].map((at, k) => ({ at, seed: k + 1 })),
    ...[[23, 21, -26, -4], [23, 20, 8, 14], [24, 20, -2, 16], [22, 21, 6, -6]].map((at, k) => ({ at, seed: k + 11 })),
    ...[[24, 14, 14, 8], [24, 16, -14, 2], [25, 15, -6, 4]].map((at, k) => ({ at, seed: k + 21 })),
    { at: [20, 13, 10, 2], seed: 31 },
  ],
  smoke: [H(25, 18, -6, 4), H(24, 14, 0, -14), H(25, 14, -2, -12), H(20, 19, 0, -10), H(23, 21, -2, -44), H(23, 20, 14, 6)],
  label: { at: H(23, 22, -4, 14), text: 'Järnbo' },
  // what only the winter shot shows: the haul on sledges along the ways
  winterExtra: {
    things: [
      { k: 'sledge', v: 0, at: H(24, 19, -2, 6), flip: true, sc: 1.80 },
      { k: 'sledge', v: 1, at: H(23, 18, 0, 4), sc: 1.80 },
      { k: 'sledge', v: 2, at: H(21, 17, 0, 0), flip: true, sc: 1.80 },
    ],
    people: [{ at: [24, 19, -14, 6], seed: 41 }, { at: [23, 18, 14, 4], seed: 42 }, { at: [21, 17, -12, 0], seed: 43 }],
  },
  tagList: [
    { at: H(25, 18, 0, -22), text: 'mine (fire-set)' },
    { at: H(23, 21, -2, -56), text: 'furnace (hytta)' },
    { at: H(23, 20, -16, -18), text: 'charcoal shed' },
    { at: H(24, 20, -10, -8), text: 'osmund hearth' },
    { at: H(22, 21, -4, -26), text: 'slag' },
    { at: H(24, 14, 0, -30), text: 'charcoal stacks' },
    { at: H(20, 13, 4, -8), text: 'landing → town' },
    { at: H(31, 21, 0, -34), text: 'farming village' },
    { at: H(24, 23, 0, -30), text: 'bergsmän farms' },
  ],
  shots: [
    { name: 'overview', at: [25, 19], dx: 0, dy: -10, zoom: 1.0, zoomPhone: 0.55 },
    { name: 'works', at: [23, 20], dx: 20, dy: 0, zoom: 2.8, zoomPhone: 2.0 },
    { name: 'mine', at: [25, 18], dx: 0, dy: 10, zoom: 3.0, zoomPhone: 2.0 },
    { name: 'charcoal', at: [24, 15], dx: 0, dy: 10, zoom: 2.6, zoomPhone: 1.8 },
  ],
};

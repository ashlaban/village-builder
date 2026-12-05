// A fishing village placed by hand on the town mock's island (seed 11, 48 by 34 tiles), on the rocky south-east point of the largest
// island, with the outer skerries off it (thread "Prototype a fishing village economy", 5 December 2026): throwaway, not game code.
// Drawn by docs/mocks/town/town.js:  node docs/mocks/town/town.js --plan docs/mocks/fishing/plan.js --out <dir>
// Points are [col, row, dx, dy]: dx, dy world units from that tile's middle (a hex is 48.5 wide, rows 42 apart).
//
// After the research (project files fishing-village/research-fishing-1100-1500.md): a coastal village of farmer-fishers, not a town.
// Five small households, each a cottage, a boathouse and net shed at the shore (sjöbod), a boat and a share of a seine; one small field
// each and a common meadow for a cow or two (they still farm: fishing alone does not feed a household). The shore is the village's
// workplace: a landing (brygga), net racks, a fish rack for pike, salt herring barrels. Out on the skerry a seasonal camp (läge), used
// in the herring seasons (May-June, August-September), huts and racks only. Inland, an ordinary farming village (generated) that sends
// a few men to the camp in season and trades grain for salt fish.
const YARD = {
  byre: [-10, -3],
  lada: [6, -1],
  barn: [19, -6],
  harbre: [14, 7],
  stuga: [-4, 14],
  wood: [10, 15],
  stack: [-14.5, 10.5],
  curb: [1, 19],
};
const at = (c, r, slot, d = [0, 0]) => [c, r, YARD[slot][0] + d[0], YARD[slot][1] + d[1]];
const cottage = (c, r, k, slot = 'stuga', d = [0, 0]) => ({
  k: 'house',
  at: at(c, r, slot, d),
  v: k % 3,
  o: { roof: 'turf' },
  sc: 0.95,
});
// a fisher household's hex: cottage, boathouse at the water side, a net rack, a woodpile and a small kitchen plot (the stack's slot)
const fisher = (c, r, k, sea) => [
  cottage(c, r, k),
  { k: 'sjobod', at: at(c, r, 'byre', sea), v: k, sc: 1 },
  { k: 'netrack', at: at(c, r, 'barn', [-4, 4]), v: k },
  { k: 'art', name: 'lada', at: at(c, r, 'harbre', [-2, 2]), sc: 0.7 },
];
const HH = [
  [41, 26, [-6, -12]],
  [43, 26, [0, -12]],
  [42, 27, [8, -4]],
  [40, 27, [-6, -10]],
  [39, 28, [-4, 8]],
];
const things = [];
HH.forEach(([c, r, sea], k) => things.push(...fisher(c, r, k, sea)));
things.push(
  // the landing on the strand hex: a jetty, the fish rack (pike and cod split and dried), salt herring barrels, boats drawn up
  { k: 'rack', at: [42, 26, -6, 14] },
  { k: 'rack', at: [42, 26, 14, 18] },
  { k: 'barrels', at: [42, 26, 14, -2], v: 6 },
  { k: 'barrels', at: [41, 26, 16, 16], v: 3 },
  { k: 'boat', at: [42, 26, -4, -20], v: 0, sc: 0.9 },
  { k: 'boat', at: [42, 26, 16, -22], v: 2, sc: 0.9, flip: true },
  // boats out: two working a seine off the point, one coming home with its sail up, one at the gill nets
  { k: 'seine', at: [41, 25, 0, -10], sc: 2.4 },
  { k: 'boat', at: [41, 25, -62, -26], v: 0, sc: 1.1 },
  { k: 'boat', at: [41, 25, 62, -26], v: 2, sc: 1.1, flip: true },
  { k: 'boat', at: [44, 27, 0, 0], v: 1, sc: 0.9 },
  { k: 'boat', at: [38, 27, 0, 0], v: 3, sc: 0.9 },
  // the skerry's camp (läge): three huts of the fishers and the inland farmers who come for the season, a rack, boats
  { k: 'sjobod', at: [44, 23, -10, -4], v: 1, sc: 0.95 },
  { k: 'sjobod', at: [44, 23, 10, -8], v: 2, sc: 0.95 },
  { k: 'sjobod', at: [45, 23, -8, -6], v: 3, sc: 0.95 },
  { k: 'rack', at: [44, 23, 4, 14] },
  { k: 'netrack', at: [45, 23, 4, 12], v: 2 },
  { k: 'barrels', at: [44, 23, -14, 14], v: 4 },
  { k: 'boat', at: [44, 24, 0, 0], v: 0, sc: 0.9 },
  { k: 'boat', at: [45, 24, 6, -6], v: 2, sc: 0.9, flip: true },
  // the sea mark on the point, for boats coming home in the dark
  { k: 'bak', at: [44, 26, 10, -4] },
);
const people = [
  [42, 26, 2, 6],
  [42, 26, 8, 10],
  [42, 26, -12, 4],
  [41, 26, 10, 8],
  [43, 26, -4, 4],
  [42, 27, 0, -4],
  [44, 23, 0, 4],
  [44, 23, 8, 6],
  [45, 23, 0, 2],
  [40, 28, 0, 0],
].map((a, k) => ({ at: a, seed: k + 3 }));

module.exports = {
  seed: 11,
  cols: 48,
  rows: 34,
  days: 22, // into the summer: the herring season, nets out, racks full
  villages: [{ at: [30, 26], farms: 4 }],
  tiles: {
    town: [...HH.map((h) => [h[0], h[1]]), [42, 26], [44, 23], [45, 23]],
    outside: [
      [40, 28],
      [41, 28],
      [38, 28],
    ],
  },
  houses: HH.map((h) => [h[0], h[1]]),
  greens: [[42, 26]],
  roads: [
    [
      [42, 26, 40],
      [41, 26, 30],
      [42, 27, 30],
      [41, 27, 30],
      [40, 27, 30],
      [39, 28, 20],
      [38, 28, 20],
      [37, 28, 20],
      [36, 28, 15],
      [35, 28, 15],
      [34, 28, 15],
      [33, 27, 15],
      [32, 27, 15],
      [31, 27, 15],
    ],
  ],
  quarters: { hexes: HH.map((h) => ({ at: [h[0], h[1]] })), edges: false },
  fields: [
    { at: [40, 28], look: 'ripe', rot: 0.2 },
    { at: [41, 28], look: 'ripe', rot: -0.3 },
  ],
  fences: [
    [
      [40, 28, -24, -14],
      [40, 28, -24, 14],
      [40, 28, 0, 28],
      [41, 28, 0, 28],
      [41, 28, 24, 14],
      [41, 28, 24, -14],
      [41, 28, 0, -28],
      [40, 28, 0, -28],
      [40, 28, -24, -14],
    ],
  ],
  meadows: [{ at: [38, 28] }, { at: [39, 29], look: 'mown' }],
  ground: [],
  cobbles: [],
  streets: [],
  gardens: HH.map(([c, r], k) => ({ at: at(c, r, 'stack', [-4, -2]), w: 9, h: 6, seed: k + 1 })),
  bridges: [],
  stoneWalls: [],
  quays: [{ a: [42, 26, -2, -28], b: [42, 26, 6, -46] }],
  palisade: [],
  things,
  crosses: [],
  people,
  cows: [{ at: [38, 28, 0, 0], n: 3, seed: 3 }],
  smoke: [
    [41, 26, -6, 0],
    [43, 26, -4, 2],
    [44, 23, -10, -16],
  ],
  label: { at: [43, 27, 40, 34], text: 'Skötvik' },
  labelsMore: [{ at: [44, 23, 12, -32], text: 'Utskäret, the herring camp' }],
  shots: [
    { name: 'fish-village', at: [41, 26], dx: 10, dy: 10, zoom: 2.6, zoomPhone: 1.3 },
    { name: 'fish-camp', at: [44, 23], dx: 0, dy: 0, zoom: 2.6, zoomPhone: 1.6 },
    { name: 'fish-surroundings', at: [37, 26], dx: 0, dy: 0, zoom: 1.0, zoomPhone: 0.7 },
  ],
};

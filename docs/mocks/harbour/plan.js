// The natural harbour, placed by hand on the town mock's island (seed 11, 48 by 34 tiles): the sheltered cove on the north-west
// lobe of the largest island, closed by land on three sides and open to the south-west, with a village of four farms above it.
// Points are [col, row, dx, dy]: dx, dy world units from that tile's middle (a hex is 48.5 wide, rows 42 apart).
//
// After the research (docs/mocks/harbour/research.md): a harbour is a lee and holding ground, not a built thing. A skuta from the
// neighbouring island lies at anchor in the cove, about 14 m, one mast, its sail brailed up; its tender is drawn up on the shingle
// of the point below the village, where the dealing is: salt in sacks, osmund iron in barrels, bundles of skins, against the
// village's butter, dried fish and hides. What marks the place as a harbour: a sea mark (båk) on the entrance point, a stone
// labyrinth and the poor-box post (hamnstock) by the landing, the village's net sheds on the east shore.
const L = (dx, dy) => [33, 24, dx, dy]; // the landing point, east shore of tile 33,24
module.exports = {
  seed: 11,
  cols: 48,
  rows: 34,
  summer: 48 * 24 + 15 * 24 + 10, // year 2, summer day 3 (the midsummer call)
  villages: [{ at: [31, 23], farms: 5 }],
  tiles: { landing: [[33, 24], [32, 23]] },
  roads: [[[31, 23], [32, 24], [33, 24]], [[31, 23], [32, 23]]],
  ground: [
    // the trodden shingle of the landing
    { pts: [L(-22, 2), L(-8, -10), L(14, -8), L(24, 6), L(16, 18), L(-14, 18)], a: 0.55 },
  ],
  things: [
    // the ship at anchor in the cove, and its tender drawn up
    { k: 'skuta', at: [34, 24, 22, 6], ay: 0.9, sc: 1.3 },
    { k: 'boat', at: L(26, 4), v: 0, flip: true },
    // the beach market: goods laid out on the shingle
    { k: 'sacks', at: L(-12, 8) },
    { k: 'barrels', at: L(10, 6), v: 3 },
    { k: 'skins', at: L(-2, -2) },
    { k: 'barrels', at: L(18, -6), v: 2 }, // the village's butter kegs
    { k: 'stock', at: L(-20, -8) },
    { k: 'labyrinth', at: [33, 25, -4, 0] },
    // the sea mark on the entrance point
    { k: 'bak', at: [35, 23, 6, 4], sc: 0.9 },
    // the village's own shore: net sheds, nets, a boat
    { k: 'sjobod', at: [32, 23, 16, -6], v: 0, sc: 1.05 },
    { k: 'sjobod', at: [32, 23, 18, 12], v: 2, sc: 1.05 },
    { k: 'nets', at: [32, 23, -4, -2] },
    { k: 'rack', at: [32, 22, 6, 8] },
    { k: 'boat', at: [33, 23, -12, 0], v: 1 },
    { k: 'boat', at: [33, 23, 2, 14], v: 2 },
  ],
  crosses: [L(-26, 0)],
  people: [
    // the skipper and two of his crew at the goods, and the village's people come down to deal
    ...[[-8, 2], [2, 6], [8, -2], [-16, 12], [12, 12], [-4, 12], [20, 2], [16, -14], [-2, -12], [4, 24]].map(([x, y], k) => ({ at: L(x, y), seed: k + 3 })),
    // on the path down from the village, carrying
    ...[[32, 24, -6, -4], [32, 24, 4, 2], [31, 23, 14, 6]].map((a, k) => ({ at: a, seed: k + 30 })),
  ],
  smoke: [L(-20, 14)],
  label: { at: [34, 25, 10, 20], text: 'Saltviken' },
  shots: [
    { name: 'island', whole: true },
    { name: 'harbour', at: [33, 24], dx: 20, dy: -6, zoom: 3.2, zoomPhone: 2.0 },
    
    { name: 'surroundings', at: [33, 23], dx: 0, dy: 0, zoom: 1.4, zoomPhone: 0.9 },
  ],
};

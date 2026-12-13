// The second island: populous, small map, seed 3, at year 20 of a run of today's game (main f58bb7c). The model puts the mine at
// Gunnarsmark (rock ore at 146-147,18-19, a stream below at 144,23, the beach at 142,21) and the harbour at Bergsta (100,73), a day's sail
// round the north cape. Points are [col, row, dx, dy] as plan.js.
const H = (c, r, dx = 0, dy = 0) => [c, r, dx, dy];
const SEA = [[141, 22], [137, 14], [133, 6], [126, 4], [118, 4], [110, 4], [102, 4], [96, 8], [92, 16], [91, 24], [95, 31], [98, 39],
  [94, 47], [94, 55], [98, 63], [101, 69]];
module.exports = {
  summer: 18,
  tiles: {
    mine: [[146, 18], [147, 18], [146, 19]],
    works: [[145, 23], [145, 22], [146, 23]],
    charcoal: [[146, 25], [148, 25], [147, 24], [149, 26]],
    landing: [[142, 21]],
    harbour: [[100, 70], [101, 71], [102, 71], [103, 71], [103, 70], [104, 70]],
  },
  cleared: [[146, 25], [148, 25], [147, 24], [149, 26], [147, 26], [148, 24]],
  roads: [
    [[146, 19], [146, 20], [146, 21], [145, 22], [145, 23]],
    [[147, 24], [146, 24], [145, 23]],
    [[145, 23], [144, 22], [143, 22], [142, 21]],
    [[100, 73], [101, 72], [101, 71], [102, 71]],
  ],
  stumps: [{ at: [146, 25], n: 10, seed: 3 }, { at: [148, 25], n: 10, seed: 5 }, { at: [147, 24], n: 8, seed: 9 }, { at: [149, 26], n: 8, seed: 7 }],
  things: [
    { k: 'pit', at: H(146, 18, 8, 6), sc: 2.4 },
    { k: 'heap', v: 2, at: H(147, 18, 6, 8), sc: 2.0 },
    { k: 'heap', v: 0, at: H(146, 19, 8, 2), sc: 1.6 },
    { k: 'hytta', at: H(145, 23, 4, -2), sc: 2.2 },
    { k: 'kolhus', at: H(145, 22, 6, 4), sc: 1.1 },
    { k: 'rost', at: H(146, 23, 0, -4), sc: 1.5 },
    { k: 'heap', v: 1, at: H(146, 23, 14, 8), sc: 2.0 },
    { k: 'kolmila', v: 0, at: H(146, 25, 0, 2), sc: 2.0 },
    { k: 'kolmila', v: 1, at: H(148, 25, -4, 4), sc: 2.0 },
    { k: 'kolmila', v: 2, at: H(147, 24, 4, 0), sc: 1.9 },
    { k: 'woodpile', at: H(149, 26, 0, 0), sc: 1.4 },
    { k: 'sjobod', at: H(142, 21, 2, 0), sc: 1.0 },
    { k: 'barrels', v: 2, at: H(142, 21, 14, 8) },
    { k: 'boat', v: 0, at: H(141, 22, 4, 2), sc: 1.0 },
    { k: 'skuta', v: 0, at: H(101, 69, 0, 4), sc: 1.7, ay: 0.9 },
    { k: 'sjobod', at: H(100, 70, 4, 2), sc: 1.3 },
    { k: 'booth', v: 0, at: H(102, 71, 0, 4), sc: 1.3 },
    { k: 'booth', v: 1, at: H(103, 71, -2, 6), sc: 1.3 },
    { k: 'barrels', v: 4, at: H(101, 71, 6, 8), sc: 1.3 },
    { k: 'sacks', at: H(101, 71, -8, 10), sc: 1.3 },
    { k: 'skins', at: H(102, 71, 12, -4), sc: 1.3 },
    { k: 'netrack', v: 0, at: H(103, 70, 0, 4), sc: 1.3 },
    { k: 'rack', at: H(104, 70, 0, 4), sc: 1.3 },
    { k: 'boat', v: 1, at: H(102, 70, 0, -10), sc: 1.3 },
    { k: 'boat', v: 0, at: H(104, 69, 4, 4), sc: 1.3, flip: true },
  ],
  people: [{ at: H(146, 19, 0, 10), seed: 2 }, { at: H(145, 23, 16, 10), seed: 3 }, { at: H(101, 71, 0, 14), seed: 5 }, { at: H(102, 71, 6, 14), seed: 7 }],
  smoke: [H(145, 23, 6, -26), H(146, 25, 0, -10), H(148, 25, 0, -8)],
  routes: [{ pts: SEA, w: 2.5 }],
  big: [
    { at: H(145, 17, 0, -30), text: 'mine: Gunnarsmark', size: 90 },
    { at: H(100, 75, 0, 40), text: 'harbour: Bergsta', size: 90 },
  ],
  labelsMore: [
    { at: H(146, 17, 0, -8), text: 'the mine', size: 11 },
    { at: H(145, 23, 6, 24), text: 'furnace', size: 10 },
    { at: H(102, 69, 0, -14), text: 'Bergsta harbour', size: 13 },
  ],
  shots: [
    { name: 's3-overview', at: [120, 40], zoom: 0.26, zoomPhone: 0.11, big: true },
    { name: 's3-mine', at: [145, 21], zoom: 2.2, zoomPhone: 1.3 },
    { name: 's3-harbour', at: [101, 71], zoom: 3.0, zoomPhone: 1.6 },
  ],
};

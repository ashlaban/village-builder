// A big man's estate, placed by hand on one generated island (see estate.js): seed 11, 48 by 34 tiles, on the river of the largest
// island, in high summer. Points are [col, row, dx, dy]: dx, dy world units from that tile's middle (a hex is 48.5 wide, rows 42 apart).
//
// After the research note (research-estate-1100-1500.md): the seat (huvudgård) is a farm grown large, 1,000-2,000 m2 of yard and
// 8-25 timber buildings against an ordinary farm's 3-4 houses, here over two hexes; a stone house (stenhus) beside the timber hall, as the
// rich farmer-traders of Gotland built them; its own fields (the demesne, two farms' land) worked by a servant, the torp's days, the
// landbor's harvest days and hired hands; a water mill on the river that the big man built, with a road to it; the landbo farms as
// ordinary farms of a generated village (they look like any farm: the difference is who holds the title); three torp in the outland,
// each a cottage and a patch; a free peasant village beside it for the contrast. Nothing here is defended: there is no violence in the
// game (Kim, 27 Nov).
const S = (dx, dy) => [23, 21, dx, dy]; // the seat's first hex: the hall, the stone house, the storehouses
const B = (dx, dy) => [23, 22, dx, dy]; // its second hex: the barns, the byres, the stable, the servants' house
module.exports = {
  seed: 11,
  cols: 48,
  rows: 34,
  hour: 1548, // year 2, summer day 4, noon (sim clock): the harvest of the demesne under way
  villages: [
    { at: [31, 20], farms: 4 }, // the free village (contrast): four freeholders
    { at: [27, 23], farms: 4 }, // the landbo village: four farms whose land is the big man's
  ],
  tiles: {
    seat: [[23, 21], [23, 22]],
    torp: [[20, 19], [19, 21], [26, 15]],
    mill: [[22, 20]],
  },
  houses: [[23, 21], [23, 22]],
  streets: [
    { pts: [[22, 20, 10, 6], [22, 21, 14, -6], S(-8, -20)], w: 6 }, // the mill road, which the builder had to make (research, section 7)
    { pts: [B(30, 10), [24, 22, 0, 6], [25, 22, 0, 4], [26, 22, 0, 0], [27, 23, -14, -10]], w: 7 }, // to the landbo village, fording the river
    { pts: [S(26, -18), [24, 21, 10, -14], [25, 21, 0, -14], [26, 21, 0, -10], [27, 21, 0, -6], [28, 20, 0, 0]], w: 7 }, // to the free village
    { pts: [S(-30, -20), [22, 19, 0, 0], [21, 19, 0, 4], [20, 19, 8, 6]], w: 5 }, // to the first torp
  ],
  roads: [
    [[22, 20], [23, 21]], // the mill road, which the builder had to make (research, section 7)
    [[23, 21], [24, 21], [25, 22], [26, 22], [27, 23]], // to the landbo village
    [[24, 22], [25, 21], [26, 21], [27, 21], [28, 20], [29, 20], [30, 20], [31, 20]], // to the free village
    [[23, 21], [22, 19], [21, 19], [20, 19]], // to the first torp
  ],
  fields: [
    // the demesne: two farms' land, in harvest
    { at: [21, 21], look: 'ripe', rot: 0.3 },
    { at: [21, 22], look: 'ripe', rot: -0.2 },
    { at: [22, 22], look: 'stubble', rot: 0.5 },
    { at: [21, 23], look: 'stubble', rot: 0.1 },
    { at: [22, 23], look: 'ripe', rot: -0.4 },
    { at: [23, 23], look: 'ripe', rot: 0.2 },
    { at: [21, 20], look: 'ripe', rot: 0.6 },
    // the torp's patches
    { at: [19, 22], look: 'ripe', rot: 0.1 },
  ],
  meadows: [{ at: [23, 20] }, { at: [24, 20], look: 'mown' }, { at: [22, 21], look: 'mown' }, { at: [24, 21] }],
  ground: [
    // the seat's trodden yard over its two hexes
    { pts: [S(-28, -24), S(28, -24), S(30, 10), B(26, 26), B(-28, 26), B(-30, -8)], a: 0.55 },
    // the torp's clearings
    { pts: [[20, 19, -18, -14], [20, 19, 18, -14], [20, 19, 18, 14], [20, 19, -18, 14]], a: 0.45 },
    { pts: [[19, 21, -18, -14], [19, 21, 18, -14], [19, 21, 18, 14], [19, 21, -18, 14]], a: 0.45 },
    { pts: [[26, 15, -18, -14], [26, 15, 18, -14], [26, 15, 18, 14], [26, 15, -18, 14]], a: 0.45 },
  ],
  gardens: [
    { at: S(-22, 18), w: 13, h: 9, seed: 4 },
    { at: [20, 19, 10, 6], w: 11, h: 8, seed: 5 },
    { at: [19, 21, 10, 6], w: 11, h: 8, seed: 6 },
    { at: [26, 15, 10, 6], w: 11, h: 8, seed: 7 },
  ],
  fences: [
    // the seat's yard fence (gärdsgård), two hexes in one
    [S(-32, -28), S(32, -28), S(34, 12), B(30, 30), B(-32, 30), B(-34, -10), S(-32, -28)],
  ],
  things: [
    // the seat, first hex: the stone house (stenhus) and the timber hall (sal) with its loft, the cooking house, two storehouses, a well
    { k: 'house', at: S(-12, -8), v: 0, o: { wall: 'daub', roof: 'tile', loft: true }, sc: 1.15 }, // limestone, limed white
    { k: 'house', at: S(14, -12), v: 1, o: { roof: 'shingle', loft: true }, sc: 1.35 },
    { k: 'house', at: S(-18, 8), v: 0, o: { roof: 'turf' }, sc: 1.0 },
    { k: 'art', name: 'harbre', at: S(10, 8), sc: 1.0 },
    { k: 'art', name: 'harbre', at: S(22, 4), sc: 1.0 },
    { k: 'art', name: 'curb', at: S(0, 12), sc: 0.8 },
    { k: 'sacks', at: S(2, 20) }, // the rent day: the landbor's grain and butter carried in
    { k: 'barrels', at: S(14, 20), v: 3 },
    // second hex: two barns, two byres, the stable, the servants' house, a haystack, a cart
    { k: 'art', name: 'lada', at: B(-16, -8), sc: 1.05 },
    { k: 'art', name: 'lada', at: B(4, -12), sc: 1.05 },
    { k: 'art', name: 'byre', at: B(18, 0), sc: 1.0 },
    { k: 'art', name: 'byre', at: B(-20, 10), sc: 1.0 },
    { k: 'house', at: B(2, 12), v: 2, o: { roof: 'turf' }, sc: 1.0 },
    { k: 'art', name: 'haystack', at: B(20, 18), sc: 1.0 },
    { k: 'art', name: 'cart', at: B(-6, 22), sc: 0.9 },
    // the mill the big man built, on the river below the hills
    { k: 'watermill', at: [22, 20, 6, -2], sc: 1.35 },
    // the torp: a cottage each, a woodpile
    { k: 'house', at: [20, 19, -6, -2], v: 0, o: { roof: 'turf' }, sc: 0.85 },
    { k: 'house', at: [19, 21, -6, -2], v: 1, o: { roof: 'turf' }, sc: 0.85 },
    { k: 'house', at: [26, 15, -6, -2], v: 2, o: { roof: 'turf' }, sc: 0.85 },
    { k: 'art', name: 'wood', at: [20, 19, 10, -10], sc: 0.8 },
    { k: 'art', name: 'wood', at: [26, 15, 10, -10], sc: 0.8 },
    // stooks on the cut demesne fields
    ...[[22, 22, -10, -6], [22, 22, 8, 4], [22, 22, -4, 12], [21, 23, -8, -4], [21, 23, 10, 6], [21, 23, 0, 14]].map((at) => ({ k: 'art', name: 'stook', at, sc: 0.9 })),
  ],
  people: [
    // reapers on the demesne: the servant, the torp's days, the landbor's harvest days, hired hands
    ...[[21, 21, -12, 4], [21, 21, -2, 8], [21, 21, 8, 4], [22, 23, -10, -2], [22, 23, 2, 2], [22, 23, 12, -2], [23, 23, -6, 4]].map((at, k) => ({ at, seed: k + 3 })),
    // landbor carrying the rent in, and the big man at his door
    { at: [24, 22, -6, 2], seed: 21 },
    { at: [24, 22, 6, 6], seed: 22 },
    { at: S(4, 2), seed: 30 },
    // at the mill
    { at: [22, 20, 0, 10], seed: 40 },
    { at: [22, 20, -8, 14], seed: 41 },
  ],
  cows: [{ at: [24, 20, 0, 0], n: 6, seed: 3 }, { at: [24, 21, -4, 4], n: 3, seed: 8 }],
  smoke: [S(-18, -2), [20, 19, -6, -18]],
  label: { at: S(0, -64), text: 'Säby' },
  shots: [
    { name: 'island', whole: true },
    { name: 'seat', at: [23, 21], dx: 10, dy: 10, zoom: 3.2, zoomPhone: 2.4 },
    { name: 'surroundings', at: [25, 20], dx: 0, dy: 0, zoom: 1.05, zoomPhone: 0.75 },
  ],
};

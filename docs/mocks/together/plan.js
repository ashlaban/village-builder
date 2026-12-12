// The future ideas together on the real island of populous, medium map, seed 1, at year 20 of a run of today's game (main f58bb7c).
// Placed by hand where the abstract model (model.py) puts each system on this island: the mine at Hallinge (rock ore in the hills at
// 241-242,80-82, the stream below at 246-252,84), the furnace on the stream, charcoal woods north-east of it, the parish church by
// Hallinge's green, the iron's way to the beach at 253,90 and by boat to the harbour at Signeböle (180,144), where the skipper's skuta
// lies, with booths, a merchant's house, fishers' racks and boats. Points are [col, row, dx, dy]: dx, dy world units off the tile.
const H = (c, r, dx = 0, dy = 0) => [c, r, dx, dy];
// the sea way from Hallinge's landing to Signeböle (a water path found on the map: /tmp searoute over the extract's water)
const SEA = [[254, 91], [254, 93], [251, 95], [247, 101], [241, 105], [236, 108], [229, 106], [221, 106], [214, 104], [206, 104], [198, 104], [190, 104],
  [186, 112], [182, 120], [178, 128], [175, 136], [177, 143]];
module.exports = {
  summer: 18,
  tiles: {
    mine: [[241, 81], [242, 81], [241, 82], [240, 82]],
    works: [[248, 84], [249, 84], [250, 84], [248, 83]],
    charcoal: [[248, 80], [250, 80], [249, 79], [251, 81], [249, 81]],
    church: [[250, 91], [251, 91], [250, 92]],
    landing: [[253, 90], [252, 89]],
    seal: [[180, 178]],
    harbour: [[179, 143], [181, 142], [181, 143], [182, 142], [181, 145], [182, 145], [182, 146], [179, 141], [180, 145]],
  },
  cleared: [[248, 80], [250, 80], [249, 79], [251, 81], [249, 81], [248, 81], [250, 81]],
  roads: [
    [[241, 82], [242, 83], [243, 83], [244, 83], [245, 83], [246, 83], [247, 83], [248, 84]], // the ore way, mine to furnace
    [[249, 80], [249, 81], [248, 82], [248, 83], [249, 84]], // the charcoal way
    [[250, 84], [249, 85], [250, 86], [251, 87], [252, 88], [252, 89], [253, 90]], // the iron's way to the beach
    [[245, 89], [246, 90], [247, 90], [248, 91], [249, 91], [250, 91]], // to church
    [[180, 144], [181, 143], [181, 142], [182, 142]], [[180, 144], [181, 145], [182, 145]], [[180, 144], [179, 143]],
  ],
  stumps: [
    { at: [248, 80], n: 12, seed: 3 }, { at: [250, 80], n: 10, seed: 5 }, { at: [249, 79], n: 10, seed: 9 },
    { at: [251, 81], n: 10, seed: 7 }, { at: [249, 81], n: 8, seed: 11 }, { at: [248, 81], n: 8, seed: 13 },
  ],
  graves: [{ at: [250, 91, 2, 22], n: 14, rx: 16, ry: 6, seed: 4 }],
  streets: [{ pts: [H(241, 81, 6, 14), H(241, 82, 14, 8), H(242, 83, -6, 0)], w: 7 }],
  quays: [{ a: H(178, 143, 0, -3), b: H(179, 143, -10, 5) }],
  things: [
    // the mine in the rock: pit, waste heaps, wood for fire-setting
    { k: 'pit', at: H(241, 81, 0, 4), sc: 2.4 },
    { k: 'heap', v: 2, at: H(242, 81, -2, 6), sc: 2.2 },
    { k: 'heap', v: 0, at: H(241, 82, 6, 2), sc: 1.8 },
    { k: 'heap', v: 2, at: H(240, 82, 4, -4), sc: 1.6 },
    { k: 'woodpile', at: H(242, 81, 14, -10), sc: 1.2 },
    // the furnace on the stream, roasting, charcoal shed, slag
    { k: 'hytta', at: H(249, 84, 0, 0), sc: 2.2 },
    { k: 'kolhus', at: H(248, 83, -2, 6), sc: 1.1 },
    { k: 'rost', at: H(250, 84, 0, -6), sc: 1.6 },
    { k: 'heap', v: 1, at: H(250, 84, 14, 8), sc: 2.2 },
    { k: 'heap', v: 0, at: H(248, 84, -10, 8), sc: 1.6 },
    { k: 'smithy', at: H(250, 83, 6, 0), sc: 0.9 },
    { k: 'barrels', v: 3, at: H(249, 83, 4, 8) },
    // the charcoal woods
    { k: 'kolmila', v: 0, at: H(248, 80, 0, 2), sc: 2.1 },
    { k: 'kolmila', v: 1, at: H(250, 80, -4, 6), sc: 2.0 },
    { k: 'kolmila', v: 2, at: H(249, 79, 6, 0), sc: 2.0 },
    { k: 'kolmila', v: 0, at: H(251, 81, -2, 4), sc: 2.0 },
    { k: 'woodpile', at: H(249, 81, 10, -6), sc: 1.5 },
    { k: 'sledge', v: 0, at: H(248, 82, 6, 4), sc: 1.4 },
    // the landing: a boathouse and the iron waiting for the skuta's call or a farmer's boat
    { k: 'sjobod', at: H(253, 90, 2, 0), sc: 1.0 },
    { k: 'barrels', v: 2, at: H(252, 89, 10, 6) },
    { k: 'boat', v: 0, at: H(254, 91, 0, 4), sc: 1.0 },
    // the parish church by Hallinge's green
    { k: 'woodchurch', at: H(250, 91, 0, 6), sc: 1.25 },
    { k: 'belfry', at: H(251, 91, 6, 4), sc: 1.0 },
    { k: 'lychgate', at: H(249, 91, 12, 10), sc: 1.0 },
    // the harbour at Signeböle: skuta, quay goods, booths, a merchant's house, fishers' racks and boats
    { k: 'skuta', v: 0, at: H(177, 143, 6, 6), sc: 1.69, ay: 0.9 },
    { k: 'boat', v: 1, at: H(178, 145, -4, 6), sc: 1.30 },
    { k: 'boat', v: 0, at: H(177, 146, 6, 0), sc: 1.30, flip: true },
    { k: 'boat', v: 1, at: H(178, 141, 0, 8), sc: 1.30 },
    { k: 'sjobod', at: H(179, 143, 4, 2), sc: 1.30 },
    { k: 'sjobod', at: H(179, 145, 4, 4), sc: 1.30, flip: true },
    { k: 'barrels', v: 4, at: H(180, 143, -8, 10), sc: 1.3 },
    { k: 'sacks', at: H(180, 143, 8, 12), sc: 1.3 },
    { k: 'skins', at: H(180, 144, -10, -6), sc: 1.3 },
    { k: 'stock', at: H(181, 143, 10, 14), sc: 1.3 },
    { k: 'booth', v: 0, at: H(181, 143, -6, 2), sc: 1.30 },
    { k: 'booth', v: 1, at: H(181, 142, 4, 4), sc: 1.30 },
    { k: 'merchant', v: 0, at: H(182, 142, 4, 6), sc: 1.30 },
    { k: 'house', v: 0, at: H(181, 145, 0, 6), sc: 1.30 },
    { k: 'house', v: 1, at: H(182, 145, 4, 4), sc: 1.30 },
    { k: 'house', v: 2, at: H(182, 146, 0, 6), sc: 1.30 },
    { k: 'rack', at: H(180, 145, -4, 8), sc: 1.30 },
    { k: 'netrack', v: 0, at: H(179, 141, 4, 4), sc: 1.30 },
    { k: 'nets', at: H(180, 145, 12, -4), sc: 1.3 },
    { k: 'bak', at: H(179, 141, -8, -6), sc: 1.30 },
    { k: 'boat', v: 0, at: H(179, 146, -6, 4), sc: 1.3 },
    { k: 'boat', v: 1, at: H(179, 142, -8, 6), sc: 1.3, flip: true },
    { k: 'rack', at: H(180, 146, 4, 6), sc: 1.3 },
    { k: 'netrack', v: 1, at: H(180, 142, -12, 2), sc: 1.3 },
    { k: 'labyrinth', at: H(181, 146, -4, 8), sc: 1.30 },
    // the seal hunt (Kim, 12 Dec) at Larsmark on the outer shore: the hunters' hut by the landing, the try-pot, skins drying, oil
    // casks for the skipper, boats; seals hauled out on the skerries to the south-east
    { k: 'sjobod', at: H(180, 178, -12, -4), sc: 2.64 },
    { k: 'trypot', at: H(180, 178, 28, 12), sc: 3.12 },
    { k: 'skinframe', at: H(181, 177, 12, 20), sc: 2.88 },
    { k: 'skinframe', at: H(181, 177, 40, 12), sc: 2.64 },
    { k: 'barrels', v: 3, at: H(180, 178, 8, 28), sc: 2.88 },
    { k: 'boat', v: 0, at: H(180, 179, -4, 8), sc: 2.88 },
    { k: 'boat', v: 1, at: H(181, 179, 8, 4), sc: 2.88, flip: true },
    { k: 'seal', v: 0, at: H(185, 180, -16, -4), sc: 2.40 }, { k: 'seal', v: 1, at: H(185, 180, 12, 4), sc: 2.16, flip: true },
    { k: 'seal', v: 0, at: H(185, 180, -4, 16), sc: 2.40 }, { k: 'seal', v: 1, at: H(185, 180, 20, -12), sc: 2.04 },
    { k: 'seal', v: 0, at: H(182, 183, -12, 0), sc: 2.40, flip: true }, { k: 'seal', v: 1, at: H(182, 183, 12, 8), sc: 2.16 },
    { k: 'seal', v: 0, at: H(183, 183, -8, -4), sc: 2.40 }, { k: 'seal', v: 1, at: H(183, 183, 16, 12), sc: 2.16, flip: true },
    { k: 'seal', v: 0, at: H(183, 183, 0, 20), sc: 2.28 },
  ],
  people: [
    { at: H(242, 82, 0, 4), seed: 2 }, { at: H(248, 83, 14, 14), seed: 3 }, { at: H(249, 80, 6, 10), seed: 5 },
    { at: H(180, 143, 0, 14), seed: 7 }, { at: H(181, 143, 4, 16), seed: 9 }, { at: H(179, 144, 8, 0), seed: 11 },
    { at: H(250, 91, 14, 16), seed: 13 },
    { at: H(180, 178, 22, 2), seed: 15 }, { at: H(181, 177, 12, 18), seed: 17 }, { at: H(180, 179, 8, 0), seed: 19 },
  ],
  smoke: [H(249, 84, 2, -26), H(248, 80, 0, -10), H(251, 81, 0, -8), H(182, 142, 4, -12), H(181, 145, 0, -10), H(180, 178, 14, -8)],
  routes: [{ pts: SEA, w: 3 }],
  big: [
    { at: H(246, 84, 0, -40), text: 'mine, furnace, church: Hallinge', size: 130 },
    { at: H(180, 140, 0, -40), text: 'harbour: Signeböle', size: 130 },
    { at: H(214, 101), text: 'iron, skins by boat → · ← salt, cloth, tools', size: 100 },
    { at: H(184, 180, 0, 30), text: 'seal hunt: Larsmark', size: 110 },
  ],
  labelsMore: [
    { at: H(241, 80, 0, -10), text: 'the mine', size: 11 },
    { at: H(249, 84, -4, 22), text: 'furnace', size: 10 },
    { at: H(250, 78, 0, -6), text: 'charcoal woods', size: 10 },
    { at: H(250, 91, 0, 36), text: 'parish church', size: 10 },
    { at: H(181, 140, 0, -12), text: 'Signeböle harbour', size: 14 },
    { at: H(180, 178, -34, -56), text: 'seal camp', size: 11 },
    { at: H(184, 181, 0, 22), text: 'seals on the skerries', size: 10 },
  ],
  shots: [
    { name: 'overview', at: [221, 112], zoom: 0.2, zoomPhone: 0.1, big: true },
    { name: 'mine', at: [246, 84], zoom: 2.4, zoomPhone: 1.2, atPhone: [243, 82] },
    { name: 'church', at: [248, 90], zoom: 2.8, zoomPhone: 1.6 },
    { name: 'harbour', at: [180, 143], zoom: 3.0, zoomPhone: 1.5 },
    { name: 'charcoal', at: [249, 80], zoom: 3.4, zoomPhone: 1.9 },
    { name: 'landing', at: [252, 90], zoom: 3.2, zoomPhone: 1.8 },
    { name: 'seal', at: [182, 180], zoom: 3.0, zoomPhone: 1.6, atPhone: [182, 180] },
  ],
};

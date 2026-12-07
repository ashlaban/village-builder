// The church mock's plan (thread "Analyse the seasonal church gathering", 5 Dec 2026): a parish of five villages on seed 11, the island
// the town mock used, with no town. Drawn by the town mock's driver with this folder's art:
//   node docs/mocks/town/town.js --plan docs/mocks/church/plan.js --art docs/mocks/church/art.js --out docs/mocks/church/img
// Throwaway: nothing here is game code, and nothing in it is decided.
//
// What it shows, after the research (project files church-gathering/research.md): the parish's first church, of timber, raised by a
// rich farmer beside his own farm (design.md, Large works: Kim, 27 Nov), on the shore where boats land; no tower, a free-standing bell
// frame; a churchyard with wooden crosses behind a roundpole fence and a roofed gate; outside the gate the church hill (kyrkbacken),
// where the gathering stands before and after the service; on the shore the church boats' houses; ways worn from four villages on
// foot and one across the bay by boat. A summer rite day at noon (summer day 6), so that the people stand on the hill.
const C = [23, 12]; // the church's tile
const Z = (dx, dy) => [C[0], C[1], dx, dy];
// A run of hex tiles from a to b (odd rows shifted right, as the map lays them), for a way worn between them.
function hexLine(a, b) {
  const cube = ([c, r]) => {
      const x = c - (r - (r & 1)) / 2;
      return [x, r, -x - r];
    },
    off = ([x, z]) => [x + (z - (z & 1)) / 2, z];
  const A = cube(a),
    B = cube(b),
    n = Math.max(...A.map((v, k) => Math.abs(v - B[k]))),
    out = [];
  for (let k = 0; k <= n; k++) {
    const t = n ? k / n : 0,
      f = A.map((v, j) => v + (B[j] - v) * t + 1e-6 * (j + 1));
    let [x, y, z] = f.map(Math.round);
    const d = f.map((v, j) => Math.abs(v - [x, y, z][j]));
    if (d[0] > d[1] && d[0] > d[2]) x = -y - z;
    else if (d[1] > d[2]) y = -x - z;
    else z = -x - y;
    out.push(off([x, y]));
  }
  return out;
}
const people = [];
// the gathering on the church hill and in the churchyard: small groups, the colours of the villages' cloth
for (let k = 0; k < 46; k++) {
  const a = (k * 2.39996) % (2 * Math.PI),
    rad = 6 + 3.2 * Math.sqrt(k);
  people.push({ at: Z(-6 + Math.cos(a) * rad * 1.5, 34 + Math.sin(a) * rad * 0.7), seed: 100 + k });
}
for (let k = 0; k < 12; k++) people.push({ at: Z(-30 + (k % 6) * 10, 4 + Math.floor(k / 6) * 7), seed: 300 + k });
module.exports = {
  seed: 11,
  cols: 48,
  rows: 34,
  t: (12 + 6) * 24 + 12, // summer day 6, noon: the summer rite
  villages: [
    // the generator drops a village where no first farm fits: the island's middle is too rough, so the parish is two villages on
    // foot, one across the bay by boat, and the rich farmer's own farm beside the church, placed by hand below
    { at: [16, 15], farms: 4 },
    { at: [29, 15], farms: 4 },
    { at: [12, 10], farms: 2 }, // laid at 12,8 (Strand): comes by boat
  ],
  tiles: { church: [C, [22, 12], [23, 11], [24, 11], [22, 11], [24, 13], [25, 13]] },
  roads: [
    hexLine([22, 13], [16, 15]),
    hexLine([24, 13], [29, 15]),
    [
      [22, 13],
      [23, 13],
      [24, 13],
    ],
  ],
  ground: [
    // the church hill, trodden bare in front of the gate
    { pts: [Z(-44, 22), Z(-10, 18), Z(34, 24), Z(40, 44), Z(4, 58), Z(-40, 50)], a: 0.55 },
    // the churchyard
    { pts: [Z(-58, -30), Z(56, -30), Z(62, 10), Z(-58, 14)], a: 0.25 },
  ],
  // the churchyard's roundpole fence (gärdesgård), open at the gate
  fences: [[Z(-6, 14), Z(-58, 14), Z(-62, -12), Z(-58, -32), Z(56, -32), Z(64, -10), Z(60, 12), Z(8, 14)]],
  things: [
    { k: 'woodchurch', at: Z(6, -2), sc: 1.25 },
    { k: 'belfry', at: Z(-44, 2), sc: 0.9 },
    { k: 'lychgate', at: Z(1, 17), sc: 0.9 },
    { k: 'boathouse', at: [23, 11, -6, -8], sc: 0.9 },
    { k: 'boathouse', at: [23, 11, 22, -4], sc: 0.9 },
    { k: 'boathouse', at: [22, 11, 4, -6], sc: 0.9 },
    // the rich farmer's farm (storgården) east of the church, by hand in the town mock's log houses: dwelling, loft house, byre, barn
    { k: 'house', at: [24, 13, -14, -10], v: 0, o: { roof: 'turf', w: 64, courses: 6 }, sc: 1.1 },
    { k: 'house', at: [24, 13, 22, -6], v: 1, o: { roof: 'shingle', loft: true }, sc: 1.0 },
    { k: 'house', at: [24, 13, -18, 18], v: 2, o: { roof: 'turf', smoke: false, w: 70 }, sc: 1.0 },
    { k: 'house', at: [24, 13, 20, 20], v: 1, o: { roof: 'thatch', smoke: false }, sc: 1.0 },
    { k: 'boat', at: [23, 10, -10, 14], v: 0, sc: 0.8 },
    { k: 'boat', at: [22, 10, 14, 10], v: 1, sc: 0.8 },
    { k: 'boat', at: [20, 10, 10, 10], v: 0, sc: 0.8 },
  ],
  graves: [
    { at: Z(-28, -18), n: 10, rx: 16, ry: 6, seed: 7 },
    { at: Z(38, -16), n: 8, rx: 12, ry: 7, seed: 9 },
  ],
  people,
  boatRoutes: [
    [
      [13, 8, -10, 6],
      [15, 9],
      [18, 10],
      [20, 10],
      [22, 10, 6, 10],
    ],
  ],
  notes: [
    { at: Z(-2, 66), text: 'kyrkbacken' },
    { at: Z(-44, -46), text: 'klockstapel' },
    { at: [17, 9, 0, 8], text: 'kyrkbåt' },
    { at: [24, 13, 0, 36], text: 'storgården' },
  ],
  shots: [
    { name: 'parish', at: [21, 12], dx: 0, dy: 0, zoom: 0.95, zoomPhone: 0.5 },
    { name: 'church', at: C, dx: 20, dy: 14, zoom: 3.4, zoomPhone: 2.4 },
  ],
};

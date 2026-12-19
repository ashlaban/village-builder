// @suite fast
// Natural landmarks (design.md section 17, Natural landmarks; Kim 19 Dec 2026): the generator lays a few to an archipelago (gen/landmarks
// PLACING), each named and kept apart; the tile is never a field; a giant oak's bonuses (world/landmarks BONUS) reach its ring for
// gathering and two rings for a talk; the editor's setLandmark refuses water.
const VB = require('../src/load.js'),
  { island } = require('./lib/probe.js'),
  L = VB['world/landmarks'],
  P = VB['gen/landmarks'].PLACING;
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('LANDMARKS FAIL:', m);
  }
};
const w = island(7),
  all = L.landmarks(w);
let land = 0;
for (let i = 0; i < w.N; i++) if (!w.water[i]) land++;
for (const k of [L.LANDMARK.OAK, L.LANDMARK.BOULDER]) {
  const n = all.filter((i) => w.landmark[i] === k).length,
    want = Math.max(P.least, Math.min(P.most, Math.round(land / P.per)));
  check(n >= 1 && n <= want, `${L.LANDMARKS[k].key}: ${n} laid, want 1 to ${want}`);
}
for (const i of all) {
  check(!w.water[i], `landmark on water at ${i}`);
  check(L.nameOf(w, i) !== '', `landmark at ${i} has no name`);
  check(!VB['sim/crops'].farmable(w, i), `landmark tile ${i} is farmable`);
}
check(new Set(all.map((i) => L.nameOf(w, i))).size === all.length, 'two landmarks share a name');
// the oak's reach
const oak = all.find((i) => w.landmark[i] === L.LANDMARK.OAK);
check(oak !== undefined, 'seed 7 has an oak');
if (oak !== undefined) {
  const ring1 = w.nb.slice(oak * 6, oak * 6 + 6).filter((n) => n >= 0),
    ring2 = new Set();
  for (const n of ring1) for (let d = 0; d < 6; d++) ring2.add(w.nb[n * 6 + d]);
  for (const n of [oak, ...ring1]) ring2.delete(n);
  ring2.delete(-1);
  const r2 = [...ring2].filter((n) => !ring1.includes(n) && n !== oak);
  check(
    L.forageBonus(w, oak) === L.BONUS.forage && ring1.every((n) => L.forageBonus(w, n) === L.BONUS.forage),
    'forage on the ring',
  );
  check(
    r2.every((n) => L.forageBonus(w, n) === 1 || L.near(w, n, L.LANDMARK.OAK, 1)),
    'forage beyond the ring',
  );
  check(
    r2.every((n) => L.talkBonus(w, n) === L.BONUS.talk),
    'talk two rings out',
  );
}
// the editor's tool
const sea = w.water.findIndex((x) => x);
check(!L.setLandmark(w, sea, L.LANDMARK.OAK), 'an oak on the sea');
if (failed) {
  console.error(`${failed} landmark checks failed`);
  process.exit(1);
}
console.log(`landmarks ok: ${all.map((i) => `${L.nameOf(w, i)} (${L.LANDMARKS[w.landmark[i]].key})`).join(', ')}`);

// @suite fast
// Natural landmarks (design.md section 17, Natural landmarks; Kim 19 Dec 2026): the generator lays a few to an archipelago (gen/landmarks
// PLACING), each named and kept apart; the tile is never a field; a giant oak's bonuses (world/landmarks BONUS) reach its ring for
// gathering and two rings for a talk; a cairn by an erratic boulder stands for good, and a farm in reach carves its memorial on it; the
// editor's setLandmark refuses water.
const VB = require('../src/load.js'),
  { island, scenario } = require('./lib/probe.js'),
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
const cold = w.water.findIndex((x, i) => !x && !w.landmark[i]),
  gdd = w.gdd[cold];
w.gdd[cold] = VB['gen/biomes'].COVER.oakGdd - 1;
check(!L.setLandmark(w, cold, L.LANDMARK.OAK), 'an oak north of the oak line');
check(L.setLandmark(w, cold, L.LANDMARK.BOULDER), 'a boulder north of the oak line');
w.gdd[cold] = gdd;
// an erratic boulder: a cairn beside it stands for good
const boulder = all.find((i) => w.landmark[i] === L.LANDMARK.BOULDER);
check(
  L.lastingCairn(w, boulder) && w.nb.slice(boulder * 6, boulder * 6 + 6).every((n) => n < 0 || L.lastingCairn(w, n)),
  'cairns by the boulder last',
);
check(!L.lastingCairn(w, oak), 'a cairn by the oak lasts');
// a rune stone carved on a boulder in reach of a farm: no load taken, one to a boulder, BONUS.stone times a granite stone's standing
{
  const st = scenario('populous', 7),
    M = VB['sim/memorial'],
    f = st.farmsteads.find((x) => x.household !== null),
    hh = st.households[f.household],
    at = w.nb.slice(f.house * 6, f.house * 6 + 6).find((n) => n >= 0 && !st.w.water[n] && !L.kindAt(st.w, n));
  L.setLandmark(st.w, at, L.LANDMARK.BOULDER);
  check(M.boulderOf(st, f) === at, 'the farm finds the boulder by its house');
  const heir = hh.holder,
    dead = st.pawns.find((p) => p && p.id !== heir).id,
    stone = JSON.stringify(hh.stone);
  st.pawns[heir].inherited = { t: st.t, farm: f.id, dead };
  check(M.raise(st, hh, null, at), 'the rune stone is carved');
  const m = M.memorialsOf(f).at(-1);
  check(m && m.boulder === at && m.kind === 'granite', 'carved on the boulder, as granite');
  check(JSON.stringify(hh.stone) === stone, 'no load of stone taken');
  check(M.boulderOf(st, f) === -1, 'one carving to a boulder');
  const plain = { ...m, boulder: undefined };
  check(Math.abs(M.stoneTerm(st, m) - L.BONUS.stone * M.stoneTerm(st, plain)) < 1e-12, 'the rune stone stands higher');
}
if (failed) {
  console.error(`${failed} landmark checks failed`);
  process.exit(1);
}
console.log(`landmarks ok: ${all.map((i) => `${L.nameOf(w, i)} (${L.LANDMARKS[w.landmark[i]].key})`).join(', ')}`);

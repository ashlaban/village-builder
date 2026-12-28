// @suite soak
// Verify late-game states: the small pair, made here if missing (the extended runner makes it first), and the medium ones where made.
const assert = require('assert'),
  F = require('./lib/fixtures.js'),
  { checkState } = require('./lib/invariants.js');
const VB = require('../src/load.js'),
  Sim = VB.sim,
  { compareRankings } = require('./lib/heir-rankings.js');
const SMALL = ['small-y5', 'small-y40'];
assert(F.ensure(SMALL), 'the small fixtures could not be made');
let loaded = 0;
for (const name of Object.keys(F.FIXTURES)) {
  if (F.status(name).status === 'missing') continue;
  const fixture = F.loadFixture(name, { make: false });
  // the invariants of each game week of the run that made it (tools/fixtures.js WATCHED), when that run watched them
  const inv = fixture.stamp.invariants;
  assert(!inv, `${name}: its run broke the invariants on day ${inv && inv.day}: ${inv && inv.bad.join('; ')}`);
  // Check the optimized multi-source occupancy against independent per-mark radius searches on late worlds.
  const st = fixture.st,
    { bfs } = VB['sim/hex'],
    { SETTLE } = VB['sim/rules'];
  const expected = { taken: new Set(st.used), near: new Set() },
    marks = VB['sim/fieldplans'].builtTiles(st);
  for (let t = 0; t < st.w.N; t++) if (st.owner[t] !== 0 || st.claims.has(t)) expected.taken.add(t);
  for (const f of st.farmsteads) {
    for (const fd of f.fields) marks.add(fd.tile);
    if (f.household !== null)
      for (const p of VB['sim/projects'].projectsOf(st, 'household', f.household)) {
        const { place } = p.steps[p.open];
        if (place !== undefined) marks.add(place); // a step of no place marks none (a trail's)
      }
  }
  const X = VB['sim/expansion'];
  for (const v of st.villages)
    for (const p of [...v.plots, ...X.livePlots(st, v)]) for (const tr of X.tilesOf(p)) marks.add(tr.tile);
  for (const v of st.villages) for (const t of v.wood || []) expected.near.add(t); // no house or field in a village's wood (VB-786)
  for (const t of marks) {
    expected.taken.add(t);
    for (const [j] of bfs(st.w, t, SETTLE.apart - 1, () => true).dist) expected.near.add(j);
  }
  assert.deepStrictEqual(VB['sim/settle'].landInUse(st), expected, `${name}: occupancy changed`);
  // VB-224: on a late state, every ranking that asks only its candidates' line farms matches the full list.
  const ranks = compareRankings(VB, st);
  assert.deepStrictEqual(ranks.bad, [], `${name}: ${ranks.bad.slice(0, 4).join('; ')}`);
  assert(ranks.claimed > 0, `${name}: no ranking depended on another farm's claim`);
  // VB-286: the walking hours between villages agree with the route search on every pair of greens
  const reach = require('./lib/reach.js')(VB, st, name);
  Sim.advance(st, Sim.DAY);
  const bad = checkState(fixture.st);
  assert.deepStrictEqual(bad, [], `${name}: ${bad.slice(0, 8).join('; ')}`);
  console.log(
    `${name}: loaded (key ${fixture.stamp.key}); ${ranks.checked} rankings by line match the full list (a claim mattered in` +
      ` ${ranks.claimed}); advanced one day; invariants pass; ${reach.routed} of ${reach.pairs} pairs of greens by land agree with the route search`,
  );
  loaded++;
}
const total = Object.keys(F.FIXTURES).length;
console.log(`fixtures: ${loaded}/${total} saves checked; ${total - loaded} not made (node tools/fixtures.js make)`);

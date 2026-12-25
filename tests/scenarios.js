// @suite integration
// VB-2093: Founders seeds two villages of 4 to 6 households each (design.md, Starting scenarios; Kim, 28 Nov), a couple on each farm,
// no two households kin; the first village farms in three courses, the second barley and peas; each village has its herd and bull. On a
// small map (seed 7) and a medium one (seed 42), generated anew.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const { generate, island } = require('./lib/probe.js'),
  { checkState } = require('./lib/invariants.js');
const { kinDegree } = VB['sim/records'],
  { FOUNDERS } = VB['sim/people'];
const lo = FOUNDERS.farmsMin,
  hi = FOUNDERS.farmsMin + FOUNDERS.farmsSpan - 1;
assert.deepStrictEqual([lo, hi], [4, 6], 'the founders village size: 4 to 6 households (Kim, 28 Nov)');
for (const [map, seed, size] of [
  ['small', 7, { cols: 180, rows: 130, cover: null }],
  ['medium', 42, { cols: 280, rows: 200, cover: null }],
]) {
  const tag = `${map} seed ${seed}`,
    st = Sim.seed(generate(seed, size), seed, 'founders');
  assert.deepStrictEqual(checkState(st), [], `invariants, ${tag}`);
  assert.strictEqual(st.villages.length, 2, `two villages, ${tag}`);
  for (const v of st.villages) {
    const hhs = st.households.filter((h) => st.farmsteads[h.farmstead].village === v.id);
    assert(
      hhs.length >= lo && hhs.length <= hi,
      `${tag}: village ${v.name} has ${hhs.length} households, not ${lo} to ${hi}`,
    );
    for (const h of hhs) {
      const adults = h.members.map((id) => st.pawns[id]).filter((p) => !p.servant);
      assert.strictEqual(adults.length, 2, `${tag}: a couple on farm ${h.farmstead}`);
      assert.strictEqual(
        VB['sim/records'].spouseOf(st, adults[0].id),
        adults[1].id,
        `${tag}: the couple on farm ${h.farmstead} is married`,
      );
    }
    assert(
      hhs.some((h) => st.herds.some((g) => g.household === h.id && g.species === 'cattle')),
      `${tag}: village ${v.name} keeps cattle`,
    );
  }
  assert.deepStrictEqual(
    st.villages.map((v) => v.rotation),
    ['three', 'peas'],
    `${tag}: the two villages differ in their crops`,
  );
  for (const a of st.households)
    for (const b of st.households)
      if (a.id < b.id)
        for (const x of a.members)
          for (const y of b.members)
            assert.strictEqual(
              kinDegree(st, x, y),
              Infinity,
              `${tag}: households ${a.id} and ${b.id} are kin (${x}, ${y})`,
            );
  console.log(
    `  ok   ${tag}: ${st.villages.map((v) => v.farmsteads.length).join(' and ')} households, ${st.pawns.length} founders`,
  );
}
// a cramped island: no layout tried gives both villages 4 farms, and the best is kept, each house with its gate
{
  const st = Sim.seed(island(1), 1, 'founders');
  const farms = st.villages.map((v) => v.farmsteads.length);
  assert(Math.min(...farms) < lo, `the island is cramped (${farms})`);
  assert.deepStrictEqual(
    st.farmsteads.filter((f) => st.w.gate[f.house] < 0).map((f) => f.id),
    [],
    'founders houses with no gate on a cramped island',
  );
}
console.log('scenarios: ok');

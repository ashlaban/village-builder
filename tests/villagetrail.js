// @suite integration
// A village's trail to its kin (VB-1494; design.md, Moving to new land, Settling in steps): at its review a village whose people have kin
// in a village beyond a day there and back (more than SETTLE.hours by the villages' table), with wood with no path between, has its
// alderman blaze a trail there (verb blaze with `village`, sim/trails), worked as the village's work by its households; one with no kin
// there blazes none. On a tiny world (tests/lib/tiny.js): two villages in meadows, a belt of broadleaf 11 tiles wide between them.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const { checkState } = require('./lib/invariants.js');
const { trailSteps, trailsEach } = VB['sim/trails'],
  { hoursBetween } = VB['sim/villagehours'],
  { DAY, SEASON_DAYS, SETTLE } = VB['sim/rules'];
const W = 11,
  COLS = 44 + W,
  ROWS = 15;
const rows = Array.from({ length: ROWS }, (_, r) =>
  Array.from({ length: COLS }, (_, c) =>
    r === 0 || r === ROWS - 1 || c === 0 || c === COLS - 1 ? '~' : c >= 22 && c < 22 + W ? 'F' : '.',
  ).join(''),
);
function run(kin) {
  const st = tinyState(
    tinyWorld(rows),
    [
      { at: [10, 7], farms: 2 },
      { at: [30 + W, 7], farms: 2 },
    ],
    { seed: 3 },
  );
  st.naturalDeaths = false;
  const [a, b] = st.villages;
  // each village's alderman: its first household's holder (sim/membership setAlderman), who acts for it at its review
  for (const v of st.villages) {
    const hh = st.households[st.farmsteads[v.farmsteads[0]].household];
    VB['sim/membership'].setAlderman(st, v, hh.holder, hh.farm);
  }
  assert.ok(
    hoursBetween(st, a.id, b.id) > SETTLE.hours,
    `the villages lie beyond a day there and back (${hoursBetween(st, a.id, b.id)})`,
  );
  if (kin) {
    // a member of b's first household is the child of an adult of a's (kin as sim/exchange kinHouseholds reads it: the parent's field)
    const ha = st.households[st.farmsteads[a.farmsteads[0]].household],
      hb = st.households[st.farmsteads[b.farmsteads[0]].household],
      parent = [...ha.members].sort((x, y) => st.pawns[y].age - st.pawns[x].age)[0],
      child = [...hb.members].sort((x, y) => st.pawns[x].age - st.pawns[y].age)[0];
    assert.ok(parent !== undefined && child !== undefined, 'a parent and a child to tie');
    st.pawns[child].father = parent; // lint-allow: owner a constructed kinship across the wood
    st.idx = null; // lint-allow: owner the index of kin built afresh for the scene
  }
  const begun = [],
    workers = new Set();
  let done = -1;
  for (let d = 0; d < 3 * SEASON_DAYS && done < 0; d++)
    for (let h = 0; h < DAY; h++) {
      Sim.advance(st, 1);
      trailsEach(st, (plan) => {
        if (plan.village !== undefined && !begun.includes(plan.village)) {
          begun.push(plan.village);
        }
      });
      if (done < 0 && begun.length && st.record.some((e) => e.kind === 'trail')) done = d;
      for (const j of st.jobs.values())
        if (j.kind === 'blaze') {
          assert.deepStrictEqual(j.owner.type, 'village', "a village's trail is the village's work");
          for (const p of j.claims) workers.add(st.pawns[p].household);
        }
    }
  assert.deepStrictEqual(checkState(st), [], 'invariants');
  return { st, a, b, begun, workers, done, left: trailSteps(st, a.center, b.center) };
}
{
  const { begun, workers, left, st, done } = run(true);
  assert.ok(begun.length === 1, `one village blazes a trail to its kin (${begun})`);
  // 11 tiles of 3 hours, the far ones a long walk out and home each day, beside the households' own work: blazed within two seasons
  // (day 12 before the task values of #703, day 18 after)
  assert.ok(done >= 0 && done <= 2 * SEASON_DAYS, `joined by a trail within two seasons (day ${done})`);
  assert.ok(left && left.length === 0, `no wood left unblazed on the way (${left && left.length})`);
  assert.ok(workers.size >= 1, 'worked by its households');
  assert.ok(
    st.record.some((e) => e.kind === 'trail'),
    'the trail told',
  );
}
{
  const { begun, left } = run(false); // two seasons
  assert.deepStrictEqual(begun, [], 'no kin there: no trail');
  assert.ok(left.length > 0, 'the wood stands unblazed');
}
console.log('villagetrail: ok');

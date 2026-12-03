// @suite fast
// The head adopts what its rules propose (pawn controller step 3; Kim, 3 Dec: no work outside a plan): an automatic head writes a task
// of the household's plan for the planting, harvest, hay, felling and firewood its rules post, open to every member, by the default
// author; the work is the same as before (plansIn and the feeder do not count them yet); a task leaves when its goal is gone or its
// rule no longer proposes it at the review; a head that plans by hand keeps none.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const Steps = VB['sim/steps'];
const { DAY } = VB['sim/rules'];
const { tinyWorld } = require('./lib/tiny.js'),
  { checkState } = require('./lib/invariants.js');
const rows = Array.from({ length: 12 }, (_, i) => (i < 2 ? 'FFFFFFFFFFFFFFFF' : '................'));
const st = Sim.seed(tinyWorld(rows), 7, 'founders');
st.naturalDeaths = false;
const CARRIED = ['plant', 'harvest', 'hay', 'fell', 'firewood'];
const seen = new Set();
let most = 0;
for (let d = 0; d < 120; d++) {
  Sim.advance(st, DAY);
  for (const hh of st.households) {
    if (hh.dissolved) continue;
    const hp = Steps.householdTasks(st, hh.id);
    if (!hp) continue;
    most = Math.max(most, hp.tasks.length);
    hp.steps.forEach((s, i) => {
      assert.ok(Steps.isProposed(s), 'every household task of an automatic head is adopted');
      assert.deepStrictEqual(s.who, [], 'open to every member');
      assert.ok(CARRIED.includes(hp.tasks[i].kind), `a carried goal kind: ${hp.tasks[i].kind}`);
      seen.add(hp.tasks[i].kind);
    });
    // they mean nothing yet to what the members' plans carry
    assert.strictEqual(Steps.householdTasks(st, hh.id, false), null);
    assert.ok(!Steps.plansIn(st, hh.id).length, 'plansIn leaves the adopted tasks out');
  }
}
assert.deepStrictEqual(checkState(st), [], 'invariants');
assert.ok(seen.has('plant') && seen.has('fell'), `adopted kinds seen: ${[...seen]}`);
assert.ok(most > 0 && most < 30, `a few tasks a household at most (${most})`);

// a field job posted for a household is carried by one of its plan's steps (the wood kinds draw their site after posting, sim/wood)
const held = [...st.jobs.values()].filter(
  (j) => j.owner && j.owner.type === 'household' && ['plow', 'sow', 'reap'].includes(j.kind),
);
for (const j of held) {
  const s = Steps.taskStep(st, j.owner.id, j.key, j.kind, j.site, () => true);
  assert.ok(s, `the job ${j.key} has its step`);
}

// a head turned to planning by hand keeps none of them
const hh = st.households.find((h) => !h.dissolved && Steps.householdTasks(st, h.id));
assert.ok(hh, 'a household with adopted tasks');
Sim.inhabit(st, hh.holder);
Sim.setAuto(st, hh.holder, false);
assert.strictEqual(Steps.householdTasks(st, hh.id), null, 'dropped as the head plans by hand');
Sim.advance(st, 3 * DAY);
assert.strictEqual(Steps.householdTasks(st, hh.id), null, 'and none adopted after');
assert.deepStrictEqual(checkState(st), [], 'invariants, by hand');
console.log(
  `adopted ok: the automatic head's tasks are its rules' proposals (${[...seen].join(', ')}; at most ${most}); none by hand`,
);

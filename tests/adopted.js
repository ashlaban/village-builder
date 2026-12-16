// @suite fast
// The head adopts what its rules propose (pawn controller step 3; Kim, 3 Dec: no work outside a plan): an automatic head writes a task
// of the household's plan for every job its rules post (the goal kinds at their tile, every other kind by its job's key: AI step B1,
// Kim 10 Dec), open to every member, by the default author; the work is the same as before (plansIn and the feeder do not count them yet); a task leaves when its goal is gone
// (its job done, its window closed), not when its rule no longer proposes it (Kim, 16 Dec: a steady plan); a daily chore its plan holds as
// a recurring task is that task's work, no task of its own each day (Kim, 16 Dec); a head that plans by hand keeps them as its own.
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
const CARRIED = ['plant', 'harvest', 'hay', 'wood', 'firewood'];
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
      const t = hp.tasks[i];
      if (t.key !== undefined) {
        const j = st.jobs.get(t.key);
        if (j) assert.strictEqual(t.site, j.site, "at its job's drawn tile");
      } else assert.ok(CARRIED.includes(t.kind), `a carried goal kind: ${t.kind}`);
      seen.add(hp.tasks[i].kind);
    });
    // every job of the household is carried by a step of its plan, while it stands (in hand too): a recurring chore's by its recurring task
    const plan = st.plans.households.get(hh.id);
    for (const j of st.jobsBy.get(`household:${hh.id}`) || [])
      if (hh.holder !== null)
        assert.ok(
          Steps.recursKind(plan, j.kind) || Steps.taskStep(st, hh.id, j.key, j.kind, j.site, () => true),
          `the job ${j.key} has its step`,
        );
    for (const t of hp.tasks)
      assert.ok(!Steps.recursKind(plan, t.kind), `no daily task of the recurring chore ${t.kind}`);
    // they mean nothing yet to what the members' plans carry
    assert.strictEqual(Steps.householdTasks(st, hh.id, false), null);
    assert.ok(!Steps.plansIn(st, hh.id).length, 'plansIn leaves the adopted tasks out');
  }
}
// a village's tasks likewise: each job its rules post is carried by a task of its plan, adopted by the job's key
for (const v of st.villages)
  for (const j of st.jobsBy.get(`village:${v.id}`) || [])
    assert.ok(
      st.plans.villages.get(v.id).ahead.some((s) => s.what.goal && s.what.goal.key === j.key && Steps.isProposed(s)),
      `the village's job ${j.key} has its step`,
    );
assert.deepStrictEqual(checkState(st), [], 'invariants');
assert.ok(seen.has('plant') && seen.has('wood'), `adopted kinds seen: ${[...seen]}`);
assert.ok(most > 0 && most < 30, `a few tasks a household at most (${most})`);

// an unplayed head that plans a task its rules proposed takes it over: one task there, its own
{
  const h = st.households.find(
    (x) => !x.dissolved && (Steps.householdTasks(st, x.id)?.tasks || []).some((t) => t.key === undefined),
  );
  assert.ok(h, 'a household with an adopted task at a tile');
  {
    const hp = Steps.householdTasks(st, h.id),
      t = hp.tasks.find((x) => x.key === undefined);
    assert.strictEqual(
      Sim.plan(st, h.holder, 'add', { [t.kind]: t.site }),
      true,
      `the head plans the ${t.kind} its rule proposed`,
    );
    const after = Steps.householdTasks(st, h.id),
      at = after.tasks.map((x, i) => [x, after.steps[i]]).filter(([x]) => x.kind === t.kind && x.site === t.site);
    assert.strictEqual(at.length, 1, 'one task at the tile');
    assert.ok(!Steps.isProposed(at[0][1]), "the head's own now");
  }
}
// a head turned to planning by hand keeps them as its own (Kim, 3 Dec)
const proposed = (id) => (Steps.householdTasks(st, id)?.steps || []).filter((s) => Steps.isProposed(s)).length;
const hh = st.households.find((h) => !h.dissolved && proposed(h.id));
assert.ok(hh, 'a household with adopted tasks');
const before = Steps.householdTasks(st, hh.id).tasks.length;
Sim.inhabit(st, hh.holder);
Sim.setAuto(st, hh.holder, false);
assert.strictEqual(proposed(hh.id), 0, 'none adopted once the head plans by hand');
assert.strictEqual(Steps.householdTasks(st, hh.id).tasks.length, before, "kept, as the head's own");
assert.ok(
  Steps.householdTasks(st, hh.id).steps.every((s) => s.author === 'pawn'),
  'written by the head',
);
Sim.advance(st, 3 * DAY);
assert.strictEqual(proposed(hh.id), 0, 'and none adopted after');
assert.deepStrictEqual(checkState(st), [], 'invariants, by hand');
console.log(
  `adopted ok: the automatic head's tasks are its rules' proposals (${[...seen].join(', ')}; at most ${most}); kept by hand`,
);

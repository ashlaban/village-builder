// @suite fast
// The head adopts what its rules propose (pawn controller step 3; Kim, 3 Dec: no work outside a plan): an automatic head writes a task
// of the household's plan for every job its rules post (the goal kinds at their tile, every other kind by its job's key: AI step B1,
// Kim 10 Dec), open to every member, by the default author; the work is the same as before (plansIn and the feeder do not count them yet); a task leaves when its goal is gone or its
// rule no longer proposes it at the review; a head that plans by hand keeps them as its own. Beside them, its warmth: the fellings,
// cuttings and peat diggings it plans itself from the needs graph (sim/ways, Kim 17 Dec 2026), its own tasks, which the work counts.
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
const WARMTH = ['wood', 'firewood', 'digging']; // the kinds the head plans by the needs graph (sim/ways)
const HEADS = [...WARMTH, 'errand']; // and a journey that waits for its goer's day of rest to end (sim/journeyplan, sim/resting)
const planned = new Set();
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
      if (!Steps.isProposed(s)) {
        assert.ok(
          hp.tasks[i].kind === 'errand' ||
            (((s.why && s.why.custom === 'ways') || s.tookBack) && WARMTH.includes(hp.tasks[i].kind)),
          `every household task of an automatic head is adopted, or its warmth planned (or taken back) by the head, or a journey (${hp.tasks[i].kind})`,
        );
        planned.add(hp.tasks[i].kind);
        return;
      }
      assert.deepStrictEqual(s.who, [], 'open to every member');
      const t = hp.tasks[i];
      if (t.key !== undefined) {
        const j = st.jobs.get(t.key);
        if (j) assert.strictEqual(t.site, j.site, "at its job's drawn tile");
      } else assert.ok(CARRIED.includes(t.kind), `a carried goal kind: ${t.kind}`);
      seen.add(hp.tasks[i].kind);
    });
    // every job of the household is carried by a step of its plan, while it stands (in hand too)
    // (but a felling whose tile was felled bare: its task left the plan, its job is swept at the hour's review)
    for (const j of st.jobsBy.get(`household:${hh.id}`) || [])
      if (hh.holder !== null && !(j.kind === 'wood' && j.chosen && !j.claims.length && !(st.w.trees[j.site] >= 1)))
        assert.ok(
          Steps.taskStep(st, hh.id, j.key, j.kind, j.site, () => true),
          `the job ${j.key} has its step`,
        );
    // the adopted mean nothing yet to what the members' plans carry; the head's own warmth does
    const own = Steps.householdTasks(st, hh.id, false);
    assert.ok(!own || own.tasks.every((t) => HEADS.includes(t.kind)), 'only its warmth and journeys count');
    assert.ok(
      Steps.plansIn(st, hh.id).every((pp) => pp.tasks.every((t) => HEADS.includes(t.kind))),
      'plansIn leaves the adopted tasks out',
    );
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
assert.ok(seen.has('plant'), `adopted kinds seen: ${[...seen]}`);
assert.ok(planned.has('wood') && planned.has('firewood'), `warmth planned by the heads: ${[...planned]}`);
assert.ok(most > 0 && most < 30, `a few tasks a household at most (${most})`);

// an unplayed head that plans a task its rules proposed takes it over: one task there, its own (an adopted goal at a tile, not one
// of its warmth, which it may plan already by the needs graph)
const atTile = (t) => t.key === undefined && !WARMTH.includes(t.kind);
{
  const h = st.households.find((x) => !x.dissolved && (Steps.householdTasks(st, x.id)?.tasks || []).some(atTile));
  assert.ok(h, 'a household with an adopted task at a tile');
  {
    const hp = Steps.householdTasks(st, h.id),
      t = hp.tasks.find(atTile);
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
// a task added at a place lands there, though the adopted one it takes over stood before it
{
  const h = st.households.find((x) => {
    const ts = (!x.dissolved && Steps.householdTasks(st, x.id)?.tasks) || [];
    const i = ts.findIndex(atTile);
    return i >= 0 && i < ts.length - 1 && Steps.isProposed(Steps.householdTasks(st, x.id).steps[i]);
  });
  assert.ok(h, 'a household with an adopted task at a tile before another');
  const ts = Steps.householdTasks(st, h.id).tasks.slice(),
    i = ts.findIndex(atTile),
    next = ts[i + 1];
  assert.strictEqual(Sim.plan(st, h.holder, 'add', { [ts[i].kind]: ts[i].site, at: i + 1 }), true);
  const now = Steps.householdTasks(st, h.id).tasks;
  assert.strictEqual(now[i].site, ts[i].site, 'before the task it was put before');
  assert.strictEqual(now[i + 1].kind + now[i + 1].site, next.kind + next.site, 'which follows it');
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
  Steps.householdTasks(st, hh.id).steps.every(
    (s) => s.author === 'pawn' || (s.why && s.why.custom === 'ways') || s.tookBack,
  ),
  'written by the head (its warmth, planned by the needs graph, stays as it was)',
);
Sim.advance(st, 3 * DAY);
assert.strictEqual(proposed(hh.id), 0, 'and none adopted after');
assert.deepStrictEqual(checkState(st), [], 'invariants, by hand');
console.log(
  `adopted ok: the automatic head's tasks are its rules' proposals (${[...seen].join(', ')}; at most ${most}); kept by hand`,
);

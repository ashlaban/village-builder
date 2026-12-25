// @suite fast
// The head's recurring tasks through the verb `plan` (pawn controller step 2b; Kim, 3 Dec: the chores are plan tasks, recurring at a
// fixed interval with an optional window): recur sets one (kept, its what set anew), unrecur drops it, each checked; planned by hand, a
// chore dropped from the plan is posted no more, and set again it is.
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
const head = st.households[0].holder,
  hid = st.households[0].id; // a founders' household, its head played and planning by hand
Sim.inhabit(st, head);
Sim.setAuto(st, head, false);
Sim.advance(st, DAY);
const plan = () => st.plans.households.get(hid);
const recurs = () => Steps.recurringOf(plan()).map((s) => s.what.recur);
assert.ok(recurs().includes('water'), `a starting set: ${recurs()}`);
// the checks
assert.match(String(Sim.plan(st, head, 'recur', { kind: 'plow' })), /not a recurring task/);
assert.match(String(Sim.plan(st, head, 'recur', { kind: 'water', every: 0 })), /every whole day/);
assert.match(String(Sim.plan(st, head, 'recur', { kind: 'water', from: 8 })), /a start and an end/);
assert.match(String(Sim.plan(st, head, 'recur', { kind: 'water', from: 18, to: 8 })), /in order/);
const other = st.households[0].members.find((id) => id !== head && st.pawns[id].died === null);
if (other !== undefined) assert.match(String(Sim.plan(st, other, 'recur', { kind: 'water' })), /no plan op recur/);
// set anew: the step kept
const id0 = Steps.recurringOf(plan()).find((s) => s.what.recur === 'water').id;
assert.strictEqual(Sim.plan(st, head, 'recur', { kind: 'water', every: 2, from: 6, to: 10 }), true);
const w = Steps.recurringOf(plan()).find((s) => s.what.recur === 'water');
assert.strictEqual(w.id, id0, 'its step kept');
assert.deepStrictEqual(w.what, { recur: 'water', every: 2, window: { from: 6, to: 10 } });
assert.strictEqual(w.author, 'pawn', "the head's own");
// dropped: no water posted for the household, by hand
assert.strictEqual(Sim.plan(st, head, 'unrecur', { kind: 'water' }), true);
assert.ok(!recurs().includes('water'));
assert.match(String(Sim.plan(st, head, 'unrecur', { kind: 'water' })), /holds no recurring water/);
// (the hand on its way to the water as the chore is dropped ends its trip: its task is taken down, not live)
const waterJobs = () =>
  [...(st.jobsBy.get(`household:${hid}`) || [])].filter((j) => j.kind === 'water' && j.live).length;
let none = 0;
for (let n = 0; n < 480; n++) {
  Sim.advance(st, 0.1);
  none += waterJobs();
}
assert.strictEqual(none, 0, 'no water fetched while the plan holds none');
assert.strictEqual(Sim.plan(st, head, 'recur', { kind: 'water' }), true);
let seen = 0;
for (let n = 0; n < 480; n++) {
  Sim.advance(st, 0.1);
  seen += waterJobs();
}
assert.ok(seen > 0, 'set again, the water is fetched');
assert.deepStrictEqual(checkState(st), [], 'invariants');
console.log('recurops ok: recur and unrecur checked, a step kept and set anew, a chore dropped by hand posts no more');

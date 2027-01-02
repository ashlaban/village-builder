// @suite integration
// An illness keeps its pawn from work when its plan is made by hand too (design.md section 7, The day's work; sim/controller feed): the
// head, automatic behaviour off, lets the task in hand go, goes home and works no hour until the course has run; the task stays in the
// plan, and the head takes it up again once well.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const { DAY } = VB['sim/rules'];
const { island } = require('./lib/probe.js');
const st = Sim.seed(island(7), 7, 'solo', null, {});
const id = st.households[0].holder;
Sim.inhabit(st, id);
Sim.setAuto(st, id, false);
const p = st.pawns[id],
  a = st.agents[id];
Sim.advance(st, DAY);
assert(
  st.villages[0].wood.some((t) => Sim.plan(st, id, 'add', { wood: t, n: 6 }) === true),
  'a felling planned',
);
const planned = () => Sim.planView(st, id).tasks.some((t) => t.kind === 'wood'),
  working = () => !!a.job && !!a.leg && a.leg.kind === 'work';
for (let i = 0; i < 20 * DAY && !working(); i++) Sim.advance(st, 0.1);
assert(working() && planned(), 'the head is at the felling');

p.ill = { cause: 'illness', from: st.t, until: st.t + 3 * DAY, passes: true }; // a test's write: taken ill at its work
let home = null;
const fell = st.t;
Sim.advance(st, 0.1);
while (p.ill !== undefined) {
  assert.strictEqual(a.job, null, `no task in hand while ill, ${(st.t - fell).toFixed(1)} h in`);
  if (a.inside && home === null) home = st.t;
  if (home !== null) assert(a.inside, 'it keeps to bed');
  Sim.advance(st, 0.1);
}
assert(home !== null && home - fell < 6, 'it went home at once');
assert(planned(), 'the felling is still in the plan');
const well = st.t;
while (!working() && st.t < well + 2 * DAY) Sim.advance(st, 0.1);
assert(working(), 'the head takes the work up again once well');
console.log(
  `illplan: taken ill at work, home in ${(home - fell).toFixed(1)} h, ${(well - fell).toFixed(0)} h without work, back at it after`,
);

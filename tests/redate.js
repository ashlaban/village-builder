// @suite integration
// A task's done-by day follows the plan's order (Kim, 2 Dec 2026; the playtest's Fell 20 "47h" at risk after a reorder): a task added
// undated is given the day its work is done after the tasks before it (sim/authored byOf), marked as reckoned (step.byAuto); moving or
// removing a task before it reckons that day again, earlier or later; a day the player set (op date) is the player's and is kept.
const VB = require('../src/load.js'),
  Sim = VB.sim;
const assert = require('assert');
const { island } = require('./lib/probe.js');
const st = Sim.seed(island(3), 3, 'solo', null, {}); // seed 3 (7 until lakes stood at their own level, 20 Dec 2026: its settler then walked hours to water)
const id = st.households[0].holder;
Sim.inhabit(st, id);
Sim.setAuto(st, id, false);
const hh = st.households[st.pawns[id].household],
  v = st.villages[st.farmsteads[hh.farmstead].village],
  [a, b, c] = [v.wood[1], v.wood[2], v.wood[3]];
for (const t of [a, b, c]) assert.strictEqual(Sim.plan(st, id, 'add', { wood: t, n: 10 }), true);
const pp = () => VB['sim/steps'].taskPlan(st, id),
  by = (tile) => pp().steps[pp().tasks.findIndex((t) => t.site === tile)].by;
assert(
  pp().steps.every((s) => s.byAuto === true),
  'each undated task is given a reckoned day',
);
const c0 = by(c);
// c to the front: done sooner than behind the two others
assert.strictEqual(Sim.plan(st, id, 'move', { from: 2, to: 0 }), true);
assert(by(c) < c0, `moved to the front, its day comes sooner: ${c0} -> ${by(c)}`);
// a dated by the player keeps its day whatever moves
const ai = pp().tasks.findIndex((t) => t.site === a);
assert.strictEqual(Sim.plan(st, id, 'date', { i: ai, by: 60 }), true);
assert.strictEqual(Sim.plan(st, id, 'move', { from: ai, to: 0 }), true);
assert.strictEqual(by(a), 60, 'a day the player set is kept');
assert(!pp().steps[0].byAuto, 'and is no longer reckoned');
// b's day follows the removal of a task before it
const b0 = by(b);
assert.strictEqual(Sim.plan(st, id, 'remove', { i: 0 }), true);
assert(by(b) <= b0, `a task before it removed, its day is not later: ${b0} -> ${by(b)}`);
console.log(
  `redate: c ${c0} -> its day sooner at the front; a kept at 60 as dated; b ${b0} -> ${by(b)} after a removal`,
);

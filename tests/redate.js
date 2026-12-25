// @suite integration
// A task's done-by day follows the plan's order (Kim, 2 Dec 2026; the playtest's Fell 20 "47h" at risk after a reorder): a task added
// undated is given the day its work is done after the tasks before it (sim/authored byOf), marked as reckoned (step.byAuto); moving or
// removing a task before it, putting one before it or giving it to another hand reckons that day again, earlier or later; a day the player set (op date) is the player's and is kept.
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
// b's day follows a task put before it, and that task keeps the day it opens from
const b1 = by(b),
  d = v.wood[4],
  from = Math.floor(st.t / VB['sim/rules'].DAY) + 2;
assert.strictEqual(Sim.plan(st, id, 'add', { wood: d, n: 10, at: 0, from }), true);
assert(by(b) > b1, `a task put before it, its day is later: ${b1} -> ${by(b)}`);
assert(by(d) >= from, `never dated before the day it opens: ${by(d)}, from ${from}`);
// a task given to a member with nothing else to do is dated in that member's hours: sooner than behind the head's own tasks
{
  const { tinyWorld, tinyState } = require('./lib/tiny.js');
  const rows = Array.from({ length: 12 }, (_, i) => (i < 2 ? 'FFFFFFFFFFFFFFFF' : '................'));
  const s = tinyState(tinyWorld(rows), [{ at: [8, 7], farms: 3 }], { seed: 4 });
  s.naturalDeaths = false;
  Sim.advance(s, 3);
  const [head, other] = s.households[0].members;
  Sim.inhabit(s, head);
  Sim.setAuto(s, head, false);
  assert.strictEqual(Sim.plan(s, head, 'add', { wood: 1, n: 2 }), true);
  const plan = () => VB['sim/steps'].taskPlan(s, head),
    i = plan().tasks.findIndex((t) => t.site === 1),
    own = plan().steps[i].by;
  assert.strictEqual(Sim.plan(s, head, 'hand', { i, hand: other }), true);
  assert(plan().steps[i].by < own, `handed on, its day is the new hand's: ${own} -> ${plan().steps[i].by}`);
}
console.log(
  `redate: c ${c0} -> its day sooner at the front; a kept at 60 as dated; b ${b0} -> ${by(b)} after a removal`,
);

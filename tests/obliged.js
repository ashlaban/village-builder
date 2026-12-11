// @suite fast
// The household's windows on a member's tasks (Kim, 4 Dec; sim/obliged): each task the head's day gives a member who plans for itself
// has a window; one that goes its own way in the task's planned time and is short when the window closes ran late: its head remembers
// it (opinion) and is owed the hours (goodwill). Time the head's own estimate lost is not the member's.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const { clearKept } = require('./lib/byhand.js')(VB);
const { tinyWorld, tinyState } = require('./lib/tiny.js'),
  { checkState } = require('./lib/invariants.js');
const rows = Array.from({ length: 12 }, (_, i) => (i < 2 ? 'FFFFFFFFFFFFFFFF' : '................'));
const st = tinyState(tinyWorld(rows), [{ at: [8, 7], farms: 3 }], { seed: 4 });
Sim.advance(st, 3);
const hh = st.households[1], // a household whose other hands do not finish her work for her
  w = hh.members.find((id) => id !== hh.holder && st.pawns[id].sex === 'f' && st.pawns[id].role !== 'child');
const had = st.plans.pawns.has(w);
Sim.setAuto(st, w, false);
clearKept(st, w, had);
assert.strictEqual(Sim.plan(st, w, 'sleep', { from: 22, until: 6 }), true, 'she plans for herself');
const D = Sim.DAY,
  windows = () => st.agents[w].due || [];
// the next morning's day gives her windows, each closing no earlier than the end of the working day
const d1 = Math.floor(st.t / D) + 1;
while (st.t < d1 * D + 6.5) Sim.advance(st, 0.1);
assert.ok(windows().length > 0, 'her tasks of the day have windows');
for (const x of windows().filter((x) => x[1] > 0))
  assert.ok(x[2] >= d1 * D + Sim.WORK[1] - 1e-9, `a window closes no earlier than the day's end: ${x}`);
// a day kept: nothing late
const late0 = VB.count.ranLate || 0;
while (st.t < d1 * D + 20) Sim.advance(st, 0.1);
assert.strictEqual((VB.count.ranLate || 0) - late0, 0, 'a day worked as given: not late');
// the next day she walks off on her own errand, far, in the household's hours: late, and her head thinks less of her
const d2 = d1 + 1;
while (st.t < d2 * D + 6.5) Sim.advance(st, 0.1);
const { opinionOf } = VB['sim/relations'],
  before = opinionOf(st, hh.holder, w),
  far = st.w.COLS * (st.w.ROWS - 1) + st.w.COLS - 1;
for (let n = 0; n < 4; n++)
  assert.strictEqual(
    Sim.queue(st, w, { actor: w, verb: 'walkTo', target: n % 2 ? 0 : far }),
    true,
    'her errand: there and back, twice',
  );
// past the last window of her day (the plowing's may close after the end of work)
while (st.t < d2 * D + 21.5) Sim.advance(st, 0.1);
assert.ok(VB.count.ranLate > late0, 'she ran late');
assert.ok(
  opinionOf(st, hh.holder, w) < before,
  `her head thinks less of her: ${before} to ${opinionOf(st, hh.holder, w)}`,
);
assert.ok(st.pawns[hh.holder].goodwill.get(w).v > 0, 'and is owed the hours');
assert.deepStrictEqual(checkState(st), [], 'invariants');
console.log(
  `obliged ok: ${VB.count.lateWindows} windows, ${VB.count.ranLate} late, the head's opinion ${before.toFixed(2)} to ${opinionOf(st, hh.holder, w).toFixed(2)}`,
);

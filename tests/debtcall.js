// @suite fast
// The creditor calls a debt's days in (Kim, 12 Dec 2026: a head with work at risk calls the days owed it before it asks for help): a
// debt's days count among the days owed a household whose season does not fit its labour budget, called a day at a time on top of a
// debt's quarter at the season's turn; and the morning's work left undone calls one more day of a debt owed, as of a torp's. A still
// world of two farms; the events told as sim/levies and sim/day tell them.
const assert = require('assert');
const VB = require('../src/load.js');
const { OUTER } = VB['sim/days'];
const { emit } = VB['sim/events'];
const { issue } = VB['sim/commands'];
const { planOf } = VB['sim/plans'];
const { tinyWorld, tinyState } = require('./lib/tiny.js');

const rows = Array.from({ length: 12 }, (_, i) => (i < 2 ? 'FFFFFFFFFFFFFFFF' : '................'));
const st = tinyState(tinyWorld(rows), [{ at: [8, 7], farms: 2 }], { seed: 4, still: true });
const [A, B] = st.households;
const toB = { type: 'household', id: B.id };
const debt = (days) => {
  const ok = issue(st, {
    actor: A.holder,
    verb: 'levy',
    args: { debtor: toB, source: 'debt', days },
    source: 'player',
  });
  assert.strictEqual(ok, true, "a debt's days laid");
  return st.obligations[st.obligationSeq - 1];
};
const c = VB.sim.cal(st.t);

// 1. The season's turn: a debt of 8 days a quarter (2) where the season fits; where it is 5 days short, the 3 days past the quarter too
const o1 = debt(8);
const plan = planOf(st, 'household', A.id);
plan.fit = { at: c.year * 4 + c.season, short: 0, week: 0 };
emit(st, 'seasonJudged', { hh: A, c });
assert.strictEqual(o1.asked, 2, 'the season fits: a quarter of the days');
plan.fit.short = 5 * OUTER.hours;
emit(st, 'seasonJudged', { hh: A, c });
assert.strictEqual(o1.asked, 5, 'five days short: the quarter and three more called');

// 2. The morning's work left undone: one more day of a debt owed, once every day called is named
const o2 = debt(4);
assert.strictEqual(o2.asked, 0);
const before = VB.count.debtCalled;
emit(st, 'dayUndone', { hh: A, urgency: 1, hours: 6, c });
assert.strictEqual(o2.asked, 1, 'a day called for the work undone');
assert.ok(o2.window && o2.window[0] === c.day, "in a window from today to the season's end");
assert.strictEqual(VB.count.debtCalled - before, 1, 'counted');
emit(st, 'dayUndone', { hh: A, urgency: 1, hours: 6, c });
assert.strictEqual(o2.asked, 1, 'not another while the day called is not named');

console.log(
  "debtcall ok: a debt's days called by the season's shortfall past its quarter (2 -> 5 of 8), and a day more for the morning's work undone",
);

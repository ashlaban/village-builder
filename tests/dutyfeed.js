// @suite fast
// The plan above a pawn's own (Kim, 5 Dec; pawn controller step 5c-1): a pawn on a plan of its own goes, as an automatic one does, to
// a day it owes another household (sim/clock dutyOf, through sim/controller feed), and keeps at it while its own plan waits.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const { clearKept } = require('./lib/byhand.js')(VB);
const { tinyWorld, tinyState } = require('./lib/tiny.js'),
  { checkState } = require('./lib/invariants.js');
const O = VB['sim/obligations'],
  Days = VB['sim/days'];
const rows = Array.from({ length: 12 }, (_, i) => (i < 2 ? 'FFFFFFFFFFFFFFFF' : '................'));
const st = tinyState(tinyWorld(rows), [{ at: [8, 7], farms: 3 }], { seed: 4 });
Sim.advance(st, 3);
const A = st.households[0],
  B = st.households[1],
  w = B.members.find((id) => id !== B.holder && st.pawns[id].sex === 'f' && st.pawns[id].role !== 'child');
const had = st.plans.pawns.has(w);
Sim.setAuto(st, w, false);
clearKept(st, w, had);
assert.strictEqual(Sim.plan(st, w, 'sleep', { from: 22, until: 6 }), true, 'she plans for herself');
// a day she owes household A, tomorrow: seated on it once the day has begun
const D = Math.floor(st.t / Sim.DAY) + 1;
const oid = O.create(st, {
  kind: 'days',
  debtor: { kind: 'household', id: B.id },
  creditor: { kind: 'household', id: A.id },
  owes: { days: 1 },
  due: (D + 1) * Sim.DAY,
  source: 'debt',
  terms: { ...Days.TERMS.debt, carry: false, lent: true },
  window: [D, D],
});
while (st.t < D * Sim.DAY + 6) Sim.advance(st, 0.1);
Days.seat(st, w, oid);
// free as the owed day is seated (what she took up at 6:00 of her own household's, a long plowing since grinding is valued by the food it
// adds, Kim 11 Dec, is let go): the feed's choice for a free pawn is what is checked here
if (st.agents[w].job) VB['sim/agents'].release(st, st.agents[w]);
assert.strictEqual(Days.on(st, w), A.id, "she owes household A today's hours");
const tasksOfA = () => [...(st.jobsBy.get(`household:${A.id}`) || [])];
assert.ok(tasksOfA().length > 0, 'household A has tasks to give');
let at = 0;
while (st.t < D * Sim.DAY + 12) {
  Sim.advance(st, 0.1);
  const j = st.agents[w].job;
  if (j && j.owner && j.owner.type === 'household' && j.owner.id === A.id) at++;
}
assert.ok(at > 0, `she works household A's tasks on the day she owes (${at} steps)`);
assert.ok(st.daysToday.by[w][1] > 0, `the hours are booked to the day owed (${st.daysToday.by[w][1].toFixed(1)} h)`);
assert.deepStrictEqual(checkState(st), [], 'invariants');
console.log(`dutyfeed ok: ${at} steps at household A's work, ${st.daysToday.by[w][1].toFixed(1)} h booked`);

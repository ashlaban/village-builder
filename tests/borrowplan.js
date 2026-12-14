// @suite fast
// Borrowing as a task of the plan (sim/borrowplan; Kim, 14 Dec 2026): the played holder plans Borrow at another farm's house; its pawn
// asks, the lender's holder answers, and the loan is booked as a head's is; whole sacks only; Borrow at a village's centre asks its store,
// refused while it has no alderman. On a tiny state: one village of six farms.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const R = VB['sim/rules'],
  { floorOf } = VB['sim/hunger'];
const rows = Array.from({ length: 22 }, (_, r) =>
  Array.from({ length: 26 }, (_, c) =>
    r >= 7 && r <= 8 && c >= 17 && c <= 18 ? 'o' : r < 4 ? 'F' : r > 19 ? '~' : '.',
  ).join(''),
);
const st = tinyState(tinyWorld(rows), [{ at: [12, 11], farms: 6 }], { seed: 5, herds: true });
Sim.advance(st, R.DAY * 3);
const [hh, lender] = st.households.filter((h) => !h.dissolved && h.holder !== null);
hh.grain = { barley: floorOf(st, hh) };
lender.grain.barley = (lender.grain.barley || 0) + 500;
Sim.inhabit(st, hh.holder);
Sim.setAuto(st, hh.holder, false);
const house = st.farmsteads[lender.farmstead].house;
assert.match(String(Sim.plan(st, hh.holder, 'add', { borrow: house, n: 25 })), /whole sacks/, 'whole sacks only');
assert.match(
  String(Sim.plan(st, hh.holder, 'add', { borrow: st.villages[0].center, n: 30 })),
  /no alderman/,
  'no alderman yet: the store lends nothing',
);
assert.strictEqual(Sim.plan(st, hh.holder, 'add', { borrow: house, n: 30 }), true, 'planned');
for (let k = 0; k < 12; k++) Sim.advance(st, R.DAY / 4);
const loans = Object.values(st.obligations || {}).filter((o) => o.kind === 'loan' && o.debtor.id === hh.id);
assert.strictEqual(loans.length, 1, 'one loan asked and made');
assert.strictEqual(loans[0].lent, 30, 'of the sacks asked');
assert.deepStrictEqual(loans[0].creditor, { type: 'household', id: lender.id }, 'of the farm at the tile');
console.log('borrowplan ok: Borrow at a farm planned, asked and lent, 30 grain');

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
// by hand from an empty plan: the tasks its head planned (a felling of the day, sim/ways) would come before the borrowing
const { setAutoOff } = require('./lib/byhand.js')(VB);
setAutoOff(st, hh.holder);
const house = st.farmsteads[lender.farmstead].house;
assert.match(String(Sim.plan(st, hh.holder, 'add', { borrow: house, n: 25 })), /whole sacks/, 'whole sacks only');
assert.match(
  String(Sim.plan(st, hh.holder, 'add', { borrow: st.villages[0].center, n: 30 })),
  /no alderman/,
  'no alderman yet: the store lends nothing',
);
st.villages[0].alderman = lender.holder; // lint-allow: owner as sim/standing chooses him
assert.match(
  String(Sim.plan(st, hh.holder, 'add', { borrow: st.villages[0].center, n: 2, what: 'tar' })),
  /lends only grain/,
  "a village's store lends no tar: said, not planned and dropped",
);
st.villages[0].alderman = null; // lint-allow: owner none again
assert.strictEqual(Sim.plan(st, hh.holder, 'add', { borrow: house, n: 30 }), true, 'planned');
for (let k = 0; k < 12; k++) Sim.advance(st, R.DAY / 4);
const loans = Object.values(st.obligations || {}).filter((o) => o.kind === 'loan' && o.debtor.id === hh.id);
assert.strictEqual(loans.length, 1, 'one loan asked and made');
assert.strictEqual(loans[0].lent, 30, 'of the sacks asked');
assert.deepStrictEqual(loans[0].creditor, { type: 'household', id: lender.id }, 'of the farm at the tile');
// a loan of tar beside it at the same farm (Kim, 14 Dec 2026: any good), and Lend: tar offered to a farm short of it
const S = VB['sim/stores'],
  T = VB['sim/targets'];
const setTar = (h, n) => {
  const have = S.heldOf(h, 'tar');
  if (n > have) S.put(st, h, 'tar', n - have, { kind: 'gift' });
  else if (n < have) S.take(st, h, 'tar', have - n, { kind: 'gift' });
};
setTar(lender, T.need(st, lender, 'tar') + 2);
assert.match(
  String(Sim.plan(st, hh.holder, 'add', { borrow: house, n: 1, what: 'cattle/cow' })),
  /not lent/,
  'no cows',
);
assert.strictEqual(Sim.plan(st, hh.holder, 'add', { borrow: house, n: 2, what: 'tar' }), true, 'a loan of tar planned');
for (let k = 0; k < 12; k++) Sim.advance(st, R.DAY / 4);
const tar = Object.values(st.obligations).filter((o) => o.kind === 'loan' && o.good === 'tar');
assert.deepStrictEqual(
  tar.map((o) => [o.debtor.id, o.creditor.id, o.lent]),
  [[hh.id, lender.id, 2]],
  'tar borrowed of the farm at the tile',
);
const third = st.households.find((h) => !h.dissolved && h.holder !== null && h !== hh && h !== lender);
setTar(third, 0);
setTar(hh, T.need(st, hh, 'tar') + 3);
const at = st.farmsteads[third.farmstead].house;
assert.strictEqual(
  Sim.plan(st, hh.holder, 'add', { lend: at, n: 3, what: 'tar' }),
  true,
  'a loan of tar offered, planned',
);
for (let k = 0; k < 12; k++) Sim.advance(st, R.DAY / 4);
const lent = Object.values(st.obligations).filter(
  (o) => o.kind === 'loan' && o.good === 'tar' && o.creditor.id === hh.id,
);
assert.strictEqual(lent.length, 1, 'the farm short of tar said yes');
assert.strictEqual(lent[0].lent, Math.ceil(T.need(st, third, 'tar') - 1e-9), 'and took what it lacked');
// two loans of different goods planned at one farm, the first dated later: the tar asked today leaves the plan, the grain stays for its day
{
  setTar(lender, T.need(st, lender, 'tar') + 1);
  lender.grain.barley = (lender.grain.barley || 0) + 500;
  hh.grain = { barley: floorOf(st, hh) };
  const later = Math.floor(st.t / R.DAY) + 5;
  assert.strictEqual(Sim.plan(st, hh.holder, 'add', { borrow: house, n: 30, from: later }), true, 'grain, later');
  assert.strictEqual(Sim.plan(st, hh.holder, 'add', { borrow: house, n: 1, what: 'tar' }), true, 'tar, today');
  Sim.advance(st, R.DAY);
  const asked = Object.values(st.obligations).filter(
    (o) => o.kind === 'loan' && o.good === 'tar' && o.debtor.id === hh.id && o.lent === 1,
  );
  assert.strictEqual(asked.length, 1, 'the tar is asked, once');
  assert.deepStrictEqual(
    (VB['sim/steps'].householdTasks(st, hh.id)?.tasks ?? [])
      .filter((t) => t.kind === 'borrow')
      .map((t) => [t.what ?? 'grain', t.got]),
    [['grain', 0]],
    'the grain is still planned, not asked',
  );
}
console.log('borrowplan ok: Borrow at a farm planned, asked and lent, 30 grain; tar borrowed and lent');

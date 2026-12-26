// @suite fast
// A yearly due on a farm instead of a loan (sim/farmdue; trial, 26 Dec 2026): a loan unpaid after two harvests becomes one as far as the
// farm has room; it is owed each year as a rent, bears on whoever holds the farm, passes with its owner's household and is bought off for
// the sum. On a tiny state: one village of three farms, the loans made by hand.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const { tinyWorld, tinyState } = require('./lib/tiny.js'),
  { checkState } = require('./lib/invariants.js');
const Obligations = VB['sim/obligations'],
  Due = VB['sim/farmdue'],
  Stores = VB['sim/stores'],
  { fieldsOwned } = VB['sim/ownership'];
Due.DUE.from = 'late'; // off in play until Kim decides
const rows = Array.from({ length: 12 }, (_, i) => (i < 2 ? 'FFFFFFFFFFFFFFFF' : '................'));
const setup = () => {
  const st = tinyState(tinyWorld(rows), [{ at: [8, 7], farms: 3 }], { seed: 4 });
  st.makeFields = false;
  Sim.advance(st, 1);
  return [st, ...st.households.filter((h) => !h.dissolved && h.holder !== null)];
};
// b owes a n of grain, unpaid after two harvests
const owe = (st, a, b, n) => {
  const id = Obligations.create(st, {
    kind: 'loan',
    debtor: { type: 'household', id: b.id },
    creditor: { type: 'household', id: a.id },
    owes: { rations: n },
    lent: n,
  });
  st.obligations[id].status = 'defaulted';
  return st.obligations[id];
};
const rents = (st, a) =>
  Obligations.due(st, { type: 'household', id: a.id }, 'creditor', 'rent').filter((o) => o.source === 'farmdue');
{
  const [st, a, b, c] = setup(),
    room = Due.roomOf(st, b);
  assert.strictEqual(room, Due.DUE.perField * fieldsOwned(st, b.id));
  const o = owe(st, a, b, 100);
  Due.turn(st, o);
  assert(!Obligations.isLive(o), 'the loan is over');
  assert.deepStrictEqual(
    st.farmDues.map((d) => [d.farm, d.owner, d.capital, d.yearly]),
    [[b.farmstead, a.id, 100, Math.round(100 * Due.DUE.rate)]],
  );
  Due.turn(st, owe(st, a, b, 60));
  assert.strictEqual(st.farmDues.length, 1, 'one due a farm and owner');
  assert.strictEqual(st.farmDues[0].capital, 160);
  assert.deepStrictEqual([Due.capitalOf(st, a).owned, Due.capitalOf(st, b).borne], [160, 160]);
  // what the farm has no room for stays owed as a loan
  const big = owe(st, c, b, room);
  Due.turn(st, big);
  assert.strictEqual(big.status, 'defaulted');
  assert(Math.abs(Obligations.left(big) - 160) < 1e-9, 'the rest is still owed');
  assert.strictEqual(Due.roomOf(st, b), 0);
  // the rent day: each owner is owed a year of it
  Due.layDues(st);
  assert.deepStrictEqual(
    rents(st, a).map((x) => x.owes.rations),
    [st.farmDues[0].yearly],
  );
  checkState(st);
  // the owner's household gone, its due is its successor's: one with that household's own
  const total = st.farmDues.reduce((n, d) => n + d.capital, 0);
  Due.dissolving(st, a, c.id);
  assert.deepStrictEqual(
    st.farmDues.map((d) => [d.owner, d.capital]),
    [[c.id, total]],
  );
}
{
  // bought off for the sum by a household with grain beyond its need, not by one without
  const [st, a, b] = setup();
  Due.turn(st, owe(st, a, b, 50));
  b.grain = { barley: 1 };
  VB['sim/paying'].payDues(st);
  assert.strictEqual(st.farmDues.length, 1, 'nothing to pay with');
  b.grain = { barley: 5000 };
  const had = Stores.grainOf(b);
  VB['sim/paying'].payDues(st);
  assert.strictEqual(st.farmDues.length, 0);
  assert(Math.abs(had - Stores.grainOf(b) - 50) < 1e-9, 'the sum paid');
}
{
  // two dues of one owner on one farm by inheritance are one; none left when the farm's own household inherits its due
  const [st, a, b, c] = setup();
  Due.turn(st, owe(st, a, b, 50));
  Due.dissolving(st, a, b.id);
  VB['sim/paying'].payDues(st);
  assert.strictEqual(st.farmDues.length, 0);
  Due.turn(st, owe(st, c, b, 50));
  Due.dissolving(st, c, null);
  assert.strictEqual(st.farmDues.length, 0, 'with none to take it on, it ends');
}
console.log('farmdue: ok');

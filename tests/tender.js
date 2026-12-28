// @suite integration
// Paid in butter (sim/tender; Kim, 27 Dec 2026): a rent, a wage and a purchase are paid first in what butter suits both sides, at its
// customary worth, then in grain, then owed. One short of food keeps its butter, and asks for grain; one well supplied takes it to pass on.
// A share is paid in grain as before. On the small island of tests/lib/probe.js.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim,
  probe = require('./lib/probe.js');
const O = VB['sim/obligations'],
  Stores = VB['sim/stores'],
  Credit = VB['sim/credit'],
  { tender } = VB['sim/tender'],
  { payDues, debtsOf } = VB['sim/paying'],
  { dailyNeed, floorOf } = VB['sim/hunger'],
  { issue } = VB['sim/commands'],
  { YEAR_DAYS } = VB['sim/rules'],
  { checkState } = require('./lib/invariants.js');
const H = (id) => ({ type: 'household', id });
const years = (st, hh, n) => ({ barley: n * YEAR_DAYS * dailyNeed(st, hh) });
// two farms, the payer a with `butter` rations, each with so many years' food
const setup = (butter = 20, foodA = 3, foodB = 3) => {
  const st = probe.state(),
    [a, b] = st.households.filter((h) => !h.dissolved);
  a.grain = years(st, a, foodA);
  b.grain = years(st, b, foodB);
  a.goods.butter = butter;
  b.goods.butter = 0;
  const owe = (kind, rations) => {
    const id = O.create(st, {
      kind,
      debtor: H(a.id),
      creditor: H(b.id),
      owes: { rations },
      enforcer: { type: 'village', id: st.farmsteads[a.farmstead].village },
    });
    return st.obligations[id];
  };
  return { st, a, b, owe };
};
const waits = (st, hh, good) =>
  (st.lying || [])
    .filter((l) => l.owner.type === 'household' && l.owner.id === hh.id && l.of.good === good)
    .reduce((n, l) => n + l.n, 0);
const sound = (st) =>
  assert.deepStrictEqual(
    checkState(st).filter((x) => /obligation|lying|goods|grain/.test(x)),
    [],
  );
{
  // how much suits both: whole rations, 1.5 of grain each, never more than is due nor than can be carried
  const { st, a, b } = setup();
  assert.deepStrictEqual(tender(st, a, b, 9), [{ good: 'butter', n: 6, worth: 9 }]);
  assert.deepStrictEqual(tender(st, a, b, 10), [{ good: 'butter', n: 6, worth: 9 }], 'whole rations');
  assert.deepStrictEqual(tender(st, a, b, 1), [], 'less than one is worth');
  assert.strictEqual(tender(st, a, b, 60, 4)[0].n, 4, 'as much as a back has room for');
  assert.strictEqual(tender(st, a, b, 60)[0].n, 20, 'all it holds');
}
{
  // hunger decides: a payer keeps its floor with the butter counted as food, and a payee short of food would rather have the grain
  const poor = setup(20, 0, 3),
    hungry = setup(20, 3, 0.1);
  assert.deepStrictEqual(tender(poor.st, poor.a, poor.b, 30), [], 'a farm short of food keeps its butter');
  assert.deepStrictEqual(tender(hungry.st, hungry.a, hungry.b, 30), [], 'one short of food wants grain');
  const { st, a, b } = setup(20);
  a.grain = { barley: floorOf(st, a) - 12 };
  assert.strictEqual(tender(st, a, b, 60)[0].n, 8, 'grain below its floor: the butter makes that up first');
}
{
  // to pass on, no more than the cap: 100 rations' worth beyond its own need
  const { st, a, b } = setup(200);
  b.goods.butter = 300;
  assert.deepStrictEqual(tender(st, a, b, 60), [], 'one with plenty to pass on takes no more');
  b.goods.butter = 0;
  const lacks = VB['sim/targets'].need(st, b, 'butter');
  b.goods['salt meat'] = 1000;
  const n = tender(st, a, b, 300)[0]?.n ?? 0;
  assert.strictEqual(
    n,
    Math.floor(lacks),
    'the cap is one for all it keeps to pass on: what it lacks of butter, no more',
  );
}
{
  // a rent at the reckoning: the butter first, then grain; a share in grain alone
  const { st, a, b, owe } = setup(10);
  const grain = Sim.grainOf(a),
    rent = owe('rent', 30),
    share = owe('share', 12);
  payDues(st);
  assert.deepStrictEqual([rent, share].map(O.left), [0, 0]);
  assert.strictEqual(Stores.heldOf(a, 'butter'), 0);
  assert.strictEqual(waits(st, b, 'butter'), 10, "set down at the payer's house as the other's");
  assert(Math.abs(grain - Sim.grainOf(a) - 27) < 1e-6, 'the rest of the rent, and the share, in grain');
  sound(st);
}
{
  // a purchase: butter, then grain, and nothing owed; and what is put in a bearer's hands is told apart
  const { st, a, b } = setup(4);
  const grain = Sim.grainOf(a),
    r = Credit.settle(st, b, a, 20);
  assert.deepStrictEqual(r, { paid: 20, promised: 0 });
  assert.strictEqual(waits(st, b, 'butter'), 4);
  assert(Math.abs(grain - Sim.grainOf(a) - 14) < 1e-6, 'the rest in grain');
  a.goods.butter = 4;
  const seen = Credit.inHand(st, b, a, 20, 10);
  const parts = {},
    h = Credit.payInHand(st, b, a, 20, 10, parts);
  assert.deepStrictEqual(h.ware, [{ good: 'butter', n: 4 }]);
  assert(Math.abs(seen.grain - h.grain) < 1e-6 && seen.ware[0].n === 4, 'as it was forecast');
  assert(Math.abs(h.grain - 6) < 1e-6 && Math.abs(h.paid - 12) < 1e-6, 'within the load: ' + JSON.stringify(h));
  sound(st);
}
{
  // a purchase butter alone covers takes no grain
  const { st, a, b } = setup(4);
  const spare = Sim.grainOf(a) - floorOf(st, a);
  assert(spare > 6);
  assert.strictEqual(Credit.settle(st, b, a, 6).paid, 6);
  assert(Math.abs(Sim.grainOf(a) - floorOf(st, a) - spare) < 1e-6, 'no grain given');
}
{
  // a played head pays when it chooses: what the debts view offers, and the verb
  const { st, a, b, owe } = setup(10);
  const rent = owe('rent', 30),
    share = owe('share', 12);
  Sim.setAuto(st, a.holder, false);
  payDues(st);
  assert.strictEqual(O.left(rent), 30, 'left to the player');
  const row = (o) => debtsOf(st, a).find((x) => x.id === o.id);
  assert.deepStrictEqual(row(rent).goods, [{ good: 'butter', n: 10, worth: 15 }]);
  assert.deepStrictEqual(row(share).goods, []);
  const pay = (o, args) => issue(st, { actor: a.holder, verb: 'repay', target: o.id, args, source: 'player' });
  assert.notStrictEqual(pay(share, { n: 12, goods: true }), true, 'a share is not paid so');
  assert.notStrictEqual(pay(rent, { n: 31, goods: true }), true, 'no more than is owed');
  assert.strictEqual(pay(rent, { n: 30, goods: true }), true);
  assert.strictEqual(O.left(rent), 15);
  assert.strictEqual(waits(st, b, 'butter'), 10);
  sound(st);
}
console.log('tender: ok');

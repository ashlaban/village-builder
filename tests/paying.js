// @suite integration
// Paying what is owed (sim/paying; Kim, 24 Dec 2026): a wage, a share and a rent are paid by one rule at the year's reckoning. The payer
// keeps its floor (seed and 20 days of food); one who lives elsewhere is paid at its household, to be fetched; one with no household into
// its savings, whatever is owed; a played head pays when it chooses, by the verb repay; only a share may be paid in animals. On the small
// island of tests/lib/probe.js.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim,
  probe = require('./lib/probe.js');
const O = VB['sim/obligations'],
  { herdOf, winterNeed } = VB['sim/herds'],
  { payDues, debtsOf } = VB['sim/paying'],
  { floorOf } = VB['sim/hunger'],
  { issue } = VB['sim/commands'],
  { aside } = require('./lib/aside.js'),
  { checkState } = require('./lib/invariants.js');
const H = (id) => ({ type: 'household', id }),
  P = (id) => ({ type: 'pawn', id });
const owing = (st, a) => (kind, creditor, rations) => {
  const id = O.create(st, {
    kind,
    debtor: H(a.id),
    creditor,
    owes: { rations },
    enforcer: { type: 'village', id: st.farmsteads[a.farmstead].village },
  });
  return st.obligations[id];
};
const setup = (spare) => {
  const st = probe.state(),
    [a, b] = st.households.filter((h) => !h.dissolved);
  a.grain = { barley: floorOf(st, a) + spare };
  return { st, a, b, owe: owing(st, a) };
};
const sound = (st) =>
  assert.deepStrictEqual(
    checkState(st).filter((x) => /obligation|stake|grain/.test(x)),
    [],
  );
const member = (st, hh) => st.pawns[hh.members.find((id) => id !== hh.holder)];
{
  // one floor for all three, wages first, then shares, then rents; what is beyond it stays owed
  const { st, a, b, owe } = setup(50.5),
    floor = floorOf(st, a);
  const rent = owe('rent', H(b.id), 30),
    share = owe('share', P(b.holder), 30),
    wage = owe('wage', P(member(st, a).id), 10);
  payDues(st);
  assert.deepStrictEqual([wage, share, rent].map(O.left), [0, 0, 20], 'paid in that order');
  assert(Sim.grainOf(a) >= floor && Sim.grainOf(a) < floor + 1, 'down to its floor');
  assert.strictEqual(member(st, a).stake, 10, "one of its own household's goes to its savings");
  assert.deepStrictEqual([aside(st, b, 'share'), aside(st, b, 'rent')], [30, 10], "another household's to be fetched");
  sound(st);
}
{
  // one with no household: into its savings, a rent too
  const { st, a, b, owe } = setup(100),
    p = member(st, b),
    stake = p.stake || 0;
  const dues = ['wage', 'share', 'rent'].map((k) => owe(k, P(p.id), 10));
  p.household = null; // lint-allow: owner a constructed state: one with no household
  payDues(st);
  assert.deepStrictEqual(dues.map(O.left), [0, 0, 0], 'all paid');
  assert.strictEqual(p.stake - stake, 30, 'into its savings');
  assert.strictEqual(p.stakeAt[a.farmstead], 30, "where the grain lies, at the payer's house");
}
{
  // a played head: nothing is paid for it; it pays by the verb, in part, no further than its floor
  const { st, a, b, owe } = setup(40);
  const rent = owe('rent', H(b.id), 60);
  Sim.setAuto(st, a.holder, false);
  payDues(st);
  assert.strictEqual(O.left(rent), 60, 'left to the player');
  assert.strictEqual(rent.withheld, true, 'it could have paid: withheld');
  const row = () => debtsOf(st, a).find((x) => x.id === rent.id);
  assert.deepStrictEqual([row().pay, row().fetched, row().animals], [40, true, []], 'what the debts view offers');
  const pay = (by, args) => issue(st, { actor: by, verb: 'repay', target: rent.id, args, source: 'player' });
  assert.notStrictEqual(pay(a.holder, { n: 41 }), true, 'not below its floor');
  assert.notStrictEqual(pay(b.holder, { n: 5 }), true, 'only by the head of the household that owes it');
  assert.strictEqual(pay(a.holder, { n: 15 }), true);
  assert.deepStrictEqual([O.left(rent), aside(st, b, 'rent')], [45, 15], 'paid in part');
  sound(st);
}
{
  // animals pay a share, and nothing else
  const st = probe.state(),
    a = st.households.find((h) => !h.dissolved && herdOf(st, h, 'cattle')?.head.length > 1),
    b = st.households.find((h) => !h.dissolved && h !== a),
    owe = owing(st, a),
    // every animal it holds: the one offered first may be a ewe
    held = () =>
      a.herds.reduce(
        (n, id) => n + (st.herds[id].species === 'cattle' ? st.herds[id].head.length : st.herds[id].ewes),
        0,
      );
  a.grain = { barley: floorOf(st, a) };
  a.goods.hay = winterNeed(st, a) + 500;
  const n = held(),
    share = owe('share', P(b.holder), 200),
    rent = owe('rent', H(b.id), 200),
    wage = owe('wage', P(b.holder), 200);
  const kinds = (o) => {
    const row = debtsOf(st, a).find((x) => x.id === o.id);
    return row.animals.map((x) => x.kind);
  };
  const [kind] = kinds(share);
  assert(kind, 'an animal offered for the share');
  assert.deepStrictEqual([kinds(rent), kinds(wage)], [[], []], 'none for a rent or a wage');
  const pay = (o) =>
    issue(st, { actor: a.holder, verb: 'repay', target: o.id, args: { n: 200, animals: [kind] }, source: 'player' });
  assert.notStrictEqual(pay(rent), true, 'a rent is not paid in animals');
  assert.strictEqual(pay(share), true);
  assert(held() < n && O.left(share) < 200, 'led off, the share less');
  payDues(st);
  assert.deepStrictEqual([O.left(rent), O.left(wage)], [200, 200], 'with no grain to spare they stay owed');
}
console.log('paying: ok');

// @suite fast
// A field asked of a debtor for its debts (sim/fieldasked; Kim, 24 Dec 2026: "Ask the debtor for a field"): asked against debts unpaid
// after two harvests worth half a field at least, taken together; the debtor's holder gives it or refuses. A yes meets the debts, passes
// the field to the asker and leaves the household its tenant, with no grudge; a no changes nothing. On a tiny state: one village of three
// farms, the loans made by hand.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const { tinyWorld, tinyState } = require('./lib/tiny.js'),
  { checkState } = require('./lib/invariants.js');
const Obligations = VB['sim/obligations'],
  Asked = VB['sim/fieldasked'],
  { issue } = VB['sim/commands'],
  { opinionOf, remember } = VB['sim/relations'],
  { floorOf } = VB['sim/hunger'];
const rows = Array.from({ length: 12 }, (_, i) => (i < 2 ? 'FFFFFFFFFFFFFFFF' : '................'));
// b owes a `loans`, all defaulted, with grain at its floor and `extra`
function setup(loans, extra = 0) {
  const st = tinyState(tinyWorld(rows), [{ at: [8, 7], farms: 3 }], { seed: 4 });
  st.makeFields = false;
  Sim.advance(st, 1);
  const [a, b] = st.households.filter((h) => !h.dissolved && h.holder !== null);
  const ids = loans.map((n) => {
    const id = Obligations.create(st, {
      kind: 'loan',
      debtor: { type: 'household', id: b.id },
      creditor: { type: 'household', id: a.id },
      enforcer: { type: 'village', id: st.farmsteads[b.farmstead].village },
      owes: { rations: n },
      lent: n,
      due: st.t + 24,
    });
    st.obligations[id].status = 'defaulted';
    return id;
  });
  b.grain = { barley: floorOf(st, b) + extra };
  return { st, a, b, ids };
}
const ask = (st, a, b) =>
  issue(st, { actor: a.holder, verb: 'offer', target: b.holder, args: { basis: 'fieldForDebt' }, source: 'player' });
const taken = (st, a) => [...(st.titles || [])].filter(([, t]) => t.owner.type === 'household' && t.owner.id === a.id);
{
  // two debts of 60 it cannot pay, neither worth a field to it alone: given together, one field for both, by a neutral head
  const { st, a, b, ids } = setup([60, 60]),
    op = opinionOf(st, b.holder, a.holder);
  assert(Math.abs(op) < 0.1, `setup: a neutral head, ${op}`);
  assert.deepStrictEqual([Asked.askOf(st, a, b).worth, Asked.askOf(st, a, b).last], [120, false], 'one field for both');
  assert.strictEqual(ask(st, a, b), true);
  const mine = taken(st, a);
  assert.strictEqual(mine.length, 1, 'one field passed');
  const [, t] = mine[0];
  assert.deepStrictEqual(
    [t.kind, t.user.id, t.rent > 0],
    ['field', b.id, true],
    'its old household farms it for a rent',
  );
  for (const id of ids) assert(!Obligations.isLive(st.obligations[id]), 'both debts met');
  assert(opinionOf(st, b.holder, a.holder) >= op - 1e-9, 'given, not taken: no grudge');
  checkState(st);
}
{
  // refused: by one that can pay, and by one that dislikes the asker; the debts stand and can be pressed
  for (const [why, extra, sour] of [
    ['it can pay', 120, false],
    ['it dislikes the asker', 0, true],
  ]) {
    const { st, a, b, ids } = setup([60, 60], extra);
    if (sour) for (const k of ['claim', 'border', 'tookField']) remember(st, b.holder, a.holder, k);
    ask(st, a, b);
    assert.strictEqual(taken(st, a).length, 0, `refused, ${why}`);
    assert(
      ids.every((id) => st.obligations[id].status === 'defaulted'),
      'the debts stand',
    );
    const press = { actor: a.holder, verb: 'press', target: ids[0], args: {}, source: 'player' };
    assert.strictEqual(issue(st, press), true, 'and can be pressed');
  }
}
{
  // too small a debt, or one not yet unpaid for two harvests, asks for no field
  const small = setup([50]);
  assert.match(String(ask(small.st, small.a, small.b)), /no field can be asked/);
  const { st, a, b, ids } = setup([120]);
  st.obligations[ids[0]].status = 'overdue';
  assert.match(String(ask(st, a, b)), /no field can be asked/);
}
{
  // its last field, and the house with it, takes far more
  const { st, a, b } = setup([120]),
    f = st.farmsteads[b.farmstead];
  f.fields.splice(1);
  assert.strictEqual(Asked.askOf(st, a, b).last, true);
  ask(st, a, b);
  assert.strictEqual(taken(st, a).length, 0, 'the farm is not given for one field of debt');
}
{
  // a played debtor is asked before it is pressed: while its answer is open the debts wait, and a no leaves them to be pressed
  const review = (st, a) => {
    const plan = st.plans.households.get(a.id),
      c = VB['sim/rules'].cal(st.t);
    for (const at of [149, 150])
      VB.REVIEW_STAGES.find((x) => x.at === at && x.on && x.on.includes('day')).run(st, { plan, c, why: 'day' });
  };
  for (const yes of [false, true]) {
    const { st, a, b, ids } = setup([60, 60]);
    Sim.inhabit(st, b.holder);
    Sim.setAuto(st, b.holder, false);
    review(st, a);
    review(st, a); // its next planning day, the ask still open
    const open = st.offers.filter((o) => o.basis === 'fieldForDebt');
    assert.strictEqual(open.length, 1, 'asked once');
    assert(!st.cases || !st.cases.length, 'not pressed while the ask is open');
    assert.strictEqual(
      issue(st, { actor: b.holder, verb: 'answer', target: open[0].id, args: { yes }, source: 'player' }),
      true,
    );
    assert.strictEqual(taken(st, a).length, yes ? 1 : 0, 'the field given, or kept');
    assert.deepStrictEqual(
      (st.cases || []).map((c) => c.loan),
      yes ? [] : ids,
      'pressed after a no alone',
    );
  }
}
console.log('fieldasked: ok');

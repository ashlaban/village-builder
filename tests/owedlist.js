// @suite fast
// Who rents of a household and who owes it (sim/debtors debtorsOf, VB-2201; Kim, 24 Dec 2026: one list, tenants first): a household one
// line, its tenancies and its debts summed; a debt can be pressed until it is pressed, and while its days are worked off it cannot. On a
// tiny state: one village of three farms, the debts and a tenancy made by hand.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const Obligations = VB['sim/obligations'],
  Own = VB['sim/ownership'],
  { LEASE } = VB['sim/tenancy'],
  { YEAR } = VB['sim/rules'],
  { issue } = VB['sim/commands'];
const rows = Array.from({ length: 12 }, (_, i) => (i < 2 ? 'FFFFFFFFFFFFFFFF' : '................'));
const st = tinyState(tinyWorld(rows), [{ at: [8, 7], farms: 3 }], { seed: 4 });
Sim.advance(st, 1);
const [a, b, c] = st.households.filter((h) => !h.dissolved && h.holder !== null),
  hh = (h) => ({ type: 'household', id: h.id }),
  owe = (kind, by, owes, status = 'open', more = {}) => {
    const id = Obligations.create(st, { kind, debtor: hh(by), creditor: hh(a), owes, due: st.t + 24, ...more });
    st.obligations[id].status = status;
    return id;
  };
assert.deepStrictEqual(Sim.debtorsOf(st, a), [], 'nobody rents or owes: no line');

const first = owe('loan', b, { rations: 40 }, 'defaulted', { lent: 32 }),
  second = owe('loan', b, { rations: 25 }, 'defaulted', { lent: 20 });
owe('loan', b, { rations: 10 }, 'overdue', { lent: 8 });
owe('rent', b, { rations: 30 });
owe('keep', b, { rations: 5 });
let [r, ...rest] = Sim.debtorsOf(st, a);
assert.strictEqual(rest.length, 0, 'a household is one line, whatever it owes');
assert.deepStrictEqual(
  [r.id, r.tenant, r.loans, r.loansOwed, r.rentOwed, r.overdue, r.defaulted, r.atMeeting],
  [b.id, false, 3, 75, 30, 10, 65, 0],
  'its loans and rent summed by state, a keep left out',
);
assert.deepStrictEqual(r.press, [first, second], 'the defaulted ones can be pressed');

issue(st, { actor: a.holder, verb: 'press', target: first, args: {}, source: 'player' });
[r] = Sim.debtorsOf(st, a);
assert.deepStrictEqual([r.press, r.atMeeting], [[second], 40], 'pressed: at the meeting, not to be pressed again');
owe('days', b, { days: 8 }, 'open', { debt: second, source: 'debt' });
[r] = Sim.debtorsOf(st, a);
assert.deepStrictEqual([r.press, r.days], [[], 8], 'days laid for it: worked off, not to be pressed');

// a tenancy: c rents a field of its farm of a, and stands before b, who owes more
const farm = st.farmsteads[c.farmstead],
  tile = Own.split(st, farm, farm.fields[0], 'test');
Own.transfer(st, tile, 'own', hh(a), 'let', 'test');
Own.grant(st, tile, 'use', hh(c), 20, 'test');
const lines = Sim.debtorsOf(st, a);
assert.deepStrictEqual(
  lines.map((x) => x.id),
  [c.id, b.id],
  'the tenants first',
);
const [t] = lines;
assert.deepStrictEqual([t.tenant, t.fields, t.rent, t.notice, t.loans], [true, 1, 20, false, 0], 'its field and rent');
assert.strictEqual(t.leaseEnds, st.titles.get(tile).since + LEASE.years * YEAR, 'the lease runs from its letting');
assert.deepStrictEqual(Sim.debtorsOf(st, c), [], 'the tenant has none itself');
console.log('owedlist: ok');

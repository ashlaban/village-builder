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
  C = VB['sim/customs'],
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
const can = (r) => r.debts.filter((x) => x.press).map((x) => x.id);
assert.deepStrictEqual(can(r), [first, second], 'the defaulted ones can be pressed');
assert.deepStrictEqual(
  r.debts.map((x) => [x.kind, x.forgive]),
  [
    ['loan', 'forgive'],
    ['loan', 'forgive'],
    ['loan', null],
    ['rent', null],
  ],
  'each debt by itself: the defaulted ones can be forgiven',
);
// what the meeting would give for them: a field under "land" (65 is over half a field), days under "labour, then land" while no year of
// days is out
const v = st.farmsteads[b.farmstead].village,
  practice = (k) => (st.cenv.settlements[v].practice[C.IDX.debtsPaid] = C.optIndex('debtsPaid', k));
practice('land');
assert.deepStrictEqual(Sim.debtorsOf(st, a)[0].wins, { fields: 1, days: 0 }, 'under land: a field for both together');
practice('labourLand');
assert.deepStrictEqual(Sim.debtorsOf(st, a)[0].wins, { fields: 0, days: 23 }, 'under labour, then land: 14 and 9 days');

issue(st, { actor: a.holder, verb: 'press', target: first, args: {}, source: 'player' });
[r] = Sim.debtorsOf(st, a);
assert.deepStrictEqual([can(r), r.atMeeting], [[second], 40], 'pressed: at the meeting, not to be pressed again');
owe('days', b, { days: 8 }, 'open', { debt: second, source: 'debt' });
[r] = Sim.debtorsOf(st, a);
assert.deepStrictEqual([can(r), r.days], [[], 8], 'days laid for it: worked off, not to be pressed');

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
assert.deepStrictEqual(t.leasesOut, [], 'not run out');
st.titles.get(tile).since -= LEASE.years * YEAR;
const [o] = Sim.debtorsOf(st, a);
assert.deepStrictEqual(o.leasesOut, [tile], 'run out: to renew or end');
const choose = (key) =>
  issue(st, { actor: a.holder, verb: 'choose', args: { key, args: { key: tile } }, source: 'player' });
assert.strictEqual(choose('renewLease'), true);
const [w] = Sim.debtorsOf(st, a);
assert.deepStrictEqual([w.leasesOut, w.rent], [[], o.rentAnew], 'renewed at the rent the line said');
assert.deepStrictEqual(Sim.debtorsOf(st, c), [], 'the tenant has none itself');
console.log('owedlist: ok');
{
  // the other side of a tenancy (Kim, 25 Dec 2026): whom c rents land of, its leases with each together, and the rent unpaid
  const st = tinyState(tinyWorld(rows), [{ at: [8, 7], farms: 3 }], { seed: 4 });
  Sim.advance(st, 1);
  const [a, , c] = st.households.filter((h) => !h.dissolved && h.holder !== null),
    rents = (kind, n, status) => {
      const id = Obligations.create(st, {
        kind,
        debtor: hh(c),
        creditor: hh(a),
        owes: { rations: n },
        lent: n,
        due: st.t + 24,
      });
      st.obligations[id].status = status;
    };
  assert.deepStrictEqual(Sim.landlordsOf(st, c), [], 'it rents nothing yet');
  const f = st.farmsteads[c.farmstead],
    tiles = f.fields.slice(0, 2).map((fd) => fd.tile);
  for (const [k, tile] of tiles.entries()) {
    Own.split(st, f, f.fields[k], 'test');
    Own.transfer(st, tile, 'own', hh(a), 'let', 'test');
    Own.grant(st, tile, 'use', hh(c), 20 + k, 'test');
  }
  st.titles.get(tiles[1]).since -= YEAR;
  rents('rent', 9, 'overdue');
  rents('loan', 50, 'open');
  const [l, ...more] = Sim.landlordsOf(st, c);
  assert.strictEqual(more.length, 0, 'an owner is one line');
  assert.deepStrictEqual([l.owner.id, l.fields, l.rent, l.owed, l.overdue], [a.id, 2, 41, 9, 9], 'rent alone, no loan');
  assert.deepStrictEqual(
    l.leases.map((x) => [x.tile, x.ends]),
    [
      [tiles[1], st.t + (LEASE.years - 1) * YEAR],
      [tiles[0], st.t + LEASE.years * YEAR],
    ],
    'the first to run out first',
  );
}

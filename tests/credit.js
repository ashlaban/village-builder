// @suite fast
// Buy now, pay at harvest (sim/credit; Kim, 13 Dec 2026: credit beyond food): what a buyer cannot pay at once becomes a loan to the
// seller, as far as the buyer's owned fields secure it (CREDIT.share of their median harvest, less its loans unpaid), the rest goodwill;
// a buyer with no field of its own gets goodwill only. On a tiny state: one village of three farms.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const { tinyWorld, tinyState } = require('./lib/tiny.js'),
  { checkState } = require('./lib/invariants.js');
const Obligations = VB['sim/obligations'],
  Credit = VB['sim/credit'],
  { LOAN } = VB['sim/loans'],
  { balance } = VB['sim/relations'];
const rows = Array.from({ length: 12 }, (_, i) => (i < 2 ? 'FFFFFFFFFFFFFFFF' : '................'));
const st = tinyState(tinyWorld(rows), [{ at: [8, 7], farms: 3 }], { seed: 4 });
Sim.advance(st, 1);
const [a, b, c] = st.households.filter((h) => !h.dissolved && h.holder !== null);
const fields = Credit.ownedFields(st, a);
assert.ok(fields.length > 0, 'the buyer owns its farm’s fields: ' + fields.length);
const room = Credit.creditOf(st, a);
assert.ok(room > 0, `its fields secure some credit: ${room}`);
const adds = LOAN.adds[VB['sim/customs'].inForce(st, 'loans', st.farmsteads[a.farmstead].village)];

// within its credit: all on a promise, a loan of kind `loan` from seller to buyer, with what custom adds
const n = Math.min(10, Math.floor(room / 2));
assert.strictEqual(Credit.owing(st, b, a, n), n, 'all promised');
const [o] = Obligations.due(st, { kind: 'household', id: a.id }, 'debtor', 'loan');
assert.ok(
  o && o.creditor.id === b.id && o.source === 'credit' && o.lent === n,
  'a loan to the seller: ' + JSON.stringify(o),
);
assert.ok(Math.abs(o.owes.rations - n * (1 + adds)) < 1e-9, `owed with interest: ${o.owes.rations}`);
assert.ok(Credit.creditOf(st, a) < room, 'what it owes lowers its credit');

// beyond its credit: the rest is goodwill to the seller's holder
const left = Credit.creditOf(st, a),
  g0 = balance(st, c.holder, a.holder);
const promised = Credit.owing(st, c, a, left + 20);
assert.ok(Math.abs(promised - left) < 1e-9, `promised its credit left: ${promised} of ${left}`);
assert.ok(balance(st, c.holder, a.holder) - g0 > 19, 'the rest booked as goodwill');

// a buyer whose fields were all taken for debt (it farms them as tenants): no field of its own, goodwill only
const Own = VB['sim/ownership'],
  fc = st.farmsteads[c.farmstead];
for (const fd of fc.fields)
  Own.transfer(st, Own.split(st, fc, fd, 'a test'), 'own', { type: 'household', id: b.id }, 'foreclosed', 'a test');
assert.strictEqual(Credit.creditOf(st, c), 0, 'no field owned, no credit');
assert.strictEqual(Credit.owing(st, b, c, 5), 0, 'nothing promised');
// settle: a buyer with grain above its floor pays in it at once, and owes nothing more
const Stores = VB['sim/stores'],
  floor = VB['sim/hunger'].floorOf(st, b);
Stores.put(st, b, Stores.grainGood('barley'), Math.max(0, floor - Stores.grainOf(b)) + 50, 'harvest');
const bb0 = Stores.grainOf(b),
  s = Credit.settle(st, c, b, 30);
assert.ok(Math.abs(s.paid - 30) < 1e-6 && s.promised === 0, 'paid in grain: ' + JSON.stringify(s));
assert.ok(
  Math.abs(bb0 - Stores.grainOf(b) - 30) < 1e-6,
  'out of the buyer’s store, set down at its house as the seller’s',
);
assert.deepStrictEqual(checkState(st), [], 'invariants');
console.log(
  `credit: ${fields.length} fields secure ${room.toFixed(0)} rations; ${n} promised (+${adds * 100}%), the rest goodwill`,
);

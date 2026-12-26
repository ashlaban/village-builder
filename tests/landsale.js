// @suite fast
// A field sold to a neighbour (sim/landsale, a trial, off by default): a household whose debts past due are beyond its means sells at the
// village's meeting to the highest bidder, at what the second would give and never below the least; what it owes the buyer is met first,
// the rest paid in grain; it farms on as the buyer's tenant. Near kin able to pay the price come first; the cap keeps out a buyer whose
// hands till no more. On a tiny state: one village of three farms.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const { tinyWorld, tinyState } = require('./lib/tiny.js'),
  { checkState } = require('./lib/invariants.js');
const { LANDSALE, sales } = VB['sim/landsale'],
  Obligations = VB['sim/obligations'],
  Traits = VB['sim/traits'],
  { floorOf } = VB['sim/hunger'];
const rows = Array.from({ length: 12 }, (_, i) => (i < 2 ? 'FFFFFFFFFFFFFFFF' : '................'));
// s owes a 150 past due and has nothing above its floor; a and b hold much grain
function setup(owed = 150, grain = [3000, 3000]) {
  const st = tinyState(tinyWorld(rows), [{ at: [8, 7], farms: 3 }], { seed: 4 });
  st.makeFields = false;
  Sim.advance(st, 1);
  const [a, b, s] = st.households.filter((h) => !h.dissolved && h.holder !== null);
  const id = Obligations.create(st, {
    kind: 'loan',
    debtor: { type: 'household', id: s.id },
    creditor: { type: 'household', id: a.id },
    enforcer: { type: 'village', id: st.farmsteads[s.farmstead].village },
    owes: { rations: owed },
    lent: owed,
    due: st.t + 24,
  });
  st.obligations[id].status = 'overdue';
  s.grain = { barley: floorOf(st, s) };
  a.grain = { barley: grain[0] };
  b.grain = { barley: grain[1] };
  return { st, a, b, s, id };
}
const bought = (st) => [...(st.titles || []).values()].filter((t) => t.basis === 'bought');
const run = (st) => sales(st, 0);
const with_ = (o, f) => {
  const was = { ...LANDSALE };
  Object.assign(LANDSALE, { on: true, ...o });
  try {
    f();
  } finally {
    Object.assign(LANDSALE, was);
  }
};
{
  const { st } = setup();
  run(st);
  assert.strictEqual(bought(st).length, 0, 'off by default: nothing is sold');
}
with_({}, () => {
  const { st, a, b, s, id } = setup();
  run(st);
  const [t] = bought(st);
  assert(t, 'a field sold');
  assert.deepStrictEqual([t.kind, t.user.id, t.rent > 0], ['field', s.id, true], 'the seller stays its tenant');
  assert([a.id, b.id].includes(t.owner.id), 'to a neighbour');
  const price = +t.why.split(' ').pop(),
    [lo, hi] = LANDSALE.years;
  assert(
    price >= Math.round(lo * t.rent) && price <= hi * t.rent,
    `the price follows the rent: ${price} for ${t.rent}`,
  );
  assert.strictEqual(
    Obligations.isLive(st.obligations[id]),
    t.owner.id !== a.id,
    'a debt to the buyer is met by the price, one to another stands',
  );
  checkState(st);
});
with_({}, () => {
  // no neighbour with the grain: none sold below the least; nor by one whose debt is small
  const poor = setup(150, [0, 0]);
  run(poor.st);
  assert.strictEqual(bought(poor.st).length, 0, 'no sale below the least price');
  const small = setup(60);
  run(small.st);
  assert.strictEqual(bought(small.st).length, 0, 'no sale for a small debt');
});
// the lower bidder, near kin of the seller, comes before the higher where it can pay the price reached
for (const kin of [true, false])
  with_({ kin }, () => {
    const { st, a, b, s } = setup(),
      fix = (h, v) => (st.pawns[h.holder].traits[Traits.IDX.ambition] = v);
    fix(a, 1);
    fix(b, 0.5);
    st.pawns[b.holder].father = st.pawns[s.holder].father = null;
    st.pawns[s.holder].father = b.holder;
    run(st);
    assert.strictEqual(bought(st)[0].owner.id, kin ? b.id : a.id, kin ? 'kin first' : 'else the highest bidder');
  });
with_({ cap: true }, () => {
  const { st, a, b } = setup();
  for (const h of [a, b]) for (const id of h.members) st.pawns[id].retired = true;
  a.grain = { barley: 1200 };
  b.grain = { barley: 1200 };
  run(st);
  assert.strictEqual(bought(st).length, 0, 'under the cap none buys beyond its hands');
});
console.log('landsale: ok');

// @suite fast
// A field sold to a neighbour (sim/landsale; Kim, 26 Dec 2026): a household whose debts past due are beyond its means sells at the village's
// meeting to the highest bidder, at what the second would give and never below the least; what it owes the buyer is met first, the rest paid
// in grain; it farms on as the buyer's tenant. Near kin able to pay the price come first. A played neighbour is asked first, at what the best
// other would give, and at its no the field goes to that one; a played head sells by the same quote. On a tiny state: three farms.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const { tinyWorld, tinyState } = require('./lib/tiny.js'),
  { checkState } = require('./lib/invariants.js');
const { LANDSALE, sales, quote } = VB['sim/landsale'],
  Obligations = VB['sim/obligations'],
  Traits = VB['sim/traits'],
  { issue } = VB['sim/commands'],
  { avradOf } = VB['sim/soil'],
  { floorOf } = VB['sim/hunger'];
const rows = Array.from({ length: 12 }, (_, i) => (i < 2 ? 'FFFFFFFFFFFFFFFF' : '................'));
// s owes a `owed` past due and has nothing above its floor; a, the more ambitious, and b hold `grain`
function setup(owed = 150, grain = 3000) {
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
  a.grain = { barley: grain };
  b.grain = { barley: grain };
  st.pawns[a.holder].traits[Traits.IDX.ambition] = 1;
  st.pawns[b.holder].traits[Traits.IDX.ambition] = 0.5;
  for (const h of [a, b, s]) st.pawns[h.holder].father = null;
  return { st, a, b, s, id };
}
const bought = (st) => [...(st.titles || []).values()].filter((t) => t.basis === 'bought');
const priceOf = (t) => +t.why.split(' ').pop();
const [lo, hi] = LANDSALE.years;
const mid = (rent) => Math.floor((rent * (lo + hi)) / 2); // what b's head, half ambitious, would give
{
  const { st, a, s, id } = setup();
  sales(st, 0);
  const [t] = bought(st);
  assert.deepStrictEqual(
    [t.kind, t.user.id, t.owner.id],
    ['field', s.id, a.id],
    'the highest has it, its seller the tenant',
  );
  assert.strictEqual(priceOf(t), mid(t.rent), 'at what the second would give');
  assert(!Obligations.isLive(st.obligations[id]), 'the debt to the buyer is met by the price');
  checkState(st);
}
{
  // no neighbour with the grain: none sold; nor by one whose debt is small
  for (const [why, { st }] of [
    ['none can pay the least', setup(150, 0)],
    ['the debt is small', setup(60)],
  ]) {
    sales(st, 0);
    assert.strictEqual(bought(st).length, 0, why);
  }
}
{
  // the lower bidder, near kin of the seller, comes before the higher where it can pay the price reached
  const { st, b, s } = setup();
  st.pawns[s.holder].father = b.holder;
  sales(st, 0);
  assert.strictEqual(bought(st)[0].owner.id, b.id, 'kin first');
}
// a played neighbour b is asked first, at what a would give at most; its yes buys, its no or silence leaves the field to a, at the least
for (const say of [true, false, null]) {
  const { st, a, b, s } = setup();
  Sim.inhabit(st, b.holder);
  sales(st, 0);
  sales(st, 0); // offered already
  const open = st.offers.filter((o) => o.basis === 'fieldSale');
  assert.deepStrictEqual(
    [open.length, open[0].to, bought(st).length],
    [1, b.holder, 0],
    'asked once, not sold meanwhile',
  );
  const rent = open[0].gives.rent;
  assert.strictEqual(open[0].wants.n, rent * hi, 'at what the best other would give');
  if (say === null) {
    st.t = open[0].due;
    VB['sim/offers'].dueOffers(st);
  } else issue(st, { actor: b.holder, verb: 'answer', target: open[0].id, args: { yes: say }, source: 'player' });
  const [t] = bought(st);
  assert.deepStrictEqual(
    [t.owner.id, t.user.id, priceOf(t)],
    say ? [b.id, s.id, rent * hi] : [a.id, s.id, rent * lo],
    `answered ${say}`,
  );
  checkState(st);
}
{
  // a played head sells unprompted by nothing but its own choice, by the same quote, and not at more than the buyer would give
  const { st, a, s } = setup();
  Sim.inhabit(st, s.holder);
  sales(st, 0);
  assert.strictEqual(bought(st).length + st.offers.length, 0, 'its fields are not offered for it');
  const lot = Sim.landLots(st, s)[0],
    { quote: q } = Sim.landLots(st, s, lot.tile)[0],
    offer = (n) =>
      issue(st, {
        actor: s.holder,
        verb: 'offer',
        target: q.to.holder,
        args: { basis: 'fieldSale', gives: { field: lot.tile }, wants: { good: 'grain', n } },
        source: 'player',
      });
  assert.deepStrictEqual([lot.quote, q.to.id, q.price], [null, a.id, mid(lot.rent)]);
  offer(lot.rent * hi + 1);
  assert.strictEqual(bought(st).length, 0, 'too dear: refused');
  assert.strictEqual(offer(q.price), true);
  assert.strictEqual(bought(st)[0].owner.id, a.id);
  assert(!Sim.landLots(st, s).some((x) => x.tile === lot.tile), 'no longer its own to sell');
  assert.match(String(offer(q.price)), /no such field of its own/);
}
{
  const { st, s } = setup(150, 0);
  assert.strictEqual(quote(st, s, avradOf(st, [st.farmsteads[s.farmstead].fields[0]])), null, 'no buyer, no quote');
}
console.log('landsale: ok');

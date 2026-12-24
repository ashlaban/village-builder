// @suite fast
// Buy now, pay at harvest (sim/credit; Kim, 13 Dec 2026: credit beyond food): what a buyer cannot pay at once becomes a loan to the
// seller, as far as the buyer's owned fields secure it (CREDIT.share of their median harvest, less its loans unpaid), the rest goodwill;
// a buyer with no field of its own gets goodwill only. On a tiny state: one village of three farms.
const assert = require('assert');
const { setTools } = require('./lib/tools.js');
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
const [o] = Obligations.due(st, { type: 'household', id: a.id }, 'debtor', 'loan');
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
// work done for a client (sim/ironwork paySmith; Kim, 24 Dec 2026, VB-2240) is always paid in full: grain above its floor at once, then a
// promise as far as it is trusted, then goodwill; a mending, a forging, an iron pot and a kettle alike
{
  const I = VB['sim/ironwork'],
    Copper = VB['sim/copper'],
    Pot = VB['sim/ironpot'],
    Yields = VB['sim/yields'],
    floorOf = VB['sim/hunger'].floorOf,
    forge = st.farmsteads[b.farmstead],
    lent = (hh) =>
      Obligations.due(st, { type: 'household', id: hh.id }, 'debtor', 'loan')
        .filter((x) => x.creditor.id === b.id)
        .reduce((t, x) => t + x.lent, 0);
  VB['sim/facilityrecords'].seedOn(st, forge, 'smithy');
  const works = {
    mending: [
      I.mendPrice('ploughshare'),
      (hh) => (setTools(hh, 0.6), Stores.put(st, hh, 'metal/iron', 1, 'smelt'), I.mended(st, hh, 'ploughshare')),
    ],
    forging: [
      I.forgePrice('ploughshare'),
      (hh) => (
        Stores.put(st, hh, 'metal/iron', 1, 'smelt'),
        VB['sim/kinds'].KINDS.forge.done(st, { client: hh.id, tool: 'ploughshare' }, b, null, b.holder)
      ),
    ],
    'iron pot': [
      Pot.IRONPOT.hours * I.smithRate(),
      (hh) => (
        Stores.put(st, hh, 'metal/iron', 2, 'smelt'),
        VB['sim/kinds'].KINDS.ironpot.done(st, { client: hh.id, farm: forge }, b, {}, b.holder)
      ),
    ],
    kettle: [
      I.SMITHY.fee,
      (hh) => (
        Stores.put(st, hh, 'metal/copper', Copper.KETTLE.copper, 'smeltcopper'),
        VB['sim/kinds'].KINDS.kettle.done(st, { client: hh.id }, b, {}, b.holder)
      ),
    ],
  };
  // a owns fields: free the credit its earlier loans took; c owns none, so it is trusted for nothing
  for (const x of Obligations.due(st, { type: 'household', id: a.id }, 'debtor', 'loan'))
    Obligations.lapse(st, x.id, 'a test');
  for (const [name, [price, work]] of Object.entries(works))
    for (const hh of [a, c])
      for (const share of [0, 0.5, 2]) {
        assert.strictEqual(I.forgeOf(st, hh), forge, 'its tools go to the forge');
        const have = Stores.grainOf(hh) - floorOf(st, hh) - share * price;
        if (have > 0) Stores.takeSpare(st, hh, have, 'raw');
        else Stores.put(st, hh, Stores.grainGood('barley'), -have, 'harvest');
        const can = Credit.payable(st, hh),
          was = [Stores.grainOf(hh), Stores.grainOf(b), lent(hh), balance(st, b.holder, hh.holder)],
          dealt = Yields.of(b).tally.deals,
          spent = Yields.of(hh).tally.deals;
        work(hh);
        const grain = was[0] - Stores.grainOf(hh),
          debt = lent(hh) - was[2],
          thanks = balance(st, b.holder, hh.holder) - was[3],
          says = `${name}, ${share} of the price held: grain ${grain}, debt ${debt}, goodwill ${thanks} of ${price}`;
        assert.ok(Math.abs(grain + debt + thanks - price) < 1e-6, 'paid in full: ' + says);
        assert.ok(Math.abs(grain - Math.min(price, can)) < 1e-6, 'in grain first: ' + says);
        assert.ok(Math.abs(Stores.grainOf(b) - was[1] - grain) < 1e-6, 'into the smith’s store: ' + says);
        assert.ok(Math.abs(Yields.of(b).tally.deals - dealt - grain) < 1e-6, 'the smith’s income once: ' + says);
        assert.ok(Math.abs(spent - Yields.of(hh).tally.deals - grain) < 1e-6, 'the client’s spending once: ' + says);
        if (hh === c) assert.ok(debt < 1e-9, 'no field, no promise: ' + says);
        else if (share === 0) assert.ok(debt > 0, 'its fields secure the rest: ' + says);
      }
}
// between two villages the grain paid is booked once in their traffic (sim/traffic)
{
  const two = tinyState(
      tinyWorld(Array(12).fill('................')),
      [
        { at: [3, 6], farms: 1 },
        { at: [12, 6], farms: 1 },
      ],
      { seed: 4 },
    ),
    [maker, client] = two.households.filter((h) => !h.dissolved && h.holder !== null);
  Stores.put(two, client, Stores.grainGood('barley'), VB['sim/hunger'].floorOf(two, client) + 50, 'harvest');
  VB['sim/events'].emit(two, 'workDone', { maker, client, price: 9 });
  assert.strictEqual(
    two.traffic.now[`${two.farmsteads[client.farmstead].village}>${two.farmsteads[maker.farmstead].village}`].grain,
    9,
    'the grain paid, once: ' + JSON.stringify(two.traffic),
  );
}
assert.deepStrictEqual(checkState(st), [], 'invariants');
console.log(
  `credit: ${fields.length} fields secure ${room.toFixed(0)} rations; ${n} promised (+${adds * 100}%), the rest goodwill`,
);

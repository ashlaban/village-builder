// @suite fast
// Any good is handed over as grain is (sim/deal; Kim, 13 Dec 2026: every deal is an offer, its goods handed over alike): a yes's goods
// from another farmstead change owner where they lie and are fetched by one of the taker's household (the hard rule), the good named on
// the stop and on the load, and come into the taker's store as each load arrives; the goodwill booked is the good's customary worth.
// On the probe's small state, with the page closed.
const assert = require('assert'),
  VB = require('../src/load.js'),
  Sim = VB.sim;
const probe = require('./lib/probe.js'),
  { checkState } = require('./lib/invariants.js');
const Stores = VB['sim/stores'],
  Norms = VB['sim/norms'],
  Goods = VB['sim/goods'],
  { issue } = VB['sim/commands'],
  { balance } = VB['sim/relations'];
const { DAY } = VB['sim/rules'];
const hourOf = (st) => st.t - Math.floor(st.t / DAY) * DAY;
const to = (st, h) => Sim.advance(st, (((h - hourOf(st)) % DAY) + DAY) % DAY || DAY);
const villageOf = (st, hh) => st.farmsteads[hh.farmstead].village;

const st = probe.state();
to(st, 7);
const [giver, rec] = st.households.filter((h) => villageOf(st, h) === 0);
assert.notStrictEqual(giver.farmstead, rec.farmstead, 'two farmsteads');
const tar0 = Stores.heldOf(rec, 'tar');
Stores.put(st, giver, 'tar', 2, { kind: 'harvest' });
const g0 = Stores.heldOf(giver, 'tar'),
  owed0 = balance(st, giver.holder, rec.holder);
assert.strictEqual(
  issue(st, { actor: giver.holder, verb: 'deliver', target: rec.id, args: { good: 'tar', n: 1 }, source: 'offer' }),
  true,
  'a barrel of tar is handed over',
);
assert.ok(
  Math.abs(g0 - Stores.heldOf(giver, 'tar') - 1) < 1e-9,
  "it is the taker's at once: set aside, out of the giver's store",
);
assert.strictEqual(Stores.heldOf(rec, 'tar'), tar0, 'and has not come in yet');
const j = st.away.find((x) => x.why === 'fetch' && x.gift && x.gift.to === rec.id);
assert.ok(j && j.gift.stops[0].good === 'tar', "one of the taker's goes for it, the stop naming the good");
const worth = Norms.norm('worth', 'tar') / Goods.goodOf('tar').quantum;
assert.ok(
  Math.abs(balance(st, giver.holder, rec.holder) - owed0 - worth) < 1e-9,
  "the giver is owed the barrel's customary worth",
);
for (let d = 0; d < 4 && Stores.heldOf(rec, 'tar') < tar0 + 1 - 1e-9; d++) Sim.advance(st, DAY);
assert.ok(Math.abs(Stores.heldOf(rec, 'tar') - tar0 - 1) < 1e-9, "fetched home, it is in the taker's store");
assert.deepStrictEqual(checkState(st), [], 'invariants after the fetch');
assert.strictEqual(
  issue(st, { actor: giver.holder, verb: 'deliver', target: rec.id, args: { good: 'tar', n: 5 }, source: 'offer' }),
  `${st.farmsteads[giver.farmstead].name} has no longer 5 tar`,
  'no more is handed over than the giver holds',
);
// a gift (the basis) still gives grain alone: its floor and allowance are reckoned in grain
assert.strictEqual(
  issue(st, {
    actor: giver.holder,
    verb: 'offer',
    target: rec.holder,
    args: { basis: 'gift', gives: { good: 'tar', n: 1 } },
    source: 'pawn',
  }),
  'only grain is given as a gift',
);
console.log('handover: ok');

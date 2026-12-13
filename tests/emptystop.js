// @suite fast
// A fetcher whose stop is found empty (what lay there taken up, or less than a crumb left: a 150-year founders run, seed 5, year 141)
// walks home with nothing and ends its journey there; it never takes up a load at a stop it no longer has (sim/journeys fetchStop).
const assert = require('assert'),
  VB = require('../src/load.js'),
  Sim = VB.sim;
const probe = require('./lib/probe.js'),
  { checkState } = require('./lib/invariants.js');
const Stores = VB['sim/stores'],
  { issue } = VB['sim/commands'];
const { DAY } = VB['sim/rules'];
const hourOf = (st) => st.t - Math.floor(st.t / DAY) * DAY;
const to = (st, h) => Sim.advance(st, (((h - hourOf(st)) % DAY) + DAY) % DAY || DAY);
const villageOf = (st, hh) => st.farmsteads[hh.farmstead].village;

const st = probe.state();
to(st, 7);
const [giver, rec] = st.households.filter((h) => villageOf(st, h) === 0);
Stores.put(st, giver, 'tar', 2, { kind: 'harvest' });
assert.strictEqual(
  issue(st, { actor: giver.holder, verb: 'deliver', target: rec.id, args: { good: 'tar', n: 1 }, source: 'offer' }),
  true,
);
const j = st.away.find((x) => x.why === 'fetch' && x.gift && x.gift.to === rec.id);
assert.ok(j, "one of the taker's goes for it");
const pawn = j.pawn;
j.gift.stops[0].left = 0; // emptied before the fetcher gets there
for (let d = 0; d < 3; d++) Sim.advance(st, DAY); // threw "reading 'left'" at the fetcher's home
assert.ok(!st.away.some((x) => x.pawn === pawn && x.why === 'fetch'), 'the fetch is over');
assert.deepStrictEqual(checkState(st), [], 'invariants');
console.log('emptystop: ok');

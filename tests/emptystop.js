// @suite fast
// A fetcher whose stop is found empty (what lay there taken up, or less than a crumb left: a 150-year founders run, seed 5, year 141)
// walks home with nothing and ends its journey there; it never takes up a load at a stop it no longer has (sim/journeys fetchStop).
// One whose next stop has no way to it any more (the ice gone under the journey) gives it up, goes for the next it can reach, and home:
// it does not wait on the road until it starves (sim/journeys noWayOn; 25 Dec 2026, populous seed 5).
const assert = require('assert'),
  VB = require('../src/load.js'),
  Sim = VB.sim;
const probe = require('./lib/probe.js'),
  { tinyWorld, tinyState } = require('./lib/tiny.js'),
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

{
  // the probe's village, with a far corner cut off by water
  const rows = Array.from({ length: 18 }, (_, r) =>
      r < 14 ? '.'.repeat(28) : '.'.repeat(24) + (r < 16 ? '~~~~' : '~~..'),
    ),
    s = tinyState(tinyWorld(rows, { seed: 7 }), [{ at: [7, 9], farms: 2, sizes: [6, 5] }], { seed: 7, herds: true });
  to(s, 7);
  const [from, by] = s.households,
    house = s.farmsteads[by.farmstead].house,
    shut = 17 * 28 + 27;
  assert.ok(!VB['sim/routes'].hasRoute(s, house, shut), 'no way leads there');
  Stores.put(s, from, 'tar', 2, { kind: 'harvest' });
  for (let k = 0; k < 2; k++)
    assert.ok(
      issue(s, { actor: from.holder, verb: 'deliver', target: by.id, args: { good: 'tar', n: 1 }, source: 'offer' }),
    );
  const trip = s.away.find((x) => x.why === 'fetch' && x.gift && x.gift.to === by.id),
    held = Stores.heldOf(by, 'tar'),
    stop = trip.gift.stops[0];
  // two stops, the first out of reach since it set out
  trip.gift.stops = [
    { ...stop, at: shut, left: 1 },
    { ...stop, left: 1 },
  ];
  trip.to = shut;
  VB['sim/agents'].turnTo(s, s.agents[trip.pawn], shut);
  assert.strictEqual(s.agents[trip.pawn].journey, 'rest', 'no way: it rests on the road');
  for (let d = 0; d < 3; d++) Sim.advance(s, DAY);
  assert.ok(
    !s.away.some((x) => x.pawn === trip.pawn && x.why === 'fetch'),
    'it does not wait there: the fetch is over',
  );
  assert.strictEqual(Stores.heldOf(by, 'tar') - held, 1, 'what lay in reach is fetched, what lay out of reach is not');
}
console.log('emptystop: ok');

// @suite fast
// A stake lies where it was paid and is fetched home (VB-1696; design.md, Nothing teleports: title moves at once, custody by a journey),
// on a constructed state of one village of two farms: a share paid by household 0 to a pawn living in household 1 is title at once, and
// lies at household 0's house (pawn.stakeAt) until one of household 1 fetches it home, load by load; the stake's sum never changes on the
// way. At the pawn's death its stake passes to the household where it lies.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const { checkState } = require('./lib/invariants.js');
const { DAY, YEAR } = VB['sim/rules'];
const Stores = VB['sim/stores'];
const sound = (st, what) => assert.deepStrictEqual(checkState(st), [], `invariants, ${what}`);
const map = [
  '..............',
  '..............',
  '..............',
  '..............',
  '..............',
  '..............',
];
const st = tinyState(tinyWorld(map), [{ at: [3, 4], farms: 2, sizes: [5, 4] }], { seed: 982 });
const [h0, h1] = st.households,
  p = st.pawns[h1.members.find((id) => id !== h1.holder)];
p.born = st.t - 20 * YEAR - DAY;
p.age = 20;
for (const hh of [h0, h1]) Stores.put(st, hh, 'grain', 600, 'harvest', { barley: 600 });
const n = 130;
// paid by household 0 (as an heir's share is, sim/heirs): title at once, lying at household 0's house
Stores.move(st, h0, p, 'grain', n, { kind: 'share', pawn: p.id });
assert.strictEqual(p.stake, n, 'the stake is its title at once');
assert.deepStrictEqual(p.stakeAt, { [h0.farmstead]: n }, "it lies at the payer's house");
sound(st, 'paid');
// fetched home by one of household 1, load by load
let days = 0;
while (p.stakeAt[h1.farmstead] === undefined || p.stakeAt[h1.farmstead] < n - 1e-6) {
  Sim.advance(st, DAY / 4);
  sound(st, 'on the way, day ' + days / 4);
  if (++days > 4 * 20) break;
}
assert.ok(Math.abs((p.stakeAt[h1.farmstead] || 0) - n) < 1e-6, `fetched home: ${JSON.stringify(p.stakeAt)}`);
assert.ok(Math.abs(p.stake - n) < 1e-6, 'nothing lost on the way');
assert.ok(
  !st.away.some((j) => j.gift && j.gift.stops && j.gift.stops.some((s) => s.stake === p.id)),
  'the fetch is over',
);
// a second share paid by the household it lives in lies at home; a third from household 0 lies there again
Stores.move(st, h1, p, 'grain', 10, { kind: 'share', pawn: p.id });
Stores.move(st, h0, p, 'grain', 5, { kind: 'share', pawn: p.id });
assert.ok(
  Math.abs(p.stakeAt[h1.farmstead] - (n + 10)) < 1e-6 && p.stakeAt[h0.farmstead] === 5,
  JSON.stringify(p.stakeAt),
);
sound(st, 'paid twice more');
// at its death, each part passes to the household where it lies
const g0 = Stores.grainOf(h0),
  g1 = Stores.grainOf(h1);
VB['sim/lifecycle'].killPawn(st, p.id);
assert.ok(Math.abs(Stores.grainOf(h0) - g0 - 5) < 1e-6, 'the part at household 0 is its');
assert.ok(Math.abs(Stores.grainOf(h1) - g1 - (n + 10)) < 1e-6, 'the part at home is its household');
assert.strictEqual(p.stake, 0);
assert.deepStrictEqual(p.stakeAt, {});
sound(st, 'after the death');
// an older save's stake lies at its holder's home
const q = st.pawns[h0.members.find((id) => st.pawns[id].alive && id !== h0.holder)];
q.stake = 7;
delete q.stakeAt;
Stores.stakesLoaded(st);
assert.deepStrictEqual(q.stakeAt, { [h0.farmstead]: 7 });
// one over the sea, with no boat to it: a fetcher out on foot is not given it as a stop too (25 Dec 2026: it stood on the road for a way to
// open and starved); it goes back to where it lay, and the near stop is fetched
{
  const s = tinyState(
    tinyWorld(Array(12).fill('.'.repeat(14) + '~~~' + '.'.repeat(13))),
    [
      { at: [6, 6], farms: 2, sizes: [5, 4] },
      { at: [23, 6], farms: 1, sizes: [5] },
    ],
    { seed: 4 },
  );
  const [near, home, far] = s.households,
    m = s.pawns[home.members.find((id) => id !== home.holder)];
  m.born = s.t - 20 * YEAR - DAY;
  m.age = 20;
  for (const hh of s.households) Stores.put(s, hh, 'grain', 600, 'harvest', { barley: 600 });
  Stores.move(s, near, m, 'grain', 40, { kind: 'share', pawn: m.id });
  Stores.move(s, far, m, 'grain', 30, { kind: 'share', pawn: m.id });
  const stops = () => s.away.flatMap((j) => (j.gift && j.gift.stops) || []);
  for (let k = 0; k < 8 * 48; k++) {
    Sim.advance(s, 0.5);
    assert.ok(!stops().some((x) => x.farm === far.farmstead), 'nobody goes over the sea on foot');
  }
  assert.strictEqual(m.stakeAt[far.farmstead], 30, 'it waits where it lay');
  assert.ok(Math.abs(m.stakeAt[home.farmstead] - 40) < 1e-6, 'the near one is fetched home');
  sound(s, 'one over the sea');
}
console.log(
  `stakeat: a share lies at its payer's house, fetched home in ${days / 4} days; at a death each part passes where it lies`,
);

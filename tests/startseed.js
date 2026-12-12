// @suite fast
// VB-2155 (Kim, 4 Dec, VB-356 q1): a start in life carries a field's seed of each crop of the farm it comes from, inside the grain it
// brings. A stake is grain of no crop (STAKE_CROP); taken from the house it lies at, that household trades it, grain for grain, a
// field's seed of each other crop it holds above its reservation. Nothing is added: both totals stay as they were.
const VB = require('../src/load.js'),
  Stores = VB['sim/stores'];
const { CROPS } = VB['sim/crops'];
const { state } = require('./lib/probe.js');
const assert = require('assert');
const st = state(),
  hh = st.households[st.liveHouseholds[0]],
  f = hh.farmstead,
  p = st.pawns[hh.members.find((id) => id !== hh.holder && st.pawns[id].alive)];
const others = Stores.CROP_LIST.filter((c) => c !== Stores.STAKE_CROP);
for (const c of Stores.CROP_LIST) hh.grain[c] = 200; // plenty of each crop above any reservation
const before = Stores.grainOf(hh);
Stores.putStakeAt(st, p, f, 300, 'provisions');
assert.strictEqual(Stores.grainOf(hh), before, 'a stake laid at the house is not the household grain');
const into = {},
  piles = Stores.takeStakes(st, p, into);
const n = piles.reduce((a, [, x]) => a + x, 0);
assert(Math.abs(n - 300) < 1e-9, `the whole stake taken (${n})`);
assert(Math.abs(Stores.partsSum(into) - 300) < 1e-9, 'its crops sum to the stake: nothing added');
for (const c of others)
  assert(Math.abs(into[c] - CROPS[c].seed) < 1e-9, `a field's seed of ${c} in the start (${into[c]})`);
assert(Math.abs(Stores.grainOf(hh) - before) < 1e-9, "the giving household's total as it was");
// a household with none of a crop above its reservation gives none of it
const p2 = st.pawns[hh.members.find((id) => id !== hh.holder && id !== p.id && st.pawns[id].alive) ?? p.id];
for (const c of others) hh.grain[c] = 0;
Stores.putStakeAt(st, p2, f, 50, 'provisions');
const into2 = {};
Stores.takeStakes(st, p2, into2);
assert.deepStrictEqual(Object.keys(into2), [Stores.STAKE_CROP], 'no crop it does not hold');
console.log(
  `startseed: a stake of 300 brings ${others.map((c) => `${into[c]} ${c}`).join(', ')}, the rest ${Stores.STAKE_CROP}`,
);

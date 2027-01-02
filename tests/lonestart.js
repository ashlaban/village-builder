// @suite fast
// VB-1606: a lone settler with a child under 7 bears no start load by load (the child would sit alone at the new farm): the start lies
// for the farm's hands (sim/lying, leftGrain) and comes by day. A grown and a child of 2 move to an empty farm with a start of several
// loads; at each day's end the child is with one of 7 or over, and the whole start arrives.
const assert = require('assert'),
  VB = require('../src/load.js'),
  Sim = VB.sim;
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const { checkState } = require('./lib/invariants.js');
const H = VB['sim/heirs'],
  M = VB['sim/membership'],
  Stores = VB['sim/stores'];
const { DAY, YEAR } = VB['sim/rules'],
  { age } = VB['sim/records'];
const st = tinyState(
  tinyWorld(
    Array.from({ length: 10 }, () => '.'.repeat(24)),
    { seed: 3 },
  ),
  [{ at: [10, 5], farms: 3, sizes: [4, 4, 4] }],
  { seed: 3 },
);
st.naturalDeaths = false; // a still world: the settler neither falls ill nor dies
H.extinct(st, st.households[2]);
const home = st.households[0],
  empty = st.farmsteads.find((f) => f.household === null);
const grown = home.members.filter((id) => age(st, st.pawns[id]) >= 18),
  settler = grown.find((id) => id !== home.holder) ?? grown[0];
const kid = home.members.find((id) => !grown.includes(id));
assert.ok(settler !== undefined && kid !== undefined, 'a settler and a child');
st.pawns[settler].born = st.t - 30.5 * YEAR;
st.pawns[kid].born = st.t - 2.5 * YEAR;
VB['sim/records'].nameAll(st);
Stores.put(st, home, 'grain', 900, 'harvest', { barley: 900 });
const hh = M.foundHousehold(st, empty, [settler, kid], settler, {
  piles: [[home.id, 600]],
  grain: { barley: 600 },
  carry: false,
});
Stores.take(st, home, 'grain', 600, 'provisions', {});
assert.strictEqual(hh.members.length, 2, 'the two move');
const bears = st.away.some((j) => j.pawn === settler && j.gift && (j.gift.stops || []).some((s) => s.start));
assert.ok(!bears, 'the lone settler bears no start load by load');
const before = Stores.grainOf(hh);
let worst = 0,
  peak = 0;
for (let d = 0; d < 80; d++) {
  Sim.advance(st, DAY);
  const withGrown = hh.members.some(
    (id) => st.pawns[id].alive && age(st, st.pawns[id]) >= 7 && st.agents[id].away === undefined,
  );
  const awayKid = st.agents[kid].away !== undefined;
  peak = Math.max(peak, Stores.grainOf(hh));
  if (!withGrown && !awayKid) worst++;
}
assert.strictEqual(worst, 0, "the child is never at a farm with no one of 7 or over at a day's end");
assert.deepStrictEqual(
  checkState(st).filter((m) => !/^claims/.test(m)),
  [],
  'invariants (but the hand-built claims)',
);
assert.ok(peak > 590, 'the whole start arrives');
console.log('lonestart ok; start in store', before, '->', peak);

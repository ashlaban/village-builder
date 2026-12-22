// @suite integration
// VB-2224: the market round a gathering (sim/market; Kim, 22 Dec 2026). On a tiny world of two villages that meet at the first's green:
// the orders of a good by whom they are made of, at the price agreed; what is lacked and not ordered; what lies to spare beyond each
// farm's need; the asking household's own goods and a village of another gathering left out; the days of the next gathering. Read only.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const { YEAR, DAY, SEASON_DAYS } = VB['sim/rules'];
const P = VB['sim/pottery'],
  Stores = VB['sim/stores'];
const st = tinyState(
  tinyWorld(Array.from({ length: 14 }, () => '.'.repeat(100))),
  [
    { at: [6, 8], farms: 3, sizes: [6, 5, 5] },
    { at: [45, 8], farms: 1, sizes: [5] },
    { at: [85, 8], farms: 1, sizes: [5] },
  ],
  { seed: 7 },
);
const [me, a, b, c, far] = st.households;
for (const hh of st.households) {
  P.potInUse(st, hh);
  hh.goods.cookpot = 0;
}
const round = () => Sim.marketRound(st, me, 0);
assert.deepStrictEqual([round().villages, round().farms, round().wants], [[], 0, []], 'no gathering chosen: no market');
st.villages[0].gathering = { ...(st.villages[0].gathering || {}), year: 1, host: 0 };
st.villages[1].gathering = { ...(st.villages[1].gathering || {}), year: 1, host: 0 };
st.villages[2].gathering = { ...(st.villages[2].gathering || {}), year: 1, host: 2 };
const order = (hh, n, maker, price) => ({ household: hh.id, n, made: st.t, basis: 'swap', maker, sought: 0, ...price });
st.asks = {
  open: {
    cookpot: [
      order(a, 2, me.id, { price: 9 }),
      order(b, 1, null, { price: 3 }),
      order(far, 3, me.id),
      order(me, 1, a.id),
    ],
  },
  tally: {},
};
const before = JSON.stringify(st);
const M = round(),
  pots = M.wants.find((x) => x.good === 'cookpot');
assert.deepStrictEqual([M.villages, M.farms], [[0, 1], 3], 'the villages that meet there, the asking farm left out');
assert.deepStrictEqual([pots.you, pots.others, pots.none], [2, 0, 1], 'ordered of the one who asks, and of nobody yet');
assert.strictEqual(pots.price, 7, 'the mean price agreed, by the piece');
assert.deepStrictEqual(
  pots.buyers,
  [
    { household: a.id, village: 0 },
    { household: b.id, village: 0 },
  ],
  'who ordered',
);
assert(pots.own >= 0 && Number.isFinite(pots.own), 'what is lacked and not ordered');
assert.strictEqual(JSON.stringify(st), before, 'a read');
// two pots beyond c's need are to spare; one's own are not listed
const spare = () => (round().spares.find((x) => x.good === 'cookpot') || { n: 0 }).n;
assert.strictEqual(spare(), 0, 'none beyond need');
for (let i = P.potsHeld(st, c); i < 3 + P.COOKPOT.spare; i++) Stores.put(st, c, 'cookpot', 1, { kind: 'plot' }); // its four, and two
for (let i = 0; i < 5; i++) Stores.put(st, me, 'cookpot', 1, { kind: 'plot' });
assert.strictEqual(spare(), 2, 'what c holds beyond its need');
// the walk there: from one's own house to one's own green, or between the villages
assert(Sim.marketWalk(st, me, 0) < 1, 'its own green is near');
assert(Sim.marketWalk(st, c, 0) > Sim.marketWalk(st, me, 0), 'further from the next village');
// the next gathering: this winter's until it is over, then the next year's
const first = 3 * SEASON_DAYS * DAY;
assert.strictEqual(Sim.marketWhen(st, 0).start, first, "this year's winter");
const t = st.t;
st.t = first + 1;
assert.strictEqual(Sim.marketWhen(st, 0).start, first, 'the one that is on');
st.t = first + 10 * DAY;
assert.strictEqual(Sim.marketWhen(st, 0).start, first + YEAR, "next year's");
st.t = t;
console.log('market ok: wants by maker, agreed prices, spares beyond need, and when the gathering is');

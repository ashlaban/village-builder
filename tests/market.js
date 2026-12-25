// @suite integration
// VB-2224: the market round a gathering (sim/market; Kim, 22 Dec 2026). On a tiny world of two villages that meet at the first's green:
// the orders of a good by whom they are made of, at the price agreed; what is lacked and not ordered; what lies to spare beyond each
// farm's need; the asking household's own goods and a village of another gathering left out; the days of the next gathering; the map of wants. Read only.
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
// ---- the map of wants: every household's want of a good, how badly, and who makes it (Kim, 22 Dec 2026: the three levels) ----
const wants = () => Sim.villageWants(st, 'cookpot'),
  of = (hh, good = 'cookpot') => Sim.villageWants(st, good).find((x) => x.household === hh.id);
{
  const seen = wants();
  assert.deepStrictEqual(
    [of(a).maker, of(a).own, of(a).village, of(b).maker, of(b).own],
    [me.id, false, 0, null, false],
    'ordered of a maker, and of nobody yet',
  );
  assert(!of(c), 'one that holds its need wants none');
  assert.strictEqual(of(far).maker, me.id, 'a farm of another gathering is on the map too');
  st.asks.open.cookpot = st.asks.open.cookpot.filter((x) => x.household !== far.id);
  assert.deepStrictEqual(
    [of(far).maker, of(far).own],
    [null, true],
    'what it lacks and has not ordered it makes itself',
  );
  assert.strictEqual(of(far).level, 1, 'one pot in use and no spare: running low');
  far.cookpot = null; // a test's write: its only pot broken
  assert.strictEqual(of(far).level, 0, 'no pot at all: goes without');
  assert(Sim.wantedGoods(st).includes('cookpot'), 'a good wanted');
  assert.strictEqual(seen.length, new Set(seen.map((x) => x.household)).size, 'a household once');
}
// a clay set is a wish while there is wood to eat from, shown only where the household would buy it: it can pay the price
{
  const C = VB['sim/crockery'],
    grain = far.grain;
  far.grain = { ...grain };
  C.inUse(st, far);
  far.crockery.clay = null;
  far.claysets = undefined;
  assert.strictEqual(C.eatsFrom(st, far), 'wood', 'it eats from wood');
  Stores.put(st, far, Stores.grainGood('barley'), 500, 'harvest');
  assert.strictEqual(of(far, 'crockery/clay').level, 2, 'it would like one, and would buy it');
  far.grain = {};
  assert(!of(far, 'crockery/clay'), 'one that cannot pay is not shown');
  st.asks.open['crockery/clay'] = [order(far, 1, null)];
  assert.strictEqual(of(far, 'crockery/clay').level, 3, 'ordered, but it would not buy it now: not said to');
  delete st.asks.open['crockery/clay'];
  far.crockery.wood = null;
  assert.strictEqual(of(far, 'crockery/clay').level, 0, 'nothing to eat from: goes without, whatever it can pay');
  far.grain = grain;
}
// what is not ordered is made at home only where it can be
{
  const T = VB['sim/targets'].MADE.get('tar');
  far.goods.tar = 0;
  assert.strictEqual(T.most(st, far, st.farmsteads[far.farmstead], 1000), 0, 'no pine: no tar');
  assert.deepStrictEqual([of(far, 'tar').own, of(far, 'tar').maker], [false, null], 'no maker for it yet');
}
// an iron pot is a wish beside a clay one, a want with no pot at all (its want is read with an order out)
{
  st.asks.open['cookpot/iron'] = [order(far, 1, null)];
  assert.strictEqual(of(far, 'cookpot/iron').level, 0, 'no pot of any kind');
  delete st.asks.open['cookpot/iron'];
}
// a smith's clients (VB-2245): a tool worn out is a want as any good's, its maker the smith it is ordered of; a tool with its iron left is
// a wish; the worn ones a smith would mend are one entry, by the hours of work they cost
{
  const T = VB['sim/toolset'],
    AXE = 'tool/axe';
  assert(!of(far, AXE) && !of(far, 'mending'), 'sound tools: no want');
  far.toolHours = [0, { axe: 100, plow: 0, ploughshare: 100 }, {}]; // a test's write: a year's work done with them
  T.setCondition(far, 'axe', T.WEAR.wooden);
  assert.deepStrictEqual(
    [of(far, AXE).level, of(far, AXE).maker, of(far, AXE).own, of(far, AXE).n],
    [0, null, false, 1],
    'worn to a wooden one: goes without, and no smith for it',
  );
  assert(!of(far, 'mending'), 'one to be made new is not to be mended');
  st.asks.open[AXE] = [order(far, 1, me.id)];
  assert.deepStrictEqual([of(far, AXE).maker, of(a, AXE)], [me.id, undefined], 'ordered of a smith');
  assert.deepStrictEqual(
    Sim.smithClient(st, far, AXE),
    { tools: [{ tool: 'axe', at: 0.5 }], pay: VB['sim/credit'].payable(st, far) },
    'the client: its tool, its condition, what it can pay',
  );
  T.setCondition(far, 'axe', 0.8);
  assert(of(far, AXE).level >= 2, 'its iron is left: an order of a finer one is a wish');
  delete st.asks.open[AXE];
  T.setCondition(far, 'ploughshare', 0.7);
  const m = of(far, 'mending');
  // 100 hours each at 0.15 of the rate: 3 hours for the axe, 4.5 for the ploughshare
  assert.deepStrictEqual([m.n, m.level, m.maker, m.own], [2, 1, null, false], 'two worn tools, no smithy in reach');
  T.setCondition(far, 'ploughshare', 0.6);
  assert.strictEqual(of(far, 'mending').level, 0, 'nine hours of work a year');
  T.setCondition(far, 'ploughshare', 0.96);
  assert.deepStrictEqual([of(far, 'mending').n, of(far, 'mending').level], [1, 2], 'hardly worn: not yet to be mended');
  assert.deepStrictEqual(Sim.smithClient(st, far, 'mending').tools, [{ tool: 'axe', at: 0.8 }]);
  assert.strictEqual(Sim.smithClient(st, far, 'cookpot'), null, 'a potter has no smith clients');
  const goods = Sim.wantedGoods(st);
  assert(goods.includes('mending') && !goods.includes(AXE), 'an entry of the row while a tool is worn');
  // a smithy raised at the household's farm: it mends its own; and the next village's go there
  const Records = VB['sim/facilityrecords'],
    smithy = (hh) => Records.seedOn(st, st.farmsteads[hh.farmstead], 'smithy');
  smithy(a);
  T.setCondition(a, 'axe', 0.8);
  T.setCondition(c, 'axe', 0.8);
  T.setCondition(b, 'axe', 0.8);
  T.setCondition(b, 'spade', T.WEAR.wooden); // for the count below
  assert.deepStrictEqual([of(a, 'mending').own, of(a, 'mending').maker], [true, null], 'a smith mends its own');
  assert.deepStrictEqual([of(b, 'mending').own, of(b, 'mending').maker], [false, a.id], 'served by the smith in reach');
  assert.strictEqual(of(c, 'mending').maker, null, 'none in reach of the next village');
}
// the panel of the gathering and the map count alike
{
  const M = round();
  for (const good of ['cookpot', 'crockery/clay', 'tar', 'tool/spade']) {
    const map = Sim.villageWants(st, good).filter((x) => M.villages.includes(x.village) && x.household !== me.id),
      row = M.wants.find((x) => x.good === good),
      sum = (L) => L.reduce((s, x) => s + x.n, 0);
    if (row)
      assert.deepStrictEqual(
        [row.own, row.none],
        [sum(map.filter((x) => x.own)), sum(map.filter((x) => !x.own && x.maker === null))],
        good,
      );
    else assert(!map.some((x) => !x.own), `${good}: no row, nothing to order`);
  }
}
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

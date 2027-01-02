// @suite fast
// Timber and firewood bought at a neighbour's woodpile (sim/woodsale; Kim, 11 Dec 2026): two villages on one strip of land, one beside
// the forest and one beyond a day's walk of it. The far village has no wood within a day (only beyond it) and buys firewood from the near one; the near
// village, whose wood is a short walk away, fells its own and buys none. Every sale moves a back load and its price.
const assert = require('assert');
const VB = require('./lib/load.js').loadModules(),
  Sim = VB.sim;
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const { YEAR } = VB['sim/rules'];
const rows = Array.from({ length: 12 }, () => 'FFFF' + '.'.repeat(44));
const st = tinyState(
  tinyWorld(rows),
  [
    { at: [12, 6], farms: 3 },
    { at: [37, 6], farms: 3 },
  ],
  // 6 still since the tilling by spade (Kim, 2 Jan 2027), an hour's food less: the villages 4 tiles further out, seeds 1-8 meet an order on 5;
  // 6 since the households set out in turns (Kim, 30 Dec 2026): seeds 1-24 meet an order on 8 before and 8 after (6, 16, 22 both);
  // 3 since a building's felling stands overnight (Kim, 28 Dec 2026): seeds 1-16 meet an order on 8, 6 before, 7 without the head's slack;
  // 5 since threshing is gone (Kim, 27 Dec 2026): seeds 1-24 meet an order on 9 before and 8 after (5 both); 7 before that; 3 since
  // members through their list get ahead (Kim, 14 Dec): 3 of 8 before and after (1 before, 3 both); 1 before that, 4 before house sites
  // were scored from the 3 best fields around them (its far farms spread out and no order was met)
  { seed: 6 },
);
const [near, far] = st.villages;
// the strip has no clay: each household is given cooking pots for the run, so that the cooking's own wear (sim/pottery, VB-2216) leaves
// this test's wood alone
for (const id of st.liveHouseholds) VB['sim/stores'].put(st, st.households[id], 'cookpot', 6, 'plot');
assert(near.wood.length > 0, 'the near village has a wood');
// none within a day: what wood it has lies beyond the day's walk, where an empty wood reaches (sim/territory reckonWood)
{
  const dist = VB['sim/hex'].bfs(st.w, far.center, 60, VB['sim/walking'].walkable(st.w)).dist;
  assert(
    far.wood.every((t) => dist.get(t) > VB['sim/rules'].WOOD.far),
    'the far village has none within a day',
  );
}
const villageOf = (hh) => st.farmsteads[hh.farmstead].village;
const bought = new Map(); // household id -> units bought, read from the ledgers as the run goes
const read = () => {
  for (const hh of st.households)
    for (const e of (hh.ledger || []).concat(hh.totals || []))
      if (e.kind === 'sale' && (e.good === 'wood' || e.good === 'timber') && e.n > 0)
        bought.set(hh.id, Math.max(bought.get(hh.id) || 0, e.n));
};
for (let d = 0; d < 96 && !(st.woodSales && st.woodSales.wood && st.woodSales.wood.sales >= 3); d++) {
  Sim.advance(st, YEAR / 48);
  read();
}
const S = st.woodSales || {};
const sales = Object.values(S).reduce((n, x) => n + x.sales, 0);
assert(sales >= 3, `firewood or timber was sold: ${JSON.stringify(S)}`);
for (const [id] of bought)
  assert.strictEqual(villageOf(st.households[id]), far.id, `only the far village buys (${id})`);
for (const x of Object.values(S)) assert(x.units > 0 && x.rations > 0, 'a sale moves a load and its price');
// paid at the fetching (Kim, 13 Dec 2026): the price is laid at the buyer's house as the seller's and the seller's household carries it
// home as grain left lying (nothing teleports); each order is the seller's promise (sim/obligations, kind order), met load by load
// within two thirds of a year: the fetching waits on the day's other work (a silting well's slower drawing among it, sim/wells
// WELL_KEEP.slow; since crops ripen by degree-days, sim/weather GROW, the tiny world's early-sown barley comes in two days later and
// the winter's work with it); a third of a year at least, as before
const paidHome = () => {
  let n = 0;
  for (const hh of st.households)
    if (villageOf(hh) === near.id)
      for (const e of (hh.ledger || []).concat(hh.totals || []))
        if (e.good === 'grain' && e.kind === 'gift' && e.from === 'where it lay' && e.n > 0) n += e.n;
  return n;
};
// (a buyer short of grain above its floor at the fetching pays the rest on credit: a loan the seller holds of the buyer, sim/credit
// settle; the head buys by the needs graph from its first review, sim/ways, when its grain is lowest)
const onCredit = () =>
  Object.values(st.obligations || {}).filter(
    (o) =>
      o.kind === 'loan' &&
      o.creditor.type === 'household' &&
      villageOf(st.households[o.creditor.id]) === near.id &&
      villageOf(st.households[o.debtor.id]) === far.id,
  ).length;
let paid = 0,
  credit = 0;
for (let d = 0; d < 32 && (d < 16 || !(paid > 0 || credit > 0)); d++) {
  Sim.advance(st, YEAR / 48);
  paid = paidHome();
  credit = onCredit();
}
assert(paid > 0 || credit > 0, 'the sellers fetched their pay home, or hold the rest on credit');
const orders = Object.values(st.obligations || {}).filter((o) => o.kind === 'order');
assert(
  orders.some((o) => o.status === 'met'),
  `an order was met: ${orders.map((o) => o.status).join(' ')}`,
);
// two households with no order out, the seller by the wood and the buyer far from it
const Sale = VB['sim/woodsale'];
const pair = () => {
  const s = tinyState(
    tinyWorld(rows),
    [
      { at: [8, 6], farms: 2 },
      { at: [33, 6], farms: 2 },
    ],
    { seed: 6 },
  );
  const [seller, buyer] = s.villages.map((v) => s.households[s.farmsteads[v.farmsteads[0]].household]),
    planOf = (hh) => s.plans.households.get(hh.id);
  assert(!planOf(buyer).buy && !Sale.asking(s, buyer), 'no order out');
  return { s, seller, buyer, planOf, P: s.ECON.woodPerTrip };
};
// a buyer that dies out lets its order go, off its seller's goal
{
  const { s, seller, buyer, planOf, P } = pair(),
    was = planOf(seller).sold;
  Sale.order(s, buyer, seller, 'wood', P);
  const { ob } = planOf(buyer).buy;
  assert.strictEqual(planOf(seller).sold, was + P, 'promised by its seller');
  VB['sim/heirs'].extinct(s, buyer, 'a test');
  assert(buyer.dissolved, 'the buyer dies out');
  assert.strictEqual(planOf(seller).sold, was, 'its seller fells for it no more');
  assert.strictEqual(s.obligations[ob].status, 'lapsed', 'its order lapsed');
  // a save from before kept such a promise: counted anew as it loads
  planOf(seller).sold = was + P;
  const old = Sim.save(s);
  const back = Sim.load(tinyWorld(rows), JSON.parse(JSON.stringify(old)));
  assert.strictEqual(back.plans.households.get(seller.id).sold, was, 'an older save: the promise counted anew');
}
// one order at a time: a firewood order takes the place of a timber order still out, whose promise lapses
{
  const { s, seller, buyer, planOf, P } = pair();
  VB['sim/stores'].put(s, seller, 'timber', 60, 'plot');
  Sale.order(s, buyer, seller, 'timber', P);
  const timber = planOf(buyer).buy;
  assert.strictEqual(timber && timber.good, 'timber', 'timber ordered');
  Sale.order(s, buyer, seller, 'wood', P);
  assert.strictEqual(planOf(buyer).buy.good, 'wood', 'then firewood');
  assert.strictEqual(s.obligations[timber.ob].status, 'lapsed', 'the timber order is let go, not left open');
}
// the panel names the good on order, not wood alone
{
  const { s, seller, buyer, planOf } = pair(),
    a = s.agents[buyer.holder],
    said = (good) => {
      planOf(buyer).buy = { good, from: seller.id, n: 1, made: s.t }; // lint-allow: owner an order out
      a.job = { key: 'buy:test', kind: 'buy', owner: { type: 'household', id: buyer.id }, claims: [] }; // lint-allow: owner a job taken
      return Sim.describe(s, buyer.holder);
    };
  assert.deepStrictEqual(
    ['wood', 'salt', 'metal/iron', 'sheep'].map(said),
    ['firewood', 'salt', 'iron', 'sheep'].map((g) => `Going to buy ${g}`),
  );
}
console.log(
  `woodsale ok: ${sales} sales, ${JSON.stringify(S)}, pay fetched ${paid.toFixed(1)} rations, ${credit} on credit, orders ${orders.length}`,
);

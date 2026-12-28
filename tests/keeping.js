// @suite integration
// One keeping rule a good (VB-683): each stored good is lost by its row of sim/goods' keeping, alike in every store that holds it. Grain,
// hay and the larder's counted foods by one share a year of all held (the village's store as a household's); the
// larder's lots and the fresh batches by their food's days; the larder's takes, losses and salting in the ledger as the grain's are.
const VB = require('../src/load.js'),
  Sim = VB.sim,
  Goods = VB['sim/goods'];
const { BUILD, ECON, HERD, FISH, DAY, YEAR_DAYS } = VB['sim/rules'],
  { FOODS } = VB['sim/goods'];
const { addFood } = VB['sim/larder'],
  { feedHousehold } = VB['sim/hunger'],
  Byre = VB['sim/byre'];
const { moveClock } = require('./lib/clock.js'),
  { checkState } = require('./lib/invariants.js');
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('KEEPING FAIL:', m);
  }
};
const near = (a, b, e = 1e-9) => Math.abs(a - b) <= e * Math.max(1, Math.abs(b));
const { island, ROOMY } = require('./lib/probe.js'),
  world7 = island(7, ROOMY);
const daily = (s) => 1 - Math.pow(1 - s, 1 / YEAR_DAYS);

// --- the table: every food, the hay, the ale and the stores that never spoil have a row
for (const id of [
  ...Object.keys(FOODS).filter((f) => FOODS[f].held !== 'grain'),
  'grain',
  'hay',
  'ale',
  'meals',
  'flour',
  'rack',
  'stake',
])
  check(!!Goods.keepingOf(id), `${id}: a keeping row`);
for (const id of ['meals', 'flour', 'rack', 'stake'])
  check(typeof Goods.keepingOf(id).never === 'string', `${id}: never lost, the reason told`);
for (const id of Object.keys(FOODS))
  if (FOODS[id].keeps !== null) check(Goods.keepsDays(id) === FOODS[id].keeps, `${id}: its FOODS days`);
check(
  Goods.goodOf('ale').perish.yearly === true &&
    Goods.goodOf('salt herring').perish.yearly === true &&
    Goods.goodOf('butter').perish.yearly === true && // kept like grain (Kim, 14 Dec 2026)
    Goods.goodOf('salt meat').perish.yearly === true &&
    Goods.goodOf('grain').perish.yearly === true,
  "the goods' perish is the row",
);

// --- one rule for all (Kim, 14 Dec 2026): a share a year of all that is held, whatever the holder needs; the village's store alike
{
  const st = Sim.seed(world7, 7, 'founders');
  for (const [id, rate] of [
    ['grain', ECON.storeLoss],
    ['hay', HERD.hayLoss],
    ['butter', HERD.butterLoss],
    ['salt meat', HERD.meatLoss],
    ['dried fish', FISH.driedLoss],
    ['salt herring', FISH.herringLoss],
  ]) {
    check(near(Goods.dayLoss(st, id, 200), 200 * daily(rate)), `${id}: its yearly share as a day's`);
    check(near(Goods.dayLoss(st, id, 2000), 10 * Goods.dayLoss(st, id, 200)), `${id}: ten times held, ten times lost`);
    check(
      near(1 - Math.pow(1 - Goods.dailyShare(st, id), YEAR_DAYS), rate),
      `${id}: a year of days loses the yearly share`,
    );
  }
  check(Goods.dayLoss(st, 'grain', 0) === 0, 'nothing held, nothing lost');
  // salted butter keeps longer than grain, in a storehouse too (Kim, 27 Dec 2026)
  check(HERD.butterLoss < ECON.storeLoss * BUILD.storehouse.loss, 'butter keeps longer than grain in a storehouse');
}

// --- the larder: a lot spoils on its food's day, its loss in the ledger; what is eaten from it and what is salted is booked too
{
  const st = Sim.seed(world7, 7, 'founders'),
    hh = st.households[0];
  hh.larder = [];
  const sum = (kind, good) => hh.totals.filter((x) => x.kind === kind && x.good === good).reduce((s, x) => s + x.n, 0);
  addFood(st, hh, 'milk', 5);
  check(hh.larder[0].until === st.t + FOODS.milk.keeps * DAY, 'a lot spoils by its food’s days');
  moveClock(st, (FOODS.milk.keeps + 1) * DAY);
  const milk0 = sum('spoilage', 'milk');
  Byre.byreDay(st, Sim.cal(st.t));
  check(
    hh.larder.length === 0 && near(sum('spoilage', 'milk') - milk0, -5),
    `the spoilt milk booked (${sum('spoilage', 'milk') - milk0})`,
  );
  addFood(st, hh, 'meat', 4);
  hh.goods.salt = 4 * Sim.HERD.saltPerRation; // the salt for 4 rations (VB-700)
  Byre.saltDone(st, hh);
  check(
    near(sum('salting', 'meat'), -4) && near(sum('salting', 'salt meat'), 4),
    'salting: out of meat, into salt meat',
  );
  check(
    hh.larder.length === 0 && near(hh.goods['salt meat'] || 0, 4),
    'salt meat is a count, kept like grain (Kim, 14 Dec 2026)',
  );
  hh.goods.meals = 0;
  hh.fresh = [];
  hh.goods.flour = 0;
  hh.grain = {}; // nothing else to eat: the salt meat is eaten
  const eaten0 = sum('meal', 'salt meat');
  feedHousehold(st, hh);
  const eaten = eaten0 - sum('meal', 'salt meat');
  check(
    eaten > 0 && near(eaten, 4 - (hh.goods['salt meat'] || 0)),
    `eaten from the larder, booked as a meal (${eaten})`,
  );
  const bad = checkState(st);
  check(!bad.length, 'invariants: ' + bad.slice(0, 3).join('; '));
}

if (failed) {
  console.error(`keeping: ${failed} failed`);
  process.exit(1);
}
console.log('keeping: ok');

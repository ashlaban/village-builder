// @suite integration
// Meals: meals are eaten first; the day's meal is cooked by itself (Kim, 26 Dec 2026: cooking is no task) on the day's fire by whoever keeps
// at home (of the seed a short household would eat too, VB-388); with no wood, or nobody at home who keeps, grain is eaten uncooked, at a
// penalty (tests/pot.js). On the small islands (VB-854).
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const { scenario } = require('./lib/probe.js');
const { feedHousehold, dailyNeed, seedReserve } = VB['sim/hunger'];
const { DAY, HEALTH } = VB['sim/rules'];
const SUMMER = 1;
const fresh = () => scenario('founders');
const setup = (st, hh) => {
  for (const fd of st.farmsteads[hh.farmstead].fields) fd.stage = 'growing';
  VB['sim/projectplans'].dropAll(st, 'household', hh.id);
};

// every household starts with two days of meals, in every scenario
for (const sc of ['founders', 'heirs', 'populous']) {
  const st = scenario(sc);
  for (const hh of st.households)
    assert(Math.abs(hh.goods.meals - 2 * dailyNeed(st, hh)) < 1e-9 && hh.goods.meals > 0, `${sc}: two days of meals`);
}
{
  // meals are eaten before grain; with no fire asked for, grain is eaten uncooked; with nothing it is short
  const st = fresh(),
    hh = st.households[0];
  setup(st, hh);
  const need = dailyNeed(st, hh);
  hh.goods.meals = need;
  hh.grain = { barley: 50 };
  feedHousehold(st, hh);
  assert(Math.abs(hh.goods.meals) < 1e-9 && Sim.grainOf(hh) === 50 && hh.hungryDays === 0, 'meals first');
  hh.goods.meals = 0;
  feedHousehold(st, hh);
  assert(
    Math.abs(Sim.grainOf(hh) - (50 - need / st.ECON.uncooked)) < 1e-9 && hh.hungryDays === 0,
    'no cook, no meals: grain is eaten uncooked (VB-119), nobody is hungry',
  );
  hh.grain = { barley: 0 };
  feedHousehold(st, hh);
  assert.strictEqual(hh.hungryDays, 1, 'no grain and no meals: short');
}
{
  // the meal cooks itself: grain into what is missing, keeping the seed reserve
  const st = fresh(),
    hh = st.households[0],
    f = st.farmsteads[hh.farmstead];
  setup(st, hh);
  const need = dailyNeed(st, hh);
  hh.larder = [];
  hh.fresh.length = 0;
  const day = (meals, barley, wood = 50) => {
    hh.goods.meals = meals;
    hh.goods.flour = 0;
    hh.grain = { barley };
    hh.goods.wood = wood;
    hh.hungryDays = 0;
    feedHousehold(st, hh, SUMMER);
    return barley - Sim.grainOf(hh);
  };
  const missing = need / 2,
    waste = VB['sim/pottery'].cooking(st, hh) ? 0 : null; // a founders' household starts with a pot
  assert.strictEqual(waste, 0, 'setup: a pot');
  assert(
    Math.abs(day(need / 2, 100) - missing * st.ECON.unground) < 1e-9 && hh.goods.meals < 1e-9 && !hh.hungryDays,
    'cooked what the meals lacked, from grain unground (VB-009), and eaten',
  );
  // no wood in the pile, or nobody at home who keeps: uncooked, dearer
  const raw = need / st.ECON.uncooked;
  assert(Math.abs(day(0, 100, 0) - raw) < 1e-9 && raw > need * st.ECON.unground, 'no wood: eaten uncooked');
  const grown = hh.members.filter((id) => VB['sim/records'].keeps(st, st.pawns[id]));
  for (const id of grown) st.agents[id].away = {}; // a test's write
  const left = hh.members.length - grown.length,
    ate = day(0, 100);
  if (left) assert(ate > 0 && Math.abs(ate - dailyNeed(st, hh) / st.ECON.uncooked) < raw, 'nobody who keeps: uncooked');
  for (const id of grown) delete st.agents[id].away;
  // Kim 8 Dec: seed is eaten only when someone is starving; VB-388: then cooked, the rest of the reserve kept
  VB['sim/projectplans'].makeProject(st, 'household', hh.id, VB['sim/fieldplans'].fieldProject(st, hh, f.house));
  const seed = seedReserve(st, hh);
  assert.strictEqual(day(0, seed), 0, 'the seed is kept while nobody starves');
  assert.strictEqual(hh.hungryDays, 1, 'and the day is hungry');
  st.pawns[hh.members[0]].health = HEALTH.seedBelow - 1;
  assert(
    seed > need * st.ECON.unground && Math.abs(day(0, seed) - need * st.ECON.unground) < 1e-9 && !hh.hungryDays,
    'the seed the meal would eat is cooked',
  );
  st.pawns[hh.members[0]].health = HEALTH.seedBelow - 1;
  hh.larder = [{ kind: 'salt meat', n: 10 * need, until: st.t + 40 * DAY }];
  assert.strictEqual(day(0, seed), 0, 'seed is not cooked while the larder covers the day');
}
{
  // a larder that covers the day in pieces: their sum may pass the want by a rounding error, and the meal must not take a negative amount
  // (populous 3, small, stepped a year at a time, crashed in year 15: 8 rations, 0.3 eaten early, then 7.700000000000001 from the larder)
  const st = fresh(),
    hh = st.households[0];
  setup(st, hh);
  const adults = hh.members.filter((id) => VB['sim/records'].age(st, st.pawns[id]) >= 14).length;
  st.ECON = { ...st.ECON, ration: { adult: 4 / adults, child: 0 } }; // a need of 4 rations, so 0.1 early leaves 3.9
  hh.goods.meals = 0;
  hh.grain = { barley: seedReserve(st, hh) };
  hh.larder = [
    { kind: 'fresh meat', n: 0.1, until: st.t + 2 * DAY },
    ...Array.from({ length: 6 }, (_, i) => ({ kind: 'butter', n: 0.2, until: st.t + (10 + i) * DAY })),
    { kind: 'salt meat', n: 100, until: st.t + 40 * DAY },
  ];
  assert.doesNotThrow(() => feedHousehold(st, hh), "a rounding error in the larder's sum is not a negative meal");
  assert.strictEqual(hh.hungryDays, 0, 'the larder fed them');
}
{
  // meals for a part of the day and the larder for the rest: the two may come a rounding error short of the need, and that is no hungry
  // day (a need of 3, 0.6 of meals: 0.6 < 3 - (3 - 0.6))
  const st = fresh(),
    hh = st.households[0];
  setup(st, hh);
  const adults = hh.members.filter((id) => VB['sim/records'].age(st, st.pawns[id]) >= 14).length;
  st.ECON = { ...st.ECON, ration: { adult: 3 / adults, child: 0 } };
  hh.goods.meals = 0.6;
  hh.grain = { barley: seedReserve(st, hh) };
  hh.larder = [{ kind: 'salt meat', n: 100, until: st.t + 40 * DAY }];
  assert(0.6 < 3 - (3 - 0.6) && dailyNeed(st, hh) === 3, 'setup: the sum misses the need by a rounding error');
  feedHousehold(st, hh);
  assert(Math.abs(hh.larder[0].n - 97.6) < 1e-9 && hh.goods.meals === 0, 'the day was eaten whole');
  assert.strictEqual(hh.hungryDays, 0, 'fed from meals and the larder: no hungry day');
}
{
  // VB-259: a ration is only the unit; the foods table names every food, and the cook makes meals by a food's worth
  const { FOODS } = VB['sim/goods'],
    S = VB['sim/stores'];
  for (const k of ['grain', 'meat', 'salt meat', 'milk', 'butter'])
    assert(FOODS[k] && FOODS[k].worth > 0, `FOODS has ${k}`);
  assert(
    FOODS.grain.keeps === null && FOODS.grain.source === 'grain' && !FOODS.grain.raw,
    'grain: no shelf life, its own source, cooked',
  );
  const st = fresh(),
    hh = st.households[0],
    worth = FOODS.grain.worth;
  hh.goods.meals = 0;
  hh.grain = { barley: 10 };
  try {
    FOODS.grain.worth = 2;
    S.cook(st, hh, 'grain', 3);
  } finally {
    FOODS.grain.worth = worth;
  }
  assert(
    Sim.grainOf(hh) === 7 && hh.goods.meals === 6,
    `cooking reads the table: ${Sim.grainOf(hh)} grain, ${hh.goods.meals} meals`,
  );
  assert.throws(() => S.cook(st, hh, 'milk', 1), /cannot hold/, 'only stored foods are cooked');
}
console.log('meals ok');

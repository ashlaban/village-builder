// @suite integration
// Meals: meals are eaten first, grain covers a missed cook (uncooked, at a penalty: tests/pot.js), the cook makes the next meal (of the seed a short
// household would eat too, VB-388) and may leave other work after 14:00. On the small islands (VB-854).
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const { scenario } = require('./lib/probe.js');
const { setClock } = require('./lib/clock.js');
const { feedHousehold, dailyNeed, seedReserve } = VB['sim/hunger'],
  { refreshJobs } = VB['sim/jobs'],
  { complete, start } = VB['sim/agents'];
const { DAY, cal } = VB['sim/rules'];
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
  // meals are eaten before grain; a household whose cook was busy all day still eats from grain; with nothing it is short
  const st = fresh(),
    hh = st.households[0];
  setup(st, hh);
  const need = dailyNeed(st, hh);
  hh.goods.meals = need;
  hh.grain = { barley: 50 };
  feedHousehold(st, hh);
  assert(Math.abs(hh.goods.meals) < 1e-9 && Sim.grainOf(hh) === 50 && hh.hungryDays === 0, 'meals first');
  hh.goods.meals = 0;
  hh.cookDay = -1;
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
  // the cook turns grain into the meals still missing, keeping the seed reserve
  const st = fresh(),
    hh = st.households[0],
    f = st.farmsteads[hh.farmstead];
  setup(st, hh);
  const need = dailyNeed(st, hh),
    cook = st.agents[hh.members.find((m) => st.pawns[m].role === 'wife')];
  hh.goods.meals = need / 2;
  hh.grain = { barley: 100 };
  hh.cookDay = -1;
  const c = cal(st.t),
    j = { kind: 'cook', farm: f, key: 'k', done: 0, claims: [cook.id] };
  st.jobs.set('k', j);
  cook.job = j;
  complete(st, cook);
  assert(
    Math.abs(hh.goods.meals - need) < 1e-9 &&
      Math.abs(Sim.grainOf(hh) - (100 - (need / 2) * st.ECON.unground)) < 1e-9 &&
      hh.cookDay === c.day,
    'cooked up to the next meal, from grain unground (VB-009)',
  );
  hh.goods.meals = 0;
  hh.grain = { barley: 0.2 };
  hh.cookDay = -1;
  st.jobs.set('k', j);
  complete(st, cook);
  assert(Math.abs(hh.goods.meals - 0.2 / st.ECON.unground) < 1e-9 && Sim.grainOf(hh) === 0, 'only the grain there is');
  VB['sim/projectplans'].makeProject(st, 'household', hh.id, VB['sim/fieldplans'].fieldProject(st, hh, f.house));
  hh.goods.meals = 0;
  hh.grain = { barley: seedReserve(st, hh) };
  st.pawns[hh.members[0]].health = VB['sim/rules'].HEALTH.seedBelow - 1; // Kim 8 Dec: seed is eaten only when someone is starving
  st.jobs.set('k', j);
  complete(st, cook);
  // VB-388: the seed a short household would eat is cooked (the larder and fresh food first), the rest of the reserve kept
  const seed = seedReserve(st, hh),
    other = hh.larder.reduce((s, l) => s + l.n, 0) + VB['sim/pot'].freshHeld(st, hh),
    want = Math.max(0, need - other);
  assert(
    seed > need &&
      Math.abs(hh.goods.meals - want) < 1e-9 &&
      Math.abs(Sim.grainOf(hh) - (seed - want * st.ECON.unground)) < 1e-9,
    `the seed the meal would eat is cooked: ${hh.goods.meals} of ${want}`,
  );
  hh.goods.meals = 0;
  hh.grain = { barley: seed };
  hh.larder.push({ kind: 'salt meat', n: need, until: st.t + 40 * DAY });
  st.jobs.set('k', j);
  complete(st, cook);
  assert.strictEqual(hh.goods.meals, 0, 'seed is not cooked while the larder covers the day');
}
{
  // from 14:00 a household short of meals calls its best cook off other work; the job it leaves keeps its progress
  // VB-2093: a household with no herd, whose fodder would come before the cook
  const st = fresh(),
    hh = st.households.find((h) => !h.herds.length && h.members.some((m) => st.pawns[m].role === 'wife')),
    f = st.farmsteads[hh.farmstead];
  setup(st, hh);
  setClock(st, Math.floor(st.t / DAY) * DAY + 14);
  st.jobs.clear();
  const c = cal(st.t),
    mate = hh.members.filter((m) => st.pawns[m].role === 'wife')[0],
    a = st.agents[mate];
  hh.goods.meals = 0;
  hh.grain = { barley: 100 };
  hh.cookDay = -1;
  const wood = {
    id: 99,
    key: 'wood:x',
    kind: 'wood',
    owner: { type: 'household', id: hh.id },
    site: st.villages[f.village].wood[0],
    done: 1.5,
    claims: [],
    posted: st.t,
    farm: f,
    live: true,
  };
  st.jobs.set(wood.key, wood);
  start(st, a, wood);
  a.path = null;
  a.leg = { kind: 'work', t: 0, x: a.x, y: a.y, seg: 0 };
  refreshJobs(st, c, true); // every holder reviewed: the cook's task is asked for, and the head calls its hand (VB-466)
  assert.strictEqual(a.job.kind, 'cook', 'the cook goes home to cook');
  assert.strictEqual(wood.claims.length, 0);
  assert.strictEqual(wood.done, 1.5);
  assert(st.jobs.has('wood:x'), 'the other job stays on the board');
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

// @suite integration
// The pot and fresh food (VB-119; design.md, Meals and Mixed meals): fish and gathered food are fresh, held in batches by day and lost past
// their 3 days, read when the store is next touched; the cook makes the next day's meals from fresh food, oldest first, then grain; a pot
// of 2 sources (each at least a fifth) goes 10% further, of 3 or more 20%; with no meals a household eats gathered food as it is and then
// grain uncooked, a ration of grain feeding 0.75 of a ration of need (VB-327); the meal
// cooks the seed a short household would eat (VB-388). Grain is cooked unground here, at ECON.unground grain a ration (VB-009; flour from
// the quern, 1 to 1, is tests/quern.js's).
const VB = require('./lib/load.js').loadModules({ patchable: true }),
  G = VB.gen,
  Sim = VB.sim,
  Stores = VB['sim/stores'],
  Pot = VB['sim/pot'];
const { ECON, DAY } = VB['sim/rules'],
  { FOODS } = VB['sim/goods'],
  { dailyNeed, feedHousehold } = VB['sim/hunger'];
const { moveClock } = require('./lib/clock.js'),
  { checkState } = require('./lib/invariants.js');
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('POT FAIL:', m);
  }
};
const near = (a, b, e = 1e-6) => Math.abs(a - b) < e;
const U = ECON.unground; // grain a ration, cooked unground (VB-009)
const { island, ROOMY } = require('./lib/probe.js'),
  world7 = island(7, ROOMY); // the roomy island (heirs needs its room), generated once (VB-862: the full map took 2 s)
// a household with no larder, fields growing (no seed held back), no project plan, and a known store
function home(grain = 1000) {
  // a copy of the island each time: seeding clears a wood tile for the founders' field in the world itself, so a second seed of the same
  // world would found a different household (here, after the landmarks were laid, 19 Dec 2026: one of three, not two)
  const st = Sim.seed(structuredClone(world7), 7, 'founders', null, { spring: true }),
    hh = st.households[0],
    f = st.farmsteads[hh.farmstead];
  for (const fd of f.fields) fd.stage = 'growing';
  VB['sim/projectplans'].dropAll(st, 'household', hh.id);
  hh.larder = [];
  hh.goods.meals = 0;
  hh.grain = { barley: grain };
  hh.hungryDays = 0;
  return { st, hh };
}
const grain = (hh) => Sim.grainOf(hh);
const spoiled = (hh, food) =>
  hh.totals.filter((x) => x.kind === 'spoilage' && x.good === food).reduce((s, x) => s - x.n, 0);

// --- the table
check(
  FOODS.fish.keeps === 3 && FOODS.fish.source === 'fish' && FOODS.fish.held === 'fresh' && !FOODS.fish.raw,
  'fish: fresh, 3 days, cooked',
);
check(
  FOODS.gathered.keeps === 3 &&
    FOODS.gathered.source === 'gathered' &&
    FOODS.gathered.held === 'fresh' &&
    FOODS.gathered.raw,
  'gathered food: fresh, 3 days, may be eaten as it is',
);
check(
  FOODS.grain.source === 'grain' &&
    FOODS.meat.held === 'larder' &&
    FOODS.milk.held === 'larder' &&
    FOODS['dried fish'].source === 'fish',
  'grain one source; milk and meat in the larder; dried fish the source fish',
);
check(
  ECON.pot[2] === 0.9 && ECON.pot[3] === 0.8 && ECON.potShare === 0.2,
  'pots of 2 and 3 sources: 0.9 and 0.8 of the food; a source at a fifth',
);

// --- grain only, and grain with fish at a quarter of the pot, 12 days: the second uses 10% less food
function run(fishShare) {
  const { st, hh } = home(),
    need = dailyNeed(st, hh),
    g0 = grain(hh);
  let fish = 0,
    sources = 0;
  for (let d = 0; d < 12; d++) {
    if (fishShare) {
      const n = fishShare * 0.9 * need;
      Pot.putFresh(st, hh, 'fish', n, 'catch');
      fish += n;
    }
    sources = Pot.pot(st, hh, need - hh.goods.meals);
    feedHousehold(st, hh);
    moveClock(st, DAY);
  }
  check(hh.hungryDays === 0 && near(hh.goods.meals, 0, 1e-6), `${fishShare}: fed every day from meals`);
  return { food: (g0 - grain(hh)) / U + fish - Pot.freshHeld(st, hh), need, sources }; // in rations: grain at U a ration
}
const plain = run(0),
  mixed = run(0.25);
check(
  plain.sources === 1 && near(plain.food, 12 * plain.need),
  `grain only: 12 days of need (${plain.food} for ${12 * plain.need})`,
);
check(
  // each run reads its own need: seeding the shared island twice need not give the same household (the first seeding clears its woods)
  mixed.sources === 2 && near(mixed.food, 0.9 * 12 * mixed.need),
  `grain and fish: 10% less food (${mixed.food} against ${12 * mixed.need})`,
);

// --- three sources go 20% further; a food under a fifth of the pot is not a source
{
  const { st, hh } = home(),
    need = dailyNeed(st, hh);
  Pot.putFresh(st, hh, 'fish', 0.3 * 0.8 * need, 'catch');
  Pot.putFresh(st, hh, 'gathered', 0.3 * 0.8 * need, 'gathering');
  const g0 = grain(hh),
    k = Pot.pot(st, hh, need);
  check(
    k === 3 &&
      near(hh.goods.meals, need) &&
      near(g0 - grain(hh), 0.4 * 0.8 * need * U) &&
      near(Pot.freshHeld(st, hh), 0),
    `3 sources: ${k}, a fifth less food`,
  );
}
{
  const { st, hh } = home(),
    need = dailyNeed(st, hh);
  Pot.putFresh(st, hh, 'fish', 0.1 * need, 'catch');
  const g0 = grain(hh),
    k = Pot.pot(st, hh, need);
  check(
    k === 1 && near(hh.goods.meals, need) && near(g0 - grain(hh), 0.9 * need * U),
    `fish at a tenth is not a source (${k})`,
  );
}

// --- the oldest batch goes in first; past its 3 days a batch is lost when the store is next touched, and the loss is in the ledger
{
  const { st, hh } = home();
  Pot.putFresh(st, hh, 'fish', 1, 'catch');
  moveClock(st, DAY);
  Pot.putFresh(st, hh, 'fish', 2, 'catch');
  Pot.putFresh(st, hh, 'fish', 1, 'catch');
  check(hh.fresh.length === 2 && hh.fresh[1].qty === 3, "a day's catches are one batch");
  Pot.pot(st, hh, 0); // nothing wanted: nothing cooked
  check(near(Pot.freshHeld(st, hh), 4) && hh.goods.meals === 0, 'a pot of nothing takes nothing');
  Pot.takeFresh(st, hh, 1.5, 'cooking');
  check(hh.fresh.length === 1 && near(hh.fresh[0].qty, 2.5), 'the oldest batch first');
  moveClock(st, 3 * DAY);
  check(near(Pot.freshHeld(st, hh), 2.5) && spoiled(hh, 'fish') === 0, 'good on its third day');
  moveClock(st, DAY);
  check(
    near(Pot.freshHeld(st, hh), 0) && hh.fresh.length === 1,
    'read as lost on its fourth day, before anything touches it',
  );
  feedHousehold(st, hh);
  check(
    hh.fresh.length === 0 && near(spoiled(hh, 'fish'), 2.5),
    `lost and noted when the meal touches the store (${spoiled(hh, 'fish')})`,
  );
}
{
  // a batch a day, each kept its food's keeping (sim/goods, VB-683): with a longer shelf life, none is lost early (no cap on batches)
  const { st, hh } = home(),
    keeps = FOODS.fish.keeps;
  try {
    FOODS.fish.keeps = 20;
    for (let d = 0; d < 6; d++) {
      Pot.putFresh(st, hh, 'fish', 1, 'catch');
      moveClock(st, DAY);
    }
  } finally {
    FOODS.fish.keeps = keeps;
  }
  check(hh.fresh.length === 6 && near(spoiled(hh, 'fish'), 0), `${hh.fresh.length} batches, none lost`);
}

// --- no meals: gathered food is eaten as it is, then grain uncooked at ECON.uncooked; a household that misses its cooking for 3 days uses
// 25% more grain on those days
check(ECON.uncooked === 0.75, 'uncooked grain: a ration feeds 0.75');
{
  const { st, hh } = home(),
    need = dailyNeed(st, hh),
    g0 = grain(hh);
  for (let d = 0; d < 3; d++) {
    feedHousehold(st, hh);
    moveClock(st, DAY);
  }
  check(
    hh.hungryDays === 0 && near(g0 - grain(hh), (3 * need) / 0.75),
    `3 days uncooked: ${g0 - grain(hh)} grain for ${3 * need} of need`,
  );
  const raw = hh.totals.find((x) => x.kind === 'raw' && x.good === 'grain');
  check(raw && raw.count === 3, 'each day eaten raw is counted');
  const g1 = grain(hh);
  for (let d = 0; d < 3; d++) {
    Pot.pot(st, hh, need - hh.goods.meals);
    feedHousehold(st, hh);
    moveClock(st, DAY);
  }
  check(near(g1 - grain(hh), 3 * need * U), 'cooked again, unground: ECON.unground grain a ration of need');
}
{
  const { st, hh } = home(),
    need = dailyNeed(st, hh),
    g0 = grain(hh);
  Pot.putFresh(st, hh, 'gathered', need / 2, 'gathering');
  Pot.putFresh(st, hh, 'fish', need, 'catch');
  feedHousehold(st, hh);
  check(
    near(Pot.freshHeld(st, hh, 'gathered'), 0) &&
      near(Pot.freshHeld(st, hh, 'fish'), need) &&
      near(g0 - grain(hh), need / 0.75 / 2),
    'gathered food eaten as it is, at no penalty, before raw grain; fish is not eaten uncooked',
  );
}
{
  // short of everything: the meal takes what there is, grain at its raw rate, and the day is hungry
  const { st, hh } = home(0),
    need = dailyNeed(st, hh);
  hh.grain = { barley: need / 2 };
  Pot.putFresh(st, hh, 'gathered', need / 4, 'gathering');
  feedHousehold(st, hh);
  check(hh.hungryDays === 1 && grain(hh) === 0 && near(Pot.freshHeld(st, hh), 0), 'short: all eaten, a hungry day');
}

// --- the seed a short household eats is cooked (VB-388): the day's meal cooks it, not at the raw rate
{
  const { st, hh } = home(0),
    f = st.farmsteads[hh.farmstead],
    need = dailyNeed(st, hh);
  VB['sim/projectplans'].makeProject(st, 'household', hh.id, VB['sim/fieldplans'].fieldProject(st, hh, f.house)); // a new field's seed held back
  const seed = VB['sim/hunger'].seedReserve(st, hh);
  hh.grain = { barley: seed };
  hh.fresh = [];
  st.pawns[hh.members[0]].health = VB['sim/rules'].HEALTH.seedBelow - 1; // Kim 8 Dec: seed is eaten only when someone is starving
  Stores.put(st, hh, 'wood', 8, 'plot');
  const told = () => st.record.filter((e) => e.kind === 'seedEaten').length;
  check(seed > need, 'the seed kept back is more than a day eats');
  feedHousehold(st, hh, 1);
  check(
    hh.hungryDays === 0 && near(hh.goods.meals, 0) && near(grain(hh), seed - need * U),
    `the day's seed is eaten cooked, none at the raw rate: ${seed - grain(hh)} seed`,
  );
  check(told() === 1, 'the unsown fields told');
  // no wood: the same day eats its seed raw; a larder that covers the day: no seed
  Stores.take(st, hh, 'wood', Stores.heldOf(hh, 'wood'), 'plot');
  st.pawns[hh.members[0]].health = VB['sim/rules'].HEALTH.seedBelow - 1;
  hh.grain = { barley: seed };
  feedHousehold(st, hh, 1);
  check(near(grain(hh), seed - need / 0.75), `with no wood it is eaten uncooked: ${seed - grain(hh)} seed`);
  Stores.put(st, hh, 'wood', 8, 'plot');
  hh.grain = { barley: seed };
  hh.larder = [{ kind: 'salt meat', n: 2 * need, until: st.t + 40 * DAY }];
  feedHousehold(st, hh, 1);
  check(near(grain(hh), seed), 'a larder that covers the day: no seed cooked');
}

// --- a run: fish and gathered food go into pots, the state keeps its invariants
{
  const st = Sim.seed(world7, 7, 'heirs', null, { spring: true });
  const pots = [0, 0, 0, 0],
    pot = Pot.cookMeal;
  Pot.cookMeal = (...a) => {
    const k = pot(...a);
    pots[Math.min(k, 3)]++;
    return k;
  };
  try {
    Sim.advance(st, 36 * DAY);
  } finally {
    Pot.cookMeal = pot;
  }
  const bad = checkState(st);
  check(!bad.length, 'invariants: ' + bad.slice(0, 3).join('; '));
  check(pots[2] + pots[3] > 0, `mixed pots by the autumn: ${pots.join(', ')}`);
}
if (failed) {
  console.error(`pot: ${failed} failed`);
  process.exit(1);
}
console.log('pot ok');

// @suite integration
// Mining a vein (VB-736, sim/dig): every vein is known to all (Kim, 21 Dec), and rock ore is dug from it, each load by
// fire-setting with firewood from the pile (MINE: 3 hours and 1 unit at the surface, 6 and 1.5 once the tile is half spent), into the
// household's ore heap by kind (sim/stores). Rock iron ore is wanted up to a bloom's loads and smelts at 3 loads a bloom against bog ore's
// 4 (sim/goods ORE, sim/ironwork); copper, tin and lead-silver wait for the furnace (VB-738): not wanted, though a task of the plan digs them.
// Populous at seed 9 on the small island of tests/lib/probe.js, with a vein laid by hand beside a farm.
const VB = require('../src/load.js'),
  Sim = VB.sim,
  { island } = require('./lib/probe.js'),
  D = VB['sim/dig'],
  I = VB['sim/ironwork'],
  Stores = VB['sim/stores'];
const { setTools } = require('./lib/tools.js');
const trip = require('./lib/trip.js');
const { KINDS } = VB['sim/kinds'],
  { DAY } = VB['sim/rules'];
const { DEPOSIT } = VB['world/geology'];
const { checkState } = require('./lib/invariants.js');
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('MINE FAIL:', m);
  }
};
const K = KINDS.dig,
  { MINE } = D;
check(
  MINE.deepHours > MINE.hours && MINE.deepWood > MINE.wood && MINE.deep > 0 && MINE.deep < 1,
  'fire-setting: a load deep in the pit takes more hours and more wood than one at the surface',
);
check(I.oreLoads('iron') < I.oreLoads('bog'), 'rock iron ore is richer than bog ore: fewer loads a bloom');

const w = island(9),
  st = Sim.seed(w, 9, 'populous');
const hh = st.households[st.liveHouseholds[0]],
  f = st.farmsteads[hh.farmstead];
// a tile beside the house the household may dig, with no deposit: the vein is laid there
const { dist } = VB['sim/hex'].bfs(w, f.house, 4, (j) => VB['sim/walking'].passable(w, j));
const t = [...dist.keys()].find((i) => i !== f.house && !w.deposit[i] && D.mayDig(st, hh, f, i));
check(t !== undefined, 'a free tile beside the farm');
const VEIN = 60000;
const lay = (kind, loads) => {
  w.deposit[t] = kind;
  w.depositLeft[t] = loads;
  if (w.depositFull) w.depositFull[t] = 0;
  if (w.dugDay) w.dugDay[t] = 0;
  w.vein[t] = VEIN;
  hh.digAt = undefined;
};
const posts = () => {
  const out = [];
  K.available(st, hh, f, null, (key, site, extra) => out.push({ key, site, ...extra }));
  return out;
};
const plenty = () => Stores.put(st, hh, 'wood', 30, 'plot');

// --- every vein is known (Kim, 21 Dec: veins are open knowledge): one laid is diggable at once
lay(DEPOSIT.IRON, 20);
plenty();
hh.ore = {};
check(D.digWhy(st, hh, f, t) === null, `a vein laid: ${D.digWhy(st, hh, f, t)}`);

// --- no iron wanted (sound tools): no rock ore is dug, there being no smelting to take it
hh.ore = { bog: D.DIG.stock };
setTools(hh, 1);
hh.metal.iron = 0;
hh.digAt = undefined;
check(VB['sim/targets'].target(st, hh, 'ore/iron') === 0, 'iron not wanted: no rock ore wanted');
check(!posts().some((q) => q.site === t), 'iron not wanted: nothing posted at the vein');
// --- worn tools: iron is wanted, and rock iron ore up to a bloom's loads, at the surface's hours (the iron and ore steps the last review
// compiled are dropped, so the targets read the needs now, as sim/ironwork's own test does)
setTools(hh, 0.3);
{
  const S = st.plans.households.get(hh.id).season;
  for (const g of ['metal/iron', 'ore/iron']) {
    const i = S.findIndex((x) => x.what.target && x.what.target.good === g);
    if (i >= 0) S.splice(i, 1);
  }
}
hh.digAt = undefined;
check(D.stockOf('ore/iron') === I.oreLoads('iron'), 'the stock of rock iron ore is a bloom');
const p = posts().find((q) => q.site === t);
check(
  !!p && p.good === 'ore/iron' && p.hours / p.loads === MINE.hours, // several loads with a hand cart (VB-684)
  `wanted: a load posted at ${MINE.hours} hours (${JSON.stringify(p)})`,
);
{
  const j = { kind: 'dig', site: t, good: 'ore/iron', farm: f, owner: { type: 'household', id: hh.id } },
    wood0 = hh.goods.wood;
  st.t += DAY;
  trip(K, st, j, hh, f);
  check(
    hh.ore.iron === 1 && w.depositLeft[t] === 19 && Math.abs(hh.goods.wood - (wood0 - MINE.wood)) < 1e-9,
    `a load by fire-setting: ore ${hh.ore.iron}, tile ${w.depositLeft[t]}, wood ${wood0} -> ${hh.goods.wood}`,
  );
  // without the wood the rock does not crack
  const keep = hh.goods.wood;
  hh.goods.wood = 0.5;
  trip(K, st, j, hh, f);
  check(hh.ore.iron === 1 && w.depositLeft[t] === 19 && hh.goods.wood === 0.5, 'no wood: no load, the tile kept');
  hh.goods.wood = keep;
  // the pit goes down: below half of its first amount a load takes the deep hours and wood
  w.depositLeft[t] = 9;
  const c = D.cost(st, t);
  check(c.hours === MINE.deepHours && c.wood === MINE.deepWood, `half spent: ${JSON.stringify(c)}`);
  // at the stock no more is wanted
  hh.ore.iron = I.oreLoads('iron');
  hh.digAt = undefined;
  check(!posts().some((q) => q.site === t), 'a bloom of rock ore held: no more wanted');
}

// --- smelting: the richer ore first, 3 loads a bloom
{
  hh.ore = { iron: I.oreLoads('iron'), bog: I.oreLoads('bog') };
  check(I.smeltOre(hh) === 'iron', 'rock iron ore is smelted before bog ore');
  Stores.put(st, hh, 'charcoal', I.IRON.charcoal, 'charburn');
  const iron0 = hh.metal.iron || 0;
  check(I.smelted(st, hh) === 1, 'a smelting');
  check(
    hh.ore.iron === 0 && hh.ore.bog === I.oreLoads('bog') && (hh.metal.iron || 0) === iron0 + 1,
    `a bloom of 3 loads of rock ore: ${JSON.stringify(hh.ore)}`,
  );
  check(I.smeltOre(hh) === 'bog', 'then the bog ore');
}

// --- copper waits for the furnace: not wanted, but a task of the plan digs it
{
  lay(DEPOSIT.COPPER, 20);
  hh.ore = {};
  plenty();
  check(!posts().some((q) => q.site === t), 'copper is not wanted: nothing to smelt it');
  const j = { kind: 'dig', site: t, good: 'ore/copper', farm: f, owner: { type: 'household', id: hh.id } };
  trip(K, st, j, hh, f);
  check(!(hh.ore.copper > 0), 'a load not wanted is not dug');
}

// --- a save from before the ore heap: its bog ore, a counted good, moves into the heap on load (nothing vanishes)
{
  const h2 = st.households[st.liveHouseholds[1]];
  delete h2.ore;
  h2.goods.bogOre = 3;
  Stores.heapsLoaded(st);
  check(
    h2.ore && h2.ore.bog === 3 && h2.goods.bogOre === undefined,
    `an old save's bog ore: ${JSON.stringify(h2.ore)}`,
  );
}
{
  // the iron and ore steps were dropped from the plan above on purpose, so the plan's targets lack them: not this check's concern
  const bad = checkState(st).filter((m) => /ore|digAt|deposit|wood/.test(m) && !/targets on its goods/.test(m));
  check(bad.length === 0, 'invariants: ' + bad.slice(0, 3).join('; '));
}
if (failed) {
  console.error(`mine: ${failed} failed`);
  process.exit(1);
}
console.log('mine: a vein is dug by fire-setting, deeper slower; rock iron smelts at 3 loads a bloom');

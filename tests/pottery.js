// @suite integration
// Pots (VB-366, sim/pottery): a firing takes a load of clay and one of wood and gives POTS.load pots; pots halve the grain store's loss
// in proportion to the store they cover; a quarter break a year; a pot is worth 3 rations. Populous at seed 8 on the small island.
const VB = require('../src/load.js'),
  Sim = VB.sim,
  { island } = require('./lib/probe.js'),
  P = VB['sim/pottery'];
const { KINDS, ASK } = VB['sim/kinds'],
  Stores = VB['sim/stores'],
  Goods = VB['sim/goods'];
const { checkState } = require('./lib/invariants.js');
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('POTTERY FAIL:', m);
  }
};
const { POTS } = P;
const K = KINDS.fire;
check(
  K &&
    K.hours === POTS.hours &&
    K.hands === 1 &&
    K.craft === 'pottery' &&
    ASK.farmAfterPlans.some((e) => e[0] === 'fire'),
  'fire: four hours, one hand, pottery, asked at the farm',
);
check(Goods.goodOf('pot') && VB['sim/norms'].norm('worth', 'pot') === 3, 'a pot is worth 3 rations');
const st = Sim.seed(island(8), 8, 'populous');
const hh = st.liveHouseholds.map((id) => st.households[id]).find((h) => h.farmstead !== null);
const f = st.farmsteads[hh.farmstead];
const posted = () => {
  let n = 0;
  K.available(st, hh, f, { season: 0 }, () => n++);
  return n;
};
P.potInUse(st, hh); // a sound cooking pot in use, and its spare (VB-2216: a firing makes the cooking pots lacking first; tests/cookpot.js)
Stores.put(st, hh, 'cookpot', P.COOKPOT.spare, 'plot');
hh.goods.clay = 0;
check(posted() === 0, 'no clay, no firing posted');
hh.goods.clay = 2;
Stores.put(st, hh, 'wood', 2, 'plot');
check(posted() === 1, 'clay and wood: posted');
check(
  P.fired(st, hh) === POTS.load && hh.goods.pot === POTS.load && hh.goods.clay === 1,
  'a firing: 4 pots for a load of clay',
);
hh.goods.pot = POTS.want;
check(posted() === 0, 'at POTS.want pots none is posted');
hh.goods.pot = 0;
check(P.saved(st, hh) === 0, 'no pots save nothing');
for (const k of Object.keys(hh.grain)) hh.grain[k] = 0;
hh.grain.barley = 600;
hh.goods.pot = 10;
check(Math.abs(P.saved(st, hh) - POTS.save) < 1e-9, 'pots covering the store save half');
hh.goods.pot = 5;
check(Math.abs(P.saved(st, hh) - POTS.save * 0.5) < 1e-9, 'half covered, a quarter saved');
hh.goods.pot = 8;
P.breakAll(st);
check(hh.goods.pot === 6, 'a quarter of the pots break');
check(checkState(st).length === 0, 'the state holds');
if (failed) process.exit(1);
console.log('pottery: ok');

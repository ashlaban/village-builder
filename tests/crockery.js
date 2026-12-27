// @suite integration
// Household crockery (VB-2226, sim/crockery; design.md, Household crockery): a household eats from a wooden set or a clay one; clay lasts
// twice as long and alone gives the pot's variety, less illness and a little standing; wood is carved at home by every household, clay
// fired where there is clay and ordered where there is none. Populous at seed 8 on the small island.
const VB = require('../src/load.js'),
  Sim = VB.sim,
  { island } = require('./lib/probe.js'),
  C = VB['sim/crockery'];
const { KINDS } = VB['sim/kinds'],
  Stores = VB['sim/stores'],
  T = VB['sim/targets'];
const { checkState } = require('./lib/invariants.js');
const near = (a, b) => Math.abs(a - b) < 1e-9;
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('CROCKERY FAIL:', m);
  }
};
const { CROCKERY, GOOD } = C,
  { COOKPOT } = VB['sim/pottery'];
const st = Sim.seed(island(8), 8, 'populous');
const hh = st.liveHouseholds.map((id) => st.households[id]).find((h) => h.farmstead !== null);
const f = st.farmsteads[hh.farmstead];
const posted = (kind) => {
  let n = 0;
  KINDS[kind].available(st, hh, f, { season: 0 }, () => n++);
  return n;
};
// the start: a sound wooden set, read without a draw or a change until it is used
check(C.eatsFrom(st, hh) === 'wood' && hh.crockery === undefined, 'a household never read eats from wood');
check(C.inUse(st, hh) === 'wood' && hh.crockery.wood.grade === 1, 'a sound wooden set at the start');
check(CROCKERY.life.clay > CROCKERY.life.wood, 'clay lasts longer');
// what the meals go: all of it and varied only from a pot into clay
check(C.mealsGo(st, hh, true) === 1, 'a pot and wood: the food whole, no variety');
check(C.mealsGo(st, hh, false) === COOKPOT.waste, 'no pot and wood: improvised');
Stores.put(st, hh, 'wood', 4, 'plot');
check(posted('carve') === 0, 'with a wooden set none is carved');
hh.crockery.wood.end = st.t - 1;
check(C.inUse(st, hh) === null && C.mealsGo(st, hh, true) === CROCKERY.waste, 'nothing to eat from: some is wasted');
check(posted('carve') === 1, 'so bowls are carved');
C.carved(st, hh);
check(C.inUse(st, hh) === 'wood', 'and eaten from');
// clay: fired at home where the head wants it, put to use beside the wood
Stores.take(st, hh, 'clay', Stores.heldOf(hh, 'clay'), 'plot');
check(posted('fireware') === 0, 'no clay, no firing');
const before = VB['sim/deal'].needValue(st, hh, GOOD, 1);
check(before > VB['sim/norms'].norm('worth', GOOD), `the first clay set is worth more than its price (${before})`);
Stores.put(st, hh, 'clay', 3, 'plot');
check(posted('fireware') === 1, 'clay and wood in store: crockery is fired');
C.firedWare(st, hh);
check(C.inUse(st, hh) === 'clay' && Stores.heldOf(hh, GOOD) === 0, 'a clay set is eaten from at once');
C.firedWare(st, hh);
check(C.setsHeld(st, hh) === 1 + CROCKERY.spare && posted('fireware') === 0, 'one in use and a spare: enough');
check(C.mealsGo(st, hh, true) === 0, 'a pot and clay: varied meals');
check(VB['sim/deal'].needValue(st, hh, GOOD, 1) === 0, 'a third set is worth nothing');
// its bonuses: standing for the holder, less illness
{
  const holder = st.pawns[hh.holder],
    part = () => VB['sim/society'].standingParts(st, holder).find((x) => x[0] === 'Clay on the table'),
    sick = () => VB['sim/registry'].value(st, 'illness.incidence', holder);
  check(part() && part()[1] === CROCKERY.standing, 'clay gives standing');
  const well = sick() / CROCKERY.sick; // what the farm's water alone leaves of it
  check(near(sick(), CROCKERY.sick * VB['sim/water'].illness(st, holder)), 'and less illness');
  // the set broken, its spare takes its place; the spare broken, the household eats from wood
  hh.crockery.clay.end = st.t - 1;
  check(C.eatsFrom(st, hh) === 'clay' && C.inUse(st, hh) === 'clay' && C.setsHeld(st, hh) === 1, 'the spare set out');
  hh.crockery.clay.end = st.t - 1;
  check(C.inUse(st, hh) === 'wood' && !part() && near(sick(), well), 'back to wood: no bonus');
}
// a made good: no clay in reach, it is ordered; its best grade is put to use
{
  hh.digAt = { house: f.house, year: 0, clay: -1, 'ore/bog': -1, 'ore/iron': -1, peat: -1, far: false };
  check(T.bounds(st, hh, GOOD)[1] === 1 + CROCKERY.spare, 'no clay: nothing beyond its need');
  VB['sim/asks'].review(st, hh);
  check(
    VB['sim/asks'].openOf(st, GOOD).some((a) => a.household === hh.id && a.n === 1 + CROCKERY.spare),
    'it asks for two clay sets',
  );
  hh.digAt.clay = f.house;
  check(T.bounds(st, hh, GOOD)[1] > 1 + CROCKERY.spare, 'clay in its ground: it may fire for others');
  delete hh.digAt;
  st.asks = { open: {}, tally: {} };
  for (const grade of [0, 3]) Stores.put(st, hh, GOOD, 1, { kind: 'plot', grade });
  C.inUse(st, hh);
  check(hh.crockery.clay.grade === 3 && hh.claysets.join() === '1,0,0,0,0', 'the finest is eaten from first');
}
// a set made after the one in use broke starts its life as it is made
{
  hh.claysets = undefined;
  hh.crockery.clay.end = st.t - CROCKERY.life.clay * 50;
  C.setsMade(st, hh, 1);
  check(hh.crockery.clay && hh.crockery.clay.end > st.t && Stores.heldOf(hh, GOOD) === 0, 'a new set, whole from now');
}
check(checkState(st).length === 0, 'the state holds: ' + checkState(st).slice(0, 3).join('; '));
if (failed) {
  console.error(`crockery: ${failed} failed`);
  process.exit(1);
}
console.log('crockery ok: wood carved, clay fired or ordered, variety, health and standing from clay alone');

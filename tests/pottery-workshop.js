// @suite integration
// The pottery (VB-2217, sim/potter; design.md, The pottery): a workshop at a farm, begun by a head whom the orders made of it repay;
// a firing there holds more pieces a load of clay and an hour than the pit's, and its wheel makes them better, so the orders go to it.
const VB = require('../src/load.js'),
  Sim = VB.sim,
  { island } = require('./lib/probe.js'),
  W = VB['sim/potter'],
  S = VB['sim/workshops'],
  P = VB['sim/pottery'],
  C = VB['sim/crockery'];
const { KINDS } = VB['sim/kinds'],
  Stores = VB['sim/stores'],
  Records = VB['sim/facilityrecords'],
  T = VB['sim/targets'];
const { checkState } = require('./lib/invariants.js');
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('POTTERY WORKSHOP FAIL:', m);
  }
};
const { POTTERY, POTS } = P;
const st = Sim.seed(island(8), 8, 'populous');
const hh = st.liveHouseholds.map((id) => st.households[id]).find((h) => h.farmstead !== null);
const f = st.farmsteads[hh.farmstead],
  plan = st.plans.households.get(hh.id);
const posted = (kind) => {
  const out = [];
  KINDS[kind].available(st, hh, f, { season: 0 }, (key, site, extra) => out.push(extra));
  return out;
};
const placed = (goods) => {
  plan.placed = { year: 0, goods, heard: 1 };
  VB['sim/seasonal'].goodTargets(st, plan, hh);
};
const hold = (good, n) => {
  Stores.take(st, hh, good, Stores.heldOf(hh, good), 'plot');
  Stores.put(st, hh, good, n, 'plot');
};
hh.digAt = { house: f.house, year: 0, clay: f.house, 'ore/bog': -1, 'ore/iron': -1, peat: -1, far: false };
P.potInUse(st, hh);
// the head's reckoning: nothing without orders, not for a pot or two, but for a good many
const gain = () => S.gainOf(st, hh, f, S.SHOPS.get('pottery')),
  row = () => S.workshopsView(st, hh.id).find((x) => x.what === 'pottery');
check(gain() === 0 && !row().repays, 'no orders: no pottery');
placed({ cookpot: 1 });
check(gain() > 0 && !row().repays, 'a pot ordered does not repay one');
placed({ cookpot: 10, [C.GOOD]: 6 });
check(row().repays, 'a year of many orders does');
// what the orders pay counts at the price agreed (VB-2219: a buyer who could make its own pays less than custom)
const unpaid = gain();
plan.placed.pay = { cookpot: 10, [C.GOOD]: 24 };
check(gain() > unpaid, 'orders that pay more bring more');
delete plan.placed.pay;
hh.workshops = { pottery: gain() }; // as its head reckons it on its planning day
hold('stone/granite', 0);
check(S.wantsStone(st, hh), 'it gathers the stone it lacks');
Stores.put(st, hh, 'stone/granite', POTTERY.stone, 'plot');
hold('clay', POTTERY.clay);
check(row().lacks === null && !S.wantsStone(st, hh), 'with the loads home it may be begun');
{
  const why = Sim.command(st, {
    actor: hh.holder,
    verb: 'project',
    target: hh.id,
    args: { what: 'pottery' },
    source: 'pawn',
  });
  check(VB['sim/projects'].underWay(st, hh.id, 'pottery'), `begun by the verb project (${why})`);
  check(!row() && S.wantedNow(st, hh, 'pottery') === 0, 'one at a time');
  delete hh.workshops;
}
// standing: the farm fires at its kiln, not in the pit
Stores.put(st, hh, 'wood', 6, 'plot');
Stores.put(st, hh, 'clay', 1, 'plot'); // beside the loads the building holds back
check(posted('fire').length === 1 && posted('kilnfire').length === 0, 'before it stands the pit is fired');
const best = T.MADE.get('cookpot').skilled(st, hh),
  room = T.bounds(st, hh, 'cookpot')[1];
const fac = Records.ofFarm(st, f, 'pottery');
for (const p of VB['sim/projects'].projectsOf(st, 'household', hh.id).slice())
  if (p.what === 'pottery')
    (Records.raiseOn(st, p), VB['sim/events'].emit(st, 'stepDone', { type: 'household', id: hh.id, plan: p }));
check(fac.built !== null && P.workshop(st, f), 'the pottery stands');
check(T.MADE.get('cookpot').skilled(st, hh) > best, 'its wheel makes its ware better: it is asked first');
check(T.bounds(st, hh, 'cookpot')[1] > room, 'and it has room for more orders');
hold('clay', 2);
check(posted('fire').length === 0 && posted('fireware').length === 0, 'nothing in the pit');
const [job] = posted('kilnfire');
check(job && job.hours === W.hoursOf(POTTERY.pieces), 'a full kiln for the orders');
check(
  POTTERY.pieces / W.hoursOf(POTTERY.pieces) > POTS.load / POTS.hours && POTTERY.pack > POTS.load,
  'more pieces an hour and a load of clay than the pit',
);
const pots0 = P.potsHeld(st, hh);
W.kilnFired(st, hh, job, hh.holder);
check(P.potsHeld(st, hh) > pots0, 'cooking pots first');
check(Stores.heldOf(hh, 'clay') === 0, 'a full kiln takes its clay');
{
  // the clay kept for a bloomery (none in its own ground) is not fired: of three loads, one
  const was = [hh.digAt, hh.workshops],
    D = VB['sim/dig'];
  hh.digAt = { ...Object.fromEntries(D.DUG.map((g) => [g, -1])), house: f.house, year: 0, far: false };
  hh.workshops = { 'furnace/bloomery': 1 };
  const kept = D.clayKept(st, hh);
  hold('clay', kept + 1);
  check(kept > 0 && P.canFire(st, hh) && W.batch(st, hh).n <= POTTERY.pack, `clay kept: ${kept}, ${W.batch(st, hh).n}`);
  [hh.digAt, hh.workshops] = was;
}
hold('clay', 1);
check(W.batch(st, hh).n <= POTTERY.pack, 'one load of clay: a smaller firing');
delete hh.digAt;
delete plan.placed;
check(checkState(st).length === 0, 'the state holds: ' + checkState(st).slice(0, 3).join('; '));
if (failed) {
  console.error(`pottery workshop: ${failed} failed`);
  process.exit(1);
}
console.log('pottery workshop ok: begun for orders that repay it, a fuller kiln and a better hand');

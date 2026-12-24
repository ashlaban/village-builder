// @suite integration
// The iron cooking pot (VB-2229, sim/ironpot; design.md, The cooking pot's kinds): the head wants one by what a pot that lasts saves over
// its life, so where clay is out of reach; its iron is asked for after the tools'; the smith makes it of a bloom at the smithy, for its
// own household and to order, and is paid its hours. Populous at seed 1 on the small island.
const VB = require('../src/load.js'),
  Sim = VB.sim,
  { island } = require('./lib/probe.js'),
  P = VB['sim/ironpot'],
  I = VB['sim/ironwork'],
  Pottery = VB['sim/pottery'],
  Targets = VB['sim/targets'];
const { setTools } = require('./lib/tools.js');
const { KINDS } = VB['sim/kinds'],
  Stores = VB['sim/stores'],
  Records = VB['sim/facilityrecords'],
  Fair = VB['sim/fair'];
const { checkState } = require('./lib/invariants.js');
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('IRONPOT FAIL:', m);
  }
};
const near = (a, b) => Math.abs(a - b) < 1e-9;
const GOOD = 'cookpot/iron',
  IRON = 'metal/iron';
const st = Sim.seed(island(1), 1, 'populous');
const hs = st.liveHouseholds.map((id) => st.households[id]).filter((x) => x.farmstead !== null);
const hh = hs[0],
  f = st.farmsteads[hh.farmstead];
// the digging ground of household x as searched, with clay or without
const ground = (x, clay) => {
  const g = st.farmsteads[x.farmstead];
  x.digAt = {
    ...(x.digAt || Object.fromEntries(VB['sim/dig'].DUG.map((k) => [k, -1]))),
    house: g.house,
    clay: clay ? g.house : -1,
  };
};
// (the heads' reviews compiled their targets before the grounds were set: compiled again to the need now)
const recompile = (who) => {
  for (const x of st.plans.households.get(who.id).season)
    if (x.what.target && [GOOD, IRON].includes(x.what.target.good))
      x.what.target.level = Targets.need(st, who, x.what.target.good);
};
const posted = (who, g, season) => {
  const o = [];
  KINDS.ironpot.available(st, who, g, { season, day: 0, hour: 8 }, (key, site, x) => o.push({ key, site, ...x }));
  return o;
};

// --- the head's estimate: it pays where clay is out of reach, not where the household fires its own beside its house
ground(hh, false);
const far = P.ironpotWorth(st, hh);
check(P.ironpotPays(st, hh) && Targets.need(st, hh, GOOD) === 1, `no clay in reach: worth ${far.toFixed(0)}, it pays`);
ground(hh, true);
check(P.ironpotWorth(st, hh) < far && !P.ironpotPays(st, hh), `clay at the door: ${P.ironpotWorth(st, hh).toFixed(0)}`);

// --- the smith makes it at the smithy, of the client's iron, after its tools' iron, and is paid its hours
for (const fac of st.facilities) if (fac && fac.kind === 'smithy') Records.raze(st, st.farmsteads[fac.farm], 'smithy');
Records.seedOn(st, f, 'smithy');
const steps = (x) => VB['sim/hex'].hexSteps(st.w, f.house, st.farmsteads[x.farmstead].house),
  o = hs.find((x) => x !== hh && steps(x) <= I.SMITHY.reach);
check(o !== undefined, 'a neighbour within reach to check');
if (o) {
  const fo = st.farmsteads[o.farmstead];
  ground(o, true);
  const before = Targets.need(st, o, IRON);
  ground(o, false);
  recompile(o);
  check(near(Targets.need(st, o, IRON) - before, P.IRONPOT.iron), "a pot wanted: a bloom more than the tools'");
  Stores.put(st, o, 'grain', 50, 'harvest', { barley: 50 });
  setTools(o, 0.6); // mending to do: its iron comes first
  Stores.take(st, o, IRON, Stores.heldOf(o, IRON), 'plot');
  Stores.put(st, o, IRON, P.IRONPOT.iron, 'plot');
  check(!P.wantsMade(st, o), 'only a bloom, and tools to mend: the tools first');
  Stores.put(st, o, IRON, I.mendingNeed(st, o), 'plot');
  check(posted(o, fo, 3).length === 0, 'the neighbour makes nothing itself');
  check(
    posted(hh, f, 3).some((x) => x.key === `ironpot:h${hh.id}:for${o.id}` && x.client === o.id),
    "the smith posts the neighbour's pot at its forge",
  );
  const g = Stores.grainOf(hh),
    iron = Stores.heldOf(o, IRON);
  KINDS.ironpot.done(st, { client: o.id, farm: f }, hh, {}, hh.holder);
  check(
    o.ironpot && Stores.heldOf(o, GOOD) === 1 && near(iron - Stores.heldOf(o, IRON), 1),
    'its bloom is its pot, in use',
  );
  check(near(Stores.grainOf(hh) - g, P.IRONPOT.hours * I.smithRate()), "the smith's household paid its hours");
  check(Targets.need(st, o, 'cookpot') <= 1 && !Pottery.improvised(st, o), 'and it needs no new clay pot');
}

// --- a second pot is to spare, the one in use is not
{
  ground(hh, false);
  Stores.put(st, hh, GOOD, 2, 'plot');
  check(Fair.spare(st, hh, GOOD) === 1, `of two pots one is to spare: ${Fair.spare(st, hh, GOOD)}`);
}
check(checkState(st).length === 0, 'the state holds: ' + checkState(st).slice(0, 3).join('; '));
if (failed) {
  console.error(`ironpot: ${failed} failed`);
  process.exit(1);
}
console.log('ironpot ok: wanted where clay is out of reach, made to order after the tools, one in use kept');

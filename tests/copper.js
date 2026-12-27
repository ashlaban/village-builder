// @suite integration
// Copper and the copper kettle (VB-738, VB-739, sim/copper; design.md, The kettle; Kim, 22 Dec 2026): copper ore smelted at the furnace
// for copper into a bar; the smith beats a kettle from a bar at the smithy, for its own household and to order for those that bring their
// copper; a brewing with a kettle gives two barrels for 6 hours where one without gives a barrel for 4; the kettle wears through after
// about 30 years, the next held taking its place; the head wants one by what it saves over its life. Populous at seed 1 on the small island.
const VB = require('../src/load.js'),
  Sim = VB.sim,
  { island } = require('./lib/probe.js'),
  C = VB['sim/copper'],
  I = VB['sim/ironwork'];
const { KINDS } = VB['sim/kinds'],
  Stores = VB['sim/stores'],
  Records = VB['sim/facilityrecords'],
  Norms = VB['sim/norms'];
const { BREW, YEAR } = VB['sim/rules'];
const { checkState } = require('./lib/invariants.js');
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('COPPER FAIL:', m);
  }
};
const near = (a, b) => Math.abs(a - b) < 1e-9;
const { COPPER, KETTLE } = C;
const st = Sim.seed(island(1), 1, 'populous');
const hs = st.liveHouseholds.map((id) => st.households[id]).filter((x) => x.farmstead !== null);
const hh = hs[0],
  f = st.farmsteads[hh.farmstead];
const posted = (K, who, g, season) => {
  const o = [];
  K.available(st, who, g, { season, day: 0, hour: 8 }, (key, site, x) => o.push({ key, site, ...x }));
  return o;
};

// --- the kinds and the goods
check(
  KINDS.smeltcopper.hours === COPPER.smelt && KINDS.smeltcopper.craft === 'smelting',
  'smelting copper: its hours and craft',
);
check(KINDS.kettle.hours === KETTLE.hours && KINDS.kettle.craft === 'smithing', "beating a kettle: the smith's work");
check(Norms.norm('worth', 'kettle') > Norms.norm('worth', 'metal/copper'), 'a kettle is worth more than its bar');

// --- the head's estimate: by custom with no year of brewing, by the hours it saves over its life with one
check(C.kettleWorth(st, hh) === Norms.norm('worth', 'kettle') && !C.kettlePays(st, hh), 'no brewing reckoned: custom');
// a large brewer: enough barrels a year that the hours saved pay the precious kettle's price (Kim, 22 Dec 2026)
const perBarrel = (BREW.hours - KETTLE.brewHours / KETTLE.barrels) * VB['sim/crops'].landRate() * (KETTLE.life / YEAR),
  BIG = Math.ceil(Norms.norm('worth', 'kettle') / perBarrel) + 1;
hh.brews = [Math.floor(st.t / YEAR), BIG, 0];
// (the head's review compiled its targets before it brewed; compiled again here to the need now)
const uncompiled = (who) => {
  for (const x of st.plans.households.get(who.id).season)
    if (x.what.target && /kettle|copper/.test(x.what.target.good))
      x.what.target.level = VB['sim/targets'].need(st, who, x.what.target.good);
};
uncompiled(hh);
const saves = BIG * perBarrel + VB['sim/finery'].prideOf(st, hh);
check(near(C.kettleWorth(st, hh), saves), `${BIG} barrels a year: worth ${saves.toFixed(1)} rations over its life`);
check(C.kettlePays(st, hh), 'and so it pays');
check(
  VB['sim/deal'].needValue(st, hh, 'kettle', 1) > Norms.norm('worth', 'kettle'),
  'the first kettle is worth more than its price',
);

// the barrels it reckons by are of last year or this: none of a tally left from before that
{
  const was = hh.brews,
    y = Math.floor(st.t / YEAR),
    worth = (...T) => ((hh.brews = T), C.kettleWorth(st, hh));
  check(near(worth(y - 1, 2, 6), worth(y, 0, 2)), "before the year's first brewing, last year's barrels");
  check(near(worth(y, 1, 6), worth(y, 6, 0)), "last year's where that is more");
  check(worth(y - 5, 6, 4) === Norms.norm('worth', 'kettle'), "a house that stopped brewing: custom's worth");
  hh.brews = was;
}

// --- brewing: a barrel for BREW.hours without one; with one, KETTLE.barrels for KETTLE.brewHours
const spare = 10 * BREW.grain;
check(C.brewing(st, hh, spare).barrels === 1 && C.brewing(st, hh, spare).hours === BREW.hours, 'no kettle: a barrel');
Stores.put(st, hh, 'kettle', 1, 'plot');
check(
  C.inUse(st, hh) && hh.kettle.end === st.t + KETTLE.life && hh.kettle.grade === 1,
  'a sound kettle held is put to use, to wear through in its life',
);
const B = C.brewing(st, hh, spare);
check(B.barrels === KETTLE.barrels && B.hours === KETTLE.brewHours, 'a kettle: two barrels in six hours');
check(C.brewing(st, hh, BREW.grain).barrels === 1, "with a barrel's grain only, a barrel");
{
  Stores.put(st, hh, 'grain', 5 * spare, 'harvest', { barley: 5 * spare });
  const ale = Stores.aleOf(st, hh),
    was = hh.brews[1];
  KINDS.brew.done(st, { kind: 'brew', hours: KETTLE.brewHours }, hh);
  check(Stores.aleOf(st, hh) === ale + KETTLE.barrels, `a kettle's brewing: ${Stores.aleOf(st, hh) - ale} barrels`);
  check(hh.brews[1] === was + KETTLE.barrels, 'counted on the tally the head reckons by');
  const k = hh.kettle;
  delete hh.kettle;
  const kettles = hh.kettles;
  hh.kettles = undefined;
  KINDS.brew.done(st, { kind: 'brew', hours: KETTLE.brewHours }, hh);
  check(Stores.aleOf(st, hh) === ale + KETTLE.barrels + 1, 'the kettle gone before the brewing ends: a barrel');
  [hh.kettle, hh.kettles] = [k, kettles];
  KINDS.brew.done(st, { kind: 'brew' }, hh);
  check(Stores.aleOf(st, hh) === ale + KETTLE.barrels + 2, "a brewing posted without the kettle's hours: a barrel");
}

// --- wear: worn through, it is taken out; the next held takes its place from the hour the first wore through
{
  Stores.put(st, hh, 'kettle', 1, { kind: 'plot', grade: 3 });
  const end = st.t - 10;
  hh.kettle.end = end;
  check(C.hasKettle(st, hh) && C.kettlesHeld(st, hh) === 1, 'one worn through and one behind it: still a kettle');
  const life3 = KETTLE.life * VB['sim/workmanship'].WORKMANSHIP.life[3];
  check(
    C.inUse(st, hh) && hh.kettle.grade === 3 && hh.kettle.end === end + life3 && Stores.heldOf(hh, 'kettle') === 1,
    'the next takes its place, a finer one lasting longer',
  );
  hh.kettle.end = end;
  check(
    !C.inUse(st, hh) && hh.kettle === undefined && Stores.heldOf(hh, 'kettle') === 0,
    'the last worn through: none',
  );
}

// --- the furnace for copper: a farm's, one stage; smelting there any day of the year while copper is wanted
{
  const FC = Records.FACILITY['furnace/copper'];
  check(
    FC &&
      FC.farm &&
      FC.stages.length === 1 &&
      FC.stages[0].hours === COPPER.hours &&
      FC.stages[0].loads.stone === COPPER.stone,
    'the copper furnace: one stage of its hours and stone',
  );
  hh.ore.copper = 4;
  Stores.put(st, hh, 'charcoal', COPPER.charcoal + 1, 'charburn');
  check(posted(KINDS.smeltcopper, hh, f, 2).length === 0, 'no furnace, or no want: no smelting');
  check(KINDS.smeltcopper.when === undefined, 'copper is smelted in any season');
  check(
    C.smelted(st, hh) === 1 && hh.metal.copper === 1 && !hh.ore.copper,
    'four loads of ore and the charcoal: a bar',
  );
}

// --- the smith beats the kettle at the smithy, of its own copper; a neighbour orders it (tests/toolorder.js; VB-2244)
{
  for (const fac of st.facilities)
    if (fac && fac.kind === 'smithy') Records.raze(st, st.farmsteads[fac.farm], 'smithy');
  Records.seedOn(st, f, 'smithy');
  const far = (x) => VB['sim/hex'].hexSteps(st.w, f.house, st.farmsteads[x.farmstead].house),
    o = hs.find((x) => x !== hh && far(x) <= I.SMITHY.reach);
  check(o !== undefined, 'a neighbour within reach to check');
  if (o) {
    for (const x of [o, hh]) {
      x.brews = [Math.floor(st.t / YEAR), BIG, 0];
      uncompiled(x);
      x.metal.copper = KETTLE.copper;
    }
    check(
      posted(KINDS.kettle, o, st.farmsteads[o.farmstead], 3).length === 0,
      'the neighbour, with copper, beats nothing itself',
    );
    const keys = posted(KINDS.kettle, hh, f, 3);
    check(
      keys.length === 1 && keys[0].key === `kettle:h${hh.id}` && keys[0].site === f.house,
      `the smith posts its kettle at its forge, and no neighbour's: ${JSON.stringify(keys)}`,
    );
    check(
      [0, 1, 2].every((s) => posted(KINDS.kettle, hh, f, s).length === keys.length),
      'beaten on any day of the year',
    );
    KINDS.kettle.done(st, {}, hh, {}, hh.holder);
    check(hh.kettle && Number.isInteger(hh.kettle.grade), "graded by the smith's skill");
    check(Stores.heldOf(hh, 'kettle') === 1 && !hh.metal.copper && C.inUse(st, hh), 'its bars are its kettle, in use');
    check(C.standing(st, hh) === KETTLE.standing, 'a kettle in use gives its house a little standing');
    // copper held for a buyer is not beaten into a kettle (Kim, 23 Dec 2026: a sale agreed is the buyer's)
    Stores.take(st, hh, 'kettle', 1, 'plot');
    check(!C.inUse(st, hh), 'the kettle gone');
    Stores.put(st, hh, 'metal/copper', KETTLE.copper, 'plot');
    Stores.put(st, hh, 'charcoal', KETTLE.hours, 'charburn');
    check(posted(KINDS.kettle, hh, f, 3).length === 1, 'a kettle wanted again, its copper at hand');
    VB['sim/gifts'].setAside(st, hh, o, 1, { kind: 'sale', good: 'metal/copper', hold: true });
    check(near(VB['sim/targets'].heldFor(st, hh, 'metal/copper'), 1), 'a bar sold and not yet fetched');
    check(posted(KINDS.kettle, hh, f, 3).length === 0, 'is no copper for the kettle');
    check(C.beaten(st, hh, hh.holder) === 0 && hh.metal.copper === KETTLE.copper, 'nor is it beaten');
  }
}
// --- the standing's worth: the best-off house of a village reckons all of FINERY.pride, the worst-off none
{
  const v = st.villages[f.village],
    mine = v.farmsteads
      .map((x) => st.farmsteads[x].household)
      .filter((x) => x !== null)
      .map((x) => st.households[x]);
  const by = mine.slice().sort((a, b) => Stores.grainOf(a) - Stores.grainOf(b));
  if (by.length > 1 && Stores.grainOf(by[0]) < Stores.grainOf(by[1]))
    check(VB['sim/finery'].prideOf(st, by[0]) === 0, 'the worst-off house reckons the standing worth nothing');
  const top = by[by.length - 1];
  if (by.length > 1 && Stores.grainOf(top) > Stores.grainOf(by[by.length - 2]))
    check(
      VB['sim/finery'].prideOf(st, top) === VB['sim/finery'].FINERY.pride,
      'the best-off house reckons it the whole pride',
    );
}
check(checkState(st).length === 0, 'the state holds: ' + checkState(st).slice(0, 3).join('; '));
if (failed) {
  console.error(`copper: ${failed} failed`);
  process.exit(1);
}
console.log(
  'copper ok: the furnace smelts a bar, the smith beats a kettle to order, it brews two barrels and wears through',
);

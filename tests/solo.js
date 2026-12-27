// @suite fast
// The solo start: one settler, a young adult of either sex (SOLO, sim/people), alone in one household on the one farm of one village,
// unmarried and with no kin on record; seeded the same at the same seed; no house, a booth first (VB-1544). A year on runs without
// throwing and keeps the state's invariants.
const VB = require('../src/load.js'),
  Sim = VB.sim,
  { SOLO } = VB['sim/people'];
const { scenario } = require('./lib/probe.js'),
  { checkState } = require('./lib/invariants.js');
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('SOLO FAIL:', m);
  }
};
const age = (st, p) => Math.floor((st.t - p.born) / Sim.YEAR),
  sexes = new Set();
// 2 for 11 since the lakes' marine clay and silt (21 Dec 2026): the five seeds' settlers were then all men
for (const seed of [2, 3, 5, 7, 42]) {
  const st = scenario('solo', seed),
    tag = `seed ${seed}`,
    alive = st.pawns.filter((p) => p.alive);
  check(st.scenario === 'solo', `${tag}: scenario ${st.scenario}`);
  check(st.pawns.length === 1 && alive.length === 1, `${tag}: ${st.pawns.length} pawns, ${alive.length} living`);
  check(
    st.households.length === 1 && st.farmsteads.length === 1 && st.villages.length === 1,
    `${tag}: ${st.households.length} households, ${st.farmsteads.length} farms, ${st.villages.length} villages`,
  );
  const p = alive[0],
    hh = st.households[0];
  if (!p) continue;
  sexes.add(p.sex);
  const a = age(st, p);
  check(a >= 18 && a <= 25 && a >= SOLO.ageMin && a <= SOLO.ageMin + SOLO.ageSpan - 1, `${tag}: the settler is ${a}`);
  check(
    hh.members.length === 1 && hh.members[0] === p.id && hh.holder === p.id,
    `${tag}: household ${JSON.stringify(hh.members)}, holder ${hh.holder}`,
  );
  check(!st.unions.length && p.father === null && p.mother === null, `${tag}: a union or kin on record`);
  check(hh.grain.barley > 0 && hh.herds.length > 0 && hh.goods.wood > 0, `${tag}: landed without grain, herd or wood`);
  const again = scenario('solo', seed).pawns[0];
  check(again.sex === p.sex && again.born === p.born && again.given === p.given, `${tag}: seeded differently twice`);
}
check(sexes.size === 2, `the settler is always ${[...sexes]}`);
// VB-1544: no house stands on day 1 (a farm at its shelter, its cottage a site, VB-1937) and its shelter is begun on the house tile itself (VB-1666: no
// booth of st.booths); the settler sleeps under the open sky (sim/building roofless) until the shelter stands, which is within the
// season; then a year on.
const B = VB['sim/building'];
for (const seed of [7, 42]) {
  const st = scenario('solo', seed),
    tag = `seed ${seed}`,
    hh = st.households[0],
    f = st.farmsteads[hh.farmstead];
  check(
    f.rung === 'shelter' && !st.booths.length,
    `${tag}: a house stands on day 1 (rung ${f.rung}, ${st.booths.length} booths)`,
  );
  check(VB['sim/sites'].ofFarm(st, f.id), `${tag}: no cottage site (VB-1937)`);
  check(
    f.shelter && f.shelter.built === null,
    `${tag}: no shelter begun on the house tile (${JSON.stringify(f.shelter)})`,
  );
  check(B.roofless(st, hh), `${tag}: the settler is not under the open sky before the shelter stands`);
  let day = null;
  for (let d = 1; d <= Sim.SEASON_DAYS && day === null; d++) {
    Sim.advance(st, Sim.DAY);
    if (B.shelterStands(st, f)) day = d;
  }
  check(day !== null, `${tag}: no shelter stands within the season`);
  check(
    !B.roofless(st, hh) && f.rung === 'shelter' && !st.booths.length,
    `${tag}: the shelter stands, no booth, and the cottage is still to come`,
  );
  let err = null;
  try {
    for (let q = 0; q < 4; q++) {
      Sim.advance(st, Sim.YEAR / 4);
      const bad = checkState(st);
      check(!bad.length, `${tag}, quarter ${q + 1}: ${bad.slice(0, 3).join('; ')}`);
    }
  } catch (e) {
    err = e;
  }
  check(!err, `${tag}: a year throws: ${err && err.stack}`);
}
// The cottage roofed on the farm's own site is a new house, whatever wear its farm has had while the settler slept in the shelter.
{
  const st = scenario('solo', 7),
    f = st.farmsteads[0],
    plan = VB['sim/sites'].planOf(st, VB['sim/sites'].ofFarm(st, f.id));
  st.t += 2 * Sim.YEAR;
  plan.steps[0].places[0].i = plan.steps[0].places[0].steps.length;
  plan.open = plan.steps.length - 1;
  VB['sim/cottageplan'].finishCottageStage(st, plan);
  const { houseCondition, houseStructure } = VB['sim/house'];
  check(
    f.rung === null && houseCondition(st, f) === 1 && houseStructure(st, f) === 1,
    `the new cottage is whole (rung ${f.rung}, condition ${houseCondition(st, f)}, structure ${houseStructure(st, f)})`,
  );
}
// VB-1613: the sites offered with their water, a choice landing near its tile, the default unchanged.
{
  const seed = 7,
    w = scenario('solo', seed).w;
  const offer = Sim.soloSites(w, seed),
    def = scenario('solo', seed);
  check(offer.length >= 1 && offer.length <= 1 + VB['sim/rules'].SETTLE.shown, `offered ${offer.length} sites`);
  check(offer[0].house === def.farmsteads[0].house, 'the first site offered is not the default');
  check(
    offer.every((s) => s.water && typeof s.water === 'object'),
    'a site is offered without its water',
  );
  if (offer.length > 1) {
    const pick = offer[1],
      st = Sim.seed(w, seed, 'solo', null, { site: pick.house });
    // the house on the tile chosen where Land here takes it (Kim, 1 Dec: Land here lands there); else beside it, by the village's placing
    const near = VB['sim/hex'].hexSteps(w, pick.house, st.farmsteads[0].house),
      exact = Sim.landing.read(w, pick.house, true).ok;
    check(
      (exact ? near === 0 : near <= 3) && st.farmsteads[0].house !== def.farmsteads[0].house,
      `the chosen site ${pick.house} landed ${near} steps off, on ${st.farmsteads[0].house}`,
    );
  }
  // reading a tile leaves the land as it was: no house on it, nor any gate moved
  {
    const dev = w.dev.slice(),
      gate = w.gate.slice(),
      i = [...Array(w.N).keys()].find((j) => !dev[j] && Sim.landing.read(w, j, true).ok);
    check(
      i !== undefined && w.dev.every((d, j) => d === dev[j]) && w.gate.every((g, j) => g === gate[j]),
      `the reading of tile ${i} left a house's mark or a gate on the land`,
    );
  }
  // a tile Land here takes: the house stands on it
  {
    const ok = [...Array(w.N).keys()].find((i) => i % 97 === 0 && Sim.landing.read(w, i, true).ok);
    if (ok !== undefined) {
      const st = Sim.seed(w, seed, 'solo', null, { site: ok, hand: true });
      check(st.farmsteads[0].house === ok, `landed on ${ok}, the house stands on ${st.farmsteads[0].house}`);
    }
  }
  check(
    offer.every((s) => Number.isFinite(s.water.lack) && s.water.good >= 0 && s.water.good <= 1),
    'a site offered with no reading of its water',
  ); // the page card prints these
  const none = Sim.seed(scenario('solo', seed).w, seed, 'solo', null, null); // a fresh world: a seeding clears its site's wood
  check(none.farmsteads[0].house === def.farmsteads[0].house, 'no choice seeds differently');
}
if (failed) process.exit(1);
console.log(
  'solo ok: one young settler alone, no house; a shelter on the house tile within the season; a year on keeps the invariants',
);

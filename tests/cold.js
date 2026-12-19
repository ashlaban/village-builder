// @suite fast
// The cold house (VB-327; design.md, Fuel): the day's fire burns the season's use or what the pile holds; a household whose pile does not
// cover it is cold that day by the wood it lacked over winter's use, hh.cold the mean of the last 12 days. A cold day drains health
// (HEALTH.cold, more for the frail) and a full meal restores nothing; an empty pile posts no cook job, so the grain is eaten uncooked
// (a ration of it feeds ECON.uncooked); the wood trip of a cold household comes above cooking (its worth, sim/value); a death in a cold house is told so. With wood, nothing changes.
// On a tiny village under a forest.
const VB = require('../src/load.js'),
  Sim = VB.sim;
const { feedHousehold, dailyNeed } = VB['sim/hunger'],
  { KINDS } = VB['sim/kinds'],
  { cookWanted } = VB['sim/chores'],
  { killPawn } = VB['sim/lifecycle'];
const { HEALTH, HUNGER, YEAR, DAY, YEAR_DAYS } = VB['sim/rules'],
  { MATCH } = VB['sim/roles'];
const { tinyWorld, tinyState } = require('./lib/tiny.js'),
  { checkState } = require('./lib/invariants.js');
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('COLD FAIL:', m);
  }
};
const near = (a, b, e = 1e-9) => Math.abs(a - b) < e;
const rows = Array.from({ length: 12 }, (_, i) => (i < 2 ? 'FFFFFFFFFFFFFFFF' : '................'));
// a normal winter (its warmth 0, sim/climate): a day without wood is a whole cold day
const make = () => {
  const st = tinyState(tinyWorld(rows), [{ at: [8, 7], farms: 2, sizes: [5, 4] }], { seed: 4 });
  st.climate.warmth = 0; // a test's write
  return st;
};
const E = make().ECON,
  U = (() => {
    const st = make(); // the hearth's use a day by season (sim/house burnInSeason)
    return [0, 1, 2, 3].map((s) => VB['sim/house'].burnInSeason(st, st.households[0], s));
  })(),
  WINTER = 3,
  SUMMER = 1;
// a household fed in full from grain, its members at health 80 and no hunger; one member made an adult of 30, one a child of 2, one of 70
function setup(st) {
  const hh = st.households[0];
  hh.grain = { barley: 1e4 };
  hh.goods.meals = 0;
  hh.larder = [];
  hh.fresh = [];
  const [a, b, c] = hh.members.map((id) => st.pawns[id]);
  a.born = st.t - 30 * YEAR;
  b.born = st.t - 2 * YEAR;
  c.born = st.t - 70 * YEAR;
  VB['sim/heirs'].refreshRoles(st, hh.members); // the role cache as the new ages say it
  VB['sim/records'].nameAll(st); // and the charges (VB-1693)
  // body 0.5: a fed, warm day restores HEALTH.recover (VB-520: 2.5 to 3.5 by body)
  for (const id of hh.members) {
    const p = st.pawns[id];
    p.health = 80;
    p.hunger = 0;
    p.hungerLog = [];
    p.traits[VB['sim/traits'].IDX.body] = 0.5;
  }
  return { hh, a, b, c };
}

// --- the numbers
check(HEALTH.cold === 2 && HEALTH.frail === 1.5 && HEALTH.recover === 3, 'HEALTH.cold 2, frail 1.5, recover 3');
{
  // the fire follows the temperature (Kim, 19 Dec 2026): a normal year of the middle world burns FIRE.year, as the old table did
  const N = VB['sim/climate'].fireUse({ lat: 59 }, -1);
  check(
    near(N.reduce((a, b) => a + b, 0) * 12, VB['sim/climate'].FIRE.year, 1e-6) &&
      N[3] > N[0] &&
      N[0] > N[2] &&
      N[2] > N[1],
    `the normal year's use a day by season: ${N.map((x) => x.toFixed(2))}`,
  );
}

// --- a winter day with an empty pile: cold 1 that day, hh.cold 1/12; the adult loses 2, the child and the old 3, a full meal restores nothing
{
  const st = make(),
    { hh, a, b, c } = setup(st);
  check(hh.cold === 0 && Array.isArray(hh.coldLog) && hh.coldLog.length === 0, 'a household starts warm');
  hh.goods.wood = 0;
  feedHousehold(st, hh, WINTER);
  check(
    near(hh.coldLog[0], 1) && near(hh.cold, 1 / HUNGER.days),
    `winter, no wood: cold ${hh.cold}, log ${hh.coldLog}`,
  );
  check(
    near(a.health, 78) && near(b.health, 77) && near(c.health, 77),
    `health ${a.health}, ${b.health}, ${c.health}: 2 an adult, 3 the frail`,
  );
  check(a.hungerLog[0] === 0, 'the household ate: the cold is not hunger');
  check(checkState(st).length === 0, `invariants: ${checkState(st).slice(0, 3)}`);
  // a winter wholly without wood: 24 of 100 for a fed adult (12 days of 2), 36 for the frail
  for (let d = 1; d < 12; d++) feedHousehold(st, hh, WINTER);
  check(
    near(a.health, 80 - 24) && near(b.health, 80 - 36) && near(hh.cold, 1),
    `a winter cold: ${a.health}, ${b.health}, cold ${hh.cold}`,
  );
  // a death in that house is told so, with no cause of its own
  st.naturalDeaths = false;
  const at = st.record.length;
  killPawn(st, c.id, 'oldAge');
  const ev = st.record.slice(at).find((e) => typeof e === 'object' && e.kind === 'died');
  check(ev && ev.cold === true && ev.text === 'oldAge', `the death is recorded cold: ${JSON.stringify(ev)}`);
  check(
    ev && Sim.villageLog && /died of old age in a cold house/.test(VB['sim/eventline'].eventLine(st, ev)),
    `told: ${ev && VB['sim/eventline'].eventLine(st, ev)}`,
  );
}
// --- a summer day without wood barely counts; part of a winter day's wood leaves the house cold by the rest
{
  const st = make(),
    { hh, a } = setup(st);
  hh.goods.wood = 0;
  feedHousehold(st, hh, SUMMER);
  check(
    near(hh.coldLog[0], U[SUMMER] / U[WINTER]) && near(a.health, 80 - (2 * U[SUMMER]) / U[WINTER]),
    `summer: cold ${hh.coldLog[0]}, health ${a.health}`,
  );
  hh.goods.wood = U[WINTER] / 2;
  feedHousehold(st, hh, WINTER);
  check(
    near(hh.coldLog[1], 0.5) && hh.goods.wood === 0,
    `half a winter day's wood: cold ${hh.coldLog[1]}, pile ${hh.goods.wood}`,
  );
  // warm days: the log keeps the cold 12 days, then empties
  hh.goods.wood = 1e3;
  for (let d = 0; d < HUNGER.days - 1; d++) feedHousehold(st, hh, WINTER);
  check(hh.cold > 0 && hh.coldLog.length === HUNGER.days, `11 warm days: still cold ${hh.cold}`);
  const h0 = a.health;
  feedHousehold(st, hh, WINTER);
  check(hh.cold === 0 && hh.coldLog.length === 0, `12 warm days: warm, log ${hh.coldLog}`);
  check(near(a.health, Math.min(100, h0 + 3)), 'a warm day: a full meal restores 3');
  check(checkState(st).length === 0, `invariants: ${checkState(st).slice(0, 3)}`);
}
// --- with wood the day is as before: the fire burns the season's use, the house stays warm, the log empty
{
  const st = make(),
    { hh, a } = setup(st);
  hh.goods.wood = 10;
  feedHousehold(st, hh, WINTER);
  check(
    near(hh.goods.wood, 10 - U[WINTER]) && hh.cold === 0 && hh.coldLog.length === 0 && a.health === 83,
    `with wood: pile ${hh.goods.wood}, health ${a.health}`,
  );
  // a meal alone (no season given) burns nothing
  feedHousehold(st, hh);
  check(near(hh.goods.wood, 10 - U[WINTER]), 'a meal alone burns nothing');
}
// --- no cooking without wood: no cook job, and the grain is eaten uncooked, at ECON.uncooked a ration
{
  const st = make(),
    { hh } = setup(st),
    c = { day: 99 },
    need = dailyNeed(st, hh);
  hh.waterDay = 99;
  hh.goods.wood = 5;
  check(cookWanted(st, hh, c), 'with wood and grain the cook is wanted');
  hh.goods.wood = 0;
  check(!cookWanted(st, hh, c), 'an empty pile: no cook job');
  const g0 = Sim.grainOf(hh);
  feedHousehold(st, hh, WINTER);
  check(near(g0 - Sim.grainOf(hh), need / E.uncooked), `uncooked: ${g0 - Sim.grainOf(hh)} grain for ${need} of need`);
}
// --- the work answers it: the wood trip's urgency is its worth (sim/value, Kim 4 Dec), which rises as the pile falls, and an empty
// pile's trip comes above cooking
{
  const st = make(),
    { hh } = setup(st),
    f = st.farmsteads[hh.farmstead],
    j = { farm: f },
    c = Sim.cal(st.t);
  hh.goods.wood = 20;
  // a kind's urgency as sim/fit reads it (the wood's and the meal's from their worth)
  const U = (kind) => VB['sim/fit'].urgency(st, { ...j, kind }, c);
  const full = U('wood');
  hh.goods.wood = 2;
  const low = U('wood');
  check(low > full, `a low pile's trip is more urgent: ${low} against ${full}`);
  hh.goods.wood = 0;
  feedHousehold(st, hh, WINTER);
  const cold = U('wood');
  check(cold >= low && cold > U('cook'), `a cold house's trip: ${cold}, above cooking`);
}
// --- a save without the cold loads warm
{
  const st = make();
  setup(st);
  const data = JSON.parse(JSON.stringify(Sim.save(st)));
  for (const h of data.households || []) {
    delete h.cold;
    delete h.coldLog;
  }
  const back = Sim.load(tinyWorld(rows), data);
  check(
    back.households.every((h) => h.cold === 0 && Array.isArray(h.coldLog) && !h.coldLog.length),
    'an older save loads with 0',
  );
}
// --- a run with wood in reach: no household is ever cold
{
  const st = make();
  for (let d = 0; d < 40; d++) {
    Sim.advance(st, DAY);
    check(
      st.households.every((h) => h.cold === 0),
      `day ${d}: a household with its wood in reach is cold`,
    );
    if (failed) break;
  }
  check(checkState(st).length === 0, `invariants after 40 days: ${checkState(st).slice(0, 3)}`);
}
// --- a day without water (VB-331): no cook job, the meal uncooked, each member loses HEALTH.dry (the frail more) and the meal restores nothing
{
  const st = make(),
    { hh, a, b, c } = setup(st),
    day = (n) => {
      st.t = n * DAY;
    };
  check(HEALTH.dry === 1, 'HEALTH.dry 1');
  const jc = { farm: st.farmsteads[hh.farmstead] };
  check(
    KINDS.water.urgency(st, {}, { hour: 14 }, MATCH.urgency) >
      VB['sim/fit'].urgency(st, { ...jc, kind: 'cook' }, { hour: 15 }),
    'from 14:00 the water outranks the cooking',
  );
  hh.goods.wood = 50;
  hh.waterDay = 5;
  check(!cookWanted(st, hh, { day: 6 }) && cookWanted(st, hh, { day: 5 }), "no cook job until the day's water is in");
  day(7);
  hh.waterDay = 6;
  hh.goods.wood = 1e4; // day 6 ends: its water was fetched
  feedHousehold(st, hh, SUMMER);
  check(hh.dry === 0 && a.health === 83 && b.health === 83, `with water: health ${a.health}, ${b.health}`);
  day(8); // day 7 ends with no water fetched
  const g0 = Sim.grainOf(hh);
  feedHousehold(st, hh, SUMMER);
  check(near(hh.dryLog[0], 1) && near(hh.dry, 1 / HUNGER.days), `a dry day: dry ${hh.dry}`);
  check(
    near(a.health, 82) && near(b.health, 81.5) && near(c.health, 81.5),
    `health ${a.health}, ${b.health}, ${c.health}`,
  );
  check(near(g0 - Sim.grainOf(hh), dailyNeed(st, hh) / E.uncooked), "the dry day's meal is eaten uncooked");
  check(checkState(st).filter((x) => !x.startsWith('t:')).length === 0, `invariants: ${checkState(st).slice(0, 3)}`);
  for (let d = 9; d < 9 + HUNGER.days; d++) {
    day(d);
    hh.waterDay = d - 1;
    feedHousehold(st, hh, SUMMER);
  }
  check(hh.dry === 0 && hh.dryLog.length === 0, 'twelve watered days: the dry log empties');
}
// --- a save without the dry days loads with 0
{
  const st = make();
  setup(st);
  const data = JSON.parse(JSON.stringify(Sim.save(st)));
  for (const h of data.households || []) {
    delete h.dry;
    delete h.dryLog;
  }
  const back = Sim.load(tinyWorld(rows), data);
  check(
    back.households.every((h) => h.dry === 0 && Array.isArray(h.dryLog) && !h.dryLog.length),
    'an older save loads with dry 0',
  );
}
void YEAR_DAYS;
if (failed) {
  console.error(`cold: ${failed} failed`);
  process.exit(1);
}
console.log('cold: ok');

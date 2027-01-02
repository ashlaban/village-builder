// @suite integration
// Health: hunger drains it, full meals restore it, 0 is death by starvation; low health raises the death risk and slows work.
// The deaths by cause per decade of the 50-year founders runs are in the report of tests/births.js.
const assert = require('assert');
const VB = require('../src/load.js'),
  G = VB.gen,
  Sim = VB.sim;
const { moveClock } = require('./lib/clock.js');
const { feedHousehold, updateHealth } = VB['sim/hunger'],
  { deathRoll } = VB['sim/deaths'],
  { HEALTH, YEAR, YEAR_DAYS } = VB['sim/rules'],
  { rateOf } = VB['sim/work'];
// the small island of tests/lib/probe.js (VB-862: the full map took 2 s)
const world = (seed) => require('./lib/probe.js').island(seed);
const w7 = world(7),
  fresh = () => Sim.seed(w7, 7, 'founders');
const starve = (p, age, days) => {
  // hunger 1 every day; the day on which the pawn would die, or 0
  const st = fresh();
  p.born = st.t - age * YEAR;
  p.health = 100;
  p.hunger = 1;
  for (let d = 1; d <= days; d++) {
    updateHealth(st, p, false);
    if (deathRoll(st, p) === 'starvation') return d;
  }
  return 0;
};
{
  const st = fresh(),
    p = st.pawns[0];
  for (const x of st.pawns) x.traits[VB['sim/traits'].IDX.body] = 0.5; // a fed day restores HEALTH.recover at body 0.5 (VB-520: 2.5 to 3.5)
  assert.strictEqual(p.health, 100, 'health starts at 100');
  assert.strictEqual(starve(p, 30, 30), 25, 'an adult at h = 1 dies on day 25');
  assert.strictEqual(starve(p, 3, 40), 17, 'a child under 5 at h = 1 dies on day 17');
  assert.strictEqual(starve(p, 70, 40), 17, 'a pawn of 60 or more at h = 1 dies on day 17');
  p.born = st.t - 30 * YEAR;
  p.health = 100;
  p.hunger = 0.25;
  updateHealth(st, p, false);
  assert(Math.abs(100 - p.health - 0.25) < 1e-9, `h = 0.25 loses 0.25 a day, lost ${100 - p.health}`);
  p.health = 50;
  p.hunger = 0;
  updateHealth(st, p, true);
  assert.strictEqual(p.health, 53, 'a full meal restores 3');
  p.health = 99;
  updateHealth(st, p, true);
  assert.strictEqual(p.health, 100, 'health stops at 100');
  // meals feed it: a fed household restores health
  const hh = st.households[0],
    q = st.pawns[hh.members[0]];
  q.health = 60;
  q.hunger = 0;
  q.hungerLog = [];
  hh.grain = { barley: 1e6 };
  feedHousehold(st, hh);
  assert.strictEqual(q.health, 63, 'a full meal at the table restores 3');
}
// risk: below 50 the hazard is multiplied by 1 + (50 - health) / 25
{
  const rate = (health) => {
    let n = 0;
    const st = { t: 0, rng: { deaths: VB['sim/rng'].fromState(4242) } };
    for (let i = 0; i < 400000; i++) if (deathRoll(st, { born: -30 * YEAR, hunger: 0, health })) n++;
    return n;
  };
  const base = rate(100),
    low = rate(25),
    none = rate(1);
  assert(
    Math.abs(low / base - 2) < 0.4 && Math.abs(none / base - 2.96) < 0.6,
    `risk ratios ${(low / base).toFixed(2)} at 25 and ${(none / base).toFixed(2)} at 1`,
  );
}
// work: progress per hour is multiplied by 1 - HEALTH.slow (100 - health) / 100
for (const health of [100, 50, 0]) {
  const st = fresh();
  st.pawns[0].hunger = 0;
  st.pawns[0].health = health;
  assert(
    Math.abs(rateOf(st, st.pawns[0]) - (1 - (HEALTH.slow * (100 - health)) / 100)) < 1e-9,
    `work at health ${health}`,
  );
}
// a starving household dies of starvation within a season
{
  const st = fresh(),
    hh = st.households[0],
    ids = hh.members.filter((m) => st.pawns[m].alive);
  hh.grain = { barley: 0 };
  for (const f of st.farmsteads[hh.farmstead].fields) f.stage = 'growing';
  for (let d = 0; d < 36; d++) {
    moveClock(st, 24);
    if (!hh.dissolved) feedHousehold(st, hh);
    for (const m of ids) if (st.pawns[m].alive && deathRoll(st, st.pawns[m])) Sim.killPawn(st, m, 'starvation');
  }
  assert(
    ids.every((m) => !st.pawns[m].alive),
    'nobody survives 36 days without food',
  );
}
// A winter wader (Kim, 12 Dec 2026): one who waded home through water no ice bore is soaked; in a cold house it loses HEALTH.soak times the
// house's cold more, and dies of cold, not hunger; a day in a warm house clears it. In summer wading soaks nobody.
{
  const st = fresh(),
    { soak } = VB['sim/hunger'],
    [a, b] = st.pawns.filter((p) => p.died === null && p.household !== null);
  while (VB['sim/rules'].cal(st.t).season !== 3) moveClock(st, 24); // winter
  st.climate.warmth = 0; // a normal winter (seed 7's is mild, whose wade chills a little less: sim/hunger soak)
  for (const p of [a, b]) {
    p.health = 100;
    p.hunger = 0;
    p.hungerLog = [];
  }
  soak(st, a);
  assert.ok(a.soaked > 0.99, 'a winter wade soaks to the bone');
  updateHealth(st, a, true, 0.1);
  updateHealth(st, b, true, 0.1);
  assert.ok(
    100 - a.health > 10 * (100 - b.health),
    `a cold house barely warms a wader (${a.health} against ${b.health})`,
  );
  a.health = 0;
  assert.strictEqual(deathRoll(st, a), 'cold', 'the wader not warmed dies of cold');
  updateHealth(st, a, true, 0);
  assert.strictEqual(a.soaked, undefined, 'a day in a warm house clears it');
}
// Two cut off on one tile wade home one after the other, and each is soaked: the first one's way is no way by land for the second.
{
  const { tinyWorld, tinyState, tileAt } = require('./lib/tiny.js');
  const rows = Array.from({ length: 12 }, () => '.'.repeat(14) + 'oo' + '..');
  const st = tinyState(tinyWorld(rows), [{ at: [6, 6], farms: 1, sizes: [5] }], { seed: 4 }),
    R = VB['sim/routes'],
    hh = st.households[0],
    home = st.farmsteads[hh.farmstead].house,
    at = tileAt(st.w, 16, 6);
  Sim.advance(st, 1);
  while (VB['sim/rules'].cal(st.t).season !== 3) moveClock(st, 24); // winter: a wade soaks
  assert.ok(!R.hasRoute(st, at, home), 'setup: cut off');
  for (const id of hh.members.filter((m) => st.pawns[m].alive && st.pawns[m].age >= 14).slice(0, 2)) {
    const a = st.agents[id];
    VB['sim/agents'].release(st, a);
    VB['sim/legs'].putAt(st, a, st.w.hx[at], st.w.hy[at]);
    a.inside = false;
    st.pawns[id].soaked = undefined;
    VB['sim/agents'].goHome(st, a);
    assert.ok(a.path && a.path.length > 2, `pawn ${id} wades home`);
    assert.ok(st.pawns[id].soaked > 0, `pawn ${id} is soaked`);
    assert.ok(!R.hasRoute(st, at, home) && !R.hasRoute(st, home, at), 'no way by land is left behind');
  }
}
console.log('health ok');

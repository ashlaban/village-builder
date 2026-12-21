// @suite fast
// The start week (Kim, 16 Dec 2026: the archipelago editor's Start date; sim/scenarios seed's { week }): founders on the small
// generated island of tests/lib/probe.js, seed 1 (3 until frost hollows and south slopes went into the normal, 20 Dec 2026: a pawn of 22
// then died of illness at 20 before the spring; 7 until walking read the terrain's layers, 17 Dec 2026: one pawn of 24 then came to
// the spring a little hungry, 0.08), started at each game week of the year. Each starts at 6:00 on its week's first day, in
// the calendar's year 1; week 10 (winter II) is the default start exactly; a start in spring has its spring start's stores, a later one
// the barley of the days to the spring besides, a woodpile for those days' fire, and its herds the stall days left (an autumn start the
// whole winter's hay and more wood than a winter start). An autumn I start runs sound to the spring, nobody dead, cold or hungry.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim,
  { YEAR, DAY, YEAR_DAYS, cal, shownYear } = VB['sim/rules'],
  { START } = VB['sim/scenarios'],
  { dailyNeed } = VB['sim/hunger'],
  { island, SMALL } = require('./lib/probe.js'),
  { checkState } = require('./lib/invariants.js');
const SEED = 1,
  land = () => island(SEED, SMALL),
  spring = Sim.seed(land(), SEED, 'founders', null, { spring: true }),
  plain = Sim.seed(land(), SEED, 'founders');
const sum = (st, f) => st.liveHouseholds.reduce((n, id) => n + f(st.households[id]), 0);
const got = {};
for (let week = 0; week < 12; week++) {
  const st = Sim.seed(land(), SEED, 'founders', null, { week }),
    c = cal(st.t),
    doy = week * 4;
  assert.deepStrictEqual([c.doy, c.hour, shownYear(st.t)], [doy, 6, 1], `week ${week}: its first day, 6:00, year 1`);
  assert.deepStrictEqual(checkState(st), [], `week ${week}: sound at the start`);
  assert.strictEqual(st.start, st.t, `week ${week}: the run's start kept ("before the landing")`);
  const left = doy >= 12 ? YEAR_DAYS - doy : 0;
  for (const id of st.liveHouseholds) {
    const hh = st.households[id],
      hs = spring.households[id];
    assert(
      Math.abs(hh.grain.barley - (hs.grain.barley + left * dailyNeed(st, hh))) < 1e-9,
      `week ${week}: household ${id}'s barley, ${left} days' more`,
    );
    assert(hh.goods.wood >= hs.goods.wood, `week ${week}: household ${id}'s wood no less than a spring start's`);
  }
  got[week] = { wood: sum(st, (hh) => hh.goods.wood), hay: sum(st, (hh) => hh.goods.hay) };
}
const p = Sim.seed(land(), SEED, 'founders', null, { week: 10 });
assert.strictEqual(p.t, START, 'week 10 is the default start');
assert.strictEqual(plain.t, START);
assert.deepStrictEqual(
  plain.liveHouseholds.map((id) => [
    plain.households[id].grain,
    plain.households[id].goods.wood,
    plain.households[id].goods.hay,
  ]),
  p.liveHouseholds.map((id) => [p.households[id].grain, p.households[id].goods.wood, p.households[id].goods.hay]),
  'and stocked as the default',
);
assert(
  got[6].wood > got[10].wood && got[6].hay > got[10].hay,
  'an autumn start has more wood and hay than a winter start',
);
assert.deepStrictEqual(
  got[0],
  { wood: sum(spring, (hh) => hh.goods.wood), hay: sum(spring, (hh) => hh.goods.hay) },
  'spring I as the spring start',
);
// an autumn I start to the spring
const st = Sim.seed(land(), SEED, 'founders', null, { week: 6 }),
  t0 = st.t,
  living = st.living.length;
Sim.advance(st, YEAR - (st.t % YEAR));
assert.strictEqual(cal(st.t).doy, 0, 'at the spring');
assert.deepStrictEqual(checkState(st), [], 'sound at the spring');
const died = st.pawns.filter((q) => q.died !== null && q.died >= t0).length;
assert.strictEqual(died, 0, `${died} of ${living} dead from autumn I to the spring`);
for (const id of st.living) assert(!(st.pawns[id].hunger > 0), `pawn ${id} not hungry at the spring`);
for (const id of st.liveHouseholds) assert(!(st.households[id].cold > 0), `household ${id} not cold at the spring`);
console.log(
  `startweek: founders start at each game week, year 1; winter II is the default; later starts stocked to the spring (wood ${got[10].wood} at winter II, ${got[6].wood} at autumn I); autumn I runs sound to the spring`,
);

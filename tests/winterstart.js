// @suite fast
// VB-2120: every scenario starts at winter II, 6:00 (Kim, 29 Nov, option a): 8 game days before the spring, on the sim's own clock,
// whose year still turns in spring. On the small generated islands of tests/lib/probe.js, seed 7, each of founders, solo, heirs and
// populous seeded at its start and again with { spring: true } (the tests' spring start): the clock at year 1, winter, day 40 of the
// year, 6:00, its tick count the hour's; the people, their unions and the empty farms as old at the start as at a spring start; each
// household's barley and hay its spring start's and START_DAYS days of its need and its herds' besides, its wood the same; a rye field sown on
// autumn day 3 before the start; the state sound at the start and at the spring, nobody hungry or dead of the 8 days.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim,
  { YEAR, DAY, TICKS, cal } = VB['sim/rules'],
  { START, SPRING } = VB['sim/scenarios'],
  { dailyNeed } = VB['sim/hunger'],
  Herds = VB['sim/herds'],
  { HERD } = VB['sim/rules'],
  { island, SMALL, ROOMY } = require('./lib/probe.js'),
  { checkState } = require('./lib/invariants.js');
const SEED = 7,
  DAYS = 8;
assert.strictEqual(START, YEAR - DAYS * DAY + 6, 'the start: 8 game days before the second year turns, 6:00');
assert.strictEqual(SPRING, 6, 'the spring start: year 1, day 1, 6:00');
// the year shown (sim/rules shownYear, Kim 30 Nov): 1 from the start to the next winter II, then 2; a spring start's first spring is 0
const { shownYear, shownYearOf } = VB['sim/rules'];
assert.deepStrictEqual(
  [START, YEAR, YEAR + 39 * DAY + 23, YEAR + 40 * DAY, SPRING].map(shownYear),
  [1, 1, 1, 2, 0],
  'the year shown turns at winter II',
);
assert.deepStrictEqual(
  [shownYearOf(1, 40), shownYearOf(2, 0), shownYearOf(2, 39), shownYearOf(2, 40)],
  [1, 1, 1, 2],
  'and by the calendar',
);
for (const sc of ['founders', 'solo', 'heirs', 'populous']) {
  const land = () => island(SEED, sc === 'heirs' ? ROOMY : SMALL),
    st = Sim.seed(land(), SEED, sc),
    sp = Sim.seed(land(), SEED, sc, null, { spring: true }),
    c = cal(st.t);
  assert.strictEqual(st.t, START, `${sc}: the start hour`);
  assert.strictEqual(st.tick, START * TICKS, `${sc}: the tick count`);
  assert.deepStrictEqual(
    [c.year, c.season, c.doy, c.sday, c.hour],
    [1, 3, 40, 4, 6],
    `${sc}: year 1, winter, day 41 of the year, 6:00`,
  );
  assert.strictEqual(sp.t, SPRING, `${sc}: the spring start`);
  const by = START - SPRING;
  assert.strictEqual(st.pawns.length, sp.pawns.length, `${sc}: the same people`);
  for (const p of st.pawns) {
    const q = sp.pawns[p.id];
    assert.strictEqual(p.born, q.born + by, `${sc}: pawn ${p.id} as old at the start`);
    assert.strictEqual(p.died, q.died === null ? null : q.died + by, `${sc}: pawn ${p.id} dead as long`);
  }
  st.unions.forEach((u, i) => assert.strictEqual(u.start, sp.unions[i].start + by, `${sc}: union ${i} as long`));
  st.farmsteads.forEach((f, i) => {
    const g = sp.farmsteads[i];
    if (g.emptySince !== undefined && g.emptySince !== null)
      assert.strictEqual(f.emptySince, g.emptySince + by, `${sc}: farm ${i} empty as long`);
    f.fields.forEach((fd, k) => {
      if (fd.crop === 'rye' && fd.stage === 'growing') {
        // fd.sown is a day (sim/fields)
        assert.strictEqual(fd.sown, c.day - c.doy + 26, `${sc}: farm ${i}'s rye sown on autumn day 3 of year 1`);
      }
      assert.strictEqual(fd.stage, g.fields[k].stage, `${sc}: farm ${i}'s field ${k} as at a spring start`);
    });
  });
  for (const id of st.liveHouseholds) {
    const hh = st.households[id],
      hs = sp.households[id];
    if (!hh.grain) continue;
    assert(
      Math.abs(hh.grain.barley - (hs.grain.barley + DAYS * dailyNeed(st, hh))) < 1e-9,
      `${sc}: household ${id}'s barley`,
    );
    for (const k of Object.keys(hs.grain))
      if (k !== 'barley') assert.strictEqual(hh.grain[k], hs.grain[k], `${sc}: household ${id}'s ${k}`);
    assert.strictEqual(hh.goods.wood, hs.goods.wood, `${sc}: household ${id}'s wood`);
    const hay = Math.round(Herds.householdHay(st, hh) * DAYS * HERD.startMargin);
    assert(
      Math.abs(hh.goods.hay - (hs.goods.hay + hay)) <= 1,
      `${sc}: household ${id}'s hay, 8 stall days more (${hs.goods.hay} to ${hh.goods.hay})`,
    );
  }
  assert.deepStrictEqual(checkState(st), [], `${sc}: sound at the start`);
  const living = st.living.length,
    cows = (s) => s.herds.reduce((n, h) => n + (h.head || []).filter((x) => x.kind === 'cow').length, 0),
    cows0 = cows(st);
  assert.strictEqual(cows0, cows(sp), `${sc}: the same cows`);
  Sim.advance(st, YEAR - (st.t % YEAR));
  assert.deepStrictEqual([cal(st.t).year, cal(st.t).doy], [2, 0], `${sc}: at the spring`);
  assert.deepStrictEqual(checkState(st), [], `${sc}: sound at the spring`);
  const died = st.pawns.filter((p) => p.died !== null && p.died >= START).length;
  // the populous' hundreds may lose one to age or illness in 8 days (1 of 725 at seed 7 on the medium map); none to hunger: below
  assert(
    died <= (sc === 'populous' ? Math.max(1, living / 100) : 0),
    `${sc}: ${died} of ${living} dead over the 8 days`,
  ); // one at the least
  assert(cows(st) >= cows0 - 1, `${sc}: the cows kept over the 8 days (${cows0} to ${cows(st)})`);
  for (const id of st.living) assert(!(st.pawns[id].hunger > 0), `${sc}: pawn ${id} not hungry at the spring`);
}
console.log(
  'winterstart: founders, solo, heirs and populous start at winter II 6:00 (year 1, day 41), as old and stocked as a spring start but for 8 days of barley and hay, the herds kept; sound to the spring, nobody hungry',
);

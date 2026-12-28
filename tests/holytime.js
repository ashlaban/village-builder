// @suite integration
// The hours the faith claims (Kim, 28 Dec 2026; sim/holytime): the parish plans its season's holy days, each household's budget sets the
// hours aside, and on the day each who goes is given work round them and has them booked as owed. On a small constructed state of one village.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const { checkState } = require('./lib/invariants.js');
const { DAY, EVENING, RITE, WORK, cal } = VB['sim/rules'],
  Holy = VB['sim/holytime'],
  Levies = VB['sim/levies'],
  Venues = VB['sim/venues'],
  HOLYDAYS = VB['sim/faith'].BELIEFS.findIndex((b) => b.key === 'holydays');
const st = tinyState(
    tinyWorld(
      Array.from({ length: 16 }, () => '.'.repeat(24)),
      { seed: 3 },
    ),
    [{ at: [10, 8], farms: 3, sizes: [5, 5, 5] }],
    { seed: 5 },
  ),
  v = st.villages[0],
  houses = st.liveHouseholds.map((k) => st.households[k]);
v.green = true;
v.riteDays = [0, 6, 7];
const first = cal(st.t).day - cal(st.t).sday;
const teach = (x) => {
  v.teaching = VB['sim/faith'].BELIEFS.map((_, k) => (k === HOLYDAYS ? x : 0.5));
  Venues.planHolyDays(st);
  return v.holy.days.map((d) => [d.kind, d.day - first, d.hours]);
};
const budget = () => {
  for (const hh of houses) delete st.plans.households.get(hh.id).budget;
  return houses.reduce((n, hh) => n + Levies.budget(st, hh).total, 0);
};

// the parish's season: no rest, no claim; the rite's two hours; and, held strictly, three hours of each week's evening
const rite = RITE.days.some((d) => d[0] === cal(st.t).season) ? 1 : 0,
  weekly = [3, 7, 11].map((d) => ['evening', d, EVENING.holy]);
assert.deepStrictEqual(teach(0), []);
const free = budget();
assert.strictEqual(teach(0.5).length, rite);
const ruled = budget();
assert.deepStrictEqual(
  teach(1).filter((d) => d[0] === 'evening'),
  weekly,
);
const strict = budget();

// the households' seasons: each budget is less by the hours its people are reckoned to give
const by = houses.reduce(
  (n, hh) => n + Holy.claims(st, hh, v.holy.at, cal(st.t).day, () => 1).reduce((m, d) => m + d[1], 0),
  0,
);
assert.ok(by > 0 && strict < ruled && ruled <= free, `${free}, ${ruled}, ${strict}`);
assert.ok(Math.abs(free - strict - by) < by * 0.5, `less by about ${by}: ${free - strict}`);

// the day: on the week's evening who is asked is given work up to three o'clock and no further
const day = first + 3;
while (st.t < day * DAY + 5.9) Sim.advance(st, 0.1);
const claimed = Object.keys(st.holyToday.by).map(Number);
assert.ok(claimed.length > 3, `${claimed.length} claimed`);
const c = cal(day * DAY + WORK[0]);
for (const id of claimed) {
  const hh = st.households[st.pawns[id].household],
    had = Levies.capacity(st, hh, st.pawns[id], c),
    was = st.holyToday;
  st.holyToday = undefined;
  const whole = Levies.capacity(st, hh, st.pawns[id], c);
  st.holyToday = was;
  assert.ok(had <= WORK[1] - WORK[0] - EVENING.holy && had < whole, `pawn ${id}: ${had} hours of ${whole}`);
}
Sim.advance(st, 0.3);
let drawn = 0;
for (const hh of houses) {
  const lanes = VB['sim/ahead'].agenda(st, hh.holder).lanes;
  for (const m of hh.members.filter((x) => claimed.includes(x))) {
    drawn++;
    const row = [...lanes[m]].sort((x, y) => x.from - y.from);
    assert.ok(
      row.some((x) => x.kind === 'evening' && x.from % DAY === EVENING.hour - EVENING.holy),
      'the evening on its lane',
    );
    for (let i = 1; i < row.length; i++) assert.ok(row[i].from >= row[i - 1].to - 1e-6, 'and nothing over it');
  }
}
assert.ok(drawn > 2, `${drawn} lanes`);
// who went has the hours booked as owed; who did not go owes nothing
while (st.t < (day + 1) * DAY - 1) Sim.advance(st, 0.5);
const went = claimed.filter((id) => st.holyToday.by[id].went);
assert.ok(went.length > 2, `${went.length} went`);
for (const id of claimed) {
  const h = Levies.hours(st, id, day, day)[0],
    w = Holy.today(st, id, day)[1];
  if (went.includes(id))
    assert.ok(h.owed + h.demanded > w * 0.5 * (h.H / 12), `pawn ${id}: ${h.owed} of ${w} hours booked`);
  else assert.strictEqual(w, 0);
}
assert.deepStrictEqual(checkState(st, Sim), []);
console.log(`holytime ok: ${claimed.length} claimed, ${went.length} went, ${by.toFixed(1)} hours of the season`);

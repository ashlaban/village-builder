// @suite fast
// @suite integration --integration
// The clock counts whole 6-minute steps (VB-235): st.tick is its source of truth, so the same seed is the same run by any chunks of whole
// steps, and every hour's work runs in the step that reaches its hour, over decades, with no tolerance on a float.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim,
  { sha, canon } = require('./lib/canon.js');
const { DAY, YEAR, TICKS, WORK } = VB['sim/rules'],
  { ticking, advanceWithin, finishStep, stepUnderWay } = VB['sim/clock'];
const { checkState } = require('./lib/invariants.js');

// 1. The probe village (two villages, four farms, herds): the same state by chunks of the whole, a day, an hour and 0.1 hours over two days;
// with --integration (verify; VB-853) by chunks of the whole, a day and 0.1 hours over a year and a day, through every yearly entry of the
// calendar (the autumn meetings, the moving round, harvest, the year's turn). The populous year on the tiny map it replaced was deleted.
const year = process.argv.includes('--integration');
const { state: make } = require('./lib/probe.js');
const duration = year ? YEAR + DAY : 2 * DAY;
const hashes = [];
// 'rests': a step at a time, each left at every rest it offers (advanceWithin), as a page does that draws a frame meanwhile
for (const chunk of year ? [duration, DAY, 0.1, 'rests'] : [duration, DAY, 1, 0.1, 'rests']) {
  const st = make(),
    t0 = st.t;
  if (chunk === 'rests') {
    let rests = 0;
    for (let n = duration * TICKS; n > 0;) advanceWithin(st, () => true) ? n-- : rests++;
    assert(rests > duration * TICKS, `a step rests more than once (${rests} rests)`);
  } else for (let n = Math.round(duration / chunk), k = 0; k < n; k++) Sim.advance(st, chunk);
  assert.strictEqual(
    st.tick,
    Math.round(t0 * TICKS) + duration * TICKS,
    `chunks of ${chunk} h: whole steps across the probe`,
  );
  assert.strictEqual(st.t, st.tick / TICKS, 'st.t is the count of steps in hours');
  assert.deepStrictEqual(checkState(st), [], `chunks of ${chunk} h: invariants`);
  const keys = Object.keys(st)
    .filter((k) => k !== 'w')
    .sort();
  hashes.push({ chunk, hash: sha(keys.map((k) => `${k}:${canon(st[k])}`).join('\n')), living: st.living.length });
}
for (const h of hashes.slice(1)) assert.strictEqual(h.hash, hashes[0].hash, `chunks of ${h.chunk} h give the same run`);
// a step left half done is finished before anything else moves the run
{
  const st = make(),
    t0 = st.tick;
  assert.strictEqual(
    advanceWithin(st, () => true),
    false,
    'a step may rest',
  );
  assert(stepUnderWay(st), 'it is under way');
  assert.throws(() => Sim.advance(st, 0.1), /under way/, 'no other step begins meanwhile');
  finishStep();
  assert(!stepUnderWay(st) && st.tick === t0 + 1, 'finished, it is one step');
  Sim.advance(st, 0.1);
}
if (year) {
  console.log(
    `clock ok: ${duration} hours, one state by chunks of ${hashes.map((h) => h.chunk).join(', ')} h (${hashes[0].living} living)`,
  );
  process.exit(0);
}

// 2. The clock's arithmetic alone over 60 years, by whole steps of several sizes: every hour begins exactly once, in order, on the step
// that reaches it, where st.t is that hour exactly; the hour read from the count never disagrees with the hour of st.t.
const YEARS = 60;
for (const sizes of [[YEAR], [0.1], [1, 0.7, 0.3, 2.5]]) {
  const st = { tick: 6 * TICKS, t: 6 },
    end = 6 + YEARS * YEAR;
  let hour = 6,
    hours = 0,
    steps = 0;
  const each = (s) => {
    steps++;
    if (s.tick % TICKS === 0) {
      hour++;
      hours++;
      if (s.tick / TICKS !== hour || s.t !== hour)
        assert.fail(`sizes ${sizes}: hour ${hour} began at tick ${s.tick}, t ${s.t}`);
    }
    if (Math.floor(s.t) !== Math.floor(s.tick / TICKS))
      assert.fail(`sizes ${sizes}: t ${s.t} is in another hour than tick ${s.tick}`);
  };
  for (let i = 0; st.tick < end * TICKS; i++) ticking(st, sizes[i % sizes.length], each);
  assert(
    hours >= YEARS * YEAR && hours === Math.floor(st.tick / TICKS) - 6,
    `sizes ${sizes}: ${hours} hours begun in ${YEARS} years`,
  );
  assert.strictEqual(steps, st.tick - 6 * TICKS, `sizes ${sizes}: every step ended once`);
}
// 3. Whole steps only (VB-244): a part of a step, as a frame's worth, or a negative time is refused and leaves the state as it was.
for (const hours of [0.0731, 0.016, 0.05, 1.05, -0.1]) {
  const st = make(),
    before = sha(canon({ ...st, w: null }));
  assert.throws(() => Sim.advance(st, hours), /not a whole number of 6-minute steps/, `${hours} h is refused`);
  assert.strictEqual(sha(canon({ ...st, w: null })), before, `${hours} h refused leaves the state as it was`);
}
// Calendar ordering contracts, independent of explanatory notes and unrelated entries.
const { calendarRows, CALENDAR } = VB['sim/clock'];
const rows = calendarRows();
const before = (a, b) => {
  const x = CALENDAR.findIndex((e) => e.every === 'day' && e.owner === a);
  const y = CALENDAR.findIndex((e) => e.every === 'day' && e.owner === b);
  assert(x >= 0 && y > x, `${a} must precede ${b}`);
};
before('sim/paths', 'sim/routes'); // invalidate travel costs before refreshing routes
const modules = new Set(
  require('../tools/lib/modules.js')
    .files()
    .map((f) => f.slice(0, -3)),
);
for (const r of rows) assert(modules.has(r.owner), `calendar: ${r.note}: its owner ${r.owner} is not a module of src/`);
assert(Object.isFrozen(CALENDAR) && CALENDAR.every((e) => Object.isFrozen(e)), 'the calendar is frozen');
// the plans' review hours are the calendar's (sim/plans reviewHour, which reviewAfter also reads): the first over the steps of the night,
// the morning's planning (sim/plandays MORNING), done by that hour and before work starts; the others in one
const { reviewHour, MORNING } = VB['sim/plandays'],
  [morning, review] = CALENDAR.filter((e) => e.owner === 'sim/jobs' && e.every === 'hour');
assert.deepStrictEqual(
  morning.at,
  { hour: 0, tick: [MORNING.from, MORNING.from + MORNING.last + 1] },
  "the morning's planning is spread over the night",
);
assert.strictEqual(MORNING.from + MORNING.last, MORNING.hour * TICKS, 'and its last step is the first review hour');
assert.strictEqual(MORNING.hour + 1, WORK[0], 'the hour before work starts');
for (let h = 0; h < DAY; h++)
  assert.strictEqual(
    h === MORNING.hour || (h >= review.at.hour[0] && h < review.at.hour[1]),
    reviewHour(h),
    `review hour ${h}`,
  );
console.log(
  `clock ok: ${duration} hours, one state by chunks of ${hashes.map((h) => h.chunk).join(', ')} h (${hashes[0].living} living); ` +
    `${YEARS} years of the clock's arithmetic, every hour on its step; parts of a step refused; ${rows.length} calendar entries, required ordering holds`,
);

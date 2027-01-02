// @suite fast
// Being worn out, and the rest planned against it (sim/worn, sim/resting; Kim, 2 Jan 2027): long days wear a pawn out and slow its work, no
// more than the days are long; a day of rest planned by the head, or by the pawn itself, is a day without work, its task taken up again after;
// rested days mend it. A rest called off, one refused, and one in a save. On the tiny village of tests/player.js.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim,
  { DAY, WORK, TICKS } = VB['sim/rules'];
const Worn = VB['sim/worn'],
  { WORN, wornOf, restDays, restsToday, wornDay, slowed } = Worn,
  { rateOf } = VB['sim/work'];
const { tinyWorld, tinyState } = require('./lib/tiny.js'),
  { checkState } = require('./lib/invariants.js');
const rows = Array.from({ length: 12 }, (_, i) => (i < 2 ? 'FFFFFFFFFFFFFFFF' : '................'));
const FARMER = 0;
const make = () => {
  const st = tinyState(tinyWorld(rows), [{ at: [8, 7], farms: 3 }], { seed: 4 });
  st.naturalDeaths = false;
  return st;
};
const sound = (st, what) => assert.deepStrictEqual(checkState(st), [], `invariants, ${what}`);
// Days of `h` hours each passed for the farmer, by the day's own reckoning
const live = (st, h, days) => {
  for (let d = 0; d < days; d++) {
    (st.pawns[FARMER].worn ??= { hours: 0, today: 0, off: [] }).today = h; // a test's write
    wornDay(st);
  }
};

// 1. The hours of late follow the days, and slow the work once they are long
{
  const st = make(),
    p = st.pawns[FARMER],
    rate = rateOf(st, p);
  live(st, WORN.from, 60);
  assert.strictEqual(wornOf(st, FARMER), null, 'ordinary days wear nobody out');
  assert.strictEqual(rateOf(st, p), rate);
  live(st, 12, 60);
  const bad = wornOf(st, FARMER);
  assert.strictEqual(bad.level, 2, 'long days all season wear it badly');
  assert(
    bad.hours <= 12 && Math.abs(bad.slower - (1 - 1 / (1 + WORN.slow * (12 - WORN.from)))) < 1e-3,
    'no more than the days are long',
  );
  assert(Math.abs(rateOf(st, p) - rate * (1 - slowed(p))) < 1e-9, 'its work is slowed by as much');
  live(st, 0, 1);
  assert(
    wornOf(st, FARMER) === null || wornOf(st, FARMER).slower < bad.slower / 2,
    'one day of rest mends over half of it',
  );
  live(st, 0, 1);
  assert.strictEqual(wornOf(st, FARMER), null, 'two mend it all');
}

// 2. Work done is counted, and a day of rest planned has none of it
{
  const st = make();
  Sim.advance(st, DAY + WORK[0] - Sim.cal(st.t).hour);
  const day = Math.floor(st.t / DAY),
    hh = st.households[st.pawns[FARMER].household],
    rest = (target, args, actor = hh.holder) =>
      Sim.command(st, { actor, verb: 'rest', target, args, source: 'player' });
  assert.strictEqual(rest(FARMER, { day: day + 1 }), true);
  assert.deepStrictEqual(restDays(st, FARMER), [day + 1]);
  assert.notStrictEqual(rest(FARMER, { day: day + 1 }), true, 'not twice');
  assert.notStrictEqual(rest(FARMER, { day: day - 1 }), true, 'not a day gone by');
  assert.notStrictEqual(rest(FARMER, { day: day + 2, off: true }), true, 'no rest to call off');
  assert.strictEqual(rest(FARMER, { day: day + 2 }), true);
  assert.strictEqual(rest(FARMER, { day: day + 2, off: true }), true, 'called off');
  Sim.advance(st, WORK[1] - WORK[0]);
  const worked = st.pawns[FARMER].worn.today;
  assert(worked > 0, 'the day before it works');
  const back = Sim.load(st.w, JSON.parse(JSON.stringify(Sim.save(st))));
  assert.deepStrictEqual(back.pawns[FARMER].worn, st.pawns[FARMER].worn, 'kept in a save');
  Sim.advance(st, DAY);
  assert(restsToday(st, FARMER) && st.pawns[FARMER].worn.today === 0, 'no work on the day of rest');
  assert.strictEqual(st.agents[FARMER].job, null);
  Sim.advance(st, DAY);
  assert(st.pawns[FARMER].worn.today > 0, 'the day after it works again');
  assert.deepStrictEqual(restDays(st, FARMER), [], 'a rest past is dropped');
  // begun in the day: the task in hand is let go at once
  Sim.advance(st, WORK[0] + 3 + DAY - WORK[1]);
  assert.strictEqual(rest(FARMER, { day: Math.floor(st.t / DAY) }), true);
  assert.strictEqual(st.agents[FARMER].job, null);
  sound(st, 'rested');
}
// 3. A leg of work under way at midnight counts on both days
{
  const st = make(),
    a = st.agents[FARMER];
  Sim.advance(st, 2 * DAY - Sim.cal(st.t).hour);
  a.leg = { kind: 'work', t: st.tick - 4 * TICKS, by: 'head' }; // a test's write: at work since 20:00
  st.pawns[FARMER].worn = { hours: 0, today: 0, off: [] };
  wornDay(st);
  assert.strictEqual(st.pawns[FARMER].worn.hours, 4 / WORN.days, 'its hours before midnight are in the day that ends');
}
console.log('worn: long days slow, a planned rest is a day without work, and mends');

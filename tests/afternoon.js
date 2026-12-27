// @suite fast
// The day planned whole in the morning (Kim, 3 Dec; VB-1546's allotment at 14:00 dropped): the household's day is allotted once, in the
// night before work (Kim, 25 Dec 2026), over the whole working day; nothing allots it again at 14:00. On the probe island's solo settler.
const VB = require('../src/load.js'),
  Sim = VB.sim,
  Plans = VB['sim/plans'];
const { scenario } = require('./lib/probe.js');
const { TICKS, DAY, WORK } = VB['sim/rules'];
const { MATCH } = VB['sim/roles'];
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('AFTERNOON FAIL:', m);
  }
};
const st = scenario('solo', 7),
  hh = st.households[st.liveHouseholds[0]],
  D = 4; // a day the settler is at work through the early afternoon
// on to the step that ends at hour h of day D (the clock's count, sim/clock: the hour's work is that step's)
const until = (h) => {
  while (st.tick < Math.round((D * DAY + h) * TICKS)) Sim.advance(st, 1 / TICKS);
};
const day = () => Plans.planOf(st, 'household', hh.id).day;
until(WORK[0]);
const morning = day().made;
check(
  morning >= D * DAY && morning < D * DAY + WORK[0],
  `the day allotted in the night before work (made ${morning % DAY})`,
);
until(MATCH.day.afternoon + 0.5);
check(day().made === morning, `nothing allots the day again at ${MATCH.day.afternoon}:00 (made ${day().made % DAY})`);
if (failed) process.exit(1);
console.log('afternoon ok: the day allotted once, in the night before work');

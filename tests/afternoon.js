// @suite fast
// The day planned whole in the morning (Kim, 3 Dec; VB-1546's allotment at 14:00 dropped): the household's day is allotted once, in the
// night before work (Kim, 25 Dec 2026), over the whole working day; nothing allots it again at 14:00 (MATCH.day.afternoon stays the cook's hour). Work that
// arrives in the day is slotted into the lists as they stand, and a task due today calls its hand: the meal, posted at the cook's hour,
// heads the lone settler's list beside the morning's water and he leaves his work for it. On the probe island's solo settler.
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
  id = hh.holder,
  a = st.agents[id],
  D = 4; // a day the settler is at work through the early afternoon (day 4, then 5 from 13 Dec 2026, 4 again once the shelter ground is cleared first, 15 Dec, 5 once erosion follows the steepest way down, 17 Dec, 4 once walking reads the terrain's layers, 17 Dec, 7 once the head plans its fellings, sim/ways, 17 Dec, 3 once crops answer the summers' warmth, 19 Dec, 4 once lakes stand at their own level, 20 Dec: on days 4 to 10 the milk posted at 6:00 has the day allotted again)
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
until(MATCH.day.afternoon - 0.5);
const busy = a.job;
check(busy && !/^cook/.test(busy.key), `before the cook's hour the settler is at other work (${busy && busy.key})`);
until(MATCH.day.afternoon + 0.5);
check(day().made === morning, `nothing allots the day again at ${MATCH.day.afternoon}:00 (made ${day().made % DAY})`);
const cook = day().lists[id].find((k) => /^cook/.test(k));
check(!!cook, `the meal posted at the cook's hour is slotted into his list (${day().lists[id]})`);
// a load on its way home is brought in first (VB-581: a hand that can walk on is not released until it has; since the seed's wind blows
// from the south-west to west, 21 Dec 2026, he is carrying logs home at the cook's hour on day 4), then the meal calls him
const hauling = a.load > 0;
for (let k = 0; k < 4 * TICKS && a.load > 0; k++) Sim.advance(st, 1 / TICKS);
check(
  a.job && a.job.key === cook,
  `he leaves the ${busy && busy.kind} for the meal${hauling ? ', its load brought in' : ''} (${a.job && a.job.key})`,
);
if (failed) process.exit(1);
console.log(
  `afternoon ok: the day allotted once, in the morning; at ${MATCH.day.afternoon}:00 the meal is slotted in and calls its hand`,
);

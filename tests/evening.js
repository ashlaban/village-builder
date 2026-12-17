// @suite fast
// VB-1547: a task of a kind a household lives by, once begun, is carried to its end though the work day ends (sim/kinds carriedOn), and
// the water may be begun after work, until MATCH.day.evening (sim/jobs eveningCall). On the probe island's solo settler: a foundation at work
// at 17:54 is let go at 18:00; water taken at 17:42 is still in hand after 18:00 and delivered; water not in at 19:00 (posted at 18:30, after
// the end of work's call) is fetched that evening; the wood of a cold house is lived by, of a warm one with a full pile not.
const VB = require('../src/load.js'),
  Sim = VB.sim,
  Jobs = VB['sim/jobs'];
const { scenario } = require('./lib/probe.js');
const { openGround } = require('./lib/tiny.js');
const { TICKS, DAY, WORK, cal } = VB['sim/rules'];
const { MATCH } = VB['sim/roles'];
const { KINDS, carriedOn } = VB['sim/kinds'];
const { issue } = VB['sim/commands'];
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('EVENING FAIL:', m);
  }
};
const st = openGround(scenario('solo', 7)), // on summer ground, as its hours were set (VB-808)
  hh = st.households[st.liveHouseholds[0]],
  id = hh.holder,
  a = st.agents[id],
  f = st.farmsteads[hh.farmstead];
// on to the step that ends at hour h of day d (the clock's count, sim/clock: the hour's work is that step's)
const until = (d, h) => {
  while (st.tick < Math.round((d * DAY + h) * TICKS)) Sim.advance(st, 1 / TICKS);
};
// the day's water fetched before dawn (a test's write), so that it is not posted in the day; then wanted again at hour h, posted as the
// due-queue posts it
const waterAt = (d, h) => {
  until(d, WORK[0] - 1.5);
  hh.waterDay = d;
  until(d, h);
  hh.waterDay = d - 1;
  const key = `water:h${hh.id}:${d}`;
  Jobs.post(st, key, 'water', { type: 'household', id: hh.id }, f.house, { farm: f });
  return key;
};
// the rule's declarations: water and cooking lived by, and the water alone begun in the evening
check(
  KINDS.water.rhythm?.vital === true &&
    KINDS.cook.rhythm?.vital === true &&
    !KINDS.reap.rhythm?.vital &&
    !KINDS.clear.rhythm?.vital,
  'the kinds lived by',
);
check(KINDS.water.rhythm?.evening && !KINDS.cook.rhythm?.evening, 'only the water is begun in the evening');
// the water's rule posts at the end of work's last ask (18:00) and not from the evening's hour
const posted = [],
  waterWas = hh.waterDay;
for (const hour of [WORK[1], MATCH.day.evening]) {
  hh.waterDay = -1;
  KINDS.water.available(st, hh, f, { hour, day: 0 }, (key) => posted.push([hour, key]));
}
hh.waterDay = waterWas; // the probe's own, so that the run below is the settler's as seeded (VB-1544)
check(
  posted.length === 1 && posted[0][0] === WORK[1],
  `the water posted at 18:00, not at 20:00 (${JSON.stringify(posted)})`,
);
// 1. the first day the settler is at work not lived by at 17:54 (the foundation of his house, a clearing): at 18:00 it is let go and he
// goes home (day 3 until VB-1666 put the shelter on the house tile; day 4 until the wood took its worth, sim/value, and his days shifted)
let D1 = 2;
for (; D1 < 16; D1++) {
  until(D1, WORK[1] - 0.1);
  if (a.job && !carriedOn(st, a.job) && a.leg && a.leg.kind === 'work') break;
}
const clearing = a.job;
check(
  D1 < 16 && clearing && !carriedOn(st, clearing) && a.leg && a.leg.kind === 'work',
  `at 17:54 the settler is at work not lived by (${clearing && clearing.kind}, day ${D1})`,
);
until(D1, WORK[1] + 0.1);
// (he goes home, or to the day's water, which may be begun after work)
check(
  (!a.job && (!!a.homeward || a.inside)) || (a.job && a.job.kind === 'water'),
  `at 18:00 the foundation is let go (${a.job && a.job.kind}, ${a.leg && a.leg.kind})`,
);
// 2. day 16 (day 5 until VB-721 moved the settler's field to drier ground, day 10 until VB-1544 had him raise a booth first): water
// taken at 17:42 is still his after 18:00, and delivered that evening
const D2 = 20; // day 16 until VB-1666
const k10 = waterAt(D2, WORK[1] - 0.05); // VB-1812: drawn at the house's own well in WATER.draw, so taken just before 18:00
check(issue(st, VB['sim/fit'].workCommand(id, k10, 'planner')) === true, 'the settler takes the water at 17:42');
until(D2, WORK[1] - 0.1);
const before = a.leg && a.leg.kind,
  n = a.assigned.assignments; // the tasks it has taken: one let go at 18:00 and called again would count anew
until(D2, WORK[1] + 0.02);
check(
  a.job && a.job.key === k10 && a.assigned.assignments === n,
  `after 18:00 the water begun (${before} at 17:54) is still in hand, never let go (${a.job && a.job.key})`,
);
until(D2, MATCH.day.evening);
check(hh.waterDay === D2, `the water taken at 17:42 is in by 20:00 (waterDay ${hh.waterDay})`);
// 3. day 18 (day 12 until VB-1544): water wanted from 18:30, after the end of work's call; at 19:00 it is not in, and the evening's call sends the settler
// the first such day from day 22 on whose 18:54 finds the settler free (day 18 until VB-1666; a fixed 22 until the wood was planned ahead,
// Kim 15 Dec 2026, and his days shifted)
let D3 = 22,
  k12 = '';
for (; D3 < 40; D3++) {
  k12 = waterAt(D3, WORK[1] + 0.5);
  until(D3, WORK[1] + 0.9);
  if (hh.waterDay !== D3 && !a.job) break;
}
check(hh.waterDay !== D3 && !a.job, `at 18:54 the water is not in (waterDay ${hh.waterDay}) and the settler is free`);
const n3 = a.assigned.assignments;
until(D3, WORK[1] + 1.04);
// sent at 19:00: the water in hand, or already in, drawn in the step it was taken (VB-1812: at the house's own well the goal walks
// nowhere, so its drawing begins at once)
check(
  (a.job && a.job.key === k12) || (hh.waterDay === D3 && a.assigned.assignments > n3),
  `at 19:00 the evening's call sends the settler for the water (${a.job && a.job.key}, waterDay ${hh.waterDay})`,
);
until(D3, MATCH.day.evening + 1);
check(hh.waterDay === D3, `the water not in at 19:00 is in that evening (waterDay ${hh.waterDay})`);
check(a.inside && !a.job, `and the settler, free, has gone in (inside ${a.inside})`);
// 4. day 20 (day 14 until VB-1544): none is begun from the evening's hour: water wanted at 20:30 stands unfetched
const D4 = D3 + 2; // day 20 until VB-1666
const k14 = waterAt(D4, MATCH.day.evening + 0.5);
until(D4, 23.5);
check(
  hh.waterDay !== D4 && !a.job && st.jobs.get(k14) && !st.jobs.get(k14).claims.length,
  'water wanted at 20:30 is not begun',
);
// 5. the wood of a cold house is lived by; of a warm house with a full pile, not
const wood = { kind: 'wood', farm: f },
  was = [hh.cold, hh.goods.wood, hh.goods.timber];
hh.goods.timber = 0; // no timber home to cut (VB-1775: the wood as methods may leave some home at this hour)
hh.cold = 0.5;
const cold = carriedOn(st, wood);
hh.cold = 0;
hh.goods.wood = 100;
const warm = carriedOn(st, wood);
[hh.cold, hh.goods.wood, hh.goods.timber] = was;
check(cold && !warm, `the wood lived by in a cold house (${cold}), not in a warm one with a full pile (${warm})`);
if (failed) process.exit(1);
console.log(
  `evening ok: the day's work let go at 18:00; water taken at 17:42 delivered; water not in at 19:00 fetched that evening (${cal(st.t).hour} h)`,
);

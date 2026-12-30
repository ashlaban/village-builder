// @suite fast
// VB-1547: a task of a kind a household lives by, once begun, is carried to its end though the work day ends (sim/kinds carriedOn), and
// the wood of a cold house may be begun after work, until MATCH.day.evening (sim/day eveningCall). On the probe island's solo settler: a
// foundation at work at 17:54 is let go at 18:00; wood wanted at 18:30 by a cold house is taken at 19:00, that wanted at 20:30 is not;
// the wood of a cold house is lived by, of a warm one with a full pile not.
const VB = require('../src/load.js'),
  Sim = VB.sim,
  Jobs = VB['sim/jobs'];
const { scenario } = require('./lib/probe.js');
const { openGround } = require('./lib/tiny.js');
const { TICKS, DAY, WORK } = VB['sim/rules'];
const { MATCH } = VB['sim/roles'];
const { carriedOn } = VB['sim/kinds'];
const { setAutoOff } = require('./lib/byhand.js')(VB);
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
// firewood to cut from the timber at home (a test's writes), wanted at hour h of day d by a cold house, posted as the due-queue posts it
const woodAt = (d, h) => {
  until(d, h);
  hh.cold = 0.5;
  hh.goods.wood = 0;
  hh.goods.timber = 40; // more than a building step holds back
  const key = `firewood:evening:${d}`;
  Jobs.post(st, key, 'firewood', { type: 'household', id: hh.id }, f.house, { farm: f });
  return key;
};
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
// (he goes home, or to a cold house's wood, which may be begun after work)
check(
  (!a.job && (!!a.homeward || a.inside)) || (a.job && carriedOn(st, a.job)),
  `at 18:00 the foundation is let go (${a.job && a.job.kind}, ${a.leg && a.leg.kind})`,
);
// 2. a cold house's wood wanted from 18:30, after the end of work's call: at 19:00 the evening's call sends the settler
const D2 = D1 + 2,
  k2 = woodAt(D2, WORK[1] + 0.5);
if (a.job) VB['sim/agents'].release(st, a); // a test's write: free that evening
until(D2, WORK[1] + 0.9);
check(!a.job || a.job.key === k2, `at 18:54 the settler is free (${a.job && a.job.key})`);
const cut = () => 40 - hh.goods.timber; // the timber cut into firewood
check(cut() === 0, 'none cut yet');
until(D2, MATCH.day.evening);
check(cut() > 0, `at 19:00 the evening's call sends the settler: the wood is cut by 20:00 (${cut()})`);
// 3. none is begun from the evening's hour: wood wanted at 20:30 stands
const D3 = D2 + 2;
until(D3, MATCH.day.evening + 0.4);
if (a.job) VB['sim/agents'].release(st, a); // a test's write
const k3 = woodAt(D3, MATCH.day.evening + 0.5);
until(D3, 23.5);
check(!a.job && st.jobs.get(k3) && !st.jobs.get(k3).claims.length, 'wood wanted at 20:30 is not begun');
// the same for the settler played, on its own plan with no sleeping hours (Kim, 30 Dec 2026: it stops at 18:00 like everyone else)
{
  const s2 = Sim.load(st.w, JSON.parse(JSON.stringify(Sim.save(st)))),
    h2 = s2.households[hh.id];
  Sim.inhabit(s2, id);
  setAutoOff(s2, id);
  Sim.plan(s2, id, 'routine', { kinds: [] }); // a plan of its own
  for (const [d, h, by, begun] of [
    [D3 + 2, WORK[1] + 0.5, MATCH.day.evening, true],
    [D3 + 4, MATCH.day.evening + 0.5, DAY + WORK[0], false],
  ]) {
    const to = (x) => Sim.advance(s2, d * DAY + x - s2.t);
    to(h);
    if (s2.agents[id].job) VB['sim/agents'].release(s2, s2.agents[id]); // a test's write
    Object.assign(h2, { cold: 0.5 });
    Object.assign(h2.goods, { wood: 0, timber: 40 });
    Jobs.post(s2, `firewood:own:${d}`, 'firewood', { type: 'household', id: h2.id }, f.house, {
      farm: s2.farmsteads[h2.farmstead],
    });
    to(by - 0.1);
    check(
      h2.goods.timber < 40 === begun,
      `by hand, wood wanted at ${h} is ${begun ? 'cut by 20:00' : 'left for the morning'}`,
    );
  }
}
// 4. the wood of a cold house is lived by; of a warm house with a full pile, not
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
console.log("evening ok: the day's work let go at 18:00; a cold house's wood begun at 19:00, none from 20:00");

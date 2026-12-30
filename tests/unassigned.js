// @suite fast
// Kim, 30 Dec 2026: "how can there be progress on the unassigned field?" Three fields planned by hand in spring, one of them given to
// nobody. The share done the plan strip draws is read from the task's own hours left (sim/ahead `toil`): they are the same whoever is
// given the task, and fall only as it is worked. And each step of a field follows the one before within the hour or so: the clearing
// waited for the head's next planning day, and so did the breaking once the fields were cleared, the household idle meanwhile.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const { tinyWorld } = require('./lib/tiny.js');
const { bfs } = VB['sim/hex'];
const { farmable } = VB['sim/crops'];
const rows = Array.from({ length: 12 }, (_, i) => (i < 2 ? 'FFFFFFFFFFFFFFFF' : '................'));
const st = Sim.seed(tinyWorld(rows), 7, 'founders', null, { hand: true });
st.naturalDeaths = false;
const hh = st.households.find((h) => !h.dissolved && h.farmstead !== null && h.members.length > 1),
  P = hh.holder,
  other = hh.members.find((m) => m !== P);
Sim.inhabit(st, P);
Sim.setAuto(st, P, false);
const home = st.farmsteads[hh.farmstead].house,
  sites = [];
while (Sim.cal(st.t).season === 3 || VB['sim/climate'].frozenAt(st, home)) Sim.advance(st, 6); // no ground is cleared while frozen
for (const [j, d] of bfs(st.w, home, 6, () => true).dist)
  if (sites.length < 3 && d >= 1 && farmable(st.w, j) && Sim.plan(st, P, 'add', { plant: j }) === true) sites.push(j);
assert.strictEqual(sites.length, 3, 'three fields planned');
const place = (site) => VB['sim/steps'].taskPlan(st, P).tasks.findIndex((t) => t.kind === 'plant' && t.site === site),
  entry = (site) => Sim.agenda(st, P).plan.find((e) => e.kind === 'plant' && e.site === site),
  hand = (site, who) => assert.strictEqual(Sim.plan(st, P, 'hand', { i: place(site), hand: who }), true),
  jobOf = (site, kind) => [...st.jobs.values()].find((j) => j.kind === kind && j.site === site),
  near = (a, b, what) => assert(Math.abs(a - b) < 1e-6, `${what}: ${a} against ${b}`);

// ---- the hours a share done is read from ----
const free = sites[2],
  whole = entry(free).toil,
  alone = entry(free).hours.mid;
assert(whole > 0, 'work to do');
hand(free, [P, other]);
assert(entry(free).hours.mid < alone, 'two hands take fewer hours');
near(entry(free).toil, whole, 'the work itself is the same with two hands');
hand(free, null);
hand(sites[0], [P]);
hand(sites[1], [other]);
near(entry(free).toil, whole, 'nor less for being given to nobody again');

// ---- nothing done, no progress; the first clearing begins today ----
const last = st.plans.households.get(hh.id).last,
  worked = new Set();
let idle = 0;
for (let n = 0; n < 80 && !worked.has('break'); n++) {
  Sim.advance(st, 1);
  for (const m of hh.members) if (st.agents[m].job) worked.add(st.agents[m].job.kind);
  const c = jobOf(free, 'clear');
  if (c && !c.claims.length && c.done === 0) near(entry(free).toil, whole, 'posted, and not begun');
  if (n < 4) idle = worked.has('clear') ? 0 : n + 1;
}
assert(idle < 4, 'the clearing is begun within hours of being planned');
// ---- the breaking follows the clearing before the head's next planning day ----
assert(worked.has('break'), 'the breaking follows the clearing');
const days = Math.floor(st.t / Sim.DAY) - last;
assert(days < 4, `not after a week's wait: ${days} days since the head planned`);
assert(
  sites.some((s) => entry(s).toil < whole - 1),
  'and what is done shows',
);
console.log('unassigned ok: a share done comes of work, and a field planned by hand does not wait between its steps');

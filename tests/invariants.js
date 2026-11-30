// @suite extended
// State invariants (tests/lib/invariants.js): a hand-broken state is reported. That they hold after every game day of long runs is
// checked on the shared runs (tests/runs.js: founders and heirs) and the fixtures' run (tools/fixtures.js WATCHED: populous).
const VB = require('./lib/owner-caches.js').loadWithRoleChecks(),
  G = VB.gen,
  Sim = VB.sim;
const { checkState } = require('./lib/invariants.js');
function seed(scenario, sd) {
  const it = G.generate(sd, { cols: 120, rows: 85 });
  let r;
  while (!(r = it.next()).done);
  return Sim.seed(r.value, sd, scenario);
}
let failed = 0;
const st = seed('founders', 7),
  hh = st.households.find((h) => h.members.length > 1);
hh.members.pop();
if (!checkState(st).some((m) => m.includes('in no household'))) {
  failed++;
  console.error('INVARIANTS FAIL: a pawn removed from its household is not reported');
}
const st2 = seed('founders', 7),
  wet = st2.w.river.findIndex((x) => x > 0);
st2.farmsteads[0].house = wet;
if (!checkState(st2).some((m) => m.includes('house on river tile'))) {
  failed++;
  console.error('INVARIANTS FAIL: a house moved onto a river is not reported');
}
if (failed) process.exit(1);
console.log('invariants ok: hand-broken states reported');

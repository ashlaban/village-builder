// @suite extended
// State invariants (tests/lib/invariants.js) hold after every game day of long runs; a hand-broken state is reported.
const VB = require('./lib/owner-caches.js').loadWithRoleChecks(), G = VB.gen, Sim = VB.sim;
const { checkState } = require('./lib/invariants.js');
// populous is watched in the fixtures' run instead (seed 7, small map, 40 years: tools/fixtures.js WATCHED, asserted by tests/fixtures.js)
const RUNS = [['founders', 7, 20], ['founders', 42, 20], ['heirs', 7, 20], ['heirs', 42, 20]];
function seed(scenario, sd) {
  const it = G.generate(sd, { cols: 120, rows: 85 }); let r; while (!(r = it.next()).done);
  return Sim.seed(r.value, sd, scenario);
}
let failed = 0;
for (const [scenario, sd, years] of RUNS) {
  const st = seed(scenario, sd);
  for (let d = 0; d < years * Sim.YEAR_DAYS; d++) {
    Sim.advance(st, Sim.DAY);
    const bad = checkState(st);
    if (bad.length) { failed++; console.error(`INVARIANTS FAIL: ${scenario} seed ${sd}, day ${d + 1} (year ${Math.floor(d / Sim.YEAR_DAYS) + 1}):\n  ${bad.slice(0, 8).join('\n  ')}`); break; }
  }
}
const st = seed('founders', 7), hh = st.households.find((h) => h.members.length > 1);
hh.members.pop();
if (!checkState(st).some((m) => m.includes('in no household'))) { failed++; console.error('INVARIANTS FAIL: a pawn removed from its household is not reported'); }
const st2 = seed('founders', 7), wet = st2.w.river.findIndex((x) => x > 0);
st2.farmsteads[0].house = wet;
if (!checkState(st2).some((m) => m.includes('house on river tile'))) { failed++; console.error('INVARIANTS FAIL: a house moved onto a river is not reported'); }
if (failed) process.exit(1);
console.log(`invariants ok: ${RUNS.length} runs`);

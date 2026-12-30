// @suite fast
// VB-2166: the walls' timber of a farm's own cottage is fetched as the cottage is raised. The lone settler raised its foundation and
// then waited all year: the timber trips were posted as ordinary work, below its firewood and its fields, while the cottage's stages
// came before other work once the cottage did not wait (sim/building cottageWaits, MATCH.urgency.shelter). Now the trips rank as the
// stages do. On the probe island's unplayed solo settler.
const VB = require('../src/load.js'),
  Sim = VB.sim;
const { scenario } = require('./lib/probe.js');
const { DAY, TICKS } = VB['sim/rules'];
const assert = require('assert');
const st = scenario('solo', 7),
  site = () => st.sites.find((s) => s.farm !== undefined);
const day = () => {
  for (let k = 0; k < DAY * TICKS; k++) Sim.advance(st, 1 / TICKS);
};
let d = 0;
while (site() && VB['sim/sites'].plotOf(st, site()).open < 1 && d < 40) (day(), d++);
assert(site() && VB['sim/sites'].plotOf(st, site()).open === 1, `the foundation laid by day ${d}`);
const walls = () => VB['sim/sites'].plotOf(st, site()).steps[1];
const trips = [...st.jobs.values()].filter((j) => j.kind === 'timber' && j.key.startsWith(`timber:s${site().id}`));
// one timber pile (sim/building drawHome): the timber felled home before the foundation went into the walls; what they still lack is
// fetched by trips set down on the pile
if (walls().wood < 18) {
  assert(trips.length > 0, "the walls' timber trips are posted");
  assert(
    trips.every((j) => j.shelter && j.toPile),
    'the trips rank as the cottage does while it does not wait, and fill the pile',
  );
}
const from = d;
for (let k = 0; k < 4; k++) (day(), d++);
// two trips of three loads within a game week, one afternoon of it with the herds (VB-2455: it tends them once a week); the rest waits for
// the next slack, as the cottage does
assert(walls().wood >= 6, `the walls' timber begun by day ${d} (foundation on day ${from}; ${walls().wood} loads)`);
// in a village whose wood is gone, timber come by otherwise (bought, given) goes into the walls within the hour (Kim, 26 Dec 2026)
{
  const hh = st.households[0],
    s = walls();
  hh.goods.timber = 0; // lint-allow: owner a test's empty pile
  // no cutting planned: it would have reserved the load for the fire (VB-2449)
  const plan = st.plans.households.get(hh.id);
  if (plan) plan.ahead = plan.ahead.filter((x) => x.what.goal?.kind !== 'firewood'); // lint-allow: owner a test's plan
  s.wood = 10; // lint-allow: owner a test's walls half supplied
  s.done = 0; // lint-allow: owner a test's walls not begun
  for (const v of st.villages) v.wood = []; // lint-allow: owner a test's wood is gone
  VB['sim/stores'].put(st, hh, 'timber', 1, 'felling');
  Sim.advance(st, 1 + 1 / TICKS);
  assert(Math.abs(s.wood - 11) < 1e-9, `the load is in the walls: 10 to ${s.wood}`);
}
console.log(`cottagetimber: foundation by day ${from}, ${walls().wood} loads of the walls' timber by day ${d}`);

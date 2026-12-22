// Farmer-trader (22 Dec 2026): why few smithies are begun. Throwaway measurement, not game code.
// node docs/mocks/farmer-trader/smithy-why.js SEED YEARS
// Once a game day, for each household head on its own farm, the first reason of the smithy stage (sim/ironwork, at 41) that holds it
// back: no bloom, iron does not pay, a forge in reach, a project under way or not allowed, or the stone, clay or iron not free.
const root = require('path').resolve(__dirname, '../../..');
const VB = require(root + '/src/load.js');
const [seed = 7, years = 10] = process.argv.slice(2);
const Sim = VB['sim'], I = VB['sim/ironwork'], S = VB['sim/stores'], P = VB['sim/projects'];
const it = VB['gen'].generate(+seed, { cols: 180, rows: 130 });
let r;
while (!(r = it.next()).done);
const st = Sim.seed(r.value, +seed, 'populous', null, {});
const R = {};
const free = (hh, g) => S.heldOf(hh, g) - S.reserved(st, hh, g);
for (let d = 0; d < Math.round((+years * Sim.YEAR) / Sim.DAY); d++) {
  Sim.advance(st, Sim.DAY);
  if (d < 48) continue;
  for (const id of st.liveHouseholds) {
    const hh = st.households[id];
    if (hh.farmstead === null || hh.holder === null) continue;
    const f = st.farmsteads[hh.farmstead];
    if (f.household !== hh.id) continue;
    const why = I.forgeOf(st, hh) ? 'forge in reach'
      : !I.ironPays(st, hh) ? 'iron does not pay'
      : free(hh, 'metal/iron') < 1 + I.mendingNeed(st, hh) ? 'no bloom beyond mending'
      : free(hh, 'stone') < I.SMITHY.stone ? 'no stone'
      : free(hh, 'clay') < I.SMITHY.clay ? 'no clay'
      : !P.mayBegin(st, hh, 'smithy') ? 'project not allowed now'
      : 'could begin';
    R[why] = (R[why] || 0) + 1;
  }
}
console.log(JSON.stringify({ seed: +seed, reasons: R }));

// Farmer-trader (21 Dec 2026): why makers with iron placed smelt short of it. Throwaway measurement, not game code.
// node docs/mocks/farmer-trader/orders3.js SEED YEARS
// Each game day of autumn and winter, for each household whose head placed iron (plan.placed): whether it wants iron (held below
// target), and if so what it lacks to smelt: ore (IRON.ore), free wood (IRON.wood), or nothing (it could smelt but did not that day).
const root = require('path').resolve(__dirname, '../../..');
const VB = require(root + '/src/load.js');
const [seed = 7, years = 10] = process.argv.slice(2);
const Sim = VB['sim'], T = VB['sim/targets'], S = VB['sim/stores'], I = VB['sim/ironwork'];
const it = VB['gen'].generate(+seed, { cols: 180, rows: 130 });
let r;
while (!(r = it.next()).done);
const st = Sim.seed(r.value, +seed, 'populous', null, {});
const D = { days: 0, wants: 0, noOre: 0, noWood: 0, could: 0, smelted: 0, oreHeld: 0 };
const last = new Map();
for (let d = 0; d < Math.round((+years * Sim.YEAR) / Sim.DAY); d++) {
  Sim.advance(st, Sim.DAY);
  const season = Sim.calendar ? Sim.calendar(st).season : Math.floor((st.t % Sim.YEAR) / (Sim.YEAR / 4));
  if (season < 2) continue;
  for (const [id, p] of st.plans.households) {
    if (!p.placed || !(p.placed.metal.iron > 0)) continue;
    const hh = st.households[id];
    if (!hh || hh.dissolved) continue;
    D.days++;
    const held = S.heldOf(hh, 'metal/iron');
    if (last.has(id) && held > last.get(id) + 0.5) D.smelted++;
    last.set(id, held);
    if (held >= T.target(st, hh, 'metal/iron') - 1e-9) continue;
    D.wants++;
    D.oreHeld += S.heldOf(hh, 'ore/bog');
    if (S.heldOf(hh, 'ore/bog') < I.IRON.ore) D.noOre++;
    else if (S.freeOf(st, hh, 'wood') < I.IRON.wood) D.noWood++;
    else D.could++;
  }
}
D.oreHeld = Math.round(D.oreHeld / Math.max(1, D.wants) * 10) / 10;
console.log(JSON.stringify({ seed: +seed, ...D }));

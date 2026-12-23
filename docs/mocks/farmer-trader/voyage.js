// Farmer-trader tier 2 (23 Dec 2026): what the village's trading voyage does in play. Throwaway measurement, not game code.
// node docs/mocks/farmer-trader/voyage.js SEED YEARS ARM   (ARM: on | off; off sets VOYAGE.least out of reach, so none is called)
// One JSON line: living, hungry days, voyages called and set out, households joined, own parties, iron held, tools above half.
const root = require('path').resolve(__dirname, '../../..');
const VB = require(root + '/src/load.js');
const [seed = 7, years = 10, arm = 'on'] = process.argv.slice(2);
const Sim = VB['sim'];
if (arm === 'off') VB['sim/voyage'].VOYAGE.least = 1e9;
const it = VB['gen'].generate(+seed, { cols: 180, rows: 130 });
let r;
while (!(r = it.next()).done);
const st = Sim.seed(r.value, +seed, 'populous', null, {});
let joined = 0, shares = 0, seen = new Set(), toolDays = 0, toolHalf = 0;
for (let d = 0; d < Math.round((+years * Sim.YEAR) / Sim.DAY); d++) {
  Sim.advance(st, Sim.DAY);
  for (const x of st.voyages || [])
    if (x.due && !seen.has(x.id + ':' + x.village)) {
      seen.add(x.id + ':' + x.village);
      joined += Object.keys(x.due).length;
      shares += Object.values(x.due).reduce((s, n) => s + n, 0);
    }
  if (d % 12 === 0)
    for (const id of st.liveHouseholds || []) {
      const h = st.households[id];
      if (h.farmstead === null || h.dissolved) continue;
      toolDays++;
      if ((h.tools ?? 0) > 0.5) toolHalf++;
    }
}
const hungry = st.households.reduce((s, h) => s + (h.hungryDays || 0), 0);
console.log(JSON.stringify({ seed: +seed, arm, living: st.pawns.filter((p) => p.died === null).length, hungry,
  called: VB.count.voyagesCalled || 0, out: VB.count.voyagesOut || 0, joined, blooms: shares,
  parties: VB.count.tradeParties || 0, toolsAboveHalf: +(toolHalf / Math.max(1, toolDays)).toFixed(3) }));

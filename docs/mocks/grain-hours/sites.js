// Throwaway: settlers' sites as plot plans, measured. VBROOT=checkout node sites.js SEED YEARS
const root = process.env.VBROOT, VB = require(root + '/src/load.js'), G = VB['gen'], Sim = VB['sim'];
const seed = +process.argv[2], years = +process.argv[3];
const it = G.generate(seed, { cols: 180, rows: 130 }); let r; while (!(r = it.next()).done);
const st = Sim.seed(r.value, seed, 'populous', null);
const staked = new Map(), took = []; let seen = 0;
for (let y = 1; y <= years; y++) {
  for (let d = 0; d < Sim.YEAR_DAYS; d++) {
    Sim.advance(st, 24);
    for (const s of st.sites || []) if (s.farm === undefined && !staked.has(s.id)) staked.set(s.id, st.t);
  }
}
const tally = {};
for (const e of st.record) if (/^site|^left$|^plot|^torp|^founded|^cottage/.test(e.kind || '')) tally[e.kind] = (tally[e.kind] || 0) + 1;
const hh = st.households.filter((h) => !h.dissolved && h.farmstead !== null && h.members.length);
console.log(JSON.stringify({
  seed, living: st.pawns.filter((p) => p.alive).length, hh: hh.length,
  hungry: st.households.reduce((s, h) => s + (h.hungryDays || 0), 0),
  villages: st.villages.filter((v) => st.farmsteads.some((f) => f.village === v.id && f.household !== null)).length,
  staked: staked.size, underWay: (st.sites || []).filter((s) => s.farm === undefined).length,
  fields: st.farmsteads.reduce((a, f) => a + (f.household !== null ? f.fields.length : 0), 0),
  plotsBuilt: st.villages.reduce((a, v) => a + v.plots.length, 0),
  torpsLived: st.villages.reduce((a, v) => a + v.plots.filter((q) => q.by !== undefined && !q.split).length, 0), tally,
}));

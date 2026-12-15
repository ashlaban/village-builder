// Throwaway: settlers' sites as plot plans, measured. VBROOT=checkout node sites.js SEED YEARS
const root = process.env.VBROOT, VB = require(root + '/src/load.js'), G = VB['gen'], Sim = VB['sim'];
const seed = +process.argv[2], years = +process.argv[3];
const it = G.generate(seed, { cols: 180, rows: 130 }); let r; while (!(r = it.next()).done);
const st = Sim.seed(r.value, seed, 'populous', null);
if (process.env.OWES) for (const c of st.cenv.cultures) c.practices.torpOwes = process.env.OWES; // an arm of what a torp owes
const staked = new Map(), farmSites = new Set(), took = []; let seen = 0;
for (let y = 1; y <= years; y++) {
  for (let d = 0; d < Sim.YEAR_DAYS; d++) {
    Sim.advance(st, 24);
    for (const s of st.sites || []) if (s.farm === undefined && !staked.has(s.id)) staked.set(s.id, st.t);
    else if (s.farm !== undefined) farmSites.add(s.id);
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
  farmSites: farmSites.size, farmUnderWay: (st.sites || []).filter((s) => s.farm !== undefined).length,
  shelters: st.farmsteads.filter((f) => f.household !== null && f.rung === 'shelter').length,
  rents: VB.count.farmRents || 0, torpDays: VB.count.torpDays || 0, commuted: VB.count.dayCommuted || 0,
  store: Math.round(st.villages.reduce((a, v) => a + VB['sim/stores'].grainOf(v), 0)),
  grain: Math.round(hh.reduce((a, h) => a + VB['sim/stores'].grainOf(h), 0)),
  fields: st.farmsteads.reduce((a, f) => a + (f.household !== null ? f.fields.length : 0), 0), tally,
}));

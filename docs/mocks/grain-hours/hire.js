// Hands hired for projects, paid in grain: measure (13 Dec 2026). Throwaway. VBROOT=checkout node hire.js SEED YEARS [map]
const root = process.env.VBROOT, VB = require(root + '/src/load.js'), G = VB['gen'], Sim = VB['sim'], Stores = VB['sim/stores'];
const seed = +process.argv[2], years = +process.argv[3], map = process.argv[4] || 'small';
const SZ = { small: [180, 130], medium: [280, 200] }[map];
const it = G.generate(seed, { cols: SZ[0], rows: SZ[1] }); let r; while (!(r = it.next()).done);
const st = Sim.seed(r.value, seed, 'populous', null);
const kinds = {}; const ev = VB['sim/events'];
const out = []; 
for (let y = 1; y <= years; y++) {
  Sim.advance(st, Sim.YEAR);
  const hhs = st.households.filter((h) => !h.dissolved && h.farmstead !== null && h.members.length);
  const need = (h) => VB['sim/fieldplans'].yearlyRations(st, h);
  const C = VB.count;
  const tally = {}; for (const e of st.log || []) if (e.kind && /^project|married|founded|torp|cottage|serv|wage/i.test(e.kind)) tally[e.kind] = (tally[e.kind] || 0) + 1;
  const bld = st.farmsteads.reduce((a, f) => a + ((f.buildings && f.buildings.length) || 0), 0);
  out.push({ y, living: st.pawns.filter((p) => p.alive).length, hh: hhs.length, hungry: st.households.reduce((s, h) => s + (h.hungryDays || 0), 0),
    grainYrs: +(hhs.reduce((a, h) => a + Stores.grainOf(h), 0) / Math.max(1, hhs.reduce((a, h) => a + need(h), 0))).toFixed(2),
    rich: hhs.filter((h) => Stores.grainOf(h) > 2 * need(h)).length, poor: hhs.filter((h) => Stores.grainOf(h) < need(h)).length,
    hiredField: C.handsHired || 0, hiredProject: C.handsHiredProject || 0, wages: C.wagesHired || 0, fields: st.farmsteads.reduce((a, f) => a + f.fields.length, 0),
    projectsOpen: [...st.plans.projects.household.values()].reduce((a, l) => a + l.filter((p) => p.what !== 'cottage' && !p.small).length, 0), landless: (st.demand || []).length, stakes: Math.round(st.pawns.reduce((a, p) => a + (p.alive ? p.stake || 0 : 0), 0)), married: st.pawns.filter((p) => p.alive && VB['sim/records'].spouseOf(st, p.id) !== null).length / 2, adults: st.pawns.filter((p) => p.alive && p.age >= 18).length, torpsMovedIn: st.villages.reduce((a, v) => a + (v.plots || []).filter((q) => q.by !== undefined && !q.split).length, 0), torpPeople: (() => { const fs = new Set(st.villages.flatMap((v) => (v.plots || []).filter((q) => q.by !== undefined && !q.split).map((q) => q.farmstead))); const hs = st.households.filter((h) => !h.dissolved && fs.has(h.farmstead)); return [hs.length, hs.reduce((a, h) => a + h.members.length, 0)]; })(), torpsUnderWay: [...st.plans.projects.household.values()].reduce((a, l) => a + l.filter((q) => q.what === 'plot').length, 0), villages: st.villages.filter((v) => st.farmsteads.some((f) => f.village === v.id && f.household !== null)).length, tally });
  console.log(JSON.stringify({ seed, ...out.at(-1) }));
}

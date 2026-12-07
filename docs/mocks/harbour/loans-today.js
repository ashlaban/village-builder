// Grain loans in today's game (5 Dec 2026, Future ideas: the skipper's credit): populous small, seed S, N game years; each year's end the
// obligations by kind and status, and the households holding an open loan.  node docs/mocks/harbour/loans-today.js SEED YEARS
const VB = require(require('path').join(__dirname, '..', '..', '..', 'src', 'load.js')), G = VB.gen, Sim = VB.sim;
const seed = +process.argv[2], years = +process.argv[3];
const it = G.generate(seed, { cols: 180, rows: 130 }); let r; while (!(r = it.next()).done);
const st = Sim.seed(r.value, seed, 'populous', null, {});
const rows = [];
for (let y = 0; y < years; y++) {
  Sim.advance(st, Sim.YEAR);
  const hh = st.households.filter((h) => !h.gone).length;
  const by = {};
  for (const o of Object.values(st.obligations || {})) { if (!o) continue; const k = o.kind + ':' + o.status; by[k] = (by[k] || 0) + 1; }
  const open = Object.values(st.obligations || {}).filter((o) => o && o.kind === 'loan' && (o.status === 'open' || o.status === 'part'));
  rows.push({ year: Math.floor(st.t / Sim.YEAR) + 1, hh, by, openLoanDebtors: new Set(open.map((o) => JSON.stringify(o.debtor))).size });
}
console.log(JSON.stringify({ seed, rows }));

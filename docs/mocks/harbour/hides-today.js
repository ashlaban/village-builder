// Hides in today's game (5 Dec 2026, Future ideas: island skins): populous small, seed S, N game years; per year the hides that
// came in and went out of households, by reason (household ledgers), hides held at year end, and households holding one.
// node docs/mocks/harbour/hides-today.js SEED YEARS
const root = require('path').join(__dirname, '..', '..', '..');
const VB = require(root + '/src/load.js'), G = VB.gen, Sim = VB.sim;
const seed = +process.argv[2], years = +process.argv[3];
const it = G.generate(seed, { cols: 180, rows: 130 }); let r; while (!(r = it.next()).done);
const st = Sim.seed(r.value, seed, 'populous', null, {});
const rows = [];
for (let y = 0; y < years; y++) {
  const t0 = st.t;
  Sim.advance(st, Sim.YEAR);
  const hh = st.households.filter((h) => !h.gone);
  const by = {};
  for (const h of st.households) for (const e of h.ledger || []) if (e.good === 'hide' && e.t >= t0) by[e.kind + (e.n > 0 ? '+' : '-')] = +((by[e.kind + (e.n > 0 ? '+' : '-')] || 0) + e.n).toFixed(1);
  rows.push({ year: y + 1, hh: hh.length, people: st.pawns.filter((p) => !p.dead).length, held: +hh.reduce((s, h) => s + (h.hides || 0), 0).toFixed(1),
    holding: hh.filter((h) => (h.hides || 0) >= 1).length, shoes: +hh.reduce((s, h) => s + (h.shoes || 0), 0).toFixed(1), by });
}
console.log(JSON.stringify({ seed, rows }));

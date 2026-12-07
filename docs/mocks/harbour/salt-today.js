// Salt in today's game (5 Dec 2026, Future ideas: natural harbour): populous small, seed S, N game years; each year at winter day 10
// (after the slaughter) the island's salt held, households with salt, and salt meat, smoked meat, dried fish and butter in the larders.
// node docs/mocks/harbour/salt-today.js SEED YEARS
const root = require('path').join(__dirname, '..', '..', '..');
const VB = require(root + '/src/load.js'), G = VB.gen, Sim = VB.sim;
const seed = +process.argv[2], years = +process.argv[3];
const it = G.generate(seed, { cols: 180, rows: 130 }); let r; while (!(r = it.next()).done);
const st = Sim.seed(r.value, seed, 'populous', null, {});
const sum = (k) => st.households.filter((h) => !h.gone).reduce((s, h) => s + h.larder.reduce((a, l) => a + (l.kind === k ? l.n : 0), 0), 0);
const springs = (() => { let n = 0; const w = st.w; for (let i = 0; i < w.N; i++) n += w.deposit && w.deposit[i] === 8 ? 1 : 0; return n; })(); // world/geology DEPOSIT.SALT
const out = [];
const DAY = 24, AUT = 36; // winter begins at game day 36 of 48 (spring is 0)
for (let y = 0; y < years; y++) {
  const y0 = Math.floor(st.t / Sim.YEAR) * Sim.YEAR;
  const target = y0 + Sim.YEAR + (AUT + 10) * DAY;
  Sim.advance(st, target - st.t);
  const hh = st.households.filter((h) => !h.gone && h.larder);
  out.push({ year: Math.floor(st.t / Sim.YEAR) + 1, hh: hh.length, salt: hh.reduce((s, h) => s + (h.salt || 0), 0),
    withSalt: hh.filter((h) => (h.salt || 0) > 0).length, saltMeat: sum('salt meat'), smoked: sum('smoked meat'), dried: sum('dried fish'),
    butter: sum('butter'), keys: y === 0 ? [...new Set(hh.flatMap((h) => h.larder.map((l) => l.kind)))] : undefined });
}
console.log(JSON.stringify({ seed, springs, rows: out }));

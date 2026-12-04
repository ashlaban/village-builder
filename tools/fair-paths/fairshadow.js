// node fairshadow.js seed years
process.env.FAIR_SHADOW = '1';
const path = '../../';
const VB = require(path + 'src/load.js'), G = VB.gen, Sim = VB.sim;
const { DAY, YEAR_DAYS } = VB['sim/rules'];
const MAPS = { small: [180, 130] };
const seed = +process.argv[2], years = +process.argv[3];
const it = G.generate(seed, { cols: MAPS.small[0], rows: MAPS.small[1] });
let r; while (!(r = it.next()).done);
const st = Sim.seed(r.value, seed, 'populous');
const seen = new Set(); const sum = { held: 0, dealers: 0, proposals: 0, deals: 0, noChange: 0, hard: 0 };
const t0 = Date.now();
for (let y = 1; y <= years; y++) {
  for (let d = 0; d < YEAR_DAYS; d++) {
    Sim.advance(st, DAY);
    for (const f of (st.fair && st.fair.fairs) || []) {
      const k = f.host + ':' + f.year; if (!f.told || seen.has(k)) continue; seen.add(k); sum.held++;
      for (const x of ['dealers', 'proposals', 'deals', 'noChange', 'hard']) sum[x] += f[x];
    }
  }
  console.error(`seed ${seed} year ${y} ${((Date.now() - t0) / 1000).toFixed(0)}s`);
}
console.log(JSON.stringify({ seed, years, sum, shadow: globalThis.__FAIR_SHADOW, pop: st.pawns.filter(p => p.alive).length }));

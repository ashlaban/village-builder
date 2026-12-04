// FAIR_VARIANT=... FAIR_SLACK=... node fairrun.js seed years
const path = '../../';
const VB = require(path + 'src/load.js'), G = VB.gen, Sim = VB.sim;
const { DAY, YEAR_DAYS } = VB['sim/rules'];
const seed = +process.argv[2], years = +process.argv[3];
const it = G.generate(seed, { cols: 180, rows: 130 });
let r; while (!(r = it.next()).done);
const st = Sim.seed(r.value, seed, 'populous');
const seen = new Set(); const sum = { held: 0, dealers: 0, proposals: 0, deals: 0, noChange: 0, hard: 0 }; const worth = {};
let hhDays = 0; const t0 = Date.now(), c0 = process.cpuUsage();
for (let y = 1; y <= years; y++) {
  for (let d = 0; d < YEAR_DAYS; d++) {
    Sim.advance(st, DAY);
    hhDays += st.liveHouseholds.length;
    for (const f of (st.fair && st.fair.fairs) || []) {
      const k = f.host + ':' + f.year; if (!f.told || seen.has(k)) continue; seen.add(k); sum.held++;
      for (const x of ['dealers', 'proposals', 'deals', 'noChange', 'hard']) sum[x] += f[x];
      for (const [g, w] of Object.entries(f.worth)) worth[g] = Math.round((worth[g] || 0) + w);
    }
  }
}
let hungry = 0; for (const h of st.households) hungry += h.hungryDays || 0;
const cpu = process.cpuUsage(c0);
console.log(JSON.stringify({ variant: (process.env.FAIR_VARIANT || 'today') + (process.env.FAIR_SLACK ? '+slack' + process.env.FAIR_SLACK : ''), seed, years, sum, worth,
  hungryPerHhYear: +(hungry / (hhDays / YEAR_DAYS)).toFixed(3), pop: st.pawns.filter(p => p.alive).length, households: st.liveHouseholds.length,
  fairWeigh: VB.count && VB.count.fairWeigh, cpuSecs: +((cpu.user + cpu.system) / 1e6).toFixed(0) }));

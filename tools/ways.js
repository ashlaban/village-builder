// The needs graph's warmth pilot beside today's rules (Kim, 17 Dec 2026: design 07, The needs graph; sim/ways): at the first morning of
// each season, after the 05:00 review, each household's shortfall of fuel against its season's goal, the mix of ways the graph would plan
// (cut timber held, fell and cut, dig peat, buy wood) and what today's rules have posted for it (the jobs of wood, firewood, peat dug and
// the buy). Read only: it plays the game as it is.
// node tools/ways.js [--scenario founders] [--seeds 1,3,5,7,11,13,21,42] [--map small] [--years 2] [--show N] [--json]
//   --show N   also print the first N short households' mixes, one line each
require('./help.js')(__filename);
const VB = require('../src/load.js'),
  Sim = VB.sim,
  Ways = VB['sim/ways'];
const arg = (k, d) => {
  const i = process.argv.indexOf(k);
  return i < 0 ? d : process.argv[i + 1];
};
const scenario = arg('--scenario', 'founders'),
  seeds = arg('--seeds', '1,3,5,7,11,13,21,42').split(',').map(Number),
  map = arg('--map', 'small'),
  years = +arg('--years', '2'),
  show = +arg('--show', '0'),
  json = process.argv.includes('--json');
const SEASON = Sim.YEAR / 4;
const SIZES = { tiny: [120, 85], small: [180, 130], medium: [280, 200] };
const WARM = { wood: 'fell', firewood: 'cut', dig: 'dig', buy: 'buy' };
const sum = { households: 0, short: 0, graph: {}, today: {}, agree: 0, graphHours: 0, unmet: 0 };
const lines = [];
const add = (o, k, n = 1) => (o[k] = (o[k] || 0) + n);
for (const seed of seeds) {
  const it = VB.gen.generate(seed, { cols: SIZES[map][0], rows: SIZES[map][1] });
  let r;
  while (!(r = it.next()).done);
  const st = Sim.seed(r.value, seed, scenario);
  for (let s = 0; s < years * 4; s++) {
    Sim.advance(st, SEASON - ((st.t - 7 + SEASON) % SEASON) || SEASON); // the season's first morning, 07:00
    for (const id of st.liveHouseholds) {
      const hh = st.households[id],
        m = Ways.mix(st, hh);
      if (!m) continue;
      sum.households++;
      // today's: the warmth jobs its rules posted that stand now, and its buy
      const today = {};
      for (const j of st.jobsBy.get(`household:${id}`) || [])
        if (WARM[j.kind] && (j.kind !== 'dig' || j.good === 'peat')) add(today, WARM[j.kind]);
      const plan = st.plans.households.get(id);
      if (plan && plan.buy && !today.buy) add(today, 'buy');
      for (const [k, n] of Object.entries(today)) add(sum.today, k, n);
      if (m.short <= 1e-9) continue;
      sum.short++;
      const g = {};
      for (const t of m.tasks)
        add(g, t.kind === 'firewood' ? (t.fromStock.timber ? 'cut held' : 'fell+cut') : WARM[t.kind] || t.kind);
      for (const [k, n] of Object.entries(g)) add(sum.graph, k, n);
      sum.graphHours += m.hours;
      if (m.left > 1e-9) sum.unmet++;
      const top = (o) => Object.entries(o).sort((a, b) => b[1] - a[1])[0]?.[0] ?? '-';
      const gt = top(g).replace('cut held', 'cut').replace('fell+cut', 'fell');
      if (gt === top(today)) sum.agree++;
      if (lines.length < show)
        lines.push(
          `seed ${seed} y${Math.floor(s / 4) + 1} s${s % 4} hh ${id}: goal ${m.goal.toFixed(1)} have ${m.have.toFixed(1)} short ${m.short.toFixed(1)}` +
            ` | graph ${JSON.stringify(g)} ${m.hours.toFixed(1)} h${m.left > 1e-9 ? ` (unmet ${m.left.toFixed(1)})` : ''} | today ${JSON.stringify(today)}`,
        );
    }
  }
}
if (json) console.log(JSON.stringify({ scenario, seeds, map, years, ...sum }, null, 1));
else {
  console.log(
    `${scenario} ${map} ${years}y seeds ${seeds.join(',')}: ${sum.households} household-seasons, ${sum.short} short of fuel`,
  );
  console.log(
    `graph's tasks: ${JSON.stringify(sum.graph)}; ${(sum.graphHours / Math.max(1, sum.short)).toFixed(1)} h a short household; unmet ${sum.unmet}`,
  );
  console.log(`today's jobs:  ${JSON.stringify(sum.today)}`);
  console.log(`main way agrees: ${sum.agree} of ${sum.short}`);
  for (const l of lines) console.log(l);
}

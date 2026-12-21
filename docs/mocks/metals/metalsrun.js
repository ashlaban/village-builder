// Metals prototype (21 Dec 2026): what copper and tin would meet in a run. Throwaway measurement, not game code.
// node docs/mocks/metals/metalsrun.js SEED YEARS [MAP]  ->  one JSON line on stdout
// Populous scenario. The veins of copper and tin on the map (tiles, loads, villages within 12 and 30 land steps of the green) and,
// over the run, what the planned uses would replace: barrels brewed (the kettle), pots fired and broken (the bronze pot), households.
const root = require('path').resolve(__dirname, '../../..');
const VB = require(root + '/src/load.js');
const [seed = 7, years = 10, map = 'small'] = process.argv.slice(2);
const SIZES = { tiny: [60, 44], small: [180, 130], medium: [280, 200] };
const Sim = VB['sim'], GEO = VB['world/geology'];
const it = VB['gen'].generate(+seed, { cols: SIZES[map][0], rows: SIZES[map][1] });
let r;
while (!(r = it.next()).done);
const st = Sim.seed(r.value, +seed, 'populous', null, {});
const w = st.w, YEAR = Sim.YEAR, DAY = Sim.DAY;
const KINDS = { copper: GEO.DEPOSIT.COPPER, tin: GEO.DEPOSIT.TIN, leadSilver: GEO.DEPOSIT.LEAD_SILVER, rockIron: GEO.DEPOSIT.IRON };

// veins: tiles and loads by vein id
const veins = {};
for (let t = 0; t < w.N; t++) {
  const d = w.deposit[t];
  const k = Object.keys(KINDS).find((x) => KINDS[x] === d);
  if (!k) continue;
  const id = w.vein ? w.vein[t] : t;
  const v = (veins[id] ||= { kind: k, tiles: 0, loads: 0 });
  v.tiles++;
  v.loads += w.depositLeft ? w.depositLeft[t] : 0;
}
// land steps from each green to the nearest tile of each kind (up to 30)
const near = st.villages.map((vg) => {
  const dist = new Map([[vg.center, 0]]), q = [vg.center], best = {};
  for (let h = 0; h < q.length; h++) {
    const t = q[h], d = dist.get(t);
    const k = Object.keys(KINDS).find((x) => KINDS[x] === w.deposit[t]);
    if (k && best[k] === undefined) best[k] = d;
    if (d >= 30) continue;
    for (let n = 0; n < 6; n++) {
      const j = w.nb[t * 6 + n];
      if (j >= 0 && !w.water[j] && !dist.has(j)) { dist.set(j, d + 1); q.push(j); }
    }
  }
  return best;
});
let brewGrain = 0, potsFired = 0, potsBroken = 0, hhYears = 0, brewers = new Set(), last = st.t;
const seen = new Set();
function read() {
  for (const hh of st.households) {
    for (const e of hh.ledger || []) {
      if (!(e.t > last && e.t <= st.t)) continue;
      const why = e.kind || e.reason;
      if (why === 'brew') { brewGrain += Math.abs(e.n); brewers.add(hh.id); }
      if (e.good === 'pot' && why === 'fire') potsFired += Math.abs(e.n);
      if (e.good === 'pot' && why === 'breakpots') potsBroken += Math.abs(e.n);
    }
    for (const x of hh.totals || []) {
      const why = x.kind || x.reason, key = `${hh.id}:${x.year}:${x.good}:${why}`;
      if (seen.has(key) || x.year >= Math.floor(st.t / YEAR)) continue;
      seen.add(key);
      if (why === 'brew') { brewGrain += Math.abs(x.n); brewers.add(hh.id); }
      if (x.good === 'pot' && why === 'fire') potsFired += Math.abs(x.n);
      if (x.good === 'pot' && why === 'breakpots') potsBroken += Math.abs(x.n);
    }
  }
  last = st.t;
}
for (let y = 0; y < +years; y++) {
  for (let d = 0; d < Math.round(YEAR / DAY); d++) Sim.advance(st, DAY);
  read();
  hhYears += st.households.filter((hh) => !hh.dissolved && hh.holder !== null).length;
}
const live = st.households.filter((hh) => !hh.dissolved && hh.holder !== null);
console.log(JSON.stringify({
  seed: +seed, years: +years, map, villages: st.villages.length, households: live.length, hhYears,
  living: st.pawns.filter((p) => p.alive).length, landRate: VB['sim/crops'].landRate(),
  barrels: brewGrain / VB['sim/rules'].BREW.grain, brewers: brewers.size, potsFired, potsBroken,
  veins: Object.values(veins), near,
}));

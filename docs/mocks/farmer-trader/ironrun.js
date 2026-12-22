// Farmer-trader prototype (21 Dec 2026): the iron account of a run. Throwaway measurement, not game code.
// node docs/mocks/farmer-trader/ironrun.js SEED YEARS [MAP] [SEASONS]  ->  one JSON line on stdout
// Populous scenario. By village and island-wide over the run: bog ore in reach of the green, blooms smelted, iron used (mended, forged),
// iron that came in and went out of households any other way (bought at a door, dealt at the fair, given), and at the end the
// households' tools and the iron they hold. Iron used in a village that smelted none crossed a village border.
const root = require('path').resolve(__dirname, '../../..');
const VB = require(root + '/src/load.js');
const [seed = 7, years = 10, map = 'small', seasons = ''] = process.argv.slice(2);
const SIZES = { tiny: [60, 44], small: [180, 130], medium: [280, 200] };
const Sim = VB['sim'], GEO = VB['world/geology'], Iron = VB['sim/ironwork'];
// SEASONS (VB-2220 step C): the seasons tools are mended in, e.g. 0123 for all (default the game's, winter)
if (seasons) Iron.TOOLS.seasons = [...seasons].map(Number);
const it = VB['gen'].generate(+seed, { cols: SIZES[map][0], rows: SIZES[map][1] });
let r;
while (!(r = it.next()).done);
const st = Sim.seed(r.value, +seed, 'populous', null, {});
const w = st.w, YEAR = Sim.YEAR, DAY = Sim.DAY;

// bog ore within 12 steps over land of each green
const oreNear = st.villages.map((v) => {
  const dist = new Map([[v.center, 0]]), q = [v.center];
  let n = 0;
  for (let h = 0; h < q.length; h++) {
    if (w.deposit[q[h]] === GEO.DEPOSIT.BOG_IRON) n++;
    if (dist.get(q[h]) >= 12) continue;
    for (let k = 0; k < 6; k++) {
      const j = w.nb[q[h] * 6 + k];
      if (j >= 0 && !w.water[j] && !dist.has(j)) { dist.set(j, dist.get(q[h]) + 1); q.push(j); }
    }
  }
  return n;
});
const villageOf = (hh) => {
  const f = hh.farmstead !== null && hh.farmstead !== undefined ? st.farmsteads[hh.farmstead] : null;
  return f && Number.isInteger(f.village) ? f.village : -1;
};
// flows[village][good][reason] = n, read from the households' ledgers and yearly totals a year at a time
const flows = {};
const add = (v, good, reason, n) => {
  const a = (flows[v] ||= {}), b = (a[good] ||= {});
  b[reason] = (b[reason] || 0) + n;
};
const seenTotals = new Set();
let last = st.t;
function read() {
  for (const hh of st.households) {
    const v = villageOf(hh);
    for (const e of hh.ledger || [])
      if ((e.good === 'metal' || e.good === 'ore') && e.t > last && e.t <= st.t) add(v, e.good, e.kind || e.reason || '?', e.n);
    for (const x of hh.totals || []) {
      const key = `${hh.id}:${x.year}:${x.good}:${x.kind || x.reason}`;
      if ((x.good === 'metal' || x.good === 'ore') && !seenTotals.has(key) && x.year < Math.floor(st.t / YEAR)) {
        seenTotals.add(key);
        add(v, x.good, 't:' + (x.kind || x.reason || '?'), x.n);
      }
    }
  }
  last = st.t;
}
for (let y = 0; y < +years; y++) {
  for (let d = 0; d < Math.round(YEAR / DAY); d++) Sim.advance(st, DAY);
  read();
}
const live = st.households.filter((hh) => !hh.dissolved && hh.holder !== null);
const cond = (hh) => (hh.tools === undefined ? 1 : hh.tools);
const byVillage = st.villages.map((v, i) => {
  const hs = live.filter((hh) => villageOf(hh) === i);
  return {
    name: v.name, ore: oreNear[i], households: hs.length,
    toolsAboveHalf: hs.filter((hh) => cond(hh) > 0.5 + 1e-9).length,
    toolsMean: hs.length ? +(hs.reduce((s, hh) => s + cond(hh), 0) / hs.length).toFixed(3) : null,
    ironHeld: +hs.reduce((s, hh) => s + ((hh.goods && hh.metal.iron) || 0), 0).toFixed(2),
    ironPays: hs.filter((hh) => Iron.ironPays && Iron.ironPays(st, hh)).length,
    bloomWorth: Iron.bloomWorth && hs.length ? +(hs.reduce((s, hh) => s + Iron.bloomWorth(st, hh), 0) / hs.length).toFixed(1) : null,
    toolHours: hs.length ? Math.round(hs.reduce((s, hh) => s + (hh.toolHours ? Math.max(hh.toolHours[1], hh.toolHours[2]) : 0), 0) / hs.length) : null,
    smithies: (st.facilities || []).filter((x) => x && x.kind === 'smithy' && x.built !== null && x.farm !== undefined && st.farmsteads[x.farm].village === i).length,
    grainForSmithing: +hs.reduce((s, hh) => s + (hh.ledger || []).filter((e) => e.kind === 'smithing' && e.n > 0).reduce((a, e) => a + e.n, 0), 0).toFixed(1),
    flows: flows[i] || {},
  };
});
console.log(JSON.stringify({ seed: +seed, years: +years, map, households: live.length, living: st.pawns.filter((p) => p.alive).length,
  parties: VB.count.tradeParties,
  villages: byVillage, elsewhere: flows[-1] || {} }));

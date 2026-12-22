// Metals prototype (22 Dec 2026, VB-738/739): the copper and kettle account of a run. Throwaway measurement, not game code.
// node docs/mocks/metals/kettlerun.js ROOT SEED YEARS [MAP]  ->  one JSON line on stdout (ROOT: the tree whose src/load.js runs)
// Populous. Copper ore dug, copper furnaces standing, bars smelted, kettles beaten and held, households whose head wants one, the asks for
// kettles and copper, ale brewed, the living.
const [root, seed = 7, years = 15, map = 'small'] = process.argv.slice(2);
const VB = require(require('path').resolve(root) + '/src/load.js');
const SIZES = { tiny: [60, 44], small: [180, 130], medium: [280, 200] };
const Sim = VB['sim'], St = VB['sim/stores'];
const it = VB['gen'].generate(+seed, { cols: SIZES[map][0], rows: SIZES[map][1] });
let r;
while (!(r = it.next()).done);
const st = Sim.seed(r.value, +seed, 'populous', null, {});
const YEAR = Sim.YEAR, DAY = Sim.DAY;
const sum = {};
let last = st.t;
const seen = new Set();
const add = (e) => {
  const k = `${e.good}:${e.kind}`;
  sum[k] = (sum[k] || 0) + e.n;
};
const WATCH = new Set(['metal:smeltcopper', 'metal:beatkettle', 'kettle:beatkettle', 'kettle:wornthrough', 'ale:brew', 'metal:smelt', 'ore:dig']);
function read() {
  for (const hh of st.households) {
    for (const e of hh.ledger || []) if (e.t > last && e.t <= st.t && WATCH.has(`${e.good}:${e.kind}`)) add(e);
    for (const x of hh.totals || []) {
      const key = `${hh.id}:${x.year}:${x.good}:${x.kind}`;
      if (seen.has(key) || x.year >= Math.floor(st.t / YEAR) || !WATCH.has(`${x.good}:${x.kind}`)) continue;
      seen.add(key);
      add(x);
    }
  }
  last = st.t;
}
const kettles = (hh) => (VB['sim/copper'] ? St.heldOf(hh, 'kettle') : 0);
const yearly = [];
for (let y = 0; y < +years; y++) {
  for (let d = 0; d < Math.round(YEAR / DAY); d++) Sim.advance(st, DAY);
  read();
  const live = st.households.filter((hh) => !hh.dissolved && hh.holder !== null);
  yearly.push(live.filter((hh) => kettles(hh) >= 1).length);
}
const live = st.households.filter((hh) => !hh.dissolved && hh.holder !== null);
const T = VB['sim/targets'];
const fac = {};
for (const f of st.facilities || []) if (f && f.built !== null) fac[f.kind] = (fac[f.kind] || 0) + 1;
const C = VB['sim/copper'];
const worth = live.map((hh) => (C ? C.kettleWorth(st, hh) : 0)).sort((a, b) => a - b);
console.log(JSON.stringify({
  seed: +seed, years: +years, map, households: live.length, living: st.pawns.filter((p) => p.alive).length,
  flows: Object.fromEntries(Object.entries(sum).map(([k, v]) => [k, +v.toFixed(1)])),
  furnaces: { copper: fac['furnace/copper'] || 0, bloomery: fac['furnace/bloomery'] || 0, smithy: fac.smithy || 0 },
  copperOreInReach: live.filter((hh) => hh.digAt && hh.digAt['ore/copper'] >= 0).length,
  copperHeld: +live.reduce((a, hh) => a + ((hh.metal && hh.metal.copper) || 0), 0).toFixed(1),
  kettlesHeld: live.reduce((a, hh) => a + kettles(hh), 0),
  withKettle: live.filter((hh) => kettles(hh) >= 1).length, withKettleByYear: yearly,
  wantKettle: C ? live.filter((hh) => T.target(st, hh, 'kettle') >= 1).length : 0,
  kettleWorthMedian: C ? +worth[worth.length >> 1].toFixed(1) : null,
  asks: st.asks ? { kettle: st.asks.tally.kettle || null, copper: st.asks.tally['metal/copper'] || null } : null,
}));

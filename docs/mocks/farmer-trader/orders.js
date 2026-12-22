// Farmer-trader (21 Dec 2026): why iron orders at the gathering go unmet. Throwaway measurement, not game code.
// node docs/mocks/farmer-trader/orders.js SEED YEARS
// Once a game day it looks at every open iron ask with a maker and sorts the maker: never searched its ground (digAt unset: room is
// assumed), searched with no ore in reach, or with ore. At the end: the asks' tally, iron handed at gatherings, smelted by makers.
const root = require('path').resolve(__dirname, '../../..');
const VB = require(root + '/src/load.js');
const [seed = 7, years = 10] = process.argv.slice(2);
const Sim = VB['sim'];
const it = VB['gen'].generate(+seed, { cols: 180, rows: 130 });
let r;
while (!(r = it.next()).done);
const st = Sim.seed(r.value, +seed, 'populous', null, {});
const kinds = { unsearched: 0, noOre: 0, ore: 0 };
const makers = { unsearched: new Set(), noOre: new Set(), ore: new Set() };
let placedDays = 0, makerDays = 0;
for (let d = 0; d < Math.round((+years * Sim.YEAR) / Sim.DAY); d++) {
  Sim.advance(st, Sim.DAY);
  const L = (st.asks && st.asks.open['metal/iron']) || [];
  for (const a of L) {
    if (a.maker === null) continue;
    const o = st.households[a.maker];
    const k = !o.digAt ? 'unsearched' : o.digAt['ore/bog'] >= 0 ? 'ore' : 'noOre';
    kinds[k]++;
    makers[k].add(o.id);
    makerDays++;
    const p = st.plans.households.get(o.id);
    if (p && p.placed && (p.placed.metal.iron || 0) > 0) placedDays++;
  }
}
const T = (st.asks && st.asks.tally['metal/iron']) || {};
const open = ((st.asks && st.asks.open['metal/iron']) || []).length;
const noMaker = ((st.asks && st.asks.open['metal/iron']) || []).filter((a) => a.maker === null).length;
console.log(JSON.stringify({ seed: +seed, tally: T, open, noMaker, askDays: kinds,
  makers: Object.fromEntries(Object.entries(makers).map(([k, v]) => [k, v.size])),
  placedShare: makerDays ? +(placedDays / makerDays).toFixed(2) : null, handed: VB.count.ordersHanded || 0 }));

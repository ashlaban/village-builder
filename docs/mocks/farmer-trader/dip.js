// Farmer-trader prototype (21 Dec 2026): does the trading party cost lives? Throwaway measurement, not game code.
// node docs/mocks/farmer-trader/dip.js SEED YEARS ARM   (ARM: on | off; off sets PARTY.hours -1, so no party is ever offered)
// One JSON line: living, deaths by cause, hungry days, parties sent, member-days away on a party's fetch, iron fetched by parties.
const root = require('path').resolve(__dirname, '../../..');
const VB = require(root + '/src/load.js');
const [seed = 7, years = 10, arm = 'on'] = process.argv.slice(2);
const Sim = VB['sim'];
if (arm === 'off') VB['sim/tradeparty'].PARTY.hours = -1;
const it = VB['gen'].generate(+seed, { cols: 180, rows: 130 });
let r;
while (!(r = it.next()).done);
const st = Sim.seed(r.value, +seed, 'populous', null, {});
let awayDays = 0, awayDeaths = 0;
const party = (j) => j.why === 'fetch' && j.gift && ((j.gift.stops || []).some((s) => s.as === 'sale') || j.gift.as === 'sale');
const dead0 = new Set(st.pawns.filter((p) => p.died !== null).map((p) => p.id));
for (let d = 0; d < Math.round((+years * Sim.YEAR) / Sim.DAY); d++) {
  const on = new Set((st.away || []).filter(party).map((j) => j.pawn));
  awayDays += on.size;
  Sim.advance(st, Sim.DAY);
  for (const id of on) if (st.pawns[id].died !== null) awayDeaths++;
}
const deaths = {};
for (const p of st.pawns)
  if (p.died !== null && !dead0.has(p.id)) {
    const e = Sim.recordOf(st, { pawn: p.id, life: true }).find((x) => x.kind === 'died');
    const c = (e && e.cause) || 'other';
    deaths[c] = (deaths[c] || 0) + 1;
  }
const hungry = st.households.reduce((s, h) => s + (h.hungryDays || 0), 0);
console.log(JSON.stringify({ seed: +seed, arm, living: st.pawns.filter((p) => p.died === null).length, born: st.pawns.length,
  deaths, hungry, parties: VB.count.tradeParties || 0, awayDays, awayDeaths }));

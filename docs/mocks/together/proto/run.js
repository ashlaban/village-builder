// usage: node docs/mocks/together/proto/run.js --scenario founders --seed 4 --map medium --years 200 [--out FILE.json]
// The prototypes' measurement (thread "Investigate how future ideas work together", 12 Dec 2026): a run of the game with a yearly row of
// what the chains touch: living, households, deaths by cause (cold, starvation), firewood sold on foot and by boat, households short of
// fuel that found no seller, wood burnt, iron smelted. Run it from a checkout with a prototype patch applied (proto/*.patch); the
// patch's switches are read from the environment (VB_BOATWOOD=1, VB_ORESITE=1). Throwaway.
const path = require('path'), fs = require('fs');
const root = process.cwd();
const VB = require(root + '/src/load.js');
const G = VB['gen'], Sim = VB['sim'];
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const SIZES = { tiny: [120, 85], small: [180, 130], medium: [280, 200], large: [380, 270] };
const gift = +opt('irongift', 0); // blooms of iron put in every household's store each game year, in four parts (the iron chain's delivery)
const scenario = opt('scenario', 'founders'), seed = +opt('seed', 4), map = opt('map', 'medium'), years = +opt('years', 20);
const it = G.generate(seed, { cols: SIZES[map][0], rows: SIZES[map][1] }); let r; while (!(r = it.next()).done);
const st = Sim.seed(r.value, seed, scenario, null);
const causeOf = (p) => { const e = Sim.recordOf(st, { pawn: p.id, life: true }).find((x) => x.kind === 'died'); return e ? e.cause : null; };
const rows = [];
let prevSales = {}, t0 = Date.now();
const ledger = (good, side, line) => 0;
const Stores = VB['sim/stores'];
let hungry0 = 0;
for (let y = 1; y <= years; y++) {
  if (gift > 0) for (let s = 0; s < 4; s++) {
    for (const hh of st.households) if (!hh.dissolved && hh.farmstead !== null) Stores.put(st, hh, 'iron', gift / 4, 'away');
    Sim.advance(st, Sim.YEAR / 4);
  }
  else Sim.advance(st, Sim.YEAR);
  const deaths = {};
  for (const p of st.pawns) if (p.died !== null && p.died >= (y - 1) * Sim.YEAR && p.died < y * Sim.YEAR) { const c = causeOf(p) || 'unknown'; deaths[c] = (deaths[c] || 0) + 1; }
  const S = st.woodSales || {}, d = (k, f) => ((S[k] && S[k][f]) || 0) - ((prevSales[k] && prevSales[k][f]) || 0);
  const live = st.households.filter((h) => !h.dissolved);
  const tools = live.filter((h) => h.farmstead !== null).map((h) => h.tools ?? 0).sort((a, b) => a - b);
  const hungry = st.households.reduce((s, h) => s + h.hungryDays, 0);
  const grain = live.length ? live.reduce((s, h) => s + Sim.grainOf(h), 0) / live.length : 0;
  rows.push({ y, toolsP50: +(tools[tools.length >> 1] ?? 0).toFixed(3), hungryDays: hungry - hungry0, grain: +grain.toFixed(1), living: st.pawns.filter((p) => p.alive).length, households: live.length, villages: st.villages.filter((v) => !v.gone).length,
    cold: deaths.cold || 0, starvation: deaths.starvation || 0, deaths,
    soldOnFoot: d('wood', 'sales'), unitsOnFoot: +d('wood', 'units').toFixed(1), unmet: d('unmet', 'sales'), boatTrips: d('boat', 'sales'), unitsByBoat: +d('boat', 'units').toFixed(1),
    iron: (st.ironMade || 0), sec: Math.round((Date.now() - t0) / 1000) });
  console.error('ROW ' + JSON.stringify(rows.at(-1)));
  prevSales = JSON.parse(JSON.stringify(S));
  hungry0 = hungry;
  if (y % 10 === 0 || y === years) console.error(`y${y} living ${rows.at(-1).living} cold ${rows.at(-1).cold} unmet ${rows.at(-1).unmet} boat ${rows.at(-1).boatTrips} (${rows.at(-1).sec}s)`);
}
const out = { scenario, seed, map, years, boatwood: process.env.VB_BOATWOOD === '1', irongift: gift, rows };
const txt = JSON.stringify(out);
if (opt('out', null)) fs.writeFileSync(opt('out'), txt); else console.log(txt);

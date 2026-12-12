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
const yieldK = +opt('yield', 1); // crop yields scaled (the trade test: farms that grow ~3x what they eat buy nothing)
if (yieldK !== 1) for (const c of Object.values(VB['sim/crops'].CROPS)) if (c.yield) c.yield *= yieldK;
const keepCap = +opt('keepcap', 0); // KEEPING.cap (sim/exchange): rations' worth of keeping goods a household takes to hold and pass on (30)
if (keepCap > 0) VB['sim/exchange'].KEEPING.cap = keepCap;
const fairOthers = +opt('fairothers', 0), fairDays = +opt('fairdays', 0); // FAIR.others (4): dealers met beyond partners; the gathering's days (3)
if (fairOthers > 0) VB['sim/fair'].FAIR.others = fairOthers;
if (fairDays > 0) VB['sim/rules'].GATHERING.dates.harvest.days = fairDays;
// the making of the traded goods: tar's burning window (sim/tar TAR.burnFrom, game day of the year; TAR.burnDays) and stone gathered for a
// bloomery where ore is held (sim/ironwork BLOOM.gather, 1 or 0)
if (opt('tarfrom', null) !== null) VB['sim/tar'].TAR.burnFrom = +opt('tarfrom');
if (opt('tardays', null) !== null) VB['sim/tar'].TAR.burnDays = +opt('tardays');
if (opt('bloomstone', null) !== null) VB['sim/ironwork'].BLOOM.gather = opt('bloomstone') === '1';
const scenario = opt('scenario', 'founders'), seed = +opt('seed', 4), map = opt('map', 'medium'), years = +opt('years', 20);
const it = G.generate(seed, { cols: SIZES[map][0], rows: SIZES[map][1] }); let r; while (!(r = it.next()).done);
const st = Sim.seed(r.value, seed, scenario, null);
const causeOf = (p) => { const e = Sim.recordOf(st, { pawn: p.id, life: true }).find((x) => x.kind === 'died'); return e ? e.cause : null; };
const rows = [];
// the year's trade: the fairs' deals and worth (st.fair.fairs of the year), swaps, gifts and loans (st.recordYears tallies), grain spoilt
function tradeOf(st, y) {
  const yr = Math.max(0, ...((st.fair && st.fair.fairs) || []).map((f) => f.year));
  const F = ((st.fair && st.fair.fairs) || []).filter((f) => f.year === yr);
  const worth = {}; for (const f of F) for (const [k, v] of Object.entries(f.worth || {})) worth[k] = (worth[k] || 0) + v;
  const tally = {}; for (const e of st.record || []) if (e.t >= st.t - Sim.YEAR && e.other != null) tally[e.kind] = (tally[e.kind] || 0) + 1;
  const live = st.households.filter((h) => !h.dissolved);
  let spoil = 0, eat = 0; let ry = 0; for (const h of live) for (const t of h.totals || []) ry = Math.max(ry, t.year);
  for (const h of live) for (const t of h.totals || []) if (t.good === 'grain' && t.year === ry - 1) { if (t.kind === 'spoilage') spoil -= t.n; if (t.kind === 'grind' || t.kind === 'cooking' || t.kind === 'raw') eat -= t.n; }
  return { fairs: F.length, deals: F.reduce((a, f) => a + f.deals, 0), fairWorth: Math.round(Object.values(worth).reduce((a, b) => a + b, 0)), fairGoods: worth,
    swaps: tally.swap || 0, gifts: tally.gift || 0, loans: tally.loan || 0, wages: tally.wage || 0, service: tally.service || 0,
    spoilPerHH: +(spoil / Math.max(1, live.length)).toFixed(1), eatPerHH: +(eat / Math.max(1, live.length)).toFixed(1) };
}
let prevSales = {}, t0 = Date.now(), prevAsks = {};
// made goods fetched to order (sim/woodsale BUY.goods) and the asks of the year (sim/asks tally: asked, met, lapsed)
function goodsOf(st) {
  const S = st.woodSales || {}, o = {};
  for (const g of ['tar', 'iron', 'salt']) {
    o['buy_' + g] = ((S[g] && S[g].sales) || 0) - ((prevSales[g] && prevSales[g].sales) || 0);
    o['buyUnits_' + g] = +(((S[g] && S[g].units) || 0) - ((prevSales[g] && prevSales[g].units) || 0)).toFixed(1);
  }
  const T = (st.asks && st.asks.tally) || {};
  for (const g of ['tar', 'iron', 'salt']) for (const k of ['asked', 'met', 'lapsed']) {
    o['ask_' + g + '_' + k] = ((T[g] && T[g][k]) || 0) - ((prevAsks[g] && prevAsks[g][k]) || 0);
  }
  o.saltHeld = +st.households.filter((h) => !h.dissolved).reduce((a, h) => a + Stores.heldOf(h, 'salt'), 0).toFixed(1);
  o.bloomeries = st.farmsteads.filter((f) => VB['sim/facilityrecords'].standing(st, f, 'bloomery')).length;
  o.ironHeld = +st.households.filter((h) => !h.dissolved).reduce((a, h) => a + Stores.heldOf(h, 'iron'), 0).toFixed(2);
  { let ry = 0; for (const h of st.households) for (const t of h.totals || []) ry = Math.max(ry, t.year);
    o.tarBurnt = 0; o.ironSmelt = 0;
    for (const h of st.households) for (const t of h.totals || []) if (t.year === ry - 1) {
      if (t.good === 'tar' && t.kind === 'tarburn') o.tarBurnt += t.n;
      if (t.good === 'iron' && t.kind === 'smelt') o.ironSmelt += t.n; } }
  o.tarHeld = +st.households.filter((h) => !h.dissolved).reduce((a, h) => a + Stores.heldOf(h, 'tar'), 0).toFixed(1);
  return o;
}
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
    iron: (st.ironMade || 0), ...tradeOf(st, y), ...goodsOf(st), sec: Math.round((Date.now() - t0) / 1000) });
  console.error('ROW ' + JSON.stringify(rows.at(-1)));
  prevSales = JSON.parse(JSON.stringify(S));
  prevAsks = JSON.parse(JSON.stringify((st.asks && st.asks.tally) || {}));
  hungry0 = hungry;
  if (y % 10 === 0 || y === years) console.error(`y${y} living ${rows.at(-1).living} cold ${rows.at(-1).cold} unmet ${rows.at(-1).unmet} boat ${rows.at(-1).boatTrips} (${rows.at(-1).sec}s)`);
}
const out = { scenario, seed, map, years, boatwood: process.env.VB_BOATWOOD === '1', irongift: gift, yield: yieldK, keepCap, fairOthers, fairDays, rows };
const txt = JSON.stringify(out);
if (opt('out', null)) fs.writeFileSync(opt('out'), txt); else console.log(txt);

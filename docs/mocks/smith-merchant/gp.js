// Grain of variable worth: prototype runner (thread "Playtest toward a smith and fair merchant", 13 Dec 2026). Throwaway.
// VB_GRAINPRICE=1 [VB_GP_E=0.5 VB_GP_REF=1] node gp.js --seed S --map small --years Y --out FILE   (VBROOT = checkout)
const root = process.env.VBROOT || '/home/user/vb-grain', fs = require('fs');
const VB = require(root + '/src/load.js'), G = VB['gen'], Sim = VB['sim'], Stores = VB['sim/stores'];
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const SIZES = { small: [180, 130], medium: [280, 200] };
const seed = +opt('seed', 3), map = opt('map', 'small'), years = +opt('years', 15);
const it = G.generate(seed, { cols: SIZES[map][0], rows: SIZES[map][1] }); let r; while (!(r = it.next()).done);
const st = Sim.seed(r.value, seed, 'populous', null);
const q = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(p * (s.length - 1))] : 0; };
const allFairs = new Map(), rows = [], t0 = Date.now(); let doorPrev = {};
for (let y = 1; y <= years; y++) {
  const price = [];
  for (let s = 0; s < 4; s++) {
    Sim.advance(st, Sim.YEAR / 4);
    for (const f of (st.fair && st.fair.fairs) || []) allFairs.set(f.host + ':' + f.year, f);
    for (const v of st.villages) if (!v.gone) price.push(Stores.grainPrice ? Stores.grainPrice(st, v.id) : 10);
  }
  const hhs = st.households.filter((h) => !h.dissolved && h.farmstead !== null && h.members.length);
  const heads = hhs.reduce((a, h) => a + h.members.length, 0);
  const grain = hhs.reduce((a, h) => a + Stores.grainOf(h) + (h.unthreshed || []).reduce((x, z) => x + (+z || 0), 0), 0);
  const door = {}; for (const [k, v] of Object.entries(st.woodSales || {})) door[k] = v.sales - ((doorPrev[k] && doorPrev[k].sales) || 0);
  doorPrev = JSON.parse(JSON.stringify(st.woodSales || {}));
  const F = [...allFairs.values()].filter((f) => f.year === y);
  const worth = {}; for (const f of F) for (const [k, v] of Object.entries(f.worth || {})) worth[k] = Math.round((worth[k] || 0) + v);
  rows.push({ y, living: st.pawns.filter((p) => p.alive).length, households: hhs.length, hungry: st.households.reduce((s, h) => s + (h.hungryDays || 0), 0),
    grainYears: +(grain / Math.max(1, heads) / 48).toFixed(2), priceLo: +q(price, 0.1).toFixed(1), priceMid: +q(price, 0.5).toFixed(1), priceHi: +q(price, 0.9).toFixed(1),
    priceMin: +Math.min(...price).toFixed(1), priceMax: +Math.max(...price).toFixed(1),
    fairs: F.length, dealers: F.reduce((a, f) => a + f.dealers, 0), deals: F.reduce((a, f) => a + f.deals, 0), noChange: F.reduce((a, f) => a + f.noChange, 0), worth, door,
    sec: Math.round((Date.now() - t0) / 1000) });
  console.error(`s${seed} ${map} y${y} ${JSON.stringify(rows.at(-1))}`);
}
if (opt('out')) fs.writeFileSync(opt('out'), JSON.stringify({ seed, map, years, env: { gp: process.env.VB_GRAINPRICE || '0', e: process.env.VB_GP_E || '', ref: process.env.VB_GP_REF || '' }, rows }));

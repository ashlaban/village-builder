// VB-694 probe: node probe.js ROOT scenario map seed years
const [root, scenario, map, seed, years] = process.argv.slice(2);
const VB = require(root + '/src/load.js'), Sim = VB.sim, Rec = VB['sim/records'], RU = VB['sim/rules'];
const SIZES = { small: [180, 130], medium: [280, 200] };
const it = VB.gen.generate(+seed, { cols: SIZES[map][0], rows: SIZES[map][1] }); let r; while (!(r = it.next()).done);
const st = Sim.seed(r.value, +seed, scenario);
const SV = VB['sim/service'].SERVICE;
const hands = (h) => h.members.filter((id) => { const p = st.pawns[id]; return p.alive && p.age >= 14 && p.age < 60 && !p.retired; }).length;
const fields = (h) => st.farmsteads[h.farmstead].fields.length;
const isShort = (h) => fields(h) > 0 && hands(h) / Math.max(1, fields(h)) < SV.short;
const mean = (h) => { const m = h.members.map((id) => st.pawns[id]).filter((p) => p.alive); return m.length ? m.reduce((a, p) => a + p.hunger, 0) / m.length : 0; };
let livingStart = st.living.length, shortAtHarvest = 0, hhYears = 0, hungryShortDays = 0, shortDays = 0, share = [], loneWith = 0, loneWithout = 0, kin = 0, serv = 0;
const D = Sim.YEAR / RU.YEAR_DAYS;
for (let d = 0; d < +years * RU.YEAR_DAYS; d++) {
  Sim.advance(st, D);
  const c = RU.cal(st.t), sday = c.day % RU.YEAR_DAYS;
  const hhs = st.liveHouseholds.map((id) => st.households[id]).filter((h) => !h.dissolved);
  for (const h of hhs) if (isShort(h)) { shortDays++; if (mean(h) >= 0.5) hungryShortDays++; }
  if (sday === 2 * RU.SEASON_DAYS + 5) {
    shortAtHarvest += hhs.filter(isShort).length; hhYears += hhs.length;
    const live = st.living.map((id) => st.pawns[id]);
    const young = live.filter((p) => p.age >= 18 && p.age <= 30);
    share.push(young.filter((p) => p.servant).length / Math.max(1, young.length));
    for (const h of hhs) { const ad = h.members.filter((id) => st.pawns[id].alive && !st.pawns[id].servant); if (ad.length === 1 && h.holder !== null) { if (h.members.some((id) => st.pawns[id].servant)) loneWith++; else loneWithout++; } }
    for (const p of live) if (p.servant) { serv++; const m = st.households[p.household].holder; if (m !== null && Rec.kinship(st, m, p.id, new Map()) > 0) kin++; }
  }
}
const c = VB.count || {};
const yrs = +years, growth = (Math.pow(st.living.length / livingStart, 1 / yrs) - 1) * 100;
console.log(JSON.stringify({ scenario, map, seed: +seed, years: yrs, living: st.living.length, growthPct: +growth.toFixed(2),
  servantShare18to30: +(share.reduce((a, b) => a + b, 0) / share.length).toFixed(3), loneWithServant: loneWith, loneWithout,
  shortAtHarvestShare: +(shortAtHarvest / Math.max(1, hhYears)).toFixed(3), servantsKinShare: +(kin / Math.max(1, serv)).toFixed(3),
  hungryShortDays, shortDays,
  placeMade: c.placeMade, placeRefusedEnemy: c.placeNoEnemy, placeRefusedHome: c.placeNoHome, placeRefusedHunger: c.placeNoHunger, placeRefused: c.placeRefused,
  placeSettled: c.placeSettled }));

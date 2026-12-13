// Playtest runner toward a smith and a fair merchant (thread "Playtest toward a smith and fair merchant", 12 Dec 2026). Throwaway.
// node run.js --seed S --map small --years Y [--irongift B] [--save FILE] [--out FILE]   (run from anywhere; VBROOT = checkout)
const root = process.env.VBROOT || process.cwd(), fs = require('fs'), zlib = require('zlib');
const VB = require(root + '/src/load.js'), G = VB['gen'], Sim = VB['sim'];
const W = VB['sim/workmanship'], Stores = VB['sim/stores'], Records = VB['sim/facilityrecords'];
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const SIZES = { tiny: [120, 85], small: [180, 130], medium: [280, 200] };
if (opt('spread')) process.env.VB_SPREAD = opt('spread');
const seed = +opt('seed', 3), map = opt('map', 'small'), years = +opt('years', 20), gift = +opt('irongift', 0), scenario = opt('scenario', 'populous');
const it = G.generate(seed, { cols: SIZES[map][0], rows: SIZES[map][1] }); let r; while (!(r = it.next()).done);
const st = Sim.seed(r.value, seed, scenario, null);
const q = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(p * (s.length - 1))] : 0; };
const rows = []; const t0 = Date.now(); let fairsSeen = 0;
const forgeLog = [];
const allFairs = new Map(); // every fair held, by host and year, read each quarter (the record keeps the latest year's only) // {year, hh, village, grade, skill}
const lastForged = new Map();
// hook the forge job's done to log who forged, at what skill (wrap KINDS via the job registry if reachable)
const kinds = VB['sim/kinds'];
const K = kinds.KINDS || kinds.kinds || null;
if (K && K.forge) { const done = K.forge.done; K.forge.done = (st, j, hh, c, by) => { const s = W.skillFor(st, by, 'smithing'); const X = j.client !== undefined ? st.households[j.client] : hh; const g0 = X.toolGrade; const r = done(st, j, hh, c, by); hh = X; forgeLog.push({ y: Math.floor(st.t / Sim.YEAR), hh: hh.id, client: j.client !== undefined, v: st.farmsteads[hh.farmstead].village, skill: +s.toFixed(3), grade: hh.toolGrade, was: g0 ?? null }); return r; }; }
else console.error('no KINDS.forge hook');
for (let y = 1; y <= years; y++) {
  for (let s = 0; s < 4; s++) {
    if (gift > 0) for (const hh of st.households) if (!hh.dissolved && hh.farmstead !== null) Stores.put(st, hh, 'iron', gift / 4, 'away');
    Sim.advance(st, Sim.YEAR / 4);
    for (const f of (st.fair && st.fair.fairs) || []) allFairs.set(f.host + ':' + f.year, { host: f.host, year: f.year, dealers: f.dealers, deals: f.deals, noChange: f.noChange, worth: Object.values(f.worth || {}).reduce((a, b) => a + b, 0) });
  }
  const hhs = st.households.filter((h) => !h.dissolved && h.farmstead !== null && h.members.length);
  const adults = st.pawns.filter((p) => p.alive && p.age >= 14 && p.household !== null);
  const sk = adults.map((p) => W.skillFor(st, p.id, 'smithing'));
  const F = ((st.fair && st.fair.fairs) || []).filter((f) => f.year === Math.floor(st.t / Sim.YEAR) + 1);
  const worth = {}; for (const f of F) for (const [k, v] of Object.entries(f.worth || {})) worth[k] = Math.round((worth[k] || 0) + v);
  const tools = hhs.map((h) => h.tools ?? 1);
  // the fair calendar this winter: each standing host's days, and the longest chain of fairs one walker could deal at (a day at each,
  // walking 10 hours a day between hosts by the winter table)
  const Gm = VB['sim/gathering'], VH = VB['sim/villagehours'];
  const hostIds = [...new Set(st.villages.filter((v) => !v.gone && v.gathering && v.gathering.host !== null).map((v) => v.gathering.host))];
  const cy = Math.floor(st.t / Sim.YEAR) + 1;
  const cals = hostIds.map((h) => { const [a, b] = Gm.whenHeld(st, h, cy); return { h, a: a / 24, b: b / 24 }; }).sort((x, y) => x.a - y.a);
  const best = cals.map(() => 1);
  for (let i = 0; i < cals.length; i++) for (let j = 0; j < i; j++) { let hrs = Infinity; try { hrs = VH.hoursBetween(st, cals[j].h, cals[i].h, 'winter'); } catch (e) {} const arrive = cals[j].a + 1 + hrs / 10; if (arrive <= cals[i].b - 1 + 1e-9) best[i] = Math.max(best[i], best[j] + 1); }
  rows.push({ hosts: cals.length, fairStarts: [...new Set(cals.map((c) => Math.round(c.a % 48)))].length, maxChain: Math.max(0, ...best),
    marriagesX: 0, y, living: st.pawns.filter((p) => p.alive).length, households: hhs.length,
    toolsP50: +q(tools, 0.5).toFixed(3), belowWooden: tools.filter((t) => t <= 0.5 + 1e-6).length,
    iron: +hhs.reduce((s, h) => s + Stores.heldOf(h, 'iron'), 0).toFixed(1), bloomeries: hhs.filter((h) => Records.standing(st, st.farmsteads[h.farmstead], 'bloomery')).length,
    forgedThisYear: forgeLog.filter((x) => x.y === y - 1 || x.y === y).length, forgedEver: hhs.filter((h) => h.forged !== undefined).length,
    grades: hhs.reduce((o, h) => { const g = h.toolGrade === undefined ? 'unforged' : W.WORKMANSHIP.grades[h.toolGrade]; o[g] = (o[g] || 0) + 1; return o; }, {}),
    smithP90: +q(sk, 0.9).toFixed(3), smithMax: +Math.max(0, ...sk).toFixed(3),
    hungry: st.households.reduce((s, h) => s + (h.hungryDays || 0), 0),
    fairs: F.length, fairDealers: F.reduce((a, f) => a + f.dealers, 0), deals: F.reduce((a, f) => a + f.deals, 0), noChange: F.reduce((a, f) => a + f.noChange, 0), fairWorth: worth,
    sec: Math.round((Date.now() - t0) / 1000) });
  console.error(`s${seed} y${y} ${JSON.stringify(rows.at(-1))}`);
}
const byYear = {}; for (const f of allFairs.values()) { const b = (byYear[f.year] = byYear[f.year] || { fairs: 0, dealers: 0, deals: 0, worth: 0 }); b.fairs++; b.dealers += f.dealers; b.deals += f.deals; b.worth += Math.round(f.worth); }
const res = { seed, map, years, gift, scenario, rows, forgeLog, fairsByYear: byYear };
if (opt('out')) fs.writeFileSync(opt('out'), JSON.stringify(res));
if (opt('save')) { const txt = JSON.stringify(Sim.save ? Sim.save(st) : VB['sim/saves'].save(st)); fs.writeFileSync(opt('save'), zlib.gzipSync(txt)); }

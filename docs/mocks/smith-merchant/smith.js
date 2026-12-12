// Playtest toward a smith: from a save, who could be a smith, where iron goes, what forging has done. Throwaway.
const root = process.env.VBROOT || process.cwd(), fs = require('fs'), zlib = require('zlib');
const VB = require(root + '/src/load.js'), G = VB['gen'], Sim = VB['sim'];
const Skills = VB['sim/skills'], W = VB['sim/workmanship'], Records = VB['sim/facilityrecords'], Stores = VB['sim/stores'], Occ = VB['sim/occupations'];
const q = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(p * (s.length - 1))] : null; };
const out = [];
for (const f of process.argv.slice(2)) {
  let d = JSON.parse(zlib.gunzipSync(fs.readFileSync(f)).toString('utf8')); if (d.build && d.save) d = d.save;
  const it = G.generate(d.seed, { cols: d.cols, rows: d.rows }); let r; while (!(r = it.next()).done);
  const st = Sim.load(r.value, d);
  const year = Math.floor(st.t / Sim.YEAR);
  const hhs = st.households.filter((h) => !h.dissolved && h.farmstead !== null && h.members.length);
  // iron flows over all years, by kind
  const iron = {}, ironYear = {}, forgeCount = {};
  for (const h of st.households) for (const t of h.totals || []) if (t.good === 'iron') { iron[t.kind] = +((iron[t.kind] || 0) + t.n).toFixed(2); ironYear[t.year] = ironYear[t.year] || {}; ironYear[t.year][t.kind] = +((ironYear[t.year][t.kind] || 0) + t.n).toFixed(2); }
  // smiths: adults' smithing skill and skillFor
  const adults = st.pawns.filter((p) => p.alive && p.age >= 14 && p.household !== null);
  const sk = adults.map((p) => W.skillFor(st, p.id, 'smithing'));
  const occs = {}; for (const p of adults) { const o = Occ.occupation(st, p); if (o) occs[o] = (occs[o] || 0) + 1; }
  // best smith per village and per household
  const byV = {};
  for (const h of hhs) {
    const v = st.farmsteads[h.farmstead].village;
    const ids = h.members.filter((id) => st.pawns[id].alive && st.pawns[id].age >= 14);
    const best = ids.length ? Math.max(...ids.map((id) => W.skillFor(st, id, 'smithing'))) : 0;
    (byV[v] = byV[v] || { hh: 0, best: 0, bests: [] }).hh++; byV[v].bests.push(best); byV[v].best = Math.max(byV[v].best, best);
  }
  const vBest = Object.values(byV).map((x) => x.best), hBest = Object.values(byV).flatMap((x) => x.bests);
  // expected grade worth & life & work at the household's own best vs the village's best
  const mean = (s, row) => W.meanAt(s, (g) => row[g]);
  const own = hBest.map((s) => mean(s, W.WORKMANSHIP.work)), vil = Object.values(byV).flatMap((x) => x.bests.map(() => mean(x.best, W.WORKMANSHIP.work)));
  const ownL = hBest.map((s) => mean(s, W.WORKMANSHIP.life)), vilL = Object.values(byV).flatMap((x) => x.bests.map(() => mean(x.best, W.WORKMANSHIP.life)));
  const grades = {}; for (const h of hhs) { const g = h.toolGrade === undefined ? 'unforged' : W.WORKMANSHIP.grades[h.toolGrade]; grades[g] = (grades[g] || 0) + 1; }
  const tools = hhs.map((h) => h.tools ?? 1);
  // practice hours at smithing: pawn.hours ring
  let smithHours = 0, allHours = 0; for (const p of adults) { const h = p.hours; if (!h) continue; allHours += h.w.reduce((a, b) => a + b, 0); if (h.c && h.c.smithing) smithHours += h.c.smithing.reduce((a, b) => a + b, 0); }
  const hv = {}, hd = {}; let hi = 0;
  for (const p of adults) { const h = p.hours; if (!h || !h.c || !h.c.smithing) continue; const x = h.c.smithing.reduce((a, b) => a + b, 0) / 3; const hh = st.households[p.household]; if (hh.farmstead === null) continue; const v = st.farmsteads[hh.farmstead].village; const g = st.villages[v].gathering; const dk = g && g.host !== null ? g.host : 'v' + v; hv[v] = (hv[v] || 0) + x; hd[dk] = (hd[dk] || 0) + x; hi += x; }
  const hoursBy = { village: Object.values(hv).map(Math.round), district: Object.values(hd).map(Math.round), island: [Math.round(hi)] };
  const row = { hoursBy, save: f.split('/').pop(), year, households: hhs.length, adults: adults.length, villages: Object.keys(byV).length,
    ironHeld: +hhs.reduce((s, h) => s + Stores.heldOf(h, 'iron'), 0).toFixed(2), holdHalfBloom: hhs.filter((h) => Stores.heldOf(h, 'iron') >= 0.5).length,
    bloomeries: hhs.filter((h) => Records.standing(st, st.farmsteads[h.farmstead], 'bloomery')).length,
    ironByKind: iron, forged: hhs.filter((h) => h.forged !== undefined).length, grades,
    toolsP10: +q(tools, 0.1).toFixed(2), toolsP50: +q(tools, 0.5).toFixed(2), belowWooden: tools.filter((t) => t <= 0.5 + 1e-6).length,
    smithSkill: { p50: +q(sk, 0.5).toFixed(3), p90: +q(sk, 0.9).toFixed(3), max: +Math.max(...sk).toFixed(3), over05: sk.filter((s) => s >= 0.5).length },
    villageBestSkill: { p10: +q(vBest, 0.1).toFixed(2), p50: +q(vBest, 0.5).toFixed(2), max: +Math.max(...vBest).toFixed(2) },
    workOwnVsVillage: [+(own.reduce((a, b) => a + b, 0) / own.length).toFixed(3), +(vil.reduce((a, b) => a + b, 0) / vil.length).toFixed(3)],
    lifeOwnVsVillage: [+(ownL.reduce((a, b) => a + b, 0) / ownL.length).toFixed(3), +(vilL.reduce((a, b) => a + b, 0) / vilL.length).toFixed(3)],
    occupations: occs, smithHoursShare: +(smithHours / Math.max(1, allHours)).toFixed(4), smithHours3y: Math.round(smithHours) };
  out.push(row); console.log(JSON.stringify(row));
}
if (process.env.OUT) fs.writeFileSync(process.env.OUT, JSON.stringify(out, null, 1));

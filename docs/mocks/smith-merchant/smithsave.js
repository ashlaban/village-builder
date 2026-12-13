// From a smith-prototype save: each district's smith (best smithing skill of the district), its household's tools, its clients' tools,
// the grades of every set, and tools of households with no smith. Throwaway.
const root = process.env.VBROOT || process.cwd(), fs = require('fs'), zlib = require('zlib');
const VB = require(root + '/src/load.js'), G = VB['gen'], Sim = VB['sim'], W = VB['sim/workmanship'];
for (const f of process.argv.slice(2)) {
  let d = JSON.parse(zlib.gunzipSync(fs.readFileSync(f)).toString('utf8')); if (d.build && d.save) d = d.save;
  const it = G.generate(d.seed, { cols: d.cols, rows: d.rows }); let r; while (!(r = it.next()).done);
  const st = Sim.load(r.value, d);
  const hhs = st.households.filter((h) => !h.dissolved && h.farmstead !== null && h.members.length);
  const byD = {};
  for (const h of hhs) { const v = st.villages[st.farmsteads[h.farmstead].village]; const g = v.gathering; const k = g && g.host !== null ? 'h' + g.host : 'v' + v.id; (byD[k] = byD[k] || []).push(h); }
  const rows = [];
  for (const [k, hs] of Object.entries(byD)) {
    let best = null, top = -1;
    for (const h of hs) for (const id of h.members) { const p = st.pawns[id]; if (!p.alive || p.age < 14) continue; const s = W.skillFor(st, id, 'smithing'); if (s > top) { top = s; best = id; } }
    const tools = hs.map((h) => h.tools ?? 1).sort((a, b) => a - b);
    const sm = hs.filter((h) => h.members.includes(best));
    const hours = best !== null && st.pawns[best].hours ? (st.pawns[best].hours.c.smithing || [0, 0, 0]).reduce((a, b) => a + b, 0) / 3 : 0;
    const work = best !== null && st.pawns[best].hours ? st.pawns[best].hours.w.reduce((a, b) => a + b, 0) / 3 : 0;
    rows.push({ k, n: hs.length, skill: +top.toFixed(2), smithHoursYr: Math.round(hours), workHoursYr: Math.round(work), toolsP50: +tools[tools.length >> 1].toFixed(2), belowWooden: tools.filter((t) => t <= 0.5 + 1e-6).length });
  }
  const grades = {}; for (const h of hhs) { const g = h.toolGrade === undefined ? 'unforged' : W.WORKMANSHIP.grades[h.toolGrade]; grades[g] = (grades[g] || 0) + 1; }
  console.log(f.split('/').pop(), JSON.stringify(grades));
  for (const x of rows.sort((a, b) => b.n - a.n)) console.log('  ', JSON.stringify(x));
}

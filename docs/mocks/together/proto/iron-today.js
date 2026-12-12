// usage: node docs/mocks/together/proto/iron-today.js SAVE.json.gz [...]
// Why today's game smelts so little iron (thread "Investigate how future ideas work together", 12 Dec 2026): from a run's save, per
// household the tools' condition, iron and bog ore held, whether its farm has a bloomery, and how far the nearest bog-iron deposit lies.
const root = process.cwd(), fs = require('fs'), zlib = require('zlib');
const VB = require(root + '/src/load.js'), G = VB['gen'], Sim = VB['sim'];
const { DEPOSIT } = VB['world/geology'], Records = VB['sim/facilityrecords'], Stores = VB['sim/stores'];
for (const f of process.argv.slice(2)) {
  let d = JSON.parse(zlib.gunzipSync(fs.readFileSync(f)).toString('utf8')); if (d.build && d.save) d = d.save;
  const it = G.generate(d.seed, { cols: d.cols, rows: d.rows }); let r; while (!(r = it.next()).done);
  const st = Sim.load(r.value, d), w = st.w;
  const bog = []; for (let i = 0; i < w.N; i++) if (w.deposit[i] === DEPOSIT.BOG_IRON && (!w.depositLeft || w.depositLeft[i] > 0)) bog.push(i);
  const hex = VB['sim/hex'];
  const rows = [];
  for (const hh of st.households) {
    if (hh.dissolved || hh.farmstead === null) continue;
    const fm = st.farmsteads[hh.farmstead];
    let near = Infinity; for (const t of bog) near = Math.min(near, hex.hexSteps(w, fm.house, t));
    rows.push({ tools: hh.tools ?? null, iron: Stores.heldOf(hh, 'iron'), ore: Stores.heldOf(hh, 'bogOre'), bloomery: !!Records.standing(st, fm, 'bloomery'), bog: near });
  }
  const n = rows.length, q = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(p * (s.length - 1))]; };
  const tools = rows.map((x) => x.tools ?? 0);
  console.log(JSON.stringify({ save: f.split('/').pop(), households: n, bogTiles: bog.length,
    bloomeries: rows.filter((x) => x.bloomery).length, holdOre: rows.filter((x) => x.ore > 0).length, holdIron: rows.filter((x) => x.iron > 0).length,
    toolsP10: +q(tools, 0.1).toFixed(2), toolsP50: +q(tools, 0.5).toFixed(2), toolsP90: +q(tools, 0.9).toFixed(2), belowWooden: rows.filter((x) => (x.tools ?? 0) < 0.5 + 1e-6).length,
    bogP50steps: q(rows.map((x) => x.bog), 0.5), bogWithin12: rows.filter((x) => x.bog <= 12).length }));
}

// Playtest toward a fair merchant: from a save, the fair calendar and districts, and each household's shadow prices (what one quantum
// of each fair good is worth to it to take, and costs it to give up: sim/exchange needValue), gathered by district, to see whether a
// carrier between districts has anything to gain. Throwaway.
const root = process.env.VBROOT || process.cwd(), fs = require('fs'), zlib = require('zlib');
const VB = require(root + '/src/load.js'), G = VB['gen'], Sim = VB['sim'];
const Stores = VB['sim/stores'], Larder = VB['sim/larder'];
const heldOf = (hh, g) => { try { if (g === 'grain') return Sim.grainOf(hh); const L = Goods.goodOf(g).class === 'food' ? Larder.larderOf(hh, g) : Stores.heldOf(hh, g); return L || 0; } catch (e) { return 0; } };
const Ex = VB['sim/exchange'], Goods = VB['sim/goods'], Norms = VB['sim/norms'], FAIR = VB['sim/fair'].FAIR, VH = VB['sim/villagehours'];
const out = [];
for (const f of process.argv.slice(2)) {
  let d = JSON.parse(zlib.gunzipSync(fs.readFileSync(f)).toString('utf8')); if (d.build && d.save) d = d.save;
  const it = G.generate(d.seed, { cols: d.cols, rows: d.rows }); let r; while (!(r = it.next()).done);
  const st = Sim.load(r.value, d);
  const V = st.villages.filter((v) => !v.dissolved && !v.gone);
  const hostOf = new Map(); for (const v of V) hostOf.set(v.id, v.gathering ? v.gathering.host : null);
  const hosts = [...new Set([...hostOf.values()].filter((x) => x !== null))];
  const hhs = st.households.filter((h) => !h.dissolved && h.farmstead !== null && h.members.length);
  const goods = FAIR.goods.filter((g) => !g.startsWith('cattle'));
  // per household per good: take (value of +1 quantum) and give (cost of -1 quantum, positive), in rations
  const rows = [];
  for (const hh of hhs) {
    const v = st.farmsteads[hh.farmstead].village, host = hostOf.get(v) ?? null;
    const o = { hh: hh.id, v, host };
    for (const g of goods) { const qn = Goods.goodOf(g).quantum; let take = 0, give = null; try { take = Ex.needValue(st, hh, g, qn); if (heldOf(hh, g) < qn) { o[g] = [take, null]; continue; } const c = Ex.needValue(st, hh, g, -qn); give = -c; } catch (e) { give = null; } o[g] = [take, give]; }
    rows.push(o);
  }
  // per good: by district, best taker and cheapest giver; gain within the best district vs across districts
  const byGood = {};
  for (const g of goods) {
    const worth = Norms.norm('worth', g);
    const D = {};
    for (const o of rows) { const k = o.host ?? 'none'; const [t, gv] = o[g]; (D[k] = D[k] || { take: [], give: [] }).take.push(t); if (gv !== null && Number.isFinite(gv)) D[k].give.push(gv); }
    const dist = Object.entries(D).map(([k, x]) => ({ k, maxTake: Math.max(...x.take), minGive: x.give.length ? Math.min(...x.give) : Infinity, takers: x.take.filter((t) => t > worth * 0.999).length, givers: x.give.filter((c) => c < worth * 0.999).length, n: x.take.length }));
    const within = Math.max(0, ...dist.map((x) => x.maxTake - x.minGive));
    let across = 0, pair = null;
    for (const a of dist) for (const b of dist) if (a.k !== b.k && b.maxTake - a.minGive > across) { across = b.maxTake - a.minGive; pair = [a.k, b.k]; }
    byGood[g] = { worth, within: +within.toFixed(1), across: +across.toFixed(1), pair, takersAbove: rows.filter((o) => o[g][0] > worth * 1.001).length, holders: rows.filter((o) => o[g][1] !== null).length, giversBelow: rows.filter((o) => o[g][1] !== null && o[g][1] < worth * 0.999).length, holdersFreeAtZero: rows.filter((o) => o[g][1] !== null && o[g][1] <= 1e-6).length };
  }
  // hosts' fair hours apart (winter, by land/ice), and the calendar of this year's fairs
  const hoursApart = [];
  for (let i = 0; i < hosts.length; i++) for (let j = i + 1; j < hosts.length; j++) { try { hoursApart.push(+VH.hoursBetween(st, hosts[i], hosts[j], 'winter').toFixed(1)); } catch (e) {} }
  const year = Math.floor(st.t / Sim.YEAR);
  const fairs = ((st.fair && st.fair.fairs) || []);
  const perYear = {}; for (const x of fairs) perYear[x.year] = (perYear[x.year] || 0) + 1;
  const res = { save: f.split('/').pop(), year, villages: V.length, hosts: hosts.length, noGathering: [...hostOf.values()].filter((x) => x === null).length,
    districtSizes: hosts.map((h) => [...hostOf.values()].filter((x) => x === h).length), hoursApart, fairsPerYear: perYear, dates: VB['sim/rules'].GATHERING.dates, byGood };
  out.push(res); console.log(JSON.stringify(res));
}
if (process.env.OUT) fs.writeFileSync(process.env.OUT, JSON.stringify(out, null, 1));

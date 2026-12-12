// usage: node docs/mocks/together/proto/oresites.js [--from 1] [--to 30] [--maps small,medium]
// How often a generated island has a workable rock-ore site (thread "Investigate how future ideas work together", 12 Dec 2026):
// for each seed and map, the rock iron ore tiles (DEPOSIT.IRON), on which island, and whether a stream strong enough for a furnace's
// bellows (catchment 40+) lies within 10 land steps on the same island; the main island is the largest. Generator only, no run.
const root = process.cwd(), VB = require(root + '/src/load.js'), G = VB['gen'];
const { DEPOSIT } = VB['world/geology'];
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const SIZES = { small: [180, 130], medium: [280, 200] }, from = +opt('from', 1), to = +opt('to', 30);
const out = [];
for (const map of opt('maps', 'small,medium').split(',')) for (let seed = from; seed <= to; seed++) {
  const it = G.generate(seed, { cols: SIZES[map][0], rows: SIZES[map][1] }); let r; while (!(r = it.next()).done);
  const w = r.value, N = w.N, nb = w.nb;
  const island = new Int32Array(N).fill(-1), size = [];
  for (let i = 0; i < N; i++) if (!w.water[i] && island[i] < 0) { const id = size.length, q = [i]; island[i] = id; for (let h = 0; h < q.length; h++) for (let k = 0; k < 6; k++) { const j = nb[q[h] * 6 + k]; if (j >= 0 && !w.water[j] && island[j] < 0) { island[j] = id; q.push(j); } } size.push(q.length); }
  const main = size.indexOf(Math.max(...size));
  const ore = []; for (let i = 0; i < N; i++) if (w.deposit[i] === DEPOSIT.IRON) ore.push(i);
  const steps = (t) => { const d = new Int32Array(N).fill(-1), q = [t]; d[t] = 0; for (let h = 0; h < q.length; h++) { if (d[q[h]] >= 10) continue; for (let k = 0; k < 6; k++) { const j = nb[q[h] * 6 + k]; if (j >= 0 && !w.water[j] && d[j] < 0) { d[j] = d[q[h]] + 1; q.push(j); } } } return q; };
  const workable = ore.filter((t) => steps(t).some((i) => w.river[i] >= 40));
  out.push({ map, seed, ore: ore.length, oreIslands: new Set(ore.map((t) => island[t])).size, mainOre: ore.filter((t) => island[t] === main).length,
    workable: workable.length, mainWorkable: workable.filter((t) => island[t] === main).length, islands: size.filter((s) => s >= 50).length });
  console.error(JSON.stringify(out.at(-1)));
}
console.log(JSON.stringify(out));

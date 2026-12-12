// Customs drawn together (VB-296, VB-1980): what the gathering's meeting and tie do over a run, read at every tenth year's end.
// node tools/drawn.js [--scenario populous] [--seed 7] [--map small] [--years 40] [--before] [--json]
// At each tenth year's end (and the last): the ties across villages per adult (an adult, 16 or over, living, and the relationship records
// it holds with living pawns of another village, pawn.rel); the attitude distance of village pairs within one gathering and between two
// (a village's attitude the mean over its adults of pawn.att; a pair's distance the mean absolute difference per key; the gathering the
// one its village chose that winter, village.gathering.host); the cultures, and the candidates to split (counter splitCandidate, the
// cultures reported at the year as filling more than one gathering, summed over the run).
// --before runs with VB-296's additions off: GATHERING.contacts 1e9 (no cap), mix 0.2 (the strangers' floor before), tie 0. It reads the
// run and writes nothing to it.
require('./help.js')(__filename);
const VB = require('../src/load.js'),
  Sim = VB.sim,
  G = VB.gen,
  { GATHERING, TICKS } = VB['sim/rules'];
const args = process.argv.slice(2),
  opt = (n, d) => {
    const i = args.indexOf('--' + n);
    return i >= 0 ? args[i + 1] : d;
  };
const SIZES = { tiny: [120, 85], small: [180, 130], medium: [280, 200] },
  scenario = opt('scenario', 'populous'),
  map = opt('map', 'small'),
  seed = +opt('seed', 7),
  years = +opt('years', 40),
  before = args.includes('--before'),
  json = args.includes('--json');
if (!SIZES[map]) {
  console.error('drawn: see --help');
  process.exit(2);
}
if (before) Object.assign(GATHERING, { contacts: 1e9, mix: 0.2, tie: 0 });
const it = G.generate(seed, { cols: SIZES[map][0], rows: SIZES[map][1] });
let r;
while (!(r = it.next()).done);
const st = Sim.seed(r.value, seed, scenario);
const t1 = Date.now(),
  rows = [];
function read(year) {
  const vil = new Map(),
    att = new Map();
  let adults = 0,
    across = 0;
  for (const id of st.living) {
    const p = st.pawns[id];
    if (Sim.age(st, p) < 16) continue;
    const v = Sim.settlementIdOf(st, p);
    vil.set(id, v);
    adults++;
    if (p.att) {
      let e = att.get(v);
      if (!e) att.set(v, (e = { n: 0, sum: new Float64Array(p.att.length) }));
      e.n++;
      for (let k = 0; k < p.att.length; k++) e.sum[k] += p.att[k];
    }
  }
  for (const [id, v] of vil) {
    const rel = st.pawns[id].rel;
    if (!rel) continue;
    for (const o of rel.keys()) {
      const q = st.pawns[o];
      if (q && q.alive && Sim.settlementIdOf(st, q) !== v) across++;
    }
  }
  const vs = [...att.keys()].filter((v) => v !== null && st.villages[v]),
    host = (v) => {
      const g = st.villages[v].gathering;
      return g && g.host !== null && g.host !== undefined ? g.host : null;
    },
    dist = (a, b) => {
      const x = att.get(a),
        y = att.get(b);
      let s = 0;
      for (let k = 0; k < x.sum.length; k++) s += Math.abs(x.sum[k] / x.n - y.sum[k] / y.n);
      return s / x.sum.length;
    };
  let wi = 0,
    wn = 0,
    bi = 0,
    bn = 0;
  for (let i = 0; i < vs.length; i++)
    for (let j = i + 1; j < vs.length; j++) {
      const hi = host(vs[i]),
        hj = host(vs[j]);
      if (hi === null || hj === null) continue;
      const d = dist(vs[i], vs[j]);
      if (hi === hj) {
        wi += d;
        wn++;
      } else {
        bi += d;
        bn++;
      }
    }
  rows.push({
    year,
    adults,
    villages: vs.length,
    gatherings: new Set(vs.map(host).filter((h) => h !== null)).size,
    acrossPerAdult: adults ? across / adults : 0,
    within: wn ? wi / wn : null,
    between: bn ? bi / bn : null,
    cultures: st.cenv.cultures.length,
    splitCandidates: VB.count.splitCandidate || 0,
  });
}
for (let y = 1; y <= years; y++) {
  for (let k = 0; k < Sim.YEAR * TICKS; k++) Sim.advance(st, 1 / TICKS);
  if (y % 10 === 0 || y === years) read(y);
  if (!json) process.stderr.write(`year ${y}\n`);
}
const out = { scenario, seed, map, years, before, rows, secs: (Date.now() - t1) / 1000 };
if (json) console.log(JSON.stringify(out));
else {
  const f = (x, n = 4) => (x === null ? '-' : x.toFixed(n));
  console.log(`${scenario} seed ${seed} ${map}, ${years} years, ${before ? 'before (VB-296 off)' : 'as it is'}`);
  console.log('year adults villages gatherings across/adult  within  between cultures splitCandidates');
  for (const x of rows)
    console.log(
      `${String(x.year).padStart(4)} ${String(x.adults).padStart(6)} ${String(x.villages).padStart(8)} ${String(x.gatherings).padStart(10)} ${f(x.acrossPerAdult, 1).padStart(12)} ${f(x.within).padStart(7)} ${f(x.between).padStart(8)} ${String(x.cultures).padStart(8)} ${String(x.splitCandidates).padStart(15)}`,
    );
}

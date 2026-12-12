// Temporary (12 Dec 2026, thread "Shrink save files in long runs"; removed before the PR merges): a long run of REPO's game, a line a
// year with a digest of the state outside the record and the closed obligations (to compare base and work for the same play), and
// every 20 years the save's size by part and the time to write it.
// node century.js REPO scenario seed years out.txt
const [repo, scen, seed, years, out] = process.argv.slice(2);
const VB = require(require('path').resolve(repo) + '/src/load.js'), G = VB.gen, Sim = VB.sim;
const crypto = require('crypto'), fs = require('fs'), zlib = require('zlib');
const it = G.generate(+seed, { cols: 280, rows: 200 });
let r;
while (!(r = it.next()).done);
const st = Sim.seed(r.value, +seed, scen, null, {});
const LIVE = ['open', 'part', 'overdue', 'defaulted'];
const OUT = ['record', 'recordYears', 'recordFold', 'obligations', 'obligationSeq'];
const say = (s) => { fs.appendFileSync(out, s + '\n'); console.log(s); };
const liveObl = () => Object.values(st.obligations || {}).filter((x) => LIVE.includes(x.status)).map((x) => { const y = { ...x }; delete y.ended; return y; }).sort((a, b) => a.id - b.id);
const sigOf = (e) => (typeof e === 'object' ? `${e.kind}|${Math.floor(e.t / Sim.YEAR)}` : `${st.recordYears[e].kind}|${st.recordYears[e].year}`);
for (let y = 1; y <= +years; y++) {
  const t0 = Date.now();
  Sim.advance(st, Sim.YEAR);
  const ms = Date.now() - t0, s = Sim.save(st).state, rest = {};
  for (const k of Object.keys(s)) if (!OUT.includes(k)) rest[k] = s[k];
  const h = crypto.createHash('sha1').update(JSON.stringify(rest)).update(JSON.stringify(liveObl())).digest('hex');
  let line = `${y} ${h} pop ${st.pawns.filter((p) => p.died === null).length} adv ${(ms / 1000).toFixed(0)}s`;
  if (y % 20 === 0 || y === +years) {
    const t1 = Date.now();
    try {
      const data = Sim.save(st), text = JSON.stringify(data), t2 = Date.now(), gz = zlib.gzipSync(text);
      const parts = Object.entries(data.state).map(([k, v]) => [k, JSON.stringify(v).length]).sort((a, b) => b[1] - a[1]).slice(0, 8);
      line += ` | save ${(text.length / 1048576).toFixed(1)} MB, gz ${(gz.length / 1048576).toFixed(1)} MB, write ${t2 - t1} ms | ` + parts.map(([k, n]) => `${k} ${(n / 1048576).toFixed(1)}`).join(', ');
      line += ` | record slots ${st.record.length}, obligations ${Object.keys(st.obligations || {}).length} of ${st.obligationSeq ?? (st.obligations || []).length}`;
    } catch (e) {
      line += ` | save FAILED: ${e.message}`;
    }
  }
  say(line);
}
// the whole record as events kind|year, at the end
say('record ' + crypto.createHash('sha1').update(st.record.map(sigOf).join('\n')).digest('hex') + ' slots ' + st.record.length);

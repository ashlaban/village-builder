// Temporary (13 Dec 2026, grain stores; removed before the PR merges): ECON.storeLoss from env STORE_LOSS (a,b,c)
// a JSON line a year about debts, loans, rents, cases, tenancies, grain held; saves at the years listed.
// node probe.js REPO scenario seed years out.jsonl [saveYears,comma]
const [repo, scen, seed, years, out, saveAt] = process.argv.slice(2);
const VB = require(require('path').resolve(repo) + '/src/load.js'),
  G = VB.gen,
  Sim = VB.sim;
const fs = require('fs'),
  zlib = require('zlib');
const saves = (saveAt || '').split(',').filter(Boolean).map(Number);
const it = G.generate(+seed, { cols: 280, rows: 200 });
let r;
while (!(r = it.next()).done);
const st = Sim.seed(r.value, +seed, scen, null, {});
if (process.env.STORE_LOSS) st.ECON.storeLoss = process.env.STORE_LOSS.split(',').map(Number);
const S = VB['sim/stores'], D = VB['sim/hunger'];
const C = VB.count;
const count = () => (C ? { ...C } : {});
const KEYS = [
  'loansMade',
  'loanLent',
  'loanRepaid',
  'loanDefaulted',
  'debtsPressed',
  'debtsExtended',
  'debtsForgiven',
  'casesHeard',
  'casesUpheld',
  'debtDaysOwed',
  'debtDaysGiven',
  'debtsWrittenOff',
  'fieldsForeclosed',
  'farmsForeclosed',
  'leviesLaid',
  'dayBreached',
  'debtRelaid',
  'seedLent',
  'keepCasesHeard',
  'creditSales',
  'creditRations',
];
const LIVE = ['open', 'part', 'overdue', 'defaulted'];
let prev = count();
const say = (o) => {
  fs.appendFileSync(out, JSON.stringify(o) + '\n');
};
for (let y = 1; y <= +years; y++) {
  const t0 = Date.now();
  Sim.advance(st, Sim.YEAR);
  const ms = Date.now() - t0,
    now = count(),
    d = {};
  for (const k of KEYS) d[k] = Math.round(((now[k] || 0) - (prev[k] || 0)) * 10) / 10;
  prev = now;
  const y0 = (y - 1) * Sim.YEAR,
    y1 = y * Sim.YEAR;
  const made = {},
    live = {},
    liveLeft = {},
    pair = new Map(),
    debtorsHH = new Set(),
    smallRent = { n: 0 };
  const rentBy = new Map();
  for (const o of Object.values(st.obligations || {})) {
    const k = o.kind + (o.source ? ':' + o.source : '');
    if (o.since >= y0 && o.since < y1) made[k] = (made[k] || 0) + 1;
    if (!LIVE.includes(o.status)) continue;
    const ks = k + ':' + o.status;
    live[ks] = (live[ks] || 0) + 1;
    const amt = o.owes.rations ?? o.owes.days ?? o.owes.hours ?? 0;
    liveLeft[k] = Math.round((liveLeft[k] || 0) + amt - o.delivered);
    if (o.kind === 'loan' || o.kind === 'rent' || (o.kind === 'days' && o.source === 'debt')) {
      if (o.debtor.kind === 'household') debtorsHH.add(o.debtor.id);
      const pk = `${o.kind}|${o.creditor.kind}${o.creditor.id}>${o.debtor.id}`;
      pair.set(pk, (pair.get(pk) || 0) + 1);
    }
    if (o.kind === 'rent' && amt - o.delivered < 5) smallRent.n++;
    if (o.kind === 'rent') rentBy.set(o.debtor.id, (rentBy.get(o.debtor.id) || 0) + 1);
  }
  const pairMax = {},
    pairMulti = {};
  for (const [pk, n] of pair) {
    const kd = pk.split('|')[0];
    pairMax[kd] = Math.max(pairMax[kd] || 0, n);
    if (n > 1) pairMulti[kd] = (pairMulti[kd] || 0) + 1;
  }
  let foreclosedTitles = 0,
    tenantHH = new Set(),
    heirTitles = 0,
    ownerHH = new Map();
  if (st.titles)
    for (const t of st.titles.values()) {
      if (t.basis === 'foreclosed') {
        foreclosedTitles++;
        if (t.user.type === 'household') tenantHH.add(t.user.id);
        ownerHH.set(t.owner.type + t.owner.id, (ownerHH.get(t.owner.type + t.owner.id) || 0) + 1);
      } else heirTitles++;
    }
  const hhs = st.households.filter((h) => !h.dissolved);
  const pop = st.pawns.filter((p) => p.alive).length;
  const topOwner = Math.max(0, ...ownerHH.values());
  const live2 = st.households.filter((h) => !h.dissolved);
  const grainHH = Math.round(
    live2.reduce((a, h) => a + Object.values(h.grain || {}).reduce((x, v) => x + v, 0), 0) / Math.max(1, live2.length),
  );
  const hard = st.weather.length ? !!st.weather[st.weather.length - 1].hard : false;
  const yrs = live2.filter((h) => h.farmstead !== null).map((h) => { const n = D.dailyNeed(st, h) * 48; return n > 0 ? S.grainOf(h) / n : 0; }).sort((a, b) => a - b);
  const grainYrs = yrs.length ? Math.round(yrs[Math.floor(yrs.length / 2)] * 100) / 100 : 0, grainYrsQ1 = yrs.length ? Math.round(yrs[Math.floor(yrs.length / 4)] * 100) / 100 : 0;
  const hungry = live2.reduce((a, h) => a + (h.hungryDays || 0), 0);
  const elite = live2.filter((h) => h.livelihood && h.livelihood.elite >= 3).length;
  say({
    y,
    ms,
    pop,
    hard,
    grainHH,
    grainYrs,
    grainYrsQ1,
    hungry,
    elite,
    hh: hhs.length,
    d,
    made,
    live,
    liveLeft,
    debtorsHH: debtorsHH.size,
    pairMax,
    pairMulti,
    smallRent: smallRent.n,
    rentMaxPerHH: Math.max(0, ...rentBy.values()),
    foreclosedTitles,
    tenantHH: tenantHH.size,
    owners: ownerHH.size,
    topOwner,
    heirTitles,
    cases: (st.cases || []).length,
    obl: Object.keys(st.obligations || {}).length,
    seq: st.obligationSeq,
  });
  console.log(
    y,
    pop,
    (ms / 1000).toFixed(0) + 's',
    'live',
    Object.values(live).reduce((a, b) => a + b, 0),
  );
  if (saves.includes(y)) {
    try {
      fs.writeFileSync(`save-${scen}-${seed}-y${y}.json.gz`, zlib.gzipSync(JSON.stringify(Sim.save(st))));
    } catch (e) {
      console.log('save failed', e.message);
    }
  }
}

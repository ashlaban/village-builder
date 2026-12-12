// The market town's report (VB-778, VB-1425): the packed place by decade. The market town is a test bed, known to decay: it is not
// evidence that a town emerges.
// node tools/market.js [--seed N] [--map tiny|small|medium|large] [--years Y] [--json]
// The place: the farmsteads of the start's plot households (a house and at most one field, as sim/byhand packPlots lays them; the
// populous island's farms have three or more), whoever lives on them later. By decade: the place's households and people at the
// decade's end; its households' crowding (st.crowdN, people within CROWD.steps, and the death factor st.crowd, VB-766), the mean over
// the decade's year ends, beside the mean crowding of the other households of its village; deaths per 1,000 a year of the place's people
// against those of every other household (the budget's "about 1.5 times"); and the place village's sink from tools/strata.js (VB-765):
// movers in and out, births and deaths per 1,000, M / (d - b) and S / c. Last, the last year the place's crowding factor is above 1 and
// the last year its crowding is above its village's. It reads the run and writes nothing to it.
require('./help.js')(__filename);
const VB = require('../src/load.js'),
  Sim = VB.sim,
  G = VB.gen,
  Strata = require('./strata.js'),
  { TICKS } = VB['sim/rules'];
const args = process.argv.slice(2),
  opt = (n, d) => {
    const i = args.indexOf('--' + n);
    return i >= 0 ? args[i + 1] : d;
  };
const SIZES = { tiny: [120, 85], small: [180, 130], medium: [280, 200], large: [380, 270] },
  map = opt('map', 'small'),
  seed = +opt('seed', 7),
  years = +opt('years', 40),
  json = args.includes('--json');
if (!SIZES[map]) {
  console.error('market: see --help');
  process.exit(2);
}
const it = G.generate(seed, { cols: SIZES[map][0], rows: SIZES[map][1] });
let r;
while (!(r = it.next()).done);
const st = Sim.seed(r.value, seed, 'market');
const place = new Set();
for (const id of st.liveHouseholds) {
  const f = st.households[id].farmstead;
  if (st.farmsteads[f].fields.length <= 1) place.add(f);
}
const villages = new Set([...place].map((f) => st.farmsteads[f].village));
const hub = villages.size === 1 ? [...villages][0] : null;
const col = Strata.collector(VB, st),
  t1 = Date.now(),
  rows = [];
const inPlace = (hhId) => hhId !== null && hhId !== undefined && place.has(st.households[hhId].farmstead);
let alive0 = null;
for (let y = 1; y <= years; y++) {
  const t0 = st.t,
    at0 = new Map();
  for (const id of st.living) at0.set(id, inPlace(st.pawns[id].household));
  col.begin(y);
  for (let k = 0; k < Sim.YEAR * TICKS; k++) Sim.advance(st, 1 / TICKS);
  col.end();
  const row = { year: y, hhs: 0, people: 0, crowdN: 0, crowd: 0, vilN: 0, vilHhs: 0, dead: [0, 0], py: [0, 0] };
  for (const id of st.liveHouseholds) {
    const hh = st.households[id];
    if (place.has(hh.farmstead)) {
      row.hhs++;
      row.people += hh.members.length;
      row.crowdN += st.crowdN[id];
      row.crowd += st.crowd[id];
    } else if (st.farmsteads[hh.farmstead].village === hub) {
      row.vilHhs++;
      row.vilN += st.crowdN[id];
    }
  }
  // deaths in the year where the dead lived; person-years as the mean of the living at the year's start and end, by where they lived
  for (const p of st.pawns)
    if (p.died !== null && p.died >= t0 && p.household !== null) row.dead[inPlace(p.household) ? 0 : 1]++;
  let end = [0, 0];
  for (const id of st.living) end[inPlace(st.pawns[id].household) ? 0 : 1]++;
  const start = [0, 0];
  for (const v of at0.values()) start[v ? 0 : 1]++;
  row.py = [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2];
  if (alive0 === null) alive0 = start;
  rows.push(row);
  if (!json) process.stderr.write(`year ${y}: place ${row.hhs} households, ${row.people} people\n`);
}
const strata = col.result(1, years);
const decades = [];
for (let a = 1; a <= years; a += 10) {
  const ys = rows.filter((x) => x.year >= a && x.year <= Math.min(a + 9, years)),
    sum = (f) => ys.reduce((s, x) => s + f(x), 0),
    hy = sum((x) => x.hhs),
    vy = sum((x) => x.vilHhs),
    last = ys[ys.length - 1],
    d = [sum((x) => x.dead[0]), sum((x) => x.dead[1])],
    py = [sum((x) => x.py[0]), sum((x) => x.py[1])],
    per = d.map((n, i) => (py[i] ? (1000 * n) / py[i] : null)),
    sink = hub === null ? null : strata.find((s) => s.from === a).sink[hub];
  decades.push({
    label: `years ${a}-${last.year}`,
    households: last.hhs,
    people: last.people,
    crowdN: hy ? sum((x) => x.crowdN) / hy : null,
    crowd: hy ? sum((x) => x.crowd) / hy : null,
    villageCrowdN: vy ? sum((x) => x.vilN) / vy : null,
    deathsPer1000: { place: per[0], others: per[1], ratio: per[0] !== null && per[1] ? per[0] / per[1] : null },
    deaths: d,
    sink,
  });
}
const lastOver = (f) => rows.reduce((l, x) => (f(x) ? x.year : l), 0);
const out = {
  seed,
  map,
  years,
  plots: place.size,
  village: hub,
  peopleAtStart: alive0,
  decades,
  lastYearFactorOver1: lastOver((x) => x.hhs && x.crowd / x.hhs > 1),
  lastYearDenserThanVillage: lastOver((x) => x.hhs && x.vilHhs && x.crowdN / x.hhs > x.vilN / x.vilHhs),
  secs: (Date.now() - t1) / 1000,
};
if (json) console.log(JSON.stringify(out, null, 1));
else {
  const f = (x, n = 1) => (x === null || x === undefined ? '-' : x === Infinity ? 'inf' : x.toFixed(n));
  console.log('The market town is a test bed, known to decay: it is not evidence that a town emerges.');
  console.log(
    `market seed ${seed} ${map}, ${years} years: ${place.size} plots at village ${hub}; ${out.secs.toFixed(0)} s`,
  );
  console.log(
    'decade        hhs people  crowdN village  factor | d/1000 place others ratio | village people  in  out  b/1000 d/1000 M/(d-b)  S/c',
  );
  for (const x of decades) {
    const s = x.sink || {};
    console.log(
      `${x.label.padEnd(13)} ${String(x.households).padStart(3)} ${String(x.people).padStart(6)} ${f(x.crowdN).padStart(7)} ${f(x.villageCrowdN).padStart(7)} ${f(x.crowd, 2).padStart(7)} |        ${f(x.deathsPer1000.place).padStart(5)} ${f(x.deathsPer1000.others).padStart(6)} ${f(x.deathsPer1000.ratio, 2).padStart(5)} | ${String(s.people ?? '-').padStart(14)} ${String(s.in ?? '-').padStart(3)} ${String(s.out ?? '-').padStart(4)} ${f(s.birthsPer1000).padStart(7)} ${f(s.deathsPer1000).padStart(6)} ${f(s.MoverDMinusB, 2).padStart(7)} ${f(s.SoverC, 2).padStart(5)}`,
    );
  }
  console.log(
    `last year the place's crowding factor is above 1: ${out.lastYearFactorOver1}; last year it is denser than its village: ${out.lastYearDenserThanVillage}`,
  );
}

// Surplus dung and the sowing day (VB-718, VB-1465): one run, with TILTH.surplus as given, measured a year at a time.
// node tools/sowing.js [--scenario populous|founders] [--seed N] [--map small] [--years Y] [--surplus N] [--json]
// Printed (years from 3 on, the start settled): manure loads spread a field-year, to the soil's cap and beyond it (the surplus, for tilth
// only); hours of the manure job a household-year and its share of all job hours in the barley's sowing days (CROPS sow); the mean spring day on which
// a spring crop's field is sown, and the share sown after spring day 6; and the reads of a field's tilth (counter tilthRead) a year.
// --surplus N sets TILTH.surplus for the run (src/sim/rules, 2 by default; 0 puts every load to the cap only). It wraps sim/soil
// manureDone to count the loads (the same sums the function makes) and samples outside the simulation, writing nothing to st.
require('./help.js')(__filename);
const { loadModules } = require('../tests/lib/load.js');
const args = process.argv.slice(2),
  opt = (n, d) => {
    const i = args.indexOf('--' + n);
    return i >= 0 ? args[i + 1] : d;
  };
const SIZES = { tiny: [120, 85], small: [180, 130], medium: [280, 200] },
  scenario = opt('scenario', 'populous'),
  map = opt('map', 'small'),
  seed = +opt('seed', 7),
  years = +opt('years', 30),
  json = args.includes('--json');
const tally = { loads: 0, cap: 0, beyond: 0 };
let VB = null;
VB = loadModules({
  wrap: {
    'sim/soil': {
      manureDone:
        (f) =>
        (st, fd, hh, loads, ...rest) => {
          const { SOIL } = VB['sim/crops'];
          const n = Math.max(0, Math.min(loads ?? 0, hh.manure));
          if (n > 0) {
            const extra = Math.max(0, n - Math.max(0, (SOIL.cap - fd.nutrients) / SOIL.perLoad));
            tally.loads += n;
            tally.beyond += extra;
            tally.cap += n - extra;
          }
          return f(st, fd, hh, loads, ...rest);
        },
    },
  },
});
const Sim = VB.sim,
  G = VB.gen,
  R = VB['sim/rules'],
  { TICKS, SEASON_DAYS, YEAR_DAYS } = R,
  { TILTH } = VB['sim/soil'],
  { CROPS } = VB['sim/crops'],
  SOW = CROPS.barley.sow.slice(1);
if (opt('surplus', null) !== null) TILTH.surplus = +opt('surplus');
if (!SIZES[map] || !['populous', 'founders'].includes(scenario)) {
  console.error('sowing: see --help');
  process.exit(2);
}
const it = G.generate(seed, { cols: SIZES[map][0], rows: SIZES[map][1] });
let r;
while (!(r = it.next()).done);
const st = Sim.seed(r.value, seed, scenario);
const seen = new WeakMap(),
  rows = [],
  t1 = Date.now();
for (let y = 1; y <= years; y++) {
  const row = { year: y, fieldYears: 0, hhYears: 0, manureH: 0, windowH: 0, windowAll: 0, sow: [], tilthRead: 0 };
  Object.assign(tally, { loads: 0, cap: 0, beyond: 0 });
  const reads0 = VB.count.tilthRead || 0;
  for (let d = 0; d < YEAR_DAYS; d++) {
    for (let k = 0; k < R.DAY * TICKS; k++) {
      Sim.advance(st, 1 / TICKS);
      const c = R.cal(st.t),
        inWindow = c.season === 0 && c.sday >= SOW[0] && c.sday <= SOW[1];
      for (const a of st.agents) {
        if (!a.job) continue;
        const m = a.job.kind === 'manure';
        if (m) row.manureH += 1 / TICKS;
        if (inWindow) {
          row.windowAll += 1 / TICKS;
          if (m) row.windowH += 1 / TICKS;
        }
      }
    }
    // the fields sown since the last look with a crop sown in spring, by the day they were sown
    for (const id of st.liveHouseholds)
      for (const fd of st.farmsteads[st.households[id].farmstead].fields) {
        if (fd.sown === null || fd.sown === undefined || seen.get(fd) === fd.sown) continue;
        seen.set(fd, fd.sown);
        const doy = fd.sown % YEAR_DAYS;
        if (Math.floor(doy / SEASON_DAYS) === 0 && !CROPS[fd.crop].fallow && fd.crop !== 'rye')
          row.sow.push((doy % SEASON_DAYS) + 1); // spring days counted from 1
      }
  }
  row.hhYears = st.liveHouseholds.length;
  for (const id of st.liveHouseholds) row.fieldYears += st.farmsteads[st.households[id].farmstead].fields.length;
  Object.assign(row, tally, { tilthRead: (VB.count.tilthRead || 0) - reads0 });
  rows.push(row);
  if (!json) process.stderr.write(`year ${y}: ${row.sow.length} spring fields sown\n`);
}
const use = rows.filter((x) => x.year >= 3),
  sum = (f) => use.reduce((s, x) => s + f(x), 0),
  sows = use.flatMap((x) => x.sow),
  out = {
    scenario,
    seed,
    map,
    years,
    surplus: TILTH.surplus,
    loadsPerFieldYear: sum((x) => x.loads) / sum((x) => x.fieldYears),
    toCapPerFieldYear: sum((x) => x.cap) / sum((x) => x.fieldYears),
    beyondPerFieldYear: sum((x) => x.beyond) / sum((x) => x.fieldYears),
    manureHoursPerHhYear: sum((x) => x.manureH) / sum((x) => x.hhYears),
    manureShareOfWindow: sum((x) => x.windowH) / sum((x) => x.windowAll),
    meanSowDay: sows.reduce((s, x) => s + x, 0) / sows.length,
    sownAfterDay6: sows.filter((x) => x > 6).length / sows.length,
    spring: SEASON_DAYS,
    tilthReadsPerYear: sum((x) => x.tilthRead) / use.length,
    secs: (Date.now() - t1) / 1000,
  };
if (json) console.log(JSON.stringify(out));
else {
  const f = (x, n = 2) => (Number.isFinite(x) ? x.toFixed(n) : '-');
  console.log(
    `${scenario} seed ${seed} ${map}, ${years} years, TILTH.surplus ${out.surplus} (years 3-${years}; ${out.secs.toFixed(0)} s)`,
  );
  console.log(
    `loads a field-year ${f(out.loadsPerFieldYear)} (to the cap ${f(out.toCapPerFieldYear)}, beyond ${f(out.beyondPerFieldYear)}); ` +
      `manure hours a household-year ${f(out.manureHoursPerHhYear, 1)}, share of job hours in spring days ${SOW[0] + 1}-${SOW[1] + 1} ${f(out.manureShareOfWindow, 3)}`,
  );
  console.log(
    `mean spring sowing day ${f(out.meanSowDay)} (${sows.length} fields; after day 6: ${f(out.sownAfterDay6, 3)}); tilth reads a year ${f(out.tilthReadsPerYear, 0)}`,
  );
}

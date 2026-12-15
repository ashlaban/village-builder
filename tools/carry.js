// What a household's place carries (sim/carry; Kim, 14 Dec 2026), estimated at each year's start, beside what the year took.
// node tools/carry.js [--scenario populous] [--seed 7] [--map small] [--years 5] [--from 2] [--json]
//   --from Y   the first year compared (default 2: the first year's households are still breaking their fields); earlier years run unsampled
// For each household that lives through a whole year: at the year's start, sim/carry carryOf: hours a person a year its food takes there
// (null: the place does not carry it), and the hours and rations it reckons by way (fields, fishing); over the year, measured: the
// hours its members spent on field work (plough, sow, reap, haul, thresh; work and the walks of those jobs), on fishing (fish,
// rackfish) and on the meadows and herd (mow, hay, leftHay, fodder, milk, slaughter), sampled at every 6-minute step as tools/hours.js does, and what they brought: grain harvested less seed sown, and the
// catch, and the herd's milk, butter and meat (its ledger and yearly totals, as tools/accounts.js reads them). Printed: a line a household-year, then by year the medians,
// and how the estimate's hours a person stand to the measured (their ratio, p10 / p50 / p90).
// It reads only (nothing in st changes; a seed is the same run with or without it). Breaking new land is not in the estimate, so it is
// left out of the measured hours too.
require('./help.js')(__filename);
const VB = require('../src/load.js'),
  G = VB.gen,
  Sim = VB.sim,
  C = VB['sim/livelihood'];
const SIZES = { probe: [36, 26], tiny: [120, 85], small: [180, 130], medium: [280, 200], large: [380, 270] };
const args = process.argv.slice(2),
  opt = (name, dflt) => {
    const i = args.indexOf('--' + name);
    return i >= 0 ? args[i + 1] : dflt;
  };
const scenario = opt('scenario', 'populous'),
  seed = +opt('seed', 7),
  map = opt('map', 'small'),
  years = +opt('years', 5),
  from = +opt('from', 2),
  json = args.includes('--json');
const it = G.generate(seed, { cols: SIZES[map][0], rows: SIZES[map][1] });
let r;
while (!(r = it.next()).done);
const st = Sim.seed(r.value, seed, scenario);
const { YEAR } = VB['sim/rules'],
  TICKS = VB['sim/rules'].TICKS,
  FIELD = new Set(['plow', 'sow', 'reap', 'haul', 'thresh']),
  FISH = new Set(['fish', 'rackfish']),
  MEADOW = new Set(['mow', 'hay', 'leftHay', 'fodder', 'milk', 'slaughter']);

const yearOf = (t) => Math.floor(t / YEAR) + 1;
// what household hh brought in year y: grain harvested less seed sown, and fish caught (rations)
function brought(hh, y) {
  const out = { grain: 0, fish: 0, herd: 0 };
  const take = (k, n) => {
    if (k === 'harvest') out.grain += n;
    else if (k === 'seed')
      out.grain += n; // seed entries are negative movements out of the store
    else if (k === 'catch') out.fish += n;
    else if (k === 'milk' || k === 'butter' || k === 'meat') out.herd += n;
  };
  for (const e of hh.ledger || []) if (yearOf(e.t) === y) take(e.kind, e.n);
  for (const x of hh.totals || []) if (x.year === y) take(x.kind, x.n);
  return out;
}
const pct = (xs, q) => {
  const s = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  return s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))] : null;
};
const r1 = (x) => (x === null || x === undefined ? null : Math.round(x * 10) / 10);

const rows = [];
while (yearOf(st.t) < from) Sim.advance(st, YEAR - (st.t % YEAR));
for (let y = from; y < from + years; y++) {
  const est = new Map(),
    hours = new Map(),
    people = new Map();
  for (const id of st.liveHouseholds) {
    const hh = st.households[id],
      c = C.carryOf(st, hh);
    if (c) est.set(id, c);
    hours.set(id, { field: 0, fish: 0, meadow: 0 });
    people.set(id, 0);
  }
  const step = 1 / TICKS,
    end = y * YEAR;
  while (st.t < end - 1e-9) {
    Sim.advance(st, Math.min(step, end - st.t));
    for (const a of st.agents) {
      const p = st.pawns[a.id];
      if (!p.alive || p.household === null || !hours.has(p.household)) continue;
      people.set(p.household, people.get(p.household) + step / YEAR);
      if (!a.job) continue;
      const h = hours.get(p.household);
      if (FIELD.has(a.job.kind)) h.field += step;
      else if (FISH.has(a.job.kind)) h.fish += step;
      else if (MEADOW.has(a.job.kind)) h.meadow += step;
    }
  }
  for (const [id, c] of est) {
    const hh = st.households[id];
    if (hh.dissolved || people.get(id) < 1) continue; // a household of less than a person-year: set up or emptied in the year
    const b = brought(hh, y),
      h = hours.get(id),
      n = people.get(id),
      used = Object.fromEntries(c.used.map((u) => [u.kind, u]));
    rows.push({
      year: y,
      household: id,
      people: r1(n),
      need: Math.round(c.need),
      est: {
        perPerson: r1(c.perPerson),
        short: c.short,
        labour: Math.round(c.labour),
        fieldHours: Math.round(used.field?.hours ?? 0),
        fishHours: Math.round(used.fish?.hours ?? 0),
        meadowHours: Math.round(used.meadow?.hours ?? 0),
        // the best option of each way, rations an hour
        best: Object.fromEntries(
          ['field', 'fish', 'meadow'].map((k) => {
            const o = c.options.find((q) => q.kind === k);
            return [k, o ? Math.round(o.perHour * 100) / 100 : null];
          }),
        ),
      },
      got: {
        perPerson: n > 0 ? r1((h.field + h.fish + h.meadow) / n) : null,
        fieldHours: Math.round(h.field),
        fishHours: Math.round(h.fish),
        meadowHours: Math.round(h.meadow),
        grain: Math.round(b.grain),
        fish: Math.round(b.fish),
        herd: Math.round(b.herd),
        grainPerHour: h.field > 0 ? Math.round((100 * b.grain) / h.field) / 100 : null,
        fishPerHour: h.fish > 0 ? Math.round((100 * b.fish) / h.fish) / 100 : null,
        herdPerHour: h.meadow > 0 ? Math.round((100 * b.herd) / h.meadow) / 100 : null,
      },
    });
  }
}
const summary = [];
for (let y = from; y < from + years; y++) {
  const R = rows.filter((x) => x.year === y);
  const ratio = R.map((x) => (x.est.perPerson && x.got.perPerson ? x.est.perPerson / x.got.perPerson : NaN));
  summary.push({
    year: y,
    households: R.length,
    notCarried: R.filter((x) => x.est.perPerson === null).length,
    labourPerPerson: r1(
      pct(
        R.map((x) => x.est.labour / x.people),
        0.5,
      ),
    ),
    estPerPerson: r1(
      pct(
        R.map((x) => x.est.perPerson ?? NaN),
        0.5,
      ),
    ),
    gotPerPerson: r1(
      pct(
        R.map((x) => x.got.perPerson ?? NaN),
        0.5,
      ),
    ),
    ratio: [0.1, 0.5, 0.9].map((q) => r1(pct(ratio, q))),
    grainPerHour: pct(
      R.map((x) => x.got.grainPerHour ?? NaN),
      0.5,
    ),
    fishPerHour: pct(
      R.map((x) => x.got.fishPerHour ?? NaN),
      0.5,
    ),
    herdPerHour: pct(
      R.map((x) => x.got.herdPerHour ?? NaN),
      0.5,
    ),
    estPerHour: Object.fromEntries(
      ['field', 'fish', 'meadow'].map((k) => [
        k,
        pct(
          R.map((x) => x.est.best[k] ?? NaN),
          0.5,
        ),
      ]),
    ),
  });
}
if (json) console.log(JSON.stringify({ scenario, seed, map, rows, summary }, null, 1));
else {
  console.log(
    `${scenario} seed ${seed} ${map}: years ${from} to ${from + years - 1}; hours a person a year (estimate / measured)`,
  );
  console.log('year hh  people need | est h/p short field fish | got h/p field fish grain fish g/h f/h');
  for (const x of rows)
    console.log(
      [
        x.year,
        x.household,
        x.people,
        x.need,
        '|',
        x.est.perPerson,
        x.est.short ?? '-',
        x.est.fieldHours,
        x.est.fishHours,
        '|',
      ]
        .concat([
          x.got.perPerson,
          x.got.fieldHours,
          x.got.fishHours,
          x.got.grain,
          x.got.fish,
          x.got.grainPerHour,
          x.got.fishPerHour,
        ])
        .join(' '),
    );
  console.table(summary);
}

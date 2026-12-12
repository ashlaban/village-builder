// Slice 6a's report (VB-365 criterion 2, VB-2119): one run, read by the hour and at each year's end.
// node tools/slice6a.js [--scenario populous] [--seed 7] [--map small] [--years 30] [--json]
// Printed: the share of the work hours (WORK) of every pawn of 7 or over, not a child, idle, by season (tools/idle.js countHour, the
// idle report's own count), years from 3 on; cloth woven a household-year (the lengths sim/textile puts in the store); the mills standing at
// the end, the village and the year each was built, and the grinding they saved: the hours at the mill's jobs (carrying grist there and
// back, grinding there) against the quern hours the grain ground there would have taken (grindAtMill hours times the mill's speed, as
// sim/mill grinds: MILL.perHour * MILL.speed an hour at sound stones, an upper bound), beside the hours their building took (raising,
// hewing the stones, carrying their loads); and the pawns called by a craft at the end (sim/occupations occupation: smith, weaver, miller
// and the rest). It reads the run (and wraps one function to count) and writes nothing to st.
require('./help.js')(__filename);
const { loadModules } = require('../tests/lib/load.js');
const { countHour } = require('./idle.js');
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
if (!SIZES[map]) {
  console.error('slice6a: see --help');
  process.exit(2);
}
let cloth = 0;
// cloth woven: sim/textile's woven puts each length into the store (sim/stores put, kind 'weave'); the call is another module's, so the
// wrap sees it (a module's own calls are not wrapped)
const VB = loadModules({
  wrap: {
    'sim/stores': {
      put:
        (f) =>
        (st, holder, good, n, why, ...rest) => {
          if (good === 'cloth' && why && (why === 'weave' || why.kind === 'weave')) cloth += n;
          return f(st, holder, good, n, why, ...rest);
        },
    },
  },
});
const Sim = VB.sim,
  G = VB.gen,
  { MILL } = VB['sim/mill'],
  { occupationName } = VB['sim/occupations'];
// the mill's jobs: grinding there and carrying grist to it and flour back; its building: raising, hewing and dressing its stones, carrying
const AT_MILL = new Set(['grindAtMill', 'millgrain']),
  BUILD = new Set(['millstuff', 'hewMillstones', 'raiseStone']);
const it = G.generate(seed, { cols: SIZES[map][0], rows: SIZES[map][1] });
let r;
while (!(r = it.next()).done);
const st = Sim.seed(r.value, seed, scenario),
  t0 = st.t;
const [W0, W1] = Sim.WORK,
  t1 = Date.now(),
  share = {},
  hours = { atMill: 0, grinding: 0, build: 0, quern: 0 };
let hhYears = 0,
  clothFrom = 0;
for (let y = 1; y <= years; y++) {
  if (y === 3) {
    clothFrom = cloth;
    for (const k in share) delete share[k];
  }
  for (let h = 0; h < Sim.YEAR; h++) {
    Sim.advance(st, 1);
    const c = Sim.cal(st.t);
    if (c.hour >= W0 && c.hour < W1) countHour(Sim, st, share);
    for (const a of st.agents) {
      if (!a.job) continue;
      const k = a.job.kind;
      if (AT_MILL.has(k)) {
        hours.atMill++;
        if (k === 'grindAtMill' && a.leg && a.leg.kind === 'work') hours.grinding++;
      } else if (BUILD.has(k)) hours.build++;
      else if (k === 'grind') hours.quern++;
    }
  }
  if (y >= 3) hhYears += st.liveHouseholds.length;
  if (!json) process.stderr.write(`year ${y}\n`);
}
// idle by season over every role (years 3 on)
const idle = {};
for (const bySeason of Object.values(share))
  for (const [season, s] of Object.entries(bySeason)) {
    const e = (idle[season] ||= { idle: 0, all: 0 });
    e.idle += s.idle;
    e.all += s.working + s.walking + s.carrying + s.idle;
  }
const mills = [];
for (const fac of st.facilities)
  if (fac && (fac.kind === 'mill' || fac.kind === 'windmill') && fac.built !== null && fac.built !== undefined)
    mills.push({
      kind: fac.kind,
      village: st.villages[fac.owner.id].name,
      year: Math.max(0, Math.ceil((fac.built - t0) / Sim.YEAR)), // the run's year it was built in (0: standing at the start)
    });
const occ = {};
for (const id of st.living) {
  const name = occupationName(st, st.pawns[id]);
  if (name) occ[name] = (occ[name] || 0) + 1;
}
const quernSaved = hours.grinding * MILL.speed; // the grain an hour at the mill over the quern's an hour, at sound stones
const out = {
  scenario,
  seed,
  map,
  years,
  idleBySeason: Object.fromEntries(Object.entries(idle).map(([s, e]) => [s, e.all ? e.idle / e.all : null])),
  clothPerHouseholdYear: hhYears ? (cloth - clothFrom) / hhYears : null,
  mills,
  millHours: { ...hours, quernHoursOfTheGrain: quernSaved, saved: quernSaved - hours.atMill },
  occupations: occ,
  living: st.living.length,
  secs: (Date.now() - t1) / 1000,
};
if (json) console.log(JSON.stringify(out));
else {
  const p = (x) => (x === null ? '-' : (100 * x).toFixed(1) + '%');
  console.log(
    `${scenario} seed ${seed} ${map}, ${years} years (${out.secs.toFixed(0)} s), ${out.living} living at the end`,
  );
  console.log(
    'idle share of work hours (years 3 on): ' +
      Object.entries(out.idleBySeason)
        .map(([s, x]) => `${s} ${p(x)}`)
        .join(', '),
  );
  console.log(`cloth woven a household-year: ${out.clothPerHouseholdYear?.toFixed(2)}`);
  console.log(
    `mills standing: ${mills.length ? mills.map((m) => `${m.kind} at ${m.village} (year ${m.year})`).join(', ') : 'none'}`,
  );
  const H = out.millHours;
  console.log(
    `mill hours over the run: at the mill's jobs ${H.atMill} (grinding ${H.grinding}), building ${H.build}; quern grinding ${H.quern}; ` +
      `the quern hours of the grain ground at the mill ${H.quernHoursOfTheGrain}, saved ${H.saved}`,
  );
  console.log(
    `called by a craft at the end: ${
      Object.entries(occ)
        .sort((a, b) => b[1] - a[1])
        .map(([k, n]) => `${k} ${n}`)
        .join(', ') || 'none'
    }`,
  );
}

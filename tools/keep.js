// The alderman's keep measured (VB-1410; design.md, Households and other bodies: The alderman's keep): one run of a scenario on the small
// map with the practice `keep` forced to one option (days, share, nothing) or left to drift, and OFFICE.keepDays or OFFICE.keepShare set,
// printing one JSON line: for the alderman's household at each village meeting (sim/class livelihood.last) the keep it took in (grain
// given, in rations) and the work others did on its fields (hours, in rations at their fields' harvest share: the keep's days and any
// other), against its year's need; its grain held at the meeting against that need; the days owed and grain given a village-year
// (village.keep); the payers' hungry household-days (the households never an alderman's); and the yearly growth of the living.
// node tools/keep.js --scenario populous --seed 7 --years 30 --keep days|share|nothing|drift [--keepDays N] [--keepShare X]
// It reads the run each game day and writes nothing to it; a forced option is read in place of the custom in force.
require('./help.js')(__filename);
const arg = (k, d) => {
  const i = process.argv.indexOf('--' + k);
  return i < 0 ? d : process.argv[i + 1];
};
const scenario = arg('scenario', 'populous'),
  seed = +arg('seed', 7),
  years = +arg('years', 30),
  how = arg('keep', 'drift');
// the practice keep forced: the custom's reading (sim/customs inForce) answers `how` for it, so a meeting that votes it back changes
// nothing (forcing the settlements' practice is undone by the meeting's own vote before sim/keep reads it)
const VB = require('../tests/lib/load.js').loadModules({
    wrap: {
      'sim/customs': {
        inForce: (f) => (st, key, at) => (key === 'keep' && how !== 'drift' ? how : f(st, key, at)),
      },
    },
  }),
  Sim = VB.sim,
  G = VB.gen;
const { OFFICE, DAY, YEAR_DAYS } = VB['sim/rules'];
if (arg('keepDays')) OFFICE.keepDays = +arg('keepDays');
if (arg('keepShare')) OFFICE.keepShare = +arg('keepShare');
const { dailyNeed } = VB['sim/hunger'],
  Stores = VB['sim/stores'];
const it = G.generate(seed, { cols: 180, rows: 130 });
let r;
while (!(r = it.next()).done);
const st = Sim.seed(r.value, seed, scenario, null, {});
const living = () => st.pawns.filter((p) => p.alive).length;
const living0 = living();
const seen = new Map(), // alderman household id -> the livelihood.last last read
  rows = [], // a meeting's line for an alderman's household
  books = new Map(), // village id + year -> its keep book
  aldermen = new Set();
for (let d = 0; d < YEAR_DAYS * years; d++) {
  Sim.advance(st, DAY);
  for (const v of st.villages) {
    if (v.keep) books.set(v.id + ':' + v.keep.year, { ...v.keep });
    const a = v.alderman;
    if (a === null || a === undefined) continue;
    const hid = st.pawns[a].household;
    if (hid === null) continue;
    aldermen.add(hid);
    const hh = st.households[hid],
      L = hh.livelihood && hh.livelihood.last;
    if (!L || seen.get(hid) === L) continue;
    seen.set(hid, L);
    if (!(L.need > 0)) continue;
    rows.push({
      keep: L.keep / L.need,
      hours: L.hours / L.need,
      held: Stores.grainOf(hh) / (dailyNeed(st, hh) * YEAR_DAYS),
    });
  }
}
const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const r2 = (x) => (x === null ? null : Math.round(x * 100) / 100);
const B = [...books.values()];
const payers = st.households.filter((h) => !aldermen.has(h.id));
const practices = [
  ...new Set(st.cenv.settlements.filter(Boolean).map((s) => VB['sim/customs'].inForce(st, 'keep', s.id))),
].join('/');
console.log(
  JSON.stringify({
    scenario,
    seed,
    years,
    keep: how,
    held: practices,
    keepDays: OFFICE.keepDays,
    keepShare: OFFICE.keepShare,
    meetings: rows.length,
    keepGrainOfNeed: r2(mean(rows.map((x) => x.keep))),
    othersWorkOfNeed: r2(mean(rows.map((x) => x.hours))),
    keepOfNeed: r2(mean(rows.map((x) => x.keep + x.hours))),
    grainHeldOfNeed: r2(mean(rows.map((x) => x.held))),
    villageYears: B.length,
    daysOwedAVillageYear: r2(mean(B.map((b) => b.days))),
    grainGivenAVillageYear: r2(mean(B.map((b) => b.grain))),
    payerHungryDays: payers.reduce((s, h) => s + (h.hungryDays || 0), 0),
    payerHouseholds: payers.length,
    living0,
    living: living(),
    growth: r2(100 * ((living() / living0) ** (1 / years) - 1)),
  }),
);

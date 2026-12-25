// @suite fast
// VB-192: exact work on two tiny villages, normalized by living pawn-days.
const assert = require('assert'),
  fs = require('fs'),
  path = require('path');
const VB = require('../src/load.js'),
  { tinyWorld, tinyState } = require('./lib/tiny.js'),
  Sim = VB.sim;
const { target } = require('./lib/targets.js'),
  { livingPawnDays } = require('../tools/counts.js');
const st = tinyState(
  tinyWorld(Array.from({ length: 24 }, (_, i) => (i < 2 ? 'F' : '.').repeat(40))), // two rows of forest: where wood is (VB-1809)
  [
    { at: [8, 12], farms: 3, sizes: [6, 5, 4] },
    { at: [30, 12], farms: 3, sizes: [6, 5, 4] },
  ],
  {
    seed: 1,
    herds: true,
  },
); // seed 1: a seed whose round has pairs to score
assert.strictEqual(st.villages.length, 2);
// The counters are declared by their modules at load (VB.counter, VB-1934); VB.COUNTERS is the joined list, read as before.
assert.deepStrictEqual(Object.keys(VB.count), Object.keys(VB.COUNTERS), 'every counter is declared through VB.counter');
assert.deepStrictEqual(
  Object.keys(VB.COUNTERS),
  Object.keys(VB.COUNTERS).sort(),
  'in the order of their names (sortCounters)',
);
assert.throws(() => VB.counter('routeSearch', 'again'), /declared twice/);
VB.resetCounts();
const from = st.t;
for (let d = 0; d < 30; d++) {
  Sim.advance(st, Sim.DAY);
}
const rankBeforeRound = VB.count.heirRank;
Sim.askAll(st);
const roundRank = VB.count.heirRank - rankBeforeRound,
  pawnDays = livingPawnDays(st, from, st.t, Sim.DAY);
assert(roundRank > 0, 'round must compute heir rankings');
const values = Object.fromEntries(Object.keys(VB.COUNTERS).map((k) => [k, VB.count[k] / pawnDays]));
values.roundRank = roundRank / pawnDays;
assert(
  Object.values(VB.count).every((v) => Number.isFinite(v) && v >= 0),
  'counters are finite and nonnegative',
);
const file = path.join(__dirname, 'counters.json');
if (process.argv.includes('--update')) fs.writeFileSync(file, JSON.stringify(values, null, 2) + '\n');
const base = JSON.parse(fs.readFileSync(file, 'utf8'));
assert.deepStrictEqual(Object.keys(base).sort(), Object.keys(values).sort());
// Each counter against its baseline is a target (VB-264): one-sided, over +10% is out; a fall is re-recorded with `--update`.
let out = 0;
for (const [k, value] of Object.entries(values)) {
  const t = target(`counters/${k}`, {
    where: 'tiny probe',
    unit: '/pawn-day',
    dir: 'max',
    target: base[k] * 1.1,
    measured: value,
  });
  if (t.status === 'out') out++;
}
const saved = JSON.stringify(Sim.save(st));
VB.resetCounts();
assert.deepStrictEqual(
  Object.values(VB.count),
  Object.keys(VB.COUNTERS).map(() => 0),
);
assert.strictEqual(JSON.stringify(Sim.save(st)), saved, 'counts must stay out of saves');
// Indirect ranking paths must increment the same counter, with no optional tally argument.
VB['sim/heirs'].countDemand(st);
assert(VB.count.heirRank > 0, 'countDemand rankings must be counted');
VB.resetCounts();
VB['sim/heirranking'].ownFirstOf(st);
assert(VB.count.heirRank >= st.liveHouseholds.length, 'nested ownFirstOf rankings must be counted');
// A second tiny fixture exercises many pair comparisons without advancing into hunger first: two villages of four large households, at
// four seeds, since how many unmarried adults a seed's villages hold varies widely (one village pair of three farms gave 32 pairs at
// seed 7 and under ten at most seeds; five at seed 7 since the villages were laid out anew, VB-402; the seeds chosen again when
// villages were laid out by their land, Kim, 12 Nov).
VB.resetCounts();
for (const seed of [2, 12, 13, 15]) {
  Sim.askAll(
    tinyState(
      tinyWorld(Array(30).fill('.'.repeat(50))),
      [
        { at: [10, 15], farms: 4, sizes: [9, 9, 9, 9] },
        { at: [38, 15], farms: 4, sizes: [9, 9, 9, 9] },
      ],
      { seed },
    ),
  );
}
const probePairs = VB.count.asksWeighed;
assert(Number.isFinite(probePairs) && probePairs >= 0, 'round pairs-weighed count is valid');
// A same-tile request does no A* work; a nontrivial route starts a search.
const routeWorld = tinyWorld(['...']);
VB.resetCounts();
assert.deepStrictEqual(VB['sim/routes'].findRoute(routeWorld, 1, 1), [1]);
assert.strictEqual(VB.count.routeSearch, 0);
assert.strictEqual(VB.count.routeExpand, 0);
VB['sim/routes'].findRoute(routeWorld, 0, 2);
assert.strictEqual(VB.count.routeSearch, 1);
assert(VB.count.routeExpand > 0);
// Births, partial days, deaths at hour zero, and a measurement resumed from a loaded time.
const lifetimes = {
  t: 48,
  pawns: [
    { born: -48, died: null },
    { born: 12, died: null },
    { born: -48, died: 0 },
    { born: 0, died: 12 },
    { born: 60, died: null },
    { born: 12, died: 36 },
  ],
};
assert.strictEqual(livingPawnDays(lifetimes, 0), 5);
assert.strictEqual(livingPawnDays(lifetimes, 24), 2.5);
assert.strictEqual(livingPawnDays(lifetimes, 0, 0), 0);
console.log(
  `counters ok: ${Object.keys(values).length} counters, 30 days, two villages, ${pawnDays.toFixed(
    0,
  )} living pawn-days; ${probePairs}-ask round probe; ${out} counters out against baseline`,
);

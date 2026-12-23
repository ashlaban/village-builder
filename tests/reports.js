// @suite fast
// Report calculations use explicit data; one CLI call checks wiring without simulating years.
const assert = require('assert'),
  { execFileSync } = require('child_process');
const st = {
  t: 0,
  households: [0, 1, 2, 3].map((id) => ({
    id,
    farmstead: id,
    holder: id,
    members: [id],
    hungryDays: 0,
    grain: id * 100,
  })),
  farmsteads: Array.from({ length: 4 }, () => ({ fields: [{ sown: 1 }] })),
  pawns: [0, 1, 2, 3].map((id) => ({ id, age: 25, died: null, household: id })),
};
let season = 0;
const Sim = {
  DAY: 24,
  SEASON_DAYS: 12,
  YEAR: 1152,
  grainOf: (h) => h.grain,
  settlementIdOf: () => 0,
  recordOf: () => [],
  advance: (s, hours) => {
    s.t += hours;
    s.households[0].hungryDays += [8, 9, 10, 11][season++];
  },
};
const report = require('../tools/hunger.js')(Sim, st);
report.advanceYear();
const result = report.result();
assert.strictEqual(result.summary.hungryHouseholds, 1);
assert.deepStrictEqual(result.summary.grainQuartiles, { min: 0, q1: 100, median: 200, q3: 300, max: 300 });
const h = result.households[0];
assert.strictEqual(h.hungryDays, 38);
assert.deepStrictEqual([h.spring, h.summer, h.autumn, h.winter], [8, 9, 10, 11]);
assert.strictEqual(h.fields, 1);
assert.strictEqual(h.sown, 1);
const rows = JSON.parse(
  execFileSync(process.execPath, ['tools/sim.js', '--report', 'calendar', '--json'], {
    cwd: require('path').join(__dirname, '..'),
    encoding: 'utf8',
    timeout: 10000,
  }),
);
assert(rows.length > 0 && rows.every((r) => r.owner && r.every));
// the estates report (VB-2222): the landed, the office's elite and a lender apart, and the rent's receivers
{
  const parts = (o) => ({ rent: 0, keep: 0, interest: 0, hours: 0, wages: 0, need: 100, ...o });
  const C = [
    { elite: true, landed: true, m: 1.5, ml: 1.5, parts: parts({ rent: 150 }) },
    { elite: true, landed: false, m: 1.4, ml: 0, parts: parts({ keep: 140 }) },
    { elite: true, landed: false, m: 1.3, ml: 0.5, parts: parts({ interest: 80, rent: 50 }) },
    { elite: false, landed: false, m: 0, ml: 0, parts: null },
  ];
  const world = {
    pawns: [0, 1, 2, 3, 4].map((id) => ({ id, alive: id < 4, age: 60 + id })),
    villages: [{ alderman: 1 }, { alderman: null }],
    farmsteads: C.map((_, i) => ({ name: 'F' + i })),
    households: C.map((_, i) => ({
      id: i,
      farmstead: i,
      holder: i,
      members: i === 3 ? [3, 4] : [i],
      dissolved: false,
    })),
  };
  const E = require('../tools/estates.js')(
    { 'sim/class': { CLASS: { eliteIn: 1.25, years: 3 }, classOf: (s, h) => ({ owned: 2, worked: 1, ...C[h.id] }) } },
    world,
  );
  assert.deepStrictEqual(E.landed, { households: 1, people: 1, per1000: 250 });
  assert.deepStrictEqual(E.eliteByOffice, { households: 1, people: 1, per1000: 250, farms: ['F1'] });
  assert.strictEqual(E.landedHolderAge, 60);
  assert.strictEqual(E.eliteOtherwise.households, 1);
  assert.deepStrictEqual(E.rent, { paid: 200, receivers: 2, largestPct: 75, fiveLargestPct: 100, toOfficePct: 0 });
  assert.deepStrictEqual(
    E.nearest.slice(0, 2).map((r) => r.household),
    [0, 2],
  );
}
console.log('reports: explicit hunger/season/quantile cases and CLI JSON wiring pass');

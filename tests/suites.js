// What is not a tier (VB-1933). A test's tier is the `// @suite` line in its own head (tests/lib/tiers.js, docs/testing.md): a new test
// adds nothing here. No test depends on the order the runner starts them in: a shared fixture is made before the tier starts
// (tests/run.js) and written whole by its stamp (tests/lib/fixtures.js), and the browser scripts run one at a time whatever the order.
// FIRST is only scheduling: the slowest of the night's run, started first so that none starts last and runs on alone; the long runs of
// whole islands, which load the late fixtures, lead. The rest of each tier starts by file name.
// The slowest of fast and integration lead too (21 Dec 2026): started first, and spread one a machine over CI's shards of verify
// (tests/run.js --shard deals the scripts out in turn), rather than four of them landing on one shard by their names.
const FIRST = [
  ['node', 'tests/start.js', '--people'],
  ['node', 'tests/methods.js', '--runs', '10000'],
  ['node', 'tests/line.js'],
  ['node', 'tests/firstheir.js'],
  ['node', 'tests/accounts.js'],
  ['node', 'tests/format.js'],
  ['node', 'tests/cartout.js'],
  ['node', 'tests/dependencies.js'],
  ['node', 'tests/ownfood.js'],
  ['node', 'tests/relief.js'],
  ['node', 'tests/review-tools.js'],
  ['node', 'tests/loadorder.js'],
  ['node', 'tests/saves.js'],
  ['node', 'tests/daylight.js'],
  ['node', 'tests/review-soil.js'],
  ['node', 'tests/guardians.js'],
];
module.exports = { FIRST };

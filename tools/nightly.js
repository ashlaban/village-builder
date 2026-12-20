// Prepare all late fixtures once, run extended correctness checks, then advisory measurements.
// The measurements are taken whether or not the checks pass, so a red night still has its numbers (Kim, 18 November); a failed check
// fails the run at its end. Failing to prepare the fixtures stops it, since the bench needs them; out-of-range measurements stay advisory.
// --no-bench: the bench is left out (the workflow runs it as a job of its own, beside this one; Kim, 4 Dec).
// --no-bands: the bands' full runs are left out (the workflow runs them as a job of their own too; Kim, 19 Dec 2026: shorten the night,
// they took some 50 minutes after the checks and were cut off by the 90-minute limit).
require('./help.js')(__filename);
const F = require('../tests/lib/fixtures.js');
const { run, stopAll } = require('../tests/lib/runner.js');
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, () => {
    process.exitCode = 1;
    stopAll();
  });
async function nightly() {
  // the checks read the small map's saves only; the medium ones are the bench's, so they are made only when the bench runs here
  // the checks read no save (the long game's are the soak's, a job of its own; Kim, 20 Dec 2026), so the saves are made only for the
  // bench when it runs here
  if (!process.argv.includes('--no-bench')) {
    const made = await run(['node', 'tools/fixtures.js', 'make-missing', ...Object.keys(F.FIXTURES)], {
      cwd: F.root,
      timeoutMs: 1800000,
    });
    console.log(made.output);
    if (!made.ok) throw new Error('fixture preparation failed');
  }
  const checks = await run(['node', 'tests/run.js', 'extended', '--verbose'], { cwd: F.root, timeoutMs: 3600000 });
  console.log(checks.output);
  const failed = !checks.ok && `extended checks failed: ${checks.error?.message || checks.signal || checks.code}`;
  if (failed) console.error(`nightly: ${failed}; the measurements are taken all the same`);
  if (!process.argv.includes('--no-bench')) await require('./bench.js').runBench();
  if (!process.argv.includes('--no-bands')) await require('./bands.js').main(['--if-new']);
  // The bands' weekly runs on the medium map (tests/lib/bands.js, WEEKLY; VB-633) are no longer part of the night (Kim, 29 Nov: a night
  // run takes 20 to 30 minutes at most; they took 31 and measured nothing). Run them by hand: node tools/bands.js --runs <names>.
  console.log('nightly: measurements in docs/bench; targets are advisory');
  if (failed) throw new Error(failed);
}
nightly().catch((e) => {
  console.error('nightly: ' + e.message);
  process.exitCode = 1;
});

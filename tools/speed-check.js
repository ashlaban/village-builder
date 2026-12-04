// Is the game slower than its base? A quick paired speed check for every pull request (Kim, 4 Dec: speed was unwatched, the night's
// bench timed out). The same short run is timed in a checkout of the base and in this one, alternately (base, work, base, ...), each run
// in a fresh process, as tools/bench-paired.js does with the late fixtures (one run of each says nothing: a machine's timings vary).
// A run: a populous small map at seed 7 is generated and seeded, 12 game days go untimed, the next 12 are timed: ms a game day.
// Reported, never a failure: `slower` when the work's median lies above every base run and 10% above the base's median, `faster` the
// other way round, else `noise`. Under GitHub Actions a line goes to the step summary, and `slower` is a warning on the pull request.
// usage: node tools/speed-check.js [--base REF] [--runs N]
//   --base REF   the commit to compare with (default: git merge-base HEAD origin/main)
//   --runs N     runs of each side (default 5); about 7 s a run
// Takes a minute or two: run nothing else meanwhile.
require('./help.js')(__filename);
const cp = require('child_process'),
  fs = require('fs'),
  os = require('os'),
  path = require('path');
const root = path.join(__dirname, '..');
const RUN = { seed: 7, cols: 180, rows: 130, scenario: 'populous', warmDays: 12, days: 12 };
// One timed run of the checkout at `dir`, in this process: {msPerDay, living}.
function measure(dir) {
  const VB = require(path.join(dir, 'src', 'load.js')),
    G = VB.gen,
    Sim = VB.sim;
  const it = G.generate(RUN.seed, { cols: RUN.cols, rows: RUN.rows });
  let r;
  while (!(r = it.next()).done);
  const st = Sim.seed(r.value, RUN.seed, RUN.scenario);
  Sim.advance(st, Sim.DAY * RUN.warmDays);
  const t = performance.now();
  Sim.advance(st, Sim.DAY * RUN.days);
  return { msPerDay: (performance.now() - t) / RUN.days, living: st.living.length };
}
const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b),
    m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
// The verdict on the two sides' ms a game day.
function verdict(base, work) {
  const bm = median(base),
    wm = median(work);
  if (wm > Math.max(...base) && wm > bm * 1.1) return 'slower';
  if (wm < Math.min(...base) && wm < bm * 0.9) return 'faster';
  return 'noise';
}
function main(argv) {
  const arg = (k, d) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : d);
  const git = (...a) =>
    cp.execFileSync('git', a, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const base = arg('--base', null) || git('merge-base', 'HEAD', 'origin/main'),
    runs = Math.max(1, Number(arg('--runs', 5)) | 0),
    commit = git('rev-parse', '--short', `${base}^{commit}`);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vb-speed-')),
    tree = path.join(tmp, 'base');
  git('worktree', 'add', '--detach', tree, commit);
  const sides = { base: [], work: [] };
  let living = null;
  try {
    if (fs.existsSync(path.join(root, 'node_modules')))
      fs.symlinkSync(path.join(root, 'node_modules'), path.join(tree, 'node_modules'), 'dir');
    for (let i = 0; i < runs; i++)
      for (const [side, dir] of [
        ['base', tree],
        ['work', root],
      ]) {
        const out = cp.execFileSync(process.execPath, [__filename, '--measure', dir], {
          encoding: 'utf8',
          env: { ...process.env, NODE_OPTIONS: '' }, // the game as it runs: no test tier's V8 flags
        });
        const m = JSON.parse(out.trim().split('\n').at(-1));
        sides[side].push(m.msPerDay);
        living = m.living;
      }
  } finally {
    git('worktree', 'remove', '--force', tree);
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  const f = (xs) => `${median(xs).toFixed(0)} ms (${Math.min(...xs).toFixed(0)} to ${Math.max(...xs).toFixed(0)})`,
    v = verdict(sides.base, sides.work),
    change = ((median(sides.work) / median(sides.base) - 1) * 100).toFixed(0);
  const line = `speed: ${v}: a game day takes ${f(sides.work)} against ${f(sides.base)} at ${commit} (${change >= 0 ? '+' : ''}${change}%; populous small, seed 7, ${living} living, ${runs} runs each)`;
  console.log(line);
  if (process.env.GITHUB_STEP_SUMMARY)
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## Speed\n\n${v === 'slower' ? '⚠️ ' : ''}${line}\n`);
  if (v === 'slower' && process.env.GITHUB_ACTIONS) console.log(`::warning title=Speed::${line}`);
}
if (require.main === module) {
  const argv = process.argv.slice(2);
  if (argv[0] === '--measure') console.log(JSON.stringify(measure(path.resolve(argv[1]))));
  else main(argv);
}
module.exports = { measure, verdict, median, RUN };

// @suite integration
// VB-376: tools/esm-codemod.js turns every module into imports and exports without changing the game. In a temporary worktree of HEAD
// it converts src/ in place, builds the page from the converted copy, and runs tools/same.js against HEAD: the world and the state at
// seeding and each year's end must be the same. Deleted with the script once the switch is merged (VB-378).
const { execFileSync } = require('child_process');
const fs = require('fs'),
  os = require('os'),
  path = require('path');
const root = path.join(__dirname, '..');
const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8' });
const tree = fs.mkdtempSync(path.join(os.tmpdir(), 'vb-esm-'));
let failed = 0;
try {
  git('worktree', 'add', '--detach', tree, 'HEAD');
  // the work as it is, uncommitted too, is what is checked
  const changed = git('diff', '--name-only', 'HEAD')
    .split('\n')
    .concat(git('ls-files', '--others', '--exclude-standard').split('\n'));
  for (const f of changed)
    if (f && fs.existsSync(path.join(root, f))) fs.copyFileSync(path.join(root, f), path.join(tree, f));
  fs.symlinkSync(path.join(root, 'node_modules'), path.join(tree, 'node_modules'));
  const run = (args) => execFileSync('node', args, { cwd: tree, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  console.log(run(['tools/esm-codemod.js', '--in-place']).trim().split('\n')[0]);
  const loaded = run([
    '-e',
    "const VB = require('./src/load.js'); const m = require('./src/manifest.json'); console.log(m.slice(1).every((f) => VB[f.slice(0, -3)]) && typeof VB.sim.advance)",
  ]).trim();
  if (loaded !== 'function') (failed++, console.error('ESM FAIL: the converted modules load as', loaded));
  run(['tests/build.js']);
  // the fast tier on the converted tree, formatted as the switch formats it (VB-378): the tools and tests that read the source or replace
  // a module's function work on both forms (VB-377, VB-379)
  execFileSync('npx', ['prettier', '--write', '--log-level', 'warn', 'src/**/*.js'], { cwd: tree, stdio: 'ignore' });
  const fast = execFileSync('node', ['tests/run.js', 'test'], {
    cwd: tree,
    encoding: 'utf8',
    env: { ...process.env, VB_TEST_JOBS: '2' },
  });
  console.log(fast.trim().split('\n').pop());
  if (!/ 0 failed/.test(fast))
    (failed++,
      console.error(
        'ESM FAIL: the fast tier on the converted tree\n' +
          fast
            .split('\n')
            .filter((l) => l.startsWith('FAIL'))
            .join('\n'),
      ));
  const same = run(['tools/same.js', '--base', 'HEAD']).trim();
  console.log(same);
  if (!same.startsWith('same')) (failed++, console.error('ESM FAIL: the converted game differs'));
} catch (e) {
  failed++;
  console.error('ESM FAIL:', (e.stderr || e.stdout || e.message).toString().trim().split('\n').slice(-8).join('\n'));
} finally {
  try {
    git('worktree', 'remove', '--force', tree);
  } catch {
    fs.rmSync(tree, { recursive: true, force: true });
  }
}
if (failed) process.exit(1);
console.log('esm-codemod ok: every module converted, the page built, the game the same');

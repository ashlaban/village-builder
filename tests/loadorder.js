// @suite integration
// VB-2123: the order the modules load in decides nothing. src/load.js imports them by path and they run in the order of their imports;
// here a second entry imports them in the reverse order of their paths, which runs them in another order (shown), and the registries
// (the job kinds and their asking order, the goals, the verbs, the rules' contributions, the counters, the goods) and a year of play
// come out the same. A registry that joins at a module's own load, or a table read in the order rows were declared, would differ.
const assert = require('assert'),
  fs = require('fs'),
  os = require('os'),
  path = require('path'),
  cp = require('child_process'),
  { pathToFileURL } = require('url');

if (process.argv[2] === '--child') {
  const VB = require(process.argv[3]),
    { sha, canon, kept } = require('./lib/canon.js');
  const K = VB['sim/kinds'],
    R = VB['sim/registry'];
  const it = VB.gen.generate(7, { cols: 120, rows: 85 });
  let r;
  while (!(r = it.next()).done);
  const st = VB.sim.seed(r.value, 7, 'founders');
  VB.sim.advance(st, VB.sim.YEAR);
  const tables = {
    kinds: Object.keys(K.KINDS),
    ask: Object.fromEntries(
      Object.entries(K.ASK)
        .filter(([, v]) => Array.isArray(v))
        .map(([k, v]) => [k, v.map((e) => e[0])]),
    ),
    goals: Object.keys(K.GOALS),
    verbs: Object.keys(VB['sim/commands'].VERBS),
    rules: R.list().map((x) => [x.rule, x.contributions.map((c) => c.key)]),
    counters: Object.keys(VB.COUNTERS),
    goods: [...VB['sim/goods'].GOODS.keys()],
    migrations: VB.MIGRATIONS.map((m) => m.at),
  };
  console.log(JSON.stringify({ tables, play: sha(canon(kept(st))) }));
  process.exit(0);
}

const M = require('../tools/lib/modules.js');
const forward = M.loadOrder(),
  reverse = M.loadOrder(M.files().reverse());
assert.notDeepStrictEqual(forward, reverse, 'the reversed entry runs the modules in another order');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vb-loadorder-')),
  entry = path.join(dir, 'load.mjs');
fs.writeFileSync(entry, M.loadFile(M.files().reverse(), pathToFileURL(M.SRC).href + '/'));
const run = (file) =>
  JSON.parse(
    cp.execFileSync(process.execPath, [__filename, '--child', file], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'inherit'],
    }),
  );
try {
  const [a, b] = [run(path.join(M.SRC, 'load.js')), run(entry)];
  for (const k of Object.keys(a.tables))
    assert.deepStrictEqual(b.tables[k], a.tables[k], `${k}: in the same order, whatever the load order`);
  assert.strictEqual(b.play, a.play, 'a year of play (founders, seed 7, tiny) is the same, whatever the load order');
  console.log(
    `loadorder ok: modules run in another order (${forward.findIndex((f, i) => f !== reverse[i])} first differs); ` +
      `${Object.keys(a.tables).length} registries and a year of play the same`,
  );
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}

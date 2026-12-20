// @suite fast
// VB-176: enforce module order, including deferred lookups. VB-228: the verbs are registered by their modules, so the dispatcher has no
// door upward and the modules form no cycle; `issue` may still be looked up from any module.
const assert = require('assert'),
  { parse } = require('acorn');
const { build } = require('../tools/writes.js'),
  { dependencies, violations } = require('../tools/dependencies.js');
const fs = require('fs'),
  path = require('path');
const { loadLayers, missingLayers, upward } = require('../tools/dependencies.js');
const r = build();
assert.deepStrictEqual(violations(r.deps), []);
assert(!r.deps.find((d) => d.mod === 'sim/expansion').lookups.some((l) => l.key === 'sim/farmclaims'));
assert.deepStrictEqual(r.loops, [], 'the modules form no cycle');
assert.deepStrictEqual(
  r.deps.find((d) => d.mod === 'sim/commands').imports,
  ['sim/registry'],
  'sim/commands imports no domain',
);
assert.deepStrictEqual(r.deps.find((d) => d.mod === 'sim/commands').lookups, [], 'and looks none up');
// VB-172/174/175: the writes map's owners, and no direct founding lookup (in tests/tools.js until VB-856, on this same build)
const fieldW = (k) => (r.fields.find((f) => f.field === k) || { writers: [] }).writers;
assert.strictEqual(fieldW('st.owner').join(), 'sim/ownership', 'writes map: st.owner has one writer');
for (const k of ['household.members', 'pawn.household', 'pawn.servant'])
  assert.strictEqual(fieldW(k).join(), 'sim/records', `writes map: ${k}`);
assert(fieldW('household.grain').includes('sim/stores'), 'writes map: household grain owner not found');
for (const [from, target] of [
  ['sim/farmclaims', 'sim/heirs'],
  ['sim/cottageplan', 'sim/cottage'],
  ['sim/moving', 'sim/cottage'],
]) {
  const dep = r.deps.find((d) => d.mod === from);
  assert(dep && !dep.lookups.some((l) => l.key === target), `writes map: direct founding lookup ${from} → ${target}`);
  assert(dep && dep.imports.includes('sim/commands'), `writes map: ${from} founds through a command`);
}

function errors(src, mod = 'early') {
  const edges = dependencies(
    /^\s*import\b/m.test(src)
      ? parse(src, { ecmaVersion: 'latest', sourceType: 'module' })
      : parse(src, { ecmaVersion: 'latest' }),
    src,
    mod,
  );
  return violations([
    {
      mod,
      imports: edges.filter((d) => d.atLoad).map((d) => d.key),
      importSites: edges.filter((d) => d.atLoad),
      lookups: edges.filter((d) => !d.atLoad).map((d) => ({ ...d, later: d.key !== 'earlier' })),
    },
    { mod: 'late', imports: [], lookups: [] },
  ]);
}
const wrap = (s) => `VB.early = (() => {\n${s}\n})();`;
for (const code of [
  "function bad() { return VB['late']; }",
  'const bad = () => VB.late;',
  "const bad = () => VB['late'].issue;",
  "const bad = () => VB['sim/commands'].other();",
  'const bad = (key) => VB[key];',
  "const issue = () => VB['sim/commands'].issue(); const bad = () => VB['sim/commands'].other();",
]) {
  const e = errors(wrap(code));
  assert(e.length === 1 && e[0].includes('src/early.js:2'), `missing file/line diagnostic for ${code}`);
}
assert(errors(wrap("const bad = VB['late'];")).length === 1, 'reject later imports too');
// the same as ES modules (VB-379): a module imports only modules before it; a namespace's name inside a function is a lookup there
const esm = (s) => errors(s, 'early');
assert(esm("import { x } from './late.js';\nconst y = x;").length === 1, 'reject an import of a later module');
assert(
  esm("import * as L from './late.js';\nconst f = () => L.act();").length === 1,
  'reject a lookup of a later module',
);
assert.deepStrictEqual(
  esm("import * as C from './sim/commands.js';\nconst f = (st, cmd) => C.issue(st, cmd);"),
  [],
  'issue through a namespace is the door',
);
assert.deepStrictEqual(esm("import { x } from './earlier.js';\nconst y = x;"), []);
assert.deepStrictEqual(
  esm("import * as VB from './vb.js';\nVB.counter('n', 'a count');"),
  [],
  'the counters are no edge',
);
assert(errors(wrap('const bad = VB[key];')).length === 1, 'reject dynamic imports too');
assert.deepStrictEqual(errors(wrap("const ok = () => VB['earlier'];")), []);
assert.deepStrictEqual(errors(wrap("const issue = (st, cmd) => VB['sim/commands'].issue(st, cmd);")), []);
assert.deepStrictEqual(errors(wrap("const issue = (st, cmd) => VB['sim/commands']['issue'](st, cmd);")), []);
assert.deepStrictEqual(errors(wrap("// VB.late\nconst text = 'VB.late';")), []);
assert(
  errors(wrap("const later = (key) => VB[key]; const run = () => later('late').act();"), 'sim/commands').length === 1,
  'the dispatcher has no exemption (VB-228)',
);

// VB-2123: src/load.js, the one entry, is written from the files of src/ (`node tools/modules.js --load`) and imports every module; the
// modules run in the order of their imports alone (tools/lib/modules.js loadOrder), which holds only while the imports form no cycle.
{
  const M = require('../tools/lib/modules.js');
  assert.strictEqual(
    fs.readFileSync(path.join(M.SRC, 'load.js'), 'utf8'),
    M.loadFile(),
    'src/load.js is not what the files of src/ give: run `node tools/modules.js --load`',
  );
  assert.deepStrictEqual(M.cycles(), [], 'the imports of src/ form a cycle');
  // a subscriber to an event, a contribution to an obligation's kind, names its module: they run in the order of those names
  for (const f of M.files()) {
    const text = require('../tools/lib/source.js').readSource(path.join(M.SRC, f));
    for (const m of text.matchAll(/\b(?:on|onPaid|onLapsed)\(\s*(?:'[^']*'|\w+),\s*'([^']*)'/g))
      assert.strictEqual(m[1], M.key(f), `${f}: a subscriber names its own module, '${M.key(f)}', not '${m[1]}'`);
  }
}
// VB-230: every module has a layer; upward calls (by pair of modules) are held to a baseline that only falls.
const L = loadLayers(),
  BASE = path.join(__dirname, 'layers-baseline.json');
assert.deepStrictEqual(
  missingLayers(
    r.deps.map((d) => d.mod),
    L,
  ),
  [],
);
// VB-1941: the layer is read from the `@sys` line, `src/layers.json` keeps only the names and the roots, and the module map is built from
// the same lines (tools/modules.js), every module of src/ in it with a layer or as a root
assert.deepStrictEqual(
  Object.keys(JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'src', 'layers.json'), 'utf8'))),
  ['layers', 'roots'],
);
assert.strictEqual(L.of['sim/jobs'], L.names.indexOf('agency'), 'sim/jobs is of the agency layer, by its @sys line');
{
  const { map } = require('../tools/modules.js'),
    m = map();
  assert.deepStrictEqual(
    m.rows.filter((x) => !x.layer || !x.purpose).map((x) => x.key),
    [],
    'every module is in the map with its layer and purpose',
  );
  assert.strictEqual(m.rows.length, require('../tools/lib/modules.js').loadOrder().length);
}
const found = {};
for (const u of upward(r.deps, L)) found[`${u.from} -> ${u.to}`] = (found[`${u.from} -> ${u.to}`] || 0) + 1;
const total = Object.values(found).reduce((a, b) => a + b, 0);
const base = fs.existsSync(BASE) ? JSON.parse(fs.readFileSync(BASE, 'utf8')) : { total: Infinity, pairs: {} };
if (process.argv.includes('--update')) {
  assert(total <= base.total, `--update only lowers the baseline (${total} > ${base.total})`);
  if (fs.existsSync(BASE)) for (const k in found) assert((base.pairs[k] || 0) >= found[k], `new upward call ${k}`);
  fs.writeFileSync(BASE, JSON.stringify({ total, pairs: found }, null, 2) + '\n');
} else {
  const bad = Object.keys(found).filter((k) => found[k] > (base.pairs[k] || 0));
  assert.deepStrictEqual(
    bad,
    [],
    `new upward calls against the layers (baseline ${base.total}, found ${total}); see node tools/dependencies.js`,
  );
  if (total < base.total)
    console.log(`dependencies: ${total} upward calls, baseline ${base.total}: run --update to lower it`);
}
// VB-1503: the wall. A generator or simulation module that names a draw/ module, at load or in a function, is refused as a call upward
// against the layers (VB-2123: the load order follows the imports, so it no longer refuses it a second time); the layers place it so.
const draws = L.names[L.of['draw/bake']];
assert.strictEqual(draws, 'presentation', 'the draw/ modules are the presentation layer');
for (const m of Object.keys(L.of))
  if (m.startsWith('draw/')) assert.strictEqual(L.of[m], L.of['draw/bake'], `${m} is in the presentation layer`);
const mods = r.deps.map((d) => d.mod);
for (const [mod, code] of [
  ['gen/cover', "const bad = VB['draw/bake'];"],
  ['sim/fish', "const bad = () => VB['draw/paths'].thin;"],
]) {
  const src = `VB['${mod}'] = (() => {\n${code}\n})();`,
    edges = dependencies(parse(src, { ecmaVersion: 'latest' }), src, mod);
  const dep = {
    mod,
    imports: edges.filter((d) => d.atLoad).map((d) => d.key),
    importSites: edges.filter((d) => d.atLoad),
    lookups: edges.filter((d) => !d.atLoad).map((d) => ({ ...d, later: mods.indexOf(d.key) > mods.indexOf(mod) })),
  };
  assert.strictEqual(upward([dep], L).length, 1, `${mod} naming a draw/ module is an upward call`);
}
// VB-1686 (design.md, Principles for decisions: the future is someone's estimate): no decision reads an unrealised draw. A field tagged
// `@drawn` (the year's frost and thaw, the winter drawn ahead, the climate's dates) is read raw only by its owner and the natural processes
// that realise it (DRAWN); a decider reads an expectation (sim/weather frostExpected) or what it has seen (frostSeen).
{
  const { drawnTags, drawnReads } = require('../tools/dependencies.js'),
    { readSource } = require('../tools/lib/source.js');
  const DRAWN = new Set(['sim/clock', 'sim/scenarios', 'sim/fields', 'sim/meadows', 'sim/lying']);
  const SRC = path.join(__dirname, '..', 'src'),
    parseOf = (src) =>
      /^\s*(import|export)\b/m.test(src)
        ? parse(src, { ecmaVersion: 'latest', sourceType: 'module' })
        : parse(src, { ecmaVersion: 'latest', allowReturnOutsideFunction: true, allowAwaitOutsideFunction: true });
  const files = require('../tools/lib/modules.js')
    .loadOrder()
    .map((f) => ({ mod: f.replace(/\.[jt]s$/, ''), src: readSource(path.join(SRC, f)) }))
    .concat(
      JSON.parse(fs.readFileSync(path.join(SRC, 'page.json'), 'utf8')).map((f) => ({
        mod: f.replace(/\.[jt]s$/, ''),
        src: readSource(path.join(SRC, f)),
      })),
    );
  const tags = drawnTags(files),
    fields = tags.map((t) => t.field).join();
  for (const f of ['st.weather', 'st.climate']) assert(fields.includes(f), `${f} is tagged @drawn`);
  assert(
    tags.some((t) => t.names.includes('frostDay')),
    "the year's frost is tagged @drawn, read raw by frostDay",
  );
  const reads = (mod, src) => drawnReads(parseOf(src), src, mod, tags).filter((r) => !DRAWN.has(mod));
  const bad = files.flatMap((f) => reads(f.mod, f.src)).map((r) => r.text);
  assert.deepStrictEqual(
    bad,
    [],
    'a decider reads an unrealised draw: read frostExpected or frostSeen (sim/weather), tileState (sim/climate)',
  );
  // planted reads from an agency module fail; the expectation and the natural processes pass
  for (const code of [
    "const { frostDay } = VB['sim/weather']; const f = (st) => frostDay(st);",
    "const W = VB['sim/weather']; const f = (st) => W.thawDay(st);",
    "const f = (st) => VB['sim/weather'].winterAhead(st);",
    'const f = (st) => st.climate.warmth;',
    'const f = ({ climate }) => climate;',
    'const f = (st) => st.weather[st.weather.length - 1].frost;',
    'const f = (st) => st.weather.at(-1).thaw;',
    'const f = (st) => st.weather.at(-1).seasons[3][0];',
    "const { cropFactor } = VB['sim/weather'];",
    "const f = (st) => VB['sim/weather'].reading(st, [[3, 'w', 1]]);",
  ])
    assert(
      reads('sim/agenda', `VB['sim/agenda'] = (() => {\n${code}\n})();`).length >= 1,
      `planted read caught: ${code}`,
    );
  // the same as ES modules (VB-379)
  for (const code of [
    "import { frostDay } from './weather.js'; const f = (st) => frostDay(st);",
    "import * as W from './weather.js'; const f = (st) => W.thawDay(st);",
  ])
    assert(reads('sim/agenda', code).length >= 1, `planted read caught: ${code}`);
  assert.deepStrictEqual(
    reads('sim/agenda', "import { frostExpected } from './weather.js'; const f = (st) => frostExpected(st);"),
    [],
    'the expectation is free to read',
  );
  const ok =
    "const { frostExpected, frostSeen } = VB['sim/weather']; const f = (st) => frostExpected(st) + frostSeen(st);";
  assert.deepStrictEqual(
    reads('sim/agenda', `VB['sim/agenda'] = (() => {\n${ok}\n})();`),
    [],
    'the expectation is free to read',
  );
  assert.deepStrictEqual(
    reads('sim/agenda', 'const f = (st) => st.climate.day; // drawn-allow: the day fallen now'),
    [],
    'a line allowed',
  );
  assert.deepStrictEqual(
    reads('sim/fields', "const { frostDay } = VB['sim/weather'];"),
    [],
    'a natural process reads the draw',
  );
  console.log(
    `dependencies: ${tags.length} drawn fields read raw only by their owners and ${DRAWN.size} natural processes`,
  );
}
console.log(`dependencies: layers ${total} upward calls (baseline ${Math.min(base.total, total)});`);
console.log('dependencies: module order enforced; no cycle');

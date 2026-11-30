// @suite fast
// @suite fast --project tsconfig.strict.json --baseline tests/tsc-strict-baseline.json
// The type check (VB-382): `tsc --noEmit` over src/ (tsconfig.json, not strict), as a ratchet. Today's code has type errors
// even without strict (mostly objects built empty and filled later, and optional parameters a .ts file must mark), so each file's
// count is held in tests/tsc-baseline.json and may only fall; a file not in it starts at zero. `--update` lowers the baseline to
// today's counts. `--reset` rewrites it from scratch, for a change of the rule itself (a TypeScript upgrade, a tsconfig option):
// the PR says why. The second line above runs it with `strict` (VB-384; Kim, 30 Nov: strict goes by this ratchet).
const fs = require('fs'),
  path = require('path'),
  { spawnSync } = require('child_process');
const root = path.join(__dirname, '..');
const arg = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i < 0 ? fallback : process.argv[i + 1];
};
const project = arg('--project', 'tsconfig.json'),
  again = process.argv
    .slice(2)
    .filter((a) => !['--update', '--reset'].includes(a))
    .join(' '),
  BASE = path.join(root, arg('--baseline', 'tests/tsc-baseline.json'));
const tsc = path.join(root, 'node_modules', 'typescript', 'bin', 'tsc');
const t0 = Date.now();
const r = spawnSync(process.execPath, [tsc, '--noEmit', '--pretty', 'false', '-p', project], {
  cwd: root,
  encoding: 'utf8',
  maxBuffer: 64 << 20,
});
if (r.error) throw r.error;
const out = r.stdout + r.stderr,
  ERR = /^(.+?)\(\d+,\d+\): error (TS\d+):/;
const counts = {},
  codes = {},
  lines = {};
for (const line of out.split('\n')) {
  const m = ERR.exec(line);
  if (!m) continue;
  counts[m[1]] = (counts[m[1]] || 0) + 1;
  codes[m[2]] = (codes[m[2]] || 0) + 1;
  (lines[m[1]] ||= []).push(line);
}
const total = Object.values(counts).reduce((a, b) => a + b, 0);
// a syntax error (TS1xxx) stops the check early, so the counts would fall: it fails outright
const syntax = out.split('\n').filter((l) => / error TS1\d{3}:/.test(l));
if (syntax.length) {
  console.log(syntax.join('\n') + '\ntypes: FAIL (a syntax error; the check did not run to the end)');
  process.exit(1);
}
if (r.status !== 0 && !total) {
  // tsc failed for another reason (a bad tsconfig, a crash): show it
  console.log(out.trim());
  process.exit(1);
}
const sorted = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)));
const base = fs.existsSync(BASE) ? JSON.parse(fs.readFileSync(BASE, 'utf8')) : null;
if (process.argv.includes('--reset') || (process.argv.includes('--update') && base)) {
  const next = {};
  for (const [f, n] of Object.entries(counts)) {
    const kept = base && !process.argv.includes('--reset') ? Math.min(base[f] || 0, n) : n;
    if (kept) next[f] = kept;
  }
  fs.writeFileSync(BASE, JSON.stringify(sorted(next), null, 1) + '\n');
  console.log(`${path.relative(root, BASE)} written: ${Object.values(next).reduce((a, b) => a + b, 0)} errors`);
  process.exit(0);
}
if (!base) throw new Error(`${path.relative(root, BASE)} is missing: run node tests/types.js --reset`);
const errors = [],
  notes = [];
for (const f of Object.keys({ ...base, ...counts }).sort()) {
  const n = counts[f] || 0,
    was = base[f] || 0;
  if (n > was) {
    errors.push(`${f}: ${n} type errors, over its baseline of ${was}`);
    // name the lines; with a baseline above zero, which are new is the reader's call (they are all listed)
    for (const l of lines[f]) errors.push('  ' + l);
  } else if (n < was)
    notes.push(
      `${f}: improved (type errors ${was} -> ${n}); run node tests/types.js${again ? ' ' + again : ''} --update`,
    );
}
notes.forEach((n) => console.log(n));
const byCode = Object.entries(codes)
  .sort((a, b) => b[1] - a[1])
  .slice(0, 5)
  .map(([c, n]) => `${c} ${n}`)
  .join(', ');
if (errors.length) {
  errors.forEach((e) => console.log(e));
  console.log(`types: FAIL (${project}; fix the new errors; a wrong type is fixed, not cast away)`);
  process.exit(1);
}
console.log(
  `types: ${total} errors in ${Object.keys(counts).length} files, none over the baseline (${project}; ${byCode}; ${((Date.now() - t0) / 1000).toFixed(1)} s)`,
);

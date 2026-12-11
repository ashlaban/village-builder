// @suite fast
// A module reads its own state, the shared vocabulary, and little else (Kim, 10 Dec 2026). The writes map (tools/writes.js) names each
// field's writers and readers. Of the fields a module reads and does not write, some are the vocabulary every system speaks (a pawn's
// household, a household's members: read by WIDE modules or more); the rest are another module's narrow state, and each such read is
// one more thing to know before that module can be changed or its reader understood. This ratchet counts, a module, the narrow fields
// of others it reads; tests/reads-baseline.json holds today's counts, which may only fall (`node tests/reads.js --update` lowers them),
// and a module not in it starts at 0.
//
// A new read of another module's narrow field is made one of two ways:
//   - through its owner: the owner exports a question (`hasSeed(st, hh, crop)`) and the reader asks it; or
//   - by permission, for a hot loop only: a line in the reader, beside the loop, `// @reads household.grain, pawn.health: why it must
//     read the field itself` (a field as the writes map names it, `node tools/writes.js --field NAME`). A permitted field is not
//     counted; `node tests/reads.js --permits` lists every permission with its reason.
const fs = require('fs'),
  path = require('path');
const { build } = require('../tools/writes.js');
const WIDE = 10; // a field read by this many modules is shared vocabulary
const BASE = path.join(__dirname, 'reads-baseline.json');
const base = JSON.parse(fs.readFileSync(BASE, 'utf8'));
const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'src', 'manifest.json'), 'utf8'));
const fileOf = Object.fromEntries(manifest.map((f) => [f.replace(/\.(ts|js)$/, ''), f]));
const { fields } = build();
const known = new Set(fields.map((f) => f.field));
// the permissions: `// @reads a.b, c.d: reason`, in the reader
const permits = {},
  bad = [];
for (const [mod, f] of Object.entries(fileOf)) {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8');
  for (const m of src.matchAll(/^\s*\/\/ @reads ([^:\n]+):\s*(.*)$/gm)) {
    const why = m[2].trim();
    for (const name of m[1].split(',').map((s) => s.trim())) {
      if (!known.has(name)) bad.push(`src/${f}: @reads ${name}: the writes map has no such field`);
      else if (why.length < 10) bad.push(`src/${f}: @reads ${name}: say why the loop must read the field itself`);
      else (permits[mod] || (permits[mod] = {}))[name] = why;
    }
  }
}
// the read side of an owner: `// @asks a.b, c.d: reason`, in a module that only answers questions about fields another module writes
// (the writer loads after its readers, so cannot answer them itself); it counts as an owner of those fields
const asks = {};
for (const [mod, f] of Object.entries(fileOf)) {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8');
  for (const m of src.matchAll(/^\s*\/\/ @asks ([^:\n]+):\s*(.*)$/gm))
    for (const name of m[1].split(',').map((s) => s.trim())) {
      if (!known.has(name)) bad.push(`src/${f}: @asks ${name}: the writes map has no such field`);
      else if (m[2].trim().length < 10) bad.push(`src/${f}: @asks ${name}: say why the writer cannot answer itself`);
      else (asks[name] || (asks[name] = [])).push(mod);
    }
}
const narrow = {}; // module -> the narrow fields of others it reads
for (const f of fields) {
  const own = new Set([...(f.writers || []), ...(f.owner ? [f.owner] : [])]);
  if (!own.size) continue; // no writer found (made in a record's literal): nobody's to guard yet
  for (const mod of asks[f.field] || []) own.add(mod);
  const readers = f.readers.filter((r) => r !== 'page');
  if (readers.length >= WIDE) continue;
  for (const r of readers)
    if (!own.has(r) && !(permits[r] && permits[r][f.field])) (narrow[r] || (narrow[r] = [])).push(f.field);
}
if (process.argv.includes('--permits')) {
  for (const [mod, p] of Object.entries(permits))
    for (const [name, why] of Object.entries(p)) console.log(`${mod}  ${name}: ${why}`);
  process.exit(0);
}
if (process.argv.includes('--update')) {
  const next = {};
  for (const [mod, list] of Object.entries(narrow)) if (base[mod]) next[mod] = Math.min(list.length, base[mod]);
  fs.writeFileSync(BASE, JSON.stringify(next, null, 2) + '\n');
  console.log(`reads: baseline lowered to ${Object.values(next).reduce((a, b) => a + b, 0)} reads`);
  process.exit(0);
}
const over = Object.entries(narrow).filter(([mod, list]) => list.length > (base[mod] || 0));
for (const [mod, list] of over)
  bad.push(
    `${mod} reads ${list.length} narrow fields of other modules (baseline ${base[mod] || 0}): ${list.sort().join(', ')}. ` +
      `Ask the field's owner instead (a question it exports), or, in a hot loop, permit it beside the loop: // @reads FIELD: why`,
  );
const fell = Object.keys(base).filter((mod) => (narrow[mod] || []).length < base[mod]);
if (fell.length) console.log(`reads: improved in ${fell.length} modules; run node tests/reads.js --update`);
if (bad.length) {
  console.log('READS FAIL:\n  ' + bad.join('\n  '));
  process.exit(1);
}
const total = Object.values(narrow).reduce((a, l) => a + l.length, 0);
console.log(
  `reads ok: ${total} reads of other modules' narrow fields in ${Object.keys(narrow).length} modules (baseline, may only fall); ` +
    `${Object.values(permits).reduce((a, p) => a + Object.keys(p).length, 0)} permitted`,
);

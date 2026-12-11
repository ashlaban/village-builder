// @suite fast
// Tests read the tables, never copy them (Kim, 10 Dec 2026; docs/testing.md, The rule for a new check). A check that a table's row holds
// a number (`ECON.uncooked === 0.75`, `P.yield === 120`) says the table twice: it catches no fault, and every tuning of the row must
// edit it. This ratchet counts, a test file, the lines that compare a table's entry (a name in capitals, then a path) with a number;
// tests/table-rows-baseline.json holds today's counts, which may only fall (`node tests/table-rows.js --update` lowers them). A new
// test asserts what the rule does with the row's value, read from the table, not the value.
const fs = require('fs'),
  path = require('path');
const ROW = /\b[A-Z][A-Z_]{2,}(?:\.\w+|\[[^\]]+\])+ ===? -?\d[\d.]*\b/;
const BASE = path.join(__dirname, 'table-rows-baseline.json');
const base = JSON.parse(fs.readFileSync(BASE, 'utf8'));
const now = {};
for (const f of fs.readdirSync(__dirname).sort()) {
  if (!f.endsWith('.js') || f === 'table-rows.js') continue;
  const n = fs
    .readFileSync(path.join(__dirname, f), 'utf8')
    .split('\n')
    .filter((l) => ROW.test(l) && !/^\s*\/\//.test(l)).length;
  if (n) now[f] = n;
}
if (process.argv.includes('--update')) {
  const next = {};
  for (const [f, n] of Object.entries(now)) if (base[f]) next[f] = Math.min(n, base[f]);
  fs.writeFileSync(BASE, JSON.stringify(next, null, 2) + '\n');
  console.log(`table-rows: baseline lowered to ${Object.values(next).reduce((a, b) => a + b, 0)} lines`);
  process.exit(0);
}
const over = Object.entries(now).filter(([f, n]) => n > (base[f] || 0));
for (const [f, n] of over)
  console.log(
    `tests/${f}: ${n} lines assert a table's row against a number (baseline ${base[f] || 0}): read the value from the table instead`,
  );
const fell = Object.keys(base).filter((f) => (now[f] || 0) < base[f]);
if (fell.length) console.log(`table-rows: improved in ${fell.join(', ')}; run node tests/table-rows.js --update`);
if (over.length) process.exit(1);
console.log(
  `table-rows ok: ${Object.values(now).reduce((a, b) => a + b, 0)} lines in ${Object.keys(now).length} tests still assert a table's row (baseline, may only fall)`,
);

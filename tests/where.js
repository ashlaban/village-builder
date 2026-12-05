// @suite integration
// tools/where.js (Kim, 4 Dec): a game day read by the game's own tables leaves little to the clock's own loops, and each kind of part
// (calendar rows, step parts, event listeners, verbs) is found.
const assert = require('assert'),
  cp = require('child_process'),
  path = require('path');
const out = cp.execFileSync(
  process.execPath,
  [path.join(__dirname, '..', 'tools', 'where.js'), '--map', 'tiny', '--warm', '2', '--days', '2', '--json'],
  { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
);
const r = JSON.parse(out.trim().split('\n').at(-1));
const groups = new Set(r.rows.map((x) => x.group));
for (const g of ['calendar', 'step', 'event', 'verb', 'clock']) assert(groups.has(g), `no ${g} line`);
const rest = r.rows.find((x) => x.group === 'clock');
assert(rest.share < 10, `the clock's own loops hold ${rest.share}% of the day: a part is not timed`);
const sum = r.rows.reduce((s, x) => s + x.share, 0);
// each share is rounded to a tenth, so the sum is off by at most half a tenth a line (VB-2088: off by 1.1 once, over many lines)
assert(Math.abs(sum - 100) <= 0.05 * r.rows.length + 1e-9, `the shares sum to ${sum} over ${r.rows.length} lines`);
console.log(`where ok: ${r.rows.length} lines, the rest ${rest.share}%`);

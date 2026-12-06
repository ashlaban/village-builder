// The needs each kind of work serves, read from the goods it gives (sim/ends; Kim, 5-6 Dec: the work-kinds review): one line a kind, its
// main need, every need downstream and the rule that gave them; then the kinds that reach no need yet (the means: buildings, boats, carts,
// new ground), and any kind whose main need differs from the hand list the day reads today (sim/needs KIND_NEED).
// usage: node tools/ends.js [--json]
require('./help.js')(__filename);
const VB = require('../src/load.js'),
  E = VB['sim/ends'];
const all = E.allEnds();
if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ kinds: all, disagree: E.disagree() }, null, 1));
  process.exit(0);
}
const rows = Object.entries(all).filter(([, e]) => e.main);
console.log(`${'kind'.padEnd(14)} ${'main'.padEnd(9)} ${'all needs'.padEnd(34)} by`);
for (const [k, e] of rows) console.log(`${k.padEnd(14)} ${e.main.padEnd(9)} ${e.needs.join(', ').padEnd(34)} ${e.by}`);
const none = Object.keys(all).filter((k) => !all[k].main);
console.log(`\n${rows.length} kinds reach a need; ${none.length} reach none yet (means): ${none.join(' ')}`);
const d = E.disagree();
console.log(
  d.length ? `\ndiffer from the day's hand list: ${d.join('; ')}` : "\nall kinds on the day's hand list agree",
);

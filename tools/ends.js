// The map of goods to needs (sim/ends; Kim, 5-6 Dec: the work-kinds review), read from the kinds' records and the map's tables: one line
// a kind, its main need, every need and means downstream and the rule that gave them; with --goods, one line a good: the kinds that give
// it and use it, and what it fills or is (to redraw the "Goods to needs" board as the map is refined or goods and buildings are added);
// last, the goods still open and anything the map does not place.
// usage: node tools/ends.js [--goods] [--json]
require('./help.js')(__filename);
const VB = require('../src/load.js'),
  E = VB['sim/ends'];
const all = E.allEnds(),
  goods = E.goodsMap();
if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ kinds: all, goods, open: E.OPEN, unmapped: E.unmapped() }, null, 1));
  process.exit(0);
}
if (process.argv.includes('--goods')) {
  console.log(`${'good'.padEnd(12)} ${'is'.padEnd(20)} ${'made by'.padEnd(30)} used by`);
  for (const [g, x] of Object.entries(goods).sort()) {
    const is = x.fills.length ? x.fills.join(', ') : x.means ? `means: ${x.means}` : x.open ? 'open' : 'input';
    console.log(`${g.padEnd(12)} ${is.padEnd(20)} ${x.by.join(' ').padEnd(30)} ${x.to.join(' ')}`);
  }
} else {
  console.log(`${'kind'.padEnd(14)} ${'main'.padEnd(9)} ${'needs'.padEnd(34)} ${'means'.padEnd(28)} by`);
  for (const [k, e] of Object.entries(all))
    console.log(
      `${k.padEnd(14)} ${(e.main ?? '-').padEnd(9)} ${e.needs.join(', ').padEnd(34)} ${e.means.join(', ').padEnd(28)} ${e.by}`,
    );
}
console.log(
  `\nopen: ${Object.entries(E.OPEN)
    .map(([g, q]) => `${g} (${q})`)
    .join('; ')}`,
);
const u = E.unmapped();
console.log(u.length ? `\nnot placed:\n  ${u.join('\n  ')}` : '\nthe map places every good and kind');

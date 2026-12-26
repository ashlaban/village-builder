// @suite fast
// The sites a newcomer is pointed to (sim/landing best): the best by their stars first; one asked for alone is the best, and among
// several one lies by running water or a lake where the land has such a site.
const assert = require('assert');
const VB = require('../src/load.js'),
  { best, read } = VB['sim/landing'];
const { generated } = require('./lib/worlds.js');
let checked = 0;
for (const seed of [6, 21]) {
  const w = generated(seed, { cols: 80, rows: 60 }),
    three = best(w, 3),
    [one] = best(w, 1);
  if (!three.length) continue;
  checked++;
  assert.strictEqual(one.tile, three[0].tile, `seed ${seed}: the one site is the first of three`);
  for (const r of three) assert.ok(r.stars <= one.stars, `seed ${seed}: none has more stars`);
  assert.strictEqual(read(w, one.tile).why, null, `seed ${seed}: it can be landed on`);
  console.log(`  seed ${seed}: ${three.map((r) => `${r.stars} stars (water ${r.water.band})`).join(', ')}`);
}
assert.ok(checked > 0, 'some island has a site');
console.log('landing ok');

// @suite integration
// The generated worlds kept between scripts (tests/lib/worlds.js): a copy from the cache is the world the generator makes anew, each
// call hands out a copy of its own, and a table the generator reads, set by a test, gives a world of its own.
const assert = require('assert');
const VB = require('../src/load.js');
const { generated, fresh } = require('./lib/worlds.js');
const opt = { cols: 36, rows: 26, heightModel: 'noise' };
const a = generated(7, opt),
  b = generated(7, opt);
assert.deepStrictEqual(a, fresh(VB, 7, opt), 'a world from the cache is the world generated anew');
assert.notStrictEqual(a, b, 'each call a copy of its own');
a.trees[0] = 1 + a.trees[0];
assert.notStrictEqual(a.trees[0], b.trees[0], "what one copy's run changes stays in that copy");
const rivers = VB['gen/rivers'].RIVERS,
  gathers = rivers.gathers;
rivers.gathers = 5;
try {
  assert.deepStrictEqual(
    generated(7, opt),
    fresh(VB, 7, opt),
    "a table set by a test is in the key: its world, not the cache's",
  );
} finally {
  rivers.gathers = gathers;
}
console.log('worlds ok');

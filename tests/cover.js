// @suite fast
// A tile's cover set by hand (gen/cover set, the editor's brush): a meadow's stones go by the hills within two steps of it, and are the
// same whatever the order of painting.
const assert = require('assert');
const VB = require('../src/load.js'),
  Cover = VB['gen/cover'],
  { B } = VB['world/biomes'];
const { tinyWorld, tileAt } = require('./lib/tiny.js');
const make = () => tinyWorld(Array(9).fill('.'.repeat(9)));
const paint = (strokes) => {
  const w = make();
  for (const [x, y, b] of strokes) Cover.set(w, tileAt(w, x, y), b);
  return w;
};
const hill = [4, 4, B.HILLS],
  beside = [5, 4, B.MEADOW],
  further = [6, 4, B.MEADOW],
  gone = [4, 4, B.HEATH];
const at = (w, [x, y]) => w.stones[tileAt(w, x, y)];
const plain = paint([beside, further]),
  after = paint([hill, beside, further]);
assert.strictEqual(after.biome[tileAt(after, 4, 4)], B.HILLS, 'hills painted');
assert.strictEqual(at(after, beside), at(plain, beside) + 100, 'a meadow beside hills has 100 stones more');
assert.strictEqual(at(after, further), at(plain, further) + 50, 'two steps off, 50');
const before = paint([beside, further, hill]);
assert.deepStrictEqual(
  [at(before, beside), at(before, further)],
  [at(after, beside), at(after, further)],
  'hills last',
);
const heath = paint([hill, beside, further, gone]);
assert.deepStrictEqual([at(heath, beside), at(heath, further)], [at(plain, beside), at(plain, further)], 'hills gone');
console.log('cover ok');

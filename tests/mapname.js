// @suite integration
// The name of a map known before its land is made (src/gen.ts generate, `named`; the loader shows it) is the one generate gives it: one relief's map, a
// hexagon, and islands planned, near and far apart.
const assert = require('assert');
const VB = require('../src/load.js');
const { generate } = VB.gen;
const small = { cols: 56, rows: 40 };
for (const [seed, opt] of [
  [7, small],
  [18, { ...small, shape: 'hex' }],
  [7, { ...small, isles: {} }],
  [123456, { ...small, isles: { gap: 2 }, coast: 'fine', goods: 'own' }],
]) {
  let told = null,
    early = null;
  const it = generate(seed, opt, (name) => (told = name));
  it.next();
  early = told; // by the first share of the work
  let r;
  while (!(r = it.next()).done);
  assert.strictEqual(early, r.value.name, `seed ${seed}, ${JSON.stringify(opt)}`);
}
console.log('a map is named before it is made, as it is named then');

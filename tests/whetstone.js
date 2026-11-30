// @suite fast
// VB-743: the whetstone's factor on the wear and the grindstone's on the mending hours, by the registry's rows
const assert = require('assert');
require('../src/load.js');
const W = VB['sim/whetstone'],
  Goods = VB['sim/goods'];
const st = { t: 0 };
const hh = { whetstone: { kind: 'slate', grade: 1, made: 0 }, grindstone: { kind: 'sandstone', grade: 1, made: 0 } };
assert.strictEqual(W.wearFactor(st, hh), 0.75);
hh.whetstone.kind = 'sandstone';
assert.strictEqual(W.wearFactor(st, hh), 0.9);
assert.strictEqual(W.mendFactor(st, hh), 0.7);
st.t = 1e9; // worn out: no whetstone, no grindstone
assert.strictEqual(W.wearFactor(st, hh), 1);
assert.strictEqual(W.mendFactor(st, hh), 1);
assert.strictEqual(Goods.kindRow('grindstone', 'sandstone').years, 20);
console.log('whetstone ok: wear 0.75 and 0.9, mending 0.7, worn out none');

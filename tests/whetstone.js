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
// VB-2139: a worn piece saves less, in a line to half its saving at its end (sim/belongings WORN.least)
const YEAR = VB['sim/rules'].YEAR;
st.t = 1.5 * YEAR; // sandstone whetstone 3 years: half worn; grindstone 20 years: 0.925 left
assert.ok(Math.abs(W.wearFactor(st, hh) - (1 - 0.1 * 0.75)) < 1e-9, 'a half-worn whetstone saves three quarters');
assert.ok(Math.abs(W.mendFactor(st, hh) - (1 - 0.3 * (0.5 + 0.5 * 0.925))) < 1e-9, 'a grindstone saves by its wear');
st.t = 1e9; // worn out: no whetstone, no grindstone
assert.strictEqual(W.wearFactor(st, hh), 1);
assert.strictEqual(W.mendFactor(st, hh), 1);
assert.strictEqual(Goods.kindRow('grindstone', 'sandstone').years, 20);
console.log('whetstone ok: wear 0.75 and 0.9, mending 0.7, saving falls with wear, worn out none');

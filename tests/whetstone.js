// @suite fast
// VB-743: the whetstone's factor on the wear and the grindstone's on the mending hours, by the registry's rows; the grade drawn at a
// cutting is that of the whetstone set in use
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
// a load cut with none in use: the piece set in use is of the grade drawn, the rest are spares; cut with one in use, all are spares
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const meadow = Array.from({ length: 14 }, () => '.'.repeat(26)),
  w2 = tinyWorld(meadow);
w2.rock = new Uint8Array(w2.N).fill(VB['world/geology'].ROCK.SLATE); // on slate a spare is wanted too
const s2 = tinyState(w2, [{ at: [8, 7], farms: 1, sizes: [5] }], { seed: 4 }),
  h2 = s2.households[0],
  pieces = Goods.kindRow('whetstone', 'slate').pieces;
h2.whetstone = null; // lint-allow: owner a test's household with none
h2.whetstones = {}; // lint-allow: owner a test's household with no spares
h2.stone = { slate: 2 }; // lint-allow: owner a test's heap
s2.rng.making.fix = 0.999999; // the best grade
W.cut(s2, h2, h2.holder);
const best = VB['sim/workmanship'].WORKMANSHIP.grades.length - 1;
assert.strictEqual(h2.whetstone.kind, 'slate');
assert.strictEqual(h2.whetstone.grade, best, 'the whetstone set in use is of the grade drawn');
assert.strictEqual(h2.whetstones.slate, pieces - 1, 'the rest are spares');
h2.whetstones = {}; // lint-allow: owner a test's household with no spares, so another load is cut
s2.rng.making.fix = 0; // the worst
W.cut(s2, h2, h2.holder);
assert.strictEqual(h2.whetstone.grade, best, 'the whetstone in use stays');
assert.strictEqual(h2.whetstones.slate, pieces, 'a load cut beside one in use is all spares');
console.log(
  'whetstone ok: wear 0.75 and 0.9, mending 0.7, saving falls with wear, worn out none; the grade drawn is of the piece in use',
);

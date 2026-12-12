// @suite fast
// The page's words for the sim's reasons (VB-1673; page/ui2kit plainWords): no text the player reads names a household, a person, a farm
// or a village by its number; a tile's number is "here" or "this tile"; a time is left as it is; ids with no state behind them stay.
const assert = require('assert');
const VB = require('./lib/load.js').loadModules(),
  Sim = VB.sim;
const vm = require('vm'),
  { readSource } = require('../tools/lib/source.js');
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const st = tinyState(tinyWorld(Array.from({ length: 8 }, () => '............')), [{ at: [4, 3], farms: 1 }], {
  seed: 7,
});
const page = { Sim, st, VB, ui: {}, esc: (x) => x, actIcon: (k) => `[${k}]`, goodIcon: (k) => `[${k}]` };
vm.createContext(page);
vm.runInContext(readSource('src/page/ui2kit.js') + '\nthis.plainWords = plainWords;', page);
const pw = page.plainWords,
  p = st.pawns[0],
  f = st.farmsteads[0];
assert.strictEqual(pw(`pawn ${p.id} is on the road`), `${Sim.fullName(p)} is on the road`);
assert.strictEqual(pw(`task plow:3 is not pawn ${p.id}'s to take`), `the task is not ${Sim.fullName(p)}'s to take`);
assert.strictEqual(pw(`farm ${f.id} cannot be claimed`), `${f.name} cannot be claimed`);
assert.strictEqual(pw('there is no other household 7 to stay with'), 'there is no other household to stay with');
assert.strictEqual(pw('there is no household 7'), 'there is no household');
assert.strictEqual(
  pw('pawn 0 is not a living member of household 2'),
  `${Sim.fullName(p)} is not a living member of the household`,
);
assert.strictEqual(pw('the meadow at 7865 is mown'), 'the meadow here is mown');
assert.strictEqual(pw('the booth at tile 41 is not for you'), 'the booth here is not for you');
assert.strictEqual(pw('wait until 14:00, at 14:00'), 'wait until 14:00, at 14:00');
assert.strictEqual(pw('there is no pawn 999'), 'there is no pawn 999', 'an id with no one behind it stays');
assert.strictEqual(pw('the job is not done'), 'the job is not done', 'a word without a key is left');
assert.strictEqual(pw(`herd ${3} is not the household's`), "the herd is not the household's");
console.log(
  'plainwords ok: a person, farm and village by name, a household as "the household", tile and keys in words, times kept',
);

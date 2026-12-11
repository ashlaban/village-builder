// @suite fast
// VB-1711: tools/balance.js reads a group's food balance as a ratio of sums; an empty household (no need, nothing made) leaves it unchanged.
const assert = require('assert');
const { madeOverNeed } = require('../tools/lib/balance-ratio.js');
const rows = [
  { total: 1200, need: 1000 },
  { total: 600, need: 800 },
];
const r = madeOverNeed(rows);
assert.strictEqual(r, 1800 / 1800);
assert.strictEqual(madeOverNeed([...rows, { total: 0, need: 0 }]), r, 'an empty household leaves the ratio unchanged');
// the old mean of each household's ratio, its need floored at 1, read 0.975 here and fell to 0.65 with the empty one
assert.ok(Number.isNaN(madeOverNeed([])), 'no household, no ratio');
console.log('balance-ratio ok: made/need is a ratio of sums; an empty household leaves it unchanged');

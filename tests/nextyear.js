// @suite unit
// Next year (sim/nextyear; the pawn panel's rungs): a holder is shut out of the round's rungs, a landless adult sees every rung of its
// wish in its order with why each is shut, and the wish verb's ranking reorders them (a rung put first, one declined after Stay at home).
const assert = require('assert');
const VB = require('../src/load.js');
const NY = VB['sim/nextyear'],
  Sim = VB.sim;
const { YEAR } = VB['sim/rules'];
const { state } = require('./lib/probe.js');

const st = state();
const hh = st.households.find((h) => !h.dissolved && h.farmstead !== null);
const holder = NY.nextYear(st, hh.holder);
assert.ok(holder.shut && holder.rows.length === 0, `a holder is shut out: ${holder.shut}`);

// a member of the house, made a grown and unmarried child (a constructed state's own tweak)
const kid = hh.members.find((id) => id !== hh.holder && VB['sim/records'].spouseOf(st, id) !== hh.holder);
assert.ok(kid !== undefined, 'a member who is not the holder or its spouse');
st.pawns[kid].born = st.t - 25 * YEAR; // lint-allow: owner a constructed state
st.pawns[kid].retired = false; // lint-allow: owner a constructed state
st.unions = st.unions.filter((u) => u.a !== kid && u.b !== kid); // lint-allow: owner a constructed state
st.idx = null; // lint-allow: owner a constructed state
const ny = NY.nextYear(st, kid);
assert.strictEqual(ny.shut, null, 'a grown member is asked');
assert.deepStrictEqual(
  ny.rows.map((r) => r.rung),
  ['heir', 'match', 'farm', 'plot', 'party', 'service', 'stay'],
  'the default ranking',
);
assert.ok(
  ny.rows.every((r) => r.wanted),
  'every rung wanted by default',
);
assert.strictEqual(ny.rows.find((r) => r.rung === 'match').why, null, 'an unmarried one may marry');
assert.strictEqual(ny.rows.find((r) => r.rung === 'stay').why, null, 'staying is always open');

// the wish verb reorders: new land first, service declined
const rank = ['party', 'heir', 'match', 'farm', 'plot', 'stay', 'service'];
assert.strictEqual(Sim.wish(st, kid, 'rank', rank), true, 'the ranking is taken');
const after = NY.nextYear(st, kid);
assert.deepStrictEqual(
  after.rows.map((r) => r.rung),
  rank,
  'the rows follow the wish',
);
assert.strictEqual(after.rows.find((r) => r.rung === 'service').wanted, false, 'service declined');
console.log('nextyear: ok');

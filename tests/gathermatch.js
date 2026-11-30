// @suite fast
// VB-298: two pawns who were at one gathering within the last 3 years count as visited for the round's pool, and their score gains
// MARRIAGE.gathered; the last gathering is the pawn's state ({host, year}), kept by the invariant.
const assert = require('assert');
const VB = require('../src/load.js');
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const { checkState } = require('./lib/invariants.js');
const M = VB['sim/matching'],
  { MARRIAGE, YEAR, cal } = VB['sim/rules'],
  { settlementIdOf } = VB['sim/records'];
const XS = [4, 30, 290];
const st = tinyState(
  tinyWorld(Array(12).fill('.'.repeat(296)), { seed: 7 }),
  XS.map((x) => ({ at: [x, 5], farms: 2, sizes: [5, 4] })),
  { seed: 7 },
);
const of = (v, sex) =>
  st.pawns.find((p) => p.alive && p.sex === sex && p.household !== null && settlementIdOf(st, p) === v);
const m = of(0, 'm'),
  f = of(2, 'f');
assert.ok(m && f, 'a man of the first village and a woman of the far one');
const year = cal(st.t).year,
  host = 1;
assert.ok(!M.courts(st, m, f, 0, 2), 'far apart, not visited, not met');
const away = M.matchScore(st, { ...m, age: 25 }, { ...f, age: 22 }, 0.5, false);
m.gathered = { host, year };
assert.ok(!M.courts(st, m, f, 0, 2), 'one of them at a gathering is not enough');
f.gathered = { host, year };
assert.ok(M.metAt(st, m, f) && M.courts(st, m, f, 0, 2), 'both at the same gathering: counts as visited');
const near = M.matchScore(st, { ...m, age: 25 }, { ...f, age: 22 }, 0.5, false);
assert.ok(Math.abs(near - away - MARRIAGE.gathered) < 1e-9, `the score gains ${MARRIAGE.gathered}: ${near - away}`);
f.gathered = { host: 0, year };
assert.ok(!M.metAt(st, m, f), 'another gathering does not count');
st.t += 4 * YEAR;
f.gathered = m.gathered = { host, year };
assert.ok(!M.metAt(st, m, f), 'four years on it no longer counts');
assert.deepStrictEqual(
  checkState(st).filter((x) => /gathered/.test(x)),
  [],
  'the invariant holds',
);
f.gathered = { host: 99, year };
assert.ok(
  checkState(st).some((x) => /gathered/.test(x)),
  'and catches a village that is not',
);
console.log('gathermatch: ok');

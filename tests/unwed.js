// @suite fast
// Who is free to marry (sim/unwed; Kim, 23 December 2026): one rule for courting, calling, visiting and asking. A betrothed pawn, whose
// wedding waits for its home, does none of them with another; nor is it asked for. And no module compares an age with MARRIAGE itself.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const VB = require('../src/load.js'),
  { state } = require('./lib/probe.js');
const R = VB['sim/records'],
  U = VB['sim/unwed'],
  { VERBS } = VB['sim/commands'],
  { YEAR, DAY, MARRIAGE } = VB['sim/rules'];

const st = state();
const single = (sex, not = []) => {
  const p = st.pawns.find(
    (q) =>
      q.alive && q.sex === sex && R.spouseOf(st, q.id) === null && q.household !== null && !not.includes(q.household),
  );
  p.born = st.t - 22 * YEAR - DAY;
  p.age = 22;
  p.hunger = 0;
  p.retired = p.servant = false;
  return p;
};
const m = single('m'),
  f = single('f', [m.household]);

// 1. each bar in turn, and none
assert.strictEqual(U.marriageBar(st, m), null, 'a grown, unmarried pawn is free');
m.born = st.t - MARRIAGE.menFrom * YEAR + DAY;
assert.strictEqual(U.marriageBar(st, m), 'young');
m.born = st.t - 22 * YEAR - DAY;
m.retired = true;
assert.strictEqual(U.marriageBar(st, m), 'retired');
m.retired = false;
const wed = st.pawns.find((p) => p.alive && !p.retired && R.spouseOf(st, p.id) !== null);
assert.strictEqual(U.marriageBar(st, wed), 'married');
assert.ok(U.spokenFor(st, wed.id) && !U.spokenFor(st, m.id));

// 2. betrothed: what it could do before, it cannot now, and the refusal says why
const farm = st.households[f.household].farmstead,
  call = () => VERBS.callAt.check(st, { actor: m.id, target: farm, args: {} }),
  visit = () => VB['sim/visits'].visitWhy(st, m.id, 0),
  match = () => VB['sim/matching'].matchBar(st, m.id, f.id).why || '',
  told = /is betrothed$/;
for (const [k, why] of Object.entries({ call, visit, match })) assert.ok(!told.test(why() || ''), `${k} before`);
st.betrothals = [{ man: m.id, woman: 999999, home: m.household, terms: {}, courted: false, since: st.t }];
for (const [k, why] of Object.entries({ call, visit, match })) assert.match(why() || '', told, k);
assert.ok(U.spokenFor(st, m.id));
st.betrothals = [];

// 3. the marrying age is asked of sim/ages: only the tables' own readers name it
const dir = path.join(__dirname, '../src/sim');
const named = fs
  .readdirSync(dir)
  .filter((n) => /MARRIAGE\.menFrom/.test(fs.readFileSync(path.join(dir, n), 'utf8').replace(/\/\/.*/g, '')));
assert.deepStrictEqual(named.sort(), ['ages.ts', 'wishes.ts'], 'ask sim/ages ofMarryingAge or sim/unwed');
console.log('unwed ok');

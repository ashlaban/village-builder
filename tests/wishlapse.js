// @suite fast
// A wish for a match that fails is told (VB-1113): the wished partner marries another (a personal event that stops a skip), and the
// round passes the wish by (told once with the reason, a new reason told again; the wish stands).
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim,
  MT = VB['sim/matching'],
  N = VB['sim/skip'],
  R = VB['sim/records'];
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const rows = Array.from({ length: 12 }, (_, i) =>
  i < 2 ? 'F'.repeat(18) : i === 11 ? '~'.repeat(18) : '.'.repeat(18),
);
const st = tinyState(tinyWorld(rows), [{ at: [8, 6], farms: 4, sizes: [9, 9, 9, 9] }], { seed: 1 });
const man = st.living
  .map((i) => st.pawns[i])
  .find((p) => p.sex === 'm' && p.age >= 18 && R.spouseOf(st, p.id) === null);
const women = st.living.map((i) => st.pawns[i]).filter((p) => p.sex === 'f' && p.id !== man.id);
const other = st.living.map((i) => st.pawns[i]).find((p) => p.sex === 'm' && p.id !== man.id);
assert(man && women.length && other);
assert.strictEqual(Sim.inhabit(st, man.id), true);
const told = () => st.pawns[man.id].events.map((i) => st.record[i]).filter((e) => e.kind === 'wishLapsed');
const she = women.find((p) => R.spouseOf(st, p.id) === null); // free: a wish for the married is refused
assert.strictEqual(Sim.wish(st, st.player.pawn, 'match', she.id), true);
// the wished partner marries another: the wish is cleared, and the pawn told
VB['sim/player'].clearMatchWish(st, other.id, she.id);
assert.strictEqual(Sim.wishesOf(st, man.id).match, null, 'the wish is cleared');
assert.strictEqual(told().length, 1);
assert(/^Your wish for .* lapsed: she married /.test(told()[0].text), told()[0].text);
const from = { ...N.skipFrom(st, null), n: st.record.length - 1 };
assert.strictEqual(N.skipStop(st, from).why, 'wish', 'the skip stops on it');
// the round passes a wish by on its rules: a girl too young, told at the round, and the wish stands
const girl =
  women.find((p) => p.age < 14) ||
  (() => {
    const g = women[1];
    g.born = st.t - 8 * VB['sim/rules'].YEAR;
    return g;
  })();
assert.strictEqual(Sim.wish(st, st.player.pawn, 'match', girl.id), true);
const before = told().length;
MT.wishedMatches(st, [[man.id, girl.id]], MT.matchRules(st));
assert.strictEqual(told().length, before + 1, 'the round tells the wish passed by');
assert(/^The round passed over your wish for .*: .*too young/.test(told().pop().text));
assert.strictEqual(Sim.wishesOf(st, man.id).match, girl.id, 'the wish stands');
// asked again every day: the same reason is not told again, nor stops the skip; another reason is, and so is a wish made anew
const { YEAR } = VB['sim/rules'];
const ask = () => (MT.wishedMatches(st, [[man.id, girl.id]], MT.matchRules(st)), told().length - before);
const still = { ...N.skipFrom(st, null), n: st.record.length };
assert.deepStrictEqual([ask(), ask()], [1, 1], 'the same reason is told once');
assert.strictEqual(N.skipStop(st, still), null, 'and the skip goes on');
girl.born = st.t - 20 * YEAR; // of age now
girl.age = 20;
girl.hunger = 1;
assert.deepStrictEqual([ask(), ask()], [2, 2], 'a new reason is told, once');
assert(/too hungry/.test(told().pop().text), told().pop().text);
assert.strictEqual(Sim.wish(st, st.player.pawn, 'match', girl.id), true);
assert.strictEqual(ask(), 3, 'a wish made anew is told its bar');
// the two's own offer, open: the wish is under way, and no bar is told
girl.hunger = 0;
st.offers.push({ id: 999, basis: 'match', gives: { man: man.id }, wants: { woman: girl.id }, answers: [] });
const why = MT.matchBar(st, man.id, girl.id).why;
assert(/open offer/.test(why), why);
assert.strictEqual(ask(), 3, 'its own open offer is not told as a bar');
console.log('wishlapse ok');

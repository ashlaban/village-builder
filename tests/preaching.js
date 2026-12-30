// @suite integration
// A preacher with a cause (Kim, 30 Dec 2026; sim/preaching, sim/faith): a Decision of the devout and well regarded, the player's pawn too; it speaks
// at each gathering it is at, for some years; and a parish it has led far from the rest of its faith parts sooner than one that drifted there.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const { checkState } = require('./lib/invariants.js');
const { YEAR } = VB['sim/rules'],
  Faith = VB['sim/faith'],
  { PREACH } = VB['sim/preaching'],
  { emit } = VB['sim/events'],
  { issue } = VB['sim/commands'],
  { reviewDecisions } = VB['sim/decisions'],
  { membersOf } = VB['sim/records'],
  T = VB['sim/traits'].IDX;
const land = tinyWorld(
  Array.from({ length: 16 }, () => '.'.repeat(44)),
  { seed: 3 },
);
const st = tinyState(
  land,
  [10, 32].map((x) => ({ at: [x, 8], farms: 3, sizes: [5, 5, 5] })),
  { seed: 5 },
);
const own = [0, 1],
  near = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-9, `${m}: ${a}, not ${b}`);
Object.assign(Faith.FAITH, { company: 0, upbringing: 0, character: 0, noise: 0, heard: 0 }); // nothing moves but the preacher's hearers
Faith.FAITH.part = { ...Faith.FAITH.part, least: 1 };
for (const p of st.pawns) {
  p.traits[T.piety] = p.traits[T.generosity] = 0.5;
  p.standing = 0.1;
}
for (const p of membersOf(st, 1).slice(3)) p.age = 8; // the smaller parish
for (const p of membersOf(st, 0)) p.age = Math.max(p.age, 30);
Faith.season(st, own);
const [a, b] = membersOf(st, 1).filter((p) => VB['sim/ages'].ofAge(st, p)),
  offered = (p) => Sim.decisions(st, p.id).filter((d) => d.key === 'preach'),
  args = { belief: 'alms', to: 1 },
  choose = (p) => issue(st, { actor: p.id, verb: 'choose', args: { key: 'preach', args }, source: 'player' });

// open to the devout alone, and to be taken only by one well regarded
assert.deepStrictEqual(offered(a), []);
a.traits[T.piety] = 0.7;
b.traits[T.piety] = PREACH.piety;
assert.strictEqual(offered(a).length, 2 * Faith.BELIEFS.length, 'each belief, stricter or looser');
assert.notStrictEqual(choose(a), true, 'no better regarded than the others');
a.standing = 0.9;
b.standing = 0.8;
assert.ok(offered(a).every((d) => d.band === 'any'));
assert.strictEqual(reviewDecisions(st, a.id), 0, 'a middling character has no cause');
a.traits[T.generosity] = 0.95;
assert.strictEqual(reviewDecisions(st, a.id), 1, 'an open-handed one has');
assert.deepStrictEqual(a.cause, { ...args, since: st.t });
near(a.creed[0], 1, 'it lives by it');
assert.notStrictEqual(choose(b), true, 'one at a time in a parish');
assert.deepStrictEqual(offered(a), [], 'one cause in a life');
assert.ok(st.record.some((e) => e && e.kind === 'preaching' && e.pawn === a.id));
assert.deepStrictEqual(Sim.preachersAt(st, 1), [
  { id: a.id, word: Faith.BELIEFS[0].words[2], left: Faith.FAITH.cause.years * YEAR },
]);

// heard where it stands, whoever leads; by its own faith alone; and no longer once its years are out
const hear = () => {
  b.creed = [0.5, 0.5];
  emit(st, 'spoke', { by: b.id, heard: [a.id] });
  return b.creed[0];
};
near(hear(), 0.5 + Faith.FAITH.cause.pull * (0.5 + b.traits[T.piety]) * 0.5, 'its hearer');
b.faith = 7;
near(hear(), 0.5, 'one of another faith');
b.faith = 0;
const t = st.t;
st.t += Faith.FAITH.cause.years * YEAR;
near(hear(), 0.5, 'its years are out');
assert.deepStrictEqual(Sim.preachersAt(st, 1), []);
st.t = t;

// the parish won over parts after a year, and its faith keeps the preacher's name
for (const p of membersOf(st, 0)) if (p.creed) p.creed = [0.5, 0.5];
for (const p of membersOf(st, 1)) if (p.creed) p.creed = [0.9, 0.5];
for (let i = 0; i < 4 * Faith.FAITH.part.led; i++) {
  assert.strictEqual(st.faiths.length, 1);
  Faith.season(st, own);
}
assert.strictEqual(st.faiths[1].by, a.id);
assert.ok(st.record.some((e) => e && e.kind === 'parted' && e.pawn === a.id));
assert.deepStrictEqual(checkState(st), []);
console.log('preaching ok');

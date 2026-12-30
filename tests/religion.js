// @suite integration
// The faith and what each parish holds of it (Kim, 27 and 28 Dec 2026; sim/faith): one shared faith from the start, in a list; a belief starts by
// character, is drawn to the leader who is heard, is taught to a newborn, and is settled by the people who keep their rites together; and
// alms moves what a household gives to one that asks. On a small constructed state of two villages.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const { checkState } = require('./lib/invariants.js');
const { YEAR } = VB['sim/rules'],
  Faith = VB['sim/faith'],
  { emit } = VB['sim/events'],
  T = VB['sim/traits'].IDX;
const land = () =>
  tinyWorld(
    Array.from({ length: 16 }, () => '.'.repeat(44)),
    { seed: 3 },
  );
const state = () =>
  tinyState(
    land(),
    [10, 32].map((x) => ({ at: [x, 8], farms: 3, sizes: [5, 5, 5] })),
    { seed: 5 },
  );
const own = [0, 1],
  grown = (st) => st.living.filter((id) => st.pawns[id].age >= VB['sim/ages'].AGES.youth),
  near = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-9, `${m}: ${a}, not ${b}`);

// the list of faiths, everyone in the first; what each holds at first follows its character
const st = state();
const quiet = { ...Faith.FAITH };
Object.assign(Faith.FAITH, { company: 0, upbringing: 0, character: 0, noise: 0 }); // nothing moves but what each check moves
grown(st).forEach((id, i) => {
  st.pawns[id].traits[T.generosity] = i % 2 ? 0.8 : 0.2;
  st.pawns[id].traits[T.piety] = i % 2 ? 0.2 : 0.8;
});
Faith.season(st, own);
assert.deepStrictEqual(
  st.faiths.map((f) => [f.id, f.from]),
  [[0, null]],
);
for (const id of grown(st)) {
  assert.strictEqual(st.pawns[id].faith, 0);
  near(st.pawns[id].creed[0], st.pawns[id].traits[T.generosity] > 0.5 ? 0.68 : 0.32, `pawn ${id}`);
  near(st.pawns[id].creed[1], st.pawns[id].traits[T.piety] > 0.5 ? 0.68 : 0.32, `pawn ${id}, holy days`);
}

// one who leads is heard: the devout move further towards what the leader holds, those of another faith not at all
{
  const [by, a, b, c] = grown(st);
  st.pawns[by].creed = [1, 0.5];
  for (const id of [a, b, c]) st.pawns[id].creed = [0, 0.5];
  st.pawns[a].traits[T.piety] = 1;
  st.pawns[b].traits[T.piety] = 0;
  st.pawns[c].faith = 7;
  emit(st, 'spoke', { by, heard: [a, b, c] });
  near(st.pawns[a].creed[0], Faith.FAITH.heard * 1.5, 'the devout');
  near(st.pawns[b].creed[0], Faith.FAITH.heard * 0.5, 'the irreverent');
  assert.strictEqual(st.pawns[c].creed[0], 0);
  st.pawns[c].faith = 0;
}

// each parish settles its own teaching; villages that keep their rites together share one, and a change of its word is told
const hold = (v, x) => {
  for (const p of VB['sim/records'].membersOf(st, v)) if (p.creed) p.creed = [x, 0.5];
};
hold(0, 0.5);
hold(1, 0.5);
Faith.season(st, own);
const before = st.record.length;
hold(1, 0.9);
Faith.season(st, own);
near(st.villages[0].teaching[0], 0.5, 'the first parish');
near(st.villages[1].teaching[0], 0.9, 'the second');
const told = st.record.slice(before).filter((e) => e && e.kind === 'teaching');
assert.deepStrictEqual(told.map((e) => e.village), [1]); // prettier-ignore
assert.ok(/turn nobody in need away/.test(told[0].text), told[0].text);
assert.strictEqual(Faith.teachings(st, 1)[0].word, Faith.BELIEFS[0].words[2]);
hold(1, Faith.FAITH.strict[1] - Faith.FAITH.margin / 2);
Faith.season(st, own);
assert.strictEqual(Faith.teachings(st, 1)[0].step, 2, 'just under the mark it stays as it was');
hold(1, 0.9);
Faith.season(st, [1, 1]);
assert.strictEqual(st.villages[0].seat, 1);
assert.ok(
  st.villages[0].teaching[0] > 0.5 && st.villages[0].teaching[0] < 0.9,
  'one parish, one teaching between the two',
);
assert.deepStrictEqual(st.villages[0].teaching, st.villages[1].teaching);

// a child learns from its parents and, in part, its parish
{
  const [m, f] = grown(st),
    kid = st.living.find((id) => !grown(st).includes(id));
  st.pawns[m].creed = [0.2, 0.5];
  st.pawns[f].creed = [0.4, 0.5];
  Faith.born(st, kid, m, f, 0);
  near(st.pawns[kid].creed[0], 0.3 + Faith.FAITH.child * (st.villages[0].teaching[0] - 0.3), 'the child');
  assert.deepStrictEqual(st.pawns[kid].taught, st.pawns[kid].creed);
}

// the young are taught what sets their parish apart from the rest, and a parish far from it long enough parts, its people with it
{
  const s = state(),
    { lasting, part } = { lasting: 4 * Faith.FAITH.part.years, part: Faith.FAITH.part },
    of = (v) => VB['sim/records'].membersOf(s, v),
    keepAt = () => [0.4, 0.8].forEach((x, v) => of(v).forEach((p) => p.age >= 14 && (p.creed = [x, x]))),
    turn = (n) => {
      for (let i = 0; i < n; i++) {
        keepAt();
        Faith.season(s, own);
      }
    };
  Faith.FAITH.part = { ...part, least: 1 };
  const kid = of(1)[0]; // of the smaller parish, or of as large a one
  for (const p of of(1).slice(1, 3)) p.age = 30;
  for (const p of of(0)) if (p !== of(0)[0]) p.age = 30;
  kid.age = 8;
  delete kid.creed;
  delete kid.taught;
  turn(1);
  assert.strictEqual(s.villages[1].apart, 1);
  assert.strictEqual(s.villages[0].apart, 0, 'the larger part of the faith never leaves it');
  const at = 0.5;
  kid.creed = [at, at];
  kid.age = 8;
  turn(1);
  const pull = 1 - Math.exp(-Faith.FAITH.school / 4);
  near(
    kid.creed[0],
    at + pull * (Math.min(1, 0.8 + Faith.FAITH.sharpen * 0.4) - at),
    'the lesson, sharper than its elders',
  );
  turn(lasting - 3);
  assert.strictEqual(s.faiths.length, 1, 'not before its time');
  turn(1);
  assert.deepStrictEqual(s.faiths[1], { id: 1, name: `The way of ${s.villages[1].name}`, from: 0, since: s.t });
  assert.ok(of(1).every((p) => p.faith === 1) && of(0).every((p) => p.faith === 0));
  assert.deepStrictEqual([s.villages[0].faith, s.villages[1].faith, s.villages[1].apart], [0, 1, 0]);
  assert.strictEqual(s.record.filter((e) => e && e.kind === 'parted').length, 1);
  // each goes to its own faith's rites: a large church beside it is no seat for the other
  const { parishes } = VB['sim/venues'],
    b = s.villages[1];
  VB['sim/facilities'].found(s, 'church', b.center + 2, { type: 'village', id: b.id }).built = s.t;
  s.villageHours = [[0, 1], [1, 0]]; // prettier-ignore
  assert.notStrictEqual(parishes(s)[0], 1);
  b.faith = 0;
  assert.deepStrictEqual(parishes(s), [1, 1], 'of one faith they would share it');
  b.faith = 1;
  // one who comes to live among them takes their faith as its own beliefs come near theirs, not before
  const p = of(1)[1];
  p.faith = 0;
  p.creed = [0.4, 0.4];
  const q = of(1)[2];
  q.faith = 0;
  Faith.season(s, own);
  assert.deepStrictEqual([p.faith, q.faith], [0, 1]);
  Faith.FAITH.part = part;
}

// alms: the stricter the giver holds it, the more it would give to one who asks; half way, nothing is added or taken
{
  const [a, b] = st.households.filter((h) => !h.dissolved),
    gives = (x) => {
      st.pawns[a.holder].creed = [x, 0.5];
      st.villages[st.farmsteads[a.farmstead].village].teaching = [x, 0.5];
      return VB['sim/exchange'].assessGift(st, { from: a, to: b, n: Infinity, source: 'help' }).allowance;
    };
  a.grain.barley += 2000;
  const mid = gives(0.5),
    all = gives(1),
    none = gives(0),
    reserve =
      (VB['sim/traits'].bufferOf(st, a.holder) - VB['sim/rules'].HELP.floorDays) * VB['sim/hunger'].dailyNeed(st, a);
  assert.ok(reserve > 0);
  near(all - mid, reserve, 'the whole reserve given');
  near(mid - none, reserve, 'as much again kept');
}

// two years as the game plays it: within bounds, nobody without a faith, saved and loaded the same
Object.assign(Faith.FAITH, quiet);
const live = state();
Sim.advance(live, 2 * YEAR);
for (const id of grown(live)) assert.ok(live.pawns[id].creed[0] >= 0 && live.pawns[id].creed[0] <= 1);
assert.ok(live.villages.every((v) => v.teaching.length === Faith.BELIEFS.length));
checkState(live);
// onto a land of its own, as a game loaded is: two runs on one land each change its ground, and the second misses the season's change
const again = Sim.load(land(), JSON.parse(JSON.stringify(Sim.save(live))));
Sim.advance(live, YEAR / 4);
Sim.advance(again, YEAR / 4);
assert.deepStrictEqual(again.villages.map((v) => v.teaching), live.villages.map((v) => v.teaching)); // prettier-ignore
console.log('religion ok');

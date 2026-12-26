// @suite fast
// A landed family's dynasty and its legacy (Kim, 26 Dec 2026; sim/dynasty): founded as a household is landed, its line the father's or the mother's
// by the culture, its legacy a year's share of the renown of its living kin, and a junior branch by a member's own Decision. On a tiny village.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim,
  D = VB['sim/dynasty'],
  { LEGACY } = D,
  { CLASS } = VB['sim/class'],
  { emit } = VB['sim/events'],
  { issue } = VB['sim/commands'],
  { answerOpinion } = VB['sim/offers'],
  { headsThink } = VB['sim/matching'],
  weights = VB['sim/regard'].LEGACY,
  { tinyWorld, tinyState } = require('./lib/tiny.js'),
  { checkState } = require('./lib/invariants.js');
const near = (a, b, what) => assert.ok(Math.abs(a - b) < 1e-9, `${what}: ${a} against ${b}`);
const rows = Array.from({ length: 14 }, () => '.'.repeat(22));
// household 0: a head with a grown son, a grown daughter, and by the daughter's husband (household 1's head) a grandchild; household 2: the
// son, who holds a farm of his own, his wife and their child; household 3: a stranger
let ids;
function families(R, farms, K) {
  const P = (sex, age, o = {}) => K.person(R, { sex, age, ...o });
  const a = P('m', 60),
    aw = P('f', 55),
    of = { father: a, mother: aw };
  K.marry(R, a, aw, 35);
  const son = P('m', 33, of),
    daughter = P('f', 30, of),
    husband = P('m', 34),
    wife = P('f', 30),
    x = P('m', 40),
    xw = P('f', 38);
  K.marry(R, husband, daughter, 8);
  K.marry(R, son, wife, 8);
  K.marry(R, x, xw, 10);
  const hers = P('m', 6, { father: husband, mother: daughter }),
    his = P('f', 5, { father: son, mother: wife });
  ids = { a, aw, son, daughter, husband, wife, x, hers, his };
  return [
    K.makeHousehold(R, 0, farms[0], [a, aw], a),
    K.makeHousehold(R, 1, farms[1], [husband, daughter, hers], husband),
    K.makeHousehold(R, 2, farms[2], [son, wife, his], son),
    K.makeHousehold(R, 3, farms[3], [x, xw], x),
  ];
}
function world(line = 'father') {
  const st = tinyState(tinyWorld(rows, { seed: 7 }), [{ at: [8, 8], farms: 4, sizes: [4, 4, 4, 4] }], {
    seed: 7,
    people: families,
  });
  for (const c of st.cenv.cultures) c.practices.descent = line;
  return { st, p: (k) => st.pawns[ids[k]] };
}
const land = (st, h, years = CLASS.years) =>
  (st.households[h].livelihood = {
    elite: 0,
    landed: years,
    rent: 0,
    keep: 0,
    interest: 0,
    hours: 0,
    wages: 0,
    last: null,
  });
const reckoned = (st, h) => emit(st, 'livelihood', { households: [st.households[h]] });
const members = (st) => Object.keys(ids).filter((k) => st.pawns[ids[k]].dynasty !== undefined);

// founded by the landed alone, its founder's children and those of its line with it
{
  const { st, p } = world();
  land(st, 0, CLASS.years - 1);
  reckoned(st, 0);
  assert.strictEqual(st.dynasties, undefined, 'none before the household is landed');
  assert.strictEqual(Sim.dynastyView(st, ids.a), null);
  land(st, 0);
  reckoned(st, 0);
  assert.deepStrictEqual(
    members(st),
    ['a', 'son', 'daughter', 'his'],
    "the father's line: the son's child, not the daughter's",
  );
  assert.strictEqual(st.dynasties[0].head, ids.a);
  reckoned(st, 0);
  land(st, 2);
  reckoned(st, 2);
  assert.strictEqual(st.dynasties.length, 1, 'once, and a member landed founds none by itself');
  // the son's widow, who holds the farm with his child, founds none; a member's husband does, and so does a stranger with a member in service
  st.households[2].holder = ids.wife;
  reckoned(st, 2);
  assert.strictEqual(st.dynasties.length, 1, 'nor does a widow with a child of a dynasty');
  st.households[2].holder = ids.son;
  const house = st.households[3].members;
  house.push(ids.daughter);
  land(st, 3);
  reckoned(st, 3);
  assert.strictEqual(st.dynasties.length, 2);
  assert.strictEqual(p('x').dynasty, 1);
  house.pop();
  land(st, 1);
  reckoned(st, 1);
  assert.deepStrictEqual(
    [p('husband').dynasty, p('hers').dynasty, p('daughter').dynasty],
    [2, 2, 0],
    'each spouse keeps its own',
  );
  assert.deepStrictEqual(checkState(st), []);
}
// the mother's line, by the culture's practice
{
  const { st } = world('mother');
  land(st, 0);
  reckoned(st, 0);
  assert.deepStrictEqual(
    members(st),
    ['a', 'son', 'daughter', 'hers'],
    "the mother's line: the daughter's child, not the son's",
  );
}
// born to the line; the legacy a year's share of its living kin's renown, which is not spent; what it weighs, and the start it gives
{
  const { st, p } = world();
  land(st, 0);
  reckoned(st, 0);
  const born = (k) => {
    p(k).dynasty = undefined;
    emit(st, 'born', { child: ids[k], mother: p(k).mother, father: p(k).father });
    return p(k).dynasty;
  };
  assert.strictEqual(born('his'), 0, "a son's child is born to it");
  assert.strictEqual(born('hers'), undefined, "a daughter's is born to its father's line");
  p('a').renown = 0.8;
  p('son').renown = 0.4;
  p('x').renown = 5;
  D.reckonLegacy(st);
  near(st.dynasties[0].legacy, LEGACY.gain * 1.2, 'a year gathers its share of the renown of its kin alone');
  near(p('a').renown, 0.8, 'and spends none');
  near(Sim.dynastyView(st, ids.son).gain, LEGACY.gain * 1.2, 'as the page tells it');
  D.reckonLegacy(st);
  near(
    st.dynasties[0].legacy,
    LEGACY.gain * 1.2 * (1 + Math.pow(0.5, 1 / LEGACY.half)),
    'the next year adds to what is kept',
  );
  // to one who has no tie to it, and to the head of another house in a match
  const { ties } = { ties: VB['sim/ties'].tieOf(st, ids.x, ids.son) };
  st.dynasties[0].legacy = 0;
  const [thought, match] = [answerOpinion(st, ids.x, ids.son), headsThink(st, ids.x, ids.son)];
  st.dynasties[0].legacy = 0.5;
  if (!ties)
    near(
      answerOpinion(st, ids.x, ids.son) - thought,
      VB['sim/ties'].SOCIAL.standing.weight * weights.stranger * 0.5,
      'a stranger thinks more of one of a great dynasty',
    );
  assert.ok(headsThink(st, ids.x, ids.son) >= match + weights.match * 0.5 - 1e-9, 'and so does a head in a match');
  assert.strictEqual(weights.alderman, 0, 'it weighs nothing in the choice of an alderman, for now (Kim)');
  // a grown child's start
  const S = VB['sim/society'];
  st.dynasties[0].legacy = 1;
  for (const k of ['a', 'aw']) st.pawns[ids[k]].renown = 0;
  p('daughter').renown = undefined;
  p('x').renown = undefined;
  S.reckonRenown(st);
  const more = p('daughter').renown;
  st.dynasties[0].legacy = 0;
  p('daughter').renown = undefined;
  for (const k of ['a', 'aw']) st.pawns[ids[k]].renown = 0;
  S.reckonRenown(st);
  near(more - p('daughter').renown, LEGACY.start, 'a grown child begins with its share of the legacy');
}
// the junior branch: open to a landed member who does not lead, its descendants with it, half the legacy, and the old one loses none
{
  const { st, p } = world();
  land(st, 0);
  reckoned(st, 0);
  st.dynasties[0].legacy = 1;
  const branch = (id) => Sim.decisions(st, id).filter((d) => d.key === 'branch'),
    choose = () => issue(st, { actor: ids.son, verb: 'choose', args: { key: 'branch', args: {} }, source: 'player' });
  assert.deepStrictEqual(branch(ids.a), [], 'not for its head');
  assert.deepStrictEqual(branch(ids.x), [], 'nor for one of none');
  assert.notStrictEqual(branch(ids.son)[0].band, 'ready');
  assert.notStrictEqual(choose(), true, 'not before he is landed');
  land(st, 2);
  const [d] = branch(ids.son);
  assert.strictEqual(d.band, 'ready');
  assert.deepStrictEqual(d.preview, [{ k: 'branches', pawn: ids.son, n: 1, legacy: LEGACY.branch }]);
  assert.strictEqual(choose(), true);
  assert.deepStrictEqual([p('son').dynasty, p('his').dynasty, p('daughter').dynasty], [1, 1, 0]);
  near(st.dynasties[1].legacy, LEGACY.branch, 'it begins with its share');
  near(st.dynasties[0].legacy, 1, 'the old one loses none');
  const V = Sim.dynastyView(st, ids.son);
  assert.deepStrictEqual([V.from, V.place, V.kin.length], [st.dynasties[0].name, [2, 2], 2]);
  assert.deepStrictEqual(Sim.dynastyView(st, ids.a).branches, [st.dynasties[1].name]);
  assert.deepStrictEqual(checkState(st), []);
  // a daughter's branch takes her children of no dynasty with her, as one born to her later is
  st.households[1].holder = ids.daughter;
  land(st, 1);
  assert.strictEqual(branch(ids.daughter)[0].preview[0].n, 1);
  assert.strictEqual(
    issue(st, { actor: ids.daughter, verb: 'choose', args: { key: 'branch', args: {} }, source: 'player' }),
    true,
  );
  assert.deepStrictEqual([p('daughter').dynasty, p('hers').dynasty], [2, 2]);
  // its head dead, the next leads: or none, when no one of it lives
  emit(st, 'died', { pawn: ids.a });
  assert.strictEqual(st.dynasties[0].head, null, 'none, when it was the last');

  emit(st, 'died', { pawn: ids.son });
  assert.strictEqual(st.dynasties[1].head, ids.his, 'its child leads after it');
}
console.log('dynasty ok: founded by the landed, by the line, its legacy gathered, weighed and branched');

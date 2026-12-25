// @suite fast
// Crafts learnt by doing (VB-360; sim/skills): a pawn's level at a craft rises with its hours (halfway to its cap in SKILLS.half at aptitude 1,
// faster with the trait), fades a tenth a year unused, read in closed form, and sets a craft job's rate from a novice's to a master's;
// a save keeps it. On a tiny farm at seed 7.
const assert = require('assert'),
  VB = require('../src/load.js'),
  Sim = VB.sim;
const Skills = VB['sim/skills'],
  { SKILLS, level, practise, craftRate, craftsOf, workPace, legPace } = Skills;
const { YEAR } = VB['sim/rules'],
  { KINDS } = VB['sim/kinds'];
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const { checkState } = require('./lib/invariants.js');
const near = (a, b, e = 1e-9) => Math.abs(a - b) < e;

const w = tinyWorld(Array.from({ length: 18 }, () => '.'.repeat(24)));
const st = tinyState(w, [{ at: [8, 8], farms: 1, sizes: [6] }], { seed: 7 });
const p = st.pawns[0],
  id = p.id,
  traits0 = p.traits.slice();
// the rate: a novice at 0.6, a master at 1.3, linear between
assert(near(craftRate(0), 0.6) && near(craftRate(1), 1.3) && near(craftRate(0.5), 0.95), 'a novice 60%, a master 130%');
// every stage of a building is of the craft building, the barn's as the byre's (Kim, 14 Dec 2026)
for (const k of ['foundation', 'walls', 'hearth', 'roof', 'barnbase', 'barnwalls', 'barnroof', 'byrewalls'])
  assert.strictEqual(KINDS[k].craft, 'building', `${k} is of the craft building`);
// nothing practised: every craft reads 0, and the panel lists none
assert.strictEqual(level(st, id, 'milling'), 0, 'unpractised reads 0');
assert.deepStrictEqual(craftsOf(st, id), [], 'no crafts listed');
// halfway to its cap in SKILLS.half hours at aptitude 1 (the trait at its middle), in one practice or in many
const capAt = (x) => SKILLS.cap[0] + (SKILLS.cap[1] - SKILLS.cap[0]) * x,
  HALF = capAt(0.5) / 2;
const trait = SKILLS.aptitude.milling || 'hands';
p.traits[VB['sim/traits'].IDX[trait]] = 0.5;
practise(st, id, 'milling', SKILLS.half);
assert(near(level(st, id, 'milling'), HALF), `halfway in ${SKILLS.half} hours: ${level(st, id, 'milling')}`);
p.traits[VB['sim/traits'].IDX.hands] = 0.5;
for (let i = 0; i < 400; i++) practise(st, id, 'building', SKILLS.half / 400);
assert(near(level(st, id, 'building'), HALF, 1e-9), `halfway in many small practices: ${level(st, id, 'building')}`);
// the gift, the teacher and the hours (Kim, 25 Dec): an ordinary hand ends at skilled, the deftest at skilled until it has been taught
{
  const s = structuredClone(st),
    hands = VB['sim/traits'].IDX.hands,
    [a, b] = s.households[0].members,
    lone = (q, x, hours) => {
      s.pawns[q].traits[hands] = x;
      delete s.pawns[q].skills;
      practise(s, q, 'smithing', hours);
      return Skills.wordOf(level(s, q, 'smithing'));
    };
  assert.strictEqual(lone(b, 0.95, 1e4), 'skilled', 'the deftest, never taught, no further');
  assert(!Skills.isTaught(s, b, 'smithing') && !Skills.hasTeacher(s, b, 'smithing'), 'nobody better at home');
  assert.strictEqual(lone(a, 0.5, 1e4), 'skilled', 'an ordinary hand ends at skilled, taught or not');
  // a child begins beside the two: taught by the better ones as it works, and with the gift and the hours a master
  const c = s.households[0].members[2];
  s.pawns[c].traits[hands] = 0.95;
  delete s.pawns[c].skills;
  assert(Skills.hasTeacher(s, c, 'smithing'), 'one of its household teaches it');
  for (let i = 0; i < 10; i++) practise(s, c, 'smithing', SKILLS.teach.hours / 10);
  assert(Skills.isTaught(s, c, 'smithing'), 'taught after its hours beside a teacher');
  practise(s, c, 'smithing', 1000);
  assert.strictEqual(Skills.wordOf(level(s, c, 'smithing')), 'master', 'gifted, taught and practised: a master');
  assert(craftsOf(s, c)[0].taught >= SKILLS.teach.hours, 'the panel is told');
  // a teacher at the same task counts as one at home
  const far = s.households[1] ? s.households[1].members[0] : null;
  if (far !== null) {
    delete s.pawns[far].skills;
    for (const q of s.households[1].members) delete s.pawns[q].skills;
    assert(!Skills.hasTeacher(s, far, 'smithing') && Skills.hasTeacher(s, far, 'smithing', [far, c]), 'at one task');
  }
}
// aptitude: a deft hand (the trait at 1) learns at 1.25 times, towards its own cap (never taught, SKILLS.untaught)
p.traits[VB['sim/traits'].IDX.hands] = 1;
practise(st, id, 'pottery', SKILLS.half / 1.25);
assert(near(level(st, id, 'pottery'), SKILLS.untaught / 2), 'a deft hand learns at 1.25');
// a tenth a year unused, read in closed form, and practice goes on from the faded level
const t0 = st.t;
st.t = t0 + YEAR;
assert(near(level(st, id, 'milling'), 0.9 * HALF), `a tenth lost in a year: ${level(st, id, 'milling')}`);
st.t = t0 + 2 * YEAR;
assert(near(level(st, id, 'milling'), 0.81 * HALF), 'two years: 0.81 of it');
practise(st, id, 'milling', 0);
assert(near(level(st, id, 'milling'), 0.81 * HALF) && p.skills.milling.at === t0, 'no hours, no write');
practise(st, id, 'milling', 1e-6);
assert(
  near(p.skills.milling.level, 0.81 * HALF, 1e-6) && p.skills.milling.at === st.t,
  'a practice sets it from the faded level, now',
);
st.t = t0;
// the closed-form estimate: what SKILLS.half hours more would bring milling to, writing nothing
const m0 = JSON.stringify(p.skills.milling);
assert(
  near(Skills.grownBy(st, id, 'milling', SKILLS.half), (2 * HALF + level(st, id, 'milling')) / 2) &&
    JSON.stringify(p.skills.milling) === m0,
  'grownBy reads, in closed form',
);
assert.deepStrictEqual(
  [0, 0.1, 0.25, 0.5, 0.75, 1].map(Skills.wordOf),
  ['novice', 'novice', 'able', 'skilled', 'master', 'master'],
  'the scale of four steps',
);
// a craft not declared is not learnt
practise(st, id, 'juggling', 100);
assert(!('juggling' in p.skills), 'only the crafts of SKILLS.crafts');
// the panel: crafts above the first cut, with their words
const listed = craftsOf(st, id);
assert.deepStrictEqual(
  listed.map((c) => c.craft),
  ['pottery', 'building', 'milling'],
  'listed in the order of SKILLS.crafts',
);
assert(
  listed.every((c) => c.word === Skills.wordOf(c.level)) && listed[0].word === 'able' && listed[2].word === 'novice',
  'each with its word',
);
// a work leg's pace at a craft is the type's pace times the craft's rate, one draw of the stream `mishap`
st.rng.mishap.fix = 0.5;
assert.strictEqual(
  workPace(st, id, 'household', 'milling'),
  Math.round(legPace(st, id, 'household') * craftRate(level(st, id, 'milling')) * 1000) / 1000,
  'a craft leg',
);
assert.strictEqual(
  workPace(st, id, 'household', undefined),
  Math.round(legPace(st, id, 'household') * Skills.learntRate(st, id, 'household') * 1000) / 1000,
  'no craft: its practice at the type',
);
delete st.rng.mishap.fix;
// the craft kinds name crafts that are declared
for (const [k, K] of Object.entries(KINDS))
  if (K.craft) assert(SKILLS.crafts.includes(K.craft), `${k}'s craft ${K.craft} is declared`);
assert.strictEqual(KINDS.grind.craft, 'milling', 'grinding is milling');
// a save keeps the skills
const data = JSON.parse(JSON.stringify(Sim.save(st))),
  back = Sim.load(w, data);
assert.deepStrictEqual(back.pawns[id].skills, p.skills, 'a save keeps them');
// a run: the forced state put back, a month of work; those who worked a craft hold it, and the invariants hold
p.traits = traits0;
delete p.skills;
Sim.advance(st, 24 * 30);
const learnt = st.pawns.filter((q) => q.skills).length;
assert.deepStrictEqual(checkState(st), [], 'invariants');
console.log(
  `crafts ok: halfway in ${SKILLS.half} hours, a tenth a year, the rate 0.6 to 1.3, the words, a save; ${learnt} pawns practised a craft in a month`,
);

// ---- occupations (VB-365): the craft with most of the last 3 years' hours, over a third; dropped under a fifth
{
  const { occupation, worked, OCC } = VB['sim/occupations'],
    q = { t: 10 * YEAR, pawns: [{}, {}] },
    p = q.pawns[0];
  assert.strictEqual(occupation(q, p), null, 'none before any work');
  worked(q, 0, 100, 'smithing');
  worked(q, 0, 100, null);
  assert.strictEqual(occupation(q, p), 'smithing', 'half of the hours: called by it');
  worked(q, 0, 200, null);
  assert.strictEqual(occupation(q, p), 'smithing', 'a quarter keeps a name once held (hysteresis)');
  worked(q, 1, 400, null);
  worked(q, 1, 100, 'weaving');
  assert.strictEqual(occupation(q, q.pawns[1]), null, 'a fifth is not over a third, and was not held');
  worked(q, 0, 300, null);
  assert.strictEqual(occupation(q, p), null, 'under a fifth: dropped');
  q.t += 3 * YEAR;
  assert.strictEqual(occupation(q, p), null, 'old hours leave the ring');
  // a held name against a rival: kept while the rival is not over a third, lost to it when over
  for (const [rival, name] of [
    [30, 'smithing'],
    [34, 'weaving'],
  ]) {
    const r = {
      t: 10 * YEAR,
      pawns: [
        {
          hours: {
            y: [10, -9, -9],
            w: [100, 0, 0],
            c: { smithing: [25, 0, 0], weaving: [rival, 0, 0] },
            occ: 'smithing',
          },
        },
      ],
    };
    assert.strictEqual(occupation(r, r.pawns[0]), name, `a held quarter against a rival at ${rival}%`);
  }
  assert.ok(OCC.share > OCC.drop);
}

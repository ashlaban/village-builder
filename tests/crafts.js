// @suite fast
// Crafts learnt by doing (VB-360; sim/skills): a pawn's level at a craft rises with its hours (quickly at first, ever slower,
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
// the rate: untrained 0.6, skilled 0.95, the best 1.9, linear between
assert(
  near(craftRate(0), 0.6) && near(craftRate(1), 1.9) && near(craftRate(0.5), 0.95),
  'untrained 60%, skilled 95%, the top twice that',
);
// every stage of a building is of the craft building, the barn's as the byre's (Kim, 14 Dec 2026)
for (const k of ['foundation', 'walls', 'hearth', 'roof', 'barnbase', 'barnwalls', 'barnroof', 'byrewalls'])
  assert.strictEqual(KINDS[k].craft, 'building', `${k} is of the craft building`);
// nothing practised: every craft reads 0, and the panel lists none
assert.strictEqual(level(st, id, 'milling'), 0, 'unpractised reads 0');
assert.deepStrictEqual(craftsOf(st, id), [], 'no crafts listed');
// an hour adds less the higher the level, in one practice as in many; a middling hand never taught is at HALF after SKILLS.hours / 2
const HALF = 1 - 1 / Math.sqrt(2),
  hands = VB['sim/traits'].IDX.hands;
const trait = SKILLS.aptitude.milling || 'hands';
p.traits[VB['sim/traits'].IDX[trait]] = 0.5;
for (const q of st.households[p.household].members) delete st.pawns[q].skills; // no teacher at home
practise(st, id, 'milling', SKILLS.hours / 2);
assert(near(level(st, id, 'milling'), HALF), `after half of SKILLS.hours: ${level(st, id, 'milling')}`);
p.traits[hands] = 0.5;
for (let i = 0; i < 400; i++) practise(st, id, 'building', SKILLS.hours / 800);
assert(near(level(st, id, 'building'), HALF, 1e-9), `the same in many small practices: ${level(st, id, 'building')}`);
// the gift, the teacher and the hours (Kim, 25 Dec), and no level past which nothing is learnt
{
  const s = structuredClone(st),
    home = s.households[0].members,
    [a, b] = home,
    clear = () => home.forEach((q) => delete s.pawns[q].skills),
    // level at smithing after `years` of `hours` a year, with this trait, beside a teacher kept at level `by` (0: none)
    lives = (x, hours, years, by) => {
      clear();
      const t0 = s.t;
      s.pawns[a].traits[hands] = x;
      for (let m = 0; m < years * 12; m++) {
        s.t = t0 + (m * YEAR) / 12;
        if (by) s.pawns[b].skills = { smithing: { level: by, at: s.t } }; // lint-allow: owner a test sets the skill
        practise(s, a, 'smithing', hours / 12);
      }
      const l = level(s, a, 'smithing');
      s.t = t0;
      return l;
    },
    word = (...x) => Skills.wordOf(lives(...x));
  const busy = 250, // the year of one who lives by the craft: about all a grown hand works (measured, populous small)
    side = 45; // a farmer's who weaves or pots beside the fields
  assert.strictEqual(word(0.5, busy, 20, 0), 'skilled', 'an ordinary full-time smith, never taught: skilled');
  assert.strictEqual(word(0.85, busy, 20, 0), 'expert', 'a gift alone does not make a master');
  assert(lives(0.85, side, 25, 0.8) < 0.7, 'nor a gift and a teacher without the hours');
  assert(lives(0.5, side, 25, 0.6) < 0.5, 'beside the fields an ordinary hand does not even become skilled');
  // a family that lives by its craft (Kim, 25 Dec): each generation taught by the last, with hands a little better than most
  const first = lives(0.6, busy, 25, 0),
    second = lives(0.6, busy, 25, first),
    third = lives(0.6, busy, 25, second);
  assert(first < 0.65 && second < third, 'each generation passes the last');
  assert(Skills.wordOf(third).endsWith('master'), `a master by the third generation: ${first}, ${second}, ${third}`);
  assert(Skills.wordOf(second) !== 'master', `not yet in the second: ${second}`);
  assert(
    lives(0.6, busy, 25, 0.8) < 0.875 && lives(0.95, 1.5 * busy, 25, 0.87) > 0.875,
    'a grand master is gifted too',
  );
  assert(word(0.5, 6000, 20, 0).endsWith('master'), 'no hard cap: any hand gets there with hours enough');
  // two beginners a little better than most side by side, no better hand about, do not raise each other to master
  clear();
  s.pawns[a].traits[hands] = 0.6;
  s.pawns[b].traits[hands] = 0.55;
  const start = s.t;
  for (let m = 0; m < 240; m++) {
    s.t = start + (m * YEAR) / 12;
    for (const q of [a, b]) practise(s, q, 'smithing', busy / 12);
  }
  assert(level(s, a, 'smithing') < 0.72 && level(s, b, 'smithing') < 0.72, 'two beginners do not make masters');
  s.t = start;
  // who teaches: the best of the household or of the task's hands that is better than the pupil
  clear();
  assert.strictEqual(Skills.teacherOf(s, a, 'smithing'), 0, 'nobody knows it');
  s.pawns[b].skills = { smithing: { level: 0.4, at: s.t } }; // lint-allow: owner a test sets the skill
  assert(
    near(Skills.teacherOf(s, a, 'smithing'), 0.4) && Skills.teacherOf(s, b, 'smithing') === 0,
    'one better than it',
  );
  practise(s, a, 'smithing', 1);
  assert(near(s.pawns[a].skills.smithing.taught, 0.4), 'an hour counts by how much better the teacher is');
  assert(Skills.teacherOf(s, a, 'smithing') < 0.4, 'less as the pupil comes nearer');
  assert(near(Skills.taughtOf(s, a, 'smithing'), 0.4 / (0.4 + SKILLS.taught)), 'taught, never wholly');
  practise(s, a, 'smithing', 60);
  assert(near(craftsOf(s, a)[0].taught, Skills.taughtOf(s, a, 'smithing')), 'the panel is told');
  s.pawns[a].household = null;
  delete s.pawns[a].skills;
  assert(
    Skills.teacherOf(s, a, 'smithing') === 0 && near(Skills.teacherOf(s, a, 'smithing', [a, b]), 0.4),
    'at one task',
  );
}
// a child of the house learns at the side of a hand better than it (VB-2257): the hand's hours at the child's rate, beside a teacher; not
// one under 7, nor one of 14, nor a child who knows the craft better, nor one of another house
{
  const s = tinyState(tinyWorld(Array(16).fill('.'.repeat(24)), { seed: 5 }), [{ at: [8, 8], farms: 2 }], { seed: 5 }),
    hh = s.households[0],
    a = hh.holder,
    q = hh.members.find((id) => id !== a),
    other = s.households[1].members.find((id) => id !== s.households[1].holder),
    pupil = s.pawns[q];
  s.pawns[a].skills = { smithing: { level: 0.7, at: s.t } }; // lint-allow: owner a test sets the skill
  const at = (age, id = q) => {
    s.pawns[id].born = s.t - age * YEAR;
    delete s.pawns[id].skills;
    Skills.learn(s, a, 'crafts', 'smithing', 10, [a]);
    return level(s, id, 'smithing');
  };
  assert.strictEqual(at(6), 0, 'under 7: nothing');
  const seven = at(7),
    thirteen = at(13);
  assert(seven > 0 && thirteen > seven, 'more the older it is');
  delete pupil.skills;
  practise(s, q, 'smithing', 10 * 0.9, [a]);
  assert(near(level(s, q, 'smithing'), thirteen, 1e-4), 'the hours at the child’s rate, taught');
  assert.strictEqual(at(14), 0, 'from 14 it works for itself');
  assert.strictEqual(at(10, other), 0, 'nor in another house');
  s.pawns[q].born = s.t - 10 * YEAR;
  pupil.skills = { smithing: { level: 0.9, at: s.t } }; // lint-allow: owner a test sets the skill
  Skills.learn(s, a, 'crafts', 'smithing', 10, [a]);
  assert(near(level(s, q, 'smithing'), 0.9), 'nor from one who knows less');
  // a second, lesser hand of the house at the same work teaches the child nothing more
  const second = hh.members.find((id) => id !== a && id !== q),
    alone = at(10);
  s.pawns[second].born = s.t - 30 * YEAR;
  s.pawns[second].skills = { smithing: { level: 0.5, at: s.t } }; // lint-allow: owner a test sets the skill
  Skills.learn(s, second, 'crafts', 'smithing', 10, [a, second]);
  assert(near(level(s, q, 'smithing'), alone), 'the best hand alone is watched');
}
// a line of gifted smiths who practise on purpose (Kim, 30 Dec 2026: a master barely within three generations): each child watches its parent
// from 7 to 13, then has the forge to 45, the parent going on at a third of the hours; 150 game hours a year is what a farm that puts all its smithing on one
// hand gave in play
{
  const s = tinyState(tinyWorld(Array(16).fill('.'.repeat(24)), { seed: 5 }), [{ at: [8, 8], farms: 1 }], { seed: 5 }),
    home = s.households[0].members,
    [a, b] = home,
    best = (gift, hours) => {
      const tops = [];
      let parent; // its smithing at 33, as its child turns 7
      for (const q of home) delete s.pawns[q].skills;
      for (const q of [a, b]) s.pawns[q].traits[hands] = gift;
      for (let g = 0; g < 3; g++) {
        const t0 = s.t;
        s.pawns[a].skills = parent && { smithing: { ...parent, at: t0 } }; // lint-allow: owner a test sets the skill
        s.pawns[b].skills = undefined; // lint-allow: owner a test sets the skill
        s.pawns[a].born = t0 - 33 * YEAR;
        s.pawns[b].born = t0 - 7 * YEAR;
        let top = 0,
          next;
        for (let m = 0; m < 38 * 12; m++) {
          s.t = t0 + (m * YEAR) / 12;
          const own = g === 0 || m >= 7 * 12;
          if (g > 0) Skills.learn(s, a, 'crafts', 'smithing', ((own ? 0.3 : 1) * hours) / 12, []);
          if (own) Skills.learn(s, b, 'crafts', 'smithing', hours / 12, []);
          top = Math.max(top, level(s, b, 'smithing'));
          if (m === 26 * 12) next = s.pawns[b].skills.smithing;
        }
        parent = next;
        tops.push(top);
        s.t = t0;
      }
      return tops;
    },
    master = SKILLS.words.find(([, w]) => w === 'master')[0],
    line = best(0.85, 150);
  assert(line[1] < master && line[2] > master && line[2] < master + 0.03, `barely, in the third: ${line}`);
  assert(best(0.5, 150)[2] < 0.7, 'an ordinary line does not get there');
  assert(best(0.85, 60)[2] < 0.625, 'nor a gifted one that forges only what is ordered');
}
// a gifted hand (the trait at 1) learns SKILLS.gift times as fast
p.traits[hands] = 1;
practise(st, id, 'pottery', SKILLS.hours / 2 / SKILLS.gift);
assert(near(level(st, id, 'pottery'), HALF), 'a gifted hand learns faster');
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
// the closed-form estimate: what more hours would bring milling to, writing nothing, is what they bring it to
const m0 = JSON.stringify(p.skills.milling),
  ahead = Skills.grownBy(st, id, 'milling', 100);
assert(ahead > level(st, id, 'milling') && JSON.stringify(p.skills.milling) === m0, 'grownBy reads, in closed form');
{
  const s = structuredClone(st);
  practise(s, id, 'milling', 100);
  assert(near(level(s, id, 'milling'), ahead), 'and says what the hours bring');
}
assert.deepStrictEqual(
  [0, 0.13, 0.25, 0.4, 0.5, 0.7, 0.75, 1].map(Skills.wordOf),
  ['untrained', 'novice', 'able', 'practised', 'skilled', 'expert', 'master', 'grand master'],
  'the scale of eight steps',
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
assert.deepStrictEqual(back.pawns[id].practice, p.practice, 'and the practice at the other work');
// a save from before the practice loads with its years', and learns on
const bents = data.state.pawns.map((q) => q.skill.slice(0, 11));
for (const q of data.state.pawns) {
  delete q.practice;
  q.skill.length = 11; // nor the smith's work
}
const older = Sim.load(w, data);
assert(
  older.pawns.every((q) => q.practice),
  "an older save's pawns have their years' practice",
);
assert.deepStrictEqual(
  older.pawns.map((q) => q.skill.slice(0, 11)),
  bents,
  'and the bents they had',
);
assert(
  older.pawns.every((q) => q.skill.length === 12),
  'with the one missing',
);
{
  const was = Skills.practiceOf(older, id, 'tilling');
  Skills.learn(older, id, 'tilling', undefined, 50, []);
  assert(Skills.practiceOf(older, id, 'tilling') > was, 'and learn on');
}
// a run: the forced state put back, a month of work; those who worked a craft hold it, and the invariants hold
p.traits = traits0;
delete p.skills;
Sim.advance(st, 24 * 30);
const learnt = st.pawns.filter((q) => q.skills).length;
assert.deepStrictEqual(checkState(st), [], 'invariants');
console.log(
  `crafts ok: the gift, the teacher and the hours, a tenth a year, the rate 0.6 to 1.9, the words, a save; ${learnt} pawns practised a craft in a month`,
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
  // a name gone under a fifth is gone: it takes a third again, not a fifth
  const q2 = { t: 10 * YEAR, pawns: [{}] };
  worked(q2, 0, 100, 'smithing');
  worked(q2, 0, 401, null);
  worked(q2, 0, 1, 'smithing');
  assert.strictEqual(occupation(q2, q2.pawns[0]), null, 'a dropped name does not come back at a fifth');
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

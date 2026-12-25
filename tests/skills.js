// @suite fast
// Time taken from causes (VB-475): a pawn's skill at each type of work (sim/skills, from the stream `traits`), the mishap drawn at a work
// leg's start (the stream `mishap`), and reaping's and threshing's hours by the crop's size (sim/fieldwork). On a tiny farm at seed 7.
const assert = require('assert'),
  VB = require('../src/load.js'),
  Sim = VB.sim;
const Skills = VB['sim/skills'],
  { SKILL, paceOf, legPace, skillOf } = Skills;
const { TRAITS, YEAR } = VB['sim/rules'],
  { CROPS } = VB['sim/crops'];
const { KINDS } = VB['sim/kinds'];
const { standing } = VB['sim/fields'];
const { SYSTEMS } = VB['sim/rng'];
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const { checkState } = require('./lib/invariants.js');
const near = (a, b, e = 1e-9) => Math.abs(a - b) < e;

// ---- the rule ----
assert(SYSTEMS.includes('mishap'), 'a stream of its own');
// skill alone moves the rate 0.9 to 1.1 (no mishap: u = 0), the norm at the middle
assert(near(paceOf(0, 0) * Skills.NORM, 0.9) && near(paceOf(1, 0) * Skills.NORM, 1.1), 'skill: 0.9 to 1.1');
// the most a mishap takes: a fifth at skill 0, a twentieth at skill 1
assert(
  near(1 - paceOf(0, 1) / paceOf(0, 0), 0.2) && near(1 - paceOf(1, 1) / paceOf(1, 0), 0.05),
  'a mishap: a fifth to a twentieth',
);
// a hand of middling skill averages the norm: the mean draw (fix 0.5) gives exactly 1, and the mean over the draws too
assert(near(paceOf(0.5, 0.5), 1), 'the middle at the mean mishap is the norm');
let sum = 0;
for (let i = 0; i < 1000; i++) sum += paceOf(0.5, (i + 0.5) / 1000);
assert(near(sum / 1000, 1, 1e-6), `the middle averages the norm: ${sum / 1000}`);

// ---- a state: every pawn has its skills, drawn and kept ----
const w = tinyWorld(Array.from({ length: 18 }, () => '.'.repeat(24)));
const st = tinyState(w, [{ at: [8, 8], farms: 1, sizes: [6] }], { seed: 7 });
for (const p of st.pawns) {
  assert(Array.isArray(p.skill) && p.skill.length === SKILL.types.length, `pawn ${p.id} has a skill a type`);
  assert(
    p.skill.every((x) => x >= TRAITS.bounds[0] && x <= TRAITS.bounds[1]),
    `pawn ${p.id}'s skills within bounds`,
  );
}
const skills = st.pawns.flatMap((p) => p.skill);
assert(new Set(skills).size > skills.length / 2, 'drawn, not all alike');
assert.strictEqual(skillOf(st, 0, 'no such type'), 0.5, 'a type not listed reads the middle');
// ---- family gifts (VB-2248): a type's skill is its trait and the pawn's own bent ----
const T = VB['sim/traits'];
assert.strictEqual(SKILL.trait.length, SKILL.types.length, 'a trait a type');
for (const k of Object.keys(KINDS))
  assert(!KINDS[k].type || SKILL.types.includes(KINDS[k].type), `${k}: its type ${KINDS[k].type} names a trait`);
assert(
  SKILL.trait.every((k) => T.IDX[k] !== undefined),
  'each a trait there is',
);
{
  const p = st.pawns[0],
    kept = [p.traits, p.skill],
    at = (type, trait, bent) => {
      const i = SKILL.types.indexOf(type);
      p.traits = kept[0].slice();
      p.skill = kept[1].slice();
      p.traits[T.IDX[SKILL.trait[i]]] = trait;
      p.skill[i] = bent;
      return paceOf(skillOf(st, p.id, type), 0.5);
    };
  for (const type of SKILL.types) {
    assert(near(at(type, 0.5, 0.5), 1), `${type}: a middling hand works at the norm`);
    const gifted = at(type, 0.8, 0.5);
    assert(gifted > 1.05 && gifted < 1.1, `${type}: a gifted hand is faster before any practice (${gifted})`);
    assert(at(type, 0.5, 0.8) > 1 && at(type, 0.5, 0.8) < gifted, `${type}: its own bent counts, for less`);
    const [lo, hi] = [at(type, 0.02, 0.02), at(type, 0.98, 0.98)];
    assert(lo >= paceOf(0, 0.5) && hi <= paceOf(1, 0.5), `${type}: within the scale at the bounds`);
  }
  [p.traits, p.skill] = kept;
}
// a child's skill follows its parents', and skill spreads as a trait does: 300 births to drawn couples, read at every type
{
  const n = 300,
    kin = structuredClone(st),
    [f, m, c] = kin.pawns.map((p) => p.id),
    mean = (a) => a.reduce((x, y) => x + y, 0) / a.length,
    mid = [],
    kid = [];
  Object.assign(kin.pawns[c], { father: f, mother: m });
  for (let i = 0; i < n; i++) {
    for (const id of [f, m]) {
      kin.pawns[id].traits = kin.pawns[id].traits.map(() => T.pass(kin, 0.5, 0));
      Skills.born(kin, id);
    }
    T.born(kin, c);
    Skills.born(kin, c);
    for (const type of SKILL.types) {
      mid.push((skillOf(kin, f, type) + skillOf(kin, m, type)) / 2);
      kid.push(skillOf(kin, c, type));
    }
  }
  const [mm, mk] = [mean(mid), mean(kid)],
    slope = mean(mid.map((x, i) => (x - mm) * (kid[i] - mk))) / mean(mid.map((x) => (x - mm) ** 2)),
    spread = Math.sqrt(mean(kid.map((x) => (x - mk) ** 2)));
  assert(near(slope, SKILL.gift ** 2 * TRAITS.b.aptitudes, 0.12), `a child follows its parents: ${slope}`);
  assert(near(spread, TRAITS.sd, 0.02) && near(mk, 0.5, 0.02), `spread ${spread} around ${mk}`);
}
// ---- practice (VB-2254): every type is learnt by the hours worked at it, as far as its trait leads ----
{
  const { PRACTICE, SKILLS, practiceOf, learn, learntRate } = Skills,
    s = structuredClone(st),
    id = s.pawns[0].id,
    p = s.pawns[id],
    i = SKILL.types.indexOf('tilling'),
    // the pace at tilling after 15 years at the usual hours, of a pawn born with this trait and a middling bent
    grownTo = (trait, years) => {
      p.traits[T.IDX.body] = trait;
      Skills.born(s, id);
      p.skill[i] = 0.5;
      const t0 = s.t;
      for (let y = 0; y < years; y++) {
        s.t = t0 + y * YEAR;
        learn(s, id, 'tilling', undefined, PRACTICE.half[i] * PRACTICE.usual, []);
      }
      const r = {
        l: practiceOf(s, id, 'tilling'),
        pace: paceOf(skillOf(s, id, 'tilling'), 0.5) * learntRate(s, id, 'tilling'),
      };
      s.t = t0;
      return r;
    };
  assert.strictEqual(PRACTICE.half.length, SKILL.types.length, 'half a type');
  const fresh = grownTo(0.5, 0),
    [young, prime, gifted] = [grownTo(0.5, 3), grownTo(0.5, 15), grownTo(0.8, 15)];
  assert(fresh.l === 0 && near(fresh.pace, PRACTICE.rate[0]), 'a new hand is the slowest');
  assert(young.pace > 0.92 && prime.pace > young.pace, `quick at first: ${young.pace}, then ${prime.pace}`);
  assert(near(prime.pace, 1, 0.05), `an ordinary hand in its prime works at about the norm: ${prime.pace}`);
  const more = gifted.pace / prime.pace;
  assert(more >= 1.1 && more <= 1.17, `a gifted hand in its prime about 10 to 15% faster: ${more}`);
  assert(prime.pace / fresh.pace > more, 'practice matters more than the gift');
  assert(prime.l < SKILLS.cap[0] + (SKILLS.cap[1] - SKILLS.cap[0]) * 0.5, 'never past what its trait leads to');
  delete p.practice;
  assert(near(learntRate(s, id, 'tilling'), 1), 'no record reads the norm');
  // a placed pawn has its years' practice, a child of 8 none
  const grownup = st.pawns.find((q) => q.age >= 30),
    small = st.pawns.find((q) => q.age < 9);
  assert(practiceOf(st, grownup.id, 'tilling') > 0.2, 'a grown hand has practised');
  assert(!small || practiceOf(st, small.id, 'tilling') < 0.1, 'a small child has not');
}
// the leg's pace: drawn from the stream `mishap` only, which advances once a leg; forced with fix
const before = JSON.stringify(st.rng);
const p0 = st.pawns[0].id;
st.rng.mishap.fix = 0.5;
assert.strictEqual(
  legPace(st, p0, 'harvest'),
  Math.round(paceOf(skillOf(st, p0, 'harvest'), 0.5) * 1000) / 1000,
  'the pace by skill and draw',
);
delete st.rng.mishap.fix;
assert.strictEqual(JSON.stringify(st.rng), before, 'a forced draw moves no stream');
legPace(st, p0, 'harvest');
const after = JSON.parse(JSON.stringify(st.rng)),
  was = JSON.parse(before);
for (const k of Object.keys(was))
  if (k !== 'mishap') assert.deepStrictEqual(after[k], was[k], `stream ${k} untouched by a mishap`);
assert.notDeepStrictEqual(after.mishap, was.mishap, 'the mishap stream advances');

// ---- the crop's size: reaping and threshing by the crop over a normal crop, within a half and one and a half ----
const f = st.farmsteads[0],
  hh = st.households[f.household],
  fd = f.fields[0];
const reapRule = KINDS.reap.available,
  threshRule = KINDS.thresh.available;
const posted = (rule, at) => {
  const out = [];
  rule(st, hh, at, VB['sim/rules'].cal(st.t), (key, site, extra) => out.push(extra), f);
  return out[0];
};
Object.assign(fd, { stage: 'ripe', crop: 'barley', inherent: 1, nutrients: 1, tilth: 0, weedMiss: 0, weedOpen: false });
const normal = standing(st, fd);
const hReap = posted(reapRule, fd).hours;
assert(
  near(hReap, Math.round(CROPS.barley.hours.reap * Math.min(1.5, Math.max(0.5, normal / CROPS.barley.yield)))),
  `reaping a crop of ${normal}: ${hReap} hours`,
);
fd.inherent = 0.2; // a crop a fifth of normal: half the hours, no less
assert.strictEqual(
  posted(reapRule, fd).hours,
  Math.round(CROPS.barley.hours.reap * 0.5),
  'a poor crop: at least half the hours',
);
fd.inherent = 3; // a crop thrice normal: one and a half the hours, no more
assert.strictEqual(
  posted(reapRule, fd).hours,
  Math.round(CROPS.barley.hours.reap * 1.5),
  'a great crop: at most one and a half',
);
fd.inherent = 1;
// threshing: the sheaves first in the barn, one field's crop
hh.unthreshed = [CROPS.barley.yield * 1.2];
assert.strictEqual(
  posted(threshRule, f).hours,
  Math.round(CROPS.barley.hours.thresh * 1.2),
  'threshing a crop a fifth over normal',
);
hh.unthreshed = [];
assert.strictEqual(posted(threshRule, f), undefined, 'nothing to thresh: no task');

// ---- run: hands at work carry their pace, within its bounds; the invariants hold ----
Sim.advance(st, 24 * 30);
const paces = st.agents.filter((a) => a.pace !== undefined).map((a) => a.pace);
assert(paces.length > 0, 'hands at work have a pace');
assert.deepStrictEqual(checkState(st), [], 'invariants');
console.log(
  `skills ok: the rule, the draws, the crop's size, ${paces.length} hands with a pace (${Math.min(...paces)} to ${Math.max(...paces)})`,
);

// @sys sim/skills [kernel]: a pawn's skill at each type of work (VB-475; VB-2248: from its trait and a bent of its own) and
import * as VB from '../vb.ts';
import type { Craft, Pawn, State } from '../types.ts';
import { YEAR } from './rules.ts';
import { next as rnd } from './rng.ts';
import { pass, of as traitOf } from './traits.ts';
import { stage, ageOf, AGES } from './ages.ts';
import { pupilOf } from './fosterlings.ts';
import { workRate } from './roles.ts';
// The pawn fields this module owns, declared beside their code (the shared record is src/types.ts's Pawn; TypeScript merges them).
declare module '../types.ts' {
  interface Pawn {
    skill: number[];
    skills?: any;
    practice?: { at: number; by: number[] };
  }
}
// at each craft (VB-360: learnt by doing, faster with aptitude, fading unused, read in closed form), and what they do to a hand's rate:
// skill speeds the work, and a mishap drawn at a work leg's start (the stream `mishap`) slows it, less for a skilled hand; a hand of
// middling skill works at the norm on average; a craft's level multiplies the rate from a novice's to a master's.

// @state pawn.skill (VB-475): the pawn's own bent for each type of work, in the order of SKILL.types (an array, to keep the save small),
//   each to a thousandth within TRAITS.bounds (0.5 the middle); drawn from the stream `traits` around the middle, as a placed pawn's
//   temperament is (Traits.pass), at birth (born, after its traits) and at seed for those a scenario places (seedSkills); it does not
//   change. Its skill is this and its trait together (skillOf; VB-2248). A pawn without it reads the middle. Written only here.
// The tunables (Kim, 15 Nov: variation in the time taken has a cause, and is small):
//   types: the types of work a kind declares (`type`, sim/kinds; the keys ROLES rank in sim/roles), in a fixed order: the save's;
//   trait: the trait each type rests on (Kim, 25 Dec: family gifts), in the order of types; gift: its weight, the pawn's own bent taking
//   √(1 − gift²), so skill spreads as a trait does (TRAITS.sd) and a child's follows its parents' mean by gift² × TRAITS.b.aptitudes;
//   rate: a hand's rate is multiplied by rate[0] at skill 0 to rate[1] at skill 1, linearly (1 at the middle);
//   mishap: the most a mishap lowers a leg's rate by, mishap[0] at skill 0 to mishap[1] at skill 1, linearly; the draw is uniform
//   between 0 and that most, so it lowers the rate by half of it on average. A hand at the middle skill averages the norm: the rate is
//   divided by what the mean mishap leaves at the middle (norm), so a mishap is a cause of spread, not of a slower village.
const SKILL = Object.freeze({
  types: Object.freeze([
    'workday',
    'duty',
    'tilling',
    'tending',
    'harvest',
    'threshing',
    'wood',
    'upkeep',
    'household',
    'husbandry',
    'foraging',
    'herding',
    'crafts',
  ]),
  trait: Object.freeze([
    'body', // workday
    'body', // duty
    'body', // tilling
    'husbandry', // tending
    'body', // harvest
    'body', // threshing
    'body', // wood
    'hands', // upkeep
    'hands', // household
    'husbandry', // husbandry
    'wits', // foraging
    'husbandry', // herding
    'hands', // crafts (the smith's)
  ]),
  gift: 0.8,
  rate: Object.freeze([0.9, 1.1]),
  mishap: Object.freeze([0.2, 0.05]),
});
// @tunable SKILLS (VB-360; design.md, Goods, production and animals, The mill and the loom: Skills; slice 6's plan, VB-185):
//   crafts: the crafts a pawn can learn (the declared cap of pawn.skills; a job kind names its craft as `craft`, sim/kinds);
//   hours, slow: an hour's practice at level l adds 1 / hours x (1 - l) to the power of `slow`: the higher, the slower, with no level past
//   which nothing is learnt (Kim, 25 Dec: no hard caps); where a year's gain is no more than its fade, a hand stays about where it is;
//   hours is one number for every craft (Kim, 25 Dec: a master at a few hours a year is too generous): a grown hand works about 260 hours
//   a year at everything (measured, populous small), so mastery asks for a gift, a teacher and about half of one's working life;
//   slow is [never taught, wholly taught], linear between by what one has been taught;
//   fade: the share of its level a craft loses a year unused (in closed form from the time it was last practised);
//   idle: what an hour of practice for its own sake at home (the pastime `practise`) counts for beside an hour of work: a hand learns by
//   what it makes, and at the full count idle hours were more than the work's (building 5,130 a year against 2,106) and made masters;
//   rate: what a craft's level makes of a hand's rate, at level 0, 0.5 (skilled) and 1, linear between: past skilled each step gives more
//   (Kim, 25 Dec: a master is both faster and better, at the top twice a skilled hand's pace);
//   gift: how many times faster than a middling hand one learns at the trait's 1 (at its 0 as many times slower; the trait a craft reads is
//   `aptitude`: hands for the crafts of the hands, body for heavy work);
//   taught: what makes a pawn half taught, twice it two thirds, and so on: hours beside a teacher, each times how much better it is, so
//   that two beginners teach each other next to nothing and the best teacher has the most to give. A gift, a teacher and the hours
//   together make a master (Kim, 25 Dec); any alone seldom does;
//   shown: the level from which the pawn panel lists a craft; words: the fixed scale (Kim, 18 Nov, VB-1123: an absolute
//   standard; 25 Dec: more named levels), each [the level from which it holds, its word], in eighths: two to each of the panel's four pips.
const SKILLS = Object.freeze({
  crafts: Object.freeze([
    'spinning',
    'weaving',
    'smelting',
    'smithing',
    'pottery',
    'building',
    'milling',
    'stonework',
    'casting',
  ] as const),
  hours: 450,
  slow: Object.freeze([3, 1.1]),
  fade: 0.1,
  idle: 0.25,
  rate: Object.freeze([0.6, 0.95, 1.9]),
  gift: 3.7,
  taught: 15,
  aptitude: Object.freeze<Partial<Record<string, string>>>({ smelting: 'body', milling: 'body', stonework: 'body' }),
  shown: 0.125,
  words: Object.freeze([
    Object.freeze([0, 'untrained'] as const),
    Object.freeze([0.125, 'novice'] as const),
    Object.freeze([0.25, 'able'] as const),
    Object.freeze([0.375, 'practised'] as const),
    Object.freeze([0.5, 'skilled'] as const),
    Object.freeze([0.625, 'expert'] as const),
    Object.freeze([0.75, 'master'] as const),
    Object.freeze([0.875, 'great master'] as const),
  ]),
});
// @tunable PRACTICE (Kim, 25 Dec: all work is learnt by practice): a pawn's practice at each type of work without a craft, 0 to 1:
//   hours: as SKILLS.hours, by type in the order of SKILL.types: about six years of a grown hand's usual hours at it (measured, populous
//   small), so each type is learnt in the first years of grown work; slow: as SKILLS.slow, one for all, as it is learnt at home; usual: the
//   share of `hours` a grown hand works a year; fade: the share lost a year;
//   rate: what it makes of a hand's rate, at 0 and at 1; from: the age a placed pawn is reckoned to have practised from, at the usual hours.
const PRACTICE = Object.freeze({
  hours: Object.freeze([
    30, // workday
    30, // duty
    300, // tilling
    30, // tending
    240, // harvest
    120, // threshing
    190, // wood
    130, // upkeep
    420, // household
    100, // husbandry
    105, // foraging
    90, // herding
    30, // crafts (each kind of it names its craft, which is what is learnt)
  ]),
  slow: 1.5,
  usual: 1 / 6,
  fade: 0.1,
  rate: Object.freeze([0.8, 1.2]),
  from: 10,
});
const CRAFT = Object.freeze(Object.fromEntries(SKILLS.crafts.map((k) => [k, true])));
const IDX = Object.freeze(Object.fromEntries(SKILL.types.map((k, i) => [k, i])));
const MIDDLE = 0.5,
  lerp = (ab: typeof SKILL.rate, s: number) => ab[0] + (ab[1] - ab[0]) * s;
// the most a mishap takes at skill s, and what the mean mishap leaves of the rate at the middle skill
const mostOf = (s: number) => lerp(SKILL.mishap, s),
  NORM = 1 - mostOf(MIDDLE) / 2;
// ---- the draw ----
// The pawn's own bents, one draw of the stream `traits` a type, in the order of SKILL.types; those it has already (a save from before a
// type was added) stay.
function draw(st: State, id: number) {
  const has = st.pawns[id].skill || [],
    t = SKILL.types.map((_, i) => has[i] ?? pass(st, MIDDLE, 0));
  st.pawns[id].skill = t;
  return t;
}
// A child born (sim/births, after its traits): its bents, and no practice.
function born(st: State, id: number) {
  st.pawns[id].practice = { at: st.t, by: SKILL.types.map(() => 0) };
  st.pawns[id].skill = [];
  return draw(st, id);
}
// Every pawn without skills gets them, in id order (sim/scenarios, after the traits: those a scenario places, the living and the dead),
// and the practice of its years at the usual hours: each year's hours close the same share of the gap, and the fade takes its own.
function seedSkills(st: State) {
  for (const p of st.pawns) {
    if (!p.skill || p.skill.length !== SKILL.types.length) draw(st, p.id);
    if (p.practice) continue;
    const years = Math.min(60, Math.max(0, p.age - PRACTICE.from)),
      by = SKILL.types.map((type, i) => {
        let l = 0;
        for (let y = 0; y < years; y++)
          l = grown(
            st,
            p.id,
            traitFor(type),
            l * (1 - PRACTICE.fade),
            PRACTICE.usual * PRACTICE.hours[i],
            PRACTICE.hours[i],
            PRACTICE.slow,
          );
        return l;
      });
    p.practice = { at: st.t, by };
  }
}
// ---- read ----
const OWN = Math.sqrt(1 - SKILL.gift * SKILL.gift);
// The pawn's skill at a type of work, 0 to 1: the middle, its trait's gift and its own bent; a type not in SKILL.types reads the middle.
function skillOf(st: State, id: number, type: string) {
  const t = st.pawns[id].skill,
    i = IDX[type];
  if (i === undefined) return MIDDLE;
  const gift = SKILL.gift * (traitOf(st, id, SKILL.trait[i]) - MIDDLE),
    s = MIDDLE + gift + (t ? OWN * ((t[i] ?? MIDDLE) - MIDDLE) : 0);
  return s < 0 ? 0 : s > 1 ? 1 : s;
}
// What skill s and a mishap's draw u (in [0, 1)) make of a hand's rate over a leg: skill's multiplier, lowered by the mishap, over the norm.
const paceOf = (s: number, u: number) => (lerp(SKILL.rate, s) * (1 - u * mostOf(s))) / NORM;
// A work leg begins (sim/agents): the hand's pace at a type of work for the leg, its mishap drawn now from the stream `mishap`; to a
// thousandth, so the save stays small.
const legPace = (st: State, id: number, type: string) =>
  Math.round(paceOf(skillOf(st, id, type), rnd(st.rng.mishap)) * 1000) / 1000;
// ---- crafts, learnt by doing (VB-360) ----
// @state pawn.skills (VB-360): the pawn's crafts practised, {[craft]: {level, at, taught}}: the level (0 to 1) when it was last set, the
//   game hour it was set, and the hours practised beside a teacher, each times how much better it was (absent for none); only crafts of
//   SKILLS.crafts; absent until the pawn first practises one (it then reads 0 at every craft). The level
//   now is read in closed form (level): no yearly pass. Written only here (practise).
// The pawn's level at a craft now: its stored level, less SKILLS.fade of itself a year since it was set.
function level(st: State, id: number, craft: string) {
  const k = st.pawns[id].skills,
    s = k && k[craft];
  if (!s) return 0;
  const years = (st.t - s.at) / YEAR;
  return years > 0 ? s.level * Math.pow(1 - SKILLS.fade, years) : s.level;
}
// Where so many hours of practice take level l, by the pawn's trait `name`, the hours of the work (SKILLS.hours, PRACTICE.hours) and
// how much slower each step is than the last (`slow`, over 1): the gain an hour of SKILLS.hours, summed in closed form.
function grown(st: State, id: number, name: string, l: number, hours: number, full: number, slow: number) {
  const speed = Math.pow(SKILLS.gift, 2 * traitOf(st, id, name) - 1),
    q = slow - 1;
  return 1 - Math.pow(Math.pow(1 - l, -q) + (q * speed * hours) / full, -1 / q);
}
// The trait a craft is learnt by: hands, or body for heavy work.
const craftTrait = (craft: string) => SKILLS.aptitude[craft] || 'hands';
// The hours pawn id has practised a craft beside a teacher, and how far that makes it taught, 0 to 1: never wholly.
const taughtHours = (st: State, id: number, craft: string): number => st.pawns[id].skills?.[craft]?.taught ?? 0;
const taughtOf = (st: State, id: number, craft: string) => {
  const h = taughtHours(st, id, craft);
  return h / (h + SKILLS.taught);
};
// How much better pawn id's teacher at a craft is than it now, 0 for none: the best of its household and of those at its task, living.
function teacherOf(st: State, id: number, craft: string, fellows: readonly number[] = []) {
  const own = level(st, id, craft),
    h = st.pawns[id].household;
  let best = 0;
  for (const who of [fellows, h === null ? [] : st.households[h].members])
    for (const q of who) if (q !== id && st.pawns[q].alive) best = Math.max(best, level(st, q, craft));
  return Math.max(0, best - own);
}
// Hours of practice at a craft (sim/work, as a craft's task is reckoned): the level read now rises (grown).
// What so many hours of practice from now would bring the pawn's level to, in closed form, writing nothing (plan mode's estimate, VB-1123).
const grownBy = (st: State, id: number, craft: string, hours: number) =>
  grown(
    st,
    id,
    craftTrait(craft),
    level(st, id, craft),
    Math.max(0, hours),
    SKILLS.hours,
    lerp(SKILLS.slow, taughtOf(st, id, craft)),
  );
// What so many hours a year beside a teacher of that level would bring it to in so many years, writing nothing, year by year as it would go
// (sim/fostering's word): learnt while it is below the teacher, never past it, and faded each year.
function taughtBy(st: State, id: number, craft: string, hours: number, years: number, teacher: number) {
  let l = level(st, id, craft),
    taught = taughtHours(st, id, craft);
  for (let y = 0; y < years; y++) {
    l *= 1 - SKILLS.fade;
    if (l >= teacher) continue;
    taught += hours * (teacher - l);
    l = Math.min(
      teacher,
      grown(st, id, craftTrait(craft), l, hours, SKILLS.hours, lerp(SKILLS.slow, taught / (taught + SKILLS.taught))),
    );
  }
  return l;
}
function practise(st: State, id: number, craft: string, hours: number, fellows: readonly number[] = []) {
  if (!CRAFT[craft] || !(hours > 0)) return;
  const p = st.pawns[id],
    taught = taughtHours(st, id, craft) + hours * teacherOf(st, id, craft, fellows),
    l = grownBy(st, id, craft, hours),
    k = p.skills || (p.skills = {});
  k[craft] = taught > 0 ? { level: l, at: st.t, taught } : { level: l, at: st.t };
}
// ---- all other work, learnt by doing (VB-2254) ----
// @state pawn.practice (VB-2254): the pawn's practice at each type of work, {at, by}: by the levels (0 to 1) in the order of SKILL.types as
//   they stood at game hour at; read in closed form (practiceOf), less PRACTICE.fade of itself a year since. None at birth (born), its
//   years' at seed (seedSkills); raised as its work is reckoned (practiseType). Written only here.
const traitFor = (type: string) => SKILL.trait[IDX[type]];
const kept = (st: State, at: number) => (st.t > at ? Math.pow(1 - PRACTICE.fade, (st.t - at) / YEAR) : 1);
// The pawn's practice at a type of work now; the level that works at the norm for a pawn without the record or a type not listed.
const USUAL = (1 - PRACTICE.rate[0]) / (PRACTICE.rate[1] - PRACTICE.rate[0]);
function practiceOf(st: State, id: number, type: string) {
  const p = st.pawns[id].practice,
    l = p && p.by[IDX[type]];
  return p && l !== undefined ? l * kept(st, p.at) : USUAL;
}
// Hours of work at a type (sim/work, as a task with no craft is reckoned): as at a craft, by the type's trait and PRACTICE.hours.
function practiseType(st: State, id: number, type: string, hours: number) {
  const p = st.pawns[id].practice,
    i = IDX[type];
  if (!p || i === undefined || !(hours > 0)) return;
  const k = kept(st, p.at);
  if (k < 1) for (let n = 0; n < p.by.length; n++) p.by[n] *= k;
  p.at = Math.max(p.at, st.t);
  p.by[i] = grown(st, id, traitFor(type), p.by[i], hours, PRACTICE.hours[i], PRACTICE.slow);
}
// Hours worked at a kind of work beside `fellows` (the task's hands): at its craft where it names one, else at its type.
const learn = (
  st: State,
  id: number,
  type: string,
  craft: string | undefined,
  hours: number,
  fellows: readonly number[],
) => {
  if (!craft) return practiseType(st, id, type, hours);
  practise(st, id, craft, hours, fellows);
  helpers(st, id, craft, hours);
};
// The children of a house (7 to 13, sim/ages) who know a craft less than its best hand learn it at that hand's side (VB-2257; Kim, 25 Dec
// 2026): the same hours at the child's rate (sim/roles CHILD), beside a teacher. They make nothing, and spend no hours of their own. The
// same for a child of the house and one sent there to learn (docs/plans/VB-2249.md).
VB.counter('craftWatched', 'Times a child learnt a craft at the side of a hand of its house (sim/skills, VB-2257)');
// Who watches the best hand of its house at a craft: a child, and one of 14 to 17 sent there to learn it (sim/fostering), at the rate of 13.
const watches = (st: State, p: Pawn, craft: string) =>
  stage(st, p) === 'child' || (stage(st, p) === 'youth' && pupilOf(st, p.id, craft));
function helpers(st: State, id: number, craft: string, hours: number) {
  const h = st.pawns[id].household;
  if (h === null || !CRAFT[craft]) return;
  if (teacherOf(st, id, craft) > 0) return; // they watch the best hand of the house alone, so two at one craft do not teach twice
  for (const q of st.households[h].members) {
    const p = st.pawns[q];
    if (q === id || !p.alive || !watches(st, p, craft) || level(st, q, craft) >= level(st, id, craft)) continue;
    VB.count.craftWatched++;
    practise(st, q, craft, hours * workRate('child', Math.min(ageOf(st, p), AGES.youth - 1)), [id]);
  }
}
// What practice makes of a hand's rate at a kind of work: its craft's level, or its practice at the type.
const learntRate = (st: State, id: number, type: string, craft: string | undefined) =>
  craft ? craftRate(level(st, id, craft)) : lerp(PRACTICE.rate, practiceOf(st, id, type));
// What a craft's level makes of a hand's rate: SKILLS.rate, in a straight line between its three.
const craftRate = (l: number) => {
  const [low, mid, top] = SKILLS.rate;
  return l <= 0.5 ? low + (mid - low) * 2 * l : mid + (top - mid) * (2 * l - 1);
};
// The pawn's word for a level on the fixed scale.
function wordOf(l: number) {
  let word = SKILLS.words[0][1];
  for (const [at, w] of SKILLS.words) if (l >= at) word = w;
  return word;
}
// The craft pawn id is best at, or null where it has practised none.
function bestCraft(st: State, id: number) {
  let best: string | null = null,
    at = 0;
  for (const k of SKILLS.crafts) {
    const l = level(st, id, k);
    if (l > at) [best, at] = [k, l];
  }
  return best;
}
type CraftLevel = { craft: Craft; level: number; word: string; trait: string; taught: number };
// The pawn's crafts at SKILLS.shown or above, each {craft, level, word, trait, taught}, in the order of SKILLS.crafts (the pawn panel).
function craftsOf(st: State, id: number) {
  const out: CraftLevel[] = [];
  if (!st.pawns[id].skills) return out;
  for (const c of SKILLS.crafts) {
    const l = level(st, id, c);
    if (l >= SKILLS.shown)
      out.push({ craft: c, level: l, word: wordOf(l), trait: craftTrait(c), taught: taughtOf(st, id, c) });
  }
  return out;
}
// A work leg begins (sim/agents): the hand's pace for the leg at a type of work, with its mishap drawn now from the stream `mishap`,
// times what practice makes of it (learntRate); to a thousandth, so the save stays small.
const workPace = (st: State, id: number, type: string, craft: string | undefined) =>
  Math.round(legPace(st, id, type) * learntRate(st, id, type, craft) * 1000) / 1000;
// A save from before a pawn's practice, or from before the smith's work was a type, loads with its years' practice and its bents.
VB.migration(45, seedSkills);
// The pace pawn id works a type at, at the mean mishap: its gift and its practice.
const paceFor = (st: State, id: number, type: string) =>
  paceOf(skillOf(st, id, type), 0.5) * learntRate(st, id, type, undefined);
export {
  craftTrait,
  taughtBy,
  SKILL,
  SKILLS,
  PRACTICE,
  NORM,
  born,
  seedSkills,
  skillOf,
  paceOf,
  paceFor,
  legPace,
  level,
  grownBy,
  practise,
  teacherOf,
  taughtOf,
  practiceOf,
  learn,
  learntRate,
  craftRate,
  wordOf,
  craftsOf,
  bestCraft,
  workPace,
};

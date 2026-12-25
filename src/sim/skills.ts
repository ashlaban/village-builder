// @sys sim/skills [kernel]: a pawn's skill at each type of work (VB-475; VB-2248: from its trait and a bent of its own) and
import type { Craft, State } from '../types.ts';
import { YEAR } from './rules.ts';
import { next as rnd } from './rng.ts';
import { pass, of as traitOf } from './traits.ts';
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
//   half: the hours of practice that take a craft from 0 to halfway to the pawn's cap, at aptitude 1: each hour closes the same share of the
//   gap to the pawn's cap;
//   fade: the share of its level a craft loses a year unused (in closed form from the time it was last practised);
//   novice, master: the rate a hand works a craft at, times its rate, at level 0 and at level 1, linear between;
//   learn: the aptitude, [at the trait's 0, at its 1], times the hours a practice counts; the trait a craft reads is `aptitude` (design.md,
//   People, The twelve traits: hands for the crafts of the hands, body for heavy work; until slice 7 the trait stands in directly);
//   cap: the level practice leads to, [at the trait's 0, at its 1], for crafts and all other work alike (Kim, 25 Dec: the highest skill a
//   generational effort): an ordinary hand ends at skilled, and master (0.75) needs a trait of 0.7 with endless practice, about 0.8 in life;
//   untaught: the most practice leads to at a craft for one never taught it, short of master; teach: a teacher's least level, above the
//   pupil's own, and the hours practised beside one (in one household, or at one task) that make a pawn taught (Kim, 25 Dec: a master is
//   gifted, taught by a skilled hand, and works its way there);
//   shown: the level from which the pawn panel lists a craft; words: the fixed scale of four steps (Kim, 18 Nov, VB-1123: an absolute
//   standard), each [the level from which it holds, its word], in quarters as the mocks drew them.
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
  half: 150,
  fade: 0.1,
  novice: 0.6,
  master: 1.3,
  learn: Object.freeze([0.75, 1.25]),
  cap: Object.freeze([0.26, 0.96]),
  untaught: 0.7,
  teach: Object.freeze({ level: 0.5, hours: 150 }),
  aptitude: Object.freeze<Partial<Record<string, string>>>({ smelting: 'body', milling: 'body', stonework: 'body' }),
  shown: 0.1,
  words: Object.freeze([
    Object.freeze([0, 'novice'] as const),
    Object.freeze([0.25, 'able'] as const),
    Object.freeze([0.5, 'skilled'] as const),
    Object.freeze([0.75, 'master'] as const),
  ]),
});
// @tunable PRACTICE (Kim, 25 Dec: all work is learnt by practice): a pawn's practice at each type of work without a craft, 0 to 1:
//   half: the hours that take it from 0 to halfway at aptitude 1, by type in the order of SKILL.types: about three years of a grown hand's
//   usual hours at it (measured, populous small), so each type is learnt in the first years of grown work; fade: the share lost a year;
//   rate: what it makes of a hand's rate, at 0 and at 1; from: the age a placed pawn is reckoned to have practised from, at the usual hours.
const PRACTICE = Object.freeze({
  half: Object.freeze([
    15, // workday
    15, // duty
    150, // tilling
    15, // tending
    120, // harvest
    60, // threshing
    120, // wood
    90, // upkeep
    300, // household
    50, // husbandry
    40, // foraging
    30, // herding
    15, // crafts (each kind of it names its craft, which is what is learnt)
  ]),
  usual: 1 / 3,
  fade: 0.1,
  rate: Object.freeze([0.8, 1.27]),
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
// The pawn's own bents, one draw of the stream `traits` a type, in the order of SKILL.types.
function draw(st: State, id: number) {
  const t = new Array(SKILL.types.length);
  for (let i = 0; i < t.length; i++) t[i] = pass(st, MIDDLE, 0);
  st.pawns[id].skill = t;
  return t;
}
// A child born (sim/births, after its traits): its bents, and no practice.
function born(st: State, id: number) {
  st.pawns[id].practice = { at: st.t, by: SKILL.types.map(() => 0) };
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
            PRACTICE.usual * PRACTICE.half[i],
            PRACTICE.half[i],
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
//   game hour it was set, and the hours practised beside a teacher (absent for none; counted to SKILLS.teach.hours); only crafts of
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
// Where so many hours of practice take level l, by the pawn's trait `name`: each hour, times SKILLS.learn at the trait, closes the share of
// the gap to its cap (SKILLS.cap at the trait, at most `most`) that makes `half` hours close a half of it; a level past its cap is no lower for practice.
function grown(st: State, id: number, name: string, l: number, hours: number, half: number, most = 1) {
  const t = traitOf(st, id, name),
    cap = Math.min(most, lerp(SKILLS.cap, t));
  return l >= cap ? l : cap - (cap - l) * Math.pow(0.5, (hours * lerp(SKILLS.learn, t)) / half);
}
// The trait a craft is learnt by: hands, or body for heavy work.
const craftTrait = (craft: string) => SKILLS.aptitude[craft] || 'hands';
// The hours pawn id has practised a craft beside a teacher, and whether they make it taught.
const taughtHours = (st: State, id: number, craft: string): number => st.pawns[id].skills?.[craft]?.taught ?? 0;
const isTaught = (st: State, id: number, craft: string) => taughtHours(st, id, craft) >= SKILLS.teach.hours;
// Whether pawn id has a teacher at a craft now: one of its household, or of those at its task, living, at SKILLS.teach.level or above and
// better than it.
function hasTeacher(st: State, id: number, craft: string, fellows: readonly number[] = []) {
  const own = level(st, id, craft),
    h = st.pawns[id].household,
    teaches = (q: number) => {
      if (q === id || !st.pawns[q].alive) return false;
      const l = level(st, q, craft);
      return l >= SKILLS.teach.level && l > own;
    };
  return fellows.some(teaches) || (h !== null && st.households[h].members.some(teaches));
}
// Hours of practice at a craft (sim/work, as a craft's task is reckoned): the level read now rises towards the pawn's cap (grown).
// What so many hours of practice from now would bring the pawn's level to, in closed form, writing nothing (plan mode's estimate, VB-1123).
const grownBy = (st: State, id: number, craft: string, hours: number) =>
  grown(
    st,
    id,
    craftTrait(craft),
    level(st, id, craft),
    Math.max(0, hours),
    SKILLS.half,
    isTaught(st, id, craft) ? 1 : SKILLS.untaught,
  );
function practise(st: State, id: number, craft: string, hours: number, fellows: readonly number[] = []) {
  if (!CRAFT[craft] || !(hours > 0)) return;
  const p = st.pawns[id],
    before = taughtHours(st, id, craft),
    taught = isTaught(st, id, craft) || !hasTeacher(st, id, craft, fellows) ? before : before + hours,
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
// Hours of work at a type (sim/work, as a task with no craft is reckoned): as at a craft, by the type's trait and PRACTICE.half.
function practiseType(st: State, id: number, type: string, hours: number) {
  const p = st.pawns[id].practice,
    i = IDX[type];
  if (!p || i === undefined || !(hours > 0)) return;
  const k = kept(st, p.at);
  if (k < 1) for (let n = 0; n < p.by.length; n++) p.by[n] *= k;
  p.at = Math.max(p.at, st.t);
  p.by[i] = grown(st, id, traitFor(type), p.by[i], hours, PRACTICE.half[i]);
}
// Hours worked at a kind of work beside `fellows` (the task's hands): at its craft where it names one, else at its type.
const learn = (
  st: State,
  id: number,
  type: string,
  craft: string | undefined,
  hours: number,
  fellows: readonly number[],
) => (craft ? practise(st, id, craft, hours, fellows) : practiseType(st, id, type, hours));
// What practice makes of a hand's rate at a kind of work: its craft's level, or its practice at the type.
const learntRate = (st: State, id: number, type: string, craft: string | undefined) =>
  craft ? craftRate(level(st, id, craft)) : lerp(PRACTICE.rate, practiceOf(st, id, type));
// What a craft's level makes of a hand's rate: SKILLS.novice at 0 to SKILLS.master at 1.
const craftRate = (l: number) => SKILLS.novice + (SKILLS.master - SKILLS.novice) * l;
// The pawn's word for a level on the fixed scale.
function wordOf(l: number) {
  let word = SKILLS.words[0][1];
  for (const [at, w] of SKILLS.words) if (l >= at) word = w;
  return word;
}
type CraftLevel = { craft: Craft; level: number; word: string; trait: string; taught: number };
// The pawn's crafts at SKILLS.shown or above, each {craft, level, word, trait, taught}, in the order of SKILLS.crafts (the pawn panel).
function craftsOf(st: State, id: number) {
  const out: CraftLevel[] = [];
  if (!st.pawns[id].skills) return out;
  for (const c of SKILLS.crafts) {
    const l = level(st, id, c);
    if (l >= SKILLS.shown)
      out.push({ craft: c, level: l, word: wordOf(l), trait: craftTrait(c), taught: taughtHours(st, id, c) });
  }
  return out;
}
// A work leg begins (sim/agents): the hand's pace for the leg at a type of work, with its mishap drawn now from the stream `mishap`,
// times what practice makes of it (learntRate); to a thousandth, so the save stays small.
const workPace = (st: State, id: number, type: string, craft: string | undefined) =>
  Math.round(legPace(st, id, type) * learntRate(st, id, type, craft) * 1000) / 1000;
export {
  SKILL,
  SKILLS,
  PRACTICE,
  NORM,
  born,
  seedSkills,
  skillOf,
  paceOf,
  legPace,
  level,
  grownBy,
  practise,
  hasTeacher,
  isTaught,
  practiceOf,
  learn,
  learntRate,
  craftRate,
  wordOf,
  craftsOf,
  workPace,
};

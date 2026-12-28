// @sys sim/ages [kernel]: the stages of life (Kim, 13 December 2026): which stage a pawn is in, whether it is a working hand, and the ration
// it eats; every age limit of the game is one of these stages, so a module asks here rather than compare an age with a number of its own
import type { Pawn, State } from '../types.ts';
import { YEAR, MARRIAGE } from './rules.ts';

// @tunable AGES: the stages of life, each from the age it starts at (VB-686; Kim, 13 December 2026: one table, the modules ask it).
//   small child under `child`: takes no work, walks barefoot, is fetched when it moves, draws no water of its own.
//   child from `child` (7): chores at a child's rate (sim/roles CHILD), owes the child row of its household's hours, plays.
//   youth from `youth` (14): a working hand, strong enough for a season's labour (a boy at the plough, a girl at the dairy), eats an
//     adult's ration, helps other households, hunts, visits.
//   adult from `adult` (18): of age: holds a household and goes to law without a guardian or trust, inherits, serves, settles.
//   old from `old` (60): no longer a working hand; a body tires.
const AGES = Object.freeze({ child: 7, youth: 14, adult: 18, old: 60 });
type Stage = 'small' | 'child' | keyof typeof AGES;
type Aged = Pick<Pawn, 'born'>; // a pawn, or a view of one (sim/opportunities), or a pawn being made (sim/people)
type Now = Pick<State, 't'>;
// The age of pawn p in whole years at the clock's hour, worked out from its birth: pawn.age is the day's copy (sim/lifecycle).
const ageOf = (st: Now, p: Aged) => Math.floor((st.t - p.born) / YEAR);

// The stage of pawn p now.
function stage(st: Now, p: Aged): Stage {
  const a = ageOf(st, p);
  return a < AGES.child
    ? 'small'
    : a < AGES.youth
      ? 'child'
      : a < AGES.adult
        ? 'youth'
        : a < AGES.old
          ? 'adult'
          : 'old';
}
// Whether pawn p has reached stage s (a 'small' child has reached only 'small').
const atLeast = (st: Now, p: Aged, s: Stage) => s === 'small' || ageOf(st, p) >= AGES[s];
// Of age (an adult or old): holds a household and goes to law without a guardian or trust, inherits, serves, settles.
const ofAge = (st: Now, p: Aged) => ageOf(st, p) >= AGES.adult;
// Of an age to marry: a man from MARRIAGE.menFrom, a woman from MARRIAGE.womenFrom.
const marryingAge = (p: Pick<Pawn, 'sex'>) => (p.sex === 'm' ? MARRIAGE.menFrom : MARRIAGE.womenFrom);
const ofMarryingAge = (st: Now, p: Aged & Pick<Pawn, 'sex'>) => ageOf(st, p) >= marryingAge(p);
// A working hand: living, from youth until old age, and not retired.
function isHand(st: Now, p: Aged & Pick<Pawn, 'alive' | 'retired'>) {
  if (!p.alive || p.retired) return false;
  const a = ageOf(st, p);
  return a >= AGES.youth && a < AGES.old;
}
// The food pawn p eats a game day, in rations: an adult's from youth on, a child's before.
const rationOf = (st: State, p: Aged) => (ageOf(st, p) >= AGES.youth ? st.ECON.ration.adult : st.ECON.ration.child);

export { AGES, ageOf, stage, atLeast, ofAge, marryingAge, ofMarryingAge, isHand, rationOf };
export type { Stage };

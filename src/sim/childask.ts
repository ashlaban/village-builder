// @sys sim/childask [agency]: a child asks its household's head for work to be done (design 05, A child's say; Kim, 28 Dec 2026): a pawn under
//   age orders nothing of its household's; it asks, the verb ask on the basis `task`, and the head answers at once. A yes puts the work
//   into the household's plan as the head's own task; a no says why, and is a memory of the child's as any refusal is
import type { Offer, State } from '../types.ts';
import * as VB from '../vb.ts';
import { issue, VERBS } from './commands.ts';
import { emit } from './events.ts';
import { AGES, ageOf, ofAge } from './ages.ts';
import { GOALS, goalSteps } from './kinds.ts';
import { memoryOf, opinionOf, remember } from './relations.ts';
import { fosterOf } from './fosterlings.ts';
import { fullName, isLiving } from './records.ts';
import { shortWeeks } from './levies.ts';
import { askedBy, markAsked } from './steps.ts';
import * as Offers from './offers.ts';
import { DAY } from './rules.ts';

// @tunable CHILDASK (Proposed, starting values): the head says yes where the sum of these is above 0: base; opinion times what it thinks of
//   the child (-1 to 1); age times how far the child's age is above half of 18, in 18ths (-0.5 at birth, 0.5 at 18); less busy times the
//   weeks' work its season already lacks hands for (at most 1; sim/levies shortWeeks); less large times the work's hours, at most 1 at
//   `hours` of them; less wishes for each of the child's wishes that still stands in the plan.
const CHILDASK = { base: 0.2, opinion: 1, age: 0.6, busy: 0.5, large: 0.4, hours: 240, wishes: 0.15 };
// The goal kinds that are work about the farm; the others are a head's dealings with other households and its
// gifts to the village, and its beasts' lives.
const WORK_ASKED = new Set([
  'wood',
  'hay',
  'raiseStone',
  'firewood',
  'plant',
  'harvest',
  'farmstead',
  'fishing',
  'hunting',
  'digging',
  'brewing',
  'drain',
  'upgrade',
  'stonebase',
  'tileroof',
  'stonewalls',
  'outbuilding',
]);
type Task = Record<string, any>;
const kindOf = (g: Task) => Object.keys(GOALS).find((k) => g[k] !== undefined);

// The head pawn id asks for work, or null for one who does not ask: of age, a servant or a child sent there to be raised (its home is
// another), or with no grown head over it.
function askedHead(st: State, id: number): number | null {
  const p = st.pawns[id];
  if (!p || !p.alive || p.household === null || p.servant || ofAge(st, p) || fosterOf(st, id)) return null;
  const hh = st.households[p.household],
    h = hh.holder;
  return !hh.dissolved && hh.farmstead !== null && h !== null && h !== id && isLiving(st, h) && ofAge(st, st.pawns[h])
    ? h
    : null;
}
// The head's own command for the work asked: a task added to its household's plan.
const planned = (st: State, id: number, head: number, task: Task) => ({
  actor: head,
  verb: 'plan' as const,
  target: { type: 'household' as const, id: st.pawns[id].household },
  args: { ...task, op: 'add' },
  source: 'pawn' as const,
});
export type No = 'busy' | 'large' | 'wishes' | 'young' | 'opinion';
// What the head would answer child id's ask of `task`, and for a no what weighed most: the one estimate, read by the answer and by the page.
function answerTo(st: State, id: number, head: number, task: Task): { yes: boolean; no: No | null } {
  const T = CHILDASK,
    hid = st.pawns[id].household!,
    kind = kindOf(task)!,
    s = goalSteps(st, hid, kind, task[kind], { ...task, kind, site: task[kind] }),
    hours = s ? s.steps.reduce((n, y) => n + (y.hours || 0) * (y.n || 1), 0) : 0,
    of: Record<No, number> = {
      busy: -T.busy * Math.min(1, shortWeeks(st, st.households[hid])),
      large: -T.large * Math.min(1, hours / T.hours),
      wishes: -T.wishes * askedBy(st, hid, id),
      young: T.age * (Math.min(1, ageOf(st, st.pawns[id]) / AGES.adult) - 0.5),
      opinion: T.opinion * opinionOf(st, head, id),
    };
  let sum = T.base,
    no: No = 'busy';
  for (const k of Object.keys(of) as No[]) {
    sum += of[k];
    if (of[k] < of[no]) no = k;
  }
  return sum > 0 ? { yes: true, no: null } : { yes: false, no };
}
const taskOf = (o: Offer): Task => o.wants.task;
function check(st: State, o: Offer) {
  const head = askedHead(st, o.from);
  if (head === null || head !== o.to) return `pawn ${o.to} is not the head pawn ${o.from} asks`;
  const task = o.wants && o.wants.task,
    kind = task && kindOf(task);
  if (!kind) return 'a child asks for work at a tile';
  if (!WORK_ASKED.has(kind)) return `that is ${fullName(st.pawns[head])}'s to settle`;
  const why = VERBS.plan.check(st, planned(st, o.from, head, task));
  return why || { household: st.pawns[o.from].household };
}
VB.counter('workAsked', 'Asks of work made by a child of its head (sim/childask)');
VB.counter('workGiven', 'Asks of work by a child that its head put into the plan (sim/childask)');
Offers.basis('task', {
  asked: 'work', // by the verb ask (sim/offers)
  books: 'nothing',
  wait: () => 0.125,
  check,
  answers: (st: State, o) => {
    VB.count.workAsked++;
    return [{ key: 'head', by: Offers.pawnSide(o.to, 'ask'), yes: null }];
  },
  weigh: (st: State, o) => answerTo(st, o.from, Offers.pawnSide(o.to, 'task'), taskOf(o)).yes,
  settle: (st: State, o) => {
    const head = Offers.pawnSide(o.to, 'task'),
      hid = st.pawns[o.from].household!,
      r = issue(st, planned(st, o.from, head, taskOf(o)));
    if (r !== true) return r;
    VB.count.workGiven++;
    markAsked(st, hid, o.from);
    emit(st, 'planEdited', { household: hid }); // its work is posted at once, as a head's edit is
    return true;
  },
  refused: (st: State, o, no) => {
    if (!isLiving(st, o.from) || !isLiving(st, no.by)) return;
    const told = memoryOf(st, o.from, no.by, 'refusedUs');
    if (!told || st.t - told.t >= DAY) remember(st, o.from, no.by, 'refusedUs'); // a no again the same day is the same no
  },
  what: (st: State, o) => `an ask of work by ${fullName(st.pawns[o.from])}`,
});
// Why the head said no, in words after "says no: "
const NO: Record<No, string> = {
  busy: 'the farm has no hands to spare now',
  large: 'it is too much work',
  wishes: 'your other wishes come first',
  young: 'you are too young to judge it',
  opinion: 'the two of you are not close enough',
};
// Child id asks its head for the work `task` ({<goal kind>: tile, ...its own args}) through `door` (the page's: Sim.command): true for a
// yes, else why it cannot be asked, or the head's no.
function askWork(st: State, id: number, task: Task, door: (st: State, c: any) => any): true | string {
  const head = askedHead(st, id);
  if (head === null) return 'there is no head to ask';
  const kind = kindOf(task),
    A = kind && VERBS.plan.check(st, planned(st, id, head, task)) === null ? answerTo(st, id, head, task) : null,
    r = door(st, { actor: id, verb: 'ask', target: head, args: { basis: 'work', wants: { task } }, source: 'player' });
  return r !== true || !A || A.yes ? r : `${st.pawns[head].given} says no: ${NO[A.no!]}`;
}
export { CHILDASK, askedHead, answerTo, askWork };

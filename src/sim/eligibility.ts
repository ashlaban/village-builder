// @sys sim/eligibility [agency]: who may take a task, and on what basis (design.md section 7; VB-250): the bases asked in a fixed order
import type { State, Pawn, Job } from '../types.ts';
import * as M_sim_roles from './roles.ts';
import { villageOf } from './records.ts';
import * as Days from './days.ts';
import * as Hands from './hands.ts';
import * as Projects from './projects.ts';
import { level } from './skills.ts';
import { KINDS } from './kinds.ts';

const HELP = M_sim_roles.MATCH.help;

// A hand lent to another household today (sim/hands, VB-470) helps with its field work, of the kinds help takes: a gift, nothing owed.
// A hand hired for the household's project (sim/hands hireForProject) works that project's open step instead, or fetches the timber it
// waits for; one hired for its everyday work (sim/daywork) takes any task of that (everyday).
const helps = (st: State, t: Asked, p: Pawn) =>
  t.owner.type === 'household' &&
  t.kind !== undefined &&
  Hands.on(st, p.id) === t.owner.id &&
  WORKS[Hands.workOf(st, p.id)!](st, t as Job);
// Whether a job is of the work a hand is lent or hired for, by what that is
const WORKS = {
  field: (_: State, j: Job) => HELP.kinds.includes(j.kind),
  project: (st: State, j: Job) => Projects.onProject(st, j) !== null || Projects.servesOwn(st, j),
  daily: (_: State, j: Job) => everyday(j.kind),
};
// Whether work of kind `kind` is everyday work a neighbour may be hired for by the day (MATCH.daywork)
function everyday(kind: string) {
  const K = KINDS[kind],
    { types, trades } = M_sim_roles.MATCH.daywork;
  return types.includes(K.type) && !(K.craft && trades.includes(K.craft)) && K.least === undefined;
}
// Whether pawn p is hired today for the project of task t's household
const hiredFor = (st: State, t: Asked, p: Pawn) =>
  t.owner.type === 'household' && Hands.on(st, p.id) === t.owner.id && Hands.workOf(st, p.id) === 'project';
// The task a basis is asked of: a job, or the owner alone of a work opportunity not yet posted (sim/opportunities).
type Asked = Partial<Job> & Pick<Job, 'owner'>;
// Whether the task is one pawn p may be given at all, whatever its day holds: not named to others, not beyond its skill, not one pawn's own.
function suits(st: State, task: Asked, pawn: Pawn) {
  // a task its household's plan names members for (VB-2090): theirs, and the hands' hired for its project beside them
  if (task.named !== undefined && !task.named.includes(pawn.id) && !(task.named.length && hiredFor(st, task, pawn)))
    return false;
  const K = task.kind === undefined ? undefined : KINDS[task.kind];
  if (K?.least !== undefined && level(st, pawn.id, K.craft!) < K.least) return false; // work for a skilled hand alone
  const who = K?.who?.(st, task);
  return who === undefined || who === null || who === pawn.id; // one pawn's work (sim/kinds who: a client's smith)
}
// The basis on which the pawn may take the task, or null. One on duty or lent has that basis only; else it goes by the task's owner.
function eligible(st: State, task: Asked, pawn: Pawn) {
  if (!suits(st, task, pawn)) return null;
  const { type, id } = task.owner,
    owed = Days.on(st, pawn.id);
  // called for a day of work owed (sim/days), it takes the tasks of the household that is owed, and no other, for its hours (VB-462); a
  // routine's day, the village's (VB-1768)
  if (owed !== null) return owed === id && Days.kindOn(st, pawn.id) === type ? 'owed' : null;
  // lent (helps); a hired hand (VB-319) is lent the same way, its wage paid at the day's end
  if (Hands.on(st, pawn.id) !== null)
    return helps(st, task, pawn) ? (Hands.hired(st, pawn.id) ? 'hired' : 'helper') : null;
  if (type === 'household') return id !== pawn.household ? null : pawn.servant ? 'servant' : 'member';
  // its village's task, taken unasked: a gift of its own hours (Kim, 14 Dec 2026: volunteering at every level), past its household's levy,
  // owed back as goodwill by the village's heads (sim/levies)
  if (type === 'village') return villageOf(st, pawn) === id ? 'volunteer' : null;
  return 'self';
}
export { eligible, everyday, suits };

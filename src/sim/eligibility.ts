// @sys sim/eligibility [agency]: who may take a task, and on what basis (design.md section 7; VB-250): one table of bases, each a check, in a fixed order
import type { State, Pawn, Job } from '../types.ts';
import * as M_sim_roles from './roles.ts';
import { villageOf } from './records.ts';
import * as Days from './days.ts';
import * as Hands from './hands.ts';
import * as Projects from './projects.ts';
import { KINDS } from './kinds.ts';

const HELP = M_sim_roles.MATCH.help;

// A hand lent to another household today (sim/hands, VB-470) helps with its field work, of the kinds help takes: a gift, nothing owed.
// A hand hired for the household's project (sim/hands hireForProject) works that project's open step instead, or fetches the timber it waits for.
const helps = (st: State, t: Asked, p: Pawn) =>
  t.owner.type === 'household' &&
  t.kind !== undefined &&
  Hands.on(st, p.id) === t.owner.id &&
  (Hands.forProject(st, p.id)
    ? Projects.onProject(st, t as Job) !== null || Projects.servesOwn(st, t as Job)
    : HELP.kinds.includes(t.kind));
// The task a basis is asked of: a job, or the owner alone of a work opportunity not yet posted (sim/opportunities).
type Asked = Partial<Job> & Pick<Job, 'owner'>;
// A basis is a check of (st, task, pawn); the first that holds is the answer, so later bases (debtor, hired) are added
// here, in their place in the order. A task is {owner: {type, id}}: a job, or the owner of a work opportunity not yet posted.
const BASES: [string, (st: State, t: Asked, p: Pawn) => boolean][] = [
  // a pawn called for a day of work owed (sim/days) takes the tasks of the household that is owed, and no other, for its hours (VB-462)
  // (a routine's day, VB-1768: the village's tasks)
  ['owed', (st: State, t, p: Pawn) => Days.on(st, p.id) === t.owner.id && Days.kindOn(st, p.id) === t.owner.type],
  ['servant', (st: State, t, p: Pawn) => t.owner.type === 'household' && t.owner.id === p.household && p.servant],
  ['member', (st: State, t, p: Pawn) => t.owner.type === 'household' && t.owner.id === p.household],
  // a pawn's village's task, taken unasked: a gift of its own hours (Kim, 14 Dec 2026: volunteering at every level), past its household's
  // levy, owed back as goodwill by the village's heads (sim/levies)
  ['volunteer', (st: State, t, p: Pawn) => t.owner.type === 'village' && villageOf(st, p) === t.owner.id],
  ['helper', helps], // (a hired hand, VB-319, is lent the same way: its basis is `hired`, its wage paid at the day's end)
  ['self', (st: State, t: Asked) => t.owner.type !== 'household' && t.owner.type !== 'village'],
];
// The basis on which the pawn may take the task, or null.
function eligible(st: State, task: Asked, pawn: Pawn) {
  if (task.named !== undefined && !task.named.includes(pawn.id)) return null; // a task its household's plan names members for (VB-2090)
  const who = task.kind === undefined ? undefined : KINDS[task.kind].who?.(st, task);
  if (who !== undefined && who !== null && who !== pawn.id) return null; // one pawn's work (sim/kinds who: a client's smith)
  if (Days.on(st, pawn.id) !== null) return BASES[0][1](st, task, pawn) ? 'owed' : null; // on duty: this basis only
  if (Hands.on(st, pawn.id) !== null)
    return helps(st, task, pawn) ? (Hands.hired(st, pawn.id) ? 'hired' : 'helper') : null; // lent: this basis only
  for (let i = 1; i < BASES.length; i++) if (BASES[i][1](st, task, pawn)) return BASES[i][0];
  return null;
}
export { eligible, BASES };

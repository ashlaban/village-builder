// @sys sim/progress [material]: a task's progress now in its closed form (VB-472, VB-514): the hours done at its last reckoning plus its rate since;
import type { State, Task } from '../types.ts';
import { TICKS } from './rules.ts';
// and the hours of an open stage kept on its record while its job is posted again (VB-1407)

// The tick up to which the hands have worked: a step's work is done as the step's legs begin to be taken (sim/agents), so a hand leaving
// at the calendar's hour (before the legs) does not work that step. Between steps (a fresh or a loaded run, st.stepAt absent or both its
// marks at the tick) the step now has been worked.
const workTick = (st: State) => (!st.stepAt || st.stepAt.moving === st.tick ? st.tick : st.tick - 1);
// The job's hours done now, worked out from its last reckoning with no stepping; `hours` are the task's own. The one read of progress:
// job.done is the hours at the last reckoning, written only by sim/agents.
function doneOf(st: State, j: Task, hours: number) {
  const rate = j.rate ?? 0;
  if (!(rate > 0)) return j.done;
  if (j.at === undefined) throw new Error(`progress: job ${j.key} has a rate but no tick it was reckoned at (job.at)`);
  return Math.min(hours, j.done + (Math.max(0, workTick(st) - j.at) / TICKS) * rate);
}
// Of those, the hours done since its last reckoning.
const lately = (st: State, j: Task, hours: number) => doneOf(st, j, hours) - j.done;
// The hours of an open stage to keep on its record while its job, posted under `key`, is dropped and posted again (VB-1407: a plot's
// cottage, a booth's cottage, a restoration): the live job's progress now, else the record's own `done`. The record's module writes it.
function keptDone(st: State, key: string, hours: number, done: number) {
  const live = st.jobs.get(key);
  return live ? doneOf(st, live, hours) : done;
}
export { workTick, doneOf, lately, keptDone };

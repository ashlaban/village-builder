// @sys sim/assignments [agency]: the numbering of a pawn's assignments (VB-1405): each taking of a task is numbered, so that one particular
import type { Agent } from '../types.ts';
// The agent fields this module owns, declared beside their code (the shared record is src/types.ts's Agent; TypeScript merges them).
declare module '../types.ts' {
  interface Agent {
    assigned?: any;
  }
}
// assignment can be named after the job's key is reposted or the pawn takes the same job again; split from sim/agents (VB-422)

// @state agent.assigned: absent until the pawn first takes a task, then {assignments (how many it has taken), full (the number of the
//   assignment its task in hand was last given, or null)}. The number names its assignment only while the pawn still holds that job
//   (`holds`): a task let go leaves its number, which no later taking repeats. Written only by `assign`; plain data, saved.
function assign(a: Agent) {
  if (!a.assigned) a.assigned = { assignments: 0, full: null };
  return (a.assigned.full = ++a.assigned.assignments);
}
// Whether pawn a holds a job of key `key` in hand.
const inHand = (a: Agent, key: string) => !!a.job && a.job.key === key;
// Whether pawn a still holds the assignment {key, n}: the job in hand, under the number it was given then.
interface Assignment {
  slot: string;
  key: string;
  n: number;
}
const holds = (a: Agent, ref: Assignment) => inHand(a, ref.key) && !!a.assigned && a.assigned.full === ref.n;
export { assign, holds, inHand };

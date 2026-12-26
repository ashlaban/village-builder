// @sys sim/hand [kernel]: what a pawn carries for its task: the one module that sets, and empties, a pawn's load (the kinds' work and the
import type { Agent, LyingOf } from '../types.ts';
// piles only say how much of what there is). A load in hand always goes with a task (agent.job), whose methods say where it is set down
// (sim/doing). A dealer's pack (sim/fair) and what a stay gathers (sim/journeys) hold several goods and are not loads in hand.

// @state agent.hand: the load pawn a has in hand, or null (absent until its first); written here only. Plain data, saved.
//   good, what it is, as its task's methods name it (sim/doing GOODS, or a trip's good); n, how much, over 0, in the units its delivery
//   reads (TRAVEL's rations of weight for timber, grain, hay and firewood; else the good's own); look, what it is drawn as, or null;
//   from, null for a load made at the work, or the record of the pile it was taken up from (sim/lying's `of`: the task's tile, field,
//   farm, what was dug), which its delivery reads in place of the task's (VB-1749).
type InHand = { good: string; n: number; look: string | null; from: LyingOf | null };
declare module '../types.ts' {
  interface Agent {
    hand?: InHand | null;
  }
}

// The load pawn a has in hand, or null.
const inHand = (a: Agent): InHand | null => a.hand ?? null;
// How much of it: 0 with none.
const held = (a: Agent) => (a.hand ? a.hand.n : 0);
// Pawn a, its hands empty, takes up n of a good, drawn as `look`, from a pile whose record is `from` (none for what its work made there).
// None taken leaves its hands empty. How much it now holds.
function take(a: Agent, good: string, n: number, look: string | null = null, from: LyingOf | null = null) {
  a.hand = n > 0 ? { good, n, look, from } : null;
  return held(a);
}
// Pawn a's hands are empty: its load is where its delivery, or its setting down (sim/doing unload), has put it.
function empty(a: Agent) {
  a.hand = null;
}
export { inHand, held, take, empty };
export type { InHand };

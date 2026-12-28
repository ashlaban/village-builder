// @sys sim/leave [material]: the leave one of a played head's house asks of it, and what the head said (Kim, 27 and 28 Dec 2026): who asks, how
//   long it waits, and how long a no holds. The ways to go and the Decision "Keep at home" are sim/moving's.
import type { State } from '../types.ts';
import { played, spouseOf } from './records.ts';
import { YEAR } from './rules.ts';

// The pawn field this module owns, declared beside its code (the shared record is src/types.ts's Pawn; TypeScript merges them).
type Leave = { since: number; way: object; kept?: true };
declare module '../types.ts' {
  interface Pawn {
    leaving?: Leave;
  }
}
// @state pawn.leaving: absent, or the leave one of a played head's house waits for or was refused: {since (game hours: when it said so, or
//   was refused), way (where to: sim/moving Way), kept (true once its head keeps it at home)}; written here only
function leaveOf(st: State, id: number): { since: number; way: object; kept: boolean } | null {
  const l = st.pawns[id].leaving;
  return l ? { since: l.since, way: l.way, kept: !!l.kept } : null;
}
function askLeave(st: State, id: number, way: object) {
  st.pawns[id].leaving = { since: st.t, way };
}
function keepAt(st: State, id: number) {
  const l = st.pawns[id].leaving;
  if (!l) throw new Error(`sim/leave: pawn ${id} has asked no leave`);
  st.pawns[id].leaving = { way: l.way, since: st.t, kept: true };
}
// @tunable LEAVE (Proposed): days, the game days one who means to leave waits for a played head's word; again, the game hours a refusal holds
const LEAVE = { days: 4, again: YEAR };
// The played head whom pawn id, living in its household, asks before it takes over another farm: anyone of the house but the head, its
// spouse and its servants, whose service is their own to end; or null.
function headAsked(st: State, id: number): number | null {
  const p = st.pawns[id],
    head = p.household === null ? null : st.households[p.household].holder;
  return head === null || head === id || p.servant || spouseOf(st, head) === id || !played(st, head) ? null : head;
}
// Whether pawn id was kept at home by its played head (sim/moving keepHome) and the refusal still holds.
function keptHome(st: State, id: number) {
  const p = st.pawns[id],
    head = p.household === null ? null : st.households[p.household].holder,
    kept = (q: number | null) => {
      const l = q === null ? null : leaveOf(st, q);
      return !!l && !!l.kept && st.t - l.since <= LEAVE.again;
    };
  return played(st, head) && (kept(id) || kept(spouseOf(st, id))); // a couple goes together, so the word to one is to both
}
export { LEAVE, leaveOf, askLeave, keepAt, headAsked, keptHome };

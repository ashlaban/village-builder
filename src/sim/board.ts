// @sys sim/board [kernel]: the notice board of a night's planning: what a household shows its neighbours, worked out once for all who ask
import type { Household, State } from '../types.ts';
// While the heads plan through the night (sim/plandays MORNING), each asks the same of every neighbour: who sells grain, who has wood or
// a tool to spare, whose tools want a smith. Nine in ten of those questions had been asked that night with the same answer (measured
// 25 Dec 2026). So the first to ask has it worked out, and the others read that answer: what stood as it was first asked that night. A
// deal is still weighed by what the seller holds as it is asked for (sim/foodbuy sellerWeighs, sim/woodsale takes), so that nothing is
// promised twice. By day, and in a view, nothing is on the board: each asks for itself.
// @state st.board: absent but in the night's planning, then {[question]: Map of household id to its answer (plain data)}; opened at the
//   night's first step and taken down at its last (sim/jobs morningReview). Written only here; saved, a save in the night reading the
//   same answers after a load.
/** The board of a night's planning (sim/board, @state st.board): by question, each household's answer. */
export type Board = Record<string, Map<number, unknown>>;
const open = (st: State) => {
  st.board = {};
};
const close = (st: State) => {
  st.board = undefined;
};
// What household hh shows of `question`: from the board while one is open, worked out by `answer` where nobody asked it before.
function shown<T>(st: State, question: string, hh: Household, answer: () => T): T {
  if (!st.board) return answer();
  if (!st.board[question]) st.board[question] = new Map();
  const row = st.board[question];
  if (!row.has(hh.id)) row.set(hh.id, answer());
  return row.get(hh.id) as T;
}
// Whether what `answer` asks of household hh is so: as it shows (shown), and where the board says yes, still so now.
const holds = (st: State, question: string, hh: Household, answer: () => boolean) =>
  st.board ? shown(st, question, hh, answer) && answer() : answer();
export { open, close, shown, holds };

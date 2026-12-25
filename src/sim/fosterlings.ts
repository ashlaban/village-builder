// @sys sim/fosterlings [kernel]: the children living in another house than their parents', sent there to be raised or taught (Kim, 25 Dec
//   2026; docs/plans/VB-2249.md): the record alone, asked by the rules it touches (the line for a farm, sim/heirranking; learning at a
//   hand's side, sim/skills); who is sent, by whom, and when it comes home is sim/fostering's
import type { State } from '../types.ts';

// @state st.fosters[]: the children away, in the order sent, each {child, home (the household it was sent from), by (its parent, the head
//   who sent it), house (the household it lives in), craft (what it is there to learn, or null: to be raised), teacher (the pawn who
//   teaches it, or null), since (the game hour it was sent), paid (the hour up to which its teacher's pay has been laid as owed)};
//   one a child; written here only, dropped as the child leaves that house or dies. Plain data, saved; absent until the first.
export type Fosterling = {
  child: number;
  home: number;
  by: number;
  house: number;
  craft: string | null;
  teacher: number | null;
  since: number;
  paid: number;
};
declare module '../types.ts' {
  interface State {
    fosters?: Fosterling[];
  }
}
// Every child away.
const away = (st: State): readonly Fosterling[] => st.fosters ?? [];
const anyAway = (st: State) => away(st).length > 0;
const fosterOf = (st: State, id: number): Fosterling | null => st.fosters?.find((e) => e.child === id) ?? null;
// The household a child belongs to in its family's eyes: the one it was sent from while it is away, else its own.
const homeOf = (st: State, id: number): number | null => fosterOf(st, id)?.home ?? st.pawns[id].household;
// Whether pawn id lives with a teacher to learn this craft.
const pupilOf = (st: State, id: number, craft: string) => fosterOf(st, id)?.craft === craft;
// The child of e is away on these terms: a new entry, or its own put in order again.
function sent(st: State, e: Fosterling) {
  const list = st.fosters || (st.fosters = []),
    i = list.findIndex((x) => x.child === e.child);
  if (i < 0) list.push(e);
  else list[i] = e;
}
function dropped(st: State, child: number) {
  if (st.fosters) st.fosters = st.fosters.filter((x) => x.child !== child);
}
// PAGE: what it gives the page through the Sim facade (src/sim.ts joins the lists, VB-1944)
const PAGE = ['fosterOf'] as const;
export { PAGE, away, anyAway, fosterOf, homeOf, pupilOf, sent, dropped };

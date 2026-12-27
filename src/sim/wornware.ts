// @sys sim/wornware [material]: a graded ware worn only in use (the copper kettle, the iron cooking pot): the one in use, its life begun
// when it is put to use, and the next best put to use when it is worn through.
// Design: design.md, Goods, production and animals (What copper goods are worth to a household).
import type { Household, State } from '../types.ts';
import * as Stores from './stores.ts';
import * as Workmanship from './workmanship.ts';

// The piece in use: its grade (0 to 4, its smith's) and the game hour it wears through.
export type InUse = { grade: number; end: number };
// What the owning module says of its ware: the good (kept by grade, the one in use among the pieces held), the life of a sound one in game
// hours, the household's field of the one in use, read and written, and what counts one worn through.
type Ware = {
  good: string;
  life: number;
  get: (hh: Household) => InUse | undefined;
  set: (hh: Household, piece: InUse | undefined) => void;
  worn: () => void;
};
// What a piece of a grade is worth against a sound one: its life's share (it is worth what it saves over its life).
const gradeWorth = (g: number) => Workmanship.WORKMANSHIP.life[g];
function wornWare({ good, life, get, set, worn }: Ware) {
  // The best piece held put to use from game hour `from`, or none held: none in use.
  function putToUse(hh: Household, from: number) {
    const grade = Stores.bestGrade(hh, good);
    set(hh, grade < 0 ? undefined : { grade, end: from + life * gradeWorth(grade) });
  }
  // Whether household hh has one in use now, settled: one past its hour is taken from the store as worn through and the best held put to
  // use from that hour; one given away meanwhile (none of its grade held) is no longer in use.
  function inUse(st: State, hh: Household) {
    let from = st.t,
      piece = get(hh);
    if (piece && !Stores.holdsGrade(hh, good, piece.grade)) set(hh, undefined);
    while ((piece = get(hh)) && piece.end <= st.t) {
      from = piece.end;
      Stores.take(st, hh, good, 1, { kind: 'wornthrough', grade: piece.grade });
      worn();
      putToUse(hh, from);
    }
    if (!piece && Stores.heldOf(hh, good) >= 1) putToUse(hh, from);
    return get(hh) !== undefined;
  }
  // The pieces household hh holds that are not worn through (read with no change: the heads' reviews and the page)
  function held(st: State, hh: Household) {
    const piece = get(hh);
    return Math.max(0, Stores.heldOf(hh, good) - (piece && piece.end <= st.t ? 1 : 0));
  }
  const has = (st: State, hh: Household) => held(st, hh) >= 1;
  return { inUse, held, has };
}
export { gradeWorth, wornWare };

// @sys sim/unwed [social]: who is free to marry (Kim, 23 December 2026): the one rule every module asks before a pawn courts, calls at a
//   farm, visits a village, is asked for or counted as a match, and the betrothal that holds a pawn for another. What binds only for
//   now is the asker's own to weigh beside it: hunger, a year's service, an open offer, a courtship, a settlers' party
import type { State, Pawn, Household } from '../types.ts';
import { fullName, spouseOf } from './records.ts';
import { ofMarryingAge } from './ages.ts';
// @asks st.betrothals: the read side of sim/marriage, which writes it and loads after the modules that ask

// The betrothal pawn id is in, or null.
const betrothedOf = (st: Pick<State, 'betrothals'>, id: number) =>
  (st.betrothals || []).find((b) => b.man === id || b.woman === id) || null;
// Whether pawn id is one of a couple, wed or to be: a living spouse, or a betrothal.
function spokenFor(st: State, id: number) {
  const sp = spouseOf(st, id);
  return (sp !== null && st.pawns[sp].alive) || betrothedOf(st, id) !== null;
}
// The members of household hh betrothed on the promise of a torp from it, in the order betrothed (Kim, 8 Dec 2026).
const farmsPromised = (st: State, hh: Household) =>
  (st.betrothals || []).flatMap((b) =>
    b.promise !== undefined && st.pawns[b.promise].household === hh.id ? [b.promise] : [],
  );
// What keeps a pawn from marrying at all, whoever the partner; 'young' only where nothing else does, as it passes by itself.
const BARS = {
  dead: 'is dead',
  married: 'is married',
  betrothed: 'is betrothed',
  retired: 'is retired',
  young: 'is too young to marry',
};
type Bar = keyof typeof BARS;
function marriageBar(st: State, p: Pawn): Bar | null {
  if (!p.alive) return 'dead';
  if (p.retired) return 'retired';
  if (spouseOf(st, p.id) !== null) return 'married';
  if (betrothedOf(st, p.id)) return 'betrothed';
  return ofMarryingAge(st, p) ? null : 'young';
}
// Whether pawn p is free to marry.
const freeToWed = (st: State, p: Pawn) => marriageBar(st, p) === null;
// The same in a sentence, for a verb's refusal; null when free.
function notFreeWhy(st: State, p: Pawn) {
  const bar = marriageBar(st, p);
  return bar === null ? null : `${fullName(p)} ${BARS[bar]}`;
}
export { betrothedOf, spokenFor, farmsPromised, marriageBar, freeToWed, notFreeWhy };

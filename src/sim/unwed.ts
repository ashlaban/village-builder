// @sys sim/unwed [social]: who is free to marry (Kim, 23 December 2026): the one rule every module asks before a pawn courts, calls at a
//   farm, visits a village, is asked for or counted as a match, and the betrothal that holds a pawn for another. What binds only for
//   now is the asker's own to weigh beside it: hunger, a year's service, an open offer, a courtship, a settlers' party
import type { State, Pawn, Household } from '../types.ts';
import { fullName, spouseOf } from './records.ts';
import { ofMarryingAge } from './ages.ts';
import { DAY } from './rules.ts';
// @asks st.betrothals: the read side of sim/marriage, which writes it and loads after the modules that ask

// The betrothal pawn id is in, or null.
const betrothedOf = (st: Pick<State, 'betrothals'>, id: number) =>
  (st.betrothals || []).find((b) => b.man === id || b.woman === id) || null;
// The game day of pawn id's own wedding, from the day it is named until its feast is over, or null (Kim, 28 Dec 2026): it is off work that
// day (sim/fit allotted), and the plans show it (sim/ahead). The feast is called as the two marry (sim/occasions wedding).
// @asks st.occasions: read here, written by sim/occasions, which loads after the modules that ask
function weddingDay(st: State, id: number) {
  const named = betrothedOf(st, id)?.wed;
  if (named !== undefined) return named;
  const o = st.occasions.find((x) => x.kind === 'wedding' && x.for.includes(id));
  return o ? Math.floor(o.start / DAY) : null;
}
const wedsToday = (st: State, id: number) => weddingDay(st, id) === Math.floor(st.t / DAY);
// Whether pawn id is one of a couple, wed or to be: a living spouse, or a betrothal.
function spokenFor(st: State, id: number) {
  const sp = spouseOf(st, id);
  return (sp !== null && st.pawns[sp].alive) || betrothedOf(st, id) !== null;
}
// Whether pawns a and b are a couple, wed or to be.
function isPair(st: State, a: number, b: number) {
  const x = betrothedOf(st, a);
  return spouseOf(st, a) === b || (x !== null && (x.man === a ? x.woman : x.man) === b);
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
export { betrothedOf, weddingDay, wedsToday, isPair, spokenFor, farmsPromised, marriageBar, freeToWed, notFreeWhy };

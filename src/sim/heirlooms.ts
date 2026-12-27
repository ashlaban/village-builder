// @sys sim/heirlooms [social]: whose a house's hangings are (VB-2290): a member's own, given with her as she married or as a share, and the
// house's; the pieces given with a match, dealt among the children at a division, and those that go with their owner.
// Design: design.md, Marriage as a negotiation (Terms); Inheritance. Kim, 27 Dec 2026: the hangings are shared out among the children.
import type { Household, State } from '../types.ts';
import { on, emit } from './events.ts';
import * as Norms from './norms.ts';
import * as Stores from './stores.ts';
import * as Hangings from './hangings.ts';
import { byLand } from './villagehours.ts';
import { childrenOf, personEvent, atHousehold } from './records.ts';
// A piece is named in a match's terms as `hanging/<grade>` (sim/terms Lots). It hangs in the household its owner lives in, counts there as
// the house's treasure does, and wears there; the household neither gives nor pays with it. No piece of a grade is told from another: of
// those held, a member's own are the last to wear out. Hers go to her daughters as she dies, by land; with none, they are the house's.
// The holder's own are the house's while it holds.
declare module '../types.ts' {
  interface Pawn {
    heirlooms?: number[];
  }
}
declare module './events.ts' {
  interface EventData {
    // a hanging of household `from`, of a grade, is household `to`'s: to be taken there, by pawn `by` if it is on its way there from `from`
    heirloomGiven: { from: Household; to: Household; grade: number; by: number };
  }
}
// @state pawn.heirlooms: absent, or the hangings that are the pawn's own in the household it lives in, five counts by grade (as
//   household.hangings, which holds them). Written only here.
// @notstock pawn.heirlooms: whose the pieces are; the household's store holds them
const { GOOD } = Hangings;
export type Pieces = number[]; // how many, by grade
const GRADES = [0, 1, 2, 3, 4];
const KEYS = GRADES.map((g) => `${GOOD}/${g}`);
const gradeOf = (key: string) => KEYS.indexOf(key); // -1: no hanging
const worthOf = (grade: number) => Math.round(Norms.norm('worth', GOOD) * Norms.norm('workmanship', grade));
const total = (n: Pieces) => n.reduce((s, k, g) => s + k * worthOf(g), 0);
// What it shows, in words (sim/hangings MOTIFS)
const wordOf = (grade: number, n = 1) =>
  n === 1 ? `a hanging with ${Hangings.MOTIFS[grade]}` : `${n} hangings, each with ${Hangings.MOTIFS[grade]}`;
const live = (hh: Household | null | undefined): hh is Household => !!hh && !hh.dissolved;
// The pieces of pawn id in household hh: no more than hh holds
function hers(st: State, id: number, hh: Household): Pieces {
  const own = st.pawns[id].heirlooms;
  return GRADES.map((g) => (own ? Math.min(own[g], Stores.gradeHeld(hh, GOOD, g)) : 0));
}
// The hangings of household hh that are the house's, by grade: not held for a buyer, nor a member's own
function freeOf(st: State, hh: Household): Pieces {
  const n = Hangings.ownGrades(st, hh);
  if (!n.some((k) => k > 0)) return n;
  const own = hh.members.flatMap((id) => (id === hh.holder ? [] : [st.pawns[id].heirlooms ?? []]));
  return n.map((k, g) => own.reduce((left, x) => Math.max(0, left - (x[g] ?? 0)), k));
}
const freePieces = (st: State, hh: Household) => freeOf(st, hh).reduce((s, k) => s + k, 0);
const freeWorth = (st: State, hh: Household) => total(freeOf(st, hh));
// ---- one piece passes ----
const add = (st: State, id: number, grade: number, n: number) => {
  const p = st.pawns[id],
    own = GRADES.map((g) => (p.heirlooms?.[g] ?? 0) + (g === grade ? n : 0));
  p.heirlooms = own.some((k) => k > 0) ? own : undefined;
};
// Whether a piece can be brought from household a to b: by land, as nothing is borne over the sea with one who marries yet
const canBring = (st: State, a: Household, b: Household) =>
  live(a) &&
  live(b) &&
  (a.farmstead === b.farmstead || byLand(st, st.farmsteads[a.farmstead].village, st.farmsteads[b.farmstead].village));
// A piece of household `from` is pawn id's own, brought to the household it lives in; false where it cannot be. One who heads that
// household has it as the house's.
function pass(st: State, from: Household, id: number, grade: number) {
  const at = st.pawns[id].household,
    to = at === null ? null : st.households[at];
  if (!to || !canBring(st, from, to) || !(Stores.gradeHeld(from, GOOD, grade) > 0)) return false;
  if (to.holder !== id) add(st, id, grade, 1);
  if (to !== from) emit(st, 'heirloomGiven', { from, to, grade, by: id });
  return true;
}
// Of the pieces named (by grade), those household `from` still has to give: pawn id's own from now, taken along; returns those given
const giveNamed = (st: State, from: Household, id: number, named: Pieces): Pieces => {
  const free = freeOf(st, from);
  return GRADES.map((g) => {
    let n = 0;
    while (n < Math.min(named[g], free[g]) && pass(st, from, id, g)) n++;
    return n;
  });
};
// By custom a bride from a home with two hangings or more brings one: the least of those worth no more than `most`, or none
function customary(free: Pieces, most: number): Pieces {
  const g = free.reduce((s, k) => s + k, 0) < 2 ? -1 : free.findIndex((k, i) => k > 0 && worthOf(i) <= most);
  return GRADES.map((i) => (i === g ? 1 : 0));
}
// ---- a division (sim/heirs transfer) ----
// The house's hangings dealt among the heir and those who share with it, the finest first, each in turn, the heir first, then those with
// most due; one whose lot is worth less than the piece is passed over. What the heir draws stays. Returns the worth each was given.
function deal(st: State, hh: Household, heir: number, sharers: { id: number; lot: number }[]) {
  const got = new Map<number, number>(),
    free = freeOf(st, hh),
    turns = [
      { id: heir, lot: Infinity },
      ...sharers.filter((s) => !st.pawns[s.id].servant).sort((a, b) => b.lot - a.lot || a.id - b.id),
    ];
  let turn = 0;
  for (const g of [...GRADES].reverse())
    for (let k = 0; k < free[g]; k++)
      for (let tried = 0; tried < turns.length; tried++) {
        const s = turns[turn++ % turns.length],
          had = got.get(s.id) ?? 0;
        if (s.id !== heir && (had + worthOf(g) > s.lot || !pass(st, hh, s.id, g))) continue;
        got.set(s.id, had + worthOf(g));
        if (s.id !== heir)
          personEvent(st, s.id, 'share', `Inherited ${wordOf(g)} from ${st.farmsteads[hh.farmstead].name}`, {
            n: worthOf(g),
            ...atHousehold(st, hh),
          });
        break;
      }
  got.delete(heir);
  return got;
}
// ---- one's own go where one goes ----
on(
  'rehoused',
  'sim/heirlooms',
  (st: State, e) => {
    const id: number = e.a.id,
      old: Household | null = e.old;
    if (old === e.hh || !st.pawns[id].heirlooms) return;
    const mine = live(old) ? hers(st, id, old) : null;
    st.pawns[id].heirlooms = undefined;
    if (mine && old) for (const g of GRADES) for (let k = 0; k < mine[g]; k++) pass(st, old, id, g);
  },
  1, // after its journey is set out (sim/journeys), so that it bears them
);
// Her death: a woman's own go to her daughters, the eldest first, each in turn; with none by land, or a man's, they are the house's
on('died', 'sim/heirlooms', (st: State, e) => {
  const p = st.pawns[e.pawn],
    hh = p.household === null ? null : st.households[p.household];
  if (!p.heirlooms) return;
  const left = live(hh) ? hers(st, p.id, hh) : null;
  p.heirlooms = undefined;
  if (!left || !hh || p.sex !== 'f') return;
  const daughters = childrenOf(st, p.id)
    .filter((q) => st.pawns[q].alive && st.pawns[q].sex === 'f')
    .sort((a, b) => st.pawns[a].born - st.pawns[b].born || a - b);
  let turn = 0;
  for (const g of [...GRADES].reverse())
    for (let k = 0; k < left[g]; k++)
      for (let tried = 0; tried < daughters.length; tried++) {
        const q = daughters[turn++ % daughters.length];
        if (!pass(st, hh, q, g)) continue;
        personEvent(st, q, 'share', `Has ${wordOf(g)} after her mother`, { n: worthOf(g), other: p.id });
        break;
      }
});
// ---- a household that dies out (sim/heirs extinct) ----
// Its members' own taken out of its store before its estate is; `restore`, once they are placed, lays each at the house for the
// household its owner lives in now, or gives it to one on the same farm
function takeOut(st: State, hh: Household) {
  const out: { id: number; grade: number }[] = [];
  for (const id of hh.members) {
    const own = st.pawns[id].alive ? hers(st, id, hh) : [];
    st.pawns[id].heirlooms = undefined;
    own.forEach((n, grade) => {
      for (let k = 0; k < n; k++) {
        Stores.take(st, hh, GOOD, 1, { kind: 'handingOn', estate: true, grade });
        out.push({ id, grade });
      }
    });
  }
  return out;
}
function restore(
  st: State,
  hh: Household,
  taken: ReturnType<typeof takeOut>,
  lay: (to: Household | null, grade: number) => void,
) {
  for (const { id, grade } of taken) {
    const at = st.pawns[id].household,
      to = at === null || at === hh.id || !live(st.households[at]) ? null : st.households[at];
    if (to && to.holder !== id) add(st, id, grade, 1);
    lay(to, grade);
  }
}
// Whose the hangings of household hh are, for the page: [{pawn, grade, n}] of its members' own
const hangingOwners = (st: State, hh: Household) =>
  hh.members.flatMap((pawn) =>
    pawn === hh.holder || !st.pawns[pawn].heirlooms
      ? []
      : hers(st, pawn, hh).flatMap((n, grade) => (n > 0 ? [{ pawn, grade, n }] : [])),
  );
const X_PAGE = ['hangingOwners'] as const;
export {
  X_PAGE as PAGE,
  KEYS,
  gradeOf,
  worthOf,
  total,
  wordOf,
  freeOf,
  freePieces,
  freeWorth,
  giveNamed,
  customary,
  deal,
  takeOut,
  restore,
  hangingOwners,
};

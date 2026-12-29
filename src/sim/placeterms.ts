// @sys sim/placeterms [social]: the terms of a place in service (Kim, 30 Dec 2026: "the offer should also be a negotiation", "not unlike a
import type { State, Household, Pawn } from '../types.ts';
import * as Terms from './terms.ts';
import type { Lots } from './terms.ts';
//   marriage"): a wage a year and goods given once to the home the servant leaves, and what the one asked would take. Pure reckoning: who
//   is asked, and what stands in the way whatever is given, is sim/service's (placeNo)

// @tunable PLACE (Proposed, 30 Dec 2026), rations a year: `custom`, the wage taken where nothing else counts (sim/service SERVICE.wage);
// `home`, more where its home would be left short of hands without it (what a day-hand costs through the busy third of a year: 16 days at 3
// rations); `hunger`, more where the head's house is the hungrier; `liking`, less for the best opinion of the head, as much more for the
// worst; `least`, the lowest wage any takes; `gift`, the part of its worth goods given once count for beside a wage paid every year;
// `most`, the highest wage that can be named; `rounds`, the times the one asked names other terms; `reply`, the days it takes to answer
const PLACE = Object.freeze({
  custom: 12,
  home: 48,
  hunger: 12,
  liking: 12,
  least: 6,
  gift: 0.5,
  most: 120,
  rounds: 2,
  reply: 1,
});
// A place's terms: the wage, rations a year, and the goods given once, by kind (sim/terms Lots)
export type PlaceTerms = { wage: number; lots: Lots };
// What the one asked reads: whether its home would be left short of hands, whether the head's house is hungrier, its opinion of the head
export type PlaceRead = { home: boolean; hunger: boolean; liking: number };
declare module '../types.ts' {
  interface Pawn {
    wage?: { household: number; n: number };
  }
}
// @state pawn.wage: absent, or {household, n}: the wage a year agreed with household `household` for its service there, in rations
//   (agree, as it moves in: sim/service takePlace), owed at each reckoning while it serves there (oweWages) in place of custom's

// The parts of what it asks, in rations a year: [{k, n}], custom's first
const asks = (r: PlaceRead) => [
  { k: 'custom', n: PLACE.custom },
  { k: 'home', n: r.home ? PLACE.home : 0 },
  { k: 'hunger', n: r.hunger ? PLACE.hunger : 0 },
  { k: 'heads', n: -PLACE.liking * r.liking },
];
const asked = (r: PlaceRead) => Math.max(PLACE.least, Math.round(asks(r).reduce((n, x) => n + x.n, 0)));
// What terms t are worth to it, rations a year
const worth = (t: PlaceTerms) => t.wage + PLACE.gift * Terms.worthOf(t.lots);
const takes = (t: PlaceTerms, r: PlaceRead) => worth(t) >= asked(r) - 1e-9;
// The terms it names in place of t, which fall short: the goods as they are, a wage that makes up the rest
const counter = (t: PlaceTerms, r: PlaceRead): PlaceTerms => ({
  lots: { ...t.lots },
  wage: Math.ceil(asked(r) - PLACE.gift * Terms.worthOf(t.lots)),
});
// The goods household `from` could give the home `to`: what a dowry might be named in, but the house's hangings
const spare = (st: State, from: Household, to: Household | null): Lots =>
  Object.fromEntries(Object.entries(Terms.spareOf(st, from, to)).filter(([g]) => !g.startsWith('hanging/')));
// Why `t` are no terms that household `from` may name to the home `to`, or null
function termsWhy(st: State, t: unknown, from: Household, to: Household | null) {
  if (!t || typeof t !== 'object') return 'no terms are named';
  const { wage, lots } = t as Partial<PlaceTerms>;
  if (!Number.isInteger(wage) || wage! < 0 || wage! > PLACE.most)
    return `a wage is of 0 to ${PLACE.most} rations a year`;
  if (!lots || typeof lots !== 'object') return 'the goods given are named by kind';
  const have = spare(st, from, to);
  for (const [good, n] of Object.entries(lots)) {
    if (!Number.isInteger(n) || n < 0) return `goods cannot be ${n} ${good}`;
    if (n > (have[good] || 0)) return `there is not so much ${good} to give`;
  }
  return null;
}
// The goods of terms t go from the head's house to the home its servant leaves; why not, or null
function give(st: State, t: PlaceTerms, from: Household, to: Household, id: number) {
  const n = Terms.worthOf(t.lots);
  if (!(n > 0)) return null;
  const why = termsWhy(st, t, from, to);
  if (why) return why;
  Terms.pay(st, from, to, n, id, t.lots);
  return null;
}
// Pawn p serves household hh for a wage of n rations a year, or, undefined, for custom's
const agree = (p: Pawn, hh: Household, n: number | undefined) => {
  p.wage = n === undefined ? undefined : { household: hh.id, n };
};
// The wage agreed for its service with household hh, rations a year, or null
const agreedWith = (p: Pawn, hh: Household) => (p.wage?.household === hh.id ? p.wage.n : null);
export { agree, agreedWith, PLACE, asks, asked, worth, takes, counter, spare, termsWhy, give };

// @sys sim/bargain [social]: the bargaining over a match (Kim, 26 Dec 2026; design.md, Marriage as a negotiation: Terms): a head's yes to a
import type { State, Offer, Answer, Household, CommandOf } from '../types.ts';
import * as VB from '../vb.ts';
import { DAY, MARRIAGE } from './rules.ts';
import { register } from './commands.ts';
import { notLivingWhy, wasWidowed, age, played, spokesmanOf } from './records.ts';
import { headsThink, homeOk, matchRules, scoreParts } from './matching.ts';
import { BASES, cannotAnswer, openOffer, reopen, restate } from './offers.ts';
import { dailyNeed } from './hunger.ts';
import * as Terms from './terms.ts';
import type { Agreed, Lots, SetTerms, TermKey } from './terms.ts';
//   match is one reckoning, the match itself (sim/matching's score above the lowest accepted) and the goods, in the days they feed its
//   household beyond what custom gives (the default terms); one who falls short names the terms it would take (a counter), and the other
//   side answers those. The two to marry are not swayed by goods (sim/marriage whyNo). The same for heads played and not: the player
//   names its own terms by the verb `bargain`.

export type Side = 'man' | 'woman';
// @tunable BARGAIN (Proposed, 26 Dec 2026): point, the days of a household's food worth one point of the match's score (ten years of age
// gap are 3 points); gift, the part of its worth a morning gift counts for on either side (it stays at the farm, hers only if she is
// widowed); bear, the points a match may fall below the lowest accepted score, made up in goods, before the one to marry says no;
// home, the points a head gains by the couple living at its farm where custom has them at the other's, and the other loses;
// rounds, the times unplayed heads name new terms in one offer; reply, the days an unplayed head takes to answer the player's terms
const BARGAIN = Object.freeze({ point: 16, gift: 0.5, bear: 1.5, home: 1, rounds: 2, reply: 1 });
const TOLERANCE = 1e-9;
VB.counter('counterOffers', 'New terms named by an unplayed head for a match offered it (sim/bargain)');

// Which of the two answer `a` of offer o speaks or answers for ('man' or 'woman'; null for the head of the home), and whether it
// answers as that one's spokesman: a `Side` answer, or the one to marry where no other speaks for it.
const sideOf = (a: Answer): Side | null =>
  a.key.startsWith('man') ? 'man' : a.key.startsWith('woman') ? 'woman' : null;
const speaks = (o: Offer, a: Answer) =>
  sideOf(a) !== null && (a.key.endsWith('Side') || !o.answers.some((b) => b.key === a.key + 'Side'));
const speech = (o: Offer, side: Side) => {
  const a = o.answers.find((b) => b.key === side + 'Side') || o.answers.find((b) => b.key === side);
  if (!a) throw new Error(`sim/bargain: offer ${o.id} has no answer for the ${side}`);
  return a;
};
const other = (side: Side): Side => (side === 'man' ? 'woman' : 'man');

// How the match itself reads to the spokesman of `side` (plan VB-682, 4.1), part by part: the ages, the way between them, a gathering
// both were at, the two's opinions, his own of the other side's spokesman, and the fancy drawn at the asking for the side that asked,
// the noise at its mean for the side that answers.
function matchParts(st: State, o: Offer, side: Side) {
  const m = st.pawns[o.gives.man],
    f = st.pawns[o.wants.woman],
    asked = (o.asker === 'woman' ? 'woman' : 'man') === side && o.fancy !== undefined,
    by = speech(o, side).by,
    them = speech(o, other(side)).by;
  return {
    ...scoreParts(
      st,
      { ...m, age: age(st, m) },
      { ...f, age: age(st, f) },
      asked && o.fancy !== undefined ? o.fancy : 0.5,
      wasWidowed(st, m.id) || wasWidowed(st, f.id),
    ),
    heads: by === them ? 0 : MARRIAGE.headsLiking * headsThink(st, by, them),
  };
}
type Parts = ReturnType<typeof matchParts>;
const sum = (p: Parts) => p.ages + p.near + p.fancy + p.met + p.liking + p.heads;
// The points the match itself lies above the lowest score accepted, as `side`'s spokesman reads it
const matchAbove = (st: State, o: Offer, side: Side) => sum(matchParts(st, o, side)) - MARRIAGE.minScore;

// ---- the goods ----
const gets: Record<Side, TermKey> = { man: 'dowry', woman: 'gift' };
const gives: Record<Side, TermKey> = { man: 'gift', woman: 'dowry' };
const weight = (k: TermKey) => (k === 'gift' ? BARGAIN.gift : 1);
// The houses of offer o: the one that gives its dowry, the one that books its gift, and the couple's home
const housesOf = (st: State, o: Pick<Offer, 'gives' | 'wants' | 'terms'>) => ({
  dowry: Terms.dowryHouse(st, o.wants.woman, Terms.homeAt(o)),
  gift: Terms.giftHouse(st, o.gives.man, Terms.homeAt(o)),
  home: st.households[Terms.homeAt(o)],
});
// What a ration's worth is in points to `side`: by the days it feeds the household it answers for
function perRation(st: State, o: Offer, side: Side) {
  const H = housesOf(st, o),
    own = st.pawns[speech(o, side).by].household,
    hh = (side === 'man' ? H.gift : H.dowry) || (own === null ? null : st.households[own]),
    need = hh ? dailyNeed(st, hh) : 0;
  return 1 / (BARGAIN.point * (need > 0 ? need : st.ECON.ration.adult));
}
// The points the home that offer o's terms name in place of custom's adds for `side`: its own child kept, or gone
const homeAdd = (st: State, o: Offer, side: Side, t: Agreed | undefined = o.terms) =>
  t?.home === undefined
    ? 0
    : st.pawns[side === 'man' ? o.gives.man : o.wants.woman].household === t.home
      ? BARGAIN.home
      : -BARGAIN.home;
// The households the couple of offer o may live in, custom's first: the farm either holds or is first in line for, with room for them, its
// head one who speaks for one of the two (Kim, 27 Dec 2026). A couple betrothed on a promised torp has the one.
function homesOf(st: State, o: Pick<Offer, 'gives' | 'wants' | 'courted'>): number[] {
  const out = [o.gives.home as number];
  if (o.gives.promise !== undefined || o.courted) return out;
  const m = st.pawns[o.gives.man],
    f = st.pawns[o.wants.woman],
    place = matchRules(st).place,
    speak = [m.id, f.id].map((id) => spokesmanOf(st, id));
  for (const h of [place(m.id), place(f.id)]) {
    if (h === null || out.includes(h) || !homeOk(st, h, m, f)) continue;
    if (speak.includes(st.households[h].holder as number)) out.push(h);
  }
  return out;
}
// The points the goods of offer o's terms add for `side`: what it gets and what it gives beyond the default terms
function goodsAdd(st: State, o: Offer, side: Side, t: Agreed | undefined = o.terms) {
  const n = o.norms;
  if (!t || !n) return 0; // the defaults themselves
  const beyond = (k: TermKey) => (t[k] - n[k]) * weight(k);
  return (beyond(gets[side]) - beyond(gives[side])) * perRation(st, o, side);
}
// How `side`'s spokesman weighs offer o: the points above no; a yes at none or more
const leaning = (st: State, o: Offer, side: Side) =>
  matchAbove(st, o, side) + homeAdd(st, o, side) + goodsAdd(st, o, side);
const willing = (st: State, o: Offer, side: Side) => leaning(st, o, side) >= -TOLERANCE;
// Whether answer a is that of one to marry for whom the match falls too short whatever the goods: by more than BARGAIN.bear, or, for one
// who speaks for itself, at all (Kim, 26 Dec 2026: goods sway the heads, never the two who marry)
function tooFar(st: State, o: Offer, a: Answer) {
  const side = sideOf(a);
  return side !== null && !a.key.endsWith('Side') && matchAbove(st, o, side) < (speaks(o, a) ? 0 : -BARGAIN.bear);
}
// Why answer a of offer o is a no by the match and its goods, or null: 'score', the match itself falls short; 'terms', its goods
function noTo(st: State, o: Offer, a: Answer) {
  const side = sideOf(a);
  if (side === null) return null;
  if (tooFar(st, o, a)) return 'score';
  if (!speaks(o, a) || willing(st, o, side)) return null;
  return matchAbove(st, o, side) < 0 ? 'score' : 'terms'; // the home is of the terms
}
// What the side that gives term k could name now
const spareFor = (st: State, o: Pick<Offer, 'gives' | 'wants' | 'terms'>, k: TermKey) => {
  const H = housesOf(st, o);
  return Terms.spareOf(st, H[k], H[k] && H.home && H[k].id !== H.home.id ? H.home : null); // led to the home, or there already
};
// The terms nearest these that `side` would take: more of what it gets, as far as the other can give it, then less of what it gives;
// null where none will do. Reads only.
function counterTerms(st: State, o: Offer, side: Side): Agreed | null {
  const t: Agreed = o.terms || Terms.defaults(st, o.gives.man, o.wants.woman, o.gives.home),
    per = perRation(st, o, side),
    seen = { ...o, terms: t, norms: o.norms || t };
  let short = -(matchAbove(st, o, side) + homeAdd(st, seen, side) + goodsAdd(st, seen, side));
  if (short <= TOLERANCE) return null;
  const set: SetTerms = {},
    more = gets[side],
    less = gives[side],
    spare = spareFor(st, o, more),
    was = Terms.namedIn(t, more, spare),
    now = Terms.moreOf(was, spare, short / (per * weight(more)));
  if (Terms.worthOf(now) > Terms.worthOf(was)) {
    set[more] = now;
    short -= (Terms.worthOf(now) - t[more]) * weight(more) * per;
  }
  if (short > TOLERANCE && t[less] > 0)
    set[less] = Terms.lessOf(Terms.namedIn(t, less, spareFor(st, o, less)), short / (per * weight(less)));
  const out = Terms.withSet(t, set);
  return matchAbove(st, o, side) + homeAdd(st, seen, side) + goodsAdd(st, seen, side, out) >= -TOLERANCE ? out : null;
}
// New terms t stand in offer o, named by `by` for `side`: the other side's spokesman is asked again
const name = (o: Offer, by: number, side: Side, t: Agreed, norms?: Agreed) =>
  restate(o, t, by, speech(o, other(side)).key, norms);
// Offer o has fallen due (sim/offers): the unplayed heads who would say no to its terms name others, in turn, the one asked first,
// until both would say yes, neither has any to name, or the player's is the next word: true where the offer then waits for it.
// `cannot`: whether a yes is barred by more than the match and its goods (ill will, a wish, the home's means).
function haggle(st: State, o: Offer, cannot: (a: Answer) => boolean) {
  if (o.courted || !o.terms) return false;
  const waits = (a: Answer) => a.yes === null && played(st, a.by);
  if (o.answers.some((a) => a.yes === false || (a.yes === null && !waits(a) && (tooFar(st, o, a) || cannot(a)))))
    return false;
  let side: Side = o.asker === 'woman' ? 'man' : 'woman';
  if (speech(o, side).yes !== null) side = other(side);
  let named = false;
  while (speech(o, side).yes === null && (o.rounds || 0) < BARGAIN.rounds) {
    const a = speech(o, side);
    if (waits(a)) return named;
    if (!willing(st, o, side)) {
      const t = counterTerms(st, o, side);
      if (!t) return false;
      VB.count.counterOffers++;
      o.rounds = (o.rounds || 0) + 1;
      name(o, a.by, side, t);
      named = true;
    } else if (speech(o, other(side)).yes !== null || willing(st, o, other(side))) break;
    side = other(side);
  }
  return named && o.answers.some(waits);
}

// ---- the player's terms ----
// The arguments of this module's verb (sim/commands), declared beside its handler: a row of src/types.ts's VerbArgs.
declare module '../types.ts' {
  interface VerbArgs {
    bargain: { terms?: any };
  }
  interface Offer {
    /** a match's: how often unplayed heads have named new terms for it (sim/bargain) */
    rounds?: number;
    /** a match's: the terms that stood before the ones last named (sim/bargain) */
    before?: Offer['terms'];
  }
}
// The side pawn id speaks for in match offer o, or null
const sideFor = (o: Offer, id: number): Side | null => {
  const a = o.answers.find((b) => b.by === id && speaks(o, b));
  return a ? sideOf(a) : null;
};
// Offer o as it stands once `set` names its home, no goods named yet
const homed = (st: State, o: Offer, set: SetTerms): Offer =>
  set.home === undefined
    ? o
    : {
        ...o,
        ...Terms.changed(st, o, o.terms || Terms.defaults(st, o.gives.man, o.wants.woman, o.gives.home), {
          home: set.home,
        }),
      };
// Why terms `set` cannot be named in match offer o (made, or as drafted): not terms, no home for them, or beyond what a house holds to give
function setBar(st: State, made: Offer, set: SetTerms | null | undefined) {
  if (!set) return 'no terms are named';
  const why = Terms.setWhy(set);
  if (why) return why;
  const o = homed(st, made, set);
  if (Terms.homeAt(o) !== Terms.homeAt(made) && !homesOf(st, made).includes(Terms.homeAt(o)))
    return 'the couple cannot live there';
  for (const k of ['dowry', 'gift'] as const) {
    const v = set[k];
    if (v === undefined) continue;
    const spare = spareFor(st, o, k),
      t = o.terms || Terms.defaults(st, o.gives.man, o.wants.woman, o.gives.home), // what custom asks may be more than there is
      stood = Terms.namedIn(t, k, spare),
      word = k === 'dowry' ? 'dowry' : 'morning gift';
    if (typeof v === 'number') {
      if (v > Math.max(Terms.worthOf(spare), t[k])) return `there is not so much to give as a ${word}`;
      continue;
    }
    for (const good of Object.keys(v))
      if (v[good] > Math.max(spare[good] || 0, stood[good] || 0))
        return good.startsWith('hanging/')
          ? `there is no such hanging to give as a ${word}`
          : `there is not so much ${good} to give as a ${word}`;
  }
  return null;
}
// bargain(target, {terms}): the actor, who speaks for one side of the open match offer `target` and has its answer to give, names new
// terms ({dowry, gift}: goods by kind, or a worth in rations); the other side answers them within BARGAIN.reply days, or, played, in the
// offer's own time
register('bargain', {
  name: 'Name other terms',
  does: 'Answer an offer with other terms.',
  check: (st: State, c: CommandOf<'bargain'>) => {
    const bar = notLivingWhy(st, c.actor) || cannotAnswer(st, c.actor, c.target);
    if (bar) return bar;
    const o = openOffer(st, c.target)!,
      B = BASES[o.basis];
    if (B.bargain) return B.bargain.why(st, o, c.actor, c.args && c.args.terms);
    if (o.basis !== 'match' || o.courted || !o.terms) return `offer ${c.target} has no terms to bargain over`;
    if (sideFor(o, c.actor) === null) return `pawn ${c.actor} speaks for neither side of offer ${c.target}`;
    return setBar(st, o, c.args && c.args.terms);
  },
  run: (st: State, c: CommandOf<'bargain'>) => {
    const o = openOffer(st, c.target)!,
      B = BASES[o.basis];
    if (B.bargain) return B.bargain.run(st, o, c.actor, c.args.terms);
    const side = sideFor(o, c.actor)!;
    const { terms, norms } = Terms.changed(st, o, o.terms!, c.args.terms);
    name(o, c.actor, side, terms, norms);
    reopen(st, o, BARGAIN.reply * DAY);
  },
});

// ---- what the table shows (sim/table) ----
type Goods = Record<TermKey, Lots>;
const PARTS = ['ages', 'near', 'fancy', 'met', 'liking', 'heads'] as const;
// Match offer o, made or as drafted, as pawn id, who speaks for one side of it, sees it, with `set` of its terms changed: what each side
// gives (goods) and could give (spare), and how the other side's spokesman (them) weighs it, part by part; null for one who speaks for
// neither, or with no terms to bargain over. Reads only.
function viewOf(st: State, o: Offer, id: number, set: SetTerms | null = null) {
  const side = sideFor(o, id);
  if (side === null || !o.terms || o.courted) return null;
  const barred = set ? setBar(st, o, set) : null, // why the terms cannot be named
    now = set && !barred ? Terms.changed(st, o, o.terms, set) : { terms: o.terms, norms: o.norms || o.terms },
    { terms } = now,
    seen: Offer = { ...o, ...now },
    them = other(side),
    p = matchParts(st, o, them),
    parts: { k: string; n: number }[] = [
      { k: 'floor', n: -MARRIAGE.minScore }, // the points by which the lowest score accepted lies below none
      ...PARTS.map((k) => ({ k, n: p[k] })),
      { k: 'home', n: homeAdd(st, seen, them) },
      { k: 'goods', n: goodsAdd(st, seen, them) },
    ],
    spare: Goods = { dowry: spareFor(st, seen, 'dowry'), gift: spareFor(st, seen, 'gift') },
    named = (t: Agreed): Goods => ({
      dowry: Terms.namedIn(t, 'dowry', spare.dowry),
      gift: Terms.namedIn(t, 'gift', spare.gift),
    });
  return {
    side,
    them: speech(o, them).by,
    terms,
    home: Terms.homeAt(seen),
    homes: homesOf(st, o),
    goods: named(terms),
    before: o.before && !set ? named(o.before) : null, // the goods of the terms the last ones changed
    spare,
    parts,
    lean: parts.reduce((n, x) => n + x.n, 0), // a yes at none or more
    far: o.answers.filter((a) => a.by !== id && tooFar(st, o, a)).map((a) => a.key), // who says no whatever the goods
    barred,
  };
}
export { BARGAIN, homesOf, speaks, matchAbove, leaning, willing, noTo, setBar, counterTerms, haggle, viewOf };

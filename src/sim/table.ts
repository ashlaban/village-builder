// @sys sim/table [agency]: the bargaining table as the page draws it (Kim, 26 Dec 2026; design.md, Marriage as a negotiation: Terms): what
//   each side of a match gives and could give, and how the other side's head weighs it, part by part, for an open offer and for an ask not
//   yet made. Reads only; the rules are sim/bargain's.
import type { State, Offer } from '../types.ts';
import { viewOf } from './bargain.ts';
import { firstHeir } from './heirranking.ts';
import * as Marriage from './marriage.ts';
import type { SetTerms } from './terms.ts';
import { drafted, openOffer } from './offers.ts';
import { askOffer } from './asking.ts';
import { goesWith } from './holding.ts';
import { isHolder } from './records.ts';
import { kindOf } from './decisions.ts';
import { freeToWed } from './unwed.ts';

// The child of pawn id's household first in line for its farm who would live elsewhere at `home`, or null
function heirGone(st: State, o: Offer, home: number, id: number) {
  const h = st.pawns[id].household;
  if (h === null || h === home) return null;
  const kid = [o.gives.man, o.wants.woman].find((x) => st.pawns[x].household === h) as number | undefined;
  return kid !== undefined && kid !== id && firstHeir(st, st.households[h]) === kid ? kid : null;
}
// Who would move to `home` if the two of offer o wed (Kim, 28 Dec 2026): [{id, with (the children who go too), leaves (the farm it holds
// and would leave, or null)}]. As sim/marriage does it: only one who holds a farm takes its young children along; another's stay.
function moversOf(st: State, o: Offer, home: number) {
  return [o.gives.man, o.wants.woman]
    .filter((x) => st.pawns[x].household !== home)
    .map((x: number) => ({
      id: x,
      with: isHolder(st, x) ? goesWith(st, x).filter((m) => m !== x) : [],
      leaves: isHolder(st, x) ? st.households[st.pawns[x].household!].farmstead : null,
    }));
}
// The table of match offer o, made or as drafted, for pawn id, with `set` of its terms changed, or null (sim/bargain viewOf); `no`: who
// says no whatever the goods ('man', 'woman', 'head': the home's), and 'means', a home without the means; `answer`: whether id has one to give
function tableOf(st: State, o: Offer, id: number, set: SetTerms | null = null) {
  const V = viewOf(st, o, id, set);
  if (!V) return null;
  const no = new Set(V.far);
  for (const a of o.answers) if (a.by !== id && Marriage.ownNo(st, o, a) !== null) no.add(a.key);
  if (Marriage.meansShort(st, o)) no.add('means');
  return {
    ...V,
    man: o.gives.man as number,
    woman: o.wants.woman as number,
    heir: heirGone(st, o, V.home, id),
    movers: moversOf(st, o, V.home),
    answer: o.answers.some((a) => a.by === id && a.yes === null),
    no: [...no],
  };
}
// The table of the open match offer `offerId`, or null where it is none that pawn id speaks in
function bargainTable(st: State, id: number, offerId: number, set: SetTerms | null = null) {
  const o = openOffer(st, offerId);
  return o && o.basis === 'match' ? tableOf(st, o, id, set) : null;
}
// The table of the ask pawn id would make by the Decision "Ask for the hand" with args {for, partner} (sim/asking), or null where it
// may not be made
function askTable(st: State, id: number, args: { for?: number; partner?: number }, set: SetTerms | null = null) {
  const c = askOffer(st, id, args),
    o = c && drafted(st, c);
  return !o || typeof o === 'string' ? null : tableOf(st, o, id, set);
}
// Those of pawn id's household for whom it may ask the hand of `partner` (Kim, 1 Jan 2027: asked from that pawn's own panel), itself among
// them, whoever the Decisions' list would show first: [{for, no (the key of the first prerequisite that fails, or null), offer (the open
// match offer between the two, or null)}]; those it may not speak for are left out.
function handsFor(st: State, id: number, partner: number) {
  const q = st.pawns[partner],
    hh = st.pawns[id].household,
    K = kindOf('ask');
  if (!K || !freeToWed(st, q) || q.household === null || q.household === hh) return [];
  const out: { for: number; no: string | null; offer: Offer | null }[] = [];
  for (const x of new Set([id, ...(hh === null ? [] : st.households[hh].members)])) {
    const p = st.pawns[x];
    if (p.sex === q.sex || !freeToWed(st, p)) continue;
    const [man, woman] = p.sex === 'm' ? [x, partner] : [partner, x],
      offer = st.offers.find((o) => o.basis === 'match' && o.gives.man === man && o.wants.woman === woman) ?? null,
      no = offer ? null : (K.prereqs(st, id, { for: x, partner }).find((r) => !r.met)?.k ?? null);
    if (no !== 'free to marry') out.push({ for: x, no, offer });
  }
  return out;
}
const X_PAGE = ['bargainTable', 'askTable', 'handsFor'] as const;
export { X_PAGE as PAGE, bargainTable, askTable, handsFor };

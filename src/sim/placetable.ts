// @sys sim/placetable [agency]: who could be offered a place in service, and the table its terms are bargained at, as the page draws them
import type { State, Household } from '../types.ts';
import * as Service from './service.ts';
import * as PlaceTerms from './placeterms.ts';
import type { PlaceTerms as Terms } from './placeterms.ts';
import * as Offers from './offers.ts';
import { fullName, holdingOf, isHolder } from './records.ts';
import { wishOf } from './wishes.ts';
// (Kim, 30 Dec 2026: a list to pick a farmhand or a maid from, and the offer a negotiation, not unlike a marriage.) Reads only.

// Why pawn q takes no place with household hh whatever is given, by its key, or null: 'wish' (it wants no service), 'enemy', 'home' (nobody
// would be left there), 'asked' (it holds an offer already or is promised)
function barred(st: State, hh: Household, id: number) {
  const q = st.pawns[id];
  if (wishOf(st, id, 'serve') === false) return 'wish';
  if (Offers.askOf(st, id) !== null || Service.promisedOf(st, id)) return 'asked';
  const no = Service.placeNo(st, draftOf(st, hh, id, { wage: PlaceTerms.PLACE.most, lots: {} }));
  return no === null || no === 'wage' ? null : no === 'enemy' ? 'enemy' : 'home';
}
const draftOf = (st: State, hh: Household, id: number, terms: Terms) =>
  ({
    from: hh.holder,
    to: id,
    basis: 'place',
    gives: { household: hh.id },
    wants: null,
    made: st.t,
    due: st.t,
    servant: id,
    terms,
    answers: [],
  }) as Parameters<typeof Service.placeNo>[1];
// The unmarried adults fit to serve within a day's walk of the farm pawn `head` holds: [{id, hours, no (barred), asks (rations a year it would
// come for), offer (the head's open offer to it, or null)}], those who would come first, by what they ask, then the nearer.
function comers(st: State, head: number) {
  const hh = holdingOf(st, head);
  if (!hh || hh.dissolved) return [];
  const out: { id: number; hours: number; no: string | null; asks: number; offer: number | null }[] = [];
  for (const { w, h } of Service.placeReach(st, st.farmsteads[hh.farmstead].village))
    for (const f of st.villages[w].farmsteads) {
      const from = st.farmsteads[f].household;
      if (from === null || from === hh.id) continue;
      for (const id of st.households[from].members) {
        const q = st.pawns[id];
        if (!q.alive || isHolder(st, id) || Service.unfit(st, q) !== null || Service.parentIn(st, q, hh)) continue;
        const mine = st.offers.find(
          (o) => o.basis === 'place' && o.gives.household === hh.id && Service.servantOf(o) === id,
        );
        out.push({
          id,
          hours: h,
          no: mine ? null : barred(st, hh, id),
          asks: PlaceTerms.asked(Service.placeRead(st, q, hh)),
          offer: mine?.id ?? null,
        });
      }
    }
  return out.sort((a, b) => +(a.no !== null) - +(b.no !== null) || a.asks - b.asks || a.hours - b.hours || a.id - b.id);
}
// The table of a place for pawn `them` with the farm pawn id holds, or of open offer `offerId`: the terms (`set` in place of those that
// stand), what could be given, and how the one asked weighs them; null where there is none
function placeTable(st: State, id: number, them: number, offerId: number | null = null, set: Terms | null = null) {
  const hh = holdingOf(st, id),
    q = st.pawns[them],
    o = offerId === null ? null : Offers.openOffer(st, offerId);
  if (!hh || !q?.alive || q.household === null || (offerId !== null && !o?.terms)) return null;
  const stood: Terms = o ? o.terms : { wage: PlaceTerms.PLACE.custom, lots: {} },
    terms = set ?? stood,
    read = Service.placeRead(st, q, hh),
    goods = (t: Terms) => ({ they: {}, you: { ...(t.wage > 0 ? { wage: t.wage } : {}), ...t.lots } }),
    before = o?.before ?? null;
  return {
    them,
    terms,
    goods: goods(terms),
    before: set && o ? goods(stood) : before ? goods(before) : null,
    spare: { they: {}, you: { wage: PlaceTerms.PLACE.most, ...PlaceTerms.spare(st, hh, st.households[q.household]) } },
    asked: PlaceTerms.asked(read),
    parts: PlaceTerms.asks(read),
    wage: terms.wage,
    gift: PlaceTerms.worth(terms) - terms.wage,
    yes: PlaceTerms.takes(terms, read),
    no: o ? null : barred(st, hh, them),
    why: PlaceTerms.termsWhy(st, terms, hh, st.households[q.household]), // why these cannot be named, or null
    home: st.farmsteads[st.households[q.household].farmstead].name,
    answer: !!o && o.answers.some((a) => a.by === id && a.yes === null),
    name: fullName(q),
  };
}
const X_PAGE = ['comers', 'placeTable'] as const;
export { X_PAGE as PAGE, comers, placeTable };

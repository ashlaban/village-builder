// @sys sim/preview [agency]: what a yes to an open offer would bring (VB-1100; design.md, Marriage as a negotiation, The player's doors): the
import type { Household, State, Offer } from '../types.ts';
import * as VB from '../vb.ts';
import { ECON } from './rules.ts';
import { issue } from './commands.ts';
import { trustOf } from './ownership.ts';
import { holdingOf, childrenOf } from './records.ts';
import { grainOf, heldOf, larderFood } from './stores.ts';
import { seedReserve } from './hunger.ts';
import { betrothedOf } from './unwed.ts';
import { heirRanking, ownFirstOf } from './heirranking.ts';
import { refreshRoles } from './heirs.ts';
import { careForOrphans } from './service.ts';
import { atLeast, rationOf } from './ages.ts';
//   offer is settled on a copy of the state by its basis's own rules (sim/offers' answer, the match's marry and handOn, sim/heirs, the
//   next day's care for a farm left with no grown member, sim/service and sim/trust), and the copy is read against the state: who moves,
//   each farm's holder after, the first heir of the home and its food. Read when the page shows an offer, never in a step; writes
//   nothing to st. The estimate is the viewer's (principle "The future is someone's estimate"); its actor view filters nothing yet, so it equals the outcome.

// Household hh's food in days of need: grain above the seed set aside, meals and the larder, over a day's rations of its living
// members; null with nobody to feed. (The page's farm and the offer read this one measure.)
function foodDays(st: State, hh: Household) {
  let need = 0;
  for (const m of hh.members) {
    const q = st.pawns[m];
    if (q.died === null) need += rationOf(st, q);
  }
  const food = Math.max(0, grainOf(hh) - seedReserve(st, hh)) + heldOf(hh, 'meals') + larderFood(hh);
  return need > 0 ? Math.floor(food / need) : null;
}
// The pawns whose future offer o settles (a match's two; else the one who offers and the one asked), and the household it settles
// at (a match's home, a handover's holding, else the one asked's household)
const peopleOf = (o: Offer) =>
  o.basis === 'match' ? [o.gives.man, o.wants.woman] : [o.from, o.to].filter((id) => Number.isInteger(id));
function homeOf(st: State, o: Offer) {
  if (o.gives && Number.isInteger(o.gives.home)) return o.gives.home;
  if (o.gives && Number.isInteger(o.gives.household)) return o.gives.household;
  const to = typeof o.to === 'number' && Number.isInteger(o.to) ? st.pawns[o.to] : null;
  return to ? to.household : null;
}
const heirOf = (s: State, hid: number | null) =>
  hid === null || s.households[hid].dissolved ? null : (heirRanking(s, s.households[hid])[0] ?? null);
const fed = (s: State, hid: number | null) =>
  hid === null || s.households[hid].dissolved ? null : foodDays(s, s.households[hid]);
// The bases previewed: those that settle who lives where and holds what. One that takes land (a plot, a party's site) would mark the
// ground of the world the copy shares.
const PREVIEWED = new Set(['match', 'handover', 'inheritance', 'care', 'place']);
// A copy of st to settle on: the world is shared (these bases do not change it, and the route caches key on it), all else copied.
function copyOf(st: State) {
  const { w, ...rest } = st;
  return { ...structuredClone(rest), w };
}
// A farm as the copy leaves it: {household, holder (null when none), trustee (the household that holds it in trust, else null),
// guardian (of a ward holder, else null), empty (nobody keeps it: the household is dissolved)}
function farmAfter(c: State, id: number) {
  const hh = c.households[id];
  if (hh.dissolved) return { household: id, holder: null, trustee: null, guardian: null, empty: true };
  const t = trustOf(c, id);
  return {
    household: id,
    holder: hh.holder,
    trustee: t ? t.trustee : null,
    guardian: hh.ward === hh.holder && hh.holder !== null ? (hh.guardian ?? null) : null,
    empty: false,
  };
}
VB.counter(
  'previewWalk',
  "Live households ranked for their first heir by an offer's preview, when the page shows it (sim/preview, VB-1100)",
);
// The yes on the copy c: every answer still owed given as yes by its pawn. Of a match, the pair of whom one is played waits betrothed for
// its Decision (sim/betrothal): shown as it is once they take it. Why the offer lapsed at that, or null.
function allYes(c: State, co: State['offers'][number], first: number) {
  const mark = c.record.length;
  for (const a of co.answers.slice())
    if (a.yes === null && c.offers.includes(co))
      issue(c, { actor: a.by, verb: 'answer', target: co.id, args: { yes: true }, source: 'preview' });
  const ev = c.record.slice(mark).find((e) => e && e.kind === 'offerLapsed');
  if (co.basis === 'match' && betrothedOf(c, first))
    issue(c, { actor: first, verb: 'choose', args: { key: 'wed', args: {} }, source: 'preview' });
  return ev ? ev.text : null;
}
// What a yes to the open offer `offerId` would bring, as `viewer` estimates it (principle "The future is someone's estimate"), or null when there is no
// such offer or its basis is not PREVIEWED:
// {offer, by (the viewer), home (the household it settles at), lapses (why the settling would fail, else null), moves [{pawn, from, to
// (household ids, null for none), as ('spouse', 'child', 'ward' or 'kin')}], farms [{household, before (its holder now), holder,
// trustee, guardian, empty}] (each farm the people hold or are first heir to, and the home), heir {before, after} (the home's first
// heir, or null), food {before, after} (the home's food in days of need; foodDays)}. One copy of the state; reads st only.
function offerPreview(st: State, offerId: number, viewer = null) {
  const o = st.offers.find((x) => x.id === offerId);
  if (!o || !PREVIEWED.has(o.basis)) return null;
  const people = peopleOf(o),
    homeId = homeOf(st, o),
    own = ownFirstOf(st);
  // the farms: those the people hold, the home, and those they are first heir to (one ranking a live household)
  const farms = new Set<number>();
  for (const id of people) {
    const h = holdingOf(st, id);
    if (h && !h.dissolved) farms.add(h.id);
  }
  if (homeId !== null && !st.households[homeId].dissolved && st.households[homeId].holder !== null) farms.add(homeId);
  if (!st.liveHouseholds) throw new Error('offerPreview: st.liveHouseholds is not set, so no heir can be ranked');
  VB.count.previewWalk += st.liveHouseholds.length;
  for (const hid of st.liveHouseholds) {
    const first = heirRanking(st, st.households[hid], null, false, own)[0];
    if (first !== undefined && people.includes(first)) farms.add(hid);
  }
  // those who might move: the people and the members of the households they live in, hold or settle at
  const homes = new Set([...farms]);
  for (const id of people) if (st.pawns[id].household !== null) homes.add(st.pawns[id].household);
  if (homeId !== null) homes.add(homeId);
  const watch = new Set(people);
  for (const h of homes) for (const m of st.households[h].members) watch.add(m);
  // the yes, on the copy: every answer still owed given as yes by its pawn, then the next day's care for a farm left with no grown
  // member (sim/service: a guardian, or kin who hold it in trust), and the roles
  const c = copyOf(st),
    co = c.offers.find((x) => x.id === offerId);
  if (!co) throw new Error(`offerPreview: offer ${offerId} is missing from the copy of the state`);
  const lapses = allYes(c, co, people[0]);
  careForOrphans(c);
  refreshRoles(c);
  const kids = new Set(people.flatMap((id) => childrenOf(st, id))),
    wards = new Set([...homes].map((h) => st.households[h].ward));
  const as = (id: number) => (people.includes(id) ? 'spouse' : kids.has(id) ? 'child' : wards.has(id) ? 'ward' : 'kin');
  const moves = [];
  for (const id of watch) {
    const a = st.pawns[id],
      b = c.pawns[id];
    if (a.died !== null || b.died !== null || a.household === b.household) continue;
    moves.push({ pawn: id, from: a.household, to: b.household, as: as(id) });
  }
  return {
    offer: o.id,
    by: viewer,
    home: homeId,
    lapses,
    moves,
    farms: [...farms].map((hid) => ({ ...farmAfter(c, hid), before: st.households[hid].holder })),
    heir: { before: heirOf(st, homeId), after: heirOf(c, homeId) },
    food: { before: fed(st, homeId), after: fed(c, homeId) },
  };
}
// PAGE: what it gives the page through the Sim facade (src/sim.ts joins the lists, VB-1944)
const X_PAGE = ['offerPreview', 'foodDays'] as const;
export { offerPreview, foodDays, X_PAGE as PAGE };

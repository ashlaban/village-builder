// @sys sim/round [agency]: what was the moving round's (gone: Kim, 9-11 Dec 2026; each job done when asked): the village year's reading
import type { State, Pawn, Offer, Village } from '../types.ts';
import * as VB from '../vb.ts';
import { cal, DAY, YEAR, SEASON_DAYS, ASK } from './rules.ts';
import { issue } from './commands.ts';
import * as Crowding from './crowding.ts';
import { isPair, spokenFor } from './unwed.ts';
import { settlementIdOf, practice, spokesmanOf, personEvent, fullName } from './records.ts';
import { chooseWishes, wishOf } from './wishes.ts';
import { heldBy, conclude, BASES, dueOffers } from './offers.ts';
import { allotAfresh } from './allotment.ts';
import { countDemand, refreshRoles } from './heirs.ts';
import * as M_sim_tenancy from './tenancy.ts';
import { sideScore, matchRules, wishedMatches, matchBar, askerOf, askedOf } from './matching.ts';
import { seekVisit } from './visits.ts';
import { placeAll, placeKey } from './service.ts';
import { markCrowded, settleRound } from './settle.ts';
import { askFor, staleWhy, lapseStale, freeToMarry, kinPush } from './asking.ts';
import { finish } from './rests.ts';
import type { Rests } from './rests.ts';
//   (villageYear, autumn day ASK.day, 18:00), the daily matchDay (wished matches, proposals, visits), and askAll, everyone asking at
//   once with what is due answered (the drawer's button, the tests) (split from sim/lifecycle, VB-876)

/** An offer kept in st.offers: it has its id. */
export type KeptOffer = Offer & { id: number };

// The memos of where a couple would live (sim/matching matchRules), and a village's customs (sim/records practice).
type Rules = ReturnType<typeof matchRules>;
type Practice = ReturnType<typeof practice>;
// Everyone asks now, and what is asked is answered now (the drawer's button and the tests; in play each asks on its own day, sim/asking,
// and the moving round is gone: Kim, 9-11 Dec 2026): each who seeks and holds no offer asks, its offers due now; each short head offers
// its place; the offers due are answered, village by village (answerDue); then the village year's reading, its crowded villages'
// waiting adults each drawing to leave at a year's chance (sim/settle settleRound). A debug verb, the world's.
function askAll(st: State) {
  // this day's noon, or just after now if later: what was asked for noon before it is answered with the rest
  const noon = Math.floor(st.t / DAY) * DAY + 12,
    now = noon > st.t ? noon : st.t + 1 / 1024;
  Crowding.batch(st, () => {
    for (const e of [...(st.asking || [])])
      if (st.pawns[e.pawn].alive) {
        askFor(st, e.pawn, now);
        kinPush(st, e.pawn); // as on its own asking day (sim/asking askingDay)
      }
    placeAll(st, now); // and each short head's place offer, his own day's (sim/service, VB-694)
    let married = 0;
    for (const v of [...st.villages.map((x) => x.id), null]) married += answerDue(st, v, now).length;
    lapseStale(st);
    dueOffers(st);
    villageYear(st, true);
    if (married) refreshRoles(st);
  });
  st.visualDirty = true;
}
// ---- a village's due offers answered together (askAll; VB-692; plan VB-682, section 2) ----
// Village v's at `now`: the open offers due by now that its people are asked (the basis's `where`), in the order
// of ASK.order, each answered once (conclude: the unanswered by their pawns' judgement). Of the matches, a courting pair's own comes
// first, then the arranged ones by the score as the side asked reads it (matchRead), the best first: so the side of one asked by
// several answers the best offer it holds, and the rest lapse when it has married (no slight, and nobody remembers it), or are
// answered in their turn where the better one came to nothing (VB-693; plan VB-682, 4.1). One refused asks again on its own next
// asking day. The queue is read up to the first offer not yet due (it is sorted by due). The couples it married.
function matchRead(st: State, o: Offer) {
  if (o.courted) return Infinity;
  const asked = askedOf(o),
    by = spokesmanOf(st, asked);
  return sideScore(st, st.pawns[o.gives.man], st.pawns[o.wants.woman], 0.5, by, spokesmanOf(st, askerOf(o)));
}
VB.counter(
  'offersAnswered',
  'Open offers answered together, village by village, by askAll (sim/round answerDue, VB-692)',
);
function answerDue(st: State, v: number | null, now: number) {
  let due: KeptOffer[] | null = null;
  const married: [number, number][] = [];
  for (const o of st.offers) {
    if (o.due > now) break;
    const B = BASES[o.basis];
    if (B.where && B.where(st, o) === v) (due || (due = [])).push(o);
  }
  if (!due) return married;
  const score = new Map<KeptOffer, number>(),
    key = new Map<KeptOffer, number[]>();
  for (const o of due)
    if (o.basis === 'match') score.set(o, matchRead(st, o));
    else if (o.basis === 'place') key.set(o, placeKey(st, o));
  // of the places, each adult's best by its own order first (sim/service placeKey, VB-694)
  const cmp = (x: number[] = [], y: number[] = []) => {
    for (let k = 0; k < x.length; k++) if (x[k] !== y[k]) return x[k] < y[k] ? -1 : 1;
    return 0;
  };
  due.sort(
    (a, b) =>
      ASK.order.indexOf(a.basis) - ASK.order.indexOf(b.basis) ||
      (a.basis === 'place'
        ? cmp(key.get(a), key.get(b))
        : score.has(a)
          ? (score.get(b) ?? 0) - (score.get(a) ?? 0) || a.id - b.id
          : 0),
  );
  let changed = false;
  for (const o of due) {
    if (!st.offers.includes(o)) continue; // closed by an answer before it (one has married)
    VB.count.offersAnswered++;
    const r = conclude(st, o, staleWhy(st, o)); // lapsed where one of its people has died, married or taken a place (VB-823)
    changed = changed || r === 'yes';
    if (o.basis !== 'match') continue;
    if (r === 'yes') married.push([o.gives.man, o.wants.woman]);
  }
  if (changed) refreshRoles(st);
  return married;
}
// The village year's reading (autumn, day ASK.day, 18:00; Kim, 9-11 Dec 2026: the moving round is gone, each job done when asked): the
// wishes chosen afresh, who wants out (st.demand), the tenancies ended, the plots cleared with nobody to have them allotted afresh, and
// the crowding read (its waiting adults draw to leave on their own asking days). Bookkeeping only: nobody is offered or asked here.
// `draw`: the crowded villages' waiting adults draw at once, a year's chance each (askAll), as in play each does on its asking day.
function villageYear(st: State, draw = false) {
  Crowding.batch(st, () => {
    chooseWishes(st);
    countDemand(st);
    M_sim_tenancy.endTenancies(st);
    allotAfresh(st);
    if (draw) settleRound(st);
    else markCrowded(st);
    refreshRoles(st);
  });
  st.visualDirty = true;
}
// The played pawn's wished matches (VB-274, VB-680), each offered by the man's spokesman with the wisher's own yes given.
function offerWished(st: State, ws: [number, number][], rules: Rules, taken: Set<number>, married: [number, number][]) {
  for (const w of wishedMatches(st, ws, rules).values()) {
    const m = w.man.id,
      f = w.woman.id;
    if (taken.has(m) || taken.has(f)) continue;
    // the sim's own act with the wisher's answer given (source 'round': the offer verb lets no other source give answers)
    const r = issue(st, {
      actor: spokesmanOf(st, m),
      verb: 'offer',
      target: spokesmanOf(st, f),
      args: {
        basis: 'match',
        gives: { man: m, home: w.home },
        wants: { woman: f },
        given: ['man', 'woman'].filter((k) => (k === 'man' ? m : f) === w.wisher),
      },
      source: 'round',
    });
    rules.clear();
    if (isPair(st, m, f)) married.push([m, f]);
    else if (r === true && heldBy(st, m, 'match')) (taken.add(m), taken.add(f));
  }
}
VB.counter('matchDayWalk', 'The living read daily for a wished match or a proposal to offer (sim/round matchDay)');
// Daily (when asked, not at the round: Kim, 9 Dec 2026): the played pawn's wished match (VB-274, VB-680) that passes the matching's
// rules (sim/matching matchBar) is offered by the man's spokesman, the wisher's own yes given, the others answering by their judgement;
// a spokesman's proposal for a member (VB-276) is offered; either, once refused, not before the next asking day of the one it is for; and
// half a season after its own asking day one still free to marry plans a visit (sim/visits). One walk of the living (matchDayWalk).
const matchDay = (st: State) => finish(matchSteps(st));
// The same, a rest after each visit sought (sim/rests).
function* matchSteps(st: State): Rests {
  const wishers: [number, number][] = [],
    proposers: number[] = [];
  const today = cal(st.t).sday, // a visit is sought half a season after each pawn's own asking day, its own offers answered by then
    visitors: number[] = [];
  for (const id of st.living || []) {
    const p = st.pawns[id];
    VB.count.matchDayWalk++;
    if (p.proposal) proposers.push(id);
    if ((id + SEASON_DAYS / 2) % SEASON_DAYS === today) visitors.push(id);
    if (!p.wish || Number.isInteger(p.courting) || spokenFor(st, id)) continue;
    const wish = wishOf(st, id, 'match');
    if (typeof wish === 'number' && settlementIdOf(st, p) !== null) wishers.push([id, wish]);
  }
  if (!wishers.length && !proposers.length && !visitors.length) return;
  const rules = matchRules(st),
    taken = new Set<number>(),
    married: [number, number][] = [];
  for (const o of st.offers)
    if (o.basis === 'match') {
      taken.add(o.gives.man);
      taken.add(o.wants.woman);
    }
  // one free to marry and held by no match plans a visit on its own day (sim/visits, VB-289); a played pawn plans its own
  for (const id of visitors)
    if (!st.pawns[id].control && freeToMarry(st, st.pawns[id], taken)) {
      seekVisit(st, id, rules);
      yield;
    }
  offerWished(st, wishers, rules, taken, married);
  for (const id of proposers) {
    const pr = st.pawns[id].proposal,
      man =
        pr && st.pawns[pr.for] && st.pawns[pr.partner] ? (st.pawns[pr.for].sex === 'm' ? pr.for : pr.partner) : null;
    proposed(st, id, man === null ? -1 : (settlementIdOf(st, st.pawns[man]) ?? 0), rules, taken, married);
  }
  if (married.length) refreshRoles(st);
}
// A spokesman's match for a member (VB-276; sim/player match verb; pawn.proposal, any pawn's), read daily (matchDay; v the man's
// village): a pair that passes the matching's rules (matchBar, as a wish) is offered by the spokesman `by` to the other side's, with the
// terms its side gives and its own yes given; the others answer as any offer's. One the rules bar is told and dropped, as is one whose
// two are no longer free, or whom `by` no longer speaks for.
function proposed(st: State, by: number, v: number, rules: Rules, taken: Set<number>, married: [number, number][]) {
  const pr = st.pawns[by].proposal,
    free = (id: number) => st.pawns[id] && st.pawns[id].alive && !spokenFor(st, id);
  if (!free(pr.for) || !free(pr.partner) || spokesmanOf(st, pr.for) !== by) {
    st.pawns[by].proposal = undefined; // lint-allow: owner a proposal its two can no longer take is dropped where it is read
    return;
  }
  const w = matchBar(st, pr.for, pr.partner, rules),
    man = st.pawns[pr.for].sex === 'm' ? pr.for : pr.partner;
  if ((settlementIdOf(st, st.pawns[man]) ?? 0) !== v) return;
  if (w.why !== undefined) {
    personEvent(
      st,
      by,
      'wishLapsed',
      `The match you made for ${fullName(st.pawns[pr.for])} cannot be offered: ${w.why}`,
      {
        other: pr.partner,
        reason: 'passed',
        village: settlementIdOf(st, st.pawns[by]),
      },
    );
    st.pawns[by].proposal = undefined; // lint-allow: owner read daily, a proposal the rules bar is told once and dropped
    return;
  }
  if (pr.again > st.t) return; // refused lately
  const m = w.man.id,
    f = w.woman.id;
  if (taken.has(m) || taken.has(f)) return;
  const r = issue(st, {
    actor: by,
    verb: 'offer',
    target: spokesmanOf(st, pr.for === m ? f : m),
    args: {
      basis: 'match',
      gives: { man: m, home: w.home },
      wants: { woman: f },
      ...(pr.terms ? { terms: pr.terms } : {}),
      given: [pr.for === m ? 'manSide' : 'womanSide'],
    },
    source: 'round',
  });
  rules.clear();
  if (isPair(st, m, f)) {
    married.push([m, f]);
    st.pawns[by].proposal = undefined; // lint-allow: owner made, it ends with the yes
  } else if (r === true && heldBy(st, m, 'match')) (taken.add(m), taken.add(f));
}
const X_PAGE = ['askAll'] as const;
export { villageYear, X_PAGE as PAGE, askAll, answerDue, matchDay, matchSteps };

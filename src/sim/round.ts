// @sys sim/round [agency]: the village year (villageYear), matchDay, the moving round run at once only (VB-692): each day a village's step answers the offers
import type { State, Pawn, Offer, Village } from '../types.ts';
import * as VB from '../vb.ts';
import { cal, DAY, YEAR, SEASON_DAYS, HUNGER, MARRIAGE, ASK } from './rules.ts';
import { issue } from './commands.ts';
import * as Crowding from './crowding.ts';
import {
  log,
  age,
  spouseOf,
  settlementIdOf,
  practice,
  spokesmanOf,
  personEvent,
  fullName,
  unplanned,
} from './records.ts';
import { chooseWishes, wishOf, authored } from './wishes.ts';
import { heldBy, conclude, BASES, pawnSide } from './offers.ts';
import { startPlots } from './allotment.ts';
import { VILLAGE_STEPS } from './occasions.ts';
import { countDemand, refreshRoles } from './heirs.ts';
import * as M_sim_tenancy from './tenancy.ts';
import { kinOk, poolFor, sideScore, matchRules, wishedMatches, matchBar, askerOf, askedOf } from './matching.ts';
import { seekVisit } from './visits.ts';
import { askPlace, headPlace, placeAll, placeKey, servantOf } from './places.ts';
import { markCrowded } from './settle.ts';
import { villagesOfStep } from './meetings.ts';
import { askMatch, askFor, staleWhy, freeToMarry, kinPush } from './asking.ts';
//   due to its people (sim/offers, in the order ASK.order; of the matches one is asked by, the best as its side reads it first, VB-693),
//   and one refused asks anew, due the next day; on the first, each village's roles read afresh, then demand, the plots allotted afresh
//   and settlement, island-wide; after the last, what is open lapses. Matches, kin pressure, visits, land, places and servants leaving
//   went to their own days (sim/asking, matchDay; Kim, 9-10 Dec 2026), and the round is off the clock: movingRound runs it at once (the
//   drawer's button, the tests) (split from sim/lifecycle, VB-876)

/** An offer kept in st.offers: it has its id. */
export type KeptOffer = Offer & { id: number };

// The memos of where a couple would live (sim/matching matchRules), and a village's customs (sim/records practice).
type Rules = ReturnType<typeof matchRules>;
type Practice = ReturnType<typeof practice>;
// The days of the round (ASK.passes, a number to compare whatever its value).
const PASSES: number = ASK.passes;
// The moving round (VB-692), run at once only (movingRound; in play each of its jobs is done when asked, and the year's bookkeeping is
// villageYear's: Kim, 9-11 Dec 2026), keeps the steps it ran on when it was on the clock, from noon (VB-201, VB-277). Each day, each
// village's step, a village a step in the order of village id from the one the year turns to (village k of n on step k
// while n is at most VILLAGE_STEPS, else on floor(k * VILLAGE_STEPS / n)): the offers due to its people are answered (answerDue); on the
// first day, then its own round (villageRound), and three phases on fixed steps from 18:00, island-wide: demand, claims on empty farms
// and plots; settlement; and a step where nothing is left (servants leave on their own day, sim/asking courtDay). Fixed, since
// settlement founds villages. After the last day's last step,
// what is open of the round lapses. Nothing is kept from one step for the next, so nothing is saved: the day and the step say what is
// due. `movingRound` runs every step of every day at once (the drawer's button, the tests), each day's offers as due on its day.
const ROUND_STEPS = VILLAGE_STEPS + 3;
// The round chooses nobody (VB-693), so run at once it first holds the asking of each who seeks and holds no offer, as its last
// before the round, due at the round's first step: the year's askings and the round in one (a debug verb, the world's).
function movingRound(st: State) {
  // the first day's noon, or just after now if later, so that what is asked here is answered by the round's steps, not at once
  const noon = Math.floor(st.t / DAY) * DAY + 12,
    from = noon > st.t ? noon : st.t + 1 / 1024;
  for (const e of [...(st.asking || [])])
    if (st.pawns[e.pawn].alive) {
      askFor(st, e.pawn, from);
      kinPush(st, e.pawn); // as on its own asking day (sim/asking askingDay)
    }
  placeAll(st, from); // and each short head's place offer, his own day's (sim/service, VB-694)
  for (let d = 0; d < ASK.passes; d++) for (let n = 0; n < ROUND_STEPS; n++) roundPhase(st, n, d, from + d * DAY);
}
// A step's changes of membership are counted into the crowding once, at its end (VB-1380).
const roundPhase = (st: State, n: number, d = 0, now = st.t) => Crowding.batch(st, () => phase(st, n, d, now));
function phase(st: State, n: number, d: number, now: number) {
  if (n < VILLAGE_STEPS) {
    if (n === 0 && d === 0) {
      chooseWishes(st); // each pawn comes to the round with its wish (sim/wishes, VB-680)
    }
    villagesOfStep(st, n, (v: number) => {
      const married = answerDue(st, v, d, now);
      if (d === 0) villageRound(st, v, married);
    });
    return;
  }
  if (d > 0) {
    if (n === ROUND_STEPS - 1 && d === ASK.passes - 1) lapseRound(st);
    return;
  }
  if (n === VILLAGE_STEPS) {
    countDemand(st); // who wants out: landless adults with no prospect of a farm
    M_sim_tenancy.endTenancies(st); // tenancies refused at a handover or left by their household end (VB-317)
    // empty farms and plots are asked for when asked (sim/asking; Kim, 9 Dec 2026): the round only allots afresh the plots cleared
    // with nobody to have them (sim/allotment)
    startPlots(st, () => false);
  } else if (n === VILLAGE_STEPS + 1)
    markCrowded(st); // the crowding read for the year: its waiting adults draw to leave on their own asking days (sim/asking)
  else if (n === VILLAGE_STEPS + 2 && PASSES === 1) lapseRound(st);
  st.visualDirty = true;
}
// ---- the offers due at the round (VB-692; plan VB-682, section 2) ----
// Village v's step on day d (`now`, its time): the open offers due by now that its people are asked (the basis's `where`), in the order
// of ASK.order, each answered once (conclude: the unanswered by their pawns' judgement). Of the matches, a courting pair's own comes
// first, then the arranged ones by the score as the side asked reads it (matchRead), the best first: so the side of one asked by
// several answers the best offer it holds, and the rest lapse when it has married (no slight, and nobody remembers it), or are
// answered in their turn where the better one came to nothing (VB-693; plan VB-682, 4.1). A match refused or lapsed, the one who
// asked asks anew (askAgain). The queue is read up to the first offer not yet due (it is sorted by due). The couples it married.
function matchRead(st: State, o: Offer) {
  if (o.courted) return Infinity;
  const asked = askedOf(o),
    by = spokesmanOf(st, asked);
  return sideScore(st, st.pawns[o.gives.man], st.pawns[o.wants.woman], 0.5, by, spokesmanOf(st, askerOf(o)));
}
VB.counter(
  'offersAnswered',
  'Open offers answered at a village step of the moving round, a day of it each (sim/round, VB-692)',
);
function answerDue(st: State, v: number | null, d: number, now: number) {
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
    if (o.basis === 'place' && r !== 'yes') placeAgain(st, o, d, now);
    if (o.basis !== 'match') continue;
    if (r === 'yes') married.push([o.gives.man, o.wants.woman]);
    // refused, or lapsed for the marriage of the one asked to another asker (VB-823), the one who asked asks anew
    else askAgain(st, askerOf(o), askedOf(o), d, now);
  }
  if (changed) refreshRoles(st);
  return married;
}
// A place refused or lapsed on day d of the round, its maker offers or asks anew that evening, due the next day (plan, section 2):
// the head to his next adult, the adult to its next head, the one who refused it excepted. Not on the last day.
function placeAgain(st: State, o: Offer, d: number, now: number) {
  if (d >= ASK.passes - 1 || !st.pawns[pawnSide(o.from, 'place')].alive || unplanned(st, pawnSide(o.from, 'place')))
    return;
  const hh = st.households[o.gives.household],
    next = Math.floor(now / DAY) * DAY + DAY + 12,
    adult = servantOf(o);
  if (o.from === adult) askPlace(st, adult, next, { not: hh.holder, anyHands: !!o.anyHands });
  else if (!hh.dissolved && hh.holder === o.from) headPlace(st, hh, next, { not: adult });
}
// After the last day: each offer of the round still open lapses (it was due at the round, and the round is over).
function lapseRound(st: State) {
  for (const o of st.offers.filter((x) => x.round)) conclude(st, o, 'the moving round ended');
}
// Pawn id, refused by `not` on day d of the round, asks anew that evening through its spokesman, due the next day (VB-692): by the
// asking's rule for one pawn (sim/asking's askMatch), the one who refused excepted. Not on the last day (no next day), and not for
// an unplanned pawn or where an unplanned one speaks for the one refused, nor for one whose controller authored the partner it
// wishes (its controller asks by the offer verb; VB-1776).
function askAgain(st: State, id: number, not: number, d: number, now: number) {
  const p = st.pawns[id];
  if (d >= ASK.passes - 1 || !p.alive || spouseOf(st, id) !== null || heldBy(st, id, 'match')) return;
  if (
    unplanned(st, id) ||
    unplanned(st, spokesmanOf(st, id)) ||
    (authored(st, id) && p.wish && p.wish.partner !== null)
  )
    return;
  if (p.ask !== undefined && p.ask !== null) return;
  askMatch(st, id, Math.floor(now / DAY) * DAY + DAY + 12, { not });
}
// The village year's reading (autumn, day ASK.day, 18:00; Kim, 9-11 Dec 2026: the moving round is gone, each job done when asked): the
// wishes chosen afresh, who wants out (st.demand), the tenancies ended, the plots cleared with nobody to have them allotted afresh, and
// the crowding read (its waiting adults draw to leave on their own asking days). Bookkeeping only: nobody is offered or asked here.
function villageYear(st: State) {
  Crowding.batch(st, () => {
    chooseWishes(st);
    countDemand(st);
    M_sim_tenancy.endTenancies(st);
    startPlots(st, () => false);
    markCrowded(st);
    refreshRoles(st);
  });
  st.visualDirty = true;
}
// A village's round (VB-277, VB-693; design.md, A village's round): what is left of it once the wished matches, proposals, kin pressure
// and visits went to their own days (matchDay, sim/asking; Kim, 9-10 Dec 2026): the roles read afresh after its marriages.
function villageRound(st: State, v: number, married: [number, number][]) {
  if (v === 0 || married.length) refreshRoles(st);
}
// The played pawn's wished matches of village v (VB-274, VB-680), each offered by the man's spokesman with the wisher's own yes given.
function offerWished(
  st: State,
  v: number,
  ws: [number, number][],
  rules: ReturnType<typeof matchRules>,
  taken: Set<number>,
  married: [number, number][],
) {
  for (const w of wishedMatches(st, ws, v, rules, taken).values()) {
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
    if (spouseOf(st, m) === f) married.push([m, f]);
    else if (r === true && heldBy(st, m, 'match')) (taken.add(m), taken.add(f));
  }
}
VB.counter('matchDayWalk', 'The living read daily for a wished match or a proposal to offer (sim/round matchDay)');
// Daily (when asked, not at the round: Kim, 9 Dec 2026): the played pawn's wished match (VB-274, VB-680) that passes the matching's
// rules (sim/matching matchBar) is offered by the man's spokesman, the wisher's own yes given, the others answering by their judgement;
// a spokesman's proposal for a member (VB-276) is offered; and on each pawn's own autumn day one free to marry plans a winter visit
// (sim/visits). One walk of the living (matchDayWalk).
function matchDay(st: State) {
  const wishers = new Map<number, [number, number][]>(),
    proposers: number[] = [];
  // the visits' days: the rest of autumn from its day ASK.day, each pawn on its own (id mod those days), planned before the winter
  const span = Math.max(1, SEASON_DAYS - ASK.day),
    since = Math.floor((st.t - (Math.floor(st.t / YEAR) * YEAR + (2 * SEASON_DAYS + ASK.day) * DAY)) / DAY),
    visitDay = since >= 0 && since < span ? since : -1,
    visitors: number[] = [];
  for (const id of st.living || []) {
    const p = st.pawns[id];
    VB.count.matchDayWalk++;
    if (p.proposal) proposers.push(id);
    if (id % span === visitDay) visitors.push(id);
    if (!p.wish || Number.isInteger(p.courting) || spouseOf(st, id) !== null) continue;
    const wish = wishOf(st, id, 'match'),
      v = settlementIdOf(st, p);
    if (typeof wish !== 'number' || v === null) continue;
    if (!wishers.has(v)) wishers.set(v, []);
    wishers.get(v)?.push([id, wish]);
  }
  if (!wishers.size && !proposers.length && !visitors.length) return;
  const rules = matchRules(st),
    taken = new Set<number>(),
    married: [number, number][] = [];
  for (const o of st.offers)
    if (o.basis === 'match') {
      taken.add(o.gives.man);
      taken.add(o.wants.woman);
    }
  // one free to marry and held by no match plans a winter's visit on its own day (sim/visits, VB-289); a played pawn plans its own
  for (const id of visitors)
    if (!st.pawns[id].control && freeToMarry(st, st.pawns[id], taken)) seekVisit(st, id, rules);
  for (const [v, ws] of wishers) offerWished(st, v, ws, rules, taken, married);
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
    free = (id: number) => st.pawns[id] && st.pawns[id].alive && spouseOf(st, id) === null;
  if (!free(pr.for) || !free(pr.partner) || spokesmanOf(st, pr.for) !== by) {
    delete st.pawns[by].proposal; // lint-allow: owner a proposal its two can no longer take is dropped where it is read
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
    delete st.pawns[by].proposal; // lint-allow: owner read daily, a proposal the rules bar is told once and dropped
    return;
  }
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
  if (spouseOf(st, m) === f) {
    married.push([m, f]);
    delete st.pawns[by].proposal; // lint-allow: owner made, it ends with the marriage
  } else if (r === true && heldBy(st, m, 'match')) (taken.add(m), taken.add(f));
}
const X_PAGE = ['movingRound'] as const;
export { villageYear, X_PAGE as PAGE, movingRound, roundPhase, ROUND_STEPS, matchDay };

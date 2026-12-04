// @sys sim/round [agency]: the moving round (autumn days 11 to 13, ASK.passes days; VB-692): on each day each village's step answers the offers
import type { State, Pawn, Offer, KeptOffer, Village } from '../types.ts';
import * as VB from '../vb.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import * as Customs from './customs.ts';
import { cal, DAY, HUNGER, MARRIAGE, ASK } from './rules.ts';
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
import { callFilling } from './help.ts';
import { startPlots } from './allotment.ts';
import { claimFarms, claimableFarm, askLand } from './farmclaims.ts';
import * as M_sim_mill from './mill.ts';
import * as M_sim_keep from './keep.ts';
import { VILLAGE_STEPS } from './occasions.ts';
import * as M_sim_gifts from './gifts.ts';
import * as M_sim_enforcement from './enforcement.ts';
import { payRent } from './heirland.ts';
import { countDemand, refreshRoles } from './heirs.ts';
import * as M_sim_tenancy from './tenancy.ts';
import { kinOk, poolFor, sideScore, matchRules, wishedMatches, matchBar, askerOf, askedOf } from './matching.ts';
import { seekVisit } from './visits.ts';
import { review, leavers } from './courting.ts';
import { oweWages, unpaid, unpaidLeave } from './service.ts';
import { askPlace, headPlace, placeAll, placeKey, servantOf } from './places.ts';
import { payOwed } from './cottage.ts';
import { refreshStanding } from './society.ts';
import { settleRound } from './settle.ts';
import { villagesOfStep } from './meetings.ts';
import { askMatch, askFor, staleWhy } from './asking.ts';
//   due to its people (sim/offers, in the order ASK.order; of the matches one is asked by, the best as its side reads it first, VB-693),
//   and one refused asks anew, due the next day; on the first, each village's round (its store filled, the played pawn's wished match,
//   its kin pressure, the visits its unmatched plan), then demand, claims, settlement and service, island-wide, each made an offer due
//   at once; after the last, what is open lapses (split from sim/lifecycle, VB-876)

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/round', {
  kinBarred: {},
});

const kinOpts = Customs.DIMS[Customs.IDX.kinLimit].opts.map((o) => o[0]); // strictest first
// The memos of where a couple would live (sim/matching matchRules), and a village's customs (sim/records practice).
type Rules = ReturnType<typeof matchRules>;
type Practice = ReturnType<typeof practice>;
// The days of the round (ASK.passes, a number to compare whatever its value).
const PASSES: number = ASK.passes;
VB.counter(
  'kinPairs',
  "Free pawn and candidate pairs read by a village's kin pressure at the end of its round, each can() (sim/round kinPressure, VB-1170)",
);
// Scarcity and plenty of spouses push the marriage limit, a village's own at the end of its round (VB-277): one the step married to a
// partner also allowed under the next stricter option pulls back, at half the weight; an unmatched man of the village, or an unmarried
// woman of it, not held by an offer, who finds no allowed partner among the free of the other sex within reach (VB-288) but would under
// the next looser option pulls towards it. The living's pushes are cleared at the first village's step, a pawn's at marriage and death.
function kinPressure(
  st: State,
  v: number,
  men: Pawn[],
  women: Pawn[],
  others: Pawn[],
  taken: Set<number>,
  married: [number, number][],
  homeFor: Rules['homeFor'],
) {
  const at = (cu: Practice) => kinOpts.indexOf(cu.kinLimit),
    wed = new Set<number>();
  for (const [x, y] of married)
    for (const [a, b] of [
      [x, y],
      [y, x],
    ]) {
      wed.add(a);
      const cu = practice(st, settlementIdOf(st, st.pawns[a])),
        k = at(cu);
      if (k > 0 && kinOk(st, a, b, cu, kinOpts[k - 1]))
        st.pawns[a].kinPush = { to: kinOpts[k - 1], w: MARRIAGE.plentyPush };
    }
  const cu = practice(st, v),
    k = at(cu);
  let blocked = 0;
  if (k < kinOpts.length - 1) {
    const local = women.filter((p: Pawn) => settlementIdOf(st, p) === v),
      free = (o: Pawn) => !taken.has(o.id) && !wed.has(o.id);
    for (const [mine, pool] of [
      [men, women],
      [local, men.concat(others)],
    ]) {
      for (const p of mine) {
        if (!free(p)) continue;
        const can = (o: Pawn, opt: string) => {
          VB.count.kinPairs++;
          return (
            free(o) &&
            (p.sex === 'm' ? homeFor(p, o, cu) : homeFor(o, p, cu)) !== null &&
            kinOk(st, p.id, o.id, cu, opt)
          );
        };
        if (pool.some((o) => can(o, cu.kinLimit)) || !pool.some((o) => can(o, kinOpts[k + 1]))) continue;
        p.kinPush = { to: kinOpts[k + 1], w: MARRIAGE.scarcePush };
        blocked++;
      }
    }
  }
  if (!blocked) return;
  const txt = `At the ${st.cenv.settlements[v].name} moving round, ${blocked} adult${blocked > 1 ? 's' : ''} found no spouse only because of kin.`;
  log(st, txt, { kind: 'kinBarred', village: v, n: blocked });
  st.meetingLog.unshift({ year: cal(st.t).year, text: txt });
  st.meetingLog.length = Math.min(st.meetingLog.length, 30);
}
// The moving round (autumn days 11 to 13: ASK.passes days from sday ASK.day; VB-692) runs on the 6-minute steps from noon (VB-201, VB-277).
// Each day, each village's step, a village a step in the order of village id from the one the year turns to (village k of n on step k
// while n is at most VILLAGE_STEPS, else on floor(k * VILLAGE_STEPS / n)): the offers due to its people are answered (answerDue); on the
// first day, then its own round (villageRound), and three phases on fixed steps from 18:00, island-wide: demand, claims on empty farms
// and plots; settlement; service, what is owed and standing. Fixed, since settlement founds villages. After the last day's last step,
// what is open of the round lapses. Nothing is kept from one step for the next, so nothing is saved: the day and the step say what is
// due. `movingRound` runs every step of every day at once (the drawer's button, the tests), each day's offers as due on its day.
const ROUND_STEPS = VILLAGE_STEPS + 3;
// The round chooses nobody (VB-693), so run at once it first holds the asking of each who seeks and holds no offer, as its last
// before the round, due at the round's first step: the year's askings and the round in one (a debug verb, the world's).
function movingRound(st: State) {
  // the first day's noon, or just after now if later, so that what is asked here is answered by the round's steps, not at once
  const noon = Math.floor(st.t / DAY) * DAY + 12,
    from = noon > st.t ? noon : st.t + 1 / 1024;
  for (const e of [...(st.asking || [])]) if (st.pawns[e.pawn].alive) askFor(st, e.pawn, from);
  placeAll(st, from); // and each short head's place offer, his own day's (sim/service, VB-694)
  for (let d = 0; d < ASK.passes; d++) for (let n = 0; n < ROUND_STEPS; n++) roundPhase(st, n, d, from + d * DAY);
}
// A step's changes of membership are counted into the crowding once, at its end (VB-1380).
const roundPhase = (st: State, n: number, d = 0, now = st.t) => Crowding.batch(st, () => phase(st, n, d, now));
function phase(st: State, n: number, d: number, now: number) {
  if (n < VILLAGE_STEPS) {
    if (n === 0 && d === 0) {
      oweWages(st); // a year served is owed its wage, and wages owed are paid, before any servant marries (sim/service, VB-637)
      review(st); // the courting couples are read: a courtship that has run out ends (sim/courting, VB-036)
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
    claimFarms(st); // empty farms go to claimants by custom before any plot is cleared
    startPlots(
      st,
      (id: number) => claimableFarm(st, id) === null,
      (v, id, site) => askLand(st, id, v.id, { plot: v.id, house: site.house }),
    );
  } else if (n === VILLAGE_STEPS + 1)
    settleRound(st); // adults of a crowded village may leave for new land (docs/review-expansion.md)
  else if (n === VILLAGE_STEPS + 2) {
    // one of a courting couple a head refused (sim/courting, VB-036) and a servant its master has not paid, who goes home first
    // (VB-637), ask a short head for a place whatever the hands at home, due at once (sim/service askPlace, VB-694); the places asked
    // through the year are answered at the villages' steps
    const unhomed = unpaidLeave(st, unpaid(st));
    leaveForService(st, [...leavers(st), ...unhomed]);
    payOwed(st, (from, to, n) => M_sim_gifts.setAside(st, from, to, n, 'share'));
    payRent(st, (from, to, n) => M_sim_gifts.setAside(st, from, to, n, 'rent')); // the half harvest of an heir's fields (VB-034)
    M_sim_enforcement.payRents(st); // a tenancy's quarter of the harvest, to its owner's household (VB-316)
    refreshStanding(st);
    if (PASSES === 1) lapseRound(st);
  }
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
// Those of `ids` (a courting couple a head refused, a servant unpaid with no home to go to) ask a place at once, oldest first.
function leaveForService(st: State, ids: number[]) {
  const going = [...new Set(ids)].map((id) => st.pawns[id]).sort((a, b) => a.born - b.born || a.id - b.id);
  for (const q of going) askPlace(st, q.id, st.t, { anyHands: true });
  refreshRoles(st);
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
VB.counter(
  'roundWalk',
  "Pawn records walked by a village's round to build its pool, once a village (sim/lifecycle, VB-277)",
);
// A village's round (VB-277, VB-693; design.md, A village's round): its alderman calls its households to fill its store; the played pawn's wished match
// (VB-274) is offered, the wisher's own yes given; its kin pressure; and its men who hold no offer plan a visit. The round chooses
// nobody (principle "Every act is a pawn's"): the matches were asked through the year by the spokesmen (sim/asking) and answered in the village's step
// (answerDue: `married`, the couples it married). One walk of the pool (`roundWalk`), and no pass over pairs.
function villageRound(st: State, v: number, married: [number, number][]) {
  const pool = poolFor(st, v); // the living of the villages within a day's walk, and of those visited (sim/matching, VB-288, VB-289)
  VB.count.roundWalk += pool.length;
  if (v === 0) refreshRoles(st);
  if (v === 0) for (const id of st.living || []) st.pawns[id].kinPush = null; // the living's pushes, cleared once a round
  M_sim_keep.round(st, v); // the alderman's keep, beside the store's quarter (VB-463)
  callFilling(st, v); // the alderman calls the store's quarters (VB-673)
  M_sim_mill.round(st, v); // a village's mill decided and founded (VB-093)
  // A pawn's wish for a match (VB-274, VB-680): false leaves it out; a partner it names is found in the walk.
  const wishers: [number, number][] = [],
    proposers: number[] = [], // spokesmen with a match for a member (pawn.proposal, VB-276)
    fed = (p: Pawn) => p.hunger < HUNGER.marryBelow;
  // The pool, in one walk: the village's men who may marry, the women, the other villages' men (kin pressure).
  const men: Pawn[] = [],
    women: Pawn[] = [],
    others: Pawn[] = [];
  for (const id of pool) {
    const p = st.pawns[id];
    p.age = age(st, p);
    if (p.proposal) proposers.push(id);
    // One who courts is in no arranged match: the pair's own offer is theirs (sim/asking)
    if (Number.isInteger(p.courting)) continue;
    const wish = p.wish ? wishOf(st, id, 'match') : null;
    if (typeof wish === 'number') wishers.push([id, wish]);
    if (spouseOf(st, id) !== null || p.retired || !fed(p) || wish === false) continue;
    if (p.ask !== undefined && p.ask !== null && !heldBy(st, id, 'match')) continue; // in another basis's step only (VB-692)
    if (p.age < (p.sex === 'm' ? MARRIAGE.menFrom : MARRIAGE.womenFrom)) continue;
    (p.sex === 'f' ? women : settlementIdOf(st, p) === v ? men : others).push(p);
  }
  // Where each pawn would live if married, and whether the home affords it: matchRules' memos.
  const rules = matchRules(st);
  // A pawn in an open offer is not free to anyone, and counts as matched (VB-293): `taken` holds the held.
  const taken = new Set<number>();
  for (const o of st.offers)
    if (o.basis === 'match') {
      taken.add(o.gives.man);
      taken.add(o.wants.woman);
    }
  // A wished partner who passes the round's rules (sim/matching matchBar) is offered the match by the man's spokesman, the wisher's
  // own yes given: the others answer by their judgement, at once. The rounds of the villages before his hold the woman for it.
  for (const w of wishedMatches(st, wishers, v, rules, taken).values()) {
    const m = w.man.id,
      f = w.woman.id;
    if (taken.has(m) || taken.has(f)) continue;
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
  for (const id of proposers) proposed(st, id, v, rules, taken, married);
  kinPressure(st, v, men, women, others, taken, married, rules.homeFor);
  // One who holds no offer at the round (he found nobody he could ask within a day's walk, or was refused) plans a winter's visit
  // (sim/visits, VB-289).
  for (const p of [...men, ...women])
    if (settlementIdOf(st, p) === v && spouseOf(st, p.id) === null && !heldBy(st, p.id, 'match'))
      seekVisit(st, p.id, rules);
  if (married.length) refreshRoles(st);
}
// A spokesman's match for a member (VB-276; sim/player match verb; pawn.proposal, any pawn's): at the round of the man's village, a pair
// that passes the round's rules (matchBar, as a wish) is offered by the spokesman `by` to the other side's, with the terms its side gives
// and its own yes given; the others answer as any offer's. One the round passes by is told, and stands for the next round; one whose
// two are no longer free, or whom `by` no longer speaks for, is dropped.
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
      `The round passed over the match you made for ${fullName(st.pawns[pr.for])}: ${w.why}`,
      {
        other: pr.partner,
        reason: 'passed',
        village: settlementIdOf(st, st.pawns[by]),
      },
    );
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
export { X_PAGE as PAGE, movingRound, roundPhase, ROUND_STEPS };

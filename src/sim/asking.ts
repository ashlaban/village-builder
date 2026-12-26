// @sys sim/asking [agency]: the asking day (VB-823; plan VB-682, sections 2, 3 and 7): each pawn who seeks reviews its wish on a day of its own once
import type { State, Pawn, Offer, Source, Village, ProjectPlan } from '../types.ts';
import * as VB from '../vb.ts';
import { DAY, YEAR, SEASON_DAYS, HUNGER, MARRIAGE, ASK, TRAVEL, cal } from './rules.ts';
import { on } from './events.ts';
import { issue } from './commands.ts';
import { next as rnd } from './rng.ts';
import * as Due from './due.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import {
  log,
  spouseOf,
  settlementIdOf,
  practice,
  spokesmanOf,
  matchByOf,
  holdingOf,
  fullName,
  unplanned,
  played,
} from './records.ts';
import { freeToWed } from './unwed.ts';
import { hoursBetween } from './villagehours.ts';
import { tieOf } from './ties.ts';
import { chooseWish, wishOf, wishesOf, nextAsking, askingIn, authored } from './wishes.ts';
import { landed, mayHoldFarm } from './holding.ts';
import { conclude, askOf } from './offers.ts';
import { claimableFarm, askLand, barred } from './farmclaims.ts';
import { heirRanking } from './heirranking.ts';
import { placeIfMarried, staysWhy } from './heirs.ts';
import { kinOk, sideScore, matchRules, courts, visitOf, askerOf, askedOf, askedBy, poolFor } from './matching.ts';
import * as Customs from './customs.ts';
import { COURT, review, leavers } from './courting.ts';
import { askPlace, headPlace, servantOf, unpaid, unpaidLeave } from './service.ts';
import { smallVillage, reachOf, settleAsk } from './settle.ts';
import { handover } from './marriage.ts';
import { declareDecision } from './decisions.ts';
import { heirWhy } from './projectmenu.ts';
import { hasPlot, awaitsCottage } from './allotment.ts';
import { siteOf } from './sites.ts';
import { findSite, activePlots, MAX_PLOTS } from './expansion.ts';
import { heldBy, turnedDown } from './offers.ts';
import type { SetTerms } from './terms.ts';
//   a season (the due-queue st.asking of sim/wishes) and, holding no open offer about its future, makes the one its best open rung asks
//   for: a match, by its spokesman (askMatch), answered within the asked side's days at any time of year (dueAnswer; Kim, 5 Dec
//   2026), or, due at the moving round, which answers it, an empty farm (the basis land); a plot, at home or (with no site there) of a small village within
//   reach (VB-697); or a place in service (VB-694, sim/service askPlace); new land is still asked by the round's own walk until VB-696.
//   A head short of hands offers a place on his own day (his birthday: sim/service headPlace).
//   An open offer whose people have died, married or taken a place lapses
//   where it is next read (staleWhy: an asking, or the round). A holder's own day is its birthday: it considers handing the farm on
//   (sim/marriage's rule, VB-824), by an offer due at the round. A courting pair with a child on the way makes its offer out of the
//   round once the pregnancy is known (VB-555: st.courtDue). The player asks by the Decision `ask` (sim/decisions).

/** A couple's child-on-the-way offer waiting in st.courtDue (sim/asking, VB-555): its woman and man (pawn ids), the game hour it is made, and the last
 *  time hunger may put it off. */
export interface CourtDue {
  woman: number;
  man: number;
  t: number;
  until: number;
}

const AUTUMN = 2;
// Whether village v clears as many plots at a time as it may (MAX_PLOTS of its own under way).
const plotsFull = (st: State, v: Village) =>
  activePlots(st, v).filter((q: ProjectPlan) => q.holder.type === 'village').length >= MAX_PLOTS;
// When a match asked now is answered (Kim, 5 Dec 2026: within about 7 days, at any time of year; docs/plans/move-chain.md): the asked
// side's days to answer it (MARRIAGE.offerDays, game days), after which its unanswered answers are given by judgement (sim/offers dueOffers).
const dueAnswer = (st: State) => st.t + MARRIAGE.offerDays * DAY;
// The time an offer made now is due at the moving round: the noon of the round's next day still to come (ASK.passes days from sday
// ASK.day of autumn), this year's or the next's.
function dueRound(st: State) {
  const first = Math.floor(st.t / YEAR) * YEAR + (AUTUMN * SEASON_DAYS + ASK.day) * DAY + 12;
  for (let d = 0; d < ASK.passes; d++) if (first + d * DAY >= st.t) return first + d * DAY;
  return first + YEAR;
}
// Under the custom `matchBy` 'heads' (VB-826) a spokesman asks for a member whatever its wish or courtship: the member's no is its own
const headsOf = (st: State, p: Pawn) => matchByOf(st, p) === 'heads';

// Why open offer o can no longer be answered, or null: one of its people has died; for a match, one of the two has married; for land,
// the asker has taken a place.
function staleWhy(st: State, o: Offer) {
  const ids =
    o.basis === 'match'
      ? [o.gives.man, o.wants.woman]
      : [o.from, o.to].filter((id): id is number => Number.isInteger(id));
  for (const id of ids) {
    const p = st.pawns[id];
    if (!p || !p.alive) return `${p ? fullName(p) : 'one of them'} has died`;
    if (o.basis === 'match' && spouseOf(st, id) !== null) return `${fullName(p)} has married`;
  }
  if (o.courted && st.pawns[o.gives.man].courting !== o.wants.woman) return 'they court no more';
  if (o.basis === 'land' && typeof o.from === 'number' && Number.isInteger(o.from) && landed(st, o.from))
    return `${fullName(st.pawns[o.from])} has taken a place`;
  if (o.basis === 'place' && o.home !== undefined && st.pawns[servantOf(o)].household !== o.home)
    return `${fullName(st.pawns[servantOf(o)])} has moved`;
  return null;
}
// The proposals that stand for a played pawn's answer and can no longer be answered lapse, at the day's end: their time is long (sim/offers
// PROPOSAL), and none is shown whose proposer has died or whose partner has married.
function lapseStale(st: State) {
  for (const o of st.offers.filter((x) => x.judged !== undefined)) {
    const why = staleWhy(st, o);
    if (why !== null && st.offers.includes(o)) conclude(st, o, why);
  }
}
// ---- the match, asked for one pawn (VB-823, VB-693; plan VB-682, sections 2 and 4.1) ----
// Pawn id's spokesman offers it in marriage, due at `due`, to the best-scoring partner the gate allows (unmarried, of age, fed, not
// retired, not wishing otherwise, courting nobody; the kin limit of the man's village's custom; a home under the residence custom:
// the means are read at the round, by those who answer), of those within a day's walk or of a village one of the two visited (VB-288,
// VB-289), who ask in no open match themselves and are asked by fewer than ASK.held (who is spoken for is news), the nearest
// villages first, at most ASK.pool of them weighed (asksWeighed). The score is the spokesman's own reading (sim/matching sideScore):
// the fancy is drawn once for each weighed and the best one's is kept on the offer, and his opinion of the other spokesman counts.
// The unmarried of 18 or more are read from the queue's part of each village within reach (askingIn; askWalk). `not`: one it may not ask
// (who has just refused it); `only`: the one it wishes. 'made', or what stood in the way: 'nobody', or why the offer was refused.
// The villages by land from v (ids), the nearest first, v itself first, the ties by id: [{w, h}]; and `seen`, the one the asker visited
// (null: none), where it lies over the sea, as one a day's walk away.
function villagesByReach(st: State, v: number, seen: number | null) {
  const out = [{ w: v, h: 0 }];
  for (let w = 0; w < st.villages.length; w++) {
    const h = w === v ? Infinity : hoursBetween(st, v, w);
    if (h < Infinity) out.push({ w, h });
    else if (w === seen && w !== v) out.push({ w, h: TRAVEL.dayWalk });
  }
  return out.sort((a, b) => a.h - b.h || a.w - b.w);
}
VB.counter(
  'asksWeighed',
  'Candidates weighed at an asking or an ask anew, by either side: at most ASK.pool a call (sim/asking askMatch, VB-823, VB-693)',
);
VB.counter(
  'askWalk',
  'Entries of the asking queue read for the unmarried of the other sex within reach, a match asked (sim/asking askMatch, VB-823)',
);
const turnedDownMatch = (st: State, c: Cand) =>
  turnedDown(st, { basis: 'match', from: c.m.id, to: c.f.id, gives: { man: c.m.id }, wants: { woman: c.f.id } });
// Who a pawn asks: not one who has just refused it, only a named partner, or among those of the gathering.
type AskOpts = { not?: number | null; only?: number | null; among?: Map<number, number[]> | null };
// `among`: only those of the gathering (a Map, village id -> pawn ids present, VB-298): nobody of the pawn's own village, no queue read.
function askMatch(st: State, id: number, due: number, opts: AskOpts = {}) {
  const p = st.pawns[id];
  if (settlementIdOf(st, p) === null || (Number.isInteger(p.courting) && !headsOf(st, p))) return 'nobody'; // one who courts asks no other (askCourted, VB-036)
  if (settling(st).has(id) || !freeToWed(st, p)) return 'nobody'; // one of a settlers' party marries once moved (sim/sites)
  const speaker = spokesmanOf(st, id);
  let best: (Cand & { fancy: number }) | null = null,
    bs = -Infinity;
  for (const c of candidates(st, id, opts)) {
    if (turnedDownMatch(st, c)) continue; // a played pawn's no, lately: another is asked
    VB.count.asksWeighed++;
    const fancy = rnd(st.rng.society),
      s = sideScore(st, c.m, c.f, fancy, speaker, spokesmanOf(st, c.to));
    if (s > bs) {
      bs = s;
      best = { ...c, fancy };
    }
  }
  if (!best || bs < MARRIAGE.minScore) return 'nobody';
  const args: AskArgs = { for: id, partner: best.to, fancy: best.fancy, answerBy: due },
    r = issue(st, { actor: speaker, verb: 'choose', args: { key: 'ask', args }, source: 'asking' });
  return r === true && askOf(st, p.id) !== null ? 'made' : r === true ? 'nobody' : r;
}
type Cand = { m: Pawn; f: Pawn; home: number; to: number; promise?: number };
// Whether pawn id's head could give it a torp to marry into (Kim, 8 Dec 2026: a landless younger son may be betrothed on the promise of a
// torp, when his head could build one): one is under way for it, or the head may begin one now (sim/projectmenu heirWhy: its site, the
// village's leave) and its household has the means to marry (`affords`).
function promised(st: State, id: number, affords: (h: number) => boolean) {
  const p = st.pawns[id],
    hh = p.household === null ? null : st.households[p.household];
  return (
    !!hh &&
    !hh.dissolved &&
    hh.holder !== id &&
    (hasPlot(st, id) || awaitsCottage(st, id) || (affords(hh.id) && heirWhy(st, hh, id) === null))
  );
}
// The pawns of a settlers' party whose site is under way (sim/sites): asked by nobody and asking nobody until they have moved, as the
// round's answers once kept them (answered when due, at any time of year, a match would take one from the party).
const settling = (st: State) => new Set(st.sites.flatMap((x) => x.party.all));
// The partners pawn id may be asked to (askMatch's gate): {m, f, home, to}, the nearest villages first, at most ASK.pool of them. Reads only.
function* candidates(st: State, id: number, { not = null, only = null, among = null }: AskOpts = {}): Generator<Cand> {
  const p = st.pawns[id],
    v = settlementIdOf(st, p),
    man = p.sex === 'm';
  if (v === null) return;
  const asked = new Map(),
    asks = new Set();
  for (const o of st.offers)
    if (o.basis === 'match') {
      asked.set(askedOf(o), (asked.get(askedOf(o)) || 0) + 1);
      asks.add(askerOf(o));
    }
  const rules = matchRules(st),
    mine = rules.place(id),
    away = settling(st);
  const pledged = new Map<number, boolean>();
  let n = 0;
  // The villages by land, the nearest first (the own village first), each read from its own part of the queue; the reading stops once
  // ASK.pool are weighed, so the villages beyond are never read (VB-1169).
  for (const { w: qv } of villagesByReach(st, v, visitOf(st, p))) {
    if (n >= ASK.pool) break;
    const [vm, vf] = man ? [v, qv] : [qv, v];
    let cu = null;
    if (among && qv === v) continue;
    for (const e of among ? (among.get(qv) || []).map((pawn) => ({ pawn })) : askingIn(st, qv)) {
      VB.count.askWalk++;
      const q = st.pawns[e.pawn];
      if (q.sex === p.sex || q.id === not || (only !== null && q.id !== only) || !freeToWed(st, q)) continue;
      if (q.household === null || q.hunger >= HUNGER.marryBelow || away.has(q.id)) continue;
      if (asks.has(q.id) || (asked.get(q.id) || 0) >= ASK.held) continue;
      if (!headsOf(st, q) && (Number.isInteger(q.courting) || (q.wish && wishOf(st, q.id, 'match') === false)))
        continue;
      if (qv !== v && !courts(st, man ? p : q, man ? q : p, vm, vf)) continue; // a day's walk, or visited (VB-289)
      if (n >= ASK.pool) break;
      if (cu === null) cu = practice(st, vm);
      const [m, f] = man ? [p, q] : [q, p];
      if (!kinOk(st, m.id, f.id, cu)) continue;
      const home = man ? rules.homeFor(m, f, cu, mine) : rules.homeFor(m, f, cu, undefined, mine);
      if (home !== null) {
        n++;
        yield { m, f, home, to: q.id };
        continue;
      }
      // no home under the custom: betrothed on the promise of a torp for one of them (Kim, 8 Dec 2026), living where it lives till then
      if (cu.residence !== 'land') continue;
      const pr = [m.id, f.id].find((x) => {
        if (!pledged.has(x)) pledged.set(x, promised(st, x, rules.affords)); // once a walk: the site is sought
        return pledged.get(x);
      });
      if (pr === undefined) continue;
      n++;
      yield { m, f, home: st.pawns[pr].household as number, to: q.id, promise: pr };
    }
  }
}
// The command that makes the match offer of candidate c (offerMatch)
const offerCommand = (
  st: State,
  speaker: number,
  c: Cand,
  due: number,
  source: Source,
  fancy?: number,
  terms?: SetTerms,
) => ({
  actor: speaker,
  verb: 'offer' as const,
  target: spokesmanOf(st, c.to),
  args: {
    basis: 'match' as const,
    gives: { man: c.m.id, home: c.home, ...(c.promise === undefined ? {} : { promise: c.promise }) },
    wants: { woman: c.f.id },
    due,
    ...(fancy === undefined ? {} : { fancy }),
    ...(terms === undefined ? {} : { terms }),
  },
  source,
});
// The match offer of m and f, to live at `home`, made by `speaker` to the other side's spokesman, due at `due` (the asked side's days to
// answer): true, or why it was not made.
// What its controller has asked for is not asked of it again: a played pawn that wishes for this very partner, and the speaker whose
// controller chose the asking (`chosen`), have said yes in the asking (sim/offers: a proposal unanswered lapses).
function offerMatch(
  st: State,
  speaker: number,
  c: Cand,
  due: number,
  source: Source,
  fancy?: number,
  chosen = false,
  terms?: SetTerms,
) {
  const r = issue(st, offerCommand(st, speaker, c, due, source, fancy, terms));
  if (r !== true) return r;
  const pair = [c.m.id, c.f.id];
  for (const id of new Set([...pair, speaker])) {
    const o = st.offers.find((x) => x.basis === 'match' && x.gives.man === pair[0] && x.wants.woman === pair[1]);
    if (!o || !played(st, id) || !o.answers.some((a) => a.by === id && a.yes === null)) continue;
    const other = id === pair[0] ? pair[1] : id === pair[1] ? pair[0] : null;
    if ((chosen && id === speaker) || (other !== null && wishOf(st, id, 'match') === other))
      issue(st, { actor: id, verb: 'answer', target: o.id, args: { yes: true }, source });
  }
  return r;
}
// Whether a woman's side asks a match now (VB-693; plan, section 4.1): one who holds a farm and speaks for herself asks as a man
// does; another where nobody asks for her, on any day of the year (Kim, 25 Dec 2026: heads negotiate a marriage on any day).
function herSideAsks(st: State, id: number) {
  if (matchByOf(st, st.pawns[id]) === 'couple') return true; // the couple: she asks as he does, from the first day (VB-826)
  if (holdingOf(st, id) !== null && spokesmanOf(st, id) === id) return true;
  return askedBy(st, id) === 0;
}
// ---- the courting pair's own offer (VB-036; plan VB-682, sections 3 and 4.1) ----
// Pawn id courts: the pair's offer, due at `due` (the round), if they hold none and the gate allows them: the ages to marry, the kin
// limit of the man's village, a home under the residence custom (the means and the two's hunger are read at the round, where it
// settles: sim/marriage). No score is asked: their liking replaces it. It is made by the man to the woman, or by her where she
// speaks for herself and he does not; the two, and a spokesman of either, answer it at the round as any match (by opinion).
// 'made', 'held' (an offer of theirs is open), or 'wait' (the gate does not yet allow them: they wait, courting). `round` false: an
// offer out of the round (a child on the way, VB-555), due at `due`.
function askCourted(st: State, id: number, due = dueAnswer(st), round = false) {
  const p = st.pawns[id],
    q = st.pawns[p.courting],
    [m, f] = p.sex === 'm' ? [p, q] : [q, p];
  if (askOf(st, m.id) !== null) return 'held';
  if (!freeToWed(st, m) || !freeToWed(st, f)) return 'wait';
  if (m.household === null || f.household === null) return 'wait';
  const cu = practice(st, settlementIdOf(st, m));
  if (!kinOk(st, m.id, f.id, cu)) return 'wait';
  const home = matchRules(st).homeFor(m, f, cu);
  if (home === null) return 'wait';
  const hers = spokesmanOf(st, f.id) === f.id && spokesmanOf(st, m.id) !== m.id,
    r = issue(st, {
      actor: hers ? f.id : m.id,
      verb: 'offer',
      target: hers ? m.id : f.id,
      args: { basis: 'match', gives: { man: m.id, home }, wants: { woman: f.id }, due, ...(round ? { round } : {}) },
      source: 'courting',
    });
  return r === true && askOf(st, m.id) !== null ? 'made' : 'wait';
}
// ---- the Decision "Ask for the hand" (docs/plans/move-chain.md, `ask`; Kim, 5 Dec 2026) ----
// A spokesman asks a match for one it speaks for (itself, or an unmarried member of its household) with one partner it names, by the
// same offer as an asking's (offerMatch), answered within the asked side's days (dueAnswer). Its options: for each such member, the best
// ASK_SHOWN partners of askMatch's gate as the spokesman reads them (no fancy: the middle of its draw). A pawn not played asks on its
// asking day (askFor), which is its review for this Decision: it weighs the partners with its fancy and takes the Decision through the
// same verb, check and record as the player (Kim, 13 Dec 2026: one path), its `fancy` and `answerBy` carried in the args.
const ASK_SHOWN = 3;
// The unmarried of age pawn speaks for who are in no open match, hold no other open offer about their future (a pawn holds one:
// sim/offers), are of no settlers' party (askMatch) and court nobody (a courting pair asks for itself, askCourted).
function askFors(st: State, pawn: number) {
  const p = st.pawns[pawn],
    ids = p.household === null ? [pawn] : [...new Set([pawn, ...st.households[p.household].members])];
  return ids.filter((id) => {
    const q = st.pawns[id];
    return (
      freeToWed(st, q) &&
      q.household !== null &&
      spokesmanOf(st, id) === pawn &&
      !heldBy(st, id, 'match') &&
      askOf(st, id) === null &&
      !siteOf(st, id) &&
      !(Number.isInteger(q.courting) && !headsOf(st, q))
    );
  });
}
type AskArgs = { for?: number; partner?: number; fancy?: number; answerBy?: number; terms?: SetTerms };
declareDecision('ask', {
  label: 'Ask for the hand',
  icon: 'family',
  who: (st, pawn) => askFors(st, pawn).length > 0,
  options: (st, pawn) => {
    const out = [];
    for (const id of askFors(st, pawn)) {
      const read = [...candidates(st, id)].map((c) => ({
        partner: c.to,
        s: sideScore(st, c.m, c.f, 0.5, pawn, spokesmanOf(st, c.to)),
      }));
      read.sort((a, b) => b.s - a.s || a.partner - b.partner);
      for (const r of read.slice(0, ASK_SHOWN)) out.push({ for: id, partner: r.partner });
    }
    return out;
  },
  title: (st, pawn, a: AskArgs) =>
    a.for === undefined || a.partner === undefined
      ? 'Ask for the hand'
      : `Ask for the hand of ${fullName(st.pawns[a.partner])}` +
        (a.for === pawn ? '' : ` for ${st.pawns[a.for].given}`),
  prereqs: (st, pawn, a: AskArgs) => {
    const c = askable(st, pawn, a),
      yes = (k: string, sort: 'material' | 'place' | 'social' | 'position', met: boolean) => ({
        k,
        sort,
        have: met ? 1 : 0,
        need: 1,
        unit: '',
        met,
      });
    const p = a.for === undefined ? null : st.pawns[a.for];
    return [
      yes('free to marry', 'position', !!p && askFors(st, pawn).includes(p.id)),
      yes('fed', 'material', !!p && p.hunger < HUNGER.marryBelow),
      yes('a match within the custom', 'social', c !== null),
    ];
  },
  take: (st, pawn, a: AskArgs) => {
    const c = askable(st, pawn, a);
    if (!c || a.for === undefined || a.partner === undefined) return 'asked for a hand, too late';
    const chosen = a.answerBy === undefined, // by its controller, not its asking day: it may ask again for one it turned down
      by = a.answerBy ?? dueAnswer(st),
      r = offerMatch(st, pawn, c, by, chosen ? 'player' : 'asking', a.fancy, chosen, a.terms);
    if (r !== true) return `could not ask for the hand of ${fullName(st.pawns[a.partner])}: ${r}`;
    return (
      `Asked for the hand of ${fullName(st.pawns[a.partner])}` + (a.for === pawn ? '' : ` for ${st.pawns[a.for].given}`)
    );
  },
});
// The candidate of pawn's ask args `a` (for, partner) if askMatch's gate still allows it, else null.
function askable(st: State, pawn: number, a: AskArgs) {
  if (a.for === undefined || a.partner === undefined || !st.pawns[a.for] || !st.pawns[a.partner]) return null;
  if (!askFors(st, pawn).includes(a.for)) return null;
  for (const c of candidates(st, a.for, { only: a.partner })) return c;
  return null;
}
// The command by which pawn would ask by args `a` now, or null where it may not (the table of an ask not yet made: sim/table)
function askOffer(st: State, pawn: number, a: AskArgs) {
  const c = askable(st, pawn, a);
  return c && offerCommand(st, pawn, c, dueAnswer(st), 'player');
}
VB.counter('asksMade', 'Offers made at an asking (sim/asking, VB-823)');
// The courtship begins (sim/courting): their offer is made at once, if the gate allows them
on('courting', 'sim/asking', (st: State, d) => {
  if (askCourted(st, d.man) === 'made') {
    VB.count.asksMade++;
  }
});
// ---- a child on the way: the offer out of the round (VB-555; design.md, Courting: A child on the way) ----
// @state st.courtDue[]: absent or [], else the couples whose child on the way is not yet known, each {woman, man (pawn ids), t (game
//   hours: when the pregnancy is known and their offer made), until (the last time hunger may put it off)}, sorted by t. An entry a
//   pregnancy while courting; written here only. Plain data, saved.
const tOf = (e: CourtDue) => e.t;
on('conceivedCourting', 'sim/asking', (st: State, d) => {
  const t = st.t + COURT.known * DAY;
  Due.append(st.courtDue || (st.courtDue = []), { woman: d.woman, man: d.man, t, until: t + COURT.wait * DAY }, t, tOf);
});
// The couple of entry e, the pregnancy now known: their offer is made at once, by the round's acts and under its rules (askCourted:
// the ages, a home under the residence custom, the kin limit; the means and their hunger where it settles), or their open offer of
// the round is answered now (sim/offers conclude, early): the unplayed answer at once, the played pawn has the basis's days. While either
// of the two is too hungry to marry it is put off a day at a time, until e.until. Nothing is made where they court no more, one has
// married, either is in service (it waits for the round: VB-634) or the man holds an offer of another basis; refused or not
// allowed, they are offered again at the round, by their asking. What came of it, for the tests.
function offerKnown(st: State, e: CourtDue) {
  const f = st.pawns[e.woman],
    m = st.pawns[e.man];
  if (!f.alive || !m.alive || f.courting !== m.id || spouseOf(st, f.id) !== null) return 'gone';
  if (f.servant || m.servant) return 'service';
  if (!(f.hunger < HUNGER.marryBelow && m.hunger < HUNGER.marryBelow)) {
    if (e.t + DAY > e.until) return 'hungry';
    if (!st.courtDue) throw new Error('offerKnown: st.courtDue is missing, so a hungry couple cannot be put off');
    const later = { ...e, t: e.t + DAY };
    Due.append(st.courtDue, later, later.t, tOf);
    return 'later';
  }
  if (askOf(st, m.id) !== null) {
    const o = st.offers.find((x) => x.id === askOf(st, m.id));
    return o && o.basis === 'match' && o.courted ? conclude(st, o, null, true) : 'held';
  }
  if (askCourted(st, m.id, st.t, false) === 'wait') return spouseOf(st, m.id) === f.id ? 'yes' : 'wait';
  return 'open';
}
// At ASK.hour, before the askings: the couples whose pregnancy is known by now (the head of the queue only; Rules for cost, 4).
// Daily, the courting couples are read (when asked, not at the round: Kim, 9 Dec 2026): a courtship that has run out ends (VB-036),
// and one of a couple a head refused half a year ago, who holds that head in ill will, asks for a place whatever the hands at home; and
// a servant its master owes more than SERVICE.unpaid years' wages goes home (VB-637), or with no home to go to asks a place, on the
// day it is owed that much (when asked, not at the round: Kim, 9 Dec 2026). Oldest first.
function courtDay(st: State) {
  review(st);
  const going = [...new Set([...leavers(st), ...unpaidLeave(st, unpaid(st))])];
  for (const id of going.sort((a, b) => st.pawns[a].born - st.pawns[b].born || a - b))
    askPlace(st, id, dueAnswer(st), { anyHands: true, round: false });
  const q = st.courtDue;
  while (q && q.length && q[0].t <= st.t) {
    const e = q.shift();
    if (!e) throw new Error('courtDay: the queue of courtDue shrank under its own head');
    offerKnown(st, e);
  }
}
VB.counter('askings', 'Askings held: a pawn who seeks, on its asking day once a season (sim/asking, VB-823)');
// ---- the asking ----
// One who holds an open offer asks nothing: the offer lapses if its people have died, married or taken a place (it asks again next time).
function heldAsk(st: State, p: Pawn) {
  const o = st.offers.find((x) => x.id === askOf(st, p.id)),
    why = o ? staleWhy(st, o) : null;
  if (o && why) conclude(st, o, why);
  return 'held';
}
// The rungs of land for pawn id (r 'farm', 'plot' or 'party'), asked when asked and answered within its days (Kim, 9 Dec 2026), not
// at the round: the ask made ('farm', 'plot'), 'nobody' for new land (askingDay draws for it, and an heir stays: VB-696), 'tried'
// where it asked and nobody took it up, or null where the rung is not open. `round`: an ask of the round.
function landRung(st: State, id: number, r: string, answered: number, round: boolean, heirFirst: boolean) {
  const p = st.pawns[id];
  // one of a party building a new farm asks none at home: it waits for the move (sim/sites)
  if ((!mayHoldFarm(st, id, 'ask') && r !== 'party') || siteOf(st, id)) return null;
  if (r === 'farm') {
    const f = claimableFarm(st, id);
    if (f === null) return null;
    if (heirFirst && placeIfMarried(st, id) !== null) return 'stay'; // the heir stays
    askLand(st, id, f.village, { farm: f.id }, answered, round);
    return askOf(st, p.id) !== null ? 'farm' : 'tried';
  }
  // open by the year's crowding (sim/settle markCrowded): a plot where the village is not crowded, new land where it is (plan, section 3)
  const v = st.villages[settlementIdOf(st, p) ?? -1];
  if (!v || !!v.crowded !== (r === 'party')) return null;
  // new land: one of a crowded village draws to leave on its own day, whatever else it asked (askingDay)
  if (r === 'party') return 'nobody';
  // a plot is asked of the one who speaks for the village
  if (hasPlot(st, id) || claimableFarm(st, id) !== null || plotsFull(st, v)) return null;
  if (heirFirst && placeIfMarried(st, id) !== null) return 'stay'; // the heir stays
  if (!findSite(st, v)) return null;
  // its site found when the plot is granted (sim/expansion plotGranted): another's plot may take this one meanwhile
  askLand(st, id, v.id, { plot: v.id }, answered, round);
  return askOf(st, p.id) !== null ? 'plot' : 'tried';
}
// Pawn id's asking (plan, section 3): an open offer it holds lapses if its people have died, married or taken a place (it asks again on
// its next day); else it reviews its wish (not one its controller authored, VB-1776) and walks its rungs, best first, to Stay: Heir
// (first in line at home: it stays, and asks no rung that leaves home), Marry (one of age: askMatch, the man's side, and a woman's by herSideAsks),
// An empty farm (a landless adult who is not the heir it wishes to be: the farm it may claim, by the basis land), and the rest, which
// the round's walk still asks for (and where it finds an heir staying).
// A controlled pawn's asking, and that of one it speaks for, is any pawn's, by the wish its controller set (its ranking; for a match as it
// would, the one it names, or not this year: VB-693, the round's matcher having gone, which did this for it): the player answers
// the offer. `at`: the asking is held as the last before the round, its offer due at that time (the round run
// at once). What came of it: 'held', 'match', 'farm', 'place', 'round', 'nobody' (a rung it could ask found nobody) or 'stay'.
function askFor(st: State, id: number, at: number | null = null) {
  const late = at !== null,
    due = late ? at : dueRound(st),
    answered = late ? at : dueAnswer(st); // a match is answered within the asked side's days, not at the round
  VB.count.askings++;
  const p = st.pawns[id];
  if (askOf(st, p.id) !== null) return heldAsk(st, p);
  if (!authored(st, id)) chooseWish(st, id);
  // one who courts asks for the one it courts, whoever speaks for it, and for no other match (VB-036); the rungs of land stay open
  // to it, which may be the place the two wait for
  const courting = Number.isInteger(p.courting);
  if (courting) {
    const r = askCourted(st, id, answered);
    if (r !== 'wait') return r === 'made' ? 'match' : 'held';
  }
  const rank = wishesOf(st, id).rank;
  let heirFirst = false,
    tried = false;
  for (const r of rank) {
    if (r === 'stay') break;
    if (r === 'heir') {
      heirFirst = true; // read only where a rung would take it from home (placeIfMarried ranks the heirs)
      continue;
    }
    if (r === 'match') {
      if ((courting && !headsOf(st, p)) || !freeToWed(st, p)) continue;
      // one asked by an open match asks none itself: its side answers the best it holds at the round (VB-693)
      if (p.sex === 'm' ? askedBy(st, id) > 0 : !herSideAsks(st, id)) continue;
      const w = wishOf(st, id, 'match');
      tried = true;
      if (askMatch(st, id, answered, { only: typeof w === 'number' ? w : null }) === 'made') return 'match';
      continue;
    }
    if (r === 'farm' || r === 'plot' || r === 'party') {
      const got = landRung(st, id, r, answered, late, heirFirst); // of the round only where the round is run at once
      if (got === 'tried') tried = true;
      else if (got === 'nobody') return tried ? 'nobody' : 'round';
      else if (got !== null) return got;
      continue;
    }
    if (r === 'service') {
      if (heirFirst && placeIfMarried(st, id) !== null) return 'stay'; // the heir stays
      // a servant stays without asking, unless its master's house would not be left short without it (VB-634)
      // asked when asked, answered within its days (Kim, 9 Dec 2026); at the round (the world's debug verb), on its second day
      const made = late
        ? askPlace(st, id, due + (ASK.passes > 1 ? DAY : 0))
        : askPlace(st, id, answered, { round: false });
      if (made === 'shut') continue;
      tried = true;
      if (made === 'made') return 'place';
      continue;
    }
  }
  return tried ? 'nobody' : 'stay';
}
VB.counter(
  'callWalk',
  'The asking queue read for a pawn whose asking found nobody, to find a farm to call at (sim/asking callAround, VB-1119)',
);
// The rung of an unmarried pawn whose asking found nobody to ask (VB-1119): it calls, by the verb `call`, at the nearest farm of
// another village within a day's walk that holds one it does not know yet and might marry; not while it is unplanned (its controller's to order).
// One look over the asking queue for a pawn whose asking found nobody (at most once a season, a pawn's asking day), the verb allows one
// call a week; counted in callWalk.
function callAround(st: State, id: number) {
  const p = st.pawns[id];
  if (unplanned(st, id) || !freeToWed(st, p) || p.household === null) return;
  const v = settlementIdOf(st, p),
    pool = [];
  if (!st.asking) throw new Error('callAround: st.asking (the asking queue) is missing');
  for (const e of st.asking) {
    VB.count.callWalk++;
    const q = st.pawns[e.pawn],
      qv = q.sex === p.sex || !freeToWed(st, q) || q.household === null ? null : settlementIdOf(st, q);
    if (qv === null || qv === v || tieOf(st, id, q.id) > 0) continue;
    const h = hoursBetween(st, v, qv);
    if (h <= TRAVEL.dayWalk && q.household !== null)
      pool.push({ h, farm: st.households[q.household].farmstead, q: q.id });
  }
  pool.sort((a, b) => a.h - b.h || a.q - b.q);
  for (const { farm } of pool.slice(0, ASK.pool))
    if (farm !== null && issue(st, { actor: id, verb: 'callAt', target: farm, source: 'asking' }) === true) return;
}
VB.counter('asksNobody', 'Askings whose rungs found nobody to ask (sim/asking, VB-823)');
// Daily at ASK.hour: the askings due, read from the head of the queue (Rules for cost, 4). asksMade counts the offers made, asksNobody
// the askings whose rungs found nobody to ask.
function askingDay(st: State) {
  courtDay(st);
  if (!st.asking) throw new Error('askingDay: st.asking (the asking queue) is missing');
  while (st.asking.length && st.asking[0].t <= st.t) {
    const id = nextAsking(st);
    if (id === null) continue;
    // one of a crowded village first draws to leave for new land on its own day, whatever it asks then (sim/settle settleAsk; Kim,
    // 10 Dec 2026), as all did at the round: not one who holds an offer
    settleAsk(st, id);
    const r = askFor(st, id);
    if (r === 'match' || r === 'farm' || r === 'plot' || r === 'place') {
      VB.count.asksMade++;
    } else if (r === 'nobody') {
      VB.count.asksNobody++;
      callAround(st, id);
    }
    kinPush(st, id);
  }
}
// ---- kin pressure on the person's own day (VB-277; Kim, 10 Dec 2026: on each person's own day, not the village's round) ----
// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/asking', {
  kinBarred: {},
});
const kinOpts = Customs.DIMS[Customs.IDX.kinLimit].opts.map((o) => o[0]); // strictest first
VB.counter(
  'kinPairs',
  'Candidates read for an unmatched pawn on its asking day by kin pressure, each can() (sim/asking kinPush, VB-1170)',
);
// One free to marry (sim/unwed) and to be asked now, as the matching reads it: courting nobody, fed, not wishing against a match,
// held by no open offer of another basis's and asked in no match (`taken`).
function freeToMarry(st: State, p: Pawn, taken: Set<number>) {
  if (!freeToWed(st, p) || p.household === null || Number.isInteger(p.courting) || taken.has(p.id)) return false;
  if (p.hunger >= HUNGER.marryBelow || (p.wish && wishOf(st, p.id, 'match') === false)) return false;
  return askOf(st, p.id) === null;
}
// Pawn id, its asking done: free and unmatched, it finds no allowed partner among the free of the other sex within reach (VB-288) but
// would under the next looser option of its village's kin limit, so it pushes towards it; else its push is cleared. Read by
// sim/society's drift (pawn.kinPush).
function kinPush(st: State, id: number) {
  const p = st.pawns[id],
    v = settlementIdOf(st, p);
  if (!p.alive || spouseOf(st, id) !== null) return;
  p.kinPush = null;
  const taken = new Set<number>();
  for (const o of st.offers)
    if (o.basis === 'match') {
      taken.add(o.gives.man);
      taken.add(o.wants.woman);
    }
  if (v === null || !freeToMarry(st, p, taken)) return;
  const cu = practice(st, v),
    k = kinOpts.indexOf(cu.kinLimit);
  if (k < 0 || k >= kinOpts.length - 1) return;
  const homeFor = matchRules(st).homeFor,
    others = poolFor(st, v)
      .map((o) => st.pawns[o])
      .filter((o) => o.sex !== p.sex && freeToMarry(st, o, taken));
  const can = (o: Pawn, opt: string) => {
    VB.count.kinPairs++;
    return (p.sex === 'm' ? homeFor(p, o, cu) : homeFor(o, p, cu)) !== null && kinOk(st, p.id, o.id, cu, opt);
  };
  if (others.some((o) => can(o, cu.kinLimit)) || !others.some((o) => can(o, kinOpts[k + 1]))) return;
  p.kinPush = { to: kinOpts[k + 1], w: MARRIAGE.scarcePush };
  log(st, `${fullName(p)} of ${st.cenv.settlements[v].name} found no spouse only because of kin.`, {
    kind: 'kinBarred',
    pawn: id,
    village: v,
    n: 1,
  });
}
// A wedding the next stricter kin limit would also allow pulls each of the two back towards it, at half the weight (VB-277; at the
// wedding: Kim, 10 Dec 2026).
on('married', 'sim/asking', (st: State, d: { a: number; b: number }) => {
  for (const [a, b] of [
    [d.a, d.b],
    [d.b, d.a],
  ]) {
    const v = settlementIdOf(st, st.pawns[a]);
    if (v === null) continue;
    const cu = practice(st, v),
      k = kinOpts.indexOf(cu.kinLimit);
    if (k > 0 && kinOk(st, a, b, cu, kinOpts[k - 1]))
      st.pawns[a].kinPush = { to: kinOpts[k - 1], w: MARRIAGE.plentyPush };
  }
});
VB.counter(
  'gatherMatchWalk',
  'Pawns present on the last day of a gathering, read for the matches made there (sim/asking, VB-298)',
);
// The gathering's second purpose (VB-298; design.md, The gathering, Marriages between villages): on its last day each unmarried man of age
// among those present asks a woman of another village there by the round's acts (askMatch, with the round's rules and score, of those
// present only), and the offer is answered there and then (sim/offers conclude, early), since the round is past. The men by id. The
// matches made are marriages of st.unions, which the gathering counts.
on('gatheringEnds', 'sim/asking', (st: State, d) => {
  const among = new Map(),
    men = [];
  for (const id of d.present) {
    const p = st.pawns[id];
    VB.count.gatherMatchWalk++;
    if (p.household === null || !freeToWed(st, p)) continue;
    const hh = st.households[p.household],
      v = hh.farmstead === null ? null : st.farmsteads[hh.farmstead].village;
    if (v === null) continue;
    if (!among.has(v)) among.set(v, []);
    among.get(v).push(id);
    if (p.sex === 'm') men.push(id);
  }
  for (const id of men.sort((a, b) => a - b)) {
    const p = st.pawns[id];
    if (!freeToWed(st, p) || askOf(st, p.id) !== null || (p.wish && wishOf(st, id, 'match') === false)) continue;
    if (askMatch(st, id, st.t, { among }) !== 'made') continue;
    const o = st.offers.find((x) => x.id === askOf(st, p.id));
    if (o) conclude(st, o, null, true);
  }
});
// A holder's own day, its birthday (sim/lifecycle): it considers handing the farm on (sim/marriage's rule), by an offer answered within
// its days (VB-824; when asked, not at the round: Kim, 9 Dec 2026). One call a holder a year.
on('holderYear', 'sim/asking', (st: State, d) => {
  const hh = holdingOf(st, d.pawn);
  if (hh === null) return;
  handover(st, hh, (h: number) => heirRanking(st, st.households[h]), dueAnswer(st), false);
  // a head short of hands offers a place, answered within its days (VB-694; when asked, not at the round: Kim, 9 Dec 2026)
  headPlace(st, hh, dueAnswer(st), { round: false });
});
export {
  freeToMarry,
  kinPush,
  askingDay,
  askFor,
  askMatch,
  askCourted,
  offerKnown,
  staleWhy,
  lapseStale,
  dueRound,
  dueAnswer,
  candidates,
  offerMatch,
  askOffer,
};

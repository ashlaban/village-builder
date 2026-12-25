// @sys sim/points [derived]: the decision points open to a pawn's controller (VB-1757; design.md section 15, Decision points;
import type { State, Household, HouseholdPlan, HouseholdDay, PlanBase } from '../types.ts';
import * as VB from '../vb.ts';
import { DAY, SEASON_DAYS, YEAR_DAYS, WORK, cal, TICKS } from './rules.ts';
import { MATCH } from './roles.ts';
import { taskPlan as pawnPlan, holdsRoutine } from './steps.ts';
import { agentOf } from './questions.ts';
import * as M_sim_records from './records.ts';
import * as M_sim_obligations from './obligations.ts';
import { unbound, travelling } from './pose.ts';
import { controlOf } from './controller.ts';
import * as Routines from './routines.ts';
import { cadence, nextSlot } from './plandays.ts';
import * as Levies from './levies.ts';
import { allotted } from './fit.ts';
import { weighDay, dutiesToGive } from './day.ts';
import { MEETING } from './meetings.ts';
import { toRef } from './party.ts';
//   docs/plans/four-scales/README.md, 3.6): where the pawn's own rule, or the default author of a body it is agent of, would next act,
//   each with its deadline in game hours, past which that rule answers as it does with no controller. A view computed when asked
//   (Sim.points): nothing is stored, no simulation module reads it, and a run whose controllers never ask does no work here

const SEASON = SEASON_DAYS * DAY,
  YEAR = YEAR_DAYS * DAY;
// The hour of the day's allotment (sim/jobs refreshJobs, sim/day allot): the morning's, an hour before work (Kim, 3 Dec: the afternoon's
// dropped; `which` stays for the decision point's shape).
const ALLOTS = [WORK[0] - 1];
// The game hour of the next year's meetings after t: the agenda closes as they begin (sim/meetings MEETING).
function meetingAfter(t: number) {
  const m = Math.floor(t / YEAR) * YEAR + (MEETING.season * SEASON_DAYS + MEETING.sday) * DAY + MEETING.hour;
  return m > t ? m : m + YEAR;
}
// When an offer due at hour `due` is answered by the judgement of those who have not: at the turn of the day it is due by (sim/offers
// dueOffers, the calendar's daily row), or earlier where its basis concludes it out of its time (the moving round's).
const dueAt = (due: number) => Math.ceil(due / DAY) * DAY;
// The next allotment after t, and which.
function allotAfter(t: number) {
  const day = Math.floor(t / DAY);
  for (let d = day; ; d++)
    for (let i = 0; i < ALLOTS.length; i++) if (d * DAY + ALLOTS[i] > t) return { at: d * DAY + ALLOTS[i], which: i };
}
// The first review of household plan `plan` in the season after its present one: its next planning day after the season's turn (sim/plandays
// nextSlot, by its head's cadence); the present season's while the plan has not been reviewed since its turn (its next review). A review
// out of turn (a window closing, a store's target crossed) may come before it.
function seasonReview(st: State, plan: HouseholdPlan) {
  const s0 = Math.floor(st.t / SEASON) * SEASON;
  if (plan.reviewed === null || plan.reviewed === undefined || plan.reviewed < s0) return plan.nextReview;
  return nextSlot(plan, cadence(st, plan), s0 + SEASON - 1);
}
// Whether the rule's day would put work on a member it did not stand for (tasks done since, or no longer owed, drop out of the day and
// change nothing): some member's list holds a task not in its standing list, or a task passes from one member to another, though both
// lists hold it: each goes on, past what it is given hands at (its fit null or above 0: sim/day given), with the tasks it may take.
type Given = Pick<HouseholdDay, 'lists' | 'fits'>;
const gives = (d: Given, id: string, key: string) => {
  const i = d.lists[id] ? d.lists[id].indexOf(key) : -1;
  return i >= 0 && (d.fits?.[id]?.[i] ?? 1) > 0;
};
function moved(would: Given, standing: Given) {
  for (const id in would.lists) {
    const had = new Set(standing.lists[id] || []);
    for (const t of would.lists[id]) {
      if (!had.has(t)) return true;
      if (!gives(would, id, t) || gives(standing, id, t)) continue;
      for (const m in standing.lists) if (gives(standing, m, t) && !gives(would, m, t)) return true;
    }
  }
  return false;
}
// Whether the head has a choice in its next allotment (VB-1884): the day the rule would allot (sim/day weighDay, as of the hour of the
// allotment) moves work to a member the day standing did not give it (who does what); else the rule's day is the day standing, and
// there is nothing to choose. A household with no day standing yet: its allotted members, if any.
function choice(st: State, hh: Household, plan: HouseholdPlan) {
  let n = 0;
  for (const id of hh.members) if (st.pawns[id].died === null && allotted(st, st.pawns[id])) n++;
  if (!plan.day) return n > 0;
  return moved(weighDay(st, hh, cal(allotAfter(st.t).at), true), plan.day);
}
// A decision point: its kind, its deadline (a game hour), and the kind's own fields (the reviews' body is the holder it is agent of).
type Body = PlanBase['body'];
type Point =
  | { point: 'year' | 'season' | 'ahead'; body: Body; deadline: number }
  | { point: 'duty'; body: Body; give: [string, number][]; deadline: number }
  | { point: 'allot'; body: Body; which: 'morning' | 'afternoon'; deadline: number }
  | { point: 'demand'; body: Body; key: string; work: number; deadline: number }
  | { point: 'workday'; body: Body; day: number; what: string; deadline: number }
  | { point: 'name'; levy: number; days: number; deadline: number }
  | { point: 'keep'; levy: number; day: number; pawn: number | null; K: number | null; deadline: number }
  | { point: 'breach'; levy: number; days: number[]; deadline: number }
  | { point: 'lapse'; levy: number; left: number; deadline: number }
  | { point: 'take'; levy: number; deadline: number }
  | { point: 'leg'; deadline: number }
  | { point: 'demanded'; offer: number; key: string; hours: number; deadline: number }
  | { point: 'ask'; offer: number; basis: string; deadline: number }
  | { point: 'risk'; step: number; short: number; by: number; deadline: number };
// The points of pawn id, living, as agent of household hid's plan (its head): the year's review (the meeting's agenda closing), the
// season's (its first review), the days ahead (its planning day), and the next of the day's two allotments (a household on a farm).
function headPoints(st: State, hid: number, out: Point[]) {
  const hh = st.households[hid],
    plan = st.plans && st.plans.households.get(hid);
  if (!plan || hh.dissolved) return;
  const body = toRef('household', hid);
  out.push({ point: 'year', body, deadline: meetingAfter(st.t) });
  out.push({ point: 'season', body, deadline: seasonReview(st, plan) });
  out.push({ point: 'ahead', body, deadline: plan.nextReview });
  // the days-ahead review's duties to give (VB-1771): the types no member holds, and whom the default author would give each
  const give = dutiesToGive(st, hh, plan);
  if (give.length) out.push({ point: 'duty', body, give, deadline: plan.nextReview });
  if (hh.farmstead === null) return;
  const a = allotAfter(st.t);
  if (choice(st, hh, plan))
    out.push({ point: 'allot', body, which: a.which ? 'afternoon' : 'morning', deadline: a.at });
  // work at risk with the levies spent (VB-1779): demand more, or not, by the hour, whatever the next allotment would change
  const day = plan.day,
    risk = day && day.risk;
  if (day && risk && day.made === Math.floor(st.tick / TICKS))
    for (const [key, work] of risk)
      if (st.jobs.has(key)) out.push({ point: 'demand', body, key, work, deadline: Math.floor(st.t) + 1 });
}
VB.counter(
  'pointLevy',
  'Outer levies read for the decision points of a pawn its controller asks for (sim/points, VB-1769)',
);
// The outer levies' points of pawn id (VB-1769): as the levied head of household hh, a levy laid with days to name (`name`, until its
// default author names them: the next day's first step, or for a head on its own commands the day its window runs short), and a day
// named for today or tomorrow that cannot be kept as named (`keep`: the one named dead, ill or away, or keeping it costs more than
// its worth; until the day's first step, where the ladder is tried); as the agent of a levier (a household it heads, a village it is
// alderman of), a breach to answer (`breach`, until the levier's next planning day) and a levy whose terms carry about to end with
// days unworked (`lapse`, until its due: it carries, unless released). An ask for release is the point `ask` (sim/offers).
function levyPoints(st: State, id: number, hh: Household | null, out: Point[]) {
  const Ob = M_sim_obligations,
    D = Math.floor(st.t / DAY);
  if (!st.obligationsBy) return;
  if (hh && hh.holder === id && !hh.dissolved) {
    const body = toRef('household', hh.id);
    for (const o of Ob.due(st, body, 'debtor', 'days')) {
      VB.count.pointLevy++;
      const n = o.window && D <= o.window[1] ? Levies.unnamed(st, o) : 0;
      if (n > 0 && o.window && o.terms.names === 'levied') {
        const late = (o.window[1] + 1 - (n + o.terms.notice)) * DAY;
        out.push({
          point: 'name',
          levy: o.id,
          days: n,
          deadline: Math.max(st.t, unplannedHead(st, id) ? late : (D + 1) * DAY),
        });
      }
      for (const e of o.named) {
        if (e.day > D + 1) break;
        const can = e.pawn === null || Levies.comes(st, hh, e.pawn, null),
          K = can ? Levies.costOf(st, hh, e.day, e.pawn) : null;
        if (!can || (K !== null && K > Levies.OUTER.worth))
          out.push({ point: 'keep', levy: o.id, day: e.day, pawn: e.pawn, K, deadline: Math.max(st.t, e.day * DAY) });
      }
    }
  }
  const parties = [];
  if (hh && hh.holder === id && !hh.dissolved) parties.push(toRef('household', hh.id));
  for (const v of st.villages) if (agentOf(st, v.id) === id) parties.push(toRef('village', v.id));
  for (const party of parties) {
    const plan = st.plans && (party.type === 'household' ? st.plans.households : st.plans.villages).get(party.id);
    for (const o of Ob.due(st, party, 'creditor', 'days')) {
      VB.count.pointLevy++;
      if (o.breaches.length)
        out.push({
          point: 'breach',
          levy: o.id,
          days: o.breaches.map((b) => b.day),
          deadline: plan && plan.nextReview > st.t ? plan.nextReview : st.t,
        });
      if (o.terms.carry && Ob.left(o) > 1e-9 && o.due - st.t <= o.terms.notice * DAY)
        out.push({ point: 'lapse', levy: o.id, left: Ob.left(o), deadline: o.due });
    }
  }
}
const unplannedHead = (st: State, id: number) => M_sim_records.unplanned(st, id);
VB.counter(
  'pointOffer',
  'Open offers looked at by Sim.points: each offer, a call a controller makes for its pawn (sim/points decisions, VB-1757)',
);
// The review at which the default author would answer a step at risk: the first review hour past the step's by (VB-1892)
const riskAnswer = (by: number) => (by + 1) * DAY + WORK[0] - 1;
// Sim.points(st, id): the decision points open to pawn id's controller now, by deadline (then as listed), each {point, deadline (a
// game hour; st.t: at once), and its own fields}; none for a pawn that is dead or no pawn. Read only.
//   year, season, ahead (body {type, id}): the reviews of a body it is agent of: a household it heads (all three), a village it is the
//     alderman of (the year's only: its plan's daily review carries out the meeting's routines by rule and asks no choice of him);
//   allot (body, which: 'morning' | 'afternoon'): the head's next allotment of its household's day;
//   ahead (body the pawn's own): a pawn that plans for itself (sim/steps pawnPlan), at its household's next review, which weighs its steps;
//   risk (step: its id, short, by): a step of its own plan at risk (VB-1755), until that review, where the default author may take it back;
//   leg: its automatic behaviour off, its queue empty and nothing in hand: at once;
//   ask (offer: its id, basis): an offer it has an answer to give, until the day's turn after it falls due (sim/offers), when its judgement
//     answers: among them a member's ask of its head (VB-1763), on the basis `leave` or `lighter` (a lighter levy, at the season's turn).
//   demand (body, key, work): work at risk its allotment left with the levies spent (VB-1779), the head's to demand or not, by the hour;
//   demanded (offer): a demand of its head's past its levy (an offer on the basis `demand`), to comply with or refuse, at once (its
//     judgement answers at the day's turn);
//   take (levy): hours of its levy left today, a levied member's to take for itself (the verb breach) or not, at once.
//   name (levy, days), keep (levy, day, pawn, K), breach (levy, days), lapse (levy, left): the outer levies' (levyPoints, VB-1769);
//   workday (body: a village it is the alderman of, day, what): its next work day to call, by the day it is called by rule (the verb
//     callWorkday, at least OUTER.notice days ahead; VB-1768).
function decisions(st: State, id: number) {
  const p = Number.isInteger(id) ? st.pawns[id] : null;
  if (!p || p.died !== null) return [];
  const out: Point[] = [],
    hid = p.household,
    hh = hid === null || hid === undefined ? null : st.households[hid];
  if (hid !== null && hh && hh.holder === id) headPoints(st, hid, out);
  for (const v of st.villages)
    if (agentOf(st, v.id) === id) {
      const body = toRef('village', v.id),
        plan = st.plans && st.plans.villages.get(v.id);
      out.push({ point: 'year', body, deadline: meetingAfter(st.t) });
      // a work day to call (VB-1768): OUTER.notice days before the custom's day, when his review calls it by rule
      const call = plan && holdsRoutine(plan, 'workdays') ? Routines.nextCall(st, v) : null;
      if (call)
        out.push({ point: 'workday', body, day: call.day, what: call.what, deadline: Math.max(st.t, call.at * DAY) });
    }
  const pp = pawnPlan(st, id),
    plan = hh && !hh.dissolved && st.plans ? (hid === null ? undefined : st.plans.households.get(hid)) : null;
  if (pp && plan) {
    out.push({ point: 'ahead', body: toRef('pawn', id), deadline: plan.nextReview });
    for (const s of pp.steps)
      if (s.state === 'at-risk') {
        if (!s.risk || s.by === undefined)
          throw new Error(`pawn ${id}'s step ${s.id} is at risk undated or without risk`);
        out.push({ point: 'risk', step: s.id, short: s.risk.short, by: s.by, deadline: riskAnswer(s.by) });
      }
  }
  // hours of its levy left today, in the working day, at home and not taking already (sim/day takeWhy, read only here)
  const left = hh && hh.holder !== null && hh.holder !== id ? Levies.leftToday(st, p) : null,
    ag = st.agents[id],
    hour = st.t % DAY;
  if (
    left !== null &&
    left > 1e-9 &&
    hour >= WORK[0] &&
    hour < WORK[1] &&
    !(ag.taking > st.tick) &&
    !travelling(ag) &&
    ag.away === undefined
  )
    out.push({ point: 'take', levy: Math.min(left, WORK[1] - hour), deadline: st.t });
  levyPoints(st, id, hh, out);
  const c = controlOf(st, id);
  if (!c.auto && !c.queue.length && unbound(st.agents[id])) out.push({ point: 'leg', deadline: st.t });
  for (const o of st.offers) {
    VB.count.pointOffer++;
    if (o.answers.some((a) => a.by === id && a.yes === null))
      out.push(
        o.basis === 'demand'
          ? { point: 'demanded', offer: o.id, key: o.wants.key, hours: o.wants.hours, deadline: dueAt(o.due) }
          : { point: 'ask', offer: o.id, basis: o.basis, deadline: dueAt(o.due) },
      );
  }
  return out
    .map((x, i): [typeof x, number] => [x, i])
    .sort((a, b) => a[0].deadline - b[0].deadline || a[1] - b[1])
    .map((x) => x[0]);
}
// PAGE: what it gives the page through the Sim facade (src/sim.ts joins the lists, VB-1944)
const X_PAGE = [['points', 'decisions']] as const;
export { decisions, meetingAfter, X_PAGE as PAGE };

// @sys sim/plandays [agency]: when a holder's plan is reviewed (design.md section 7, Planning days; VB-249): its planning day by its head's
import type { Farmstead, Field, HouseholdPlan, PlanBase, Plans, State, VillagePlan } from '../types.ts';
import type { Cal } from './rules.ts';
import { WORK, DAY, TICKS, reviewAfter } from './rules.ts';
import { CROPS, ROTATIONS } from './crops.ts';
import * as M_sim_steps from './steps.ts';
import * as Due from './due.ts';
import { heldFarms } from './ownership.ts';
import { sowOpen, frostSeen, frostExpected } from './weather.ts';
import * as Traits from './traits.ts';
import * as Workdays from './workdays.ts';
import { KINDS } from './kinds.ts';
import { afterLoad } from './registry.ts';
import { on } from './events.ts';
import * as VB from '../vb.ts';
// diligence, staggered over the days and the hours of work, and out of turn when a window closes on it, its fields are due, a village's
// work day comes or a store crosses a target; and the due-queue that opens the time-bound kinds for a household at their hours

// @state st.plans.due: [[hour, household id, index in WINDOWED]], sorted by hour, then id, then index: one entry per live household and
//   time-bound kind, the hour its kind is next asked for the household (VB-249; Rules for cost, 4). Written only here.
// The hours at which plans may be reviewed and the due-queue is asked: every hour from one before work starts to the end of work
// (sim/clock calls refreshJobs then).
const reviewHour = (h: number) => h >= WORK[0] - 1 && h <= WORK[1];
// ---- planning days (design.md section 7, Planning days; VB-249) ----
const FIRST = WORK[0] - 1; // the first review hour, 5:00, before the morning's allotment
// The morning's planning is spread over the steps of the night, so that no one step plans for the whole island (Kim, 25 Dec 2026: the
// heads plan through the night, and plan the working hours): on step 0, the day's step `from` (0:06, after midnight's own work), the
// villages and the island, whose tasks the households' days then weigh; on each of the next `shares` steps a share of the households, by
// their ids, each reviewed and allotted whole in its one step (Kim, 3 Dec: a head plans in one go); on the last, at 5:00, once every day
// stands, the asks that weigh one household's day against another's (sim/day morningAsks). All of it is planned as of `hour`, the first
// review hour of that day, for which its reviews are due.
const MORNING = Object.freeze({ hour: FIRST, from: 1, shares: FIRST * TICKS - 2, last: FIRST * TICKS - 1 });
// The reviews of an hour of the day are spread over that hour's steps in the same way: on its first the villages and the island, on each
// of the others a share of the households (Kim, 26 Dec 2026). So no one step reviews them all, and a new game, which starts between two
// review hours, plans its first morning over the steps left of the hour it starts in.
const HOURLY = Object.freeze({ shares: TICKS - 1 });
// A step of a planning: its number, over how many the households are shared out after step 0, and whether their days are allotted anew.
type Share = { step: number; shares: number; anew: boolean };
const stepOf = (id: number, shares: number) => 1 + (id % shares);
// Whether this step is household id's.
const onStep = (id: number, share: Share) => stepOf(id, share.shares) === share.step;
// The step of the morning's planning on which household id is reviewed and allotted.
const morningStep = (id: number) => stepOf(id, MORNING.shares);
// A due-queue entry: [hour, household id, index in WINDOWED] (st.plans.due).
type DueEntry = Plans['due'][number];
// Days between a holder's reviews: by its head's diligence, every third day (the lowest third), every second, or daily; a village's daily.
function cadence(st: State, plan: PlanBase) {
  if (plan.holder.type !== 'household') return 1;
  const head = st.households[plan.holder.id].holder;
  if (head === null || head === undefined) return 1;
  const d = Traits.of(st, head, 'diligence');
  return d < 1 / 3 ? 3 : d < 2 / 3 ? 2 : 1;
}
// The holder's next planning hour after `hour`: the first review hour, before the day is allotted (Kim, 4 Dec: the morning's plan
// stands, so what a review posts is in it), on a day of its cycle offset by its id, so reviews spread over the days (rule 5); a village
// is offset from the household of the same id.
function nextSlot(plan: PlanBase, cad: number, hour: number) {
  const id = plan.holder.id + (plan.holder.type === 'household' ? 0 : 7),
    h = FIRST;
  let day = Math.floor(hour / DAY);
  if (day * DAY + h <= hour) day++;
  while ((day + id) % cad) day++;
  return day * DAY + h;
}
// Days on which a window is about to close, or has just closed, and every holder is reviewed at its first review hour: the last day of
// sowing and the day after it (its hoeing and sowing taken down), the frost the head expects and the day before it (the harvest before
// the frost: sim/weather frostExpected, VB-354, VB-1175) and the day the year's frost falls (frostSeen: seen, not foreseen, VB-1686), and the
// first day of winter (the ice: fishing taken down, VB-117).
const SOWN = Object.keys(CROPS).filter((k) => !CROPS[k].fallow && CROPS[k].sow);
// Barley's window closes for every holder; another crop's (rye's in autumn, VB-999) only for a household a farm of which sows it.
const closes = (k: string, c: Cal) => {
  const W = CROPS[k].sow;
  return c.season === W[0] && (c.sday === W[2] || c.sday === W[2] + 1);
};
function closing(st: State, c: Cal, plan: PlanBase) {
  return (
    closes('barley', c) ||
    (c.season === 2 &&
      (c.sday === frostExpected(st) - 1 || c.sday === frostExpected(st) || c.sday === frostSeen(st))) ||
    (c.season === 3 && c.sday === 0) ||
    (!!plan && cropClosing(st, c, plan))
  );
}
function cropClosing(st: State, c: Cal, plan: PlanBase) {
  if (plan.holder.type !== 'household' || !SOWN.some((k) => closes(k, c))) return false;
  return farmsWorked(st, plan.holder.id).some((f) =>
    f.fields.some((fd: Field) =>
      ROTATIONS[fd.rotation || 'every'].courses.some((k: string) => SOWN.includes(k) && closes(k, c)),
    ),
  );
}
// The farms household hid works: its own, and those it holds in trust (VB-309); none without a farm of its own.
function farmsWorked(st: State, hid: number) {
  const id = st.households[hid].farmstead,
    f = id === null ? null : st.farmsteads[id];
  return f && f.household === hid ? [f, ...heldFarms(st, hid)] : [];
}
// A household whose field is ripe, or that has a field still to hoe or sow while the sowing window is open, at the first review hour:
// its fields' window is closing on it (a crop that waits for a planning day meets the frost; VB-322). Walks its own fields and those of a
// farm it holds in trust (VB-309).
function fieldsDue(st: State, plan: PlanBase, c: Cal) {
  if (plan.holder.type !== 'household' || c.hour !== FIRST) return false;
  const due = (g: Farmstead) =>
    g.fields.some((fd: Field) => {
      const sow = sowOpen(st, fd.crop, c, fd.tile);
      const idle = fd.stage === 'plowed' || (fd.stage === 'stubble' && !(CROPS[fd.crop].fallow && fd.rest === 1)); // fallow: tilled once
      return fd.stage === 'ripe' || (sow && idle);
    });
  return farmsWorked(st, plan.holder.id).some(due);
}
// A village whose meeting chose work days, at the first review hour of a work day: it calls its village out (VB-120).
const workdayDue = (plan: HouseholdPlan | VillagePlan, c: Cal) => {
  if (plan.holder.type !== 'village' || c.hour !== FIRST || !Workdays.dayOf(c)) return false;
  if (!('routinesBy' in plan)) throw new Error(`workdayDue: village ${plan.holder.id} has a plan with no routines`);
  return M_sim_steps.holdsRoutine(plan, 'workdays');
};
// A household with a member on its own plan, one of whose open steps has its `by` today or yesterday, at the first review hour: its
// authored step is weighed on its `by` day and the day after, whatever its head's cadence (VB-1892). Walks planners only.
function byDue(st: State, plan: PlanBase, c: Cal) {
  if (plan.holder.type !== 'household' || c.hour !== FIRST) return false;
  const Steps = M_sim_steps;
  for (const id of Steps.plannersIn(st, plan.holder.id)) {
    const pp = Steps.taskPlan(st, id); // a head's: its household's (Kim, 3 Dec)
    if (!pp) throw new Error(`byDue: pawn ${id} is planned in household ${plan.holder.id} but has no plan`);
    for (const s of pp.steps) if (s.by === c.day || s.by === c.day - 1) return true;
  }
  return false;
}
// Why the holder's plan is reviewed at this hour, or null: its planning day ('day'); a window closing today, its fields due today, or a
// village's work day, once ('window'); a store that crossed a target, at most one such review a day ('store'). (Its tasks edited by
// the player: 'edit', sim/jobs by sim/plans edited.)
function reviewWhy(st: State, plan: HouseholdPlan | VillagePlan, hour: number, c: Cal) {
  if (hour >= plan.nextReview) return 'day';
  if (
    plan.last !== c.day &&
    (closing(st, c, plan) || fieldsDue(st, plan, c) || workdayDue(plan, c) || byDue(st, plan, c))
  )
    return 'window';
  return plan.dirty && plan.woke !== c.day ? 'store' : null;
}
// ---- the due-queue (Rules for cost, 4): each time-bound kind (its `window`, sim/kinds) is asked for a household from its window's hour,
// and again the next hour while it gives work and the day's work goes on; else at its next opening ----
const WINDOWED: string[] = [];
afterLoad('sim/plandays', 30, () => {
  WINDOWED.push(...Object.keys(KINDS).filter((k) => KINDS[k].window)); // once sim/kinds has joined the kinds
  SOW = WINDOWED.indexOf('sow');
});
// Its order (sim/due): by hour, then household id, then index (an index is below WINDOWED.length, so the two make one tie).
const entryHour = (e: DueEntry) => e[0],
  entryTie = (e: DueEntry) => e[1] * WINDOWED.length + e[2];
const insert = (q: DueEntry[], e: DueEntry) => Due.insert(q, e, e[0], entryTie(e), entryHour, entryTie);
// The first hour after `hour` at which the window of WINDOWED[k] opens.
function opens(k: number, hour: number) {
  const timed = KINDS[WINDOWED[k]].window;
  if (!timed) throw new Error(`opens: ${WINDOWED[k]} is not a time-bound kind`);
  const from = timed.from;
  let day = Math.floor(hour / DAY);
  if (day * DAY + from <= hour) day++;
  return day * DAY + from;
}
// The entries due by this hour, taken off the queue (they are its first); given `share`, only those of the households whose step it is,
// the others left at its head.
function dueNow(st: State, hour: number, share: Share | null = null) {
  const due = Due.take(st.plans.due, hour, entryHour);
  if (share === null) return due;
  const mine: DueEntry[] = [],
    rest: DueEntry[] = [];
  for (const e of due) (onStep(e[1], share) ? mine : rest).push(e);
  st.plans.due.unshift(...rest);
  return mine;
}
// The entries asked at this hour, back on the queue: the next hour while the kind gave work (gave[i]) and the day's work goes on, else at
// the window's next opening. An entry of a household whose plan is gone is dropped.
function again(st: State, entries: DueEntry[], gave: boolean[], hour: number) {
  const q = st.plans.due,
    end = Math.floor(hour / DAY) * DAY + WORK[1];
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    if (!st.plans.households.has(e[1])) continue;
    e[0] = gave[i] && hour + 1 <= end ? hour + 1 : opens(e[2], hour);
    insert(q, e);
  }
}
// A field of household `household` hoed (sim/fieldwork's fieldHoed): the plant job's next step, its sowing, is asked the next hour, not
// at the window's next opening, which on the window's last day comes after it (VB-2121; Kim, 2 Dec).
let SOW = -1; // WINDOWED's index of the sowing, set once the kinds are joined
VB.counter('hoedScan', "A hoeing done: the due-queue scanned for its household's sowing entry (sim/plandays, VB-2121)");
on('fieldHoed', 'sim/plandays', (st: State, d: { household: number }) => {
  VB.count.hoedScan++;
  const q = st.plans.due,
    hour = Math.floor(st.tick / TICKS) + 1,
    i = q.findIndex((x) => x[1] === d.household && x[2] === SOW);
  if (i < 0 || q[i][0] <= hour) return;
  const [e] = q.splice(i, 1);
  e[0] = hour;
  insert(q, e);
});
// A household's entries, one per time-bound kind, at their next openings.
function enqueue(st: State, id: number) {
  const hour = Math.floor(st.tick / TICKS);
  for (let k = 0; k < WINDOWED.length; k++) insert(st.plans.due, [opens(k, hour), id, k]);
}
// A dissolved household's entries leave the due-queue.
function dequeue(st: State, id: number) {
  st.plans.due = st.plans.due.filter((e: number[]) => e[1] !== id);
}
export {
  MORNING,
  HOURLY,
  onStep,
  morningStep,
  reviewHour,
  reviewAfter,
  cadence,
  nextSlot,
  closing,
  reviewWhy,
  WINDOWED,
  dueNow,
  again,
  enqueue,
  dequeue,
};
export type { Share };

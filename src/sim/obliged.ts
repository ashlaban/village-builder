// @sys sim/obliged [agency]: the household's obligations on its members (Kim, 4 Dec; design.md, The household's tasks and a member's own):
// each task the head's day gives a member is to be done within a window; a member short of the hours it was given when the window
// closes, having spent hours of the task's planned time away from the household's tasks, ran late, and its head and household think less
// of it. A shortfall the head's own estimate made (a day given more than it holds) is the head's, not the member's.
// Design: a higher plan obligates a lower one to a task within a time; the household sets the window and plans the task in it with a
// little slack (LATE.slack: the planned end plus that share of its hours, never closing before the end of the working day). A task done
// (by anyone) before then is kept. Ran late: the head remembers it (memory `ranLate`, felt by its honour, TRAITS.breach) and is owed
// the hours short (GOODWILL.hour each); each other adult of the household remembers it more faintly (LATE.others).
// Cost (docs/cost.md): each step looks only at the pawns that plan for themselves (sim/steps planners: none in a run where nobody has),
// their household's day and their windows.
import type { State, Household, HouseholdDay, Agent } from '../types.ts';
import * as VB from '../vb.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import { DAY, TICKS, WORK, GOODWILL } from './rules.ts';
import { SOCIAL } from './ties.ts';
import { planOf } from './plans.ts';
import { remember, book } from './relations.ts';
import { log, fullName, atFarm } from './records.ts';
import { planners, pawnPlan } from './steps.ts';
import { KINDS } from './kinds.ts';
// The agent fields this module owns, declared beside their code (the shared record is src/types.ts's Agent; TypeScript merges them).
declare module '../types.ts' {
  interface Agent {
    due?: Due[];
  }
}

// A household's day (sim/day, @state plan.day): each member's list of task keys, with the fit and hours each entry was given, its free
// hours of the horizon; the head's last change (edited), the members called off (off), the tasks at risk (risk).
// Keyed by pawn id (a string key, as Object.keys gives it back).
/** A window of a task a household's day gave a member (sim/obliged). */
export interface Due {
  /** the key of its job */
  key: string;
  /** the hours the household gave it */
  given: number;
  /** the game hour the window closes */
  end: number;
  /** the hours worked on it */
  worked: number;
  /** its planned start and end, in game hours */
  from: number;
  to: number;
  /** the hours of its planned span spent on the member's own business */
  away: number;
  /** whether the window has closed and been judged */
  judged: boolean;
}

M_sim_eventkinds.eventKinds('sim/obliged', {
  ranLate: { keep: 'short' }, // a member short of its given hours when its task's window closed (Kim, 4 Dec)
});
// @tunable LATE (Kim, 4 Dec; the numbers Proposed): slack, the window's slack past a task's planned end, as a share of its hours;
// short, the hours short below which a member is not late (a step's rounding); others, how much fainter the rest of the household
// remembers it than the head; auto, whether members the household's head runs (automatic behaviour) are held to windows too: off until
// measured, so the demo's windows are a member's that plans for itself.
const LATE = { slack: 0.25, short: 0.15, others: 0.5, auto: false };
VB.counter('lateWindows', "Members' task windows opened at a household's allotment (sim/obliged)");
VB.counter('ranLate', 'Task windows closed with the member short of its given hours (sim/obliged)');

// Whether member id of household hh is held to windows: not the head (the household's plan is its own), and, unless LATE.auto, one that
// plans for itself.
function held(st: State, hh: Household, id: number) {
  if (id === hh.holder) return false;
  const c = st.pawns[id] && st.pawns[id].control;
  return LATE.auto || (!!c && !c.auto);
}
// @state agent.due: a member's windows on the tasks its household's day gives it (Due), absent until its first; a window
//   closed on an earlier day leaves at the next step; plain data, saved. Written only here.
// Member a's windows on its household's day: a task given it hours (the morning's allotment, or a slot-in since) with no window today
// gets one, its given hours laid end to end after what is left of the others' from the working day's start (or now), closing at that
// planned end plus LATE.slack of its hours, and never before the end of today's working day. A window judged stays until the day's end.
function open(st: State, a: Agent, day: HouseholdDay, today: number) {
  const k = String(a.id),
    list = day.lists[k],
    hours = day.hours[k];
  if (!list || !hours) return;
  const w = a.due ?? (a.due = []),
    close = today + WORK[1];
  let t = Math.max(st.t, today + WORK[0]);
  list.forEach((key, i) => {
    const h = hours[i] || 0;
    if (!(h > 0) || !st.jobs.has(key)) return; // done, its key still in the list: no hours ahead
    const x = w.find((x) => x.key === key);
    if (x) {
      if (!x.judged) t += Math.max(0, h - x.worked); // its hours still to work
      return;
    }
    const from = t,
      to = (t += h),
      end = Math.max(close, to + LATE.slack * h);
    w.push({ key, given: h, end, worked: 0, from, to, away: 0, judged: false });
    VB.count.lateWindows++;
  });
}
// Each step: a member held to windows gets its new ones (open, in the working hours); at work on (or walking to) a task of a window it
// books the step's hours to it; on its own way in a task's planned span, to that span's hours away; a window closed is judged.
function obligedStep(st: State) {
  const today = Math.floor(st.t / DAY) * DAY,
    h = st.t - today;
  for (const id of planners(st)) {
    const p = st.pawns[id],
      a = st.agents[id],
      hh = p && p.alive && a && p.household !== null ? st.households[p.household] : null,
      plan = hh ? planOf(st, 'household', hh.id) : null;
    if (!hh || !plan || !held(st, hh, id)) continue;
    // a window closed on an earlier day leaves, and one of an earlier day judged since midnight
    if (a.due) a.due = a.due.filter((x) => x.end >= today && (!x.judged || x.from >= today));
    if (plan.day && h >= WORK[0] && h < WORK[1]) open(st, a, plan.day, today);
    if (!a.due || !a.due.length) continue;
    const j = a.job,
      elsewhere = ownWay(st, id, j ? j.key : null);
    for (const x of a.due) {
      if (x.judged) continue;
      if (j && j.key === x.key) x.worked += 1 / TICKS;
      else if (elsewhere && st.t >= x.from - 1e-9 && st.t < x.to) x.away += 1 / TICKS; // in its planned span, about its own business
      if (st.t >= x.end - 1e-9) {
        judge(st, hh, id, x);
        x.judged = true;
      }
    }
  }
}
// Whether member id goes its own way now: at a task of its own plan (key, its task in hand), or on a command of its own queued by hand
// (an errand, the player's order). The household's other work (a task it is called to, daily work slotted in) and a pause between
// tasks are not its own way: a day that holds less than the head gave it is the head's estimate.
function ownWay(st: State, id: number, key: string | null) {
  const own = pawnPlan(st, id),
    q = st.pawns[id].control ? st.pawns[id].control.queue : [];
  return (key !== null && !!own && own.tasks.some((t) => t.key === key)) || (q.length > 0 && !q[0].plan);
}
// Window x of member id closed: kept when its task is done (its job gone), or when it worked its hours or spent none of the task's planned
// span elsewhere, but for LATE.short; else it ran late, by the hours short it spent elsewhere.
function judge(st: State, hh: Household, id: number, x: Due) {
  const { given, worked } = x,
    j = st.jobs.get(x.key),
    short = Math.min(given - worked, x.away), // the hours short that it spent elsewhere
    head = hh.holder;
  if (!j || !(short > LATE.short) || head === null || !st.pawns[head] || !st.pawns[head].alive) return;
  VB.count.ranLate++;
  remember(st, head, id, 'ranLate');
  book(st, head, id, short * GOODWILL.hour);
  for (const m of hh.members)
    if (m !== id && m !== head && st.pawns[m].alive && st.pawns[m].role !== 'child')
      remember(st, m, id, 'ranLate', LATE.others * SOCIAL.memories.ranLate.v);
  const f = hh.farmstead === null ? null : st.farmsteads[hh.farmstead],
    task = String((KINDS[j.kind] && KINDS[j.kind].label) || j.kind).toLowerCase();
  log(
    st,
    `${fullName(st.pawns[id])} ran late with the ${task}: ${r1(worked)} of the ${r1(given)} hours ${fullName(st.pawns[head])} gave.`,
    { kind: 'ranLate', pawn: id, ...(f ? atFarm(f) : {}) },
  );
}
const r1 = (x: number) => Math.round(x * 10) / 10;
export { LATE, obligedStep, held };

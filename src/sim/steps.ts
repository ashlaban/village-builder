// @sys sim/steps [material]: the plan record (design.md section 7, Plans at four scales: The plan record, Authors, How a step becomes work; VB-1752):
import type {
  State,
  Job,
  ProjectPlan,
  HouseholdPlan,
  VillagePlan,
  RecordStep,
  PawnTask,
  PawnPlanRecord,
  PlanRecord,
  PlanStep,
  HolderRef,
  LastTask,
  PartyRef,
  OwnerRef,
} from '../types.ts';
import * as VB from '../vb.ts';
import { DAY, WORK } from './rules.ts';
import { MATCH } from './roles.ts';
import { headedBy } from './records.ts';
import { on } from './events.ts';
import { toRef } from './party.ts';
import type { PartyKind } from './party.ts';
// The data of the events this module emits (sim/events), declared beside their emits (a field's type is the subscribers' contract).
declare module './events.ts' {
  interface EventData {
    stepDone: { type: PartyKind; id: number | null; plan: any }; // id: a farm's household, null never in practice
  }
}
// every body's plan as lists of steps by horizon, each step with its author and its one link upward; the steps made, found by id, folded
// and linked to the projects they hold; the step a task is opened by; and the chain of steps above a task, for its card (Reasons shown)

// @state st.plans.stepSeq: the next step's id (see st.plans, sim/plans)
// @state plan.season @of sim/seasonal, plan.reviewed @of sim/plans: fields of the plan record described below
// @state plan.body, plan.year, plan.ahead (VB-1752; with plan.season and plan.reviewed): the plan record of a household's and a village's
//   standing plan (sim/plans) and of a pawn's (st.plans.pawns): body {type: 'household' | 'village' | 'pawn', id}; its agent (the pawn
//   that plans for it: the head, the alderman, the pawn itself) is not kept but read from the body when the record is shown (Sim.plans),
//   so that no copy of it goes stale; year, season, ahead: its steps by horizon, in the
//   order the planner set them (saved behaviour); reviewed (the game hour of its last review, null before it). A step is {id (of
//   st.plans.stepSeq, never reused), what (one of {target: {store, level, ...}} (sim/seasonal), {routine: a kind of sim/kinds},
//   {project: a project plan's id}), who (bodies within the planner's authority it is given to; empty: whoever the day allots), why
//   (the one link upward: {step, of: the key of the plan holding it}, {custom: a word}, {levy} or null), author ('custom': the body's
//   rule; 'pawn': through a verb by whoever controls its agent), state (STATES), and from, by (days) and left ({lo, mid, hi}: the hours
//   still to do by the planner's estimate, season and year steps)}. A project plan's own steps (st.plans.projects, sim/projectplans) are
//   the steps under its year step: each also carries id, why ({step} of the project's year step), who, author and state, beside its
//   goal (kind, place, hours and the site's fields). Done steps leave the lists; a season's are folded at its end (sim/seasonal).
// @state st.plans.pawns (VB-1752): a pawn's plan record, made once it holds a step (a claimant's restoration, sim/farmclaims; a step
//   its own controller authors, VB-1754) and gone when it holds none and no `lastTask`. st.plans.stepSeq: the last step's id.
// @state plan.lastTask (a pawn's record; VB-1754, pawn.control.plan's before): absent until the pawn first plans for itself through the
//   verb `plan` (sim/plans), then null or the last task that left its plan: {key, kind, t} (its job finished or gone) or {kind (a
//   goal kind), site (its tile), t, which (one of the goal kind's `which`, sim/kinds GOALS)}. A pawn's own steps, in its record's `ahead`, by
//   author 'pawn', in this order: its routine ({routine: a job kind}, each kind once, at most sim/controller's PLAN_MAX; `begun`: the game day its
//   command was last begun, absent before), its sleeping hours ({sleep: {from, until}}, hours of the day, at most one step), its
//   tasks ({goal}, at most sim/controller's PLAN_MAX, in the order they are done: a task by key {key (a job's key), kind, site (its tile or -1)} or a
//   task at a tile, a goal its kind's methods carry (VB-1777) {kind (a goal kind of sim/kinds GOALS), site (its tile), and a fell
//   task's n and got, an upgrade's or outbuilding's what}, one a goal kind a tile and a what; from, by: game days, a dated task's).
//   Written here only (the verb's ops, sim/controller's
//   checks; the feeder's tidyOwn and planBegun; a fell task's loads home); read through pawnPlan, plansIn and planners
const STATES = Object.freeze(['planned', 'open', 'at-risk', 'done', 'failed', 'dropped']),
  AUTHORS = Object.freeze(['custom', 'pawn']),
  LISTS: readonly List[] = Object.freeze(['year', 'season', 'ahead']);
type List = 'year' | 'season' | 'ahead';
// A body whose plan holds steps: {type: 'household' | 'village' | 'pawn', id}.
type Body = PartyRef;
// A step as a view reads it: a record's step or a project plan's (its goal kind and place).
type AnyStep = Partial<RecordStep> & Partial<Pick<PlanStep, 'kind' | 'place'>>;

const keyOf = (body: Body) => `${body.type}:${body.id}`;
const mapOf = (st: State, kind: string) => {
  const P = st.plans;
  if (!P) return null;
  return kind === 'household' ? P.households : kind === 'village' ? P.villages : kind === 'pawn' ? P.pawns : null;
};
// The standing plan of a live household, or of a village: every live holder has one (sim/plans makePlan); a read of one without is
// an error in the caller, said here rather than as a property of undefined.
function householdPlan(st: State, id: number | null): HouseholdPlan {
  const plan = id === null ? undefined : st.plans.households.get(id);
  if (!plan) throw new Error(`household ${id} has no plan`);
  return plan;
}
function villagePlan(st: State, id: number): VillagePlan {
  const plan = st.plans.villages.get(id);
  if (!plan) throw new Error(`village ${id} has no plan`);
  return plan;
}
// The plan of body {type, id}, or null. Allocates nothing.
function planFor(st: State, kind: string, id: number): PlanRecord | null {
  const map = mapOf(st, kind);
  return (map && map.get(id)) || null;
}
// Pawn id's plan record, or null (planFor of a pawn).
const pawnRecord = (st: State, id: number): PawnPlanRecord | null => (st.plans && st.plans.pawns.get(id)) || null;
// Two walks of a household's tasks, each in its own order, which tells where the same task stands twice: by its steps (findTask,
// taskStep), the household's own first, then its planners' by id; by its plans' lists (plansIn, taskAt), its planners' first, the
// household's own last.
// The first task of household hid whose goal passes `test`: its step and the pawn whose plan it is on (null: the household's), or null.
function findTask(
  st: State,
  hid: number,
  test: (g: PawnTask) => boolean,
): { s: RecordStep; pawn: number | null } | null {
  const hp = planFor(st, 'household', hid);
  for (const s of hp ? hp.ahead : NONE) if (s.what.goal && test(s.what.goal)) return { s, pawn: null };
  for (const id of plannersIn(st, hid))
    for (const s of pawnRecord(st, id)?.ahead ?? NONE) if (s.what.goal && test(s.what.goal)) return { s, pawn: id };
  return null;
}
const goalTaskOf = (st: State, hid: number, test: (g: PawnTask) => boolean): RecordStep | null =>
  findTask(st, hid, test)?.s ?? null;
// The task steps of household hid's own plan, in their order: a walk of its few days-ahead steps.
const taskSteps = (st: State, hid: number) => householdPlan(st, hid).ahead.filter((s) => s.what.goal);
// The plan a key names ('household:3'), or null.
function planByKey(st: State, key: string) {
  const i = key.indexOf(':');
  return planFor(st, key.slice(0, i), Number(key.slice(i + 1)));
}
const NONE: never[] = [];
// The id the next step made will have
const nextStep = (st: State) => st.plans.stepSeq + 1;
// The record's lists on a plan made for body {type, id} (its agent and review are its maker's, sim/plans; a household's season list
// sim/seasonal's: a village's and a pawn's plan has none until one is planned).
function record<T extends object>(plan: T, type: string, id: number) {
  return Object.assign(plan, { body: toRef(type, id), year: [] as RecordStep[], ahead: [] as RecordStep[] });
}
VB.counter(
  'planSteps',
  "Plan steps made: a household's season steps at each season's plan, a project's year step (sim/steps; VB-1752)",
);
// A new step: `what`, `why`, by the default author, planned; `extra` its own fields (from, by, left, state).
function make(st: State, what: RecordStep['what'], why: RecordStep['why'], extra: Partial<RecordStep>): RecordStep {
  VB.count.planSteps++;
  return { id: ++st.plans.stepSeq, what, who: [], why, author: 'custom', state: 'planned', ...extra };
}
// The step of id in `plan`'s lists or under its projects, or null: a few dozen at most, a view's read and the invariants'.
function find(st: State, plan: PlanRecord | null, id: number | null | undefined) {
  if (!plan || id === null || id === undefined) return null;
  for (const k of LISTS) for (const s of plan[k] || NONE) if (s.id === id) return s;
  const P = st.plans.projects,
    list = P && P[plan.body.type] && P[plan.body.type].get(plan.body.id);
  if (list) for (const p of list) for (const s of p.steps) if (s.id === id) return s;
  return null;
}
// The hours still to do of project p's steps from its open one: their own hours less those worked on a stage kept (the planner's
// estimate is the step's hours as laid out, so its range is that one figure).
function rest(p: ProjectPlan) {
  let h = 0;
  for (let i = p.open; i < p.steps.length; i++) h += Math.max(0, (p.steps[i].hours || 0) - (p.steps[i].done || 0));
  return { lo: h, mid: h, hi: h };
}
const yearOf = (plan: PlanRecord, p: ProjectPlan) => {
  for (const y of plan.year) if (y.what.project === p.id) return y;
  return null;
}; // ---- the projects' steps (sim/projectplans calls these) ----
// Project plan p linked into its holder's plan: a year step {project} by the default author, and each of p's steps under it. A
// household's plan not yet made (a settler's cottage) is linked when it is (sim/plans makePlan); a pawn's is made now.
function link(st: State, p: ProjectPlan) {
  const { type, id } = p.holder;
  let plan = planFor(st, type, id);
  if (!plan && type === 'pawn') st.plans.pawns.set(id, (plan = record({ reviewed: null }, 'pawn', id)));
  if (!plan || yearOf(plan, p)) return;
  const y = make(st, { project: p.id }, { custom: p.what }, { state: 'open', left: rest(p) });
  plan.year.push(y);
  const of = keyOf(plan.body);
  for (let i = 0; i < p.steps.length; i++) {
    const s = p.steps[i];
    if (s.id === undefined) s.id = ++st.plans.stepSeq;
    s.why = { step: y.id, of };
    s.who = [];
    if (s.author === undefined) s.author = 'custom';
    s.state = i < p.open ? 'done' : i === p.open ? 'open' : 'planned';
  }
}
// Project plan p's open step `done` is done and the next open (sim/projectplans advance): its year step's hours left with them.
function advanced(st: State, p: ProjectPlan, s: PlanStep) {
  s.state = 'done';
  s = p.steps[p.open];
  if (s) s.state = 'open';
  const plan = planFor(st, p.holder.type, p.holder.id),
    y = plan && yearOf(plan, p);
  if (y) y.left = rest(p);
}
// Project plan p's year step leaves its holder's plan (p finished, dropped or handed on); a pawn's plan with no step left goes.
function unlink(st: State, p: ProjectPlan) {
  const plan = planFor(st, p.holder.type, p.holder.id);
  if (!plan) return;
  const i = plan.year.findIndex((s) => s.what.project === p.id);
  if (i >= 0) plan.year.splice(i, 1);
  if (p.holder.type === 'pawn') dropEmpty(st, p.holder.id);
}
// Pawn id's record goes when it holds no step and has never planned for itself.
function dropEmpty(st: State, id: number) {
  const plan = pawnRecord(st, id);
  if (plan && !plan.year.length && !(plan.season || NONE).length && !plan.ahead.length && plan.lastTask === undefined)
    st.plans.pawns.delete(id);
}
// A village's routines as steps of its year (sim/routines, VB-1768): each `what` {routine, kinds}, by the default author, open, its
// `why` the decision that set them ({custom: by}); a routine set again keeps its step (its id, which the levies' why name), the others
// leave.
function setRoutines(st: State, plan: VillagePlan, whats: { routine: string | number; kinds: string[] }[], by: string) {
  if (!plan.year) return;
  const had = new Map(plan.year.filter((s) => s.what.kinds).map((s) => [s.what.routine, s]));
  plan.year = plan.year.filter((s) => !s.what.kinds);
  for (const what of whats) {
    const s = had.get(what.routine);
    if (s) Object.assign(s, { what, why: { custom: by } });
    plan.year.push(s || make(st, what, { custom: by }, { state: 'open' }));
  }
}
// The routines a village's year holds (each a step {routine, kinds}, VB-1768), in their order: the village's plan.routines is no list of
// its own (one plan structure for every body, Kim 14 Dec 2026). A new list.
function routinesOf(plan: VillagePlan): string[] {
  const out: string[] = [];
  for (const s of plan.year) if (s.what.kinds) out.push(s.what.routine);
  return out;
}
// Whether a village's year holds routine k. Allocates nothing.
function holdsRoutine(plan: VillagePlan, k: string | number) {
  for (const s of plan.year) if (s.what.kinds && s.what.routine === k) return true;
  return false;
}
// Routine `what` added to a village's year, if it holds it not (the alderman founding the village by his own call: sim/routines layOut).
function addRoutine(st: State, plan: VillagePlan, what: { routine: string | number; kinds: string[] }, by: string) {
  if (!holdsRoutine(plan, what.routine)) plan.year.push(make(st, what, { custom: by }, { state: 'open' }));
}
// Routine k's step taken from a village's year, if it holds it (the played alderman's edit: sim/routines editRoutine).
function dropRoutine(plan: VillagePlan, k: string | number) {
  plan.year = plan.year.filter((s) => !(s.what.kinds && s.what.routine === k));
}
// ---- a task's step ----
// The id of the step that opens a task of `kind` at `site` for `owner`, or null: the open step of the owner's project of that kind (at
// the site, else any), else its season's routine of that kind. At a task's posting (sim/jobs post). Allocates nothing.
function stepFor(st: State, owner: OwnerRef | null | undefined, kind: string, site: number) {
  if (!owner || !st.plans) return null;
  const P = st.plans.projects,
    list = P && P[owner.type] && P[owner.type].get(owner.id);
  let any = null;
  if (list)
    for (const p of list) {
      const s = p.steps[p.open];
      if (!s || s.kind !== kind) continue;
      if (s.place === site) return s.id ?? null;
      if (any === null) any = s.id ?? null;
    }
  if (any !== null) return any;
  const plan = planFor(st, owner.type, owner.id);
  if (plan) for (const s of plan.season || NONE) if (s.what.routine === kind) return s.id;
  // a village's routine of the year (sim/routines, VB-1768), by the kinds it is the source of
  if (plan && owner.type === 'village')
    for (const s of plan.year || NONE) if (s.what.kinds && s.what.kinds.includes(kind)) return s.id;
  return null;
}
// A step as a view shows it: a copy, with the body whose plan holds it.
const shown = (s: AnyStep, body: Body) => ({
  id: s.id,
  what: s.what ? { ...s.what } : { goal: { kind: s.kind, place: s.place } },
  of: { ...body },
  author: s.author,
  state: s.state,
  why: s.why ? { ...s.why } : null,
  ...(s.left ? { left: { ...s.left } } : {}),
  ...(s.risk ? { risk: { ...s.risk } } : {}),
  ...(s.kept ? { kept: true } : {}),
  ...(s.tookBack ? { tookBack: { ...s.tookBack } } : {}),
});
// The chain of steps above task j, the step that opened it first, each a copy (shown), up to the one whose `why` is a custom, a levy
// or none; empty for a task no step opened. A task posted before its season's steps were folded serves this season's step of its kind.
// A view's read: a few steps, each found in its plan.
function chain(st: State, j: Job) {
  const out: ReturnType<typeof shown>[] = [];
  if (!j || !j.owner || !st.plans) return out;
  let plan = planFor(st, j.owner.type, j.owner.id),
    s = find(st, plan, j.step);
  if (plan && !s) s = find(st, plan, stepFor(st, j.owner, j.kind, j.site));
  while (s && plan && out.length < LISTS.length + 2) {
    out.push(shown(s, plan.body));
    const w = s.why;
    if (!w || w.step === undefined) break;
    plan = planByKey(st, w.of);
    s = find(st, plan, w.step);
  }
  return out;
}
// The plan record of body {type, id} as a view shows it, a copy; null for a body with none.
// The record as a view shows it; sim.ts plans adds its agent, and a household's labour budget and season's fit.
type RecordView = {
  body: Body;
  year: Shown[];
  season: Shown[];
  ahead: Shown[];
  reviewed: number | null;
  agent?: number | null;
  budget?: object | null;
  fit?: object | null;
};
type Shown = ReturnType<typeof shown>;
function recordOf(st: State, body: Body | null | undefined): RecordView | null {
  const plan = body && planFor(st, body.type, body.id);
  if (!plan || !plan.body) return null;
  const list = (k: List) => (plan[k] || NONE).map((s) => shown(s, plan.body));
  return {
    body: { ...plan.body },
    year: list('year'),
    season: list('season'),
    ahead: list('ahead'),
    reviewed: plan.reviewed,
  };
}
// The target of `store` in `plan`'s season ({store, level, ...}: sim/seasonal), or null. The target steps come first in a season's
// list, so the walk stops at the first routine. Allocates nothing.
function targetOf(plan: { season?: RecordStep[] | null } | null | undefined, store: string) {
  if (!plan || !plan.season) return null;
  for (const s of plan.season) {
    const T = s.what.target;
    if (!T) return null;
    if (T.store === store) return T;
  }
  return null;
}
// ---- a pawn's own plan (VB-1754; design.md section 7, The player's plan): the steps its controller authors through the verb `plan` ----
const today = (st: State) => Math.floor(st.t / DAY);
// Pawn id's plan as its readers see it, or null until it first plans for itself: {routine (its kinds), sleep (null or {from, until}),
// tasks (the goals, the steps' own objects), steps (the task steps, by the same index), day (today), done (the routine's kinds begun
// today), last}. Allocates a few arrays: read where a plan is asked of, never over all pawns.
function pawnPlan(st: State, id: number) {
  const plan = pawnRecord(st, id);
  if (!plan || plan.lastTask === undefined) return null;
  const d = today(st),
    v = {
      routine: [] as string[],
      sleep: null as { from: number; until: number } | null,
      tasks: [] as PawnTask[],
      steps: [] as RecordStep[],
      day: d,
      done: [] as string[],
      last: plan.lastTask,
    };
  for (const s of plan.ahead) {
    const w = s.what;
    if (w.routine !== undefined) {
      v.routine.push(w.routine);
      if (s.begun === d) v.done.push(w.routine);
    } else if (w.sleep) v.sleep = w.sleep;
    else if (w.goal) {
      v.tasks.push(w.goal);
      v.steps.push(s);
    }
  }
  return v;
}
// The pawns that plan for themselves, ascending: from the pawns' records (a claimant's and a planner's, a few), so a run where no pawn
// has planned does no work here.
function planners(st: State) {
  const out: number[] = [];
  if (!st.plans || !st.plans.pawns.size) return out;
  for (const [id, plan] of st.plans.pawns) if (plan.lastTask !== undefined) out.push(id);
  return out.sort((a, b) => a - b);
}
// The plans of household hid's members that plan for themselves, by their pawns' ids, and the household's tasks ([] with none).
// The household's own tasks come last (householdTasks).
function plansIn(st: State, hid: number) {
  const out: NonNullable<ReturnType<typeof pawnPlan>>[] = [];
  if (hid === null || hid === undefined || !st.plans) return out;
  if (st.plans.pawns.size)
    for (const id of plannersIn(st, hid)) {
      const pp = pawnPlan(st, id); // one for each planner (plannersIn)
      if (pp) out.push(pp);
    }
  const hp = householdTasks(st, hid, false);
  if (hp) out.push(hp);
  return out;
}
// The task at a tile of goal kind `name` at `tile` in a plan of household hid's members (plansIn's order), the first by its pawn's
// id, or null. The plans' steps are gone through as they stand, with no view of each made: it is asked thousands of times a day.
const taskAt = (st: State, hid: number, name: string, tile: number, what?: string): PawnTask | null => {
  if (hid === null || hid === undefined || !st.plans) return null;
  const is = (x: PawnTask | undefined) =>
    !!x && x.key === undefined && x.kind === name && x.site === tile && (what === undefined || x.what === what);
  let found: PawnTask | undefined;
  for (const id of plannersIn(st, hid)) {
    found ??= pawnRecord(st, id)?.ahead.find((s) => is(s.what.goal))?.what.goal;
    if (found) break;
  }
  found ??= planFor(st, 'household', hid)?.ahead.find((s) => is(s.what.goal) && !isProposed(s))?.what.goal;
  return found ?? null;
};
// The writes (the verb's ops, sim/controller's checks before them; the feeder's): on pawn id's record, made if it has none.
function own(st: State, id: number) {
  let plan = pawnRecord(st, id);
  if (!plan) st.plans.pawns.set(id, (plan = record({ reviewed: null }, 'pawn', id)));
  if (plan.lastTask === undefined) plan.lastTask = null;
  return plan;
}
// ---- a household's tasks (Kim, 3 Dec: the head's tasks are the household's plan, its pawn's plan its own hours): the task steps of a
// household's `ahead` ({goal}, the same steps as a pawn's own), written through the verb `plan` on the household by its head, or taken
// back by the default author (tookBack) ----
// Whose task list a write is on: a pawn's own (its id), or a household's ({type: 'household', id}).
type Holder = number | { type: 'household'; id: number };
const rec = (st: State, h: Holder) => (typeof h === 'number' ? own(st, h) : householdPlan(st, h.id));
// Household hid's tasks as a pawn's plan reads (pawnPlan's shape: no routine, sleep nor last), or null for a household with no plan or
// no task. Allocates a few arrays: read where a plan is asked of.
// `adopted` false leaves out the tasks the automatic head adopted from its rules' proposals (isProposed): what the members' plans
// mean for the work (plansIn, the feeder) counts only the tasks planned by hand until the rules read the plan (step 3).
function householdTasks(st: State, hid: number | null, adopted = true) {
  const plan = hid === null || hid === undefined ? null : planFor(st, 'household', hid);
  if (!plan) return null;
  let view: ReturnType<typeof emptyTasks> | null = null;
  for (const s of plan.ahead)
    if (s.what.goal && (adopted || !isProposed(s))) {
      if (!view) view = emptyTasks(st);
      view.tasks.push(s.what.goal);
      view.steps.push(s);
    }
  return view;
}
// The tasks of household hid's head's own plan and of the household's (the head's planning, wherever it was written), or [].
function headTasks(st: State, hid: number | null): PawnTask[] {
  const hh = hid === null || hid === undefined ? null : st.households[hid];
  if (!hh) return [];
  const own = hh.holder === null ? null : pawnPlan(st, hh.holder),
    hp = householdTasks(st, hid, false);
  return own && hp ? [...own.tasks, ...hp.tasks] : own ? own.tasks : hp ? hp.tasks : [];
}
// The id of the household pawn id heads (sim/records headedBy), or null
const headOf = (st: State, id: number) => headedBy(st, id)?.id ?? null;
// Where pawn id's tasks are written: the household's plan when it is the head (Kim, 3 Dec: the head's tasks are the household's
// plan), else its own.
const taskHolder = (st: State, id: number): Holder => {
  const hid = headOf(st, id);
  return hid === null ? id : { type: 'household', id: hid };
};
// Pawn id's plan as its planner reads it (pawnPlan's shape): its own routine, sleep and last, with the tasks of where its tasks are
// written (taskHolder): a head's, its household's; null with neither.
function taskPlan(st: State, id: number) {
  const pp = pawnPlan(st, id),
    hid = headOf(st, id);
  if (hid === null) return pp;
  const hp = householdTasks(st, hid);
  if (!pp && !hp) return null;
  return { ...(pp || emptyTasks(st)), tasks: hp ? hp.tasks : [], steps: hp ? hp.steps : [] };
}
const emptyTasks = (st: State) => ({
  routine: [] as string[],
  sleep: null as { from: number; until: number } | null,
  tasks: [] as PawnTask[],
  steps: [] as RecordStep[],
  day: today(st),
  done: [] as string[],
  last: null as LastTask | null,
});
const authored = (st: State, what: RecordStep['what'], extra: Partial<RecordStep>): RecordStep => ({
  ...make(st, what, null, extra),
  author: 'pawn',
});
// The index in `ahead` of the i-th task step, or -1 past the last (the tasks are the list's last steps).
function goalAt(plan: { ahead: RecordStep[] }, i: number) {
  let n = 0;
  for (let k = 0; k < plan.ahead.length; k++) if (plan.ahead[k].what.goal && n++ === i) return k;
  return -1;
}
const put = (list: RecordStep[], k: number, s: RecordStep) => (k < 0 ? list.push(s) : list.splice(k, 0, s));
// The routine becomes `kinds`, in order; a kind kept keeps the day it was begun.
function setRoutine(st: State, id: number, kinds: string[]) {
  const plan = own(st, id),
    old = plan.ahead.filter((s) => s.what.routine !== undefined);
  plan.ahead = [
    ...kinds.map((k: string) => old.find((s) => s.what.routine === k) || authored(st, { routine: k }, {})),
    ...plan.ahead.filter((s) => s.what.routine === undefined),
  ];
}
// The sleeping hours become s ({from, until}), or none (null).
function setSleep(st: State, id: number, s: { from: number; until: number } | null) {
  const plan = own(st, id),
    i = plan.ahead.findIndex((x) => x.what.sleep);
  if (i >= 0) plan.ahead.splice(i, 1);
  if (!s) return;
  let k = 0;
  while (k < plan.ahead.length && plan.ahead[k].what.routine !== undefined) k++;
  plan.ahead.splice(k, 0, authored(st, { sleep: { from: s.from, until: s.until } }, {}));
}
// Task `goal` enters the tasks at place `at`, dated by `when` ({from, by}, either absent), given to the members `hands` (its step's
// `who`, VB-2090; none: whoever is free and fits best).
type When = { from?: number; by?: number };
function addTask(st: State, id: Holder, goal: PawnTask, at: number, when: When, hands: number[] = []) {
  const plan = rec(st, id),
    s = authored(st, { goal }, when);
  if (hands.length) s.who = [...hands];
  put(plan.ahead, goalAt(plan, at), s);
}
// ---- the head adopts what its rules propose (pawn controller step 3; Kim, 3 Dec: design.md, One planning interface for heads and the
// player): an automatic head writes a task of the household's plan for the work a rule proposes, by the default author ('custom', why
// {custom: 'proposed'}), open to every member; it leaves the plan when its goal is gone (sim/controller tidy) or the rule no longer
// proposes it at the household's review (sim/jobs) ----
const PROPOSED = 'proposed';
const isProposed = (s: RecordStep) => s.author === 'custom' && !!s.why && s.why.custom === PROPOSED && !!s.what.goal;
// The task village vid's alderman adopted from its rules' proposal of job `key` (AI step B1), or null.
function villageProposed(st: State, vid: number, key: string): RecordStep | null {
  for (const x of villagePlan(st, vid).ahead) if (x.what.goal && x.what.goal.key === key && isProposed(x)) return x;
  return null;
}
function adoptTask(st: State, hid: number, goal: PawnTask, kind: 'household' | 'village' = 'household') {
  const plan = kind === 'village' ? villagePlan(st, hid) : householdPlan(st, hid),
    s = make(st, { goal }, { custom: PROPOSED }, {});
  plan.ahead.push(s);
  return s;
}
// The head's own task of household hid's plan, planned at its review by the default author (why {custom: `by`}: 'ways', the needs graph,
// sim/ways), open to every member: not a rule's proposal (it does not leave when no rule proposes it), nor a member's authored step
// (sim/authored weighs those).
function headTask(st: State, hid: number, goal: PawnTask, by: string) {
  const s = make(st, { goal }, { custom: by }, {});
  householdPlan(st, hid).ahead.push(s);
  return s;
}
// Adopted task s by job `key` stands at the tile its job drew as it was posted (sim/jobs handed; sim/wood's draw).
function drawnAt(s: RecordStep, key: string, site: number) {
  const t = s.what.goal;
  if (t && t.key === key && t.site !== site && isProposed(s)) t.site = site;
}
// Whether adopted step s of household hid carries a job of the household's still standing: sim/jobs' rule, given at load (it reads
// which kinds a goal carries), so that the hour's tidy keeps the step (sim/controller).
type Standing = (st: State, hid: number, s: RecordStep) => boolean;
let standingRule: Standing | null = null;
const onStanding = (fn: Standing) => (standingRule = fn);
const standing = (st: State, hid: number, s: RecordStep) => (standingRule ? standingRule(st, hid, s) : false);
// The proposed tasks of household hid (or village hid, `kind`) not in `kept` leave its plan (its review is over: their rules no longer propose them).
function dropProposed(
  st: State,
  hid: number,
  kept: ReadonlySet<RecordStep>,
  kind: 'household' | 'village' = 'household',
) {
  const plan = planFor(st, kind, hid);
  if (plan && plan.ahead.some((s) => isProposed(s) && !kept.has(s)))
    plan.ahead = plan.ahead.filter((s) => !isProposed(s) || kept.has(s));
}
// Household hid's head now plans by hand: the tasks it adopted stay as its plan's own, to change as it will (Kim, 3 Dec: a head may
// start from its own plan; the player keeps them), written by the head (author 'pawn'), and the head plans (its feeder looks after them).
function keepProposed(st: State, hid: number) {
  const plan = planFor(st, 'household', hid),
    head = st.households[hid].holder;
  if (!plan || head === null || !plan.ahead.some(isProposed)) return;
  for (const s of plan.ahead)
    if (isProposed(s)) {
      s.author = 'pawn';
      s.why = null;
    }
  own(st, head);
}
// ---- planning by hand (VB-2090; design.md section 15, Planning by hand) ----
// Whether household hid's work is planned by hand: its head's controller has automatic behaviour off (the played head's, or any
// controller's: the controller is read, never st.player, sim/projects heldOff's rule). Then only the plans of its members post the
// work their tasks carry (sim/jobs). A head with no controller, every unplayed one, is untouched.
function byHand(st: State, hid: number | null) {
  const hh = hid === null || hid === undefined ? null : st.households[hid];
  if (!hh || hh.holder === null) return false;
  const c = st.pawns[hh.holder].control;
  return !!c && c.auto === false;
}
// Whether household hid's head plans its warmth itself, by the needs graph (sim/ways; Kim, 17 Dec 2026): a household with a head that
// is not planned by hand. Its fuel is then planned as tasks at its review, and no rule posts felling, cutting, peat or wood bought
// for a pile below its goal.
const byHead = (st: State, hid: number | null) =>
  hid !== null && hid !== undefined && st.households[hid].holder !== null && !byHand(st, hid);
// The step of household hid's members' plans that carries a job of `key`, of `kind` at `site`: a routine of the kind, a task by that
// key, or a task at that tile whose goal kind carries the kind (carries(goal kind, kind)); or null. A few plans of at most PLAN_MAX tasks.
// A task of the household's own (its head's, or one taken back by the default author, takeBack) counts first.
// The job kinds a routine's kind covers beside itself (Kim, 11 Dec 2026: grinding is one standing chore, at the quern or as a trip to the
// mill): sim/mill's carrying of grain to the mill and grinding there are the routine `grind`'s. Declared by the kinds' owners at load.
const COVERS = new Map<string, string>();
function routineCovers(routine: string, kinds: string[]) {
  for (const k of kinds) COVERS.set(k, routine);
}
// The routine kind that covers job kind k: its own, or the one declared over it.
const routineOf = (k: string) => COVERS.get(k) ?? k;
function taskStep(
  st: State,
  hid: number,
  key: string,
  kind: string,
  site: number,
  carries: (goal: string, kind: string) => boolean,
  adopted = true,
) {
  if (!st.plans) return null;
  const carriesIt = (g: PawnTask) => (g.key !== undefined ? g.key === key : g.site === site && carries(g.kind, kind));
  const hp = planFor(st, 'household', hid);
  if (hp) for (const s of hp.ahead) if (s.what.goal && (adopted || !isProposed(s)) && carriesIt(s.what.goal)) return s; // the household's own
  if (!st.plans.pawns.size) return null;
  for (const id of plannersIn(st, hid)) {
    for (const s of pawnRecord(st, id)?.ahead ?? NONE) {
      // its routine's kind (or one it covers), the pawn's own planning too
      if (s.what.routine !== undefined && (s.what.routine === kind || s.what.routine === COVERS.get(kind))) return s;
      if (s.what.goal && carriesIt(s.what.goal)) return s;
    }
  }
  return null;
}
// Task i leaves the plan; `last`, if given, is kept as the last task that left.
function dropTask(st: State, id: Holder, i: number, last?: LastTask | null) {
  const plan = rec(st, id);
  plan.ahead.splice(goalAt(plan, i), 1);
  // the last task that left: a pawn's own; a household's, its head's when the head plans for itself (its card's `last`)
  const by = typeof id === 'number' ? id : st.households[id.id].holder,
    p = by === null ? null : typeof id === 'number' ? own(st, by) : pawnRecord(st, by);
  if (last && p && p.lastTask !== undefined) p.lastTask = last;
}
function moveTask(st: State, id: Holder, from: number, to: number) {
  const plan = rec(st, id),
    s = plan.ahead.splice(goalAt(plan, from), 1)[0];
  put(plan.ahead, goalAt(plan, to), s);
}
// Task i is kept (on) or not: a kept step the default author never takes back (VB-1755).
function keepTask(st: State, id: Holder, i: number, on: boolean) {
  const plan = rec(st, id),
    s = plan.ahead[goalAt(plan, i)];
  if (on) s.kept = true;
  else delete s.kept;
}
// Task i given to the members `hands` (its step's `who`), or to none (empty: whoever the day allots). Kim, 2 Dec: from the plan strip.
function handTask(st: State, id: Holder, i: number, hands: number[]) {
  const plan = rec(st, id);
  plan.ahead[goalAt(plan, i)].who = [...hands];
}
// Task i is dated anew by `when` ({from, by}, either absent: undated that way): the player's own date, never re-dated (byAuto gone).
function dateTask(st: State, id: Holder, i: number, when: When) {
  const plan = rec(st, id),
    s = plan.ahead[goalAt(plan, i)];
  delete s.from;
  delete s.by;
  delete s.byAuto;
  Object.assign(s, when);
}
// @state step.start: the game hour a task step is planned to begin, set by the player dropping its bar on the plan strip (Kim, 17 Dec:
//   "I should be able to specify the precise time it should start"): where its bar stands; the pawn still begins it early when free, or
//   late when the work before it runs over, and the overlap shows. Absent: laid by the estimate. Written here only.
// Task i is planned to begin at game hour `start`, or (null) laid by the estimate again.
function startTask(st: State, id: Holder, i: number, start: number | null) {
  const s = rec(st, id).ahead[goalAt(rec(st, id), i)];
  if (start === null) delete s.start;
  else s.start = start;
}
// @state step.cut: true on a task step the player cut off from the one before it on the plan strip (Kim, 29 Dec 2026): the two are pieces
//   of their own though the same work follows for the same people; absent: joined to it where they meet. Written here only.
function standAlone(st: State, id: Holder, i: number, on: boolean) {
  const plan = rec(st, id),
    s = plan.ahead[goalAt(plan, i)];
  if (on) s.cut = true;
  else delete s.cut;
}
// The tasks `steps` of a plan, in this order, laid anew as `pieces`: each its tasks (`from` the one it comes of, `n` and `got` its part of
// the field, sim/parts, absent: all of it), its people `who` and the hour `start` it is set to begin (null: behind the one before it). Each
// is cut off from the one before it, and stands where the task `place` stood, or right behind that piece; the first where its first did.
type Piece = {
  of: { from: RecordStep; n?: number; got?: number }[];
  who: number[];
  start: number | null;
  place?: RecordStep;
};
function layPieces(st: State, id: Holder, steps: RecordStep[], pieces: Piece[]) {
  const plan = rec(st, id),
    head = steps[0].cut,
    used = new Set<RecordStep>(),
    at = new Map<RecordStep, RecordStep[]>(steps.map((s) => [s, []])); // what stands where a task stood
  let out = at.get(steps[0])!;
  pieces.forEach((p, k) => {
    if (p.place) out = at.get(p.place)!;
    p.of.forEach(({ from, n, got }, i) => {
      const s = used.has(from) ? { ...from, id: ++st.plans.stepSeq } : from,
        { n: _n, got: _got, part, ...goal } = from.what.goal,
        own = used.has(from) ? undefined : part; // the first of a task's parts is still the one it was
      used.add(from);
      s.what = { ...from.what, goal: n === undefined ? goal : { ...goal, part: own ?? s.id, n, got: got ?? 0 } };
      s.who = [...p.who];
      delete s.start;
      delete s.cut;
      if (i === 0 && p.start !== null) s.start = p.start;
      if (i === 0 && (k > 0 || head)) s.cut = true;
      out.push(s);
    });
  });
  plan.ahead = plan.ahead.flatMap((s) => at.get(s) ?? [s]);
}
// Task i with `left` trees, trips or loads still to do of it, those done kept; `due`: of a cutting's, what its fellings bring (sim/cutting)
function countTask(st: State, id: Holder, i: number, left: number, due?: number) {
  const s = rec(st, id).ahead[goalAt(rec(st, id), i)],
    g = s.what.goal;
  if (!g || g.n === undefined) return;
  const goal = { ...g, n: Math.floor((g.got ?? 0) + 1e-6) + left };
  if (due !== undefined) goal.due = due;
  else {
    delete goal.all; // the player's amount is all it cuts, and all of it is reserved
    delete goal.due;
  }
  s.what = { ...s.what, goal };
}
// @state step.byAuto: true on a task step whose `by` was reckoned when it was added (sim/authored byOf), not set by the player: it is
//   reckoned again when the plan's order changes (Kim, 2 Dec: the playtest's Fell 20 "47h" at risk after a reorder). Written here only.
// The game hour task step s sets out or begins: the hour the player gave it, else the start of work on the day it is dated from
const startsAt = (s: RecordStep) => s.start ?? (s.from === undefined ? -Infinity : s.from * DAY + WORK[0]);
// Task step s is put off to game day `day`, at the start of work
function openFrom(s: RecordStep, day: number) {
  delete s.start;
  s.from = day;
}
// Task step s is member `who`'s to do, or nobody's in particular (-1)
function handStep(s: RecordStep, who: number) {
  s.who = who < 0 ? [] : [who];
}
// Task i's `by` reckoned (auto true: marked as reckoned), or, auto false, as it is; a step re-dated so is planned again until the
// household's next review weighs it.
function autoBy(st: State, id: Holder, i: number, by: number | undefined) {
  const plan = rec(st, id),
    s = plan.ahead[goalAt(plan, i)];
  if (by === undefined) return;
  s.by = by;
  s.byAuto = true;
  if (s.state === 'at-risk') atRisk(st, s, null);
}
// ---- an authored step at risk, and the take-back (VB-1755; design.md section 7, A step at risk, and the take-back; sim/day writes them
// at the household's review) ----
// @state step.risk, step.kept, step.tookBack (VB-1755): a pawn's task step at risk (state 'at-risk': its planner's estimate says it is not
//   done by its `by`) has risk {short (the hours short, by that estimate), since (the game hour it was first found at risk)}: its author's
//   controller is to be asked (a decision point, VB-1757); kept: true on a step its controller marked through the verb `plan` (op keep),
//   never taken back, absent else; tookBack: on a step the default author took back from a pawn's plan into its household's `ahead` (author
//   'custom'), {from (the pawn), t (the game hour), by (its `by` then)}, gone with its task. Written here only.
// Step s of a pawn's plan is at risk by `risk` ({short, since}), or no longer (null: planned again).
function atRisk(st: State, s: RecordStep, risk: RecordStep['risk'] | null) {
  if (risk) {
    s.state = 'at-risk';
    s.risk = risk;
  } else {
    s.state = 'planned';
    delete s.risk;
  }
}
// Step s leaves pawn id's plan and the default author takes it: into household hid's `ahead` (a step of the household's own, its head's,
// stays there), its author the rule's, due by `by`.
function takeBack(st: State, id: number, s: RecordStep, hid: number, by: number, why: string | undefined) {
  const plan = pawnRecord(st, id),
    hp = householdPlan(st, hid),
    k = plan ? plan.ahead.indexOf(s) : -1;
  if (k < 0 && !hp.ahead.includes(s)) throw new Error(`pawn ${id} has no step ${s.id} to take back`);
  if (plan && k >= 0) plan.ahead.splice(k, 1); // a step of the household's own stays where it is
  s.tookBack = { from: id, t: st.t, by: s.by };
  if (why) s.tookBack.why = why; // its holder could not work (VB-1894): 'fell ill', 'was called away', 'died'
  s.author = 'custom';
  s.state = 'open';
  s.why = { custom: 'taken back' };
  s.who = []; // the household's now: whoever the day allots, never the member it was given to (VB-2090: a named hand who died)
  s.by = by;
  delete s.risk;
  delete s.kept;
  if (k >= 0) hp.ahead.push(s);
}
// A step the default author took back leaves household hid's plan (its task done or gone).
function dropTaken(st: State, hid: number, s: RecordStep) {
  const plan = householdPlan(st, hid);
  plan.ahead.splice(plan.ahead.indexOf(s), 1);
}
// ---- duties (VB-1771; design.md section 7, Plans at four scales: The days ahead; Standing duties) ----
// @state a duty: a step of a household's `ahead` {what: {duty: a type of recurring work without a window (sim/day dutyTypes)}, who:
//   [the member that holds it]}, open, at most one a type; by the default author ({custom: 'duty'}, given at the head's review) or
//   'pawn' (why null: through the verb assign with a duty, by whoever controls the head). It stands until its holder is absent (ill,
//   called away, dead, no longer a member), when it lapses (sim/day). Written here only (giveDuty, dropDuty), by sim/day.
// The duty step of `type` in household plan `plan`, or null: a pass over its few days-ahead steps.
function dutyOf(plan: { ahead: RecordStep[] }, type: string) {
  for (const s of plan.ahead) if (s.what.duty === type) return s;
  return null;
}
// Member `pawn` holds the duty `type` of household plan `plan`, by `author` (the one it held before, if any, given to it).
function giveDuty(st: State, plan: HouseholdPlan | undefined, type: string, pawn: number, author = 'custom') {
  if (!plan) throw new Error('a duty is given in a household plan');
  const why = author === 'custom' ? { custom: 'duty' } : null;
  const s = dutyOf(plan, type);
  if (s) return Object.assign(s, { who: [pawn], author, why });
  const n = make(st, { duty: type }, why, { who: [pawn], state: 'open', author });
  plan.ahead.push(n);
  return n;
}
// Duty step s leaves household plan `plan` (it lapses).
function dropDuty(plan: { ahead: RecordStep[] }, s: RecordStep) {
  plan.ahead.splice(plan.ahead.indexOf(s), 1);
}
VB.counter(
  'planRead',
  'Members of a household read for those that plan for themselves (sim/steps plannersIn, VB-1834)',
);
// The pawns of household hid that plan for themselves, ascending ([] with none: no work in a run where none has planned).
function plannersIn(st: State, hid: number) {
  if (hid === null || hid === undefined || !st.plans || !st.plans.pawns.size) return NONE;
  const hh = st.households[hid],
    out: number[] = [];
  if (!hh) return NONE;
  VB.count.planRead += hh.members.length;
  for (const id of hh.members) {
    const plan = st.plans.pawns.get(id);
    if (plan && plan.lastTask !== undefined && st.pawns[id].household === hid) out.push(id);
  }
  return out.length > 1 ? out.sort((a, b) => a - b) : out;
}
// The step whose goal is the task of `key` among household hid's: one of the household's own ({s, pawn: null}), else one of a
// member's own plan ({s, pawn}); null for none. A card's read (sim/reasons).
const stepOfKey = (st: State, hid: number | null, key: string) =>
  hid === null ? null : findTask(st, hid, (g) => g.key === key);
// The routine's kind was begun today by its command.
function routineBegun(st: State, id: number, kind: string) {
  const plan = pawnRecord(st, id),
    s = plan && plan.ahead.find((x) => x.what.routine === kind);
  if (s) s.begun = today(st);
}
// The act of a goal done by its act alone was begun (sim/controller planBegun; a gift, sim/giftplan): household hid's task of goal
// kind `name` at `tile`, of the good `what` where it names one (sim/borrowplan), is met, its `got` its `n`.
function goalMet(st: State, hid: number | null, name: string, tile: number | undefined, what?: string) {
  if (hid === null || tile === undefined) return;
  for (const pp of plansIn(st, hid)) {
    const t = pp.tasks.find((x) => x.key === undefined && x.kind === name && x.site === tile && x.what === what);
    if (!t) continue;
    if (t.n !== undefined) t.got = t.n;
    return;
  }
}
// A piece of a counted goal task is done (a fishing trip home, sim/drying): household hid's task of goal kind `name` at `tile` counts
// `by` more of its `n`, up to it; of several there, the one of `what` where that is given (sim/forging).
function goalGot(st: State, hid: number, name: string, tile: number, by = 1, what?: string) {
  const t = taskAt(st, hid, name, tile, what);
  if (t && t.n !== undefined && t.got !== undefined && t.got < t.n) t.got = Math.min(t.n, t.got + by);
}
// A trip of timber is home from `tile` with its `loads` (sim/wood' wood, the event timberHome): a fell task there of a plan of the
// household's members counts its loads, not its trips (VB-1662: a cart's trip brings several); the first by its pawn's id.
function fellHome(st: State, tile: number, household: number, loads: number) {
  const t = taskAt(st, household, 'wood', tile);
  if (!t) return false;
  const { n, got } = t; // a fell task's (sim/wood)
  // counted to the part of a load, so a fell task ends with none of its timber left lying (playtest round 5: the rounding ended it
  // with a remnant at the woods); within a hair of n is n
  if (n !== undefined && got !== undefined && got < n) t.got = n - (got + loads) < 1e-6 ? n : got + loads;
  return true;
}
// What the household's cutting waits for of a felled tree is home: reserved from now on (sim/cutting cutHeld).
function cutHome(st: State, household: number, loads: number) {
  const f = st.households[household].farmstead;
  if (f === null) return;
  const t = taskAt(st, household, 'firewood', st.farmsteads[f].house);
  if (t?.due) t.due = Math.max(0, t.due - loads * st.ECON.woodPerTrip);
}
// before sim/building draws on the pile, which leaves what is reserved (rank -1)
on(
  'timberHome',
  'sim/steps',
  (st: State, { household, tile, loads }) => {
    if (fellHome(st, tile, household, loads)) cutHome(st, household, loads);
  },
  -1,
);
// At a death the pawn's own steps leave its record, with its last task; the record goes if it holds nothing more. Before that the
// default author (sim/authored, VB-1894) takes back the open tasks, through onGone.
type Gone = (st: State, id: number) => void;
let gone: Gone | null = null;
const onGone = (fn: Gone) => (gone = fn);
on('died', 'sim/steps', (st: State, d) => {
  if (gone) gone(st, d.pawn);
  const plan = pawnRecord(st, d.pawn);
  if (!plan || plan.lastTask === undefined) return;
  plan.ahead = plan.ahead.filter((s) => s.author !== 'pawn');
  delete plan.lastTask;
  dropEmpty(st, d.pawn);
});
export {
  byHead,
  villageProposed,
  adoptTask,
  headTask,
  onStanding,
  standing,
  drawnAt,
  keepProposed,
  dropProposed,
  isProposed,
  householdPlan,
  villagePlan,
  pawnPlan,
  householdTasks,
  headTasks,
  headOf,
  own as planning,
  taskHolder,
  taskPlan,
  planners,
  plansIn,
  taskAt,
  setRoutine,
  goalTaskOf,
  taskSteps,
  nextStep,
  setSleep,
  addTask,
  byHand,
  taskStep,
  routineCovers,
  routineOf,
  dropTask,
  moveTask,
  routineBegun,
  goalMet,
  goalGot,
  keepTask,
  handTask,
  dateTask,
  startTask,
  countTask,
  layPieces,
  standAlone,
  startsAt,
  openFrom,
  handStep,
  autoBy,
  atRisk,
  takeBack,
  onGone,
  dropTaken,
  dutyOf,
  giveDuty,
  dropDuty,
  plannersIn,
  stepOfKey,
  STATES,
  AUTHORS,
  keyOf,
  planFor,
  record,
  make,
  find,
  link,
  advanced,
  unlink,
  stepFor,
  setRoutines,
  routinesOf,
  holdsRoutine,
  addRoutine,
  dropRoutine,
  chain,
  recordOf,
  targetOf,
};

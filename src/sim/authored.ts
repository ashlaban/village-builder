// @sys sim/authored [agency]: an authored step and the default author (VB-1755; design.md section 7, Plans at four scales: Authors; A step at
import type { Cal } from './rules.ts';
import type { Household, HouseholdPlan, Job, PawnTask, RecordStep, State } from '../types.ts';
import * as VB from '../vb.ts';
import { WORK, TICKS, DAY, cal } from './rules.ts';
import { says } from './methods.ts';
import { CHILD } from './roles.ts';
import { on } from './events.ts';
import * as Steps from './steps.ts';
import { age } from './records.ts';
import { illNow } from './deaths.ts';
import { KINDS, GOALS, goalGone, dailyNow } from './kinds.ts';
import { eligible } from './eligibility.ts';
import { PLAN_OPS, HOUSEHOLD_TASK_OPS } from './controller.ts';
import type { OpCmd } from './controller.ts';
import { planOp } from './plans.ts';
import * as Estimate from './estimate.ts';
import { allotted } from './fit.ts';
import * as Hands from './hands.ts';
import * as Grants from './grants.ts';
import { slotIn } from './day.ts';
import { atLeast } from './ages.ts';
// risk, and the take-back): the expected hours of a household's daily work reserved before anything authored (reserveOf, ownHours), the
// check of the verb plan's add and date on a pawn's own plan that refuses a task that cannot be done by its `by`, the `by` an undated task
// is given, and at the household's review the at-risk check of its members' authored tasks and the take-back

type Head = ReturnType<typeof Estimate.headOf>;
const none: ReadonlySet<Job> = new Set();
// The default author fills what is not authored and does not rewrite what is, on its conditions: the household's daily work (sim/kinds
// `daily`) is slotted in before anything authored, its expected hours reserved by the check of the verb `plan`; an authored task
// carries a `by`; and at the household's review a task its head's estimate says will not be done by then is at risk, asked of its
// author's controller, and taken back by the default author once its `by` is past unanswered, unless it is kept. The estimate is the
// head's (The future is someone's estimate), of a task by key, or of a task at a tile by the steps its chain has left.
const SPAN = WORK[1] - WORK[0];
const today = (st: State) => Math.floor(st.t / DAY);
// Whether pawn id plans for itself and its plan, not its household's day, has its hours (its own logic off).
const onOwn = (st: State, id: number) => {
  const c = st.pawns[id].control;
  return !!c && !c.auto && !!Steps.pawnPlan(st, id);
};
let every: string[] | null = null;
const EVERY = () =>
  every || (every = Object.keys(KINDS).filter((k) => KINDS[k].rhythm?.every === 1 && KINDS[k].rhythm?.vital === true));
// The expected hours a day of household hh's daily kinds by its head's judgement H: of each such task open now, its work left and its
// trip; of a daily kind the household lives by every day (`vital` true: the water, the meal) with none open, the kind's hours. A pass
// over the household's open tasks.
function reserveOf(st: State, hh: Household, H = Estimate.headOf(st, hh)) {
  let h = 0;
  const seen = new Set();
  for (const j of st.jobsBy.get(`household:${hh.id}`) || none) {
    const K = KINDS[j.kind];
    if (!dailyNow(st, j)) continue;
    seen.add(j.kind);
    const trip = says(K, 'trip');
    h += Estimate.workFor(st, H, j) + (trip ? trip(st, j) : 0);
  }
  for (const k of EVERY()) if (!seen.has(k)) h += KINDS[k].hours || 0;
  return h;
}
// The working hours a day pawn id of household hh has for its own steps: a day's, less its share of the daily work the household's
// other members (those its day allots) leave over, shared among the members on their own plans, and less its routine's other kinds.
function ownHours(st: State, hh: Household, id: number, H = Estimate.headOf(st, hh)) {
  let others = 0,
    own = 0;
  for (const m of hh.members) {
    const p = st.pawns[m];
    if (p.died !== null || !atLeast(st, p, 'child')) continue;
    if (m === id || onOwn(st, m)) own++;
    else if (allotted(st, p)) others += SPAN;
  }
  const pp = Steps.pawnPlan(st, id);
  let routine = 0;
  if (pp) for (const k of pp.routine) if (KINDS[k].rhythm?.every !== 1) routine += KINDS[k].hours || 0;
  return Math.max(0, SPAN - Math.max(0, reserveOf(st, hh, H) - others) / Math.max(1, own) - routine);
}
// The hours a pawn with `per` own hours a day has from now to the end of day `by`.
function until(st: State, by: number, per: number) {
  const h = st.t % DAY,
    rest = Math.min(1, Math.max(0, (WORK[1] - h) / SPAN));
  return Math.max(0, (by - today(st) + rest) * per);
}
// A task of a pawn's plan laid out in time (sim/ahead's agenda plan entry, the part read here): its start and end (game hours, null not
// laid) and its hours.
type LaidEntry = {
  kind: string | null;
  site?: number | null;
  key?: string | null;
  starts: number | null;
  ends: number | null;
  hours: { mid: number } | null;
};
// A pawn's plan laid out, an entry a task in its order (sim/strip, a later module, injects its agenda: onLaid); null with none.
let laidOf: ((st: State, id: number) => LaidEntry[] | null) | null = null;
const onLaid = (f: typeof laidOf) => (laidOf = f);
// Pawn id's plan laid out when a controller drives it by hand (the played pawn: its card shows the verdict); null for an automatic one.
const laidBy = (st: State, id: number) => {
  const c = st.pawns[id].control;
  return laidOf && c && !c.auto ? laidOf(st, id) : null;
};
// The laid entry of task g: a task at a tile by its kind and tile, a task by key by its key (as its card reads it, page/ui2plan taskEntry).
const laidFor = (laid: LaidEntry[], g: PawnTask) =>
  laid.find((E) => E.kind === g.kind && E.site === g.site) || laid.find((E) => g.key !== undefined && E.key === g.key);
// The hours of laid entry E's work that fall past the end of day `by`'s working day (0 when it ends by then), its hours spread evenly
// over its span; null when the layout does not end it.
function laidShort(E: LaidEntry | undefined, by: number) {
  if (!E || E.ends === null || E.starts === null || !E.hours) return null;
  const late = E.ends - (by * DAY + WORK[1]);
  if (late <= 0) return 0;
  return E.hours.mid * Math.min(1, late / Math.max(1e-9, E.ends - E.starts));
}
const roundH = (h: number) => (Number.isFinite(h) ? Math.round(h * 10) / 10 : 9999);
// The hours by the head H's estimate of task t of pawn id's plan: a task by key's job, a task at a tile's steps left (the chain of its
// goal kind); null for a task gone.
function costOf(st: State, H: Head, id: number, t: PawnTask) {
  if (t.key !== undefined) {
    const j = st.jobs.get(t.key);
    return j ? Estimate.estimate(st, H.id, j, [id]).mid : null;
  }
  const e = goalEst(st, H, id, t);
  return e ? e.mid : null;
}
const goalEst = (st: State, H: Head, id: number, t: PawnTask) => {
  const hid = st.pawns[id].household;
  return GOALS[t.kind] && hid !== null ? Estimate.goalEstimate(st, H.id, hid, t, [id]) : null;
};
// The hours of work by the head's estimate of pawn id's tasks, from the first up to the i-th (exclusive).
function needOf(st: State, head: Head, id: number, tasks: PawnTask[], i: number) {
  let need = 0;
  for (let k = 0; k < i && k < tasks.length; k++) need += costOf(st, head, id, tasks[k]) || 0;
  return need;
}
// Pawn id's household, and the work by its head's estimate of the tasks before place `at` of its list `tasks` (its own plan's, or, for
// a head, its household's) and of task t (a task by key {key} or a goal at a tile), with the pawn's own hours a day; null for a pawn
// of no household or a task gone.
function weighed(st: State, id: number, tasks: PawnTask[], at: number, t: PawnTask | null) {
  const p = st.pawns[id],
    hh = p.household === null ? null : st.households[p.household];
  if (!hh || hh.dissolved || !t) return null;
  const H = Estimate.headOf(st, hh),
    mine = costOf(st, H, id, t);
  if (mine === null) return null;
  const e = t.key === undefined ? goalEst(st, H, id, t) : null;
  return {
    need: needOf(st, H, id, tasks, at) + mine,
    per: ownHours(st, hh, id, H),
    opens: e && Number.isFinite(e.from) ? Math.floor(e.from / DAY) : -Infinity,
  };
}
// The check of the ops add and date of the verb `plan`, after their own: a task dated `by` whose work, with the list's tasks before it,
// does not fit in pawn id's own hours to then, the household's daily work reserved, is refused.
function reserveWhy(st: State, id: number, tasks: PawnTask[], by: unknown, at: number, t: PawnTask | null) {
  const w = typeof by !== 'number' ? null : weighed(st, id, tasks, at, t);
  if (!w || !t || typeof by !== 'number') return null;
  const have = until(st, by, w.per);
  return w.need > have
    ? `pawn ${id} cannot do ${nameOf(t)} by day ${by}: ${roundH(w.need)} hours of work, ${roundH(have)} of its own ` +
        "with its household's water, meal, fire and beasts seen to first"
    : null;
}
// The `by` a task added undated is given: the day its work, with the list's tasks before it, is done in pawn id's own hours.
function byOf(st: State, id: number, tasks: PawnTask[], from: unknown, at: number, t: PawnTask | null) {
  const w = weighed(st, id, tasks, at, t);
  if (!w || !(w.per > 0) || !Number.isFinite(w.need)) return undefined;
  const d = today(st),
    first = until(st, d, w.per),
    f = typeof from === 'number' && Number.isInteger(from) ? Math.max(from, d) : d,
    open = Math.max(f, w.opens); // a task at a tile whose chain waits (the crop to ripen, the hay to dry) is dated from then
  if (open > d) return open + Math.max(0, Math.ceil(w.need / w.per) - 1);
  return Math.max(f, d + (w.need <= first ? 0 : Math.ceil((w.need - first) / w.per)));
}
// The list an op of the verb `plan` works on (k 'pawn': the pawn's own, c.target; k 'household': the household's, its head the actor),
// the pawn whose hours weigh it, and where its writes go.
type Side = 'pawn' | 'household';
const judgeOf = (k: Side, c: OpCmd): number => (k === 'pawn' ? c.target : c.actor);
const holderOf = (k: Side, c: OpCmd) => (k === 'pawn' ? c.target : { type: 'household' as const, id: c.target });
function listOf(st: State, k: Side, c: OpCmd): PawnTask[] {
  const pp = k === 'pawn' ? Steps.pawnPlan(st, c.target) : Steps.householdTasks(st, c.target);
  return pp ? pp.tasks : [];
}
// The member whose hours a step of a household's tasks is weighed in: the first it names, else its head.
const handIn = (s: RecordStep, head: number) => (s.who.length ? s.who[0] : head);
// The tasks weighed with one at place `at` in the hours of `hand`: a pawn's own list whole; of a household's, those of the same hand,
// with `at` counted among them.
function sideList(st: State, k: Side, c: OpCmd, hand: number, at: number) {
  if (k === 'pawn') return { tasks: listOf(st, k, c), at };
  const hp = Steps.householdTasks(st, c.target),
    tasks: PawnTask[] = [];
  let a = 0;
  if (hp)
    hp.steps.forEach((s, i) => {
      if (handIn(s, c.actor) !== hand) return;
      if (i < at) a++;
      tasks.push(hp.tasks[i]);
    });
  return { tasks, at: a };
}
// The hand an op add names first, else the pawn whose list it is.
const handOfAdd = (k: Side, c: OpCmd) => {
  const h = c.args.hand,
    first = Array.isArray(h) ? h[0] : h;
  return k === 'household' && Number.isInteger(first) ? first : judgeOf(k, c);
};
// The task the op add names: a goal at a tile ({kind, site, ...}, as sim/controller's add makes it) or a task by key; null if neither.
function addedOf(st: State, id: number, c: OpCmd) {
  const g = c.args,
    name = Object.keys(GOALS).find((k) => g[k] !== undefined);
  if (name) return { kind: name, site: g[name], ...(GOALS[name].args ? GOALS[name].args(g, st, id) : null) };
  return g.key !== undefined ? { key: g.key } : null;
}
const nameOf = (t: PawnTask) => (t.key !== undefined ? `job ${t.key}` : `${t.kind} at ${t.site}`);
// The tasks whose `by` was reckoned at their adding, reckoned again as the list now stands (Kim, 2 Dec: a task moved or removed
// before another moves the other's day; one the player dated keeps its own): so too after one put before others, or given to another hand.
function redate(st: State, k: Side, c: OpCmd) {
  const pp = k === 'pawn' ? Steps.pawnPlan(st, c.target) : Steps.householdTasks(st, c.target);
  if (!pp) return;
  pp.tasks.forEach((t, i) => {
    if (!pp.steps[i] || !pp.steps[i].byAuto) return;
    const hand = k === 'pawn' ? c.target : handIn(pp.steps[i], c.actor),
      L = sideList(st, k, c, hand, i);
    Steps.autoBy(st, holderOf(k, c), i, byOf(st, hand, L.tasks, pp.steps[i].from, L.at, t));
  });
}
// The ops add, move, remove, hand and date of a pawn's own plan and of a household's (each task weighed in its hand's hours), with the
// default author's conditions.
for (const k of ['pawn', 'household'] as Side[]) {
  const OPS = k === 'pawn' ? PLAN_OPS : HOUSEHOLD_TASK_OPS;
  const added = (st: State, c: OpCmd) => {
    const hand = handOfAdd(k, c),
      n = listOf(st, k, c).length;
    return { hand, ...sideList(st, k, c, hand, Number.isInteger(c.args.at) ? c.args.at : n) };
  };
  planOp(k, 'add', {
    check: (st: State, c) => {
      const L = added(st, c);
      return OPS.add.check(st, c) || reserveWhy(st, L.hand, L.tasks, c.args.by, L.at, addedOf(st, judgeOf(k, c), c));
    },
    run: (st: State, c) => {
      const L = added(st, c),
        t = addedOf(st, judgeOf(k, c), c),
        by = c.args.by ?? (t ? byOf(st, L.hand, L.tasks, c.args.from, L.at, t) : undefined);
      OPS.add.run(st, by === undefined ? c : { ...c, args: { ...c.args, by } });
      if (c.args.by === undefined && by !== undefined) {
        const n = listOf(st, k, c).length; // the place it was put at: its `at`, else the end
        Steps.autoBy(st, holderOf(k, c), Number.isInteger(c.args.at) ? Math.min(c.args.at, n - 1) : n - 1, by); // reckoned, not the player's
      }
      if (Number.isInteger(c.args.at) && c.args.at < listOf(st, k, c).length - 1) redate(st, k, c); // others stand after it
    },
  });
  for (const op of ['move', 'remove', 'hand'])
    planOp(k, op, {
      check: OPS[op].check,
      run: (st: State, c: OpCmd) => {
        OPS[op].run(st, c);
        redate(st, k, c);
      },
    });
  planOp(k, 'date', {
    check: (st: State, c: OpCmd) => {
      const why = OPS.date.check(st, c);
      if (why) return why;
      const pp = k === 'pawn' ? Steps.pawnPlan(st, c.target) : Steps.householdTasks(st, c.target),
        s = pp && pp.steps[c.args.i],
        hand = k === 'pawn' || !s ? judgeOf(k, c) : handIn(s, c.actor),
        L = sideList(st, k, c, hand, c.args.i);
      return reserveWhy(st, hand, L.tasks, c.args.by, L.at, pp ? pp.tasks[c.args.i] : null);
    },
    run: OPS.date.run,
  });
}
// A journey planned (sim/journeyplan) is no work to weigh in the days before it, and waits for its goer by its own rule: never taken back
const journeys = (s: RecordStep) => !!GOALS[s.what.goal.kind]?.journey;
// Whether the task of step s a household took back is done or gone.
const over = (st: State, hid: number, g: PawnTask) =>
  g.key !== undefined ? !st.jobs.has(g.key) : !!goalGone(st, hid, g.kind, g.site, g);
VB.counter(
  'riskCheck',
  "Authored task steps weighed for their `by` at the household's review: none in a run with nothing authored (sim/day, VB-1755)",
);
// At the review of household plan's plan (sim/plans' planReviewed): the steps the default author took back leave once their task is
// done or gone; each task of its members' own plans (by key, or at a tile: its chain's steps left) is weighed, in its plan's order, by
// the head's estimate against its `by`: short, it is at risk (its `risk` the hours short and the hour first found); no longer short,
// planned again; still open at the first review past its `by` and not kept, the default author takes it back (takeBack). Its
// members' own task steps only: no work in a run where none plans for itself.
function reviewAuthored(st: State, plan: HouseholdPlan, c: Cal) {
  const hid = plan.holder.id,
    hh = st.households[hid];
  if (!hh || hh.dissolved) return;
  for (const s of plan.ahead.slice()) if (s.tookBack && over(st, hid, s.what.goal)) Steps.dropTaken(st, hid, s);
  const ids = Steps.plannersIn(st, hid),
    hp = Steps.householdTasks(st, hid),
    head = hh.holder,
    // the household's own tasks its head authored (Kim, 3 Dec: the head's tasks are the household's), weighed in the head's hours
    own = hp && head !== null ? hp.steps.filter((s) => s.author === 'pawn' && !journeys(s)) : [];
  if (!ids.length && !own.length) return;
  const H = Estimate.headOf(st, hh),
    d = today(st),
    hour = Math.floor(st.tick / TICKS);
  for (const id of ids) {
    const pp = Steps.pawnPlan(st, id);
    if (!pp) throw new Error(`pawn ${id} has no plan of its own to review its steps of`);
    // its plan laid out as its card's verdict reads it (Kim, 11 Dec: one estimate for both)
    weigh(st, hh, id, pp.steps, H, c, d, hour, laidBy(st, id));
  }
  if (head !== null)
    for (const hand of new Set(own.map((s) => handIn(s, head))))
      weigh(
        st,
        hh,
        hand,
        own.filter((s) => handIn(s, head) === hand),
        H,
        c,
        d,
        hour,
        laidBy(st, hand),
      ); // each hand's in its own hours
}
// Why step s is at risk through its hand's absence (giveBack), while pawn id is still ill or away; else undefined.
function absence(st: State, id: number, s: RecordStep) {
  const why = s.risk?.why;
  if (why === 'fell ill') return illNow(st, id) ? why : undefined;
  return why && (st.agents[id].away !== undefined || Hands.on(st, id) !== null || Grants.on(st, id)) ? why : undefined;
}
// Steps `steps` weighed in pawn id's own hours, in order (reviewAuthored).
// A pawn's own plan is weighed by its plan laid out (`laid`, sim/ahead agenda's plan, an entry a task in the plan's order), the estimate
// its card's verdict reads (Kim, 11 Dec: the playtest of 11 Dec saw "in time" and "24 hours short" on one card); a task the layout
// does not end, and the household's own tasks, by the hours a day its hand has for them (ownHours).
function weigh(
  st: State,
  hh: Household,
  id: number,
  steps: RecordStep[],
  H: Head,
  c: Cal,
  d: number,
  hour: number,
  laid: LaidEntry[] | null = null,
) {
  const per = ownHours(st, hh, id, H);
  let need = 0;
  for (let i = 0; i < steps.length; i++) {
    const s = steps[i],
      g = s.what.goal;
    if (g.key !== undefined && !st.jobs.has(g.key)) continue;
    VB.count.riskCheck++;
    const e = costOf(st, H, id, g);
    if (e === null) continue;
    need += e;
    if (s.by === undefined) continue;
    // a hand-driven plan's reckoned `by` is the plan's own guess at its adding, no date of the player's: its card's verdict, by its
    // window, is what tells it late (Kim, 11 Dec: one estimate), so it is never at risk by that guess
    const why = absence(st, id, s);
    if (laid && s.byAuto) {
      if (s.state === 'at-risk' && !why) Steps.atRisk(st, s, null);
      continue;
    }
    const L = laid ? laidShort(laidFor(laid, g), s.by) : null,
      short = L ?? need - until(st, s.by, per),
      risk = { short: roundH(short), since: s.risk ? s.risk.since : hour, ...(why ? { why } : null) };
    if (short <= 0) {
      // at risk for its hand's absence (giveBack): it stays so while the hand is ill or away
      if (s.state === 'at-risk' && !why) Steps.atRisk(st, s, null);
    } else if (d > s.by && !s.kept) {
      if (takeBack(st, hh, id, s, g, H, c)) need -= e;
      else Steps.atRisk(st, s, risk); // no other hand: it stays, at risk, with its one hand
    } else Steps.atRisk(st, s, risk);
  }
}
// The default author takes step s of pawn id's plan back (its task g): the step becomes the household's, due by the day its head's
// estimate says the members its day allots finish it in (the step moved), and a task by key is slotted into the day as it stands, so
// that it is given hands now (the day weighs it at its next allotment if the slot cannot); a task at a tile is the day's to take up.
// Returns false, the step left on the pawn's plan, when no hand of the household's day could work it (a played pawn with auto off works its
// own plan only: the household's plan has no one to do it).
function takeBack(st: State, hh: Household, id: number, s: RecordStep, g: PawnTask, H: Head, c: Cal, why?: string) {
  const j = g.key !== undefined ? st.jobs.get(g.key) : null,
    hands = hh.members.filter((m) => {
      const p = st.pawns[m];
      return p.died === null && allotted(st, p) && (!j || eligible(st, j, p));
    });
  if (!hands.length) return false;
  const e = j
    ? Estimate.estimate(st, H.id, j, hands).mid
    : (Estimate.goalEstimate(st, H.id, hh.id, g, hands) || { mid: Infinity }).mid;
  Steps.takeBack(st, id, s, hh.id, today(st) + (Number.isFinite(e) ? Math.ceil(e / SPAN) : 0), why);
  if (j) slotIn(st, hh, j, c);
  return true;
}
// A member on its own plan cannot work (VB-1894; design.md section 7, Authors: a step whose holder cannot work returns to the pool at
// once): its open steps are taken back now, by the default author, with the card's reason `why`, unless kept (at an illness or leave:
// it stays, at risk, with the reason). With no other hand in the household's day it keeps them; at a death `dead`, a step kept or
// with no hand is dropped with the plan (sim/steps).
function giveBack(st: State, id: number, why: string, dead: boolean) {
  const p = st.pawns[id],
    hh = p && p.household != null ? st.households[p.household] : null;
  if (!hh || hh.dissolved) return;
  const pp = Steps.plannersIn(st, hh.id).includes(id) ? Steps.pawnPlan(st, id) : null,
    hp = Steps.householdTasks(st, hh.id, false),
    // the household's tasks it cannot work: named for it, or, its head's, for no one
    held = hp
      ? hp.steps.filter(
          (s) => !s.tookBack && !journeys(s) && (s.who.includes(id) || (hh.holder === id && !s.who.length)),
        )
      : [],
    steps = [...(pp ? pp.steps : []), ...held];
  if (!steps.length) return;
  const H = Estimate.headOf(st, hh),
    c = cal(st.t),
    hour = Math.floor(st.tick / TICKS);
  for (const s of steps) {
    const g = s.what.goal;
    if (g.key !== undefined && !st.jobs.has(g.key)) continue;
    VB.count.riskCheck++;
    if (!s.kept && takeBack(st, hh, id, s, g, H, c, why)) continue;
    if (!dead) Steps.atRisk(st, s, { short: 0, since: s.risk ? s.risk.since : hour, why });
  }
}
on('fellIll', 'sim/authored', (st: State, d) => giveBack(st, d.pawn, 'fell ill', false));
on('leftDay', 'sim/authored', (st: State, d) => giveBack(st, d.pawn, 'was called away', false));
Steps.onGone((st: State, id: number) => giveBack(st, id, 'died', true));
VB.reviewStage({
  at: 220,
  owner: 'sim/authored',
  note: 'authored steps the default author took back leave',
  run: (st: State, d) => {
    if (d.plan.holder.type === 'household') reviewAuthored(st, d.plan, d.c);
  },
});
export { reserveOf, ownHours, onLaid };

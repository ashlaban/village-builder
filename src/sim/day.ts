// @sys sim/day [agency]: the day's work (VB-466; design.md section 7, The day's work): the head allots its household's tasks to its members by
// their fit (sim/fit), each takes the first of its list it can, the head calls for what is urgent, due today or left for the evening; one
// on a day owed or lent (sim/days, sim/hands) takes of the tasks of the household it works for; the hours of help a head lacks, asked at
// the morning's allotment (sim/hands, VB-470). Owns plan.day
import type {
  Agent,
  CommandOf,
  Household,
  Job,
  Pawn,
  State,
  Offer,
  HouseholdPlan,
  HouseholdDay,
  Command,
  PlanBase,
} from '../types.ts';
import type { Cal } from './rules.ts';
import * as Targets from './targets.ts';
import * as VB from '../vb.ts';
import { WORK, TICKS, DAY, cal } from './rules.ts';
import { CROPS } from './crops.ts';
import { CHILD, MATCH, absentMask } from './roles.ts';
import { on, emit } from './events.ts';
import * as Steps from './steps.ts';
import { issue, register, VERBS } from './commands.ts';
import * as M_sim_routes from './routes.ts';
import { age, unplanned, fullName, living } from './records.ts';
import * as Workmanship from './workmanship.ts';
import { remember } from './relations.ts';
import { GOODS } from './goods.ts';
import * as Offers from './offers.ts';
import { KINDS, isOpen, carriedOn, dutyTypes } from './kinds.ts';
import * as Days from './days.ts';
import * as Hands from './hands.ts';
import * as Builders from './builders.ts';
import { eligible } from './eligibility.ts';
import { unbound, atWork, tileAt, travelling, tileHere } from './pose.ts';
import * as Pastimes from './pastimes.ts';
import { next as rnd } from './rng.ts';
import { act } from './traits.ts';
import { rateOf, doneOf } from './work.ts';
import { release } from './agents.ts';
import { planOf, heads, planOp, planFacade } from './plans.ts';
import { MORNING } from './plandays.ts';
import * as Estimate from './estimate.ts';
import * as Levies from './levies.ts';
import type { OpCmd } from './controller.ts';
import { onDayCmd } from './controller.ts';
import { score, urgency, bid, matchBar, joined, allotted, workCommand, jobsFor } from './fit.ts';
import { windowEnd, doyOf } from './windows.ts';
import * as Byre from './byre.ts';
import { callOf } from './standing.ts';
import { minded } from './inmind.ts';
import { atLeast } from './ages.ts';
// The data of the events this module emits (sim/events), declared beside their emits (a field's type is the subscribers' contract).
declare module './events.ts' {
  interface EventData {
    dayUndone: { hh: Household; urgency: number; hours: number; c: Cal };
  }
}

// A kind whose work makes a graded good at a craft (VB-761: the hewing of a quern): the household's most skilled hand at the craft
// takes it (sim/workmanship maker). Kinds are fixed at load: worked out once a kind, never saved.
const MAKES = new Map();
const makesGraded = (kind: string) => {
  let m = MAKES.get(kind);
  if (m === undefined) {
    const K = KINDS[kind];
    MAKES.set(
      kind,
      (m = !!(K.craft && K.gives && K.gives.some((g) => GOODS.get(g)?.graded || Targets.MADE.get(g)?.skilled))),
    );
  }
  return m;
};
const none: ReadonlySet<Job> = new Set();
// A member weighed for a task: [fit, pawn id, task, the hands it had when weighed (a pair weighed again)].
type Pair = [number, number, Job, number?];
// The head's reckoning (sim/estimate headOf); a memo of fits (sim/fit score).
type Head = ReturnType<typeof Estimate.headOf>;
type Memo = Map<Job, number>;
// A day's lists, fits and hours (plan.day's, or an allotment's being made).
type Lists = Pick<HouseholdDay, 'lists' | 'fits' | 'hours'>;
// An allotment's pass (man): the lists, and the work left of each task as the head sees it (est), each member's hours left (cap), the
// work given and hands of each task (manned), each member's first task of the first pass with its fit (given), the task due today it
// is the hand for (due), the entries at the head of its list (heads).
type Ctx = Lists & {
  est: Map<Job, number>;
  cap: Map<number, number>;
  manned: Map<Job, [number, number]>;
  given: Map<number, [number, Job]>;
  due: Map<number, Job>;
  heads: Map<number, number>;
  at: Map<number, number>;
  levied: Set<number>; // the levied members: their village's tasks are their own hours' to give, never the levy's
};
const capOf = (ctx: Ctx, id: number) => ctx.cap.get(id) ?? 0; // every member weighed has its hours
// The household's day where a verb's check has found one (dayWhy, ownDay).
function dayIn(st: State, hid: number | null): HouseholdDay {
  const day = Steps.householdPlan(st, hid).day;
  if (!day) throw new Error(`household ${hid} has no day`);
  return day;
}
// Where a bid of score s goes in bids[from..], which is sorted best first: after every bid at least as good.
function slot(bids: Pair[], from: number, s: number) {
  let lo = from,
    hi = bids.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (bids[m][0] >= s) lo = m + 1;
    else hi = m;
  }
  return lo;
}
// ---- the head's day (VB-466; design.md section 7, The day's work) ----
// @state plan.day (a household's standing plan's; sim/plans holds the plan): absent until first allotted, then {made (the game hour),
//   lists: {pawn id: [job keys]}}: for each living member the tasks the head gave it, in the order it takes them; a member too young has
//   an empty list; fits: {pawn id: [fit or null]} and hours: {pawn id: [hours]}, beside each list, the fit each entry was given at and
//   the hours of the member's day it was given (given, further: VB-1558); free:
//   {pawn id: hours}: the working hours of the horizon the head gave each member no task in (VB-470: what it may lend). Written by
//   allot, whole, and by slotIn, a task put into the lists as they stand; a key whose job is gone is passed over; edited: absent, or
//   {t (the game hour), by (the actor)} of the head's last change by its verbs dayOrder, assign and call (VB-477), which stands
//   until the day is next allotted (allot writes the day whole, without it); off: absent, or the ids of the members the head called off
//   (call), given and taking no task until the day is next allotted; risk (VB-1779): absent, or [[job key, work left unmanned]], the
//   tasks at risk the allotment found no member's levy could take and no demand covered (sim/points' decision point `demand`); held:
//   absent, or {key: [kind, from, to]} of the recurring tasks whose hours the morning's day holds in their windows (heldJobs; Kim, 3 Dec),
//   their stand-ins' keys in a member's list until the task is posted and slotted in (slotIn). Plain data, saved with the plan.
// A member's working hours of the horizon, by the clock; what it does in them at a task is the head's belief of its rate there (VB-476).
const dayHours = () => MATCH.day.horizon * (WORK[1] - WORK[0]);
const hoursLeft = (st: State, j: Job) => (j.hours ?? KINDS[j.kind].hours ?? 0) - doneOf(st, j);
VB.counter(
  'dayAllot',
  "Households' days allotted whole: at the morning, at 14:00, and when a slot-in finds nobody (sim/day, allot; VB-1758)",
);
// The head allots the household's day. Every member is weighed for every task of the household and of its village that it may take, by
// its fit (score); best fit first, a further hand on a task counting for less (join), a task is given hands until they cover its work
// left as the head estimates it (sim/estimate, VB-476: the causes its judgement reckons with, leaned by its lean), each member up to its
// working hours of the horizon at the rate the head believes it works that task at; then each member's list goes on with the other
// tasks it may take, by its fit: a levied member's list past its levy, which it gives its own hours to only by its judgement (takeDay;
// VB-1762: Work beats idling, replaced), and the head pair's, whose plan it is. No random
// draw. Then the head calls: a member at work leaves its task for the first of its list when that is much more urgent (switchRatio,
// switchMargin; VB-107), a task with a deadline today (`late`: the meal)
// calls its hand from work, from the road or from idling. The others take their tasks when they next look for work (takeDay).
// `morning`, in the morning's allotment (allotDays): a household short of hands is noted in st.plans.short.
function allot(st: State, hh: Household, c: Cal, morning = false) {
  const plan = planOf(st, 'household', hh.id);
  if (!plan || hh.farmstead === null) return;
  VB.count.dayAllot++;
  lapse(st, hh, plan); // a holder no longer a member (VB-1771)
  const w = weighDay(st, hh, c);
  const day: HouseholdDay = {
    made: Math.floor(st.tick / TICKS),
    lists: w.lists,
    fits: w.fits,
    hours: w.hours,
    free: w.free,
  };
  const held = heldOf(w.held, w.lists);
  if (held) day.held = held;
  for (const s of Steps.recurringOf(plan)) if (Steps.recurDue(s, c.day)) Steps.recurHeld(s, c.day);
  plan.day = day;
  // the morning's allotment: the hours of help the head's estimate says the household lacks to finish its field work in its windows
  const ctx = w.ctx;
  if (morning && ctx.est.size) {
    const tasks: [Job, number, number][] = [];
    for (const [j, left] of ctx.est) if (!HELD.has(j)) tasks.push([j, left, (ctx.manned.get(j) || [0])[0]]);
    const short = Math.max(Hands.shortOf(st, tasks, c), Levies.plannedHelp(st, hh, c)); // and what its season's fit planned (VB-1778)
    st.plans.short = st.plans.short.filter((e) => e[0] !== hh.id); // allotted a second time this morning
    if (short > 0) st.plans.short.push([hh.id, short]);
    undone(st, hh, tasks, w.memo, c);
  }
  demandAtRisk(st, hh, w.H, w.pairs, ctx, c, day);
  if (cal(st.t).hour < MORNING.hour) return; // a day planned in the night calls nobody from bed: startDay does
  for (const p of w.members) call(st, hh, p, ctx.due.get(p.id), ctx.given.get(p.id), c, w.memo, w.stand);
}
// The morning's work the household's hands leave undone, told as dayUndone (sim/levies calls a day owed it, Kim 7 Dec): of its tasks
// with work left past what its allotment gives them in the horizon, the most urgent (sim/fit urgency: days of survival an hour, for a
// valued kind), with that work left. Nothing told where all is covered.
function undone(st: State, hh: Household, tasks: [Job, number, number][], memo: Memo, c: Cal) {
  let u = 0,
    hours = 0;
  for (const [j, left, given] of tasks) {
    if (!(left - given > 1e-9)) continue;
    const x = urgency(st, j, c, memo);
    if (x > u) ((u = x), (hours = left - given));
  }
  if (u > 0) emit(st, 'dayUndone', { hh, urgency: u, hours, c });
}
VB.counter(
  'dayPair',
  "Member and task pairs weighed when a household's day is allotted: its members with the tasks of the household and its village " +
    "(sim/day, allot; VB-466), with a task slotted in and the household's own tasks at its review (reweigh, VB-1854)",
);
// A task no head overlooks in the morning (sim/inmind): due today, or named to its hand.
const minds = (st: State, j: Job) => !!j.named || dueToday(st, j);
VB.counter(
  'dayWould',
  "Days weighed without being allotted: a head's allotment point asked whether the rule would change the day standing (sim/points, VB-1848)",
);
// The day the rule would allot household hh, as it stands now, and the day not written (allot's first part; sim/points reads it, VB-1848,
// as a `view`: then nothing at all is, the members' levies of a season just begun or to come neither):
// {lists, fits, hours, free, members (those allotted), ctx, memo, stand, H (the head's estimate), pairs}. Counts dayWould.
function weighDay(st: State, hh: Household, c: Cal, view = false) {
  VB.count.dayWould++;
  const lists: HouseholdDay['lists'] = {},
    fits: HouseholdDay['fits'] = {},
    hours: HouseholdDay['hours'] = {},
    members: Pawn[] = [];
  for (const id of hh.members) {
    const p = st.pawns[id];
    if (p.died !== null) continue;
    lists[id] = [];
    fits[id] = [];
    hours[id] = [];
    // the head allots around those it does not have today (allotted)
    if (allotted(st, p)) members.push(p);
  }
  const memo: Memo = new Map(),
    stand = standIn(hh, members),
    pairs: Pair[] = [];
  if (members.length) {
    const jobs = jobsFor(st, members[0]);
    VB.count.dayPair += ('length' in jobs ? jobs.length : jobs.size) * members.length;
    for (const j of minded(st, hh, jobs, minds)) weigh(st, hh, members, j, c, memo, stand, pairs);
  }
  const plan = planOf(st, 'household', hh.id),
    held = members.length && plan ? heldJobs(st, hh, plan, c) : [];
  for (const j of held) weigh(st, hh, members, j, c, memo, stand, pairs);
  byNeeds(st, hh, pairs);
  pairs.sort((x, y) => y[0] - x[0] || x[2].id - y[2].id || x[1] - y[1]);
  if (plan) dutyFirst(st, plan, members, pairs);
  vitalFirst(st, hh, pairs, view);
  heldFirst(pairs);
  const H = Estimate.headOf(st, hh),
    ctx: Ctx = {
      lists,
      fits,
      hours,
      est: new Map(), // job -> the work left as the head sees it, once an allotment
      // a member's levy left today (sim/levies capacity); the head pair, not levied, their working hours of the horizon (VB-1760)
      cap: new Map(members.map((p: Pawn) => [p.id, Levies.capacity(st, hh, p, c, view)])),
      manned: new Map(), // job -> [hours of work given, hands]
      given: new Map(), // pawn -> its first task of the first pass, with its fit
      due: new Map(), // pawn -> the task with a deadline today it is the hand for
      heads: new Map(), // pawn -> the tasks that come first at the head of its list (`first`: the water, each of the day's trips)
      at: new Map(members.map((p: Pawn) => [p.id, tileHere(st, st.agents[p.id])])), // pawn -> where its last task given leaves it
      levied: new Set(members.filter((p: Pawn) => Levies.levied(st, hh, p, view)).map((p: Pawn) => p.id)),
    };
  man(st, H, pairs, ctx);
  const free: HouseholdDay['free'] = {};
  for (const p of members) free[p.id] = capOf(ctx, p.id);
  return { lists, fits, hours, free, members, ctx, memo, stand, H, pairs, held };
}
VB.counter(
  'riskWeighed',
  'Tasks of an allotment weighed for work at risk the levies leave unmanned (sim/day atRisk, VB-1779)',
);
// ---- the head's demand (VB-1779; design.md section 7, The levy and own hours: The head's demand, Demand and take) ----
// The work at risk the allotment left unmanned, [[task, work left unmanned, rations at risk]]: a field step whose window its hands given
// today cannot cover (sim/hands shortOf, by the head's estimate), its target's yield (sim/estimate fieldYield) times the share of
// its work unmanned; a task due today (`late`), a ration a living member for the share unmanned (the day's food it stands for).
function atRisk(st: State, hh: Household, ctx: Ctx, c: Cal) {
  const out: [Job, number, number][] = [];
  for (const [j, left] of ctx.est) {
    if (HELD.has(j)) continue; // a recurring task's hours held: no task yet to be at risk
    VB.count.riskWeighed++;
    const m = ctx.manned.get(j) || [0, 0],
      u = left - m[0],
      K = KINDS[j.kind];
    if (!(u > 1e-9) || !(left > 0) || m[1] >= K.hands) continue;
    let R = 0;
    if (K.rhythm?.late) R = (hh.members.filter((id: number) => st.pawns[id].died === null).length * u) / left;
    else if (j.field && CROPS[j.field.crop] && Hands.shortOf(st, [[j, left, m[0]]], c) > 0)
      R = (Estimate.fieldYield(j.field.crop) * u) / left; // sim/estimate's one reckoning of a field's yield
    if (R > 0) out.push([j, u, R]);
  }
  return out;
}
VB.counter(
  'demandMade',
  'Demands past the levy made by a head of a member: its own at the allotment, an assign or a call (sim/day, VB-1779)',
);
// The head weighs a demand for each task at risk (atRisk) that no member's levy left today can take: of the members its allotment would
// give it, in the allotment's order (its pairs, best fit first), each whose levy left is spent and who has working hours left today,
// h hours of it when R > DEMAND.weight × h × V + G (sim/levies demands), one at a time until the work is found or none complies. The
// demand is an offer to the member on the basis `demand`, which it answers by its judgement (sim/levies complies); a yes puts the task
// into its list among its tasks given hands, with those hours. A head with no levied member demands nothing; a head on its own
// commands is asked instead (the decision point `demand`, sim/points): the tasks still at risk are kept on the day (day.risk).
function demandAtRisk(st: State, hh: Household, H: Head, pairs: Pair[], ctx: Ctx, c: Cal, day: HouseholdDay) {
  if (hh.holder === null || !ctx.est.size) return;
  const risk = atRisk(st, hh, ctx, c);
  if (!risk.length) return;
  const own = unplanned(st, hh.holder),
    left: [string, number][] = [],
    dayLeft = WORK[1] - Math.min(WORK[1], Math.max(WORK[0], c.hour));
  for (const [j, u0, R] of risk) {
    let u = u0;
    const asked = new Set<number>(); // a member stands twice in the pairs where `man` weighed it again: asked once
    if (!own)
      for (const [s, id, pj] of pairs) {
        if (pj !== j || u <= 1e-9 || asked.has(id)) continue;
        const p = st.pawns[id];
        if (capOf(ctx, id) > 1e-9 || !Levies.levied(st, hh, p) || (day.off && day.off.includes(id))) continue;
        if (ctx.lists[id].includes(j.key) && (ctx.fits[id][ctx.lists[id].indexOf(j.key)] ?? 0) > 0) continue;
        const r = Estimate.rateFor(st, H, id, j, true),
          had = ctx.hours[id].reduce((x: number, y: number) => x + y, 0),
          h = r > 0 ? Math.min(u / r, dayLeft - had) : 0;
        if (h < 1 || !Levies.demands(st, hh, p, h, (R * h * r) / u0)) continue;
        asked.add(id);
        VB.count.demandMade++;
        const o = Offers.make(st, {
          actor: hh.holder,
          target: id,
          args: { basis: 'demand', wants: { verb: 'default', key: j.key, hours: h, fit: s } },
          source: 'pawn',
        });
        // an open demand (a played member to answer) is counted as asked: no second demand, no risk named for it (review F4)
        if (o === 'yes' || o === 'open') u -= h * r;
        if (o === 'yes') {
          const m = ctx.manned.get(j) || [0, 0];
          ctx.manned.set(j, [m[0] + h * r, m[1] + 1]);
        }
        if (o === 'yes' || o === 'open') break;
      }
    if (u > 1e-9) left.push([j.key, u]);
  }
  if (left.length) day.risk = left;
}
VB.counter('demandMet', 'Demands complied with (sim/day, VB-1779)');
VB.counter('demandRefused', 'Demands refused, a memory of the head (sim/day, VB-1779)');
// The demand past the levy (Demand and take: "a call past the levy left is the same demand, whoever issues it"), an offer from the head
// to its member, answered by the member's judgement at once (J + GIVE.press > 0), or by its controller within the day; wants {verb
// ('assign', 'call': the verb's args; 'default': the head's own at its allotment, key, hours, fit), ...}. A yes carries the act out; a
// no is the head's memory. The hours it works so are booked demanded (sim/levies), the goodwill its head then owes it with them.
Offers.basis('demand', {
  books: 'nothing',
  wait: () => 0,
  check: (st: State, o: Offer) => {
    const w = o.wants,
      p = typeof o.to === 'number' ? st.pawns[o.to] : undefined; // a household or village side is no pawn
    if (!w || !['assign', 'call', 'default'].includes(w.verb)) return 'a demand names what it asks';
    const hh = p && p.died === null && p.household !== null ? st.households[p.household] : null;
    if (!hh || hh.holder !== o.from) return `pawn ${o.from} is not the head of pawn ${o.to}'s household`;
    return { household: hh.id };
  },
  answers: (st: State, o) => [{ key: 'member', by: Offers.pawnSide(o.to, 'demand'), yes: null }], // its check found a pawn
  weigh: (st: State, o: Offer) =>
    o.household !== undefined &&
    Levies.complies(
      st,
      st.households[o.household],
      st.pawns[Offers.pawnSide(o.to, 'demand')],
      st.jobs.get(o.wants.key),
    ), // check named the household
  settle: (st: State, o: Offer) => {
    if (o.household === undefined) return 'the demand names no household'; // its check named it
    const from = Offers.pawnSide(o.from, 'demand'),
      to = Offers.pawnSide(o.to, 'demand'),
      w = o.wants,
      hh = st.households[o.household],
      day = Steps.householdPlan(st, hh.id).day;
    VB.count.demandMet++;
    if (w.verb !== 'default') {
      const r = issue(st, {
        actor: from,
        verb: w.verb,
        target: hh.id,
        args: { ...w.args, demand: 'met' },
        source: 'pawn',
      });
      return r === true ? true : r;
    }
    const j = st.jobs.get(w.key);
    if (!j || !day || !day.lists[to] || !day.fits || cal(st.t).hour >= WORK[1])
      return 'the work it was asked for is gone';
    const ctx = { lists: day.lists, fits: day.fits, hours: day.hours },
      k = day.lists[to].indexOf(w.key);
    if (k >= 0) leave(ctx, to, k);
    given(ctx, to, w.key, w.fit, w.hours);
    return true;
  },
  refused: (st: State, o, no) => {
    VB.count.demandRefused++;
    const from = Offers.pawnSide(o.from, 'demand');
    if (living(st, from) === null && living(st, no.by) === null) remember(st, from, no.by, 'refusedUs');
  },
  lapsed: () => {},
  what: (st: State, o: Offer) =>
    `a demand of ${Math.round(o.wants.hours * 10) / 10} hours past the levy by ${fullName(st.pawns[Offers.pawnSide(o.from, 'demand')])}`,
});
// The hours past member id's levy left today that `h` hours more of its household's work would ask of it: 0 for one not levied (the
// head pair) or a household with no day's hours kept. Its levy left is what the day left it given no task (plan.day.free).
function pastLevy(st: State, hh: Household, id: number, h: number, day: HouseholdDay) {
  if (!(h > 0) || !Levies.levied(st, hh, st.pawns[id])) return 0;
  const free = day.free && id in day.free ? day.free[id] : Levies.capacity(st, hh, st.pawns[id], cal(st.t));
  return Math.max(0, h - free);
}
// A verb past the levy is a demand, named before it is issued (3.6): refused unless args.demand is true, with the hours it asks; with
// it, the demand is made (an offer to the member: Offers' basis `demand`), and the act is carried out at its yes.
const demandWhy = (st: State, c: CommandOf<'assign'> | CommandOf<'call'>, id: number, past: number) =>
  past > 1e-9 && !c.args.demand
    ? `${c.verb} is a demand: ${Math.round(past * 10) / 10} hours past pawn ${id}'s levy left today (issue it with demand: true)`
    : null;
function demand(st: State, c: CommandOf<'assign'> | CommandOf<'call'>, id: number, past: number) {
  VB.count.demandMade++;
  Offers.make(st, {
    actor: c.actor,
    target: id,
    args: { basis: 'demand', wants: { verb: c.verb, args: { ...c.args }, key: c.args.key, hours: past } },
    source: c.source,
  });
}
// Work a household lives by is inside a member's levy and slotted first (VB-1760; design.md section 7, The day's capacity): the best
// pair of each task of a vital kind (sim/kinds carriedOn), where its member is levied, goes before the rest, in order, so that its
// hours come out of the levy before lesser work's. Only the task's best pair, so the head pair, not levied, keep a vital task they fit
// best (a meal the wife cooks), and the hand a vital task goes to is the one it went to before. A task due today (dueToday: the meal) goes
// first whoever its best pair is (Kim, 3 Dec: the day planned whole, never past its end, has its hours for it before lesser work's).
function vitalFirst(st: State, hh: Household, pairs: Pair[], view = false) {
  const seen = new Set<Job>(),
    first: Pair[] = [],
    rest: Pair[] = [];
  for (const pair of pairs) {
    const j = pair[2],
      best = !seen.has(j);
    seen.add(j);
    if (
      best &&
      ((carriedOn(st, j) && Levies.levied(st, hh, st.pawns[pair[1]], view)) || dueToday(st, j) || pressing(st, j))
    )
      first.push(pair);
    else rest.push(pair);
  }
  if (!first.length) return;
  pairs.length = 0;
  for (const pair of first) pairs.push(pair);
  for (const pair of rest) pairs.push(pair);
}
// ---- duties (VB-1771; design.md section 7, Plans at four scales: The days ahead; Standing duties) ----
// The types of recurring work without a window, each with its recurring kinds: of each type of work (KINDS' type), the kinds due each
// day or that a household lives by (`daily`, `vital`: the water, the meal, the fire and the wood, milking, fodder). A duty of the type
// gives its holder the first place for those kinds only: none has a window (sim/windows windowEnd: plowing, sowing, reaping, hauling, mowing) or a
// season (the hay), so no hand comes late to windowed work for its duty, as under MATCH.keep (VB-1553). Kinds are fixed at load: worked
// out once, never saved.

// Whether task j is of a kind duty `type` covers.
const dutyCovers = (j: Job) => {
  const S = dutyTypes().get(KINDS[j.kind].type);
  return !!S && S.has(j.kind);
};
// SWITCH.duties: whether the head's default author gives duties at its review (dutiesToGive). Off until Kim's answer (VB-1771: Q5 of
// the four-scales plan did not show the rise in continuity it predicted, so whether the rule gives duties is Kim's); tools/q5.js and
// tests/duties.js turn it on. Off, no rule gives a duty and the allotment is as before; a duty given through assign is weighed.
const SWITCH = { duties: false };
// The holders among `members` (those allotted) of household plan's duties: type -> pawn id, or null with none.
function holders(plan: PlanBase, members: Pawn[]) {
  if (!plan.ahead || !plan.ahead.length) return null;
  let held: Map<string, number> | null = null;
  for (const s of plan.ahead)
    if (s.what.duty !== undefined && members.some((p: Pawn) => p.id === s.who[0]))
      (held || (held = new Map())).set(s.what.duty, s.who[0]);
  return held;
}
VB.counter(
  'dutyFirst',
  "A duty's holder put first for a task of its type in an allotment or a slot-in, ahead of a better fit (sim/day dutyFirst, VB-1771)",
);
// A duty gives its holder the first place for its type (design.md, The days ahead): in the pairs weighed, best first, the holder's pair
// for a task of the duty's kinds goes just before the task's best pair, so that the pass (man) gives it the task first and the others
// come to it as further hands; nothing else moves. One pass over the pairs.
function dutyFirst(st: State, plan: PlanBase, members: Pawn[], pairs: Pair[]) {
  const held = holders(plan, members);
  if (!held) return;
  const lead = new Map<Job, [Pair, Pair | null | undefined]>(); // job -> [its best pair, the holder's pair where it is not that]
  for (const pair of pairs) {
    const j = pair[2],
      h = held.get(KINDS[j.kind].type);
    if (h === undefined || !dutyCovers(j)) continue;
    const x = lead.get(j);
    if (!x) lead.set(j, [pair, pair[1] === h ? null : undefined]);
    else if (pair[1] === h && x[1] === undefined) x[1] = pair;
  }
  const before = new Map<Pair, Pair>();
  for (const [best, mine] of lead.values()) if (mine) before.set(best, mine);
  if (!before.size) return;
  VB.count.dutyFirst += before.size;
  const moved = new Set(before.values()),
    out: Pair[] = [];
  for (const pair of pairs) {
    if (moved.has(pair)) continue;
    const mine = before.get(pair);
    if (mine) out.push(mine);
    out.push(pair);
  }
  for (let i = 0; i < out.length; i++) pairs[i] = out[i];
}
VB.counter(
  'dutyRead',
  "Members' lists read at a household's review for the duties to give, and duties lapsed with their holder (sim/day, VB-1771)",
);
// The duties household hh's head would give at its review (its default author, the customs): each type of recurring work without a
// window that no member holds goes to the member the day standing put first for it, the one whose list gives a task of the type's kinds
// earliest (the lower id on a tie), given hands or at its head; none where the day gives no such task. [[type, pawn id]], in the order
// of the types; a pass over the members' lists.
function dutiesToGive(st: State, hh: Household, plan: HouseholdPlan) {
  const day = plan && plan.day;
  if (!day || !day.lists || hh.farmstead === null) return [];
  const best = new Map<string, [number, number]>(); // type -> [position, pawn id]
  for (const id of hh.members) {
    const list = day.lists[id],
      fit = day.fits && day.fits[id];
    if (!list || st.pawns[id].died !== null || (day.off && day.off.includes(id))) continue;
    VB.count.dutyRead++;
    for (let i = 0; i < list.length; i++) {
      if (fit && (fit[i] ?? 1) <= 0) break; // the rest, given no hands
      const j = st.jobs.get(list[i]);
      if (!j || !dutyCovers(j)) continue;
      const T = KINDS[j.kind].type,
        b = best.get(T);
      if (!b || i < b[0] || (i === b[0] && id < b[1])) best.set(T, [i, id]);
    }
  }
  const out: [string, number][] = [];
  for (const T of dutyTypes().keys()) {
    const b = best.get(T);
    if (b && !Steps.dutyOf(plan, T)) out.push([T, b[1]]);
  }
  return out;
}
// The duties lapsed in household plan `plan`: those whose holder is no longer a living member (left, died), or pawn id's (absent: ill,
// called away, dead; lostHolder).
function lapse(st: State, hh: Household, plan: PlanBase, id: number | null = null) {
  if (!plan.ahead || !plan.ahead.length) return;
  for (const s of plan.ahead.slice()) {
    if (s.what.duty === undefined) continue;
    const p = st.pawns[s.who[0]];
    if (s.who[0] === id || !p || p.died !== null || p.household !== hh.id) {
      VB.count.dutyRead++;
      Steps.dropDuty(plan, s);
    }
  }
}
// ---- recurring tasks (Kim, 3 Dec 2026: the chores are plan tasks themselves, recurring at a fixed interval, with an optional window) ----
// A household's recurring tasks as its default author sets them: each kind whose rhythm has `recur` (sim/kinds Rhythm: the water, the
// meal, the milking), {every (days), from, to (the hours of its window)}, while its rhythm's `while` holds (milking: animals in milk).
let RECURS: string[] | null = null;
const recurKinds = () => (RECURS ||= Object.keys(KINDS).filter((x) => KINDS[x].rhythm?.recur));
const recurs = (k: string) => !!(k && KINDS[k] && KINDS[k].rhythm?.recur);
function recurFor(st: State, hh: Household, c: Cal) {
  const out: Steps.Recur[] = [];
  for (const k of recurKinds()) {
    const R = KINDS[k].rhythm!;
    if (R.while && !R.while(st, hh, c)) continue;
    out.push({ recur: k, every: R.every || 1, window: { from: R.recur!.from, to: R.recur!.to } });
  }
  return out;
}
VB.counter('recurSet', "Households' recurring tasks set by their default author at a review (sim/day, Kim 3 Dec)");
// At the household's review its default author sets its recurring tasks (recurFor); a household planned by hand keeps its own, given a
// starting set once (Kim, 28 Nov: what the player places, a starting set of orders included, is its own).
function recurReviewed(st: State, hh: Household, plan: HouseholdPlan) {
  const own = Steps.byHand(st, hh.id);
  if (own && Steps.recurringOf(plan).length) return;
  VB.count.recurSet++;
  Steps.setRecurring(st, plan, recurFor(st, hh, cal(st.t)), own ? 'pawn' : 'custom');
}
// The head's review of the days ahead (sim/plans' planReviewed, about 0.7 a household-day): its duties lapsed go, and the default author
// gives those no member holds (dutiesToGive), while SWITCH.duties is on. What a controller gave through assign stands until its holder is
// absent.
VB.reviewStage({
  at: 210,
  owner: 'sim/day',
  note: 'the days ahead: duties lapsed go, recurring chores set',
  run: (st: State, d: { plan: HouseholdPlan }) => {
    const plan = d.plan;
    if (plan.holder.type !== 'household') return;
    const hh = st.households[plan.holder.id];
    if (!hh || hh.dissolved) return;
    lapse(st, hh, plan);
    recurReviewed(st, hh, plan);
    if (SWITCH.duties) for (const [type, id] of dutiesToGive(st, hh, plan)) Steps.giveDuty(st, plan, type, id);
  },
});
// The roles the household lacks today, whose ranks its holder takes (VB-1545): one pass over the members allotted.
const standIn = (hh: Household, members: Pawn[]) =>
  hh.holder !== null && members.some((p: Pawn) => p.id === hh.holder) ? absentMask(hh.holder, members) : 0;
// Each member weighed for task j (allot's for every task, the slot's for the one): its fit (score) where it may take it, into `pairs`.
function weigh(st: State, hh: Household, members: Pawn[], j: Job, c: Cal, memo: Memo, stand: number, pairs: Pair[]) {
  if (hoursLeft(st, j) <= 0) return; // only its load is on the road
  // a making of a graded good goes to the most skilled hand at its craft (VB-761) of those whose work it is: a hand of no fit for it (a
  // child, or a man where weaving is women's work) is not named, or the task would wait for one who never takes it
  const craft = makesGraded(j.kind) ? KINDS[j.kind].craft : undefined, // a making's craft (makesGraded: it has one)
    from = pairs.length;
  for (const p of members) {
    if (!eligible(st, j, p)) continue;
    const s = score(st, p, j, c, memo, p.id === hh.holder ? stand : 0);
    if (s !== null && s > 0) pairs.push([s, p.id, j]);
  }
  if (!craft || pairs.length - from < 2) return;
  const fit = pairs.splice(from),
    ids = fit.map((x) => x[1]),
    only = Workmanship.maker(st, ids, craft);
  pairs.push(...fit.filter((x) => x[1] === only));
}
// ---- the recurring tasks' hours held (Kim, 3 Dec: the day planned in one go, the chores at their hours) ----
// The stand-ins held for recurring tasks (heldJobs): not posted, never taken; weighed in the morning's day only.
const HELD = new WeakMap<Job, { from: number; to: number }>(); // a stand-in's window
// The recurring tasks of household plan `plan` due today whose window opens after now, that no task of the household stands for yet
// (the meal, posted at the cook's hour; milking, at the start of work) and whose work it did yesterday (doneLately): a stand-in for
// each, its key `held:<kind>:h<household>`, its hours the kind's for the day (milking's by the animals in milk then; Byre.dayHours), at
// the house, named to the step's members where it names them. The morning's allotment holds their hours, so that the work the day
// brings later fits the day it was planned with.
function heldJobs(st: State, hh: Household, plan: HouseholdPlan, c: Cal) {
  const out: Job[] = [];
  if (hh.farmstead === null) return out;
  const f = st.farmsteads[hh.farmstead],
    mine = st.jobsBy.get(`household:${hh.id}`);
  for (const s of Steps.recurringOf(plan)) {
    const k = s.what.recur,
      w = s.what.window;
    if (!w || !(w.from > c.hour) || !Steps.recurDue(s, c.day)) continue;
    let posted = false;
    if (mine) for (const j of mine) if (j.kind === k) posted = true;
    if (posted || !doneLately(hh, k, c.day)) continue;
    // the hours of the working day it takes: those its window leaves no room for after the end of work
    const all = k === 'milk' ? Byre.dayHours(st, hh, 'milk', cal(c.day * DAY + w.from)) : KINDS[k].hours || 0,
      h = Math.min(all, Math.max(0, all - Math.max(0, w.to - Math.max(w.from, WORK[1]))));
    if (!(h > 0)) continue;
    const j = {
      id: 0,
      key: `held:${k}:h${hh.id}`,
      kind: k,
      owner: { type: 'household', id: hh.id },
      site: f.house,
      done: 0,
      claims: [],
      posted: st.t,
      hours: h,
      farm: f,
      day: c.day,
      ...(s.who.length ? { named: [...s.who] } : {}),
    } as unknown as Job;
    HELD.set(j, w);
    out.push(j);
  }
  return out;
}
// Whether household hh did the work of recurring kind k yesterday or today (its day's mark: hh.cookDay, milkDay, waterDay): the head
// holds hours for work it has seen fall due, not for a meal there is nothing to cook for (a kind without a mark: always).
const LAST: Record<string, 'cookDay' | 'milkDay' | 'waterDay'> = {
  cook: 'cookDay',
  milk: 'milkDay',
  water: 'waterDay',
};
const doneLately = (hh: Household, k: string, d: number) => !LAST[k] || hh[LAST[k]] >= d - 1;
// ---- the head's order of needs in the day (pawn controller step 4b; Kim, 3 Dec: the head fills the lowest unmet tier, the shortest
// need first): each pair's fit times the weight of the need its task serves (sim/needs, given at load: a later module), 1 for a task
// that serves no need short by the head's reckoning ----
type NeedWeight = (st: State, hh: Household) => ((j: Job) => number) | null;
let needWeight: NeedWeight | null = null;
const onNeedWeight = (fn: NeedWeight) => (needWeight = fn);
function byNeeds(st: State, hh: Household, pairs: Pair[]) {
  const w = needWeight && needWeight(st, hh);
  if (w) for (const p of pairs) p[0] *= w(p[2]);
}
// The best pair of each stand-in first: a recurring task's hours are held before anything is given by fit.
function heldFirst(pairs: Pair[]) {
  const first: Pair[] = [],
    seen = new Set<Job>();
  for (const pair of pairs)
    if (HELD.has(pair[2]) && !seen.has(pair[2])) {
      seen.add(pair[2]);
      first.push(pair);
    }
  if (!first.length) return;
  const rest = pairs.filter((p) => !first.includes(p));
  pairs.length = 0;
  pairs.push(...first, ...rest);
}
// The day's held entries (plan.day.held): {key: [kind, from, to]} of the stand-ins a member's list holds, or null with none.
function heldOf(held: Job[], lists: HouseholdDay['lists']) {
  let out: NonNullable<HouseholdDay['held']> | null = null;
  for (const j of held) {
    if (!Object.values(lists).some((l) => l.includes(j.key))) continue;
    const w = HELD.get(j) || { from: WORK[0], to: WORK[1] };
    (out || (out = {}))[j.key] = [j.kind, w.from, w.to];
  }
  return out;
}
// A task of kind k slotted in (slotIn): the hours held for its recurring task (heldJobs) leave its stand-in's list, back to that
// member, who is weighed for it first; the member, or null where none was held.
function unhold(day: HouseholdDay, k: string) {
  let holder: number | null = null;
  if (day.held)
    for (const key of Object.keys(day.held)) {
      if (day.held[key][0] !== k) continue;
      for (const id of Object.keys(day.lists)) {
        const i = day.lists[id].indexOf(key);
        if (i < 0) continue;
        const h = leave(day, id, i);
        if (day.free && id in day.free) day.free[id] += h;
        holder = Number(id);
      }
      delete day.held[key];
    }
  return holder;
}
// A list's entries, their fits and their hours (plan.day.fits, plan.day.hours): the fit is null at its head (a fetch, a task with a
// deadline today), the fit a task was given hands at in the first pass (> 0, best first), less than 0 for the rest (minus the fit, best
// first); the hours, those of the member's day the entry was given (0 for the rest). A task given hands goes after the first pass's
// entries as good, a further one after the rest as good: in the allotment, the end of each; in the slot, its place.
function given(ctx: Lists, id: number, key: string, s: number, h: number) {
  const fit = ctx.fits[id];
  let i = fit.length;
  while (i > 0 && fitAt(fit, i - 1) < 0) i--;
  while (i > 0 && fitAt(fit, i - 1) < s) i--;
  enter(ctx, id, i, key, s, h);
}
function further(ctx: Lists, id: number | string, key: string, s: number) {
  const fit = ctx.fits[id];
  let i = fit.length;
  while (i > 0 && fitAt(fit, i - 1) < 0 && -fitAt(fit, i - 1) < s) i--;
  enter(ctx, id, i, key, -s, 0);
}
// A fit as a number: a list's head (null) stands above every fit.
const fitAt = (fit: (number | null)[], i: number) => fit[i] ?? Infinity;
function enter(ctx: Lists, id: string | number, i: number, key: string, fit: null | number, h: number) {
  ctx.lists[id].splice(i, 0, key);
  ctx.fits[id].splice(i, 0, fit);
  ctx.hours[id].splice(i, 0, h);
}
function leave(ctx: Lists, id: number | string, i: number) {
  ctx.lists[id].splice(i, 1);
  ctx.fits[id].splice(i, 1);
  return ctx.hours[id].splice(i, 1)[0];
}
// The pass over the pairs weighed, best first (allot's over the day's tasks, the slot's over its one): a pair whose task has gained
// hands since it was weighed falls by `join` for each (VB-102: the hands spread over the tasks that can be worked at once) and waits its
// turn again; a task is given hands until they cover its work left as the head estimates it, each member up to its hours left (`cap`);
// the pairs left over go on each member's list after.
function man(st: State, H: Head, pairs: Pair[], ctx: Ctx) {
  const { est, cap, manned } = ctx,
    spare: Pair[] = [];
  for (let i = 0; i < pairs.length; i++) {
    const pair = pairs[i],
      [s, id, j, k = 0] = pair,
      m = manned.get(j) || [0, 0];
    let left = est.get(j);
    if (left === undefined) est.set(j, (left = Estimate.workFor(st, H, j)));
    // a village's task is no levied member's to be given the levy's hours: its own to give (Kim, 14 Dec 2026), past the levy
    if (j.owner.type === 'village' && ctx.levied.has(id)) {
      spare.push(pair);
      continue;
    }
    const isHeld = HELD.has(j),
      // the walk to it from where the member's last task given leaves it (Kim, 3 Dec: the day is never over-scheduled)
      w = M_sim_routes.crow(st, ctx.at.get(id), j.site),
      // the walks home laden after the work, and out again between its loads (the water's trip, loads carried home), are hours of its
      // hand's day too (VB-1582; Kim, 14 Dec: the plan counts every step), and it ends at home
      L = Estimate.homeLeg(st, j);
    if (m[1] >= KINDS[j.kind].hands || capOf(ctx, id) - w - (L ? L.back : 0) <= 1e-9 || m[0] >= left) {
      if (!isHeld) spare.push(pair); // a recurring task's hours are held by one hand, or none
      continue;
    }
    if (m[1] > k) {
      const again: Pair = [s * joined(j, m[1] - k), id, j, m[1]];
      pairs.splice(slot(pairs, i + 1, again[0]), 0, again);
      continue;
    }
    const r = Estimate.rateFor(st, H, id, j, m[1] === 0),
      [h, walks] = r > 0 && L ? loadsIn(L, capOf(ctx, id) - w, (left - m[0]) / r) : [0, 0];
    const had = capOf(ctx, id);
    cap.set(id, Math.max(0, had - h - w - walks));
    if (!isHeld && j.site !== null && j.site !== undefined && j.site >= 0) ctx.at.set(id, L?.home ?? j.site);
    manned.set(j, [m[0] + h * r, m[1] + 1]);
    place(st, ctx, id, j, s, had - capOf(ctx, id), isHeld);
  }
  for (const [s, id, j] of spare) further(ctx, id, j.key, s);
}
// Task j given member id for h hours, at fit s, placed on its list (man's last step): water first (VB-1582): the fetch heads the list of
// the member best fit for it. A task with a deadline today that waits unmanned goes first in its hand's list too, after a fetch, whatever
// its fit, and calls it (call); a recurring task's hours held at the list's head, before what is given by fit: it calls no one, and its
// window places it. Else by its fit.
function place(st: State, ctx: Ctx, id: number, j: Job, s: number, h: number, isHeld: boolean) {
  const { heads, due, given: first } = ctx,
    head = heads.get(id) || 0;
  if (isHeld) {
    heads.set(id, head + 1);
    enter(ctx, id, head, j.key, null, h);
    return;
  }
  if ((KINDS[j.kind].rhythm?.first || pressing(st, j)) && !j.claims.length) {
    heads.set(id, head + 1);
    enter(ctx, id, head, j.key, null, h);
  } else if (dueToday(st, j) && !j.claims.length && !due.has(id)) {
    due.set(id, j);
    enter(ctx, id, head, j.key, null, h);
  } else given(ctx, id, j.key, s, h);
  if (!first.has(id)) first.set(id, [s, j]);
}
// The work hours and the walks beside them a member gives task j in `free` hours of its day, its walk out already counted, when its
// work left is `work` hours of this hand (Kim, 14 Dec: never over-scheduled; the plan counts every step): a load at a time, each its
// share of the work and its walk home laden, and out again for the next (sim/estimate homeLeg L); [work hours, walk hours]. A task of
// one load, or none carried, gives what fits before its walk home.
function loadsIn(L: ReturnType<typeof Estimate.homeLeg>, free: number, work: number): [number, number] {
  if (L.n <= 1) return [Math.max(0, Math.min(free - L.back, work)), L.back];
  const per = work / L.n,
    cycle = per + L.back + L.out,
    k = Math.min(L.n, Math.max(1, Math.floor((free + L.out + 1e-9) / cycle))),
    h = Math.max(0, Math.min(k * per, free - k * L.back - (k - 1) * L.out));
  return [h, k * L.back + (k - 1) * L.out];
}
// A daily task whose own vital rule holds now (sim/kinds carriedOn, a rule and not `true`): the fire of a cold house, or of one whose
// pile will not feed tonight's fire. It comes first in the day and heads its hand's list, as the water does, whatever its fit.
const pressing = (st: State, j: Job) => {
  const K = KINDS[j.kind];
  return K.rhythm?.every === 1 && typeof K.rhythm?.vital === 'function' && carriedOn(st, j);
};
// A task with a deadline today, whose hand is called: a kind due before the day is out (`late`, the cook), or a sowing or a slaughter
// whose window closes today (sim/windows windowEnd; VB-2121; the slaughter's with the hay: Kim, 25 Dec 2026), which waits for no morning.
const dueToday = (st: State, j: Job) => {
  if (KINDS[j.kind].rhythm?.late) return true;
  const c = cal(st.t);
  return (j.kind === 'sow' || j.kind === 'slaughter') && windowEnd(st, j, c) === doyOf(c);
};
// The head calls member p (design.md section 7, The head calls): to `dj`, the task with a deadline today it is the hand for, from work,
// from the road or from idling; else from its work to `top`, the first of its list, when that is much more urgent (switchRatio,
// switchMargin; VB-107).
// A call is not urgent (VB-1926; design.md, A load in hand): one with a load in hand brings it in first and comes after (the verb work,
// args.call). No rule of the head's marks a call urgent; the head that is played does, by its verb (call, args.urgent).
function call(
  st: State,
  hh: Household,
  p: Pawn,
  dj: Job | null | undefined,
  top: [number, Job] | null | undefined,
  c: Cal,
  memo: Memo,
  stand: number,
) {
  const a = st.agents[p.id],
    busy = !!a.job;
  if (a.taking > st.tick) return; // keeping hours of its levy for itself (breach)
  if (dj && a.job !== dj && isOpen(st, dj) && c.hour <= WORK[1]) {
    // the deadline calls: from work, from the road to it, or from idling (waiting, or out for company; not at an occasion)
    if (busy ? !callOf(a) : !a.job && unbound(a) && a.occasion === null) issue(st, calling(st, a.id, dj.key, false));
    return;
  }
  if (top && !a.job) return callNamed(st, p, top[1], c);
  if (!top || !busy || !atWork(a) || a.job === top[1] || !isOpen(st, top[1])) return;
  if (
    hoursLeft(st, a.job) > rateOf(st, p) &&
    top[0] >
      MATCH.switchRatio * (score(st, p, a.job, c, memo, p.id === hh.holder ? stand : 0) ?? 0) + MATCH.switchMargin
  )
    issue(st, workCommand(a.id, top[1].key, 'planner'));
}
// The first task of member p's list (call's `top`) calls p from idling (a pastime's wait, or out for company), as a deadline does: the
// head's word to that member. No member looks for work outside the plan (Kim, 11 Dec), so the plan's day comes to the idle. A member at
// work goes on to it as its list says.
function callNamed(st: State, p: Pawn, j: Job, c: Cal) {
  const a = st.agents[p.id];
  if (a.taking > st.tick || a.job || !unbound(a) || a.occasion !== null || c.hour > WORK[1] || !isOpen(st, j)) return;
  issue(st, calling(st, a.id, j.key, false));
}
// The head's call of member id to task `key`: the work command, marked a call (urgent or not) for the load in hand (sim/agents work).
// Not urgent, the member aims to be at it within MATCH.day.within hours (args.by).
const calling = (st: State, id: number, key: string, urgent: boolean): CommandOf<'work'> => ({
  ...workCommand(id, key, 'planner'),
  args: { call: true, urgent: !!urgent, by: st.t + MATCH.day.within },
});
// ---- the slot (VB-1558; design.md section 7, The day's work: "a task the due-queue opens in the day is weighed alone") ----
// The members of household hh a slot-in weighs: the living allotted today and not called off (call); null where the day does not know
// one (its lists not kept whole, or one allotted now it left out then).
function slotMembers(st: State, hh: Household, day: HouseholdDay): Pawn[] | null {
  const members = [];
  for (const id of hh.members) {
    const p = st.pawns[id];
    if (p.died !== null) continue;
    const list = day.lists[id],
      fit = day.fits[id],
      hrs = day.hours[id];
    if (!list || !fit || !hrs || fit.length !== list.length || hrs.length !== list.length) return null;
    // one the head called off (call) is given nothing until the day is next allotted
    if (allotted(st, p) && !(day.off && day.off.includes(id))) {
      if (!(id in day.free)) return null;
      members.push(p);
    }
  }
  return members;
}
// What the lists already hold at their heads, into ctx: the fetches before, a task with a deadline today the member is the hand for.
function listHeads(st: State, day: HouseholdDay, members: Pawn[], ctx: Ctx) {
  for (const p of members) {
    const list = day.lists[p.id],
      fit = day.fits[p.id];
    let n = 0;
    for (let i = 0; i < list.length && fit[i] === null; i++) {
      const t = st.jobs.get(list[i]);
      if (t && dueToday(st, t) && !t.claims.length) ctx.due.set(p.id, t);
      else if (!ctx.due.has(p.id)) n++;
    }
    ctx.heads.set(p.id, n);
  }
}
// The hours member id was given in `day` for its tasks given hands at a fit below s (0 for one not weighed for the task): what it would
// give up for a task it fits s for, as the allotment would have.
function lesser(day: HouseholdDay, id: number, s: number | undefined) {
  let h = 0;
  if (s === undefined) return h;
  for (let i = 0; i < day.fits[id].length; i++) {
    const f = day.fits[id][i];
    if (f !== null && f > 0 && f < s) h += day.hours[id][i];
  }
  return h;
}
// A slot-in's pass over the day's lists as they stand: each member's hours as `cap` gives them, its walks from where it stands now.
function slotCtx(st: State, day: HouseholdDay, members: Pawn[], cap: (id: number) => number): Ctx {
  return {
    lists: day.lists,
    fits: day.fits,
    hours: day.hours,
    est: new Map(),
    cap: new Map(members.map((p) => [p.id, cap(p.id)])),
    manned: new Map(),
    given: new Map(),
    due: new Map(),
    heads: new Map(),
    at: new Map(members.map((p) => [p.id, lastSite(st, day.lists[p.id]) ?? tileHere(st, st.agents[p.id])])),
    levied: new Set(
      members.filter((p) => p.household !== null && Levies.levied(st, st.households[p.household], p)).map((p) => p.id),
    ),
  };
}
// Where a member's list leaves it: the site of the last task in it with one (as man sets ctx.at), or null.
function lastSite(st: State, list: string[] | undefined) {
  for (let i = (list?.length ?? 0) - 1; i >= 0; i--) {
    const t = st.jobs.get(list![i]);
    if (t && !HELD.has(t) && t.site !== null && t.site !== undefined && t.site >= 0) return t.site;
  }
  return null;
}
// Task j, newly due for household hh, put into the day's lists as they stand: each member allotted is weighed for it alone, and the pass
// of the allotment (man) gives it hands by its fit among the tasks already there and within the members' hours left (plan.day.free); a
// task with a deadline today goes first in its hand's list and calls it; the hand it is now the first task of is called from lesser
// work, as by the allotment. Work arriving in the day fills the free hours, and displaces work already given only at a fit it outranks:
// any, when it is due today; a lesser one, when named to members by the head's plan or when its holder was lost to the day (`force`,
// lostHolder); else one MATCH.switchRatio times below its own (the switch test of the head's calls). One that finds no room goes on
// among the rest of the lists (further), taken by a member whose list is done, else by the morning's day: true, nothing
// allotted anew. False where the day cannot take it as it stands (no day yet, or made before the fits were kept, or a member it does
// not know or left out then and allotted now: nothing changed), or where a task that must displace found no hand: its caller has the day
// allotted anew, which weighs every member's hours afresh.
// The hours a member is given are taken from its lesser tasks at the bar they were reckoned at (its weighed fit, not the fit joined hands
// lowered in man): else hours counted free under a task are never taken from it, and the member is given them twice.
function slotIn(st: State, hh: Household, j: Job, c: Cal, force = false) {
  const plan = planOf(st, 'household', hh.id),
    day = plan && plan.day;
  if (!day || !day.fits || !day.hours || !day.free || hh.farmstead === null) return false;
  const members = slotMembers(st, hh, day);
  if (!members) return false;
  // the task's key out of the lists, its hours back to the member, where a task of that key stood before (an earlier one gone)
  for (const id of Object.keys(day.lists)) {
    const i = day.lists[id].indexOf(j.key),
      h = i >= 0 ? leave(day, id, i) : 0;
    if (h > 0 && id in day.free) day.free[id] += h;
  }
  const holder = unhold(day, j.kind);
  const memo: Memo = new Map(),
    stand = standIn(hh, members),
    pairs: Pair[] = [];
  VB.count.dayPair += members.length;
  weigh(st, hh, members, j, c, memo, stand, pairs);
  pairs.sort((x, y) => y[0] - x[0] || x[1] - y[1]);
  dutyFirst(st, plan, members, pairs);
  const hi = holder === null ? -1 : pairs.findIndex((x) => x[1] === holder);
  if (hi > 0) pairs.unshift(...pairs.splice(hi, 1));
  // a member's hours for the task: those left, and those of its tasks given hands at a fit it outranks (displaced, the least first,
  // below): any, due today; a lesser fit, for a lost holder's (`force`) or by the head's word (named, or a plan by hand); else only a
  // fit MATCH.switchRatio times below (Kim, 4 Dec: the morning's plan stands; what arrives fills free hours or is much more urgent)
  const due = dueToday(st, j),
    must = due || force || j.named !== undefined || Steps.byHand(st, hh.id),
    fitOf = new Map(pairs.map(([s, id]) => [id, s])),
    bar = (f: number | undefined) => (due ? Infinity : (f ?? 0) / (must ? 1 : MATCH.switchRatio));
  const ctx = slotCtx(st, day, members, (id) => day.free[id] + lesser(day, id, bar(fitOf.get(id))));
  listHeads(st, day, members, ctx);
  man(st, Estimate.headOf(st, hh), pairs, ctx);
  if (!ctx.manned.has(j) && pairs.length) return !must; // no room for it: it waits among the rest, for the morning
  for (const p of members) {
    const at0 = day.lists[p.id].indexOf(j.key);
    if (at0 >= 0) {
      // the hours given, from those left first, then from its tasks given hands at a lesser fit, the least first; one left no hours
      // goes on among the rest
      let over = day.hours[p.id][at0] - day.free[p.id];
      day.free[p.id] = Math.max(0, -over);
      const s0 = bar(fitOf.get(p.id) ?? day.fits[p.id][at0] ?? Infinity);
      for (let i = day.fits[p.id].length - 1; i >= 0 && over > 1e-9; i--) {
        const fi = day.fits[p.id][i];
        if (fi === null || fi <= 0 || fi >= s0 || i === at0) continue;
        const take = Math.min(day.hours[p.id][i], over);
        day.hours[p.id][i] -= take;
        over -= take;
        if (day.hours[p.id][i] <= 1e-9) {
          const key = day.lists[p.id][i];
          leave(day, p.id, i);
          further(day, p.id, key, fi);
        }
      }
    }
    const dj = ctx.due.get(p.id),
      fit: (number | null)[] = day.fits[p.id],
      at = fit.findIndex((x: number | null) => x !== null && x > 0);
    // the member called is one the task changed for: its hand when due today, or the one it now comes first for
    if (dj === j) call(st, hh, p, j, null, c, memo, stand);
    else if (at >= 0 && day.lists[p.id][at] === j.key) call(st, hh, p, null, [fit[at] ?? 0, j], c, memo, stand); // at a fit > 0
  }
  return true;
}
// The households whose days hold the tasks of `owner` ({type, id}), into `ids`: a household's own, and for a village's tasks each of its
// households'.
function daysOf(st: State, owner: { type: string; id: number } | null | undefined, ids: Set<number> = new Set()) {
  if (!owner) return ids;
  if (owner.type === 'household') ids.add(owner.id);
  else if (owner.type === 'village' && st.villages[owner.id])
    for (const fid of st.villages[owner.id].farmsteads) {
      const hid = st.farmsteads[fid].household;
      if (hid !== null) ids.add(hid);
    }
  return ids;
}
// ---- the lists edited in place (VB-1758; design.md, Plans at four scales, Replanning: a task that arrives is slotted into the lists as
// they stand, a lost holder's tasks go to the pool and are slotted to others; the whole day only at the morning, at 14:00 and when a
// slot-in finds nobody) ----
// Tasks `arrived` (posted at a review or by a member looking for work; sim/jobs), each slotted into the days of its holder's households
// as they stand, in the order they came; a household whose day cannot take one (slotIn) has its day allotted anew, which weighs the rest
// with it, as have the days of the holders `changed` (their keys: every household's at the morning and at 14:00, or one the due-queue's
// slot found no hand for). A task gone again before its turn is passed over.
// Then each household of `reviewed` (its review's, sim/jobs) has the tasks its review made more urgent slotted again (reweigh).
function slotArrived(st: State, arrived: Job[], changed: Iterable<string>, c: Cal, reviewed: number[] = []) {
  const whole: Set<number> = new Set();
  for (const key of changed) {
    const [type, n] = key.split(':');
    daysOf(st, { type, id: Number(n) }, whole);
  }
  for (const j of arrived) {
    if (st.jobs.get(j.key) !== j) continue;
    for (const id of daysOf(st, j.owner)) {
      const hh = st.households[id];
      if (whole.has(id) || !hh || hh.dissolved) continue;
      if (!slotIn(st, hh, j, c)) whole.add(id);
    }
  }
  if (reviewed.length) {
    const came = new Set(arrived);
    for (const id of reviewed) {
      const hh = st.households[id];
      if (whole.has(id) || !hh || hh.dissolved) continue;
      if (!reweigh(st, hh, c, came)) whole.add(id);
    }
  }
  allotDays(st, whole, c);
}
VB.counter(
  'dayRose',
  "Tasks a household's review made more urgent, slotted again into the day's lists as they stand (sim/day reweigh, VB-1854)",
);
// ---- the head's review re-weighs in place (VB-1854; design.md section 7, Plans at four scales, Replanning: the head's review rung) ----
// Household hh reviewed: each of its own tasks in the day's lists that its stores or windows have made more urgent since it was given
// its place (a store fallen below its target, a window closing) is slotted again (slotIn), as one arriving would be: its best fit now
// against the best it was given at (a task in no list, at 0), risen by more than the switch test's margin
// (MATCH.switchMargin; VB-107). A task at the head of a list (a fetch, a task due today) keeps its place; those `came` (slotted by this
// review) are passed over. False where a slot found nobody: its caller has the day allotted whole.
function reweigh(st: State, hh: Household, c: Cal, came: Set<Job>) {
  const plan = planOf(st, 'household', hh.id),
    day = plan && plan.day,
    mine = st.jobsBy.get(`household:${hh.id}`);
  if (!day || !day.fits || !mine || !mine.size || hh.farmstead === null) return true;
  const members = [];
  for (const id of hh.members) {
    const p = st.pawns[id];
    if (p.died === null && allotted(st, p) && !(day.off && day.off.includes(id))) members.push(p);
  }
  if (!members.length) return true;
  // the best fit each task was given at, over the lists, and the member given it (the rest's are kept negative; a list's head, null,
  // keeps its place)
  const was = new Map();
  for (const p of members) {
    const list = day.lists[p.id],
      fit = day.fits[p.id];
    if (!list || !fit) continue;
    for (let i = 0; i < list.length; i++) {
      const fi = fit[i],
        f = fi === null ? Infinity : Math.abs(fi),
        w = was.get(list[i]);
      if (!w || f > w[0]) was.set(list[i], [f, p]);
    }
  }
  // a task's rise is read on the member it was best fit for, whose priority for it is the highest, so whose fit an urgency raises most:
  // one pair a task; a task in no list, on every member
  const memo = new Map(),
    stand = standIn(hh, members),
    rose = [];
  for (const j of mine) {
    const w = was.get(j.key),
      f0 = w ? w[0] : 0;
    if (f0 === Infinity || came.has(j) || hoursLeft(st, j) <= 0) continue;
    let best = 0;
    for (const p of w ? [w[1]] : members) {
      VB.count.dayPair++;
      if (!eligible(st, j, p)) continue;
      const s = score(st, p, j, c, memo, p.id === hh.holder ? stand : 0);
      if (s !== null && s > best) best = s;
    }
    if (best - f0 > MATCH.switchMargin) rose.push(j);
  }
  VB.count.dayRose += rose.length;
  for (const j of rose) if (st.jobs.get(j.key) === j && !slotIn(st, hh, j, c)) return false;
  return true;
}
// Task j taken down (sim/jobs): its entries leave the lists of its holder's days, the hours given to it back to their members.
function slotOut(st: State, j: Job) {
  for (const id of daysOf(st, j.owner)) {
    const plan = planOf(st, 'household', id),
      day = plan && plan.day;
    if (!day) continue;
    for (const m of Object.keys(day.lists)) {
      const i = day.lists[m].indexOf(j.key);
      if (i < 0) continue;
      if (!day.fits || !day.hours) {
        day.lists[m].splice(i, 1);
        continue;
      }
      const h = leave(day, m, i);
      if (h > 0 && day.free && m in day.free) day.free[m] += h;
    }
  }
}
VB.counter(
  'dayLost',
  "Tasks of a member lost to its household's day (dead, ill, lent, on leave, away) slotted to the others (sim/day lostHolder, VB-1758)",
);
// Pawn id is lost to its household's day (it died, fell ill, was lent, took its leave or went away): the tasks it was given hands for go
// back to the pool at once, each slotted to the others as the lists stand (slotIn); its list is emptied and its hours taken out of the
// day, so that one back in the day has it allotted anew (takeDay). Out of working hours its list is only emptied: the morning weighs all.
function lostHolder(st: State, id: number, c = cal(st.t)) {
  const p = st.pawns[id],
    hh = !p || p.household == null ? null : st.households[p.household],
    plan = hh && !hh.dissolved && hh.farmstead !== null ? planOf(st, 'household', hh.id) : null,
    day = plan && plan.day,
    list = day && day.lists[id];
  if (hh && plan) lapse(st, hh, plan, id); // its duties lapse with its absence, given again at the next review (VB-1771)
  if (!hh || !day || !list || !list.length) return;
  const keys: string[] = [];
  for (let i = 0; i < list.length; i++) {
    const f = day.fits ? day.fits[id][i] : null;
    if (f === null || f > 0) keys.push(list[i]);
  }
  day.lists[id] = [];
  if (day.fits) day.fits[id] = [];
  if (day.hours) day.hours[id] = [];
  if (day.free) delete day.free[id];
  if (c.hour < WORK[0] - 1 || c.hour >= WORK[1]) return;
  VB.count.dayLost += keys.length;
  for (const key of keys) {
    const j = st.jobs.get(key);
    if (j && !slotIn(st, hh, j, c, true)) return allot(st, hh, c);
  }
}
on('died', 'sim/day', (st: State, d) => lostHolder(st, d.pawn));
on('leftDay', 'sim/day', (st: State, d) => lostHolder(st, d.pawn));
// An illness keeps its pawn from work (sim/fit allotted): it lets its task go and goes home, where it keeps to bed (abed), and its
// tasks go to the pool.
on('fellIll', 'sim/day', (st: State, d) => {
  const a = st.agents[d.pawn]; // none for a pawn made bare in a test
  if (a && a.job) issue(st, { actor: d.pawn, verb: 'goHome', args: { urgent: true }, source: 'planner' }); // cannot walk on: load put down (VB-1893)
  lostHolder(st, d.pawn);
});
// The idle pawns in bed (VB-1758; design.md section 7, Plans at four scales: an ill pawn cannot walk on): one ill is given no task, no look
// at the household's opportunities and no pastime; out of doors it goes home, inside it rests the hour. The others, to be given work.
function abed(st: State, idle: Agent[]) {
  const up: Agent[] = [];
  for (const a of idle) {
    if (st.pawns[a.id].ill === undefined) up.push(a);
    else if (a.inside || st.pawns[a.id].household === null)
      issue(st, { actor: a.id, verb: 'idle', args: { until: st.t + 1 }, source: 'planner' });
    else issue(st, { actor: a.id, verb: 'goHome', source: 'planner' });
  }
  return up;
}
// The days of households `ids` allotted whole, in the order of their ids.
function allotDays(st: State, ids: Iterable<number>, c: Cal) {
  const morning = st.tick % (DAY * TICKS) < MORNING.from + MORNING.last; // the asks still to come (morningAsks)
  for (const id of [...ids].sort((x, y) => x - y)) {
    const hh = st.households[id];
    if (hh && !hh.dissolved) allot(st, hh, c, morning);
  }
}
// As work starts (sim/clock step, 6:00, after the player's own queue): each household's day planned in the night begins, its head calling
// every member to the first task it was given hours at, as an allotment in the day does (call). So the hand the plan names takes it, not
// the first to look.
function startDay(st: State, c: Cal) {
  for (const hid of st.liveHouseholds ?? []) {
    const day = planOf(st, 'household', hid)?.day;
    if (!day || day.made < c.day * DAY) continue;
    for (const id of Object.keys(day.lists).map(Number)) {
      const i = (day.hours[id] ?? []).findIndex((h) => h > 0),
        j = i < 0 ? undefined : st.jobs.get(day.lists[id][i]);
      if (j && st.pawns[id].alive) callNamed(st, st.pawns[id], j, c);
    }
  }
}
// @state st.plans.short: [[household id, hours]]: the households the morning's allotment has found short of hands so far, and the hours
//   of help each lacks; emptied as they ask, on the last step of the morning's planning (morningAsks). Empty at any other time.
// Once every day of the morning is allotted, so that the heads asked answer by their own (VB-470): the households short of hands ask
// for them, by their ids, then hands are hired for projects, paid in grain (Kim, 13 Dec 2026: grain buys hours).
function morningAsks(st: State, c: Cal) {
  const ask = st.plans.short.sort((x, y) => x[0] - y[0]);
  st.plans.short = [];
  for (const [id, short] of ask) if (!st.households[id].dissolved) Hands.askFor(st, st.households[id], short, c);
  for (const id of [...(st.liveHouseholds || [])].sort((x, y) => x - y))
    if (!st.households[id].dissolved) Builders.hire(st, st.households[id]);
}
VB.counter(
  'eveningAsk',
  "Households' tasks read for one that may be begun after work, from its end to the evening (sim/day eveningCall, VB-1547)",
);
// The evening (VB-1547; design.md, The head calls): from the end of work to MATCH.day.evening, each hour, a household's task of a kind
// that may be begun after work (`evening`, sim/kinds: the water) that stands open and unmanned calls one hand: the member free of a task
// whom the head's day put it earliest for (the lower id on a tie; one whose list was made before the task was posted, after those), at
// home or on its way there, not away, commanded, on a day owed, lent, at an occasion or on the road. A pass over each live household's
// tasks, two hours a day.
function eveningCall(st: State, c: Cal) {
  for (const id of st.liveHouseholds || []) {
    const plan = planOf(st, 'household', id),
      day = plan && plan.day,
      lists = day && day.lists;
    if (!day || !lists) continue;
    for (const j of st.jobsBy.get(`household:${id}`) || none) {
      VB.count.eveningAsk++;
      const ev = KINDS[j.kind].rhythm?.evening;
      if (!ev || (ev !== true && !ev(st, j)) || j.claims.length || !isOpen(st, j)) continue;
      let best = null,
        at = Infinity;
      for (const pid of st.households[id].members) {
        const p = st.pawns[pid],
          a = st.agents[pid],
          n = lists[pid] ? lists[pid].indexOf(j.key) : -1,
          i = n < 0 ? Number.MAX_SAFE_INTEGER : n;
        if (i >= at || p.died !== null || a.job || a.occasion !== null || travelling(a)) continue;
        if (day.off && day.off.includes(pid)) continue; // called off (call)
        if (allotted(st, p) && eligible(st, j, p)) [best, at] = [a, i];
      }
      if (best) issue(st, workCommand(best.id, j.key, 'planner'));
    }
  }
}
// Whether pawn a can take job j of its list now: there is room, it still may, and a task held at the side is in reach.
const canTake = (st: State, a: Agent, j: Job) => !matchBar(st, a, j);
VB.counter('dayNoRoute', 'Tasks refused for want of a route by land to the site (sim/day; VB-329)');
// Whether pawn a has a way by land to job j's site (the route cache is asked). A task refused is left out of the household's lists until
// its day is next allotted (plan.day.noway, the keys; the day is replaced then): no polling (rule 4).
function reaches(st: State, a: Agent, j: Job, day: HouseholdDay | null) {
  if (day && day.noway && day.noway.includes(j.key)) return false;
  const from = tileAt(st, a.x, a.y);
  if (from < 0 || from === j.site || M_sim_routes.hasRoute(st, from, j.site)) return true;
  VB.count.dayNoRoute++;
  if (day) (day.noway || (day.noway = [])).push(j.key);
  return false;
}
VB.counter('dayTake', 'Tasks of its list an idle pawn passes or takes (sim/day, takeDay; VB-466)');
// Each idle pawn takes the first task of its list that it can (a task held at the side leaves it free for the next one, next step). A
// household with no day yet, or a member its day does not know (it moved in, or was born, since) or left out, has its day allotted first. The
// pawns that got work.
function takeDay(st: State, idle: Agent[], c: Cal) {
  const got = new Set<Agent>();
  for (const a of idle) {
    const cmd = dayCmd(st, a, c);
    if (cmd === CALLED || (cmd && issue(st, cmd) === true)) got.add(a);
  }
  return got;
}
const CALLED = 'called'; // dayCmd's answer for a pawn the allotment has called to work
// A member on its own plan is fed the same decision by its controller (sim/controller feed)
onDayCmd((st: State, id: number) => (st.agents[id] ? dayCmd(st, st.agents[id], cal(st.t)) : null), dayDue);
// Whether an entry of member id's list of its household's day is due now, as the member at another task reads it: a task posted, open,
// one the member may take, and not the one in hand. Read only; out of working hours none is.
function dayDue(st: State, id: number) {
  const p = st.pawns[id],
    a = st.agents[id],
    h = cal(st.t).hour;
  if (!a || p.household === null || h < WORK[0] || h >= WORK[1]) return false;
  const plan = planOf(st, 'household', p.household),
    list = plan && plan.day && plan.day.lists[id];
  const day = plan && plan.day;
  if (!day || !list || (day.off && day.off.includes(id)) || a.taking > st.tick) return false;
  // as dayCmd takes them: a levied member's entries within its levy only (past it, its hours are its own)
  const hh = st.households[p.household],
    c = cal(st.t),
    levied = list.length > 0 && atLeast(st, p, 'child') && Levies.levied(st, hh, p);
  if (levied && !(Levies.capacity(st, hh, p, c) > 1e-9)) return false;
  const fits = day.fits && day.fits[id],
    own = Steps.pawnPlan(st, id), // a task of its own plan is the member's own, though its job is on its list
    mine = (j: Job) =>
      !!own &&
      (own.routine.includes(j.kind) ||
        own.tasks.some((t) => t.key === j.key || (t.site === j.site && t.kind === j.kind)));
  for (let i = 0; i < list.length; i++) {
    const j = st.jobs.get(list[i]);
    if (!j || j === a.job || (levied && fits && (fits[i] ?? 0) < 0) || (day.noway && day.noway.includes(j.key)))
      continue;
    if (!mine(j) && isOpen(st, j) && canTake(st, a, j)) return true;
  }
  return false;
}
const ok = (st: State, cmd: Command) => VERBS[cmd.verb].check(st, cmd) === null;
// Member a's task at index i of its day's list, worked, or its levied hours taken instead at the start of a levied leg (sim/levies
// takes: J < -GIVE.hold); null when neither can be done now
function takeAt(
  st: State,
  a: Agent,
  hh: Household,
  p: Pawn,
  c: Cal,
  day0: HouseholdDay,
  i: number,
  j: Job,
): Command | null {
  if (!unplanned(st, a.id) && takeWhy(st, a.id) === null && Levies.takes(st, hh, p, j)) {
    const left = Levies.capacity(st, hh, p, c),
      h = day0.hours && day0.hours[a.id][i] > 0 ? Math.min(left, day0.hours[a.id][i]) : left,
      breach = { actor: a.id, verb: 'breach', target: null, args: { hours: h }, source: 'pawn' } as Command;
    if (ok(st, breach)) return breach;
  }
  const work = workCommand(a.id, day0.lists[a.id][i], 'planner');
  return ok(st, work) ? work : null;
}
// The command idle pawn a takes next from its list of its household's day (pawn controller step 5: one decision for every pawn, the
// feeder's as the timetable's), CALLED when the allotment made now has already called it to work, or null. Its first task it can take
// and reach, by its verb's check: while a levied member's levy has room, its head's tasks, at the start of a levied leg weighing its
// hours instead (sim/levies takes: a breach); past it, the first task past its levy if it gives that leg (sim/levies gives). Allots the
// household's day first where the member has no list yet (as takeDay always did).
function dayCmd(st: State, a: Agent, c: Cal): Command | typeof CALLED | null {
  const p = st.pawns[a.id],
    hh = p.household === null ? null : st.households[p.household],
    plan = hh && planOf(st, 'household', hh.id);
  if (!hh || !plan || hh.farmstead === null) return null;
  // a member the day left out when it was allotted (commanded, away, on duty or lent then) and free now has it allotted anew (VB-470:
  // the round of help no longer gave such a one a neighbour's work)
  // who is allotted is said once, in fit's allotted; it also leaves out a commanded pawn and one on leave, as the allotment does
  const list0 = plan.day && plan.day.lists[a.id],
    missed = !!list0 && !list0.length && !!plan.day && !!plan.day.free && !(a.id in plan.day.free) && allotted(st, p);
  if (!list0 || missed) allot(st, hh, c);
  if (a.job || a.path) return CALLED; // the allotment called it
  const day0 = plan.day; // allotted now, if it was not
  if (!day0) return null;
  const list = day0.lists[a.id];
  if (!list || (day0.off && day0.off.includes(a.id))) return null;
  if (a.taking > st.tick) return null; // keeping hours of its levy for itself (breach)
  // a levied member takes the head's tasks of its list while its levy has room today; past it, and once no such task is left, its
  // hours are its own (VB-1762; design.md section 7, What own hours are for): it weighs giving one leg of the first task past the
  // levy that has room (sim/levies gives), and else goes to its own time. The head pair, not levied, work their own plan's list.
  const levied = list.length > 0 && atLeast(st, p, 'child') && Levies.levied(st, hh, p),
    room = !levied || Levies.capacity(st, hh, p, c) > 1e-9,
    fits = day0.fits && day0.fits[a.id];
  let past: Job | null = null,
    early = -1;
  const take = (i: number, j: Job) => takeAt(st, a, hh, p, c, day0, i, j);
  for (let i = 0; i < list.length; i++) {
    const key = list[i];
    VB.count.dayTake++;
    const j = st.jobs.get(key);
    if (!j || !canTake(st, a, j) || !reaches(st, a, j, day0)) continue;
    // the village's task: its own hours' to give, never the levy's (Kim, 14 Dec 2026: volunteering, a gift of own hours)
    const further = !!fits && (fits[i] ?? 0) < 0,
      own = levied && j.owner.type === 'village';
    // an entry beyond the hours the head gave it (a negative fit: further) is the levy's too while it has room, once nobody works it and
    // the member's own entries are done: a hand done early goes on to the next open task in its list (Kim, 8 Dec; VB-2187) rather than
    // to its own time
    if (levied && room && further && !j.claims.length && !own) {
      if (early < 0) early = i;
      continue;
    }
    if (levied && (!room || further || own)) {
      if (!past) past = j;
      continue;
    }
    const cmd = take(i, j);
    if (cmd) return cmd;
  }
  if (early >= 0) {
    const cmd = take(early, st.jobs.get(list[early]) as Job);
    if (cmd) return cmd;
  }
  if (past && Levies.gives(st, hh, p, past)) {
    const given = workCommand(a.id, past.key, 'pawn'); // given: booked levied up to the levy left, the rest given (sim/levies)
    if (ok(st, given)) return given;
  }
  return null;
}
// The idle pawns called for a day of work owed (sim/days, VB-462) or lent for the day (sim/hands, VB-470) bid on the tasks of the
// household they work for, the best bid first; `busy` gains those who go. A lent pawn with nothing there it can take goes back to its
// own day.
function dutyRound(st: State, idle: Agent[], busy: Set<Agent>, c: Cal) {
  const memo = new Map();
  for (const a of idle) {
    const owed = Days.on(st, a.id),
      cred = owed !== null ? owed : Hands.on(st, a.id);
    if (cred === null || busy.has(a)) continue;
    let best: Job | null = null,
      top = 0;
    for (const j of st.jobsBy.get(`${owed !== null ? Days.kindOn(st, a.id) : 'household'}:${cred}`) || none) {
      const s = bid(st, a, j, c, memo);
      if (s > top && reaches(st, a, j, null)) [best, top] = [j, s];
    }
    if (best && issue(st, workCommand(a.id, best.key, 'planner')) === true) busy.add(a);
    else if (owed === null) Hands.release(st, a.id);
  }
  return busy;
}
// ---- the head's verbs on the day (VB-477; design.md section 7, The timetable; section 15, Parity of command) ----
// The head of household c.target changes its day as it stands: the player as head (source 'player') or a head's own rule, under the same
// check (sim/plans heads). The change stands until the day is next allotted (allot: the morning, 14:00, or when the household's tasks
// change), and the day says so (plan.day.edited). Each refuses with its reason; none draws a random number.
// Why household c.target's day cannot be changed, or null; `member` a living member with a list in it, when named.
function dayWhy(st: State, c: Command | OpCmd, member: number | undefined) {
  const why = heads(st, c);
  if (why) return why;
  const day = Steps.householdPlan(st, c.target).day;
  if (!day) return `household ${c.target} has no day allotted yet`;
  if (member === undefined) return null;
  if (!Number.isInteger(member) || !st.households[c.target].members.includes(member) || st.pawns[member].died !== null)
    return `pawn ${member} is not a living member of household ${c.target}`;
  return day.lists[member] ? null : `pawn ${member} has no list in the day`;
}
const edited = (st: State, day: HouseholdDay, c: { actor: unknown }) =>
  (day.edited = { t: st.t, by: typeof c.actor === 'number' && Number.isInteger(c.actor) ? c.actor : null });
const index = (n: number, len: number) => Number.isInteger(n) && n >= 0 && n < len;
// dayOrder({member, from, to}): the entry at `from` of the member's list goes to `to`, its fit and hours with it: an op of the verb
// `plan` on the household's plan (sim/plans), the verb dayOrder its facade (VB-1754). A pawn's own day's order (VB-1756): the op
// dayOrder({from, to}) on its own plan (target {type: 'pawn', id}) reorders its own list of its household's day, for any member with
// one, head or not: `own` skips the head's check, the pawn its own member. It stands, as the head's change does, until the next allotment.
function orderWhy(st: State, c: OpCmd, own: boolean) {
  const a = c.args || {},
    why = own ? ownDay(st, c.target) : dayWhy(st, c, a.member);
  if (why) return why;
  const member = own ? c.target : a.member,
    n = dayIn(st, st.pawns[member].household).lists[member].length;
  return index(a.from, n) && index(a.to, n) ? null : `no place ${a.from} or ${a.to} in a list of ${n}`;
}
// Why pawn id cannot reorder its own list of its household's day, or null
function ownDay(st: State, id: number) {
  const p = st.pawns[id],
    hh = p.household === null ? null : st.households[p.household];
  if (!hh || hh.dissolved || p.died !== null) return `pawn ${id} is a living member of no household`;
  const plan = planOf(st, 'household', hh.id),
    day = plan && plan.day;
  if (!day) return `household ${hh.id} has no day allotted yet`;
  return day.lists[id] ? null : `pawn ${id} has no list in the day`;
}
function reorder(st: State, c: OpCmd, own: boolean) {
  const member = own ? c.target : c.args.member,
    day = dayIn(st, own ? st.pawns[member].household : c.target),
    { from, to } = c.args,
    key = day.lists[member][from],
    fit = day.fits ? day.fits[member][from] : null;
  const h = day.fits ? leave(day, member, from) : (day.lists[member].splice(from, 1), 0);
  if (day.fits) enter(day, member, to, key, fit, h);
  else day.lists[member].splice(to, 0, key);
  edited(st, day, c);
}
planOp('household', 'dayOrder', {
  check: (st: State, c) => orderWhy(st, c, false),
  run: (st: State, c) => reorder(st, c, false),
});
planOp('pawn', 'dayOrder', {
  check: (st: State, c) => orderWhy(st, c, true),
  run: (st: State, c) => reorder(st, c, true),
});
// The arguments of this module's verbs (sim/commands), declared beside their handlers: rows of src/types.ts's VerbArgs.
declare module '../types.ts' {
  interface VerbArgs {
    assign: { demand?: any; duty?: any; from?: any; key?: any; to?: any };
    breach: { day?: any; hours?: any; K?: any; levy?: any };
    call: { demand?: any; key?: any; member?: any; urgent?: any };
    dayOrder: Record<string, any>;
  }
}
register('dayOrder', planFacade('dayOrder', 'Order the day', "Set the order of the household's work for the day."));
// recur({kind, every, from, to}) and unrecur({kind}) (pawn controller step 2b; Kim, 3 Dec: the chores are plan tasks, recurring at a
// fixed interval with an optional window): the head sets or drops a recurring task of the household's plan, as its own (author 'pawn').
// kind one whose rhythm has `recur`; every whole days, 1 or more (1 if absent); from and to the hours of its window, both or neither (no window).
// Planned by hand, a chore's work is posted only while its recurring task stands (sim/jobs, recurHolds).
function recurWhy(st: State, c: OpCmd) {
  const g = c.args || {};
  if (!recurs(g.kind)) return `${g.kind} is not a recurring task (one of ${recurKinds().join(', ')})`;
  if (g.every !== undefined && !(Number.isInteger(g.every) && g.every >= 1))
    return 'a recurring task comes every whole day or more';
  const hour = (h: unknown) => typeof h === 'number' && h >= 0 && h < 24;
  if ((g.from === undefined) !== (g.to === undefined)) return 'a window has a start and an end';
  if (g.from !== undefined && !(hour(g.from) && hour(g.to) && g.from < g.to))
    return 'a window is two hours of the day, in order';
  return null;
}
function recurOn(st: State, c: OpCmd) {
  const plan = planOf(st, 'household', c.target) as HouseholdPlan,
    g = c.args,
    what = { recur: g.kind, every: g.every ?? 1, window: g.from === undefined ? null : { from: g.from, to: g.to } },
    whats = Steps.recurringOf(plan).map((s) => ({ ...(s.what as Steps.Recur) }));
  const i = whats.findIndex((w) => w.recur === g.kind);
  if (i >= 0) whats[i] = what;
  else whats.push(what);
  Steps.setRecurring(st, plan, whats, 'pawn');
}
planOp('household', 'recur', { check: recurWhy, run: recurOn });
planOp('household', 'unrecur', {
  check: (st: State, c: OpCmd) =>
    Steps.recurringOf(planOf(st, 'household', c.target) as HouseholdPlan).some((s) => s.what.recur === c.args?.kind)
      ? null
      : `the plan holds no recurring ${c.args?.kind}`,
  run: (st: State, c: OpCmd) => {
    const plan = planOf(st, 'household', c.target) as HouseholdPlan;
    Steps.setRecurring(
      st,
      plan,
      Steps.recurringOf(plan)
        .filter((s) => s.what.recur !== c.args.kind)
        .map((s) => ({ ...(s.what as Steps.Recur) })),
      'pawn',
    );
  },
});
// Whether household hid's plan lets its rule post a chore of kind k: a kind no recurring task covers (no `recur` in its rhythm), a household not
// planned by hand, or one whose plan holds a recurring task of the kind.
function recurHolds(st: State, hid: number, k: string) {
  if (!recurs(k) || !Steps.byHand(st, hid)) return true;
  const plan = planOf(st, 'household', hid) as HouseholdPlan | null;
  return !!plan && Steps.recurringOf(plan).some((s) => s.what.recur === k);
}
// assign({key, from, to}): task `key` leaves member from's list and is given to member to, after its tasks given hands (its own entry
// of it among the rest, if any, gives way), with the hours the giver had of it; one at work on it now works on until it next looks
// for work. Refused when `to`
// may not take it (sim/eligibility).
// assign({duty, to}) (VB-1771; design.md, The days ahead): member `to` holds the duty `duty`, a type of recurring work without a window
// (dutyTypes), in place of whoever held it, by the controller (author 'pawn'); it stands until its holder is absent. Refused for a type
// that is not one, or a member too young to work.
register('assign', {
  name: 'Assign a duty',
  does: 'Give a member a recurring duty in place of whoever held it.',
  check: (st: State, c) => {
    const a = c.args || {};
    if (a.duty !== undefined) {
      const why = dayWhy(st, c, a.to);
      if (why) return why;
      if (!dutyTypes().has(a.duty)) return `${a.duty} is not a type of recurring work without a window`;
      return !atLeast(st, st.pawns[a.to], 'child') ? `pawn ${a.to} is too young for a duty` : null;
    }
    const why = dayWhy(st, c, a.from) || dayWhy(st, c, a.to);
    if (why) return why;
    const day = dayIn(st, c.target),
      j = st.jobs.get(a.key);
    if (a.from === a.to) return 'a task is given to another member';
    if (!day.lists[a.from].includes(a.key)) return `task ${a.key} is not in pawn ${a.from}'s list`;
    const k = day.lists[a.to].indexOf(a.key);
    const fk = day.fits && k >= 0 ? day.fits[a.to][k] : null;
    if (k >= 0 && (fk === null || fk > 0)) return `task ${a.key} is given to pawn ${a.to} already`;
    if (!j) return `there is no task ${a.key}`;
    if (!atLeast(st, st.pawns[a.to], 'child') || !eligible(st, j, st.pawns[a.to]))
      return `task ${a.key} is not pawn ${a.to}'s to take`;
    return demandWhy(st, c, a.to, assignPast(st, c));
  },
  run: (st: State, c) => {
    if (c.args.duty !== undefined)
      return void Steps.giveDuty(st, planOf(st, 'household', c.target), c.args.duty, c.args.to, 'pawn');
    const past = c.args.demand === true ? assignPast(st, c) : 0;
    if (past > 1e-9) return demand(st, c, c.args.to, past);
    const day = dayIn(st, c.target),
      { key, from, to } = c.args,
      i = day.lists[from].indexOf(key);
    if (!day.fits || !day.hours) {
      day.lists[from].splice(i, 1);
      if (!day.lists[to].includes(key)) day.lists[to].push(key);
    } else {
      // the taker's own entry of it among the rest gives way; the task goes after its tasks given hands, with the giver's fit and hours
      const fit = day.fits[from][i],
        h = leave(day, from, i),
        k = day.lists[to].indexOf(key);
      if (k >= 0) leave(day, to, k);
      const f = day.fits[to];
      let at = 0;
      while (at < f.length && (f[at] ?? 1) > 0) at++;
      enter(day, to, at, key, fit === null || fit > 0 ? fit : -fit, h);
      if (day.free) {
        if (from in day.free) day.free[from] += h;
        if (to in day.free) day.free[to] = Math.max(0, day.free[to] - h);
      }
    }
    edited(st, day, c);
  },
});
// The hours past member `to`'s levy left that assign c gives it: those the giver had of the task.
function assignPast(st: State, c: CommandOf<'assign'>) {
  const day = dayIn(st, c.target),
    { key, from, to } = c.args,
    i = day.lists[from].indexOf(key),
    h = day.hours && i >= 0 ? day.hours[from][i] : 0;
  return pastLevy(st, st.households[c.target], to, h, day);
}
// The hours past member id's levy left that a call to task j asks: the hours of its work left at the member's rate, to the day's end.
// None for a task already on the member's list: the allotment gave it those hours, and a later call inside them is no breach (design.md,
// The day's capacity; the call only puts it first).
function callPast(st: State, c: CommandOf<'call'>) {
  const hh = st.households[c.target],
    id = c.args.member,
    day = dayIn(st, hh.id),
    j = st.jobs.get(c.args.key),
    r = rateOf(st, st.pawns[id]),
    hour = cal(st.t).hour,
    h = r > 0 && j ? Math.min(hoursLeft(st, j) / r, WORK[1] - Math.min(WORK[1], Math.max(WORK[0], hour))) : 0;
  if (day.lists && day.lists[id] && day.lists[id].includes(c.args.key)) return 0;
  return pastLevy(st, hh, id, h, day);
}
// call({member, key, urgent}) (VB-1779): the member is called to task `key`, from work, from the road home or from idling, as the head's
// call (design.md section 7, The head calls): a work command the head opened. Not urgent (the default), a load in hand is brought to its
// body's store first and the member then comes, aiming to be there within MATCH.day.within hours; urgent, the load is set down where it
// stands, a pile, and the member comes now (VB-1926). Past its levy left a demand (above), either kind: the demand's yes calls again.
// call({member}): the member is called off: its list is emptied and it is off (plan.day.off) until the day is next allotted, and it lets its
// task go and walks home (the verb goHome: a load in hand is brought in first, or on an urgent call
// (args.urgent) put down where it stands, VB-1893). The cost, its walk home and
// the load it leaves, is sim/strip callCost's. Refused for one on the road or away.
register('call', {
  name: 'Call home',
  does: 'Call a member home from work, at once or once the load is in.',
  check: (st: State, c) => {
    const a = c.args || {},
      why = dayWhy(st, c, a.member);
    if (why) return why;
    const ag = st.agents[a.member];
    if (travelling(ag)) return `pawn ${a.member} is on the road`;
    if (ag.away !== undefined) return `pawn ${a.member} is away from home`;
    if (a.key === undefined) return null;
    const j = st.jobs.get(a.key);
    if (!j) return `there is no task ${a.key}`;
    if (!isOpen(st, j) || !eligible(st, j, st.pawns[a.member]))
      return `task ${a.key} is not pawn ${a.member}'s to take`;
    return demandWhy(st, c, a.member, callPast(st, c));
  },
  run: (st: State, c) => {
    if (c.args.key !== undefined) {
      const past = c.args.demand === true ? callPast(st, c) : 0;
      if (past > 1e-9) return demand(st, c, c.args.member, past);
      edited(st, dayIn(st, c.target), c);
      return issue(st, calling(st, c.args.member, c.args.key, c.args.urgent));
    }
    const day = dayIn(st, c.target),
      id = c.args.member;
    day.lists[id] = [];
    if (day.fits) day.fits[id] = [];
    if (day.hours) day.hours[id] = [];
    // off for the rest of the day: no task slotted in, none taken, none in the evening, its hours not lent (free 0)
    if (day.free && id in day.free) day.free[id] = 0;
    day.off = (day.off || []).filter((x: number) => x !== id).concat(id);
    edited(st, day, c);
    const ag = st.agents[id];
    if (ag.job || !ag.inside)
      issue(st, { actor: id, verb: 'goHome', args: c.args.urgent ? { urgent: true } : undefined, source: c.source });
  },
});
// ---- the member's take (VB-1779; design.md section 7, The levy and own hours: Demand and take, The member's judgement) ----
// Why pawn id cannot take hours of its levy now, or null: a living levied member (not the head pair) of a household with a head, at
// home, in the working day, with levy left today and not taking already.
function takeWhy(st: State, id: number) {
  const p = st.pawns[id],
    hh = p && p.died === null && p.household !== null ? st.households[p.household] : null;
  if (!hh || hh.dissolved || hh.holder === null || hh.holder === id) return `pawn ${id} owes no household hours`;
  if (!atLeast(st, p, 'child') || !Levies.levied(st, hh, p)) return `pawn ${id} owes no household hours`;
  const a = st.agents[id],
    c = cal(st.t);
  if (a.taking > st.tick) return `pawn ${id} is keeping its hours already`;
  if (travelling(a) || a.away !== undefined) return `pawn ${id} is not at home`;
  if (c.hour < WORK[0] || c.hour >= WORK[1]) return 'hours of the levy are taken in the working day';
  return Levies.capacity(st, hh, p, c) > 1e-9 ? null : `pawn ${id} has no levy left today`;
}
VB.counter('breachTaken', 'Hours of the levy taken by a member for itself, a breach each (sim/day breach, VB-1779)');
// breach({hours}): the member keeps hours of its levy for itself (the levied's breach, 3.6), up to its levy left today (all of it when
// none are named): it lets its task go and spends them as its own time (sim/pastimes), and until they end (agent.taking) it takes no
// task of its list and the head calls it to none; the hours are booked taken (sim/levies), and the goodwill it then owes its head
// with them. The work is not done: its list waits for the next allotment.
// @state agent.taking @open (VB-1779): absent, or the tick to which the pawn keeps hours of its levy (the verb breach). Written only here;
//   cleared by sim/levies when its hours are booked past it.
// With args {levy, day, K}: the levied head's breach of an outer levy's day named (sim/levies breach, VB-1769).
register('breach', {
  name: 'Keep the hours',
  does: "A levied person keeps back hours of the levy for the household's own work.",
  check: (st: State, c) => {
    if (c.args && c.args.levy !== undefined) return Levies.breachWhy(st, c.actor, c.args);
    const why = takeWhy(st, c.actor);
    if (why) return why;
    const h = c.args && c.args.hours;
    return h === undefined || (Number.isFinite(h) && h > 0) ? null : `cannot take ${h} hours`;
  },
  run: (st: State, c) => {
    if (c.args && c.args.levy !== undefined) return Levies.breach(st, c.actor, c.args);
    const p = st.pawns[c.actor];
    if (p.household === null) return; // its check found its household
    const hh = st.households[p.household],
      left = Levies.capacity(st, hh, p, cal(st.t)),
      h = Math.min(left, c.args && c.args.hours !== undefined ? c.args.hours : left),
      a = st.agents[c.actor];
    VB.count.breachTaken++;
    a.taking = st.tick + Math.max(1, Math.round(h * TICKS));
    if (a.job) release(st, a);
    if (!unplanned(st, c.actor) && unbound(a)) Pastimes.ownTime(st, a);
  },
});
// ---- a member through its list early (Kim, 14 Dec) ----
// @tunable AHEAD: the chance a member of middling diligence, through its day's list early, gets ahead (getAhead; Kim, 14 Dec: the more
//   diligent the likelier: TRAITS.acts.diligence.ahead, 0.2 to 0.8)
const AHEAD = 0.5;
VB.counter(
  'dayAhead',
  "Members through their day's list early who chose to get ahead (sim/day getAhead): the draw taken, by diligence",
);
// The tasks no hand has and no list of `day` holds that member id of household hh may take, in the order the day would weigh them now for
// it: weighDay's pairs in weighDay's order, of these tasks alone, for the pairs of one task never move those of another. Few are left
// over, so nothing else is weighed and no day is laid out.
function leftOver(st: State, hh: Household, plan: HouseholdPlan, day: HouseholdDay, id: number, c: Cal) {
  const members = hh.members.map((m: number) => st.pawns[m]).filter((p: Pawn) => p.died === null && allotted(st, p)),
    listed = new Set(Object.values(day.lists).flat()),
    memo: Memo = new Map(),
    stand = standIn(hh, members),
    pairs: Pair[] = [];
  if (!members.length) return [];
  for (const p of members) Levies.levied(st, hh, p); // compiles the levy of a member new to the season's plan now, as weighDay does
  for (const j of jobsFor(st, members[0])) {
    if (j.claims.length || listed.has(j.key)) continue;
    VB.count.dayPair += members.length;
    weigh(st, hh, members, j, c, memo, stand, pairs);
  }
  byNeeds(st, hh, pairs);
  pairs.sort((x, y) => y[0] - x[0] || x[2].id - y[2].id || x[1] - y[1]);
  dutyFirst(st, plan, members, pairs);
  vitalFirst(st, hh, pairs);
  return pairs.filter((x) => x[1] === id).map((x) => x[2]);
}
// Free member a of an automatic household, its list through in the working hours: by its diligence (AHEAD, on the
// stream `work`), it gets ahead: it takes the task the head would give it next, as the day would weigh it now (leftOver, nothing written),
// one no list of today's day holds and no hand has; else it practises its craft at home (the pastime `practise`). True when it did; else
// its own time follows. An honest timetable lays no more than the day holds, so a member often finishes early (sim/estimate homeLeg).
function getAhead(st: State, a: Agent, c: Cal) {
  const p = st.pawns[a.id];
  if (p.household === null || c.hour < WORK[0] || c.hour >= WORK[1] - 1 || !atLeast(st, p, 'youth')) return false;
  const plan = planOf(st, 'household', p.household);
  if (!plan || !plan.day || !plan.day.lists) return false;
  VB.count.dayAhead++;
  if (rnd(st.rng.work) >= AHEAD * act(st, a.id, 'diligence', 'ahead')) return false;
  for (const j of leftOver(st, st.households[p.household], plan, plan.day, a.id, c))
    if (issue(st, workCommand(a.id, j.key, 'pawn')) === true) return true;
  return issue(st, { actor: a.id, verb: 'pastime', target: 'practise', source: 'pawn' }) === true;
}
export {
  getAhead,
  onNeedWeight,
  recurHolds,
  allot,
  weighDay,
  vitalFirst,
  takeWhy,
  slotIn,
  slotArrived,
  morningAsks,
  slotOut,
  lostHolder,
  takeDay,
  startDay,
  dayCmd,
  abed,
  dutyRound,
  eveningCall,
  dayHours,
  hoursLeft,
  dutyTypes,
  dutiesToGive,
  SWITCH,
};

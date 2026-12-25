// @sys sim/routines [agency]: the village's routines (design.md section 7, Village routines; VB-257): the village work a meeting may choose, how
import type { State, Job, Village, VillagePlan, ProjectPlan, CommandOf } from '../types.ts';
import { cal, DAY, SEASON_DAYS, YEAR_DAYS, SETTLE } from './rules.ts';
import * as VB from '../vb.ts';
import { kinHouseholds } from './exchange.ts';
import { hoursBetween } from './villagehours.ts';
import * as Trails from './trails.ts';
import { emit } from './events.ts';
import * as Steps from './steps.ts';
import { register, issue, refusal } from './commands.ts';
import { VILLAGE_ROUTINES, declareRoutine } from './routinekinds.ts';
import type { VillageRoutine } from './routinekinds.ts';
import * as Green from './green.ts';
import * as Workdays from './workdays.ts';
import * as Days from './days.ts';
import { siltOf } from './wells.ts';
import * as Records from './facilityrecords.ts';
import type { Command } from '../types.ts';
import { agentOf, agentWhy, actsWaiting } from './questions.ts';
import { log, fullName, settlement, unplanned } from './records.ts';
import * as Stores from './stores.ts';
import { makeProject } from './projectplans.ts';
import type { ProjectSpec } from './projectplans.ts';
import * as Facilities from './facilities.ts';
import { fenceCondition, belongingOf } from './belongings.ts';
// The data of the events this module emits (sim/events), declared beside their emits (a field's type is the subscribers' contract).
declare module './events.ts' {
  interface EventData {
    workdayCalled: { v: Village; actor: number; days: number; day: number };
    workdayCalledOff: { v: Village; actor: number };
  }
}
// it chooses, the founders' first choice, the meeting's verb that sets them, and the steps the village's review takes for them, each
// by its alderman at home (VB-673: the green's project and a common field's, verb layOut; the work day's call; the tar pit's charge), and

// @state plan.routinesBy, routinesYear (a village's; VB-257): the routines the village does this year are steps of its year ({routine (a
//   key of VILLAGE_ROUTINES), kinds}, sim/steps routinesOf; one plan structure for every body, Kim 14 Dec 2026), at most MAX_ROUTINES,
//   each a source of the village's tasks (sim/jobs asks only their kinds); plan.routinesBy: how they were set, 'founded' (the founders' choice, until
//   the first meeting), 'meeting' (the meeting decided), or, when it did not decide, its culture's practice noDecision ('nothing',
//   'asLastYear'); plan.routinesYear: the year of cal they were set. Written only by setRoutines, through the meeting's verb.
// The village work a meeting may choose from, in the order it is weighed: each routine names the kinds it is the source of (asked at
// the village's review, sim/jobs), whether the village has that work this year, and how much it weighs at the meeting (`need`, a
// stand-in for the voices' support until slice 5's Decisions, VB-313). The fence's stretches are the first; founding the village (VB-058),
// a common field (VB-100) and work days (VB-120) add theirs.
// the fence's stretches kept: the village's oldest routine
declareRoutine('fence', 10, {
  label: 'Keeping the village fence',
  kinds: Object.freeze(['mend']),
  available: (st: State, v: Village) => v.fence.length > 0,
  need: (st: State, v: Village) => {
    let n = 0;
    for (const s of v.fence) n += 1 - fenceCondition(st, s);
    return n;
  },
});
const MAX_ROUTINES = 4;
// The routines chosen from candidates [[need, key]], most needed first and in their order of declaration between equals: at most
// MAX_ROUTINES, or null when the last place is tied with the first left out (the meeting does not decide). Pure.
function rankRoutines(cands: [number, string][]) {
  const order = Object.keys(VILLAGE_ROUTINES),
    sorted = [...cands].sort((a, b) => b[0] - a[0] || order.indexOf(a[1]) - order.indexOf(b[1]));
  if (sorted.length > MAX_ROUTINES && sorted[MAX_ROUTINES - 1][0] === sorted[MAX_ROUTINES][0]) return null;
  return sorted.slice(0, MAX_ROUTINES).map((c) => c[1]);
}
// The routines a village would choose from its work available now, or null for a tie; its founders (`founders`) choose none that only a
// meeting sets (`meeting`).
// A meeting weighs besides the work a routine left undone at its windows' ends since the routines were set (plan.routineLeft, sim/levies,
// in days, VB-1768).
// `proposed` ({routine: holders who proposed it}, VB-1770): what the meeting took up of the holders' proposals weighs that much more, each
// holder's word being one.
function chooseRoutines(st: State, v: Village, founders = false, proposed: Record<string, number> | null = null) {
  const cands: [number, string][] = [],
    plan = st.plans.villages.get(v.id),
    R = plan && plan.routineLeft,
    left = R && R.by === plan.routinesBy + plan.routinesYear ? R.days : {};
  for (const k of Object.keys(VILLAGE_ROUTINES)) {
    const R = VILLAGE_ROUTINES[k];
    if (!(founders && R.meeting) && R.available(st, v))
      cands.push([R.need(st, v) + (founders ? 0 : left[k] || 0) + (proposed && proposed[k] ? proposed[k] : 0), k]);
  }
  return rankRoutines(cands);
}
// Why a list of routines may not be a village's, or null: each a known routine, once, at most MAX_ROUTINES.
function routinesWhy(list: unknown) {
  if (!Array.isArray(list)) return 'the routines are not a list';
  if (list.length > MAX_ROUTINES) return `at most ${MAX_ROUTINES} routines`;
  for (const k of list) if (!Object.hasOwn(VILLAGE_ROUTINES, k)) return `there is no routine ${k}`;
  return new Set(list).size === list.length ? null : 'a routine is named twice';
}
// The village's routines become `list`, set `by` ('founded', 'meeting', 'nothing', 'asLastYear'): the one writer (the meeting's verb,
// sim/commands, and the plan's making). They post from the village's next review on; those no longer chosen are taken down at it.
// Each routine is a step of the village's year (VB-1768; author `custom`, its `why` the decision that set it, {custom: by}); the
// work left that the meeting heard is cleared once it has chosen.
function setRoutines(st: State, vid: number, list: string[], by: string) {
  const plan = Steps.villagePlan(st, vid);
  plan.routinesBy = by;
  plan.routinesYear = cal(st.t).year;
  Steps.setRoutines(
    st,
    plan,
    list.map((k: string | number) => ({ routine: k, kinds: [...VILLAGE_ROUTINES[k].kinds] })),
    by,
  );
}
// The year step of routine k in a village's plan, or null (a routine's levy's `why`, VB-1768).
const stepOf = (plan: VillagePlan | undefined, k: string) => {
  if (!plan) throw new Error(`stepOf: no village plan for routine ${k}`);
  return (plan.year || []).find((s) => s.what.kinds && s.what.routine === k) || null;
};
// Whose tasks are routine R's: the village's of its kinds, or on its common fields.
const owns = (R: VillageRoutine, j: Job) => (R.common ? !!j.common : R.kinds.includes(j.kind));
// Does the village's plan ask kind k this year: is it a kind of one of its routines. Allocates nothing.
function routineAsks(plan: VillagePlan, k: string) {
  for (const s of plan.year) if (s.what.kinds && VILLAGE_ROUTINES[s.what.routine].kinds.includes(k)) return true;
  return false;
}
// A village's first routines, until its first meeting: what its founders would choose from the work it has (a tie: all of it, the first
// MAX_ROUTINES in their order). Also at the load of a save made before routines.
function founded(st: State, plan: VillagePlan) {
  const v = st.villages[plan.holder.id],
    list = chooseRoutines(st, v, true);
  setRoutines(
    st,
    v.id,
    list ||
      Object.keys(VILLAGE_ROUTINES)
        .filter((k) => !VILLAGE_ROUTINES[k].meeting && VILLAGE_ROUTINES[k].available(st, v))
        .slice(0, MAX_ROUTINES),
    'founded',
  );
}
// ---- what the meeting decided, carried out by the alderman (VB-673): the routines are the meeting's decision (steps of the village's year, plain data
// set by its verb below); at the village's review its alderman, at home, begins the work they hold, each by a verb whose actor he is. With
// no alderman, or one away, nothing of the village's is begun and the act waits for a later review. The played pawn as alderman has the
// same verbs; while it is unplanned its own rule begins nothing ----
// Why the actor may not act for village `vid` on routine `what`, or null: he is its alderman, at home, and its meeting chose the routine.
function routineWhy(st: State, c: CommandOf<'layOut'>, what: string) {
  const vid = c.target,
    plan = Number.isInteger(vid) ? st.plans.villages.get(vid) : undefined;
  if (!plan) return `village ${vid} has no plan`;
  return (
    agentWhy(st, vid, c.actor) ||
    (Steps.holdsRoutine(plan, what) ? null : `the meeting of ${st.villages[vid].name} did not choose the ${what}`)
  );
}
// The arguments of this module's verbs (sim/commands), declared beside their handlers: rows of src/types.ts's VerbArgs.
declare module '../types.ts' {
  interface VerbArgs {
    callWorkday: { day?: any; of?: any };
    layOut: { what?: any; tile?: number };
    routines: { by?: any; routines?: any; village: number };
  }
}
// layOut(village, {what, tile}) (VB-673): the alderman lays out the village's green (`found`: founding the village), or a common field
// (`commons`), where the routine has one to make. Founding is also the alderman's own call (Kim, 2 Dec): in a village of two or more
// occupied farms he may lay it out though its meeting has not chosen it (the routine then joins the village's), and name its tile
// (`tile`, where a green may lie; else the village's choice).
register('layOut', {
  name: 'Lay out',
  does: "The alderman lays out a village routine's place, such as the green.",
  check: (st, c) => {
    const what = c.args && c.args.what,
      v = st.villages[c.target],
      at = c.args && typeof c.args.tile === 'number' ? c.args.tile : -1;
    const L = VILLAGE_ROUTINES[what] && VILLAGE_ROUTINES[what].layout;
    if (!L) return `there is nothing to lay out called ${what}`;
    return (
      (v && VILLAGE_ROUTINES[what].ownCall?.(st, v) ? agentWhy(st, c.target, c.actor) : routineWhy(st, c, what)) ||
      (L.project(st, v, at)
        ? null
        : `there is no ${L.name} to lay out ${at >= 0 ? `at ${at}` : `in village ${c.target}`}`)
    );
  },
  run: (st, c) => {
    const v = st.villages[c.target],
      L = VILLAGE_ROUTINES[c.args.what].layout!,
      spec = L.project(st, v, typeof c.args.tile === 'number' ? c.args.tile : -1);
    if (!spec) throw new Error(`layOut: ${v.name} has no ${L.name} to lay out`);
    const made = makeProject(st, 'village', v.id, spec);
    if (!made) return;
    L.made(st, v, made);
    const plan = st.plans.villages.get(v.id);
    // its work posted at the village's review: a step of the village's year, by the alderman's own call
    if (plan)
      Steps.addRoutine(st, plan, { routine: c.args.what, kinds: [...VILLAGE_ROUTINES[c.args.what].kinds] }, 'alderman');
  },
});
// Why the played pawn may not order its village's green laid out at tile t now, or null (the page's build mode, as the village's head).
function greenWhy(st: State, pawn: number, t: number) {
  const h = st.pawns[pawn].household,
    hh = h === null ? null : st.households[h],
    f = hh && hh.farmstead !== null ? st.farmsteads[hh.farmstead] : null;
  if (!f) return 'no farm';
  return refusal(st, {
    actor: pawn,
    verb: 'layOut',
    target: f.village,
    args: { what: 'found', tile: t },
    source: 'player',
  });
}
// Why pawn may not order its village's well dug now (the verb digWell), or null: the build mode's act on the green (Kim, 2 Dec: a played
// alderman with no automatic plan orders it by hand).
function wellWhy(st: State, pawn: number) {
  const h = st.pawns[pawn].household,
    hh = h === null ? null : st.households[h],
    f = hh && hh.farmstead !== null ? st.farmsteads[hh.farmstead] : null;
  if (!f) return 'no farm';
  return refusal(st, { actor: pawn, verb: 'digWell', target: f.village, args: {}, source: 'player' });
}
// The pawn who acts for village v now by its own rule: its alderman, at home and planned (VB-673), or null.
const actorFor = (st: State, v: Village) => {
  const a = agentOf(st, v.id);
  return a !== null && !unplanned(st, a) ? a : null;
};
// ---- work days called (VB-120, VB-673, VB-1768; sim/workdays holds the day, its work and its judging) ----
// The custom's days of the year of game day D and the next, each {of (game day), what}.
function customDays(D: number) {
  const y0 = D - (D % YEAR_DAYS),
    out = [];
  for (const y of [y0, y0 + YEAR_DAYS])
    for (const [season, sday, what] of Workdays.WORKDAY.days) out.push({ of: y + season * SEASON_DAYS + sday, what });
  return out;
}
// The work day village v's alderman is to call next (VB-1768), or null: {day (the date he names), of (the custom's day it stands for),
// what, at (the game day to call it: OUTER.notice before the custom's day)}: the custom's day not yet called whose call is due; one
// whose call day has passed unmade (the alderman away, the routine chosen late) is named for the first day the notice allows, while
// its season lasts.
function nextCall(st: State, v: Village) {
  const D = Math.floor(st.t / DAY),
    n = Days.OUTER.notice;
  for (const x of customDays(D)) {
    if (v.workday && v.workday.of === x.of) continue;
    const end = x.of - (x.of % SEASON_DAYS) + SEASON_DAYS - 1;
    if (x.of - n >= D) return { day: x.of, of: x.of, what: x.what, at: x.of - n };
    if (D + n <= end) return { day: D + n, of: x.of, what: x.what, at: D };
  }
  return null;
}
// callWorkday(village, {day, of}) (VB-673, VB-1768): the alderman, at home, calls out his village for game day `day`, at least
// OUTER.notice days ahead: the work day standing for the custom's day `of` (default: `day`, a custom's day). Its levy's lots are laid
// for that one date (sim/levies layLots, terms `together`): the day's work over OUTER.hours, rounded up, so many adult-days. The
// day's jobs are posted on it until the end of work, and it is judged then.
const seasonOf = (d: number) => Math.floor(d / SEASON_DAYS);
function callWhy(st: State, c: CommandOf<'callWorkday'>) {
  const vid = c.target,
    plan = Number.isInteger(vid) ? st.plans.villages.get(vid) : undefined,
    a = c.args || {},
    D = Math.floor(st.t / DAY),
    n = Days.OUTER.notice,
    of = a.of ?? a.day,
    x = Number.isInteger(of) ? customDays(of - (of % YEAR_DAYS)).find((y) => y.of === of) : null;
  if (!plan) return `village ${vid} has no plan`;
  const v = st.villages[vid];
  return (
    agentWhy(st, vid, c.actor) ||
    (!Steps.holdsRoutine(plan, 'workdays')
      ? `the meeting of ${v.name} did not choose work days`
      : !Number.isInteger(a.day) || a.day < D + n
        ? `a work day is called at least ${n} days ahead`
        : !x
          ? 'it stands for no work day of the custom'
          : seasonOf(a.day) !== seasonOf(of)
            ? "a work day is held in its custom's season"
            : v.workday && v.workday.of === of
              ? 'the work day is called'
              : null)
  );
}
register('callWorkday', {
  name: 'Call a work day',
  does: 'The alderman calls the village to a day of work together.',
  check: callWhy,
  run: (st, c) => {
    const v = st.villages[c.target],
      of = c.args.of ?? c.args.day,
      x = customDays(of - (of % YEAR_DAYS)).find((y) => y.of === of);
    if (!x) throw new Error(`${v.name} has no work day of the custom on game day ${of}`);
    const what = x.what;
    Workdays.begin(v, c.args.day, what, of);
    const D = Math.ceil(Workdays.workOf(st, v, what) / Days.OUTER.hours - 1e-9);
    // its lots, by sim/levies (the village's custom of lots, OUTER.lotMax)
    if (D > 0) emit(st, 'workdayCalled', { v, actor: c.actor, days: D, day: c.args.day });
    log(
      st,
      `${fullName(st.pawns[c.actor])} called ${v.name} out for its work day ${Workdays.TASK[what]} in ${c.args.day - Math.floor(st.t / DAY)} days.`,
      {
        kind: 'workday',
        village: v.id,
        pawn: c.actor,
      },
    );
  },
});
// A village's review while its routines hold work days: its alderman calls the next, OUTER.notice days ahead (sim/workdays nextCall:
// the custom's day, or, called late, the first day the notice allows), and lays its lots for that one date (VB-1768).
function workdayStep(st: State, chosen: boolean, plan: VillagePlan, v: Village, a: number | null) {
  if (!chosen || a === null) return;
  const call = nextCall(st, v);
  if (call && call.at <= Math.floor(st.t / DAY))
    issue(st, { actor: a, verb: 'callWorkday', target: v.id, args: { day: call.day, of: call.of }, source: 'pawn' });
}
// work days (VB-120), this module's routine (it calls them): while the village has a fence to close; weighed, as the green, by the farms
// that would turn out. Set only by a meeting, for the coming year (Kim, 10 Nov): the founders' first routines hold none. Its days fall on
// the one date the alderman names (`together`, sim/workdays, VB-1768).
declareRoutine('workdays', 30, {
  label: 'Work days at the fence and the commons',
  meeting: true,
  together: true,
  kinds: Object.freeze(['workfence', 'workclear']),
  available: (st: State, v: Village) => Workdays.wanted(st, v),
  need: (st: State, v: Village) => Green.houses(st, v).length,
  review: workdayStep,
});
// ---- the alderman's own edit of the village's year (one plan structure for every body, Kim 14 Dec 2026, Q3: a played alderman edits
// the village plan by hand, as a head edits its household's; the meeting stays the default author, and its next decision sets the year
// anew). Through the verb plan, op routine, target {type: 'village', id} (sim/plans), the same for every alderman, played or not ----
// Why the actor may not add (on) or drop routine k in village vid's year now, or null: he is its agent (agentWhy), k is a declared
// routine, an added one has work in the village this year and the year holds fewer than MAX_ROUTINES, a dropped one is held.
function editWhy(st: State, actor: number, vid: number, k: unknown, on: unknown) {
  const plan = Number.isInteger(vid) ? st.plans.villages.get(vid) : undefined;
  if (!plan) return `village ${vid} has no plan`;
  const why = agentWhy(st, vid, actor);
  if (why) return why;
  if (typeof k !== 'string' || !Object.hasOwn(VILLAGE_ROUTINES, k)) return `there is no routine ${k}`;
  if (typeof on !== 'boolean') return 'a routine is added (on true) or dropped (on false)';
  const held = Steps.holdsRoutine(plan, k);
  if (!on) return held ? null : `the village does not keep ${VILLAGE_ROUTINES[k].label.toLowerCase()}`;
  if (held) return `the village keeps ${VILLAGE_ROUTINES[k].label.toLowerCase()} already`;
  if (Steps.routinesOf(plan).length >= MAX_ROUTINES) return `at most ${MAX_ROUTINES} routines`;
  return VILLAGE_ROUTINES[k].available(st, st.villages[vid]) ? null : `the village has no work for ${k} this year`;
}
// Routine k added to (on) or dropped from village vid's year, by its alderman's own hand: its step's author `alderman`. Its work is
// posted, or taken down, at the village's next review; with the work days goes the one called and not yet begun, its lots released.
function editRoutine(st: State, actor: number, vid: number, k: string, on: boolean) {
  const plan = Steps.villagePlan(st, vid);
  if (on) Steps.addRoutine(st, plan, { routine: k, kinds: [...VILLAGE_ROUTINES[k].kinds] }, 'alderman');
  else {
    Steps.dropRoutine(plan, k);
    if (k === 'workdays' && Workdays.callOff(st, st.villages[vid]))
      emit(st, 'workdayCalledOff', { v: st.villages[vid], actor });
  }
}
// routines({routines, by}): the village's routines this year (VB-257) become args.routines, set by the meeting's decision (by
// 'meeting') or, when it did not decide, by its culture's practice (by 'nothing' or 'asLastYear'; sim/lifecycle)
register('routines', {
  name: 'Set the routines',
  does: "The village's routines for the year are set.",
  check: (st, c) =>
    (st.villages[c.args.village] ? agentWhy(st, c.args.village, c.actor) : `there is no village ${c.args.village}`) ||
    (!st.plans.villages.has(c.args.village)
      ? `village ${c.args.village} has no plan`
      : !(c.args && ['meeting', 'nothing', 'asLastYear'].includes(c.args.by))
        ? `routines cannot be set by ${c.args && c.args.by}`
        : routinesWhy(c.args.routines)),
  run: (st, c) => setRoutines(st, c.args.village, c.args.routines, c.args.by),
});
// A village's review (one review for every body, Kim 14 Dec 2026): its stages, declared by their owners (VB.reviewStage, body village),
// run by sim/plans with the pawn acting for it (actorFor): what the meeting decided while its alderman was away carried out now he is
// back (VB-2130); the season's lots of its routines, and those done released (sim/levies, VB-1768); each routine's own step (founding's
// green and well, sim/green; a common field and its seed, sim/commons; work days called); the tar pit's charge (sim/tar); the
// facilities' upkeep (sim/facilities, VB-361); a trail to its kin.
VB.reviewStage({
  at: 1000,
  owner: 'sim/routines',
  body: ['village'],
  note: 'what the meeting decided while the alderman was away, carried out now he is back',
  run: (st, { plan }) => actsWaiting(st, plan.holder.id),
});
VB.reviewStage({
  at: 1020,
  owner: 'sim/routines',
  body: ['village'],
  note: "each routine's own step, in the routines' order (founding, work days, a common field)",
  run: (st, { plan, actor }) => {
    const v = st.villages[plan.holder.id];
    for (const k of Object.keys(VILLAGE_ROUTINES)) {
      const R = VILLAGE_ROUTINES[k];
      if (R.review) R.review(st, Steps.holdsRoutine(plan, k), plan, v, actor ?? null);
    }
  },
});
VB.reviewStage({
  at: 1050,
  owner: 'sim/routines',
  body: ['village'],
  note: 'a trail blazed to the nearest village it has kin in',
  run: (st, { plan, actor }) => {
    if (actor !== null && actor !== undefined) trailStep(st, st.villages[plan.holder.id], actor);
  },
});
VB.counter('trailKin', "Kin households read for a village's trail to its kin, at its review (sim/routines, VB-1494)");
// A village's trail to its kin (VB-1494; design.md, Moving to new land, Settling in steps): at the village's review its alderman, for the
// village, blazes a trail (verb blaze with `village`, sim/trails) to the nearest village it has kin in (parents, children, siblings of
// its households' members: sim/exchange kinHouseholds) that lies beyond a day there and back (more than SETTLE.hours by the villages'
// table) with wood with no path on the way; one trail at a time. Its tiles are the village's work, taken by its households as the
// village's other work (sim/day daysOf); not to a village already blazing its trail to this one. At most `TRAIL_TRIES` routes searched a
// review (sim/trails trailSteps): the nearest's each day, and one of the others' in turn, a day each.
const TRAIL_TRIES = 2;
function trailStep(st: State, v: Village, a: number) {
  let busy = false;
  const coming = new Set<number>(); // villages blazing their own trail to this one: the same way, not blazed twice
  Trails.trailsEach(st, (plan) => {
    if (plan.village === v.id) busy = true;
    else if (plan.village !== undefined && plan.to === v.center) coming.add(plan.village);
  });
  if (busy) return;
  const far = new Map<number, number>();
  for (const fid of v.farmsteads) {
    const hid = st.farmsteads[fid].household;
    if (hid === null || st.households[hid].dissolved) continue;
    for (const k of kinHouseholds(st, st.households[hid])) {
      VB.count.trailKin++;
      const u = st.farmsteads[st.households[k].farmstead].village;
      if (u === v.id || far.has(u) || coming.has(u)) continue;
      const h = hoursBetween(st, v.id, u);
      if (h > SETTLE.hours && h < Infinity) far.set(u, h);
    }
  }
  const order = [...far].sort((x, y) => x[1] - y[1] || x[0] - y[0]);
  const others = order.splice(1),
    turn = others.length ? Math.floor(st.t / DAY) % others.length : 0;
  for (const [u] of [...order, ...others.slice(turn), ...others.slice(0, turn)].slice(0, TRAIL_TRIES)) {
    const to = st.villages[u].center,
      steps = Trails.trailSteps(st, v.center, to);
    if (!steps || !steps.length) continue;
    issue(st, { actor: a, verb: 'blaze', target: null, args: { from: v.center, to, village: v.id }, source: 'pawn' });
    return;
  }
}
// ---- the well a pawn's household draws at, for the page (gradual wear, Kim 14 Dec): its silt, and the one act that keeps it ----
// The well of pawn's household: its farm's own (dug once), else its village's; null with none. {tile, village (true: the village's),
// silt (0 whole, 1 silted up), dry (silted up: no water), due (silted to its row's `mend`, half: the alert's warning), act (maintain:
// the upkeep act of every building; rebuild: one silted up, dug again where it stood), cmd (the command), why (why the pawn may not
// give it now, or null)}. A few reads; nothing searched.
function wellCare(st: State, pawn: number) {
  const h = st.pawns[pawn].household,
    hh = h === null ? null : st.households[h],
    f = hh && hh.farmstead !== null ? st.farmsteads[hh.farmstead] : null;
  if (!hh || !f) return null;
  const v = st.villages[f.village],
    own = Records.ofFarm(st, f, 'well'),
    fac = own || (v ? Green.wellOf(st, v) : null);
  if (!fac) return null;
  const village = fac !== own,
    dry = fac.built === null,
    silt = siltOf(st, fac),
    mend = belongingOf(fac.kind)?.mend ?? Facilities.FACILITIES.mend,
    cmd: Command = !dry
      ? { actor: pawn, verb: 'upkeep', target: fac.id, args: {}, source: 'player' }
      : village
        ? { actor: pawn, verb: 'digWell', target: v.id, args: {}, source: 'player' }
        : { actor: pawn, verb: 'project', target: hh.id, args: { what: 'well' }, source: 'player' };
  return {
    tile: village ? fac.tile : f.house,
    village,
    silt,
    dry,
    due: dry || 1 - silt < mend,
    act: dry ? 'rebuild' : 'maintain',
    cmd,
    why: refusal(st, cmd),
  };
}
const X_PAGE = ['greenWhy', 'wellWhy', 'wellCare'] as const;
export {
  X_PAGE as PAGE,
  greenWhy,
  wellWhy,
  wellCare,
  MAX_ROUTINES,
  rankRoutines,
  chooseRoutines,
  routinesWhy,
  setRoutines,
  routineAsks,
  founded,
  actorFor,
  editWhy,
  editRoutine,
  routineWhy,
  stepOf,
  owns,
  nextCall,
};

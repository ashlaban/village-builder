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
import { agentOf, agentWhy, actsWaiting } from './questions.ts';
import { log, fullName, settlement, unplanned } from './records.ts';
import * as Stores from './stores.ts';
import { seedNeed } from './hunger.ts';
import * as Tar from './tar.ts';
import * as Green from './green.ts';
import * as Workdays from './workdays.ts';
import * as Commons from './commons.ts';
import { makeProject } from './projectplans.ts';
import type { ProjectSpec } from './projectplans.ts';
import * as Facilities from './facilities.ts';
import * as Days from './days.ts';
import { fenceCondition, belongingOf } from './belongings.ts';
import * as Records from './facilityrecords.ts';
import { siltOf } from './wells.ts';
import type { Command } from '../types.ts';
// The data of the events this module emits (sim/events), declared beside their emits (a field's type is the subscribers' contract).
declare module './events.ts' {
  interface EventData {
    routinesReviewed: { plan: VillagePlan; v: Village; a: number };
    workdayCalled: { v: Village; actor: number; days: number; day: number };
  }
}
// it chooses, the founders' first choice, the meeting's verb that sets them, and the steps the village's review takes for them, each
// by its alderman at home (VB-673: the green's project and a common field's, verb layOut; the work day's call; the tar pit's charge), and
// the common fields' seed

const SEED_CROP = 'barley',
  SEED = Stores.grainGood(SEED_CROP);

// @state plan.routinesBy, routinesYear: kept with plan.routines
// @state plan.routines (a village's; VB-257): the keys of VILLAGE_ROUTINES the village does this year, at most MAX_ROUTINES, each a source
//   of the village's tasks (sim/jobs asks only their kinds); plan.routinesBy: how they were set, 'founded' (the founders' choice, until
//   the first meeting), 'meeting' (the meeting decided), or, when it did not decide, its culture's practice noDecision ('nothing',
//   'asLastYear'); plan.routinesYear: the year of cal they were set. Written only by setRoutines, through the meeting's verb.
// The village work a meeting may choose from, in the order it is weighed: each routine names the kinds it is the source of (asked at
// the village's review, sim/jobs), whether the village has that work this year, and how much it weighs at the meeting (`need`, a
// stand-in for the voices' support until slice 5's Decisions, VB-313). The fence's stretches are the first; founding the village (VB-058),
// a common field (VB-100) and work days (VB-120) add theirs.
// A village routine: its words, the kinds it is the source of, whether the village has that work this year, and its weight at the meeting.
type VillageRoutine = {
  label: string;
  kinds: readonly string[];
  available: (st: State, v: Village) => boolean;
  need: (st: State, v: Village) => number;
  meeting?: boolean;
  together?: boolean;
  common?: boolean;
};
const VILLAGE_ROUTINES: Readonly<Record<string, VillageRoutine>> = Object.freeze({
  fence: Object.freeze({
    label: 'Keeping the village fence',
    kinds: Object.freeze(['mend']),
    available: (st: State, v: Village) => v.fence.length > 0,
    need: (st: State, v: Village) => {
      let n = 0;
      for (const s of v.fence) n += 1 - fenceCondition(st, s);
      return n;
    },
  }),
  // found the village (Kim, 2 Dec: the meeting chooses to found the village, not "the green and well"): its green laid out and cleared
  // (VB-058), while the village has two or more occupied farms and no green, or its green is under way; weighed by the farms that would
  // gather there. Its well is the alderman's own order once the green is cleared (sim/green wellProject, digWell below)
  found: Object.freeze({
    label: 'Found the village',
    kinds: Object.freeze(['green']),
    available: (st: State, v: Village) => Green.wanted(st, v),
    need: (st: State, v: Village) => Green.houses(st, v).length,
  }),
  // work days (VB-120): while the village has a fence to close; weighed, as the green, by the farms that would turn out. Set only by a
  // meeting, for the coming year (Kim, 10 Nov): the founders' first routines hold none
  workdays: Object.freeze({
    label: 'Work days at the fence and the commons',
    meeting: true,
    together: true, // its days fall on the one date the alderman names (sim/workdays, VB-1768)
    kinds: Object.freeze(['workfence', 'workclear']),
    available: (st: State, v: Village) => Workdays.wanted(st, v),
    need: (st: State, v: Village) => Green.houses(st, v).length,
  }),
  // a common field (VB-100; Kim, 10 Nov): while the village has common fields to work, one under way, or would make one (sim/commons:
  // three or more farms, its store short, meadow near the green); weighed, as the green, by its farms. Set only by a meeting. Its jobs
  // are posted by one shared rule (sim/kinds' commonWork), which asks the routine itself
  commons: Object.freeze({
    label: 'A common field for the village store',
    meeting: true,
    common: true, // its tasks: the village's on its common fields
    kinds: Object.freeze([]),
    available: (st: State, v: Village) => Commons.available(st, v),
    need: (st: State, v: Village) => Green.houses(st, v).length,
  }),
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
  plan.routines = [...list];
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
  const list = plan.routines;
  for (let i = 0; i < list.length; i++) if (VILLAGE_ROUTINES[list[i]].kinds.includes(k)) return true;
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
// ---- what the meeting decided, carried out by the alderman (VB-673): the routines are the meeting's decision (plan.routines, plain data
// set by its verb below); at the village's review its alderman, at home, begins the work they hold, each by a verb whose actor he is. With
// no alderman, or one away, nothing of the village's is begun and the act waits for a later review. The played pawn as alderman has the
// same verbs; while it is unplanned its own rule begins nothing ----
// The project a routine lays out for village v now, or null: founding's green (sim/green, VB-058), a common field (sim/commons, VB-100);
// `name`, what it lays out, as a refusal says it.
type Layout = {
  name: string;
  project: (st: State, v: Village, at?: number) => ProjectSpec | null; // at: a tile the alderman names (the green), else -1
  made: (st: State, v: Village, plan: ProjectPlan) => void;
};
const LAYOUTS: Record<string, Layout> = {
  found: {
    name: 'green',
    project: (st: State, v: Village, at = -1) => Green.greenProject(st, v, at),
    made: (st: State, v: Village, plan: ProjectPlan) => Green.laidOut(st, v, plan),
  },
  commons: {
    name: 'common field',
    project: (st: State, v: Village) => Commons.project(st, v),
    made: (st: State, v: Village, plan: ProjectPlan) => Commons.begun(st, v, plan),
  },
};
// Why the actor may not act for village `vid` on routine `what`, or null: he is its alderman, at home, and its meeting chose the routine.
function routineWhy(st: State, c: CommandOf<'layOut'>, what: string) {
  const vid = c.target,
    plan = Number.isInteger(vid) ? st.plans.villages.get(vid) : undefined;
  if (!plan) return `village ${vid} has no plan`;
  return (
    agentWhy(st, vid, c.actor) ||
    (plan.routines.includes(what) ? null : `the meeting of ${st.villages[vid].name} did not choose the ${what}`)
  );
}
// The arguments of this module's verbs (sim/commands), declared beside their handlers: rows of src/types.ts's VerbArgs.
declare module '../types.ts' {
  interface VerbArgs {
    callWorkday: { day?: any; of?: any };
    layOut: { what?: any; tile?: number };
    digWell: Record<string, never>;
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
    if (!LAYOUTS[what]) return `there is nothing to lay out called ${what}`;
    return (
      (what === 'found' && v && Green.wanted(st, v) ? agentWhy(st, c.target, c.actor) : routineWhy(st, c, what)) ||
      (LAYOUTS[what].project(st, v, at)
        ? null
        : `there is no ${LAYOUTS[what].name} to lay out ${at >= 0 ? `at ${at}` : `in village ${c.target}`}`)
    );
  },
  run: (st, c) => {
    const v = st.villages[c.target],
      L = LAYOUTS[c.args.what],
      spec = L.project(st, v, typeof c.args.tile === 'number' ? c.args.tile : -1);
    if (!spec) throw new Error(`layOut: ${v.name} has no ${LAYOUTS[c.args.what].name} to lay out`);
    const made = makeProject(st, 'village', v.id, spec);
    if (!made) return;
    L.made(st, v, made);
    const plan = st.plans.villages.get(v.id);
    if (plan && !plan.routines.includes(c.args.what)) plan.routines.push(c.args.what); // its work posted at the village's review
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
// digWell(village) (Kim, 2 Dec): the alderman orders the village's well dug on its green once the green is cleared, or its silted well
// rebuilt (sim/green wellProject): the village's own project, as a household's well is its head's; no meeting's routine asked.
register('digWell', {
  name: 'Dig the well',
  does: "The alderman orders the village's well dug or rebuilt.",
  check: (st, c) =>
    agentWhy(st, c.target, c.actor) ||
    (Green.wellProject(st, st.villages[c.target]) ? null : `village ${c.target} has no well to dig`),
  run: (st, c) => {
    const v = st.villages[c.target],
      spec = Green.wellProject(st, v);
    if (!spec) throw new Error(`digWell: ${v.name} has no well to dig`);
    const made = makeProject(st, 'village', v.id, spec);
    if (made) Green.wellBegun(st, v, made);
  },
});
// The pawn who acts for village v now by its own rule: its alderman, at home and planned (VB-673), or null.
const actorFor = (st: State, v: Village) => {
  const a = agentOf(st, v.id);
  return a !== null && !unplanned(st, a) ? a : null;
};
// A village's review while its routines hold founding and it has no green under way: its alderman lays out its green where a
// tile is found (sim/green, VB-058).
function greenStep(st: State, plan: VillagePlan, a: number) {
  if (!plan.routines.includes('found')) return;
  const v = st.villages[plan.holder.id];
  if (Green.greenProject(st, v))
    issue(st, { actor: a, verb: 'layOut', target: v.id, args: { what: 'found' }, source: 'pawn' });
}
// A village's review while its routines hold the commons (VB-100): its alderman lays out a common field where the village would make
// one (sim/commons); the village store holds back the seed of its common fields not yet sown, alderman or none (the store's own rule).
function commonsStep(st: State, plan: VillagePlan, a: number | null) {
  if (!plan.routines.includes('commons')) return;
  const v = st.villages[plan.holder.id];
  if (a !== null && Commons.project(st, v))
    issue(st, { actor: a, verb: 'layOut', target: v.id, args: { what: 'commons' }, source: 'pawn' });
  if (Commons.fieldsOf(v).length) Stores.reserve(st, v, plan, SEED, seedNeed(st, v, SEED_CROP), 'seed');
}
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
    (!plan.routines.includes('workdays')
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
function workdayStep(st: State, plan: VillagePlan, a: number) {
  if (!plan.routines.includes('workdays')) return;
  const v = st.villages[plan.holder.id],
    call = nextCall(st, v);
  if (call && call.at <= Math.floor(st.t / DAY))
    issue(st, { actor: a, verb: 'callWorkday', target: v.id, args: { day: call.day, of: call.of }, source: 'pawn' });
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
// A village's review: the steps of its routines (greenStep, commonsStep, workdayStep), taken by its alderman, and his charge of the
// tar pit to a household (sim/tar, VB-673).
function villageSteps(st: State, plan: VillagePlan) {
  const v = st.villages[plan.holder.id],
    a = actorFor(st, v);
  actsWaiting(st, v.id); // what the meeting decided while its alderman was away, carried out now he is back (VB-2130)
  if (a !== null) emit(st, 'routinesReviewed', { plan, v, a }); // the season's lots of its routines, and those done released (sim/levies, VB-1768)
  if (a !== null) greenStep(st, plan, a);
  if (a !== null && Green.wellProject(st, v))
    issue(st, { actor: a, verb: 'digWell', target: v.id, args: {}, source: 'pawn' });
  commonsStep(st, plan, a);
  if (a !== null) workdayStep(st, plan, a);
  if (a !== null) Tar.chargeStep(st, v, a);
  if (a !== null) Facilities.villageUpkeep(st, v, a); // its facilities' upkeep (VB-361)
  if (a !== null) trailStep(st, v, a);
}
VB.counter('trailKin', "Kin households read for a village's trail to its kin, at its review (sim/routines, VB-1494)");
// A village's trail to its kin (VB-1494; design.md, Moving to new land, Settling in steps): at the village's review its alderman, for the
// village, blazes a trail (verb blaze with `village`, sim/trails) to the nearest village it has kin in (parents, children, siblings of
// its households' members: sim/exchange kinHouseholds) that lies beyond a day there and back (more than SETTLE.hours by the villages'
// table) with wood with no path on the way; one trail at a time. Its tiles are the village's work, taken by its households as the
// village's other work (sim/day daysOf); not to a village already blazing its trail to this one. At most `TRAIL_TRIES` routes searched a
// review (sim/trails trailSteps).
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
  for (const [u] of order.slice(0, TRAIL_TRIES)) {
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
  VILLAGE_ROUTINES,
  MAX_ROUTINES,
  rankRoutines,
  chooseRoutines,
  routinesWhy,
  setRoutines,
  routineAsks,
  founded,
  villageSteps,
  routineWhy,
  stepOf,
  owns,
  nextCall,
};

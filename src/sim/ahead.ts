// @sys sim/ahead [derived]: a pawn's work laid ahead in time, the strip's engine for a pawn's today and days ahead (sim/strip; VB-1644's
import type { State, Job, ProjectPlan, Farmstead, HolderRef, HouseholdPlan, PawnTask } from '../types.ts';
import type { Cal } from './rules.ts';
import { DAY, WORK, cal } from './rules.ts';
import { says } from './methods.ts';
import { CROPS, ROTATIONS } from './crops.ts';
import { taskPlan as planOf } from './steps.ts';
import * as Water from './water.ts';
import { frostExpected } from './weather.ts';
import { WINDOWS, lastDay, doyOf, hoursOf, sowSpan, lostOf } from './windows.ts';
import { projectsOf } from './projects.ts';
import { AWAKE, SLEEP, owedBy } from './sleep.ts';
import { courseFor } from './rotations.ts';
import * as Camp from './camp.ts';
import { KINDS, GOALS, goalOf, goalSteps } from './kinds.ts';
import { allotted } from './fit.ts';
import { fodderAhead } from './byre.ts';
import { tileHere, walkHours } from './pose.ts';
import { carriesTo } from './doing.ts';
import { controlOf, waitsOf, asleepAt } from './controller.ts';
import { doneOf } from './progress.ts';
import { estimate, handsFor, homeLeg, legsHours, stepEstimate } from './estimate.ts';
import { workFor } from './opportunities.ts';
import { cause } from './reasons.ts';
import { listOf } from './daylist.ts';
import { routeHours } from './routes.ts';
//   agenda, VB-1647's plan laid into days, VB-1764): its queue laid end to end from now and the open work it may take, each with the hours
//   the looking pawn reckons it takes with the hands its household's day gives it (sim/estimate handsFor; principle "The future is
//   someone's estimate"), the deadline that presses (a field's sowing window, the frost the head expects, the haymaking window) and whether
//   it ends in time; for a step of a project making a field, the steps left before the field can be sown; and the pawn's plan (its own
//   steps, sim/steps; sim/controller nextOf) laid into today and the next two days by the feeder's rule (days, plan, owed, routine). A
//   view computed when the page asks: it writes nothing, draws nothing, and no simulation module reads it but the strip (tests/strip.js)

const LEN = WORK[1] - WORK[0];
// ---- time: work and walks are laid in working hours ----
// The game hour at which h working hours begun at t are spent: the hours outside WORK[0]..WORK[1] are skipped; Infinity for work that
// never begins or never ends. Closed form, no loop.
function after(t: number, h: number) {
  if (!Number.isFinite(t) || !Number.isFinite(h)) return Infinity;
  let day = Math.floor(t / DAY),
    hr = t - day * DAY;
  if (hr >= WORK[1]) {
    day++;
    hr = WORK[0];
  } else if (hr < WORK[0]) hr = WORK[0];
  if (!(h > 0)) return day * DAY + hr;
  const room = WORK[1] - hr;
  if (h <= room) return day * DAY + hr + h;
  const rest = h - room,
    days = Math.ceil(rest / LEN);
  return (day + days) * DAY + WORK[0] + (rest - (days - 1) * LEN);
}
// The end of work on the day `left` days from today (a window's last day).
const closeOf = (t: number, left: number) => (Math.floor(t / DAY) + left) * DAY + WORK[1];
// The walk from tile a to tile b by the route a pawn would take (sim/routes routeHours: the route cached, else searched and not kept), as
// the household's day reckons it; null for no tile. The crow's line at a meadow's pace read a walk through the woods at a tenth of what it
// takes, so the plan strip's tasks ran over (17 Dec).
function walk(st: State, a: number | null | undefined, b: number | null | undefined) {
  if (a === null || a === undefined || b === null || b === undefined || !(a >= 0) || !(b >= 0)) return null;
  return routeHours(st, a, b);
}
// ---- deadlines ----
// What presses at a task, a game hour and its words; the range of a piece of work's hours; how its end stands to its deadline.
type Deadline = { t: number; what: string };
type Range = { lo: number; mid: number; hi: number };
type Verdict = 'late' | 'tight' | 'in time';
// What a field-making step leads to (thenOf): the steps after it, the crop the field would take, its sowing's close and the verdict.
type Then = {
  steps: { kind: string; hours: Range; rough: boolean }[];
  crop: string;
  deadline: Deadline | null;
  verdict: Verdict | null;
  ends?: number;
};
// A task's entry, queued or open (entry), or as the layout puts it in the plan (layout's plan, with its steps left).
type Entry = {
  key: string | null;
  kind: string | null;
  site: number;
  hours: Range | null;
  walk: number;
  starts: number;
  ends: number;
  deadline: Deadline | null;
  verdict: Verdict | null;
  then: Then | null;
};
type PlanEntry = Omit<Entry, 'walk' | 'starts' | 'ends' | 'key' | 'kind'> & {
  key: string | null | undefined;
  kind: string;
  stands: boolean;
  starts: number | null;
  ends: number | null;
  step?: string | null;
  rough?: boolean;
  steps?: { kind: string; key: string | null | undefined; hours: Range; rough: boolean; from: number; what?: string }[];
};
type Sleep = { from: number; until: number } | null;
// What presses at job j, {t (game hour), what}, or null: the end of its season window (sim/windows): the sowing window of its field's
// crop for hoeing and sowing, the frost the head expects for reaping and carrying in (never this year's draw), the haymaking for mowing,
// the end of the household's hay for a slaughter.
// A field task's deadline is read only for a job on a field.
function deadlineOf(st: State, j: Job, c: Cal): Deadline | null {
  const W = WINDOWS[j.kind];
  if (!W || (W.by !== 'haymaking' && W.by !== 'hay' && !j.field)) return null;
  const last = lastDay(st, j, c);
  if (last === null || last < doyOf(c)) return null;
  const what =
    W.by === 'frost'
      ? j.field && lostOf(j.field.crop)
        ? `the day the ${j.field.crop} is lost standing`
        : 'the frost'
      : W.by === 'sowing'
        ? `the end of the ${j.field.crop} sowing`
        : W.by === 'hay'
          ? 'the end of the hay'
          : 'the end of haymaking';
  return { t: closeOf(st.t, last - doyOf(c)), what };
}
// `late` when the middle of the range ends past the deadline, `tight` when its top does, else `in time`; null with no deadline.
const verdict = (d: Deadline | null, mid: number, hi: number): Verdict | null =>
  !d ? null : mid > d.t ? 'late' : hi > d.t ? 'tight' : 'in time';
// ---- what a step leads to ----
// A pseudo task of kind k and `hours`, for the pawn's estimate of a step whose job is not posted (nothing of it is done).
// The pseudo task's shape: a posted job's fields the estimate reads, and the farm and site of a kind drawn at the water (routineJob).
type Pseudo = Pick<Job, 'key' | 'kind' | 'done' | 'claims'> & {
  hours: number;
  owner: { type: 'household'; id: number | null }; // none for a pawn of no household
  farm?: Farmstead;
  site?: number;
};
const step = (kind: string, hours: number, hid: number | null): Pseudo => ({
  key: `${kind}:agenda`,
  kind,
  hours,
  done: 0,
  claims: [],
  owner: { type: 'household', id: hid },
});
// For job j, a step of household hid's project making a field: {steps: [{kind, hours, rough}] (the steps after it, then the hoeing and
// the sowing of the crop the new field would take, whose jobs are not posted: estimated at the crop's hours, rough), crop, deadline (the
// close of its next sowing window), verdict (of the whole chain, from j's end)}; else null.
function thenOf(
  st: State,
  id: number,
  j: Job,
  hid: number,
  from: number,
  fromHi: number,
  who: number | null = id,
): Then | null {
  if (!j.owner || j.owner.type !== 'household') return null;
  const plan = projectsOf(st, 'household', hid).find((p: ProjectPlan) => {
    const s = p.steps[p.open];
    return p.what === 'field' && s && s.kind === j.kind && s.place === j.site;
  });
  if (!plan) return null;
  const hh = st.households[hid],
    f = hh.farmstead === null ? null : st.farmsteads[hh.farmstead];
  const { key, i } = courseFor(st, f ? f.fields : [], hh),
    crop = ROTATIONS[key].courses[i],
    C = CROPS[crop];
  const steps: Then['steps'] = [],
    lay = (s: { hours: Range }, mid: number, hi: number) => [after(mid, s.hours.mid), after(hi, s.hours.hi)];
  let [mid, hi] = [from, fromHi];
  for (const s of plan.steps.slice(plan.open + 1)) {
    const e = estimate(st, who, step(s.kind, s.hours, hid), [id]);
    steps.push({ kind: s.kind, hours: { lo: e.lo, mid: e.mid, hi: e.hi }, rough: false });
    [mid, hi] = lay(steps[steps.length - 1], mid, hi);
  }
  if (C.fallow || !C.sow) return { steps, crop, deadline: null, verdict: null };
  // the window this year, else the next: it opens on its first day (the thaw, a draw, is not reckoned) and closes with its last
  const span = sowSpan(crop, st.w, j.site);
  if (span === null) throw new Error(`thenOf: ${crop} sows and has no window`);
  const win = hoursOf(st, span);
  [mid, hi] = [Math.max(mid, win.opens), Math.max(hi, win.opens)];
  for (const k of ['plow', 'sow'] as const) {
    const e = estimate(st, who, step(k, C.hours[k], hid), [id]);
    steps.push({ kind: k, hours: { lo: e.lo, mid: e.mid, hi: e.hi }, rough: true });
    [mid, hi] = lay(steps[steps.length - 1], mid, hi);
  }
  const deadline = { t: win.close, what: `the end of the ${crop} sowing${win.later ? ' next year' : ''}` };
  return { steps, crop, deadline, ends: mid, verdict: verdict(deadline, mid, hi) };
}
// ---- the entries ----
// The entry for job j begun at game hour `starts` from tile `at`: its key, kind, tile, hours, walk, starts and ends, deadline, verdict,
// then. By pawn who's estimate (the pawn itself by default), with the hands the pawn's household's day gives j (VB-1764).
function entry(
  st: State,
  id: number,
  j: Job,
  at: number | null,
  starts: number,
  c: Cal,
  who: number | null = id,
): Entry & { hours: Range } {
  const e = estimate(st, who, j, handsFor(st, j, id)),
    w = walk(st, at, j.site) ?? 0,
    ends = after(starts, w + e.mid),
    endsHi = after(starts, w + e.hi),
    deadline = deadlineOf(st, j, c);
  return {
    key: j.key,
    kind: j.kind,
    site: j.site ?? -1,
    hours: { lo: e.lo, mid: e.mid, hi: e.hi },
    walk: w,
    starts,
    ends,
    deadline,
    verdict: verdict(deadline, ends, endsHi),
    then: thenOf(st, id, j, j.owner && j.owner.id, ends, endsHi, who),
  };
}
// ---- the plan laid into days (VB-1647): the feeder's rule (sim/controller nextOf, sim/player feed) followed forward in time ----
const NDAYS = 3, // today and the next two
  BEYOND = 30; // days a task's end is still sought past them, for its verdict
// The next game hour from t (t itself included) at which the day's clock reads h.
const nextAt = (t: number, h: number) => {
  const u = Math.floor(t / DAY) * DAY + h;
  return u >= t ? u : u + DAY;
};
// The game hour h awake hours begun at t are spent, the sleeping hours s skipped (any 24 hours hold the same awake hours).
function past(t: number, h: number, s: Sleep) {
  if (!Number.isFinite(h) || !Number.isFinite(t)) return Infinity;
  if (!s) return t + h;
  const A = 24 - ((s.until - s.from + 24) % 24),
    full = Math.floor(h / A);
  t += full * DAY;
  h -= full * A;
  for (let i = 0; i < 4 && h > 1e-9; i++) {
    if (asleepAt(s, t - Math.floor(t / DAY) * DAY)) t = nextAt(t, s.until);
    const room = nextAt(t + 1e-9, s.from) - t;
    if (h <= room) return t + h;
    h -= room;
    t += room;
  }
  return t + h;
}
// A piece of work at job j begun at tile `at` (null: under way, already there), for a pawn of home `home`: its walk there, its work at
// the pawn's own estimate (e), the walk home of a kind that carries home (a water trip's both ways, as sim/day counts it), and the tile
// it ends on.
function piece(st: State, id: number, j: Job | Pseudo, at: number | null, home: number, who: number | null = id) {
  const T = says(KINDS[j.kind], 'trip'), // its method's go step's (VB-1821)
    e = estimate(st, who, j, handsFor(st, j, id)),
    trip = at !== null && T && j.farm ? T(st, j) : 0,
    w = at === null || trip > 0 ? 0 : (walk(st, at, j.site) ?? 0),
    carries = carriesTo(j.kind) !== null, // a kind whose method sets a load down (VB-1820: not a field `back`)
    back = trip > 0 ? trip : carries ? (walk(st, j.site, home) ?? 0) : 0;
  return { e, w, back, hours: w + e.mid + back, ends: carries && home >= 0 ? home : (j.site ?? at) };
}
// The job of kind k posted for household hid (a household's jobs, a few tens), or null.
function postedJob(st: State, hid: number | null, k: string) {
  const js = hid === null ? null : st.jobsBy.get(`household:${hid}`);
  if (js) for (const j of js) if (j.kind === k) return j;
  return null;
}
// The job of routine kind k, or where none is posted a step of the kind's hours, at the household's water for a kind drawn there.
function routineJob(st: State, hid: number | null, k: string) {
  const j = postedJob(st, hid, k),
    f = hid === null || st.households[hid].farmstead === null ? null : st.farmsteads[st.households[hid].farmstead],
    // VB-1670: a house just moved has its water found on its first morning (sim/water find): the agenda reads where it will be, and a
    // job posted at the water of the house before it moved is not the days' to come
    water =
      f && (KINDS[k].at || []).includes('water')
        ? f.water || Water.source(st.w, f.house, st.villages[f.village])
        : null;
  if (j && !(water && j.site !== water.tile)) return j;
  const s = step(k, KINDS[k].hours ?? 0, hid);
  if (water && f) Object.assign(s, { farm: f.water ? f : { ...f, water }, site: water.tile });
  return s;
}
// A segment of a day's agenda: its hours, what fills it (sleep, routine, task, queue, free), its kind, its job's key and its tile.
type Segment = {
  from: number;
  to: number;
  what: string;
  kind: string | null;
  key: string | null | undefined;
  site: number;
};
// A part of a task's work as the agenda lays it (goalParts): its kind, its job's key (null while not posted), the estimate, rough (not
// posted), the hour it may begin, and a trip of the move's hours.
type Part = {
  kind: string;
  key: string | null | undefined;
  e: { lo: number; mid: number; hi: number };
  rough: boolean;
  from: number;
  trip?: number;
  what?: string;
};
// A task at a tile's steps left (sim/kinds goalSteps; VB-1649, VB-1650) as parts of its work: {kind, key (its job's, null while
// not posted), e (the pawn's estimate: of the job posted, else of the step's hours; a carrying's by its loads), rough (not posted), from
// (the hour it may begin: a step not posted at its window's opening, or when its crop is expected ripe, its hay dry)}; with its
// goal kind's deadline (`frost`: the autumn day of the frost the head expects).
// The hands a task given to the members `named` is reckoned with for a job of kind k: they, as many as work one job of the kind at once
// (KINDS' hands); Kim, 2 Dec: the estimate shortened by the hands given it.
const handsOn = (named: number[], k: string) => named.slice(0, Math.max(1, (KINDS[k] && KINDS[k].hands) || 1));
function goalParts(
  st: State,
  id: number,
  hid: number | null,
  tk: Pick<PawnTask, 'kind' | 'site'>,
  frost: number | null,
  who: number | null = id,
  named: number[] = [],
) {
  const s = goalSteps(st, hid, tk.kind, tk.site, tk);
  if (!s) return { parts: [], deadline: null };
  const on = s.where.fd ? { field: s.where.fd, farm: s.where.f } : null; // a field's step, whose normal hours are its crop's
  const parts = s.steps.map((x) => {
    // VB-1670: a trip of the move, its walks by the way's route (sim/camp moveTrips), laid whole: it is not left for the sleeping hours
    if (x.trip) {
      const one = x.trip.go + x.trip.lift + x.trip.back;
      return {
        kind: x.kind,
        key: x.job ? x.job.key : null,
        e: { lo: one * x.n, mid: one * x.n, hi: one * x.n },
        rough: !x.job,
        from: x.job ? -Infinity : x.from,
        trip: one,
        what: x.what,
      };
    }
    // its work and its walks home laden, as the menu reckons it (sim/estimate stepEstimate)
    const e = stepEstimate(
      st,
      who,
      hid,
      tk.site,
      x,
      on,
      named.length ? handsOn(named, x.kind) : x.job ? handsFor(st, x.job, id) : [id],
    );
    return {
      kind: x.kind,
      key: x.job ? x.job.key : null,
      e,
      rough: !x.job,
      from: x.job ? -Infinity : x.from,
      what: x.what,
    };
  });
  return { parts, deadline: GOALS[tk.kind].deadline(st, hid, s.where, frost) };
}
// A task by key of pawn id's plan as the layout takes it: its one part (its job's, by the estimate of `who`, with the hands it is given),
// the hours of it left, and its entry not yet laid.
function keyTask(st: State, id: number, who: number | null, tk: PawnTask, nm: number[], barred: boolean, c: Cal) {
  const j = tk.key === undefined ? undefined : st.jobs.get(tk.key),
    w = j ? estimate(st, who, j, nm.length ? handsOn(nm, j.kind) : handsFor(st, j, id)) : null,
    back = j ? legsHours(homeLeg(st, j, routeHours)) : 0, // its walks home laden, as goalParts
    e = w ? { ...w, lo: w.lo + back, mid: w.mid + back, hi: w.hi + back } : null,
    entry: PlanEntry = {
      key: tk.key,
      kind: tk.kind,
      site: tk.site,
      stands: !!j,
      hours: e ? { lo: e.lo, mid: e.mid, hi: e.hi } : null,
      starts: null,
      ends: null,
      deadline: j ? deadlineOf(st, j, c) : null,
      verdict: null,
      then: null,
    };
  const parts: Part[] = e ? [{ kind: tk.kind, key: tk.key, e, rough: false, from: barred ? Infinity : -Infinity }] : [];
  return { parts, mid: e ? e.mid : 0, entry };
}
// A part of a task at a tile as its entry's step: its kind, job key, hours and estimate, the hour it may begin and what it waits for then
// (the haymaking): read by the plan strip's list of the task's steps (page/ui2lpop).
const stepOfPart = (x: Part) => ({
  kind: x.kind,
  key: x.key,
  hours: { lo: x.e.lo, mid: x.e.mid, hi: x.e.hi },
  rough: x.rough,
  from: x.from,
  what: x.what,
});
// Whom pawn id's plan pp gives task i to (its step's who, empty for none), and whether to others only: a task given to members is
// reckoned with their hands; one given to others only is theirs, laid beside the pawn's own days, not in them (Kim, 2 Dec: a lane each):
// refused to the pawn (sim/controller ownCmd), yet not barred from the layout as a task its verb refuses is (VB-1651).
function givenTo(pp: ReturnType<typeof planOf>, id: number) {
  const named = (i: number) => (pp && pp.steps[i] ? pp.steps[i].who : []);
  return { named, away: (i: number) => named(i).length > 0 && !named(i).includes(id) };
}
// How a layout counts time: `listed` the game hour of h hours from now in a member's list, `opens` the hour a part opening at `from` is
// begun on, `work` the end of h hours of work begun at t. The two layouts below differ in it.
type LayClock = {
  listed: (h: number) => number;
  opens: (from: number) => number;
  work: (t: number, h: number) => number;
};
type DayList = ReturnType<typeof listOf>;
// The rows of a household's members in one layout, as `who` reckons them, tasks laid on each after its list of the household's day (that
// of the plan hpOf gives for the member): the list (null for none, or for null, the row of the work no member is given), the hour the
// row is free from, and its being taken until `until`.
function memberRows(
  st: State,
  who: number | null,
  hpOf: (m: number) => HouseholdPlan | null | undefined,
  listed: LayClock['listed'],
) {
  const lists = new Map<number, DayList | null>(),
    turn = new Map<number | null, number>();
  const list = (m: number | null) => {
    if (m === null) return null;
    if (!lists.has(m)) {
      const hp = st.pawns[m] ? hpOf(m) : null,
        day = hp ? hp.day : null;
      lists.set(m, hp && day && day.lists[m] ? listOf(st, day, hp.head ? hp.head.pawn : null, who, m) : null);
    }
    return lists.get(m) ?? null;
  };
  const freeAfterList = (m: number | null) => {
    const last = list(m)?.entries.at(-1);
    return last ? listed(last.end.mid) : st.t;
  };
  const free = (m: number | null) => turn.get(m) ?? freeAfterList(m);
  return { list, free, take: (m: number | null, until: number) => turn.set(m, Math.max(until, free(m))) };
}
// A task's starts and ends on a member's row, free from `free`. Laid today by the member's list L: from its first part there to its last (a
// task broken off for a chore's hours held goes on after it: sim/daylist layAround), its parts not in the list (a sowing not posted yet)
// after them; else after the list. Each part waits for its own opening. `beyond`: whether any part was laid beyond the list.
function layOnRow(parts: Part[], L: DayList | null, free: number, clock: LayClock) {
  const keys = new Set(parts.flatMap((x) => (x.key ? [x.key] : []))),
    laid = L ? L.entries.filter((x) => keys.has(x.key)) : [],
    inList = new Set(laid.map((x) => x.key)),
    beyond = parts.filter((P) => !inList.has(P.key ?? ''));
  let u = laid.length ? clock.listed(laid[laid.length - 1].end.mid) : Math.max(free, clock.opens(parts[0].from));
  const starts = laid.length ? clock.listed(laid[0].start.mid) : u;
  for (const P of beyond) u = clock.work(Math.max(u, P.from), P.e.mid);
  return { starts, ends: u, beyond: beyond.length > 0 };
}
// The tasks given to others only (layout's `away`), as `who` reckons them: where the household's day gives the first named member a task,
// it is laid where that member's list puts it (sim/daylist; Kim, 3 Dec: one timetable, so that the plan and the day never disagree);
// the rest are laid end to end for each after its list, by the order of the plan; their starts and ends written on the plan's entries.
// Time is counted past the planning pawn's sleeping hours, and every member named is taken until the task ends, also by one that never
// does.
function layAway(
  st: State,
  entries: PlanEntry[],
  parts: Part[][],
  named: (i: number) => number[],
  away: (i: number) => boolean,
  barred: boolean[],
  sl: Sleep,
  who: number | null,
) {
  const clock: LayClock = {
    listed: (h) => past(st.t, h, sl),
    opens: (from) => from,
    work: (t, h) => past(t, h, sl),
  };
  // a member's list is that of its own household today, though the task was given to it in another
  const hpOf = (m: number) => {
    const hid = st.pawns[m].household;
    return hid === null ? null : st.plans.households.get(hid);
  };
  const rows = memberRows(st, who, hpOf, clock.listed);
  for (let i = 0; i < entries.length; i++) {
    const E = entries[i];
    if (!away(i) || barred[i] || E.hours === null || !parts[i].length) continue;
    const m = named(i)[0],
      { starts, ends, beyond } = layOnRow(parts[i], rows.list(m), rows.free(m), clock);
    E.starts = starts;
    E.ends = ends;
    if (beyond) for (const n of named(i)) rows.take(n, ends); // else all in today's list: the member's time is its list's
  }
}
// A household's plan as its head sets it, automatic behaviour on (Kim, 14 Dec: every task of the plan laid at its planned start, for
// its expected hours, automatic or not): each task on the member the page's strip draws it for, its step's first named, else the member
// whose list of the household's day is given hours of it (as page/ui2ahead laneFor reads it); laid where that list puts it today (one
// timetable with the day, as layAway), else end to end after the member's list in the plan's order, in working hours (sim/rules WORK:
// the household's members keep no sleeping hours of a plan of their own). A task no member is given yet is laid end to end from now on
// a row of its own, in the plan's order: when it would be done if one pair of hands took the unassigned work in turn. Only the row's
// member is taken until the task ends. A task with no hours reckoned (its job not posted) is left unlaid.
function layHousehold(
  st: State,
  id: number,
  entries: PlanEntry[],
  parts: Part[][],
  named: (i: number) => number[],
  who: number | null,
) {
  const hid = st.pawns[id].household,
    hp = hid === null ? null : st.plans.households.get(hid),
    day = hp ? hp.day : null;
  const clock: LayClock = {
    listed: (h) => st.t + h,
    opens: (from) => (Number.isFinite(from) ? after(from, 0) : st.t), // one that never begins still starts on its row's free hour
    work: after,
  };
  const rows = memberRows(st, who, () => hp, clock.listed);
  // the member given hours of key in the day's lists (a key kept for later, or its fit below nothing, is not given)
  const memberGiven = (key: string | null | undefined) => {
    if (!day || !day.lists || !day.hours || key === null || key === undefined) return null;
    for (const k of Object.keys(day.lists)) {
      const m = Number(k),
        i = day.lists[m].indexOf(key);
      if (i < 0 || !st.pawns[m] || st.pawns[m].died !== null) continue;
      if (day.hours[m][i] > 0 && !(day.fits && day.fits[m][i] !== null && day.fits[m][i] < 0)) return m;
    }
    return null;
  };
  for (let i = 0; i < entries.length; i++) {
    const E = entries[i];
    if (E.hours === null || !parts[i].length || E.starts !== null) continue;
    const by = named(i)[0] ?? parts[i].map((x) => memberGiven(x.key)).find((m) => m !== null) ?? null,
      { starts, ends, beyond } = layOnRow(parts[i], rows.list(by), rows.free(by), clock);
    E.starts = starts;
    E.ends = ends;
    E.verdict = verdict(E.deadline, ends, after(ends, E.hours.hi - E.hours.mid));
    // all in today's list: the member's time is its list's; one that never ends (a crop that will not ripen) holds up no other
    if (beyond && Number.isFinite(ends)) rows.take(by, ends);
  }
}
// The plan laid from now: {days (NDAYS lists of segments {from, to, what, kind, key, site}; a task at a tile's by the kind and key of
// its step), plan (each task's entry where the layout puts it; a task at a tile's with its steps left, as `then` lays a project's), owed (the
// hours of sleep owed at each day's end), routine ([{kind, hours}]: a day's work of each routine kind, from home)}.
// Hand-queued commands first, end to end; then, the plan followed (automatic behaviour off), the sleeping hours, the routine once a day
// in order (a kind with no job posted now waits for its window; on the days after, a kind with a window is taken from its opening, one
// without from the day's start if a job of it is posted now), the tasks in order, broken off at the sleeping hour; else free.
// Bounded by the queue, the plan's length and the days laid (at most NDAYS + BEYOND).
// What member's time at t is already set to, sleep or one of its household's tasks for it, each laid whole ({what, from, to, kind, key,
// site}; at), and when its own work begun at t must stop (stop: bedtime or the next such task). The household's tasks are those of its
// list of the household's day (Kim, 4 Dec: the household's plan sets them; the member's own plan fills the time between); blocks in order.
function fixedAt(sl: Sleep | null, blocks: ReturnType<typeof dayBlocks>, home: number) {
  let bi = 0;
  const next = (t: number) => {
    while (bi < blocks.length && blocks[bi].to <= t + 1e-9) bi++;
    return bi < blocks.length ? blocks[bi] : null;
  };
  const at = (t: number) => {
    const h = t - Math.floor(t / DAY) * DAY;
    if (sl && asleepAt(sl, h))
      return { what: 'sleep' as const, to: nextAt(t, sl.until), kind: null, key: null, site: home };
    const B = next(t);
    return B && B.from <= t + 1e-9 ? { what: 'day' as const, ...B } : null;
  };
  const stop = (t: number) => {
    const B = next(t);
    return Math.min(sl ? nextAt(t + 1e-9, sl.from) : Infinity, B ? B.from : Infinity);
  };
  return { at, stop };
}
// The blocks of member id's list of its household's day laid from now (sim/daylist listOf), as pawn `who` reckons them: {from, to (game
// hours), kind, key, site}, in order, for a member who plans for itself and is not its household's head; the entries that are its own
// plan's tasks or routine kinds are its own and left out ([] for a head, or with no list).
function dayBlocks(st: State, id: number, who: number | null, pp: NonNullable<ReturnType<typeof planOf>>) {
  const hid = st.pawns[id].household,
    hh = hid === null ? null : st.households[hid],
    hp = hid === null ? null : st.plans.households.get(hid),
    day = hp ? hp.day : null;
  if (!hh || hh.holder === id || !day || !day.lists[id]) return [];
  const L = listOf(st, day, hp && hp.head ? hp.head.pawn : null, who, id),
    mine = (kind: string, key: string, site: number) =>
      pp.routine.includes(kind) || pp.tasks.some((t) => t.key === key || (t.site === site && t.kind === kind));
  return L.entries
    .filter((e) => e.end.mid > e.start.mid && !mine(e.kind, e.key, e.site))
    .map((e) => ({ from: st.t + e.start.mid, to: st.t + e.end.mid, kind: e.kind, key: e.key, site: e.site }));
}
// A day's work of each kind of plan pp's routine, as `who` reckons it for pawn id begun from home (or from tile `at` with none):
// [{kind, hours}] (layout's `routine`).
function routineHours(
  st: State,
  id: number,
  pp: ReturnType<typeof planOf>,
  home: number,
  at: number | null,
  who: number | null,
) {
  const hid = st.pawns[id].household;
  return (pp ? pp.routine : []).map((k) => ({
    kind: k,
    hours: piece(st, id, routineJob(st, hid, k), home >= 0 ? home : at, home, who).hours,
  }));
}
// The daily kinds laid as routine kinds besides pawn id's own routine: the foddering a head on its own plan takes each morning of the
// stall season when no member of its household's day is there to (sim/controller vitalJob: a daily task left unmanned), its herds
// standing away counted (a move's landing, sim/byre fodderAhead).
function vitalKinds(st: State, id: number, routine: string[]) {
  const hid = st.pawns[id].household,
    hh = hid === null ? null : st.households[hid];
  if (!hh || hh.holder !== id || routine.includes('fodder') || !(fodderAhead(st, hh, cal(st.t)) > 0)) return [];
  return hh.members.some((m) => m !== id && st.pawns[m].died === null && allotted(st, st.pawns[m])) ? [] : ['fodder'];
}
// When each routine kind of `daily` may be taken on day d, for household hid's member laying its days from now: today, posted now or at
// its window's opening later today; after, as said above.
function opensOf(st: State, hid: number | null, daily: string[]) {
  const posted = new Set(daily.filter((k) => postedJob(st, hid, k))),
    d0 = Math.floor(st.t / DAY),
    c = cal(st.t);
  return (k: string, d: number) => {
    const w = KINDS[k].window;
    if (d === d0) return posted.has(k) ? st.t : w && c.hour < w.from ? d * DAY + w.from : Infinity;
    return w ? d * DAY + w.from : posted.has(k) ? d * DAY : Infinity;
  };
}
// A routine kind worked on a stock (KINDS stock: threshing the barn's sheaves; Kim, 11 Dec 2026: on in a new hand plan) is laid by its
// posted job's hours left, once over the days, and not at all while none is posted: the playtest of 12 Dec saw a 3½-day Plant laid from
// winter to autumn behind a 30-hour threshing laid afresh every day. The hours left of each such kind of `daily`.
function stockLeft(st: State, hid: number | null, daily: string[]) {
  const out = new Map<string, number>();
  for (const k of daily)
    if (KINDS[k].stock) {
      const j = postedJob(st, hid, k),
        hours = j ? (j.hours ?? KINDS[k].hours ?? 0) : 0;
      out.set(k, j ? Math.max(0, hours - doneOf(st, j as Job, hours)) : 0);
    }
  return out;
}
function layout(st: State, id: number, entries: Entry[], who: number | null = id) {
  const a = st.agents[id],
    pp = planOf(st, id),
    ctl = controlOf(st, id),
    followed = !!pp && !ctl.auto,
    hid = st.pawns[id].household,
    hh = hid === null ? null : st.households[hid],
    home = (hh && hh.farmstead !== null ? st.farmsteads[hh.farmstead].house : -1) ?? -1,
    d0 = Math.floor(st.t / DAY),
    end = (d0 + NDAYS) * DAY,
    far = end + BEYOND * DAY,
    sl = followed ? pp.sleep : null,
    { named, away } = givenTo(pp, id),
    barred = followed ? waitsOf(st, id).tasks.map((w, i) => !!w && w.why === 'refused' && !away(i)) : [], // VB-1651; others' laid apart
    c = cal(st.t),
    hourOf = (t: number) => t - Math.floor(t / DAY) * DAY;
  const days = Array.from({ length: NDAYS }, (): Segment[] => []);
  // a segment, cut at midnight, joined to the one before when it goes on
  const put = (
    from: number,
    to: number,
    what: string,
    kind: string | null,
    key: string | null | undefined,
    site: number,
  ) => {
    to = Math.min(to, end);
    while (to > from + 1e-9) {
      const d = Math.floor(from / DAY),
        cut = Math.min(to, (d + 1) * DAY),
        list = days[d - d0],
        last = list[list.length - 1];
      if (last && last.what === what && last.key === key && last.kind === kind && Math.abs(last.to - from) < 1e-9)
        list.splice(-1, 1, { ...last, to: cut });
      else list.push({ from, to: cut, what, kind, key, site });
      from = cut;
    }
  };
  let t = st.t,
    at: number | null = tileHere(st, a);
  // the commands queued: by hand (the plan's give way to one), or the plan's routine work under way
  const hand = ctl.queue.some((q) => !q.plan),
    begun = new Set();
  ctl.queue.forEach((q, i: number) => {
    if (q.plan && (hand || (q.plan.from !== 'routine' && q.plan.from !== 'vital'))) return; // the sleeping hours and the tasks are laid below
    const e = entries[i];
    let to;
    if (q.verb === 'sleep') {
      const g = q.args || {};
      to =
        q.begun !== null && q.ref ? q.ref.until : g.hours !== undefined ? t + g.hours : nextAt(t, g.until ?? WORK[0]);
    } else if (q.verb === 'idle' && q.args && q.args.until !== undefined) to = Math.max(t, q.args.until);
    else if (q.plan) {
      begun.add(q.plan.kind);
      const j = st.jobs.get(q.target),
        p = j ? piece(st, id, j, q.begun !== null && j === a.job ? null : at, home, who) : null;
      to = p ? t + p.hours : t;
      if (sl) to = Math.min(to, asleepAt(sl, hourOf(t)) ? t : nextAt(t, sl.from));
      if (p) at = p.ends;
    } else to = t + e.walk + (e.hours ? e.hours.mid : 0);
    const what = q.verb === 'sleep' ? 'sleep' : q.plan ? 'routine' : 'queue';
    put(t, to, what, q.plan ? q.plan.kind : e.kind, q.verb === 'work' ? q.target : null, e.site);
    if (!q.plan && e.site >= 0) at = e.site;
    t = Math.max(t, Number.isFinite(to) ? to : far);
  });
  const routine = routineHours(st, id, pp, home, at, who),
    plan: PlanEntry[] = [],
    left: number[] = [];
  // the tasks: their work left at the pawn's estimate, laid in order; the one under way is begun where the pawn is
  const head = ctl.queue[0],
    mark = !hand && head && head.plan && head.plan.from === 'task' && head.begun !== null ? head.plan : null,
    underWay = mark ? mark.key : null,
    underWayAt = (tk: PawnTask) =>
      !!mark && (goalOf(tk) ? mark.goal === tk.kind && mark.site === tk.site : !mark.goal && underWay === tk.key);
  // each task's parts (a task by key: its job; a task at a tile: its steps left), the part laid now and its hours left
  const parts: Part[][] = [],
    part: number[] = [],
    pleft: number[] = [],
    frost = pp && pp.tasks.some((tk) => tk.kind === 'harvest' || tk.kind === 'farmstead') ? frostExpected(st) : null;
  if (pp)
    for (const tk of pp.tasks) {
      const nm = named(plan.length);
      if (goalOf(tk)) {
        const { parts: ps, deadline } = goalParts(st, id, hid, tk, frost, who, nm),
          sum = (k: keyof Range) => ps.reduce((n, x) => n + x.e[k], 0);
        parts.push(barred[parts.length] ? ps.map((x) => ({ ...x, from: Infinity })) : ps);
        part.push(0);
        pleft.push(ps.length ? ps[0].e.mid : 0);
        left.push(sum('mid'));
        plan.push({
          kind: tk.kind,
          site: tk.site,
          key: ps.length ? ps[0].key : null,
          step: ps.length ? ps[0].kind : null,
          stands: ps.length > 0 && !ps[0].rough,
          hours: ps.length ? { lo: sum('lo'), mid: sum('mid'), hi: sum('hi') } : null,
          starts: null,
          ends: null,
          deadline,
          verdict: null,
          then: null,
          rough: ps.some((x) => x.rough),
          steps: ps.map(stepOfPart),
        });
        continue;
      }
      const K = keyTask(st, id, who, tk, nm, barred[parts.length], c);
      parts.push(K.parts);
      part.push(0);
      pleft.push(K.mid);
      left.push(K.mid);
      plan.push(K.entry);
    }
  const daily = pp ? [...pp.routine, ...vitalKinds(st, id, pp.routine)] : [],
    opens = opensOf(st, hid, daily);
  const stock = stockLeft(st, hid, daily);
  let day = d0,
    done = new Set([...(pp && pp.day === d0 ? pp.done : []), ...begun]),
    n = 0;
  const fixed = fixedAt(sl, followed ? dayBlocks(st, id, who, pp) : [], home);
  while (followed && t < far - 1e-9 && n++ < 64 * (NDAYS + BEYOND)) {
    const d = Math.floor(t / DAY);
    if (d !== day) {
      day = d;
      done = new Set();
    }
    if (t >= end - 1e-9 && !left.some((l, n) => l > 1e-9 && !away(n))) break;
    const F = fixed.at(t);
    if (F) {
      put(t, F.to, F.what, F.kind, F.key, F.site);
      t = F.to;
      if (F.site >= 0) at = F.site;
      continue;
    }
    const bed = fixed.stop(t);
    const k = daily.find((r) => !done.has(r) && (stock.get(r) ?? 1) > 1e-9 && opens(r, d) <= t + 1e-9);
    if (k) {
      done.add(k);
      const j = routineJob(st, hid, k),
        p = piece(st, id, j, at, home, who),
        rest = stock.get(k),
        to = Math.min(t + (rest === undefined ? p.hours : Math.min(p.hours, rest)), bed);
      if (rest !== undefined) stock.set(k, Math.max(0, rest - (to - t)));
      put(t, to, 'routine', k, j.key === `${k}:agenda` ? null : j.key, j.site ?? -1);
      t = to;
      at = to < bed ? p.ends : (j.site ?? at);
      continue;
    }
    // the first task with work left whose part may begin now (a plant task's hoeing waits for its sowing window, a hay task's mowing
    // for the haymaking, a harvest task's reaping for the crop to ripen)
    const i = left.findIndex((l, n) => l > 1e-9 && !away(n) && parts[n][part[n]].from <= t + 1e-9);
    if (i >= 0) {
      const tk = pp.tasks[i],
        P = parts[i][part[i]],
        j = P.key === null || P.key === undefined ? null : st.jobs.get(P.key),
        site = j ? (j.site ?? tk.site) : tk.site,
        w = (underWayAt(tk) && plan[i].starts === null) || at === site || P.trip ? 0 : (walk(st, at, site) ?? 0),
        // a trip of the move goes on through the sleeping hours to its end (sim/player onTrip), one trip at a time
        to = P.trip ? Math.min(t + Math.min(pleft[i], P.trip), far) : Math.min(t + w + pleft[i], bed, far),
        did = Math.max(0, to - t - w);
      if (plan[i].starts === null) plan[i].starts = t;
      put(t, to, 'task', P.kind, P.key, tk.site);
      left[i] = Math.max(0, left[i] - did);
      pleft[i] = Math.max(0, pleft[i] - did);
      if (!(pleft[i] > 1e-9) && part[i] + 1 < parts[i].length) pleft[i] = parts[i][++part[i]].e.mid;
      if (!(left[i] > 1e-9)) plan[i].ends = to;
      t = to;
      at = site ?? at;
      continue;
    }
    if (t >= end - 1e-9) break;
    // nothing to do: free until bed, a routine kind's window opening, the next day's routine, or a waiting task's part
    let to = Math.min(bed, (d + 1) * DAY);
    for (const r of daily)
      if (!done.has(r) && (stock.get(r) ?? 1) > 1e-9 && opens(r, d) > t) to = Math.min(to, opens(r, d));
    left.forEach((l, n) => {
      if (l > 1e-9 && !away(n)) to = Math.min(to, parts[n][part[n]].from);
    });
    put(t, to, 'free', null, null, -1);
    t = to;
  }
  if (t < end) put(t, end, 'free', null, null, -1);
  if (followed && pp) layAway(st, plan, parts, named, away, barred, sl, who);
  if (!followed && pp) layHousehold(st, id, plan, parts, named, who);
  // the tasks' ends and verdicts; one not ended within the days searched is reckoned on past them, the routine aside
  for (let i = 0; pp && i < plan.length; i++) {
    const e = plan[i];
    if (goalOf(pp.tasks[i])) {
      // a task at a tile: its parts not laid reckoned on past the days searched, each from its own opening; the chain's verdict
      if (!followed || !parts[i].length || barred[i] || e.hours === null) continue;
      if (e.ends === null) {
        let u = Math.max(t, parts[i][part[i]].from); // the loop stops at far, or earlier with nothing to begin before this part's opening
        if (e.starts === null) e.starts = u;
        u = past(u, pleft[i], sl);
        for (const P of parts[i].slice(part[i] + 1)) u = past(Math.max(u, P.from), P.e.mid, sl);
        e.ends = u;
      }
      e.verdict = verdict(e.deadline, e.ends, past(e.ends, e.hours.hi - e.hours.mid, sl));
      continue;
    }
    if (!e.stands || !followed || barred[i] || e.hours === null) continue;
    if (e.ends === null) e.ends = past(Math.max(t, far), left[i], sl);
    if (e.starts === null) e.starts = Math.max(t, far);
    const hi = past(e.ends, e.hours.hi - e.hours.mid, sl),
      j = e.key === null || e.key === undefined ? undefined : st.jobs.get(e.key);
    e.verdict = verdict(e.deadline, e.ends, hi);
    if (!j) throw new Error(`layout: the job ${e.key} of a standing task is gone`);
    e.then = thenOf(st, id, j, j.owner && j.owner.id, e.ends, hi, who);
  }
  const owed = owedOf(st, id, days);
  return { days, plan, owed, routine };
}
// The hours of sleep pawn id owes at each day's end of `days` (VB-1643): an hour asleep pays one, an hour awake owes AWAKE; free
// hours outside the working day are slept, as the pawn goes home at dark and sleeps there with nothing in hand
function owedOf(st: State, id: number, days: Segment[][]) {
  let owe = owedBy(st, id);
  return days.map((list) => {
    for (const s of list) {
      const d = Math.floor(s.from / DAY) * DAY,
        parts: [number, number, boolean][] =
          s.what !== 'free'
            ? [[s.from, s.to, s.what === 'sleep']]
            : [
                [s.from, Math.min(s.to, d + WORK[0]), true],
                [Math.max(s.from, d + WORK[0]), Math.min(s.to, d + WORK[1]), false],
                [Math.max(s.from, d + WORK[1]), s.to, true],
              ];
      for (const [f, u, asleep] of parts)
        if (u > f) owe = Math.min(SLEEP.cap, Math.max(0, owe + (asleep ? -1 : AWAKE) * (u - f)));
    }
    return owe;
  });
}
// The agenda of pawn id as pawn `who` reckons it (the pawn itself by default; the strip's looker), or null when it is no pawn or dead:
// {queue, open, day, days, plan, owed, routine}. Over its own queue and its household's and village's open work only; `others` false: the
// open work left out, each job of which is reckoned with its walk, for a caller that reads the days alone (page/ui2ahead laneLaid).
function agenda(st: State, id: number, who: number | null = id, others = true) {
  if (!Number.isInteger(id) || !st.pawns[id] || st.pawns[id].died !== null) return null;
  const a = st.agents[id],
    c = cal(st.t),
    now = tileHere(st, a);
  const queue: (Entry & { verb: string; begun: boolean })[] = [],
    queued = new Set<string>();
  let t = st.t,
    at = now,
    work = 0;
  for (const cmd of controlOf(st, id).queue) {
    const j = cmd.verb === 'work' ? st.jobs.get(cmd.target) : null;
    let e: Entry;
    if (j) {
      queued.add(j.key);
      const en = entry(st, id, j, cmd.begun !== null && j === a.job ? null : at, t, c, who); // under way: from its work left, already there
      work += en.hours.mid;
      e = en;
      at = j.site ?? at;
    } else {
      // a verb with no hours of work: a walk, going home, idling, by its walk or its time alone; another act, at once
      const to = cmd.verb === 'walkTo' ? cmd.target : cmd.verb === 'goHome' ? homeOf(st, id) : -1;
      const w = cmd.begun !== null && a.path ? walkHours(st, a) : (walk(st, at, to) ?? 0),
        until = cmd.verb === 'idle' && cmd.args ? Math.max(t, cmd.args.until) : null;
      e = {
        key: cmd.verb === 'work' ? cmd.target : null,
        kind: null,
        site: to,
        hours: null,
        walk: w,
        starts: t,
        ends: until ?? after(t, w),
        deadline: null,
        verdict: null,
        then: null,
      };
      if (to >= 0) at = to;
    }
    work += e.walk;
    queue.push({ verb: cmd.verb, begun: cmd.begun !== null, ...e });
    t = e.ends;
  }
  const open = [];
  for (const o of others ? workFor(st, id) : []) {
    const j = typeof o.target === 'string' ? st.jobs.get(o.target) : undefined; // work's target: the job's key
    if (!j || queued.has(j.key) || j === a.job) continue;
    open.push({ ...entry(st, id, j, now, st.t, c, who), why: cause(st, j, c), barred: o.why });
  }
  const left = c.hour >= WORK[1] ? 0 : WORK[1] - Math.max(c.hour, WORK[0]);
  return { queue, open, day: { left, queued: work }, ...layout(st, id, queue, who) };
}
// The house of pawn id's household, or -1 for none.
function homeOf(st: State, id: number) {
  const hid = st.pawns[id].household,
    hh = hid === null ? null : st.households[hid];
  return (hh && hh.farmstead !== null ? st.farmsteads[hh.farmstead].house : -1) ?? -1;
}
// Sim.buildMenu(st, pawn) (VB-1655; VB-1658): sim/camp's build menu for pawn id, each entry with `work`, the whole of it as the plan
// reckons it: the hours of the steps its task would carry (its chain's, at the house: the timber trips with the raising), by the pawn's
// own estimate (the middle of its range, as the plan's task shows it); `hours` stays the raising alone. Reads only.
function buildMenu(st: State, id: number) {
  const menu = Camp.buildMenu(st, id);
  if (!menu.length) return menu;
  const hid = st.pawns[id].household,
    hh = hid === null ? null : st.households[hid],
    tile = hh && hh.farmstead !== null ? st.farmsteads[hh.farmstead].house : -1;
  return menu.map((e) => {
    const ps = GOALS[e.what] && tile >= 0 ? goalParts(st, id, hid, { kind: e.what, site: tile }, null).parts : [],
      work = ps.reduce((n, x) => n + x.e.mid, 0);
    return { ...e, work: ps.length ? Math.round(work * 10) / 10 : e.hours };
  });
}
// PAGE: what it gives the page through the Sim facade (src/sim.ts joins the lists, VB-1944)
const X_PAGE = ['buildMenu'] as const;
export { agenda, after, past, walk, buildMenu, deadlineOf, X_PAGE as PAGE };

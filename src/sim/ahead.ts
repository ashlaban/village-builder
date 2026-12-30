// @sys sim/ahead [derived]: a pawn's work laid ahead in time, the strip's engine for a pawn's today and days ahead (sim/strip; VB-1644's
import type { State, Job, ProjectPlan, Farmstead, HolderRef, PawnTask } from '../types.ts';
import type { Cal } from './rules.ts';
import { DAY, WORK, cal } from './rules.ts';
import { CROPS } from './crops.ts';
import { taskPlan as planOf } from './steps.ts';
import { slackOf } from './inmind.ts';
import { frostExpected } from './weather.ts';
import { WINDOWS, lastDay, doyOf, hoursOf, sowSpan, lostOf } from './windows.ts';
import { projectsOf, workStep } from './projects.ts';
import { AWAKE, SLEEP, owedBy } from './sleep.ts';
import { courseFor } from './rotations.ts';
import * as Camp from './camp.ts';
import { KINDS, GOALS, goalOf, goalSteps } from './kinds.ts';
import { allotted, laidUp, rank, score, standOf, urgency } from './fit.ts';
import { MATCH } from './roles.ts';
import { suits } from './eligibility.ts';
import * as VB from '../vb.ts';
import { tileHere, walkHours } from './pose.ts';
import { carriesTo } from './doing.ts';
import { controlOf, waitsOf, asleepAt } from './controller.ts';
import { doneOf } from './progress.ts';
import { estimate, handsFor, homeLeg, legsHours, stepEstimate } from './estimate.ts';
import { workFor } from './opportunities.ts';
import { cause } from './reasons.ts';
import { listOf } from './daylist.ts';
import { routeHours } from './routes.ts';
import { claimOf } from './holytime.ts';
import { weddingDay } from './unwed.ts';
import { promisedOf } from './hireahead.ts';
import { patchesLeft } from './landyear.ts';
import { turns } from './parts.ts';
import * as Obligations from './obligations.ts';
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
  toil: number; // the steps' own hours, as a plan entry's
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
  toil?: number; // its own hours of work left, by one hand at the norm: they fall only as it is worked, whoever is given it (the strip's share done)
  part?: number; // which part of its field (sim/parts)
  rough?: boolean;
  steps?: ReturnType<typeof stepOfPart>[];
  who?: number[]; // the members it is laid on, by an automatic household's timetable or given by name
  laid?: Laid[]; // where
  spare?: boolean; // done when there is time: laid on nobody's days to come (spareWork)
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
// The pseudo task's shape: a posted job's fields the estimate reads, and its site.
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
  const { crop } = courseFor(st, f ? f.fields : [], hh),
    C = CROPS[crop];
  const steps: Then['steps'] = [],
    lay = (s: { hours: Range }, mid: number, hi: number) => [after(mid, s.hours.mid), after(hi, s.hours.hi)];
  let [mid, hi] = [from, fromHi],
    toil = 0;
  for (const s of plan.steps.slice(plan.open + 1)) {
    const e = estimate(st, who, step(s.kind, workStep(s).hours, hid), [id]);
    steps.push({ kind: s.kind, hours: { lo: e.lo, mid: e.mid, hi: e.hi }, rough: false });
    toil += e.toil;
    [mid, hi] = lay(steps[steps.length - 1], mid, hi);
  }
  if (C.fallow || !C.sow) return { steps, crop, deadline: null, verdict: null, toil };
  // the window this year, else the next: it opens on its first day (the thaw, a draw, is not reckoned) and closes with its last
  const span = sowSpan(crop, st.w, j.site);
  if (span === null) throw new Error(`thenOf: ${crop} sows and has no window`);
  const win = hoursOf(st, span);
  [mid, hi] = [Math.max(mid, win.opens), Math.max(hi, win.opens)];
  const e = estimate(st, who, step('plow', C.hours.plow + C.hours.sow, hid), [id]);
  steps.push({ kind: 'plow', hours: { lo: e.lo, mid: e.mid, hi: e.hi }, rough: true });
  toil += e.toil;
  [mid, hi] = lay(steps[steps.length - 1], mid, hi);
  const deadline = { t: win.close, what: `the end of the ${crop} sowing${win.later ? ' next year' : ''}` };
  return { steps, crop, deadline, ends: mid, verdict: verdict(deadline, mid, hi), toil };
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
// The hours of a day a pawn of sleeping hours s works its plan in: the working day (Kim, 30 Dec 2026: the played pawn stops at 18:00 like
// everyone else, sim/controller offHours), what it sleeps of it left out: [[from, to]], in order.
function workHours(s: Sleep): [number, number][] {
  const [a, b] = WORK;
  if (!s) return [[a, b]];
  const up: [number, number][] =
    s.from > s.until
      ? [[Math.max(a, s.until), Math.min(b, s.from)]]
      : [
          [a, Math.min(b, s.from)],
          [Math.max(a, s.until), b],
        ];
  return up.filter(([x, y]) => y > x);
}
// The game hour h hours of work begun at t are spent, by the working hours of a pawn of sleeping hours s; Infinity where it has none.
function past(t: number, h: number, s: Sleep) {
  if (!Number.isFinite(h) || !Number.isFinite(t)) return Infinity;
  if (!(h > 1e-9)) return t;
  const up = workHours(s),
    each = up.reduce((n, [a, b]) => n + b - a, 0);
  if (!(each > 0)) return Infinity;
  const whole = Math.max(0, Math.floor(h / each) - 1); // days as long as any other, passed over
  h -= whole * each;
  for (let d = Math.floor(t / DAY); ; d++)
    for (const [a, b] of up) {
      const from = Math.max(t, d * DAY + a),
        room = d * DAY + b - from;
      if (room <= 0) continue;
      if (h <= room + 1e-9) return from + h + whole * DAY;
      h -= room;
    }
}
// The hours of work a pawn of sleeping hours s has between game hours a and b (past, the other way round).
function worked(a: number, b: number, s: Sleep) {
  const up = workHours(s),
    each = up.reduce((n, [x, y]) => n + y - x, 0),
    upTo = (t: number) => {
      const d = Math.floor(t / DAY),
        h = t - d * DAY;
      return d * each + up.reduce((n, [x, y]) => n + Math.min(y - x, Math.max(0, h - x)), 0);
    };
  return Math.max(0, upTo(b) - upTo(a));
}
// A piece of work at job j begun at tile `at` (null: under way, already there), for a pawn of home `home`: its walk there, its work at
// the pawn's own estimate (e), the walk home of a kind that carries home, and the tile
// it ends on.
function piece(st: State, id: number, j: Job | Pseudo, at: number | null, home: number, who: number | null = id) {
  const e = estimate(st, who, j, handsFor(st, j, id)),
    w = at === null ? 0 : (walk(st, at, j.site) ?? 0),
    carries = carriesTo(j.kind) !== null, // a kind whose method sets a load down (VB-1820: not a field `back`)
    back = carries ? (walk(st, j.site, home) ?? 0) : 0;
  return { e, w, back, hours: w + e.mid + back, ends: carries && home >= 0 ? home : (j.site ?? at) };
}
// The job of kind k posted for household hid (a household's jobs, a few tens), or null.
function postedJob(st: State, hid: number | null, k: string) {
  const js = hid === null ? null : st.jobsBy.get(`household:${hid}`);
  if (js) for (const j of js) if (j.kind === k) return j;
  return null;
}
// The job of routine kind k, or where none is posted a step of the kind's hours.
const routineJob = (st: State, hid: number | null, k: string) =>
  postedJob(st, hid, k) ?? step(k, KINDS[k].hours ?? 0, hid);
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
// posted), the hour it may begin, the days its load dries first (opensAfter), and a trip of the move's hours.
type Part = {
  kind: string;
  key: string | null | undefined;
  e: { lo: number; mid: number; hi: number; toil: number };
  rough: boolean;
  from: number;
  dries?: number;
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
        e: { lo: one * x.n, mid: one * x.n, hi: one * x.n, toil: one * x.n },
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
      dries: x.job ? undefined : x.dries,
      what: x.what,
    };
  });
  return { parts, deadline: GOALS[tk.kind].deadline(st, hid, s.where, frost) };
}
// The parts' estimate together: their hours (null for none), and their own hours of work
function summed(ps: Part[]) {
  const sum = (k: keyof Part['e']) => ps.reduce((n, x) => n + x.e[k], 0);
  return { hours: ps.length ? { lo: sum('lo'), mid: sum('mid'), hi: sum('hi') } : null, toil: sum('toil') };
}
// A task by key of pawn id's plan as the layout takes it: its one part (its job's, by the estimate of `who`, with the hands it is given),
// the hours of it left, and its entry not yet laid.
function keyTask(st: State, id: number, who: number | null, tk: PawnTask, nm: number[], barred: boolean, c: Cal) {
  const j = tk.key === undefined ? undefined : st.jobs.get(tk.key),
    w = j ? estimate(st, who, j, nm.length ? handsOn(nm, j.kind) : handsFor(st, j, id)) : null,
    back = j ? legsHours(homeLeg(st, j, routeHours)) : 0, // its walks home laden, as goalParts
    e = w ? { ...w, lo: w.lo + back, mid: w.mid + back, hi: w.hi + back, toil: w.toil + back } : null,
    entry: PlanEntry = {
      key: tk.key,
      kind: tk.kind,
      site: tk.site,
      stands: !!j,
      hours: e ? { lo: e.lo, mid: e.mid, hi: e.hi } : null,
      toil: e ? e.toil : 0,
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
  dries: x.dries,
  what: x.what,
});
// The hour step `x` of a task may begin when the one before it ends at hour u: its own opening, and for a carrying the morning its sheaves
// or its hay are dry, counted from the day they were cut, whichever day the task is put on.
const opensAfter = (x: { from: number; dries?: number }, u: number) =>
  Math.max(u, x.from, x.dries === undefined ? u : (Math.floor(u / DAY) + x.dries) * DAY + WORK[0]);
// Whom pawn id's plan pp gives task i to (its step's who, empty for none), and whether to others only: a task given to members is
// reckoned with their hands; one given to others only is theirs, laid beside the pawn's own days, not in them (Kim, 2 Dec: a lane each):
// refused to the pawn (sim/controller ownCmd), yet not barred from the layout as a task its verb refuses is (VB-1651). One given to nobody
// is theirs whose hands of the household fill it now: taken up by another, it stays in the plan's days, in that hand's.
function givenTo(st: State, pp: ReturnType<typeof planOf>, id: number) {
  const hid = st.pawns[id].household,
    held = (pp ? pp.tasks : []).map((tk, i) => {
      if (pp!.steps[i].who.length) return [];
      const j = goalOf(tk)
        ? goalSteps(st, hid, tk.kind, tk.site, tk)?.steps[0]?.job
        : tk.key === undefined
          ? null
          : st.jobs.get(tk.key);
      if (!j || j.claims.includes(id) || j.claims.length < KINDS[j.kind].hands) return [];
      return j.claims.filter((m) => st.pawns[m].household === hid);
    }),
    named = (i: number) => (held[i]?.length ? held[i] : pp && pp.steps[i] ? pp.steps[i].who : []);
  return { named, away: (i: number) => named(i).length > 0 && !named(i).includes(id) };
}
// ---- the household's timetable: a row a member, no hour given twice ----
// A stretch of a member's time: from and to, game hours; the nights inside it are not worked.
type Span = { from: number; to: number };
// A stretch laid on a member's row: the plan's task it is of (its index; null for work of its day that is no task of the plan).
type Laid = Span & { who: number; i: number | null; kind: string; key: string | null };
// A member's row, from the game hour `now`: the list of its household's day, what is laid on it, and the hours taken, in order (its walks with
// them); `cut`: the key of the work in hand that is broken off at the day's end.
type Row = {
  who: number;
  now: number;
  list: ReturnType<typeof listOf> | null;
  cut: string | null;
  laid: Laid[];
  busy: Span[];
};
// The working hours between game hours a and b.
const clockWork = (t: number) => {
  const d = Math.floor(t / DAY);
  return d * LEN + Math.min(LEN, Math.max(0, t - d * DAY - WORK[0]));
};
const workBetween = (a: number, b: number) => clockWork(b) - clockWork(a);
// The shortest opening between two pieces of work a longer one is broken up into (hours).
const OPENING = 0.5;
VB.counter('rowOpening', "Openings of a member's row read for a task laid on it, a view asked by the page (sim/ahead)");
// `hours` of work laid on a row from game hour `from` in the hours it has free: its stretches, broken off for what is laid there already.
function openings(row: Row, from: number, hours: number): Span[] {
  const out: Span[] = [];
  let u = after(from, 0),
    left = hours;
  for (const B of [...row.busy, null]) {
    VB.count.rowOpening++;
    if (B && B.to <= u + 1e-9) continue;
    const to = after(u, left),
      room = B ? workBetween(u, B.from) : Infinity;
    if (!B || to <= B.from + 1e-9) return [...out, { from: u, to }];
    if (room >= OPENING) {
      out.push({ from: u, to: B.from });
      left -= room;
    }
    u = after(B.to, 0);
  }
  return out;
}
function take(row: Row, s: Span) {
  if (!(s.to > s.from)) return;
  const i = row.busy.findIndex((x) => x.from > s.from);
  row.busy.splice(i < 0 ? row.busy.length : i, 0, s);
}
// Work laid on a row from game hour `from`, `walked` hours of walk to it before its own `hours`: its stretches; when it ends.
function layWork(
  row: Row,
  i: number | null,
  kind: string,
  key: string | null,
  from: number,
  walked: number,
  hours: number,
) {
  let to = from,
    walk = walked;
  for (const s of openings(row, from, walked + hours)) {
    take(row, s);
    to = s.to;
    const w = Math.min(walk, workBetween(s.from, s.to));
    walk -= w;
    if (walk > 1e-9) continue; // a stretch of walk alone
    row.laid.push({ who: row.who, i, kind, key, from: w > 0 ? after(s.from, w) : s.from, to: s.to });
  }
  return to;
}
// Member m's row as `who` reckons it: the task in hand first, then the rest of its list of its household's day, each after its walk, in
// working hours; a task with an hour set for it (`starts`, by its job's key: step.start) at that hour, the others round it. One not at
// its household's work today (owed, lent, away) is free from the next morning.
function rowOf(st: State, who: number | null, m: number, starts: Map<string, number>): Row {
  const p = st.pawns[m],
    j = st.agents[m].job,
    hp = p.household === null ? null : st.plans.households.get(p.household),
    day = hp ? hp.day : null,
    list = hp && day && day.lists[m] ? listOf(st, day, hp.head ? hp.head.pawn : null, who, m) : null,
    row: Row = { who: m, now: st.t, list, cut: null, laid: [], busy: [] },
    es = list ? list.entries.filter((x) => !j || x.key !== j.key) : [],
    hoursOf = (e: { start: Range; end: Range }) => Math.max(0, e.end.mid - e.start.mid);
  let t = after(st.t, 0);
  // the hours its faith claims today (sim/holytime) stand first: work is laid round them
  const holy = claimOf(st, m);
  if (holy && holy.to > st.t) {
    const s = { from: Math.max(holy.from, st.t), to: holy.to };
    take(row, s);
    row.laid.push({ ...s, who: m, i: null, kind: holy.kind, key: `holy:${m}` });
  }
  owedAway(st, row);
  layWedding(st, row);
  layHired(st, row);
  if (j) {
    const e = list && list.entries.find((x) => x.key === j.key),
      h = e ? hoursOf(e) : estimate(st, who, j, [m]).mid + legsHours(homeLeg(st, j, routeHours));
    // in hand past the working day too: it is under way now. Work the day's list has put off (no hours of today given it) is ended with
    // the day, and the next morning's list goes before the rest of it
    if (Number.isFinite(h)) {
      const off = !e && !!day && (day.lists[m] || []).includes(j.key),
        done = after(st.t, h),
        s = { from: st.t, to: off ? Math.min(done, Math.max(t, closeOf(st.t, 0))) : done };
      if (s.to < done) row.cut = j.key;
      // hours taken already (holy ones, a day owed) break it off, its rest laid after them
      const B = row.busy.find((x) => x.from > s.from && x.from < s.to),
        rest = B ? workBetween(B.from, s.to) : 0;
      if (B && rest > 0) s.to = B.from;
      take(row, s);
      row.laid.push({ ...s, who: m, i: null, kind: j.kind, key: j.key });
      t = B && rest > 0 ? layWork(row, null, j.kind, j.key, B.to, 0, rest) : s.to;
    }
  }
  if (!allotted(st, p)) {
    take(row, { from: t, to: Math.max(t, closeOf(st.t, 0)) });
    return row;
  }
  const set = (e: { key: string }) => (starts.get(e.key) ?? -Infinity) > t;
  for (const e of es) if (set(e)) layWork(row, null, e.kind, e.key, starts.get(e.key) as number, 0, hoursOf(e));
  for (const e of es)
    if (!row.laid.some((x) => x.key === e.key)) t = layWork(row, null, e.kind, e.key, t, e.walk, hoursOf(e));
  return row;
}
// The end of each day on a row left open, the share `slack` of its hours (sim/inmind slackOf), as the mornings to come will leave it; not on
// a day in which the player has set a task's start (`set`).
function leaveOpen(row: Row, slack: number, set: number[]) {
  const d0 = Math.floor(row.now / DAY),
    kept = new Set(set.map((t) => Math.floor(t / DAY)));
  for (let d = 0; d < NDAYS + BEYOND; d++) {
    if (kept.has(d0 + d)) continue;
    const to = closeOf(row.now, d);
    take(row, { from: Math.max(row.now, to - slack * LEN), to });
  }
}
// The days to come member row.who is named to work off its household's levies (sim/levies: named three days ahead) are taken: its own
// household's tasks are not laid on them.
function owedAway(st: State, row: Row) {
  const hid = st.pawns[row.who].household;
  if (hid === null) return;
  for (const o of Obligations.due(st, { type: 'household', id: hid }, 'debtor', 'days'))
    for (const e of o.named) {
      const from = e.day * DAY + WORK[0];
      if (e.pawn === row.who && from > row.now) take(row, { from, to: from + LEN });
    }
}
// The working hours of wedding day d still to come at game hour `now`.
const offFor = (now: number, d: number) => ({ from: Math.max(now, d * DAY + WORK[0]), to: d * DAY + WORK[1] });
// Member row.who's wedding day, once it is named, stands on its row whole: no work is laid on it.
function layWedding(st: State, row: Row) {
  const d = weddingDay(st, row.who);
  if (d === null || d * DAY + WORK[1] <= row.now) return;
  const s = offFor(row.now, d);
  take(row, s);
  row.laid.push({ ...s, who: row.who, i: null, kind: 'wedding', key: `wed:${row.who}` });
}
// The days' work member row.who is promised for with other farms (sim/hireahead) stand on its row, the walk with them:
// [{from, to (game hours), kind, key}], those yet to come.
const hiredDays = (st: State, id: number) =>
  promisedOf(st, id)
    .map((x) => {
      const from = x.day * DAY + WORK[0];
      return {
        from,
        to: Math.min(from + x.hours + x.walk, x.day * DAY + WORK[1]),
        kind: 'hired',
        key: `hired:${id}:${x.day}`,
      };
    })
    .filter((x) => x.from > st.t);
function layHired(st: State, row: Row) {
  for (const { from, to, kind, key } of hiredDays(st, row.who)) {
    take(row, { from, to });
    row.laid.push({ from, to, who: row.who, i: null, kind, key });
  }
}
// The rows of members in one layout, as `who` reckons them, each made when first asked for.
function memberRows(
  st: State,
  who: number | null,
  starts: Map<string, number> = new Map(),
  slack = 0,
  set: number[] = [],
) {
  const rows = new Map<number, Row>();
  return (m: number) => {
    let r = rows.get(m);
    if (!r) {
      rows.set(m, (r = rowOf(st, who, m, starts)));
      if (slack > 0) leaveOpen(r, slack, set);
    }
    return r;
  };
}
// Task i of the plan on the rows of the members it is given to: what their lists of today hold of it stands where it is; its work left
// after that (a part given today, a step not posted yet), each part from its own opening, goes in the hours the rows have free. The
// task's starts and ends (Infinity: a part that never opens).
function layTask(E: PlanEntry, i: number, parts: Part[], on: Row[]) {
  const keyed = new Set(parts.flatMap((x) => (x.key ? [x.key] : []))),
    laid: Laid[] = [];
  let starts = Infinity,
    ends = -Infinity;
  for (const row of on) {
    let u = -Infinity;
    for (const P of parts) {
      const today = P.key ? row.laid.filter((x) => x.key === P.key) : [];
      // work another task of the plan stands for too (a cart left out, fetched by the felling that uses it) is laid once, as the first's
      for (const x of today) if (x.i === null) ((x.i = i), laid.push(x));
      for (const x of today) starts = Math.min(starts, x.from);
      const did = today.reduce((n, x) => n + workBetween(x.from, x.to), 0),
        part = row.cut === P.key || (!!row.list && row.list.entries.some((x) => x.key === P.key && x.part)),
        left = today.length ? (part ? P.e.mid - did : 0) : P.e.mid;
      u = Math.max(u, ...today.map((x) => x.to));
      if (today.length && !(left > OPENING)) continue;
      const from = Math.max(opensAfter(P, u), row.now);
      if (!Number.isFinite(from) || !Number.isFinite(left)) {
        u = Infinity;
        break;
      }
      const n = row.laid.length;
      u = layWork(row, i, P.kind, P.key ?? null, from, 0, left);
      laid.push(...row.laid.slice(n));
    }
    ends = Math.max(ends, u);
  }
  E.laid = laid;
  E.who = on.map((r) => r.who);
  E.starts = Math.min(starts, ends, ...laid.map((x) => x.from));
  E.ends = ends;
}
// The tasks given to others only (layout's `away`), as `who` reckons them: each on the rows of the members named, by the order of the
// plan, where their household's day puts it (Kim, 3 Dec: one timetable, so that the plan and the day never disagree), else after it.
function layAway(
  st: State,
  entries: PlanEntry[],
  parts: Part[][],
  named: (i: number) => number[],
  away: (i: number) => boolean,
  barred: boolean[],
  who: number | null,
) {
  const row = memberRows(st, who);
  for (let i = 0; i < entries.length; i++)
    if (away(i) && !barred[i] && entries[i].hours !== null && parts[i].length)
      layTask(entries[i], i, parts[i], named(i).map(row));
}
// An automatic household's plan as one timetable (Kim, 14 Dec: every task laid at its planned start, automatic or not; Kim, 28 Dec: none
// without a hand, no member at two tasks at once): each task on the members it is named to, else on those whose lists of today hold it,
// else on the member who would have it the soonest day, the best fit for it among those (sim/fit score, as the morning's allotment
// weighs them). The tasks begun or due today first, then the best fit first, as the mornings to come will take them: the hours past today
// are what the plan comes to, not hours given (design.md, Plans at four scales, The day). A task nobody of the household may do, or whose
// job is gone, has no hand (its `who` empty). The members' rows, by pawn.
function layHousehold(
  st: State,
  id: number,
  entries: PlanEntry[],
  parts: Part[][],
  named: (i: number) => number[],
  who: number | null,
  startOf: (i: number) => number | undefined,
) {
  const starts = new Map<string, number>(),
    set: number[] = [];
  parts.forEach((ps, i) => {
    const at = startOf(i);
    if (at === undefined || !ps.length) return;
    ps[0] = { ...ps[0], from: Math.max(ps[0].from, at) };
    set.push(at);
    if (ps[0].key) starts.set(ps[0].key, at);
  });
  const hid = st.pawns[id].household,
    // a member's own plan is its own to do; a head's is its household's
    members =
      hid === null || st.households[hid].holder !== id
        ? [id]
        : st.households[hid].members.filter((m) => st.pawns[m].died === null),
    row = memberRows(st, who, starts, slackOf(st, hid), set),
    memo = new Map<Job, number>(),
    c = cal(st.t),
    open: { i: number; fits: [number, number][]; first: boolean }[] = [];
  for (let i = 0; i < entries.length; i++) {
    const E = entries[i];
    E.who = [];
    if (E.hours === null || !parts[i].length) continue;
    const has = named(i).length
      ? named(i)
      : members.filter((m) => row(m).laid.some((x) => parts[i].some((P) => P.key && P.key === x.key)));
    // clay and stone no lack makes pressing, in nobody's day and with no hour set for it: when there is time (Kim, 28 Dec 2026)
    if (!has.length && startOf(i) === undefined && spareWork(st, parts[i], c, memo)) {
      E.spare = true;
      continue;
    }
    const fits = has.length
      ? has.map((m): [number, number] => [m, Infinity])
      : fitsOf(st, hid, E, parts[i][0], members, c, memo);
    open.push({ i, fits, first: has.length > 0 });
  }
  const best = (x: { fits: [number, number][] }) => Math.max(-Infinity, ...x.fits.map((f) => f[1]));
  open.sort((x, y) => Number(y.first) - Number(x.first) || (x.first ? 0 : best(y) - best(x)) || x.i - y.i);
  for (const { i, fits, first } of open) {
    const E = entries[i];
    const on = first ? fits.map((f) => f[0]) : soonest(fits, row, Math.max(st.t, parts[i][0].from));
    if (!on.length) continue;
    layTask(E, i, parts[i], on.map(row));
    if (E.ends !== null) E.verdict = verdict(E.deadline, E.ends, after(E.ends, E.hours!.hi - E.hours!.mid));
  }
  return Object.fromEntries(members.map((m) => [m, row(m).laid]));
}
// Of the members `fits` ([pawn id, its fit]), the one with hours free the soonest day from game hour `from`, the best fit among those;
// none for no members.
function soonest(fits: [number, number][], row: (m: number) => Row, from: number) {
  const dayOf = (m: number) => Math.floor((openings(row(m), from, OPENING)[0]?.from ?? Infinity) / DAY);
  return fits
    .map(([m, s]) => ({ m, s, d: Number.isFinite(from) ? dayOf(m) : 0 }))
    .sort((x, y) => x.d - y.d || y.s - x.s || x.m - y.m)
    .slice(0, 1)
    .map((x) => x.m);
}
// Whether a task, by its parts, is digging or quarrying that weighs no more than upkeep: the slack's work, which other work puts off day
// after day, so no day can be told for it. A household with no pot to cook in, or a furnace standing still for ore, weighs it more.
const SPARE = new Set(['dig', 'quarry', 'pick']);
function spareWork(st: State, parts: Part[], c: Cal, memo: Map<Job, number>) {
  const j = parts.length === 1 && parts[0].key ? st.jobs.get(parts[0].key) : undefined;
  return !!j && SPARE.has(j.kind) && urgency(st, j, c, memo) <= MATCH.urgency.repair;
}
// Whom of the household's members the head could give a task to on a day to come, by its first part P: [pawn id, its fit]. One ill or
// away counts only where nobody else may do it.
function fitsOf(
  st: State,
  hid: number | null,
  E: PlanEntry,
  P: Part,
  members: number[],
  c: Cal,
  memo: Map<Job, number>,
): [number, number][] {
  const posted = P.key ? st.jobs.get(P.key) : undefined,
    j = posted ?? ({ ...step(P.kind, P.e.mid, hid), site: E.site, ...onFarm(st, hid, E.site) } as Job),
    out: [number, number][] = [],
    gone: [number, number][] = [];
  for (const m of members) {
    const p = st.pawns[m],
      stand = standOf(st, p),
      // a step not posted yet has no urgency to weigh: the member's rank for its kind alone
      s = !suits(st, j, p) ? null : posted ? score(st, p, j, c, memo, stand) : rank(st, p, j, stand);
    if (s !== null) (laidUp(st, p) ? gone : out).push([m, s]);
  }
  return out.length ? out : gone;
}
// Household hid's farm, and its field at `tile` where it has one there, as a job of the farm carries them.
function onFarm(st: State, hid: number | null, tile: number) {
  const hh = hid === null ? null : st.households[hid],
    farm = hh && hh.farmstead !== null ? st.farmsteads[hh.farmstead] : null,
    field = farm ? farm.fields.find((x) => x.tile === tile) : undefined;
  return farm ? (field ? { field, farm } : { farm }) : null;
}
// The plan laid from now: {days (NDAYS lists of segments {from, to, what, kind, key, site}; a task at a tile's by the kind and key of
// its step), plan (each task's entry where the layout puts it; a task at a tile's with its steps left, as `then` lays a project's), owed (the
// hours of sleep owed at each day's end), routine ([{kind, hours}]: a day's work of each routine kind, from home)}.
// Hand-queued commands first, end to end; then, the plan followed (automatic behaviour off), the sleeping hours, the routine once a day
// in order (a kind with no job posted now waits for its window; on the days after, a kind with a window is taken from its opening, one
// without from the day's start if a job of it is posted now), the tasks in order, broken off at the work day's end; else free.
// Bounded by the queue, the plan's length and the days laid (at most NDAYS + BEYOND).
// What member's time at t is already set to, sleep, one of its household's tasks for it or the evening its own, each laid whole ({what, from, to, kind, key,
// site}; at), and when its own work begun at t must stop (stop: the work day's end, bedtime or the next such task). The household's tasks are those of its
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
    if (B && B.from <= t + 1e-9) return { what: 'day' as const, ...B };
    const dawn = after(t, 0); // the work day over, or not begun: its own time, at home (sim/controller offHours)
    return dawn > t + 1e-9
      ? { what: 'free' as const, to: Math.min(stop(t), dawn), kind: null, key: null, site: home }
      : null;
  };
  const stop = (t: number) => {
    const B = next(t);
    return Math.min(nextAt(t + 1e-9, WORK[1]), sl ? nextAt(t + 1e-9, sl.from) : Infinity, B ? B.from : Infinity);
  };
  return { at, stop };
}
// The hour the plan's command under way at t, `from` its routine or a daily task lived by, is broken off: the work day's end for its
// routine, and bedtime.
const brokenOff = (from: string, t: number, sl: Sleep | null) =>
  Math.min(
    from === 'vital' ? Infinity : nextAt(t, WORK[1]),
    !sl ? Infinity : asleepAt(sl, t - Math.floor(t / DAY) * DAY) ? t : nextAt(t, sl.from),
  );
// The blocks of member id's list of its household's day laid from now (sim/daylist listOf), as pawn `who` reckons them: {from, to (game
// hours), kind, key, site}, in order, for a member who plans for itself and is not its household's head; the entries that are its own
// plan's tasks or routine kinds are its own and left out ([] for a head, or with no list); and after them its days' work for others and its own wedding day.
function dayBlocks(st: State, id: number, who: number | null, pp: NonNullable<ReturnType<typeof planOf>>) {
  const d = weddingDay(st, id),
    given = [...givenBlocks(st, id, who, pp), ...hiredDays(st, id).map((x) => ({ ...x, site: -1 }))];
  return d === null || d * DAY + WORK[1] <= st.t
    ? given
    : [...given, { ...offFor(st.t, d), kind: 'wedding', key: `wed:${id}`, site: -1 }];
}
function givenBlocks(st: State, id: number, who: number | null, pp: NonNullable<ReturnType<typeof planOf>>) {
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
// Where a task at a tile stands, as its entry in the plan's layout names it
const placed = ({ kind, site, part }: PawnTask) => ({ kind, site, part });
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
// Part k of a task's parts ps, the one before it done at hour u: from when it may begin.
const opened = (ps: Part[], k: number, u: number) => (ps[k] = { ...ps[k], from: opensAfter(ps[k], u) });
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
    { named, away } = givenTo(st, pp, id),
    barred = followed ? waitsOf(st, id).tasks.map((w, i) => !!w && w.why === 'refused' && !away(i)) : [], // VB-1651; others' laid apart
    c = cal(st.t);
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
      to = Math.min(to, brokenOff(q.plan.from, t, sl));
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
          sum = summed(ps);
        parts.push(barred[parts.length] ? ps.map((x) => ({ ...x, from: Infinity })) : ps);
        part.push(0);
        pleft.push(ps.length ? ps[0].e.mid : 0);
        left.push(sum.hours ? sum.hours.mid : 0);
        plan.push({
          ...placed(tk),
          key: ps.length ? ps[0].key : null,
          step: ps.length ? ps[0].kind : null,
          stands: ps.length > 0 && !ps[0].rough,
          ...sum,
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
  const order = pp ? turns(pp.steps) : [],
    daily = pp ? pp.routine : [],
    opens = opensOf(st, hid, daily);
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
    const k = daily.find((r) => !done.has(r) && opens(r, d) <= t + 1e-9);
    if (k) {
      done.add(k);
      const j = routineJob(st, hid, k),
        p = piece(st, id, j, at, home, who),
        to = Math.min(t + p.hours, bed);
      put(t, to, 'routine', k, j.key === `${k}:agenda` ? null : j.key, j.site ?? -1);
      t = to;
      at = to < bed ? p.ends : (j.site ?? at);
      continue;
    }
    // the first task with work left whose part may begin now (a plant task's hoeing waits for its sowing window, a hay task's mowing
    // for the haymaking, a harvest task's reaping for the crop to ripen)
    const i = order.find((n) => left[n] > 1e-9 && !away(n) && parts[n][part[n]].from <= t + 1e-9);
    if (i !== undefined) {
      const tk = pp.tasks[i],
        P = parts[i][part[i]],
        j = P.key === null || P.key === undefined ? null : st.jobs.get(P.key),
        site = j ? (j.site ?? tk.site) : tk.site,
        w = (underWayAt(tk) && plan[i].starts === null) || at === site || P.trip ? 0 : (walk(st, at, site) ?? 0),
        // a trip of the move goes on through the evening and the sleeping hours to its end (sim/agents onTrip), one trip at a time
        to = P.trip ? Math.min(t + Math.min(pleft[i], P.trip), far) : Math.min(t + w + pleft[i], bed, far),
        did = Math.max(0, to - t - w);
      if (plan[i].starts === null) plan[i].starts = t;
      put(t, to, 'task', P.kind, P.key, tk.site);
      left[i] = Math.max(0, left[i] - did);
      pleft[i] = Math.max(0, pleft[i] - did);
      if (!(pleft[i] > 1e-9) && part[i] + 1 < parts[i].length) pleft[i] = opened(parts[i], ++part[i], to).e.mid;
      if (!(left[i] > 1e-9)) plan[i].ends = to;
      t = to;
      at = site ?? at;
      continue;
    }
    if (t >= end - 1e-9) break;
    // nothing to do: free until bed, a routine kind's window opening, the next day's routine, or a waiting task's part
    let to = Math.min(bed, (d + 1) * DAY);
    for (const r of daily) if (!done.has(r) && opens(r, d) > t) to = Math.min(to, opens(r, d));
    left.forEach((l, n) => {
      if (l > 1e-9 && !away(n)) to = Math.min(to, parts[n][part[n]].from);
    });
    put(t, to, 'free', null, null, -1);
    t = to;
  }
  if (t < end) put(t, end, 'free', null, null, -1);
  if (followed && pp) layAway(st, plan, parts, named, away, barred, who);
  const lanes = !followed && pp ? layHousehold(st, id, plan, parts, named, who, (i) => pp.steps[i]?.start) : null;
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
        for (const P of parts[i].slice(part[i] + 1)) u = past(opensAfter(P, u), P.e.mid, sl);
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
  return { days, plan, owed, routine, lanes };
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
// Field work is planned by the patch (Kim, 28 Dec 2026): how many patches of its field the hands on job `key` are to do on each day it
// stands in the timetable `lanes`, by the hours laid that day: {all (of how many), days: [[game day, patches]]}; null for other work.
function patchDays(st: State, lanes: Record<number, Laid[]>, key: string | null) {
  const j = key === null ? undefined : st.jobs.get(key),
    P = j ? patchesLeft(j) : null,
    by = new Map<number, number>();
  if (!P) return null;
  for (const m in lanes)
    for (const s of lanes[m])
      if (s.key === key)
        for (let d = Math.floor(s.from / DAY); d * DAY < s.to; d++) {
          const h = workBetween(Math.max(s.from, d * DAY), Math.min(s.to, (d + 1) * DAY));
          if (h > 0) by.set(d, (by.get(d) ?? 0) + h);
        }
  const sum = [...by.values()].reduce((n, h) => n + h, 0),
    days: [number, number][] = [];
  let hours = 0,
    done = 0;
  for (const [d, h] of [...by].sort((a, b) => a[0] - b[0])) {
    hours += h;
    const to = Math.round((P.left * hours) / sum);
    if (to > done) days.push([d, to - done]);
    done = to;
  }
  return { all: P.all, days };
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
export {
  agenda,
  after,
  past,
  worked,
  opensAfter,
  walk,
  workBetween,
  buildMenu,
  deadlineOf,
  patchDays,
  hiredDays,
  goalParts,
  keyTask,
  X_PAGE as PAGE,
};

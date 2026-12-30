// @sys sim/projectview [derived]: the household's projects over the year (Sim.projectsView, the Projects plan mode, page/ui2proj): the long,
// labour-heavy work that wants several hands across the seasons, one row a project, each step in its season window, and each hand's load
// a day under them, where projects meet on the same hands. A view computed when the page asks; it writes nothing.
// Kim, 18 Dec 2026 (thread "Review and improve the plan panel"): the plan strip is for tasks, a day and a week; broader planning over the
// season against the harvest windows is a plan mode of its own, project-centric, with the projects' overlaps visible. One project per
// crop, its fields folded in (the concern is bringing that harvest in); the haymaking; and the plan's other work of a day's hand-hours or
// more (PROJECT.min), the wood and the building each one project. The work is counted in hand-hours, not days on the calendar: a step's
// days are its hand-hours over its crew's free hours a day. The view flags clashes and closing windows first (Kim: primarily flag
// conflicts, concerns and problems; pointers second). The household level only for now; a village's projects later, at its own level.
import type { State, Field, Job, SitePlace, RecordStep, PawnTask, ProjectPlan } from '../types.ts';
import type { Laid } from './laying.ts';
import { DAY, YEAR, YEAR_DAYS, WEEK_DAYS, WORK, cal } from './rules.ts';
import { CROPS } from './crops.ts';
import { ripeAfter } from './weather.ts';
import { KINDS, goalSteps } from './kinds.ts';
import { wasBroken } from './fieldrec.ts';
import { sowSpan, hoursOf, lastDay, HAYING } from './windows.ts';
import { stepEstimate } from './estimate.ts';
import { sharesOf } from './parts.ts';
import { isHand } from './ages.ts';
import { taskPlan, headOf, byHand } from './steps.ts';
import { agenda } from './strip.ts';
import { projectsOf, lacks } from './projects.ts';
import { SHOPS } from './workshops.ts';
import { FACILITY } from './facilityrecords.ts';
import { farmTimber } from './cottageplan.ts';
import { RUNGS, OUTBUILDINGS } from './ladder.ts';
import { FELL_MAX, timberFree, timberOf as timberHome } from './wood.ts';
import { cutLeft } from './cutting.ts';
import { rolesOf, needsOf } from './projectroles.ts';
import { goodsAhead, type Goods, type Work } from './projectgoods.ts';
import { finished, clearingLeft } from './expansion.ts';
import { owedByWeek } from './levies.ts';
import * as Holy from './holytime.ts';
import { handsOf, seasonKey } from './grants.ts';

// min: the hand-hours from which the plan's other work is a project (Kim, 18 Dec: about a day's work for one hand; work for one hand a
// day or two hands half a day is the same); days: the year shown, in game days; meet: the hours two steps must share to be in each other's way,
// or half of the shorter one (the hours of a step are an estimate, and its people begin the next as they are done)
const PROJECT = { min: 9, days: 48, meet: DAY / 2 };
// The plan's other work by family: one project each (the wood for the year; the building of the farm)
const FAMILY: Record<string, string> = {
  wood: 'wood',
  firewood: 'wood',
  timber: 'wood',
  leftTimber: 'wood',
  poles: 'wood',
  farmstead: 'build',
  upgrade: 'build',
  stonebase: 'build',
  stonewalls: 'build',
  tileroof: 'build',
  outbuilding: 'build',
  publicwork: 'build',
  raise: 'build',
  quarry: 'build',
  housewell: 'build',
  cobble: 'build',
};
// The goals counted in trees, trips or loads, whose number the player sets: the most of one task (sim/wood FELL_MAX; the others' the same)
const COUNTED = new Set(['wood', 'fishing', 'hunting', 'digging', 'brewing']);
// The household's daily round, never a project even when the plan holds it as a one-off task
const CHORE = new Set(['herd', 'spin']);
type Win = { open: number; close: number; what: string };
// A task of the plan a step stands for, or would once it is in the plan: `task` names it as the plan op `add` does; i its place among the
// plan's tasks, null while it is not in the plan; hours its hand-hours in the step; set: the player gave it its hour
type StepTask = { task: Record<string, unknown>; i: number | null; hours: number; set: boolean; who?: string }; // who: a crop's, by hand
type Step = {
  id: string; // names the step, for a move of it (Move)
  tasks: StepTask[]; // none for work that cannot be planned yet (the harvest of a crop still to sow)
  kind: string; // its work's kind (sim/kinds): plow, sow, reap, mow, ...
  label: string; // 'sow', 'harvest', 'hay', or the plan task's kind
  hours: number; // hand-hours
  start: number; // game hours
  end: number;
  crew: number[];
  win: Win | null;
  wait: number | null; // the hour it may not begin before (the crop ripe), shown as the wait from the step before
  planned: boolean; // laid by the plan (its agenda's hours), not by the player and not reckoned here
  open: boolean; // work of a household planned by hand that is not in its plan: nobody does it until it is
  meets: Meet[]; // the other steps its hands are wanted for on the same days, over their free hours
  clash: boolean; // it meets any
  late: boolean;
  count: { n: number; most: number } | null; // the trees, trips or loads still to do, and the most the player may ask for
  takes: { need: number; home: number } | null; // a building's timber: what it wants, what is home for it as it begins
  cuts: number | null; // the firewood a cutting makes
};
// Another step met: its project's key and its label, the hands both want, and the hours the two share
type Meet = { key: string; label: string; who: number[]; from: number; to: number };
type Project = {
  key: string;
  kind: 'crop' | 'ground' | 'hay' | 'wood' | 'build' | 'torp' | 'shop' | 'work';
  name: string;
  crop: string | null;
  icon: string; // a page icon name hint: the crop, or the step's kind
  fields: { tile: number; stage: string }[];
  tiles: number[]; // where its work is, for the map
  steps: Step[];
  spare: number | null; // game days between the tightest step's end and its window's close
  todo?: string | null; // a workshop's: the job of its open stage while it is posted and in nobody's plan, for the head to put there
};

// The free hours a hand has in a working day
const FREE = WORK[1] - WORK[0];
// A span of `hours` hand-hours from `start` for `crew`, its end carried over the nights: the working days it takes at `free` hours a hand
function spanEnd(start: number, hours: number, crew: number, free: number) {
  return start + (hours / (Math.max(1, crew) * free)) * DAY;
}

// A step reckoned as if it were moved: to begin at `start`, worked by `crew` (either left out: as it is). What a bar held shows
type Move = { id: string; start?: number; crew?: number[] };
type Planned = {
  kind: string;
  site: number;
  key: string | null;
  i: number;
  task: Record<string, unknown>;
  goal: PawnTask; // the plan's own record of it
  who: number[];
  set: number | null; // the hour the player gave it (step.start), null while the agenda lays it
  e: { starts: number | null; ends: number | null; hours: { mid: number } | null } | null;
};
// What every step of the view reckons with: the household, its hands, the year shown and the plan's tasks as its agenda lays them
type Ctx = {
  st: State;
  hid: number;
  hh: State['households'][number];
  f: State['farmsteads'][number];
  crew0: number[];
  free: number;
  y0: number;
  yEnd: number;
  planned: Planned[];
  move: Move | null;
  byHand: boolean;
  est: (
    tile: number,
    x: { kind: string; hours?: number; n: number; job?: Job | null },
    on: Record<string, unknown> | null,
  ) => number;
};
// The plan's one-off tasks, laid by its agenda where it lays them (sim/strip agenda), and the hands they are given to
function plannedTasks(st: State, id: number, hands: number[]): Planned[] {
  const pp = taskPlan(st, id),
    A = agenda(st, id),
    laid = (A && A.plan) || [];
  return (pp ? pp.tasks : []).map((t, i) => {
    const { kind, site, key = null } = t,
      s = pp!.steps[i],
      e =
        laid.find((x) => (key !== null ? x.key === key : x.kind === kind && x.site === site && x.part === t.part)) ||
        null,
      which = { ...(t.what === undefined ? {} : { what: t.what }), ...(t.part === undefined ? {} : { part: t.part }) },
      task = key !== null ? { key } : { [kind]: site, ...which };
    return {
      kind,
      site,
      key,
      i,
      task,
      goal: t,
      who: (s.who || []).filter((m: number) => hands.includes(m)),
      set: s.start ?? null,
      e,
    };
  });
}
function context(st: State, id: number, move: Move | null): Ctx | null {
  const p = st.pawns[id];
  if (!p || p.died !== null || p.household === null) return null;
  const hid = p.household,
    hh = st.households[hid];
  if (!hh || hh.farmstead === null) return null;
  const head = headOf(st, id) ?? id,
    hands = hh.members.filter((m) => st.pawns[m] && isHand(st, st.pawns[m])),
    crew0 = hands.length ? hands : [id],
    y0 = (Math.floor(st.t / DAY) - cal(st.t).sday) * DAY;
  return {
    st,
    hid,
    hh,
    f: st.farmsteads[hh.farmstead],
    crew0,
    free: FREE,
    y0,
    yEnd: y0 + PROJECT.days * DAY,
    planned: plannedTasks(st, id, hands),
    move,
    byHand: byHand(st, hid),
    // a step's hours left by the one estimate (sim/estimate), for one hand, walks included: its posted job's, where it has one
    est: (tile, x, on) =>
      stepEstimate(
        st,
        head,
        hid,
        tile,
        { kind: x.kind, hours: x.hours ?? KINDS[x.kind].hours ?? 0, n: x.n, job: x.job ?? null },
        on,
        [crew0[0]],
      ).mid,
  };
}
// Whether task x of a step has the hour the one before it ends at, not the one the agenda, which knows of no hours, lays it at: by hand, with
// no hour of its own, right behind a task of the step given to the same people that has one or follows one (page/ui2crop laneCropsHand)
function follows(c: Ctx, x: Planned, pls: Planned[]): boolean {
  if (!c.byHand || x.set !== null) return false;
  const was = c.planned.filter(
    (y) => y.i < x.i && (x.who.length ? y.who.some((m) => x.who.includes(m)) : !y.who.length),
  );
  // the last before it of each of its people's is one and the same
  const y = was.at(-1);
  if (!y || !pls.includes(y) || [...y.who].sort().join() !== [...x.who].sort().join()) return false;
  return y.set !== null || follows(c, y, pls);
}
// Where a step stands: from the hour it is moved to, the player gave it or the agenda lays it, else as soon as it may begin (`from`), and
// never before that; its hand-hours over its crew's free hours from there. pls: the plan's tasks for it, all: every task it stands for
function lay(c: Ctx, id: string, from: number, hours: number, pls: Planned[], tasks: StepTask[]) {
  const mv = c.move && c.move.id === id ? c.move : null,
    starts = pls.flatMap((x) =>
      x.set !== null ? [x.set] : x.e && x.e.starts !== null && !follows(c, x, pls) ? [x.e.starts] : [],
    ),
    named = [...new Set(pls.flatMap((x) => x.who))],
    crew = mv && mv.crew ? mv.crew : named.length ? named : c.crew0,
    first = starts.length ? Math.min(...starts) : from,
    start = Math.max(from, c.st.t, mv && mv.start !== undefined ? mv.start : first);
  return {
    id,
    tasks,
    crew,
    start,
    end: spanEnd(start, hours, crew.length, c.free),
    planned: starts.length > 0 && first >= from - 1e-6 && !mv && pls.every((x) => x.set === null),
    open: c.byHand && tasks.some((x) => x.i === null),
  };
}
const step = (o: Partial<Step> & Pick<Step, 'id' | 'kind' | 'label' | 'hours' | 'start' | 'end' | 'crew'>): Step => ({
  tasks: [],
  open: false,
  win: null,
  wait: null,
  planned: false,
  meets: [],
  clash: false,
  late: false,
  count: null,
  takes: null,
  cuts: null,
  ...o,
});

// ---- one project per crop: its fields' sowing and harvest ----
// The farm's fields by crop, and a field planned on fresh ground (a plant task where no field lies yet) as barley, as the plant act sows it
function fieldsByCrop(c: Ctx) {
  const byCrop = new Map<string, Field[]>(),
    fields = c.f.fields || [];
  for (const fd of fields) {
    if (!CROPS[fd.crop] || !CROPS[fd.crop].sow || fd.crop === 'fallow') continue;
    byCrop.set(fd.crop, [...(byCrop.get(fd.crop) || []), fd]);
  }
  const wait = waiting(c);
  for (const pl of c.planned)
    if (
      pl.kind === 'plant' &&
      !fields.some((fd) => fd.tile === pl.site) &&
      !wait.some((p) => p.steps[0].place === pl.site)
    )
      byCrop.set('barley', [
        ...(byCrop.get('barley') || []),
        { tile: pl.site, crop: 'barley', stage: 'scrub' } as Field,
      ]);
  return byCrop;
}
type Reckon = {
  sow: { hours: number; from: number; fields: number; at: Map<number, number> }; // at: each field's hand-hours, by its tile
  harvest: { hours: number; from: number; last: number; close: number; at: Map<number, number> }; // at: of the fields sown alone
  standing: { from: number; last: number };
};
// One field's sowing still to do this year: its hours and the hour it may begin; -Infinity when it is sown
function fieldSowing(c: Ctx, fd: Field, R: Reckon, on: Record<string, unknown>) {
  if (!(c.f.fields || []).includes(fd)) {
    // new ground: break, hoe and sow (Kim, 2 Dec: one job); ground broken before needs no breaking
    for (const kind of wasBroken(c.st.w, fd.tile) ? ['plow'] : ['break', 'plow'])
      R.sow.hours += c.est(fd.tile, { kind, n: 1 }, null);
    const opens = hoursOf(c.st, sowSpan('barley', c.st.w, fd.tile)!).opens;
    R.sow.from = Math.min(R.sow.from, opens);
    return opens;
  }
  const plant = goalSteps(c.st, c.hid, 'plant', fd.tile, { kind: 'plant', site: fd.tile });
  if (!plant || !plant.steps.length) return -Infinity;
  for (const x of plant.steps) {
    R.sow.hours += c.est(fd.tile, x, on);
    R.sow.from = Math.min(R.sow.from, x.from);
  }
  return Math.max(c.st.t, ...plant.steps.map((x) => x.from));
}
// The crop's fields reckoned: the sowing still to do, the harvest (from the first field ripe to the last, closing at the first field's
// last day), the fields already sown among them
function reckonCrop(c: Ctx, crop: string, fds: Field[]): Reckon {
  const C = CROPS[crop] as (typeof CROPS)['barley'],
    R: Reckon = {
      sow: { hours: 0, from: Infinity, fields: 0, at: new Map() },
      harvest: { hours: 0, from: Infinity, last: -Infinity, close: Infinity, at: new Map() },
      standing: { from: Infinity, last: -Infinity },
    },
    H = R.harvest;
  for (const fd of fds) {
    const on = { field: fd, farm: c.f },
      before = R.sow.hours,
      sown = fieldSowing(c, fd, R, on);
    let ripe = -Infinity;
    if (sown > -Infinity) {
      R.sow.fields++;
      R.sow.at.set(fd.tile, R.sow.hours - before);
      // sown this year: ripe by its tile's degree-days after (sim/weather ripeAfter), reaped in its hours, carried in
      ripe = sown + (ripeAfter(c.st.w, fd.tile, crop, Math.floor(sown / DAY)) ?? YEAR_DAYS) * DAY;
      H.hours += c.est(fd.tile, { kind: 'reap', hours: C.hours.reap ?? KINDS.reap.hours, n: 1 }, on);
    } else {
      const hv = goalSteps(c.st, c.hid, 'harvest', fd.tile, { kind: 'harvest', site: fd.tile });
      if (hv && hv.steps.length) {
        const hours = hv.steps.reduce((n, x) => n + c.est(fd.tile, x, on), 0);
        H.hours += hours;
        H.at.set(fd.tile, hours);
        ripe = Math.max(c.st.t, hv.steps[0].from);
        R.standing.from = Math.min(R.standing.from, ripe);
        R.standing.last = Math.max(R.standing.last, ripe);
      }
    }
    if (ripe > -Infinity) {
      H.from = Math.min(H.from, ripe);
      H.last = Math.max(H.last, ripe);
    }
    const L = lastDay(c.st, { kind: 'reap', field: fd } as never);
    if (L !== null && L !== undefined) H.close = Math.min(H.close, hoursOf(c.st, [L, L]).close);
  }
  return R;
}
// The tasks of goal kind `name` at tiles, each with its hand-hours, and those of them in the plan: in the plan's order, which is the order
// the fields are worked in, those not in it last. Of a field cut into parts (sim/parts) a task each, and one for what is in none
function tasksAt(c: Ctx, name: string, at: Map<number, number>): [Planned[], StepTask[]] {
  const pls = c.planned.filter((x) => x.kind === name && at.has(x.site)),
    tasks = [...at].flatMap(([tile, hours]) => {
      const mine = pls.filter((x) => x.site === tile),
        none = { task: { [name]: tile }, i: null, set: false, who: '' };
      if (!mine.length) return [{ ...none, hours }];
      const { each, rest } = sharesOf(
        c.st,
        c.hid,
        mine.map((x) => x.goal),
      );
      return [
        ...mine.map((pl, k) => ({
          task: pl.task,
          i: pl.i,
          hours: hours * each[k],
          set: pl.set !== null,
          who: [...pl.who].sort().join(),
        })),
        ...(rest > 0 ? [{ ...none, hours: hours * rest }] : []),
      ];
    });
  return [pls, tasks.sort((a, b) => (a.i ?? Infinity) - (b.i ?? Infinity) || 0)];
}
// The hours the first and the last field of a crop are ripe with its sowing laid at `sow` (ripeIn: the hours to ripen from a sowing): the
// first a field's share of the sowing in, the last at its end; the fields sown before it by their own days, where they ripen after it is
// begun (else theirs is the harvest before this sowing)
function ripeWith(R: Reckon, sow: Step, ripeIn: (t: number) => number) {
  const from = sow.start + (sow.end - sow.start) / R.sow.fields + ripeIn(sow.start),
    last = sow.end + ripeIn(sow.end);
  return R.standing.from >= sow.start
    ? { from: Math.min(R.standing.from, from), last: Math.max(R.standing.last, last) }
    : { from, last };
}
function cropSteps(c: Ctx, crop: string, fds: Field[]): Step[] {
  const C = CROPS[crop] as (typeof CROPS)['barley'],
    R = reckonCrop(c, crop, fds),
    tiles = fds.map((fd) => fd.tile),
    // the hours to ripen from a sowing at hour t, by the first field's tile's degree-days (sim/weather ripeAfter)
    ripeIn = (t: number) => (ripeAfter(c.st.w, tiles[0], crop, Math.floor(t / DAY)) ?? YEAR_DAYS) * DAY,
    steps: Step[] = [];
  let t = c.st.t,
    sow: Step | null = null;
  if (R.sow.hours > 0) {
    const W = hoursOf(c.st, sowSpan(crop, c.st.w, tiles[0])!),
      hours = R.sow.hours,
      L = lay(c, `crop:${crop}/sow`, R.sow.from, hours, ...tasksAt(c, 'plant', R.sow.at));
    sow = step({ kind: 'sow', label: 'sow', hours, ...L });
    sow.win = { open: W.opens, close: W.close, what: 'sowing' };
    steps.push(sow);
    t = sow.end;
  }
  if (R.harvest.hours > 0) {
    const n = fds.length,
      { from, last } = sow ? ripeWith(R, sow, ripeIn) : R.harvest,
      hours = R.harvest.hours,
      // the agenda's laying stands once the crop is ripe; laid before (next year's crop), the harvest waits for it
      L = lay(c, `crop:${crop}/harvest`, Math.max(t, from), hours, ...tasksAt(c, 'harvest', R.harvest.at)),
      end = Math.max(L.end, spanEnd(last, hours / n, L.crew.length, c.free)),
      // the close that follows the crop's ripening: this year's window has closed when the crop is next year's
      close = R.harvest.close + Math.max(0, Math.ceil((from - R.harvest.close) / YEAR)) * YEAR;
    const s = step({ kind: 'reap', label: 'harvest', hours, ...L, end, wait: sow ? from : null });
    if (Number.isFinite(close)) s.win = { open: from, close, what: C.lost ? 'lost standing' : 'frost' };
    steps.push(s);
  }
  return steps;
}
function cropProjects(c: Ctx): Project[] {
  const out: Project[] = [];
  for (const [crop, fds] of fieldsByCrop(c)) {
    const steps = cropSteps(c, crop, fds);
    if (steps.length)
      out.push({
        key: `crop:${crop}`,
        kind: 'crop',
        name: crop,
        crop,
        icon: crop,
        fields: fds.map((fd) => ({ tile: fd.tile, stage: fd.stage })),
        tiles: fds.map((fd) => fd.tile),
        steps,
        spare: null,
      });
  }
  return out;
}
// ---- new ground that waits for the season its head chose to clear it in (sim/courses; Kim, 30 Dec 2026): one project a season ----
const waiting = (c: Ctx) =>
  projectsOf(c.st, 'household', c.hid).filter((p) => p.what === 'field' && p.opens !== undefined && p.opens > c.st.t);
function groundProjects(c: Ctx): Project[] {
  const by = new Map<number, Map<number, number>>(); // the hour it opens: the hours to make each field, by its tile
  for (const p of waiting(c)) {
    if (p.opens! >= c.yEnd) continue; // past the year shown
    const at = by.get(p.opens!) ?? new Map<number, number>(),
      tile = p.steps[0].place!;
    at.set(
      tile,
      p.steps.slice(p.open).reduce((n, s) => n + c.est(tile, { kind: s.kind, hours: s.hours, n: 1 }, null), 0),
    );
    by.set(p.opens!, at);
  }
  return [...by]
    .sort(([a], [b]) => a - b)
    .map(([opens, at]) => {
      const key = `ground:${opens}`,
        hours = [...at.values()].reduce((n, h) => n + h, 0),
        tiles = [...at.keys()],
        L = lay(c, `${key}/clear`, opens, hours, ...tasksAt(c, 'plant', at));
      return {
        key,
        kind: 'ground',
        name: 'new fields',
        crop: null,
        icon: 'clear',
        fields: tiles.map((tile) => ({ tile, stage: 'scrub' })),
        tiles,
        steps: [step({ kind: 'clear', label: 'clear', hours, ...L, wait: opens })],
        spare: null,
      };
    });
}
// ---- the haymaking: the farm's meadows still standing in grass this year ----
function hayProject(c: Ctx): Project | null {
  const own = (c.f.meadows || []).map((m) => m.tile),
    // its meadows, and the grass elsewhere the plan is to mow
    meadows = [
      ...(c.f.meadows || []).filter((m) => m.stage === 'grass').map((m) => ({ tile: m.tile, stage: m.stage })),
      ...c.planned
        .filter((x) => x.kind === 'hay' && !own.includes(x.site))
        .map((x) => ({ tile: x.site, stage: 'grass' })),
    ];
  const at = new Map<number, number>();
  let hours = 0,
    from = Infinity;
  for (const m of meadows) {
    const s = goalSteps(c.st, c.hid, 'hay', m.tile, { kind: 'hay', site: m.tile });
    if (!s || !s.steps.length) continue;
    at.set(
      m.tile,
      s.steps.reduce((n, x) => n + c.est(m.tile, x, null), 0),
    );
    hours += at.get(m.tile)!;
    from = Math.min(from, s.steps[0].from);
  }
  if (hours <= 0) return null;
  const W = hoursOf(c.st, HAYING),
    L = lay(c, 'hay', Math.max(from, W.opens), hours, ...tasksAt(c, 'hay', at)),
    s = step({ kind: 'mow', label: 'hay', hours, ...L });
  s.win = { open: W.opens, close: W.close, what: 'end of haymaking' };
  return {
    key: 'hay',
    kind: 'hay',
    name: 'haymaking',
    crop: null,
    icon: 'hay',
    fields: meadows,
    tiles: meadows.map((m) => m.tile),
    steps: [s],
    spare: null,
  };
}
// ---- the plan's other work of a day's hand-hours or more: the wood, the building, and each other task by its kind ----
// The timber a building task still wants, and whether it is under way, what it wants kept for it (sim/wood timberKept)
function timberOf(c: Ctx, pl: Planned): { n: number; held: boolean } | null {
  if (pl.kind !== 'outbuilding' && pl.kind !== 'upgrade') return null;
  const what = pl.goal.what ?? 'cottage',
    g = goalSteps(c.st, c.hid, pl.kind, pl.site, pl.goal),
    p = g && (g.where as { project?: ProjectPlan | null }).project,
    own = what === 'cottage' ? farmTimber(c.st, c.f) : null;
  if (p) return { n: p.steps.slice(p.open).reduce((n, s) => n + lacks(s, s.timber), 0), held: true };
  if (own) return { n: lacks(own.site, own.need), held: true };
  return { n: (OUTBUILDINGS[what] || RUNGS[what])?.needs.timber ?? 0, held: false };
}
const nameOf = (pl: Planned) => `${pl.kind}:${pl.key ?? pl.site}${pl.goal.what ? `/${pl.goal.what}` : ''}`;
function otherStep(c: Ctx, pl: Planned, hours: number, from: number) {
  const one = pl.who.length ? pl : { ...pl, who: [c.crew0[0]] },
    L = lay(c, nameOf(pl), from, hours, [one], [{ task: pl.task, i: pl.i, hours, set: pl.set !== null }]),
    { n, got = 0 } = pl.goal as { n?: number; got?: number },
    trees = Math.floor(c.st.w.trees[pl.site]), // a felling ends with the trees that stand (sim/wood fell), its timber lying there brought home
    most = pl.kind === 'wood' ? Math.max(1, Math.min(FELL_MAX, trees)) : FELL_MAX,
    left = Math.max(0, Math.ceil((n ?? 0) - got));
  return step({
    kind: pl.kind,
    label: pl.kind,
    hours,
    ...L,
    end: Math.max(L.end, L.start + 0.5),
    count: COUNTED.has(pl.kind) && n !== undefined ? { n: Math.min(left, most), most } : null,
  });
}
// The cutting at the house (the task firewood): its amount, or all the timber no building holds back, what the plan's fellings still bring
// with it, so its hours are those trees'; begun once some is home, not done before the last of it is. Its deadline is the store running out (Kim, 28 Dec 2026)
function cutting(c: Ctx, pl: Planned, works: Work[]) {
  const asked = cutLeft(c.st, c.hh),
    n = asked === Infinity ? 0 : Math.ceil(asked),
    fells = works.filter((x) => x.does === 'fell'),
    home = timberFree(c.st, c.hh),
    felled = n && home >= asked ? 0 : Math.max(0, ...fells.map((x) => x.end)), // its amount is home: no felling to wait for
    from = home > 0 ? c.st.t : felled,
    P = c.st.ECON.woodPerTrip,
    done = (end: number) => goodsAhead(c.st, c.hh, [...works, { id: 'cut', does: 'cut', start: 0, end, n }], c.yEnd),
    est = (n: number) => c.est(pl.site, { kind: 'firewood', n: Math.max(1, Math.ceil(n / P - 1e-9)) }, null),
    hours = est(done(Math.max(from, felled, pl.set ?? 0)).timber.cut),
    s = otherStep(c, pl, hours, from);
  if (s.end < felled) s.end = spanEnd(felled, est(P), s.crew.length, c.free);
  const goods = done(s.end),
    close = goods.fuel.uncut;
  s.cuts = goods.timber.cut;
  if (n) s.count = { n, most: Math.max(n, Math.floor(timberHome(c.hh) + fells.reduce((a, x) => a + x.n, 0))) };
  if (close !== null) s.win = { open: c.st.t, close, what: 'fuel' };
  return { s, goods };
}
// shops: the timber the workshops in the plan take (shopProjects)
function otherProjects(c: Ctx, shops: Work[]): { list: Project[]; goods: Goods } {
  const other = new Map<string, Project>(),
    works: Work[] = [...shops],
    put = (pl: Planned, s: Step) => {
      const fam = FAMILY[pl.kind] || null,
        key = fam || `work:${pl.kind}`,
        P = other.get(key) || {
          key,
          kind: (fam || 'work') as Project['kind'],
          name: fam ? (fam === 'wood' ? 'wood' : 'building') : pl.kind,
          crop: null,
          icon: fam === 'wood' ? 'chop' : fam === 'build' ? 'build' : pl.kind,
          fields: [],
          tiles: [],
          steps: [],
          spare: null,
        };
      P.steps.push(s);
      if (pl.site >= 0 && !P.tiles.includes(pl.site)) P.tiles.push(pl.site);
      other.set(key, P);
    },
    cut = c.planned.find((pl) => pl.kind === 'firewood' && pl.site === c.f.house);
  for (const pl of c.planned) {
    const e = pl.e;
    if (pl === cut || ['plant', 'harvest', 'hay'].includes(pl.kind) || CHORE.has(pl.kind) || shopTask(c, pl)) continue;
    if (!e || e.starts === null || e.ends === null || !e.hours) continue;
    const hours = e.hours.mid * Math.max(1, pl.who.length);
    if (hours < PROJECT.min && !FAMILY[pl.kind] && pl.set === null) continue;
    const s = otherStep(c, pl, hours, c.st.t),
      T = timberOf(c, pl);
    if (T && T.n > 0) works.push({ id: s.id, does: 'build', start: s.start, end: s.end, ...T });
    if (pl.kind === 'wood' && s.count)
      works.push({ id: s.id, does: 'fell', start: s.start, end: s.end, n: s.count.n * c.st.ECON.woodPerTrip });
    put(pl, s);
  }
  const C = cut ? cutting(c, cut, works) : null,
    goods = C ? C.goods : goodsAhead(c.st, c.hh, works, c.yEnd);
  if (C) put(cut!, C.s);
  // work shorter than PROJECT.min is a task of the plan strip's (Kim, 18 Dec), unless the player laid it here or it moves the goods shown
  const kept = (P: Project) =>
      (c.byHand && P.key === 'wood') || P.steps.some((s) => goods.timber.takes[s.id] || s.tasks.some((x) => x.set)),
    list = [...other.values()].filter((P) => kept(P) || P.steps.reduce((n, s) => n + s.hours, 0) >= PROJECT.min);
  return { list, goods };
}
// ---- the farms the household clears on new ground (sim/torp; Kim, 27 Dec 2026): one project each, a step a stage ----
// Its people build one in the hours the rest leaves, so its end is a forecast at the pace so far, at least TORP_PACE hand-hours a day;
// its load is on no hand, and nobody's face is on it: it is no one's until it is granted.
// @tunable TORP_PACE (Proposed): the hand-hours a day the forecast reckons with at least
const TORP_PACE = 4;
function torpProjects(c: Ctx): Project[] {
  const out: Project[] = [];
  for (const p of projectsOf(c.st, 'household', c.hid)) {
    if (p.what !== 'plot' || p.split || finished(p)) continue;
    const left = p.steps.map((s) => {
      const tiles = (s.places || []) as SitePlace[];
      return s.kind === 'clear'
        ? { kind: 'clear', all: clearingLeft(c.st, tiles, true), left: clearingLeft(c.st, tiles, false) }
        : { kind: s.kind, all: s.hours ?? 0, left: Math.max(0, (s.hours ?? 0) - (s.done ?? 0)) };
    });
    const worked = left.reduce((n, x) => n + x.all - x.left, 0),
      pace = Math.max(TORP_PACE, worked / Math.max(1, (c.st.t - (p.started ?? c.st.t)) / DAY));
    let at = c.st.t;
    const steps = left
      .filter((x) => x.left > 0)
      .map((x) => {
        const start = at;
        at += (x.left / pace) * DAY;
        return step({
          id: `torp:${p.id}/${x.kind}`,
          kind: x.kind,
          label: x.kind,
          hours: x.left,
          start,
          end: at,
          crew: [],
        });
      });
    if (steps.length)
      out.push({
        key: `torp:${p.id}`,
        kind: 'torp',
        name: 'new farm',
        crop: null,
        icon: 'torp',
        fields: [],
        tiles: [...new Set(p.steps.flatMap((s) => (s.places || []) as SitePlace[]).map((x) => x.tile))],
        steps,
        spare: null,
      });
  }
  return out;
}
// ---- a workshop begun (sim/workshops; Kim, 28 Dec 2026): one project each, a step a stage, with the hours left ----
// Raised as a farm is, in the hours the rest leaves: a forecast at TORP_PACE, on no hand's load, unless the plan lays its open stage
// (then that task is not shown again among the plan's other work: shopTask).
const shopTask = (c: Ctx, pl: Planned) => {
  const j = pl.key === null ? undefined : c.st.jobs.get(pl.key);
  return projectsOf(c.st, 'household', c.hid).find((p) => SHOPS.has(p.what) && j && j.project === p.id) ?? null;
};
function shopProjects(c: Ctx): { shops: Project[]; works: Work[] } {
  const works: Work[] = [],
    shops = projectsOf(c.st, 'household', c.hid)
      .filter((p) => SHOPS.has(p.what))
      .map((p) => {
        const pl = c.planned.find((x) => shopTask(c, x) === p),
          laid = pl && pl.e && pl.e.starts !== null && pl.e.ends !== null ? pl.e : null,
          fac = p.facility === undefined ? null : c.st.facilities[p.facility],
          open = fac ? FACILITY[fac.kind].stages[fac.stage] : null; // its hours done are kept on the building, also when given up between
        let at = c.st.t,
          todo: string | null = null;
        if (!pl) for (const [key, j] of c.st.jobs) if (j.project === p.id) todo = key;
        const steps = p.steps.slice(p.open).map((s, i) => {
          const hours = !i && open ? Math.max(0, open.hours - fac!.done) : (s.hours ?? 0),
            id = `shop:${p.id}/${p.open + i}`,
            task = pl ? pl.task : todo !== null && c.byHand ? { key: todo } : null,
            // the open stage stands as the plan's other work does, for the player to lay, once it is in the plan or may be put there
            L: Pick<Step, 'id' | 'start' | 'end' | 'crew'> =
              !i && task && (laid || !pl || pl.set !== null)
                ? lay(c, id, c.st.t, hours, pl ? [pl] : [], [
                    { task, i: pl ? pl.i : null, hours, set: !!pl && pl.set !== null },
                  ])
                : { id, start: at, end: at + (hours / TORP_PACE) * DAY, crew: [] };
          at = L.end;
          // its timber, held as it is begun, leaves the store with the stage in the plan
          const n = lacks(s, s.timber);
          if (!i && pl && n > 0) works.push({ id: L.id, does: 'build', start: L.start, end: L.end, n, held: true });
          return step({ kind: s.kind, label: s.kind, hours, ...L });
        });
        return {
          key: `shop:${p.id}`,
          kind: 'shop' as const,
          name: p.what,
          crop: null,
          icon: 'build',
          fields: [],
          tiles: [c.f.house],
          steps,
          spare: null,
          todo,
        };
      });
  return { shops, works };
}
// ---- each hand's load a day, and where it runs over its free hours ----
// The days of the year shown between two hours
function daysOf(c: Ctx, from: number, to: number) {
  const out: number[] = [];
  for (let d = Math.max(0, Math.floor((from - c.y0) / DAY)); d < PROJECT.days && c.y0 + d * DAY < to; d++) out.push(d);
  return out;
}
function loads(c: Ctx, projects: Project[]) {
  const load: Record<number, number[]> = {};
  for (const m of c.crew0) load[m] = new Array(PROJECT.days).fill(0);
  for (const s of projects.flatMap((P) => P.steps)) {
    const rate = s.hours / (Math.max(1, s.crew.length) * Math.max(1e-6, (s.end - s.start) / DAY));
    for (const m of s.crew)
      if (load[m])
        for (const d of daysOf(c, s.start, s.end)) {
          const a = c.y0 + d * DAY;
          load[m][d] += (rate * Math.max(0, Math.min(a + DAY, s.end) - Math.max(a, s.start))) / DAY;
        }
  }
  return load;
}
// ---- the hands of each game week (Kim, 29 Dec 2026: the work is planned by the season and tuned by the week, in days of hands) ----
// A hand-day is one hand's working day (c.free hours), the unit a step's days are reckoned in. A game week of the year shown:
// taken, the hand-days its work takes: the steps' (each hand's load, and a step nobody is named for where its bar stands) and those of
// the plan's tasks no step stands for (work under PROJECT.min, the daily round), as the agenda lays them; free, the hand-days the
// household's hands have in it from now on, less owed and holy; owed, the days its people owe outside (sim/levies); holy, the hand-days
// its faith is reckoned to claim (sim/holytime); of today, each only for the hours still to come. Owed and holy are known for the
// season it is: the levier names its days and the parish lays its holy days a season at a time.
type Week = { taken: number; free: number; owed: number; holy: number };
// The hours a day of the work on no hand's load: the plan's tasks no step stands for, over the days its agenda lays each on, and the steps
// nobody is named for, over their bars
function otherHours(c: Ctx, projects: Project[]) {
  const inStep = new Set(projects.flatMap((P) => P.steps.flatMap((s) => s.tasks.map((x) => x.i)))),
    out: number[] = new Array(PROJECT.days).fill(0),
    put = (start: number, to: number, hours: number) => {
      const end = Math.max(start, to),
        days = daysOf(c, start, Math.max(end, start + 1e-6));
      for (const d of days) {
        const a = c.y0 + d * DAY;
        out[d] +=
          hours *
          (end > start ? Math.max(0, Math.min(a + DAY, end) - Math.max(a, start)) / (end - start) : 1 / days.length);
      }
    };
  // a task's hours are one hand's: each it is given to works them (sim/ahead lays them on each one's row, as otherStep reckons them)
  for (const x of c.planned)
    if (!inStep.has(x.i) && x.e && x.e.hours && x.e.ends !== null)
      put(Math.max(c.st.t, x.set ?? x.e.starts ?? c.st.t), x.e.ends, x.e.hours.mid * Math.max(1, x.who.length));
  // a step nobody is named for (a new farm cleared, a workshop's stages to come) is its own people's work all the same, where its bar stands
  for (const s of projects.flatMap((P) => P.steps)) if (!s.crew.length) put(s.start, s.end, s.hours);
  return out;
}
function weeksOf(c: Ctx, projects: Project[], load: Record<number, number[]>): Week[] {
  const { st, hh, y0, free } = c,
    n = c.crew0.length,
    other = otherHours(c, projects),
    k = cal(st.t),
    owed = owedByWeek(st, hh, k),
    // of today's holy day and day owed, only the hours still to come: those gone by are out of the day already (left)
    holy = Holy.byWeek(st, hh, seasonKey(k), k.day - k.sday, k.day, (p) => handsOf(st, p), st.t),
    // the share of day d's working hours still to come
    left = (d: number) =>
      Math.min(1, Math.max(0, (y0 + d * DAY + WORK[1] - Math.max(st.t, y0 + d * DAY + WORK[0])) / free));
  return Array.from({ length: PROJECT.days / WEEK_DAYS }, (_, w) => {
    const days = Array.from({ length: WEEK_DAYS }, (_, i) => w * WEEK_DAYS + i),
      hours = days.reduce((h, d) => h + other[d] + c.crew0.reduce((x, m) => x + load[m][d], 0), 0),
      out = w < owed.length ? owed[w] : 0,
      rite = w < holy.length ? holy[w] / free : 0;
    return {
      taken: hours / free,
      free: Math.max(0, days.reduce((x, d) => x + left(d), 0) * n - out - rite),
      owed: out,
      holy: rite,
    };
  });
}
// A clash: a day a hand's load runs over its free hours where two steps share more of it than an estimate can tell (PROJECT.meet), whoever
// laid them: a bar never shows a clash for whose it is, only for where it stands. Late: a step ending past its window's close. Spare: the
// days left before the tightest window closes.
function flag(c: Ctx, projects: Project[], load: Record<number, number[]>) {
  const all = projects.flatMap((P) => P.steps.map((s) => ({ s, key: P.key })));
  for (const P of projects) {
    for (const s of P.steps) {
      s.late = !!s.win && s.end > s.win.close + 1e-6;
      s.meets = all.flatMap((o) => (o.s === s ? [] : meet(c, load, s, o.s, o.key)));
      s.clash = s.meets.length > 0;
    }
    const w = P.steps.filter((s) => s.win).map((s) => (s.win!.close - s.end) / DAY);
    P.spare = w.length ? Math.min(...w) : null;
  }
}
// Step o met by step s (at most one): the hours they share, and the hands both want who are over their free hours on a day of those
function meet(c: Ctx, load: Record<number, number[]>, s: Step, o: Step, key: string): Meet[] {
  const from = Math.max(s.start, o.start),
    to = Math.min(s.end, o.end);
  if (to - from <= Math.min(PROJECT.meet, (s.end - s.start) / 2, (o.end - o.start) / 2)) return [];
  const days = daysOf(c, from, to),
    who = s.crew.filter((m) => o.crew.includes(m) && load[m] && days.some((d) => load[m][d] > c.free + 0.05));
  return who.length ? [{ key, label: o.label, who, from, to }] : [];
}
// Sim.projectsView(st, id): the projects of pawn id's household (its head's, or its own as a household of one), over a year from the start
// of the season it is now. {y0 (the first game hour shown), yEnd, days, free (a hand's free hours a day), hands [ids], projects [Project],
// load {hand: hours a day, PROJECT.days of them}, weeks (the hands of each game week: Week), today, season (the season y0 opens),
// goods (the timber and the firewood at home over the year, sim/projectgoods), byHand (its head plans it by hand),
// roles (what its head has to look after, sim/projectroles),
// starts (the hour each task of the plan begins at, in the plan's order, null for one not laid)}; null for a pawn with no farm.
// With `move` a step reckoned where a held bar stands (Move), the rest as they are.
function projectsView(st: State, id: number, move: Move | null = null) {
  const c = context(st, id, move);
  if (!c) return null;
  const hay = hayProject(c),
    { shops, works } = shopProjects(c),
    { list, goods } = otherProjects(c, works),
    projects = [...cropProjects(c), ...groundProjects(c), ...(hay ? [hay] : []), ...list, ...shops, ...torpProjects(c)],
    load = loads(c, projects);
  for (const s of projects.flatMap((P) => P.steps)) s.takes = goods.timber.takes[s.id] ?? null;
  flag(c, projects, load);
  const { y0, yEnd, free, crew0 } = c,
    sown = c.planned.filter((x) => x.kind === 'plant').map((x) => x.site),
    roles = rolesOf(st, c.hh, c.f, sown);
  const starts = c.planned.map((x) => x.set ?? x.e?.starts ?? null),
    season = cal(st.t).season;
  return {
    y0,
    yEnd,
    days: PROJECT.days,
    free,
    hands: crew0,
    projects,
    load,
    weeks: weeksOf(c, projects, load),
    today: st.t,
    season,
    starts,
    goods,
    byHand: c.byHand,
    roles,
    needs: needsOf(roles, goods),
  };
}
// ---- a step laid ----
// Sim.layStep(st, id, step, {start, crew, n, out}): step `step` of pawn id's projects (Step.id) laid to begin at hour `start` by
// `crew`, of `n` trees, trips or loads still to do (any left out: as it is), or taken off the plan (out: every one of
// a list of steps), as the args of the op lay
// (sim/laying): {lay, undo (that lays the plan back)}; null for a step that cannot be
// planned. Its tasks follow one another from there (in a household planned by hand the first alone has an hour, and the others follow it:
// page/ui2crop), before the tasks that begin after it, so that the plan's order is the bars'; and the
// other steps keep the hours they are shown at, written down as theirs: no bar moves but the one the player moves (Kim, 2 Dec 2026:
// a plan's starts are fixed, and work that meets other work shows it). The cutting with no hour of its own goes with its felling. Reads only.
type To = { start?: number; crew?: number[]; n?: number; out?: boolean };
function layStep(st: State, id: number, step: string | string[], to: To) {
  const ids = typeof step === 'string' ? [step] : step,
    v = projectsView(st, id, { id: ids[0], start: to.start, crew: to.crew }),
    all = v ? v.projects.flatMap((P) => P.steps) : [],
    mine = all.filter((x) => ids.includes(x.id) && x.tasks.length > 0),
    pp = taskPlan(st, id);
  if (!v || !mine.length) return null;
  const lay: Laid[] = to.out
    ? mine.flatMap((s) => s.tasks.filter((x) => x.i !== null).map((x) => ({ task: x.task, out: true })))
    : layMine(v, mine[0], to);
  for (const o of all)
    if (!mine.includes(o) && o.cuts === null && o.tasks.some((x) => x.i !== null && !x.set))
      for (const x of follow(v, o))
        if (x.i !== null && !(v.byHand && (x.set || x.start === null))) lay.push({ task: x.task, start: x.start });
  return { lay: { tasks: lay }, undo: { tasks: lay.map((x) => asItIs(pp ? pp.steps : [], x, all)) } };
}
// The tasks of step s itself laid as `to` asks
function layMine(v: { byHand: boolean; free: number; starts: (number | null)[] }, s: Step, to: To): Laid[] {
  const given = to.crew || s.tasks.some((x) => x.i === null), // to one crew, all of it one after another
    mine = follow(v, given ? { ...s, tasks: s.tasks.map((x) => ({ ...x, who: '' })) } : s),
    own = new Set(mine.map((x) => x.i)),
    others = v.starts.filter((_, i) => !own.has(i)),
    before = others.findIndex((x) => x !== null && x > s.start + 1e-6),
    at = before < 0 ? others.length : before,
    // the crew the panel shows, where the player chose it or the work is new to the plan
    crew = given ? { hand: s.crew } : {},
    count = to.n === undefined ? {} : { n: to.n };
  return mine.map((x, k) => ({ task: x.task, start: x.start, at: at + k, ...crew, ...count }));
}
// A step's tasks, each from the hour the one before it is done: by hand the first of each of its people's alone, as the others follow it; an
// automatic household's timetable lays a task with no hour of its own in the first free ones, so there each is given its hour
function follow(v: { byHand: boolean; free: number }, s: Step) {
  let t = s.start;
  return s.tasks.map((x, k) => {
    const start = !v.byHand ? t : s.tasks.findIndex((y) => y.who === x.who) === k ? s.start : null;
    t = spanEnd(t, x.hours, s.crew.length, v.free);
    return { ...x, start };
  });
}
// Task `task` of the plan, its step s at place i, whole: laid again after it was taken off it is as it was, its amount, days and hands,
// whether the player keeps it, and whether it was cut from the one before
function wasLaid(s: RecordStep, i: number, task: Laid['task']): Laid {
  const dates = {
    ...(s.from === undefined ? {} : { from: s.from }),
    ...(s.by === undefined || s.byAuto ? {} : { by: s.by }),
  };
  return {
    task: { ...task, ...amountOf(s), ...dates },
    start: s.start ?? null,
    hand: [...(s.who || [])],
    at: i,
    ...(s.kept ? { keep: true } : {}),
    ...(s.cut ? { cut: true } : {}),
  };
}
// What is still to do of a task counted in trees, trips or loads; a part of a field comes back with what is done of it (sim/parts)
function amountOf(s: RecordStep): { n?: number; got?: number } {
  const { n, got, part } = s.what.goal ?? {};
  return n === undefined ? {} : part === undefined ? { n: Math.max(1, Math.ceil(n - (got ?? 0))) } : { n, got };
}
// Laid task x as the plan has it now
function asItIs(steps: RecordStep[], x: Laid, all: Step[]): Laid {
  const step = all.find((s) => s.tasks.some((y) => y.task === x.task))!,
    i = step.tasks.find((y) => y.task === x.task)!.i,
    s = i === null ? null : steps[i];
  if (!s) return { task: x.task, out: true };
  if (x.out) return wasLaid(s, i!, x.task);
  return {
    task: x.task,
    start: s.start ?? null,
    ...(x.hand ? { hand: [...(s.who || [])] } : {}),
    ...(x.at !== undefined ? { at: i! } : {}),
    ...(x.n !== undefined ? amountOf(s) : {}),
  };
}
const X_PAGE = ['projectsView', 'layStep'] as const;
export type { Move, Project, Step };
export { PROJECT, projectsView, layStep, wasLaid, X_PAGE as PAGE };

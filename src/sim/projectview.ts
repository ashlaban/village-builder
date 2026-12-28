// @sys sim/projectview [derived]: the household's projects over the year (Sim.projectsView, the Projects plan mode, page/ui2proj): the long,
// labour-heavy work that wants several hands across the seasons, one row a project, each step in its season window, and each hand's load
// a day under them, where projects meet on the same hands. A view computed when the page asks; it writes nothing.
// Kim, 18 Dec 2026 (thread "Review and improve the plan panel"): the plan strip is for tasks, a day and a week; broader planning over the
// season against the harvest windows is a plan mode of its own, project-centric, with the projects' overlaps visible. One project per
// crop, its fields folded in (the concern is bringing that harvest in); the haymaking; and the plan's other work of a day's hand-hours or
// more (PROJECT.min), the wood and the building each one project. The work is counted in hand-hours, not days on the calendar: a step's
// days are its hand-hours over its crew's free hours a day. The view flags clashes and closing windows first (Kim: primarily flag
// conflicts, concerns and problems; pointers second). The household level only for now; a village's projects later, at its own level.
import type { State, Field, Job, SitePlace } from '../types.ts';
import { DAY, YEAR, YEAR_DAYS, WORK, cal } from './rules.ts';
import { CROPS } from './crops.ts';
import { ripeAfter } from './weather.ts';
import { KINDS, goalSteps } from './kinds.ts';
import { wasBroken } from './fieldrec.ts';
import { sowSpan, hoursOf, lastDay, HAYING } from './windows.ts';
import { stepEstimate } from './estimate.ts';
import { isHand } from './ages.ts';
import { taskPlan, headOf } from './steps.ts';
import { agenda } from './strip.ts';
import { projectsOf } from './projects.ts';
import { SHOPS } from './workshops.ts';
import { FACILITY } from './facilityrecords.ts';
import { finished, clearingLeft } from './expansion.ts';

// min: the hand-hours from which the plan's other work is a project (Kim, 18 Dec: about a day's work for one hand; work for one hand a
// day or two hands half a day is the same); days: the year shown, in game days
const PROJECT = { min: 9, days: 48 };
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
// The household's daily round, never a project even when the plan holds it as a one-off task
const CHORE = new Set(['fodder', 'herd', 'spin']);
type Win = { open: number; close: number; what: string };
type Step = {
  kind: string; // its work's kind (sim/kinds): plow, sow, reap, mow, ...
  label: string; // 'sow', 'harvest', 'hay', or the plan task's kind
  hours: number; // hand-hours
  start: number; // game hours
  end: number;
  crew: number[];
  win: Win | null;
  wait: number | null; // the hour it may not begin before (the crop ripe), shown as the wait from the step before
  planned: boolean; // laid by the plan (its agenda's hours), not reckoned here
  meets: Meet[]; // the other steps its hands are wanted for on the same days, over their free hours
  clash: boolean; // it meets any
  late: boolean;
};
// Another step met: its project's key and its label, the hands both want, and the hours the two share
type Meet = { key: string; label: string; who: number[]; from: number; to: number };
type Project = {
  key: string;
  kind: 'crop' | 'hay' | 'wood' | 'build' | 'torp' | 'shop' | 'work';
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

type Planned = {
  kind: string;
  site: number;
  key: string | null;
  who: number[];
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
  return (pp ? pp.steps : [])
    .filter((s) => s.what)
    .map((s) => {
      const g = s.what.goal as { kind: string; site: number; key?: string } | undefined,
        kind = (g ? g.kind : (s.what.kind as string)) || '',
        site = g ? g.site : ((s.what.site as number) ?? -1),
        key = g?.key ?? (s.what.key as string) ?? null,
        e = laid.find((x) => (key !== null && x.key === key) || (x.kind === kind && x.site === site)) || null;
      return { kind, site, key, who: (s.who || []).filter((m: number) => hands.includes(m)), e };
    });
}
function context(st: State, id: number): Ctx | null {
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
// A step the agenda lays ends where the agenda ends it, or later where its work reckoned here takes longer than the agenda lays
const laidEnd = (pl: Planned | undefined, end: number) =>
  pl && pl.e && pl.e.ends !== null ? Math.max(pl.e.ends, end) : end;
const step = (o: Partial<Step> & Pick<Step, 'kind' | 'label' | 'hours' | 'start' | 'end' | 'crew'>): Step => ({
  win: null,
  wait: null,
  planned: false,
  meets: [],
  clash: false,
  late: false,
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
  for (const pl of c.planned)
    if (pl.kind === 'plant' && !fields.some((fd) => fd.tile === pl.site))
      byCrop.set('barley', [
        ...(byCrop.get('barley') || []),
        { tile: pl.site, crop: 'barley', stage: 'scrub' } as Field,
      ]);
  return byCrop;
}
type Reckon = {
  sow: { hours: number; from: number; fields: number };
  harvest: { hours: number; from: number; last: number; close: number };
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
      sow: { hours: 0, from: Infinity, fields: 0 },
      harvest: { hours: 0, from: Infinity, last: -Infinity, close: Infinity },
      standing: { from: Infinity, last: -Infinity },
    },
    H = R.harvest;
  for (const fd of fds) {
    const on = { field: fd, farm: c.f },
      sown = fieldSowing(c, fd, R, on);
    let ripe = -Infinity;
    if (sown > -Infinity) {
      R.sow.fields++;
      // sown this year: ripe by its tile's degree-days after (sim/weather ripeAfter), reaped in its hours, carried in
      ripe = sown + (ripeAfter(c.st.w, fd.tile, crop, Math.floor(sown / DAY)) ?? YEAR_DAYS) * DAY;
      H.hours += c.est(fd.tile, { kind: 'reap', hours: C.hours.reap ?? KINDS.reap.hours, n: 1 }, on);
    } else {
      const hv = goalSteps(c.st, c.hid, 'harvest', fd.tile, { kind: 'harvest', site: fd.tile });
      if (hv && hv.steps.length) {
        for (const x of hv.steps) H.hours += c.est(fd.tile, x, on);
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
// The plan's task of these kinds on these fields: the crew it is given to, and the agenda's laying of it
const plannedOn = (c: Ctx, kinds: string[], tiles: number[]) => {
  const on = c.planned.filter((x) => kinds.includes(x.kind) && tiles.includes(x.site)),
    pl = on.find((x) => x.e && x.e.starts !== null),
    who = on.find((x) => x.who.length);
  return { pl, crew: who ? who.who : c.crew0 };
};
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
      { pl, crew } = plannedOn(c, ['plant'], tiles),
      start = pl ? (pl.e!.starts as number) : Math.max(c.st.t, R.sow.from),
      end = laidEnd(pl, spanEnd(start, R.sow.hours, crew.length, c.free));
    sow = step({ kind: 'sow', label: 'sow', hours: R.sow.hours, start, end, crew, planned: !!pl });
    sow.win = { open: W.opens, close: W.close, what: 'sowing' };
    steps.push(sow);
    t = end;
  }
  if (R.harvest.hours > 0) {
    const n = fds.length,
      { from, last } = sow ? ripeWith(R, sow, ripeIn) : R.harvest,
      on = plannedOn(c, ['harvest'], tiles),
      crew = on.crew,
      // the agenda's laying stands once the crop is ripe; laid before (next year's crop), the harvest waits for it
      pl = on.pl && (on.pl.e!.starts as number) >= from - 1e-6 ? on.pl : undefined,
      start = pl ? (pl.e!.starts as number) : Math.max(t, from),
      span = Math.max(
        spanEnd(start, R.harvest.hours, crew.length, c.free),
        spanEnd(last, R.harvest.hours / n, crew.length, c.free),
      ),
      end = laidEnd(pl, span),
      // the close that follows the crop's ripening: this year's window has closed when the crop is next year's
      close = R.harvest.close + Math.max(0, Math.ceil((from - R.harvest.close) / YEAR)) * YEAR;
    const s = step({
      kind: 'reap',
      label: 'harvest',
      hours: R.harvest.hours,
      start,
      end,
      crew,
      planned: !!pl,
      wait: sow ? from : null,
    });
    if (Number.isFinite(close)) s.win = { open: from, close, what: C.lost ? 'lost standing' : 'frost' };
    steps.push(s);
    t = end;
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
// ---- the haymaking: the farm's meadows still standing in grass this year ----
function hayProject(c: Ctx): Project | null {
  const meadows = (c.f.meadows || []).filter((m) => m.stage === 'grass');
  let hours = 0,
    from = Infinity;
  for (const m of meadows) {
    const s = goalSteps(c.st, c.hid, 'hay', m.tile, { kind: 'hay', site: m.tile });
    if (!s || !s.steps.length) continue;
    for (const x of s.steps) hours += c.est(m.tile, x, null);
    from = Math.min(from, s.steps[0].from);
  }
  if (hours <= 0) return null;
  const W = hoursOf(c.st, HAYING),
    { pl, crew } = plannedOn(
      c,
      ['hay'],
      meadows.map((m) => m.tile),
    ),
    start = pl ? (pl.e!.starts as number) : Math.max(c.st.t, from, W.opens),
    s = step({
      kind: 'mow',
      label: 'hay',
      hours,
      start,
      end: laidEnd(pl, spanEnd(start, hours, crew.length, c.free)),
      crew,
    });
  s.planned = !!pl;
  s.win = { open: W.opens, close: W.close, what: 'end of haymaking' };
  return {
    key: 'hay',
    kind: 'hay',
    name: 'haymaking',
    crop: null,
    icon: 'hay',
    fields: meadows.map((m) => ({ tile: m.tile, stage: m.stage })),
    tiles: meadows.map((m) => m.tile),
    steps: [s],
    spare: null,
  };
}
// ---- the plan's other work of a day's hand-hours or more: the wood, the building, and each other task by its kind ----
function otherProjects(c: Ctx): Project[] {
  const other = new Map<string, Project>();
  for (const pl of c.planned) {
    const e = pl.e;
    if (['plant', 'harvest', 'hay'].includes(pl.kind) || CHORE.has(pl.kind) || shopTask(c, pl)) continue;
    if (!e || e.starts === null || e.ends === null || !e.hours) continue;
    const crew = pl.who.length ? pl.who : [c.crew0[0]],
      hours = e.hours.mid * crew.length,
      fam = FAMILY[pl.kind] || null;
    if (hours < PROJECT.min && !fam) continue;
    const key = fam || `work:${pl.kind}`,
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
    const end = Math.max(e.ends, e.starts + 0.5);
    P.steps.push(step({ kind: pl.kind, label: pl.kind, hours, start: e.starts, end, crew, planned: true }));
    if (pl.site >= 0 && !P.tiles.includes(pl.site)) P.tiles.push(pl.site);
    other.set(key, P);
  }
  return [...other.values()].filter((P) => P.steps.reduce((n, s) => n + s.hours, 0) >= PROJECT.min);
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
        return step({ kind: x.kind, label: x.kind, hours: x.left, start, end: at, crew: [] });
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
function shopProjects(c: Ctx): Project[] {
  return projectsOf(c.st, 'household', c.hid)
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
          start = !i && laid ? laid.starts! : at;
        at =
          !i && laid
            ? laidEnd(pl, spanEnd(start, hours, (pl!.who.length ? pl!.who : c.crew0).length, c.free))
            : start + (hours / TORP_PACE) * DAY;
        return step({
          kind: s.kind,
          label: s.kind,
          hours,
          start,
          end: at,
          crew: (!i && pl && pl.who) || [],
          planned: !i && !!laid,
        });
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
// A clash: a day a hand's load runs over its free hours where a step reckoned here meets another (the agenda's own laying is its own
// business: it works the full day and never doubles a hand). Late: a step ending past its window's close. Spare: the days left before
// the tightest window closes.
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
  if ((s.planned && o.planned) || to <= from + 1e-6) return [];
  const days = daysOf(c, from, to),
    who = s.crew.filter((m) => o.crew.includes(m) && load[m] && days.some((d) => load[m][d] > c.free + 0.05));
  return who.length ? [{ key, label: o.label, who, from, to }] : [];
}
// Sim.projectsView(st, id): the projects of pawn id's household (its head's, or its own as a household of one), over a year from the start
// of the season it is now. {y0 (the first game hour shown), yEnd, days, free (a hand's free hours a day), hands [ids], projects [Project],
// load {hand: hours a day, PROJECT.days of them}, today, season (the season y0 opens)}; null for a pawn with no farm.
function projectsView(st: State, id: number) {
  const c = context(st, id);
  if (!c) return null;
  const hay = hayProject(c),
    projects = [...cropProjects(c), ...(hay ? [hay] : []), ...otherProjects(c), ...shopProjects(c), ...torpProjects(c)],
    load = loads(c, projects);
  flag(c, projects, load);
  const { y0, yEnd, free, crew0 } = c;
  return { y0, yEnd, days: PROJECT.days, free, hands: crew0, projects, load, today: st.t, season: cal(st.t).season };
}
const X_PAGE = ['projectsView'] as const;
export { PROJECT, projectsView, X_PAGE as PAGE };

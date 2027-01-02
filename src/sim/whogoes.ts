// @sys sim/whogoes [derived]: who goes where over the four game weeks to come (Sim.whoGoes; the map's view of the plan, page/ui2who)
// Kim, 30 Dec 2026, on the plan strip: "This is just confusing… I want to be able to plan who goes where much more conveniently than
// whatever this is"; on the demo of this view: "I like this". Each member's list is the plan's tasks in the plan's order, those named for it
// and those named for nobody, and the days are laid from the lists in one pass, half an hour at a time, by the rule its members go by
// (sim/controller nextOf): each does the first on its list that can be done now, with room for another hand. So nobody is ever at two
// places, those at one place share its work, and work that waits (a crop not ripe, a window not open) lets the next on the list go first.
// The hour a task was given on the plan strip (step.start) is not read: a member begins sooner when it is free. A view: it writes nothing
// and draws nothing.
import type { PawnTask, State } from '../types.ts';
import { DAY, WEEK_DAYS, WORK, cal } from './rules.ts';
import { GOALS, KINDS, goalOf } from './kinds.ts';
import { frostExpected } from './weather.ts';
import { taskPlan } from './steps.ts';
import { turns } from './parts.ts';
import { projectsView, wasLaid } from './projectview.ts';
import { restDays } from './worn.ts';
import { homeBy } from './journeys.ts';
import type { Laid } from './laying.ts';
import { agenda, goalParts, hiredDays, keyTask, opensAfter, walk } from './ahead.ts';

const HALF = (WORK[1] - WORK[0]) / 2, // half a working day, what the week is planned by (Kim, 29 Dec 2026)
  WEEKS = 4,
  HALVES = WEEKS * WEEK_DAYS * 2,
  STEP = 0.5; // the hours the pass lays at a time
// A piece of work at a place. `task` names it as the plan's ops do (sim/laying); i: its place in the plan, null while it is not in it and so
// nobody does it; who: the members named for it (none: whoever is free); hours: of one hand, all that is left; way: the walk there from
// home, in hours; from: the hour it may begin
// when that is still to come; starts, ends: where the pass has it, null when not in these weeks; late: past its deadline
type Work = {
  task: Record<string, unknown>;
  i: number | null;
  kind: string;
  site: number;
  key: string | null;
  what?: string;
  who: number[];
  n?: number; // the trees or trips still to do, of work that is counted
  hours: number;
  way: number;
  from: number | null;
  due: { t: number; what: string } | null;
  starts: number | null;
  ends: number | null;
  late: boolean;
};
type Part = { kind: string; hours: number; from: number; dries?: number }; // dries: the days it stands to dry after the part before (sim/ahead)
type Item = { w: Work; parts: Part[]; at: number };
// A half day of a member: the works shown in it (their places in `works`; HIRED: at work for another
// farm; AWAY: on a journey; RESTS: a day of rest planned), and its hours with nothing to do
type Cell = { on: number[]; free: number };
const HIRED = -1,
  AWAY = -2,
  RESTS = -3;
// A stretch of hours a member is at one work: its place in `works` (or HIRED, AWAY, RESTS), or null for work of its day that is in no plan, by `kind`
type Stretch = { j: number | null; kind: string | null; from: number; to: number };

function itemOf(
  st: State,
  id: number,
  hid: number | null,
  t: PawnTask,
  i: number | null,
  who: number[],
  frost: number,
) {
  const goal = goalOf(t),
    one = goal
      ? goalParts(st, id, hid, t, frost, id, [id])
      : (() => {
          const k = keyTask(st, id, id, t, [id], false, cal(st.t));
          return { parts: k.parts, deadline: k.entry.deadline };
        })(),
    parts = one.parts.map((part) => ({ kind: part.kind, hours: part.e.mid, from: part.from, dries: part.dries })),
    from = parts.length ? parts[0].from : -Infinity,
    { kind, site, key = null, what, part } = t,
    w: Work = {
      task: goal
        ? { [kind]: site, ...(what === undefined ? {} : { what }), ...(part === undefined ? {} : { part }) }
        : { key },
      i,
      kind,
      site,
      key,
      ...(what === undefined ? {} : { what }),
      who: [...who],
      ...(t.n !== undefined && part === undefined ? { n: Math.max(1, Math.ceil(t.n - (t.got ?? 0))) } : {}),
      hours: parts.reduce((n, part) => n + part.hours, 0),
      way: 0,
      from: from > st.t && Number.isFinite(from) ? from : null,
      due: one.deadline,
      starts: null,
      ends: null,
      late: false,
    };
  return { w, parts, at: 0 };
}
// The household's work in hand and to come: the plan's tasks, then what its fields, meadows and workshops want that is in nobody's plan
// (the open steps of its projects, sim/projectview)
function itemsOf(st: State, id: number): Item[] {
  const pp = taskPlan(st, id),
    hid = st.pawns[id].household,
    frost = frostExpected(st),
    out = pp ? pp.tasks.map((t, i) => itemOf(st, id, hid, t, i, pp.steps[i].who, frost)) : [],
    v = projectsView(st, id);
  for (const x of v ? v.projects.flatMap((P) => P.steps.flatMap((s) => s.tasks)) : []) {
    if (x.i !== null) continue;
    const { key } = x.task as { key?: string },
      j = key === undefined ? undefined : st.jobs.get(key),
      goal = Object.keys(x.task).find((k) => GOALS[k]);
    if (goal) out.push(itemOf(st, id, hid, { kind: goal, site: x.task[goal] as number }, null, [], frost));
    else if (j) out.push(itemOf(st, id, hid, { key, kind: j.kind, site: j.site ?? -1 } as PawnTask, null, [], frost));
  }
  // what begins only after the weeks shown (next year's hay) is no gap in them
  return out.filter((x) => x.w.hours > 0 && (x.w.i !== null || (x.w.from ?? 0) < halfAt(st, HALVES)));
}
// The first hour of half day h, counted from this morning
const halfAt = (st: State, h: number) => (Math.floor(st.t / DAY) + (h >> 1)) * DAY + WORK[0] + (h % 2) * HALF;
type Man = {
  id: number;
  at: number;
  walks: number;
  to: number;
  days: { from: number; to: number }[];
  rests: readonly number[];
  home: number | null;
};
// What keeps member m from its household's work in the half hour from t: HIRED, AWAY, RESTS, or null
const outOf = (m: Man, t: number) =>
  m.home !== null && t < m.home
    ? AWAY
    : m.days.some((d) => d.from < t + STEP && d.to > t)
      ? HIRED
      : m.rests.includes(Math.floor(t / DAY))
        ? RESTS
        : null;
// What member m does in the half hour from t: the work's place in `items`, what keeps it from it (outOf), or null for nothing.
// `busy`: the hands at each work so far.
function stepOf(
  st: State,
  m: Man,
  t: number,
  items: Item[],
  order: number[],
  busy: number[],
  ways: Map<string, number>,
) {
  const out = outOf(m, t);
  if (out !== null) return out;
  const j = order.find((j) => {
    const { w, parts, at } = items[j],
      part = parts[at];
    return (
      part &&
      (!w.who.length || w.who.includes(m.id)) &&
      part.from <= t + STEP / 2 &&
      busy[j] < (KINDS[part.kind]?.hands ?? 1)
    );
  });
  if (j === undefined) return null;
  busy[j]++;
  const { w, parts } = items[j],
    site = w.site;
  if (m.to !== j && site >= 0 && site !== m.at) {
    const k = `${m.at}|${site}`;
    if (!ways.has(k)) ways.set(k, walk(st, m.at, site) ?? 0);
    m.walks = ways.get(k)!;
    m.at = site;
  }
  m.to = j;
  const part = parts[items[j].at],
    did = Math.max(0, STEP - m.walks);
  m.walks = Math.max(0, m.walks - STEP);
  part.hours -= did;
  w.starts ??= t;
  return j;
}
// What a member did in a half day (the hours at each work, in order) as what is shown of it: the work it is most at, and a short one that is
// the main one of no half day of its (`main`), so that neither a tail of an hour nor an errand is lost or crowds the row
function shown(cells: Map<number, number>[]): number[][] {
  const mains = cells.map((c) => [...c].reduce<[number, number] | null>((a, b) => (a && a[1] >= b[1] ? a : b), null)),
    main = new Set(mains.map((x) => x && x[0])),
    best = new Map<number, [number, number]>(); // an errand's half day: where most of it is done
  cells.forEach((c, h) =>
    c.forEach((n, j) => {
      if (!main.has(j) && n > (best.get(j)?.[1] ?? 0)) best.set(j, [h, n]);
    }),
  );
  return cells.map((c, h) => [...c.keys()].filter((j) => mains[h]![0] === j || best.get(j)?.[0] === h));
}
// The work of the plan that stretch `seg` of the days laid is of, as stepOf says it, begun and ended by it
function laidWork(m: Man, t: number, items: Item[], seg: { i: number | null } | null | undefined) {
  const out = outOf(m, t);
  if (out !== null) return out;
  const j = seg && seg.i !== null ? items.findIndex((x) => x.w.i === seg.i) : -1;
  if (j < 0) return null;
  const { w } = items[j];
  w.starts ??= t;
  w.ends = t + STEP;
  return j;
}
// The stretches of a member with one more half hour from t, joined to the last where the work goes on
function stretch(on: Stretch[], j: number | null, kind: string | null, t: number) {
  const last = on.at(-1);
  if (last && last.j === j && last.kind === kind && Math.abs(last.to - t) < 1e-6) last.to = t + STEP;
  else on.push({ j, kind, from: t, to: t + STEP });
}
// Member m as the days begin: at home, and what is to keep it from the household's work
const manOf = (st: State, m: number, home: number): Man => ({
  id: m,
  at: home,
  walks: 0,
  to: NaN,
  days: hiredDays(st, m),
  rests: restDays(st, m),
  home: homeBy(st, m),
});
type Lanes = Record<number, { i: number | null; kind: string; from: number; to: number }[]>;
// An automatic household's days are laid already, each member's stretches of work (sim/ahead agenda): what `m` is at in the half hour from t
const laidAt = (lanes: Lanes, m: Man, t: number) =>
  lanes[m.id]?.find((x) => x.from < t + STEP - 1e-6 && x.to > t + 1e-6);
// Sim.whoGoes(st, id): {from (this morning), halves, half (hours), works, lanes {member: [Cell a half day]},
// hours {member: [Stretch]}} of pawn id's household as its head plans it (or a pawn's own plan), the members `ids` a lane each; the half days gone
// by today are empty. Null for no living pawn
function whoGoes(st: State, id: number, ids: number[] = [id]) {
  const p = st.pawns[id];
  if (!p || p.died !== null) return null;
  const items = itemsOf(st, id),
    planned = items.filter((x) => x.w.i !== null),
    plan = taskPlan(st, id),
    order = (plan ? turns(plan.steps) : []).map((i) => items.findIndex((x) => x.w.i === i)).filter((j) => j >= 0),
    hh = p.household === null ? null : st.households[p.household],
    home = hh && hh.farmstead !== null ? st.farmsteads[hh.farmstead].house : -1,
    men = ids.map((m) => manOf(st, m, home)),
    did = men.map(() => Array.from({ length: HALVES }, () => new Map<number, number>())),
    free = men.map(() => new Array(HALVES).fill(0) as number[]),
    hours = men.map((): Stretch[] => []),
    laid: Lanes | null = agenda(st, id, id, false)?.lanes ?? null,
    ways = new Map<string, number>();
  for (let h = 0; h < HALVES; h++) {
    if (h % 2 === 0) for (const m of men) ((m.at = home), (m.to = NaN), (m.walks = 0)); // a new morning, from home
    for (let t = halfAt(st, h); t < halfAt(st, h) + HALF - 1e-9; t += STEP) {
      if (t + STEP / 2 < st.t) continue;
      const busy = items.map(() => 0);
      men.forEach((m, k) => {
        const seg = laid && laidAt(laid, m, t),
          j = laid ? laidWork(m, t, items, seg) : stepOf(st, m, t, items, order, busy, ways);
        if (j !== null) did[k][h].set(j, (did[k][h].get(j) ?? 0) + STEP);
        else if (!seg) free[k][h] += STEP;
        if (j !== null || seg) stretch(hours[k], j, j === null ? seg!.kind : null, t);
      });
      for (const x of planned)
        while (x.at < x.parts.length && x.parts[x.at].hours <= 1e-6) {
          const part = x.parts[++x.at];
          if (part) part.from = opensAfter(part, t + STEP);
          else x.w.ends = t + STEP;
        }
    }
  }
  const end = halfAt(st, HALVES);
  for (const { w } of items) w.way = w.site >= 0 ? (walk(st, home, w.site) ?? 0) : 0;
  for (const { w } of planned) w.late = !!w.due && (w.ends ?? end) > w.due.t;
  const lanes: Record<number, Cell[]> = {};
  men.forEach((m, k) => {
    const on = shown(did[k]);
    lanes[m.id] = on.map((list, h) => ({ on: list, free: free[k][h] }));
  });
  return {
    from: halfAt(st, 0),
    halves: HALVES,
    weeks: WEEKS,
    half: HALF,
    home,
    works: items.map((x) => x.w),
    lanes,
    hours: Object.fromEntries(men.map((m, k) => [m.id, hours[k]])) as Record<number, Stretch[]>,
  };
}
// Sim.whoOffer(st, id, kind, site, n, what): about the hours of one hand that new work of goal kind `kind` at tile `site` would be, `n` trees or
// trips of it (a kind's steps know the amount only of what is planned, so it is n times one), its walks home laden with them; `what`: the
// building it is of, where the kind has several. Reads only.
const whoOffer = (st: State, id: number, kind: string, site: number, n = 1, what?: string) =>
  n *
  itemOf(
    st,
    id,
    st.pawns[id].household,
    { kind, site, ...(what === undefined ? {} : { what }) },
    null,
    [],
    frostExpected(st),
  ).w.hours;
// Sim.whoLay(st, id, task, {hand, at, n, out}): `task` (as a Work names it) given to the members `hand`, set at place `at` of the plan, made `n` trees
// or trips, or taken off it, as the args of the op lay (sim/laying): {lay, undo (that lays the plan back)}. The hour it was set to on the plan strip goes: here
// a list is an order, and its people come to it when what is before it is done. Reads only.
function whoLay(
  st: State,
  id: number,
  task: Laid['task'],
  to: { hand?: number[]; at?: number; n?: number; out?: boolean },
) {
  const pp = taskPlan(st, id),
    i = pp
      ? pp.tasks.findIndex((t) =>
          task.key === undefined
            ? task[t.kind] === t.site && t.part === task.part && t.what === task.what
            : t.key === task.key,
        )
      : -1,
    was = i < 0 ? null : wasLaid(pp!.steps[i], i, task);
  return {
    lay: { tasks: [to.out ? { task, out: true } : { task, start: null, ...to }] },
    undo: {
      tasks: [i < 0 ? { task, out: true } : { ...was, ...(to.n === undefined ? {} : { n: was!.task.n as number }) }],
    },
  };
}
const X_PAGE = ['whoGoes', 'whoLay', 'whoOffer'] as const;
export { whoGoes, whoLay, whoOffer, HIRED, AWAY, RESTS, X_PAGE as PAGE };
export type { Work };

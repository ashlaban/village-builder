// @sys sim/laying [agency]: a project's step laid on the plan as one act (Kim, 28 Dec 2026: the bars of the Projects panel are dragged, and
// the plan is what they show): the plan op `lay`; and a crop's work cut into pieces, joined and shared out: the op `cut`
// What a step laid at an hour comes to as the op `lay` is sim/projectview's (layStep).
import type { State, RecordStep } from '../types.ts';
import type { OpCmd } from './controller.ts';
import * as Steps from './steps.ts';
import { planOp, opOf } from './plans.ts';
import { FELL_MAX } from './wood.ts';
import { GOALS, goalOf } from './kinds.ts';
import { sizeOf, doneAt } from './parts.ts';
import { settle, rerate } from './work.ts';
import { emit } from './events.ts';

// ---- the plan op lay {tasks} ----
// A task laid: `task` names it as the op `add` does (its goal at a tile, and which `part` of a field cut into parts; or its job's key), and
// any of: start (as the op start's), hand
// (as hand's; none: whoever the day allots), n (the trees, trips or loads still to do), at (its place among the tasks), out
// (true: it leaves the plan), keep
// (the player keeps it, as the op keep), cut (whether its bar stands on its own, sim/steps step.cut). One not in the plan is added.
type Laid = {
  task: Record<string, unknown>;
  start?: number | null;
  hand?: number[];
  n?: number;
  keep?: boolean;
  at?: number;
  out?: boolean;
  cut?: boolean;
};
type Kind = 'pawn' | 'household';
const listOf = (st: State, k: Kind, id: number) =>
  k === 'pawn' ? Steps.pawnPlan(st, id) : Steps.householdTasks(st, id);
const holderOf = (k: Kind, id: number) => (k === 'pawn' ? id : { type: 'household' as const, id });
// The place in the plan of the task that `task` names, or -1
function placeOf(st: State, k: Kind, id: number, task: Laid['task']) {
  const pp = listOf(st, k, id);
  return pp
    ? pp.tasks.findIndex((x) =>
        x.key !== undefined
          ? x.key === task.key
          : task[x.kind] === x.site && x.part === task.part && (task.what === undefined || task.what === x.what),
      )
    : -1;
}
// Whether `task` is the cutting of firewood at the body's house
function atHome(st: State, k: Kind, id: number, task: Laid['task']) {
  const hid = k === 'pawn' ? st.pawns[id].household : id,
    farm = hid === null ? null : st.households[hid].farmstead;
  return farm !== null && task.firewood === st.farmsteads[farm].house;
}
// The most of one task: a cutting's is counted in timber, not trips
const mostOf = (task: Laid['task']) => (task.firewood === undefined ? FELL_MAX : FELL_MAX * 100);
function layWhy(st: State, k: Kind, c: OpCmd): string | null {
  const ask = (op: string, args: object) => opOf(k, op).check(st, { ...c, verb: op, args }) as string | null;
  if (!Array.isArray(c.args.tasks) || !c.args.tasks.length) return 'no task is laid';
  const tasks = c.args.tasks as Laid[],
    fells = tasks.some((x) => x && x.task && !x.out && Number.isInteger(x.task.wood));
  for (const x of tasks) {
    if (!x || !x.task) return 'a task is named by its goal or its key';
    if (x.at !== undefined && !(Number.isInteger(x.at) && x.at >= 0)) return `there is no place ${x.at} in the plan`;
    const i = placeOf(st, k, c.target, x.task),
      why =
        i < 0
          ? x.out || (fells && atHome(st, k, c.target, x.task)) // the timber it wants is felled by a task laid with it
            ? null
            : ask('add', { ...x.task, hand: x.hand && x.hand.length ? x.hand : null })
          : (x.start !== undefined ? ask('start', { i, start: x.start }) : null) ||
            (x.hand && x.hand.length ? ask('hand', { i, hand: x.hand }) : null) ||
            (x.n !== undefined && !(Number.isInteger(x.n) && x.n >= 1 && x.n <= mostOf(x.task))
              ? `cannot plan ${x.n} of it (1 to ${mostOf(x.task)})`
              : null);
    if (why) return why;
  }
  return null;
}
function lay(st: State, k: Kind, c: OpCmd) {
  const act = (op: string, args: object) => opOf(k, op).run(st, { ...c, verb: op, args }),
    find = (x: Laid) => placeOf(st, k, c.target, x.task),
    placed: Laid[] = [];
  for (const x of c.args.tasks as Laid[]) {
    if (x.out) {
      if (find(x) >= 0) act('remove', { i: find(x) });
      continue;
    }
    if (find(x) < 0) act('add', x.task);
    if (x.start !== undefined) act('start', { i: find(x), start: x.start });
    if (x.keep) act('keep', { i: find(x) });
    if (x.cut !== undefined) Steps.standAlone(st, holderOf(k, c.target), find(x), x.cut);
    if (x.n !== undefined) Steps.countTask(st, holderOf(k, c.target), find(x), x.n);
    if (x.hand) act('hand', { i: find(x), hand: x.hand.length ? x.hand : null });
    if (x.at !== undefined) placed.push(x);
  }
  // all to the end first, then each to its place from the first on, so that every one stands where it is asked to among the others
  const last = (listOf(st, k, c.target)?.tasks.length ?? 0) - 1;
  for (const x of placed) act('move', { from: find(x), to: last });
  for (const x of placed.sort((a, b) => a.at! - b.at!)) act('move', { from: find(x), to: Math.min(last, x.at!) });
}
for (const k of ['pawn', 'household'] as Kind[])
  planOp(k, 'lay', { check: (st, c) => layWhy(st, k, c), run: (st, c) => lay(st, k, c) });

// ---- the plan op cut {ids, pieces} ----
// The tasks of one crop's work (their steps' `ids`, in the order they are worked) laid anew as pieces, one after another: each so many
// patches (n), given to the members `hand` (none: whoever is free), set to begin at game hour `start` (null: behind what is before it),
// standing in the plan where the task `place` (one of `ids`) stands (none: right behind the piece before it). A cut inside a field makes it
// two tasks, each a part of its patches (sim/parts), beyond those done already; parts of a field that meet again are one. Only the work of
// whole tiles is cut between them alone (a hay meadow's: sim/kinds parts). Kim, 29 Dec 2026: "I want the cuts only to default to 50/50.
// They should be arbitrarily tunable"; cutting, moving a cut, joining and sharing out are this one act.
const CROPS = ['plant', 'harvest', 'hay'];
type Cut = { ids: number[]; pieces: { n: number; hand: number[]; start: number | null; place?: number }[] };
const stepsOf = (st: State, c: OpCmd): (RecordStep | undefined)[] => {
  const pp = Steps.householdTasks(st, c.target);
  return pp && Array.isArray(c.args.ids) ? c.args.ids.map((id: number) => pp.steps.find((s) => s.id === id)) : [];
};
// Where the pieces but the last end, in patches from the first one's beginning
const endsOf = (pieces: Cut['pieces']) => {
  let n = 0;
  return pieces.slice(0, -1).map((p) => (n += p.n));
};
function cutWhy(st: State, c: OpCmd): string | null {
  const { ids, pieces } = c.args as Cut,
    steps = stepsOf(st, c),
    pp = Steps.householdTasks(st, c.target);
  if (!pp || !steps.length || new Set(ids).size !== ids.length || steps.some((s) => !s || !goalOf(s.what.goal)))
    return 'no work of the plan is named';
  if (steps.some((s) => s!.what.goal.kind !== steps[0]!.what.goal.kind)) return 'only work of one kind is laid as one';
  if (!CROPS.includes(steps[0]!.what.goal.kind)) return 'only the work of fields and meadows is cut';
  if (!Array.isArray(pieces) || !pieces.length) return 'it is laid as one piece or more';
  const i = pp.steps.indexOf(steps[0]!),
    ask = (op: string, args: object) => opOf('household', op).check(st, { ...c, verb: op, args }) as string | null;
  let n = 0;
  for (const p of pieces) {
    if (!Number.isInteger(p.n) || p.n < 1) return `a piece cannot be ${p.n} patches`;
    if (!Array.isArray(p.hand)) return 'each piece has its people';
    if (p.place !== undefined && !ids.includes(p.place)) return `task ${p.place} is not of the work`;
    const why = ask('start', { i, start: p.start }) || (p.hand.length ? ask('hand', { i, hand: p.hand }) : null);
    if (why) return why;
    n += p.n;
  }
  const all = steps.reduce((x, s) => x + sizeOf(st, c.target, s!.what.goal).n, 0);
  if (n !== all) return `there are ${all} patches of it, not ${n}`;
  const of = laidOut(st, c.target, steps as RecordStep[], endsOf(pieces));
  return typeof of === 'string' ? of : null;
}
// The work of `steps` cut at `at`, as a list of tasks a piece ({from (the task it comes of), n, got}: sim/steps layPieces), or why not. Parts of
// one field that meet are put together before they are cut anew; what is done stays done where it lies, at the front of each part.
function laidOut(st: State, hid: number, steps: RecordStep[], at: number[]) {
  type Old = { s: RecordStep; a: number; n: number; got: number };
  const fields: Old[][] = [],
    olds: Old[] = [];
  let past = 0;
  for (const s of steps) {
    const x = { s, a: past, ...sizeOf(st, hid, s.what.goal) },
      last = fields.at(-1);
    past += x.n;
    olds.push(x);
    if (last && last[0].s.what.goal.site === s.what.goal.site) last.push(x);
    else fields.push([x]);
  }
  for (const m of at) {
    const x = doneAt(olds, m);
    if (x) return `${Math.ceil(x.got)} of it is done already`;
  }
  const ends = [...at, Infinity],
    out = ends.map(() => [] as Parameters<typeof Steps.layPieces>[3][number]['of']),
    { kind } = steps[0].what.goal;
  for (const of of fields) {
    const from = of[0].a,
      to = from + of.reduce((n, x) => n + x.n, 0),
      inside = at.filter((m) => m > from && m < to),
      all = sizeOf(st, hid, { kind, site: of[0].s.what.goal.site }).n,
      marks = [from, ...inside, to];
    if (!GOALS[kind].parts && inside.length) return 'it is cut between two of its tiles';
    for (let i = 1; i < marks.length; i++) {
      const [m, m2] = [marks[i - 1], marks[i]],
        did = of.reduce((n, x) => n + Math.max(0, Math.min(m2, x.a + x.got) - Math.max(m, x.a)), 0),
        k = ends.findIndex((e) => e > m),
        { s } = of.findLast((x) => x.a <= m)!; // each stays the task it was, as far as they go
      out[k].push(m2 - m < all ? { from: s, n: m2 - m, got: did } : { from: s });
    }
  }
  return out;
}
function cut(st: State, c: OpCmd) {
  const { pieces } = c.args as Cut,
    steps = stepsOf(st, c) as RecordStep[],
    { kind } = steps[0].what.goal,
    sites = new Set(steps.map((s) => s.what.goal.site)),
    jobs = [...(st.jobsBy.get(`household:${c.target}`) || [])].filter(
      (j) => sites.has(j.site) && GOALS[kind].kinds.includes(j.kind),
    );
  for (const j of jobs) if (j.claims.length) settle(st, j); // what is done so far is its hands' as it was
  const of = laidOut(st, c.target, steps, endsOf(pieces));
  if (typeof of === 'string') return;
  Steps.layPieces(
    st,
    holderOf('household', c.target),
    steps,
    of.map((x, k) => {
      const { hand: who, start, place } = pieces[k];
      return { of: x, who, start, place: steps.find((s) => s.id === place) };
    }),
  );
  // given to its people by the op `hand`, which dates the tasks of the list anew (sim/authored)
  const i = Steps.householdTasks(st, c.target)!.steps.indexOf(steps[0]),
    { hand } = pieces[0];
  opOf('household', 'hand').run(st, { ...c, verb: 'hand', args: { i, hand: hand.length ? hand : null } });
  for (const j of jobs) {
    emit(st, 'partsNew', j);
    if (j.claims.length) rerate(st, j);
  }
}
planOp('household', 'cut', { check: (st, c) => cutWhy(st, c), run: (st, c) => cut(st, c) });
export type { Laid };

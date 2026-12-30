// @sys sim/laying [agency]: a project's step laid on the plan as one act (Kim, 28 Dec 2026: the bars of the Projects panel are dragged, and
// the plan is what they show): the plan op `lay`. What a step laid at an hour comes to as that op is sim/projectview's (layStep).
import type { State } from '../types.ts';
import type { OpCmd } from './controller.ts';
import * as Steps from './steps.ts';
import { planOp, opOf } from './plans.ts';
import { FELL_MAX } from './wood.ts';

// ---- the plan op lay {tasks} ----
// A task laid: `task` names it as the op `add` does (its goal at a tile, or its job's key), and any of: start (as the op start's), hand
// (as hand's; none: whoever the day allots), n (the trees, trips or loads still to do), at (its place among the tasks), out
// (true: it leaves the plan), keep
// (the player keeps it, as the op keep). One not in the plan is added.
type Laid = {
  task: Record<string, unknown>;
  start?: number | null;
  hand?: number[];
  n?: number;
  keep?: boolean;
  at?: number;
  out?: boolean;
};
type Kind = 'pawn' | 'household';
const listOf = (st: State, k: Kind, id: number) =>
  k === 'pawn' ? Steps.pawnPlan(st, id) : Steps.householdTasks(st, id);
// The place in the plan of the task that `task` names, or -1
function placeOf(st: State, k: Kind, id: number, task: Laid['task']) {
  const pp = listOf(st, k, id);
  return pp
    ? pp.tasks.findIndex((x) =>
        x.key !== undefined
          ? x.key === task.key
          : task[x.kind] === x.site && (task.what === undefined || task.what === x.what),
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
    if (x.n !== undefined)
      Steps.countTask(st, k === 'pawn' ? c.target : { type: 'household', id: c.target }, find(x), x.n);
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
export type { Laid };

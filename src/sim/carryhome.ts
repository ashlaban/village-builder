// @sys sim/carryhome [agency]: carrying home what lies on a tile, as a task of the plan (Kim, 30 Dec 2026: "If you click the tile, you should
// get an option to carry it home")
import type { GoalKind, Post } from './kinds.ts';
import type { Cal } from './rules.ts';
import type { Farmstead, Household, State } from '../types.ts';
import * as Lying from './lying.ts';
import { plansIn } from './steps.ts';
import { goals, sharedRule } from './tasks.ts';
declare module '../types.ts' {
  interface Job {
    /** of a goods' fetching (sim/lying BRING): the one tile whose pile it brings home; absent, every pile of its kind */
    pile?: number;
  }
}
// The task is for one tile: a trip of its own for each kind of thing there (the timber, the hay, a cart: the kinds of sim/lying BRING), by the
// same work that fetches any pile of that kind (sim/methods bring), held to this tile by job.pile (sim/doing stray). It is over once nothing
// of it lies there and no hand still bears a load of it. Other loads (a catch, sheaves, felled trees) go home with the work that made them.
const NAME = 'carryhome';
const keyOf = (kind: string, hid: number, tile: number) => `${kind}:h${hid}:${tile}`;
// The jobs that bring home what lies at `tile`: posted ones still under way, and one for each kind there.
function tripsAt(st: State, hid: number, tile: number) {
  const there = Lying.fetchable(st, { type: 'household', id: hid }, tile);
  return Object.entries(Lying.BRING)
    .map(([pile, kind]) => ({ kind, key: keyOf(kind, hid, tile), lies: there.includes(pile) }))
    .filter((x) => x.lies || st.jobs.has(x.key));
}
type Where = { hh: Household; tile: number };
const goal: GoalKind = {
  noun: 'carrying home',
  // its act on the tile ring and in the plan (page/ui2land, page/ui2plan; sim/kinds TileAct)
  tileAct: {
    name: 'Carry home',
    icon: 'act:sack',
    offer: 'Carry home what lies here',
    done: 'what lies here brought home',
  },
  mark: null,
  kinds: Object.values(Lying.BRING),
  which: ['home', 'gone'],
  keyed: true,
  at: (st: State, hid: number, tile: number): Where | null => {
    const hh = st.households[hid];
    return hh.dissolved || hh.farmstead === null || !tripsAt(st, hid, tile).length ? null : { hh, tile };
  },
  none: () => 'nothing of the household lies here to carry home',
  why: () => null,
  steps: (st: State, hid: number, { tile }: Where) =>
    tripsAt(st, hid, tile).map((x) => ({ kind: x.kind, n: 1, from: -Infinity, keys: [x.key] })),
  gone: () => null, // `at` finds nothing once it is home
  deadline: () => null,
  // the plan asks its head at once for a trip not posted yet, so that it is begun the same day
  ask: (st: State, hid: number, task) => !!task && tripsAt(st, hid, task.site).some((x) => !st.jobs.has(x.key)),
};
goals('sim/carryhome', { [NAME]: [goal, 2098] });
// The trips of the carrying tasks of household hh's plans
function carryWork(st: State, hh: Household, f: Farmstead, c: Cal, post: Post) {
  if (f.household !== hh.id) return;
  for (const t of plansIn(st, hh.id).flatMap((p) => p.tasks))
    if (t.key === undefined && t.kind === NAME)
      for (const x of tripsAt(st, hh.id, t.site)) if (x.lies) post(x.key, t.site, { pile: t.site }, x.kind);
}
sharedRule('sim/carryhome', 'farmAfterPlans', 441, carryWork);
export { NAME };

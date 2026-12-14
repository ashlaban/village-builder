// @sys sim/giftplan [agency]: the gift as a task of the plan (Kim, 6 Dec 2026: "it's an ordinary task"): grain carried to another farm
// by the member the task is given to, at the holder's word (the verb give, sim/gifts), as any task of the plan is done
import type { GoalKind, GoalStep } from './kinds.ts';
import type { Household, State } from '../types.ts';
import { TRAVEL, SPEED } from './rules.ts';
import { findRoute, routeCost } from './routes.ts';
import { stepsTo } from './hex.ts';
import { walkable } from './walking.ts';
import { holdingOf } from './records.ts';
import { goals } from './tasks.ts';

// give: n rations of grain (1 to a back-load, TRAVEL.load: one carrier's, sim/offers giftOf) carried from the household's store to the
// household whose house stands at the task's tile. Its one step is its act: the holder's verb give, the task's pawn its carrier, issued
// where the pawn stands when the plan comes to it; the offer then goes as every gift does (the receiver's holder answers it, a yes sets
// the carrier out with the grain, sim/gifts carryGift). Once that act is begun the task is met (`once`, sim/controller planBegun): what
// the receiver answers is the offer's, not the plan's. Its walk there and back is what the plan reckons it at.
const homeOf = (st: State, hid: number) => {
  const hh = st.households[hid];
  return hh.farmstead === null ? null : st.farmsteads[hh.farmstead];
};
// The walking hours from tile a to tile b by the route a pawn takes, unladen; the steps at SPEED where there is no route.
function walkHours(st: State, a: number, b: number) {
  if (a === b) return 0;
  const p = findRoute(st.w, a, b, Infinity);
  return p ? routeCost(st.w, p) / SPEED : stepsTo(st.w, a, b, st.w.N, walkable(st.w)) / SPEED;
}
type Where = { from: Household; to: Household; home: number; tile: number; n: number; got: number };
const give: GoalKind = {
  noun: 'gift',
  // its act on the tile ring and in the plan (page/ui2land, page/ui2plan; sim/kinds TileAct)
  tileAct: {
    name: 'Give grain',
    icon: 'act:gift',
    offer: 'Give grain',
    done: 'grain carried to another farm as a gift',
  },
  mark: null,
  kinds: [],
  which: ['given', 'gone'],
  once: true,
  args: (g) => {
    const n = g.n === undefined || g.n === null ? 1 : g.n;
    return Number.isInteger(n) && n >= 1 && n <= TRAVEL.load
      ? { n, got: 0 }
      : `cannot plan a gift of ${g.n} rations (1 to ${TRAVEL.load}, a back-load)`;
  },
  // the giving household and the one whose house stands at the tile: another household, of another farmstead, not dissolved
  at: (st: State, hid: number, tile: number, task): Where | null => {
    const f = homeOf(st, hid),
      hh = st.households[hid];
    if (!f || hh.dissolved) return null;
    const g = st.farmsteads.find((x) => x.house === tile);
    if (!g || g === f || g.household === null) return null;
    const to = st.households[g.household];
    if (!to || to.dissolved) return null;
    return { from: hh, to, home: f.house, tile, n: task && task.n ? task.n : 1, got: task && task.got ? task.got : 0 };
  },
  none: (tile: number) => `no other farm's house stands at ${tile}`,
  // only the holder gives the household's grain (sim/offers giftOf): the planner holds it
  why: (st: State, where: Where, _tile: number, id: number) =>
    holdingOf(st, id) === where.from ? null : "only the household's holder gives its grain",
  // the walk there with the grain and home again, while it is not given
  steps: (st: State, _hid: number, where: Where): GoalStep[] => {
    if (where.got >= where.n) return [];
    const h = walkHours(st, where.home, where.tile);
    return [{ kind: 'give', hours: 0, n: 1, from: -Infinity, trip: { go: h, lift: 0, back: h } }];
  },
  gone: (_st: State, where: Where) => (where.got >= where.n ? 'given' : null),
  deadline: () => null,
  // the holder's gift, carried by the task's pawn
  act: (_st: State, id: number, where: Where) =>
    where.got >= where.n || where.from.holder === null
      ? null
      : {
          actor: where.from.holder,
          verb: 'give',
          target: where.to.id,
          args: { good: 'grain', n: where.n, carrier: id },
          source: 'player',
        },
};
goals('sim/giftplan', { give: [give, 2070] });
export { walkHours };

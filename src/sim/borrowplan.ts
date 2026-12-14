// @sys sim/borrowplan [agency]: borrowing as a task of the plan (Kim, 14 Dec 2026: Borrow is an act on a neighbour's or the village's
// tile; a pawn walks there, as Give's does): the holder asks a loan of grain of the household whose house stands at the task's tile, or of
// the village's store at its green, by the basis `loan` (sim/loans), as an automatic head's ask goes
import type { GoalKind, GoalStep } from './kinds.ts';
import type { Household, State, Village } from '../types.ts';
import { holdingOf } from './records.ts';
import { agentOf } from './questions.ts';
import { goals } from './tasks.ts';
import { LOAN } from './credit.ts';
import { walkHours } from './giftplan.ts';

// borrow: n rations of grain (whole sacks, LOAN.sack, at least one) asked of the lender at the task's tile: another farm's house, or a
// village's green (its store, answered by its alderman). Its one step is its act: the holder's verb offer on the basis `loan`, issued as
// the plan comes to it; a yes sets the grain aside at the lender's, fetched home as every loan is (sim/loans settle). Once that act is
// begun the task is met (`once`): what the lender answers is the offer's. Its walk there and back is what the plan reckons it at.
type Where = {
  from: Household;
  to: Household | null;
  store: Village | null;
  home: number;
  tile: number;
  n: number;
  got: number;
};
const homeOf = (st: State, hid: number) => {
  const hh = st.households[hid];
  return hh.farmstead === null ? null : st.farmsteads[hh.farmstead];
};
const borrow: GoalKind = {
  noun: 'loan',
  tileAct: {
    name: 'Borrow grain',
    icon: 'act:purse',
    offer: 'Borrow grain',
    done: 'a loan of grain asked of a neighbour or the village store',
  },
  mark: null,
  kinds: [],
  which: ['asked', 'gone'],
  once: true,
  args: (g) => {
    const n = g.n === undefined || g.n === null ? LOAN.sack : g.n;
    return Number.isInteger(n) && n >= LOAN.sack && n % LOAN.sack === 0
      ? { n, got: 0 }
      : `cannot plan a loan of ${g.n} rations (whole sacks of ${LOAN.sack})`;
  },
  // the borrowing household and the lender at the tile: another living household's house, or a village's green (its store)
  at: (st: State, hid: number, tile: number, task): Where | null => {
    const f = homeOf(st, hid),
      hh = st.households[hid];
    if (!f || hh.dissolved) return null;
    const n = task && task.n ? task.n : LOAN.sack,
      got = task && task.got ? task.got : 0,
      v = st.villages.find((x) => x.center === tile); // its centre, the green
    if (v) return { from: hh, to: null, store: v, home: f.house, tile, n, got };
    const g = st.farmsteads.find((x) => x.house === tile);
    if (!g || g === f || g.household === null) return null;
    const to = st.households[g.household];
    if (!to || to.dissolved) return null;
    return { from: hh, to, store: null, home: f.house, tile, n, got };
  },
  none: (tile: number) => `neither another farm's house nor a village green stands at ${tile}`,
  // only the holder borrows for the household (the basis loan's check): the planner holds it; a store lends through its alderman
  why: (st: State, where: Where, _tile: number, id: number) => {
    if (holdingOf(st, id) !== where.from) return "only the household's holder borrows for it";
    if (where.store && agentOf(st, where.store.id) === null)
      return `${where.store.name} has no alderman to lend its grain`;
    return null;
  },
  steps: (st: State, _hid: number, where: Where): GoalStep[] => {
    if (where.got >= where.n) return [];
    const h = walkHours(st, where.home, where.tile);
    return [{ kind: 'borrow', hours: 0, n: 1, from: -Infinity, trip: { go: h, lift: 0, back: h } }];
  },
  gone: (_st: State, where: Where) => (where.got >= where.n ? 'asked' : null),
  deadline: () => null,
  // the holder's ask, the basis loan, of the lender's holder or the store's alderman
  act: (st: State, _id: number, where: Where) => {
    if (where.got >= where.n || where.from.holder === null) return null;
    const target = where.store ? agentOf(st, where.store.id) : where.to ? where.to.holder : null;
    if (target === null || target === undefined) return null;
    const wants: { good: string; n: number; store?: number } = { good: 'grain', n: where.n };
    if (where.store) wants.store = where.store.id;
    return { actor: where.from.holder, verb: 'offer', target, args: { basis: 'loan', wants }, source: 'player' };
  },
};
goals('sim/borrowplan', { borrow: [borrow, 2071] });

// @sys sim/borrowplan [agency]: borrowing as a task of the plan (Kim, 14 Dec 2026: Borrow is an act on a neighbour's or the village's
// tile): the holder asks a loan of grain of the household whose house stands at the task's tile, or of the village's store at its green, by
// the basis `loan` (sim/loans), as an automatic head's ask goes. Nobody walks to ask: it is asked at once, from wherever the holder
// stands (Kim, 25 Dec 2026), and what is lent is then fetched
import type { GoalKind, GoalStep } from './kinds.ts';
import type { Household, State, Village } from '../types.ts';
import { holdingOf } from './records.ts';
import { agentOf } from './questions.ts';
import { goals } from './tasks.ts';
import { LOAN } from './credit.ts';
import { walkHours } from './giftplan.ts';
import { lendable } from './loans.ts';

// borrow: n rations of grain (whole sacks, LOAN.sack, at least one) asked of the lender at the task's tile: another farm's house, or a
// village's green (its store, answered by its alderman). Its one step is its act: the holder's verb offer on the basis `loan`, issued as
// the plan comes to it; a yes sets the grain aside at the lender's, fetched home as every loan is (sim/loans settle). Once that act is
// begun the task is met (`once`): what the lender answers is the offer's. The walk there and back the plan reckons it at (its step's
// `trip`) is the fetching's, no walk to ask.
type Where = {
  from: Household;
  to: Household | null;
  store: Village | null;
  home: number;
  tile: number;
  n: number;
  got: number;
  good: string;
};
const homeOf = (st: State, hid: number) => {
  const hh = st.households[hid];
  return hh.farmstead === null ? null : st.farmsteads[hh.farmstead];
};
// A loan's args {what, n}: the good lent (sim/loans LEND; grain, by default, has none; `what`, so that loans of two goods at one tile
// are two tasks, sim/controller), n of it: grain in whole sacks, another good in whole units
function loanArgs(g: { what?: any; n?: any }): string | { n: number; got: number; what?: string } {
  const good = g.what === undefined || g.what === null ? 'grain' : g.what;
  if (!lendable(good)) return `${good} is not lent`;
  const unit = good === 'grain' ? LOAN.sack : 1,
    n = g.n === undefined || g.n === null ? unit : g.n;
  return Number.isInteger(n) && n >= unit && n % unit === 0
    ? { n, got: 0, ...(good === 'grain' ? {} : { what: good }) }
    : `cannot plan a loan of ${g.n} ${good}${unit > 1 ? ` (whole sacks of ${unit})` : ''}`;
}
// The living household whose house stands at tile, other than farm f's
function otherAt(st: State, f: { house: number }, tile: number) {
  const g = st.farmsteads.find((x) => x.house === tile);
  if (!g || g === f || g.household === null) return null;
  const to = st.households[g.household];
  return to && !to.dissolved ? to : null;
}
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
  args: (g, st: State) => {
    const a = loanArgs(g),
      v = typeof a === 'string' || a.what === undefined ? undefined : st.villages.find((x) => x.center === g.borrow);
    return v ? `${v.name}'s store lends only grain` : a;
  },
  // the borrowing household and the lender at the tile: another living household's house, or a village's green (its store)
  at: (st: State, hid: number, tile: number, task): Where | null => {
    const f = homeOf(st, hid),
      hh = st.households[hid];
    if (!f || hh.dissolved) return null;
    const good = task && task.what ? task.what : 'grain',
      n = task && task.n ? task.n : good === 'grain' ? LOAN.sack : 1,
      got = task && task.got ? task.got : 0,
      v = st.villages.find((x) => x.center === tile); // its centre, the green
    if (v) return good === 'grain' ? { from: hh, to: null, store: v, home: f.house, tile, n, got, good } : null;
    const to = otherAt(st, f, tile);
    return to ? { from: hh, to, store: null, home: f.house, tile, n, got, good } : null;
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
    const wants: { good: string; n: number; store?: number } = { good: where.good, n: where.n };
    if (where.store) wants.store = where.store.id;
    return { actor: where.from.holder, verb: 'offer', target, args: { basis: 'loan', wants }, source: 'player' };
  },
};
// lend (Kim, 14 Dec 2026: Lend beside Borrow): n of a good offered as a loan to the household whose house stands at the task's tile, by
// the basis `lend` (sim/loans): its holder says yes only when short of it. As borrow: one step, its act the offer, made
// at once from wherever the holder stands, met once begun; the borrower's household fetches what is lent.
const lend: GoalKind = {
  noun: 'loan offered',
  tileAct: {
    name: 'Lend',
    icon: 'act:give',
    offer: 'Lend',
    done: 'a loan offered to a neighbour',
  },
  mark: null,
  kinds: [],
  which: ['asked', 'gone'],
  once: true,
  args: (g) => loanArgs(g),
  at: (st: State, hid: number, tile: number, task): Where | null => {
    const f = homeOf(st, hid),
      hh = st.households[hid];
    if (!f || hh.dissolved) return null;
    const good = task && task.what ? task.what : 'grain',
      n = task && task.n ? task.n : good === 'grain' ? LOAN.sack : 1,
      to = otherAt(st, f, tile);
    return to
      ? { from: hh, to, store: null, home: f.house, tile, n, got: task && task.got ? task.got : 0, good }
      : null;
  },
  none: (tile: number) => `no other farm's house stands at ${tile}`,
  why: (st: State, where: Where, _tile: number, id: number) =>
    holdingOf(st, id) !== where.from ? "only the household's holder lends for it" : null,
  steps: (st: State, _hid: number, where: Where): GoalStep[] => {
    if (where.got >= where.n) return [];
    const h = walkHours(st, where.home, where.tile);
    return [{ kind: 'lend', hours: 0, n: 1, from: -Infinity, trip: { go: h, lift: 0, back: h } }];
  },
  gone: (_st: State, where: Where) => (where.got >= where.n ? 'asked' : null),
  deadline: () => null,
  act: (st: State, _id: number, where: Where) => {
    if (where.got >= where.n || where.from.holder === null || !where.to || where.to.holder === null) return null;
    return {
      actor: where.from.holder,
      verb: 'offer',
      target: where.to.holder,
      args: { basis: 'lend', gives: { good: where.good, n: where.n } },
      source: 'player',
    };
  },
};
goals('sim/borrowplan', { borrow: [borrow, 2071], lend: [lend, 2072] });

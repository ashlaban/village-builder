// @sys sim/goal [material]: the household's goal, a building or a child's farm: what may be one, the verb that sets it, and when it ends
import type { Farmstead, Household, State } from '../types.ts';
import * as VB from '../vb.ts';
import * as Rules from './registry.ts';
import { emit } from './events.ts';
import { register } from './commands.ts';
import { played } from './records.ts';
// Kim, 28 Dec 2026: the player picks the goal, and the game shows the way to it (sim/goalpath). Each thing that may be a goal is declared at
// load by the module that has it built: a workshop by sim/workshops, a building of the house and yard by sim/homegoals,
// a child of the head by sim/childgoal.

// The household fields this module owns (the shared record is src/types.ts's Household; TypeScript merges them).
declare module '../types.ts' {
  interface Household {
    goal?: string;
    goalOver?: string;
  }
}
// Why a thing (`id`, which one, of a goal that is one of many) is no goal for household hh, holding farm f: it stands, or is under way; or null
type Reached = (st: State, hh: Household, f: Farmstead, id: number) => string | null;
const GOALS = new Map<string, Reached>();
// The goals that are one of many are declared as `<kind>/*`, and one of them is `<kind>/<id>`: child/12, pawn 12
Rules.afterLoad('sim/goal', 0, () => Rules.byName(GOALS)); // in the order of the names, never the load order (VB-2123)
function declareGoal(what: string, reached: Reached) {
  Rules.atLoad();
  if (GOALS.has(what)) throw new Error('Duplicate goal: ' + what);
  GOALS.set(what, reached);
}
const ruleOf = (what: string) => {
  const [, kind, id] = /^(\w+)\/(\d+)$/.exec(what) ?? [];
  return { reached: GOALS.get(kind === undefined ? what : `${kind}/*`), id: kind === undefined ? -1 : +id };
};
// Why `what` is no goal for household hh with farm f, or null
function goalWhy(st: State, hh: Household, f: Farmstead, what: string) {
  const { reached, id } = ruleOf(what);
  return reached ? reached(st, hh, f, id) : `there is no goal ${what}`;
}
const farmOf = (st: State, hh: Household) => {
  const f = hh.dissolved || hh.farmstead === null ? null : st.farmsteads[hh.farmstead];
  return f && f.household === hh.id ? f : null;
};
// @state household.goal: what its head has set as the household's goal (GOALS), absent for none; a workshop's loads are gathered as
//   those of one the head means to build, and it is begun by the head's own act. Written only here: the verb setGoal, and ended at a
//   season's review once it stands or is under way.
// @state household.goalOver: a played head's goal once it was let go, kept until the player has seen how it ended; absent for none. Written
//   only here: at a season's review, and cleared by the verb setGoal.
// @notstock household.goalOver: what was aimed at, no quantity held
// @notstock household.goal: what is aimed at, no quantity held
// What household hh's head has set, reached or not
const aimOf = (hh: Household) => hh.goal ?? null;
// The goal of household hh, or null: none set, or it stands or is under way
function goalOf(st: State, hh: Household) {
  const what = aimOf(hh),
    f = what === null ? null : farmOf(st, hh);
  return f && goalWhy(st, hh, f, what!) === null ? what : null;
}
/** The goal of household hh that has come to its end, and how, for its player to see; null while it is still aimed at, or none was set */
function goalOver(st: State, hh: Household) {
  const what = aimOf(hh) ?? hh.goalOver ?? null,
    f = what === null ? null : farmOf(st, hh),
    why = f && goalWhy(st, hh, f, what!);
  return why ? { what: what!, why } : null;
}
VB.reviewStage({
  at: 42,
  owner: 'sim/goal',
  on: ['season'],
  note: 'a goal reached is let go',
  run: (st: State, d) => {
    if (d.plan.holder.type !== 'household') return;
    const hh = st.households[d.plan.holder.id];
    if (hh.goal === undefined || goalOf(st, hh) !== null) return;
    if (hh.holder !== null && played(st, hh.holder)) hh.goalOver = hh.goal;
    hh.goal = undefined;
  },
});
declare module './events.ts' {
  interface EventData {
    goalSet: { actor: number }; // a head set its household's goal, or took it back
  }
}
// The verb: a head sets its household's goal, one of GOALS not reached, or none (null)
declare module '../types.ts' {
  interface VerbArgs {
    setGoal: { what: string | null };
  }
}
register('setGoal', {
  name: 'Set a goal',
  does: 'Set what the household works towards, a building or a farm for a child, or none.',
  check: (st, c) => {
    const p = st.pawns[c.actor],
      hh = p && p.alive && p.household !== null ? st.households[p.household] : null,
      f = hh && hh.holder === c.actor ? farmOf(st, hh) : null,
      what = c.args.what;
    if (!hh || !f) return 'only the head of a farm sets its goal';
    if (what === null) return null;
    return goalWhy(st, hh, f, what);
  },
  run: (st, c) => {
    const hh = st.households[st.pawns[c.actor].household!];
    hh.goal = c.args.what ?? undefined;
    hh.goalOver = undefined;
    emit(st, 'goalSet', { actor: c.actor }); // its work is posted at once (sim/plans)
  },
});
const X_PAGE = ['goalOf', 'goalOver'] as const;
export { X_PAGE as PAGE, GOALS, declareGoal, aimOf, goalOf, goalOver, goalWhy };

// @sys sim/goal [material]: the household's goal, a building its head works towards: what may be one, the verb that sets it, and when it ends
import type { Farmstead, Household, State } from '../types.ts';
import * as VB from '../vb.ts';
import * as Rules from './registry.ts';
import { emit } from './events.ts';
import { register } from './commands.ts';
// Kim, 28 Dec 2026: the player picks the goal, and the game shows the way to it (sim/goalpath). Each thing that may be a goal is declared at
// load by the module that has it built: a workshop by sim/workshops, a building of the house and yard by sim/homegoals.

// The household fields this module owns (the shared record is src/types.ts's Household; TypeScript merges them).
declare module '../types.ts' {
  interface Household {
    goal?: string;
  }
}
// Why a thing is no goal for household hh, holding farm f: it stands, or is under way; or null
type Reached = (st: State, hh: Household, f: Farmstead) => string | null;
const GOALS = new Map<string, Reached>();
Rules.afterLoad('sim/goal', 0, () => Rules.byName(GOALS)); // in the order of the names, never the load order (VB-2123)
function declareGoal(what: string, reached: Reached) {
  Rules.atLoad();
  if (GOALS.has(what)) throw new Error('Duplicate goal: ' + what);
  GOALS.set(what, reached);
}
const farmOf = (st: State, hh: Household) => {
  const f = hh.dissolved || hh.farmstead === null ? null : st.farmsteads[hh.farmstead];
  return f && f.household === hh.id ? f : null;
};
// @state household.goal: the building its head has set as the household's goal (GOALS), absent for none; a workshop's loads are gathered as
//   those of one the head means to build, and it is begun by the head's own act. Written only here: the verb setGoal, and ended at a
//   season's review once it stands or is under way.
// @notstock household.goal: what is aimed at, no quantity held
// What household hh's head has set, reached or not
const aimOf = (hh: Household) => hh.goal ?? null;
// The goal of household hh, or null: none set, or it stands or is under way
function goalOf(st: State, hh: Household) {
  const what = aimOf(hh),
    f = what === null ? null : farmOf(st, hh);
  return f && GOALS.get(what!)!(st, hh, f) === null ? what : null;
}
VB.reviewStage({
  at: 42,
  owner: 'sim/goal',
  on: ['season'],
  note: 'a goal reached is let go',
  run: (st: State, d) => {
    if (d.plan.holder.type !== 'household') return;
    const hh = st.households[d.plan.holder.id];
    if (hh.goal !== undefined && goalOf(st, hh) === null) hh.goal = undefined;
  },
});
declare module './events.ts' {
  interface EventData {
    goalSet: { actor: number }; // a head set its household's goal, or took it back
  }
}
// The verb: a head sets its household's goal, one of GOALS its farm has neither standing nor under way, or none (null)
declare module '../types.ts' {
  interface VerbArgs {
    setGoal: { what: string | null };
  }
}
register('setGoal', {
  name: 'Set a goal',
  does: 'Set the building the household works towards, or none.',
  check: (st, c) => {
    const p = st.pawns[c.actor],
      hh = p && p.alive && p.household !== null ? st.households[p.household] : null,
      f = hh && hh.holder === c.actor ? farmOf(st, hh) : null,
      what = c.args.what;
    if (!hh || !f) return 'only the head of a farm sets its goal';
    if (what === null) return null;
    const reached = GOALS.get(what);
    return reached ? reached(st, hh, f) : `there is no goal ${what}`;
  },
  run: (st, c) => {
    st.households[st.pawns[c.actor].household!].goal = c.args.what ?? undefined;
    emit(st, 'goalSet', { actor: c.actor }); // its work is posted at once (sim/plans)
  },
});
const X_PAGE = ['goalOf'] as const;
export { X_PAGE as PAGE, GOALS, declareGoal, aimOf, goalOf };

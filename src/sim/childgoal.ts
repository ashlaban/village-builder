// @sys sim/childgoal [agency]: a child of the head settled on a farm of its own as the household's goal: what it takes, and what is in the way
import type { Household, ProjectPlan, State } from '../types.ts';
import { kindOf, type Prereq } from './decisions.ts';
import { declareGoal } from './goal.ts';
import { AGES, ageOf, marryingAge, ofAge } from './ages.ts';
import { awaitsCottage, hasPlot } from './allotment.ts';
import { finished } from './expansion.ts';
import { landed } from './holding.ts';
import { askOffer } from './asking.ts';
import { askOf } from './offers.ts';
import { heirWhy } from './projectmenu.ts';
import { childrenOf, spokesmanOf } from './records.ts';
import { forAnyone, granteesOf, meantOf, plotState, roofedOf, torpsOf } from './torpgrant.ts';
import { marriageBar, spokenFor } from './unwed.ts';
// Kim, 28 Dec 2026: the goal "that leads you through land, farm and marriage for a child", under the key `child/<pawn>`. Three things are
// needed before the head may grant a farm: the farm itself, which may be begun at any age of the child's, its age, and its match. Each is
// read by the rule of the act that gives it (sim/projectmenu heirWhy, sim/asking, sim/torpgrant), and the grant is the head's last act.

const CHILD = /^child\/(\d+)$/;
/** The pawn a goal of this kind is for, or null for a goal of another kind */
const childOf = (what: string) => {
  const m = CHILD.exec(what);
  return m && +m[1];
};
declareGoal('child/*', (st, hh, _f, id) => {
  const p = st.pawns[id];
  if (!p || hh.holder === null || !childrenOf(st, hh.holder).includes(id)) return 'it is no child of the head';
  if (!p.alive) return `${p.given} has died`;
  const at = p.household === null ? null : st.households[p.household].farmstead;
  if (p.household !== hh.id)
    return at === null ? `${p.given} has left home` : `${p.given} lives at ${st.farmsteads[at].name}`;
  return landed(st, id) ? `${p.given} has a farm` : null;
});

/** The head's act for a child: a farm begun for it, a match asked for, or farm `plan` granted */
export type ChildAct = { do: 'child'; act: 'farm' | 'match' | 'grant'; id: number };
/** Something a child's farm waits for, and the act that gives it: `act` with why it cannot be done now (null: it can); none where only time does */
export type ChildNeed = Prereq & { way: { act: ChildAct; why: string | null } | null };
const yes = (k: string, sort: Prereq['sort'], met: boolean): Prereq => ({
  k,
  sort,
  have: met ? 1 : 0,
  need: 1,
  unit: '',
  met,
});
// The household's farm for child id: the one cleared for it, else one that is for anyone
const farmFor = (st: State, hh: Household, id: number) => {
  const P = torpsOf(st, hh);
  return P.find((p) => meantOf(p) === id) ?? P.find((p) => forAnyone(st, p)) ?? null;
};
// Why no farm can be begun for child id now, or null; one under way is waited for
function farmWhy(st: State, hh: Household, id: number, plan: ProjectPlan | null) {
  if (plan) return plotState(plan) === 'paused' ? 'the work waits until there is food to spare' : 'it is being built';
  if (hasPlot(st, id) || awaitsCottage(st, id)) return 'the village is building one';
  return heirWhy(st, hh, id);
}
/** Where the couple would live if child id's hand were asked by the ask Decision's args `a`: a household's id, or `torp`, the pawn the farm
 *  they wait for is promised to; `stays`, whether id lives at home till it has a farm of its own. Null where it cannot be asked. */
function matchHome(st: State, id: number, a: { for?: number; partner?: number }) {
  const o = askOffer(st, spokesmanOf(st, id), a);
  if (!o) return null;
  const { home, promise } = o.args.gives;
  return {
    home,
    torp: promise ?? null,
    stays: promise === id || (promise === undefined && home === st.pawns[id].household),
  };
}
// Why no hand can be asked for child id now, or null: by the Decision's own options and conditions (sim/asking). A match that takes it to
// another farm than its own leads away from the goal, so only one it stays with counts.
function matchWhy(st: State, hh: Household, id: number) {
  const p = st.pawns[id],
    K = kindOf('ask')!;
  if (marriageBar(st, p) === 'young') return `from the age of ${marryingAge(p)}`;
  if (askOf(st, id) !== null) return 'an offer waits for its answer';
  const asks = K.options(st, hh.holder!).filter((a) => (a as { for?: number }).for === id);
  if (!asks.length) return 'nobody can be asked now';
  const fed = asks.filter((a) => K.prereqs(st, hh.holder!, a).every((x) => x.met));
  if (!fed.length) return `${p.given} is too hungry to marry`;
  return fed.some((a) => matchHome(st, id, a)?.stays) ? null : `every match now would take ${p.given} to another farm`;
}
/** What the grant of a farm to child id waits for, in the order it is best begun; [] once it is granted */
function childNeeds(st: State, hh: Household, id: number): ChildNeed[] {
  if (roofedOf(st, id)) return [];
  const p = st.pawns[id],
    plan = farmFor(st, hh, id),
    ready = !!plan && finished(plan),
    spoken = spokenFor(st, id),
    from = spoken ? AGES.adult : Math.max(AGES.adult, marryingAge(p)),
    age = ageOf(st, p),
    act = (a: ChildAct['act'], why: string | null) => ({ act: { do: 'child' as const, act: a, id }, why });
  return [
    { ...yes('child/farm', 'place', ready), way: ready ? null : act('farm', farmWhy(st, hh, id, plan)) },
    { k: 'child/age', sort: 'position', have: age, need: from, unit: 'years', met: age >= from, way: null },
    { ...yes('child/match', 'social', spoken), way: spoken ? null : act('match', matchWhy(st, hh, id)) },
  ];
}
// What a child granted a farm waits for before it moves in, in words (sim/moving's own conditions)
function moveWhy(st: State, id: number) {
  const K = kindOf('move')!,
    way = K.options(st, id).find((w) => (w as { way: string }).way === 'plot'),
    short = way ? K.prereqs(st, id, way).filter((x) => !x.met) : [];
  return short.length
    ? `the move waits for ${short.map((x) => x.k).join(' and ')}`
    : `${st.pawns[id].given} moves in soon`;
}
/** Why child id cannot be granted a farm now, all its needs met, or null */
function grantWhy(st: State, hh: Household, id: number) {
  if (roofedOf(st, id)) return moveWhy(st, id);
  const plan = farmFor(st, hh, id);
  return plan && ofAge(st, st.pawns[id]) && granteesOf(st, hh, plan).includes(id) ? null : 'it cannot be granted now';
}
export { childOf, childNeeds, grantWhy, matchHome };

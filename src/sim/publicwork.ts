// @sys sim/publicwork [agency]: a bridge or a church given to the village as a task of the plan (Kim, 27 Dec 2026: a player may give them too)
import type { State, Household, Farmstead, ProjectPlan, PawnTask } from '../types.ts';
import type { GoalStep } from './kinds.ts';
import { VERBS } from './commands.ts';
import { headCmd } from './kinds.ts';
import { taskAt } from './steps.ts';
import { projectsOf } from './projects.ts';
import * as Records from './facilityrecords.ts';
import * as Works from './works.ts';
import { WHAT as STONE } from './churchstone.ts';
import { withTrips } from './upgrade.ts';
import { goals } from './tasks.ts';
//   the goal `publicwork`, a task at the work's tile, `what` it is as the call names it or told from the ground there (sim/works worksAt): a
// bridge over a river, a church of one of its sizes on dry land or in the place of a smaller one, a church the household keeps enlarged,
// its village's church walled in stone. Its act
//   begins the work by the head's verb `project`, under the check every
//   head is held to; then its stages, the timber or stone trips before each that lacks them. It leaves when the work stands ('built'), or
//   when nothing of it is the household's ('gone').

type Where = { f: Farmstead; hh: Household; tile: number; what: string; project: ProjectPlan | null };
const NAME = 'publicwork';
const argsOf = (what: string, tile: number) =>
  what === 'enlarge' ? { what } : what === STONE ? { what, tile } : { what: 'work', kind: what, tile };
// The making of `what` as its plan names it
const makingOf = (what: string) => (what === 'enlarge' || what === STONE ? what : 'work');
// Whether the work of task `what` at the tile is done
function done(st: State, { tile, what }: Where) {
  const fac = Records.at(st, tile);
  return (
    !!fac &&
    fac.built !== null &&
    (what === 'enlarge' ? !!fac.enlarged : what === STONE ? fac.walls === 'stone' : fac.kind === what)
  );
}
const publicwork = {
  noun: 'gift to the village',
  // its act on the tile ring and in the plan (page/ui2work, page/ui2plan; sim/kinds TileAct)
  tileAct: {
    name: 'Give to the village',
    icon: 'act:church',
    offer: 'Give',
    done: 'the bridge or the church built until it stands',
    recipe: { at: ['site'], needs: ['timber'], gives: ['facility'] },
  },
  mark: null,
  kinds: ['timber', 'raisestage', 'enlargechurch', 'churchstone', 'wallchurch'],
  which: ['built', 'gone'],
  args: (g: { [NAME]?: number; what?: string }, st: State, id: number) => {
    const hid = st.pawns[id].household,
      may = hid === null || g[NAME] === undefined ? [] : Works.worksAt(st, st.households[hid], g[NAME]),
      what = g.what ?? may[0];
    return what !== undefined && may.includes(what) ? { what } : 'nothing can be given there';
  },
  at: (st: State, hid: number, tile: number, task?: PawnTask): Where | null => {
    const hh = st.households[hid];
    if (hh.dissolved || hh.farmstead === null) return null;
    const t = task && task.kind === NAME ? task : taskAt(st, hid, NAME, tile),
      what = t?.what ?? Works.workAt(st, hh, tile),
      there = Records.at(st, tile);
    if (!what || (makingOf(what) !== 'work' && !there)) return null;
    // another's work, but for a smaller church a larger one is to replace
    if (
      there &&
      what !== STONE &&
      there.owner?.id !== hid &&
      !(there.built !== null && there.kind !== what && Works.isChurch(what))
    )
      return null;
    const project =
      projectsOf(st, 'household', hid).find((p) => p.what === makingOf(what) && p.facility === there?.id) ?? null;
    return { f: st.farmsteads[hh.farmstead], hh, tile, what, project };
  },
  none: () => 'nothing can be given there',
  why: (st: State, { hh, tile, what, project }: Where, _t: number, id: number) =>
    project ? null : VERBS.project.check(st, headCmd(id, hh.id, argsOf(what, tile))),
  steps: (st: State, hid: number, where: Where): GoalStep[] => {
    const { f, hh, tile, what, project: p } = where;
    return done(st, where) ? [] : withTrips(f, hh, p ? p.steps.slice(p.open) : Works.workSteps(st, tile, what), p);
  },
  gone: (st: State, where: Where) => (done(st, where) ? 'built' : null),
  deadline: () => null,
  act: (st: State, id: number, where: Where) =>
    where.project || done(st, where) ? null : headCmd(id, where.hh.id, argsOf(where.what, where.tile)),
  // the household's rule that holds its timber back: no wood to fell it in
  hold: (st: State, hid: number, where: Where, y: GoalStep) =>
    y.kind === 'timber' && !st.villages[where.f.village].wood.length ? ['wood', 'building'] : null,
};
goals('sim/publicwork', { [NAME]: [publicwork, 2145] });
export { NAME };

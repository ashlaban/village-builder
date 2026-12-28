// @sys sim/routinekinds [kernel]: the registry of village routines: one declaration a routine, by the module that owns its work
import type { State, Village, VillagePlan, ProjectPlan } from '../types.ts';
import type { ProjectSpec } from './projectplans.ts';
import { atLoad, afterLoad } from './registry.ts';

// A village routine (design.md section 7, Village routines; VB-257): work a village's meeting may choose for its year, a recurring step
// of the village's plan (one plan structure for every body, Kim 14 Dec 2026). Each is declared by the module that owns its work
// (declareRoutine): the fence's in sim/routines, founding's in sim/green, a common field's in sim/commons, work days' in sim/workdays.
//   label, kinds   its words, and the task kinds it is the source of (asked at the village's review, sim/jobs);
//   available      whether the village has that work this year; need, its weight at the meeting (a stand-in for the voices' support);
//   meeting        set only by a meeting (the founders' first routines hold none); together, its days fall on one date the alderman
//                  names (sim/levies); common, its tasks are the village's on its common fields;
//   layout         the place its alderman lays out (verb layOut, sim/routines); ownCall, whether he may lay it out unchosen;
//   left           the hours of work left of it, where that is more than its tasks posted now (a building of several stages);
//   review         its step at the village's review (`chosen`: the village's year holds it; `a`: its alderman acting, or null).
type Layout = {
  name: string;
  // at: a tile the alderman names (the green, a church), else -1; kind: the kind he names, where there are several (a church's size)
  project: (st: State, v: Village, at?: number, kind?: string) => ProjectSpec | null;
  why?: (st: State, v: Village, at?: number, kind?: string) => string | null; // why there is none, where it is worth saying
  made: (st: State, v: Village, plan: ProjectPlan, kind?: string) => void;
};
type VillageRoutine = {
  label: string;
  kinds: readonly string[];
  available: (st: State, v: Village) => boolean;
  need: (st: State, v: Village) => number;
  meeting?: boolean;
  together?: boolean;
  common?: boolean;
  layout?: Layout;
  ownCall?: (st: State, v: Village) => boolean;
  left?: (st: State, v: Village) => number;
  review?: (st: State, chosen: boolean, plan: VillagePlan, v: Village, a: number | null) => void;
};
// The routines declared, joined once every module has loaded in the order of `order` (weighed first and reviewed first; a tie at the
// meeting goes to the earlier): the one table every reader asks.
const VILLAGE_ROUTINES: Record<string, Readonly<VillageRoutine>> = {};
const declared: { key: string; order: number; R: VillageRoutine }[] = [];
function declareRoutine(key: string, order: number, R: VillageRoutine) {
  atLoad();
  if (declared.some((d) => d.key === key || d.order === order))
    throw new Error(`declareRoutine: ${key} (order ${order}) declared twice`);
  declared.push({ key, order, R });
}
afterLoad('sim/routinekinds', 0, () => {
  for (const d of [...declared].sort((x, y) => x.order - y.order)) VILLAGE_ROUTINES[d.key] = Object.freeze(d.R);
  Object.freeze(VILLAGE_ROUTINES);
});
export type { VillageRoutine, Layout };
export { VILLAGE_ROUTINES, declareRoutine };

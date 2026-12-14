// @sys sim/outbuildings [material]: what a farm's buildings raised by their household share (VB-2125): the check whether it may begin one
// (the storehouse, the byre, the barn) and the job kinds of a building's stages (those and the farmhouse)
import type { Household, State, Job, ProjectPlan } from '../types.ts';
import type { JobKind } from './kinds.ts';
import { onTile, type Spot } from '../world/grid.ts';
import * as Projects from './projects.ts';
import * as Fac from './facilityrecords.ts';

// Why household hh may not begin outbuilding `kind` (the storehouse, the byre, the barn) now, or null: a farm of its own with none, its
// cottage built, a village wood to fell the timber in, and none under way.
function outbuildingWhy(st: State, hh: Household, kind: string) {
  const f = hh.farmstead === null ? null : st.farmsteads[hh.farmstead];
  if (!f || f.household !== hh.id) return `the household has no farm of its own`;
  if (Fac.standing(st, f, kind)) return `${f.name} has a ${kind}`;
  if (f.rung === 'shelter') return `${f.name} has no cottage yet`;
  if (!st.villages[f.village].wood.length) return `${st.villages[f.village].name} has no wood to fell its timber in`;
  return Projects.underWay(st, hh.id, kind) ? `the household has a ${kind} under way` : null;
}
// A stage done of an outbuilding's project: the next opens (sim/plans), the facility raised by it (raiseOn); with the roof on, the farm
// has it. The holder is the farm's household (j.owner).
const raised = (st: State, j: Job) =>
  Projects.stepEnds(
    st,
    j,
    j.owner && j.owner.type === 'household' ? st.households[j.owner.id] : null,
    (st: State, j: Job, hh: Household, plan: ProjectPlan) => Fac.raiseOn(st, plan),
  );
// The job kinds of a building's stages, raised at the farm by all hands (sim/kinds registers them): `stages`, [key, verb, name, anim,
// gives] for each in order, the first needing the timber; their hours, BUILD's for that building; `done`, raised unless given.
function stageKinds(
  o: { go: string; label: string; spot: Spot; hours: readonly number[]; done?: (st: State, j: Job) => unknown },
  stages: [string, string, string, string, string[]][],
) {
  const out: Record<string, JobKind> = {};
  stages.forEach(([key, verb, name, anim, gives], i: number) => {
    out[key] = {
      at: ['farm'],
      needs: i === 0 ? ['timber'] : [],
      gives,
      verb,
      go: o.go,
      name,
      label: o.label,
      anim,
      hours: o.hours[i],
      hands: Infinity,
      type: 'wood',
      craft: 'building', // every phase of a building alike (Kim, 14 Dec 2026)
      project: true,
      spot: onTile(o.spot),
      done: o.done || raised,
    };
  });
  return out;
}
export { outbuildingWhy, stageKinds };

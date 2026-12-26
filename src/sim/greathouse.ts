// @sys sim/greathouse [material]: the great house, a hall on a stone cellar: the rung of the main building above the farmhouse (farmstead.rung
import type { Household, State, Job, Farmstead } from '../types.ts';
import { stageKinds } from './outbuildings.ts';
import { BUILD } from './rules.ts';
import { log, fullName, atFarm } from './records.ts';
import * as Projects from './projects.ts';
import { declareMaking } from './makings.ts';
import { newHouse, onStone } from './house.ts';
import { jobs } from './tasks.ts';
//   'hall'), as the making `greathouse`: a project of the household at its house, its stages the job kinds hallcellar, hallframe and
//   hallroof. A rich farm pays neighbours in grain for most of its work (sim/builders hire, sim/spare `show`). It stands on the farm and
//   goes with it. When a head begins one: sim/projectmenu's menu.

const STAGES = ['hallcellar', 'hallframe', 'hallroof'];
// The steps of a great house's project plan at house tile `house`. The cellar's hours count the gathering of its stones.
const hallSteps = (house: number) =>
  STAGES.map((kind, i) => ({
    kind,
    place: house,
    hours: BUILD.greatHouse.hours[i],
    ...(kind === 'hallframe' ? { wood: 0, timber: BUILD.greatHouse.timber } : {}),
  }));
// Why household hh may not begin a great house now, or null: a farm of its own with a farmhouse on a stone foundation, a village wood to
// fell its timber in, and none under way.
function hallWhy(st: State, hh: Household) {
  const f = hh.farmstead === null ? null : st.farmsteads[hh.farmstead];
  if (!f || f.household !== hh.id) return `the household has no farm of its own`;
  if (f.rung === 'hall') return `${f.name} has a great house`;
  if (f.rung !== 'timber') return `${f.name} has no farmhouse yet`;
  if (!onStone(f)) return `the house at ${f.name} does not stand on stone`;
  if (!st.villages[f.village].wood.length) return `${st.villages[f.village].name} has no wood to fell its timber in`;
  return Projects.underWay(st, hh.id, 'greathouse') ? `the household has a great house under way` : null;
}
declareMaking('greathouse', {
  name: 'great house',
  why: (st: State, hh: Household) => hallWhy(st, hh),
  begin: (st: State, hh: Household, f: Farmstead) => ({ steps: hallSteps(f.house) }),
});
// The roof on: the farm's main building is the great house, whole whatever the farmhouse's wear was.
function built(st: State, j: Job) {
  if (j.kind !== 'hallroof') return;
  const f = j.farm,
    hh = st.households[f.household];
  f.rung = 'hall'; // lint-allow: owner the rung above the timber house, of the same ladder
  newHouse(st, f);
  st.biomeDirty.add(f.house);
  st.farmDirty.add(f.id);
  log(st, `The great house at ${f.name} is finished; ${fullName(st.pawns[hh.holder])} and the household move in.`, {
    kind: 'cottage',
    pawn: hh.holder,
    ...atFarm(f),
  });
}
const done = (st: State, j: Job) =>
  Projects.stepEnds(st, j, j.owner && j.owner.type === 'household' ? st.households[j.owner.id] : null, built);
const KINDS = stageKinds(
  {
    go: 'Going to build the great house',
    label: 'Great house',
    spot: 'farmhouse',
    hours: BUILD.greatHouse.hours,
    done,
  },
  [
    ['hallcellar', "Walling the great house's cellar", 'Wall the cellar', 'chop', []],
    ['hallframe', "Raising the great house's frame", 'Raise the great frame', 'chop', []],
    ['hallroof', 'Roofing the great house', 'Roof the great house', 'roof', ['house']],
  ],
);
KINDS.hallcellar.needs = []; // its stones are gathered in its own hours
KINDS.hallframe.needs = ['timber'];
jobs('sim/greathouse', KINDS, { hallcellar: 961, hallframe: 962, hallroof: 963 });
export { KINDS, STAGES, hallSteps, hallWhy };

// @sys sim/rebuild [material]: a house rebuilt in place (VB-2137 part 2b; design.md, Belongings: Two conditions; Kim, 1 Dec): near the
import type { Household, State, Job, Farmstead, ProjectPlan } from '../types.ts';
import { stageKinds } from './outbuildings.ts';
import { BUILD, SEASON_DAYS } from './rules.ts';
import { log, fullName, atFarm } from './records.ts';
import * as Projects from './projects.ts';
import * as Stores from './stores.ts';
import { declareMaking } from './makings.ts';
import { houseStructure, newHouse } from './house.ts';
import { jobs } from './tasks.ts';
// end of its structure a lived-in house is built anew where it stands: the making `rebuild` (a project of the household at its house,
// its stages the job kinds rebuildwalls and rebuildroof, the walls waiting for their timber; the household lives in the old house
// meanwhile), weighed by the head once a year (its look); with the roof on, the house is whole again (both conditions, sim/house
// newHouse), on the foundation it stood on, and the old house's timber is the household's firewood.

// @tunable REBUILD: `below`: the structure under which the head weighs rebuilding at its yearly look, and under which it may begin it (a
//   few years' warning: a house never kept loses 0.1 a year); `firewood`: the share of the new house's timber the old one gives as
//   firewood; `from`: the day of the year of the head's look (summer, the building season). Starting values.
const REBUILD = { below: 0.2, firewood: 0.5, from: SEASON_DAYS };
const STAGES = ['rebuildwalls', 'rebuildroof'];
// a cottage's row without the ground (BUILD.house, VB-2164): its walls, then its hearth relaid with the roof; its foundation stands
const REBUILD_HOURS = Object.freeze([BUILD.house.cottage.walls, BUILD.house.cottage.hearth + BUILD.house.cottage.roof]);
// The timber and hours of farm f's house built anew: a farmhouse's as its rung (sim/timberhouse), else a cottage's walls and roof.
const plan = (f: Farmstead) =>
  f.rung === 'timber' || f.rung === 'hall'
    ? { timber: BUILD.timberHouse.timber, hours: BUILD.timberHouse.hours }
    : { timber: BUILD.timber, hours: REBUILD_HOURS };
// The steps of the rebuilding's project plan on farm f: the walls with the timber they wait for, then the roof.
function rebuildSteps(f: Farmstead) {
  const P = plan(f);
  return STAGES.map((kind, i) => ({
    kind,
    place: f.house,
    hours: P.hours[i],
    ...(i === 0 ? { wood: 0, timber: P.timber } : {}),
  }));
}
// Why household hh may not rebuild its house now, or null: a house of its own (not a shelter) whose structure has run below
// REBUILD.below, and a village wood to fell its timber in.
function rebuildWhy(st: State, hh: Household) {
  const f = hh.farmstead === null ? null : st.farmsteads[hh.farmstead];
  if (!f || f.household !== hh.id) return 'the household has no farm of its own';
  if (f.rung === 'shelter') return `${f.name} has no house yet`;
  if (houseStructure(st, f) >= REBUILD.below) return `the house at ${f.name} still stands sound`;
  if (!st.villages[f.village].wood.length) return `${st.villages[f.village].name} has no wood to fell its timber in`;
  return null;
}
declareMaking('rebuild', {
  name: 'house',
  why: (st: State, hh: Household) => rebuildWhy(st, hh),
  begin: (st: State, hh: Household, f: Farmstead) => ({ steps: rebuildSteps(f) }),
  look: {
    from: REBUILD.from,
    // the head's prudence: its own look waits for no large project under way
    want: (st: State, hh: Household) => (Projects.ownOf(st, hh.id) || rebuildWhy(st, hh) ? null : {}),
  },
});
// A stage done: the next opens (sim/plans); with the roof on, the house is whole again and the old one's timber is firewood. The holder
// is the farm's household (j.owner).
function built(st: State, j: Job, hh: Household, P: ProjectPlan) {
  if (j.kind !== 'rebuildroof') return;
  const f = j.farm;
  // timber left over, as a site's: by the walls of its own plan (the farm's rung may have risen meanwhile)
  Stores.put(st, hh, 'wood', (Projects.stepOf(P, 'rebuildwalls')?.timber ?? 0) * REBUILD.firewood, 'timber');
  newHouse(st, f);
  st.biomeDirty.add(f.house);
  st.farmDirty.add(f.id);
  log(
    st,
    `The house at ${f.name} is rebuilt; ${fullName(st.pawns[hh.holder])} and the household live in the new house.`,
    {
      kind: 'cottage',
      pawn: hh.holder,
      ...atFarm(f),
    },
  );
}
const done = (st: State, j: Job) =>
  Projects.stepEnds(st, j, j.owner && j.owner.type === 'household' ? st.households[j.owner.id] : null, built);
const KINDS = stageKinds(
  { go: 'Going to rebuild the house', label: 'Rebuilding', spot: 'farmhouse', hours: REBUILD_HOURS, done },
  [
    ['rebuildwalls', "Raising the house's new walls", 'Raise the new walls', 'chop', []],
    ['rebuildroof', 'Roofing the rebuilt house', 'Roof the house', 'roof', ['house']],
  ],
);
jobs('sim/rebuild', KINDS, { rebuildwalls: 970, rebuildroof: 980 });
export { REBUILD, KINDS, STAGES, rebuildWhy };

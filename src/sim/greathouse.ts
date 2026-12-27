// @sys sim/greathouse [material]: the great house, a hall on a stone cellar: the rung of the main building above the farmhouse (farmstead.rung
import type { Household, State, Job, Farmstead } from '../types.ts';
import { stageKinds } from './outbuildings.ts';
import { BUILD, SEASON_DAYS } from './rules.ts';
import { log, fullName, atFarm } from './records.ts';
import * as Projects from './projects.ts';
import { declareMaking } from './makings.ts';
import { newHouse, timberWalls, onStone, decorOf, decorate } from './house.ts';
import { jobs } from './tasks.ts';
import { spare } from './spare.ts';
import { hallStands } from './entrances.ts';
import { courtOf, courtSites, layCourt } from './court.ts';
//   'hall'), as the making `greathouse`: a project of the household at its house, its stages the job kinds hallcellar, hallframe and
//   hallroof. A rich farm pays neighbours in grain for most of its work (sim/builders hire, sim/spare `show`). It stands on the farm and
//   goes with it, on a hex of its own beside the farm's yard (sim/court). When a head begins one: sim/projectmenu's menu.

const STAGES = ['hallcellar', 'hallframe', 'hallroof'];
// The steps of a great house's project plan at house tile `house`. The cellar's hours count the gathering of its stones.
const hallSteps = (house: number) =>
  STAGES.map((kind, i) => ({
    kind,
    place: house,
    hours: BUILD.greatHouse.hours[i],
    ...(kind === 'hallframe' ? { wood: 0, timber: BUILD.greatHouse.timber } : {}),
  }));
// Why household hh is not ready for a great house, or null: a farm of its own with a farmhouse on a stone foundation, a village wood to
// fell its timber in, and none under way.
function readyWhy(st: State, hh: Household) {
  const f = hh.farmstead === null ? null : st.farmsteads[hh.farmstead];
  if (!f || f.household !== hh.id) return `the household has no farm of its own`;
  if (f.rung === 'hall') return `${f.name} has a great house`;
  if (f.rung !== 'timber') return `${f.name} has no farmhouse yet`;
  if (!onStone(f)) return `the house at ${f.name} does not stand on stone`;
  if (!st.villages[f.village].wood.length) return `${st.villages[f.village].name} has no wood to fell its timber in`;
  return Projects.underWay(st, hh.id, 'greathouse') ? `the household has a great house under way` : null;
}
// Why household hh may not begin a great house now, or null: ready for one, and with a hex for it beside its yard (sim/court; Kim, 27 Dec
// 2026), its court already, or one it can take: `site`, where its head names it. With none it must buy one (sim/courtsale). `planned`: why
// it may not be planned, where the crop or the hay on its own land is still to come in (sim/court Asked).
function hallWhy(st: State, hh: Household, site?: number, planned = false) {
  const why = readyWhy(st, hh);
  if (why) return why;
  const f = st.farmsteads[hh.farmstead];
  if (courtOf(f) !== null) return null;
  const sites = courtSites(st, f, planned ? 'planned' : 'own');
  if (!sites.length) return `${f.name} has no land beside its yard for a great house: it must buy some`;
  return site === undefined || sites.some((s) => s.tile === site)
    ? null
    : `the great house cannot stand on tile ${site}`;
}
declareMaking('greathouse', {
  name: 'great house',
  why: (st: State, hh: Household, f: Farmstead, args) => hallWhy(st, hh, args?.site),
  begin: (st: State, hh: Household, f: Farmstead, args) => ({
    steps: hallSteps(f.house),
    ...(args?.site === undefined ? {} : { site: args.site }),
  }),
  made: (st: State, hh: Household, f: Farmstead, plan) => {
    if (courtOf(f) !== null) return;
    const sites = courtSites(st, f);
    layCourt(st, hh, f, sites.find((s) => s.tile === plan.site) ?? sites[0]);
  },
});
// The roof on: the farm's main building is the great house, whole whatever the farmhouse's wear was.
function built(st: State, j: Job) {
  if (j.kind !== 'hallroof') return;
  const f = j.farm,
    hh = st.households[f.household];
  const court = courtOf(f);
  timberWalls(f, court !== null);
  f.rung = 'hall'; // lint-allow: owner the rung above the timber house, of the same ladder
  newHouse(st, f);
  if (court !== null) hallStands(st.w, court);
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
    spot: 'greathouse',
    hours: BUILD.greatHouse.hours,
    done,
  },
  [
    ['hallcellar', "Walling the great house's cellar", 'Wall the cellar', 'chop', []],
    ['hallframe', "Raising the great house's frame", 'Raise the great frame', 'chop', []],
    ['hallroof', 'Roofing the great house', 'Roof the great house', 'roof', ['house']],
  ],
);
// ---- its decoration (Kim, 26 Dec 2026: skilled work, and much of it) ----
// Once a great house stands it is carved and painted, a round at a time, at most BUILD.greatHouse.decor.rounds: each a small project of
// many hours that only a hand skilled at building may work (`least`; sim/eligibility), one of the household or one hired from the villages
// it deals with. Each adds to its holder's standing (HOUSE.gain.decor). A head looks once a winter, with the grain for half its pay to spare.
const D = BUILD.greatHouse.decor;
function decorWhy(st: State, hh: Household) {
  const f = hh.farmstead === null ? null : st.farmsteads[hh.farmstead];
  if (!f || f.household !== hh.id) return `the household has no farm of its own`;
  if (f.rung !== 'hall') return `${f.name} has no great house`;
  if (decorOf(f) >= D.rounds) return `the great house at ${f.name} is carved and painted throughout`;
  return Projects.underWay(st, hh.id, 'decoration') ? `the great house is being decorated` : null;
}
// A round of it as a thing to build in the head's plan (sim/ladder, sim/upgrade): 'decor1' the first, and so on; the round `what` names, or 0.
const roundOf = (what: string | null | undefined) => {
  const m = /^decor(\d+)$/.exec(what ?? '');
  return m && +m[1] >= 1 && +m[1] <= D.rounds ? +m[1] : 0;
};
// The next round of farm f's great house, or null: it has none, or is decorated throughout
const nextRound = (f: Farmstead) => (f.rung === 'hall' && decorOf(f) < D.rounds ? `decor${decorOf(f) + 1}` : null);
declareMaking('decoration', {
  name: 'decoration of the great house',
  small: true,
  why: (st: State, hh: Household) => decorWhy(st, hh),
  begin: (st: State, hh: Household, f: Farmstead) => ({
    steps: [{ kind: 'halldecor', place: f.house, hours: D.hours }],
  }),
  look: {
    from: 3 * SEASON_DAYS,
    want: (st: State, hh: Household) => (decorWhy(st, hh) === null && spare(st, hh, 'show') >= D.grain ? {} : null),
  },
});
Object.assign(
  KINDS,
  stageKinds(
    {
      go: 'Going to decorate the great house',
      label: 'Decoration',
      spot: 'greathouse',
      hours: [D.hours],
      done: (st: State, j: Job) =>
        Projects.stepEnds(st, j, j.owner && j.owner.type === 'household' ? st.households[j.owner.id] : null, () => {
          if (j.farm.rung === 'hall') decorate(j.farm);
          st.farmDirty.add(j.farm.id);
        }),
    },
    [['halldecor', 'Carving and painting the great house', 'Decorate the great house', 'chop', ['house']]],
  ),
);
KINDS.halldecor.needs = [];
KINDS.halldecor.least = D.level;
KINDS.hallcellar.needs = []; // its stones are gathered in its own hours
KINDS.hallframe.needs = ['timber'];
jobs('sim/greathouse', KINDS, { hallcellar: 961, hallframe: 962, hallroof: 963, halldecor: 964 });
export { KINDS, STAGES, hallSteps, readyWhy, hallWhy, decorWhy, roundOf, nextRound };

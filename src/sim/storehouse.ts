// @sys sim/storehouse [material]: the storehouse on posts (*härbre*) as a building (VB-1898; design.md, Settlements and look, Farmstead, 27 Nov):
import type { Household, State, Farmstead } from '../types.ts';
import * as VB from '../vb.ts';
import { BUILD } from './rules.ts';
import { declareMaking } from './makings.ts';
import { dayLoss, GRAIN } from './goods.ts';
import { grainOf } from './stores.ts';
import * as M_sim_facilityrecords from './facilityrecords.ts';
import * as Fac from './facilityrecords.ts';
import { outbuildingWhy, stageKinds } from './outbuildings.ts';
import { jobs } from './tasks.ts';
//   the making `storehouse` (a project of the household at its house, its stages the job kinds storewalls and
//   storeroof, the walls waiting for their timber), its check storehouseWhy, the storehouses the run begins with and an older save's; the
//   grain it keeps (a farm with one loses BUILD.storehouse.loss as much grain to spoilage: storeLoss; the day's loss, grainLoss, one
//   reckoning for sim/hunger's spoilGrain and sim/projectmenu' weighing of a storehouse); the storehouse itself is a facility of its farm
//   (VB-1911: its row in sim/ladder OUTBUILDINGS, its record sim/facilityrecords')

// The farm's storehouse (VB-1898, VB-1911): the facility `storehouse` of its farm (sim/facilities, loaded after this module), where its
//   threshed grain and food keep (storeLoss). Every farm that stands at seeding has one (seedStorehouses), but a camp landed by hand
//   (noStorehouse); a farm made in play (a settler's, an heir's) has none until its household builds it.

// Why household hh may not begin a storehouse now, or null: a farm of its own with none, its cottage built, a village wood to fell its
// timber in, none under way; beside any other project (VB-1668), as the byre.
const storehouseWhy = (st: State, hh: Household) => outbuildingWhy(st, hh, 'storehouse');
declareMaking('storehouse', {
  why: (st: State, hh: Household) => storehouseWhy(st, hh),
  begin: (st: State, hh: Household, f: Farmstead) => Fac.stepsOn(st, 'storehouse', f),
  made: (st: State, hh: Household, f: Farmstead, plan) => Fac.foundOn(st, 'storehouse', f, plan),
});
const KINDS = stageKinds(
  { go: 'Going to build the storehouse', label: 'Storehouse', spot: 'storehouse', hours: BUILD.storehouse.hours },
  [
    ['storewalls', "Raising the storehouse's walls", 'Raise the storehouse', 'chop', []],
    ['storeroof', 'Roofing the storehouse', 'Roof the storehouse', 'mallet', ['storehouse']],
  ],
);
// ---- the grain it keeps ----
// The grain household hh's store would lose today with no storehouse: by grain's keeping (sim/goods), its tiers `yearNeed` (a year of
// the household's need) held each.
function grainLoss(st: State, hh: Household, yearNeed: number | undefined) {
  const g = grainOf(hh);
  return g > 0 ? dayLoss(st, GRAIN, g, yearNeed) : 0;
}
// What household hh's farm loses of its grain, as a share of a farm without a storehouse: BUILD.storehouse.loss with one.
function storeLoss(st: State, hh: Household) {
  const f = hh.farmstead === null ? null : st.farmsteads[hh.farmstead];
  return f && Fac.standing(st, f, 'storehouse') ? BUILD.storehouse.loss : 1;
}
// ---- the storehouses the run begins with ----
// At seeding (sim/scenarios makeState): every farm has its storehouse, as every farm kept its grain before VB-1898.
function seedStorehouses(st: State) {
  for (const f of st.farmsteads) Fac.seedOn(st, f, 'storehouse');
}
// A camp landed by hand (sim/scenarios landAlone): nothing stands on it, a storehouse neither.
const noStorehouse = (st: State, f: Farmstead) => Fac.raze(st, f, 'storehouse');
// A save from before VB-1898 (no farmstead.storehouse): its farm reads as having its storehouse, as the grain's keeping assumed then;
// but a farm landed by hand (f.camp defined, sim/camp) none, as none was drawn on it: only what it built stands (sim/facilities
// outbuildingsLoaded asks).
const storehouseHad = (f: Farmstead) => f.camp === undefined;
// On load (sim/saves, VB-1945; VB-1911): an older save's farmstead.barn, .byre and .storehouse as facilities of their farms; one with no
// record of its storehouse reads as having it unless landed by hand (VB-1898), of its barn as having none
const outbuildingsLoaded = (st: State) =>
  M_sim_facilityrecords.outbuildingsLoaded(st, (f, kind: string) => kind === 'storehouse' && storehouseHad(f));
VB.migration(80, outbuildingsLoaded);
jobs('sim/storehouse', KINDS, { storewalls: 920, storeroof: 930 });
export { KINDS, storehouseWhy, grainLoss, storeLoss, seedStorehouses, noStorehouse, storehouseHad };

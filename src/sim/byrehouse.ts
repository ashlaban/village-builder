// @sys sim/byrehouse [material]: the byre as a building (VB-1665): the making `byre` (a project of the household at its house, its stages the
import type { Household, State, Farmstead } from '../types.ts';
import { BUILD } from './rules.ts';
import { declareMaking } from './makings.ts';
import * as Fac from './facilityrecords.ts';
import { outbuildingWhy, stageKinds } from './outbuildings.ts';
import { jobs } from './tasks.ts';
//   job kinds byrewalls and byreroof, the walls waiting for their timber), its check byreWhy, the byres the run begins with and an older
//   save's; the byre itself is a facility of its farm (VB-1911: its row in sim/ladder OUTBUILDINGS, its record sim/facilityrecords'); the stall
//   winter it shelters is sim/byre's (a farm without one winters its animals in the open: HERD.openLean)

// The farm's byre (VB-1665, VB-1911): the facility `byre` of its farm (sim/facilities, loaded after this module), where its animals
// stand through the stall winter (HERD.byre places, sim/byre). Every farm that stands at seeding has one (seedByres), but a camp landed
// by hand (noByre); a farm made in play (a settler's, sim/settle; an heir's cottage, sim/cottage) has none until its household builds it.

// Why household hh may not begin a byre now, or null: a farm of its own with none, its cottage built, a village wood to fell its timber
// in, none under way; beside any other project (VB-1668; the byre is a large project, as the barn is).
const byreWhy = (st: State, hh: Household) => outbuildingWhy(st, hh, 'byre');
declareMaking('byre', {
  why: (st: State, hh: Household) => byreWhy(st, hh),
  begin: (st: State, hh: Household, f: Farmstead) => Fac.stepsOn(st, 'byre', f),
  made: (st: State, hh: Household, f: Farmstead, plan) => Fac.foundOn(st, 'byre', f, plan),
});
const KINDS = stageKinds({ go: 'Going to build the byre', label: 'Byre', spot: 'byre', hours: BUILD.byre.hours }, [
  ['byrewalls', "Raising the byre's walls", 'Raise the byre', 'chop', []],
  ['byreroof', 'Roofing the byre', 'Roof the byre', 'mallet', ['byre']],
]);
// ---- the byres the run begins with ----
// At seeding (sim/scenarios makeState): every farm has its byre, as the stall winter assumed before VB-1665.
function seedByres(st: State) {
  for (const f of st.farmsteads) Fac.seedOn(st, f, 'byre');
}
// A camp landed by hand (sim/scenarios landAlone): nothing stands on it, a byre neither.
const noByre = (st: State, f: Farmstead) => Fac.raze(st, f, 'byre');
jobs('sim/byrehouse', KINDS, { byrewalls: 900, byreroof: 910 });
export { KINDS, byreWhy, seedByres, noByre };

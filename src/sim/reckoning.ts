// @sys sim/reckoning [agency]: the year's reckoning (Kim, 5 Dec 2026; docs/plans/move-chain.md step 1): what the moving round paid and
//   read that is no move, held with each village's meeting on autumn day 10 (sim/meetings MEETING): at the meetings' first step,
//   island-wide, the year's wages (sim/service oweWages) and the rent day's avrads (sim/heirland layRents) are laid, and each household
//   pays what it can of the wages, shares and rents it owes (sim/paying payDues); then at
//   each village's own step, after its meeting has filled the alderman's office, the alderman's keep (sim/keep round), the land sold by
//   households in debt (sim/landsale sales) and the call
//   to fill the store (sim/help callFilling). Standing is read after the payments by the first village's meeting (sim/meetings
//   islandFirst).
import type { State } from '../types.ts';
import { oweWages } from './service.ts';
import { oweTeachers } from './fostering.ts';
import { layRents } from './heirland.ts';
import { layPlacedRents } from './placed.ts';
import { payDues } from './paying.ts';
import * as M_sim_keep from './keep.ts';
import { callFilling } from './help.ts';
import { oweTorpDays, layFarmRents } from './torp.ts';
import * as Landsale from './landsale.ts';
import * as M_sim_mill from './mill.ts';
import * as Parish from './parish.ts';

// The island's part, once a year before the first village meets.
function reckonIsland(st: State) {
  oweWages(st); // a year served is owed its wage (VB-637)
  oweTeachers(st); // a pupil's teacher is owed its year's pay (Kim, 25 Dec 2026)
  layRents(st); // the rent day: each let holding owes its avrad for the year (sim/soil AVRAD; Kim, 13 Dec 2026)
  layFarmRents(st); // a torp's or a village plot's yearly rent, where its culture holds one (sim/torp)
  layPlacedRents(st); // a placed animal's yearly rent, and its worth owed once its term is over (sim/placed)
  payDues(st); // and each household pays what it can of the wages, shares and rents it owes (Kim, 24 Dec 2026)
  oweTorpDays(st); // a torp's days of work to its home farm, for the year to come (sim/torp)
}
// Village v's part, at its meeting once the office is filled.
function reckonVillage(st: State, v: number) {
  M_sim_keep.round(st, v); // the alderman's keep, beside the store's quarter (VB-463)
  Landsale.sales(st, v); // fields offered for sale by households in debt (sim/landsale; Kim, 26 Dec 2026)
  callFilling(st, v); // the alderman calls the store's quarters (VB-673)
  M_sim_mill.meeting(st, v); // and then the meeting's question of a mill, and its founding once gathered (VB-093; Kim, 5 Dec 2026)
  Parish.meeting(st, st.villages[v]); // and whether to raise a church together (Kim, 27 Dec 2026)
}
export { reckonIsland, reckonVillage };

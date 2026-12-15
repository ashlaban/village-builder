// @sys sim/reckoning [agency]: the year's reckoning (Kim, 5 Dec 2026; docs/plans/move-chain.md step 1): what the moving round paid and
//   read that is no move, held with each village's meeting on autumn day 10 (sim/meetings MEETING): at the meetings' first step,
//   island-wide, the servants' wages (sim/service oweWages), the siblings' shares (sim/cottage payOwed), the rent day's avrads
//   (sim/heirland layRents), the heir's rent (sim/heirland payRent) and the tenancies' rents (sim/enforcement payRents); then at
//   each village's own step, after its meeting has filled the alderman's office, the alderman's keep (sim/keep round) and the call
//   to fill the store (sim/help callFilling). Standing is read after the payments by the first village's meeting (sim/meetings
//   islandFirst).
import type { State } from '../types.ts';
import { oweWages } from './service.ts';
import { payOwed } from './cottage.ts';
import { payRent, layRents } from './heirland.ts';
import * as M_sim_enforcement from './enforcement.ts';
import * as M_sim_gifts from './gifts.ts';
import * as M_sim_keep from './keep.ts';
import { callFilling } from './help.ts';
import { oweTorpDays, layFarmRents } from './torp.ts';
import * as M_sim_mill from './mill.ts';

// The island's part, once a year before the first village meets.
function reckonIsland(st: State) {
  oweWages(st); // a year served is owed its wage, and wages owed are paid (VB-637)
  payOwed(st, (from, to, n) => M_sim_gifts.setAside(st, from, to, n, 'share')); // a sibling's share still owed
  layRents(st); // the rent day: each let holding owes its avrad for the year (sim/soil AVRAD; Kim, 13 Dec 2026)
  layFarmRents(st); // a torp's or a village plot's yearly rent, where its culture holds one (sim/torp)
  payRent(st, (from, to, n) => M_sim_gifts.setAside(st, from, to, n, 'rent')); // an heir's fields' avrad (VB-034)
  M_sim_enforcement.payRents(st); // a tenancy's avrad, to its owner (VB-316)
  oweTorpDays(st); // a torp's days of work to its home farm, for the year to come (sim/torp)
}
// Village v's part, at its meeting once the office is filled.
function reckonVillage(st: State, v: number) {
  M_sim_keep.round(st, v); // the alderman's keep, beside the store's quarter (VB-463)
  callFilling(st, v); // the alderman calls the store's quarters (VB-673)
  M_sim_mill.meeting(st, v); // and then the meeting's question of a mill, and its founding once gathered (VB-093; Kim, 5 Dec 2026)
}
export { reckonIsland, reckonVillage };

// @sys sim/homeset [material]: a set of ironware in use at home: hinges and a latch that shut the draught out, a fire-steel, a pot hook, a
// firedog. The firewood goes further, and a dry warm house makes fewer of its people ill.
// Design: design.md, Goods, production and animals (Ironware). Kim, 28 Dec 2026: "firewood further and small health bonus". Here is the set
// and what it gives, read by sim/house (the fire) and sim/deaths (illness); who wants one and has it made is sim/ironware's.
import type { Household, State } from '../types.ts';
import { YEAR } from './rules.ts';
import * as VB from '../vb.ts';
import * as Stores from './stores.ts';
import { sparesFire } from './house.ts';

// @tunable HOMESET (Proposed, but what it gives: Kim, 28 Dec 2026): years, from new to worn out; wood, the share of the day's firewood it
//   saves; ill, the share of the illnesses and of the deaths they bring that it spares (good water at the door spares WATER.ill, a fifth)
const HOMESET = Object.freeze({ years: 10, wood: 0.1, ill: 0.05 });
const GOOD = 'ironware';
declare module '../types.ts' {
  interface Household {
    ironset?: { end: number };
  }
}
// @state household.ironset: the set of ironware in use at home, {end (the game hour it is worn out)}, absent while none is in use. It is one
//   lot of the store's good 'ironware', as the iron pot in use is one of the pots. Written only here.
// @notstock household.ironset: the set in use; the lots are the store's good 'ironware'
VB.counter('ironsetsWorn', 'Sets of ironware at home worn out (sim/homeset)');
// Whether household hh has a set in use now (read with no change)
const inUse = (st: State, hh: Household) =>
  hh.ironset !== undefined && hh.ironset.end > st.t && Stores.heldOf(hh, GOOD) >= 1 - 1e-9;
// The set of household hh settled: one worn out taken from the store, one whose lot is gone no longer in use
function settle(st: State, hh: Household) {
  if (!hh.ironset || inUse(st, hh)) return;
  if (Stores.heldOf(hh, GOOD) >= 1 - 1e-9) {
    Stores.take(st, hh, GOOD, 1, 'wornthrough');
    VB.count.ironsetsWorn++;
  }
  hh.ironset = undefined;
}
// A lot at home put to use, where none is
function putToUse(st: State, hh: Household) {
  if (!hh.ironset && Stores.heldOf(hh, GOOD) >= 1 - 1e-9) hh.ironset = { end: st.t + HOMESET.years * YEAR };
}
// The game hours the set in use still lasts; 0 with none
const left = (st: State, hh: Household) => (inUse(st, hh) ? hh.ironset!.end - st.t : 0);
// The share of the day's firewood its hearth burns (sim/house fireOf)
const fire = (st: State, hh: Household) => (inUse(st, hh) ? 1 - HOMESET.wood : 1);
sparesFire(fire);
// The share of the illnesses that are left to pawn p (sim/deaths)
const illness = (st: State, p: { household?: number | null }) =>
  p.household != null && inUse(st, st.households[p.household]) ? 1 - HOMESET.ill : 1;
export { HOMESET, inUse, settle, putToUse, left, fire, illness };

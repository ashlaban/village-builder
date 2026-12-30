// @sys sim/cutting [material]: the timber a planned cutting of firewood reserves (Kim, 30 Dec 2026: "if you cut 5 logs, then 5 should be
// reserved"), read from its task on the plan (sim/steps) and the store: below sim/wood, which cuts it, and sim/building, which leaves it.
import type { Household, State } from '../types.ts';
import { taskAt } from './steps.ts';
import * as Stores from './stores.ts';

// The timber the cutting planned at household hh's house has still to cut: its amount less what it has cut; Infinity for one without an
// amount (a head's own: all the timber that no building holds back), 0 with none planned.
function cutLeft(st: State, hh: Household) {
  const f = hh.farmstead === null ? null : st.farmsteads[hh.farmstead],
    t = f && taskAt(st, hh.id, 'firewood', f.house);
  return !t ? 0 : t.n === undefined ? Infinity : Math.max(0, t.n - (t.got ?? 0));
}
// The timber home that a cutting of an amount has reserved: no building draws on it (sim/building fillFromHome) and no sale takes it.
const cutHeld = (st: State, hh: Household) => {
  const home = Stores.heldOf(hh, 'timber'),
    left = home > 0 ? cutLeft(st, hh) : 0;
  return left === Infinity ? 0 : Math.min(home, left);
};
export { cutLeft, cutHeld };

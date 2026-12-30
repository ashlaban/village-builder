// @sys sim/cutting [material]: the timber a planned cutting of firewood reserves (Kim, 30 Dec 2026: "if you cut 5 logs, then 5 should be
// reserved"), read from its task on the plan (sim/steps) and the store: below sim/wood, which cuts it, and sim/building, which leaves it.
import type { Household, State } from '../types.ts';
import { taskAt, plansIn } from './steps.ts';
import * as Stores from './stores.ts';

const cuttingOf = (st: State, hh: Household) => {
  const f = hh.farmstead === null ? null : st.farmsteads[hh.farmstead];
  return f && taskAt(st, hh.id, 'firewood', f.house);
};
// The timber the cutting planned at household hh's house has reserved and not yet cut: its amount less what it has cut; 0 with no amount
// or none planned.
function cutOwed(st: State, hh: Household) {
  const t = cuttingOf(st, hh);
  return t && t.n !== undefined ? Math.max(0, t.n - (t.got ?? 0)) : 0;
}
// The timber that cutting may still cut: what it reserved; Infinity for one that takes whatever else is to spare too (a head's own, `all`,
// or one with no amount), 0 with none planned.
function cutLeft(st: State, hh: Household) {
  const t = cuttingOf(st, hh);
  return !t ? 0 : t.all || t.n === undefined ? Infinity : cutOwed(st, hh);
}
// The timber that the fellings planned by household hid's members have still to bring home.
function felling(st: State, hid: number) {
  let trees = 0;
  for (const pp of plansIn(st, hid))
    for (const t of pp.tasks)
      if (t.key === undefined && t.kind === 'wood') trees += Math.max(0, (t.n ?? 1) - (t.got ?? 0));
  return trees * st.ECON.woodPerTrip;
}
// The timber home that a cutting has reserved: no building draws on it (sim/building fillFromHome) and no sale takes it. What it waits for
// its fellings to bring (task.due) is not home yet: until then a building's own trips still fill the building.
const cutHeld = (st: State, hh: Household) => {
  const home = Stores.heldOf(hh, 'timber'),
    owed = home > 0 ? cutOwed(st, hh) : 0;
  if (!owed) return 0;
  const due = cuttingOf(st, hh)!.due ?? 0;
  return Math.min(home, Math.max(0, owed - (due ? Math.min(due, felling(st, hh.id)) : 0)));
};
export { cutOwed, cutLeft, cutHeld, felling };

// @sys sim/cowgoal [material]: how many cows a farm aims for (Kim, 27 Dec 2026: "farms aim for several cows"): by its hands and its grain, one
// step at a time, the meadow and the hay for the next beast before the beast. Reads only: sim/meadows, sim/exchange and sim/upgrade act on it.
import type { Household, State } from '../types.ts';
import { isHand } from './ages.ts';
import { byreRoom, herdOf } from './herds.ts';
import { HERD } from './rules.ts';
import { margin } from './spare.ts';
// @reads plan.chosen: the head's choice of a cow, kept by sim/plans (its verb `target`)

// The female cattle of household hh, calves too: what its cows are now and will be
const cowsOf = (st: State, hh: Household) =>
  herdOf(st, hh, 'cattle')?.head.reduce((n, h) => n + (h.sex === 'f' ? 1 : 0), 0) ?? 0;
// How many cows household hh aims for: its head's choice first (sim/plans plan.chosen.cow; VB-253: 0 none, 1 one whatever its hands), else
// one with HERD.want.hands working hands, and while it has food to the next harvest one for each of its hands. No number is set as the
// most: a farm of four hands comes to the about four cows of a farm of the time. It says when to get another, never to part with one.
function cowGoal(st: State, hh: Household) {
  const chosen = st.plans.households.get(hh.id)?.chosen?.cow ?? null;
  if (chosen !== null) return chosen;
  const most = byHands(st, hh);
  return most > 1 && margin(st, hh, 'lend') < 0 ? 1 : most;
}
// The cows its hands alone would keep
function byHands(st: State, hh: Household) {
  let hands = 0;
  for (const id of hh.members) if (isHand(st, st.pawns[id])) hands++;
  return hands < HERD.want.hands ? 0 : hands;
}
// Whether it means to have another: fewer than it aims for, and a place in its byre (every farm's holds HERD.byre)
function wantsMore(st: State, hh: Household) {
  const herd = herdOf(st, hh, 'cattle');
  return (!herd || byreRoom(herd) + 1 <= HERD.byre) && cowsOf(st, hh) < cowGoal(st, hh);
}
// Whether it has more than its hands would keep: it sells one gladly (sim/fodder canSpare). Its grain does not count here, so that the price of a
// cow, which may leave it short, does not make her one too many; nor does its head's choice, which says only when to get one.
const hasMore = (st: State, hh: Household) => cowsOf(st, hh) > byHands(st, hh);
// Whether it lays in hay for the next cow beside those it has; not where its head has set the hay itself (the verb `target`)
const laysInMore = (st: State, hh: Household) =>
  cowsOf(st, hh) > 0 && (st.plans.households.get(hh.id)?.chosen?.hay ?? null) === null && wantsMore(st, hh);
// The hay one more cow eats in a winter
const cowWinter = () => HERD.hay.cow * HERD.stallDays;
export { cowsOf, cowGoal, wantsMore, hasMore, laysInMore, cowWinter };

// @sys sim/flock [material]: a household's flock as a good dealt at the door (VB-2236): the ewes it keeps, those its hay will not carry, and their sale
import type { Farmstead, Household, State } from '../types.ts';
import * as Targets from './targets.ts';
import { hayBesideEwes, marginOf } from './byre.ts';
import { DRESS } from './dress.ts';
import { ewesOf } from './herds.ts';
import { fodderHeld } from './fodder.ts';
import { HERD, cal } from './rules.ts';
import { TEXTILE } from './textile.ts';
// Before the autumn count (sim/byre autumnCount) slaughters the ewes a farm's hay will not carry, they are for sale at the farm's door
// (sim/woodsale), and a household with hay to spare and too few sheep to dress its people buys them (Kim, 23 Dec 2026: trade sheep).
// Design: design.md, Goods, production and animals (Sheep are traded: Decided, Kim 23 Dec 2026; the numbers Proposed).

// The ewes whose fleeces dress household hh: a length lasts a grown person DRESS.years, a child's is a share of one
function dressEwes(st: State, hh: Household) {
  let lengths = 0;
  for (const id of hh.members) {
    const p = st.pawns[id];
    if (p.alive) lengths += p.role === 'child' ? DRESS.child : 1;
  }
  return Math.ceil(((lengths / DRESS.years) * TEXTILE.perLength) / TEXTILE.hanks - 1e-9);
}
// The ewes household hh's hay carries through the winter beside its other animals, those the autumn count is sure to send reckoned as gone
// (its ewe lambs are reckoned as wintered, though the count sends them before a ewe)
function carries(st: State, hh: Household) {
  const ewe = HERD.hay.ewe * HERD.stallDays;
  return Math.max(
    0,
    Math.floor((fodderHeld(st, hh) / HERD.margins[marginOf(st, hh)] - hayBesideEwes(st, hh)) / ewe + 1e-9),
  );
}
// From the end of summer, with the hay in, until the animals are stalled: when a flock is weighed against the hay
const weighed = (st: State) => {
  const { doy } = cal(st.t);
  return doy >= HERD.eweEnd && doy < HERD.stall[0];
};
// The ewes household hh means to winter: its flock, or as many as dress its people where it keeps fewer (with hands to herd them), as far
// as its hay carries them. Out of season it means to keep what it has.
function ewesKept(st: State, hh: Household, f: Farmstead | null) {
  const has = ewesOf(st, hh);
  if (!f || !weighed(st)) return has;
  const wants = Targets.hands(st, hh) >= HERD.want.hands ? dressEwes(st, hh) : 0;
  return Math.min(Math.max(has, wants), carries(st, hh));
}
Targets.made({
  good: 'sheep',
  unit: 'ewe',
  whole: true,
  need: ewesKept,
  most: () => 0, // a flock grows by its lambs, no work of the hands makes more of it
  held: ewesOf,
  wish: () => true, // it is dressed from wool bought
});
export { dressEwes, carries, weighed, ewesKept };

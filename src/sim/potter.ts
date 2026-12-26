// @sys sim/potter [material]: the pottery (VB-2217): a potter's workshop, a shed with a kick wheel and a small kiln at its farm; the firing there,
import type { JobKind } from './kinds.ts';
import type { Household, State, Job, Farmstead } from '../types.ts';
import type { Cal } from './rules.ts';
import { onTile } from '../world/grid.ts';
import * as Stores from './stores.ts';
import * as Pottery from './pottery.ts';
import * as Crockery from './crockery.ts';
import * as Targets from './targets.ts';
import { DIG, found } from './dig.ts';
import { declareWorkshop } from './workshops.ts';
import { POTS, POTTERY } from './pottery.ts';
import { landRate } from './crops.ts';
import { kind, jobs } from './tasks.ts';
// and the head's reckoning whether the orders made of it repay one
// Design: design.md, Goods, production and animals (The pottery; A craft needs a workshop: Decided, Kim 21 Dec; the numbers Proposed). Pit
// firing at home stays for everyone; a farm with a pottery fires there instead: more pieces a load of clay and an hour, and better
// ones (the wheel's POTTERY.lift), so the orders go to it (sim/asks: the best maker with room).

// ---- the head's reckoning ----
// The hours a firing of n pieces takes at the kiln
const hoursOf = (n: number) => POTTERY.base + POTTERY.per * n;
// The hours a piece takes, its clay's digging with it, at the pit and at a full kiln.
const pitHours = () => (POTS.hours + DIG.hours) / POTS.load,
  kilnHours = () => hoursOf(POTTERY.pieces) / POTTERY.pieces + DIG.hours / POTTERY.pack;
// What household hh's head means to make of a good beyond its need: the orders it last read (sim/asks plan.placed, in its target)
const ordered = (st: State, hh: Household, good: string) =>
  Math.max(0, Targets.target(st, hh, good) - Targets.need(st, hh, good));
// What a pottery would bring household hh a year, by the orders it has and its own year's pot and set: the hours saved a piece, and the
// better grade the buyers pay for. Nothing with no orders: a household does not build one for itself. It takes no hours beside the pit's.
function orders(st: State, hh: Household) {
  const plan = st.plans.households.get(hh.id),
    pots = ordered(st, hh, 'cookpot'),
    sets = ordered(st, hh, Crockery.GOOD);
  if (!plan || !(pots + sets > 0)) return { saves: 0, paid: 0, hours: 0 };
  const pieces = pots + 1 + (sets + 1) * POTS.load,
    // @reads plan.placed: what its orders pay, as its head read them (sim/asks, a later module)
    pay = plan.placed?.pay || {},
    better = Pottery.bestHand(st, hh, POTTERY.lift) - Pottery.bestHand(st, hh, 0);
  return {
    saves: pieces * (pitHours() - kilnHours()) * landRate(),
    paid: ((pay.cookpot || 0) + (pay[Crockery.GOOD] || 0)) * better,
    hours: 0,
  };
}
declareWorkshop({
  what: 'pottery',
  name: 'pottery',
  hours: POTTERY.hours,
  takes: { stone: POTTERY.stone, clay: POTTERY.clay },
  timber: POTTERY.timber,
  can: ['fire'],
  wear: POTTERY.wear,
  upkeep: POTTERY.upkeep,
  craft: 'pottery',
  rival: (st: State, o: Household) => found(st, o, 'clay'),
  brings: orders,
});
// ---- the firing ----
// The pieces household hh's next firing at its pottery holds, by what it wants: cooking pots, then crockery (POTS.load pieces a set),
// then store crocks, up to POTTERY.pieces and what its clay gives; `n` all of them.
function batch(st: State, hh: Household, most: number = POTTERY.pieces) {
  let left = Math.min(most, Math.max(0, Math.floor(Pottery.clayToFire(st, hh) + 1e-9)) * POTTERY.pack);
  const n = left,
    pots = Math.min(left, Pottery.cookpotsWanted(st, hh)),
    sets = Math.min(Math.floor((left -= pots) / POTS.load), Crockery.setsWanted(st, hh)),
    crocks = Math.min((left -= sets * POTS.load), Math.max(0, POTS.want - Stores.heldOf(hh, 'pot')));
  return { pots, sets, crocks, n: n - left + crocks };
}
// A firing done: its clay and a load of wood taken, its pieces made at the wheel; no more than its hours were for.
function kilnFired(st: State, hh: Household, j: Pick<Job, 'hours'>, by?: number) {
  if (!Pottery.canFire(st, hh)) return;
  Pottery.potInUse(st, hh); // settled first, as the pit's
  const most = j.hours === undefined ? POTTERY.pieces : Math.round((j.hours - POTTERY.base) / POTTERY.per),
    B = batch(st, hh, Math.min(POTTERY.pieces, most));
  if (B.n <= 0) return;
  Stores.take(st, hh, 'clay', Math.ceil(B.n / POTTERY.pack), 'fire');
  Stores.take(st, hh, 'wood', 1, 'fire');
  Pottery.potsMade(st, hh, B.pots, by ?? null, POTTERY.lift);
  Crockery.setsMade(st, hh, B.sets, by, POTTERY.lift);
  if (B.crocks > 0) Stores.put(st, hh, 'pot', B.crocks, 'fire');
}
const KINDS: Record<string, JobKind> = {
  kilnfire: kind({
    words: {
      verb: 'Throwing and firing pots',
      go: 'Going to the pottery',
      name: 'Fire the kiln',
      label: 'The pottery',
    },
    where: {
      at: ['farm'],
      needs: ['clay', 'firewood'],
      gives: ['pots', 'cookpot', Crockery.GOOD],
      anim: 'stoke',
      spot: onTile('kiln'),
    },
    work: {
      hours: hoursOf(POTTERY.pieces),
      hands: 1,
      type: 'upkeep',
      craft: 'pottery',
    },
    find: {
      // at a farm whose pottery stands, while the household wants ware (batch) and holds a load of clay and one of wood
      available: (st: State, hh: Household, f: Farmstead, c: Cal, post) => {
        if (!Pottery.workshop(st, f) || !Pottery.canFire(st, hh)) return;
        const { n } = batch(st, hh);
        if (n > 0) post(`kilnfire:h${hh.id}`, f.house, { farm: f, hours: hoursOf(n) });
      },
    },
    value: {
      urgency: Pottery.fireUrgency,
      orders: () => ['cookpot', Crockery.GOOD],
    },
    ends: {
      done: (st: State, j: Job, hh: Household, c: Cal, by?: number) => kilnFired(st, hh, j, by),
    },
  }),
};
jobs('sim/potter', KINDS, { kilnfire: [746, ['farmAfterPlans', 346]] });
// The orders for ware household hhId's head means to fill, as the page reads them (page/ui2cookpot): cooking pots and sets of crockery
function wareOrders(st: State, hhId: number) {
  const hh = st.households[hhId];
  return { pots: ordered(st, hh, 'cookpot'), sets: ordered(st, hh, Crockery.GOOD) };
}
const X_PAGE = ['wareOrders'] as const;
export { X_PAGE as PAGE, wareOrders, KINDS, batch, hoursOf, kilnFired };

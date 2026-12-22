// @sys sim/potter [material]: the pottery (VB-2217): a potter's workshop, a shed with a kick wheel and a small kiln at its farm; the firing there,
import type { JobKind } from './kinds.ts';
import type { Household, State, Job, Farmstead } from '../types.ts';
import type { Cal } from './rules.ts';
import * as VB from '../vb.ts';
import * as Norms from './norms.ts';
import { onTile } from '../world/grid.ts';
import * as Stores from './stores.ts';
import * as Records from './facilityrecords.ts';
import * as Projects from './projects.ts';
import * as Pottery from './pottery.ts';
import * as Crockery from './crockery.ts';
import * as Targets from './targets.ts';
import { DIG } from './dig.ts';
import { POTS, POTTERY } from './pottery.ts';
import { landRate } from './crops.ts';
import { declareMaking } from './makings.ts';
import { issue } from './commands.ts';
import { kind, jobs } from './tasks.ts';
// and the head's reckoning whether the orders made of it repay one
// Design: design.md, Goods, production and animals (The pottery; A craft needs a workshop: Decided, Kim 21 Dec; the numbers Proposed). Pit
// firing at home stays for everyone; a farm with a pottery fires there instead: more pieces a load of clay and an hour, and better
// ones (the wheel's POTTERY.lift), so the orders go to it (sim/asks: the best maker with room).

// A farm's own, as its smithy is: it goes with the farm to whoever holds it next, and one a farm.
Records.declareFacility('pottery', {
  name: 'pottery',
  farm: true,
  may: () => null,
  stages: [
    {
      hours: POTTERY.hours,
      loads: { stone: POTTERY.stone, clay: POTTERY.clay },
      timber: POTTERY.timber,
      name: 'building the pottery',
    },
  ],
  can: ['fire'],
  wear: POTTERY.wear,
  upkeep: POTTERY.upkeep,
});
const freeOf = (st: State, hh: Household, good: string) => Stores.heldOf(hh, good) - Stores.reserved(st, hh, good);
// Why household hh, holding farm f, may not begin a pottery now, or null.
function potteryWhy(st: State, hh: Household, f: Farmstead) {
  if (Pottery.workshop(st, f)) return `${f.name} has a pottery`;
  if (Projects.underWay(st, hh.id, 'pottery')) return 'the household has a pottery under way';
  if (freeOf(st, hh, 'stone') < POTTERY.stone || freeOf(st, hh, 'clay') < POTTERY.clay)
    return `a pottery takes ${POTTERY.stone} loads of stone and ${POTTERY.clay} of clay, free in the stores, and ${POTTERY.timber} of timber`;
  return null;
}
declareMaking('pottery', {
  small: true,
  why: potteryWhy,
  begin: (st: State, hh: Household, f: Farmstead) => Records.stepsOn(st, 'pottery', f),
  made: (st: State, hh: Household, f: Farmstead, plan) => Records.foundOn(st, 'pottery', f, plan),
});
// ---- the head's reckoning ----
// What a pottery costs, in rations: its hours and those of digging its clay and gathering its stone, at the food an hour of land work
// brings, and its timber at custom's worth.
const cost = () =>
  (POTTERY.hours + DIG.hours * (POTTERY.clay + POTTERY.stone)) * landRate() +
  POTTERY.timber * Norms.norm('worth', 'timber');
// The hours a firing of n pieces takes at the kiln
const hoursOf = (n: number) => POTTERY.base + POTTERY.per * n;
// The hours a piece takes, its clay's digging with it, at the pit and at a full kiln.
const pitHours = () => (POTS.hours + DIG.hours) / POTS.load,
  kilnHours = () => hoursOf(POTTERY.pieces) / POTTERY.pieces + DIG.hours / POTTERY.pack;
// What household hh's head means to make of a good beyond its need: the orders it last read (sim/asks plan.placed, in its target)
const ordered = (st: State, hh: Household, good: string) =>
  Math.max(0, Targets.target(st, hh, good) - Targets.need(st, hh, good));
// What a pottery would bring household hh a year, by the orders it has and its own year's pot and set:
// the hours saved a piece, and the better grade the buyers pay for. 0 with no orders: a household does not build one for itself.
function gain(st: State, hh: Household) {
  if (!st.plans.households.get(hh.id)) return 0;
  const pots = ordered(st, hh, 'cookpot'),
    sets = ordered(st, hh, Crockery.GOOD);
  if (!(pots + sets > 0)) return 0;
  const pieces = pots + 1 + (sets + 1) * POTS.load,
    // @reads plan.placed: what its orders pay, as its head read them (sim/asks, a later module)
    pay = st.plans.households.get(hh.id)!.placed?.pay || {},
    paid = (pay.cookpot || 0) + (pay[Crockery.GOOD] || 0),
    better = Pottery.bestHand(st, hh, POTTERY.lift) - Pottery.bestHand(st, hh, 0);
  return pieces * (pitHours() - kilnHours()) * landRate() + paid * better;
}
// Whether a pottery pays household hh: it is repaid within POTTERY.repay years.
const pays = (st: State, hh: Household) => gain(st, hh) * POTTERY.repay >= cost();
const farmOf = (st: State, hh: Household) => {
  const f = hh.dissolved || hh.farmstead === null ? null : st.farmsteads[hh.farmstead];
  return f && f.household === hh.id ? f : null;
};
// Whether household hh means to build one: it pays, and none stands or is under way.
const means = (st: State, hh: Household) => {
  const f = farmOf(st, hh);
  return !!f && !Pottery.workshop(st, f) && !Projects.underWay(st, hh.id, 'pottery') && pays(st, hh);
};
// Whether it gathers stone for one (sim/building wantsStone, as for a bloomery)
const wantsStone = (st: State, hh: Household) => freeOf(st, hh, 'stone') < POTTERY.stone && means(st, hh);
// The household's planning day: a head whom a pottery pays, with the means free, begins one.
VB.reviewStage({
  at: 42,
  owner: 'sim/potter',
  on: ['day'],
  note: 'a pottery begun where the orders for pots and crockery repay it',
  run: (st: State, d) => {
    if (d.plan.holder.type !== 'household') return;
    const hh = st.households[d.plan.holder.id],
      f = farmOf(st, hh);
    if (!f || hh.holder === null || !means(st, hh)) return;
    if (!Projects.mayBegin(st, hh, 'pottery') || potteryWhy(st, hh, f)) return;
    issue(st, { actor: hh.holder, verb: 'project', target: hh.id, args: { what: 'pottery' }, source: 'pawn' });
  },
});
// ---- the firing ----
// The pieces household hh's next firing at its pottery holds, by what it wants: cooking pots, then crockery (POTS.load pieces a set),
// then store crocks, up to POTTERY.pieces and what its clay gives; `n` all of them.
function batch(st: State, hh: Household, most: number = POTTERY.pieces) {
  let left = Math.min(most, Math.floor(Stores.freeOf(st, hh, 'clay') + 1e-9) * POTTERY.pack);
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
      anim: 'mallet',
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
    },
    ends: {
      done: (st: State, j: Job, hh: Household, c: Cal, by?: number) => kilnFired(st, hh, j, by),
    },
  }),
};
jobs('sim/potter', KINDS, { kilnfire: [746, ['farmAfterPlans', 346]] });
// The pottery as the page reads it (page/ui2cookpot): whether the played head's orders would repay one, the orders, and why it may not
// be begun now (null: it may).
function potteryView(st: State, hhId: number) {
  const hh = st.households[hhId],
    f = hh ? farmOf(st, hh) : null,
    plan = hh && st.plans.households.get(hh.id);
  if (!hh || !f || !plan) return null;
  return {
    pays: means(st, hh),
    pots: ordered(st, hh, 'cookpot'),
    sets: ordered(st, hh, Crockery.GOOD),
    cost: cost(),
    gain: gain(st, hh),
    why: potteryWhy(st, hh, f),
  };
}
const X_PAGE = ['potteryView'] as const;
export { X_PAGE as PAGE, potteryView, KINDS, cost, gain, pays, means, wantsStone, batch, hoursOf, kilnFired };

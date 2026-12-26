// @sys sim/copper [material]: copper and the copper kettle (VB-738, VB-739): copper ore smelted at the furnace for copper into a bar, and
// the kettle a smith beats from a bar, which brews two barrels where a brewing without one gives one.
// Design: design.md, Goods, production and animals (Smelting: one furnace with kinds, Kim 21 Dec 2026; The kettle; What copper goods are
// worth to a household: by what they save, one bar each, over their life). Kim, 22 Dec 2026: the smith beats the kettle at the smithy,
// of its own copper, to order (Kim, 24 Dec 2026: the client orders the finished product; sim/asks); it wears
// through after about 30 years and is handed down until then.
import type { JobKind } from './kinds.ts';
import type { Household, State, Job, Farmstead } from '../types.ts';
import type { Cal } from './rules.ts';
import { YEAR, BREW } from './rules.ts';
import * as VB from '../vb.ts';
import { onTile } from '../world/grid.ts';
import * as M_sim_methods from './methods.ts';
import * as Rules from './registry.ts';
import * as Goods from './goods.ts';
import * as Stores from './stores.ts';
import * as Targets from './targets.ts';
import * as Finery from './finery.ts';
import * as Records from './facilityrecords.ts';
import * as Norms from './norms.ts';
import * as Charcoal from './charcoal.ts';
import * as Iron from './ironwork.ts';
import * as Workmanship from './workmanship.ts';
import { kind, jobs } from './tasks.ts';
import { landRate } from './crops.ts';
import { DIG, found } from './dig.ts';
import { declareWorkshop, smelting } from './workshops.ts';
import { isHand } from './ages.ts';

// @tunable COPPER: the furnace for copper (VB-738; Proposed, the plan of VB-702): a furnace of stone lined with clay at the house, raised in
//   one stage of `hours` taking `stone` and `clay` loads; wear and upkeep as the bloomery's. A smelting takes `charcoal` sacks (VB-2246) and
//   the ore of a bar (one over copper ore's richness, sim/goods ORE: 4 loads), `smelt` hours by up to `hands` hands, any day of the
//   year (as iron's; Kim, 22 Dec 2026), at a side craft's urgency; a bar of copper (about 10 kg) out.
const COPPER = {
  hours: 40,
  stone: 3,
  clay: 2,
  wear: 0.1,
  upkeep: 10,
  charcoal: 4,
  smelt: 12,
  hands: 2,
  urgency: 0.5,
};
// @tunable KETTLE (VB-739; `copper`, `hours` and `standing` Kim's, 22 Dec 2026: the kettle precious, dearer to make and a sign of a
//   well-off house): copper, the bars a kettle takes; hours, the smith's work beating one at the smithy (twice the one bar's 8); life, game
//   hours from new to worn through, of a sound one (Kim, 22 Dec: about 30 years; one game year a real year), times its grade's (sim/workmanship
//   WORKMANSHIP.life); barrels and brewHours, a brewing with a kettle (design 08, The kettle: two barrels for 6 hours where one without gives
//   a barrel for BREW.hours); standing, the holder's and the spouse's standing from a kettle in use (sim/finery; as clay on the table,
//   sim/crockery CROCKERY.standing).
const KETTLE = {
  copper: 3,
  hours: 16,
  life: 30 * YEAR,
  barrels: 2,
  brewHours: 6,
  standing: 0.05,
};
const BAR = 'metal/copper';
const GOOD = 'kettle';
// The household fields this module owns (the shared record is src/types.ts's Household; TypeScript merges them).
declare module '../types.ts' {
  interface Household {
    kettle?: { grade: number; end: number };
    brews?: [number, number, number];
  }
}
// @state household.brews: [game year, barrels brewed in it so far, barrels of the year before]: what the head reckons a kettle saves by;
//   written only here
// @notstock household.brews: barrels brewed, a tally the head reckons by, no quantity of a good
// @state household.kettle: the kettle in use, {grade (0 to 4, its smith's), end (the game hour it wears through)}, absent while none is in
//   use. The kettles are the store's good 'kettle' by grade (sim/stores, household.kettles), the one in use among them: worn through, it is
//   taken from the store and the best held put to use (a kettle handed on with a dying household's estate starts its life anew where it is
//   put to use; Proposed). Written only here.
// @notstock household.kettle: the kettle in use; the kettles are the store's good 'kettle'
Goods.declareGood({
  id: GOOD,
  kind: GOOD,
  whole: true,
  class: 'wares',
  unit: 'kettle',
  quantum: 1,
  lump: 'kettle',
  rations: 0,
  weight: 2,
  perish: null,
  keeping: true,
}); // a copper kettle (VB-739), kept by grade: it wears only in use, so a spare one keeps
// Copper, a bar of the furnace (VB-738): a good of the fair, its own id as iron's bloom is (sim/goods: metal by its kind)
Goods.declareGood({
  id: BAR,
  kind: 'metal',
  class: 'wares',
  unit: 'bar',
  quantum: 1,
  lump: 'bar',
  rations: 0,
  weight: 5,
  perish: null,
  keeping: true,
  material: 'metal',
});
VB.counter('kettlesWorn', 'Copper kettles worn through, read in closed form when next asked for (sim/copper; VB-739)');
const kettlesOf = (hh: Household) => Stores.heldOf(hh, GOOD);
const copperOf = (hh: Household) => Stores.heldOf(hh, BAR);
// The bars household hh may beat into a kettle: what it holds less what it holds back, and what it holds for buyers (sim/targets heldFor)
const freeCopper = (st: State, hh: Household) =>
  copperOf(hh) - Stores.reserved(st, hh, BAR) - Targets.heldFor(st, hh, BAR);
// What a kettle of a grade is worth against a sound one: its life's share (it is worth what it saves over its life)
const gradeWorth = (g: number) => Workmanship.WORKMANSHIP.life[g];
const lifeOf = (grade: number) => KETTLE.life * Workmanship.WORKMANSHIP.life[grade];
// The best kettle held put to use from game hour `from`, or none held: none in use.
function putToUse(st: State, hh: Household, from: number) {
  const grade = Stores.bestGrade(hh, GOOD);
  if (grade < 0) hh.kettle = undefined;
  else hh.kettle = { grade, end: from + lifeOf(grade) };
}
// Whether household hh brews with a kettle now, settled: a kettle past its hour is taken from the store as worn through, and the best
// held put to use; one given away meanwhile (none of its grade held) is no longer in use.
function inUse(st: State, hh: Household) {
  let from = st.t;
  if (hh.kettle && !Stores.holdsGrade(hh, GOOD, hh.kettle.grade)) hh.kettle = undefined;
  while (hh.kettle && hh.kettle.end <= st.t) {
    from = hh.kettle.end;
    Stores.take(st, hh, GOOD, 1, { kind: 'wornthrough', grade: hh.kettle.grade });
    VB.count.kettlesWorn++;
    putToUse(st, hh, from);
  }
  if (!hh.kettle && kettlesOf(hh) >= 1) putToUse(st, hh, from);
  return hh.kettle !== undefined;
}
// The kettles household hh holds that are not worn through (read with no change: the heads' reviews and the page)
const kettlesHeld = (st: State, hh: Household) =>
  Math.max(0, kettlesOf(hh) - (hh.kettle && hh.kettle.end <= st.t ? 1 : 0));
const hasKettle = (st: State, hh: Household) => kettlesHeld(st, hh) >= 1;
// ---- brewing with a kettle (sim/chores' brew asks here) ----
// The brewing household hh does now: with a kettle in use and the grain of KETTLE.barrels barrels above its floor (`spare`), KETTLE.barrels
// in KETTLE.brewHours; else a barrel in BREW.hours.
const brewing = (st: State, hh: Household, spare: number) =>
  inUse(st, hh) && spare >= KETTLE.barrels * BREW.grain
    ? { barrels: KETTLE.barrels, hours: KETTLE.brewHours }
    : { barrels: 1, hours: BREW.hours };
// Barrels brewed by household hh: on its tally.
function brewed(st: State, hh: Household, n: number) {
  const y = Math.floor(st.t / YEAR),
    T = hh.brews;
  if (!T) hh.brews = [y, n, 0];
  else if (T[0] === y) T[1] += n;
  else hh.brews = [y, n, T[0] === y - 1 ? T[1] : 0];
}
// The barrels its head expects of a year: last year's, or this year's so far where that is more; none of a tally older than that
function brewYear(st: State, hh: Household) {
  const T = hh.brews,
    ago = T ? Math.floor(st.t / YEAR) - T[0] : 2;
  return !T || ago > 1 ? 0 : ago === 1 ? T[1] : Math.max(T[1], T[2]);
}
// What a kettle is worth to household hh, in rations, by its head's reckoning (design 08: by what it saves, over its life): the barrels
// it brews a year (brewYear) each brewed in KETTLE.brewHours / KETTLE.barrels hours instead
// of BREW.hours, at the food an hour of land work brings (sim/crops landRate), over the kettle's life; and its standing (sim/finery prideOf). A
// household with no year of brewing to reckon by goes by custom: the kettle's customary worth.
function kettleWorth(st: State, hh: Household) {
  const B = brewYear(st, hh);
  if (!(B > 0)) return Norms.norm('worth', GOOD);
  return (
    B * (BREW.hours - KETTLE.brewHours / KETTLE.barrels) * landRate() * (KETTLE.life / YEAR) + Finery.prideOf(st, hh)
  );
}
// Whether a kettle pays household hh: worth more to it than custom's worth of one, the opening ask at a door and at the fair.
const kettlePays = (st: State, hh: Household) => kettleWorth(st, hh) > Norms.norm('worth', GOOD);
// The standing a holder and the spouse have of a kettle in use (sim/society standingParts), read with no change
const standing = (st: State, hh: Household) =>
  hh.kettle && hh.kettle.end > st.t && Stores.holdsGrade(hh, GOOD, hh.kettle.grade) ? KETTLE.standing : 0;
Finery.fine({ id: GOOD, label: 'A copper kettle', of: standing });
// ---- who beats a kettle ----
// The farm whose smithy household hh's own smith works at: its own farm's, or null.
const ownForge = (st: State, hh: Household) => {
  const f = Iron.forgeOf(st, hh);
  return f && f.household === hh.id ? f : null;
};
// Whether household hh beats kettles: a smithy of its own. Any other orders the finished kettle of a smith (sim/asks; VB-2244).
const beats = (st: State, hh: Household) => ownForge(st, hh) !== null;
// The bars household hh means to hold: a kettle's for each it means to have beaten (its target beyond those it holds), where it can.
const copperNeed = (st: State, hh: Household) =>
  beats(st, hh) ? Math.max(0, Targets.target(st, hh, GOOD) - kettlesHeld(st, hh)) * KETTLE.copper : 0;
Targets.made({
  good: GOOD,
  unit: 'kettle',
  whole: true,
  need: (st: State, hh: Household) => (kettlePays(st, hh) ? 1 : 0),
  most: (st: State, hh: Household, f: Farmstead | null, spare: number) =>
    f && beats(st, hh) ? Math.floor(spare / KETTLE.hours) : 0,
  held: kettlesHeld,
  skilled: (st: State, hh: Household) => {
    const smith = ownForge(st, hh)
      ? Workmanship.maker(
          st,
          hh.members.filter((id) => isHand(st, st.pawns[id])),
          'smithing',
        )
      : null;
    return smith === null ? 0 : Workmanship.meanAt(Workmanship.skillFor(st, smith, 'smithing'), gradeWorth);
  },
  gradeWorth,
  near: Iron.forgeOf,
  quote: () => Iron.quote(KETTLE.hours, BAR, KETTLE.copper),
  lacks: (st: State, hh: Household) =>
    Targets.short([{ good: BAR, need: KETTLE.copper, have: freeCopper(st, hh) }, Iron.fuelFor(hh, KETTLE.hours)]),
  anyDay: true,
  wish: () => true, // the brewing is done without, in more hours
});
// Copper as a made good: its need the kettles' to beat; beyond it what the spare hours smelt where its digging ground has copper ore (as
// last searched, sim/dig: unlike bog ore, a ground not searched is not taken to have it, the veins being few).
Targets.made({
  good: BAR,
  unit: 'bar',
  whole: true,
  need: copperNeed,
  most: (st: State, hh: Household, f: Farmstead | null, spare: number) =>
    f && found(st, hh, 'ore/copper') ? Math.floor(spare / COPPER.smelt) : 0,
  held: (st: State, hh: Household) => copperOf(hh),
  wish: () => true, // for a kettle
});
// The need terms (the rule sim/foodneed declares): what a household lacks of its kettle is worth what its head reckons the kettle saves
// it; copper it lacks at custom's worth; beyond the targets keeping goods.
Rules.contribute({
  rule: 'need',
  source: 'sim/copper',
  key: GOOD,
  label: 'A copper kettle, for brewing',
  tunables: ['KETTLE.life', 'KETTLE.barrels', 'KETTLE.brewHours', 'FINERY.pride'],
  value: Targets.lackWorth(GOOD, kettlesOf, kettleWorth),
});
Rules.contribute({
  rule: 'need',
  source: 'sim/copper',
  key: BAR,
  label: 'Copper, for a kettle',
  tunables: ['KETTLE.copper'],
  value: Targets.lackWorth(BAR, copperOf),
});
// ---- the kettles a smithy would make (sim/ironwork smithyBrings) ----
Iron.smithOrders((st: State, o: Household) => {
  const hours = kettlesHeld(st, o) < Targets.target(st, o, GOOD) ? KETTLE.hours : 0;
  return { hours, pay: hours * Iron.smithRate() };
});
// ---- the furnace for copper (VB-738): a farm's facility, as the bloomery is ----
const oreLoads = () => {
  const r = Goods.kindRow('ore', 'copper')?.richness;
  if (typeof r !== 'number' || !(r > 0)) throw new Error('sim/copper: no richness for ore/copper');
  return Math.round(1 / r);
};
// What it brings: the bars its household lacks, at custom's worth, and those neighbours ask that no maker has taken on, once each (a
// kettle's copper lasts a generation).
declareWorkshop({
  what: 'furnace/copper',
  name: 'copper furnace',
  hours: COPPER.hours,
  takes: { stone: COPPER.stone, clay: COPPER.clay },
  can: ['smelt'],
  wear: COPPER.wear,
  upkeep: COPPER.upkeep,
  ready: (st: State, hh: Household) => Stores.heldOf(hh, 'ore/copper') >= oreLoads(),
  brings: (st: State, hh: Household) =>
    smelting(st, hh, {
      good: BAR,
      yearly: 0,
      charcoal: COPPER.charcoal,
      hours: COPPER.smelt + oreLoads() * DIG.hours,
      lasts: true,
    }),
});
const smeltsHere = (st: State, hh: Household) =>
  hh.farmstead !== null && Records.standing(st, st.farmsteads[hh.farmstead], 'furnace/copper') !== null;
const copperWanted = (st: State, hh: Household) => copperOf(hh) < Targets.target(st, hh, BAR) - 1e-9;
const canSmelt = (st: State, hh: Household) =>
  Stores.heldOf(hh, 'ore/copper') >= oreLoads() && Charcoal.held(hh) >= COPPER.charcoal - 1e-9;
// (the charcoal is burnt while the ore is dug: wanted with the copper, wherever a furnace stands)
Charcoal.burntBy(
  (st: State, hh: Household) => (smeltsHere(st, hh) && copperWanted(st, hh) ? COPPER.charcoal : 0),
  (st: State, hh: Household) =>
    Stores.heldOf(hh, 'ore/copper') >= oreLoads() &&
    Charcoal.held(hh) < COPPER.charcoal - 1e-9 &&
    smeltsHere(st, hh) &&
    copperWanted(st, hh),
);
// A smelting finished: the ore and the charcoal taken and a bar put in the store; none if either was used meanwhile.
function smelted(st: State, hh: Household) {
  if (!canSmelt(st, hh)) return 0;
  Stores.take(st, hh, 'ore/copper', oreLoads(), 'smeltcopper');
  Stores.take(st, hh, 'charcoal', COPPER.charcoal, 'smeltcopper');
  return Stores.put(st, hh, BAR, 1, 'smeltcopper');
}
// ---- the kettle beaten ----
// Whether the smith's household o has a kettle to beat, for itself or to order (its target; sim/asks), of its own copper:
// fewer than its target, and a kettle's bars free.
const wantsBeaten = (st: State, o: Household) =>
  kettlesHeld(st, o) < Targets.target(st, o, GOOD) && freeCopper(st, o) >= KETTLE.copper && Iron.fired(o, KETTLE.hours);
// A kettle beaten by pawn `by` of the smith's household hh: its bars taken, the kettle in its store at the grade the smith's skill draws
// (sound with no smith named) and put to use where none is.
function beaten(st: State, hh: Household, by?: number) {
  if (freeCopper(st, hh) < KETTLE.copper || !Iron.fired(hh, KETTLE.hours)) return 0;
  Iron.fire(st, hh, KETTLE.hours, 'beatkettle');
  Stores.take(st, hh, BAR, KETTLE.copper, 'beatkettle');
  const grade = by === undefined ? Workmanship.SOUND : Workmanship.draw(st, by, 'smithing');
  Stores.put(st, hh, GOOD, 1, { kind: 'beatkettle', grade });
  inUse(st, hh);
  return 1;
}
const KINDS: Record<string, JobKind> = {
  smeltcopper: kind({
    words: {
      verb: 'Smelting copper ore',
      go: 'Going to the copper furnace',
      name: 'Smelt copper ore',
      label: 'Smelting',
    },
    where: {
      at: ['farm'],
      needs: ['copper ore', 'charcoal', 'copper furnace'],
      gives: ['copper'],
      anim: 'stoke',
      spot: onTile('smelter'),
    },
    work: {
      hours: COPPER.smelt,
      hands: COPPER.hands,
      type: 'upkeep',
      craft: 'smelting',
    },
    find: {
      // any day of the year, while its farm's copper furnace stands and the household wants copper and holds the ore and the
      // charcoal
      available: (st: State, hh: Household, f: Farmstead, c: Cal, post) => {
        if (copperWanted(st, hh) && canSmelt(st, hh) && Records.standing(st, f, 'furnace/copper'))
          post(`smeltcopper:h${hh.id}`, f.house, { farm: f });
      },
    },
    value: {
      urgency: () => COPPER.urgency,
      orders: () => ['metal/copper'],
    },
    ends: {
      done: (st: State, j: Job, hh: Household) => {
        smelted(st, hh);
      },
    },
  }),
  // the kettle beaten by the household's smith at its smithy, for itself and for the households that ordered one of it (Kim, 24 Dec
  // 2026: the client orders the finished product)
  kettle: kind({
    words: {
      verb: 'Beating a kettle',
      go: 'Going to the smithy to beat a kettle',
      name: 'Beat a kettle',
      label: 'Kettle',
    },
    where: {
      at: ['house'],
      needs: ['copper'],
      gives: ['kettle'],
      anim: 'mallet',
      spot: onTile('house'),
    },
    work: {
      hours: KETTLE.hours,
      hands: 1,
      type: 'crafts',
      craft: 'smithing',
    },
    find: {
      available: (st: State, hh: Household, f: Farmstead, c: Cal, post) => {
        if (beats(st, hh) && wantsBeaten(st, hh)) post(`kettle:h${hh.id}`, f.house, { farm: f });
      },
    },
    value: {
      urgency: () => COPPER.urgency,
      orders: () => [GOOD],
    },
    ends: {
      done: (st: State, j: Job, hh: Household, c: Cal, by: number) => {
        beaten(st, hh, by);
      },
    },
  }),
};
M_sim_methods.labour(KINDS.kettle, { inside: true });
jobs('sim/copper', KINDS, {
  smeltcopper: [782, ['farmAfterPlans', 392]],
  kettle: [784, ['farmAfterPlans', 394]],
});
// What the page shows of a household's kettle: whether one is in use, the hour it wears through, the spares, and what the head reckons
// one is worth. Plain data.
function kettleView(st: State, hhId: number) {
  const hh = st.households[hhId];
  return {
    has: hasKettle(st, hh),
    until: hh.kettle ? hh.kettle.end : null,
    grade: hh.kettle ? hh.kettle.grade : null,
    held: kettlesHeld(st, hh),
    worth: kettleWorth(st, hh),
  };
}
const X_PAGE = ['kettleView'] as const;
export {
  X_PAGE as PAGE,
  COPPER,
  KETTLE,
  inUse,
  hasKettle,
  kettlesHeld,
  brewing,
  brewed,
  kettleWorth,
  kettlePays,
  standing,
  ownForge,
  beaten,
  smelted,
  kettleView,
};

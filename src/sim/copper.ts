// @sys sim/copper [material]: copper and the copper kettle (VB-738, VB-739): copper ore smelted at the furnace for copper into a bar, and
// the kettle a smith beats from a bar, which brews two barrels where a brewing without one gives one.
// Design: design.md, Goods, production and animals (Smelting: one furnace with kinds, Kim 21 Dec 2026; The kettle; What copper goods are
// worth to a household: by what they save, one bar each, over their life). Kim, 22 Dec 2026: the smith beats the kettle at the smithy, to
// order, as mending works; it wears through after about 30 years and is handed down until then; a household with no copper of its own
// gets one at the door or through its ask (sim/woodsale, sim/asks).
import type { JobKind } from './kinds.ts';
import type { Household, State, Job, Farmstead } from '../types.ts';
import type { Cal } from './rules.ts';
import { YEAR, BREW } from './rules.ts';
import * as VB from '../vb.ts';
import { onTile } from '../world/grid.ts';
import * as M_sim_methods from './methods.ts';
import * as Rules from './registry.ts';
import { issue } from './commands.ts';
import * as Projects from './projects.ts';
import { declareMaking } from './makings.ts';
import * as Goods from './goods.ts';
import * as Stores from './stores.ts';
import * as Yields from './yields.ts';
import * as Targets from './targets.ts';
import * as Records from './facilityrecords.ts';
import * as Norms from './norms.ts';
import * as Iron from './ironwork.ts';
import * as Workmanship from './workmanship.ts';
import { kind, jobs } from './tasks.ts';
import { landRate } from './crops.ts';
import { found, distantClay } from './dig.ts';
import { hexSteps } from './hex.ts';
import { isHand } from './ages.ts';

// @tunable COPPER: the furnace for copper (VB-738; Proposed, the plan of VB-702): a furnace of stone lined with clay at the house, raised in
//   one stage of `hours` taking `stone` and `clay` loads; wear and upkeep as the bloomery's. A smelting takes `wood` units of firewood and
//   the ore of a bar (one over copper ore's richness, sim/goods ORE: 4 loads), `smelt` hours by up to `hands` hands, in autumn and winter
//   (`seasons`, after the harvest, as iron's), at a side craft's urgency; a bar of copper (about 10 kg) out.
const COPPER = {
  hours: 40,
  stone: 3,
  clay: 2,
  wear: 0.1,
  upkeep: 10,
  wood: 8,
  smelt: 12,
  hands: 2,
  seasons: [2, 3],
  urgency: 0.5,
};
// @tunable KETTLE (VB-739; `copper`, `hours` and `standing` Kim's, 22 Dec 2026: the kettle precious, dearer to make and a sign of a
//   well-off house): copper, the bars a kettle takes; hours, the smith's work beating one at the smithy (twice the one bar's 8); life, game
//   hours from new to worn through, of a sound one (Kim, 22 Dec: about 30 years; one game year a real year), times its grade's (sim/workmanship
//   WORKMANSHIP.life); barrels and brewHours, a brewing with a kettle (design 08, The kettle: two barrels for 6 hours where one without gives
//   a barrel for BREW.hours); orders, the households within a smithy's reach (sim/ironwork SMITHY.reach) that want a kettle and have none,
//   that move a head with the means to raise a smithy (Proposed, 22 Dec 2026: no island had a smith near its copper); standing, the holder's
//   and the spouse's standing from a kettle in use (sim/society standingParts; as clay on the table, sim/crockery CROCKERY.standing);
//   pride, the rations the head of the best-off house in its village reckons that standing worth (Kim, 22 Dec 2026: standing has a price;
//   the number Proposed), less for a house as fewer of its neighbours hold less grain.
const KETTLE = {
  copper: 3,
  hours: 16,
  life: 30 * YEAR,
  barrels: 2,
  brewHours: 6,
  orders: 3,
  standing: 0.05,
  pride: 120,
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
const freeOf = (st: State, hh: Household, good: string) => Stores.heldOf(hh, good) - Stores.reserved(st, hh, good);
// What a kettle of a grade is worth against a sound one: its life's share (it is worth what it saves over its life)
const gradeWorth = (g: number) => Workmanship.WORKMANSHIP.life[g];
const lifeOf = (grade: number) => KETTLE.life * Workmanship.WORKMANSHIP.life[grade];
// The best kettle held put to use from game hour `from`, or none held: none in use.
function putToUse(st: State, hh: Household, from: number) {
  const grade = Stores.bestGrade(hh, GOOD);
  if (grade < 0) delete hh.kettle;
  else hh.kettle = { grade, end: from + lifeOf(grade) };
}
// Whether household hh brews with a kettle now, settled: a kettle past its hour is taken from the store as worn through, and the best
// held put to use; one given away meanwhile (none of its grade held) is no longer in use.
function inUse(st: State, hh: Household) {
  let from = st.t;
  if (hh.kettle && !Stores.holdsGrade(hh, GOOD, hh.kettle.grade)) delete hh.kettle;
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
// What the standing of a kettle in use is worth to household hh's head, in rations (Kim, 22 Dec 2026: standing has a price): KETTLE.pride
// times the share of the other households of its village that hold less grain than it, so a well-off house reckons it near the whole and
// a poor one near none (a sign of wealth is worth what it shows against the neighbours).
function prideOf(st: State, hh: Household) {
  const f = hh.farmstead === null ? null : st.farmsteads[hh.farmstead],
    v = f ? st.villages[f.village] : null;
  if (!v) return 0;
  const mine = Stores.grainOf(hh);
  let n = 0,
    less = 0;
  for (const fid of v.farmsteads) {
    const g = st.farmsteads[fid],
      o = g && g.household !== null ? st.households[g.household] : null;
    if (!o || o === hh || o.dissolved) continue;
    n++;
    if (Stores.grainOf(o) < mine) less++;
  }
  return n > 0 ? (KETTLE.pride * less) / n : 0;
}
// What a kettle is worth to household hh, in rations, by its head's reckoning (design 08: by what it saves, over its life): the barrels
// it brews a year (last year's, or this year's so far where that is more) each brewed in KETTLE.brewHours / KETTLE.barrels hours instead
// of BREW.hours, at the food an hour of land work brings (sim/crops landRate), over the kettle's life; and its standing (prideOf). A
// household with no year of brewing to reckon by goes by custom: the kettle's customary worth.
function kettleWorth(st: State, hh: Household) {
  const B = hh.brews ? Math.max(hh.brews[1], hh.brews[2]) : 0;
  if (!(B > 0)) return Norms.norm('worth', GOOD);
  return B * (BREW.hours - KETTLE.brewHours / KETTLE.barrels) * landRate() * (KETTLE.life / YEAR) + prideOf(st, hh);
}
// Whether a kettle pays household hh: worth more to it than custom's worth of one, the opening ask at a door and at the fair.
const kettlePays = (st: State, hh: Household) => kettleWorth(st, hh) > Norms.norm('worth', GOOD);
// The standing a holder and the spouse have of a kettle in use (sim/society standingParts), read with no change
const standing = (st: State, hh: Household) =>
  hh.kettle && hh.kettle.end > st.t && Stores.holdsGrade(hh, GOOD, hh.kettle.grade) ? KETTLE.standing : 0;
// ---- who beats a kettle ----
// The farm whose smithy household hh's own smith works at: its own farm's, or null.
const ownForge = (st: State, hh: Household) => {
  const f = Iron.forgeOf(st, hh);
  return f && f.household === hh.id ? f : null;
};
// Whether household hh can have a kettle beaten where it lives: a smithy of its own; or one within reach (sim/ironwork forgeOf) and
// copper of its own, held or in its digging ground (sim/dig, as last searched), which its smith beats to order.
const beats = (st: State, hh: Household) =>
  ownForge(st, hh) !== null ||
  (Iron.forgeOf(st, hh) !== null && (copperOf(hh) >= KETTLE.copper || found(st, hh, 'ore/copper')));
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
  tunables: ['KETTLE.life', 'KETTLE.barrels', 'KETTLE.brewHours', 'KETTLE.pride'],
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
// ---- a smithy raised for the kettles asked (Proposed, 22 Dec 2026) ----
// The households within SMITHY.reach steps of farm f's house (its own among them) that lack a thing a smith makes (`lacks`: a kettle, or
// sim/ironpot's pot): no smith serves them, for a smithy in reach would. Walks the island's households, only for a head that has the
// smithy's means and no forge in reach.
const lacksKettle = (st: State, o: Household) => kettlesHeld(st, o) < Targets.target(st, o, GOOD);
function unserved(st: State, f: Farmstead, lacks: (st: State, o: Household) => boolean) {
  let n = 0;
  for (const id of st.liveHouseholds || []) {
    const o = st.households[id],
      g = o.farmstead === null ? null : st.farmsteads[o.farmstead];
    if (g && hexSteps(st.w, f.house, g.house) <= Iron.SMITHY.reach && lacks(st, o)) n++;
  }
  return n;
}
// A head wants a smithy where KETTLE.orders households or more within reach want a kettle no smith serves (sim/ironwork smithyWanted:
// it then keeps a bloom for the anvil, and begins one at its stage when the means are free, as one whom iron pays does).
Iron.wantSmithy(
  (st: State, hh: Household, f: Farmstead) => !Iron.forgeOf(st, hh) && unserved(st, f, lacksKettle) >= KETTLE.orders,
);
// ---- the furnace for copper (VB-738): a farm's facility, as the bloomery is ----
const oreLoads = () => {
  const r = Goods.kindRow('ore', 'copper')?.richness;
  if (typeof r !== 'number' || !(r > 0)) throw new Error('sim/copper: no richness for ore/copper');
  return Math.round(1 / r);
};
Records.declareFacility('furnace/copper', {
  name: 'copper furnace',
  farm: true,
  may: () => null,
  stages: [
    { hours: COPPER.hours, loads: { stone: COPPER.stone, clay: COPPER.clay }, name: 'building the copper furnace' },
  ],
  can: ['smelt'],
  wear: COPPER.wear,
  upkeep: COPPER.upkeep,
});
// Why household hh, holding farm f, may not begin its copper furnace now, or null (as the bloomery's).
function furnaceWhy(st: State, hh: Household, f: Farmstead) {
  if (Records.standing(st, f, 'furnace/copper')) return `${f.name} has a copper furnace`;
  if (Projects.underWay(st, hh.id, 'furnace/copper')) return 'the household has a copper furnace under way';
  if (freeOf(st, hh, 'stone') < COPPER.stone || freeOf(st, hh, 'clay') < COPPER.clay)
    return `a copper furnace takes ${COPPER.stone} loads of stone and ${COPPER.clay} of clay, free in the stores`;
  return null;
}
declareMaking('furnace/copper', {
  small: true,
  why: furnaceWhy,
  begin: (st: State, hh: Household, f: Farmstead) => Records.stepsOn(st, 'furnace/copper', f),
  made: (st: State, hh: Household, f: Farmstead, plan) => Records.foundOn(st, 'furnace/copper', f, plan),
});
const copperWanted = (st: State, hh: Household) => copperOf(hh) < Targets.target(st, hh, BAR) - 1e-9;
const canSmelt = (st: State, hh: Household) =>
  Stores.heldOf(hh, 'ore/copper') >= oreLoads() && Stores.freeOf(st, hh, 'wood') >= COPPER.wood;
// The household's planning day: a household on a farm of its own with no copper furnace, holding the ore of a bar and wanting copper,
// with the stone and the clay free, has its head begin one (the verb project).
VB.reviewStage({
  at: 44,
  owner: 'sim/copper',
  on: ['day'],
  note: 'a copper furnace begun where copper ore is held and copper wanted',
  run: (st: State, d) => {
    if (d.plan.holder.type !== 'household') return;
    const hh = st.households[d.plan.holder.id];
    if (hh.dissolved || hh.farmstead === null || hh.holder === null) return;
    if (Stores.heldOf(hh, 'ore/copper') < oreLoads() || !copperWanted(st, hh)) return;
    const f = st.farmsteads[hh.farmstead];
    if (f.household !== hh.id || !Projects.mayBegin(st, hh, 'furnace/copper') || furnaceWhy(st, hh, f)) return;
    issue(st, { actor: hh.holder, verb: 'project', target: hh.id, args: { what: 'furnace/copper' }, source: 'pawn' });
  },
});
// Whether household hh means to raise a copper furnace once it has the means: on a farm of its own with none standing or under way,
// holding a bar's ore and wanting copper
function furnaceWanted(st: State, hh: Household) {
  if (hh.dissolved || hh.farmstead === null || Stores.heldOf(hh, 'ore/copper') < oreLoads() || !copperWanted(st, hh))
    return false;
  const f = st.farmsteads[hh.farmstead];
  return (
    f.household === hh.id &&
    !Records.standing(st, f, 'furnace/copper') &&
    !Projects.underWay(st, hh.id, 'furnace/copper')
  );
}
// Whether household hh gathers stone for a copper furnace (sim/building wantsStone, as for a bloomery, BLOOM.gather): it means to raise
// one and has less stone free than the furnace takes (22 Dec 2026: on seed 7 the one house that held the ore had used its stone, and none
// gathered more)
const wantsStone = (st: State, hh: Household) => furnaceWanted(st, hh) && Stores.freeOf(st, hh, 'stone') < COPPER.stone;
// With no clay in its digging ground, it fetches the furnace's clay from up to a day's walk, as for a bloomery (sim/dig distantClay,
// VB-2233; 22 Dec 2026: 9 of the 10 households with copper ore on seed 7 had no clay in reach)
distantClay((st: State, hh: Household) => (furnaceWanted(st, hh) ? COPPER.clay : 0));
// A smelting finished: the ore and the wood taken and a bar put in the store; none if either was used meanwhile.
function smelted(st: State, hh: Household) {
  if (!canSmelt(st, hh)) return 0;
  Stores.take(st, hh, 'ore/copper', oreLoads(), 'smeltcopper');
  Stores.take(st, hh, 'wood', COPPER.wood, 'smeltcopper');
  return Stores.put(st, hh, BAR, 1, 'smeltcopper');
}
// ---- the kettle beaten ----
// Whether household o wants a kettle beaten of its own copper: fewer than its target, and a kettle's bars free.
const wantsBeaten = (st: State, o: Household) =>
  kettlesHeld(st, o) < Targets.target(st, o, GOOD) && freeOf(st, o, BAR) >= KETTLE.copper;
// A kettle beaten by pawn `by` for household hh (its own, or a client's at the smith's household's forge): its bar taken, the kettle in
// its store at the grade the smith's skill draws (sound with no smith named) and put to use where none is; at another's forge it pays
// the smith's household SMITHY.fee rations of grain, as a mending does.
function beaten(st: State, hh: Household, smith: Household, by?: number) {
  if (freeOf(st, hh, BAR) < KETTLE.copper) return 0;
  Stores.take(st, hh, BAR, KETTLE.copper, 'beatkettle');
  const grade = by === undefined ? Workmanship.SOUND : Workmanship.draw(st, by, 'smithing');
  Stores.put(st, hh, GOOD, 1, { kind: 'beatkettle', grade });
  inUse(st, hh);
  if (smith !== hh) {
    const parts = {},
      paid = Stores.takeSpare(st, hh, Iron.SMITHY.fee, 'smithing', parts);
    if (paid > 1e-12) {
      Stores.put(st, smith, 'grain', paid, 'smithing', parts);
      Yields.dealt(smith, paid);
      Yields.dealt(hh, -paid);
    }
  }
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
      needs: ['copper ore', 'firewood', 'copper furnace'],
      gives: ['copper'],
      anim: 'mallet',
      spot: onTile('smelter'),
    },
    work: {
      hours: COPPER.smelt,
      hands: COPPER.hands,
      type: 'upkeep',
      craft: 'smelting',
    },
    find: {
      // in autumn and winter, while its farm's copper furnace stands and the household wants copper and holds the ore and the wood
      when: (st: State, hh: Household, c: Cal) => COPPER.seasons.includes(c.season),
      available: (st: State, hh: Household, f: Farmstead, c: Cal, post) => {
        if (copperWanted(st, hh) && canSmelt(st, hh) && Records.standing(st, f, 'furnace/copper'))
          post(`smeltcopper:h${hh.id}`, f.house, { farm: f });
      },
    },
    value: {
      urgency: () => COPPER.urgency,
    },
    ends: {
      done: (st: State, j: Job, hh: Household) => {
        smelted(st, hh);
      },
    },
  }),
  // the kettle beaten by the household's smith at its smithy, for itself and for the households that bring their copper to its forge
  // (Kim, 22 Dec 2026: to order, as mending works), in the smith's season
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
      when: (st: State, hh: Household, c: Cal) => Iron.TOOLS.seasons.includes(c.season),
      available: (st: State, hh: Household, f: Farmstead, c: Cal, post) => {
        if (!ownForge(st, hh)) return;
        if (wantsBeaten(st, hh)) post(`kettle:h${hh.id}`, f.house, { farm: f });
        for (const o of Iron.clientsOf(st, hh, f))
          if (wantsBeaten(st, o)) post(`kettle:h${hh.id}:for${o.id}`, f.house, { farm: f, client: o.id });
      },
    },
    value: {
      urgency: () => COPPER.urgency,
    },
    ends: {
      done: (st: State, j: Job, hh: Household, c: Cal, by: number) => {
        const who = Iron.clientOf(st, j, hh);
        if (who) beaten(st, who, hh, by);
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
  prideOf,
  wantsStone,
  kettlePays,
  standing,
  ownForge,
  unserved,
  beaten,
  smelted,
  kettleView,
};

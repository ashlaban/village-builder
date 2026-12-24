// @sys sim/ironpot [material]: the iron cooking pot (VB-2229): a cauldron a smith rivets of sheet from a bloom, which lasts about 20 years
// where a clay pot lasts one.
// Design: design.md, Goods, production and animals (The cooking pot's kinds; What copper goods are worth to a household: by what they
// save, over their life). Kim, 21 Dec 2026: iron only as a smith's sheet cauldron, no cast iron. Made as sim/copper's kettle is: at the
// smithy, to order, of iron the household smelted or bought, or bought whole. A household's tools come before its pot where iron is short (Proposed).
import type { JobKind } from './kinds.ts';
import type { Household, State, Job, Farmstead } from '../types.ts';
import type { Cal } from './rules.ts';
import { YEAR } from './rules.ts';
import * as VB from '../vb.ts';
import { onTile } from '../world/grid.ts';
import * as M_sim_methods from './methods.ts';
import * as Rules from './registry.ts';
import * as Goods from './goods.ts';
import * as Stores from './stores.ts';
import * as Targets from './targets.ts';
import * as Norms from './norms.ts';
import * as Iron from './ironwork.ts';
import * as Copper from './copper.ts';
import * as Pottery from './pottery.ts';
import * as Workmanship from './workmanship.ts';
import { kind, jobs } from './tasks.ts';

// @tunable IRONPOT (VB-2229; Proposed but life, Kim 21 Dec 2026): iron, the blooms a pot takes (some 5 kg of sheet); hours, the smith's
//   work beating the sheet and riveting it; life, game hours from new to rusted through, of a sound one (about 20 years), times its
//   grade's (sim/workmanship WORKMANSHIP.life); orders, the households within a smithy's reach that want a pot and have none, that move
//   a head with the means to raise a smithy (as KETTLE.orders); repay: the years
//   within which a head wants one to repay custom's worth of it (22 Dec: over its whole life, households with clay at hand took the iron
//   for a gain of a few rations in 20 years).
const IRONPOT = { iron: 1, hours: 8, life: 20 * YEAR, orders: 3, repay: 10 };
const IRON = 'metal/iron';
const GOOD = 'cookpot/iron';
// The household fields this module owns (the shared record is src/types.ts's Household; TypeScript merges them).
declare module '../types.ts' {
  interface Household {
    ironpot?: { grade: number; end: number };
  }
}
// @state household.ironpot: the iron pot in use, {grade (0 to 4, its smith's), end (the game hour it rusts through)}, absent while none is
//   in use. The pots are the store's good 'cookpot/iron' by grade (sim/stores, household.ironpots), the one in use among them, as the
//   kettles are (sim/copper household.kettle). Written only here.
// @notstock household.ironpot: the iron pot in use; the pots are the store's good 'cookpot/iron'
Goods.declareGood({
  id: GOOD,
  kind: 'cookpot',
  whole: true,
  class: 'wares',
  unit: 'pot',
  quantum: 1,
  lump: 'cauldron',
  rations: 0,
  weight: 2,
  perish: null,
  keeping: true,
}); // kept by grade: it wears only in use, so a spare one keeps
VB.counter('ironpotsWorn', 'Iron cooking pots rusted through, read in closed form when next asked for (sim/ironpot)');
const potsOf = (hh: Household) => Stores.heldOf(hh, GOOD);
const lifeOf = (grade: number) => IRONPOT.life * Workmanship.WORKMANSHIP.life[grade];
const gradeWorth = (g: number) => Workmanship.WORKMANSHIP.life[g];
// The best pot held put to use from game hour `from`, or none held: none in use.
function putToUse(hh: Household, from: number) {
  const grade = Stores.bestGrade(hh, GOOD);
  if (grade < 0) hh.ironpot = undefined;
  else hh.ironpot = { grade, end: from + lifeOf(grade) };
}
// Whether household hh cooks in an iron pot now, settled: one past its hour is taken from the store as worn through and the best held put
// to use; one given away meanwhile (none of its grade held) is no longer in use.
function inUse(st: State, hh: Household) {
  let from = st.t;
  if (hh.ironpot && !Stores.holdsGrade(hh, GOOD, hh.ironpot.grade)) hh.ironpot = undefined;
  while (hh.ironpot && hh.ironpot.end <= st.t) {
    from = hh.ironpot.end;
    Stores.take(st, hh, GOOD, 1, { kind: 'wornthrough', grade: hh.ironpot.grade });
    VB.count.ironpotsWorn++;
    putToUse(hh, from);
  }
  if (!hh.ironpot && potsOf(hh) >= 1) putToUse(hh, from);
  return hh.ironpot !== undefined;
}
// The iron pots household hh holds that are not worn through (read with no change: the heads' reviews and the page)
const potsHeld = (st: State, hh: Household) => Math.max(0, potsOf(hh) - (hh.ironpot && hh.ironpot.end <= st.t ? 1 : 0));
const hasPot = (st: State, hh: Household) => potsHeld(st, hh) >= 1;
Pottery.cooksIn({ has: hasPot, settle: inUse });
// What an iron pot is worth to household hh, in rations, by its head's reckoning: what a pot that lasts saves it a year (sim/pottery
// clayYear), over the pot's life.
const ironpotWorth = (st: State, hh: Household) => Pottery.clayYear(st, hh) * (IRONPOT.life / YEAR);
// Whether one pays household hh: what it saves in IRONPOT.repay years is more than custom's worth of one, the opening ask at a door and
// at the fair.
const ironpotPays = (st: State, hh: Household) => Pottery.clayYear(st, hh) * IRONPOT.repay > Norms.norm('worth', GOOD);
// Whether household hh can have a pot made where it lives: a forge of its own or within reach, whose smith works its iron to order. Iron
// it does not hold it smelts or buys, as for its tools (Kim, 22 Dec 2026: a household may buy the bloom); one with no forge in reach
// buys the pot.
const makes = (st: State, hh: Household) => Iron.forgeOf(st, hh) !== null;
// The blooms household hh means to hold for pots: one's for each it means to have made (its target beyond those it holds), where it can;
// beside what its tools take (sim/ironwork ironNeed), which come first. Each is worth the pot's worth to it less the smith's work.
Iron.alsoTakes({
  blooms: (st: State, hh: Household) =>
    makes(st, hh) ? Math.max(0, Targets.target(st, hh, GOOD) - potsHeld(st, hh)) * IRONPOT.iron : 0,
  worth: (st: State, hh: Household) => (ironpotWorth(st, hh) - IRONPOT.hours * Iron.smithRate()) / IRONPOT.iron,
});
Targets.made({
  good: GOOD,
  unit: 'pot',
  whole: true,
  need: (st: State, hh: Household) => (ironpotPays(st, hh) ? 1 : 0),
  most: (st: State, hh: Household, f: Farmstead | null, spare: number) =>
    f && makes(st, hh) ? Math.floor(spare / IRONPOT.hours) : 0,
  held: potsHeld,
  skilled: (st: State, hh: Household) => {
    const smith = Copper.ownForge(st, hh) ? Iron.smithOf(st, hh) : null;
    return smith === null ? 0 : Workmanship.meanAt(Workmanship.skillFor(st, smith, 'smithing'), gradeWorth);
  },
  gradeWorth,
  wish: (st: State, hh: Household) => Pottery.hasPot(st, hh), // a clay one cooks as well
});
Rules.contribute({
  rule: 'need',
  source: 'sim/ironpot',
  key: GOOD,
  label: 'An iron pot, for the meals',
  tunables: ['IRONPOT.life', 'COOKPOT.without'],
  value: Targets.lackWorth(GOOD, potsOf, ironpotWorth),
});
// A head wants a smithy where IRONPOT.orders households or more within reach want an iron pot no smith serves (as for kettles)
const lacks = (st: State, o: Household) => potsHeld(st, o) < Targets.target(st, o, GOOD);
Iron.wantSmithy(
  (st: State, hh: Household, f: Farmstead) => !Iron.forgeOf(st, hh) && Copper.unserved(st, f, lacks) >= IRONPOT.orders,
);
// Whether household o wants a pot made of its own iron: fewer than its target, and a pot's iron free beyond what its tools' mending takes
// (its tools first: Proposed, 22 Dec 2026).
const wantsMade = (st: State, o: Household) =>
  lacks(st, o) &&
  Stores.heldOf(o, IRON) - Stores.reserved(st, o, IRON) >= IRONPOT.iron + Iron.mendingNeed(st, o) - 1e-9;
// A pot made by pawn `by` for household hh (its own, or a client's at farm g's forge): its iron taken, the pot in its store at the grade the
// smith's skill draws (sound with no smith named) and put to use where none is; a client pays the work's hours (sim/ironwork paySmith).
function made(st: State, hh: Household, g: Farmstead, by?: number) {
  if (Stores.heldOf(hh, IRON) - Stores.reserved(st, hh, IRON) < IRONPOT.iron - 1e-9) return 0;
  Stores.take(st, hh, IRON, IRONPOT.iron, 'beatpot');
  const grade = by === undefined ? Workmanship.SOUND : Workmanship.draw(st, by, 'smithing');
  Stores.put(st, hh, GOOD, 1, { kind: 'beatpot', grade });
  inUse(st, hh);
  Iron.paySmith(st, hh, g, IRONPOT.hours * Iron.smithRate());
  return 1;
}
const KINDS: Record<string, JobKind> = {
  // the pot made by the household's smith at its smithy, for itself and for the households that bring their iron to its forge, in the
  // smith's season
  ironpot: kind({
    words: {
      verb: 'Making an iron pot',
      go: 'Going to the smithy to make an iron pot',
      name: 'Make an iron pot',
      label: 'Iron pot',
    },
    where: {
      at: ['house'],
      needs: ['iron'],
      gives: ['cookpot/iron'],
      anim: 'mallet',
      spot: onTile('house'),
    },
    work: {
      hours: IRONPOT.hours,
      hands: 1,
      type: 'crafts',
      craft: 'smithing',
    },
    find: {
      when: (st: State, hh: Household, c: Cal) => Iron.TOOLS.seasons.includes(c.season),
      available: (st: State, hh: Household, f: Farmstead, c: Cal, post) => {
        if (!Copper.ownForge(st, hh)) return;
        if (wantsMade(st, hh)) post(`ironpot:h${hh.id}`, f.house, { farm: f });
        for (const o of Iron.clientsOf(st, hh, f))
          if (wantsMade(st, o)) post(`ironpot:h${hh.id}:for${o.id}`, f.house, { farm: f, client: o.id });
      },
    },
    value: {
      urgency: () => Copper.COPPER.urgency,
    },
    ends: {
      done: (st: State, j: Job, hh: Household, c: Cal, by: number) => {
        const who = Iron.clientOf(st, j, hh);
        if (who) made(st, who, j.farm, by);
      },
    },
  }),
};
M_sim_methods.labour(KINDS.ironpot, { inside: true });
jobs('sim/ironpot', KINDS, { ironpot: [785, ['farmAfterPlans', 395]] });
export { IRONPOT, GOOD, inUse, hasPot, potsHeld, ironpotWorth, ironpotPays, wantsMade, made };

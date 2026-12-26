// @sys sim/crockery [material]: household crockery (VB-2226): the bowls, plates and jars a household eats from and keeps its food in, carved of wood
import type { JobKind } from './kinds.ts';
import type { Household, State, Job, Farmstead } from '../types.ts';
import type { Cal } from './rules.ts';
import type { NeedCtx } from './foodneed.ts';
import { YEAR, DAY, ECON } from './rules.ts';
import * as Rules from './registry.ts';
import * as Norms from './norms.ts';
import { rationOf } from './ages.ts';
import * as Workmanship from './workmanship.ts';
import { onTile } from '../world/grid.ts';
import * as Goods from './goods.ts';
import * as Stores from './stores.ts';
import * as VB from '../vb.ts';
import { kind, jobs } from './tasks.ts';
import * as Targets from './targets.ts';
import * as Finery from './finery.ts';
import * as Pottery from './pottery.ts';
import { inReach } from './dig.ts';
// or fired of clay; clay lasts longer and alone gives the pot's variety, less illness and a little standing
// Design: design.md, Goods, production and animals (Household crockery: Decided, Kim 21 Dec; the numbers Proposed). Counted in sets, what
// one household eats from. A wooden set is carved at home by every household; a clay one is fired in the pit, at home where there
// is clay and to order (sim/asks) for the households with none. Iron and copper kinds come later.

// @tunable CROCKERY (VB-2226; Proposed): life: a set's mean life by kind, game hours (clay a game year, wood half of it), times its
//   grade's (sim/pottery COOKPOT.grades: breakage is its measure too); hours: the work of a set by kind; spare: the clay sets the head
//   keeps besides the one in use (they are had once a year, at the gathering); waste: how far a meal goes in a household with no
//   crockery at all (eaten from the trough, kept in baskets); sick: what clay's clean ware leaves of the chance to fall ill;
//   standing: the holder's and the spouse's standing from a clay table; urgency: by kind, the
//   clay's a side craft's; bowls are carved soon, since the household has nothing to eat from.
const CROCKERY = Object.freeze({
  life: Object.freeze({ wood: YEAR / 2, clay: YEAR }),
  hours: Object.freeze({ wood: 4, clay: 4 }),
  spare: 1,
  waste: 0.95,
  sick: 0.9,
  standing: 0.05,
  urgency: Object.freeze({ wood: 2, clay: 0.5 }),
});
const GOOD = 'crockery/clay';
type Kind = 'wood' | 'clay';
// A set in use: its maker's grade (0 to 4) and the game hour it is worn or broken past use, drawn when it was put to use
type Ware = { grade: number; end: number };
// The household fields this module owns (the shared record is src/types.ts's Household; TypeScript merges them).
declare module '../types.ts' {
  interface Household {
    crockery?: { wood: Ware | null; clay: Ware | null };
  }
}
// @state household.crockery: the crockery in use (VB-2226): {wood, clay}, each {grade (0 to 4), end (the game hour it is past use)} or null;
//   clay is eaten from while there is any. Undefined for a household never yet read (it starts with a sound wooden set). The spare clay
//   sets are the store's good 'crockery/clay', by grade (sim/stores, household.claysets). Written only here.
// @notstock household.crockery: durables in use; the spares are the store's good 'crockery/clay'
const spares = (hh: Household) => Stores.heldOf(hh, GOOD);
const ware = (st: State, kind: Kind, grade: number, from = st.t): Ware => ({
  grade,
  end: from + Pottery.drawLife(st, CROCKERY.life[kind] * Pottery.COOKPOT.grades[grade]),
});
VB.counter(
  'crockeryWorn',
  'Sets of crockery worn or broken past use, read in closed form when next asked for (sim/crockery; VB-2226)',
);
// The crockery household hh eats from now, settled: a set past its end is gone, and its best spare clay set takes a clay one's place.
function inUse(st: State, hh: Household): Kind | null {
  if (hh.crockery === undefined) hh.crockery = { wood: ware(st, 'wood', Workmanship.SOUND), clay: null };
  const C = hh.crockery;
  if (C.wood && C.wood.end <= st.t) {
    C.wood = null;
    VB.count.crockeryWorn++;
  }
  let from = st.t;
  while (!C.clay || C.clay.end <= st.t) {
    if (C.clay) {
      from = C.clay.end;
      C.clay = null;
      VB.count.crockeryWorn++;
    }
    if (spares(hh) < 1) break;
    const grade = Stores.bestGrade(hh, GOOD);
    Stores.take(st, hh, GOOD, 1, { kind: 'breakware', grade });
    C.clay = ware(st, 'clay', grade, from);
  }
  return C.clay ? 'clay' : C.wood ? 'wood' : null;
}
// The same read with no draw and no change (the heads' reviews, the standing, the illness and the page read it).
const live = (st: State, w: Ware | null | undefined) => !!w && w.end > st.t;
const eatsFrom = (st: State, hh: Household): Kind | null =>
  live(st, hh.crockery?.clay) || spares(hh) >= 1
    ? 'clay'
    : hh.crockery === undefined || live(st, hh.crockery.wood)
      ? 'wood'
      : null;
// The clay sets household hh holds, the one in use with its spares
const setsHeld = (st: State, hh: Household) => (live(st, hh.crockery?.clay) ? 1 : 0) + spares(hh);
// How far the cook's meals go in household hh, as sim/pot's `waste`: 0 for a cooking pot and clay crockery (the pot's variety counts);
// with a cooking pot and wood, 1: all of the food, no variety; less with no crockery, and with no cooking pot (sim/pottery COOKPOT).
function mealsGo(st: State, hh: Household, pot: boolean) {
  const eats = inUse(st, hh);
  if (pot && eats === 'clay') return 0;
  return (pot ? 1 : Pottery.COOKPOT.waste) * (eats ? 1 : CROCKERY.waste);
}
// What a clay set saves household hh over its life, in rations: the food a pot of two sources spares (ECON.pot), the least its variety
// gives; the illness and the standing are not counted yet.
function saves(st: State, hh: Household) {
  let need = 0;
  for (const id of hh.members) {
    const p = st.pawns[id];
    if (p.died === null) need += rationOf(st, p);
  }
  return (CROCKERY.life.clay / DAY) * need * (1 - ECON.pot[2]);
}
// The clay crockery's need term (the rule sim/foodneed declares): the set in use at what it saves, its spare at custom's worth, nothing
// beyond them (as the cooking pot's, sim/pottery).
Rules.contribute({
  rule: 'need',
  source: 'sim/crockery',
  key: 'crockery',
  label: 'Clay crockery, for varied meals',
  tunables: ['CROCKERY.life', 'CROCKERY.spare'],
  value: (st: State, c: NeedCtx) => {
    if (!c.good) throw new Error('need of crockery read without a good');
    if (c.good.id !== GOOD || !c.hh) return 0;
    const has = setsHeld(st, c.hh),
      to = Math.max(0, has + c.n);
    let v = 0;
    for (let i = Math.min(has, to); i < Math.min(1 + CROCKERY.spare, Math.max(has, to)); i++)
      v += i === 0 ? saves(st, c.hh) : Norms.norm('worth', GOOD);
    return c.n >= 0 ? v : -v;
  },
});
// Clean ware: who eats from clay falls ill a little less often (a small health bonus, Kim, 21 Dec)
Rules.contribute({
  rule: 'illness.incidence',
  source: 'sim/crockery',
  key: 'crockery',
  label: 'Clay crockery',
  range: [CROCKERY.sick, 1],
  tunables: ['CROCKERY.sick'],
  value: (st: State, p: { household?: number | null }) =>
    p.household != null && eatsFrom(st, st.households[p.household]) === 'clay' ? CROCKERY.sick : 1,
});
// The standing a holder and the spouse have of their table (sim/society standingParts): clay's, none for wood
const standing = (st: State, hh: Household) => (eatsFrom(st, hh) === 'clay' ? CROCKERY.standing : 0);
Finery.fine({ id: GOOD, label: 'Clay on the table', of: standing });
// The clay sets as a good of the fair (VB-2226), kept by grade; no keeping ware, as the cooking pot: it breaks, so nobody takes one it
// does not need to pass on. Wooden ware is made and used at home and is no good of the stores.
Goods.declareGood({
  id: GOOD,
  kind: 'crockery',
  whole: true,
  class: 'wares',
  unit: 'set',
  quantum: 1,
  lump: 'crockery',
  rations: 0,
  weight: 6,
  perish: null,
  keeping: false,
});
Targets.made({
  good: GOOD,
  unit: 'set',
  whole: true,
  need: () => 1 + CROCKERY.spare,
  most: (st: State, hh: Household, f: Farmstead | null, spare: number) =>
    f && inReach(hh, f, 'clay') ? Math.floor((spare * Pottery.pace(st, f)) / Pottery.POTS.load) : 0,
  held: setsHeld,
  skilled: (st: State, hh: Household) => Pottery.bestHand(st, hh),
  gradeWorth: Pottery.worthOfGrade,
  lacks: Pottery.firingLacks,
  hours: (st: State, hh: Household) => Pottery.pieceHours(st, hh, Pottery.POTS.load),
  waits: CROCKERY.spare,
  wish: (st: State, hh: Household) => eatsFrom(st, hh) === 'wood',
});
// The household's own wooden set is wanted once it has nothing to eat from
const wantsWood = (st: State, hh: Household) => eatsFrom(st, hh) === null && Stores.freeOf(st, hh, 'wood') >= 1;
// The clay sets household hh's head wants made: its own two, and those ordered of it
const setsWanted = (st: State, hh: Household) => Math.max(0, Targets.target(st, hh, GOOD) - setsHeld(st, hh));
// (a household with no cooking pot fires that first)
const wantsClay = (st: State, hh: Household) =>
  Pottery.canFire(st, hh) && !Pottery.improvised(st, hh) && setsWanted(st, hh) > 0;
// The grade a set made by `by` has, by its craft's skill (none named: sound)
const gradeBy = (st: State, by: number | undefined, craft: string, lift = 0) =>
  by === undefined ? Workmanship.SOUND : Workmanship.draw(st, by, craft, lift);
// A wooden set carved: a unit of wood taken, the set put to use.
function carved(st: State, hh: Household, by?: number) {
  inUse(st, hh); // settled first
  if (!hh.crockery || !(Stores.freeOf(st, hh, 'wood') >= 1)) return;
  Stores.take(st, hh, 'wood', 1, 'carve');
  hh.crockery.wood = ware(st, 'wood', gradeBy(st, by, 'building'));
}
// A firing of crockery: a load of clay and one of wood, a set, put to use where none of clay is, else in the store.
function firedWare(st: State, hh: Household, by?: number) {
  if (!Pottery.canFire(st, hh)) return;
  Stores.take(st, hh, 'clay', 1, 'fireware');
  Stores.take(st, hh, 'wood', 1, 'fireware');
  setsMade(st, hh, 1, by);
}
// n clay sets made by `by`, one put to use where none of clay is; `lift`: the wheel's (sim/potter)
function setsMade(st: State, hh: Household, n: number, by?: number, lift = 0) {
  inUse(st, hh); // settled first: a new set does not begin its life at an old one's end
  for (let i = 0; i < n; i++)
    Stores.put(st, hh, GOOD, 1, { kind: 'fireware', grade: gradeBy(st, by, 'pottery', lift) });
  inUse(st, hh);
}
const KINDS: Record<string, JobKind> = {
  fireware: kind({
    words: {
      verb: 'Firing crockery',
      go: 'Going to the firing pit',
      name: 'Fire crockery',
      label: 'Crockery',
    },
    where: {
      at: ['farm'],
      needs: ['clay', 'firewood'],
      gives: [GOOD],
      anim: 'pitfire',
      spot: onTile('kiln'),
    },
    work: {
      hours: CROCKERY.hours.clay,
      hands: 1,
      type: 'upkeep',
      craft: 'pottery',
    },
    find: {
      // while the head wants a clay set (its own two, and those ordered of it) and holds a load of clay and one of wood
      available: (st: State, hh: Household, f: Farmstead, c: Cal, post) => {
        if (wantsClay(st, hh) && !Pottery.workshop(st, f)) post(`fireware:h${hh.id}`, f.house, { farm: f });
      },
    },
    value: {
      urgency: () => CROCKERY.urgency.clay,
      orders: () => [GOOD],
    },
    ends: {
      done: (st: State, j: Job, hh: Household, c: Cal, by?: number) => firedWare(st, hh, by),
    },
  }),
  carve: kind({
    words: {
      verb: 'Carving bowls',
      go: 'Going home to carve',
      name: 'Carve bowls',
      label: 'Wooden crockery',
    },
    where: {
      at: ['farm'],
      needs: ['firewood'],
      gives: ['crockery/wood'],
      anim: 'mallet',
      spot: onTile('house'),
    },
    work: {
      hours: CROCKERY.hours.wood,
      hands: 1,
      type: 'upkeep',
      craft: 'building',
    },
    find: {
      // while the household has nothing to eat from and holds a unit of wood
      available: (st: State, hh: Household, f: Farmstead, c: Cal, post) => {
        if (wantsWood(st, hh)) post(`carve:h${hh.id}`, f.house, { farm: f });
      },
    },
    value: {
      urgency: () => CROCKERY.urgency.wood,
    },
    ends: {
      done: (st: State, j: Job, hh: Household, c: Cal, by?: number) => carved(st, hh, by),
    },
  }),
};
jobs('sim/crockery', KINDS, { fireware: [742, ['farmAfterPlans', 342]], carve: [744, ['farmAfterPlans', 344]] });
// The crockery as the page reads it (page/ui2cookpot): what the played household eats from, the clay sets it holds and what it may make.
function crockeryView(st: State, hhId: number) {
  const hh = st.households[hhId];
  if (!hh) return null;
  return {
    eats: eatsFrom(st, hh),
    clay: setsHeld(st, hh),
    canFire: wantsClay(st, hh),
    canCarve: wantsWood(st, hh),
  };
}
const X_PAGE = ['crockeryView'] as const;
export {
  X_PAGE as PAGE,
  crockeryView,
  CROCKERY,
  GOOD,
  KINDS,
  inUse,
  eatsFrom,
  setsHeld,
  mealsGo,
  standing,
  carved,
  firedWare,
  setsWanted,
  setsMade,
};

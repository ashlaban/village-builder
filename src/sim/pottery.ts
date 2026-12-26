// @sys sim/pottery [material]: pots fired from clay in a pit at the farm (VB-366): the firing as a job kind, pots as a good, the grain store's
import type { JobKind } from './kinds.ts';
import type { Household, State, Job, Farmstead } from '../types.ts';
import type { Cal } from './rules.ts';
import type { NeedCtx } from './foodneed.ts';
import { YEAR, DAY } from './rules.ts';
import * as Rules from './registry.ts';
import * as Norms from './norms.ts';
import { rationOf, isHand } from './ages.ts';
import { next as rnd } from './rng.ts';
import * as Workmanship from './workmanship.ts';
import { onTile } from '../world/grid.ts';
import * as Goods from './goods.ts';
import * as Stores from './stores.ts';
import * as VB from '../vb.ts';
import { kind, jobs } from './tasks.ts';
import * as Targets from './targets.ts';
import * as Records from './facilityrecords.ts';
import { inReach, clayHours, clayKept } from './dig.ts';
import { landRate } from './crops.ts';
import * as Road from './roadpots.ts';
// loss they halve in proportion to the store they cover, and the quarter of them that breaks a year
// Design: design.md, Goods, production and animals (The mill and the loom, the kiln and the quarry); backlog/VB-185.md (slice 6's plan, 11 Nov).
// Peasant ware is fired in a pit, so there is no facility; clay is dug (sim/dig). A cooking pot has its potter's grade and
// keeps it from hand to hand (VB-2223); a store crock (`pot`) has none.

// @tunable POTS: pots (VB-366; Proposed, slice 6's plan of 11 Nov, for the tuning run). load: pots a firing gives, from a load of clay and
// one of wood; hours: a firing's work by one hand; want: pots a household fires up to; per: rations of grain in store a pot covers;
// save: the part of the store's yearly loss a covering pot saves; breakage: the share of pots that break a year; urgency: a side craft's;
// bare: the urgency of a firing, and of the clay for it, while the household has no pot to cook in (as its only bowls', CROCKERY.urgency.wood);
// wood: the hours a firing's unit of firewood took to fell and cut (a third of sim/wood's WOOD_HOURS), as the head reckons a pot's cost.
const POTS = { load: 4, hours: 4, want: 8, per: 60, save: 0.5, breakage: 0.25, urgency: 0.5, bare: 2, wood: 0.5 };
// @tunable COOKPOT: the cooking pot (VB-2216; design.md, The cooking pot, A pot's grade and worth: Decided, Kim 21 Dec; the numbers
//   Proposed). life: a clay pot's mean life in use, game hours (a game year); shape: the gamma's shape its life is drawn from (3: breaking
//   at a fairly regular age, not memoryless); grades: its life by workmanship grade, shoddy to masterwork (wider than the common row:
//   breakage is a pot's only property); spare: spares the head keeps besides the pot in use (3: up to four pots, so that one goes on
//   the road, Kim 22 Dec 2026); hours, waste: cooking without a pot,
//   improvised (flatbread on the hearth stone, stones in a wooden trough), takes `hours` times the cook's hours and its meals go `waste`
//   as far, its variety counting for nothing; without: the share of a year a household with no clay in reach reckons it would have no clay
//   pot (measured 22 Dec: 0.27 of its days, eight seeds), what a pot that lasts spares it.
const COOKPOT = Object.freeze({
  life: YEAR,
  shape: 3,
  grades: Object.freeze([0.4, 1, 1.4, 2, 3]),
  spare: 3,
  hours: 1.5,
  waste: 0.9,
  without: 0.25,
});
// @tunable POTTERY: the potter's workshop (VB-2217; design.md, The pottery: Decided, Kim 21 Dec, cheaper than a smithy, about 25 rations;
//   the numbers Proposed): a shed with a kick wheel and a small kiln at the house, raised in one stage of `hours` taking `timber`, `stone`
//   and `clay` loads; wear, upkeep: as a bloomery's, lighter; pieces: the most a firing holds; base, per: a firing's hours, `base` and
//   `per` a piece; pack: the pieces a load of clay gives there; lift: the skill the wheel adds to the potter's
//   (sim/potter).
const POTTERY = Object.freeze({
  hours: 16,
  timber: 2,
  stone: 2,
  clay: 2,
  wear: 0.1,
  upkeep: 8,
  pieces: 12,
  base: 2,
  per: 1 / 3,
  pack: 6,
  lift: 0.25,
});
// Whether farm f has its pottery standing, and the pieces an hour of firing gives household work there (at the pit, POTS'; a full kiln's)
const workshop = (st: State, f: Farmstead | null) => !!f && !!Records.standing(st, f, 'pottery');
const pace = (st: State, f: Farmstead | null) =>
  workshop(st, f) ? POTTERY.pieces / (POTTERY.base + POTTERY.per * POTTERY.pieces) : POTS.load / POTS.hours;
// The household fields this module owns (the shared record is src/types.ts's Household; TypeScript merges them).
declare module '../types.ts' {
  interface Household {
    cookpot?: CookPot | null;
  }
}
// @state household.cookpot: the cooking pot in use (VB-2216): {kind ('clay'), grade (0 to 4), end (the game hour it breaks, drawn when it
//   was put to use)}, null once its last pot broke with no spare, undefined for a household never yet read (it starts with a sound pot: the start's
//   and a new household's own). The spares are the store's good `cookpot`, by grade (sim/stores, household.cookpots). Written only here.
// @notstock household.cookpot: one durable in use; the spares are the store's good `cookpot`
type CookPot = { kind: 'clay'; grade: number; end: number };
const held = (hh: Household) => Stores.heldOf(hh, 'pot');
const spares = (hh: Household) => Stores.heldOf(hh, 'cookpot');
// The life of a pot of grade g put to use now, in game hours: a gamma of COOKPOT.shape about its grade's mean (one draw a pot, the stream
// `breakage`); the sum of `shape` exponentials, so no table and no loop over days.
const lifeOf = (st: State, g: number) => drawLife(st, COOKPOT.life * COOKPOT.grades[g]);
// (the draw itself, for ware of any mean life: sim/crockery's too)
function drawLife(st: State, mean: number) {
  let s = 0;
  for (let i = 0; i < COOKPOT.shape; i++) s -= Math.log(1 - rnd(st.rng.breakage));
  return (s * mean) / COOKPOT.shape;
}
function useNew(st: State, hh: Household, grade: number, from = st.t) {
  hh.cookpot = { kind: 'clay', grade, end: from + lifeOf(st, grade) };
}
// The best spare household hh has is put to use from hour `from`, in the broken pot's place
function useSpare(st: State, hh: Household, from: number) {
  const grade = Stores.bestGrade(hh, 'cookpot');
  Stores.take(st, hh, 'cookpot', 1, { kind: 'breakpots', grade });
  useNew(st, hh, grade, from);
}
// The pot household hh cooks in now, or null (read in closed form: a pot past its end has broken; its best spare is put to use in its
// place, of the grade its potter made). A household never read starts with a sound pot.
function potInUse(st: State, hh: Household) {
  if (hh.cookpot === undefined) useNew(st, hh, Workmanship.SOUND);
  else if (hh.cookpot === null && spares(hh) >= 1) useSpare(st, hh, st.t); // it cooked improvised and has got a pot since
  while (hh.cookpot && hh.cookpot.end <= st.t) {
    VB.count.cookpotsBroken++;
    if (spares(hh) < 1) hh.cookpot = null;
    else useSpare(st, hh, hh.cookpot.end);
  }
  return hh.cookpot ?? null;
}
VB.counter(
  'cookpotsBroken',
  'Cooking pots broken in use, read in closed form when the pot is next asked for (sim/pottery; VB-2216)',
);
// Other vessels a household cooks in, registered at load by their module (sim/ironpot: the iron pot, VB-2229): `has`: whether household hh
// has one (read with no change), `settle`: a worn one taken out and the next put to use. With one it has a pot whatever its clay ones do.
type Vessel = {
  has: (st: State, hh: Household) => boolean;
  settle: (st: State, hh: Household) => boolean;
};
const VESSELS: Vessel[] = [];
function cooksIn(v: Vessel) {
  Rules.atLoad();
  VESSELS.push(v);
}
const hasVessel = (st: State, hh: Household) => VESSELS.some((v) => v.has(st, hh));
// Whether household hh cooks its meal in a pot now, every vessel settled
function cooking(st: State, hh: Household) {
  potInUse(st, hh);
  for (const v of VESSELS) v.settle(st, hh);
  return hasPot(st, hh);
}
// Whether household hh has a pot to cook in now, read with no draw and no change (a pot past its end has broken; a spare would take its
// place; a household never read has its start's pot). The heads' reviews, the need and the page read it; the cooking and the firing
// settle the pot with potInUse.
const hasPot = (st: State, hh: Household) =>
  hasVessel(st, hh) || hh.cookpot === undefined || (hh.cookpot !== null && hh.cookpot.end > st.t) || spares(hh) >= 1;
// Whether household hh has no cooking pot and cooks improvised (design.md, The cooking pot).
const improvised = (st: State, hh: Household) => !hasPot(st, hh);
// Whether the clay pot in use is whole
const clayWhole = (st: State, hh: Household) =>
  hh.cookpot === undefined || (hh.cookpot !== null && hh.cookpot.end > st.t);
// The clay cooking pots household hh means to have: one in use and COOKPOT.spare besides; with a vessel that lasts none new, only the one it still has
const potsDue = (st: State, hh: Household) => (hasVessel(st, hh) ? (clayWhole(st, hh) ? 1 : 0) : 1 + COOKPOT.spare);
// The cooking pots household hh lacks: one in use and COOKPOT.spare besides, less what it holds.
// The pot in use (unbroken, or the start's) and the spares; read with no change: a broken pot's spare takes its place, the same count.
function potsHeld(st: State, hh: Household) {
  return (clayWhole(st, hh) ? 1 : 0) + spares(hh);
}
const potsLacking = (st: State, hh: Household) => Math.max(0, potsDue(st, hh) - potsHeld(st, hh));
// The cooking pots household hh holds, the one in use with its spares, and the most it may hold: its head's target (sim/targets: its
// own need, one in use and a spare, and beyond it what the head reckons it can place of the asks it read, sim/asks: Kim, 21 Dec, a
// household with clay fires for sale).
const potsToFire = (st: State, hh: Household) => Math.max(0, Targets.target(st, hh, 'cookpot') - potsHeld(st, hh));
const wants = (st: State, hh: Household) => held(hh) < POTS.want || potsToFire(st, hh) > 0;
// What a day with a cooking pot saves household hh, in rations: the food improvised cooking wastes (its meals go COOKPOT.waste as far).
// The longer hours and the lost variety are not counted yet: a floor, not the whole (design.md, A pot's grade and worth).
function daySaving(st: State, hh: Household) {
  let need = 0; // the household's day of food, as sim/hunger's dailyNeed (a later module than this one)
  for (const id of hh.members) {
    const p = st.pawns[id];
    if (p.died === null) need += rationOf(st, p);
  }
  return need * (1 / COOKPOT.waste - 1);
}
// A cooking pot's worth to household hh, by what it saves (Kim, 21 Dec): the pot in use, its mean life in days times a day's saving (a
// sound clay pot: a game year of meals cooked in a pot); a spare beyond it, custom's worth, since it saves only the days between a break
// and the next pot (tests/cookpot.js; the model in project files cooking-pots/: a day or two a year).
const potWorth = (st: State, hh: Household, slot: number) =>
  slot === 0 ? (COOKPOT.life / DAY) * daySaving(st, hh) : Norms.norm('worth', 'cookpot');
// The cooking pot's need term (the rule sim/foodneed declares): the pots that fill a household's lack, the pot in use first, each at
// what it saves; beyond its lack a pot is worth nothing to it. So a household with no pot pays most, at the fair, at a
// door, or as a gift, and one with clay fires its own.
Rules.contribute({
  rule: 'need',
  source: 'sim/pottery',
  key: 'cookpot',
  label: 'Cooking pots, for the meals',
  tunables: ['COOKPOT.life', 'COOKPOT.waste', 'COOKPOT.spare'],
  value: (st: State, c: NeedCtx) => {
    if (!c.good) throw new Error('need of cooking pots read without a good');
    if (c.good.id !== 'cookpot' || !c.hh) return 0;
    const has = potsHeld(st, c.hh),
      due = potsDue(st, c.hh),
      to = Math.max(0, has + c.n);
    let v = 0;
    for (let i = Math.min(has, to); i < Math.min(due, Math.max(has, to)); i++) v += potWorth(st, c.hh, i);
    return c.n >= 0 ? v : -v;
  },
});
// What a vessel that lasts saves household hh a year, in rations: the clay pot it wears out, at the hours it takes to fire where its ground
// has clay, else at custom's worth and COOKPOT.without of a year of what improvised cooking wastes (VB-2229; Proposed)
function clayYear(st: State, hh: Household) {
  const f = hh.farmstead === null ? null : st.farmsteads[hh.farmstead],
    pots = YEAR / COOKPOT.life,
    custom = Norms.norm('worth', 'cookpot');
  if (f && inReach(hh, f, 'clay')) return pots * Math.min(custom, pieceHours(st, hh, 1) * landRate());
  return pots * custom + COOKPOT.without * (YEAR / DAY) * daySaving(st, hh);
}
// A pot's worth by its grade, against a sound one: as many meals as it lasts (Kim, 21 Dec: the price follows what it saves)
const worthOfGrade = (g: number) => COOKPOT.grades[g];
// What household hh's best hand at pottery makes is worth on average, against a sound piece: whom an asker orders from (sim/asks); `lift`:
// the skill its wheel adds (its farm's pottery)
const liftOf = (st: State, hh: Household) =>
  hh.farmstead !== null && workshop(st, st.farmsteads[hh.farmstead]) ? POTTERY.lift : 0;
function bestHand(st: State, hh: Household, lift = liftOf(st, hh)) {
  let top = 0;
  for (const id of hh.members)
    if (isHand(st, st.pawns[id]))
      top = Math.max(top, Workmanship.meanAt(Workmanship.skillFor(st, id, 'pottery') + lift, worthOfGrade));
  return top;
}
// The hours n pieces take household hh to make, their stuffs brought home with them: at its pottery a full kiln's share of the firing, the
// clay and the wood; at the pit a load of clay and a unit of wood (POTS.wood) for POTS.load pieces
function pieceHours(st: State, hh: Household, n: number) {
  const f = hh.farmstead === null ? null : st.farmsteads[hh.farmstead],
    kiln = workshop(st, f);
  return (
    n / pace(st, f) +
    (n / (kiln ? POTTERY.pack : POTS.load)) * clayHours(st, hh) +
    (n / (kiln ? POTTERY.pieces : POTS.load)) * POTS.wood
  );
}
// The loads of clay household hh may fire: none of what its plans hold back, nor of what it keeps for a thing that
// lasts (sim/dig clayKept)
const clayToFire = (st: State, hh: Household) =>
  Math.min(Stores.freeOf(st, hh, 'clay'), Stores.heldOf(hh, 'clay') - clayKept(st, hh));
const canFire = (st: State, hh: Household) =>
  Stores.heldOf(hh, 'clay') - clayKept(st, hh) >= 1 && Stores.freeOf(st, hh, 'wood') >= 1;
// What a firing goes without (sim/targets lacks)
const firingLacks = (st: State, hh: Household) =>
  Targets.short([
    { good: 'clay', need: 1, have: Stores.heldOf(hh, 'clay') - clayKept(st, hh) },
    { good: 'wood', need: 1, have: Stores.freeOf(st, hh, 'wood') },
  ]);
// The part of household hh's grain loss the pots save: POTS.save by the share of its store they cover (POTS.per rations a pot), 0 to POTS.save.
function saved(st: State, hh: Household) {
  const n = held(hh);
  if (n <= 0) return 0;
  const grain = Stores.grainOf(hh);
  return grain > 0 ? POTS.save * Math.min(1, (n * POTS.per) / grain) : POTS.save;
}
// A firing done: a load of clay and one of wood taken, POTS.load pots put in the store; none if either was used meanwhile.
// A firing shares its pieces between cooking pots and store crocks by what the household lacks, cooking pots first (VB-2216); each
// cooking pot's grade is drawn by its maker `by`'s skill at pottery (none named: sound), and a household with no pot puts one to use.
function fired(st: State, hh: Household, by: number | null = null) {
  if (!canFire(st, hh)) return 0;
  Stores.take(st, hh, 'clay', 1, 'fire');
  Stores.take(st, hh, 'wood', 1, 'fire');
  potInUse(st, hh); // settled before the pieces are shared
  const cook = Math.min(POTS.load, cookpotsWanted(st, hh));
  potsMade(st, hh, cook, by);
  return cook + Stores.put(st, hh, 'pot', POTS.load - cook, 'fire');
}
// The cooking pots a firing of household hh is wanted to give, its pot in use settled
const cookpotsWanted = (st: State, hh: Household) => Math.max(improvised(st, hh) ? 1 : 0, potsToFire(st, hh));
// n cooking pots made by `by`, the first put to use where there is none; `lift`: the wheel's (sim/potter)
function potsMade(st: State, hh: Household, n: number, by: number | null, lift = 0) {
  for (let i = 0; i < n; i++) {
    const g = by === null ? Workmanship.SOUND : Workmanship.draw(st, by, 'pottery', lift);
    if (hh.cookpot === null) useNew(st, hh, g);
    else if (hh.cookpot) Stores.put(st, hh, 'cookpot', 1, { kind: 'fire', grade: g });
  }
}
// The year's breakage, every live household: POTS.breakage of its pots, rounded up (a lone pot breaks in the end).
function breakAll(st: State) {
  if (st.liveHouseholds === undefined) throw new Error('breakAll: st.liveHouseholds is not set');
  for (const id of st.liveHouseholds) {
    const hh = st.households[id],
      n = held(hh);
    if (!hh.dissolved && n > 0)
      Stores.take(st, hh, 'pot', Math.min(n, Math.ceil(n * POTS.breakage - 1e-9)), 'breakpots');
  }
}
// Pots as a good of the fair (a keeping ware; custom's worth in sim/norms: 3 rations). Not eaten.
Goods.declareGood({
  id: 'pot',
  kind: 'pot',
  store: 'goods',
  whole: true,
  class: 'wares',
  unit: 'pot',
  quantum: 1,
  lump: 'pot',
  rations: 0,
  weight: 1,
  perish: null,
  keeping: true,
});
// The cooking pot's spares as a good of the fair (VB-2216): custom's worth in sim/norms, but no keeping ware: a clay pot
// breaks, so nobody takes one it does not need to pass on (as money, pots gathered with a few while half the households had none). Not eaten.
Goods.declareGood({
  id: 'cookpot',
  kind: 'cookpot',
  whole: true,
  class: 'wares',
  unit: 'pot',
  quantum: 1,
  lump: 'pot',
  rations: 0,
  weight: 1,
  perish: null,
  keeping: false,
});
// The cooking pot as a made good (VB-698's registry): its need one in use and COOKPOT.spare besides; beyond it, where the household's
// digging ground has clay (as last searched, sim/dig: a ground not yet searched is taken to have it), the pots its spare hours fire, a
// firing's hours for POTS.load pieces. So a household with no clay asks for pots (sim/asks), and a head with clay that is asked
// fires beyond its own need for its dealer to carry to the fair (Kim, 21 Dec).
Targets.made({
  good: 'cookpot',
  unit: 'pot',
  whole: true,
  need: potsDue,
  most: (st: State, hh: Household, f: Farmstead | null, spare: number) =>
    f && inReach(hh, f, 'clay') ? Math.floor(spare * pace(st, f)) : 0,
  held: (st: State, hh: Household) => potsHeld(st, hh),
  skilled: (st: State, hh: Household) => bestHand(st, hh),
  gradeWorth: worthOfGrade,
  lacks: firingLacks,
  hours: (st: State, hh: Household) => pieceHours(st, hh, 1),
  waits: COOKPOT.spare,
  spare: {
    kind: 'fire', // the firing alone, where it has clay: the clay is dug and the wood cut for their own targets
    hours: (st: State, hh: Household, lack: number) => {
      const f = hh.farmstead === null ? null : st.farmsteads[hh.farmstead];
      return f && (inReach(hh, f, 'clay') || canFire(st, hh)) ? lack / pace(st, f) : 0;
    },
  },
});
// A firing's urgency for the job's household: the first pot is no side craft (VB-2227)
const fireUrgency = (st: State, j: Job) => (improvised(st, st.households[j.farm.household]) ? POTS.bare : POTS.urgency);
const KINDS: Record<string, JobKind> = {
  fire: kind({
    words: {
      verb: 'Firing pots',
      go: 'Going to the firing pit',
      name: 'Fire pots',
      label: 'Pots',
    },
    where: {
      at: ['farm'],
      needs: ['clay', 'firewood'],
      gives: ['pots', 'cookpot'],
      anim: 'pitfire',
      spot: onTile('kiln'),
    },
    work: {
      hours: POTS.hours,
      hands: 1,
      type: 'upkeep',
      craft: 'pottery',
    },
    find: {
      // while the household holds a load of clay and one of wood and fewer than POTS.want pots, and has no pottery (sim/potter's firing)
      available: (st: State, hh: Household, f: Farmstead, c: Cal, post) => {
        if (wants(st, hh) && canFire(st, hh) && !workshop(st, f)) post(`fire:h${hh.id}`, f.house, { farm: f });
      },
    },
    value: {
      urgency: fireUrgency,
      orders: () => ['cookpot'],
    },
    ends: {
      done: (st: State, j: Job, hh: Household, c: Cal, by?: number) => {
        fired(st, hh, by ?? null);
      },
    },
  }),
};
jobs('sim/pottery', KINDS, { fire: [740, ['farmAfterPlans', 340]] });
// ---- the pot on the road (Kim, 22 Dec 2026: travellers cook; a spare pot goes along, never the one in use; a clay pot may break) ----
// A ration of grain cooked on the road feeds a ration in a pot, COOKPOT.waste of one on the fire with none (as a meal improvised at home).
Road.cooksOnRoad((pot) => (pot ? 1 : COOKPOT.waste));
// A clay pot packed: the best spare of a household whose pot in use is settled first (a broken one's spare takes its place before any is
// lent); on the road it breaks with its use, a day's cooking at the chance a day of its grade's mean life in use.
Road.packsPot({
  good: 'cookpot',
  lend: (st, hh) => {
    if (hh.cookpot !== undefined) potInUse(st, hh);
    if (spares(hh) < 1) return null;
    const grade = Stores.bestGrade(hh, 'cookpot');
    Stores.take(st, hh, 'cookpot', 1, { kind: 'away', grade });
    return { good: 'cookpot', grade };
  },
  back: (st, hh, pot) => {
    Stores.put(st, hh, 'cookpot', 1, { kind: 'away', grade: pot.grade });
  },
  breaks: (st, pot) => rnd(st.rng.breakage) < DAY / (COOKPOT.life * COOKPOT.grades[pot.grade]),
});
// The cooking pot as the page reads it (page/ui2cookpot): the played household's pot, its spares and whether it may fire.
function cookpotView(st: State, hhId: number) {
  const hh = st.households[hhId];
  if (!hh) return null;
  const p = hh.cookpot && hh.cookpot.end > st.t ? hh.cookpot : null,
    inUse = hasPot(st, hh);
  return {
    inUse,
    lasting: hasVessel(st, hh),
    grade: p ? p.grade : inUse ? 1 : -1,
    spares: Math.max(0, potsHeld(st, hh) - 1),
    lacking: potsLacking(st, hh),
    canFire: canFire(st, hh),
  };
}
const X_PAGE = ['cookpotView'] as const;
export {
  X_PAGE as PAGE,
  cookpotView,
  potsHeld,
  potsToFire,
  POTS,
  COOKPOT,
  POTTERY,
  workshop,
  pace,
  liftOf,
  cookpotsWanted,
  fireUrgency,
  cooksIn,
  cooking,
  clayYear,
  hasPot,
  potsMade,
  KINDS,
  saved,
  fired,
  breakAll,
  wants,
  potInUse,
  improvised,
  potsLacking,
  lifeOf,
  drawLife,
  bestHand,
  worthOfGrade,
  pieceHours,
  canFire,
  firingLacks,
  clayToFire,
};

// @sys sim/stonewalls [material]: walls of stone laid in clay (VB-370), a part of a building as the tile roof is of the house: the timber walls of any
// building standing at a farm (its house, its barn, byre and storehouse, its smithy and pottery) taken down and laid anew in stone
// Design: design.md, Goods, production and animals (The houses: size and parts). Kim, 27 Dec 2026: "All buildings should be available in
// stone and be more prestigious". The stone comes home by the household's building step, as a foundation's does (sim/building stoneWork).
import type { JobKind } from './kinds.ts';
import type { Household, State, Job, Farmstead, Village } from '../types.ts';
import type { Cal } from './rules.ts';
import { SEASON_DAYS } from './rules.ts';
import { onTile } from '../world/grid.ts';
import * as Stores from './stores.ts';
import * as Finery from './finery.ts';
import * as Projects from './projects.ts';
import * as Records from './facilityrecords.ts';
import { HOUSE, onStone, walled, wallHouse } from './house.ts';
import { headTasks } from './steps.ts';
import { landRate } from './crops.ts';
import { log, atFarm } from './records.ts';
import { kind, jobs } from './tasks.ts';

// @state job.wall: of a wallstone job, the building whose walls it lays (of BUILDINGS)
declare module '../types.ts' {
  interface Job {
    wall?: string;
  }
}
// @tunable STONEWALLS (VB-370; Proposed): a row a building: stone, its loads; hours, the laying; gain, the standing of its holder and the spouse
//   while it is whole, by the rule of the house's parts (sim/house HOUSE: 0.05 for 120 rations of work), a load counted 3.5 hours. The
//   house's row holds for a cottage and a farmhouse. `years`: the upkeep and rebuilding a head
//   counts as saved, of so many years (as a barn's in sim/projectmenu MENU.keep); `load`: the hours a load is reckoned at; `slack`: the share
//   of its cost a head left to its own rule counts, as the work falls when the fields are quiet: with it most of a village's farms come to a stone
//   storehouse in fifteen years, and only its richest to a house.
const STONEWALLS = Object.freeze({ years: 5, load: 3.5, slack: 0.85 });
type WallRow = { stone: number; hours: number; gain: number };
const ROWS: Readonly<Record<string, WallRow>> = Object.freeze({
  house: Object.freeze({ stone: 40, hours: 160, gain: 0.12 }),
  hall: Object.freeze({ stone: 90, hours: 300, gain: 0.25 }),
  barn: Object.freeze({ stone: 24, hours: 80, gain: 0.07 }),
  byre: Object.freeze({ stone: 20, hours: 70, gain: 0.06 }),
  storehouse: Object.freeze({ stone: 14, hours: 50, gain: 0.04 }),
  smithy: Object.freeze({ stone: 12, hours: 40, gain: 0.03 }),
  pottery: Object.freeze({ stone: 12, hours: 40, gain: 0.03 }),
});
// @tunable MILLWALLS (VB-2340; Proposed): the stone walls of a village's mill: stone, its loads; hours, the laying; gain, the standing of each holder
//   of the village's farms and of the spouse while it is whole
const MILLWALLS = Object.freeze({ stone: 16, hours: 60, gain: 0.02 });
// The buildings of a farm that may have stone walls: its house, whatever its size, and these beside it
const OUTER = Object.keys(ROWS).filter((k) => k !== 'house' && k !== 'hall');
const BUILDINGS = ['house', ...OUTER];
const LEAST = Math.min(...Object.values(ROWS).map((r) => r.stone));
const rowOf = (f: Farmstead, what: string) => ROWS[what === 'house' && f.rung === 'hall' ? 'hall' : what];
// Whether building `what` of farm f has its walls of stone
const inStone = (st: State, f: Farmstead, what: string) =>
  what === 'house' ? walled(f) : Records.standing(st, f, what)?.walls === 'stone';
// Why the walls of building `what` of farm f cannot be laid in stone now, or null
function wallsWhy(st: State, hh: Household | null, f: Farmstead, what: string) {
  if (!BUILDINGS.includes(what)) return `there is no building ${what} to wall in stone`;
  if (!hh || f.household !== hh.id) return `farm ${f.id} has no household of its own`;
  if (inStone(st, f, what)) return `the ${what} at ${f.name} has walls of stone`;
  if (what !== 'house') return Records.standing(st, f, what) ? null : `${f.name} has no ${what} yet`;
  if (f.rung === 'shelter') return `${f.name} has no cottage yet`;
  return onStone(f) ? null : `the house at ${f.name} does not stand on stone`;
}
// The building the head's plan is to have walled in stone at farm f (sim/upgrade's goal `stonewalls`), or null
const askedOf = (st: State, hh: Household, f: Farmstead) =>
  headTasks(st, hh.id).find((t) => t.key === undefined && t.kind === 'stonewalls' && t.site === f.house)?.what ?? null;
// What stone walls save over STONEWALLS.years, in hours: half the building's mending, and most of its rebuildings
function saves(f: Farmstead, what: string) {
  if (what === 'house') return ((STONEWALLS.years * HOUSE.wearWalls) / HOUSE.raise) * HOUSE.hours;
  const F = Records.FACILITY[what],
    build = F.stages.reduce((n, s) => n + s.hours + 2 * (s.timber ?? 0), 0);
  return (
    STONEWALLS.years *
    ((F.wear ?? 0) * (F.upkeep ?? 0) * (1 - Records.WALLED.wear) +
      (build / Records.livesOf(what)) * (1 - Records.WALLED.lasts))
  );
}
// What stone walls on building `what` are worth to household hh, in rations by its head's reckoning, and what they cost, less the stone home
const worth = (st: State, hh: Household, f: Farmstead, what: string) =>
  (Finery.prideOf(st, hh) * rowOf(f, what).gain) / Finery.FINERY.standing + saves(f, what) * landRate();
const cost = (hh: Household, f: Farmstead, what: string) => {
  const R = rowOf(f, what);
  return (R.hours + Math.max(0, R.stone - Stores.heldOf(hh, 'stone')) * STONEWALLS.load) * landRate();
};
// The building household hh means to wall in stone next, or null: its head's plan says which; or, left to its own rule, a well-off head
// takes the one worth most for its cost, where it is worth more than it costs. With a quarter of its stone home it goes on while a year's
// grain is left. It begins none beside another large project.
function next(st: State, hh: Household): string | null {
  const f = hh.farmstead === null ? null : st.farmsteads[hh.farmstead];
  if (!f || f.household !== hh.id || f.rung === 'shelter') return null;
  const asked = askedOf(st, hh, f);
  if (asked !== null) return wallsWhy(st, hh, f, asked) === null ? asked : null;
  if (hh.holder === null || Projects.heldOff(st, hh.id) || !Finery.wellOff(st, hh, true)) return null;
  const heap = Stores.heldOf(hh, 'stone'),
    rich = Finery.wellOff(st, hh) && !Projects.ownOf(st, hh.id);
  let best: string | null = null,
    most = 1;
  for (const what of BUILDINGS) {
    if (wallsWhy(st, hh, f, what) !== null || !(rich || heap >= rowOf(f, what).stone / 4)) continue;
    const r = worth(st, hh, f, what) / (STONEWALLS.slack * cost(hh, f, what));
    if (r > most) [best, most] = [what, r];
  }
  return best;
}
// The loads of stone still to bring home for the walls household hh means to lay; 0 for none
function stoneShort(st: State, hh: Household, f: Farmstead) {
  const what = next(st, hh);
  return what === null ? 0 : Math.max(0, rowOf(f, what).stone - Stores.heldOf(hh, 'stone'));
}
const key = (f: Farmstead, what: string) => `wallstone:f${f.id}.${what}`;
// The slack of the year, when a head left to its own rule lays them (as a roof of tiles, sim/roof)
const slack = (c: Cal) => (c.season === 1 && c.sday < SEASON_DAYS / 2) || c.season === 3;
// The walls laid: the stone off the heap, the building whole
function laid(st: State, f: Farmstead, hh: Household, what: string) {
  const { stone } = rowOf(f, what);
  if (wallsWhy(st, hh, f, what) !== null || Stores.heldOf(hh, 'stone') < stone - 1e-9) return;
  Stores.take(st, hh, 'stone', stone, 'stonewalls');
  const fac = what === 'house' ? null : Records.standing(st, f, what);
  if (fac) Records.wallIn(st, fac);
  else wallHouse(st, f);
  st.biomeDirty.add(f.house);
  st.farmDirty.add(f.id);
  log(st, `The ${what} at ${f.name} has walls of stone.`, { kind: 'cottage', ...atFarm(f) });
}
// The standing the holder of farm f and the spouse have of its outbuildings of stone (the house's is in its own term, sim/house)
function yardTerm(st: State, f: Farmstead) {
  let sum = 0;
  for (const what of OUTER)
    if (inStone(st, f, what)) sum += ROWS[what].gain * Records.soundness(st, Records.standing(st, f, what)!);
  return sum;
}
// The standing each holder of a farm of village v and the spouse have of the village's mill of stone (sim/mill), as it is kept
const MILL_KINDS = ['mill', 'windmill'];
function millTerm(st: State, v: Village) {
  const fac = Records.stoneOf(st, { type: 'village', id: v.id }, MILL_KINDS);
  return fac === null ? 0 : MILLWALLS.gain * Records.soundness(st, fac);
}
const KINDS: Record<string, JobKind> = {
  wallstone: kind({
    words: {
      verb: 'Laying stone walls',
      go: 'Going to lay the stone walls',
      name: 'Lay the stone walls',
      label: 'Stone walls',
    },
    where: {
      at: ['house'],
      needs: ['stone'],
      gives: ['house'],
      anim: 'heave',
      spot: onTile('foundation'),
    },
    work: {
      hours: ROWS.house.hours,
      hands: 3,
      type: 'upkeep',
      craft: 'building',
    },
    find: {
      // once its stone is home: when the head's plan says, else in the slack
      available: (st: State, hh: Household, f: Farmstead, c: Cal, post) => {
        const heap = Stores.heldOf(hh, 'stone');
        if (heap < LEAST - 1e-9 || !(slack(c) || askedOf(st, hh, f) !== null)) return;
        const what = next(st, hh);
        if (what === null || heap < rowOf(f, what).stone - 1e-9) return;
        post(key(f, what), f.house, { farm: f, wall: what, hours: rowOf(f, what).hours });
      },
    },
    value: {
      urgency: (st: State, j: Job, c: Cal, U: Record<string, number>) => U.repair,
    },
    ends: {
      done: (st: State, j: Job, hh: Household) => laid(st, j.farm, hh, j.wall!),
    },
  }),
};
jobs('sim/stonewalls', KINDS, { wallstone: [787, ['farmAfterPlans', 397]] });
export {
  STONEWALLS,
  MILLWALLS,
  ROWS,
  BUILDINGS,
  OUTER,
  KINDS,
  rowOf,
  inStone,
  wallsWhy,
  askedOf,
  next,
  worth,
  cost,
  stoneShort,
  laid,
  yardTerm,
  millTerm,
  key,
};

// @sys sim/tilery [material]: the tile kiln (VB-368): a potter's second kiln, larger and hotter than the pottery's, where clay is fired into
// roof tiles for the houses of neighbours who order them, and for its own
// Design: design.md, Goods, production and animals (Brick, tiles and lime: Decided, 11 Nov; When a workshop is worth building). Tiles only
// (Kim, 26 Dec 2026: "start with roof tiles"): brick and lime wait. A tile has no grade: it is a material a house is built of.
import type { JobKind } from './kinds.ts';
import type { Household, State, Job, Farmstead } from '../types.ts';
import type { Cal } from './rules.ts';
import { onTile } from '../world/grid.ts';
import * as Rules from './registry.ts';
import * as Goods from './goods.ts';
import * as Stores from './stores.ts';
import * as Targets from './targets.ts';
import * as Norms from './norms.ts';
import * as Records from './facilityrecords.ts';
import * as Pottery from './pottery.ts';
import * as Roof from './roof.ts';
import { DIG, found, inReach } from './dig.ts';
import { declareWorkshop, unserved } from './workshops.ts';
import { kind, jobs } from './tasks.ts';

// @tunable TILERY (VB-368; Proposed): the kiln, raised in one stage of `hours` taking `stone` loads (its wear and upkeep: its row of
//   sim/belongings, as the pottery's); `lot`, the loads a back carries, the most a roof is ordered in at a time (sim/asks carried); a firing
//   holds up to `loads` of tiles, in `base` hours and `per` a load, of `clay` loads and `wood` units a load of tiles (four loads: 16 hours,
//   6 of clay, 8 of wood).
const TILERY = Object.freeze({
  hours: 30,
  stone: 6,
  loads: 4,
  lot: 2,
  base: 4,
  per: 3,
  clay: 1.5,
  wood: 2,
});
const GOOD = Roof.GOOD;
const hoursOf = (n: number) => TILERY.base + TILERY.per * n;
// The hours a load of tiles takes a potter, its clay's digging with it, fired a back load at a time as it is ordered
const loadHours = (lot = TILERY.lot) => hoursOf(lot) / lot + TILERY.clay * DIG.hours;
const kilnOf = (st: State, f: Farmstead | null) => !!f && !!Records.standing(st, f, 'tilekiln');
Goods.declareGood({
  id: GOOD,
  kind: GOOD,
  store: 'goods',
  whole: true,
  class: 'wares',
  unit: 'load',
  quantum: 1,
  lump: 'load',
  rations: 0,
  weight: 30, // two loads to a back, with room left (TILERY.lot, FAIR.room)
  perish: null,
  keeping: false,
}); // nobody takes tiles it does not mean to lay
const held = (hh: Household) => Stores.heldOf(hh, GOOD);
Targets.made({
  good: GOOD,
  unit: 'load',
  whole: true,
  need: (st: State, hh: Household) => (Roof.wants(st, hh) ? Roof.ROOF.tiles : 0),
  most: (st: State, hh: Household, f: Farmstead | null, spare: number) =>
    f && kilnOf(st, f) && inReach(hh, f, 'clay') ? Math.floor(spare / loadHours()) : 0,
  held: (st: State, hh: Household) => held(hh),
  anyDay: true, // a kiln is fired in any season
  wish: () => true, // the turf roof keeps the rain out
});
// The need term (the rule sim/foodneed declares): each load of the tiles it lacks at its part of what the roof is worth to its head
Rules.contribute({
  rule: 'need',
  source: 'sim/tilery',
  key: GOOD,
  label: 'Tiles, for the roof',
  tunables: ['ROOF.tiles', 'HOUSE.gain', 'FINERY.pride'],
  value: Targets.lackWorth(GOOD, held, (st: State, hh: Household) =>
    Math.max(Norms.norm('worth', GOOD), Roof.worth(st, hh) / Roof.ROOF.tiles),
  ),
});
// ---- the kiln ----
// What it brings: the loads its own household lacks and those of the roofs neighbours ask for that no potter has taken on, once each, less
// their wood. A roof is asked for a back load at a time, and all of it counts. Only a farm with a pottery and clay of its own takes it up,
// and thinks of it only among the best potters about.
const potterAt = (st: State, hh: Household) =>
  hh.farmstead !== null && Pottery.workshop(st, st.farmsteads[hh.farmstead]) && found(st, hh, 'clay');
declareWorkshop({
  what: 'tilekiln',
  name: 'tile kiln',
  hours: TILERY.hours,
  takes: { stone: TILERY.stone },
  can: ['tilefire'],
  craft: 'pottery',
  rival: potterAt,
  ready: potterAt,
  brings: (st: State, hh: Household) => {
    const lack = Math.max(0, Targets.need(st, hh, GOOD) - held(hh)),
      ask = unserved(st, hh, GOOD),
      roofs = Roof.ROOF.tiles / TILERY.lot,
      wood = (TILERY.wood * Norms.norm('worth', 'wood')) / st.ECON.woodPerTrip,
      n = lack + ask.n * roofs;
    return {
      saves: 0,
      paid: 0,
      hours: 0,
      once: Math.max(0, lack * Norms.norm('worth', GOOD) + ask.pay * roofs - n * wood),
    };
  },
});
// The loads of tiles household hh's clay and wood go to, `n` at most
const goesTo = (st: State, hh: Household, n: number) =>
  Math.max(
    0,
    Math.floor(
      Math.min(n, Pottery.clayToFire(st, hh) / TILERY.clay, Stores.freeOf(st, hh, 'wood') / TILERY.wood) + 1e-9,
    ),
  );
// The loads its next firing gives: what it lacks of its target, one kiln full at most
const batch = (st: State, hh: Household) =>
  goesTo(st, hh, Math.min(TILERY.loads, Math.ceil(Targets.target(st, hh, GOOD) - held(hh) - 1e-9)));
// A firing done: its clay and wood taken and its tiles in the store, the loads its hours were for: those of an order withdrawn while the
// kiln burnt are kept for the next
function fired(st: State, hh: Household, j: Pick<Job, 'hours'>) {
  const most = j.hours === undefined ? TILERY.loads : Math.round((j.hours - TILERY.base) / TILERY.per),
    n = goesTo(st, hh, most);
  if (n <= 0) return 0;
  Stores.take(st, hh, 'clay', Math.ceil(n * TILERY.clay - 1e-9), 'tilefire');
  Stores.take(st, hh, 'wood', n * TILERY.wood, 'tilefire');
  return Stores.put(st, hh, GOOD, n, 'tilefire');
}
const KINDS: Record<string, JobKind> = {
  tilefire: kind({
    words: {
      verb: 'Moulding and firing roof tiles',
      go: 'Going to the tile kiln',
      name: 'Fire roof tiles',
      label: 'The tile kiln',
    },
    where: {
      at: ['farm'],
      needs: ['clay', 'firewood'],
      gives: ['rooftile'],
      anim: 'stoke',
      spot: onTile('kiln'),
    },
    work: {
      hours: hoursOf(TILERY.loads),
      hands: 1,
      type: 'upkeep',
      craft: 'pottery',
    },
    find: {
      // at a farm whose tile kiln stands, while tiles are wanted, for its own roof or to order; the pots that are short come first
      available: (st: State, hh: Household, f: Farmstead, c: Cal, post) => {
        if (!kilnOf(st, f) || Pottery.improvised(st, hh)) return;
        const n = batch(st, hh);
        if (n > 0) post(`tilefire:h${hh.id}`, f.house, { farm: f, hours: hoursOf(n) });
      },
    },
    value: {
      urgency: () => Pottery.POTS.urgency,
      orders: () => [GOOD],
    },
    ends: {
      done: (st: State, j: Job, hh: Household) => {
        fired(st, hh, j);
      },
    },
  }),
};
jobs('sim/tilery', KINDS, { tilefire: [747, ['farmAfterPlans', 347]] });
export { TILERY, KINDS, hoursOf, loadHours, batch, fired };

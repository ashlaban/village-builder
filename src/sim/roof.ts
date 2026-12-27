// @sys sim/roof [material]: the tile roof (VB-369), a part of the main building as its stone foundation is: farmstead.roof, laid of tiles a
// potter fires to order (sim/tilery) on a house of any rung from the cottage up, and kept when the house is built up
// Design: design.md, Goods, production and animals (The houses: size and parts; Brick, tiles and lime; Finer local goods). Kim, 26 Dec 2026:
// "start with roof tiles for standing". The turf roof is every house's own; a well-off head lays tiles for the standing they show.
import type { JobKind } from './kinds.ts';
import type { Household, State, Job, Farmstead } from '../types.ts';
import type { Cal } from './rules.ts';
import { SEASON_DAYS, BUILD } from './rules.ts';
import { onTile } from '../world/grid.ts';
import * as Stores from './stores.ts';
import * as Norms from './norms.ts';
import * as Finery from './finery.ts';
import * as Projects from './projects.ts';
import * as Records from './facilityrecords.ts';
import { HOUSE, tiled, layTiles, newRoof, roofNow, houseStructure } from './house.ts';
import { headTasks } from './steps.ts';
import { landRate } from './crops.ts';
import { log, atFarm } from './records.ts';
import { heldFarms } from './ownership.ts';
import { REBUILD } from './rebuild.ts';
import { kind, jobs } from './tasks.ts';

// @tunable ROOF (VB-369; Proposed): tiles, the loads a house takes; hours, the work of laying them; years, those over which a head counts
//   the mending it saves (a generation); due, the life left under which a worn roof is laid anew in the slack of the year
//   (sim/house roofNow: a year or two before a turf roof is worn out). What it gives the house is sim/house's (HOUSE.gain.tile, HOUSE.wearTile).
const ROOF = Object.freeze({ tiles: 6, hours: 30, years: 30, due: 0.05 });
const GOOD = 'rooftile';
// Whether the head's plan holds the task of laying the roof of farm f's house (sim/upgrade's goal `tileroof`)
const asked = (st: State, hh: Household, f: Farmstead) =>
  headTasks(st, hh.id).some((t) => t.key === undefined && t.kind === 'tileroof' && t.site === f.house);
// Household hh's open ask for tiles, if any, and whether a potter has taken it as an order
// @reads st.asks, agent.maker: the open orders and whom each is ordered from (sim/asks, loaded after this module)
const askedFor = (st: State, hh: Household) => (st.asks?.open[GOOD] || []).find((a) => a.household === hh.id);
const waiting = (st: State, hh: Household) => (askedFor(st, hh)?.maker ?? null) !== null;
// What a tile roof is worth to household hh, in rations by its head's reckoning: the standing at its pride, and the mending it saves
const worth = (st: State, hh: Household) =>
  (Finery.prideOf(st, hh) * HOUSE.gain.tile) / Finery.FINERY.standing +
  ((ROOF.years * HOUSE.wearTile) / HOUSE.raise) * HOUSE.hours * landRate();
// What it costs: the tiles at custom's worth, and the laying, unless the old roof must be laid anew anyway
const cost = (st: State, f: Farmstead) =>
  ROOF.tiles * Norms.norm('worth', GOOD) + (roofNow(st, f) < ROOF.due ? 0 : ROOF.hours * landRate());
// Whether household hh means to have a tile roof: its head's plan says so, or, left to its own rule, it is well off and the roof worth
// more to it than it costs. One begun, with tiles ordered or home, is gone on with while a year's grain is left.
function wants(st: State, hh: Household) {
  const f = hh.farmstead === null ? null : st.farmsteads[hh.farmstead];
  if (!f || f.household !== hh.id || f.rung === 'shelter' || tiled(f)) return false;
  if (asked(st, hh, f)) return true;
  if (hh.holder === null || Projects.heldOff(st, hh.id)) return false;
  // (tiles home are no sign of it in a potter's store)
  const begun = waiting(st, hh) || (Stores.heldOf(hh, GOOD) > 0 && !Records.standing(st, f, 'tilekiln'));
  return Finery.wellOff(st, hh, begun) && (begun || worth(st, hh) > cost(st, f));
}
// Why farm f's house cannot be given a tile roof now, or null
function roofWhy(st: State, hh: Household | null, f: Farmstead) {
  if (!hh || f.household !== hh.id) return `farm ${f.id} has no household of its own`;
  if (f.rung === 'shelter') return `${f.name} has no cottage yet`;
  return tiled(f) ? `the house at ${f.name} has a tile roof` : null;
}
const key = (f: Farmstead) => `laytiles:f${f.id}`;
// The slack of the year, when a roof is laid by a head's own rule: before the haymaking and in winter (as a house is raised, sim/building)
const slack = (c: Cal) => (c.season === 1 && c.sday < SEASON_DAYS / 2) || c.season === 3;
// The roof laid: its tiles off the heap
function laid(st: State, f: Farmstead, hh: Household) {
  if (tiled(f) || Stores.heldOf(hh, GOOD) < ROOF.tiles - 1e-9) return;
  Stores.take(st, hh, GOOD, ROOF.tiles, 'layroof');
  layTiles(st, f);
  st.biomeDirty.add(f.house);
  st.farmDirty.add(f.id);
  log(st, `The house at ${f.name} has a roof of tiles.`, { kind: 'cottage', ...atFarm(f) });
}
// The work of laying farm f's roof anew: the roof's hours of its own building (a cottage's, a farmhouse's), the bark and turf cut with it
const newHours = (f: Farmstead) =>
  f.rung === 'hall'
    ? BUILD.greatHouse.hours[2]
    : f.rung === 'timber'
      ? BUILD.timberHouse.hours[1]
      : BUILD.house.cottage.roof;
// Whether the roof of farm f's house is to be laid anew now: worn out, or nearly so and it is the slack of the year (`early`); not that
// of a house soon to be rebuilt, roof and all (sim/rebuild)
const worn = (st: State, f: Farmstead, early: boolean) =>
  f.rung !== 'shelter' && roofNow(st, f) <= (early ? ROOF.due : 0) && houseStructure(st, f) >= REBUILD.below;
function laidAnew(st: State, f: Farmstead) {
  newRoof(st, f);
  st.biomeDirty.add(f.house);
  log(st, `The roof of the house at ${f.name} is laid anew.`, { kind: 'cottage', ...atFarm(f) });
}
const KINDS: Record<string, JobKind> = {
  newroof: kind({
    words: {
      verb: 'Laying the roof anew',
      go: 'Going to lay the roof anew',
      name: 'Lay the roof anew',
      label: 'New roof',
    },
    where: {
      at: ['house'],
      needs: [],
      gives: ['house'],
      anim: 'roof',
      spot: onTile('house'),
    },
    work: {
      hours: BUILD.house.cottage.roof,
      hands: 2,
      type: 'upkeep',
      craft: 'building',
    },
    find: {
      // a worn roof of its own, unless tiles are on their way for it; one of a farm it holds in trust once worn out
      available: (st: State, hh: Household, f: Farmstead, c: Cal, post) => {
        if (f.household === hh.id && worn(st, f, slack(c)) && !wants(st, hh))
          post(`newroof:f${f.id}`, f.house, { farm: f, hours: newHours(f) });
        for (const g of heldFarms(st, hh.id))
          if (worn(st, g, false)) post(`newroof:f${g.id}`, g.house, { farm: g, hours: newHours(g) });
      },
    },
    value: {
      urgency: (st: State, j: Job, c: Cal, U: Record<string, number>) => U.repair,
    },
    ends: {
      done: (st: State, j: Job) => laidAnew(st, j.farm),
    },
  }),
  laytiles: kind({
    words: {
      verb: 'Laying a tile roof',
      go: 'Going to lay the tiles',
      name: 'Lay the tile roof',
      label: 'Tile roof',
    },
    where: {
      at: ['house'],
      needs: ['rooftile'],
      gives: ['house'],
      anim: 'roof',
      spot: onTile('house'),
    },
    work: {
      hours: ROOF.hours,
      hands: 2,
      type: 'upkeep',
      craft: 'building',
    },
    find: {
      // once its tiles are home: when the head's plan says, else in the slack
      available: (st: State, hh: Household, f: Farmstead, c: Cal, post) => {
        if (Stores.heldOf(hh, GOOD) < ROOF.tiles - 1e-9 || !(slack(c) || asked(st, hh, f)) || !wants(st, hh)) return;
        post(key(f), f.house, { farm: f });
      },
    },
    value: {
      urgency: (st: State, j: Job, c: Cal, U: Record<string, number>) => U.repair,
    },
    ends: {
      done: (st: State, j: Job, hh: Household) => laid(st, j.farm, hh),
    },
  }),
};
jobs('sim/roof', KINDS, { laytiles: [788, ['farmAfterPlans', 398]], newroof: [789, ['farmAfterPlans', 399]] });
export { ROOF, GOOD, KINDS, wants, worth, cost, asked, askedFor, roofWhy, laid, key };

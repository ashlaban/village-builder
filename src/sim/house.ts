// @sys sim/house [kernel]: a well-kept house (VB-306; VB-419, from sim/rules): a house's condition and how it wears, tar and a stone house,
import type { Household, State, Farmstead } from '../types.ts';
import { YEAR, BOOTH } from './rules.ts';
import { fireSeason, fireToday, fireUse } from './climate.ts';
import { wearOf, lastsOf, upkeepArea, structureWorn } from './belongings.ts';
// The farmstead fields this module owns, declared beside their code (the shared record is src/types.ts's Farmstead; TypeScript merges them).
declare module '../types.ts' {
  interface Farmstead {
    condAt?: number;
    roof?: 'tile';
  }
}
// and the standing its term gives; the room each rung of the main building has, a household over it crowded, and a timber house's
// smaller fire (VB-1664)

// @tunable HOUSE: a well-kept house (VB-306; design.md, Goods of place and side crafts: A well-kept house)
// A farmstead's condition 0..1 (f.condition) is the value at f.condAt (game hours; 0 when never set) for an occupied house, and it wears
// by closed form from then (rule 3: no daily pass), 0.1 a year, 0.067 while tarred (f.tarredUntil, game hours: a barrel lasts 6 years;
// nothing tars a house before VB-301). An empty house, or one held in trust, wears at the same rate (Kim, 1 Dec; VB-2137): the clock only
// turns a derelict farm whose house has fallen below a ruin's mark into a ruin.
// Upkeep is offered under `mendBelow` (a trustee's under `heldMendBelow`); `hours` of work raise it `raise`; standing gains `term`
// (tarred `termTarred`) times the condition.
// A house raised onto a stone foundation (f.grade 'stone', VB-332) wears `wearStone` a year and its term is `termStone`; tar's gain adds on
// either grade (the term's 0.03, wear a third less), so a house on the ground reads as before.
// A tile roof (f.roof 'tile', VB-369; Proposed) takes `wearTile` off what the house wears a year and adds `termTile` to its term, on either
// grade: as much as tar's, so that it is worth its tiles to the wealthiest of a village; at 0.05 up to a quarter of the farms had one in 10 years.
// @state farmstead.roof: 'tile' once a roof of tiles is laid (sim/roof), absent for the turf roof; it goes with the farm and its house, kept
//   when the house is built up or rebuilt, as its foundation is.
// @notstock farmstead.roof: land, buildings and their records (fields, meadows, a site's timber)
const HOUSE = {
  wear: wearOf('house', 'ground'),
  wearTarred: wearOf('house', 'tarred'),
  term: 0.15,
  termTarred: 0.18,
  mendBelow: 0.8,
  heldMendBelow: 0.3, // a trustee mends the house of a farm it holds in trust only below this: when it gets really bad (Kim, 1 Dec)
  hours: 4,
  raise: 0.1,
  tarYears: 6,
  wearStone: wearOf('house', 'stone'),
  termStone: 0.2,
  wearTile: 0.02,
  termTile: 0.03,
};
const onStone = (f: Farmstead) => f.grade === 'stone';
const tiled = (f: Farmstead) => f.roof === 'tile';
// What farm f's house wears a year, untarred: by its grade, less under a roof of tiles
const wearNow = (f: Farmstead) => (onStone(f) ? HOUSE.wearStone : HOUSE.wear) - (tiled(f) ? HOUSE.wearTile : 0);
const houseTarred = (st: State, f: Farmstead) => (f.tarredUntil || 0) > st.t;
function houseCondition(st: State, f: Farmstead) {
  const c = f.condition ?? 1;
  const t0 = f.condAt ?? 0,
    tar = Math.min(st.t, f.tarredUntil || 0),
    tarred = Math.max(0, tar - t0),
    plain = Math.max(0, st.t - t0) - tarred;
  const wear = wearNow(f),
    wearTarred = wear * (HOUSE.wearTarred / HOUSE.wear);
  return Math.max(0, c - (plain * wear + tarred * wearTarred) / YEAR);
}
// Farm f's house structure now (VB-2137 part 2; Kim, 1 Dec): its long life, f.structure at f.condAt (the upkeep's anchor), worn since at
// the house's `lasts` (30 years kept whole on the ground, 100 on stone) times 1 + STRUCTURE.neglect (1 - upkeep): a well-kept house wears
// slower. Closed form over the upkeep's line (its tarred hours first: tar is laid at condAt).
function houseStructure(st: State, f: Farmstead) {
  const c = f.condition ?? 1,
    t0 = f.condAt ?? 0,
    hours = Math.max(0, st.t - t0),
    tarred = Math.max(0, Math.min(st.t, f.tarredUntil || 0) - t0);
  const wear = wearNow(f) / YEAR,
    wearTarred = wear * (HOUSE.wearTarred / HOUSE.wear);
  const area =
    upkeepArea(c, wearTarred, tarred) + upkeepArea(Math.max(0, c - wearTarred * tarred), wear, hours - tarred);
  return structureWorn(f.structure ?? 1, hours, area, lastsOf('house', onStone(f) ? 'stone' : 'ground'));
}
// Farm f's house carried to now: its structure, and its upkeep condition (or `cond`, a mending's), set at this hour; so a change of its
// wear's rate (stone, tar), a mending or its holder's leaving starts from here. The closed forms read the same before and after.
function keepHouse(st: State, f: Farmstead, cond = houseCondition(st, f)) {
  f.structure = houseStructure(st, f);
  f.condition = cond;
  f.condAt = st.t;
}
// Farm f's house given its roof of tiles: its condition carried over at this hour, so that it wears at the tiles' rate from here
function layTiles(st: State, f: Farmstead) {
  keepHouse(st, f);
  f.roof = 'tile';
}
// A house newly built on farm f: whole, both conditions, from now, and not yet tarred.
function newHouse(st: State, f: Farmstead) {
  f.structure = 1;
  f.condition = 1;
  f.condAt = st.t;
  f.tarredUntil = 0; // lint-allow: owner the old walls' tar goes with them (sim/tar)
}
const houseTerm = (st: State, f: Farmstead) =>
  ((onStone(f) ? HOUSE.termStone : HOUSE.term) +
    (tiled(f) ? HOUSE.termTile : 0) +
    (houseTarred(st, f) ? HOUSE.termTarred - HOUSE.term : 0)) *
  houseCondition(st, f);
// @tunable ROOM: the room of the main building (VB-1664; Kim, 24 Nov 2026: "If a household is over housing capacity tenants will
//   receive a mood malus", and "every one should be affected by crowding": every member of a crowded household, sim/mood), read by
//   sim/ladder's RUNGS beside the rungs: the people each rung sleeps without crowding, a shelter's
//   BOOTH.sleeps, a cottage's `cottage` (6: a founders household, two to five, fits it; seed 7 small, 10 years), a timber house's
//   `timber`; and `timberFire`, the day's firewood of a timber house over a cottage's (sim/hunger warmHouse). Starting values.
const ROOM: Record<string, number> = { cottage: 6, timber: 10, timberFire: 0.8 };
// The people farm f's main building sleeps without crowding: none counted in a camp (no house to crowd: the open sky's cold is its
// cost), a shelter's BOOTH.sleeps, else its rung's (f.rung, sim/timberhouse: the timber house; absent, a cottage).
const roomOf = (f: Farmstead) =>
  f.camp === true ? Infinity : f.rung === 'shelter' ? BOOTH.sleeps : ROOM[f.rung || 'cottage'];
// Whether household hh is crowded: more members than the room of its farm's main building. One comparison; allocates nothing.
const crowded = (st: State, hh: Household) =>
  !hh.dissolved && hh.farmstead !== null && hh.members.length > roomOf(st.farmsteads[hh.farmstead]);
// The day's firewood of household hh's hearth over a cottage's: ROOM.timberFire in a timber house, else 1.
const fireOf = (st: State, hh: Household) =>
  hh.farmstead !== null && st.farmsteads[hh.farmstead].rung === 'timber' ? ROOM.timberFire : 1;
// The tile household hh's hearth stands on: its farm's house, else -1 (the world's middle row at sea level, sim/climate tileCurve).
const hearthTile = (st: State, hh: Household) => (hh.farmstead !== null ? st.farmsteads[hh.farmstead].house : -1);
// The firewood household hh's hearth burns today (sim/climate fireToday at its tile, times the house's own fire), and a day of each
// season in a normal year (fireUse: what its head plans by).
const burnToday = (st: State, hh: Household) => fireToday(st, hearthTile(st, hh)) * fireOf(st, hh);
// What it burns a day of season `season` this year (sim/climate fireSeason, times the house's own fire).
const burnInSeason = (st: State, hh: Household, season: number) =>
  fireSeason(st, hearthTile(st, hh), season) * fireOf(st, hh);
const burnBySeason = (st: State, hh: Household) => {
  const f = fireOf(st, hh);
  return fireUse(st.w, hearthTile(st, hh)).map((u) => u * f);
};
// PAGE: what it gives the page through the Sim facade (src/sim.ts joins the lists, VB-1944)
const X_PAGE = ['houseTarred'] as const;
export {
  HOUSE,
  tiled,
  layTiles,
  hearthTile,
  burnToday,
  burnInSeason,
  burnBySeason,
  ROOM,
  houseTarred,
  houseCondition,
  houseStructure,
  keepHouse,
  newHouse,
  houseTerm,
  roomOf,
  crowded,
  fireOf,
  X_PAGE as PAGE,
};

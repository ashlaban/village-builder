// @sys sim/house [kernel]: a well-kept house (VB-306; VB-419, from sim/rules): a house's condition and how it wears, tar and a stone house,
import type { Household, State, Farmstead } from '../types.ts';
import * as VB from '../vb.ts';
import { YEAR, BOOTH } from './rules.ts';
import { fireSeason, fireToday, fireUse } from './climate.ts';
import { wearOf, lastsOf, upkeepArea, structureWorn, STRUCTURE, FITTED } from './belongings.ts';
// The farmstead fields this module owns, declared beside their code (the shared record is src/types.ts's Farmstead; TypeScript merges them).
declare module '../types.ts' {
  interface Farmstead {
    condAt?: number;
    decor?: number;
    roof?: 'tile';
    walls?: 'stone';
    ironware?: true;
    oldWalls?: 'stone';
    roofLife?: number;
  }
}
// and the standing its term gives; the room each rung of the main building has, a household over it crowded, and a timber house's
// smaller fire (VB-1664)

// @state farmstead.decor: absent for none, else the rounds of decoration its great house has had (sim/greathouse; at most
//   BUILD.greatHouse.decor.rounds): carving and painting, gone with the house. Written only here.
// @notstock farmstead.decor: land, buildings and their records

// @tunable HOUSE: a well-kept house (VB-306; design.md, Goods of place and side crafts: A well-kept house)
// A farmstead's condition 0..1 (f.condition) is the value at f.condAt (game hours; 0 when never set) for an occupied house, and it wears
// by closed form from then (rule 3: no daily pass), 0.1 a year, 0.067 while tarred (f.tarredUntil, game hours: a barrel lasts 6 years;
// nothing tars a house before VB-301). An empty house, or one held in trust, wears at the same rate (Kim, 1 Dec; VB-2137): the clock only
// marks an empty farm whose house has worn to nothing a ruin (f.ruin).
// Upkeep is offered under `mendBelow` (a trustee's under `heldMendBelow`); `hours` of work raise it `raise`; the holder and the spouse have standing
// by the house, `term` for any cottage and `gain` more for each thing that sets it apart, their sum times the condition. The gains (Kim, 26
// Dec 2026: "calibrate how much standing buildings and parts give"; Proposed) go by the work each takes, at a finer good's price, 0.05 for
// 120 rations of it (sim/finery): a farmhouse about 185, the stone foundation 62, a roof of tiles 89, a barrel of tar 16; a great house
// (f.rung 'hall', sim/greathouse) 375 over the farmhouse it was, and each round of its decoration 180 at a skilled hand's pay. So what
// nearly every house has, the foundation and the tar, gives little; the outbuildings give nothing beside their use.
// A stone foundation (f.grade 'stone', VB-332) makes the house wear `wearStone` a year, tar a third less, and a tile roof (f.roof 'tile',
// VB-369) `wearTile` less. The tiles' gain is what the wealthiest of a village lay them for: at 0.05 up to a quarter of farms had them in ten years.
// @state farmstead.roof: 'tile' once a roof of tiles is laid (sim/roof), absent for the turf roof; it goes with the farm and its house, kept
//   when the house is built up or rebuilt, as its foundation is.
// @notstock farmstead.roof: land, buildings and their records (fields, meadows, a site's timber)
// @state farmstead.roofLife: the life left of the roof of its house at f.condAt (1 a roof newly laid, 0 worn out), as f.structure is the house's; 1 when
//   never set. A worn-out roof leaks: the house is not mended till it is laid anew (sim/roof newroof).
// @notstock farmstead.roofLife: land, buildings and their records (fields, meadows, a site's timber)
// Walls of stone (f.walls 'stone', VB-370; sim/stonewalls) take `wearWalls` more off a house on its stone foundation, which then stands twice as
// long; their gain is by the same rule, about 290 rations of work, and for a great house, `hallWalls`, about 590.
// @state farmstead.walls: 'stone' once the walls of its house are laid in stone, absent for timber; kept when a cottage is built up to a
//   farmhouse or the house is rebuilt, as its foundation is, and gone with a great house, which is raised anew in timber.
// @notstock farmstead.walls: land, buildings and their records
// @state farmstead.oldWalls: 'stone' where the farmhouse left standing beside a great house in its court (sim/court) had stone walls when the great
//   house was raised, absent otherwise. Its look alone: the standing and the wear are the great house's.
// @notstock farmstead.oldWalls: land, buildings and their records
const HOUSE = {
  wear: wearOf('house', 'ground'),
  wearTarred: wearOf('house', 'tarred'),
  term: 0.1,
  gain: { farmhouse: 0.08, stone: 0.03, tar: 0.01, tile: 0.03, hall: 0.15, decor: 0.075, walls: 0.12, hallWalls: 0.25 },
  mendBelow: 0.8,
  heldMendBelow: 0.3, // a trustee mends the house of a farm it holds in trust only below this: when it gets really bad (Kim, 1 Dec)
  hours: 4,
  raise: 0.1,
  tarYears: 6,
  wearStone: wearOf('house', 'stone'),
  wearTile: 0.02,
  wearWalls: 0.02,
  // the times the work the upkeep of a great house takes (f.rung 'hall', sim/greathouse)
  hallHours: 2.5,
};
// The rounds of decoration farm f's great house has had, and one more
const decorOf = (f: Farmstead) => f.decor ?? 0;
const decorate = (f: Farmstead) => (f.decor = decorOf(f) + 1);
const onStone = (f: Farmstead) => f.grade === 'stone';
const tiled = (f: Farmstead) => f.roof === 'tile';
const walled = (f: Farmstead) => f.walls === 'stone';
// What farm f's house wears a year, untarred: by its grade, less under a roof of tiles
// and walls of stone, and by a share less with ironware in it (f.ironware, sim/belongings FITTED)
const wearNow = (f: Farmstead) =>
  ((onStone(f) ? HOUSE.wearStone : HOUSE.wear) - (tiled(f) ? HOUSE.wearTile : 0) - (walled(f) ? HOUSE.wearWalls : 0)) *
  (f.ironware ? FITTED : 1);
// @state farmstead.ironware: true while its house has ironware built in (sim/ironware), absent without; gone when the house is built anew.
// @notstock farmstead.ironware: land, buildings and their records
// The house of farm f, newly raised, has ironware in it
function fitHouse(st: State, f: Farmstead) {
  keepHouse(st, f);
  f.ironware = true;
}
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
const houseStructure = (st: State, f: Farmstead) => wornWith(st, f, f.structure ?? 1, lastsOf('house', standsAs(f)));
// Which of the house's lives (sim/belongings) farm f's has: by its size, what it stands on and its walls
function standsAs(f: Farmstead) {
  if (f.rung === 'hall') return walled(f) ? 'hallwalls' : 'hall';
  return walled(f) ? 'walls' : onStone(f) ? 'stone' : 'ground';
}
// How the roof of farm f's house is laid: of tiles, a great house's of shingles, any other's of turf
const roofOf = (f: Farmstead) => (tiled(f) ? 'tile' : f.rung === 'hall' ? 'shingle' : 'turf');
// The life left of the roof of farm f's house now: worn by the same rule at its own `lasts` (sim/belongings, roof)
const roofNow = (st: State, f: Farmstead) => wornWith(st, f, f.roofLife ?? 1, lastsOf('roof', roofOf(f)));
// The years the roof has left, the house kept as it is now
const roofYears = (st: State, f: Farmstead) =>
  roofNow(st, f) / lastsOf('roof', roofOf(f)) / (1 + STRUCTURE.neglect * (1 - houseCondition(st, f)));
// A long life `s` at f.condAt, worn since at `lasts` as the house was kept
function wornWith(st: State, f: Farmstead, s: number, lasts: number) {
  const c = f.condition ?? 1,
    t0 = f.condAt ?? 0,
    hours = Math.max(0, st.t - t0),
    tarred = Math.max(0, Math.min(st.t, f.tarredUntil || 0) - t0);
  const wear = wearNow(f) / YEAR,
    wearTarred = wear * (HOUSE.wearTarred / HOUSE.wear);
  const area =
    upkeepArea(c, wearTarred, tarred) + upkeepArea(Math.max(0, c - wearTarred * tarred), wear, hours - tarred);
  return structureWorn(s, hours, area, lasts);
}
// Farm f's house carried to now: its structure, its roof's life, and its upkeep condition (or `cond`, a mending's), set at this hour; so a change of its
// wear's rate (stone, tar), a mending or its holder's leaving starts from here. The closed forms read the same before and after.
function keepHouse(st: State, f: Farmstead, cond = houseCondition(st, f)) {
  const roof = roofNow(st, f);
  f.structure = houseStructure(st, f);
  f.roofLife = roof;
  f.condition = cond;
  f.condAt = st.t;
}
// Farm f's house given its roof of tiles: its condition carried over at this hour, so that it wears at the tiles' rate from here
function layTiles(st: State, f: Farmstead) {
  keepHouse(st, f);
  f.roof = 'tile';
  f.roofLife = 1;
}
// Farm f's house given its walls of stone: as good as new from this hour, its roof as old as it was
function wallHouse(st: State, f: Farmstead) {
  keepHouse(st, f, 1);
  f.structure = 1;
  f.walls = 'stone';
}
// The great house of farm f raised in timber, whatever its farmhouse's walls were; the farmhouse keeps its own where it `stays` (sim/greathouse)
function timberWalls(f: Farmstead, stays: boolean) {
  if (stays && walled(f)) f.oldWalls = 'stone';
  f.walls = undefined;
}
// The roof of farm f's house laid anew, of what it was: new bark and turf, or its tiles lifted and laid again
function newRoof(st: State, f: Farmstead) {
  keepHouse(st, f);
  f.roofLife = 1;
}
// Farm f's house as old as the structure `s` left to it, its turf roof laid when it was built (a new game's farms, sim/scenarios)
function agedHouse(f: Farmstead, s: number) {
  f.structure = s;
  f.roofLife = 1 - ((1 - s) * lastsOf('roof', 'turf')) / lastsOf('house', 'ground');
}
// A house newly built on farm f: whole, both conditions, under a roof newly laid, from now, and not yet tarred.
function newHouse(st: State, f: Farmstead) {
  f.structure = 1;
  f.roofLife = 1;
  f.condition = 1;
  f.condAt = st.t;
  f.ironware = undefined; // as did its nails and hinges
  f.decor = undefined; // its carving went with the old walls
  f.tarredUntil = 0; // lint-allow: owner the old walls' tar goes with them (sim/tar)
}
const houseTerm = (st: State, f: Farmstead) =>
  (HOUSE.term +
    (f.rung === 'timber' || f.rung === 'hall' ? HOUSE.gain.farmhouse : 0) +
    (f.rung === 'hall' ? HOUSE.gain.hall + HOUSE.gain.decor * decorOf(f) : 0) +
    (onStone(f) ? HOUSE.gain.stone : 0) +
    (houseTarred(st, f) ? HOUSE.gain.tar : 0) +
    (walled(f) ? (f.rung === 'hall' ? HOUSE.gain.hallWalls : HOUSE.gain.walls) : 0) +
    (tiled(f) ? HOUSE.gain.tile : 0)) *
  houseCondition(st, f);
// @tunable ROOM: the room of the main building (VB-1664; Kim, 24 Nov 2026: "If a household is over housing capacity tenants will
//   receive a mood malus", and "every one should be affected by crowding": every member of a crowded household, sim/mood), read by
//   sim/ladder's RUNGS beside the rungs: the people each rung sleeps without crowding, a shelter's
//   BOOTH.sleeps, a cottage's `cottage` (6: a founders household, two to five, fits it; seed 7 small, 10 years), a timber house's
//   `timber`; and `timberFire`, the day's firewood of a timber house over a cottage's (sim/hunger warmHouse). Starting values.
const ROOM: Record<string, number> = { cottage: 6, timber: 10, timberFire: 0.8, hall: 16 };
// The people farm f's main building sleeps without crowding: none counted in a camp (no house to crowd: the open sky's cold is its
// cost), a shelter's BOOTH.sleeps, else its rung's (f.rung, sim/timberhouse: the timber house; absent, a cottage).
const roomOf = (f: Farmstead) =>
  f.camp === true ? Infinity : f.rung === 'shelter' ? BOOTH.sleeps : ROOM[f.rung || 'cottage'];
// Whether household hh is crowded: more members than the room of its farm's main building. One comparison; allocates nothing.
const crowded = (st: State, hh: Household) =>
  !hh.dissolved && hh.farmstead !== null && hh.members.length > roomOf(st.farmsteads[hh.farmstead]);
// What makes a hearth burn less, given at load by its module above this one (sim/homeset): fn(st, hh), the share of the fire left
const SPARERS: ((st: State, hh: Household) => number)[] = [];
const sparesFire = (fn: (st: State, hh: Household) => number) => void SPARERS.push(fn);
// The day's firewood of household hh's hearth over a cottage's: ROOM.timberFire in a timber house, else 1; less with ironware at home
// (sim/homeset).
const fireOf = (st: State, hh: Household) =>
  (hh.farmstead !== null && ['timber', 'hall'].includes(st.farmsteads[hh.farmstead].rung ?? '') ? ROOM.timberFire : 1) *
  SPARERS.reduce((x, fn) => x * fn(st, hh), 1);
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
// An older save's farm, which kept its state beside its household: only that it is a ruin is still told.
VB.migration(149, (st: State) => {
  for (const f of st.farmsteads as (Farmstead & { state?: string })[]) {
    if (f.state === undefined) continue;
    f.ruin = f.state === 'ruin';
    f.state = undefined;
  }
});
export {
  HOUSE,
  sparesFire,
  fitHouse,
  tiled,
  walled,
  wallHouse,
  timberWalls,
  layTiles,
  newRoof,
  agedHouse,
  roofNow,
  roofYears,
  hearthTile,
  burnToday,
  burnInSeason,
  burnBySeason,
  ROOM,
  onStone,
  decorOf,
  decorate,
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

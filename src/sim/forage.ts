// @sys sim/forage [kernel]: wild food in the woods and on the heath (VB-118): each forest and heath tile's stock of berries, mushrooms and nuts, full
import type { State, World } from '../types.ts';
import * as VB from '../vb.ts';
import { B } from '../world/biomes.ts';
import { YEAR_DAYS, DAY } from './rules.ts';
import { reachTiles } from './walking.ts';
import { LANDMARK, kindAt, forageBonus } from '../world/landmarks.ts';
// each spring and lowered by a trip, and a house's gathering ground: the nearest such tile within reach with something left

// @tunable FORAGE: gathering (VB-118; Kim, 10 Nov, QUESTION_ARCHIVE.md, VB-117 to VB-119, question 2): berries, mushrooms and nuts on a forest or heath tile
// within `reach` walking steps of the house, with at least `least` (a trip's take) left; a trip brings home `trip` rations times the tile's
// stock and lowers it by `take`; every stock is full each spring. Posted from summer day `from` + 1 to the end of autumn; its second trip and
// urgency are fishing's (FISH.secondDays, MATCH.urgency)
const FORAGE = { reach: 5, trip: 2.5, take: 0.2, least: 0.2, from: 5 };
// Fresh stocks for a world: every tile full; the settlement generator calls it, and a load of a save made before gathering.
function initForage(w: World) {
  // @state w.forage: Float32Array per tile; a forest or heath tile's stock of wild food from 0 to 1 as of the year in w.forageYear; it is
  //   full again each spring (stock: read in closed form, Rules for cost, 3), and 1 on every other tile
  // @state w.forageYear: Int16Array per tile; the game year (from 0, spring its first season) the tile's w.forage was last set (0 if never)
  w.forage = new Float32Array(w.N).fill(1);
  w.forageYear = new Int16Array(w.N);
}
// Ground where wild food grows: forest (broadleaf or pine) and heath.
const wild = (w: World, i: number) => w.biome[i] === B.FOREST || w.biome[i] === B.PINE || w.biome[i] === B.HEATH;
const year = (st: State) => Math.floor(st.t / DAY / YEAR_DAYS);
// The stock of tile i now, from 0 to 1: what was left this year, or full in a new spring.
const stock = (st: State, i: number) => (st.w.forageYear[i] === year(st) ? st.w.forage[i] : 1);
// A trip's gathering at tile i, in rations: FORAGE.trip times its stock, more by a giant oak (world/landmarks BONUS.forage); the stock
// falls by FORAGE.take.
function gather(st: State, i: number, frac = 1) {
  const w = st.w,
    s = stock(st, i);
  w.forage[i] = Math.max(0, s - FORAGE.take * frac);
  w.forageYear[i] = year(st);
  return FORAGE.trip * s * frac * forageBonus(w, i);
}
VB.counter(
  'forageGround',
  'Tiles within reach of a house searched for its gathering ground, when its gathering is asked for (sim/forage; VB-118)',
);
// The gathering ground of a house: within FORAGE.reach walking steps, the nearest tile by a giant oak with at least FORAGE.least left
// (world/landmarks BONUS: the oak's own tile counts, though it be grass), else the nearest forest or heath tile with that much (ties by the
// search's order), or -1.
function ground(st: State, house: number) {
  const w = st.w,
    tiles = reachTiles(w, house, FORAGE.reach);
  let first = -1;
  for (let n = 0; n < tiles.length; n++) {
    const t = tiles[n];
    VB.count.forageGround++;
    if ((!wild(w, t) && kindAt(w, t) !== LANDMARK.OAK) || w.dev[t] || stock(st, t) < FORAGE.least - 1e-6) continue;
    if (forageBonus(w, t) > 1) return t;
    if (first < 0) first = t;
  }
  return first;
}
export { FORAGE, initForage, wild, stock, gather, ground };

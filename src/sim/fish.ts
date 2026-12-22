// @sys sim/fish [kernel]: fish in rivers, lakes and the sea (VB-117): each river and small lake tile's stock, lowered by a catch and recovering in
import type { State, World } from '../types.ts';
import * as VB from '../vb.ts';
import { FISH, DAY, cal } from './rules.ts';
import { reachTiles } from './walking.ts';
import { LANDMARK, BONUS, near, fishBonus, salmonRun } from '../world/landmarks.ts';
// closed form, and a house's fishing ground: the nearest bank within reach whose water holds fish

// Fresh stocks for a world: every water full; the settlement generator calls it, and a load of a save made before fishing.
function initFish(w: World) {
  // @state w.fish: Float32Array per tile; a river or small lake tile's fish stock from 0 to 1 as of the day in w.fishDay, recovering
  //   FISH.recover a day, read in closed form (stock; Rules for cost, 3); 1 on every other tile (the sea and large lakes do not run down)
  // @state w.fishDay: Int32Array per tile; the game day the tile's w.fish was last set (0 for a tile never fished)
  w.fish = new Float32Array(w.N).fill(1);
  w.fishDay = new Int32Array(w.N);
}
// The size of the lake each lake tile lies in, in tiles (0 off lakes): from the generated world, which play never changes, so it is
// worked out once a world and kept beside it, not saved.
function lakeSizes(w: World) {
  if (w.lakeSize) return w.lakeSize;
  const size = new Int32Array(w.N),
    seen = new Uint8Array(w.N);
  for (let s = 0; s < w.N; s++) {
    if (!w.water[s] || w.ocean[s] || seen[s]) continue;
    const q = [s];
    seen[s] = 1;
    for (let h = 0; h < q.length; h++)
      for (let k = 0; k < 6; k++) {
        const j = w.nb[q[h] * 6 + k];
        if (j >= 0 && w.water[j] && !w.ocean[j] && !seen[j]) {
          seen[j] = 1;
          q.push(j);
        }
      }
    for (const i of q) size[i] = q.length;
  }
  w.lakeSize = size; // lint-allow: owner derived from the generated world, the same on every load; never saved
  return size;
}
// Water fish live in: a river tile, a lake or the sea.
const isWater = (w: World, i: number) => i >= 0 && (w.water[i] === 1 || w.river[i] > 0);
// Its stock runs down with fishing: a river tile, or a lake of fewer than FISH.bigLake tiles.
const runsDown = (w: World, i: number) =>
  w.river[i] > 0 || (w.water[i] === 1 && !w.ocean[i] && lakeSizes(w)[i] < FISH.bigLake);
const today = (st: State) => Math.floor(st.t / DAY);
// The stock of water tile i now, from 0 to 1.
function stock(st: State, i: number) {
  const w = st.w;
  return runsDown(w, i) ? Math.min(1, w.fish[i] + FISH.recover * (today(st) - w.fishDay[i])) : 1;
}
// What a trip to water tile i brings home now, in rations: FISH.trip times its stock, more by a seal skerry or, while the salmon run, by
// salmon rapids (world/landmarks fishBonus).
const expected = (st: State, i: number) => FISH.trip * stock(st, i) * fishBonus(st.w, i, salmonRun(cal(st.t)));
// A trip's catch at water tile i, in rations (expected), or the share `frac` of it for a trip cut short; the stock
// falls by FISH.take (not the sea's nor a large lake's).
function landCatch(st: State, i: number, frac = 1) {
  const w = st.w,
    s = stock(st, i),
    n = expected(st, i) * frac;
  if (runsDown(w, i)) {
    w.fish[i] = Math.max(0, s - FISH.take * frac);
    w.fishDay[i] = today(st);
  }
  return n;
}
VB.counter(
  'fishGround',
  'Tiles within reach of a house searched for its fishing ground, when its fishing is asked for (sim/fish; VB-117)',
);
// The fishing ground of a house: within FISH.reach walking steps, the nearest bank (walkable land, not a river, next to water) whose
// richest neighbouring water holds at least FISH.least and gives more by a landmark (world/landmarks fishBonus), else the nearest bank whose
// water holds that much; ties by the search's order. {shore, water}, or null.
function ground(st: State, house: number) {
  const w = st.w,
    tiles = reachTiles(w, house, FISH.reach);
  const run = salmonRun(cal(st.t));
  let first = null;
  for (let n = 0; n < tiles.length; n++) {
    const t = tiles[n];
    VB.count.fishGround++;
    // a bank is land: the reach may take in water a walker crosses (a frozen lake: founders seed 42, year 21, a "bank" on the lake)
    if (w.river[t] || w.water[t]) continue;
    let best = -1,
      top = 0;
    for (let k = 0; k < 6; k++) {
      const j = w.nb[t * 6 + k];
      if (!isWater(w, j)) continue;
      const s = stock(st, j);
      if (s < FISH.least) continue;
      const much = s * fishBonus(w, j, run);
      if (much > top) {
        best = j;
        top = much;
      }
    }
    if (best < 0) continue;
    if (fishBonus(w, best, run) > 1) return { shore: t, water: best };
    if (!first) first = { shore: t, water: best };
  }
  return first;
}
// Whether a house has a bank by salmon rapids within FISH.reach walking steps, to fish while the salmon run (the page's calendar).
function salmonInReach(w: World, house: number) {
  for (const t of reachTiles(w, house, FISH.reach)) {
    if (w.river[t] || w.water[t]) continue;
    for (let k = 0; k < 6; k++) {
      const j = w.nb[t * 6 + k];
      if (j >= 0 && w.river[j] > 0 && near(w, j, LANDMARK.RAPIDS, BONUS.salmonRing)) return true;
    }
  }
  return false;
}
export { salmonInReach, initFish, lakeSizes, isWater, runsDown, stock, expected, landCatch, ground };

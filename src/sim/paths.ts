// @sys sim/paths [kernel]: worn paths: each crossing of a tile counts, the count halves each game year, and its stage (trodden, path, lane) shows
import type { Farmstead, Field, LaidVillage, State, World } from '../types.ts';
import { SEASON_DAYS } from './rules.ts';
import { PATHS, recost } from './walking.ts';
import { findRoute, costChanged } from './routes.ts';
import { initFoot, fadeFoot } from './foot.ts';
import { initFootways, ageFootways } from './footways.ts';
import { wearInSmall, laySmall } from './smallhex.ts';

// The stage of a count n on a tile now at stage s: up to stage k once n reaches PATHS.at[k], down only below PATHS.keep of it,
// so a count that hovers about a threshold does not flicker between stages.
function stageOf(n: number, s: number) {
  let k = s;
  while (k < 3 && n >= PATHS.at[k + 1]) k++;
  while (k > 0 && n < PATHS.at[k] * PATHS.keep) k--;
  return k;
}
// Where no path wears: water, a house and the green (w.dev 3 and 2). Fields and meadows (w.dev 1) wear as open land does: the ways
// to the fields, the wood and the pastures go over them (Kim, 12 November).
const bars = (w: World, i: number) => w.dev[i] > 1 || w.water[i];
// Fresh wear for a world; the settlement generator calls it.
function initWear(w: World) {
  // @state w.wear: Float32Array per tile; crossings by walking pawns, fading by half each game year (sim/paths)
  // @notstock w.wear: ways (the wear of walking, fords and bridges, passage, the ground compiled, a house's gate)
  // @state w.worn: Uint8Array per tile; stage of the wear: 0 none, 1 trodden ground, 2 path, 3 lane; set once a game day
  // @notstock w.worn: ways (the wear of walking, fords and bridges, passage, the ground compiled, a house's gate)
  w.wear = new Float32Array(w.N);
  w.worn = new Uint8Array(w.N);
  initFoot(w);
  initFootways(w);
}
// A way laid by hand (the archipelago editor) on a run just seeded: each of its tiles worn to `stage` at the least, as if walked so for
// years; it fades as any wear does where no one walks. Houses, greens and water take none. The number of tiles worn. Its line through the
// small hexes (sim/smallhex) goes from each tile to the next beside it.
function layWay(w: World, tiles: number[], stage: number) {
  let n = 0;
  tiles.forEach((i, k) => {
    if (k && beside(w, i, tiles[k - 1])) laySmall(w, [tiles[k - 1], i], PATHS.at[stage]);
  });
  for (const i of tiles) {
    if (i < 0 || i >= w.N || bars(w, i)) continue;
    w.wear[i] = Math.max(w.wear[i], PATHS.at[stage]);
    w.worn[i] = Math.max(w.worn[i], stage);
    recost(w, i); // the compiled ground, if the run has one (VB-808)
    n++;
  }
  return n;
}
const beside = (w: World, i: number, j: number) => j >= 0 && w.nb.subarray(i * 6, i * 6 + 6).includes(j);
// A walking pawn enters tile i, with n crossings: 1, and more for the herds it drives (VB-136). Houses and the green wear no path;
// water is not walked.
function tread(w: World, i: number, n = 1) {
  if (i >= 0 && !bars(w, i)) w.wear[i] += n;
}
// A trail blazed on tile i (VB-447, sim/trails): its count is raised to a path's (PATHS.at[2]) and its stage with it, as if walked so;
// from then on it is a worn way like any other, halving a year and kept only by being walked. Its walking cost changes (sim/routes).
// `from`: the trail's tile before it, or -1; the path runs from there.
function blazeTile(st: State, i: number, from = -1) {
  const w = st.w;
  if (bars(w, i)) return;
  if (beside(w, i, from)) laySmall(w, [from, i], PATHS.at[2]);
  w.wear[i] = Math.max(w.wear[i], PATHS.at[2]);
  if (w.worn[i] >= 2) return;
  w.worn[i] = 2;
  st.pathDirty.add(i);
  costChanged(st, i);
}
// Once a game day: every count fades; a count under half a crossing is gone, and so is the wear of a tile a house is built on
// since. A tile that changes stage joins st.pathDirty; onStage(tile), if given, hears of each change.
function fadeWear(st: State, onStage?: (i: number) => void) {
  const w = st.w,
    { wear, worn } = w,
    f = 0.5 ** (1 / PATHS.halfLifeDays);
  for (let i = 0; i < w.N; i++) {
    if (wear[i] === 0) continue;
    const n = w.dev[i] > 1 ? 0 : wear[i] * f;
    wear[i] = n < 0.5 ? 0 : n;
    const s = stageOf(wear[i], worn[i]);
    if (s === worn[i]) continue;
    worn[i] = s;
    st.pathDirty.add(i);
    if (onStage) onStage(i);
  }
  fadeFoot(w, f);
  ageFootways(w);
}
// Wears in the paths of newly generated villages (VB-114): season by season for `years`, each farm's daily trips (PATHS.trips) go by
// the cheapest route over the wear so far, there and back, adding their crossings; between seasons the wear fades as in play and the
// stages are set again, so routes merge onto the paths as they form.
function wearIn(w: World, villages: LaidVillage[], farmsteads: Farmstead[], years: number) {
  const f = 0.5 ** (1 / PATHS.halfLifeDays),
    fD = f ** SEASON_DAYS,
    gain = (f * (1 - fD)) / (1 - f),
    touched = new Set<number>();
  for (let season = 0; season < years * 4; season++) {
    const per = new Map<number, number>(),
      add = (t: number, n: number) => {
        if (!bars(w, t)) per.set(t, (per.get(t) || 0) + n);
      };
    for (const { p, n } of tripsOf(w, villages, farmsteads, (v, id) => [v.wood[(season + id) % v.wood.length]])) {
      for (let k = 1; k < p.length - 1; k++) add(p[k], 2 * n);
      add(p[p.length - 1], n);
    }
    for (const t of per.keys()) touched.add(t);
    for (const t of touched) {
      w.wear[t] = w.wear[t] * fD + (per.get(t) || 0) * gain;
      w.worn[t] = stageOf(w.wear[t], w.worn[t]);
    }
  }
  const ways = tripsOf(w, villages, farmsteads, (v) => v.wood.slice(0, WOODS)).map(({ p, n }) => ({ p, n: 2 * n })); // there and back
  wearInSmall(w, ways, (f * (1 - f ** (SEASON_DAYS * 4 * years))) / (1 - f));
}
const WOODS = 4; // how many of its village's wood tiles each farm wears a way to, over the small hexes
// The farms' daily trips over the wear so far, as routes and how often each is walked a day (PATHS.trips): to the fields, the well, and the
// tiles of the village's wood (VB-326) that woods() names, which share those trips.
function tripsOf(
  w: World,
  villages: LaidVillage[],
  farmsteads: Farmstead[],
  woods: (v: LaidVillage, farm: number) => number[],
) {
  const T = PATHS.trips,
    out: { p: number[]; n: number }[] = [];
  for (const fm of farmsteads) {
    const v = villages[fm.village],
      trips = fm.fields.map((fd: Field) => [fd.tile, T.field]),
      wood = v.wood.length ? woods(v, fm.id) : [];
    if (v.well !== null) trips.push([v.well, T.water + T.stroll]);
    for (const t of wood) trips.push([t, T.wood / wood.length]);
    for (const [to, n] of trips) {
      const p = to >= 0 && to !== fm.house ? findRoute(w, fm.house, to) : null;
      if (p) out.push({ p, n });
    }
  }
  return out;
}
// Tiles per stage, [none worn, trodden, path, lane], over land that can wear.
function stageCounts(w: World) {
  const n = [0, 0, 0, 0];
  for (let i = 0; i < w.N; i++) if (!bars(w, i)) n[w.worn[i]]++;
  return n;
}
// The stage of the way worn on tile t (w.worn): 0 none.
const wayAt = (w: World, t: number) => (w.worn ? w.worn[t] : 0);
export { bars, stageOf, initWear, tread, fadeWear, wearIn, stageCounts, layWay, blazeTile, wayAt };

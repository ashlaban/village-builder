// @sys gen/cover [kernel]: what a tile's cover holds, as the generator lays it and as the editor sets it by hand; a world's arrays kept and put back
import type { World } from '../types.ts';
import { tintAt } from '../world/grid.ts';
import { B, BIOMES, setBiome } from '../world/biomes.ts';
import { mulberry32 } from './noise.ts';
import { VEG, biomeOf, forestType, layersOf, slopeOf } from '../world/terrain.ts';
import { COVER } from './biomes.ts';
import { relist } from '../world/landmarks.ts';
import { forgetNormal } from '../world/climate.ts';

// A wood's trees at full cover: +-20% around 60 (broadleaf) or 80 (pine), by the seed and the tile; none on other ground.
const fullTrees = (seed: number, i: number, b: number) =>
  b !== B.FOREST && b !== B.PINE
    ? 0
    : Math.round((b === B.PINE ? 80 : 60) * (0.8 + 0.4 * mulberry32((seed * 31 + i * 2654435761 + 0x7ee5) >>> 0)()));
// A meadow tile's stones: at least 30; up to +100 more next to hills (hillDist: steps to the nearest, 9 if far), nothing beyond 2 tiles.
function meadowStones(seed: number, i: number, macroAt: number, hillDist: number) {
  const mc = Math.max(0, Math.min(1, macroAt)),
    rn = mulberry32((seed * 31 + i * 2654435761 + 0x5707e) >>> 0)();
  const near = hillDist <= 2 ? Math.round((100 * (3 - hillDist)) / 2) : 0;
  return Math.min(255, 30 + Math.round((0.5 * mc + 0.5 * rn) * 60) + near);
}
// The tiles within two steps of tile i, itself among them.
function within2(w: World, i: number) {
  const out = new Set<number>();
  for (let d = 0; d < 6; d++) {
    const j = w.nb[i * 6 + d];
    if (j < 0) continue;
    out.add(j);
    for (let e = 0; e < 6; e++) if (w.nb[j * 6 + e] >= 0) out.add(w.nb[j * 6 + e]);
  }
  return out;
}
// Tile i's stones laid as its cover and the hills near it now ask: a meadow's (meadowStones), none on other ground.
function layStones(w: World, i: number) {
  let near = 9;
  if (w.biome[i] === B.MEADOW) {
    for (const j of within2(w, i)) if (w.biome[j] === B.HILLS) near = 2;
    for (let d = 0; d < 6; d++) if (w.biome[w.nb[i * 6 + d]] === B.HILLS) near = 1;
  }
  w.stones[i] = w.biome[i] === B.MEADOW ? meadowStones(w.seed, i, tintAt(w, w.hx[i], w.hy[i]), near) : 0;
}
// A land tile given another cover by hand (the editor; before a run is seeded on the world): its layers as generate lays a tile of
// biome b (world/terrain layersOf), its biome worked out from them (the page recolours it; a wood's kind is the place's forest type,
// whichever wood was chosen), a wood's trees at full cover and a meadow's stones, as generate lays them, and the
// stones of the meadows within two steps where hills come or go. Its height, rain and rivers stay; water, and a cover of water, are refused.
function set(w: World, i: number, b: number) {
  if (w.water[i] || BIOMES[b].water) return false;
  [w.soil[i], w.veg[i]] = layersOf(
    b,
    w.heightModel === 'provinces' ? slopeOf(w, i) > COVER.hills : w.hp[i] > COVER.upland,
  );
  const was = w.biome[i];
  setBiome(w, i, biomeOf(w, i));
  b = w.biome[i];
  w.trees[i] = w.treesMax[i] = fullTrees(w.seed, i, b);
  layStones(w, i);
  if ((was === B.HILLS) !== (b === B.HILLS))
    for (const j of within2(w, i)) if (w.biome[j] === B.MEADOW) layStones(w, j); // their stones go by the hills beside them
  return true;
}
// The woods whose ground a never-freezing spring has warmed or its going has cooled (world/landmarks) made the forest type of their place
// (world/terrain forestType), their trees at full cover as generate lays them: of `tiles` alone,
// since a wood may be of another kind than its place's elsewhere (the white cliffs' broadleaf: gen/downs). The tiles changed.
type Woods = Pick<World, 'seed' | 'water' | 'veg' | 'biome' | 'trees' | 'treesMax'> & Parameters<typeof forestType>[0];
function rewood(w: Woods, tiles: number[]) {
  const out: number[] = [];
  for (const i of tiles) {
    if (w.water[i] || w.veg[i] !== VEG.WOOD) continue;
    const b = forestType(w, i);
    if (b === w.biome[i]) continue;
    setBiome(w, i, b);
    w.trees[i] = w.treesMax[i] = fullTrees(w.seed, i, b);
    out.push(i);
  }
  return out;
}
// The typed arrays a world keeps (the same kinds the saves hold).
type Typed =
  | Int8Array
  | Uint8Array
  | Uint8ClampedArray
  | Int16Array
  | Uint16Array
  | Int32Array
  | Uint32Array
  | Float32Array
  | Float64Array;
type Kept = { arrays: Record<string, Typed>; veinKind: number[]; keys: Set<string> };
// The typed array a world holds under the key k; anything else there is an error (the copy would have failed on it).
function typed(v: unknown, k: string): Typed {
  if (
    v instanceof Int8Array ||
    v instanceof Uint8Array ||
    v instanceof Uint8ClampedArray ||
    v instanceof Int16Array ||
    v instanceof Uint16Array ||
    v instanceof Int32Array ||
    v instanceof Uint32Array ||
    v instanceof Float32Array ||
    v instanceof Float64Array
  )
    return v;
  throw new Error(`gen/cover: the world's ${k} is not a typed array`);
}
// A world's tile and cell arrays as they are now, and the same world put back to them (its colours are the page's paint, which the
// page drops when it puts a world back, page/editplace): the editor seeds a run on its world to show what is
// placed, and takes the run away again before anything on the land changes. What a run adds to the world of its own (w.dev, the wear of
// paths, fish, forage) is made anew by each seeding and is not kept; nor is the walk to fresh water (w.freshWalk), which a run lays as it
// begins and the editor lays on land with no run.
function keep(w: World): Kept {
  const kept: Record<string, Typed> = {};
  for (const [k, v] of Object.entries(w)) if (k !== 'freshWalk' && ArrayBuffer.isView(v)) kept[k] = typed(v, k).slice();
  const keys = new Set(Object.keys(w));
  keys.delete('freshWalk');
  return { arrays: kept, veinKind: w.veinKind.slice(), keys };
}
function restore(w: World, kept: Kept) {
  for (const k of Object.keys(w)) if (!kept.keys.has(k)) Reflect.deleteProperty(w, k); // what a run added: its wear, its caches
  // @reads w.tJan: every tile's, against the kept
  const warmth = kept.arrays.tJan,
    warmed = !!warmth && w.tJan.some((x, i) => x !== warmth[i]);
  for (const [k, src] of Object.entries(kept.arrays)) typed(Reflect.get(w, k), k).set(src);
  relist(w); // the landmarks put back, and the warmth a never-freezing spring had changed
  if (warmed) forgetNormal(w);
  w.veinKind.length = 0;
  w.veinKind.push(...kept.veinKind);
}
export { fullTrees, meadowStones, set, rewood, keep, restore };

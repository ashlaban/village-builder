// @sys world/terrain [kernel]: the land's layers under its biome (Kim, 17 Dec 2026): the soil (what the ground is made of) and the
// vegetation (what grows on it, the one layer play changes) kept per tile; the landform (slope) and the climate (July mean) worked out
// from the height; the biome, and a wood's forest type, worked out from them all
import type { World } from '../types.ts';
import { B, setBiome } from './biomes.ts';
import { COVER } from '../gen/biomes.ts';

// The soil of a land tile: till (the common ground), stony (thin stony soil of a hillside), sand (a sandy shore), peat (a marsh) and
// rock (bare rock: a steep side, a shore's slabs), leached (the heath's sour, washed-out sandy soil, a podzol, poor still when the heather
// is cleared); none on water. Clay waits for its own batch (gen/geology holds clay deposits).
const SOIL = Object.freeze({ NONE: 0, TILL: 1, STONY: 2, SAND: 3, PEAT: 4, ROCK: 5, LEACHED: 6 });
// @state w.soil,veg: Uint8Array per tile; the land's soil and vegetation, SOIL and VEG codes (0 on water), laid by the generator
//   (gen.ts layCover) and the editor's brush (gen/cover set); veg the one layer play changes (setVeg)
// @notstock w.soil, w.veg: the generated world
// The vegetation of a land tile, by its shape alone: wood (its kind is the forest type, worked out), grass, dwarf shrub (heath),
// reeds and sedge (a marsh), or none.
const VEG = Object.freeze({ NONE: 0, WOOD: 1, GRASS: 2, SHRUB: 3, REEDS: 4 });

// The least drop in metres that is a cliff's face and no slope (gen/cliffs CLIFFS drop): a face is far narrower than a tile.
const FACE = 35;
// Metres a metre from land tile i to its steepest neighbour (water at sea level): a hex is 150 m across. A drop of FACE or more to
// water is a sea cliff, at the tile's edge, and tells nothing of the ground on top, which may be good grass to the very edge.
function slopeOf(w: Pick<World, 'he' | 'nb' | 'metres'>, i: number) {
  let drop = 0;
  for (let d = 0; d < 6; d++) {
    const j = w.nb[i * 6 + d];
    if (j < 0) continue;
    const fall = Math.abs(w.he[i] - Math.max(0, w.he[j]));
    if (w.he[j] <= 0 && fall * w.metres >= FACE) continue;
    drop = Math.max(drop, fall);
  }
  return (drop * w.metres) / 150;
}
// Whether land tile i touches water.
function coastal(w: Pick<World, 'nb' | 'water'>, i: number) {
  for (let d = 0; d < 6; d++) {
    const j = w.nb[i * 6 + d];
    if (j >= 0 && w.water[j]) return true;
  }
  return false;
}
// The July mean of land tile i, as the generator keeps it (world/climate tiles: its latitude, height and the open sea's hold).
// @reads w.tJul: per tile, in the generator's loop over every tile and the biome worked out
const julyOf = (w: Pick<World, 'tJul'>, i: number) => w.tJul[i];

// The forest type of a wood on tile i: pine where the ground is wet (moisture at COVER.forest or more), high (height rank above
// COVER.upland: the conifers of thin upland soil) or north of the oak line (growing degree-days, w.gdd, below COVER.oakGdd: Kim, 19 Dec
// 2026, the generator's rule too), broadleaf elsewhere. Worked out, never kept: the soil and the wood's age are for later batches
// (birch and aspen first where a wood grows back), and a tile's mix of trees after them.
// @reads w.gdd: a tile's warmth, read per tile wherever a wood's type is asked (world/landmarks springWarmth raises it by a spring)
const forestType = (w: Pick<World, 'hm' | 'hp' | 'gdd'>, i: number) =>
  w.hm[i] >= COVER.forest || w.hp[i] > COVER.upland || (w.gdd && w.gdd[i] < COVER.oakGdd) ? B.PINE : B.FOREST;

type Land = Pick<
  World,
  'soil' | 'veg' | 'he' | 'hm' | 'hp' | 'nb' | 'water' | 'metres' | 'tJul' | 'gdd' | 'ROWS' | 'COLS' | 'heightModel'
>;
// Whether land tile i is steep enough for bare rock: its slope above COVER.rock, or in the noise model (whose 120 m relief has no
// steep ground) its height rank above COVER.mountain.
const steep = (w: Land, i: number) =>
  w.heightModel === 'provinces' ? slopeOf(w, i) > COVER.rock : w.hp[i] > COVER.mountain;
// The biome of land tile i, from its layers: tundra where July is cold (below COVER.tundraJuly); on rock bare rock, or a rocky shore
// on a coast tile below the shore mark that is not steep (steep); sand a sandy shore, peat a marsh; a wood its forest type, shrub heath, and
// grass (or nothing) heath on leached soil, hills on stony soil and meadow on till.
// @reads w.soil: the layer the biome is worked out from, per tile
function biomeOf(w: Land, i: number) {
  if (julyOf(w, i) < COVER.tundraJuly) return B.TUNDRA;
  const s = w.soil[i],
    v = w.veg[i];
  if (s === SOIL.ROCK) return coastal(w, i) && w.hp[i] < COVER.shore && !steep(w, i) ? B.ROCKS : B.MOUNTAIN;
  if (s === SOIL.SAND) return B.BEACH;
  if (s === SOIL.PEAT) return B.MARSH;
  if (v === VEG.WOOD) return forestType(w, i);
  if (v === VEG.SHRUB || s === SOIL.LEACHED) return B.HEATH;
  return s === SOIL.STONY ? B.HILLS : B.MEADOW;
}
// The layers [soil, vegetation] that land tile i of biome b is laid with (the generator's cover, the editor's brush): stony where it
// is steep (`steep`: the generator's slope or upland test) under a wood or on hills, else as the biome says.
function layersOf(b: number, steep: boolean): [number, number] {
  if (b === B.MOUNTAIN) return [SOIL.ROCK, VEG.NONE];
  if (b === B.ROCKS) return [SOIL.ROCK, VEG.GRASS]; // strand grass in the cracks
  if (b === B.BEACH) return [SOIL.SAND, VEG.GRASS]; // strand grass
  if (b === B.MARSH) return [SOIL.PEAT, VEG.REEDS];
  if (b === B.HILLS) return [SOIL.STONY, VEG.GRASS];
  if (b === B.FOREST || b === B.PINE) return [steep ? SOIL.STONY : SOIL.TILL, VEG.WOOD];
  if (b === B.HEATH) return [SOIL.LEACHED, VEG.SHRUB];
  if (b === B.TUNDRA) return [SOIL.TILL, VEG.SHRUB];
  return [SOIL.TILL, VEG.GRASS];
}
// Tile i's vegetation set to v, and its biome worked out again (the page recolours it, world/biomes setBiome).
function setVeg(w: Land & Pick<World, 'biome'>, i: number, v: number) {
  w.veg[i] = v;
  setBiome(w as World, i, biomeOf(w, i));
}

export { FACE, SOIL, VEG, slopeOf, coastal, julyOf, forestType, biomeOf, layersOf, setVeg };

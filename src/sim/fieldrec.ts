// @sys sim/fieldrec [kernel]: the one constructor of a field's record, for the generator (sim/layout) and for ground broken in play (sim/newground)
import type { Field, State, World } from '../types.ts';
import * as VB from '../vb.ts';
import { BIOMES } from '../world/biomes.ts';
import { SOIL, FIELD_BIOMES, fertility } from './crops.ts';

// @state farmstead.fields[].ground: the key of the biome (world/biomes BIOMES) the field's tile had when its project began, one of
// FIELD_BIOMES (sim/crops): 'meadow', 'heath', 'hills', 'marsh', or 'forest' or 'pine' (a wood broken, VB-1525). Not the tile's biome now: clearing
// turns a wooded tile to meadow. Set here; its row gives the field's fertility (newField), and the invariant reads it.
const groundKey = (w: World, tile: number) =>
  FIELD_BIOMES.includes(w.biome[tile]) ? BIOMES[w.biome[tile]].key : 'meadow';
// The biome of ground key `ground`, the tile's own when the key has no row (a plan from an older save). Allocates nothing.
const groundBiome = (w: World, tile: number, ground: string) => {
  const b = BIOMES.findIndex((x) => x.key === ground);
  return FIELD_BIOMES.includes(b) ? b : w.biome[tile];
};
const farmableKeys = () => FIELD_BIOMES.map((b) => BIOMES[b].key);
// The one record of a field, in stubble on `tile`: a property a field starts with is set here, once (VB-1528). Its soil and the tick its tilth
// was set differ by where it comes from: a laid-out farm's fields start at SOIL.start and no tilth (tilthAt 0: the tick is moot until dung is
// spread, VB-717), ground broken in play at SOIL.start or SOIL.fresh and the tick it was broken.
function newField(
  w: World,
  id: number,
  tile: number,
  soil = SOIL.start,
  tilthAt = 0,
  ground = groundKey(w, tile),
): Field {
  return {
    id,
    tile,
    crop: 'barley',
    rotation: 'every',
    step: 0,
    stage: 'stubble',
    sown: null,
    reaped: null,
    held: 0,
    ground,
    inherent: fertility(w, tile, groundBiome(w, tile, ground)), // its ground's, not the meadow a wood is grubbed to (VB-1525)
    nutrients: soil,
    tilth: 0,
    tilthAt,
  };
}
// A save from before VB-1520: each field's ground is its tile's biome, read at load (a field of ground with no row reads meadow).
function grounded(st: State) {
  const w = st.w,
    all = [...st.farmsteads.flatMap((f) => f.fields), ...st.villages.flatMap((v) => v.commonFields || [])];
  for (const fd of all) if (fd.ground === undefined) fd.ground = groundKey(w, fd.tile); // lint-allow: owner older field, as newField
}
VB.migration(20, grounded); // an older save's field gets its ground (VB-1520)
export { newField, groundKey, farmableKeys, grounded };

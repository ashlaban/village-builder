// @sys gen/landmarks [kernel]: the natural landmarks a generated world starts with (Kim, 19 Dec 2026): a few giant oaks and erratic
// boulders, each where its kind would stand, far apart
// design.md section 17, Natural landmarks. The codes and names are world/landmarks'. Listed before gen.ts, which calls lay.
import type { World } from '../types.ts';
import { SOIL, VEG, forestType } from '../world/terrain.ts';
import { B } from '../world/biomes.ts';
import { COVER } from './biomes.ts';
import { LANDMARK } from '../world/landmarks.ts';
import { mulberry32 as rng } from './noise.ts';

// @tunable PLACING: how many and how far apart (Kim, 19 Dec 2026: only a few to an archipelago; Proposed numbers): of each kind one
// for every `per` land tiles, at least `least` and at most `most` (seal skerries at most `seals`: Kim 20 Dec, a few); no two landmarks
// within `apart` steps of each other; a seal skerry an island of at most `skerry` tiles. Proposed, 19 Dec.
const PLACING = { per: 1500, least: 1, most: 3, seals: 2, apart: 12, skerry: 3 };

type Land = Pick<World, 'N' | 'nb' | 'water' | 'ocean' | 'soil' | 'veg' | 'hm' | 'hp' | 'gdd' | 'river' | 'seed'>;
// Whether land tile i touches water.
const shore = (w: Land, i: number) => {
  for (let d = 0; d < 6; d++) {
    const j = w.nb[i * 6 + d];
    if (j >= 0 && w.water[j]) return true;
  }
  return false;
};
// A seal skerry's weight on tile i: a small island (at most PLACING.skerry land tiles) of bare rock out in the sea, by how much open sea
// lies round it (its sea neighbours); 0 elsewhere.
function skerry(w: Land, i: number) {
  if (w.water[i] || w.soil[i] !== SOIL.ROCK) return 0;
  const isle = [i];
  for (let h = 0; h < isle.length && isle.length <= PLACING.skerry; h++)
    for (let d = 0; d < 6; d++) {
      const j = w.nb[isle[h] * 6 + d];
      if (j < 0) return 0; // the map's edge
      if (!w.water[j] && !isle.includes(j)) isle.push(j);
    }
  if (isle.length > PLACING.skerry) return 0;
  let sea = 0;
  for (let d = 0; d < 6; d++) {
    const j = w.nb[i * 6 + d];
    if (w.water[j] && w.ocean[j]) sea++;
  }
  return sea >= 3 ? sea : 0;
}
// The weight a land tile has as the site of a landmark of kind k, 0 where it cannot stand. An oak stands on a rise: stony soil (or the
// upper land) in a broadleaf wood or on open grass, so it is seldom on the best farmland (Kim: a trade-off, a bit away from good fields),
// and only south of the oak line (growing degree-days w.gdd at COVER.oakGdd or more: Kim, 19 Dec 2026, the forest type's rule).
// A boulder lies on till or stony ground, open or wooded, never on the shore or in a marsh; best near the hills, where the ice dropped most.
// @reads w.soil, w.veg: per tile, in the generator's loop over every tile, the ground a landmark stands on
function weight(w: Land, i: number, k: number) {
  if (k === LANDMARK.SEAL) return skerry(w, i);
  if (w.water[i] || w.river[i] || shore(w, i)) return 0;
  const s = w.soil[i],
    v = w.veg[i];
  if (k === LANDMARK.OAK) {
    const leafy = (v === VEG.WOOD && forestType(w, i) === B.FOREST) || v === VEG.GRASS;
    if (w.gdd[i] < COVER.oakGdd || !leafy || (s !== SOIL.TILL && s !== SOIL.STONY)) return 0;
    return s === SOIL.STONY ? 3 : 0.5 + 2 * w.hp[i];
  }
  if (s !== SOIL.TILL && s !== SOIL.STONY) return 0;
  return s === SOIL.STONY ? 2 : 1;
}
// The landmarks of a world in the making: a Uint8Array per tile of LANDMARK codes. Kind by kind (oaks first), each landmark drawn at random
// among the free tiles by their weight, then every tile within `apart` steps of it taken out.
function lay(w: Land) {
  const out = new Uint8Array(w.N),
    taken = new Uint8Array(w.N),
    rand = rng((w.seed ^ 0x1a2d3a4b) >>> 0);
  let land = 0;
  for (let i = 0; i < w.N; i++) if (!w.water[i]) land++;
  const count = Math.max(PLACING.least, Math.min(PLACING.most, Math.round(land / PLACING.per)));
  // every tile within `apart` steps of tile t marked taken (a walk outwards over the neighbours)
  const takeRound = (t: number) => {
    let ring = [t];
    taken[t] = 1;
    for (let r = 0; r < PLACING.apart && ring.length; r++) {
      const next: number[] = [];
      for (const i of ring)
        for (let d = 0; d < 6; d++) {
          const j = w.nb[i * 6 + d];
          if (j >= 0 && !taken[j]) ((taken[j] = 1), next.push(j));
        }
      ring = next;
    }
  };
  for (const k of [LANDMARK.OAK, LANDMARK.BOULDER, LANDMARK.SEAL])
    for (let n = 0; n < (k === LANDMARK.SEAL ? Math.min(count, PLACING.seals) : count); n++) {
      let sum = 0;
      const wt = new Float32Array(w.N);
      for (let i = 0; i < w.N; i++) if (!taken[i]) sum += wt[i] = weight(w, i, k);
      if (!(sum > 0)) break;
      let u = rand() * sum,
        at = -1;
      for (let i = 0; i < w.N && at < 0; i++) if ((u -= wt[i]) <= 0 && wt[i] > 0) at = i;
      if (at < 0) break;
      out[at] = k;
      takeRound(at);
    }
  return out;
}

export { lay, PLACING };

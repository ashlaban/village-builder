// @sys gen/landmarks [kernel]: the natural landmarks a generated world starts with (Kim, 19 Dec 2026): a few giant oaks, erratic
// boulders and seal skerries, a never-freezing spring and salmon rapids, each where its kind would stand, far apart
// design.md section 17, Natural landmarks. The codes and names are world/landmarks'. Listed before gen.ts, which calls lay.
import type { World } from '../types.ts';
import { colOf, rowOf } from '../world/grid.ts';
import { SOIL, VEG, forestType } from '../world/terrain.ts';
import { B } from '../world/biomes.ts';
import { COVER } from './biomes.ts';
import { rewood } from './cover.ts';
import { LANDMARK, near, relist, springWarmth } from '../world/landmarks.ts';
import { KIND, dropOf, whiteOf } from '../world/rivers.ts';
import type { Course } from '../world/rivers.ts';
import { ROCK } from '../world/geology.ts';
import { mulberry32 as rng } from './noise.ts';
import * as Skerry from './skerry.ts';

// @tunable PLACING: how many and how far apart (Kim, 19 Dec 2026: only a few to an archipelago; Proposed numbers): of each kind one
// for every `per` land tiles, at least `least` and at most `most` (seal skerries at most `seals`: Kim 20 Dec, a few); no two landmarks
// within `apart` steps of each other; a seal skerry an island of at most `skerry` tiles; a never-freezing spring at most `springs` (one)
// in a deep valley: a tile at least `valley` metres below the mean of the land within three steps, with at least `ringFields` tiles round
// it a farmer could break; salmon rapids at most `rapids` (one), where the river drops `steep` metres or more over its tile (one in a
// hundred, as the great salmon rapids do); a flower meadow (layMeadow) more than `aside` steps from any other. home, by kind: a boulder,
// a skerry, a spring, the rapids and the meadow are drawn to country where farms will lie, near enough to matter (Kim, 21 Dec 2026):
// their weight is times (`far` + the share of open till within `reach` steps, as far as each kind's bonus is walked to) to the power
// `pull`, a boulder's the weakest, since it is the easiest to be near; `far` leaves them a place where no such country lies. The first
// seal skerry is raised (gen/skerry; Kim, 22 Dec 2026) off a coast of such country, its share to the power `raised`; the others are the
// sea's own islets. Proposed.
const PLACING = {
  per: 1500,
  least: 1,
  most: 3,
  seals: 2,
  springs: 1,
  rapids: 1,
  steep: 1.5,
  apart: 12,
  aside: 5,
  skerry: 3,
  valley: 25,
  ringFields: 4,
  far: 0.01,
  raised: 4,
  home: {
    [LANDMARK.BOULDER]: { reach: 6, pull: 1 },
    [LANDMARK.SEAL]: { reach: 9, pull: 2 },
    [LANDMARK.SPRING]: { reach: 6, pull: 2 },
    [LANDMARK.RAPIDS]: { reach: 6, pull: 4 },
    [LANDMARK.MEADOW]: { reach: 6, pull: 4 },
  } as Record<number, { reach: number; pull: number }>,
};

type Land = Pick<
  World,
  | 'N'
  | 'COLS'
  | 'nb'
  | 'water'
  | 'ocean'
  | 'soil'
  | 'veg'
  | 'hm'
  | 'hp'
  | 'he'
  | 'metres'
  | 'tJan'
  | 'tJul'
  | 'gdd'
  | 'river'
  | 'seed'
  | 'biome'
  | 'trees'
  | 'treesMax'
> &
  Skerry.Sea &
  Course;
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
// A never-freezing spring's weight on tile i: the metres its valley is deeper than PLACING.valley, times the tiles round it a farmer could
// break (land, not a river, of till, stony, sandy or leached soil: the warmth it brings is for fields, Kim 19 Dec 2026), at least
// `ringFields` of them; 0 on water, a river, the shore or bare rock.
function wellspring(w: Land, i: number) {
  if (w.water[i] || w.river[i] || shore(w, i) || w.soil[i] === SOIL.ROCK || w.soil[i] === SOIL.NONE) return 0;
  const deep = valley(w, i) - PLACING.valley;
  if (deep <= 0) return 0;
  let fields = 0;
  for (let d = 0; d < 6; d++) {
    const j = w.nb[i * 6 + d],
      s = j < 0 ? SOIL.NONE : w.soil[j];
    if (
      j >= 0 &&
      !w.water[j] &&
      !w.river[j] &&
      (s === SOIL.TILL || s === SOIL.STONY || s === SOIL.SAND || s === SOIL.LEACHED)
    )
      fields++;
  }
  return fields >= PLACING.ringFields ? deep * fields : 0;
}
// Salmon rapids' weight on tile i: the root of its river's catchment where it drops PLACING.steep metres or more, no brook, and neither
// there nor on its course to the sea a fall (world/rivers whiteOf), which salmon cannot climb; 0 elsewhere.
function salmonWater(w: Land, i: number) {
  if (w.water[i] || w.river[i] < KIND.brook || dropOf(w, i) < PLACING.steep) return 0;
  let j = i;
  for (let n = 0; j >= 0 && !w.ocean[j]; j = w.riverTo[j]) if (whiteOf(w, j) === 2 || n++ > w.N) return 0;
  return j >= 0 ? Math.sqrt(w.river[i]) : 0;
}
// How deep a valley tile i lies in: the metres it lies below the mean height of the land within three steps of it.
function valley(w: Land, i: number) {
  let ring = [i],
    sum = 0,
    n = 0;
  const seen = new Set([i]);
  for (let d = 0; d < 3; d++) {
    const next: number[] = [];
    for (const t of ring)
      for (let k = 0; k < 6; k++) {
        const j = w.nb[t * 6 + k];
        if (j < 0 || seen.has(j)) continue;
        seen.add(j);
        next.push(j);
        if (!w.water[j]) ((sum += w.he[j]), n++);
      }
    ring = next;
  }
  return n ? (sum / n - w.he[i]) * w.metres : 0;
}
// Of a world, homely(i, reach): the share of the tiles within `reach` steps of tile i that are open grass on till, where villages settle and
// break their fields. The tiles are summed along each row once, so a share takes a difference of two sums for each row of its hexagon.
// @reads w.soil, w.veg: per tile, in the generator's loop, the ground farms are laid on
function farmCountry(w: Land) {
  const { N, COLS } = w,
    ROWS = N / COLS,
    good = (i: number) => (!w.water[i] && !w.river[i] && w.soil[i] === SOIL.TILL && w.veg[i] === VEG.GRASS ? 1 : 0),
    before = new Int32Array(ROWS * (COLS + 1)); // the good tiles of each row before each column
  for (let i = 0; i < N; i++) {
    const at = i + rowOf(w, i);
    before[at + 1] = before[at] + good(i);
  }
  return (i: number, reach: number) => {
    const row = rowOf(w, i),
      mid = 2 * colOf(w, i) + (row & 1); // in half tiles: every other row lies half a tile east
    let sum = -good(i);
    for (let r = Math.max(0, row - reach); r <= Math.min(ROWS - 1, row + reach); r++) {
      const wide = 2 * reach - Math.abs(r - row),
        from = Math.max(0, (mid - wide - (r & 1)) / 2),
        to = Math.min(COLS - 1, (mid + wide - (r & 1)) / 2);
      sum += before[r * (COLS + 1) + to + 1] - before[r * (COLS + 1) + from];
    }
    return sum / (3 * reach * (reach + 1));
  };
}
// The weight a land tile has as the site of a landmark of kind k, 0 where it cannot stand. An oak stands on a rise: stony soil (or the
// upper land) in a broadleaf wood or on open grass, so it is seldom on the best farmland (Kim: a trade-off, a bit away from good fields),
// and only south of the oak line (growing degree-days w.gdd at COVER.oakGdd or more: Kim, 19 Dec 2026, the forest type's rule).
// A boulder lies on till or stony ground, open or wooded, never on the shore or in a marsh; best near the hills, where the ice dropped most.
// @reads w.soil, w.veg, w.gdd: per tile, in the generator's loop over every tile, the ground a landmark stands on and its warmth
function weight(w: Land, i: number, k: number) {
  if (k === LANDMARK.SEAL) return skerry(w, i);
  if (k === LANDMARK.SPRING) return wellspring(w, i);
  if (k === LANDMARK.RAPIDS) return salmonWater(w, i);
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
// The sea tile a seal skerry is raised at, drawn from `rand` among the sites off farm country not `taken`, and raised; -1 where none is.
function raised(w: Land, homely: ReturnType<typeof farmCountry>, taken: Uint8Array, rand: () => number) {
  const sites: [number, number, number][] = []; // the site, its second tile, its weight
  let sum = 0;
  for (let i = 0; i < w.N; i++) {
    const two = taken[i] ? -1 : Skerry.site(w, i),
      good = two < 0 ? 0 : homely(i, PLACING.home[LANDMARK.SEAL].reach) ** PLACING.raised;
    if (good > 0) (sites.push([i, two, good]), (sum += good));
  }
  let u = rand() * sum;
  for (const [i, two, good] of sites)
    if ((u -= good) <= 0) {
      Skerry.raise(w, i, two);
      return i;
    }
  return -1;
}
// The landmarks of a world in the making: a Uint8Array per tile of LANDMARK codes, with a seal skerry raised out of its sea and the never-freezing springs'
// warmth written into its normal. Kind by kind (oaks first), each landmark drawn at random
// among the free tiles by their weight, then every tile within `apart` steps of it taken out.
// Laid before the regions, the bedrock, the water table and the currents, which see the raised islet. `on` false: none, the land untouched
// (the page's Options; Kim, 23 Dec 2026).
function lay(w: Land, on = true) {
  const out = new Uint8Array(w.N);
  if (!on) return out;
  const taken = new Uint8Array(w.N),
    homely = farmCountry(w), // the islet raised below takes no farm country, only sea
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
  const caps: Record<number, number> = {
    [LANDMARK.SEAL]: PLACING.seals,
    [LANDMARK.SPRING]: PLACING.springs,
    [LANDMARK.RAPIDS]: PLACING.rapids,
  };
  const most = (k: number) => Math.min(count, caps[k] ?? count);
  for (const k of [LANDMARK.OAK, LANDMARK.BOULDER, LANDMARK.SEAL, LANDMARK.SPRING, LANDMARK.RAPIDS]) {
    const wt = new Float32Array(w.N),
      home = PLACING.home[k];
    for (let i = 0; i < w.N; i++) {
      wt[i] = weight(w, i, k);
      if (wt[i] > 0 && home) wt[i] *= (PLACING.far + homely(i, home.reach)) ** home.pull;
    }
    const isle = k === LANDMARK.SEAL ? raised(w, homely, taken, rand) : -1;
    if (isle >= 0) {
      out[isle] = k;
      takeRound(isle);
    }
    for (let n = isle >= 0 ? 1 : 0; n < most(k); n++) {
      let sum = 0;
      for (let i = 0; i < w.N; i++) sum += taken[i] ? (wt[i] = 0) : wt[i];
      if (!(sum > 0)) break;
      let u = rand() * sum,
        at = -1;
      for (let i = 0; i < w.N && at < 0; i++) if ((u -= wt[i]) <= 0 && wt[i] > 0) at = i;
      if (at < 0) break;
      out[at] = k;
      takeRound(at);
    }
  }
  const warmed = springWarmth({ ...w, landmark: out }); // the springs' warmth in the normal (w.tJan, w.gdd), before anything reads it
  rewood(w, warmed); // and the woods round them of the type that warmth grows
  return out;
}

// The flower meadow (Kim, 23 Dec 2026), at most one, set into the landmarks `out` once the bedrock is known: open grass on till over
// limestone, a tile a farm could plough and `ringFields` or more of the same round it, drawn towards farm country, more than `aside`
// steps from the other landmarks (laid last, `apart` would leave it no room on half the worlds). Returns `out`.
// @reads w.soil, w.veg: per tile, in the generator's loop, the ground a meadow lies on
function layMeadow(w: Land & Pick<World, 'rock'>, out: Uint8Array, on = true) {
  if (!on) return out;
  const open = (i: number) =>
      i >= 0 && !w.water[i] && !w.river[i] && w.soil[i] === SOIL.TILL && w.veg[i] === VEG.GRASS && !shore(w, i),
    homely = farmCountry(w),
    marks = { landmark: out, COLS: w.COLS },
    home = PLACING.home[LANDMARK.MEADOW],
    sites: [number, number][] = [];
  let sum = 0;
  for (let i = 0; i < w.N; i++) {
    if (!open(i) || w.rock[i] !== ROCK.LIMESTONE) continue;
    let ring = 0;
    for (let d = 0; d < 6; d++) if (open(w.nb[i * 6 + d])) ring++;
    if (ring < PLACING.ringFields) continue;
    if (Object.values(LANDMARK).some((k) => k && near(marks, i, k, PLACING.aside))) continue;
    const good = (PLACING.far + homely(i, home.reach)) ** home.pull;
    (sites.push([i, good]), (sum += good));
  }
  let u = rng((w.seed ^ 0x5b10f3a7) >>> 0)() * sum;
  for (const [i, good] of sites)
    if ((u -= good) <= 0) {
      out[i] = LANDMARK.MEADOW;
      relist(marks);
      break;
    }
  return out;
}

export { lay, layMeadow, farmCountry, PLACING };

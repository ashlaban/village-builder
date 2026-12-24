// @sys sim/layout [kernel]: placing villages (a green, and a farm at a time round it, by its land), farmsteads, fields and fences on the map
import type { Field, State, Village, World, Farmstead, ProjectPlan, LaidVillage } from '../types.ts';
import { anyNeighbour } from '../world/grid.ts';
import { B } from '../world/biomes.ts';
import { VEG, setVeg } from '../world/terrain.ts';
import { WOOD, SPEED, YEAR_DAYS } from './rules.ts';
import {
  RIVER,
  CROPS,
  openGround as farmable,
  byRiver,
  fertility,
  clearable,
  clearedFertility,
  wetLoss,
  landFactor,
} from './crops.ts';
import { bfs, hexSteps, cutsOff, rimFull } from './hex.ts';
import { siteCarry, carryRank } from './carry.ts';
import { drawnName, nameVillages, nameFarms, loneFarmName } from './names.ts';
import * as M_sim_walking from './walking.ts';
import { PATHS, walkable } from './walking.ts';
import { initWear, wearIn } from './paths.ts';
import { initGates, faceGate, gateSide, gateSteps } from './entrances.ts';
import { initFish } from './fish.ts';
import { initForage } from './forage.ts';
import { newField } from './fieldrec.ts';
import { formed } from './forms.ts';

/** A stretch of a village's fence (sim/layout makeFence): its hex edges by tile, its condition at condAt (sim/belongings fenceCondition). */
export interface FenceStretch {
  id: number;
  edges: { x1: number; y1: number; x2: number; y2: number; tile: number; ang: number }[];
  cond: number;
  condAt: number;
  owner: { type: string; id: number } | null;
  tile: number;
  mx: number;
  my: number;
}

// names at seeding

// ---- placing farms: houses, fields, fences ----
// A farm's fields lie within FIELD_REACH walking steps of its house (VB-109).
const FIELD_REACH = 4;
// What a step from the house costs a field, against its fertility (meadow 1): the fields lie close to the house (was 0.15; Kim, 12 Nov).
const FIELD_NEAR = 0.3;
// How a field's site is scored, one rule for the generator, the editor, a new plot and a head in play (Kim, 27 Nov: no difference in
// the placing logic of a farm head and the village generator): the head's reckoning (sim/fieldplans siteScore, which sets it at load:
// the grain a year for each hour a year the field costs, the walk out by the house's gate counted), (w, tile, steps) => score. Until it is
// set (a module loaded alone), fertility less FIELD_NEAR a step.
type FieldScore = (w: World, t: number, d: number) => number;
const FIELD_RULE: { score: FieldScore } = {
  score: (w: World, t: number, d: number) => fertility(w, t) - FIELD_NEAR * d,
};
const useFieldScore = (fn: FieldScore) => {
  FIELD_RULE.score = fn;
};
const nextTo = (w: World, t: number, set: Set<number>) => anyNeighbour(w, t, (j) => set.has(j));
// n free farmable tiles in one connected block (each touching another, by hex neighbour) within FIELD_REACH walking steps of the house
// out by its gate (sim/entrances gateSteps; a site with no house yet, by the gate it would have, facing `toward`, VB-1951),
// none in `avoid` (the ground kept open: a street's tiles and the tiles round a green). A field may touch a house, its own or
// another's (Kim, 12 Nov: the fields lie close). Grown from each candidate tile, taking the best
// neighbouring candidate each time; of these blocks, the one with the highest summed score (FIELD_RULE, the head's).
// Null when no block of n exists. ok (optional): a test every tile of the block passes (a village's fields lie outward of their house).
// cleared: a wooded tile is read as the meadow it becomes when grubbed (sim/crops clearable; a new village's site, VB-786).
function placeFields(
  w: World,
  used: Set<number>,
  house: number,
  n: number,
  avoid: Set<number> | null,
  ok: ((t: number) => boolean) | null = null,
  cleared = false,
  toward = -1,
) {
  const score = new Map<number, number>(),
    may = cleared ? clearable : farmable;
  for (const [t, d] of gateSteps(w, house, FIELD_REACH, gateSide(w, house, toward))) {
    if (d >= 1 && may(w, t) && !used.has(t) && !(avoid && avoid.has(t)) && (!ok || ok(t)))
      score.set(t, FIELD_RULE.score(w, t, d));
  }
  let best: number[] | null = null,
    bs = -Infinity;
  for (const [seed, s0] of score) {
    const block = [seed],
      inBlock = new Set(block);
    let s = s0;
    while (block.length < n) {
      let pick = -1,
        ps = -Infinity;
      for (const b of block)
        for (let k = 0; k < 6; k++) {
          const j = w.nb[b * 6 + k],
            sj = score.get(j);
          if (j >= 0 && !inBlock.has(j) && sj !== undefined && sj > ps) {
            ps = sj;
            pick = j;
          }
        }
      if (pick < 0) break;
      block.push(pick);
      inBlock.add(pick);
      s += ps;
    }
    if (block.length === n && s > bs) {
      bs = s;
      best = block;
    }
  }
  return best;
}
// The score of a house site in a village (VB-688: the generator's and a plot's, sim/expansion findSite, alike): near the green (d walking
// steps from it), not crowded (touch: houses beside it), on a tile neither stony, wet nor wooded; the land it farms is scored beside it.
function houseScore(w: World, t: number, d: number, touch: number) {
  const b = w.biome[t];
  return (
    -HOUSE.far * d -
    HOUSE.crowd * Math.max(0, touch - 1) -
    (d === 1 ? 0 : HOUSE.offGreen) -
    (1.5 * w.stones[t]) / 255 -
    (b === B.MARSH ? 2 : b === B.HILLS ? 0.5 : b === B.FOREST || b === B.PINE ? 0.5 : 0)
  );
}
// cleared: a wooded site, and the wooded land round it, read as the meadow it becomes when grubbed (a new village's site, VB-786).
function siteScore(w: World, c: number, cleared = false) {
  const woodSite = w.biome[c] === B.FOREST || w.biome[c] === B.PINE;
  if (cleared ? !clearable(w, c) || (w.biome[c] !== B.MEADOW && !woodSite) : !farmable(w, c) || w.biome[c] !== B.MEADOW)
    return -1;
  const { dist } = bfs(w, c, 3, walkable(w));
  let farm = 0;
  for (const [j] of dist)
    if (cleared ? clearable(w, j) : farmable(w, j)) farm += cleared ? clearedFertility(w, j) : fertility(w, j);
  const { dist: d6 } = bfs(w, c, 6, walkable(w));
  let wood = 0,
    shore = 0,
    river = Infinity;
  // steps to the nearest river: one more than to the nearest bank on this side (a river tile is not walked on but at a ford)
  for (const [j, d] of d6) {
    const b = w.biome[j];
    if (b === B.FOREST || b === B.PINE) wood++;
    if (byRiver(w, j) && d + 1 < river) river = d + 1;
  }
  for (let k = 0; k < 6; k++) {
    const j = w.nb[c * 6 + k];
    if (j >= 0 && w.water[j]) shore++;
  }
  return farm + Math.min(wood, 12) * 0.6 + (shore > 0 ? 4 : 0) + (RIVER.site[river] || 0) - w.hp[c] * 6;
}

// The land a village fences: its green, houses and fields, and the yards and gaps they close in: every tile within their reach from the
// green that open land outside cannot reach without crossing them, and any tile with four or more of its six neighbours inside.
function enclose(w: World, inner: Set<number>, centre: number) {
  const out = new Set(inner);
  let r = 0;
  for (const t of inner) r = Math.max(r, hexSteps(w, centre, t));
  const { dist } = bfs(w, centre, r + 1, () => true),
    outside = new Set<number>(),
    q: number[] = [];
  for (const [t, d] of dist)
    if (d === r + 1 && !out.has(t)) {
      outside.add(t);
      q.push(t);
    }
  for (let h = 0; h < q.length; h++)
    for (let k = 0; k < 6; k++) {
      const j = w.nb[q[h] * 6 + k];
      if (j >= 0 && dist.has(j) && !out.has(j) && !outside.has(j)) {
        outside.add(j);
        q.push(j);
      }
    }
  for (const [t] of dist) if (!outside.has(t) && !w.water[t]) out.add(t);
  for (const [t] of dist) {
    if (out.has(t) || w.water[t]) continue;
    let n = 0;
    for (let k = 0; k < 6; k++) if (out.has(w.nb[t * 6 + k])) n++;
    if (n >= 4) out.add(t);
  }
  return out;
}
// Fence (gärdesgård) around an infield: hex edges between enclosed land and open land, split into stretches.
// open: the centre is a green, open ground that ways cross from every side (VB-402): no fence runs along it.
function makeFence(
  w: World,
  infield: Set<number>,
  centre: number,
  owner: { type: string; id: number } | null,
  stretches: number,
  rand: () => number,
  open = false,
) {
  const NA = [0, -60, -120, 180, 120, 60],
    edges: { x1: number; y1: number; x2: number; y2: number; tile: number; ang: number }[] = [];
  for (const i of infield)
    for (let d = 0; d < 6; d++) {
      const j = w.nb[i * 6 + d];
      if (j < 0 || infield.has(j) || w.water[j] || (open && i === centre)) continue;
      const a0 = ((NA[d] - 30) * Math.PI) / 180,
        a1 = ((NA[d] + 30) * Math.PI) / 180,
        R = w.R;
      const x1 = w.hx[i] + Math.cos(a0) * R,
        y1 = w.hy[i] + Math.sin(a0) * R,
        x2 = w.hx[i] + Math.cos(a1) * R,
        y2 = w.hy[i] + Math.sin(a1) * R;
      edges.push({
        x1,
        y1,
        x2,
        y2,
        tile: i,
        ang: Math.atan2((y1 + y2) / 2 - w.hy[centre], (x1 + x2) / 2 - w.hx[centre]),
      });
    }
  edges.sort((a, b) => a.ang - b.ang);
  const out: FenceStretch[] = [];
  const per = Math.max(1, Math.ceil(edges.length / stretches));
  for (let k = 0; k < edges.length; k += per) {
    const es = edges.slice(k, k + per),
      m = es[(es.length / 2) | 0];
    out.push({
      id: out.length,
      edges: es,
      cond: 0.75 + rand() * 0.25,
      condAt: 0, // stamped at seeding (sim/belongings seedFences)
      owner: owner && { ...owner }, // a stretch's own: records sets each one's id when its farm is taken (VB-247)
      tile: m.tile,
      mx: (m.x1 + m.x2) / 2,
      my: (m.y1 + m.y2) / 2,
    });
  }
  return out;
}

// A farm of no village (a test's bare farm) has village null.
type NoVillageFarm = Omit<Farmstead, 'village'> & { village: number | null };
function makeFarmstead(
  w: World,
  id: number,
  house: number,
  fields: number[],
  village: LaidVillage,
  used: Set<number>,
): Farmstead;
function makeFarmstead(
  w: World,
  id: number,
  house: number,
  fields: number[],
  village: null,
  used: Set<number>,
): NoVillageFarm;
function makeFarmstead(
  w: World,
  id: number,
  house: number,
  fields: number[],
  village: LaidVillage | null,
  used: Set<number>,
): NoVillageFarm {
  used.add(house);
  for (const j of fields) used.add(j);
  if (w.dev) w.dev[house] = 3; // a house raised in play; a generated one is marked when the land is finished (finishLand)
  faceGate(w, house, village ? village.center : -1); // its gate, toward the nearest way or the green, before its fields (VB-1951)
  const a = (((w.hrnd[house] * 6) | 0) * Math.PI) / 3;
  return formed('farmstead', {
    id,
    house,
    fields: fields.map((t: number, k: number) => newField(w, k, t)),
    village: village ? village.id : null,
    household: null,
    name: '',
    rowAngle: a,
    fence: null,
    meadows: [],
    grade: 'ground', // a house stands on the bare ground until raised onto stone (sim/building, VB-332)
  });
}

// A site siteScore refuses (-1: not farmable meadow, a river's course) is never taken.
// cache (optional): a Float32Array of NaN that remembers site scores between calls on the same world. A village stands only within reach
// of a wood: WOOD.least wooded tiles within WOOD.reach walking steps (VB-326), asked only of a site that would be the best so far.
const NONE = new Set<number>();
function findSite(
  w: World,
  rand: () => number,
  comp: unknown,
  filter: (i: number) => boolean,
  cache: Float32Array | null = null,
) {
  let best = -1,
    bs = -Infinity;
  for (let i = 0; i < w.N; i++) {
    if (w.biome[i] !== B.MEADOW || (i * 7919) % 5 || !filter(i)) continue;
    if (cache && cache[i] !== cache[i]) cache[i] = siteScore(w, i);
    const sc = cache ? cache[i] : siteScore(w, i),
      s = sc + rand() * 2;
    if (sc >= 0 && s > bs && woodNear(w, NONE, i, WOOD.least).length >= WOOD.least) {
      bs = s;
      best = i;
    }
  }
  return best;
}
// ---- the form of a village: houses round a green, each where its land is best ----
// A village laid out by its land (Kim, 12 Nov; it was a street and a row, VB-113): the green, then a farm at a time. A house stands on
// a tile touching the green or hanging together with the village so far (its tile or a neighbour touches one of its houses, or its
// tile one of its fields, so the village grows out past the fields of its first farms); it keeps off
// stony and wet ground, and would rather have open ground on most sides than neighbours on all: touching one house costs nothing,
// each one more costs `crowd` (houseScore orders the sites to try). Of the `tries` best such sites, the house stands where its farm is
// carries its household with the fewest hours a person a year (sim/carry siteCarry, Kim, 14 Dec 2026: the fields within FIELD_REACH
// best first, the fishing, the walk to them and the day's water from the green's well; the meadows come later, in play). Its fields lie
// no nearer the green than the house, so the green stays the village's centre, and off the ring round the green, which stays open;
// a site whose fields find no room, or only ground too poor to feed a household (`land`), is no site. The village has no laid
// street: its lanes wear in where its people walk (sim/paths). fieldsAt, yards (the ground kept open: the tiles round a green) and
// homes (houses and greens) are kept by the settlement generator across villages.
const HOUSE = {
  reach: 8,
  far: 0.3,
  crowd: 0.9,
  offGreen: 1.4,
  wander: 1.6,
  land: 2.4,
  tries: 16,
};
// The test of a field tile for the house at h: no nearer the green than the house, by the steps from it (fromGreen).
const outwardOf = (fromGreen: Map<number, number>, h: number) => (t: number) => {
  const g = fromGreen.get(h); // a site is within reach of the green
  return g !== undefined && (fromGreen.get(t) ?? Infinity) >= g;
};
// What house site t carries among the land `used` so far, as sim/carry ranks it; its water `fetch` hours a day (the green's well).
// A wood is read as the ground it is once felled and grubbed (sim/crops clearable; Kim, 16 Dec).
const siteRank = (w: World, t: number, used: Set<number>, fetch: number) =>
  carryRank(siteCarry(w, t, FIELD_REACH, (j) => j === t || !used.has(j), fetch, [], undefined, {}));
// The summed fertility of a block of fields, as their ground is now (a wood's own, VB-1525).
const blockWorth = (w: World, block: number[]) => block.reduce((sum: number, j: number) => sum + fertility(w, j), 0);
// The house site of `open` (best first) whose land carries its household with the least work, with its fields (`fieldsOf`, worth at least
// `worth`): of the first HOUSE.tries sites; where none of them finds its fields, of the next, and so on. Null where none does.
function bestHouse(
  w: World,
  used: Set<number>,
  open: [number, number][],
  reach: Map<number, number>,
  fieldsOf: (t: number) => number[] | null,
  worth: number,
) {
  let best: [number, number[]] | null = null,
    bs = -Infinity;
  for (let k = 0; k < open.length && !best; k += HOUSE.tries)
    for (const [t] of open.slice(k, k + HOUSE.tries)) {
      used.add(t); // placeFields takes no used tile
      const fields = fieldsOf(t);
      used.delete(t);
      if (!fields || blockWorth(w, fields) < worth) continue;
      const sc = siteRank(w, t, used, (2 * (reach.get(t) ?? HOUSE.reach)) / SPEED);
      if (sc > bs) {
        bs = sc;
        best = [t, fields];
      }
    }
  return best;
}
// The ground the settlement generator keeps across its villages: fields, yards (kept open: the tiles round a green), houses and greens
interface Kept {
  fieldsAt: Set<number>;
  yards: Set<number>;
  homes: Set<number>;
}
// scant: a village short of farmland (findHeadland), whose farms start with one field, on ground a richer village would pass by.
function buildVillage(
  w: World,
  used: Set<number>,
  rand: () => number,
  center: number,
  nFarms: number,
  farmsteads: Farmstead[],
  villages: LaidVillage[],
  kept: Kept,
  houseAt = -1,
  scant = false,
) {
  const { fieldsAt, yards, homes } = kept;
  const name = drawnName(rand, villages); // named when all are laid (nameVillages)
  const village: LaidVillage = formed('village', {
    id: villages.length,
    name,
    center,
    farmsteads: [],
    rotation: 'every',
    fence: [],
    wood: [],
    grain: {},
    ledger: [],
    totals: [],
    green: true,
    well: center,
  });
  used.add(center);
  const mine = new Set([center]),
    near = new Set<number>(),
    tilled = new Set<number>();
  const build = (t: number) => {
    mine.add(t);
    for (let k = 0; k < 6; k++) {
      const j = w.nb[t * 6 + k];
      if (j >= 0) near.add(j);
    }
  };
  build(center);
  if (houseAt < 0) for (const t of near) yards.add(t); // the ring round the green stays open (no green round a house by hand)
  const reach = bfs(w, center, scant ? HEADLAND.houses : HOUSE.reach, walkable(w)).dist;
  const fromGreen = bfs(w, center, HOUSE.reach + FIELD_REACH, walkable(w)).dist,
    outward = (h: number) => outwardOf(fromGreen, h);
  // no route crosses a house: this village's so far (mine, but its green) and the other villages' (homes)
  const walk = walkable(w),
    house = (j: number) => j !== center && (mine.has(j) || homes.has(j)),
    shut = (j: number) => j < 0 || !walk(j) || house(j);
  // the house sites still open, with their scores, best first
  const sites = (): [number, number][] => {
    if (houseAt >= 0 && !farmsteads.length && clearable(w, houseAt)) return [[houseAt, 0]]; // a landing chosen by hand (Kim, 1 Dec)
    const out: [number, number][] = [];
    for (const [t, d] of reach) {
      if (d < 1 || used.has(t) || !clearable(w, t) || !(near.has(t) || nextTo(w, t, near) || nextTo(w, t, tilled)))
        continue;
      if (cutsOff(w, t, shut, house) || rimFull(w, center, t, house)) continue;
      let touch = 0;
      for (let k = 0; k < 6; k++) if (mine.has(w.nb[t * 6 + k]) && w.nb[t * 6 + k] !== center) touch++;
      out.push([t, houseScore(w, t, d, touch) + rand() * HOUSE.wander]);
    }
    return out.sort((x, y) => y[1] - x[1] || x[0] - y[0]);
  };
  for (let n = 0; n < nFarms; n++) {
    const siteAt = (t: number) => placeFields(w, used, t, scant ? 1 : 3, yards, outward(t), true, center),
      best = bestHouse(w, used, sites(), reach, siteAt, scant ? HEADLAND.worth : HOUSE.land);
    if (!best) break;
    const f = makeFarmstead(w, farmsteads.length, best[0], best[1], village, used);
    farmsteads.push(f);
    village.farmsteads.push(f.id);
    homes.add(best[0]);
    build(best[0]);
    for (const j of best[1]) {
      fieldsAt.add(j);
      tilled.add(j);
    }
  }
  return greenOrLone(village, farmsteads, used, center);
}
// @tunable HEADLAND (Kim, 24 Dec 2026: one village in four stands on a headland short of farmland, so that it buys part of its grain; the
// other numbers Proposed): `every`, one village in so many; `houses`, the most steps from the green to a house, so that no field lies more
// than FIELD_REACH beyond; `least` and `most`, the tiles within a field's reach that may ever be farmed (woods to clear included);
// `farm`, such tiles a farm, its house's own among them, which sets how many farms it gets, at most `farms`; `soil`, the least mean
// fertility of that land (meadow 1), and `worth`, of a farm's first field: it is short of land, not on bad land; `far`, the most
// walking steps to another village's green, near enough to deal with often; `luck`, how much chance weighs against room for houses, in tiles.
const HEADLAND = {
  every: 4,
  houses: 3,
  least: 10,
  most: 23,
  farm: 2,
  farms: 10,
  soil: 0.7,
  worth: 0.6,
  far: 48,
  luck: 4,
};
// The green of a village on a headland and its number of farms, or null where the map has no such place: a tile with little farmland about
// it (HEADLAND), near another village (`centres`, their greens) and a wood; of those, the one with most room for its houses, and luck. A
// wood may be cleared for it, since headlands are stony or wooded more often than the meadow findSite asks for.
function findHeadland(w: World, rand: () => number, filter: (i: number) => boolean, centres: number[]) {
  const near = new Set<number>(),
    walk = walkable(w);
  for (const c of centres) for (const t of bfs(w, c, HEADLAND.far, walk).dist.keys()) near.add(t);
  let best: { center: number; farms: number } | null = null,
    bs = -Infinity;
  for (const i of near) {
    if (!clearable(w, i) || !filter(i)) continue;
    let land = 0,
      soil = 0,
      room = 0;
    for (const [t, d] of bfs(w, i, HEADLAND.houses + FIELD_REACH, walk).dist)
      if (clearable(w, t)) {
        land++;
        if (d <= HEADLAND.houses) room++;
        soil += fertility(w, t);
      }
    if (land < HEADLAND.least || land > HEADLAND.most || soil < land * HEADLAND.soil) continue;
    const s = room + rand() * HEADLAND.luck;
    if (s > bs && woodNear(w, NONE, i, WOOD.least).length >= WOOD.least) {
      bs = s;
      best = { center: i, farms: Math.min(HEADLAND.farms, Math.floor(land / HEADLAND.farm)) };
    }
  }
  return best;
}
// The village laid: its green and well when it came to two farms or more (a village that starts with its green starts with its well on
// it, whatever its ground: design.md, Water by the site, At the start; VB-1584: the well's tile, null for none); a village that came to
// one farm is a lone farm: its centre is the house, and the ground meant for the green is free again (unless the house stands on it).
function greenOrLone(village: LaidVillage, farmsteads: Farmstead[], used: Set<number>, center: number) {
  village.green = village.farmsteads.length >= 2;
  village.well = village.green ? center : null;
  if (village.farmsteads.length === 1) {
    if (farmsteads[village.farmsteads[0]].house !== center) used.delete(center);
    village.center = farmsteads[village.farmsteads[0]].house;
  }
  return village;
}
// Up to n wooded tiles within WOOD.reach walking steps of `from`, nearest first, none a house or field (`used`) or in `taken`.
function woodNear(w: World, used: Set<number>, from: number, n: number, taken: Set<number> | null = null) {
  const out: [number, number][] = [];
  for (const [j, d] of bfs(w, from, WOOD.reach, walkable(w)).dist) {
    if ((w.biome[j] === B.FOREST || w.biome[j] === B.PINE) && !used.has(j) && !(taken && taken.has(j)))
      out.push([j, d]);
  }
  return out
    .sort((a, b) => a[1] - b[1] || a[0] - b[0])
    .slice(0, n)
    .map(([j]) => j);
}
// What is built stands on cleared ground (Kim, 16 Dec: the normal building rules, the tile cleared first): a house, a field or a green laid
// on a wooded tile has its trees felled and its stumps grubbed, and the tile is grass (meadow, or hills on stony soil), as sim/forest
// clearTile leaves it in play. A field keeps the ground it was laid on (sim/fieldrec, its forest soil's fertility, VB-1525), read when
// it was made. Before the villages' woods are chosen, so no village holds a cleared tile as its wood.
function clearSites(w: World, villages: LaidVillage[], farmsteads: Farmstead[]) {
  const clear = (t: number) => {
    if (w.biome[t] !== B.FOREST && w.biome[t] !== B.PINE) return;
    w.trees[t] = 0;
    w.treesMax[t] = 0;
    setVeg(w, t, VEG.GRASS);
  };
  for (const f of farmsteads) {
    clear(f.house);
    for (const fd of f.fields) clear(fd.tile);
  }
  for (const v of villages) if (v.green) clear(v.center);
}
// bare: the farms keep their houses only; the fields they would have had stay unmade meadow, with their stones. Each village's wood
// (VB-326): WOOD.perHousehold of the nearest wooded tiles for each of its farms, at least WOOD.least, none another village's; sim/territory
// reckons it again once the land is held.
function finishLand(
  w: World,
  villages: LaidVillage[],
  farmsteads: Farmstead[],
  used: Set<number>,
  rand: () => number,
  bare = false,
) {
  if (bare)
    for (const f of farmsteads) {
      for (const fd of f.fields) used.delete(fd.tile);
      f.fields = [];
    }
  clearSites(w, villages, farmsteads);
  const taken = new Set<number>();
  for (const v of villages) {
    const n = Math.min(WOOD.cap, Math.max(WOOD.least, WOOD.perHousehold * v.farmsteads.length));
    v.wood = woodNear(w, used, v.center, n, taken);
    for (const t of v.wood) taken.add(t);
    const vin = new Set([v.center]);
    for (const f of farmsteads)
      if (f.village === v.id) {
        vin.add(f.house);
        for (const fd of f.fields) vin.add(fd.tile);
      }
    v.fence = makeFence(w, enclose(w, vin, v.center), v.center, { type: 'village', id: v.id }, 8, rand, v.green);
  }
  for (const f of farmsteads) for (const fd of f.fields) w.stones[fd.tile] = 0; // fields are already made: no stones
  w.dev = new Uint8Array(w.N);
  M_sim_walking.dropGround(w); // the land is laid anew: the ground is compiled again at the first step (VB-808)
  for (const j of used) w.dev[j] = 1;
  for (const f of farmsteads) w.dev[f.house] = 3; // a house: no way wears through it (sim/paths)
  for (const v of villages) if (v.green) w.dev[v.center] = 2; // the green is open ground: the ways that meet there cross it (draw/paths)
  initWear(w);
  if (!w.gate) initGates(w); // the gates were set as the houses were placed (makeFarmstead, VB-1951)
  initFish(w);
  initForage(w);
  w.graze = new Float32Array(w.N); // grazing pressure, none yet (sim/herds, VB-136)
  w.grass = new Float32Array(w.N); // the grass standing at its day, none at the year's start (sim/grazing)
  w.grassAt = new Float32Array(w.N);
}
// The lone farm, as a village of one farm: the best meadow house site 12 to 40 steps from a village centre, with three fields and a wood
// in reach (findSite).
function findLoneFarm(
  w: World,
  used: Set<number>,
  rand: () => number,
  center: number,
  farmsteads: Farmstead[],
  villages: LaidVillage[] = [],
  fieldsAt: Set<number> = new Set(),
  yards: Set<number> = new Set(),
) {
  const { dist: reach } = bfs(w, center, 40, walkable(w));
  let lone: { house: number; fields: number[] } | null = null,
    ls = -Infinity;
  for (const [j, d] of reach) {
    if (d < 12 || !farmable(w, j) || w.biome[j] !== B.MEADOW || (j * 31) % 3 || yards.has(j)) continue;
    const fields = placeFields(w, used, j, 3, yards, null, false, j); // a lone farm's house is its centre
    if (!fields) continue;
    const s = siteScore(w, j) + fields.reduce((a: number, k: number) => a + fertility(w, k), 0) + rand();
    if (s > ls && woodNear(w, used, j, WOOD.least).length >= WOOD.least) {
      ls = s;
      lone = { house: j, fields };
    }
  }
  if (!lone) return null;
  const village = loneVillage(rand, villages, lone.house);
  villages.push(village);
  return farmIn(w, used, village, lone.house, lone.fields, farmsteads, fieldsAt, yards);
}
// A farm as a village of its own: its centre is the house, and it has neither green nor well; it takes its farm's name (nameFarms).
function loneVillage(rand: () => number, villages: LaidVillage[], house: number): LaidVillage {
  return formed('village', {
    id: villages.length,
    name: drawnName(rand, villages),
    center: house,
    farmsteads: [],
    rotation: 'every',
    fence: [],
    wood: [],
    grain: {},
    ledger: [],
    totals: [],
    green: false,
    well: null,
  });
}
// The farmstead of a house and fields found, in village v; the caller adds it to `farmsteads`.
function farmIn(
  w: World,
  used: Set<number>,
  v: LaidVillage,
  house: number,
  fields: number[],
  farmsteads: Farmstead[],
  fieldsAt: Set<number>,
  yards: Set<number>,
) {
  const f = makeFarmstead(w, farmsteads.length, house, fields, v, used);
  v.farmsteads.push(f.id);
  for (const t of fields) fieldsAt.add(t);
  return f;
}
// One more field for a farm: the best free farmable tile (a wood felled and grubbed first, clearSites) touching one of its fields,
// within FIELD_REACH walking steps of the house and not in a yard (next to a house or green), so the block stays one. False when none.
function addField(w: World, used: Set<number>, f: Farmstead, yards: Set<number> = new Set()) {
  let best = -1,
    bs = -Infinity;
  for (const [t, d] of gateSteps(w, f.house, FIELD_REACH)) {
    if (
      d < 1 ||
      used.has(t) ||
      yards.has(t) ||
      !clearable(w, t) ||
      !f.fields.some((fd: Field) => hexSteps(w, fd.tile, t) === 1)
    )
      continue;
    const s = FIELD_RULE.score(w, t, d);
    if (s > bs) {
      bs = s;
      best = t;
    }
  }
  if (best < 0) return false;
  fieldOn(w, used, f, best);
  return true;
}
function fieldOn(w: World, used: Set<number>, f: Farmstead, tile: number) {
  used.add(tile);
  f.fields.push(newField(w, f.fields.length, tile));
}
// Hooks run on every farmstead the generator makes, in every scenario: (w, farmstead, used) => void.
const farmHooks: ((w: World, f: Farmstead, used: Set<number>) => void)[] = [];
// The one generator of settlements, used by every scenario. A scenario chooses sites and sizes; the generator places villages
// (farms, fields), then names, commons wood and fences. Call addVillage / addLoneFarm in order, then finish().
// A house or a field may lie on a wood, felled and grubbed first, as in play (Kim, 16 Dec: one generator, the editor's and every
// scenario's; the clearing done at once, as the land is laid; clearSites).
function settlementGenerator(w: World, rand: () => number, bare = false) {
  initGates(w); // the houses' gates, set as each is placed (makeFarmstead, VB-1951)
  const used = new Set<number>(),
    farmsteads: Farmstead[] = [],
    villages: LaidVillage[] = [],
    fieldsAt = new Set<number>(),
    yards = new Set<number>(),
    homes = new Set<number>();
  return {
    used,
    farmsteads,
    villages,
    rand,
    fieldsAt,
    yards, // rand and the two sets: for what is placed by hand (sim/byhand)
    // houseAt: the one farm's house on that tile (the tile a solo settler lands on), or -1 for the village's own placing
    // (where no farm can stand there, the village's own placing round it); scant: a village short of farmland, on a site of findHeadland
    addVillage(center: number, nFarms: number, houseAt = -1, scant = false) {
      const lay = (h: number) =>
        buildVillage(w, used, rand, center, nFarms, farmsteads, villages, { fieldsAt, yards, homes }, h, scant);
      let v = lay(houseAt);
      if (houseAt >= 0 && !v.farmsteads.length) v = lay(-1);
      // a green where no first farm fits is no village: it is dropped (its centre stays in `used`, so no site is tried twice)
      if (!v.farmsteads.length) {
        used.add(center);
        return v;
      }
      villages.push(v);
      return v;
    },
    addField(fid: number) {
      const f = farmsteads[fid],
        ok = addField(w, used, f, yards);
      if (ok) fieldsAt.add(f.fields[f.fields.length - 1].tile);
      return ok;
    },
    addLoneFarm(nearCenter: number) {
      const f = findLoneFarm(w, used, rand, nearCenter, farmsteads, villages, fieldsAt, yards);
      if (f) farmsteads.push(f);
      return f;
    },
    finish() {
      nameVillages(w, villages);
      nameFarms(w, villages, farmsteads, rand);
      finishLand(w, villages, farmsteads, used, rand, bare);
      if (!bare) wearIn(w, villages, farmsteads, PATHS.wornYears); // villages that have stood a while have their paths (VB-114)
      for (const f of farmsteads) for (const hook of farmHooks) hook(w, f, used);
      return this;
    },
  };
}
// Where farmed land may lie in play (a field or a meadow a household makes, a plot's field; Kim, 12 Nov), as the generator lays it: not
// on the ring of tiles round any village's green, which stays open, and no nearer the green of its own village v than its house, so
// the green stays the centre; it may touch a house. Gives the test of a tile, for the farm whose house is `house`.
// `st`, in play: the ring of a green under way too (its project's tile, sim/green), so that no field is laid beside it before it is built.
function farmedLand(w: World, villages: Village[], v: Village | null, house: number, st?: State) {
  const ring = new Set<number>();
  for (const u of villages) {
    const planned =
      st && st.plans && st.plans.projects
        ? (st.plans.projects.village.get(u.id) || []).find((p: ProjectPlan) => p.what === 'green')
        : null;
    const c = u.green ? u.center : planned ? planned.steps[0].place : -1;
    if (c >= 0) for (let k = 0; k < 6; k++) ring.add(w.nb[c * 6 + k]);
  }
  const c = v && v.green ? v.center : -1,
    dh = c >= 0 ? hexSteps(w, c, house) : 0;
  return (t: number) => !ring.has(t) && (c < 0 || hexSteps(w, c, t) >= dh);
}
export {
  settlementGenerator,
  findHeadland,
  HEADLAND,
  farmHooks,
  FIELD_REACH,
  FIELD_NEAR,
  FIELD_RULE,
  useFieldScore,
  HOUSE,
  farmedLand,
  nextTo,
  loneVillage,
  farmIn,
  fieldOn,
  placeFields,
  siteScore,
  houseScore,
  nameVillages,
  makeFarmstead,
  findSite,
  buildVillage,
  nameFarms,
  loneFarmName,
  finishLand,
  woodNear,
  findLoneFarm,
};

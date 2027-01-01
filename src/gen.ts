// @sys gen [kernel]: assembly of the seeded archipelago's terrain, tile and region data, and the public ArchGen API
import type { World } from './types.ts';
import * as Grid from './world/grid.ts';
import { B, BIOMES } from './world/biomes.ts';
import { mulberry32, makeSimplex, fbm, smooth } from './gen/noise.ts';
import { COVER as BASE_COVER } from './gen/biomes.ts';
import * as M_gen_rivers from './gen/rivers.ts';
import * as M_gen_climate from './gen/climate.ts';
import * as M_gen_currents from './gen/currents.ts';
import * as M_gen_cliffs from './gen/cliffs.ts';
import * as M_gen_downs from './gen/downs.ts';
import * as M_gen_relief from './gen/relief.ts';
import * as M_gen_isles from './gen/isles.ts';
import * as M_gen_join from './gen/join.ts';
import * as M_gen_geology from './gen/geology.ts';
import * as M_gen_landmarks from './gen/landmarks.ts';
import { seaOf } from './gen/skerry.ts';
import * as M_gen_water from './gen/water.ts';
import * as M_gen_cover from './gen/cover.ts';
import { layersOf, slopeOf, coastal, julyOf } from './world/terrain.ts';
import * as WorldClimate from './world/climate.ts';

const { toAxial, hexDist } = Grid;
const SQ3 = Math.sqrt(3);

const SYL_A = ['Ska', 'Ul', 'Ve', 'Ar', 'Tor', 'Mal', 'Sig', 'Bre', 'Hal', 'Ost', 'Fje', 'Lun', 'Rå', 'Gry', 'Ny'];
const SYL_B = ['ra', 'vi', 'no', 'sa', 'ke', 'li', '', '', 'de'];
const SYL_C = ['holm', 'ö', 'skär', 'nes', 'vik', 'sund', 'ey', 'land', 'by'];

// The map's name, three syllables drawn from rand.
const mapName = (rand: () => number) =>
  SYL_A[(rand() * SYL_A.length) | 0] + SYL_B[(rand() * SYL_B.length) | 0] + SYL_C[(rand() * SYL_C.length) | 0];
// The name of a seed's map before its land is made (generate tells it to `named`): drawn where ground, or the join of planned islands,
// draws it, after as many noises and a number for each tile (tests/mapname.js holds them together).
function nameAhead(seed: number, noises: number, tiles: number) {
  const rand = mulberry32(seed);
  for (let k = 0; k < noises; k++) makeSimplex(rand);
  for (let i = 0; i < tiles; i++) rand();
  return mapName(rand);
}
// @state w.cliff: Uint8Array per tile; its sides that are a cliff, as bits in w.nb's order, set on both tiles of a side (gen/cliffs lay;
//   read through world/cliffs)
// @notstock w.cliff: the generated world
// @state w.brow: Uint8Array per tile; those of its cliffs it is the top of, bits as w.cliff's (gen/cliffs lay, and the editor's hand)
// @notstock w.brow: the generated world
// @state w.current: Float32Array, two per tile; the water's prevailing current x, y in m/s, 0 on land (gen/currents, read in generate)
// @notstock w.current: the generated world

type CoverThresholds = typeof BASE_COVER;
type Noise = ReturnType<typeof makeSimplex>;
// the options generate takes, each optional (the page's loader and editor, the tools and the tests pass some of them)
interface GenOptions {
  // told the land as it is raised, an island at a time on a planned map, with where its window's corner lies and the whole
  // map's width and height, in map units; it only looks (page/chart, the loading screen's sea chart)
  raised?: (land: Ground, x: number, y: number, W: number, H: number) => void;
  cover?: Partial<CoverThresholds>;
  R?: number;
  cols?: number;
  rows?: number;
  regionRadius?: number;
  landFrac?: number;
  // the map's outline: 'rect' (the default) or 'hex', a hexagon holding the same land as the cols by rows rectangle (world/grid outline)
  shape?: 'rect' | 'hex';
  lat?: number;
  // passes of erosion laid on the relief after the generator's own (the archipelago editor's Erosion buttons, page/editor)
  erosion?: { water?: number; wind?: number; river?: number };
  airLayer?: number;
  // how much more the wind goes round land than over it, 1 (neutral air) up (gen/climate airflow)
  stability?: number;
  // the height model: 'noise', the generator's own relief (1.0 = 120 m), or 'provinces', plains, uplands and mountains (gen/relief,
  // 1.0 = 350 m)
  heightModel?: 'noise' | 'provinces';
  // in the provinces model, the provinces' shares (plains, uplands, mountains) and where the mountains form (gen/relief ReliefShape)
  relief?: M_gen_relief.ReliefShape;
  // the sea band along the border, in hex widths (gen.ts BORDER.tiles when not given, none on a small map; 0: none)
  border?: number;
  // the way the prevailing wind blows from, in compass degrees (0 north, 90 east); the seed's own when not given
  windFrom?: number;
  // the least drop, in metres, across a side between two tiles that makes it a cliff (gen/cliffs CLIFFS: its `drop` when not given);
  // 0: no cliffs
  cliffs?: number;
  // false: no natural landmarks (gen/landmarks), nor the islet and the warm ground that come with them
  landmarks?: boolean;
  // one island of a planned archipelago alone (gen/isles): its window on that map, cols by rows of it; landFrac, border and shape are
  // then the plan's
  isle?: M_gen_isles.IsleWindow;
  // the map's islands planned first and made one at a time (gen/isles; {} for its own numbers of them): cols by rows by landFrac is then
  // the land asked for, and the map as large as the plan makes it
  isles?: M_gen_isles.IslesShape;
  goods?: string; // 'own': each island rich in a good of its own (gen/geology RICH); else alike on all
}
// the height model of a world when the options name none (Kim, 17 Dec 2026: provinces)
const HEIGHT_MODEL = 'provinces';
// @tunable BORDER: the sea along the map's border (Kim, 19 Dec 2026): no land within `tiles` hex widths of the border (the rectangle's
// edge or the hexagon's, world/grid inside), and the sea there at least `depth` metres deep from halfway out to the border, as if the
// water past the border were deep sea. The sea floor is on the land's own scale (w.elev -1 is `metres` below the sea as +1 is `metres`
// above it). The noise is lowered before the sea level is set, so the land mass stays the asked share and the coast bends away by the
// terrain's own shape rather than along a straight line: by up to `lower` from `fade` hex widths further in, and by `sink` more across
// the band; once the relief is shaped, the floor in the band is held under 0 at its inner edge, falling to -`depth` halfway out (borderCap).
// A map under `from` tiles on its shorter side (the page's demo island, the tests' and tools' small islands) has no band: 8 tiles would
// take most of it.
const BORDER = { tiles: 8, depth: 30, fade: 6, lower: 0.15, sink: 0.5, from: 130 };
// The border band of a world: dist(x, y), map units inside its outline (world/grid inside: the rectangle's edge or the hexagon's,
// negative outside it); m, f: the band's and the fade's widths in map units (0 with no band: opt.border 0, or a small map, BORDER.from).
type Band = { dist: (x: number, y: number) => number; m: number; f: number };
function borderBand(o: { W: number; H: number; shape: 'rect' | 'hex' }, HW: number, opt: GenOptions): Band {
  if (opt.isle) return { dist: (x, y) => Grid.inside(o, x, y), m: BORDER.tiles * HW, f: 0 };
  const small = Math.min(opt.cols || 280, opt.rows || 200) < BORDER.from,
    tiles = opt.border !== undefined ? opt.border : small ? 0 : BORDER.tiles;
  return { dist: (x, y) => Grid.inside(o, x, y), m: tiles * HW, f: tiles > 0 ? BORDER.fade * HW : 0 };
}
// The sea floor's cap at (x, y) in w.elev units (Infinity beyond the band): 0 at the band's inner edge, falling smoothly to
// -depth/metres halfway out, and held there to the border and past it.
function borderCap(b: Band, x: number, y: number, metres: number) {
  const d = b.dist(x, y);
  return d >= b.m ? Infinity : -(BORDER.depth / metres) * (1 - smooth(b.m / 2, b.m, d));
}
// How much the noise at (x, y) is lowered toward the border band b before the sea level is set (BORDER lower, sink).
function bandLower(b: Band, x: number, y: number) {
  if (b.m <= 0) return 0;
  const d = b.dist(x, y);
  return BORDER.lower * (1 - smooth(b.m, b.m + b.f, d)) + BORDER.sink * (1 - smooth(b.m / 2, b.m, d));
}
// Caps the coarse relief z in the border band b once it is shaped (borderCap).
function capBand(z: Float32Array, g: { CW: number; CH: number; STEP: number }, b: Band, metres: number) {
  for (let k = 0; k < g.CW * g.CH; k++)
    z[k] = Math.min(z[k], borderCap(b, (k % g.CW) * g.STEP, ((k / g.CW) | 0) * g.STEP, metres));
}
// a hex patch of the regions that tile the world: its centre in axial coordinates, its tiles, its land tiles, and its label (land patches only)
type Region = { cq: number; cr: number; tiles: number; land: number; label?: number };

// The tiles' water (Kim, 20 Dec 2026: water pools on the height grid and stands at its own level; gen/climate pools). In place on
// t.water (set where t.he <= 0, the sea's) and t.he; returns ocean (the open sea) and level (w.level). Each tile reads the cell nearest
// each of its eight sample points (its centre twice and six around it, as its height is sampled): four or more on one lake make it
// that lake's, at the lake's spill level (voteLakes). A lone tile of water or land among the other is turned (turnSpecks). Water below
// 0 not joined to the open sea on the tiles is a sea inlet whose mouth is narrower than a tile when its cells are joined to the sea on
// the height grid: the tiles along that way are made sea, so the inlet stays sea (Kim; openInlets); else it is a dip too small for a
// lake, and land. A lake tile beside the open sea, and a lake of one tile, are land (dryLeft).
type WaterTiles = Pick<World, 'N' | 'nb' | 'COLS' | 'ROWS' | 'R' | 'AP' | 'hx' | 'hy' | 'he' | 'water'>;
type Pools = {
  sea: Uint8Array;
  fill: Float64Array;
  lake: Int32Array;
  lakes: number;
  STEP: number;
  CW: number;
  CH: number;
};
type Lakes = { lakeOf: Int32Array; level: Float32Array; spill: Float64Array };
function layWater(t: WaterTiles, pool: Pools, inBand: (i: number) => boolean) {
  const L = voteLakes(t, pool);
  turnSpecks(t, L, inBand);
  const ocean = openInlets(t, pool, L);
  dryLeft(t, L, ocean);
  return { ocean, level: L.level };
}
// The cell of the height grid nearest map point x, y.
const cellAt = ({ STEP, CW, CH }: Pools, x: number, y: number) =>
  Math.min(CH - 1, Math.max(0, Math.round(y / STEP))) * CW + Math.min(CW - 1, Math.max(0, Math.round(x / STEP)));
// A tile made land: no lake, no level, above the sea.
function dry(t: WaterTiles, L: Lakes, i: number) {
  t.water[i] = 0;
  L.lakeOf[i] = -1;
  L.level[i] = 0;
  t.he[i] = Math.max(t.he[i], 1e-3);
}
// Each tile's lake by the votes of its sample points (see layWater), and every lake's spill level, its lowest fill.
function voteLakes(t: WaterTiles, pool: Pools): Lakes {
  const { N, R, hx, hy, water } = t,
    lakeOf = new Int32Array(N).fill(-1),
    level = new Float32Array(N),
    spill = new Float64Array(pool.lakes).fill(Infinity),
    votes = new Map<number, number>();
  for (let k = 0; k < pool.CW * pool.CH; k++)
    if (pool.lake[k] >= 0) spill[pool.lake[k]] = Math.min(spill[pool.lake[k]], pool.fill[k]);
  for (let i = 0; i < N; i++) {
    votes.clear();
    let n = 0,
      best = -1;
    for (let d = -2; d < 6; d++) {
      const a = Math.PI / 6 + (d * Math.PI) / 3,
        r = d < 0 ? 0 : R * 0.6,
        l = pool.lake[cellAt(pool, hx[i] + Math.cos(a) * r, hy[i] + Math.sin(a) * r)];
      if (l >= 0) (votes.set(l, (votes.get(l) || 0) + 1), n++);
    }
    if (n < 4) continue;
    for (const [l, c] of votes) if (best < 0 || c > votes.get(best)! || (c === votes.get(best) && l < best)) best = l;
    lakeOf[i] = best;
    water[i] = 1;
    level[i] = spill[best];
  }
  return { lakeOf, level, spill };
}
// A lone tile of water or land among the other is turned: specks read as noise at this scale. A lone lake tile is land, a lone land
// tile in a lake is that lake's; but the sea in the border band (inBand) stays.
function turnSpecks(t: WaterTiles, L: Lakes, inBand: (i: number) => boolean) {
  const { N, nb, water, he } = t,
    { lakeOf, level, spill } = L;
  for (let i = 0; i < N; i++) {
    let same = 0,
      tot = 0,
      lake = -1;
    for (let d = 0; d < 6; d++) {
      const j = nb[i * 6 + d];
      if (j < 0) continue;
      tot++;
      if (water[j] === water[i]) same++;
      if (lakeOf[j] >= 0) lake = lakeOf[j];
    }
    if (tot < 6 || same > 0) continue;
    if (lakeOf[i] >= 0) dry(t, L, i);
    else if (water[i]) {
      if (!inBand(i)) ((water[i] = 0), (he[i] = 0.01));
    } else if (lake >= 0) ((water[i] = 1), (lakeOf[i] = lake), (level[i] = spill[lake]));
    else ((water[i] = 1), (he[i] = -0.01));
  }
}
// The open sea: the sea's tiles (water, no lake) joined to the map's edge.
function openSea({ N, nb, COLS, ROWS, water }: WaterTiles, { lakeOf }: Lakes) {
  const sea = (i: number) => water[i] === 1 && lakeOf[i] < 0,
    ocean = new Uint8Array(N),
    q: number[] = [];
  for (let i = 0; i < N; i++) {
    const row = (i / COLS) | 0,
      col = i % COLS;
    if (sea(i) && (row === 0 || col === 0 || row === ROWS - 1 || col === COLS - 1)) ((ocean[i] = 1), q.push(i));
  }
  for (let h = 0; h < q.length; h++)
    for (let d = 0; d < 6; d++) {
      const j = nb[q[h] * 6 + d];
      if (j >= 0 && sea(j) && !ocean[j]) ((ocean[j] = 1), q.push(j));
    }
  return ocean;
}
// Sea inlets narrower than a tile (see layWater): from a cut-off sea tile's cell, the shortest way over the height grid's sea to a
// cell under the open sea; the tiles on it are made sea. Returns the open sea after.
function openInlets(t: WaterTiles, pool: Pools, L: Lakes) {
  const { N, hx, hy, water, he } = t,
    { STEP, CW, CH } = pool,
    tileOf = (k: number) => Grid.hexAt(t, (k % CW) * STEP, ((k / CW) | 0) * STEP),
    from = new Int32Array(CW * CH);
  let ocean = openSea(t, L);
  for (let i = 0; i < N; i++) {
    if (!water[i] || L.lakeOf[i] >= 0 || ocean[i] || !pool.sea[cellAt(pool, hx[i], hy[i])]) continue;
    const s = cellAt(pool, hx[i], hy[i]),
      q = [s];
    from.fill(-2);
    from[s] = -1;
    let end = -1;
    for (let h = 0; h < q.length && end < 0; h++)
      for (let d = 0; d < 8 && end < 0; d += 2) {
        const x = (q[h] % CW) + DX4[d],
          y = ((q[h] / CW) | 0) + DY4[d],
          k = y * CW + x;
        if (x < 0 || y < 0 || x >= CW || y >= CH || from[k] !== -2 || !pool.sea[k]) continue;
        from[k] = q[h];
        const ti = tileOf(k);
        if (ti >= 0 && ocean[ti]) end = k;
        else q.push(k);
      }
    if (end < 0) continue;
    for (let k = end; k >= 0; k = from[k]) {
      const ti = tileOf(k);
      if (ti >= 0 && L.lakeOf[ti] < 0) ((water[ti] = 1), (he[ti] = Math.min(he[ti], -1e-3)));
    }
    ocean = openSea(t, L);
  }
  return ocean;
}
const DX4 = [1, 0, 0, 0, -1, 0, 0, 0],
  DY4 = [0, 0, 1, 0, 0, 0, -1, 0];
// What is left: sea tiles cut off from the open sea, lake tiles beside it and lakes of one tile are land.
function dryLeft(t: WaterTiles, L: Lakes, ocean: Uint8Array) {
  const { N, nb, water } = t,
    { lakeOf } = L;
  for (let i = 0; i < N; i++) if (water[i] && lakeOf[i] < 0 && !ocean[i]) dry(t, L, i);
  for (let changed = true; changed;) {
    changed = false; // a tile made land may leave its neighbour alone: again until none is
    for (let i = 0; i < N; i++) {
      if (lakeOf[i] < 0) continue;
      let alone = true,
        shore = false;
      for (let d = 0; d < 6; d++) {
        const j = nb[i * 6 + d];
        if (j >= 0 && ocean[j]) shore = true;
        if (j >= 0 && lakeOf[j] === lakeOf[i]) alone = false;
      }
      if (shore || alone) ((changed = true), dry(t, L, i));
    }
  }
}

// The coarse relief's final shape, in place: in the provinces model its land's heights by province (gen/relief), then valleys cut and
// basins ponded (gen/climate shape, with the model's erosion), the whole kept off the map's border (BORDER). Returns the metres w.he 1
// stands for, above the sea and below it. A generator: it yields the share of its work done.
// @state w.heightModel,metres: 'noise' | 'provinces', number; the height model the world was raised by, and the metres w.he 1 stands for
// @notstock w.heightModel, w.metres: the generated world
function* shapeRelief(
  elev: Float32Array,
  g: { CW: number; CH: number; STEP: number; S: number; HW: number; tall: number },
  seed: number,
  opt: GenOptions,
  band: Band,
) {
  const provinces = (opt.heightModel || HEIGHT_MODEL) === 'provinces';
  const metres = provinces ? M_gen_relief.RELIEF.metres : M_gen_climate.SCALE.metres;
  if (provinces) M_gen_relief.provinces(elev, g, seed, opt.relief);
  const how = provinces ? M_gen_relief.RELIEF : undefined;
  yield* M_gen_climate.shape(elev, g.CW, g.CH, opt.erosion, () => mulberry32(seed ^ 0xc11a7e), how, opt.windFrom, {
    layer: opt.airLayer,
    metres,
    stability: opt.stability,
  }); // the Wind passes follow the prevailing wind of the world's own air layer and stability
  if (band.m > 0) capBand(elev, g, band, metres); // held off the border, which the noise was lowered toward (bandLower)
  return metres;
}
// What the biomes read for each land tile, hp: its height rank among the land tiles, or in the provinces model its height put on that
// scale (gen/relief heightRank). Sorts `land`.
function heightRanks(he: Float32Array, land: number[], hp: Float32Array, provinces: boolean) {
  if (provinces) for (const i of land) hp[i] = M_gen_relief.heightRank(he[i]);
  else
    land
      .sort((a, b) => he[a] - he[b])
      .forEach((i, r) => {
        hp[i] = r / Math.max(1, land.length - 1);
      });
}

// The biome of a land tile (gen/biomes COVER, which tells the order): p its height rank, m its moisture, slope metres a metre to its
// steepest neighbour, july its July mean, coast whether it touches water, sand the slow noise of the ground's sand (-1 to 1).
// chalk: the open downs (gen/downs), grass at any height. byRank: the noise model's bands of height rank for the high ground in place
// of slope (its 120 m relief has no steep ground; the tests' probe islands were set on it).
function landCover(
  COVER: CoverThresholds,
  p: number,
  m: number,
  slope: number,
  july: number,
  gdd: number,
  coast: boolean,
  sand: number,
  byRank: boolean,
  chalk: boolean,
) {
  if (july < COVER.tundraJuly) return B.TUNDRA;
  if (byRank ? p > COVER.mountain : slope > COVER.rock) return B.MOUNTAIN;
  if (coast && p < COVER.shore) return m > COVER.shoreMarsh ? B.MARSH : sand > COVER.sand ? B.BEACH : B.ROCKS;
  if (byRank && p > COVER.upland) return m > COVER.uplandPine ? B.PINE : B.HILLS;
  if (!byRank && slope > COVER.hills && m < COVER.hillsDry) return B.HILLS;
  const up = !byRank && !chalk && p > COVER.upland;
  if (m < COVER.heath) return B.HEATH;
  if (m < COVER.meadow) return up ? B.PINE : B.MEADOW;
  if (m < COVER.forest) return up || gdd < COVER.oakGdd ? B.PINE : B.FOREST; // pine north of the oak line (world/terrain forestType)
  return m > COVER.marshWet ? B.MARSH : B.PINE; // marsh at any height, where the ground is wettest (Kim, 20 Dec 2026)
}

// @state w.lat: number; the world's latitude, degrees north at its middle row: the climate it was made in (sim/climate CLIMATE.worlds,
//   VB-807), not drawn from the seed, so a seed's island is the same in every climate; 59, the middle world's, where none is given
// @notstock w.lat: the generated world
// @state w.tJan,tJul: Float32Array per tile; the climate's normal January and July means (°C) by the row's latitude, the height and the
//   open sea's hold (world/climate tiles; Kim, 19 Dec 2026)
// @state w.gdd: Float32Array per tile; the growing degree-days of its normal year, real days above NORMAL.growBase (world/climate)
// @notstock w.tJan, w.tJul, w.gdd: the generated world
// The climate's normal of every tile first (world/climate tiles: w.tJan, w.tJul), then the cover of every tile: water's by its kind and
// its distance from land; a land tile's biome by its July mean, slope, height rank, moisture (hm, written here: a little wetter on the
// coast and drier with height) and, on the coast, a slow noise of the ground's sand (its own stream, so the other draws stay as they
// were); and its layers, soil and vegetation (world/terrain), as that biome lays them. `air`: the seed's wind and its shelter by the relief,
// to which the woods laid here add theirs (gen/climate woodShelter; Kim, 20 Dec 2026: the generated woods shelter the land in and behind them).
type CoverAir = { shelter: Float32Array; wind: number[]; HW: number; land: number[] };
type CoverWorld = Pick<
  World,
  'N' | 'nb' | 'he' | 'hp' | 'hm' | 'water' | 'ocean' | 'landDist' | 'hx' | 'hy' | 'metres' | 'lat'
> &
  Pick<World, 'ROWS' | 'COLS'> & { S: number; heightModel: boolean; chalk: Uint8Array | null };
function layCover(t: CoverWorld, COVER: CoverThresholds, seed: number, air?: CoverAir) {
  const { N, hp, hm, water, ocean, landDist, hx, hy, S } = t,
    provinces = t.heightModel,
    { tJan, tJul, gdd } = WorldClimate.tiles(t),
    w = { ...t, tJul, gdd, heightModel: provinces ? ('provinces' as const) : ('noise' as const) },
    biome = new Uint8Array(N),
    soil = new Uint8Array(N),
    veg = new Uint8Array(N),
    nSand = makeSimplex(mulberry32(seed ^ 0x5a4d));
  for (let i = 0; i < N; i++) {
    if (water[i]) {
      biome[i] = ocean[i] ? seaOf(landDist[i]) : B.LAKE;
      continue;
    }
    const coast = coastal(w, i),
      p = hp[i],
      slope = slopeOf(w, i),
      m = Math.max(0, Math.min(1, hm[i] + (coast ? 0.05 : 0) - p * 0.15));
    hm[i] = m;
    const sand = coast ? fbm(nSand, (hx[i] / S) * 6, (hy[i] / S) * 6, 2) : 0;
    biome[i] = landCover(
      COVER,
      p,
      m,
      slope,
      julyOf(w, i),
      gdd[i],
      coast,
      sand,
      !provinces,
      !!t.chalk && t.chalk[i] === 1,
    );
    [soil[i], veg[i]] = layersOf(biome[i], provinces ? slope > COVER.hills : p > COVER.upland);
  }
  if (air) {
    const wooded = (i: number) => biome[i] === B.FOREST || biome[i] === B.PINE;
    const lee = M_gen_climate.woodShelter(
      { N, nb: t.nb, hx, hy, HW: air.HW, land: air.land },
      air.shelter,
      wooded,
      air.wind,
    );
    air.shelter.set(lee); // in place: the climate's own array, which the world takes
  }
  return { biome, soil, veg, tJan, tJul, gdd };
}

// The trees: a count per forest tile, +-20% around 60 (broadleaf) or 80 (pine) at full cover (gen/cover fullTrees).
function layTrees(N: number, biome: Uint8Array, seed: number) {
  const trees = new Float32Array(N),
    treesMax = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    if (biome[i] !== B.FOREST && biome[i] !== B.PINE) continue;
    trees[i] = treesMax[i] = M_gen_cover.fullTrees(seed, i, biome[i]);
  }
  return { trees, treesMax };
}

// The region lattice: its two basis vectors (axial) and the regions' radius.
type Lattice = { v1q: number; v1r: number; v2q: number; v2r: number; RR: number };
// The cell of the region lattice L that holds axial tile (aq, ar), searched about its lattice coordinates (fa, fb): [a, b, cq, cr].
function regionCell(L: Lattice, aq: number, ar: number, fa: number, fb: number) {
  const { v1q, v1r, v2q, v2r, RR } = L;
  let best: [number, number, number, number] | null = null;
  for (let da = -1; da <= 2 && !best; da++)
    for (let db = -1; db <= 2; db++) {
      const a = Math.floor(fa) + da,
        b = Math.floor(fb) + db;
      const cq = a * v1q + b * v2q,
        cr = a * v1r + b * v2r;
      if (hexDist(aq, ar, cq, cr) <= RR) {
        best = [a, b, cq, cr];
        break;
      }
    }
  if (best === null) throw new Error(`no region of radius ${RR} covers tile (${aq}, ${ar})`);
  return best;
}
// The regions: hexagonal patches of radius RR (3RR(RR+1)+1 tiles) that tile the plane exactly.
function layRegions(N: number, COLS: number, water: Uint8Array, RR: number) {
  const v1q = RR + 1,
    v1r = RR,
    v2q = -RR,
    v2r = 2 * RR + 1,
    det = v1q * v2r - v2q * v1r;
  const region = new Int32Array(N),
    regKey = new Map<string, number>(),
    regions: Region[] = [];
  for (let i = 0; i < N; i++) {
    const [aq, ar] = toAxial(i % COLS, (i / COLS) | 0);
    const fa = (aq * v2r - ar * v2q) / det,
      fb = (v1q * ar - v1r * aq) / det;
    const best = regionCell({ v1q, v1r, v2q, v2r, RR }, aq, ar, fa, fb);
    const key = best[0] + ',' + best[1];
    let id = regKey.get(key);
    if (id === undefined) {
      id = regions.length;
      regKey.set(key, id);
      regions.push({ cq: best[2], cr: best[3], tiles: 0, land: 0 });
    }
    region[i] = id;
    regions[id].tiles++;
    if (!water[i]) regions[id].land++;
  }
  // number land regions in reading order of their centres, so labels are stable and meaningful
  const order = regions
    .map((r, id) => id)
    .filter((id) => regions[id].land > 0)
    .sort((a, b) => regions[a].cr - regions[b].cr || regions[a].cq - regions[b].cq);
  order.forEach((id, k) => {
    regions[id].label = k + 1;
  });
  return { region, regions };
}
// The steps from every tile to the nearest land (w.landDist): 0 on land, 999 where there is none.
function landSteps(N: number, nb: Int32Array, water: Uint8Array) {
  const landDist = new Int16Array(N).fill(999),
    q2: number[] = [];
  for (let i = 0; i < N; i++)
    if (!water[i]) {
      landDist[i] = 0;
      q2.push(i);
    }
  for (let h = 0; h < q2.length; h++) {
    const i = q2[h];
    for (let d = 0; d < 6; d++) {
      const j = nb[i * 6 + d];
      if (j >= 0 && landDist[j] > landDist[i] + 1) {
        landDist[j] = landDist[i] + 1;
        q2.push(j);
      }
    }
  }
  return landDist;
}
// ---- stones: every meadow tile has at least 30; up to +100 more next to hills, fading to nothing beyond 2 tiles ----
function layStones(
  { N, nb, biome, hx, hy }: { N: number; nb: Int32Array; biome: Uint8Array; hx: Float32Array; hy: Float32Array },
  macro: Float32Array,
  csample: (arr: Float32Array, x: number, y: number) => number,
  seed: number,
) {
  const stones = new Uint8Array(N),
    hillDist = hillSteps(N, nb, biome);
  for (let i = 0; i < N; i++) {
    if (biome[i] !== B.MEADOW) continue;
    stones[i] = M_gen_cover.meadowStones(seed, i, csample(macro, hx[i], hy[i]), hillDist[i]);
  }
  return stones;
}
// The map's outline and grid (Kim, 19 Dec 2026): a rectangle of the asked cols by rows, or a hexagon on a taller grid with that
// rectangle's area inside it (world/grid hexGrid). landShare: the asked rectangle's share of the grid, which the share of land is of,
// so that a hexagon holds the same land mass as the rectangle.
function outlineOf(opt: GenOptions, R: number) {
  const shape: 'rect' | 'hex' = opt.shape === 'hex' ? 'hex' : 'rect',
    asked = { cols: opt.cols || 280, rows: opt.rows || 200 },
    grid = shape === 'hex' ? Grid.hexGrid(asked.cols, asked.rows, R) : asked,
    area = (g: { cols: number; rows: number }) => (g.cols + 0.5) * (1.5 * (g.rows - 1) + 2);
  return { shape, COLS: grid.cols, ROWS: grid.rows, landShare: area(asked) / area(grid) };
}
// How far map point x, y lies inside the outline, as a share of the map across (0 at the edge, 1/2 in the middle): the land falls
// away toward the edge by it. The rectangle's is by its width across and its height down.
function edgeShare(o: { W: number; H: number; shape: 'rect' | 'hex' }, x: number, y: number) {
  if (o.shape === 'hex') return Grid.inside(o, x, y) / (2 * Grid.hexInner(o));
  const nx = x / o.W,
    ny = y / o.H;
  return Math.min(nx, 1 - nx, ny, 1 - ny);
}
// The coarse relief h falls away toward the map's edge, by the share e inside it (edgeShare); outside a hexagon's outline it is open sea.
function fallAway(h: number, e: number, shape: 'rect' | 'hex') {
  const v = h * 0.9 - (1 - smooth(0.0, 0.17, e)) * 0.55;
  return shape === 'hex' && e < 0 ? Math.min(v, -0.6) : v;
}
// Steps from each tile to the nearest hills tile, up to 3 (9 beyond): what the meadow's stones thin out by (gen/cover meadowStones).
function hillSteps(N: number, nb: Int32Array, biome: Uint8Array) {
  const hillDist = new Uint8Array(N).fill(9),
    hq: number[] = [];
  for (let i = 0; i < N; i++)
    if (biome[i] === B.HILLS) {
      hillDist[i] = 0;
      hq.push(i);
    }
  for (let h = 0; h < hq.length; h++) {
    const i = hq[h];
    if (hillDist[i] >= 3) continue;
    for (let d = 0; d < 6; d++) {
      const j = nb[i * 6 + d];
      if (j >= 0 && hillDist[j] > hillDist[i] + 1) {
        hillDist[j] = hillDist[i] + 1;
        hq.push(j);
      }
    }
  }
  return hillDist;
}
// The coarse grid's noise of the ground: its moisture before the rain, and its tint (macro). cell: a cell's width over the map's height.
function groundNoise(n4: ReturnType<typeof makeSimplex>, CW: number, CH: number, cell: number) {
  const moist = new Float32Array(CW * CH),
    macro = new Float32Array(CW * CH);
  for (let cy = 0; cy < CH; cy++) {
    for (let cx = 0; cx < CW; cx++) {
      const k = cy * CW + cx;
      const u = cx * cell,
        v = cy * cell;
      moist[k] = 0.5 + 0.8 * fbm(n4, u * 2.6 + 70, v * 2.6 - 30, 4);
      macro[k] = 0.5 + 0.9 * fbm(n4, u * 9 + 3, v * 9 + 8, 3);
    }
  }
  return { moist, macro };
}
// @tunable SINK: how a loose piece of land is held under the sea where an island's plan sinks it (gen/isles): `under` in the coast's noise at
// least, and `deep` more (a share of the noise's height) in its midst, down a slope that starts about `slope` coarse cells outside it, so that
// no pale patch or rim shows in the water.
const SINK = { under: 0.02, deep: 0.4, slope: 9 };
// Holds the coarse cells of an island's window under the sea where its plan sinks a loose piece of land (SINK).
function sinkPieces(
  h0: Float32Array,
  isle: M_gen_isles.IsleWindow,
  g: { CW: number; CH: number; STEP: number } & Pick<World, 'COLS' | 'ROWS' | 'R' | 'AP'>,
) {
  const sunk = new Uint8Array(g.COLS * g.ROWS),
    under = isle.sea - SINK.under;
  for (const [c, r] of isle.sunk) {
    const col = c - isle.col,
      row = r - isle.row;
    if (col >= 0 && col < g.COLS && row >= 0 && row < g.ROWS) sunk[row * g.COLS + col] = 1;
  }
  const on = new Float32Array(h0.length);
  for (let k = 0; k < h0.length; k++) {
    const i = Grid.hexAt(g, (k % g.CW) * g.STEP, ((k / g.CW) | 0) * g.STEP);
    if (i >= 0 && sunk[i]) on[k] = 1;
  }
  const near = spread(spread(on, g, SINK.slope), g, SINK.slope);
  for (let k = 0; k < h0.length; k++)
    if (on[k] || h0[k] < isle.sea) h0[k] = (on[k] ? Math.min(h0[k], under) : h0[k]) - SINK.deep * near[k];
}
// The mean of a over the square of cells within r of each, cells past the grid counted as 0.
function spread(a: Float32Array, g: { CW: number; CH: number }, r: number) {
  const across = new Float32Array(a.length),
    out = new Float32Array(a.length),
    line = (from: Float32Array, to: Float32Array, start: number, step: number, n: number) => {
      let sum = 0;
      for (let k = -r; k < n; k++) {
        if (k + r < n) sum += from[start + (k + r) * step];
        if (k - r > 0) sum -= from[start + (k - r - 1) * step];
        if (k >= 0) to[start + k * step] = sum / (2 * r + 1);
      }
    };
  for (let y = 0; y < g.CH; y++) line(a, across, y * g.CW, 1, g.CW);
  for (let x = 0; x < g.CW; x++) line(across, out, x, g.CW, g.CH);
  return out;
}
// The size of a map's grids, or of a window's (opt.isle): its tiles, and the coarse grid's cells, STEP map units apart.
function sizeOf(opt: GenOptions) {
  const R = opt.R || 28,
    { shape, COLS, ROWS, landShare } = outlineOf(opt, R),
    HW = SQ3 * R,
    W = Math.ceil(HW * (COLS + 0.5)),
    H = Math.ceil(1.5 * R * (ROWS - 1) + 2 * R),
    STEP = 16,
    // an island's window starts between two columns of the map's coarse grid: its tiles are moved east by what is over, so its coarse
    // cells are the map's own
    AP = (SQ3 / 2) * R + (opt.isle ? (opt.isle.col * HW) % STEP : 0),
    S = opt.isle ? M_gen_isles.isleScale(R) : H, // the map height the noise is scaled by
    size = { R, COLS, ROWS, W, H, HW, AP, N: COLS * ROWS, STEP, S, shape };
  return { size: { ...size, CW: Math.ceil(W / STEP) + 2, CH: Math.ceil(H / STEP) + 2 }, landShare };
}
type Size = ReturnType<typeof sizeOf>['size'];
// The noise of the land on the coarse grid, falling away toward the map's edge or from the island's middle (gen/isles), and the warp that
// bent it at each cell.
function rawLand(g: Size, n1: Noise, n2: Noise, band: Band, isle?: M_gen_isles.IsleWindow) {
  const { CW, CH, STEP, S, HW, AP, R } = g,
    h0 = new Float32Array(CW * CH),
    wxa = new Float32Array(CW * CH),
    wya = new Float32Array(CW * CH),
    coast = [0, 0, 0],
    [midX, midY] = isle
      ? [HW * (isle.midCol - isle.col + 0.5 * (isle.midRow & 1)) + AP, 1.5 * R * (isle.midRow - isle.row) + R]
      : [0, 0];
  for (let k = 0; k < h0.length; k++) {
    const x = (k % CW) * STEP,
      y = ((k / CW) | 0) * STEP;
    if (isle) M_gen_isles.isleCoast(n1, n2, isle, S, x - midX, y - midY, coast);
    else M_gen_isles.coastNoise(n1, n2, x / S, y / S, coast);
    h0[k] = isle ? coast[0] : fallAway(coast[0], edgeShare(g, x, y), g.shape) - bandLower(band, x, y);
    wxa[k] = coast[1];
    wya[k] = coast[2];
  }
  if (isle) sinkPieces(h0, isle, g);
  return { h0, wxa, wya };
}
// The coarse relief of the raw land with the sea at `sea`: ridges raised on the land where a slow noise asks for them, then the whole
// put on the scale of w.elev, 0 at the sea.
function relievo(g: Size, n3: Noise, raw: { h0: Float32Array; wxa: Float32Array; wya: Float32Array }, sea: number) {
  const { CW, STEP, S } = g,
    { h0, wxa, wya } = raw,
    CN = h0.length,
    hf = new Float32Array(CN);
  let mx = -Infinity,
    mn = Infinity;
  for (let k = 0; k < CN; k++) {
    const land = smooth(sea, sea + 0.14, h0[k]);
    let m = 0;
    if (land > 0) {
      const cx = k % CW,
        cy = (k / CW) | 0,
        u = (cx * STEP) / S,
        v = (cy * STEP) / S;
      const mm = smooth(0.2, 0.5, fbm(n3, u * 1.5 + 40, v * 1.5 + 40, 3));
      if (mm > 0) {
        let sr = 0,
          a = 1,
          f = 4.2,
          t = 0,
          wt = 1;
        for (let o = 0; o < 6; o++) {
          const wk = o < 2 ? 1 : 0.15;
          let r = 1 - Math.abs(n3((u + wxa[k] * wk) * f, (v + wya[k] * wk) * f));
          r *= r;
          r *= wt;
          wt = Math.min(1, r * 1.6);
          sr += a * r;
          t += a;
          a *= 0.5;
          f *= 2.1;
        }
        m = (mm * sr) / t;
      }
    }
    const v = h0[k] + land * (m * 0.5 + 0.03);
    hf[k] = v;
    if (v > mx) mx = v;
    if (v < mn) mn = v;
  }
  const elev = new Float32Array(CN);
  for (let k = 0; k < CN; k++) {
    const v = hf[k];
    elev[k] = v >= sea ? Math.pow((v - sea) / (mx - sea), 0.9) : -Math.pow((sea - v) / (sea - mn), 0.7);
  }
  return elev;
}
// The tiles read off the coarse grid: each one's height (the mean of eight points in it, kept off the border band, and no lower than the
// downs' lift), its moisture before the rain, whether it lies under the sea, and its own random number.
function tileHeights(
  g: Size & { hx: Float32Array; hy: Float32Array },
  from: { ground0: Float32Array; moist: Float32Array; lift: Float32Array | null },
  n4: Noise,
  band: Band,
  metres: number,
  rand: () => number,
) {
  const { N, R, S, hx, hy } = g,
    { ground0, moist, lift } = from,
    csample = (arr: Float32Array, x: number, y: number) => Grid.csample(g, arr, x, y);
  const he = new Float32Array(N),
    hm = new Float32Array(N);
  const water = new Uint8Array(N),
    hrnd = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    let s = 2 * csample(ground0, hx[i], hy[i]);
    for (let d = 0, a = Math.PI / 6; d < 6; d++, a += Math.PI / 3)
      s += csample(ground0, hx[i] + Math.cos(a) * R * 0.6, hy[i] + Math.sin(a) * R * 0.6);
    he[i] = Math.min(s / 8, borderCap(band, hx[i], hy[i], metres)); // no land tile in the border band (BORDER)
    if (lift && he[i] > 0) he[i] = Math.max(he[i], csample(lift, hx[i], hy[i]));
    const u = hx[i] / S,
      v = hy[i] / S;
    hm[i] = csample(moist, hx[i], hy[i]) + 0.14 * fbm(n4, u * 30 + 5, v * 30 - 9, 2);
    water[i] = he[i] <= 0 ? 1 : 0;
    hrnd[i] = rand();
  }
  return { he, hm, water, hrnd };
}
// The land and water of a map, or of one island's window on it (opt.isle), as the relief, the pools and the wind make them: all that has to
// be made an island at a time. settle makes a world of it. A generator: it yields the share of its work done, the numbers as measured on
// the middling map (25 Dec 2026).
function* ground(seed: number, opt: GenOptions = {}) {
  const { size, landShare } = sizeOf(opt),
    { R, HW, STEP, S, CW, CH, N } = size,
    band = borderBand(size, HW, opt),
    isle = opt.isle,
    rand = mulberry32(seed),
    n1 = makeSimplex(rand),
    n2 = makeSimplex(rand),
    n3 = makeSimplex(rand),
    n4 = makeSimplex(rand),
    raw = rawLand(size, n1, n2, band, isle);
  yield 0.05;
  const landFrac = (opt.landFrac || 0.36) * landShare,
    sea = isle ? isle.sea : Float32Array.from(raw.h0).sort()[Math.floor((1 - landFrac) * CW * CH)],
    elev = relievo(size, n3, raw, sea);
  yield 0.07;
  const provinces = (opt.heightModel || HEIGHT_MODEL) === 'provinces',
    metres = yield* scaled(shapeRelief(elev, { ...size, tall: size.H / S }, seed, opt, band), 0.07, 0.58),
    downs = provinces ? M_gen_downs.raise(elev, size, seed, metres, opt.relief?.downs) : null,
    ground0 = downs ? downs.was : elev;
  const pool = M_gen_climate.pools(elev, CW, CH, metres); // where the water pools, at its own level (Kim, 20 Dec 2026)
  // the lakes' clay (pools lays it in elev) is on the relief the tiles are read from too, a copy where the world has downs
  if (downs) for (let k = 0; k < elev.length; k++) if (pool.lake[k] >= 0) downs.was[k] = elev[k];
  const { moist, macro } = groundNoise(n4, CW, CH, STEP / S);
  const csample = (arr: Float32Array, x: number, y: number) => Grid.csample({ STEP, CW, CH }, arr, x, y);
  yield 0.7;

  const { hx, hy, nb } = Grid.tileGrid(size),
    tile = tileHeights({ ...size, hx, hy }, { ground0, moist, lift: downs && downs.lift }, n4, band, metres, rand),
    { he, hm, water, hrnd } = tile;
  const offLimits = (i: number) => band.dist(hx[i], hy[i]) < band.m; // the sea along the border
  // The lakes, the sea and the water's level on the tiles (layWater).
  const { ocean, level } = layWater({ ...size, nb, hx, hy, he, water }, { ...pool, STEP, CW, CH }, offLimits);
  const landIdx: number[] = [],
    hp = new Float32Array(N);
  for (let i = 0; i < N; i++) if (!water[i]) landIdx.push(i);
  yield 0.74;
  // moisture, noise so far, is dealt out again by the rain of the seed's wind (gen/climate)
  const wind = { layer: opt.airLayer, metres, windFrom: opt.windFrom, stability: opt.stability }; // the wind's options (gen/climate tiles)
  const { drain, ...climate } = yield* scaled(
    M_gen_climate.tiles(
      { elev, CW, CH, csample, hx, hy, hm, N, land: landIdx, HW, STEP, pool, ...wind },
      mulberry32(seed ^ 0xc11a7e),
    ),
    0.74,
    0.24,
  );
  heightRanks(he, landIdx, hp, provinces);
  const at = downs && ((i: number) => csample(downs.lift, hx[i], hy[i])),
    chalk = M_gen_downs.chalk(N, water, hm, metres, at),
    name = mapName(rand);
  // edge: the width of the sea along the border
  const tiles = { hx, hy, nb, he, hm, hp, hrnd, water, ocean, level, chalk };
  return { ...size, name, metres, provinces, ...tiles, elev, macro, air: climate, drain, offLimits, edge: band.m };
}
type Ground = ReturnType<typeof ground> extends Generator<number, infer G> ? G : never;

// The world of a ground (see ground): its climate's normal, cover, rivers, landmarks, regions, what lies in the ground and the currents,
// each laid over the whole map at once. A generator, as ground.
// @state w.seed,name: number, string; the generator seed and the map's name
// @notstock w.seed, w.name: the generated world
// @state w.shape: 'rect' | 'hex'; the map's outline (world/grid inside): a hexagon's tiles outside it are open sea
// @notstock w.shape: the generated world
// @state w.R,COLS,ROWS,RR: numbers; hex circumradius (map units), grid columns, grid rows, region radius (tiles)
// @notstock w.R, w.COLS, w.ROWS, w.RR: the generated world
// @state w.W,H,HW,AP: numbers; map width and height, hex width and hex apothem (map units)
// @notstock w.W, w.H, w.HW, w.AP: the generated world
// @state w.N,STEP,CW,CH,KS: numbers; tile count COLS*ROWS, coarse-grid step (map units), coarse grid size, scale vs the first prototype
// @notstock w.N, w.STEP, w.CW, w.CH, w.KS: the generated world
// @state w.elev,macro: Float32Array per coarse cell (CW*CH); elevation, 0..1 land and -1..0 sea floor on one scale (w.metres a unit,
//   up or down), tint, on every second point only (world/grid tintAt; the map's colours, the light of the relief and the distance to
//   the land are the page's paint, draw/paint, VB-1504)
// @notstock w.elev, w.macro: the generated world
// @state w.hx,hy: Float32Array per tile; tile centre in map units
// @notstock w.hx, w.hy: the generated world
// @state w.he,hp,hm: Float32Array per tile; elevation (land above 0; the sea's floor below 0, a lake's bed), land elevation rank 0..1,
//   moisture 0..1
// @notstock w.he, w.hp, w.hm: the generated world
// @state w.wind,rain,shelter,airLayer,airStability,flow,pressure: the seed's wind, a unit [x, y]; per tile rain, shelter 0..1 (0 on
//   water); the air layer's depth (m) and stability (options); per tile wind x, y in open winds, pressure hPa (gen/climate tiles)
// @notstock w.wind, w.rain, w.shelter, w.airLayer, w.airStability, w.flow, w.pressure: the generated world
// @state w.biome: Uint8Array per tile; B.* code, worked out from the layers below (world/terrain biomeOf)
// @notstock w.biome: the generated world
// @state w.water,ocean: Uint8Array per tile; 1 = water, 1 = open sea (0 for lakes)
// @notstock w.water, w.ocean: the generated world
// @state w.level: Float32Array per tile; the water's surface in w.he units: 0 on the sea, a lake's spill level on a lake (its bed is
//   w.he, so its depth is w.level - w.he), 0 on land (layWater)
// @notstock w.level: the generated world
// @state w.hrnd: Float32Array per tile; fixed random number 0..1
// @notstock w.hrnd: the generated world
// @state w.landDist: Int16Array per tile; steps to the nearest land tile (0 on land, 999 if none)
// @notstock w.landDist: the generated world
// @state w.nb: Int32Array, 6 per tile; neighbour tile indexes in direction order, -1 off the map
// @notstock w.nb: the generated world
// @state w.region: Int32Array per tile; index into w.regions
// @notstock w.region: the generated world
// @state w.regions[]: {cq, cr, tiles, land, label}; hex patch centre, tile count, land tile count, 1.. label for land regions
// @notstock w.regions: the generated world
// @state w.trees,treesMax: Float32Array, Uint8Array per tile; trees standing and at full cover (forest tiles only, 0 elsewhere)
// @state w.stones: Uint8Array per tile; stones on meadow tiles, 30..255 (few < 85, some < 170, many above); 0 elsewhere and on fields
function* settle(g: Ground, seed: number, opt: GenOptions) {
  const { S, provinces, chalk, air, drain, offLimits, edge, ...kept } = g, // kept: what the world keeps as it is
    { N, COLS, R, HW, nb, he, hm, hp, water, ocean, level, metres, macro, hx, hy } = g,
    // opt.cover: thresholds that replace COVER's for this world (the tests' probe islands keep the open island's, tests/lib/probe.js)
    COVER = opt.cover ? { ...BASE_COVER, ...opt.cover } : BASE_COVER,
    RR = opt.regionRadius || 7,
    csample = (arr: Float32Array, x: number, y: number) => Grid.csample(g, arr, x, y),
    landDist = landSteps(N, nb, water),
    landIdx: number[] = [];
  for (let i = 0; i < N; i++) if (!water[i]) landIdx.push(i);
  const lat = typeof opt.lat === 'number' ? opt.lat : 59,
    { level: _, ...land } = kept, // the normal is made before the lakes' own level is told it
    { biome, soil, veg, ...normal } = layCover(
      { ...land, S, chalk, landDist, lat, heightModel: provinces },
      COVER,
      seed,
      { ...air, HW, land: landIdx },
    ), // normal: w.tJan, w.tJul, w.gdd
    { trees, treesMax } = layTrees(N, biome, seed),
    stones = layStones({ N, nb, biome, hx, hy }, macro, csample, seed);
  yield 0.1;
  const rivers = M_gen_rivers.lay({ ...kept, soil, drain }, seed),
    { river } = rivers,
    grown = { ...rivers, ...normal, biome, soil, veg, trees, treesMax, landDist, rain: air.rain, offLimits },
    grid = { ...kept, seed };
  yield 0.2;
  const landmark = M_gen_landmarks.lay({ ...grown, ...grid }, opt.landmarks),
    { region, regions } = layRegions(N, COLS, water, RR),
    under = M_gen_geology.lay({ ...grid, biome, river, chalk, own: opt.goods === 'own' });
  yield 0.4;
  const { current } = M_gen_currents.currents({ ...kept, lat }, air.flow, rivers);
  yield 0.95;
  return {
    ...kept,
    macro: Grid.keepTint(macro, g.CW, g.CH), // the stones are laid by every point, the colours by these
    seed,
    lat,
    heightModel: provinces ? ('provinces' as const) : ('noise' as const),
    RR,
    KS: g.W / 3264, // relative to the first prototype, for features tuned in map units
    ...normal,
    ...air,
    current,
    ...{ biome, soil, veg, landDist, region, regions, trees, treesMax, stones },
    landmark: M_gen_landmarks.layMeadow({ ...grown, ...grid, ...under }, landmark, opt.landmarks),
    ...rivers,
    ...M_gen_cliffs.lay({ N, nb, he, water, level, hx, hy, R, river }, metres, opt.cliffs),
    ...under,
    ...M_gen_water.lay({ N, nb, he, hm, water, ocean, level, biome, soil, river, rock: under.rock }, metres),
  };
}

// What `it` returns, its shares of work yielded as `of` of the whole's, from `from` on.
function* scaled<T>(it: Generator<number, T>, from: number, of: number): Generator<number, T> {
  for (;;) {
    const step = it.next();
    if (step.done === true) return step.value;
    yield from + step.value * of;
  }
}
// The world of a seed (see GenOptions). With opt.isles, its islands are planned first and made one at a time (gen/isles, gen/join).
// A generator: it yields the share of the work done, and returns the world. named: told the map's name at the start of the work.
function* generate(seed: number, opt: GenOptions = {}, named?: (name: string) => void) {
  // ground's part of the work, the rest settle's
  const land = 0.8;
  if (!opt.isles) {
    if (named) named(nameAhead(seed, 4, sizeOf(opt).size.N));
    const whole = yield* scaled(ground(seed, opt), 0, land);
    opt.raised?.(whole, 0, 0, whole.W, whole.H);
    return yield* scaled(settle(whole, seed, opt), land, 1 - land);
  }
  const { landFrac, cols, rows, R = 28 } = opt,
    p = M_gen_isles.plan(seed, {
      land: (landFrac || 0.36) * (cols || 280) * (rows || 200),
      R,
      share: opt.relief?.share,
      wind: typeof opt.windFrom === 'number' ? [opt.windFrom] : M_gen_climate.AIRFLOW.windFrom,
      isles: opt.isles,
      downs: opt.relief?.downs,
    }),
    all = p.isles.reduce((a, i) => a + i.cols * i.rows, 0),
    made: Ground[] = [];
  const { W, H } = M_gen_join.frameOf(p, R, 1);
  if (named) named(nameAhead(seed, 2, p.COLS * p.ROWS));
  let done = 0;
  for (const i of p.isles) {
    const it = ground(i.seed, M_gen_isles.isleOptions(p, i, opt)),
      part = i.cols * i.rows;
    made.push(yield* scaled(it, (land * done) / all, (land * part) / all));
    const { STEP } = made[made.length - 1],
      x = Math.floor((i.window.col * SQ3 * R) / STEP) * STEP; // a window's corner lies on the map's coarse grid (gen/join coarse)
    opt.raised?.(made[made.length - 1], x, i.window.row * 1.5 * R, W, H);
    done += part;
  }
  const rand = mulberry32(seed),
    joined = { ...M_gen_join.join(p, made, R, rand), name: mapName(rand) };
  // @state w.asked: number; the tiles of the ordinary map a planned one stands for (the size asked for): its own count more sea. None on another
  // @notstock w.asked: the generated world
  return {
    ...(yield* scaled(settle(joined, seed, opt), land, 1 - land)),
    asked: (cols || 280) * (rows || 200),
  };
}

export type { Ground };
export { generate, ground, BIOMES, BASE_COVER as COVER };
const ArchGen = { generate, BIOMES, COVER: BASE_COVER };
type ArchGenAPI = typeof ArchGen;
declare global {
  var ArchGen: ArchGenAPI;
}

if (typeof globalThis !== 'undefined') globalThis.ArchGen = ArchGen; // the page script reads it (VB-374)

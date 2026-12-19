// @sys sim/walking [kernel]: terrain and slope costs, the ground by season compiled into one array a world (VB-808), the discomfort routes are
import type { World } from '../types.ts';
import { B } from '../world/biomes.ts';
import { SOIL, VEG, layersOf } from '../world/terrain.ts';
import { YEAR_DAYS, WINTER } from './rules.ts';
import { bfs, stepsTo } from './hex.ts';
// chosen by, tile passability and cached reach by walking steps

type ByCode = Record<number, number>;
// @tunable TERRAIN: walking: the cost of crossing a tile, relative to meadow, from its layers (world/terrain; Kim, 17 Dec 2026): its
// soil's cost times its vegetation's; a pawn walks at SPEED / cost. The landform is the slope's alone (SLOPE): stony soil and rock cost
// only their footing, no longer a hill's or a mountain's climb on top of the slope's. Houses and fields cost 1 whatever lies under them;
// water and the tundra are closed, and so is a river but at a ford or bridge. Each kind of ground has its own cost (Kim, 13 Nov; VB-439):
// sand and heather slow a walker a little, open pine wood three times as long as meadow, a thick broadleaf wood with no way through it
// four times, marsh longer. Rough ground is dear (Kim, 15 Nov; the journey scale, VB-444's plan, section 5; VB-780): the costs above
// heath were doubled from 1.6, 1.8, 2, 2.5 and 3.5, so a path through the wood (PATHS.clear) is half again as slow as meadow, and two
// and a half times as fast as the pathless wood beside it: where a way goes decides the journey. What a worn way takes off these is
// PATHS.clear. soil: till 1, stony 1.2 (stones and outcrops underfoot), sand 1.15, rock 1.5 (slabs and scree), peat 5 (marsh); veg:
// grass, reeds and none 1, shrub 1.5, a wood by its forest type, pine 3 and broadleaf 4.
const TERRAIN: { soil: ByCode; veg: ByCode; wood: ByCode; ford: number; bridge: number } = {
  soil: {
    [SOIL.NONE]: 1,
    [SOIL.TILL]: 1,
    [SOIL.STONY]: 1.2,
    [SOIL.SAND]: 1.15,
    [SOIL.ROCK]: 1.5,
    [SOIL.PEAT]: 5,
    [SOIL.GRAVEL]: 0.8, // an esker's crest: dry and firm, the old road of the ridges (gen/esker)
  },
  veg: { [VEG.NONE]: 1, [VEG.GRASS]: 1, [VEG.SHRUB]: 1.5, [VEG.REEDS]: 1 },
  wood: { [B.PINE]: 3, [B.FOREST]: 4 },
  ford: 2,
  bridge: 1,
};
// Tile i's soil and vegetation: its layers, or for a world laid by biome alone (a test's constructed world) those its biome lays.
// @reads w.soil, w.veg: the layers a tile's cost is worked out from, compiled once a world and season (compileGround)
function layers(w: World, i: number): [number, number] {
  return w.soil ? [w.soil[i], w.veg[i]] : layersOf(w.biome[i], w.biome[i] === B.HILLS);
}
// What land tile i costs to cross with no way on it (TERRAIN): Infinity on the tundra, else its soil's cost times its vegetation's (a
// wood's by its kind, the biome worked out from the layers).
function terrainCost(w: World, i: number) {
  const b = w.biome[i];
  if (b === B.TUNDRA) return Infinity;
  const [s, v] = layers(w, i);
  return (
    (TERRAIN.soil[s] ?? 1) * (v === VEG.WOOD ? (TERRAIN.wood[b] ?? TERRAIN.wood[B.FOREST]) : (TERRAIN.veg[v] ?? 1))
  );
}
// @tunable SLOPE: slopes: a step between two tiles is slowed by its slope, up or down alike, whatever its terrain (VB-438)
// Tobler's hiking function (Tobler 1993: 6 exp(-3.5 |S + 0.05|) km an hour at slope S, rise over run), made symmetric around the
// flat: a walker's speed falls by exp(-tobler |S|), so a step's cost is its terrain's times exp(tobler |S|).
// tobler: the function's exponent; grade: the slope S of a step whose two tiles differ by one unit of elevation (w.he, 0 to 1 over
// the land): the heightmap is far steeper than ground is (read as 1,400 m of relief over tiles of 150 m, grade would be 9.3 and the
// median step a slope of 0.3), so grade was set where the median step cost what it did before, then raised from 1.5 to 2 (Kim,
// 13 Nov; VB-439); max: the cap on the factor, where Tobler's 6 km an hour has fallen to 1, which bounds the dearest step (the
// route cache's refresh needs one).
// Walkable neighbours differ by 0.03 to 0.04 at the median, 0.08 to 0.12 at the 90th percentile, 0.16 to 0.24 at the 99th and 0.4
// to 0.5 at the most (small and medium, seeds 7 and 42): factors of about 1.3, 2.0, 4.1 and the cap (from a difference of 0.26). grade 0 switches slopes off.
const SLOPE = { tobler: 3.5, grade: 2, max: 6 };
// @tunable PATHS: worn paths (sim/paths): a tile's crossings, halving every halfLifeDays, make it trodden ground, a path or a lane at `at`;
// a stage is lost only below `keep` of its threshold; speed: how much faster a pawn walks there, by stage (VB-110)
// clear: the share of the ground's cost above meadow that the wear takes away, by stage (VB-439): a tile costs
// (1 + (TERRAIN - 1) (1 - clear)) / speed. A road is a path or a lane (stages 2 and 3): cleared and firm, it is walked almost alike
// through any ground, so a road through thick forest (1.14 a path, 1.04 a lane) is a little slower than open meadow (1), which is a
// little slower than a road over meadow (0.91, 0.87); trodden ground (stage 1) is only a little easier than none (forest 1.72).
// A generated village (but the founders') starts with `wornYears` of its daily trips worn in (VB-114): `trips` per farm and day, there
// and back, to each field, to the well (water) and to the green on an idle stroll, and to the village's wood; set so a new village has the paths a
// played one has after two years (populous Tiny, seeds 7 and 11: 14 and 18 path tiles worn in, 14 to 21 and 13 to 19 played).
// blaze: a trail cut through forest (VB-447; docs/plans/VB-445.md, sections 3 and 5): the work hours a wooded tile with no path takes
// to blaze (`hours`: trees marked with an axe, brush cut, windfall cleared), and `again` where it is still trodden ground (a faded trail
// blazed again); a blazed tile is set to a path's count (at[2]) and is from then on a worn way like any other.
const PATHS = {
  at: [0, 50, 200, 800],
  keep: 0.85,
  halfLifeDays: YEAR_DAYS,
  speed: [1, 1.03, 1.1, 1.15],
  clear: [0, 0.25, 0.75, 0.8],
  wornYears: 3,
  trips: { field: 0.5, water: 2, stroll: 1, wood: 0.9 },
  blaze: { hours: 3, again: 1 },
};

// @tunable DISCOMFORT: what a walker minds though it costs little time (VB-448; design.md, Worn paths, 4, and docs/path-effort.md): an
// allowance a tile, the share of a step's time a walker would give to be spared it, which steers the route search alone (sim/routes);
// the walk takes its time (tileCost), and tires no one. A step is chosen by its time × (1 + weight × load[class] × the mean of its two
// tiles' allowances). footing: uneven or overgrown ground by its kind, as energy runs above time on it (de Gruchy, Caswell and Edwards:
// grass 1.1, light brush 1.2, heavy brush 1.5, bog 1.8 against hard ground), taken away by wear as PATHS.clear takes the ground's cost
// (use gives footing); a field, a meadow, the green and a house are firm. wet: what wear does not drain, marsh and the ford: the ford's
// is set so that from bank to bank over open meadow a walker goes round to a bridge up to twice the time of wading and no further, at
// weight 1 (Kim, 16 Nov: a dry crossing is worth up to twice the time round); a bridge is dry and firm. load, by class (0 unladen, 1 a
// load on the back, 2 with a cart; Kim, 16 Nov): a laden walker minds bad footing and wet more, a cart most.
// weight: one for everyone until slice 7 (Kim, 16 Nov); 0 switches discomfort off, and routes are the quickest; switched on (Kim,
// 29 Nov: "enable the discomfort pathing").
const DISCOMFORT = {
  weight: 1,
  // footing: the larger of the soil's and the vegetation's (a wood's by its kind); wet: the soil's
  footing: {
    soil: {
      [SOIL.TILL]: 0.1,
      [SOIL.STONY]: 0.3,
      [SOIL.SAND]: 0.4,
      [SOIL.ROCK]: 0.5,
      [SOIL.PEAT]: 0.3,
      [SOIL.GRAVEL]: 0.1,
    } as ByCode,
    veg: { [VEG.GRASS]: 0.1, [VEG.SHRUB]: 0.2 } as ByCode,
    wood: { [B.PINE]: 0.2, [B.FOREST]: 0.5 } as ByCode,
  },
  wet: { [SOIL.PEAT]: 0.6 } as ByCode,
  // crop: a field in crop, or a meadow in grass under the custom `ways` (sim/passage, w.shut 1), crossed off a path (worn below
  // OPEN_WAY): each hex of it crossed adds `crop` meadow steps (Kim, 29 Nov: D = 3, 22.5 minutes of walking) to the choice, flat (not
  // times the step) and times the load (a cart minds it most), half on entering the hex and half on leaving it; read even at weight 0,
  // for it stands where a wall stood. Ties go round. See standingCost.
  crop: 3,
  ford: 2.3,
  bridge: 0,
  load: [1, 1.5, 2.5],
};

// ---- walking costs: a step costs the mean of the two tiles' costs and the slope between them, so a route costs the same both ways ----
// Cost of walking across tile i, relative to meadow, on the ground of season `f` (GROUND's flags; 0 the summer's): the rule, which
// tileCost reads compiled. Infinity where nobody walks (water, tundra, a river away from its fords and
// bridges, VB-112) and a house (w.dev 3): a walk starts or ends at a house and goes round the others, so the ways bend round
// buildings (VB-402). Greens, fields and meadows cost 1. A worn tile is walked faster by its stage (VB-110), a field or meadow too,
// and its wear takes away a share of what its ground costs above meadow (PATHS.clear, VB-439; not at a ford or on a bridge);
// the green (w.dev 2) wears no path.
// A field in crop, or a meadow in grass where the practice `passage` is `ways` (sim/passage, VB-816: w.shut 1), is crossed as any field
// (Kim, 29 Nov: fields and meadows are passable to all); standing, it is a discomfort to the route search (DISCOMFORT.standing).
// The ground by season (VB-808; design.md, Climate and travel beyond walking, The ground by season; WINTER): ice that bears is crossed at
// WINTER.ice whatever lies under it (a lake, every river tile, the sea near land); snow, and the soft ground of the thaw, multiply what a
// tile with no lane trodden on it costs; frozen marsh is ground of WINTER.marsh in place of TERRAIN's.
function groundCost(w: World, i: number, f: number) {
  if (f && onIce(w, i, f)) return WINTER.ice;
  if (w.water[i]) return Infinity;
  const s = w.worn ? w.worn[i] : 0;
  let c;
  if (w.dev && w.dev[i]) {
    if (w.dev[i] !== 1) c = w.dev[i] === 3 ? Infinity : 1;
    else c = w.worn ? 1 / PATHS.speed[s] : 1;
  } else if (w.river && w.river[i]) {
    const x = w.crossing[i] === 1 ? TERRAIN.ford : w.crossing[i] === 2 ? TERRAIN.bridge : Infinity;
    c = x / PATHS.speed[s];
  } else {
    const b = w.biome[i],
      t = f & GROUND.marsh && b === B.MARSH ? WINTER.marsh : terrainCost(w, i);
    c = (1 + (t - 1) * (1 - PATHS.clear[s])) / PATHS.speed[s];
  }
  // frozen marsh bears at WINTER.marsh with its snow (the criterion's 1.5 in frost), not again by the snow on it
  const frozen = f & GROUND.marsh && w.biome[i] === B.MARSH && !(w.dev && w.dev[i]) && !(w.river && w.river[i]);
  if (f & (GROUND.snow | GROUND.soft) && c < Infinity && s < LANE && !frozen)
    c *= f & GROUND.snow ? WINTER.snow : WINTER.soft;
  return c;
}
// Whether ice bears tile i on the ground of season f: lake water and every river tile once lake ice bears, the sea within WINTER.near
// tiles of land once sound ice bears.
function onIce(w: World, i: number, f: number) {
  if (w.water[i]) {
    if (w.ocean && w.ocean[i]) return !!(f & GROUND.sea) && seaNear(w)[i] === 1;
    return !!(f & GROUND.lake);
  }
  return !!(f & GROUND.lake) && !!w.river && w.river[i] > 0;
}
// The cost of crossing tile i on the ground as it stands: compiled (w.ground), or the summer's rule before the run has compiled it.
function tileCost(w: World, i: number) {
  const g = w.ground;
  return g ? g.cost[i] : groundCost(w, i, 0);
}

// ---- the ground compiled (VB-808; Rules for cost 6: tileCost is read in the search's inner loop) ----
// GROUND: the flags of a row's season: snow lies, the marsh is frozen, lake and river ice bears, sea ice bears near land, the thaw's soft
// ground. Which date sets which is sim/climate's (its table of the ground); what each does to a tile is groundCost's.
const GROUND = Object.freeze({ snow: 1, marsh: 2, lake: 4, sea: 8, soft: 16 });
// @state w.ground: {cost, ice, season}: derived, never saved: cost[i] the cost of crossing tile i (groundCost on its row's season), ice[i] 1
//   where ice bears it, season[r] row r's season (GROUND's flags). Compiled once a run (sim/climate layGround: at a run's first step and at
//   a load), a tile again where its cost changed (sim/routes costChanged), a band's rows on a winter's date. Equal to the rule computed
//   afresh (an invariant).
// @notstock w.ground: ways (the wear of walking, fords and bridges, passage, the ground compiled, a house's gate)
function compileGround(w: World, rows: Uint8Array) {
  // derived from the world and the season, rebuilt on load; never saved
  w.ground = { cost: new Float64Array(w.N), ice: new Uint8Array(w.N), season: Uint8Array.from(rows) }; // lint-allow: owner derived
  for (let i = 0; i < w.N; i++) recost(w, i);
  REACH.delete(w); // what stands may differ from the lists searched before (ice)
  return w.ground;
}
// fn() run on the ground of seasons `rows` (a row's GROUND flags) in place of the ground as it stands, which is put back after: the
// ground of a normal winter, for the winter table of hours (sim/villagehours). Compiled afresh each call, so that nothing is kept aside.
function withGround<T>(w: World, rows: Uint8Array, fn: () => T): T {
  const was = w.ground;
  w.ground = { cost: new Float64Array(w.N), ice: new Uint8Array(w.N), season: Uint8Array.from(rows) }; // lint-allow: owner as compileGround's
  for (let i = 0; i < w.N; i++) recost(w, i);
  try {
    return fn();
  } finally {
    w.ground = was; // lint-allow: owner as compileGround's
  }
}
// A run seeded on a world: its ground is compiled again at the first step (a world may be seeded more than once).
function dropGround(w: World) {
  w.ground = null; // lint-allow: owner derived, as compileGround's
  REACH.delete(w); // the lists a run before searched, perhaps over its ice
}
// Tile i's cost again, on its row's season: true if it changed.
function recost(w: World, i: number) {
  const g = w.ground;
  if (!g) return false;
  const f = g.season[(i / w.COLS) | 0],
    c = groundCost(w, i, f),
    ice = f && onIce(w, i, f) ? 1 : 0,
    was = g.cost[i];
  g.cost[i] = c;
  g.ice[i] = ice;
  return was !== c;
}
// Rows lo to hi (inclusive) come to season f: their tiles are costed again; the tiles whose cost changed are counted.
function setRows(w: World, lo: number, hi: number, f: number) {
  const g = w.ground;
  if (!g) return 0;
  let n = 0;
  for (let r = lo; r <= hi; r++) {
    if (g.season[r] === f) continue;
    g.season[r] = f;
    for (let i = r * w.COLS, e = i + w.COLS; i < e; i++) if (recost(w, i)) n++;
  }
  if (n) REACH.delete(w); // what stands may have changed (ice): the reach lists are searched again
  return n;
}
// The rule computed afresh for tile i, on its row's season as compiled (the invariant's).
const ruleCost = (w: World, i: number) => groundCost(w, i, w.ground ? w.ground.season[(i / w.COLS) | 0] : 0);
// Whether ice bears tile i now (a journey's night is not spent on it, sim/legs).
const iced = (w: World, i: number) => !!w.ground && i >= 0 && w.ground.ice[i] === 1;
// The sea tiles within WINTER.near steps of land (1) or not (0), by the world alone: kept beside it, never saved.
const NEAR = new WeakMap(); // lint-allow: closure derived from the world alone, as REACH below; holds nothing of a run
function seaNear(w: World) {
  let m = NEAR.get(w);
  if (m) return m;
  const d = new Uint8Array(w.N).fill(255);
  for (let i = 0; i < w.N; i++) if (!w.water[i]) d[i] = 0;
  for (let k = 1; k <= WINTER.near; k++)
    for (let i = 0; i < w.N; i++) {
      if (d[i] !== 255) continue;
      for (let n = 0; n < 6; n++) {
        const j = w.nb[i * 6 + n];
        if (j >= 0 && d[j] === k - 1) {
          d[i] = k;
          break;
        }
      }
    }
  m = new Uint8Array(w.N);
  for (let i = 0; i < w.N; i++) m[i] = w.water[i] && d[i] <= WINTER.near ? 1 : 0;
  NEAR.set(w, m);
  return m;
}
// Land a pawn can stand on: what is in walking reach counts steps over it, a house too (the reach searches of sim/hex end at houses),
// and a closed field or meadow (VB-816: its holder works it; only crossing it is barred).
const passable = (w: World, i: number) => i >= 0 && (tileCost(w, i) < Infinity || ended(w, i));
// Land a route may cross: passable, and not a house or a closed field.
const through = (w: World, i: number) => i >= 0 && tileCost(w, i) < Infinity;
// A house's gate (VB-1951; sim/entrances; Kim, 27 Nov: a hard rule): a walk enters and leaves a house by its gate (w.gate) and no other
// side. gateMiss: the sides of the step between tiles i and j that miss a house's gate, 0, 1 or 2 (a house to a house); a step that
// misses one is barred. A gate that opens on land no route may cross (a field closed for its crop, water) is missed by nobody: the
// house is entered from any side until the gate's way is open again.
// Only a house has a gate: a gate left on a tile that is no house now (its house moved or gone by a way that kept w.gate) bars nothing (a
// pawn walked home beside such a tile could never leave: small-y40, VB-2088).
const gateOff = (w: World, h: number, o: number) => {
  const s = w.gate[h];
  if (s < 0 || (w.dev && w.dev[h] !== 3)) return 0;
  const n = w.nb[h * 6 + s];
  return n !== o && through(w, n) ? 1 : 0;
};
const gateMiss = (w: World, i: number, j: number) => (w.gate ? gateOff(w, j, i) + gateOff(w, i, j) : 0);
// A tile a route may end at but not cross: a house (fields and meadows are crossed, Kim 29 Nov).
const ended = (w: World, i: number) => !!w.dev && w.dev[i] === 3;
// The two tests of sim/hex cutsOff, on the ground as it stands (VB-402, VB-816): `shut`, no route crosses j; `end`, j is a place a
// route must reach from an open tile beside it (a house).
const cutTests = (w: World) => ({
  shut: (j: number) => j < 0 || !through(w, j),
  end: (j: number) => j >= 0 && ended(w, j),
});
// Whether `to` is within `steps` steps of `from` over tiles a walker crosses on the summer's ground (groundCost with no season: no ice,
// no snow; houses, water and rivers away from their crossings bar it), the goal reached whatever it is. A breadth-first search, kept
// nowhere (VB-329: a field's site reached all year), that stops once it reaches `to` (sim/hex stepsTo): a search of the whole island
// took about 4 ms a question.
function summerReach(w: World, from: number, to: number, steps: number) {
  return stepsTo(w, from, to, steps, (j: number) => j === to || groundCost(w, j, 0) < Infinity) >= 0;
}
// The rule for breadth-first searches of what is in walking reach (sim/hex bfs): passable tiles only.
const walkable = (w: World) => (j: number) => passable(w, j);
// The tiles within `steps` walking steps of `from`, in the order the breadth-first search finds them (sim/hex bfs under `walkable`,
// `from` first): what a house's ground searches scan for the nearest tile that will do (sim/fish, sim/forage, sim/deer), asked for
// many times a day and the same each time. Where a pawn can stand is the generated world's (not water, not a river away from its
// crossings, not snow; a house can be stood on), which play does not change, so a list is searched once and kept beside the world's
// own data: never in `st`, never saved, the same after a load. Should a tile's standing change after all, invalidateReach sees it
// and the lists are searched again. One list a house and reach asked for, of at most 3 * steps * (steps + 1) + 1 tiles.
const REACH = new WeakMap(); // lint-allow: closure derived from the world alone, as sim/fish's lakeSize; holds nothing of a run
function reachTiles(w: World, from: number, steps: number) {
  let r = REACH.get(w);
  if (!r) REACH.set(w, (r = { lists: new Map(), stood: null }));
  const key = from * 256 + steps;
  let list = r.lists.get(key);
  if (!list) {
    if (!r.stood) {
      r.stood = new Uint8Array(w.N);
      for (let i = 0; i < w.N; i++) r.stood[i] = passable(w, i) ? 1 : 0;
    }
    list = Int32Array.from(bfs(w, from, steps, walkable(w)).dist.keys());
    r.lists.set(key, list);
  }
  return list;
}
// What the slope of the step between a and b multiplies its cost by: Tobler's hiking function made symmetric around the flat (VB-438),
// exp(SLOPE.tobler |S|) for the slope S = SLOPE.grade times the elevation between them, up or down alike (so the way back costs what
// the way there does), at most SLOPE.max; 1 on the level. Water lies at sea level; a worn path does not flatten a slope.
const slopeFactor = (w: World, a: number, b: number) => {
  if (!w.he) return 1;
  const ha = w.he[a],
    hb = w.he[b],
    rise = Math.abs((ha > 0 ? ha : 0) - (hb > 0 ? hb : 0));
  if (rise === 0) return 1;
  const f = Math.exp(SLOPE.tobler * SLOPE.grade * rise);
  return f < SLOPE.max ? f : SLOPE.max;
};
// Cost of the step between neighbouring tiles a and b: the mean of their costs times the slope's factor (none from ice to ice: VB-808);
// a closed end (where a route starts or ends) counts as meadow.
const stepCost = (w: World, a: number, b: number) => {
  const ca = tileCost(w, a),
    cb = tileCost(w, b);
  return (
    (((ca < Infinity ? ca : 1) + (cb < Infinity ? cb : 1)) / 2) * (iced(w, a) && iced(w, b) ? 1 : slopeFactor(w, a, b))
  );
};

// A tile's cost along a trail a party would blaze (VB-786; docs/plans/VB-445.md, section 2): a wooded tile with no path through it costs
// what a path there would (PATHS.clear and speed at stage 2: broadleaf 1.59, pine 1.36), the trail the party cuts before it carries
// anything; every other tile what it costs now (tileCost). A step along it is stepCost's, by these costs.
const TRAIL = 2;
// The worn stage from which a closed field is crossed along its way (VB-816): a path or a lane.
const OPEN_WAY = 2;
// The worn stage of a lane: trodden under snow, and firm in the thaw (VB-808).
const LANE = 3;
// Whether tile i is wood a trail is blazed through (VB-447): broadleaf or pine forest, not water, a river, developed ground or a path
// already (open ground wears its own way). The one test, for the trail's cost here and its jobs (sim/trails).
function unblazed(w: World, i: number) {
  const b = w.biome[i];
  return (
    (b === B.FOREST || b === B.PINE) &&
    !w.water[i] &&
    !(w.dev && w.dev[i]) &&
    !(w.river && w.river[i]) &&
    !(w.worn && w.worn[i] >= TRAIL)
  );
}
function trailCost(w: World, i: number) {
  if (!unblazed(w, i)) return tileCost(w, i);
  return (1 + (terrainCost(w, i) - 1) * (1 - PATHS.clear[TRAIL])) / PATHS.speed[TRAIL];
}
const trailStep = (w: World, a: number, b: number) => {
  const ca = trailCost(w, a),
    cb = trailCost(w, b);
  return (
    (((ca < Infinity ? ca : 1) + (cb < Infinity ? cb : 1)) / 2) * (iced(w, a) && iced(w, b) ? 1 : slopeFactor(w, a, b))
  );
};

// The discomfort of tile i (DISCOMFORT): its footing, less what its wear has cleared, and its wet; 0 where it is firm (a field, a
// meadow, the green, a house, a bridge) or closed. Read by the route search only when DISCOMFORT.weight is not 0.
function discomfort(w: World, i: number) {
  if (w.water[i] || (w.dev && w.dev[i])) return 0;
  if (w.river && w.river[i]) return w.crossing[i] === 1 ? DISCOMFORT.ford : DISCOMFORT.bridge;
  const b = w.biome[i],
    s = w.worn ? w.worn[i] : 0,
    [soil, veg] = layers(w, i),
    F = DISCOMFORT.footing,
    foot = Math.max(F.soil[soil] ?? 0, (veg === VEG.WOOD ? F.wood[b] : F.veg[veg]) ?? 0);
  return foot * (1 - PATHS.clear[s]) + (DISCOMFORT.wet[soil] ?? 0);
}
// What a step from a to b costs a walker of load class `cls` to choose (sim/routes): its time (stepCost) weighed by the mean of its
// tiles' discomfort; its time alone when the weight is 0.
function choiceCost(w: World, a: number, b: number, cls = 0) {
  const t = stepCost(w, a, b),
    k = DISCOMFORT.weight * DISCOMFORT.load[cls];
  return (k ? t * (1 + (k * (discomfort(w, a) + discomfort(w, b))) / 2) : t) + standingCost(w, a, b, cls);
}
// Whether tile i stands in crop or hay off a way (DISCOMFORT.crop): marked shut by sim/passage, worn below OPEN_WAY.
const standing = (w: World, i: number) => !!w.shut && w.shut[i] === 1 && (w.worn ? w.worn[i] : 0) < OPEN_WAY;
// What the standing crop adds to choosing the step from a to b (DISCOMFORT.crop): half a hex's worth for each of its two tiles that
// stands, in meadow steps (TERRAIN's meadow, a step's time on flat untrodden meadow), times the walker's load; 0 off the fields.
// A herd's step (VB-329; Kim, 29 Nov: herds keep off standing crops, as cattle went by fenced lanes): stepCost, but never onto a tile
// standing in crop or hay off a way, for sim/routes findRoute's `step`.
const herdStep = (w: World, a: number, b: number) => (standing(w, b) ? Infinity : stepCost(w, a, b));
function standingCost(w: World, a: number, b: number, cls = 0) {
  if (!w.shut) return 0;
  const n = (standing(w, a) ? 1 : 0) + (standing(w, b) ? 1 : 0);
  return n ? (n / 2) * DISCOMFORT.crop * DISCOMFORT.load[cls] : 0;
}

function invalidateReach(w: World, tile: number) {
  const r = REACH.get(w),
    stands = passable(w, tile) ? 1 : 0;
  if (r && r.stood && r.stood[tile] !== stands) {
    r.stood[tile] = stands;
    r.lists.clear();
    r.parts = null;
  }
}
// The walkable component of `tile` (VB-1667): tiles a pawn walks between on foot share one number, -1 for a tile it cannot stand on.
// Labelled once for a world, the whole map in one sweep, and kept beside its reach lists (never in `st`, the same after a load); a
// tile whose standing changes labels it again. What a page asks of every tile (sim/camp's placing) is one lookup.
function partOf(w: World, tile: number) {
  let r = REACH.get(w);
  if (!r) REACH.set(w, (r = { lists: new Map(), stood: null, parts: null }));
  if (!r.stood) {
    r.stood = new Uint8Array(w.N);
    for (let i = 0; i < w.N; i++) r.stood[i] = passable(w, i) ? 1 : 0;
  }
  if (!r.parts) {
    const parts = new Int32Array(w.N).fill(-1),
      q = new Int32Array(w.N);
    let n = 0;
    for (let i = 0; i < w.N; i++) {
      if (parts[i] >= 0 || !passable(w, i)) continue;
      let head = 0,
        tail = 0;
      q[tail++] = i;
      parts[i] = n;
      while (head < tail) {
        const u = q[head++];
        for (let k = 0; k < 6; k++) {
          const v = w.nb[u * 6 + k];
          if (v < 0 || parts[v] >= 0 || !passable(w, v)) continue;
          parts[v] = n;
          q[tail++] = v;
        }
      }
      n++;
    }
    r.parts = parts;
  }
  return tile >= 0 && tile < w.N ? r.parts[tile] : -1;
}
export {
  TERRAIN,
  terrainCost,
  SLOPE,
  PATHS,
  DISCOMFORT,
  GROUND,
  tileCost,
  compileGround,
  withGround,
  dropGround,
  recost,
  setRows,
  ruleCost,
  iced,
  seaNear,
  passable,
  through,
  ended,
  gateMiss,
  cutTests,
  walkable,
  reachTiles,
  partOf,
  slopeFactor,
  stepCost,
  summerReach,
  trailStep,
  unblazed,
  discomfort,
  choiceCost,
  standingCost,
  standing,
  herdStep,
  invalidateReach,
};

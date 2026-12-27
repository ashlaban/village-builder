// @sys gen/climate [kernel]: the weather that shapes a generated world (VB-342): the seed's wind, erosion of the relief by running water, the rain the
import { minHeap } from './rivers.ts';
import { settled } from './steady.ts';
import { csample } from '../world/grid.ts';
// ===== Climate at generation: wind carries off the sea, and each tile's moisture from that rain and the water of its valley =====
// Listed before gen.js, which calls it on its coarse grid (CW by CH cells, elevation above 0 land); it reads gen/rivers for its heap only.

// The scales heights and distances are read at, in metres: what w.he 1 stands for (gen/water WATERTABLE), a hex and a coarse cell across
// (design, Units and scales).
const SCALE = {
  metres: 120,
  hexMetres: 150,
  cellMetres: 50,
};
const DX = [1, 1, 0, -1, -1, -1, 0, 1],
  DY = [0, -1, -1, -1, 0, 1, 1, 1],
  DL = [1, Math.SQRT2, 1, Math.SQRT2, 1, Math.SQRT2, 1, Math.SQRT2];

// The drainage of a relief (see drainage): the cell each land cell drains to (-1 for none), the land cells downstream first, and the
// water level of each cell.
type Drainage = { down: Int32Array; order: number[]; fill: Float64Array };

// Every land cell drains to one of its eight neighbours (down) on a path to water that never climbs above its spill level: a priority
// flood from the water, as gen/rivers does on tiles. order lists the land cells by water level, then index, downstream first: the flood takes
// them so, as each cell stands above the one it is reached from.
// With `sea` (a mask of cells), the flood starts from those cells only and runs over everything else, lakes too; fill is then the level
// water stands at in each cell.
function drainage(z: Float32Array, CW: number, CH: number, sea?: Uint8Array): Drainage {
  const N = CW * CH,
    fill = new Float64Array(N),
    down = new Int32Array(N).fill(-1),
    seen = new Uint8Array(N),
    order = [],
    h = minHeap(fill);
  for (let k = 0; k < N; k++) {
    if (sea ? !sea[k] : z[k] > 0) continue;
    seen[k] = 1;
    const x = k % CW,
      y = (k / CW) | 0;
    for (let d = 0; d < 8; d++) {
      const X = x + DX[d],
        Y = y + DY[d];
      if (X >= 0 && Y >= 0 && X < CW && Y < CH && (sea ? !sea[Y * CW + X] : z[Y * CW + X] > 0)) {
        h.push(k);
        break;
      }
    }
  }
  while (h.size) {
    const k = h.pop(),
      x = k % CW,
      y = (k / CW) | 0;
    if (down[k] >= 0) order.push(k); // not the water it starts from
    for (let d = 0; d < 8; d++) {
      const X = x + DX[d],
        Y = y + DY[d];
      if (X < 0 || Y < 0 || X >= CW || Y >= CH) continue;
      const j = Y * CW + X;
      if (seen[j]) continue;
      seen[j] = 1;
      fill[j] = Math.max(z[j], fill[k] + 1e-6);
      down[j] = k;
      h.push(j);
    }
  }
  if (!sea) steepest(fill, down, order, CW, CH);
  return { down, order, fill };
}

// The flood above hands each cell to whichever neighbour reached it first, in the fixed order of DX: on a slope that is not the way
// down, and the courses run in straight and diagonal streaks along the grid. Each land cell drains instead to the neighbour its water
// level falls to most steeply (per unit of distance), any neighbour lower than it will do, so no course climbs and none loops, and order
// still lists each after the one it drains to. In place.
function steepest(fill: Float64Array, down: Int32Array, order: number[], CW: number, CH: number) {
  for (const k of order) {
    const x = k % CW,
      y = (k / CW) | 0;
    let best = -1,
      most = 0;
    for (let d = 0; d < 8; d++) {
      const X = x + DX[d],
        Y = y + DY[d];
      if (X < 0 || Y < 0 || X >= CW || Y >= CH) continue;
      const j = Y * CW + X,
        s = (fill[k] - fill[j]) / DL[d];
      if (s > most) ((most = s), (best = j));
    }
    if (best >= 0) down[k] = best;
  }
}

// Erosion: `rounds` of stream power, each lowering a cell towards the cell it drains to by k times (the root of its catchment in cells, less
// `hillside`, so slopes that gather no water keep their shape), then `creep` of the way to the mean of its four neighbours; land stays
// above `floor`, so the coast does not move. The drainage is found afresh every `redrain` rounds: it is most of the cost and shifts little.
const EROSION = {
  rounds: 12,
  redrain: 3,
  k: 0.008,
  hillside: 1.5,
  spreadPow: 1.1,
  creep: 0.1,
  floor: 0.002,
};

// Catchment spread over every lower neighbour (multiple flow directions, Freeman 1991): each cell's water and all that reaches it go
// to its neighbours below it in shares of their slope to the power `spreadPow`, so water fans out on open slopes and gathers only in
// real hollows, not in single grid-aligned lines.
function spreadCatchment({ order, fill }: Drainage, CW: number, CH: number) {
  const N = CW * CH,
    acc = new Float32Array(N),
    w = new Float64Array(8),
    p = EROSION.spreadPow;
  for (const k of order) acc[k] = 1;
  for (let i = order.length - 1; i >= 0; i--) {
    const k = order[i],
      x = k % CW,
      y = (k / CW) | 0;
    let sum = 0;
    for (let d = 0; d < 8; d++) {
      w[d] = 0;
      const X = x + DX[d],
        Y = y + DY[d];
      if (X < 0 || Y < 0 || X >= CW || Y >= CH) continue;
      const s = (fill[k] - fill[Y * CW + X]) / DL[d];
      if (s > 0) sum += w[d] = Math.pow(s, p) * (d & 1 ? Math.SQRT1_2 : 1);
    }
    if (!sum) continue;
    for (let d = 0; d < 8; d++)
      if (w[d]) {
        const j = (y + DY[d]) * CW + x + DX[d];
        if (acc[j] > 0) acc[j] += (acc[k] * w[d]) / sum;
      }
  }
  return acc;
}
// Catchment: each land cell's own water (1, or rain[k]) plus all that drains through it.
function catchment({ down, order }: Drainage, N: number, rain?: Float32Array) {
  const acc = new Float32Array(N);
  for (const k of order) acc[k] = rain ? rain[k] : 1;
  for (let i = order.length - 1; i >= 0; i--) {
    const k = order[i],
      d = down[k];
    if (acc[d] > 0) acc[d] += acc[k];
  }
  return acc;
}

// The relief as water leaves it, for gen.js: eroded. In place. more: passes laid on after the generator's own erosion
// (the archipelago editor's Erosion buttons): `water` more runs of erode, then `wind` passes of windErode along the seed's wind,
// drawn from windRand() as tiles draws it, then the rivers' own `riverPasses` and `river` more passes of riverErode.
// how: erode's rounds and strength (EROSION's; a steeper height model brings its own). A generator: it yields the share of its steps done.
function* shape(
  z: Float32Array,
  CW: number,
  CH: number,
  more: { water?: number; wind?: number; river?: number } = {},
  windRand?: () => () => number,
  how: { rounds: number; k: number } = EROSION,
  windFrom?: number,
  air: { layer?: number; metres?: number; stability?: number } = {},
) {
  const runs = 1 + (more.water || 0),
    winds = more.wind || 0,
    rivers = RIVER.riverPasses + (more.river || 0),
    steps = runs * Math.ceil(how.rounds / EROSION.redrain) + winds + rivers;
  let done = 0;
  for (let k = 0; k < runs; k++) for (const _ of erosion(z, CW, CH, how)) yield ++done / steps;
  const dir = winds && windRand ? wind(windRand(), windFrom) : [1, 0];
  for (let k = 0; k < winds; k++) {
    windErode(
      z,
      CW,
      CH,
      dir,
      air.layer || AIRFLOW.layer,
      air.metres || SCALE.metres,
      air.stability || AIRFLOW.stability,
    );
    yield ++done / steps;
  }
  for (let k = 0; k < rivers; k++) {
    riverErode(z, CW, CH, air.metres || SCALE.metres);
    yield ++done / steps;
  }
}

// Wind erosion (the editor's Wind button): a pass follows the prevailing wind over the relief as it stands (airflow, for the air layer
// `layer` metres deep), solved once at the pass's start, in `windSteps` steps. Each land cell loses `windTake` of how far it stands above
// the relief upwind of it along its local wind (a crest, a slope facing the wind), times the local speed squared (as a share of the open
// wind: where the air speeds over a ridge it wears more, where land stops it nothing), and `windCarry` of that is laid one cell
// downwind, in the lee; what would fall on water is lost to it, and nothing laid in a lee stands above the cell it was blown from. Land
// stays above EROSION.floor (land on the coarse grid stays land, though low coasts sink under the tiles' sea level). In place.
const WIND = { windSteps: 8, windTake: 0.2, windCarry: 0.85 };
function windErode(
  z: Float32Array,
  CW: number,
  CH: number,
  dir: number[],
  layer = AIRFLOW.layer,
  metres = SCALE.metres,
  stability = AIRFLOW.stability,
) {
  const N = CW * CH,
    t = new Float32Array(N),
    a = airflow(z, CW, CH, dir, layer, metres, stability),
    fg = { STEP: a.F, CW: a.AW, CH: a.AH },
    U = new Float32Array(N),
    V = new Float32Array(N);
  for (let y = 0; y < CH; y++)
    for (let x = 0; x < CW; x++) {
      U[y * CW + x] = csample(fg, a.u, x, y);
      V[y * CW + x] = csample(fg, a.v, x, y);
    }
  const at = (g: Float32Array, x: number, y: number) => {
    const X = Math.max(0, Math.min(CW - 1.001, x)),
      Y = Math.max(0, Math.min(CH - 1.001, y)),
      x0 = X | 0,
      y0 = Y | 0,
      fx = X - x0,
      fy = Y - y0,
      k = y0 * CW + x0;
    return (g[k] * (1 - fx) + g[k + 1] * fx) * (1 - fy) + (g[k + CW] * (1 - fx) + g[k + CW + 1] * fx) * fy;
  };
  for (let step = 0; step < WIND.windSteps; step++) {
    t.set(z);
    for (let y = 0; y < CH; y++)
      for (let x = 0; x < CW; x++) {
        const k = y * CW + x;
        if (t[k] <= 0) continue;
        const sp = Math.hypot(U[k], V[k]);
        if (sp < 1e-3) continue;
        const ux = U[k] / sp,
          uy = V[k] / sp,
          up = Math.max(0, at(t, x - ux, y - uy)),
          take = Math.min(t[k] - EROSION.floor, WIND.windTake * sp * sp * Math.max(0, t[k] - up));
        if (take <= 0) continue;
        z[k] -= take;
        const X = Math.round(x + ux),
          Y = Math.round(y + uy);
        if (X < 0 || Y < 0 || X >= CW || Y >= CH) continue;
        const j = Y * CW + X;
        if (t[j] > 0) z[j] = Math.max(z[j], Math.min(z[k], z[j] + take * WIND.windCarry)); // a lee is filled, never raised above its crest
      }
  }
}

// Erodes z in place (see EROSION). The step is implicit, so it is stable for any k: a cell never falls below the cell it drains to.
function erode(z: Float32Array, CW: number, CH: number, how: { rounds: number; k: number } = EROSION) {
  for (const _ of erosion(z, CW, CH, how));
}
// erode by turns of `redrain` rounds, a yield after each (shape's bar).
function* erosion(z: Float32Array, CW: number, CH: number, how: { rounds: number; k: number }) {
  for (let left = how.rounds; left > 0; left -= EROSION.redrain) {
    erodeTurn(z, CW, CH, how.k, Math.min(left, EROSION.redrain));
    yield;
  }
}
// `rounds` rounds of erode on one drainage, of strength `strong`.
function erodeTurn(z: Float32Array, CW: number, CH: number, strong: number, rounds: number) {
  const t = new Float32Array(CW * CH),
    { order, down, fill } = drainage(z, CW, CH),
    acc = spreadCatchment({ order, down, fill }, CW, CH);
  for (let round = 0; round < rounds; round++) {
    for (const k of order) {
      const zd = Math.max(0, z[down[k]]),
        f = strong * Math.max(0, Math.sqrt(acc[k]) - EROSION.hillside);
      if (z[k] > zd) z[k] = Math.max(EROSION.floor, (z[k] + f * zd) / (1 + f));
    }
    t.set(z);
    for (let y = 1; y < CH - 1; y++)
      for (let x = 1; x < CW - 1; x++) {
        const k = y * CW + x;
        if (t[k] <= 0) continue;
        const mean =
          (Math.max(0, t[k - 1]) + Math.max(0, t[k + 1]) + Math.max(0, t[k - CW]) + Math.max(0, t[k + CW])) / 4;
        z[k] = Math.max(EROSION.floor, t[k] + EROSION.creep * (mean - t[k]));
      }
  }
}

// Rivers carry the ground down (Kim, 20 Dec 2026: a simple erosion and sedimentation model beside the rain's and the wind's). One
// pass, in place: water runs down the drainage from the top, with the load it carries. What it can carry on a cell is
// `riverCarry` x sqrt(catchment in cells) x slope to the next cell (metres per metre); below that it takes `riverTake` of the
// shortfall from the ground (never below the next cell), above it drops `riverDrop` of the surplus. Load that reaches standing
// water settles on the floor, the deepest first, so a lake fills flat from the bottom up to its surface (settleLoad); load that
// reaches the sea fills its floor up to `riverShelf` metres under the surface at the mouth, and the rest goes out to sea. Heights
// in w.he units: metres turns them into metres for the slope. `riverPasses`: the passes every world gets (shape).
const RIVER = {
  riverPasses: 1,
  riverCarry: 0.0005,
  riverTake: 0.5,
  riverDrop: 0.5,
  riverShelf: 0.5,
};
function riverErode(z: Float32Array, CW: number, CH: number, metres: number) {
  const N = CW * CH,
    sea = edgeSea(z, CW, CH),
    dr = drainage(z, CW, CH, sea);
  steepest(dr.fill, dr.down, dr.order, CW, CH);
  const acc = catchment(dr, N),
    qs = new Float32Array(N),
    inflow = new Float32Array(N),
    { order, down, fill } = dr,
    shelf = -RIVER.riverShelf / metres;
  for (let i = order.length - 1; i >= 0; i--) {
    const k = order[i],
      d = down[k];
    if (d < 0) continue;
    if (fill[k] - z[k] > 1e-5) {
      inflow[k] += qs[k]; // standing water: the load settles (settleLoad)
      qs[k] = 0;
      continue;
    }
    const zd = Math.max(z[d], 0),
      run = k % CW !== d % CW && ((k / CW) | 0) !== ((d / CW) | 0) ? Math.SQRT2 : 1,
      cap = RIVER.riverCarry * Math.sqrt(acc[k]) * Math.max(0, (z[k] - zd) / run) * metres;
    const take =
      qs[k] < cap
        ? Math.min(RIVER.riverTake * (cap - qs[k]), Math.max(0, z[k] - zd))
        : -RIVER.riverDrop * (qs[k] - cap);
    z[k] -= take;
    qs[k] += take;
    if (sea[d])
      z[d] += Math.min(Math.max(0, shelf - z[d]), qs[k]); // a delta at the mouth
    else qs[d] += qs[k];
  }
  settleLoad(z, CW, CH, sea, fill, inflow);
}
// The load each body of standing water got (inflow, by cell) settles on its floor: the lowest cells are raised together, level,
// until the load is spent or the floor meets the surface (fill); what is left over flows on out.
function settleLoad(
  z: Float32Array,
  CW: number,
  CH: number,
  sea: Uint8Array,
  fill: Float64Array,
  inflow: Float32Array,
) {
  const N = CW * CH,
    seen = new Uint8Array(N),
    wet = (j: number) => !sea[j] && fill[j] - z[j] > 1e-5;
  for (let s = 0; s < N; s++) {
    if (seen[s] || !wet(s)) continue;
    const q = [s];
    seen[s] = 1;
    let load = 0;
    for (let h = 0; h < q.length; h++) {
      load += inflow[q[h]];
      for (let d = 0; d < 8; d += 2) {
        const X = (q[h] % CW) + DX[d],
          Y = ((q[h] / CW) | 0) + DY[d],
          j = Y * CW + X;
        if (X < 0 || Y < 0 || X >= CW || Y >= CH || seen[j] || !wet(j)) continue;
        seen[j] = 1;
        q.push(j);
      }
    }
    if (!(load > 0)) continue;
    q.sort((a, b) => z[a] - z[b]);
    const top = fill[q[0]];
    let bed = z[q[0]],
      n = 0;
    for (;;) {
      while (n < q.length && z[q[n]] <= bed) n++;
      const next = Math.min(n < q.length ? z[q[n]] : Infinity, top),
        need = (next - bed) * n;
      if (need >= load) {
        bed += load / n;
        break;
      }
      load -= need;
      bed = next;
      if (bed >= top) break;
    }
    for (const k of q) if (z[k] < bed) z[k] = bed;
  }
}

// The sea of a relief: the water (z at or below 0) joined to the map's edge, side by side; a lake is the water that is not.
function edgeSea(z: Float32Array, CW: number, CH: number) {
  const N = CW * CH,
    sea = new Uint8Array(N),
    q: number[] = [];
  for (let k = 0; k < N; k++) {
    const x = k % CW,
      y = (k / CW) | 0;
    if (z[k] <= 0 && (x === 0 || y === 0 || x === CW - 1 || y === CH - 1)) {
      sea[k] = 1;
      q.push(k);
    }
  }
  for (let h = 0; h < q.length; h++)
    for (let d = 0; d < 8; d += 2) {
      const X = (q[h] % CW) + DX[d],
        Y = ((q[h] / CW) | 0) + DY[d];
      if (X < 0 || Y < 0 || X >= CW || Y >= CH) continue;
      const j = Y * CW + X;
      if (z[j] <= 0 && !sea[j]) {
        sea[j] = 1;
        q.push(j);
      }
    }
  return sea;
}

// The one drainage of a world's finished relief (Kim, 19 Dec 2026: one model, on this grid; the rivers, the valleys' wetness and the
// editor's basins all read it). Every cell but the sea drains to the neighbour its water level falls to most steeply, through lakes to
// their outlets; acc is each cell's own water (wetness[k]) plus all that drains through it, 0 on the sea.
type Drain = Drainage & { sea: Uint8Array; acc: Float32Array };
// made: the sea and the drainage of this same relief when pools has found them already.
function drain(
  z: Float32Array,
  CW: number,
  CH: number,
  wetness: Float32Array,
  made?: { sea: Uint8Array; drainage: Drainage },
): Drain {
  const sea = made ? made.sea : edgeSea(z, CW, CH),
    dr = made ? made.drainage : drainage(z, CW, CH, sea);
  steepest(dr.fill, dr.down, dr.order, CW, CH);
  return { ...dr, sea, acc: catchment(dr, CW * CH, wetness) };
}

// The mean of a coarse array over the land cells (z above 0): of the raw wetness, what gen/rivers counts catchments by.
function landMean(a: Float32Array, z: Float32Array) {
  let sum = 0,
    n = 0;
  for (let k = 0; k < z.length; k++) if (z[k] > 0) ((sum += a[k]), n++);
  return sum / Math.max(1, n);
}

// Lakes (Kim, 20 Dec 2026: water pools on this grid and stands at its own level): where a hollow has no way down to the sea, its water
// rises to the level of its lowest rim and spills over there, as it does where more rain falls than evaporates (all of Sweden). The
// ground is not dug: a lake's bed is the ground as the relief left it, its surface the spill level (the drainage's fill), so a lake may
// lie in the hills. Ground `lakeDepth` metres or more under the spill level, in a patch of `lakeCells` cells or more (about a tile),
// is lake (pools). A shallower or smaller hollow stays land, but its standing water wets the ground: up to `poolWet` more moisture where
// water stands `poolFull` metres deep, so marsh gathers in the hollows by the wetness alone (Kim: marsh is derived).
// Marine clay (Kim, 20 Dec 2026, option A): the land below the old shoreline, `clayLine` metres above today's sea, was sea floor
// when the ice left and has risen since; its basins were filled with clay while they were still sea (the Uppland clay plains), so
// the lakes in them are shallow. A lake whose surface lies below the line: water that stood d metres deep stands
// d / (1 + d / clayDepth), so it never gets as deep as `clayDepth` and its shore keeps its slope (10 m -> 6, 34 -> 10, 140 -> 14 at
// 15 m; clayBeds). Real lakes on the clay: Erken mean 9 m, max 21; Hjälmaren mean 6, max 22; most smaller ones a few metres. A lake
// above the line keeps its hollow. (The highest shoreline round Stockholm is some 150 to 200 m; the game's land is lower and smaller.)
const LAKE = {
  lakeDepth: 1,
  lakeCells: 9,
  poolWet: 1,
  poolFull: 1,
  clayDepth: 15,
  clayLine: 100,
};

// The lakes of a relief (see LAKE): sea, the water joined to the map's edge (edgeSea); fill, the level water stands at in every cell
// (the drainage from that sea); lake, each lake cell's lake (0, 1, ...; -1 off the lakes): patches, side by side, of cells `lakeDepth`
// metres or more under their fill, of `lakeCells` cells or more. A lake on the old sea floor gets its clay (clayBeds): in place.
function pools(z: Float32Array, CW: number, CH: number, metres: number = SCALE.metres) {
  const N = CW * CH,
    sea = edgeSea(z, CW, CH),
    dr = drainage(z, CW, CH, sea),
    fill = dr.fill,
    lake = new Int32Array(N).fill(-1),
    seen = new Uint8Array(N);
  const deep = (k: number) => !sea[k] && (fill[k] - z[k]) * metres >= LAKE.lakeDepth;
  let lakes = 0;
  for (let s = 0; s < N; s++) {
    if (seen[s] || !deep(s)) continue;
    const patch = [s];
    seen[s] = 1;
    for (let h = 0; h < patch.length; h++)
      for (let d = 0; d < 8; d += 2) {
        const X = (patch[h] % CW) + DX[d],
          Y = ((patch[h] / CW) | 0) + DY[d];
        if (X < 0 || Y < 0 || X >= CW || Y >= CH) continue;
        const j = Y * CW + X;
        if (!seen[j] && deep(j)) {
          seen[j] = 1;
          patch.push(j);
        }
      }
    if (patch.length < LAKE.lakeCells) continue;
    for (const k of patch) lake[k] = lakes;
    clayBeds(z, fill, patch, metres);
    lakes++;
  }
  return { sea, fill, lake, lakes, drainage: dr };
}
// A lake whose surface (fill, the rim's, which does not move) lies below the old shoreline is filled up to its clay (see LAKE).
function clayBeds(z: Float32Array, fill: Float64Array, patch: number[], metres: number) {
  if (fill[patch[0]] * metres >= LAKE.clayLine) return;
  const most = LAKE.clayDepth / metres;
  for (const k of patch) {
    const d = fill[k] - z[k];
    z[k] = fill[k] - d / (1 + d / most);
  }
}

// Three passes of a mean over a square of 2r + 1 cells (near a Gaussian of r cells), each pass along the rows and then the columns, the
// square cut at the map's edge; returns a new array.
function wideBlur(a: Float32Array, CW: number, CH: number, r: number): Float32Array {
  let s = Float32Array.from(a);
  const t = new Float32Array(a.length);
  const line = (from: Float32Array, to: Float32Array, n: number, at: (i: number) => number) => {
    let sum = 0,
      cnt = 0;
    for (let i = 0; i < Math.min(n, r); i++) ((sum += from[at(i)]), cnt++);
    for (let i = 0; i < n; i++) {
      if (i + r < n) ((sum += from[at(i + r)]), cnt++);
      if (i - r - 1 >= 0) ((sum -= from[at(i - r - 1)]), cnt--);
      to[at(i)] = sum / cnt;
    }
  };
  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < CH; y++) line(s, t, CW, (x) => y * CW + x);
    for (let x = 0; x < CW; x++) line(t, s, CH, (y) => y * CW + x);
  }
  return s;
}

// `times` passes of a 3 by 3 mean over a coarse-cell array; returns a new array.
function blur(a: Float32Array, CW: number, CH: number, times: number): Float32Array {
  let s = a;
  for (let p = 0; p < times; p++) {
    const t = new Float32Array(s.length);
    for (let y = 0; y < CH; y++)
      for (let x = 0; x < CW; x++) {
        let v = 0,
          n = 0;
        const x0 = Math.max(0, x - 1),
          x1 = Math.min(CW - 1, x + 1),
          y0 = Math.max(0, y - 1),
          y1 = Math.min(CH - 1, y + 1);
        for (let Y = y0; Y <= y1; Y++)
          for (let X = x0; X <= x1; X++) {
            v += s[Y * CW + X];
            n++;
          }
        t[y * CW + x] = v / n;
      }
    s = t;
  }
  return s;
}

// Rain: air crosses the map with a load of water, 1 where it enters, along the wind as the land bends it in rainy weather (Kim, 20 Dec
// 2026): the airflow below for a layer `rainLayer` metres deep at stability `rainStability`, deep and neutral as the windy, mixed air of
// a front is, so it climbs the hills (the calm `layer` below goes round them). Over water it takes up `evap` of what it lacks a cell.
// Over land it drops `base` of its load a cell (a coarse cell is `cellMetres` across), times 1 + `gain` per metre climbed since the
// last cell along its wind, on the relief smoothed over `rainReach` metres (a front's lift answers the hills, not each knoll); where
// the ground falls (the lee) it drops less, down to 1 - `lee` of it: the rain shadow. And it drops 1 + `heightGain` more a metre of
// height above the sea (Kim, 20 Dec 2026: rain rises with height, as it does in Sweden by some 5 to 15% a 100 m: the
// seeder-feeder rain on hilltops and the colder air), so high ground stays wet where it levels out, not only on its windward slope.
// `spread`: how sharply the load follows its wind's own line. Where the land bends the wind, the walk is repeated (`rainPasses` at
// most) until no load moves by `rainSettle`.
// Rain is in mm a year (Kim, 20 Dec 2026): flat land fed by fresh sea air gets `coastMm`. Grounding: Sweden's mean ~515-585 mm a year,
// the east coast less (Sweden, historical and statistical handbook, 1914); windward slopes of the South Swedish highlands up to ~1100
// mm (SKB TR-02-03). The land of seeds 1, 3, 7, 42 runs ~425 mm (q02) to ~900 mm (q98), median ~605; inland it dries ~12%
// over 40 km of flat land.
const RAIN = {
  rainLayer: 600,
  rainStability: 1,
  evap: 0.03,
  base: 0.00015,
  gain: 0.4,
  heightGain: 0.001,
  lee: 0.3,
  spread: 2,
  rainReach: 1500,
  coastMm: 600,
  rainPasses: 30,
  rainSettle: 1e-4,
};

// Local wetness (rawWet; Kim, 20 Dec 2026: kept apart from the rain in mm): how wet the ground is from the wind-driven rain on the slopes
// it faces, at the scale of a tile, on a scale of its own: the same walk on the relief smoothed `wetSmooth` times (a few hundred metres),
// `wetBase` of the load a cell and `wetRise` more per metre climbed, `wetLee` less where the ground falls. At 150 m a tile, how wet the
// ground lies follows its slope, exposure and hollow more than 600 or 800 mm of rain a year; moisture, the drainage and rivers read it.
// Moisture: the local wetness between its 2nd and 98th percentile on land is 0 to 1; a valley floor adds up to `valley` by the log of its catchment
// of rain, counted from `valleyFrom` cells of the wettest rain; `noise` of the generator's old moisture noise keeps the land patchy.
const WETNESS = {
  wetSmooth: 10,
  wetBase: 0.01,
  wetRise: 1.6 / 120,
  wetLee: 0.4,
  valley: 0.3,
  valleyFrom: 150,
  valleyMost: 1.5,
  noise: 0.25,
};

// Rain per coarse cell for a wind (see RAIN), on a scale of its own. The air drifts along `flow` (per cell, the wind's x and y as a
// share of the open wind; rainFlow), or along dir everywhere when none is given; a cell the air does not reach (no flow) takes dir.
// Each cell's air is the mean of its neighbours against its own wind, so cells are walked in the order of the open wind (dir) and the
// walk is repeated, every other time backwards (for air turned against the open wind), until the loads settle: once when the wind is
// even, a few times where the land bends it. Heights are read as
// `metres` a unit of z, so worlds on either height model climb the same. walk: airWalk of the same grid, dir and flow, when made already.
function rainfall(
  z: Float32Array,
  CW: number,
  CH: number,
  dir: number[],
  metres: number = SCALE.metres,
  flow?: { U: Float32Array; V: Float32Array },
  local = false,
  { wgt, order, back }: AirWalk = airWalk(CW, CH, dir, flow),
) {
  const N = CW * CH,
    land = new Float32Array(N);
  for (let k = 0; k < N; k++) land[k] = Math.max(0, z[k]);
  const air = {
      z,
      zs: local
        ? blur(land, CW, CH, WETNESS.wetSmooth)
        : wideBlur(land, CW, CH, Math.max(1, Math.round(RAIN.rainReach / SCALE.cellMetres))),
      CW,
      CH,
      metres,
      local,
      wgt,
    },
    load = new Float32Array(N).fill(1),
    rain = new Float32Array(N);
  for (let pass = 0; pass < RAIN.rainPasses; pass++) {
    const moved = rainPass(air, pass % 2 ? back : order, load, rain);
    if (!flow || moved < RAIN.rainSettle) break;
  }
  return blur(rain, CW, CH, 3);
}

// How rainfall walks the air over a grid: the weights upwind of each cell (upwind), and the cells in the order of the open wind and back.
type AirWalk = { wgt: Float32Array; order: number[]; back: number[] };
function airWalk(CW: number, CH: number, dir: number[], flow?: { U: Float32Array; V: Float32Array }): AirWalk {
  const N = CW * CH,
    order = Array.from({ length: N }, (_, k) => k).sort(
      (a, b) => (a % CW) * dir[0] + ((a / CW) | 0) * dir[1] - ((b % CW) * dir[0] + ((b / CW) | 0) * dir[1]) || a - b,
    );
  return { wgt: upwind(N, dir, flow), order, back: order.slice().reverse() };
}

// The weights of each cell's eight neighbours against its own wind (8 per cell): its flow's direction, or dir where it has none.
function upwind(N: number, dir: number[], flow?: { U: Float32Array; V: Float32Array }) {
  const wgt = new Float32Array(8 * N);
  for (let k = 0; k < N; k++) {
    let [ux, uy] = dir;
    const sp = flow ? Math.hypot(flow.U[k], flow.V[k]) : 0;
    if (flow && sp > 1e-3) {
      ux = flow.U[k] / sp;
      uy = flow.V[k] / sp;
    }
    for (let d = 0; d < 8; d++) wgt[8 * k + d] = Math.pow(Math.max(0, -(DX[d] * ux + DY[d] * uy) / DL[d]), RAIN.spread);
  }
  return wgt;
}

// One walk of the air over the cells in `order` (see rainfall): each cell's load from its neighbours against its wind, and the rain it
// drops; load and rain are written in place. Returns the most any load moved.
function rainPass(
  a: { z: Float32Array; zs: Float32Array; CW: number; CH: number; metres: number; local: boolean; wgt: Float32Array },
  order: number[],
  load: Float32Array,
  rain: Float32Array,
) {
  const { z, zs, CW, CH, metres, local, wgt } = a,
    base = local ? WETNESS.wetBase : RAIN.base;
  let moved = 0;
  for (const k of order) {
    const x = k % CW,
      y = (k / CW) | 0;
    let h = 0,
      zu = 0,
      w = 0;
    for (let d = 0; d < 8; d++) {
      const g = wgt[8 * k + d],
        X = x + DX[d],
        Y = y + DY[d];
      if (!g || X < 0 || Y < 0 || X >= CW || Y >= CH) continue;
      h += g * load[Y * CW + X];
      zu += g * zs[Y * CW + X];
      w += g;
    }
    let next = 1,
      r = 0;
    if (w && z[k] <= 0) {
      next = h / w + (1 - h / w) * RAIN.evap;
      r = (h / w) * base;
    } else if (w) {
      const up = (zs[k] - zu / w) * metres;
      r = local
        ? Math.min(h / w, (h / w) * (base + (up > 0 ? WETNESS.wetRise * up : 0)) * (up < 0 ? 1 - WETNESS.wetLee : 1))
        : Math.min(
            h / w,
            (h / w) *
              base *
              (1 + RAIN.heightGain * Math.max(0, z[k]) * metres) *
              Math.max(1 - RAIN.lee, 1 + RAIN.gain * up),
          );
      next = h / w - r;
    }
    moved = Math.max(moved, Math.abs(next - load[k]));
    load[k] = next;
    rain[k] = local ? r : (r / base) * RAIN.coastMm;
  }
  return moved;
}

// A world's coarse relief, wind and metres, and the wind that brings its rain (rainFlow) with its walk (airWalk).
type Relief = { elev: Float32Array; CW: number; CH: number; wind: number[]; metres?: number };
const rainFlowOf = (g: Relief) => {
  const flow = rainFlow(g.elev, g.CW, g.CH, g.wind, g.metres || SCALE.metres);
  return { flow, walk: airWalk(g.CW, g.CH, g.wind, flow) };
};
// A world's local wetness per coarse cell (rainfall's local mode along rainFlow, on a scale of its own): what moisture and the
// drainage read; g as rawRain's; `along` as there.
function rawWet(g: Relief, along = rainFlowOf(g)) {
  const metres = g.metres || SCALE.metres;
  return rainfall(g.elev, g.CW, g.CH, g.wind, metres, along.flow, true, along.walk);
}

// The wind that brings the rain, per coarse cell (as rainfall reads it): the airflow over z for dir in rainy weather, a layer
// `rainLayer` metres deep at stability `rainStability` (see RAIN), sampled from the flow's cells.
function rainFlow(z: Float32Array, CW: number, CH: number, dir: number[], metres: number = SCALE.metres) {
  const a = airflow(z, CW, CH, dir, RAIN.rainLayer, metres, RAIN.rainStability),
    fg = { STEP: a.F, CW: a.AW, CH: a.AH },
    U = new Float32Array(CW * CH),
    V = new Float32Array(CW * CH);
  for (let y = 0; y < CH; y++)
    for (let x = 0; x < CW; x++) {
      U[y * CW + x] = csample(fg, a.u, x, y);
      V[y * CW + x] = csample(fg, a.v, x, y);
    }
  return { U, V };
}

// A world's raw rain per coarse cell, as generation made it (rainfall along rainFlow); g: its coarse relief, wind and metres;
// `along`: its rainFlowOf, where the caller has it already.
function rawRain(g: Relief, along = rainFlowOf(g)) {
  const metres = g.metres || SCALE.metres;
  return rainfall(g.elev, g.CW, g.CH, g.wind, metres, along.flow, false, along.walk);
}

// Rain and wetness of a world's coarse grid: rainMm, in mm a year (rawRain); wetness, the local wetness (rawWet), 0..1 between its
// 2nd and 98th percentile on land (it may pass 1); and valleyWet, what a valley floor adds to its moisture (0..valley * valleyMost), by the
// catchment of the world's one drainage (drain, on the raw wetness; made, pools' sea and drainage of z when found already), and what
// water standing in a hollow too small or shallow for a lake adds (poolWet); also that drainage, and mean, the raw wetness of the mean
// land cell. A generator: it yields the share of its work done.
function* climate(
  z: Float32Array,
  CW: number,
  CH: number,
  dir: number[],
  metres: number = SCALE.metres,
  made?: { sea: Uint8Array; drainage: Drainage },
) {
  const N = CW * CH,
    relief = { elev: z, CW, CH, wind: dir, metres },
    along = rainFlowOf(relief); // one wind and walk for both
  yield 0.35;
  const rainMm = rawRain(relief, along);
  yield 0.6;
  const raw = rawWet(relief, along),
    on = [];
  yield 0.9;
  for (let k = 0; k < N; k++) if (z[k] > 0) on.push(raw[k]);
  const s = Float32Array.from(on).sort(),
    lo = s[(s.length * 0.02) | 0] || 0,
    hi = s[(s.length * 0.98) | 0] || 1,
    span = Math.max(1e-9, hi - lo);
  const dr = drain(z, CW, CH, raw, made),
    acc = dr.acc,
    wetness = new Float32Array(N),
    wet = new Float32Array(N);
  for (let k = 0; k < N; k++) {
    wetness[k] = Math.max(0, (raw[k] - lo) / span);
    if (acc[k] > 0)
      wet[k] = WETNESS.valley * Math.min(WETNESS.valleyMost, Math.max(0, Math.log(acc[k] / (hi * WETNESS.valleyFrom))));
  }
  const valleyWet = blur(wet, CW, CH, 4);
  for (let k = 0; k < N; k++)
    if (!dr.sea[k]) valleyWet[k] += LAKE.poolWet * Math.min(1, ((dr.fill[k] - z[k]) * metres) / LAKE.poolFull); // standing water, unblurred
  return { wetness, rainMm, valleyWet, drain: dr, mean: landMean(raw, z) };
}

// Moisture of the land tiles from their wetness: the values of `was` (the generator's noise moisture) handed out again in the order of
// `wetness`, ties by tile, so the world is as moist as it was, tile for tile in number, and only where it is moist follows the weather:
// each biome keeps its share of the land. Writes hm for the tiles listed.
function moisture(tiles: number[], wetness: Float32Array, was: Float32Array, hm: Float32Array) {
  const byWet = tiles.slice().sort((a: number, b: number) => wetness[a] - wetness[b] || a - b),
    vals = Float32Array.from(tiles, (i) => was[i]).sort();
  byWet.forEach((i: number, r: number) => {
    hm[i] = vals[r];
  });
}

// What gen.js hands to tiles: the relief and its coarse grid, the sampler of a coarse array, the tiles' map positions and moisture,
// their count, and the land tiles.
type ClimateTiles = {
  elev: Float32Array;
  CW: number;
  CH: number;
  csample: (arr: Float32Array, x: number, y: number) => number;
  hx: Float32Array;
  hy: Float32Array;
  hm: Float32Array;
  N: number;
  land: number[];
  HW: number;
  metres?: number; // what w.he 1 stands for (SCALE.metres, the noise model's, when not given)
  windFrom?: number; // the bearing the wind blows from, in place of the seed's (see wind)
  stability?: number; // how much more the air goes round than climbs (AIRFLOW.stability when not given; see airflow)
  pool?: { sea: Uint8Array; drainage: Drainage }; // the relief's pools (see pools), whose drainage drain reuses
};

// Shelter: how much the relief breaks the seed's wind at a tile, 0 (the full wind) to 1 (close behind a rise). Measured as on a
// windbreak (USDA/NRCS: wind clearly slowed to about 10 times the barrier's height downwind, about half at 5 times, measurably to 30):
// from each land tile the ground is read against the wind, at every coarse step out to `shelterReach` hexes (30 times the highest land),
// along the wind's line and `shelterFan` radians to either side of it. Along each line the rise that lies fewest of its own heights away
// (height over the tile, sea at 0, over the distance) gives the line's shelter: 1 at `shelterNear` heights, falling with the log of the
// distance to 0 at `shelterFar`; the tile's is the mean of the three lines. Heights read w.he 1 as `metres` (gen/water WATERTABLE), a
// hex as `hexMetres` across (design, Units and scales). A windward slope, a crest or a shore open to the sea upwind has none. Static:
// the relief only; the generated woods are added after the cover is laid (woodShelter).
// Woods (Kim, 20 Dec 2026: the generated woods shelter now, their clearing in play comes later): a wood is a windbreak `treeMetres` high
// (spruce, pine and birch in Uppland stand some 15 to 25 m). Under its own trees the wind near the ground is a fraction of the open wind
// (some 20 to 40% in a closed stand), so a wooded tile keeps `woodIn` of shelter. Downwind, the same windbreak rule as for a rise reads
// the nearest wooded tile on the wind's line, from its near edge (half a hex short of its centre): 0.66 a hex off, 0.26 two hexes off,
// 0.07 at three, none beyond. What the woods leave of the wind is multiplied into what the relief leaves (woodShelter).
const SHELTER = {
  shelterReach: 24,
  shelterFan: 0.26,
  shelterNear: 2,
  shelterFar: 30,
  treeMetres: 15,
  woodIn: 0.7,
};

// Shelter of each land tile from the wind dir (see SHELTER), 0..1; 0 on water. t: the relief's sampler, the tiles' positions, the land
// tiles, the hex width, and the coarse step.
function shelter(t: ClimateTiles & { STEP: number }, dir: number[]) {
  const out = new Float32Array(t.N),
    steps = Math.max(1, Math.ceil((SHELTER.shelterReach * t.HW) / t.STEP)),
    lines = [-SHELTER.shelterFan, 0, SHELTER.shelterFan].map((a) => {
      const c = Math.cos(a),
        s = Math.sin(a);
      return [-(dir[0] * c - dir[1] * s), -(dir[0] * s + dir[1] * c)];
    });
  for (const i of t.land) {
    const x = t.hx[i],
      y = t.hy[i],
      z0 = Math.max(0, t.csample(t.elev, x, y));
    let sum = 0;
    for (const [ux, uy] of lines) {
      let best = 0; // the steepest rise, in metres a metre
      for (let k = 1; k <= steps; k++) {
        const d = k * t.STEP,
          rise =
            ((Math.max(0, t.csample(t.elev, x + ux * d, y + uy * d)) - z0) * (t.metres || SCALE.metres)) /
            ((d / t.HW) * SCALE.hexMetres);
        if (rise > best) best = rise;
      }
      if (best > 0)
        sum += Math.min(
          1,
          Math.max(0, Math.log(SHELTER.shelterFar * best) / Math.log(SHELTER.shelterFar / SHELTER.shelterNear)),
        );
    }
    out[i] = sum / lines.length;
  }
  return out;
}

// Airflow (Kim, 16 Dec 2026): the prevailing wind over the relief, as a layer of air `layer` metres deep that enters from the wind's side and
// leaves freely at every edge of the map. Ground takes room from it: where the free depth (layer less the ground) thins, the same air
// moves faster; land as high as the layer stops it, and the air goes round. The flow is the least change to the even wind that keeps
// the layer's air (a mass-consistent model, as WindNinja's mass solver, made 2D by depth), solved on cells of `flowCell` coarse cells
// (about a hex). How deep the layer is stands for how readily air climbs: in real air it passes over land lower than its speed over the
// air's stability (U/N): some 500 to 1000 m on a windy day, about 100 m in calm, cold air. Speed is at most `flowMost` times the wind.
// Pressure follows the speed (Bernoulli): up to half rho U^2 (`rho`, `windSpeed` m/s, a Swedish coast's mean) higher where the air
// is slowed in front of a hill, lower where it speeds over a crest or through a gap; in hPa, against the open wind.
// Stability (Kim, 17 Dec 2026): how much more the air would go round than climb, as stable (cold, calm) air does. A face passes the
// air by its free depth to the power `stability` (2, Kim): 1 is the layer alone (neutral air); above 1 thin air over land costs more, so the
// wind bends round hills and down sounds. The speed is the flux over the cell's own depth to that power, so level ground of any
// height keeps the open wind and only a change of depth turns or quickens it; but no faster than the flux over the depth itself, so a
// ridge the air must still cross is no quicker than in neutral air.
// The wind shadow (w.shelter) is then what the land takes from the open wind at a tile: the flow's speed, at most the open wind's, times
// what the lee of a rise leaves (the windbreak rule above), from 1; a potential flow alone has no eddy behind a hill. Ground as high as the layer
// stands above the air that goes round and takes the open wind on top (Kim, 20 Dec 2026: summits are exposed): there only the lee counts. Wind quicker than
// the open wind (a crest, a gap) is no shelter, and does not undo a lee.
const AIRFLOW = {
  windFrom: [200, 280],
  layer: 150,
  stability: 2,
  flowCell: 3,
  flowMost: 3,
  windSpeed: 6,
  rho: 1.25,
};

// The wind of a world: a unit vector, the way the air moves (y grows southwards), fixed for the seed (Kim, 11 Nov). rand: a seeded source.
// The seed's wind blows from a bearing between `windFrom` degrees (0 north, 90 east), as Sweden's prevailing winds come from the
// south-west and west (Kim, 20 Dec 2026). from: the bearing it blows from (the archipelago editor's Wind direction), in place of the
// seed's; the draw is made either way, so what is drawn after it stays the seed's.
function wind(rand: () => number, from?: number) {
  const [lo, hi] = AIRFLOW.windFrom,
    seeds = lo + rand() * (hi - lo),
    b = ((typeof from === 'number' ? from : seeds) * Math.PI) / 180;
  return [-Math.sin(b), Math.cos(b)];
}

// The flow's cells (see airflow): F coarse cells to a side, AW by AH of them, and their depth D: the layer's free depth over the mean
// ground of the coarse cells about each, as a share of the layer, 0 where the ground stands as high.
type FlowGrid = { F: number; AW: number; AH: number; D: Float64Array };
function flowCells(z: Float32Array, CW: number, CH: number, layer: number, metres: number): FlowGrid {
  const F = AIRFLOW.flowCell,
    AW = Math.ceil(CW / F),
    AH = Math.ceil(CH / F),
    D = new Float64Array(AW * AH);
  for (let ay = 0; ay < AH; ay++)
    for (let ax = 0; ax < AW; ax++) {
      let s = 0,
        n = 0;
      for (let y = ay * F - 1; y <= ay * F + 1; y++)
        for (let x = ax * F - 1; x <= ax * F + 1; x++)
          if (x >= 0 && y >= 0 && x < CW && y < CH) ((s += Math.max(0, z[y * CW + x])), n++);
      D[ay * AW + ax] = Math.max(0, layer - (s / n) * metres) / layer;
    }
  return { F, AW, AH, D };
}

// The depth on each cell's four faces, east, west, south, north: the harmonic mean of the two cells', each to the power K (the
// stability), 0 when either is stopped; at the map's edge, the cell's own (the air passes out, or in, freely).
function flowFaces({ AW, AH, D }: FlowGrid, K = 1) {
  const M = AW * AH,
    face = (a: number, b: number) => (a > 0 && b > 0 ? (2 * a ** K * b ** K) / (a ** K + b ** K) : 0),
    e = new Float64Array(M),
    w = new Float64Array(M),
    s = new Float64Array(M),
    n = new Float64Array(M);
  for (let ay = 0; ay < AH; ay++)
    for (let ax = 0; ax < AW; ax++) {
      const k = ay * AW + ax,
        d = D[k];
      e[k] = ax < AW - 1 ? face(d, D[k + 1]) : d ** K;
      w[k] = ax > 0 ? face(d, D[k - 1]) : d ** K;
      s[k] = ay < AH - 1 ? face(d, D[k + AW]) : d ** K;
      n[k] = ay > 0 ? face(d, D[k - AW]) : d ** K;
    }
  return { e, w, s, n };
}
type Faces = ReturnType<typeof flowFaces>;

// The potential phi of the change to the even wind dir, 0 beyond the edges (open), such that each cell's outflow nets to nothing: settled
// over the cells and their blocks of 2 by 2, 4 by 4 and so on (gen/steady) until no cell moves by 1e-5.
function flowPotential({ AW, AH }: FlowGrid, f: Faces, [wx, wy]: number[]) {
  const M = AW * AH,
    sum = new Float64Array(M),
    put = new Float64Array(M),
    start = new Int32Array(M + 1),
    to = new Int32Array(4 * M),
    by = new Float64Array(4 * M);
  let n = 0;
  const link = (j: number, ease: number) => {
    if (!ease) return;
    to[n] = j;
    by[n++] = ease;
  };
  for (let k = 0; k < M; k++) {
    const ax = k % AW,
      ay = (k / AW) | 0;
    sum[k] = f.e[k] + f.w[k] + f.s[k] + f.n[k];
    put[k] = (f.e[k] - f.w[k]) * wx + (f.s[k] - f.n[k]) * wy;
    if (ax < AW - 1) link(k + 1, f.e[k]);
    if (ax > 0) link(k - 1, f.w[k]);
    if (ay < AH - 1) link(k + AW, f.s[k]);
    if (ay > 0) link(k - AW, f.n[k]);
    start[k + 1] = n;
  }
  const { x: phi } = settled(
    { sum, start, to, by },
    put,
    (k) => [k % AW, (k / AW) | 0],
    (x, y) => [x >> 1, y >> 1],
    1e-5,
  );
  return (ax: number, ay: number) => (ax < 0 || ay < 0 || ax >= AW || ay >= AH ? 0 : phi[ay * AW + ax]);
}

// The prevailing wind over the relief z (coarse grid, CW by CH cells) for the wind dir and an air layer `layer` metres deep (see
// AIRFLOW): on the flow's cells (F, AW, AH; see flowCells), per cell the wind u, v as a share of the open wind (0 where land stops the
// air; the flux through its faces over its depth to the power `stability`) and the pressure p in hPa against the open wind.
function airflow(
  z: Float32Array,
  CW: number,
  CH: number,
  dir: number[],
  layer: number,
  metres = SCALE.metres,
  stability = AIRFLOW.stability,
) {
  const g = flowCells(z, CW, CH, layer, metres),
    { F, AW, AH, D } = g,
    f = flowFaces(g, stability),
    at = flowPotential(g, f, dir),
    [wx, wy] = dir,
    M = AW * AH,
    u = new Float32Array(M),
    v = new Float32Array(M),
    p = new Float32Array(M),
    q = (0.5 * AIRFLOW.rho * AIRFLOW.windSpeed * AIRFLOW.windSpeed) / 100;
  for (let ay = 0; ay < AH; ay++)
    for (let ax = 0; ax < AW; ax++) {
      const k = ay * AW + ax,
        d = D[k];
      let a = 0,
        b = 0;
      if (d > 0) {
        const o = at(ax, ay),
          dk = d ** stability;
        a = (f.e[k] * (wx + at(ax + 1, ay) - o) + f.w[k] * (wx + o - at(ax - 1, ay))) / (2 * dk);
        b = (f.s[k] * (wy + at(ax, ay + 1) - o) + f.n[k] * (wy + o - at(ax, ay - 1))) / (2 * dk);
        // no faster than the air that passes would move in the cell's own depth (the flux over d), unless that is under the open wind
        const sp = Math.hypot(a, b),
          most = Math.min(AIRFLOW.flowMost, Math.max(1, (sp * dk) / d));
        if (sp > most) ((a *= most / sp), (b *= most / sp));
      }
      u[k] = a;
      v[k] = b;
      p[k] = q * (1 - (a * a + b * b));
    }
  return { F, AW, AH, u, v, p };
}

// The prevailing wind at each tile (see airflow): flow, two per tile, the wind's x and y as a share of the open wind; pressure, hPa
// against the open wind; and shelter (see shelter), what the flow's speed and the lee of the rises take from the open wind, 0..1, 0 on water.
function winds(t: ClimateTiles & { STEP: number }, dir: number[], layer: number) {
  const a = airflow(t.elev, t.CW, t.CH, dir, layer, t.metres, t.stability || AIRFLOW.stability),
    g = { STEP: t.STEP * a.F, CW: a.AW, CH: a.AH },
    lee = shelter(t, dir),
    flow = new Float32Array(2 * t.N),
    pressure = new Float32Array(t.N),
    out = new Float32Array(t.N);
  for (let i = 0; i < t.N; i++) {
    const fx = csample(g, a.u, t.hx[i], t.hy[i]),
      fy = csample(g, a.v, t.hx[i], t.hy[i]);
    flow[2 * i] = fx;
    flow[2 * i + 1] = fy;
    pressure[i] = csample(g, a.p, t.hx[i], t.hy[i]);
  }
  // ground as high as the layer stands above the air that goes round: it takes the open wind on top (a summit is the windiest ground),
  // less only what a higher rise upwind takes from it (the lee)
  const metres = t.metres || SCALE.metres;
  for (const i of t.land) {
    const sp = Math.hypot(flow[2 * i], flow[2 * i + 1]),
      top = t.csample(t.elev, t.hx[i], t.hy[i]) * metres >= layer;
    out[i] = Math.max(0, 1 - Math.min(1, top ? Math.max(1, sp) : sp) * (1 - lee[i]));
  }
  return { flow, pressure, shelter: out };
}

// Shelter with the generated woods (see SHELTER: Woods): `shelter` (the relief's, winds) for each land tile, with what the trees take from
// the wind on top. t: the tiles' positions and neighbours (nb, 6 a tile, -1 off the map), the hex width; `wooded` whether a tile is wood;
// `dir` the wind's [x, y]. The wind's line is walked tile by tile: each step to the neighbour nearest the next point a hex upwind.
function woodShelter(
  t: { N: number; nb: Int32Array; hx: Float32Array; hy: Float32Array; HW: number; land: number[] },
  shelter: Float32Array,
  wooded: (i: number) => boolean,
  dir: number[],
) {
  const out = new Float32Array(shelter),
    reach = Math.ceil((SHELTER.shelterFar * SHELTER.treeMetres) / SCALE.hexMetres + 0.5),
    leeAt = (d: number) => {
      const heights = ((d - 0.5) * SCALE.hexMetres) / SHELTER.treeMetres;
      return Math.min(
        1,
        Math.max(0, Math.log(SHELTER.shelterFar / heights) / Math.log(SHELTER.shelterFar / SHELTER.shelterNear)),
      );
    };
  for (const i of t.land) {
    let lee = wooded(i) ? SHELTER.woodIn : 0;
    for (let k = 1, at = i; k <= reach && at >= 0; k++) {
      const px = t.hx[i] - dir[0] * k * t.HW,
        py = t.hy[i] - dir[1] * k * t.HW;
      let next = -1,
        nd = Infinity;
      for (let d = 0; d < 6; d++) {
        const j = t.nb[at * 6 + d];
        if (j < 0) continue;
        const dd = (t.hx[j] - px) ** 2 + (t.hy[j] - py) ** 2;
        if (dd < nd) ((nd = dd), (next = j));
      }
      at = next;
      if (at >= 0 && wooded(at)) {
        lee = Math.max(lee, leeAt(k));
        break;
      }
    }
    out[i] = 1 - (1 - shelter[i]) * (1 - lee);
  }
  return out;
}

// The climate of a world's tiles, for gen.js: t is {elev, CW, CH, csample, hx, hy, hm, N, land (its land tiles)} and rand a seeded source.
// Rewrites hm on the land and returns {wind, rain, airLayer, flow, pressure, shelter}: the wind, each land tile's rain in mm a year, and
// the prevailing wind over the relief for an air layer t.layer metres deep (AIRFLOW.layer when not given; see winds).
// drain is the world's one drainage on the coarse grid (see drain) with mean, the raw wetness of the mean land cell, for gen/rivers.
// A generator, as climate.
function* tiles(t: ClimateTiles & { STEP: number; layer?: number }, rand: () => number) {
  const dir = wind(rand, t.windFrom),
    cl = yield* climate(t.elev, t.CW, t.CH, dir, t.metres || SCALE.metres, t.pool),
    rain = new Float32Array(t.N),
    wetness = new Float32Array(t.N);
  for (const i of t.land) {
    const wet = t.csample(cl.wetness, t.hx[i], t.hy[i]);
    rain[i] = t.csample(cl.rainMm, t.hx[i], t.hy[i]);
    wetness[i] = wet + t.csample(cl.valleyWet, t.hx[i], t.hy[i]) + WETNESS.noise * t.hm[i];
  }
  moisture(t.land, wetness, t.hm, t.hm);
  const layer = t.layer || AIRFLOW.layer;
  return {
    wind: dir,
    rain,
    airLayer: layer,
    airStability: t.stability || AIRFLOW.stability,
    ...winds(t, dir, layer),
    drain: { ...cl.drain, mean: cl.mean },
  };
}

export {
  SCALE,
  LAKE,
  SHELTER,
  AIRFLOW,
  WIND,
  wind,
  drainage,
  steepest,
  catchment,
  edgeSea,
  drain,
  landMean,
  erode,
  windErode,
  riverErode,
  pools,
  shape,
  rainfall,
  rainFlow,
  rawRain,
  rawWet,
  climate,
  moisture,
  shelter,
  airflow,
  winds,
  woodShelter,
  tiles,
};

// @sys world/grid [kernel]: the hex grid's geometry: the pointy-top odd-r neighbour directions, axial coordinates and distance, the tile under a map
// point, and the sample of a coarse-cell array at one
import type { World, Job, Agent } from '../types.ts';
import { placeIn, dwellingIn, type Place } from './yards.ts';

const SQ3 = Math.sqrt(3);

// neighbour directions for pointy-top odd-r: E, NE, NW, W, SW, SE
const NX = [1, 0.5, -0.5, -1, -0.5, 0.5],
  NY = [0, -0.866, -0.866, 0, 0.866, 0.866];
const DIR_EVEN = [
  [1, 0],
  [0, -1],
  [-1, -1],
  [-1, 0],
  [-1, 1],
  [0, 1],
];
const DIR_ODD = [
  [1, 0],
  [1, -1],
  [0, -1],
  [-1, 0],
  [0, 1],
  [1, 1],
];

// Pointy-top odd-r offset <-> axial helpers
const toAxial = (col: number, row: number) => [col - ((row - (row & 1)) >> 1), row];
const hexDist = (q1: number, r1: number, q2: number, r2: number) => {
  const dq = q1 - q2,
    dr = r1 - r2;
  return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2;
};

// ---- a tile's place on the map ----
// The one owner of how a tile's number and its column and row belong together: everything after the generator asks here, so that the
// tiles may one day be kept in another order, or only some of them (Kim, 24 Dec 2026: a map that does not keep its open sea).
type Columns = Pick<World, 'COLS'>;
const colOf = (w: Columns, i: number) => i % w.COLS;
const rowOf = (w: Columns, i: number) => (i / w.COLS) | 0;
// The tile at a column and row of the map.
const tileOn = (w: Columns, col: number, row: number) => row * w.COLS + col;
// The tile's axial column; its axial row is its row.
function axialOf(w: Columns, i: number) {
  const row = rowOf(w, i);
  return colOf(w, i) - ((row - (row & 1)) >> 1);
}
// Hex steps from tile a to tile b as the crow flies. Allocates nothing.
function hexSteps(w: Columns, a: number, b: number) {
  const dq = axialOf(w, a) - axialOf(w, b),
    dr = rowOf(w, a) - rowOf(w, b);
  return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2;
}

// ---- where a worker stands at a job ----
// THE RULE (Kim, 30 November): a spot only shifts a pawn within one tile, the tile of the work it does there; going to another tile is a
// walk. The tile a pawn stands on is read from its x, y (sim/pose tileAt, tileHere) and rules read that tile (where its next walk starts,
// what is in reach, a cart standing there, prospecting), so a spot that crossed a tile edge would change the game, not only the picture.
// tests/spots.js holds every spot of WORK_SPOTS and every kind's spot to it at the widest pawn offsets; tests/lib/invariants.js checks it
// of every pawn at work in a running game.
// A pawn's own offset (a.ox, a.oy, drawn at birth, sim/births and sim/scenarios): uniform within +-PAWN_OFFSET.x, +-PAWN_OFFSET.y.
const PAWN_OFFSET = Object.freeze({ x: 6, y: 4 });
// A spot by name: [dx, dy, spreadX, spreadY], dx, dy from its tile's centre (the hex's screen place, w.hx/w.hy) and spreadX, spreadY the
// share of the pawn's own offset it stands off by, so a crowd at one site does not stack: small by a building, wide over a field.
const WORK_SPOTS = Object.freeze({
  // on the site's tile at large
  site: [0, 0, 0.4, 0.3],
  pit: [0, 0, 0.4, 0.4], // a pit dug, a salt spring
  field: [0, 0, 0.6, 0.6], // sheaves or hay carried off a field or a meadow
  roaming: [0, 0, 0.5, 0.4], // herding on the pasture, hunting
  clearing: [0, 0, 0.8, 0.6], // a village's work day on the commons
  front: [0, 4, 0.4, 0.3], // before a village's work
  felling: [-8, 6, 0.4, 0],
  // at a farmstead's house
  house: [0, 0, 0.3, 0.3],
  door: [-4, 2.5, 0.3, 0.15], // indoor work, by the door of its house (as sim/agents' doorSpot)
  byreDoor: [2, 2.5, 0.3, 0.2],
  foundation: [0, 2.5, 0.4, 0],
  tarring: [3, 2.5, 0.2, 0.2],
  chopping: [0, -1, 0.3, 0],
  well: [0, -1, 0.3, 0.2], // digging the farm's own
  // a building being raised
  farmhouse: [0, 2.5, 0.4, 0.3],
  greathouse: [0, 2.5, 0.4, 0.3], // in its court, where it has one (world/yards)
  storehouse: [0, 2, 0.3, 0.2],
  byre: [1, 2.5, 0.4, 0.3],
  barn: [0, 2.5, 0.4, 0.3],
  // crafts round the house, each at its own place so two at once do not stand together
  spinning: [-3, 3, 0.3, 0.3],
  loom: [3, 3, 0.3, 0.3],
  ard: [2, 4, 0.3, 0.3],
  cobbling: [4, 2, 0.3, 0.3],
  harness: [-4, 2, 0.3, 0.3],
  quern: [-2, 4, 0.2, 0.2],
  quernHewing: [5, 2.5, 0.2, 0.2],
  whetstones: [1, 2.5, 0.2, 0.2],
  grindstone: [2, 2.5, 0.2, 0.2],
  smelter: [0, -3, 0.3, 0.3],
  kiln: [0, -3, 0.3, 0.3],
  tarKiln: [4, 2, 0.4, 0.3],
  memorial: [0, 1, 0.2, 0.2],
  // at a mill
  mill: [0, 4, 0.3, 0.3],
  millstones: [6, 4, 0.4, 0.3],
} as const);
// The spots by something standing in a farm's yard are measured from its foot (world/yards), which moves with the side of the yard's gate.
const BY: Partial<Record<keyof typeof WORK_SPOTS, Place>> = {
  door: 'house',
  foundation: 'house',
  tarring: 'house',
  farmhouse: 'house',
  greathouse: 'house',
  quernHewing: 'house',
  whetstones: 'house',
  grindstone: 'house',
  memorial: 'stones',
  byreDoor: 'byre',
  byre: 'byre',
  barn: 'barn',
  storehouse: 'storehouse',
  chopping: 'wood',
  smelter: 'forge',
  kiln: 'forge',
  well: 'curb',
};
type Spot = keyof typeof WORK_SPOTS;
type Yarded = Pick<World, 'hx' | 'hy'> & Partial<Pick<World, 'yard' | 'court' | 'nb'>>;
// Where pawn a stands at spot `name` on tile t: [x, y], on tile t (the rule above), or by the great house in the court beside it, which
// counts as the farm's tile (world/yards homeTile).
function spotOn(name: Spot, w: Yarded, a: Agent, t: number) {
  const [sx, sy, spreadX, spreadY] = WORK_SPOTS[name],
    by = BY[name],
    [px, py] = by === 'house' ? dwellingIn(w, t, name === 'greathouse') : by ? placeIn(w, t, by) : [0, 0],
    dx = sx + px,
    dy = sy + py;
  return [w.hx[t] + dx + a.ox * spreadX, w.hy[t] + dy + a.oy * spreadY];
}
// The spot function of a kind (st, a, j) => [x, y]: where pawn a stands at job j, on the job's tile j.site; the name is read once, when
// the kind is made.
function onTile(name: Spot) {
  if (!Object.hasOwn(WORK_SPOTS, name)) throw new Error(`no work spot ${name}`);
  return (st: { w: Yarded }, a: Agent, j: Job) => spotOn(name, st.w, a, j.site);
}
// Whether any of tile t's six neighbours on the map (w.nb, -1 off its edge) passes test(j).
function anyNeighbour(w: Pick<World, 'nb'>, t: number, test: (j: number) => boolean) {
  for (let k = 0; k < 6; k++) {
    const j = w.nb[t * 6 + k];
    if (j >= 0 && test(j)) return true;
  }
  return false;
}
// The tile under map point (px, py), or -1 off the map: the one rounding rule (cube coordinates, the nearest hex) that the page's picking,
// the bake and the simulation (sim/pose tileAt) all read (VB-1505).
function hexAt(w: Pick<World, 'R' | 'COLS' | 'ROWS' | 'AP'>, px: number, py: number) {
  const R = w.R,
    x = px - w.AP,
    y = py - R;
  const qf = ((SQ3 / 3) * x - y / 3) / R,
    rf = ((2 / 3) * y) / R,
    sf = -qf - rf;
  let q = Math.round(qf),
    r = Math.round(rf),
    s = Math.round(sf);
  const dq = Math.abs(q - qf),
    dr = Math.abs(r - rf),
    ds = Math.abs(s - sf);
  if (dq > dr && dq > ds) q = -r - s;
  else if (dr > ds) r = -q - s;
  const col = q + ((r - (r & 1)) >> 1);
  return r >= 0 && r < w.ROWS && col >= 0 && col < w.COLS ? tileOn(w, col, r) : -1;
}
// hexAt with the point's offset from its tile's centre written to out[0], out[1].
function hexLocator(w: World) {
  const { R, HW, AP } = w;
  return function (px: number, py: number, out: number[]) {
    const i = hexAt(w, px, py);
    if (i < 0) return -1;
    const row = rowOf(w, i),
      col = colOf(w, i);
    out[0] = px - (HW * (col + 0.5 * (row & 1)) + AP);
    out[1] = py - (1.5 * R * row + R);
    return i;
  };
}

// The tiles of a grid: each one's centre in map units and its six neighbours in direction order, -1 off the map (w.hx, w.hy, w.nb).
function tileGrid({ R, COLS, ROWS, HW, AP }: Pick<World, 'R' | 'COLS' | 'ROWS' | 'HW' | 'AP'>) {
  const N = COLS * ROWS,
    hx = new Float32Array(N),
    hy = new Float32Array(N),
    nb = new Int32Array(N * 6);
  for (let i = 0; i < N; i++) {
    const row = (i / COLS) | 0,
      col = i - row * COLS,
      dirs = row & 1 ? DIR_ODD : DIR_EVEN;
    hx[i] = HW * (col + 0.5 * (row & 1)) + AP;
    hy[i] = 1.5 * R * row + R;
    for (let d = 0; d < 6; d++) {
      const c2 = col + dirs[d][0],
        r2 = row + dirs[d][1];
      nb[i * 6 + d] = c2 >= 0 && c2 < COLS && r2 >= 0 && r2 < ROWS ? r2 * COLS + c2 : -1;
    }
  }
  return { hx, hy, nb };
}

// Bilinear sample of a coarse-cell array arr (w.CW by w.CH cells, w.STEP map units apart) at map position x, y.
function csample(w: Pick<World, 'STEP' | 'CW' | 'CH'>, arr: Float32Array, x: number, y: number) {
  const { STEP, CW, CH } = w;
  let gx = x / STEP,
    gy = y / STEP;
  if (gx < 0) gx = 0;
  if (gy < 0) gy = 0;
  if (gx > CW - 1.001) gx = CW - 1.001;
  if (gy > CH - 1.001) gy = CH - 1.001;
  const ix = gx | 0,
    iy = gy | 0,
    tx = gx - ix,
    ty = gy - iy,
    k = iy * CW + ix;
  const a = arr[k],
    b = arr[k + 1],
    c = arr[k + CW],
    d = arr[k + CW + 1];
  return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
}

// ---- the ground's tint ----
// The ground's tint (w.macro) is kept on every TINT-th point of the coarse grid each way: it varies so slowly that the colours read back
// between the points are within about 1% of every point's (Kim, 24 Dec 2026).
const TINT = 2;
const tintSize = (cells: number) => Math.ceil((cells - 1) / TINT) + 1;
// The tint of every point, `fine` (CW by CH), kept on the coarser ones; the last row and column stand in past the grid's edge.
function keepTint(fine: Float32Array, CW: number, CH: number) {
  const W = tintSize(CW),
    H = tintSize(CH),
    out = new Float32Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) out[y * W + x] = fine[Math.min(CH - 1, y * TINT) * CW + Math.min(CW - 1, x * TINT)];
  return out;
}
// The ground's tint at map position x, y.
const tintAt = (w: Pick<World, 'STEP' | 'CW' | 'CH' | 'macro'>, x: number, y: number) =>
  csample({ STEP: w.STEP * TINT, CW: tintSize(w.CW), CH: tintSize(w.CH) }, w.macro, x, y);

export type { Spot };

// The map's outline (Kim, 19 Dec 2026: a world may be a hexagon or a rectangle, of the same land). A hexagon stands flat-topped in the
// middle of the W by H map, as tall as the map; the rectangle is the map itself. The tiles stay in their rectangle either way: those
// outside the hexagon are open sea.
type Outline = Pick<World, 'W' | 'H'> & { shape?: 'rect' | 'hex' };
// The hexagon's inner radius: from its middle to the middle of a side, in map units.
const hexInner = (w: Outline) => (Math.min(w.W / 2, w.H / SQ3) * SQ3) / 2;
// How far map point x, y lies inside the outline, in map units; negative outside it.
function inside(w: Outline, x: number, y: number) {
  if (w.shape !== 'hex') return Math.min(x, y, w.W - x, w.H - y);
  const dx = Math.abs(x - w.W / 2),
    dy = Math.abs(y - w.H / 2);
  return hexInner(w) - Math.max(dy, (dx * SQ3) / 2 + dy / 2);
}
// Map point x, y if it is inside the outline, else the outline's point on the way from it to the map's middle.
function within(w: Outline, x: number, y: number): [number, number] {
  if (w.shape !== 'hex') return [Math.min(Math.max(x, 0), w.W), Math.min(Math.max(y, 0), w.H)];
  const dx = x - w.W / 2,
    dy = y - w.H / 2,
    reach = Math.max(Math.abs(dy), (Math.abs(dx) * SQ3) / 2 + Math.abs(dy) / 2),
    f = reach > hexInner(w) ? hexInner(w) / reach : 1;
  return [w.W / 2 + dx * f, w.H / 2 + dy * f];
}
// The grid a hexagon world is generated on for a rectangle of cols by rows: as tall as it is wide, with the rectangle's area inside the
// hexagon, so that the same share of land is the same land mass. Tile spacing R as the generator's.
function hexGrid(cols: number, rows: number, R = 28) {
  const HW = SQ3 * R,
    area = HW * (cols + 0.5) * (1.5 * R * (rows - 1) + 2 * R),
    H = Math.sqrt((2 * area) / SQ3),
    W = (2 * H) / SQ3;
  return { cols: Math.ceil(W / HW - 0.5), rows: Math.ceil((H - 2 * R) / (1.5 * R)) + 1 };
}

// The tiles of the map a world was asked for as: a planned map (gen/isles) holds the land of a smaller one in more sea, so what goes by the
// size of the map (how many people, how much land a village needs) reads this, not N.
const sizeAsked = (w: { N: number; asked?: number }) => w.asked ?? w.N;

export {
  sizeAsked,
  hexInner,
  inside,
  within,
  hexGrid,
  NX,
  NY,
  DIR_EVEN,
  DIR_ODD,
  toAxial,
  hexDist,
  colOf,
  rowOf,
  tileOn,
  axialOf,
  hexSteps,
  anyNeighbour,
  PAWN_OFFSET,
  WORK_SPOTS,
  spotOn,
  onTile,
  hexLocator,
  hexAt,
  tileGrid,
  csample,
  tintSize,
  keepTint,
  tintAt,
};

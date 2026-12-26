// @sys gen/isles [kernel]: the plan of an archipelago whose islands are made one at a time (Kim, 24 Dec 2026): how many, how large, of
// what character and where, from the seed alone, before any relief; and the coastline the plan and the generator share
import { mulberry32, makeSimplex, fbm, smooth } from './noise.ts';
import { DIR_EVEN, DIR_ODD, toAxial } from '../world/grid.ts';
import { groupOf, middleOf, SEATS } from '../world/groups.ts';
import { sharesOf } from './relief.ts';
import { DOWNS } from './downs.ts';

const SQ3 = Math.sqrt(3);
// @tunable ISLES: the islands of such a map. `large`, `medium`, `small`: how many of each (Kim, 24 Dec 2026: 1, 2 and 6). `main`: the
// large islands' share of the land; what is left is dealt to the others, a medium one `weight` times a small one, each up to `vary`
// times more or less. An island is placed on the nested grid (world/groups; Kim, 24 Dec 2026): its middle on the middle of a large hex of
// 7 ** `level` tiles, and no large hex holds the land of two. `gap` is the open water between groups of islands (GROUPS).
// `spare`: tiles round its planned land that count as its land there, since erosion moves a coast a little. `margin`: tiles of sea
// round its planned land in the window it is made in. `from`: the fewest tiles an island is planned with.
// `islet`: a piece of land loose from its island is left as a skerry up to so many tiles; a larger one is sunk, so that the map has the
// number of islands asked for; `neck`: how far, in the coast's noise, land must stand over the sea to hold two pieces together
// (landAt). `rows`: the rows of the map whose height the noise is scaled by, so an island's hills have the size they have on a
// medium map whatever the window; its bays go by its own size (finer).
const ISLES = {
  large: 1,
  medium: 2,
  small: 6,
  main: 0.65,
  weight: 6,
  vary: 2,
  level: 2,
  gap: 0,
  spare: 2,
  margin: 12,
  from: 60,
  islet: 30,
  neck: 0.03,
  rows: 200,
};
// @tunable GROUPS: how islands gather (Kim, 25 Dec 2026: "more natural looking"), as the tops of a drowned land do, in groups and chains
// with open water between. The open water is `open` large hexes more than ISLES gap: a medium or large island lies `apart` [least, most]
// times that from all others. A small one lies in a group with the chance `beside`: next to an island already placed, the likelier the
// longer its shore, at `near` of the open water at most; else on its own, `alone` times the open water away. An island lies along the
// map's own line, east to west or for COAST upright of maps north to south, up to `askew` radians off, from the one it is placed by,
// turned from it by up to `turn` radians, seldom so far. `along`: what a radian off that bearing weighs against a large hex too near or
// too far, beside the first island and beside another; `home`: what a large hex further from the first island's middle weighs, which
// keeps a chain from running off over empty sea.
const GROUPS = {
  open: 2,
  apart: [0.7, 1.3],
  beside: 0.7,
  near: 0.35,
  alone: [0.8, 1.6],
  askew: 0.45,
  turn: 1.65,
  along: [3.6, 1.2],
  home: 0.2,
};
// @tunable COAST: an island's outline. The noise falls away from its middle, by `fall` from `core` to `rim` of its half width and half
// height, bent by `bend` of a slow noise so that it is not an ellipse. `share`: its land's share of the box of that width and height.
// `long`: how much longer than broad it may be; `upright`: the share of islands that stand north to south. Past
// the rim it falls by `far` more, to nothing but sea at `reach`. `finer`: how much of the way a smaller island's noise is scaled down with it
// (0: bays of one size on every island; 1: as many bays on each), and `wide`: the rows of its half width it takes for each time finer, so that
// the bays of a very small one do not cut it in pieces.
const COAST = {
  fall: 0.85,
  core: 0.3,
  rim: 1.1,
  bend: 0.22,
  share: 0.4,
  long: 0.55,
  upright: 0.3,
  far: 2,
  reach: 1.45,
  finer: 0.75,
  wide: 5,
};
// What the options may ask of the islands (the archipelago editor); ISLES' own where not given.
type IslesShape = { large?: number; medium?: number; small?: number; main?: number; gap?: number };
// An island's window on the map, as the generator takes it (gen.ts GenOptions isle): `col`, `row` the window's first tile (row a multiple
// of 8, so the coarse grid's rows fall on the map's), `midCol`, `midRow` the island's middle tile, `rx`, `ry` its half width and height
// in map units, `sea` the level of the coast's noise that is the shore, `sunk`
// the tiles of the map, by column and row, held under it (ISLES islet).
type IsleWindow = {
  col: number;
  row: number;
  midCol: number;
  midRow: number;
  rx: number;
  ry: number;
  sea: number;
  sunk: [number, number][];
};
type Isle = {
  id: number;
  seed: number;
  size: 'large' | 'medium' | 'small';
  tiles: number; // the land asked for
  share: number[]; // of plains, uplands and mountains (gen/relief ReliefShape)
  downs: boolean; // whether it has the map's white cliffs (gen/downs), one island at most
  cols: number; // the window's
  rows: number;
  window: IsleWindow;
  land: [number, number][]; // its planned land, [col, row] on the map
  groups: [number, number][]; // the large hexes that hold it
};
type IslesPlan = { seed: number; COLS: number; ROWS: number; windFrom: number; isles: Isle[] };

type Noise = ReturnType<typeof makeSimplex>;
// The coast's noise at u, v (in map heights), before the land falls away: its height, and the warp that bent it (out[1], out[2]).
function coastNoise(n1: Noise, n2: Noise, u: number, v: number, out: number[]) {
  const wx = fbm(n2, u * 1.4 + 11.3, v * 1.4 - 4.1, 2) * 0.2;
  const wy = fbm(n2, u * 1.4 - 7.7, v * 1.4 + 9.2, 2) * 0.2;
  // warp bends the coastlines; applying it fully to fine octaves would smear them into streaks
  let h = 0,
    a = 1,
    f = 2.3,
    t = 0;
  for (let o = 0; o < 8; o++) {
    const wk = o < 3 ? 1 : 0.12;
    h += a * n1((u + wx * wk) * f, (v + wy * wk) * f);
    t += a;
    a *= 0.5;
    f *= 2.03;
  }
  out[0] = h / t;
  out[1] = wx;
  out[2] = wy;
}
// How much finer the coast's noise is on an island than on a map of height S: the smaller the island beside that map, the finer (COAST finer),
// so that it has bays and capes of its own, not a piece of one large bay's shore, which looks cut straight (Kim, 25 Dec 2026).
function finer(o: { rx: number; ry: number }, S: number) {
  const half = Math.sqrt(o.rx * o.ry) / S; // the island's half width, in map heights
  return Math.max(1, Math.min((0.5 / half) ** COAST.finer, (half * ISLES.rows) / COAST.wide));
}
// An island's coast at dx, dy map units from its middle (written over out as coastNoise does): the noise, falling away from the middle.
// S: the map height the noise is scaled by.
function isleCoast(
  n1: Noise,
  n2: Noise,
  o: { rx: number; ry: number },
  S: number,
  dx: number,
  dy: number,
  out: number[],
) {
  const m = finer(o, S);
  coastNoise(n1, n2, (dx * m) / S, (dy * m) / S, out);
  out[1] /= m; // the warp is in map heights, whatever the noise's own scale
  out[2] /= m;
  const x = dx / o.rx,
    y = dy / o.ry,
    r = Math.hypot(x, y) + COAST.bend * fbm(n2, (x + 9) * 1.1, (y - 5) * 1.1, 2);
  out[0] =
    out[0] * 0.95 -
    COAST.fall * smooth(COAST.core, COAST.rim, r) -
    COAST.far * smooth(COAST.rim, COAST.reach - COAST.bend, r);
}
// The map height the islands' noise is scaled by, in map units.
const isleScale = (R: number) => 1.5 * R * (ISLES.rows - 1) + 2 * R;

// How the land is dealt out: each island's kind and tiles, the largest first.
function sizesOf(land: number, ask: IslesShape, rand: () => number) {
  const count = (n: number | undefined, own: number) => Math.max(0, Math.round(n === undefined ? own : n)),
    large = Math.max(1, count(ask.large, ISLES.large)),
    others = [
      ...new Array(count(ask.medium, ISLES.medium)).fill('medium'),
      ...new Array(count(ask.small, ISLES.small)).fill('small'),
    ] as ('medium' | 'small')[],
    main = others.length ? Math.max(0.1, Math.min(0.95, ask.main === undefined ? ISLES.main : ask.main)) : 1,
    vary = () => ISLES.vary ** (2 * rand() - 1),
    weights = others.map((k) => (k === 'medium' ? ISLES.weight : 1) * vary()),
    sum = weights.reduce((a, b) => a + b, 0),
    out: { size: Isle['size']; tiles: number }[] = [];
  for (let k = 0; k < large; k++) out.push({ size: 'large', tiles: (land * main) / large });
  others.forEach((size, k) => out.push({ size, tiles: (land * (1 - main) * weights[k]) / sum }));
  return out.map((o) => ({ ...o, tiles: Math.max(ISLES.from, Math.round(o.tiles)) })).sort((a, b) => b.tiles - a.tiles);
}
// Each island's shares of plains, uplands and mountains: its own lean toward one of them, then fitted by turns so that every island's add
// up to one and the whole land's are the shares asked for.
function characters(tiles: number[], share: number[], rand: () => number) {
  const rows = tiles.map(() => share.map((s) => s * Math.exp(1.6 * (2 * rand() - 1)))),
    all = tiles.reduce((a, b) => a + b, 0);
  for (let turn = 0; turn < 30; turn++) {
    share.forEach((s, c) => {
      const got = rows.reduce((a, r, i) => a + r[c] * tiles[i], 0);
      if (got > 0) for (const r of rows) r[c] *= (s * all) / got;
    });
    for (const r of rows) {
      const sum = r[0] + r[1] + r[2];
      for (let c = 0; c < 3; c++) r[c] /= sum;
    }
  }
  return rows;
}

type Hex = [number, number];
const key = (q: number, r: number) => q * 65536 + r,
  tileOf = (q: number, r: number): [number, number] => [q + ((r - (r & 1)) >> 1), r];
type Outline = { rx: number; ry: number; sea: number; land: Hex[]; sunk: Hex[]; groups: Hex[] };
// The pieces of land of a box `wide` tiles across (its rows as the map's, its first an even one): the tiles whose h stands above `level`,
// joined through their neighbours, the largest piece first.
function pieces(h: Float32Array, wide: number, level: number) {
  const seen = new Uint8Array(h.length),
    all: number[][] = [];
  for (let s = 0; s < h.length; s++) {
    if (seen[s] || h[s] <= level) continue;
    const piece = [s];
    seen[s] = 1;
    for (let k = 0; k < piece.length; k++)
      beside(h.length, wide, piece[k], (j) => {
        if (!seen[j] && h[j] > level) ((seen[j] = 1), piece.push(j));
      });
    all.push(piece);
  }
  return all.sort((a, b) => b.length - a.length || a[0] - b[0]);
}
function beside(n: number, wide: number, i: number, visit: (j: number) => void) {
  const row = (i / wide) | 0,
    col = i % wide;
  for (const [dc, dr] of row & 1 ? DIR_ODD : DIR_EVEN)
    if (col + dc >= 0 && col + dc < wide && row + dr >= 0 && (row + dr) * wide < n) visit((row + dr) * wide + col + dc);
}
// The land of an island with its sea at a level of its coast h (as pieces). Land that hangs together only below `neck` over the sea would
// come apart in the erosion, so the pieces are those that stand higher, each with the lower land nearest it. kept: the tiles of the
// largest and of the skerries (ISLES islet); sunk: those of the others, and the tiles beside them.
function landAt(h: Float32Array, wide: number, sea: number) {
  const of = new Int32Array(h.length).fill(-1),
    q: number[] = [];
  pieces(h, wide, sea + ISLES.neck)
    .filter((p, k) => !k || p.length > ISLES.islet)
    .forEach((p, k) => {
      for (const i of p) ((of[i] = k), q.push(i));
    });
  for (let k = 0; k < q.length; k++)
    beside(h.length, wide, q[k], (j) => {
      if (of[j] < 0 && h[j] > sea) ((of[j] = of[q[k]]), q.push(j));
    });
  for (const p of pieces(h, wide, sea)) if (of[p[0]] < 0) for (const i of p) of[i] = p.length > ISLES.islet ? 1 : 0;
  const kept: number[] = [],
    sunk = new Set<number>();
  for (let i = 0; i < h.length; i++)
    if (of[i] === 0) kept.push(i);
    else if (of[i] > 0) (sunk.add(i), beside(h.length, wide, i, (j) => sunk.add(j)));
  return { kept: kept.filter((i) => !sunk.has(i)), sunk: [...sunk] };
}
// An island's planned land about its middle tile (0, 0), in axial steps, and the large hexes that hold it: `tiles` tiles as near as the
// level of the sea can be set to it. The outline is the same wherever the island is then placed.
function outlineOf(seed: number, tiles: number, R: number, rand: () => number): Outline {
  const noise = mulberry32(seed),
    n1 = makeSimplex(noise),
    n2 = makeSimplex(noise),
    S = isleScale(R),
    HW = SQ3 * R,
    box = tiles / COAST.share,
    long = 1 + COAST.long * rand(),
    upright = rand() < COAST.upright,
    a = Math.sqrt(box * long),
    cols = upright ? box / a : a,
    rx = (cols * HW) / 2,
    ry = ((box / cols) * 1.5 * R) / 2,
    out = [0, 0, 0],
    up = 2 * Math.ceil((ry * COAST.reach) / (3 * R)), // rows from the middle, even
    side = Math.ceil((rx * COAST.reach) / HW),
    wide = 2 * side + 1,
    h = new Float32Array(wide * (2 * up + 1)),
    axial = (i: number) => toAxial((i % wide) - side, ((i / wide) | 0) - up) as Hex;
  for (let i = 0; i < h.length; i++) {
    const [q, r] = axial(i);
    isleCoast(n1, n2, { rx, ry }, S, HW * (q + r / 2), 1.5 * R * r, out);
    h[i] = out[0];
  }
  // the level by halves: the lower the sea, the more land is kept, but where a sound falls dry
  const sorted = h.slice().sort();
  let low = 0,
    high = h.length - tiles;
  while (high - low > 1) {
    const mid = (low + high) >> 1;
    if (landAt(h, wide, sorted[mid]).kept.length >= tiles) low = mid;
    else high = mid;
  }
  const sea = sorted[low],
    { kept, sunk } = landAt(h, wide, sea),
    land = kept.map(axial),
    groups = new Map<number, Hex>();
  for (const [q, r] of land)
    for (let u = -ISLES.spare; u <= ISLES.spare; u++)
      for (let v = Math.max(-ISLES.spare, -u - ISLES.spare); v <= Math.min(ISLES.spare, -u + ISLES.spare); v++) {
        const g = groupOf(q + u, r + v, ISLES.level);
        groups.set(key(g[0], g[1]), g);
      }
  return { rx, ry, sea, land, sunk: sunk.map(axial), groups: [...groups.values()] };
}

// Where each island lies, as the large hex its middle is on: the first anywhere, the others about it in groups and chains (GROUPS).
function places(outlines: Outline[], sizes: { size: Isle['size'] }[], gap: number, rand: () => number) {
  const put: Hex[] = [],
    held: Hex[][] = [], // the large hexes each island placed holds
    taken = new Set<number>(), // and all of them
    open = gap + GROUPS.open,
    strike = (rand() < COAST.upright ? Math.PI / 2 : 0) + GROUPS.askew * (2 * rand() - 1),
    between = ([least, most]: number[]) => Math.max(1, Math.round(open * (least + (most - least) * rand()))),
    lay = (o: Outline, at: Hex) => {
      put.push(at);
      held.push(o.groups.map(([q, r]) => [q + at[0], r + at[1]]));
      for (const [q, r] of held[held.length - 1]) taken.add(key(q, r));
    };
  outlines.forEach((o, id) => {
    if (!id) return lay(o, [0, 0]);
    const small = sizes[id].size === 'small',
      grouped = rand() < GROUPS.beside && small,
      // the sum of three draws: near the strike oftener than across it
      bearing = strike + (rand() < 0.5 ? Math.PI : 0) + (GROUPS.turn / 1.5) * (rand() + rand() + rand() - 1.5),
      by = drawn(
        outlines.slice(0, id).map((p) => Math.sqrt(p.land.length)),
        rand(),
      ),
      apart = between(small ? GROUPS.alone : GROUPS.apart),
      close = 1 + Math.round(GROUPS.near * open * rand());
    lay(
      o,
      (grouped && placeBy(o, taken, held[by], put[by], close, bearing, GROUPS.along[by ? 1 : 0])) ||
        (placeBy(o, taken, held.flat(), put[0], apart, bearing, GROUPS.along[0]) as Hex), // round them all there is room
    );
  });
  return put;
}
// The place for island o, clear of the large hexes taken: `want` of them from the nearest of `from` and as near the bearing from `at` as it
// can be (GROUPS along, home), or null when all that near are taken.
function placeBy(o: Outline, taken: Set<number>, from: Hex[], at: Hex, want: number, bearing: number, along: number) {
  const steps = stepsFrom(from, want + 3),
    [x0, y0] = middle(at),
    far = Math.max(...from.map(([q, r]) => out([q - at[0], r - at[1]]))) + Math.max(...o.groups.map(out)) + want + 3;
  let best: Hex | null = null,
    cost = Infinity;
  for (let u = -far; u <= far; u++)
    for (let v = Math.max(-far, -u - far); v <= Math.min(far, -u + far); v++) {
      const g: Hex = [at[0] + u, at[1] + v],
        [x, y] = middle(g),
        off = Math.atan2(y - y0, x - x0) - bearing,
        turned = along * Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) + GROUPS.home * out(g);
      if (turned >= cost) continue;
      let near = Infinity;
      for (const [q, r] of o.groups) {
        const k = key(q + g[0], r + g[1]);
        near = Math.min(near, taken.has(k) ? -Infinity : (steps.get(k) ?? Infinity));
      }
      const c = turned + Math.abs(near - want);
      if (c < cost) ((cost = c), (best = g));
    }
  return best;
}
// How many large hexes out from the first island's middle one is, and where its middle lies, in hex radii.
const out = ([q, r]: Hex) => Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r)),
  middle = ([q, r]: Hex) => {
    const [a, b] = middleOf(q, r, ISLES.level);
    return [SQ3 * (a + b / 2), 1.5 * b];
  };
// Which of the weights a draw u from 0 to 1 falls on.
function drawn(weights: number[], u: number) {
  let left = u * weights.reduce((a, b) => a + b, 0),
    k = 0;
  while (k < weights.length - 1 && (left -= weights[k]) > 0) k++;
  return k;
}
// The large hexes within `most` steps of those of `from`, by key, each with its steps from the nearest.
function stepsFrom(from: Hex[], most: number) {
  const steps = new Map(from.map(([q, r]) => [key(q, r), 0]));
  let ring = from;
  for (let k = 1; k <= most; k++)
    ring = ring.flatMap(([q, r]) =>
      SEATS.slice(1)
        .map(([u, v]): Hex => [q + u, r + v])
        .filter(([a, b]) => !steps.has(key(a, b)) && !!steps.set(key(a, b), k)),
    );
  return steps;
}

// The step that moves windows (boxOf) onto the map: one of the large hexes' own lattice, so they stay the map's large hexes, and the one
// that leaves the least sea to the north and west.
function ontoMap(boxes: { col: number; row: number }[]): Hex {
  const west = Math.min(...boxes.map((b) => b.col)),
    north = Math.min(...boxes.map((b) => b.row));
  let step: Hex = [0, 0],
    waste = Infinity;
  for (let q = -200; q <= 200; q++)
    for (let r = -200; r <= 200; r++) {
      const [mq, mr] = middleOf(q, r, ISLES.level),
        c = west + mq + Math.floor(mr / 2),
        d = north + mr;
      if (c >= 0 && d >= 0 && c + d < waste) ((waste = c + d), (step = [mq, mr]));
    }
  return step;
}

// The plan of seed's archipelago. land: the tiles of land asked for; R: a hex's radius; share: the whole land's plains, uplands and
// mountains; wind: the bearings the seed's wind may blow from (gen/climate AIRFLOW.windFrom), or the one asked for.
function plan(
  seed: number,
  o: { land: number; R: number; share?: number[]; wind: number[]; isles?: IslesShape; downs?: boolean },
): IslesPlan {
  const rand = mulberry32(seed ^ 0x151e5),
    ask = o.isles || {},
    sizes = sizesOf(o.land, ask, rand),
    windFrom = o.wind[0] + rand() * (o.wind[o.wind.length - 1] - o.wind[0]),
    shares = characters(
      sizes.map((s) => s.tiles),
      sharesOf(o.share),
      rand,
    ),
    own = rand() < DOWNS.often,
    chalk = (o.downs ?? own) ? 0 : -1, // on the largest, whose coast is long enough
    seeds = sizes.map((s, id) => (Math.imul(seed, 7919) + (id + 1) * 104729) >>> 0),
    outlines = sizes.map((s, id) => outlineOf(seeds[id], s.tiles, o.R, rand)),
    at = places(outlines, sizes, Math.max(0, Math.round(ask.gap === undefined ? ISLES.gap : ask.gap)), rand),
    middles = at.map((g) => middleOf(g[0], g[1], ISLES.level)),
    m = ISLES.margin,
    boxes = outlines.map((l, id) => boxOf(l.land, middles[id], m));
  const step = ontoMap(boxes);
  const isles = outlines.map((l, id): Isle => {
    const mid: [number, number] = [middles[id][0] + step[0], middles[id][1] + step[1]],
      b = boxOf(l.land, mid, m),
      row = Math.max(0, b.row) & ~7,
      col = Math.max(0, b.col),
      [midCol, midRow] = tileOf(mid[0], mid[1]),
      g = groupOf(mid[0], mid[1], ISLES.level);
    return {
      id,
      seed: seeds[id],
      size: sizes[id].size,
      tiles: sizes[id].tiles,
      share: shares[id],
      downs: id === chalk,
      cols: b.col + b.cols - col,
      rows: b.row + b.rows - row,
      window: {
        col,
        row,
        midCol,
        midRow,
        rx: l.rx,
        ry: l.ry,
        sea: l.sea,
        sunk: l.sunk.map(([q, r]) => tileOf(q + mid[0], r + mid[1])),
      },
      land: l.land.map(([q, r]) => tileOf(q + mid[0], r + mid[1])),
      groups: l.groups.map(([q, r]): [number, number] => [q + g[0], r + g[1]]),
    };
  });
  return {
    seed,
    COLS: Math.max(...isles.map((i) => i.window.col + i.cols)),
    ROWS: Math.max(...isles.map((i) => i.window.row + i.rows)),
    windFrom,
    isles,
  };
}
// The tiles' box about land (axial steps from the middle mid) with m tiles of sea round it.
function boxOf(land: [number, number][], mid: readonly number[], m: number) {
  let c0 = Infinity,
    c1 = -Infinity,
    r0 = Infinity,
    r1 = -Infinity;
  for (const [q, r] of land) {
    const [c, d] = tileOf(q + mid[0], r + mid[1]);
    ((c0 = Math.min(c0, c)), (c1 = Math.max(c1, c)), (r0 = Math.min(r0, d)), (r1 = Math.max(r1, d)));
  }
  return { col: c0 - m, row: r0 - m, cols: c1 - c0 + 1 + 2 * m, rows: r1 - r0 + 1 + 2 * m };
}
// The generator's options for one island of a plan (gen.ts generate), o the options of the whole map.
function isleOptions<O extends { relief?: object }>(p: IslesPlan, i: Isle, o: O) {
  return {
    ...o,
    cols: i.cols,
    rows: i.rows,
    isle: i.window,
    windFrom: p.windFrom,
    relief: { ...o.relief, share: i.share, downs: i.downs },
  };
}

export type { IslesShape, IsleWindow, Isle, IslesPlan };
export { ISLES, GROUPS, COAST, coastNoise, isleCoast, isleScale, plan, isleOptions };

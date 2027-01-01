// @sys gen/join [kernel]: the islands of a plan, each made in its own window, laid on one map with the sea between them (Kim, 24 Dec 2026)
import type { World } from '../types.ts';
import type { Ground } from '../gen.ts';
import type { IslesPlan, Isle } from './isles.ts';
import { isleScale } from './isles.ts';
import { makeSimplex, fbm, smooth } from './noise.ts';
import * as Grid from '../world/grid.ts';

const SQ3 = Math.sqrt(3);
// @tunable SEA: the sea floor between the islands' windows, `depth` metres deep and up to `more` deeper by a slow noise of `scale` cycles over
// a medium map's height; a window's own floor and wind pass into it over its outer `edge` tiles.
const SEA = { depth: 32, more: 14, scale: 5, edge: 6 };
// @tunable DRY: how much an island's own rain moves its ground's moisture, dealt out by rank within the island: by `by` times its mean rain over
// the whole land's, less one, at most `most` either way.
const DRY = { by: 0.5, most: 0.15 };

type Frame = Pick<World, 'R' | 'COLS' | 'ROWS' | 'W' | 'H' | 'HW' | 'AP' | 'N' | 'STEP' | 'CW' | 'CH'>;
// The whole map's size, for hexes of radius R and the coarse grid's step.
function frameOf(p: IslesPlan, R: number, STEP: number): Frame {
  const { COLS, ROWS } = p,
    HW = SQ3 * R,
    W = Math.ceil(HW * (COLS + 0.5)),
    H = Math.ceil(1.5 * R * (ROWS - 1) + 2 * R);
  return {
    ...{ R, COLS, ROWS, W, H, HW, STEP },
    AP: (SQ3 / 2) * R,
    N: COLS * ROWS,
    CW: Math.ceil(W / STEP) + 2,
    CH: Math.ceil(H / STEP) + 2,
  };
}
// How much a window of cols by rows tiles counts at col, row in it: 1 inside, falling to 0 at its edge (SEA edge).
const inWindow = (cols: number, rows: number, col: number, row: number) =>
  smooth(0, SEA.edge, Math.min(col, row, cols - 1 - col, rows - 1 - row));

// The coarse grid's arrays of the whole map. Each window's cells are the map's own, `x0`, `y0` cells from its corner (gen.ts ground), so they are
// copied, not sampled. The relief is the highest of the windows' floors and the open sea's, and the drainage is the islands' side by side.
function coarse(f: Frame, sea: (x: number, y: number) => number, tint: (x: number, y: number) => number) {
  const { CW, CH, STEP, R, HW } = f,
    n = CW * CH,
    elev = new Float32Array(n),
    macro = new Float32Array(n),
    drain: Ground['drain'] = {
      down: new Int32Array(n).fill(-1),
      order: [],
      fill: new Float64Array(n),
      sea: new Uint8Array(n).fill(1),
      acc: new Float32Array(n),
      mean: 0,
    };
  for (let k = 0; k < n; k++) {
    const x = (k % CW) * STEP,
      y = ((k / CW) | 0) * STEP;
    elev[k] = sea(x, y);
    macro[k] = tint(x, y);
  }
  const open = elev.slice(),
    lay = (i: Isle, g: Ground) => {
      const x0 = Math.floor((i.window.col * HW) / STEP),
        y0 = (i.window.row * 1.5 * R) / STEP,
        at = (k: number) => (((k / g.CW) | 0) + y0) * CW + (k % g.CW) + x0,
        on = (k: number) => (k % g.CW) + x0 < CW && ((k / g.CW) | 0) + y0 < CH;
      if (y0 !== Math.floor(y0)) throw new Error(`islands cannot be laid on a grid of hexes of radius ${R}`);
      for (let k = 0; k < g.elev.length; k++) {
        if (!on(k)) continue;
        const j = at(k),
          a = inWindow(i.cols, i.rows, ((k % g.CW) * STEP) / HW, (((k / g.CW) | 0) * STEP) / (1.5 * R));
        elev[j] = Math.max(elev[j], open[j] + (g.elev[k] - open[j]) * a);
        if (g.drain.sea[k]) continue;
        macro[j] = g.macro[k];
        drain.sea[j] = 0;
        drain.fill[j] = g.drain.fill[k];
        drain.acc[j] = g.drain.acc[k];
        if (g.drain.down[k] >= 0) drain.down[j] = at(g.drain.down[k]);
      }
      for (const k of g.drain.order) drain.order.push(at(k));
    };
  return { elev, macro, drain, lay };
}

// The tiles' arrays of the whole map: the open sea with the open wind over it, and `lay` to set an island's window in it. A tile of land
// or lake is its island's whole; the sea's floor is the highest of the windows' and the open sea's, its wind the open wind changed by each.
function tiles(f: Frame, wind: number[], sea: (x: number, y: number) => number) {
  const { N, COLS } = f,
    { hx, hy, nb } = Grid.tileGrid(f),
    he = new Float32Array(N),
    flow = new Float32Array(2 * N),
    t = {
      ...{ hx, hy, nb, he },
      hm: new Float32Array(N),
      hp: new Float32Array(N),
      water: new Uint8Array(N).fill(1),
      ocean: new Uint8Array(N).fill(1),
      level: new Float32Array(N),
      chalk: null as Ground['chalk'],
    },
    air = { flow, pressure: new Float32Array(N), rain: new Float32Array(N), shelter: new Float32Array(N) };
  for (let i = 0; i < N; i++) {
    he[i] = sea(hx[i], hy[i]);
    flow[2 * i] = wind[0];
    flow[2 * i + 1] = wind[1];
  }
  const open = he.slice(),
    lay = (o: Isle, g: Ground, damp: number) => {
      if (g.chalk && !t.chalk) t.chalk = new Uint8Array(N);
      for (let i = 0; i < g.N; i++) {
        const row = (i / g.COLS) | 0,
          col = i - row * g.COLS,
          j = (o.window.row + row) * COLS + o.window.col + col,
          a = inWindow(g.COLS, g.ROWS, col, row),
          c = g.air;
        flow[2 * j] += a * (c.flow[2 * i] - wind[0]);
        flow[2 * j + 1] += a * (c.flow[2 * i + 1] - wind[1]);
        air.pressure[j] += a * c.pressure[i];
        if (g.ocean[i]) {
          if (t.ocean[j]) he[j] = Math.max(he[j], open[j] + (g.he[i] - open[j]) * a);
          continue;
        }
        if (!t.ocean[j]) throw new Error(`two islands on tile ${j}`);
        t.ocean[j] = 0;
        t.water[j] = g.water[i];
        he[j] = g.he[i];
        t.hp[j] = g.hp[i];
        t.level[j] = g.level[i];
        t.hm[j] = g.water[i] ? g.hm[i] : Math.max(0, Math.min(1, g.hm[i] + damp));
        air.rain[j] = c.rain[i];
        air.shelter[j] = c.shelter[i];
        if (g.chalk && t.chalk) t.chalk[j] = g.chalk[i];
      }
    };
  return { t, air, lay };
}

// Each ground's land tiles, their mean rain, and the raw rain of its mean cell (gen/climate drain mean).
function rainOf(g: Ground) {
  let n = 0,
    sum = 0;
  for (let i = 0; i < g.N; i++) if (!g.water[i]) ((n += 1), (sum += g.air.rain[i]));
  return { n, sum };
}

// The ground of the whole map from the islands' of plan p (made, in the plan's order), as gen.ts ground gives a map's; rand draws the sea's
// noise and the tiles' own random numbers.
function join(p: IslesPlan, made: Ground[], R: number, rand: () => number): Omit<Ground, 'name'> {
  const first = made[0],
    { metres, provinces, STEP } = first,
    { wind, airLayer, airStability } = first.air,
    f = frameOf(p, R, STEP),
    S = isleScale(R),
    floor = makeSimplex(rand),
    ground = makeSimplex(rand),
    sea = (x: number, y: number) =>
      -(SEA.depth + SEA.more * (0.5 + 0.5 * fbm(floor, (x / S) * SEA.scale, (y / S) * SEA.scale, 3))) / metres,
    tint = (x: number, y: number) => 0.5 + 0.9 * fbm(ground, (x / S) * 9 + 3, (y / S) * 9 + 8, 3), // as gen.ts groundNoise
    c = coarse(f, sea, tint),
    { t, air, lay } = tiles(f, wind, sea),
    rains = made.map(rainOf),
    land = rains.reduce((a, r) => a + r.n, 0),
    mean = rains.reduce((a, r) => a + r.sum, 0) / land;
  made.forEach((g, k) => {
    const wet = DRY.by * (rains[k].sum / rains[k].n / mean - 1);
    c.lay(p.isles[k], g);
    lay(p.isles[k], g, Math.max(-DRY.most, Math.min(DRY.most, wet)));
    c.drain.mean += (g.drain.mean * rains[k].n) / land;
  });
  const hrnd = new Float32Array(f.N);
  for (let i = 0; i < f.N; i++) hrnd[i] = rand();
  return {
    ...f,
    ...t,
    ...{ S, metres, provinces, hrnd, elev: c.elev, macro: c.macro, drain: c.drain },
    shape: 'rect' as const,
    edge: first.edge,
    air: { wind, airLayer, airStability, ...air },
    offLimits: (i: number) => Grid.inside(f, t.hx[i], t.hy[i]) < first.edge,
  };
}

export { join, frameOf, SEA, DRY };

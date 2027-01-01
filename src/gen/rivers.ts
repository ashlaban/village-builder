// @sys gen/rivers [kernel]: rivers traced over the generated terrain, from stony and rocky upland and marsh through lakes to the sea
import { SOIL } from '../world/terrain.ts';
import type { World } from '../types.ts';
import { hexAt } from '../world/grid.ts';
import { KIND } from '../world/rivers.ts';
import { mulberry32 } from './noise.ts';
// ===== Rivers: the tiles' drainage read from the world's one drainage (gen/climate drain), a river wherever enough water gathers =====
// Listed before gen.js, which calls tileDrain and trace with the arrays of the world in the making and a random source.

// gathers: the catchment at which water runs as a river, in tiles of land at the world's mean rain (a tile ~1.95 ha). Kim, 19 Dec 2026:
// lower than the stream's 40 (~0.8 km2), so brooks run too, and a brook (world/rivers KIND.brook, under 40) is waded anywhere: every
// brook tile is a crossing on foot. 20 is about 0.4 km2; real small channels start nearer 2 ha (Agren and Lidberg, SLU), too fine to
// draw. fromWater: least steps from a source to any water; own: least land tiles a new river runs before it meets water or another river.
const RIVERS = { gathers: 20, fromWater: 3, own: 3 };
// Fords: in stretches of `every` land tiles down each reach, the best site is a ford; a last stretch under `least` joins the one before.
// A site's score (lower is better) is its drop to the next tile per `drop` of elevation, plus the root of its catchment per `narrow`,
// plus up to `noise` at random: a ford is flat and narrow.
const FORDS = { every: 10, least: 3, drop: 0.03, narrow: 10, noise: 1 };

// A binary min-heap of tile indexes by key[i], ties broken by the lower index, so the order is the same on every run.
type TileFlow = { down: Int32Array; order: number[]; acc: ArrayLike<number> };
type Terrain = Pick<World, 'N' | 'nb' | 'he' | 'water' | 'ocean' | 'soil'>;

function minHeap(key: ArrayLike<number>) {
  const a: number[] = [];
  const less = (i: number, j: number) => key[i] < key[j] || (key[i] === key[j] && i < j);
  return {
    get size() {
      return a.length;
    },
    push(i: number) {
      let c = a.push(i) - 1;
      while (c > 0) {
        const p = (c - 1) >> 1;
        if (!less(a[c], a[p])) break;
        [a[c], a[p]] = [a[p], a[c]];
        c = p;
      }
    },
    pop() {
      const top = a[0],
        last = a.pop();
      if (last !== undefined && a.length) {
        a[0] = last;
        for (let c = 0; ;) {
          const l = 2 * c + 1,
            r = l + 1;
          let m = c;
          if (l < a.length && less(a[l], a[m])) m = l;
          if (r < a.length && less(a[r], a[m])) m = r;
          if (m === c) break;
          [a[c], a[m]] = [a[m], a[c]];
          c = m;
        }
      }
      return top;
    },
  };
}

// The tiles' drainage, read from the world's one drainage on the coarse grid (gen/climate drain; Kim, 19 Dec 2026: one model). A tile's
// level is the lowest water level among the coarse cells in it, its valley floor, so a course keeps to the valleys the erosion cut; it
// drains to the neighbour its level falls to most steeply (the sea before all). Its catchment is the wetness of its own cells, in tiles of
// land at the world's mean wetness, and all that drains into it; two channels side by side join (joinBeside). A tile with no lower
// neighbour (a flat, or a hollow the tiles' coarser cut leaves) drains to the neighbour already on a way to the sea that its cells send the
// most water to, else the lowest such. order lists the tiles from the sea up, so a tile always comes after the tile it drains to.
// t: the tiles and how they sit on the map; c: the coarse drainage, with mean, the raw wetness of the mean land cell; CW, STEP: its grid.
type CoarseDrain = {
  down: Int32Array;
  order: number[];
  fill: Float64Array;
  sea: Uint8Array;
  acc: Float32Array;
  mean: number;
};
type TileGrid = Pick<World, 'N' | 'nb' | 'ocean' | 'water' | 'he' | 'R' | 'COLS' | 'ROWS' | 'AP'>;
function tileDrain(t: TileGrid, c: CoarseDrain, CW: number, STEP: number): TileFlow {
  const { level, own, sends } = readCells(t, c, CW, STEP),
    down = steepestTile(t, level);
  let order = fromTheSea(t, down, sends),
    acc = gather(t, own, down, order);
  for (let pass = 0; pass < 6 && joinBeside(t, down, acc, RIVERS.gathers); pass++) {
    order = fromTheSea(t, down, sends);
    acc = gather(t, own, down, order);
  }
  return { down, order, acc };
}
// Each tile's catchment along the tiles' drainage: its own rain and all that drains into it (tileDrain).
function gather({ N, ocean }: TileGrid, own: Float64Array, down: Int32Array, order: number[]) {
  const acc = new Float64Array(N);
  for (const i of order) acc[i] = own[i];
  for (let k = order.length - 1; k >= 0; k--) {
    const i = order[k],
      d = down[i];
    if (!ocean[d]) acc[d] += acc[i];
  }
  return acc;
}
// Two channels side by side join (Kim, 19 Dec 2026: no two rivers run beside each other): the channels (tiles that gather `gathers` or
// more) are walked down from their heads, the biggest river first; where one comes beside a land tile of a channel walked
// before (not its own next tile), it drains into that channel, the one that gathers most, and stops. A channel walked before never runs
// through the tile that joins it, so no loop is made. Rewrites down; returns whether it joined any.
function joinBeside({ N, nb, ocean, water: wet }: TileGrid, down: Int32Array, acc: Float64Array, gathers: number) {
  const water = (i: number) => wet[i] === 1,
    gathersInto = new Uint8Array(N),
    walked = new Int32Array(N).fill(-1);
  for (let i = 0; i < N; i++) if (!ocean[i] && acc[i] >= gathers && !ocean[down[i]]) gathersInto[down[i]] = 1;
  const heads: number[] = [];
  for (let i = 0; i < N; i++) if (!ocean[i] && acc[i] >= gathers && !gathersInto[i]) heads.push(i);
  // the biggest river first, by what it carries at its end, so a smaller one joins a bigger
  const end = new Float64Array(N);
  for (const h of heads) for (let i = h; !ocean[i]; i = down[i]) end[h] = Math.max(end[h], acc[i]);
  heads.sort((a, b) => end[b] - end[a] || acc[b] - acc[a] || a - b);
  let joined = false;
  for (const h of heads) {
    for (let i = h; !ocean[i] && walked[i] < 0; i = down[i]) {
      walked[i] = h;
      if (water(i)) continue;
      let into = -1;
      for (let k = 0; k < 6; k++) {
        const l = nb[i * 6 + k];
        if (l < 0 || l === down[i] || walked[l] < 0 || walked[l] === h || water(l)) continue;
        if (into < 0 || acc[l] > acc[into]) into = l;
      }
      if (into < 0) continue;
      down[i] = into;
      joined = true;
      break;
    }
  }
  return joined;
}
// What each tile reads from the coarse cells in it (tileDrain): its level, its own rain (in tiles of land at the mean rain), and the
// water it sends to each neighbour.
function readCells(t: TileGrid, c: CoarseDrain, CW: number, STEP: number) {
  const M = c.acc.length,
    perTile = (((3 * Math.sqrt(3)) / 2) * t.R * t.R) / (STEP * STEP),
    tileOf = new Int32Array(M),
    inflow = new Float64Array(M),
    level = new Float64Array(t.N).fill(Infinity),
    own = new Float64Array(t.N),
    sends = new Map<number, Map<number, number>>();
  for (const k of c.order) if (!c.sea[c.down[k]]) inflow[c.down[k]] += c.acc[k];
  for (let k = 0; k < M; k++) {
    const i = (tileOf[k] = hexAt(t, (k % CW) * STEP, ((k / CW) | 0) * STEP));
    if (i < 0) continue;
    level[i] = Math.min(level[i], c.sea[k] ? 0 : c.fill[k]);
    if (!c.sea[k]) own[i] += (c.acc[k] - inflow[k]) / c.mean / perTile;
  }
  for (const k of c.order) {
    const i = tileOf[k],
      j = tileOf[c.down[k]];
    if (i < 0 || j < 0 || i === j) continue;
    let m = sends.get(i);
    if (!m) sends.set(i, (m = new Map()));
    m.set(j, (m.get(j) || 0) + c.acc[k]);
  }
  return { level, own, sends };
}
// Each tile off the sea drains to the neighbour its level falls to most steeply, the sea before all; -1 where none is lower.
function steepestTile({ N, nb, ocean }: TileGrid, level: Float64Array) {
  const down = new Int32Array(N).fill(-1);
  for (let i = 0; i < N; i++) {
    if (ocean[i]) continue;
    let most = 0;
    for (let k = 0; k < 6; k++) {
      const j = nb[i * 6 + k];
      if (j < 0) continue;
      const fall = ocean[j] ? level[i] + 1 : level[i] - level[j];
      if (fall > most) ((most = fall), (down[i] = j));
    }
  }
  return down;
}
// The tiles in order from the sea up, each after the tile it drains to; whatever that leaves (loops, dead ends) is mended a ring at a time
// onto the tiles already placed (see tileDrain). Rewrites down where it mends.
function fromTheSea(t: TileGrid, down: Int32Array, sends: Map<number, Map<number, number>>) {
  const { N, ocean } = t,
    placed = new Uint8Array(N),
    order: number[] = [],
    up: number[][] = Array.from({ length: N }, () => []),
    q: number[] = [];
  for (let i = 0; i < N; i++) if (!ocean[i] && down[i] >= 0) up[down[i]].push(i);
  for (let i = 0; i < N; i++) if (ocean[i]) ((placed[i] = 1), q.push(i));
  for (;;) {
    for (let h = 0; h < q.length; h++)
      for (const j of up[q[h]])
        if (!placed[j]) {
          placed[j] = 1;
          order.push(j);
          q.push(j);
        }
    q.length = 0;
    const mend = mendings(t, placed, sends);
    if (!mend.length) break;
    for (const [i, j] of mend) {
      if (placed[i]) continue;
      down[i] = j;
      up[j].push(i);
      placed[i] = 1;
      order.push(i);
      q.push(i);
    }
  }
  return order;
}
// Each unplaced tile beside a placed one, and the placed neighbour it is mended onto: the one its cells send the most water to, else the
// lowest.
function mendings({ N, nb, he }: TileGrid, placed: Uint8Array, sends: Map<number, Map<number, number>>) {
  const mend: number[][] = [];
  for (let i = 0; i < N; i++) {
    if (placed[i]) continue;
    const m = sends.get(i);
    let best = -1,
      most = 0,
      low = -1;
    for (let k = 0; k < 6; k++) {
      const j = nb[i * 6 + k];
      if (j < 0 || !placed[j]) continue;
      const v = (m && m.get(j)) || 0;
      if (v > most) ((most = v), (best = j));
      if (low < 0 || he[j] < he[low]) low = j;
    }
    if (low >= 0) mend.push([i, best >= 0 ? best : low]);
  }
  return mend;
}

// Whether tile i may be a river's source (the terrain's layers; Kim, 17 Dec 2026): a marsh's peat, or the thin soil of a hillside,
// wooded or not, or bare rock. Wooded hillsides as sources added 2-4% river tiles and cost populous a tenth of its villages (87 -> 79
// over seeds 1-8, 180 x 130); Kim chose that.
const SOURCES: readonly number[] = [SOIL.STONY, SOIL.ROCK, SOIL.PEAT];
// The rivers of a world. t: {N, nb, he, water, ocean, soil} as made by ArchGen.generate; rand: a seeded source of numbers in [0, 1);
// flow: the tiles' drainage (tileDrain). Rivers run wherever the catchment reaches RIVERS.gathers. Returns {river, riverTo, crossing}.
function trace(t: Terrain, rand: () => number, flow: TileFlow) {
  const { gathers } = RIVERS;
  const { N, ocean } = t;
  const { down, order, acc } = flow;
  // channels, by catchment: water runs as a river wherever the catchment reaches `gathers`. Each channel's head (the first tile of it
  // whose inflows all carry less) is traced up the tributary of the largest catchment at each fork to its highest tile on source
  // ground far enough from water (short of a course already laid beside it), so the river rises in the hills as a brook; heads are
  // taken largest first, and a course must run `own` land tiles before it meets water or another river.
  const up: number[][] = new Array(N),
    heads: number[] = [];
  for (const i of order) {
    const d = down[i];
    if (!ocean[d]) (up[d] || (up[d] = [])).push(i);
  }
  for (const i of order) if (acc[i] >= gathers && !(up[i] || []).some((j) => acc[j] >= gathers)) heads.push(i);
  heads.sort((a, b) => acc[b] - acc[a] || a - b);
  const { river, riverTo, starts } = courses(t, flow, heads, up, stepsToWater(t));
  const crossing = fords(t, rand, river, riverTo, starts);
  for (let i = 0; i < N; i++) if (river[i] && river[i] < KIND.brook) crossing[i] = 1; // a brook is waded anywhere
  // @state w.river: Uint16Array per tile; catchment of a land tile a river runs through (tiles of land at the mean rain), 0 elsewhere
  // @notstock w.river: the generated world
  // @state w.riverTo: Int32Array per tile; next tile down a river's course (river tile, lake on the course, or sea), -1 off every course
  // @notstock w.riverTo: the generated world
  // @state w.crossing: Uint8Array per tile; how a river tile is crossed on foot: 0 not at all, 1 a ford (every brook tile), 2 a bridge (built in play)
  // @notstock w.crossing: ways (the wear of walking, fords and bridges, passage, the ground compiled, a house's gate)
  return { river, riverTo, crossing };
}
// The rivers of a world from its one drainage on the coarse grid (gen/climate drain), for gen.js: the tiles read it (tileDrain), and the
// rivers are traced on them (trace), the fords drawn from the seed's own stream. t: the tiles and how they sit on the map, with the
// coarse drainage (drain) and its grid (CW, STEP).
function lay(t: Terrain & TileGrid & { drain: CoarseDrain; CW: number; STEP: number }, seed: number) {
  const flow = tileDrain(t, t.drain, t.CW, t.STEP);
  return { ...trace(t, mulberry32(seed ^ 0x2177e5), flow), ...basins(t, flow) };
}
// What the drainage tells of each tile, kept for the map of the basins (page/edmaps), which took over a second to work it out again: outlet,
// the sea tile its water leaves by, its basin's number (-1 for the sea); gathers, its catchment in whole tiles of land at the mean rain.
function basins({ N, ocean }: TileGrid, { down, order, acc }: TileFlow) {
  const outlet = new Int32Array(N).fill(-1);
  for (const j of order) outlet[j] = ocean[down[j]] ? down[j] : outlet[down[j]];
  // @state w.outlet: Int32Array per tile; the sea tile a land or lake tile's water leaves by, -1 on the sea
  // @notstock w.outlet: the generated world
  // @state w.gathers: Int32Array per tile; its catchment in tiles of land at the mean rain, rounded
  // @notstock w.gathers: the generated world
  return { outlet, gathers: Int32Array.from(acc, Math.round) };
}
// The courses of the channels' heads (trace), largest first, then the brooks traced up from them. Returns {river, riverTo, starts}.
function courses(t: Terrain, flow: TileFlow, heads: number[], up: number[][], wet: Int32Array) {
  const { N, nb, water, ocean, soil } = t,
    { down, acc } = flow,
    river = new Uint16Array(N),
    riverTo = new Int32Array(N).fill(-1),
    starts: number[] = [];
  // a brook traced up from its head stops short of any course laid beside it (but the tile it comes from and that one's next), so two
  // rivers do not run side by side: the channels are laid first, every brook after them
  const besideCourse = (j: number, from: number) => {
    for (let k = 0; k < 6; k++) {
      const l = nb[j * 6 + k];
      if (l >= 0 && l !== from && l !== down[from] && riverTo[l] >= 0 && !water[l]) return true;
    }
    return false;
  };
  const traceUp = (h: number, stopBeside: boolean) => {
    let s = h;
    for (let i = h; i >= 0;) {
      if (!water[i] && SOURCES.includes(soil[i]) && wet[i] >= RIVERS.fromWater) s = i;
      let best = -1;
      for (const j of up[i] || []) if (best < 0 || acc[j] > acc[best] || (acc[j] === acc[best] && j < best)) best = j;
      i = best >= 0 && !(stopBeside && besideCourse(best, i)) ? best : -1;
    }
    return s;
  };
  const lay = (from: number, to: number) => {
    for (let i = from; i !== to && !ocean[i] && riverTo[i] < 0; i = down[i]) {
      riverTo[i] = down[i];
      if (!water[i]) river[i] = Math.min(65535, Math.max(1, Math.round(acc[i])));
    }
  };
  const kept: number[] = [];
  for (const h of heads) {
    if (riverTo[h] >= 0) continue;
    let own = 0,
      lake = false;
    for (let i = traceUp(h, false); !ocean[i] && riverTo[i] < 0; i = down[i]) water[i] ? (lake = true) : own++;
    if (own < RIVERS.own && !lake) continue; // through a lake: its outlet runs however short its way to the sea
    lay(h, -1);
    kept.push(h);
  }
  for (const h of kept) {
    const s = traceUp(h, true);
    lay(s, h);
    starts.push(s);
  }
  return { river, riverTo, starts };
}
// Each tile's least steps to any water (trace).
function stepsToWater({ N, nb, water }: Terrain) {
  const wet = new Int32Array(N).fill(-1),
    q: number[] = [];
  for (let i = 0; i < N; i++)
    if (water[i]) {
      wet[i] = 0;
      q.push(i);
    }
  for (let h = 0; h < q.length; h++)
    for (let k = 0; k < 6; k++) {
      const j = nb[q[h] * 6 + k];
      if (j >= 0 && wet[j] < 0) {
        wet[j] = wet[q[h]] + 1;
        q.push(j);
      }
    }
  return wet;
}
// A river tile whose dry neighbours lie on two sides or more, none of them water: crossing it joins two banks.
function joinsBanks({ nb, water }: Terrain, river: Uint16Array, i: number) {
  let arcs = 0;
  for (let k = 0; k < 6; k++) {
    const j = nb[i * 6 + k],
      p = nb[i * 6 + ((k + 5) % 6)];
    if (j >= 0 && water[j]) return false;
    const dry = (x: number) => x >= 0 && !water[x] && !river[x];
    if (dry(j) && !dry(p)) arcs++;
  }
  return arcs >= 2;
}
// Fords along every course, in reaches that run from a source or a confluence down to the next confluence, a lake or the sea;
// returns w.crossing.
function fords(t: Terrain, rand: () => number, river: Uint16Array, riverTo: Int32Array, starts: number[]) {
  const { N, he, water } = t,
    crossing = new Uint8Array(N),
    seen = new Uint8Array(N),
    into = new Uint8Array(N);
  for (let i = 0; i < N; i++) if (riverTo[i] >= 0) into[riverTo[i]]++;
  const score = (i: number) =>
    Math.max(0, he[i] - he[riverTo[i]]) / FORDS.drop + Math.sqrt(river[i]) / FORDS.narrow + FORDS.noise * rand();
  const place = (stretch: number[]) => {
    const parts: number[][] = [];
    for (let k = 0; k < stretch.length; k += FORDS.every) parts.push(stretch.slice(k, k + FORDS.every));
    if (parts.length > 1 && parts[parts.length - 1].length < FORDS.least) {
      const into = parts[parts.length - 2],
        last = parts.pop();
      if (last === undefined) throw new Error('fords: a stretch lost its last part');
      into.push(...last);
    }
    for (const part of parts) {
      if (part.length < FORDS.least) continue;
      let best = -1,
        bs = Infinity;
      for (const i of part) {
        if (!joinsBanks(t, river, i)) continue;
        const sc = score(i);
        if (sc < bs) {
          bs = sc;
          best = i;
        }
      }
      if (best >= 0) crossing[best] = 1;
    }
  };
  for (const s of starts) {
    let stretch = [];
    for (let i = s; i >= 0 && river[i] + water[i] && !seen[i]; i = riverTo[i]) {
      seen[i] = 1;
      if (water[i] || into[i] > 1) {
        place(stretch);
        stretch = [];
      }
      if (!water[i]) stretch.push(i);
    }
    place(stretch);
  }
  return crossing;
}
export { RIVERS, FORDS, SOURCES, minHeap, tileDrain, trace, lay };

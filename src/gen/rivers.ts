// @sys gen/rivers [kernel]: rivers traced over the generated terrain, from stony and rocky upland and marsh through lakes to the sea
import { SOIL } from '../world/terrain.ts';
import type { World } from '../types.ts';
// ===== Rivers: drainage by priority flood, catchment, a river wherever enough water gathers, courses to the sea =====
// Listed before gen.js, which calls trace with the arrays of the world in the making and a random source.

// gathers: the catchment at which water runs as a river (Kim, 15 Dec 2026): 40, where world/rivers starts calling it a stream, is about
// 0.8 km2 at the land reading (a tile ~1.95 ha, its own rain 0.5 + moisture, ~0.92 on the mean); real small channels start nearer 2 ha
// (Agren and Lidberg, SLU), too fine to draw, so a drawn river is water that runs all year. fromWater: least steps from a source to any
// water; own: least land tiles a new river runs before it meets water or another river.
const RIVERS = { gathers: 40, fromWater: 3, own: 3 };
// Fords: in stretches of `every` land tiles down each reach, the best site is a ford; a last stretch under `least` joins the one before.
// A site's score (lower is better) is its drop to the next tile per `drop` of elevation, plus the root of its catchment per `narrow`,
// plus up to `noise` at random: a ford is flat and narrow.
const FORDS = { every: 10, least: 3, drop: 0.03, narrow: 10, noise: 1 };

// The flood's extra rise onto a land tile on a lake's shore below the spill level (every step rises 1e-7): more than a crossing of any
// lake, so a course through a lake keeps to the water and never runs out over a low beach and back in.
const FLAT_LAND = 1e-4;

// A binary min-heap of tile indexes by key[i], ties broken by the lower index, so the order is the same on every run.
type TileFlow = { down: Int32Array; order: number[]; acc: ArrayLike<number> };
type Terrain = Pick<World, 'N' | 'nb' | 'he' | 'hm' | 'water' | 'ocean' | 'soil'>;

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

// Every land and lake tile drains to one neighbour (down) on a path to the sea that never climbs above its spill level: a priority flood
// from the sea (Barnes, Lehman and Mulla 2014), with a tiny rise per step so flats and lakes drain toward their outlet.
// order lists the tiles as the flood reached them, so a tile always comes after the tile it drains to.
function drainage({ N, nb, he, water, ocean }: Terrain) {
  const fill = new Float64Array(N),
    down = new Int32Array(N).fill(-1),
    seen = new Uint8Array(N),
    order = [],
    h = minHeap(fill);
  const lakeside = (j: number) => {
    for (let k = 0; k < 6; k++) {
      const l = nb[j * 6 + k];
      if (l >= 0 && water[l] && !ocean[l]) return true;
    }
    return false;
  };
  for (let i = 0; i < N; i++) {
    if (!ocean[i]) continue;
    seen[i] = 1;
    fill[i] = he[i];
    for (let k = 0; k < 6; k++) {
      const j = nb[i * 6 + k];
      if (j >= 0 && !ocean[j]) {
        h.push(i);
        break;
      }
    }
  }
  while (h.size) {
    const i = h.pop();
    for (let k = 0; k < 6; k++) {
      const j = nb[i * 6 + k];
      if (j < 0 || seen[j]) continue;
      seen[j] = 1;
      // below the spill level the flood crosses a flat: a land tile there costs more than lake water, so a course through a lake
      // keeps to the water and does not run out over its shore and back in
      const rise = fill[i] + 1e-7;
      fill[j] = he[j] >= rise ? he[j] : water[j] || !lakeside(j) ? rise : rise + FLAT_LAND;
      down[j] = i;
      order.push(j);
      h.push(j);
    }
  }
  return { down, order };
}

// Whether tile i may be a river's source (the terrain's layers; Kim, 17 Dec 2026): a marsh's peat, or the thin soil of a hillside,
// wooded or not, or bare rock. Wooded hillsides as sources added 2-4% river tiles and cost populous a tenth of its villages (87 -> 79
// over seeds 1-8, 180 x 130); Kim chose that.
const SOURCES: readonly number[] = [SOIL.STONY, SOIL.ROCK, SOIL.PEAT];
// The rivers of a world. t: {N, nb, he, hm, water, ocean, soil} as made by ArchGen.generate; rand: a seeded source of numbers in [0, 1);
// Rivers run wherever the catchment reaches RIVERS.gathers. Returns {river, riverTo, crossing}.
function trace(t: Terrain, rand: () => number, flow?: TileFlow, gathers = RIVERS.gathers, join = false) {
  const { N, nb, hm, water, ocean, soil } = t;
  let down: Int32Array, order: number[], acc: ArrayLike<number>;
  if (flow) ({ down, order, acc } = flow);
  else {
    ({ down, order } = drainage(t));
    // catchment: each tile's own rain (land 0.5 + moisture, lakes 1) plus all that drains through it
    const a = new Float64Array(N);
    for (const i of order) a[i] = water[i] ? 1 : 0.5 + hm[i];
    for (let k = order.length - 1; k >= 0; k--) {
      const i = order[k],
        d = down[i];
      if (!ocean[d]) a[d] += a[i];
    }
    acc = a;
  }
  // steps to the nearest water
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
  const river = new Uint16Array(N),
    riverTo = new Int32Array(N).fill(-1),
    starts = [];
  // a brook traced up from its head stops short of a course already laid beside it, so two rivers do not run side by side
  const besideCourse = (j: number) => {
    for (let k = 0; k < 6; k++) {
      const l = nb[j * 6 + k];
      if (l >= 0 && riverTo[l] >= 0 && !water[l]) return true;
    }
    return false;
  };
  for (const h of heads) {
    let s = h;
    for (let i = h; i >= 0;) {
      if (!water[i] && SOURCES.includes(soil[i]) && wet[i] >= RIVERS.fromWater) s = i;
      let best = -1;
      for (const j of up[i] || []) if (best < 0 || acc[j] > acc[best] || (acc[j] === acc[best] && j < best)) best = j;
      i = best >= 0 && !besideCourse(best) ? best : -1;
    }
    if (riverTo[s] >= 0) continue;
    // the course from s down to water, the sea or another river; with `join`, a course that comes beside another river's land tile
    // (not the next on its own way) turns into it, so two rivers never run side by side
    const path: number[] = [];
    let end = -1;
    for (let i = s; !ocean[i] && riverTo[i] < 0; i = down[i]) {
      path.push(i);
      if (join && !water[i] && path.length > 1) {
        let into = -1;
        for (let k = 0; k < 6; k++) {
          const l = nb[i * 6 + k];
          if (l >= 0 && l !== down[i] && riverTo[l] >= 0 && !water[l] && (into < 0 || acc[l] > acc[into])) into = l;
        }
        if (into >= 0) {
          end = into;
          break;
        }
      }
    }
    let own = 0;
    for (const i of path) if (!water[i]) own++;
    if (own < RIVERS.own && !water[s]) continue; // a lake's outlet runs however short its way to the sea
    for (let k = 0; k < path.length; k++) {
      const i = path[k];
      riverTo[i] = k === path.length - 1 && end >= 0 ? end : down[i];
      if (!water[i]) river[i] = Math.min(65535, Math.max(1, Math.round(acc[i])));
    }
    starts.push(s);
  }
  const crossing = fords(t, rand, river, riverTo, starts);
  // @state w.river: Uint16Array per tile; catchment of a land tile a river runs through (tiles, weighted by moisture), 0 elsewhere
  // @notstock w.river: the generated world
  // @state w.riverTo: Int32Array per tile; next tile down a river's course (river tile, lake on the course, or sea), -1 off every course
  // @notstock w.riverTo: the generated world
  // @state w.crossing: Uint8Array per tile; how a river tile is crossed on foot: 0 not at all, 1 a ford, 2 a bridge (built in play)
  // @notstock w.crossing: ways (the wear of walking, fords and bridges, passage, the ground compiled, a house's gate)
  return { river, riverTo, crossing };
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
export { RIVERS, FORDS, minHeap, drainage, trace };

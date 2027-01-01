// @sys sim/hex [kernel]: hex-grid search, paths and land components, and where a house would close a way or a green in
import { cliffSide, cliffed } from '../world/cliffs.ts';
import type { World } from '../types.ts';
import { hexSteps } from '../world/grid.ts';

// ---- hex helpers ----
// The tiles within maxSteps steps of `from` over tiles `pass` lets in, each with its steps, `from` first and then in the order found
// (a Map, read in that order by its callers). The search marks tiles in typed arrays by a stamp, as stepsTo does; the Map is made once,
// at the end (the speed review of 4 Dec: the Map's lookups during the search were its cost). A search begun inside another's `pass` gets arrays of its own.
let bMark = new Int32Array(0),
  bStamp = 0,
  bDepth = new Int32Array(0),
  bBusy = false;
type Pass = (j: number, i: number, k: number) => boolean;
// The same with no Map: the tiles found, and `depth`, a tile's steps, good until the next search begins. For searches made by the hundred.
function spread(w: World, from: number, maxSteps: number, pass: Pass) {
  const own = !bBusy;
  let mark = bMark,
    depth = bDepth,
    stamp;
  if (own) {
    if (bMark.length < w.N) {
      bMark = mark = new Int32Array(w.N);
      bDepth = depth = new Int32Array(w.N);
      bStamp = 0;
    }
    stamp = ++bStamp;
    bBusy = true;
  } else {
    mark = new Int32Array(w.N);
    depth = new Int32Array(w.N);
    stamp = 1;
  }
  const q = [from];
  try {
    mark[from] = stamp;
    depth[from] = 0;
    for (let h = 0; h < q.length; h++) {
      const i = q[h],
        d = depth[i];
      if (d >= maxSteps) continue;
      for (let k = 0; k < 6; k++) {
        const j = w.nb[i * 6 + k];
        if (j < 0 || mark[j] === stamp || !pass(j, i, k)) continue;
        mark[j] = stamp;
        depth[j] = d + 1;
        q.push(j);
      }
    }
  } finally {
    if (own) bBusy = false;
  }
  return { tiles: q, depth };
}
function bfs(w: World, from: number, maxSteps: number, pass: Pass) {
  const { tiles, depth } = spread(w, from, maxSteps, pass),
    dist = new Map<number, number>();
  for (const t of tiles) dist.set(t, depth[t]);
  return { dist };
}
// Steps from `from` to `to` by the same search as bfs, or -1 beyond maxSteps; it stops once `to` is reached (VB-145: the yearly ties
// searched the whole island from each village).
let mark = new Int32Array(0),
  stamp = 0,
  depth = new Int32Array(0);
function stepsTo(
  w: World,
  from: number,
  to: number,
  maxSteps: number,
  pass: (j: number, i: number, k: number) => boolean,
) {
  if (from === to) return 0;
  if (mark.length < w.N) {
    mark = new Int32Array(w.N);
    depth = new Int32Array(w.N);
    stamp = 0;
  }
  const q = [from];
  stamp++;
  mark[from] = stamp;
  depth[from] = 0;
  for (let h = 0; h < q.length; h++) {
    const i = q[h],
      d = depth[i];
    if (d >= maxSteps) continue;
    for (let k = 0; k < 6; k++) {
      const j = w.nb[i * 6 + k];
      if (j < 0 || mark[j] === stamp || !pass(j, i, k)) continue;
      if (j === to) return d + 1;
      mark[j] = stamp;
      depth[j] = d + 1;
      q.push(j);
    }
  }
  return -1;
}
const land = (w: World) => (j: number) => !w.water[j];
function landComponents(w: World) {
  const id = new Int32Array(w.N).fill(-1),
    size = [];
  for (let s = 0; s < w.N; s++) {
    if (w.water[s] || id[s] >= 0) continue;
    const c = size.length,
      q = [s];
    id[s] = c;
    for (let h = 0; h < q.length; h++)
      for (let k = 0; k < 6; k++) {
        const j = w.nb[q[h] * 6 + k];
        if (j >= 0 && !w.water[j] && id[j] < 0) {
          id[j] = c;
          q.push(j);
        }
      }
    size.push(q.length);
  }
  return { id, size };
}
// ---- where a house may stand (VB-402): no route crosses a house (sim/routes), so it may close neither a way nor the green in ----
// Would a house on tile t shut land off? No route crosses a house (sim/routes, VB-402), so a house may not stand where it would close
// a way: true when t would have no open tile beside it, when it would take the last open tile beside a house next to it, or when the
// open tiles round it would no longer reach each other going round it (looked for within CUT_REACH steps, so a long way round counts
// as none). No step crosses a cliff (world/cliffs), so tiles side by side with one between them count as apart. shut(j): no route
// crosses j (off the map, water, a house); house(j): a house stands on j.
const CUT_REACH = 10;
function cutsOff(w: World, t: number, shut: (j: number) => boolean, house: (j: number) => boolean) {
  const open = [];
  for (let k = 0; k < 6; k++) {
    const j = w.nb[t * 6 + k];
    if (j < 0) continue;
    if (!shut(j)) {
      if (!cliffSide(w, t, k)) open.push(k);
      continue;
    }
    if (!house(j)) continue;
    let left = 0;
    for (let q = 0; q < 6; q++) {
      const n = w.nb[j * 6 + q];
      if (n >= 0 && n !== t && !shut(n) && !cliffSide(w, j, q)) left++;
    }
    if (!left) return true;
  }
  if (!open.length) return true;
  let arcs = 0;
  for (const k of open) if (!open.includes((k + 1) % 6)) arcs++;
  // open tiles side by side reach each other, unless a cliff parts them
  if (arcs < 2 && !open.some((k) => cliffed(w, w.nb[t * 6 + k]))) return false;
  const { dist } = bfs(
    w,
    w.nb[t * 6 + open[0]],
    CUT_REACH,
    (j, i, k) => j !== t && !shut(j) && !(i >= 0 && cliffSide(w, i, k)),
  );
  return open.some((k) => !dist.has(w.nb[t * 6 + k]));
}
// Would a house on tile t close the green at `center` in? The green keeps ways out on every side (Kim, VB-402): of the six tiles round
// it at most GREEN_HOUSES bear a house, and never two side by side. True when t is one of the six and breaks that.
const GREEN_HOUSES = 3;
function rimFull(w: World, center: number, t: number, house: (j: number) => boolean) {
  let at = -1,
    n = 0;
  for (let k = 0; k < 6; k++) {
    const j = w.nb[center * 6 + k];
    if (j === t) at = k;
    else if (j >= 0 && house(j)) n++;
  }
  if (at < 0) return false;
  const side = (d: number) => {
    const j = w.nb[center * 6 + ((at + d) % 6)];
    return j >= 0 && house(j);
  };
  return n >= GREEN_HOUSES || side(1) || side(5);
}
export { bfs, spread, stepsTo, land, hexSteps, landComponents, cutsOff, rimFull };

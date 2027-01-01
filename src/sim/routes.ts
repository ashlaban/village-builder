// @sys sim/routes [kernel]: least-cost path searches and the daily invalidation of the run's bounded route cache, which keeps the routes no
import type { State, World } from '../types.ts';
import * as VB from '../vb.ts';
import { SPEED } from './rules.ts';
import { axialOf, colOf, hexSteps, rowOf } from '../world/grid.ts';
import { cliffSide } from '../world/cliffs.ts';
import type { Steps } from './walking.ts';
import { landsApart } from './lands.ts';
import * as M_sim_walking from './walking.ts';
import {
  through,
  gateMiss,
  stepCost,
  chosen,
  invalidateReach,
  recost,
  stepsOf,
  withGround,
  PATHS,
  DISCOMFORT,
} from './walking.ts';
// changed tile could have touched
// @state st.pathCache @cache, st.routeKept @cache, st.routeCosts @cache: described with the fresh state (sim/scenarios); written here
// @state st.routeDirty, st.routeFallbacks: described with the fresh state (sim/scenarios); written here

// @tunable ROUTE: the route search's bounds and its cache
// hours: the longest walk the villages' table and a pawn's route search reach (design.md, The journey scale: 67 hours, the far side of
// the medium island; VB-444's plan, section 6); reach: the same bound in meadow steps, hours x SPEED (536), the dearest route searched
// for (beyond it a pawn walks straight); minStep: the cheapest step there is, a lane over meadow. cacheMax: entries, first in first
// out; the cache is emptied each day a tile changes cost (VB-236), and the most it held over 48 days after the first emptying was
// 4,028 at medium-ref and 2,779 at small-y40: twice the larger, for a run of quiet days.
// keepDays: the emptyings a route searched is set aside for, to be taken back if untouched (VB-1563): a bound on the log and on what
// is set aside; it changes only how many searches are saved (16: tried at 1, 4, 8, 16 and 48, populous small, seed 7, task notes).
// wade: the hours of a step through water by one who stands in it, caught by the thaw on ice that bore it (Kim, 12 Dec 2026: wade ashore,
// slow and costly; no teleport)
const ROUTE = { cacheMax: 8000, hours: 67, reach: 67 * SPEED, minStep: 1 / PATHS.speed[3], keepDays: 16, wade: 2 };

const STRAIGHT = 1e-3; // see findRoute: what a tile's width off the straight line adds to a tile's key, in steps
// ---- the search: A* (Hart, Nilsson and Raphael 1968) with the hex distance times the cheapest step as the bound ----
// Scratch arrays per world, reused by every search: g (cost so far), prev, and the search that last touched each tile (mark).
const scratch = new WeakMap();
function buffers(w: World) {
  let s = scratch.get(w);
  if (!s) {
    s = {
      g: new Float64Array(w.N),
      prev: new Int32Array(w.N),
      mark: new Uint32Array(w.N),
      shut: new Uint32Array(w.N),
      tgt: new Uint32Array(w.N),
      time: new Float64Array(w.N),
      bound: new Float64Array(w.N),
      run: 0,
      open: null as Heap | null,
    };
    scratch.set(w, s);
  }
  return s;
}
// A binary heap of tiles by key, in two typed arrays grown by doubling; the lower key first, ties by the lower tile index. Typed, so that
// a key or a tile is never boxed: plain arrays of numbers made a heap number at every pop (the searches' largest garbage, 10 Dec 2026).
// The order is the plain arrays' to the bit (keys are doubles either way), so every route found is the same.
class Heap {
  k = new Float64Array(256);
  n = new Int32Array(256);
  size = 0;
  clear() {
    this.size = 0;
  }
  // twice the room, the entries kept
  grow() {
    const k = new Float64Array(this.k.length * 2),
      n = new Int32Array(this.n.length * 2);
    k.set(this.k);
    n.set(this.n);
    this.k = k;
    this.n = n;
  }
  push(key: number, tile: number) {
    if (this.size === this.n.length) this.grow();
    const { k, n } = this;
    let c = this.size++;
    while (c > 0) {
      const p = (c - 1) >> 1,
        kp = k[p];
      if (!(key < kp || (key === kp && tile < n[p]))) break;
      k[c] = kp;
      n[c] = n[p];
      c = p;
    }
    k[c] = key;
    n[c] = tile;
  }
  pop() {
    const { k, n } = this,
      top = n[0],
      size = --this.size;
    if (size <= 0) return top;
    const lk = k[size],
      ln = n[size];
    let c = 0;
    for (;;) {
      const l = 2 * c + 1,
        r = l + 1;
      if (l >= size) break;
      let m = l,
        km = k[l];
      if (r < size) {
        const kr = k[r];
        if (kr < km || (kr === km && n[r] < n[l])) {
          m = r;
          km = kr;
        }
      }
      if (!(km < lk || (km === lk && n[m] < ln))) break;
      k[c] = km;
      n[c] = n[m];
      c = m;
    }
    k[c] = lk;
    n[c] = ln;
    return top;
  }
}
const heap = () => new Heap();
VB.counter('routeSearch', 'A* searches started');
VB.counter('routeApart', 'Searches answered "none" at once, the two tiles on lands no open step joins (sim/lands)');
VB.counter('routeExpand', 'Tiles removed from the A* heap (including duplicates)');
// The route a search found to `to`, from its start; its choice cost is noted.
function arrived(S: ReturnType<typeof buffers>, to: number) {
  const p = [to];
  for (let j = S.prev[to]; j >= 0; j = S.prev[j]) p.push(j);
  S.found = S.g[to]; // the route's key at the goal, its choice cost: what bounds the tiles this search popped (kept, below)
  return p.reverse();
}
// findRoute for a walker on the compiled ground (sim/walking stepsOf): the same search over the same costs, made in the same order so that
// every sum is the same to the bit, but with a tile's cost, footing, crop and slopes read from tables, and its bound worked out once.
function findByGround(w: World, T: Steps, from: number, to: number, maxCost: number, cls: number) {
  if (landsApart(w, T, from, to)) {
    VB.count.routeApart++;
    return null;
  }
  const S = buffers(w),
    { g, prev, mark, shut, time, bound } = S,
    { nb, dev } = w,
    { cost, ice, foot, crop, slope } = T,
    run = ++S.run,
    open = S.open || (S.open = heap()),
    k = DISCOMFORT.weight * DISCOMFORT.load[cls],
    h = ahead(w, from, to);
  let expanded = 0;
  g[from] = time[from] = 0;
  prev[from] = -1;
  mark[from] = run;
  open.clear();
  open.push(h(from), from);
  while (open.size) {
    const i = open.pop();
    expanded++;
    if (shut[i] === run) continue;
    shut[i] = run;
    if (i === to) {
      VB.count.routeExpand += expanded;
      return arrived(S, to);
    }
    const ci = cost[i] < Infinity ? cost[i] : 1,
      home = dev && dev[i] === 3;
    for (let d = 0; d < 6; d++) {
      const j = nb[i * 6 + d],
        rise = slope[i * 6 + d];
      if (rise === Infinity || shut[j] === run || (j !== to && !(cost[j] < Infinity))) continue;
      if ((home || (dev && dev[j] === 3)) && gateMiss(w, i, j)) continue;
      const t = ((ci + (cost[j] < Infinity ? cost[j] : 1)) / 2) * (ice[i] && ice[j] ? 1 : rise),
        tj = time[i] + t,
        n = crop[i] + crop[j],
        gj =
          g[i] + (k ? t * (1 + (k * (foot[i] + foot[j])) / 2) : t) + (n / 2) * DISCOMFORT.crop * DISCOMFORT.load[cls];
      if (tj > maxCost || (mark[j] === run && gj >= g[j])) continue;
      if (mark[j] !== run) bound[j] = h(j);
      g[j] = gj;
      time[j] = tj;
      prev[j] = i;
      mark[j] = run;
      open.push(gj + bound[j], j);
    }
  }
  VB.count.routeExpand += expanded;
  return null;
}
// The route from `from` to `to` a walker of load class `cls` (sim/walking DISCOMFORT.load: 0 unladen, 1 on the back, 2 with a cart)
// chooses, both ends included, or null when every route takes more than maxCost. It is the one least costly to choose (choiceCost:
// its time weighed with its discomfort, VB-448), which with DISCOMFORT.weight 0 is the quickest; maxCost bounds its time, as before,
// so that what is in reach does not move with the weight (a route is pruned by its time on the way the choice took to each tile).
// The two ends may be closed tiles (a pawn stands where it stands; a job's site is where it is); every tile between is passable.
// A route begun in water no ice bears now (a pawn caught on the ice by the thaw, seed 2 of 12 Dec 2026: it stood there all spring and
// starved) wades: from water to water at ROUTE.wade a step, until it reaches land, where the ground's rules hold again. With `wade`, a
// pawn cut off from home by the thaw (wadeHome; Kim, 12 Dec 2026: only when cut off) wades any water no ice bears, at ROUTE.wade a step.
// `step` is a step's time: stepCost, the ground as it stands, or sim/walking's trailStep for the route a trail would take (VB-447: a
// wooded tile at a path's cost; its least step is a path's, above minStep, so the bound holds).
// A step from i into water j no ice bears, as a wader takes it: with `wade` (cut off) any; else only on a route begun in such water, from
// water to water.
const wading = (w: World, from: number, i: number, j: number, wade: boolean) =>
  w.water[j] === 1 &&
  !through(w, j) &&
  (wade || (w.water[from] === 1 && w.water[i] === 1 && !through(w, from) && !through(w, i)));
// A search's guess of what is left from a tile to `to`, with its tie-break towards the straight line from `from`.
function ahead(w: World, from: number, to: number) {
  // Among routes that cost the same (on open ground there are many: every staircase between two tiles), the one nearest the straight
  // line is taken, as people walk: STRAIGHT of a step for each tile's width a tile lies off the line is added to its key, far below
  // any difference in cost. So the trips between two places wear one line, not a fan of them, and the ways look like ways (VB-402).
  const flat = !!w.hx,
    fx = flat ? w.hx[from] : 0,
    fy = flat ? w.hy[from] : 0,
    lx = flat ? w.hx[to] - fx : 0,
    ly = flat ? w.hy[to] - fy : 0;
  const off = flat ? STRAIGHT / ((Math.hypot(lx, ly) || 1) * w.HW) : 0; // a world with no tile centres (a test's bare grid) has no line
  return (i: number) =>
    hexSteps(w, i, to) * ROUTE.minStep + (flat ? Math.abs((w.hx[i] - fx) * ly - (w.hy[i] - fy) * lx) * off : 0);
}
function findRoute(w: World, from: number, to: number, maxCost = ROUTE.reach, cls = 0, step = stepCost, wade = false) {
  if (from === to) return [from];
  VB.count.routeSearch++;
  // a walker's search on the compiled ground, all but a few of them: the same routes, by the steps kept
  if (step === stepCost && !wade && !(w.water[from] && !through(w, from))) {
    const T = stepsOf(w);
    if (T) return findByGround(w, T, from, to, maxCost, cls);
  }
  let expanded = 0;
  const S = buffers(w),
    { g, prev, mark, shut, time } = S,
    run = ++S.run,
    open = S.open || (S.open = heap()),
    k = DISCOMFORT.weight * DISCOMFORT.load[cls];
  const h = ahead(w, from, to);
  g[from] = 0;
  time[from] = 0;
  prev[from] = -1;
  mark[from] = run;
  open.clear();
  open.push(h(from), from);
  while (open.size) {
    const i = open.pop();
    expanded++;
    if (shut[i] === run) continue;
    shut[i] = run;
    if (i === to) {
      VB.count.routeExpand += expanded;
      return arrived(S, to);
    }
    const ti = time[i],
      gi = g[i];
    for (let d = 0; d < 6; d++) {
      const j = w.nb[i * 6 + d];
      const wet = j >= 0 && wading(w, from, i, j, wade);
      // a house's gate (VB-1951); no step over a cliff, waded or walked (world/cliffs)
      if (
        j < 0 ||
        shut[j] === run ||
        cliffSide(w, i, d) ||
        (!wet && ((j !== to && !through(w, j)) || gateMiss(w, i, j)))
      )
        continue;
      const t = wet ? ROUTE.wade : step(w, i, j),
        tj = ti + t,
        gj = gi + chosen(w, i, j, t, cls);
      if (tj > maxCost || (mark[j] === run && gj >= g[j])) continue;
      g[j] = gj;
      time[j] = tj;
      prev[j] = i;
      mark[j] = run;
      open.push(gj + h(j), j);
    }
  }
  VB.count.routeExpand += expanded;
  return null;
}
VB.counter(
  'reachSettled',
  'Tiles settled by the searches of the walking hours between villages (sim/routes reachCosts, VB-286)',
);
// fn() on the summer's ground, for a world no run has compiled yet (an archipelago being settled): what tileCost answers there.
const onSummer = <T>(w: World, fn: () => T) => withGround(w, new Uint8Array(w.N), fn);
// fn() on the ground as it stands, or on the summer's before a run has compiled it: for several searches together, which would each
// compile the whole map anew.
const onGround = <T>(w: World, fn: () => T) => (stepsOf(w) ? fn() : onSummer(w, fn));
// The tiles sought by search `run` marked with it in tgt: how many there are, each counted once.
function markTargets(tgt: Uint32Array, run: number, targets: number[]) {
  let n = 0;
  for (const t of targets)
    if (tgt[t] !== run) {
      tgt[t] = run;
      n++;
    }
  return n;
}
// The search S begun from the tiles `from`, each at no cost and nearest to itself in `by`.
function startFrom(S: ReturnType<typeof buffers>, from: number[], by: Int32Array | null) {
  const { g, time, mark, run } = S,
    open = S.open!;
  open.clear();
  for (const i of from) {
    g[i] = 0;
    time[i] = 0;
    mark[i] = run;
    if (by) by[i] = i;
    open.push(0, i);
  }
}
// The time of the route chosen (findRoute's, unladen) from tile `from` to each of the tiles `targets` (a list), by one Dijkstra search
// over passable tiles on the choice cost: the time to
// targets[i] goes to out[i], or null when it lies beyond maxCost or cannot be reached. The search stops at maxCost, or once every target is
// settled. As in findRoute, `from` and the targets may be closed tiles (a closed target is reached, never walked through). It reuses the
// world's scratch buffers and one heap, and allocates nothing per tile; the tiles it settles are counted in VB.count.reachSettled.
// `from` may be a list of places: each target's time is then from the place whose way to it is chosen, the nearest, and `by`, if given,
// holds that place for every tile reached (the Nearest village overlay, page/nearest).
// The costs are findRoute + routeCost's, to rounding (the sums are made the same way, from `from`). The steps are read from the tables
// kept (sim/walking stepsOf), as findByGround reads them.
// @reads w.ground: the tables stepsOf answers with, read at every step of the search's inner loop, here and in trailReach
function reachCosts(
  w: World,
  from: number | number[],
  maxCost: number,
  targets: number[],
  out: (number | null)[] = new Array(targets.length),
  by: Int32Array | null = null,
): (number | null)[] {
  const T = stepsOf(w);
  if (!T) return onSummer(w, () => reachCosts(w, from, maxCost, targets, out, by));
  const S = buffers(w),
    { g, mark, shut, tgt, time } = S,
    { nb, dev } = w,
    { cost, ice, foot, crop, slope } = T,
    run = ++S.run,
    open = S.open || (S.open = heap()),
    k = DISCOMFORT.weight * DISCOMFORT.load[0];
  let left = markTargets(tgt, run, targets),
    settled = 0;
  startFrom(S, typeof from === 'number' ? [from] : from, by);
  while (open.size && left > 0) {
    const i = open.pop();
    if (shut[i] === run) continue;
    shut[i] = run;
    settled++;
    if (tgt[i] === run) {
      if (--left === 0) break;
      if (g[i] > 0 && !(cost[i] < Infinity)) continue; // a place walked from may be closed: its cost is 0, and no other tile's
    }
    const ci = cost[i] < Infinity ? cost[i] : 1,
      home = dev && dev[i] === 3;
    for (let d = 0; d < 6; d++) {
      const j = nb[i * 6 + d],
        rise = slope[i * 6 + d];
      if (rise === Infinity || shut[j] === run || (tgt[j] !== run && !(cost[j] < Infinity))) continue;
      if ((home || (dev && dev[j] === 3)) && gateMiss(w, i, j)) continue;
      // chosen as findRoute chooses (its time weighed with discomfort, the standing crop added), bounded and reported by its time
      const t = ((ci + (cost[j] < Infinity ? cost[j] : 1)) / 2) * (ice[i] && ice[j] ? 1 : rise),
        tj = time[i] + t,
        gj =
          g[i] +
          (k ? t * (1 + (k * (foot[i] + foot[j])) / 2) : t) +
          ((crop[i] + crop[j]) / 2) * DISCOMFORT.crop * DISCOMFORT.load[0];
      if (tj > maxCost || (mark[j] === run && gj >= g[j])) continue;
      g[j] = gj;
      time[j] = tj;
      mark[j] = run;
      if (by) by[j] = by[i];
      open.push(gj, j);
    }
  }
  VB.count.reachSettled += settled;
  for (let i = 0; i < targets.length; i++) out[i] = shut[targets[i]] === run ? time[targets[i]] : null;
  return out;
}
VB.counter(
  'settleReach',
  "Tiles settled by a crowded village's search for new land within SETTLE.hours along a trail, one a round where someone " +
    'leads (sim/routes trailReach, VB-786)',
);
// The cost from tile `from` to every passable tile within maxCost along a trail (VB-786; sim/walking trailStep: a wooded tile with no
// path at a path's cost), by one bounded Dijkstra search as reachCosts's: a Map of tile to cost, `from` at 0, in the order settled. A
// house is reached, never walked through. The steps are read from the tables kept, as reachCosts's. Reuses the world's scratch buffers
// and heap; the tiles it settles are counted in VB.count.settleReach (one search a crowded village where someone leads, at its moving
// round: sim/settle).
function trailReach(w: World, from: number, maxCost: number): Map<number, number> {
  const T = stepsOf(w);
  if (!T) return onSummer(w, () => trailReach(w, from, maxCost));
  const S = buffers(w),
    { g, mark, shut } = S,
    { nb, dev } = w,
    { cost, ice, trail, slope } = T,
    run = ++S.run,
    open = S.open || (S.open = heap()),
    out = new Map<number, number>();
  open.clear();
  g[from] = 0;
  mark[from] = run;
  open.push(0, from);
  while (open.size) {
    const i = open.pop();
    if (shut[i] === run) continue;
    shut[i] = run;
    out.set(i, g[i]);
    if (i !== from && !(cost[i] < Infinity)) continue;
    const ci = trail[i] || (cost[i] < Infinity ? cost[i] : 1),
      home = dev && dev[i] === 3;
    for (let d = 0; d < 6; d++) {
      const j = nb[i * 6 + d],
        rise = slope[i * 6 + d];
      if (rise === Infinity || shut[j] === run) continue;
      const house = dev && dev[j] === 3;
      if (!(cost[j] < Infinity || house) || ((home || house) && gateMiss(w, i, j))) continue;
      const cj = trail[j] || (cost[j] < Infinity ? cost[j] : 1),
        gj = g[i] + ((ci + cj) / 2) * (ice[i] && ice[j] ? 1 : rise);
      if (gj > maxCost || (mark[j] === run && gj >= g[j])) continue;
      g[j] = gj;
      mark[j] = run;
      open.push(gj, j);
    }
  }
  VB.count.settleReach += out.size;
  return out;
}
// Cost of a route (a list of neighbouring tiles), by the costs in force now.
function routeCost(w: World, p: number[]) {
  let c = 0;
  for (let s = 1; s < p.length; s++) c += stepCost(w, p[s - 1], p[s]);
  return c;
}

VB.counter('routeEvict', 'Cached routes evicted to enforce the bound (including legacy loads)');
// ---- the cache: bounded, first in first out in Map order (oldest first), emptied each day a tile changed; the way back is the way there, reversed ----
// Also used on load: pre-VB-198 saves may hold more entries than the current bound.
function trimRoutes(st: State) {
  while (st.pathCache.size > ROUTE.cacheMax) {
    const k = st.pathCache.keys().next().value;
    st.pathCache.delete(k);
    costs(st).delete(k);
    VB.count.routeEvict++;
  }
}
// ---- the routes kept over the day's emptying (VB-1563) ----
// A* pops only tiles whose key, the cost so far plus the bound to the goal, is at most the goal's own key, the route's choice cost C
// (the heap's order is total: keys, then tile indexes). A tile t's key is at least (hexSteps(from, t) + hexSteps(t, to)) x minStep,
// whatever the ground costs, since no step costs less. So when every tile changed since a route was searched has that bound above C,
// no changed tile was popped then nor would be now, and a search now pops the same tiles in the same order: it finds the same route.
// At the day's emptying the routes searched are set aside (st.routeKept), with the tiles changed that day (its log, one list an
// emptying, for ROUTE.keepDays emptyings); a route set aside is taken back into the cache the first time it is asked for, once the test
// has passed against every tile changed since its day (the log from there, and st.routeDirty): what is taken is what the search would
// find, so nothing a walker does changes, only the searches saved. It is tested only when asked for: a test of every route set aside
// at each emptying cost what it saved. A route from the way back reversed, a fallback, and a route from before a load (its cost not
// known) are not set aside. st.routeKept and st.routeCosts are derived, not saved (sim/saves DERIVED): a run loaded searches again, and
// finds the same routes.
const costs = (st: State) => st.routeCosts || (st.routeCosts = new Map());
// Made afresh in a run loaded, it takes in the tiles changed earlier that day, which are saved (st.routeDirty): changed again, they are
// not noted anew (costChanged).
function kept(st: State) {
  if (st.routeKept) return st.routeKept;
  const today = new Map<number, number[]>();
  for (const t of st.routeDirty) note(today, st.w, t);
  return (st.routeKept = { routes: new Map(), log: [], today, epoch: 0 });
}
// The changed tiles, by cell of CELL x CELL tiles: a Map of cell to its tiles' axial coordinates, q and r in turn (sim/hex hexSteps's),
// so that a route is tested only against the tiles changed near it, and the test grows with the routes, not with the island's changes.
const CELL = 16;
function note(cells: Map<number, number[]>, w: World, t: number) {
  const y = rowOf(w, t),
    c = (y >> 4) * ((w.COLS + CELL - 1) >> 4) + (colOf(w, t) >> 4),
    a = cells.get(c);
  if (a) a.push(axialOf(w, t), y);
  else cells.set(c, [axialOf(w, t), y]);
}
// Whether the route p, of choice cost c, is untouched by the changed tiles `cells` (above) of world w: the bound above,
// with a margin for rounding, in twice hexSteps so as to stay in integers. A tile within the bound is at most R = r2 / 2 steps from
// either end, so within R rows of both and 1.5 R + 1 columns (offset rows shift by half a tile a row): only those cells are read.
const LO2 = 2 / ROUTE.minStep;
VB.counter(
  'routeCheck',
  'Changed tiles and cells read in testing a route set aside before it is taken back (sim/routes untouched, VB-1563)',
);
function untouched(w: World, p: number[], c: number, cells: Map<number, number[]>) {
  if (!cells.size) return true;
  const from = p[0],
    to = p[p.length - 1],
    cols = w.COLS,
    fy = rowOf(w, from),
    ty = rowOf(w, to),
    fx = colOf(w, from),
    tx = colOf(w, to),
    fq = axialOf(w, from),
    tq = axialOf(w, to),
    r2 = (c * (1 + 1e-9) + 1e-9) * LO2,
    R = Math.ceil(r2 / 2),
    X = Math.ceil(1.5 * R) + 1,
    cw = (cols + CELL - 1) >> 4,
    y0 = Math.max(0, Math.max(fy, ty) - R) >> 4,
    y1 = (Math.min(fy, ty) + R) >> 4,
    x0 = Math.max(0, Math.max(fx, tx) - X) >> 4,
    x1 = Math.min(cols - 1, Math.min(fx, tx) + X) >> 4;
  const near = (at: number[]) => {
    VB.count.routeCheck += at.length >> 1;
    for (let k = 0; k < at.length; k += 2) {
      const aq = fq - at[k],
        ar = fy - at[k + 1],
        bq = at[k] - tq,
        br = at[k + 1] - ty;
      if (Math.abs(aq) + Math.abs(ar) + Math.abs(aq + ar) + Math.abs(bq) + Math.abs(br) + Math.abs(bq + br) <= r2)
        return true;
    }
    return false;
  };
  if (y1 < y0 || x1 < x0) return true;
  if ((y1 - y0 + 1) * (x1 - x0 + 1) > cells.size) {
    // fewer cells changed than the box holds: read those
    for (const [cell, at] of cells) {
      const cy = (cell / cw) | 0,
        cx = cell - cy * cw;
      VB.count.routeCheck++;
      if (cy >= y0 && cy <= y1 && cx >= x0 && cx <= x1 && near(at)) return false;
    }
    return true;
  }
  for (let cy = y0; cy <= y1; cy++)
    for (let cx = x0; cx <= x1; cx++) {
      VB.count.routeCheck++;
      const at = cells.get(cy * cw + cx);
      if (at && near(at)) return false;
    }
  return true;
}
VB.counter(
  'routeHit',
  'Routes served from the cache, in either direction, or taken back from the routes set aside at its emptying (VB-1563)',
);
// The route under key k set aside at an emptying, taken into the cache if untouched since, or null. Its entry: [path, cost, epoch],
// the epoch the emptying's number; the log holds the emptyings from epoch - log.length + 1 to epoch, and `today` the tiles changed
// since the last (st.routeDirty, by cell).
function takeKept(st: State, k: number) {
  const K = st.routeKept,
    e = K && K.routes.get(k);
  if (!e) return null;
  K.routes.delete(k);
  const first = K.epoch - K.log.length + 1;
  if (e[2] < first) return null;
  for (let i = e[2] - first; i < K.log.length; i++) if (!untouched(st.w, e[0], e[1], K.log[i])) return null;
  if (!untouched(st.w, e[0], e[1], K.today)) return null;
  VB.count.routeHit++;
  costs(st).set(k, e[1]);
  return e[0];
}
// A route just searched for: its cost noted, so that it can be set aside.
function searched(st: State, k: number, p: number[]) {
  if (p.length > 1) costs(st).set(k, buffers(st.w).found);
}
VB.counter(
  'routeStraight',
  'Walks given a straight line for want of a route (sim/routes route): nothing teleports, so the count stays 0 (VB-1688)',
);
// The route a walker of load class `cls` takes (findRoute), from the cache: keyed by the class as well while discomfort weighs (VB-448),
// so a laden walk and an unladen one between the same tiles are two entries under the one bound (the standing crop weighs by load, so
// the classes are kept apart at weight 0 too).
function route(st: State, from: number, to: number, cls = 0) {
  const c = cls, // the standing crop weighs by load even at weight 0 (DISCOMFORT.crop)
    N = st.w.N,
    o = c * N * N,
    k = o + from * N + to;
  let p = st.pathCache.get(k);
  if (p) {
    VB.count.routeHit++;
    return p;
  }
  const bk = o + to * N + from,
    back = st.pathCache.get(bk);
  if (back && back[0] === to) {
    VB.count.routeHit++;
    p = back.slice().reverse();
  } else if (!(p = takeKept(st, k))) {
    p = findRoute(st.w, from, to, ROUTE.reach, c);
    if (!p) {
      p = [to];
      st.routeFallbacks++;
      VB.count.routeStraight++; // a teleport through closed ground: none should ever be walked (VB-1688; tests/invariants.js)
    } else searched(st, k, p);
  }
  st.pathCache.set(k, p);
  trimRoutes(st);
  return p;
}
// Whether a pawn can walk from tile `from` to `to` by land within ROUTE.reach (VB-436): asked before an act sends it there, so that it
// never walks a fallback's straight line. A route found is kept in the cache, which the walk then reads; none found is not kept and not
// counted as a fallback (st.routeFallbacks counts walks, not questions).
function hasRoute(st: State, from: number, to: number) {
  if (from === to) return true;
  const N = st.w.N,
    p = st.pathCache.get(from * N + to);
  if (p) return p[0] === from;
  const back = st.pathCache.get(to * N + from);
  if (back) return back[0] === to;
  const k = from * N + to;
  let found = takeKept(st, k);
  if (!found) {
    const m = lastAsked(st, from, to);
    if (m) {
      VB.count.routeAskedTwice++;
      found = m.path;
      if (found.length > 1) costs(st).set(k, m.cost);
    } else {
      if (noRoute(st).has(k)) {
        VB.count.routeNoneKnown++;
        return false;
      }
      found = findRoute(st.w, from, to);
      if (!found) {
        noRoute(st).add(k);
        return false;
      }
      searched(st, k, found);
    }
  }
  st.pathCache.set(k, found);
  trimRoutes(st);
  return true;
}
// The pairs of tiles (from * N + to) hasRoute found no route between since the ground last changed (Extended checks, 10 Dec: populous
// small seed 3 spent its 26th year asking again, each six-minute step, for the same few unreachable sites, ~20x the day's time). Emptied
// whenever a tile's cost changes (costChanged) or the ground does (groundChanged), so it answers exactly as a new search would: not
// saved, and nothing decided depends on whether it is full.
const NO_ROUTE = new WeakMap<State, Set<number>>(); // lint-allow: derived, emptied on every change of ground
VB.counter(
  'routeNoneKnown',
  'Route questions answered "none" from the pairs found unreachable since the ground last changed (sim/routes)',
);
function noRoute(st: State) {
  let s = NO_ROUTE.get(st);
  if (!s) NO_ROUTE.set(st, (s = new Set()));
  return s;
}
// Whether a walk from `from` to `to` has a way by land, asked by a verb's check or a refusal (VB-329): the cache is read, and a search
// made is not kept, so it changes no state (a check must not). A route set aside (takeKept) is not taken: that is a change.
function canWalk(st: State, from: number, to: number) {
  if (from === to) return true;
  const N = st.w.N,
    p = st.pathCache.get(from * N + to) || st.pathCache.get(to * N + from);
  if (p) return p.length > 1 || p[0] !== to;
  const found = lookedAt(st, from, to);
  if (found.path) ASKED.set(st, { tick: st.tick, from, to, path: found.path, cost: found.cost });
  return !!found.path;
}
// The routes searched for a question alone (canWalk, routeHours), kept until the ground next changes, as NO_ROUTE's pairs are: the plan
// strip, the alerts and the marks on the land ask for the same few walks some twenty times a drawing (Kim, 26 Dec 2026), and a long one
// takes 2 ms. It answers as a new search would, and is not saved. cost: the route's choice cost (buffers found), for ASKED.
type Looked = { path: number[] | null; cost: number };
const LOOKED = new WeakMap<State, Map<number, Looked>>(), // lint-allow: derived, emptied on every change of ground
  LOOKED_MAX = 2000; // kept at most: then begun anew
function lookedAt(st: State, from: number, to: number): Looked {
  let m = LOOKED.get(st);
  if (!m || m.size >= LOOKED_MAX) LOOKED.set(st, (m = new Map()));
  const k = from * st.w.N + to;
  let r = m.get(k);
  if (!r) {
    const path = findRoute(st.w, from, to);
    m.set(k, (r = { path, cost: path ? buffers(st.w).found : 0 }));
  }
  return r;
}
// The last route a check searched for and did not keep (Kim, 4 Dec: a costly question is answered once, for the head, the check and the
// act alike, outside the save): the act that follows in the same step (sim/commands issue: the check, then the run) takes it in place of
// a second search. One a run, and only in the step it was found: nothing can have changed the ground between a check and its run.
const ASKED = new WeakMap<State, { tick: number; from: number; to: number; path: number[]; cost: number }>(); // lint-allow: derived, a step's
VB.counter(
  'routeAskedTwice',
  "Routes a check searched for, taken by its act in place of a second search (sim/routes, Kim's 4 Dec)",
);
function lastAsked(st: State, from: number, to: number) {
  const m = ASKED.get(st);
  if (!m || m.tick !== st.tick || m.from !== from || m.to !== to) return null;
  ASKED.delete(st);
  return m;
}
// Whether tile `to` is reached from `from` by land on the summer's ground, the ice of winter no part of it (VB-329; Kim, 29 Nov: a new
// field's site is chosen where it can be walked to all year), within ROUTE.reach steps: sim/walking's search, which changes no state.
const byLandAllYear = (st: State, from: number, to: number) => M_sim_walking.summerReach(st.w, from, to, ROUTE.reach);
// A pawn cut off from home by the thaw wades (Kim, 12 Dec 2026: only when cut off, slow and costly; no teleport): with no dry route from
// `from` to `to`, the route through water no ice bears (findRoute's `wade`), put in the cache for the walk to read. The number of its wet
// steps: 0 where a dry route is, or none at all. Its walker takes it out again as it sets out (forgetWade).
function wadeHome(st: State, from: number, to: number) {
  if (from === to || hasRoute(st, from, to)) return 0;
  const p = findRoute(st.w, from, to, ROUTE.reach, 0, stepCost, true);
  if (!p) return 0;
  for (const k of wadeKeys(st, from, to)) st.pathCache.set(k, p);
  trimRoutes(st);
  return p.filter((t) => st.w.water[t] === 1 && !through(st.w, t)).length;
}
// The keys (route's) a wading route is put under: every load class's, since a wader may carry a load.
const wadeKeys = (st: State, from: number, to: number) => {
  const N = st.w.N;
  return [0, 1, 2].map((c) => c * N * N + from * N + to);
};
// The wading route from `from` to `to` is taken out of the cache: left there, it would be read as a way by land.
function forgetWade(st: State, from: number, to: number) {
  for (const k of wadeKeys(st, from, to)) st.pathCache.delete(k);
}
// A walk refused for want of a route: counted (VB-329).
const refused = (st: State) => st.routeFallbacks++;
// A tile whose walking cost changed (a felled wood turned meadow, a path that reached another stage): the cache is emptied at the end of
// the day. Dropping only the routes the tile could change took as long as the searches it saved (VB-236): the late fixtures change a
// tile on nearly every day, and the cache refills with a tenth of the routes held.
const costChanged = (st: State, tile: number) => {
  if (!st.routeDirty.has(tile)) note(kept(st).today, st.w, tile);
  st.routeDirty.add(tile);
  ASKED.delete(st); // a check's route is not taken across a change of ground
  NO_ROUTE.delete(st);
  LOOKED.delete(st);
  recost(st.w, tile); // the compiled ground (sim/walking, VB-808)
  invalidateReach(st.w, tile);
};
VB.counter('routeRefresh', 'Cached routes tested for invalidation');
// The ground of a band changed with the season (VB-808: a winter's date, sim/climate): the routes cached are emptied now, not at the
// day's end, and none set aside is taken back (thousands of tiles changed at once).
function groundChanged(st: State) {
  ASKED.delete(st);
  NO_ROUTE.delete(st);
  LOOKED.delete(st);
  VB.count.routeRefresh += st.pathCache.size;
  st.pathCache.clear();
  st.routeCosts = null;
  st.routeKept = null;
  st.routeDirty.clear();
}
// Once a game day: when any tile changed cost, empty the cache (the straight-walk fallbacks with it), setting aside the routes searched
// (above), newest last, with the day's changed tiles in the log; at most ROUTE.cacheMax routes, and none older than the log, the oldest
// dropped first.
function refreshRoutes(st: State) {
  if (!st.routeDirty.size) return;
  const K = kept(st),
    m = K.routes,
    c = costs(st),
    epoch = ++K.epoch;
  K.log.push(K.today);
  K.today = new Map();
  if (K.log.length > ROUTE.keepDays) K.log.shift();
  for (const [k, p] of st.pathCache) {
    const cost = c.get(k);
    if (cost === undefined) continue;
    m.delete(k);
    m.set(k, [p, cost, epoch]);
  }
  const first = epoch - K.log.length + 1;
  for (const [k, e] of m) {
    if (m.size <= ROUTE.cacheMax && e[2] >= first) break;
    m.delete(k);
  }
  VB.count.routeRefresh += st.pathCache.size;
  st.pathCache.clear();
  c.clear();
  st.routeDirty.clear();
}

// The walk from tile a to tile b as a head reckons it (sim/day's allotment, sim/forest's choice of a felling tile): as the crow flies
// at WALK_COST a step (SPEED); no route is searched here (runtime: an allotment a day for every household), and the path cache is not
// read, since a cache must not change what is decided (a run loaded from a save, its cache empty, decided otherwise: tests/journeys);
// 0 for no tile. Kim, 3 Dec: the walks are hours of the day too, so the day is not over-scheduled.
// @tunable WALK_COST: a route's cost per step as the crow flies, for a walk the path cache does not hold: founders, small map, seeds 3, 7
// and 42, a household's tasks from its house, measured 3 Dec at 2.7 to 3.3 (terrain and the way round).
const WALK_COST = 3;
function crow(st: State, a: number | undefined, b: number | null | undefined) {
  if (a === undefined || b === null || b === undefined || !(a >= 0) || !(b >= 0) || a === b) return 0;
  return (WALK_COST * hexSteps(st.w, a, b)) / SPEED;
}
// The walking hours between two tiles by the route a pawn would take, for a view (the household's day, the plan laid ahead, the menu's
// estimate): every judgement reckons with the walk. A view writes nothing (VB-477 review, F1): a route the cache holds, either way, is
// read; else one is searched and not kept, so that looking at the page never changes the saved cache, nor what its bound would evict.
// None found: the walk's own fallback.
function routeHours(st: State, from: number, to: number) {
  if (from === to || from < 0 || to < 0) return 0;
  const N = st.w.N,
    back = st.pathCache.get(to * N + from),
    p = st.pathCache.get(from * N + to) ||
      (back && back[0] === to ? back.slice().reverse() : null) ||
      lookedAt(st, from, to).path || [to];
  return routeCost(st.w, p) / SPEED;
}
export {
  Heap,
  WALK_COST,
  crow,
  routeHours,
  ROUTE,
  findRoute,
  routeCost,
  reachCosts,
  onGround,
  trailReach,
  route,
  hasRoute,
  wadeHome,
  forgetWade,
  canWalk,
  byLandAllYear,
  refused,
  costChanged,
  groundChanged,
  refreshRoutes,
};

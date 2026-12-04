// @sys sim/routes [kernel]: least-cost path searches and the run's bounded route cache, a memo kept valid as tiles change: never saved
import type { State, World } from '../types.ts';
import * as VB from '../vb.ts';
import { SPEED } from './rules.ts';
import { toAxial, hexDist } from '../world/grid.ts';
import { hexSteps } from './hex.ts';
import * as M_sim_walking from './walking.ts';
import {
  through,
  gateMiss,
  stepCost,
  trailStep,
  discomfort,
  standingCost,
  invalidateReach,
  recost,
  PATHS,
  DISCOMFORT,
} from './walking.ts';
// @state st.pathCache @cache: described with the fresh state (sim/scenarios); written here
// @state st.routeFallbacks: described with the fresh state (sim/scenarios); written here

// @tunable ROUTE: the route search's bounds and its cache
// hours: the longest walk the villages' table and a pawn's route search reach (design.md, The journey scale: 67 hours, the far side of
// the medium island; VB-444's plan, section 6); reach: the same bound in meadow steps, hours x SPEED (536), the dearest route searched
// for (beyond it a pawn walks straight); minStep: the cheapest step there is, a lane over meadow. cacheMax: entries, first in first
// out (VB-236: the most an emptied-each-day cache held over 48 days was 4,028 at medium-ref and 2,779 at small-y40, twice the larger).
const ROUTE = { cacheMax: 8000, hours: 67, reach: 67 * SPEED, minStep: 1 / PATHS.speed[3] };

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
      run: 0,
      open: null,
      closed: [] as number[], // the tiles findRoute's last search expanded, the goal not among them (the cache's test, below)
      seen: new Uint32Array(w.N),
      seenRun: 0,
    };
    scratch.set(w, s);
  }
  return s;
}
// A binary heap of tiles by key, in two plain arrays; the lower key first, ties by the lower tile index.
function heap() {
  const k: number[] = [],
    n: number[] = [];
  const less = (a: number, b: number) => k[a] < k[b] || (k[a] === k[b] && n[a] < n[b]);
  const swap = (a: number, b: number) => {
    [k[a], k[b]] = [k[b], k[a]];
    [n[a], n[b]] = [n[b], n[a]];
  };
  return {
    get size() {
      return n.length;
    },
    clear() {
      k.length = 0;
      n.length = 0;
    },
    push(key: number, tile: number) {
      let c = k.push(key) - 1;
      n.push(tile);
      while (c > 0) {
        const p = (c - 1) >> 1;
        if (!less(c, p)) break;
        swap(c, p);
        c = p;
      }
    },
    pop() {
      const top = n[0],
        lk = k.pop(),
        ln = n.pop();
      if (n.length) {
        if (lk === undefined || ln === undefined) throw new Error('heap: a key without its tile');
        k[0] = lk;
        n[0] = ln;
        for (let c = 0; ;) {
          const l = 2 * c + 1,
            r = l + 1;
          let m = c;
          if (l < n.length && less(l, m)) m = l;
          if (r < n.length && less(r, m)) m = r;
          if (m === c) break;
          swap(c, m);
          c = m;
        }
      }
      return top;
    },
  };
}
VB.counter('routeSearch', 'A* searches started');
VB.counter('routeExpand', 'Tiles removed from the A* heap (including duplicates)');
// The route from `from` to `to` a walker of load class `cls` (sim/walking DISCOMFORT.load: 0 unladen, 1 on the back, 2 with a cart)
// chooses, both ends included, or null when every route takes more than maxCost. It is the one least costly to choose (choiceCost:
// its time weighed with its discomfort, VB-448), which with DISCOMFORT.weight 0 is the quickest; maxCost bounds its time, as before,
// so that what is in reach does not move with the weight (a route is pruned by its time on the way the choice took to each tile).
// The two ends may be closed tiles (a pawn stands where it stands; a job's site is where it is); every tile between is passable.
// `step` is a step's time: stepCost, the ground as it stands, or sim/walking's trailStep for the route a trail would take (VB-447: a
// wooded tile at a path's cost; its least step is a path's, above minStep, so the bound holds).
function findRoute(w: World, from: number, to: number, maxCost = ROUTE.reach, cls = 0, step = stepCost) {
  if (from === to) return [from];
  VB.count.routeSearch++;
  let expanded = 0;
  const S = buffers(w),
    { g, prev, mark, shut, time } = S,
    run = ++S.run,
    open = heap(),
    lo = ROUTE.minStep,
    k = DISCOMFORT.weight * DISCOMFORT.load[cls];
  // Among routes that cost the same (on open ground there are many: every staircase between two tiles), the one nearest the straight
  // line is taken, as people walk: STRAIGHT of a step for each tile's width a tile lies off the line is added to its key, far below
  // any difference in cost. So the trips between two places wear one line, not a fan of them, and the ways look like ways (VB-402).
  const flat = !!w.hx,
    fx = flat ? w.hx[from] : 0,
    fy = flat ? w.hy[from] : 0,
    lx = flat ? w.hx[to] - fx : 0,
    ly = flat ? w.hy[to] - fy : 0;
  const off = flat ? STRAIGHT / ((Math.hypot(lx, ly) || 1) * w.HW) : 0; // a world with no tile centres (a test's bare grid) has no line
  const h = (i: number) =>
    hexSteps(w, i, to) * lo + (flat ? Math.abs((w.hx[i] - fx) * ly - (w.hy[i] - fy) * lx) * off : 0);
  const closed = S.closed;
  closed.length = 0;
  g[from] = 0;
  time[from] = 0;
  prev[from] = -1;
  mark[from] = run;
  open.push(h(from), from);
  while (open.size) {
    const i = open.pop();
    expanded++;
    if (shut[i] === run) continue;
    shut[i] = run;
    if (i === to) {
      const p = [to];
      for (let j = prev[to]; j >= 0; j = prev[j]) p.push(j);
      VB.count.routeExpand += expanded;
      return p.reverse();
    }
    closed.push(i);
    for (let d = 0; d < 6; d++) {
      const j = w.nb[i * 6 + d];
      if (j < 0 || shut[j] === run || (j !== to && !through(w, j)) || gateMiss(w, i, j)) continue; // a house's gate (VB-1951)
      const t = step(w, i, j),
        tj = time[i] + t,
        gj = g[i] + (k ? t * (1 + (k * (discomfort(w, i) + discomfort(w, j))) / 2) : t) + standingCost(w, i, j, cls);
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
// The time of the route chosen (findRoute's, unladen) from tile `from` to each of the tiles `targets` (a list), by one Dijkstra search
// over passable tiles on the choice cost: the time to
// targets[i] goes to out[i], or null when it lies beyond maxCost or cannot be reached. The search stops at maxCost, or once every target is
// settled. As in findRoute, `from` and the targets may be closed tiles (a closed target is reached, never walked through). It reuses the
// world's scratch buffers and one heap, and allocates nothing per tile; the tiles it settles are counted in VB.count.reachSettled.
// The costs are findRoute + routeCost's, to rounding (the sums are made the same way, from `from`).
function reachCosts(w: World, from: number, maxCost: number, targets: number[], out = new Array(targets.length)) {
  const S = buffers(w),
    { g, mark, shut, tgt, time } = S,
    run = ++S.run,
    open = S.open || (S.open = heap()),
    k = DISCOMFORT.weight * DISCOMFORT.load[0];
  let left = 0,
    settled = 0;
  for (let i = 0; i < targets.length; i++)
    if (tgt[targets[i]] !== run) {
      tgt[targets[i]] = run;
      left++;
    }
  open.clear();
  g[from] = 0;
  time[from] = 0;
  mark[from] = run;
  open.push(0, from);
  while (open.size && left > 0) {
    const i = open.pop();
    if (shut[i] === run) continue;
    shut[i] = run;
    settled++;
    if (tgt[i] === run) {
      if (--left === 0) break;
      if (i !== from && !through(w, i)) continue;
    }
    for (let d = 0; d < 6; d++) {
      const j = w.nb[i * 6 + d];
      if (j < 0 || shut[j] === run || (tgt[j] !== run && !through(w, j)) || gateMiss(w, i, j)) continue;
      // chosen as findRoute chooses (its time weighed with discomfort, the standing crop added), bounded and reported by its time
      const t = stepCost(w, i, j),
        tj = time[i] + t,
        gj = g[i] + (k ? t * (1 + (k * (discomfort(w, i) + discomfort(w, j))) / 2) : t) + standingCost(w, i, j, 0);
      if (tj > maxCost || (mark[j] === run && gj >= g[j])) continue;
      g[j] = gj;
      time[j] = tj;
      mark[j] = run;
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
// house is reached, never walked through. Reuses the world's scratch buffers and heap; the tiles it settles are counted in
// VB.count.settleReach (one search a crowded village where someone leads, at its moving round: sim/settle).
function trailReach(w: World, from: number, maxCost: number) {
  const S = buffers(w),
    { g, mark, shut } = S,
    run = ++S.run,
    open = S.open || (S.open = heap()),
    out = new Map();
  open.clear();
  g[from] = 0;
  mark[from] = run;
  open.push(0, from);
  while (open.size) {
    const i = open.pop();
    if (shut[i] === run) continue;
    shut[i] = run;
    out.set(i, g[i]);
    if (i !== from && !through(w, i)) continue;
    for (let d = 0; d < 6; d++) {
      const j = w.nb[i * 6 + d];
      if (j < 0 || shut[j] === run || !(through(w, j) || (w.dev && w.dev[j] === 3)) || gateMiss(w, i, j)) continue;
      const gj = g[i] + trailStep(w, i, j);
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

VB.counter('routeEvict', 'Cached routes evicted to enforce the bound');
// ---- the cache: a memo of route searches, kept valid as the ground changes, never saved (Kim, 4 Dec: a cache is not game state so
// long as it is kept valid; checks and views may fill it freely) ----
// An entry, under the key (class x N + lo) x N + hi of its two ends lo < hi: p, the route a search from lo to hi finds (both ends), or
// null when it finds none within ROUTE.reach; near, the tiles the search read (below), lo and hi its first and last; r, p reversed,
// made when first asked.
// A walk from hi to lo takes r: one search, from the lower end, answers both ways, so that what a walker is given never depends on
// which way was asked first (a search from the other end may take another of the routes that cost the same). Bounded, first in first
// out in Map order (oldest first). Nothing a run decides reads the cache but through route, wayOf and hasRoute, which answer what a
// search now would: a run with the cache and one without (ROUTE.cacheMax 0) are the same run (tests/routekeep.js).
type Entry = { p: number[] | null; near: Int32Array | null; r: number[] | null; lo: number; hi: number };
const cache = (st: State): Map<number, Entry> => st.pathCache || freshRoutes(st);
// An empty cache: a run's start, and a load's (sim/saves DERIVED).
function freshRoutes(st: State) {
  return (st.pathCache = new Map());
}
function trimRoutes(m: Map<number, Entry>) {
  while (m.size > ROUTE.cacheMax) {
    m.delete(m.keys().next().value as number);
    VB.count.routeEvict++;
  }
}
// ---- kept valid ----
// A search reads, of the ground, only the tiles it expands and their neighbours (a step's cost, whether it may be stood on, a gate:
// sim/walking), the tiles their gates open on, and the goal; the bound to the goal (the hex distance) reads no ground. So while none of
// those tiles changes, a search
// between the same ends expands the same tiles in the same order and finds the same route. An entry keeps those tiles (near, sorted);
// a tile that changes (costChanged) drops every route whose near holds it, and every entry of no route (any tile may open one); a band
// of rows that changes with the season (groundChanged) drops every route with a near tile in its rows. The rest are what a search
// would find now.
// The tiles the last search (findRoute) read, its goal `to` among them, sorted: the tiles it expanded, their neighbours, and the tile a
// house among those opens its gate on (whether that tile may be crossed decides whether the gate is missed: sim/walking gateOff).
function nearOf(w: World, to: number) {
  const S = buffers(w),
    seen = S.seen,
    run = ++S.seenRun,
    out: number[] = [];
  const add = (i: number) => {
    if (i < 0 || seen[i] === run) return;
    seen[i] = run;
    out.push(i);
    if (w.gate && w.gate[i] >= 0) add(w.nb[i * 6 + w.gate[i]]);
  };
  add(to);
  for (const i of S.closed) {
    add(i);
    for (let d = 0; d < 6; d++) add(w.nb[i * 6 + d]);
  }
  return Int32Array.from(out).sort();
}
// Whether the sorted list a holds a tile from lo to hi.
function holds(a: Int32Array, lo: number, hi: number) {
  let l = 0,
    h = a.length;
  while (l < h) {
    const m = (l + h) >> 1;
    if (a[m] < lo) l = m + 1;
    else h = m;
  }
  return l < a.length && a[l] <= hi;
}
VB.counter('routeHit', 'Routes served from the cache, either way');
// The entry for the walk between a and b of load class cls, searched from the lower end if the cache does not hold it; kept unless
// `peek` (a view: the page's looking leaves no trace, not even in a memo, VB-477 review F1).
function entry(st: State, a: number, b: number, cls: number, peek = false) {
  const N = st.w.N,
    lo = a < b ? a : b,
    hi = a < b ? b : a,
    k = (cls * N + lo) * N + hi,
    m = cache(st);
  let e = m.get(k);
  if (e) {
    VB.count.routeHit++;
    return e;
  }
  const p = findRoute(st.w, lo, hi, ROUTE.reach, cls);
  const near = p ? nearOf(st.w, hi) : null;
  e = { p, near, r: null, lo: near ? near[0] : 0, hi: near ? near[near.length - 1] : -1 };
  if (peek) return e;
  m.set(k, e);
  trimRoutes(m);
  return e;
}
// The path of entry e walked from `from`.
function walked(e: Entry, from: number) {
  const p = e.p as number[];
  return p[0] === from ? p : e.r || (e.r = p.slice().reverse());
}
// The route a walker of load class `cls` takes from `from` to `to` (findRoute, from the lower end): keyed by the class as well (VB-448),
// so a laden walk and an unladen one between the same tiles are two entries under the one bound (the standing crop weighs by load, so
// the classes are kept apart at weight 0 too). None within reach: [to], walked straight, and counted (st.routeFallbacks).
function route(st: State, from: number, to: number, cls = 0) {
  const p = wayOf(st, from, to, cls);
  if (p) return p;
  st.routeFallbacks++;
  return [to];
}
// The same route, or null for none within reach, counting nothing. `peek`: a view's (sim/daylist), which keeps no search it makes.
function wayOf(st: State, from: number, to: number, cls = 0, peek = false) {
  if (from === to) return [from];
  const e = entry(st, from, to, cls, peek);
  return e.p ? walked(e, from) : null;
}
// Whether a pawn can walk from tile `from` to `to` by land within ROUTE.reach (VB-436): asked before an act sends it there, so that it
// never walks a fallback's straight line; a question, not a walk, so not counted as a fallback. Asked by a verb's check (VB-329) as by
// the act: the search made is kept, and the walk then reads it (Kim, 4 Dec: a costly question is answered once, for the check and the
// act alike, outside the save).
function hasRoute(st: State, from: number, to: number) {
  return from === to || !!entry(st, from, to, 0).p;
}
// Whether tile `to` is reached from `from` by land on the summer's ground, the ice of winter no part of it (VB-329; Kim, 29 Nov: a new
// field's site is chosen where it can be walked to all year), within ROUTE.reach steps: sim/walking's search, which changes no state.
const byLandAllYear = (st: State, from: number, to: number) => M_sim_walking.summerReach(st.w, from, to, ROUTE.reach);
// A walk refused for want of a route: counted (VB-329).
const refused = (st: State) => st.routeFallbacks++;
VB.counter('routeTold', 'Tiles whose walking cost changed, told to the route cache (sim/routes costChanged)');
VB.counter(
  'routeDropped',
  'Cached routes dropped because a tile changed within their bound, or entries of no route (sim/routes)',
);
// A tile whose walking cost changed (a felled wood turned meadow, a path that reached another stage): every cached route it could
// change is dropped now (above), and the compiled ground and the walking reach are told.
const costChanged = (st: State, tile: number) => {
  VB.count.routeTold++;
  const m = st.pathCache;
  if (m && m.size)
    for (const [k, e] of m) {
      if (e.near && (tile < e.lo || tile > e.hi || !holds(e.near, tile, tile))) continue;
      m.delete(k);
      VB.count.routeDropped++;
    }
  recost(st.w, tile); // the compiled ground (sim/walking, VB-808)
  invalidateReach(st.w, tile);
};
VB.counter('routeRefresh', 'Cached routes dropped by a change of the ground with the season');
// The ground of rows lo to hi changed with the season (VB-808: a winter's date, sim/climate): the routes cached that read a tile of
// those rows are dropped now, and every entry of no route.
function groundChanged(st: State, lo: number, hi: number) {
  const m = st.pathCache;
  if (!m) return;
  const a = lo * st.w.COLS,
    b = (hi + 1) * st.w.COLS - 1;
  for (const [k, e] of m) {
    if (e.near && (b < e.lo || a > e.hi || !holds(e.near, a, b))) continue;
    m.delete(k);
    VB.count.routeRefresh++;
  }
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
  const C = st.w.COLS,
    [q1, r1] = toAxial(a % C, Math.floor(a / C)),
    [q2, r2] = toAxial(b % C, Math.floor(b / C));
  return (WALK_COST * hexDist(q1, r1, q2, r2)) / SPEED;
}
export {
  WALK_COST,
  crow,
  ROUTE,
  findRoute,
  routeCost,
  reachCosts,
  trailReach,
  route,
  wayOf,
  hasRoute,
  byLandAllYear,
  refused,
  costChanged,
  groundChanged,
  freshRoutes,
};

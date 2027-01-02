// @sys draw/roads [presentation]: the roads' network on the map, worked out from the wear of the small hexes: which are joined, their curves and widths
import type { World } from '../types.ts';
import { hexAt } from '../world/grid.ts';
import { placeOf, beside, cellAt } from '../world/nested.ts';
import { lines as riverLines } from '../world/courses.ts';
import { gatePoint } from '../sim/entrances.ts';
import { Heap } from '../sim/routes.ts';
// ===== The road network (Kim, 22 and 23 Dec 2026). The simulation wears the small hexes inside the tiles (sim/foot). The most worn of them are
// joined into thin lines, the most worn first, and a ring closed only where it goes round something, so ways side by side are one; every farm's
// gate is joined to the rest, short stubs are dropped, and the lines are eased into curves. =====

// A piece of a way: a quadratic curve [x0, y0, cx, cy, x1, y1] in map units and its width.
type Curve = [number, number, number, number, number, number, number];
type Pt = [number, number];
// A way's ford: where it crosses the middle of the river, its direction there, the water's width and the way's.
type Ford = { x: number; y: number; dir: Pt; wide: number; width: number };
// The curves by the tile each has its middle on, and the fords by theirs.
type Network = { byTile: Map<number, Curve[]>; fords: Map<number, Ford[]> };

// The crossings of a small hex are read as levels, doublings of its count, counted from `from` crossings, which are level `shown`.
const ROADS = {
  from: 16, // the crossings from which a small hex shows as a path (Kim, 2 Jan 2027)
  shown: 4, // the level those are: so many levels lie below, for the ways too faint to show that join a farm to the rest
  green: 6, // the level from which one shows on a green, where everyone crosses: four times as many
  hold: 0.25, // how far outside a level, in doublings, the count must be for the level to change
  anew: 0.1, // the share of the small hexes shown whose level must have changed for the roads to be drawn anew: each change is painted
  ring: 18, // the shortest ring of ways, in small hexes
  stub: 5, // the shortest side way, in small hexes
  piece: 14, // the smallest network with no farm on it, in small hexes
  reach: 90, // how far a farm's own way is followed to join it to the rest, in small hexes of well worn ground
  ease: 2, // rounds of easing (Kim, 2 Jan 2027), each moving a point halfway to the middle of its neighbours
  off: 5.5, // how far a way's middle keeps from a yard it only passes, in map units
  yard: 0.45, // how far from a house's middle its way ends, in hex radii: inside the gate, short of the buildings
  width: { least: 1.7, most: 9, double: 1.05, gate: 3 }, // in map units; double: more for each level
};
// The network is worked out in steps, so that a page can spread it over its frames (Kim, 26 Dec 2026: whole, it held a phone for a
// quarter of a second in a populous game). The wear is read first and kept; a house or a gate changed before the last step shows in the
// next network, whose key differs. SLICE: the small hexes or links between two rests, a part of a millisecond.
type Steps<T> = Generator<void, T, void>;
const SLICE = 256;
function finish<T>(steps: Steps<T>): T {
  for (;;) {
    const r = steps.next();
    if (r.done) return r.value;
  }
}
// @reads w.foot, w.gate: per small hex, over the whole map each time a chunk is painted; drawn as they stand, no rule of play asked

// ---- how worn each small hex is shown ----
type Levels = Map<number, Int8Array>;
const raw = (n: number) => ROADS.shown + Math.log2((1 + n) / (1 + ROADS.from));
const times = (level: number) => (1 + ROADS.from) * 2 ** (level - ROADS.shown) - 1; // the crossings a level stands for
const least = (w: World, t: number) => (w.dev[t] === 2 ? ROADS.green : ROADS.shown);
// The level of a small hex crossed n times, held near the one it was (`old`, -1 for none).
function levelNow(n: number, old: number) {
  const now = n > 0 ? raw(n) : -1,
    held = old >= 0 && now > old - ROADS.hold && now < old + 1 + ROADS.hold;
  return held ? old : Math.max(-1, Math.floor(now));
}
// Whether enough of the small hexes shown have changed level since `was` for the roads to be drawn anew. Asked every game hour and mostly
// answered no, so it only counts: the levels are read into lists of their own once they are wanted (levelsOf).
function* wornAnew(w: World, was: Levels): Steps<boolean> {
  let moved = 0,
    shown = 0,
    k = 0;
  for (const [t, { n }] of w.foot) {
    if (++k % 64 === 0) yield;
    if (w.dev[t] === 3 || w.water[t]) continue;
    const had = was.get(t),
      from = least(w, t);
    for (let s = 0; s < 49; s++) {
      const old = had ? had[s] : -1,
        now = levelNow(n[s], old);
      if (old < from && now < from) continue;
      shown++;
      if (old !== now) moved++;
    }
  }
  // the ways of a tile whose wear has faded wholly (sim/foot) are gone: each a change
  for (const [t, had] of was) {
    if (w.foot.has(t) || w.dev[t] === 3) continue;
    const from = least(w, t);
    for (let s = 0; s < 49; s++)
      if (had[s] >= from) {
        shown++;
        moved++;
      }
  }
  return moved > ROADS.anew * shown;
}
// The levels now, held near those they were (`was`).
function* levelsOf(w: World, was: Levels | null): Steps<Levels> {
  const levels: Levels = new Map();
  let k = 0;
  for (const [t, { n }] of w.foot) {
    if (++k % 64 === 0) yield;
    if (w.dev[t] === 3 || w.water[t]) continue;
    const L = new Int8Array(49),
      had = was?.get(t);
    for (let s = 0; s < 49; s++) L[s] = levelNow(n[s], had ? had[s] : -1);
    levels.set(t, L);
  }
  return levels;
}

// ---- the small hexes shown, and which are joined ----
// A point of the network: its small hex c (under 0: a point in a gate or a yard), place, level, the points it is joined to; held: not eased;
// seen: the last search that came by it (near).
type Node = { c: number; x: number; y: number; q: number; to: number[]; held: boolean; width: number; seen: number };
type Net = { w: World; levels: Levels; nodes: Map<number, Node>; root: Map<number, number>; searches: number };
const levelAt = (N: Net, c: number) => (c < 0 ? -1 : (N.levels.get(Math.floor(c / 49))?.[c % 49] ?? -1));
function nodeAt(N: Net, c: number): Node {
  let n = N.nodes.get(c);
  if (!n) {
    const [x, y] = placeOf(N.w, c);
    N.nodes.set(c, (n = { c, x, y, q: Math.max(0, levelAt(N, c)), to: [], held: false, width: 0, seen: 0 }));
  }
  return n;
}
// The piece of the network c is in, by one of its points.
function pieceOf(N: Net, c: number) {
  let r = c;
  for (let p = N.root.get(r); p !== undefined; p = N.root.get(r)) r = p;
  if (r !== c) N.root.set(c, r);
  return r;
}
function join(N: Net, a: number, b: number) {
  const A = nodeAt(N, a),
    B = nodeAt(N, b);
  if (A.to.includes(b)) return;
  A.to.push(b);
  B.to.push(a);
  const ra = pieceOf(N, a),
    rb = pieceOf(N, b);
  if (ra !== rb) N.root.set(ra, rb);
}
// Whether b is within `far` steps of a along the network. Asked thousands of times a network: the points reached are marked with the
// search's number and put in one list, `reached`, gone through step by step.
function near(N: Net, a: number, b: number, far: number, reached: Node[]) {
  const search = ++N.searches,
    from = nodeAt(N, a);
  from.seen = search;
  reached.length = 0;
  reached.push(from);
  for (let k = 0, at = 0; k < far && at < reached.length; k++)
    for (const end = reached.length; at < end; at++)
      for (const y of reached[at].to) {
        if (y === b) return true;
        const n = nodeAt(N, y);
        if (n.seen === search) continue;
        n.seen = search;
        reached.push(n);
      }
  return false;
}
// A fixed small number by pair, to settle ties.
const tie = (a: number, b: number) => ((Math.imul(a ^ 0x9e3779b9, 2654435761) ^ Math.imul(b, 40503)) >>> 0) / 2 ** 34;
// The small hexes worn enough to show, joined: the most worn links first, as a tree; then the links that close a ring round something.
function* joined(w: World, levels: Levels): Steps<Net> {
  const N: Net = { w, levels, nodes: new Map(), root: new Map(), searches: 0 },
    links: { a: number; b: number; s: number }[] = [];
  for (const [t, L] of [...levels].sort((a, b) => a[0] - b[0]))
    for (let s = 0; s < 49; s++) if (L[s] >= least(w, t)) nodeAt(N, t * 49 + s);
  yield;
  let k = 0;
  for (const a of N.nodes.values()) {
    if (++k % SLICE === 0) yield;
    for (let d = 0; d < 3; d++) {
      const b = N.nodes.get(beside(w, a.c, d));
      if (b) links.push({ a: a.c, b: b.c, s: Math.min(a.q, b.q) + (a.q + b.q) / 100 + tie(a.c, b.c) / 100 });
    }
  }
  yield;
  links.sort((x, y) => y.s - x.s || x.a - y.a);
  yield;
  const closing: typeof links = [];
  for (const l of links) {
    if (++k % SLICE === 0) yield;
    if (pieceOf(N, l.a) === pieceOf(N, l.b)) closing.push(l);
    else join(N, l.a, l.b);
  }
  const reached: Node[] = [];
  for (const { a, b } of closing) {
    if (++k % 64 === 0) yield;
    if (!near(N, a, b, ROADS.ring, reached)) join(N, a, b);
  }
  return N;
}

// ---- every farm's gate joined to the ways ----
// By house, the small hex outside its gate.
function doorsOf(w: World) {
  const doors = new Map<number, number>();
  for (let h = 0; h < w.N; h++) {
    if (w.dev[h] !== 3) continue;
    const g = gatePoint(w, h),
      out = g ? w.nb[h * 6 + w.gate[h]] : -1;
    if (g && out >= 0 && !w.water[out] && w.dev[out] !== 3) doors.set(h, cellAt(w, out, g[0], g[1]));
  }
  return doors;
}
// Each door with no road of any size at it is joined to the nearest one, along the most walked ground between.
function* joinDoors(N: Net, doors: Map<number, number>): Steps<void> {
  const size = new Map<number, number>();
  for (const c of N.nodes.keys()) size.set(pieceOf(N, c), (size.get(pieceOf(N, c)) ?? 0) + 1);
  for (const c of doors.values()) {
    const own = N.nodes.has(c) ? pieceOf(N, c) : -1;
    if (own < 0 || (size.get(own) ?? 0) <= ROADS.piece) {
      joinDoor(N, c, own);
      yield;
    }
  }
}
function joinDoor(N: Net, c: number, own: number) {
  const far = new Map([[c, 0]]),
    prev = new Map<number, number>(),
    done = new Set<number>(),
    heap = new Heap();
  heap.push(0, c);
  while (heap.size) {
    const x = heap.pop(),
      d = far.get(x) ?? 0;
    if (done.has(x)) continue;
    done.add(x);
    if (x !== c && N.nodes.has(x) && pieceOf(N, x) !== own) {
      for (let p = x, q = prev.get(x); q !== undefined; p = q, q = prev.get(q)) join(N, q, p);
      return;
    }
    if (d > ROADS.reach) return;
    for (let k = 0; k < 6; k++) {
      const y = beside(N.w, x, k),
        l = levelAt(N, y);
      if (l < 0) continue;
      const e = d + 1 + 6 / (1 + times(l));
      if (e >= (far.get(y) ?? Infinity)) continue;
      far.set(y, e);
      prev.set(y, x);
      heap.push(e, y);
    }
  }
}

// ---- short side ways and small pieces dropped ----
function drop(N: Net, c: number) {
  for (const y of nodeAt(N, c).to) {
    const to = nodeAt(N, y).to,
      i = to.indexOf(c);
    if (i >= 0) to.splice(i, 1);
  }
  N.nodes.delete(c);
}
// The side way that ends at c, if it is a stub: under ROADS.stub from a joint, with no door on it.
function stubFrom(N: Net, c: number, doorAt: Set<number>): number[] {
  const way = [c];
  let last = -1,
    x = c;
  while (way.length < ROADS.stub) {
    const next = nodeAt(N, x).to.find((y) => y !== last);
    if (next === undefined) return [];
    const ways = nodeAt(N, next).to.length;
    if (ways > 2) return way;
    if (ways < 2 || doorAt.has(next)) return [];
    last = x;
    x = next;
    way.push(x);
  }
  return [];
}
function* prune(N: Net, doorAt: Set<number>): Steps<void> {
  // the shortest first and of those the least worn, so that a way is not taken for a side way of its own twigs
  for (let most = 1; most < ROADS.stub; most++) {
    const ends: Node[] = [];
    for (const n of N.nodes.values()) if (n.to.length === 1 && !doorAt.has(n.c)) ends.push(n);
    for (const { c } of ends.sort((a, b) => a.q - b.q || a.c - b.c)) {
      if (N.nodes.get(c)?.to.length !== 1) continue;
      const way = stubFrom(N, c, doorAt);
      if (way.length <= most) for (const y of way) drop(N, y);
    }
    yield;
  }
  const seen = new Set<number>();
  for (const c of [...N.nodes.keys()]) {
    if (seen.has(c)) continue;
    const all = [c];
    seen.add(c);
    for (const x of all)
      for (const y of nodeAt(N, x).to)
        if (!seen.has(y)) {
          seen.add(y);
          all.push(y);
        }
    if (all.length < ROADS.piece && !all.some((x) => doorAt.has(x))) for (const x of all) N.nodes.delete(x);
  }
}

// ---- the lines ----
// Widths by use, evened out along the ways, and narrowing where a way gives out.
function* widen(N: Net, doorAt: Set<number>): Steps<void> {
  const W = ROADS.width,
    nodes = [...N.nodes.values()];
  for (const n of nodes) n.width = Math.min(W.most, W.least + W.double * Math.max(0, n.q - ROADS.shown));
  for (let r = 0; r < 6; r++) {
    const next = nodes.map((n) =>
      n.to.length < 2 && !doorAt.has(n.c)
        ? W.least * 0.7
        : n.width / 2 + n.to.reduce((s, y) => s + nodeAt(N, y).width, 0) / (2 * (n.to.length || 1)),
    );
    nodes.forEach((n, k) => (n.width = next[k]));
    yield;
  }
}
// Each house's way run on through its gate into its yard.
function intoYards(N: Net, doors: Map<number, number>) {
  const { w, nodes } = N;
  let made = -1;
  const put = (x: number, y: number, to: Node): Node => {
    const p = {
      c: made--,
      x,
      y,
      q: to.q,
      to: [to.c],
      held: true,
      width: Math.max(to.width, ROADS.width.gate),
      seen: 0,
    };
    to.to.push(p.c);
    nodes.set(p.c, p);
    return p;
  };
  for (const [h, c] of doors) {
    const n = nodes.get(c),
      g = gatePoint(w, h);
    if (!n || !g || !n.to.length) continue;
    const l = (ROADS.yard * w.R) / (Math.hypot(g[0] - w.hx[h], g[1] - w.hy[h]) || 1);
    put(w.hx[h] + (g[0] - w.hx[h]) * l, w.hy[h] + (g[1] - w.hy[h]) * l, put(g[0], g[1], n));
  }
}
// The lines eased into curves, every point clear of the yards it passes.
function* ease(N: Net): Steps<void> {
  for (const n of N.nodes.values()) if (!n.held) clear(N.w, n, n.x, n.y);
  const free = [...N.nodes.values()].filter((n) => !n.held && n.to.length >= 2),
    to = new Float64Array(2 * free.length); // where each is drawn to in the round, x and y
  for (let r = 0; r < ROADS.ease; r++) {
    free.forEach((n, k) => {
      let x = 0,
        y = 0;
      for (const t of n.to) {
        x += nodeAt(N, t).x / n.to.length;
        y += nodeAt(N, t).y / n.to.length;
      }
      to[2 * k] = (n.x + x) / 2;
      to[2 * k + 1] = (n.y + y) / 2;
    });
    yield;
    free.forEach((n, k) => clear(N.w, n, to[2 * k], to[2 * k + 1]));
    yield;
  }
}
// A way that gives out in a river ends at its bank: loose ends in the water are dropped.
function toBank(N: Net) {
  const ends = [...N.nodes.values()].filter((n) => n.to.length === 1 && !n.held);
  for (let n of ends)
    while (n.to.length === 1 && !n.held && inRiver(N.w, n)) {
      const next = nodeAt(N, n.to[0]);
      drop(N, n.c);
      n = next;
    }
}
function inRiver(w: World, { x, y }: Node) {
  const t = hexAt(w, x, y);
  if (t < 0 || !w.river[t] || w.water[t]) return false;
  return riverLines(w, t).some((l) => l.some((p) => Math.hypot(p[0] - x, p[1] - y) < p[2] / 2 + 1));
}
// A way along a river keeps to its bank: easing may draw it out into the water, and there, but at a ford, it is set back to the edge on its side.
function alongBank(N: Net) {
  const { w } = N,
    net: Network = { byTile: new Map(), fords: new Map() };
  for (const n of N.nodes.values())
    if (n.c >= 0 && w.river[Math.floor(n.c / 49)])
      ford(
        w,
        net,
        n,
        n.to.map((c) => nodeAt(N, c)),
      );
  const fords = [...net.fords.values()].flat();
  for (const n of N.nodes.values()) {
    const t = n.held ? -1 : hexAt(w, n.x, n.y);
    if (t < 0 || !w.river[t] || w.water[t]) continue;
    if (fords.some((f) => Math.hypot(f.x - n.x, f.y - n.y) < f.wide / 2 + 4)) continue;
    for (const l of riverLines(w, t)) toEdge(n, l);
  }
}
// Node n moved square out of the river line l, to its edge, if it lies in it.
function toEdge(n: Node, l: number[][]) {
  let near = Infinity,
    [dx, dy, wide] = [0, 0, 0];
  for (let k = 1; k < l.length; k++) {
    const [p, q] = [l[k - 1], l[k]],
      [ux, uy] = [q[0] - p[0], q[1] - p[1]],
      s = Math.max(0, Math.min(1, ((n.x - p[0]) * ux + (n.y - p[1]) * uy) / (ux * ux + uy * uy || 1))),
      [ex, ey] = [n.x - p[0] - s * ux, n.y - p[1] - s * uy],
      d = Math.hypot(ex, ey);
    if (d < near) [near, dx, dy, wide] = [d, ex, ey, p[2] + s * (q[2] - p[2])];
  }
  if (near >= wide / 2 || near < 1e-6) return;
  n.x += dx * (wide / 2 / near - 1);
  n.y += dy * (wide / 2 / near - 1);
}
// Sets node n at (x, y), where it is eased to, kept ROADS.off clear of the yards beside its tile, and off water.
function clear(w: World, n: Node, x: number, y: number) {
  const t = Math.floor(n.c / 49);
  for (let k = 0; k < 6; k++) {
    const h = w.nb[t * 6 + k];
    if (h < 0 || (w.dev[h] !== 3 && !w.water[h])) continue;
    const dx = x - w.hx[h],
      dy = y - w.hy[h],
      m = Math.max(Math.abs(dx), Math.abs(dx) / 2 + (Math.abs(dy) * Math.sqrt(3)) / 2),
      least = w.HW / 2 + ROADS.off;
    if (m >= least || m < 1) continue;
    x = w.hx[h] + (dx * least) / m;
    y = w.hy[h] + (dy * least) / m;
  }
  n.x = x;
  n.y = y;
}
const round = (v: number) => Math.round(v * 4) / 4;
// Where the line from a to b crosses the one from p to q, or null.
function cross(a: { x: number; y: number }, b: { x: number; y: number }, p: number[], q: number[]) {
  const ux = b.x - a.x,
    uy = b.y - a.y,
    vx = q[0] - p[0],
    vy = q[1] - p[1],
    d = ux * vy - uy * vx;
  if (!d) return null;
  const s = ((p[0] - a.x) * vy - (p[1] - a.y) * vx) / d,
    t = ((p[0] - a.x) * uy - (p[1] - a.y) * ux) / d;
  return s >= 0 && s <= 1 && t >= 0 && t <= 1 ? [a.x + s * ux, a.y + s * uy] : null;
}

// ---- the curves and the fords ----
function* drawn(N: Net): Steps<Network> {
  const net: Network = { byTile: new Map(), fords: new Map() };
  let k = 0;
  for (const n of N.nodes.values()) {
    if (++k % SLICE === 0) yield;
    const by = n.to.map((c) => nodeAt(N, c)).sort((a, b) => b.q - a.q || a.c - b.c),
      through = straightest(n, by);
    if (through) curve(N.w, net, n, through[0], through[1]);
    for (const a of by) if (!through?.includes(a)) curve(N.w, net, n, a, null);
    if (n.c >= 0) ford(N.w, net, n, by);
  }
  return net;
}
// The pair of ways at a joint that turns least: it runs on, and the rest come to it.
function straightest(n: Node, by: Node[]): [Node, Node] | null {
  let best: [Node, Node] | null = null,
    turn = Infinity;
  for (let i = 0; i < by.length; i++)
    for (let j = i + 1; j < by.length; j++) {
      const [a, b] = [by[i], by[j]],
        cos =
          ((a.x - n.x) * (b.x - n.x) + (a.y - n.y) * (b.y - n.y)) /
          (Math.hypot(a.x - n.x, a.y - n.y) * Math.hypot(b.x - n.x, b.y - n.y) || 1);
      if (cos >= turn) continue;
      turn = cos;
      best = [a, b];
    }
  return best;
}
// The curve from halfway to a, through n, to halfway to b (or ending at n), on the tile its middle lies on.
function curve(w: World, net: Network, n: Node, a: Node, b: Node | null) {
  const x0 = (a.x + n.x) / 2,
    y0 = (a.y + n.y) / 2,
    [x1, y1] = b ? [(b.x + n.x) / 2, (b.y + n.y) / 2] : [n.x, n.y],
    cx = round(b ? n.x : (x0 + x1) / 2),
    cy = round(b ? n.y : (y0 + y1) / 2),
    tile = hexAt(w, cx, cy);
  if (tile < 0 || w.water[tile]) return;
  const here = net.byTile.get(tile) ?? [];
  here.push([round(x0), round(y0), cx, cy, round(x1), round(y1), Math.round(n.width)]);
  net.byTile.set(tile, here);
}
// The fords where the ways from n to those beside it cross the river of its tile.
function ford(w: World, net: Network, n: Node, by: Node[]) {
  const t = Math.floor(n.c / 49);
  if (!w.river[t] || w.water[t]) return;
  const had = net.fords.get(t) ?? [];
  for (const l of riverLines(w, t))
    for (const b of by)
      for (let k = 1; k < l.length; k++) {
        const p = cross(n, b, l[k - 1], l[k]);
        if (!p) continue;
        const dx = l[k][0] - l[k - 1][0],
          dy = l[k][1] - l[k - 1][1],
          d = Math.hypot(dx, dy) || 1,
          same = had.find((f) => Math.hypot(f.x - p[0], f.y - p[1]) < 14);
        if (same) same.width = Math.max(same.width, n.width);
        else had.push({ x: p[0], y: p[1], dir: [-dy / d, dx / d], wide: l[k][2], width: n.width });
      }
  if (had.length) net.fords.set(t, had);
}

// ---- the network of a world, kept until the ground or the wear asks for another ----
function* build(w: World, levels: Levels): Steps<Network> {
  const N = yield* joined(w, levels),
    doors = doorsOf(w),
    doorAt = new Set(doors.values());
  yield* joinDoors(N, doors);
  yield* prune(N, doorAt);
  yield* widen(N, doorAt);
  intoYards(N, doors);
  yield* ease(N);
  toBank(N);
  yield;
  alongBank(N);
  yield;
  return yield* drawn(N);
}
type Kept = { net: Network; key: number; levels: Levels; foot: World['foot'] };
const NETWORKS = new WeakMap<World, Kept>(); // lint-allow: derived from the world alone, for the picture
// The worlds whose network is held as it was last worked out: a game being played, whose page asks for it anew at its own pace
// (page/chunks roadsRound), while each chunk painted asks for it too.
const HELD = new WeakSet<World>(); // lint-allow: which picture the page holds, nothing of the run
const hold = (w: World, on: boolean) => void (on ? HELD.add(w) : HELD.delete(w));
// The network drawn now: worked out anew when a house, a green or a gate has changed, or enough of the wear (ROADS.anew). A field or a
// meadow moves no way (a way over one is painted over it, draw/paths), so one cleared or let go asks for none.
// While the page holds it (hold) it is the one worked out last, so that asking costs nothing, until asked `anew`.
function* networkSteps(w: World, anew = false): Steps<Network> {
  if (!w.foot) return { byTile: new Map(), fords: new Map() }; // land no one has lived on: the editor's, before its run
  const last = !anew && HELD.has(w) ? NETWORKS.get(w) : undefined;
  if (last && last.foot === w.foot) return last.net;
  let key = w.N;
  for (let i = 0; i < w.N; i++)
    if (w.dev[i] > 1) key = Math.imul(key ^ (i * 64 + w.dev[i] * 8 + (w.dev[i] === 3 ? w.gate[i] + 1 : 0)), 2654435761);
  const was = NETWORKS.get(w),
    had = was && was.foot === w.foot ? was : null,
    worn = !had || (yield* wornAnew(w, had.levels));
  if (had && !worn && had.key === key) return had.net;
  const levels = had && !worn ? had.levels : yield* levelsOf(w, had ? had.levels : null);
  for (const t of levels.keys()) if (w.dev[t] === 3) levels.delete(t); // a house raised since they were read
  const net = yield* build(w, levels);
  NETWORKS.set(w, { net, key, levels, foot: w.foot });
  return net;
}
const network = (w: World, anew = false) => finish(networkSteps(w, anew));
// The tiles whose curves differ between two networks: a change at one tile may move a way some tiles off.
function changed(a: Network | null, b: Network) {
  if (a === b) return [];
  const same = (i: number) => {
    const p = a?.byTile.get(i) ?? [],
      q = b.byTile.get(i) ?? [];
    return p.length === q.length && p.every((c, k) => c.every((x, j) => x === q[k][j]));
  };
  return [...new Set([...(a ? a.byTile.keys() : []), ...b.byTile.keys()])].filter((i) => !same(i));
}
export type { Curve, Ford, Network };
export { ROADS, network, networkSteps, hold, changed };

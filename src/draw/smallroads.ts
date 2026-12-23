// @sys draw/smallroads [presentation]: the roads drawn from the wear of the small hexes (sim/smallhex): which are joined, their lines and widths
import type { World } from '../types.ts';
import { beside, placeOf, cellAt } from '../sim/smallhex.ts';
import { hexAt } from '../world/grid.ts';
import { gatePoint } from '../sim/entrances.ts';
import * as Rivers from './rivers.ts';
import type { Curve, Ford } from './roads.ts';
// ===== TRIAL (Kim, 23 Dec 2026): the ways people have worn, small hex by small hex, thinned to lines: the most worn joined first, and a ring
// closed only where it goes round something, so ways side by side are one. =====
// @tunable LINES: shown: the level from which a small hex shows as a path, and on a green, where everyone crosses; anew: the share of them that must have
// changed for the roads to be drawn anew; ring: the shortest ring of
// ways, in small hexes; stub: the shortest side way; piece: the smallest network with no house on it; ease: rounds of easing;
// reach: how far a farm's own way is followed to join it to the rest; width: least to most, and by doubling.
const LINES = {
  shown: 4,
  green: 6,
  anew: 0.1,
  ring: 18,
  stub: 5,
  piece: 14,
  ease: 6,
  reach: 90,
  off: 5.5, // a way's middle keeps this far from a yard it only passes, in map units
  width: { least: 1.7, most: 9, double: 1.05 },
};
type Node = { c: number; x: number; y: number; q: number; to: number[]; held: boolean; width: number };
// ---- how worn each small hex is shown ----
// A level is a doubling of the crossings: LINES.shown from about LINES.least of them. A level is held until the crossings are a quarter of a
// doubling out of it, and the roads are drawn anew only once enough of them have changed: ways hardly change in a day, and each change is painted.
type Levels = Map<number, Int8Array>;
const raw = (n: number) => Math.log2(1 + n) - 0.64;
const times = (level: number) => 2 ** (level + 0.64) - 1; // the crossings a level stands for
function levelsOf(w: World, was: Levels | null): { levels: Levels; changed: number; shown: number } {
  const levels: Levels = new Map();
  let changed = 0,
    shown = 0;
  for (const [t, { n }] of w.foot ?? []) {
    if (w.dev[t] === 3 || w.water[t]) continue;
    const L = new Int8Array(49).fill(-1),
      had = was?.get(t),
      least = w.dev[t] === 2 ? LINES.green : LINES.shown;
    for (let s = 0; s < 49; s++) {
      const old = had ? had[s] : -1,
        now = n[s] > 0 ? raw(n[s]) : -1;
      L[s] = old >= 0 && now > old - 0.25 && now < old + 1.25 ? old : Math.max(-1, Math.floor(now));
      if (old >= least || L[s] >= least) {
        shown++;
        if (old !== L[s]) changed++;
      }
    }
    levels.set(t, L);
  }
  return { levels, changed, shown };
}
const tie = (a: number, b: number) => ((Math.imul(a ^ 0x9e3779b9, 2654435761) ^ Math.imul(b, 40503)) >>> 0) / 2 ** 34;

function smallRoads(w: World, levels: Levels): { byTile: Map<number, Curve[]>; fords: Map<number, Ford[]> } {
  const level = (c: number) => (c < 0 ? -1 : (levels.get(Math.floor(c / 49))?.[c % 49] ?? -1)),
    nodes = new Map<number, Node>();
  const add = (c: number) => {
    let n = nodes.get(c);
    if (!n) {
      const [x, y] = placeOf(w, c);
      nodes.set(c, (n = { c, x, y, q: Math.max(0, level(c)), to: [], held: false, width: 0 }));
    }
    return n;
  };
  for (const t of [...levels.keys()].sort((a, b) => a - b)) {
    if (w.dev[t] === 3 || w.water[t]) continue;
    const least = w.dev[t] === 2 ? LINES.green : LINES.shown;
    for (let s = 0; s < 49; s++) if (level(t * 49 + s) >= least) add(t * 49 + s);
  }
  // ---- joined: a tree of the most worn, then the rings that go round something ----
  const links: { a: number; b: number; s: number }[] = [];
  for (const a of nodes.values())
    for (let d = 0; d < 3; d++) {
      const b = nodes.get(beside(w, a.c, d));
      if (b) links.push({ a: a.c, b: b.c, s: Math.min(a.q, b.q) + (a.q + b.q) / 100 + tie(a.c, b.c) / 100 });
    }
  links.sort((x, y) => y.s - x.s || x.a - y.a);
  const root = new Map<number, number>(),
    find = (x: number) => {
      let r = x;
      for (let p = root.get(r); p !== undefined; p = root.get(r)) r = p;
      if (r !== x) root.set(x, r);
      return r;
    },
    join = (a: number, b: number) => {
      const A = add(a),
        B = add(b);
      if (A.to.includes(b)) return;
      A.to.push(b);
      B.to.push(a);
      const ra = find(a),
        rb = find(b);
      if (ra !== rb) root.set(ra, rb);
    };
  const near = (a: number, b: number, far: number) => {
    let edge = [a];
    const seen = new Set(edge);
    for (let k = 0; k < far && edge.length; k++) {
      const next: number[] = [];
      for (const x of edge)
        for (const y of add(x).to) {
          if (y === b) return true;
          if (!seen.has(y)) {
            seen.add(y);
            next.push(y);
          }
        }
      edge = next;
    }
    return false;
  };
  const closing = links.filter(({ a, b }) => {
    if (find(a) === find(b)) return true;
    join(a, b);
    return false;
  });
  for (const { a, b } of closing) if (!near(a, b, LINES.ring)) join(a, b);
  // ---- every farm's gate joined to the ways, along the most walked ground between ----
  const doors = new Map<number, number>(); // the small hex outside a house's gate: the house
  for (let h = 0; h < w.N; h++) {
    if (w.dev[h] !== 3) continue;
    const g = gatePoint(w, h),
      out = g ? w.nb[h * 6 + w.gate[h]] : -1;
    if (g && out >= 0 && !w.water[out] && w.dev[out] !== 3) doors.set(h, cellAt(w, out, g[0], g[1]));
  }
  const big = new Map<number, number>();
  for (const c of nodes.keys()) big.set(find(c), (big.get(find(c)) ?? 0) + 1);
  for (const c of doors.values()) {
    if (nodes.has(c) && (big.get(find(c)) ?? 0) > LINES.piece) continue;
    const own = nodes.has(c) ? find(c) : -1,
      far = new Map([[c, 0]]),
      prev = new Map<number, number>(),
      open: [number, number][] = [[0, c]];
    while (open.length) {
      open.sort((x, y) => y[0] - x[0] || y[1] - x[1]);
      const [d, x] = open.pop() as [number, number];
      if (d > (far.get(x) ?? 0)) continue;
      if (x !== c && nodes.has(x) && find(x) !== own) {
        for (let p = x, q = prev.get(x); q !== undefined; p = q, q = prev.get(q)) join(q, p);
        break;
      }
      if (d > LINES.reach) break;
      for (let k = 0; k < 6; k++) {
        const y = beside(w, x, k);
        if (level(y) < 0) continue;
        const e = d + 1 + 6 / (1 + times(level(y)));
        if (e >= (far.get(y) ?? Infinity)) continue;
        far.set(y, e);
        prev.set(y, x);
        open.push([e, y]);
      }
    }
  }
  // ---- short side ways and small pieces dropped ----
  const doorAt = new Set(doors.values()),
    drop = (c: number) => {
      for (const y of add(c).to) add(y).to = add(y).to.filter((x) => x !== c);
      nodes.delete(c);
    };
  for (let round = 0; round < 3; round++)
    for (const c of [...nodes.keys()]) {
      if (nodes.get(c)?.to.length !== 1 || doorAt.has(c)) continue;
      const way = [c];
      let last = -1,
        x = c;
      while (way.length <= LINES.stub) {
        const next = add(x).to.find((y) => y !== last);
        if (next === undefined || add(next).to.length !== 2 || doorAt.has(next)) {
          if (next !== undefined && add(next).to.length > 2 && way.length < LINES.stub) for (const y of way) drop(y);
          break;
        }
        last = x;
        x = next;
        way.push(x);
      }
    }
  const seen = new Set<number>();
  for (const c of [...nodes.keys()]) {
    if (seen.has(c) || !nodes.has(c)) continue;
    const all = [c];
    seen.add(c);
    for (const x of all)
      for (const y of add(x).to)
        if (!seen.has(y)) {
          seen.add(y);
          all.push(y);
        }
    if (all.length < LINES.piece && !all.some((x) => doorAt.has(x))) for (const x of all) nodes.delete(x);
  }
  // ---- widths, by use, and narrowing where a way gives out ----
  const W = LINES.width;
  for (const n of nodes.values()) n.width = Math.min(W.most, W.least + W.double * Math.max(0, n.q - LINES.shown));
  for (let r = 0; r < 6; r++) {
    const next = [...nodes.values()].map((n) =>
      n.to.length < 2 && !doorAt.has(n.c)
        ? W.least * 0.7
        : n.width / 2 + n.to.reduce((s, y) => s + add(y).width, 0) / (2 * (n.to.length || 1)),
    );
    let k = 0;
    for (const n of nodes.values()) n.width = next[k++];
  }
  // ---- into the yards by the gates, and eased ----
  let made = -1;
  for (const [h, c] of doors) {
    const n = nodes.get(c),
      g = gatePoint(w, h);
    if (!n || !g || !n.to.length) continue;
    const l = 0.45 * w.R,
      d = Math.hypot(g[0] - w.hx[h], g[1] - w.hy[h]) || 1,
      put = (x: number, y: number, to: Node[]): Node => {
        const p: Node = { c: made--, x, y, q: n.q, to: to.map((t) => t.c), held: true, width: Math.max(n.width, 3) };
        for (const t of to) t.to.push(p.c);
        nodes.set(p.c, p);
        return p;
      };
    const at = put(g[0], g[1], [n]);
    put(w.hx[h] + ((g[0] - w.hx[h]) / d) * l, w.hy[h] + ((g[1] - w.hy[h]) / d) * l, [at]);
  }
  for (let r = 0; r < LINES.ease; r++) {
    const moved: [Node, number, number][] = [];
    for (const n of nodes.values()) {
      if (n.held || n.to.length < 2) continue;
      let x = 0,
        y = 0;
      for (const t of n.to) {
        x += add(t).x / n.to.length;
        y += add(t).y / n.to.length;
      }
      moved.push([n, (n.x + x) / 2, (n.y + y) / 2]);
    }
    for (const [n, x, y] of moved) [n.x, n.y] = clear(w, n, x, y);
  }
  return drawn(w, nodes, add);
}
// (x, y), where node n is eased to, kept LINES.off clear of the yards beside its tile, and off water.
function clear(w: World, n: Node, x: number, y: number): [number, number] {
  const t = Math.floor(n.c / 49);
  for (let k = 0; k < 6; k++) {
    const h = w.nb[t * 6 + k];
    if (h < 0 || (w.dev[h] !== 3 && !w.water[h])) continue;
    const dx = x - w.hx[h],
      dy = y - w.hy[h],
      m = Math.max(Math.abs(dx), Math.abs(dx) / 2 + (Math.abs(dy) * Math.sqrt(3)) / 2),
      least = w.HW / 2 + LINES.off;
    if (m >= least || m < 1) continue;
    x = w.hx[h] + (dx * least) / m;
    y = w.hy[h] + (dy * least) / m;
  }
  return [x, y];
}
const round = (v: number) => Math.round(v * 4) / 4;
// The lines as short curves by the tile they lie on, run through each joint, and the fords where they cross a river.
function drawn(w: World, nodes: Map<number, Node>, at: (c: number) => Node) {
  const byTile = new Map<number, Curve[]>(),
    fords = new Map<number, Ford[]>();
  const curve = (n: Node, a: Node, b: Node | null) => {
    const from = [(a.x + n.x) / 2, (a.y + n.y) / 2],
      to = b ? [(b.x + n.x) / 2, (b.y + n.y) / 2] : [n.x, n.y],
      via = b ? [n.x, n.y] : [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
    const c = [...from, ...via, ...to].map(round);
    const tile = hexAt(w, c[2], c[3]);
    if (tile < 0 || w.water[tile]) return;
    if (!byTile.has(tile)) byTile.set(tile, []);
    byTile.get(tile)?.push([...c, Math.round(n.width)] as unknown as Curve);
  };
  for (const n of nodes.values()) {
    const by = n.to.map(at).sort((a, b) => b.q - a.q || a.c - b.c);
    if (by.length === 1) curve(n, by[0], null);
    // through a joint the straightest pair runs on; the rest come to it
    let best: [Node, Node] | null = null,
      turn = Infinity;
    for (let i = 0; i < by.length; i++)
      for (let j = i + 1; j < by.length; j++) {
        const [a, b] = [by[i], by[j]],
          cos =
            ((a.x - n.x) * (b.x - n.x) + (a.y - n.y) * (b.y - n.y)) /
            (Math.hypot(a.x - n.x, a.y - n.y) * Math.hypot(b.x - n.x, b.y - n.y) || 1);
        if (cos < turn) {
          turn = cos;
          best = [a, b];
        }
      }
    if (best) {
      curve(n, best[0], best[1]);
      for (const a of by) if (!best.includes(a)) curve(n, a, null);
    }
    if (n.c < 0) continue;
    const t = Math.floor(n.c / 49);
    if (!w.river[t] || w.water[t]) continue;
    for (const l of Rivers.lines(w, t))
      for (const b of by)
        for (let k = 1; k < l.length; k++) {
          const p = cross(n, b, l[k - 1], l[k]);
          if (!p) continue;
          const had = fords.get(t) ?? [],
            dl = Math.hypot(l[k][0] - l[k - 1][0], l[k][1] - l[k - 1][1]) || 1,
            same = had.find((f) => Math.hypot(f.x - p[0], f.y - p[1]) < 14);
          if (same) same.width = Math.max(same.width, n.width);
          else
            had.push({
              x: p[0],
              y: p[1],
              dir: [-(l[k][1] - l[k - 1][1]) / dl, (l[k][0] - l[k - 1][0]) / dl],
              wide: l[k][2],
              width: n.width,
            });
          fords.set(t, had);
        }
  }
  return { byTile, fords };
}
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
export type { Levels };
export { LINES, smallRoads, levelsOf };

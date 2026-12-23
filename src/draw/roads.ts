// @sys draw/roads [presentation]: the roads' network on the map, worked out from the worn tiles: which are joined, and the curves they are drawn as
import type { World } from '../types.ts';
import { hexLocator } from '../world/grid.ts';
import * as Rivers from './rivers.ts';
import { smallRoads, levelsOf, LINES } from './smallroads.ts';
import type { Levels } from './smallroads.ts';
import { KIND } from '../world/rivers.ts';
// ===== The road network (Kim, 22 Dec 2026). The simulation wears tiles (sim/paths); drawn from tile centre to tile centre they made
// spokes and stubs. So the lanes are read as one network: joined into ways, run on through junctions, eased into one curve, over a river once. =====

// A piece of a way: a quadratic curve [x0, y0, cx, cy, x1, y1] in map units and its width.
type Curve = [number, number, number, number, number, number, number];
type Pt = [number, number];
type Locator = ReturnType<typeof hexLocator>;
// A way's ford: where it crosses the middle of the river, its direction there, the water's width and the way's.
type Ford = { x: number; y: number; dir: Pt; wide: number; width: number };
// The curves by the tile each has its middle on, the fords by theirs, and the key of the ground they were worked out from.
type Network = { key: number; byTile: Map<number, Curve[]>; fords: Map<number, Ford[]> };
// A way before it is shaped: its tiles in order, its width at each, and the houses whose gate it runs to at its first and last tile (-1 none).
type Way = { tiles: number[]; widths: number[]; from: number; to: number };
// A point of a way's line: where it is, the way's width there, whether it is held (a gate, a ford, a meeting), and the side of the river
// it keeps to (1 or -1, as sideOf; 0 off the rivers and over a ford).
type Knot = { x: number; y: number; width: number; held: boolean; side: number };

const MID = 5; // the middle point of a river tile's course (draw/rivers lines)
const ROADS = {
  // the wear from which a tile is a road: a lane, a way several households share (Kim, VB-402). A lesser way is drawn only where it
  // carries a road on, as a footpath: from a farm's gate to the road, and on from a road's loose end (Kim, 22 Dec 2026)
  lane: 3,
  width: { main: 9.5, side: 7.5, gate: 5.5, foot: 4.6, end: 1.6 }, // end: where a footpath gives out
  main: 6, // tiles from which a way is a main one
  yard: 0.45, // how far from a house's middle its way ends, in hex radii: inside the gate, short of the buildings
  reach: 9, // the furthest a gate's footpath looks for a road, in tiles of path
  on: 7, // the furthest a road's loose end runs on as a footpath, in tiles
  step: 0.3, // between a line's knots, in hex radii
  ease: 20, // rounds of easing, twice over: each moves a knot halfway to the middle of its neighbours, so a corner opens to a curve about two tiles long
  wander: 0.35, // how far a way strays from its tiles' centres before it is eased, in hex radii, and over how many
  bends: 5,
  bank: 5, // bare bank between a river's water and a road beside it, in map units
};
const greenAt = (w: World, i: number) => w.dev[i] === 2;
const walked = (w: World, i: number) =>
  i >= 0 && w.dev[i] < 2 && !w.water[i] && (!w.river[i] || w.crossing[i] > 0) && w.worn[i] > 0;
// A tile of the road itself: worn to a lane, on land, a field, a meadow or a ford.
const lane = (w: World, i: number) => walked(w, i) && w.worn[i] >= ROADS.lane;
// How much a tile is walked, in doublings of its count: ways that part keep to the more walked, and a day's crossings change it seldom.
const heat = (w: World, i: number) => Math.floor(Math.log2(1 + w.wear[i]));
const pairHash = (i: number, j: number) =>
  (Math.imul(Math.min(i, j) ^ 0x9e3779b9, 2654435761) ^ Math.imul(Math.max(i, j), 40503)) >>> 0;
// The strength of tile i as a road, and of the link between two neighbours (a fixed number by pair settles ties).
const strength = (w: World, i: number) => (greenAt(w, i) ? 1000 : 32 * w.worn[i] + heat(w, i));
const link = (w: World, i: number, j: number) => Math.min(strength(w, i), strength(w, j)) + pairHash(i, j) / 2 ** 33;

// The tile a house's way runs to: outside its gate (sim/entrances: every walk crosses there), or where it has none (open on every side)
// the green beside it, else the most worn tile; -1 where nothing beside it is worn.
function door(w: World, h: number) {
  const side = w.gate ? w.gate[h] : -1,
    to = (j: number) => walked(w, j) || (j >= 0 && greenAt(w, j));
  if (side >= 0) return to(w.nb[h * 6 + side]) ? w.nb[h * 6 + side] : -1;
  let best = -1;
  for (let k = 0; k < 6; k++) {
    const j = w.nb[h * 6 + k];
    if (to(j) && (best < 0 || link(w, j, j) > link(w, best, best))) best = j;
  }
  return best;
}
// The ways onto a green (Kim, VB-402): of its six sides at most three bring a road, never two side by side, so the green keeps open
// ground between them. The sides' road tiles are taken most worn first (the lower side settles ties). The directions (0..5) taken.
function greenWays(w: World, g: number) {
  const sides = [0, 1, 2, 3, 4, 5].filter((k) => lane(w, w.nb[g * 6 + k])),
    kept: number[] = [];
  sides.sort((a, b) => strength(w, w.nb[g * 6 + b]) - strength(w, w.nb[g * 6 + a]) || a - b);
  for (const k of sides) if (!kept.includes((k + 1) % 6) && !kept.includes((k + 5) % 6)) kept.push(k);
  return kept;
}

// ---- which tiles are joined ----
type Graph = Map<number, number[]>;
const joins = (g: Graph, i: number) => g.get(i) ?? [];
function join(g: Graph, a: number, b: number) {
  joins(g, a).push(b);
  joins(g, b).push(a);
}
function part(g: Graph, a: number, b: number) {
  g.set(
    a,
    joins(g, a).filter((x) => x !== b),
  );
  g.set(
    b,
    joins(g, b).filter((x) => x !== a),
  );
}
// Whether a ring of tiles goes round some tile: more tiles lie within it than a triangle or two rows side by side have (the shoelace
// area of the ring of centres, in hexes, less its own half tiles: Pick's theorem on the hex lattice).
function encloses(w: World, ring: number[]) {
  let twice = 0;
  for (let k = 0; k < ring.length; k++) {
    const a = ring[k],
      b = ring[(k + 1) % ring.length];
    twice += w.hx[a] * w.hy[b] - w.hx[b] * w.hy[a];
  }
  const hexes = Math.abs(twice) / 2 / (1.5 * w.R * w.HW);
  return hexes - ring.length / 2 + 1 > 0.5;
}
function pathIn(g: Graph, a: number, b: number) {
  const prev = new Map([[a, -1]]),
    queue = [a];
  for (const x of queue) {
    if (x === b) break;
    for (const y of joins(g, x))
      if (!prev.has(y)) {
        prev.set(y, x);
        queue.push(y);
      }
  }
  const out: number[] = [];
  for (let x = b; x >= 0; x = prev.get(x) ?? -1) out.push(x);
  return out;
}
// The road tiles and greens joined: the strongest links first, and a link that closes a ring only if the ring goes round something. So a
// patch of worn ground is a tree of ways, not a net, and a road round a field stays whole.
function graph(w: World): Graph {
  const g: Graph = new Map(),
    links: { a: number; b: number; s: number }[] = [];
  for (let i = 0; i < w.N; i++) if (lane(w, i) || greenAt(w, i)) g.set(i, []);
  const onto = new Map<number, number[]>();
  for (const i of g.keys()) if (greenAt(w, i)) onto.set(i, greenWays(w, i));
  for (const i of g.keys())
    for (let k = 0; k < 6; k++) {
      const j = w.nb[i * 6 + k];
      if (j <= i || !g.has(j)) continue;
      if (greenAt(w, i) && !onto.get(i)?.includes(k)) continue;
      if (greenAt(w, j) && !onto.get(j)?.includes((k + 3) % 6)) continue;
      links.push({ a: i, b: j, s: link(w, i, j) });
    }
  links.sort((x, y) => y.s - x.s);
  const root = new Map<number, number>(),
    find = (x: number): number => {
      let r = x;
      for (let p = root.get(r); p !== undefined; p = root.get(r)) r = p;
      if (r !== x) root.set(x, r);
      return r;
    };
  const closing = links.filter(({ a, b }) => {
    const ra = find(a),
      rb = find(b);
    if (ra === rb) return true;
    root.set(ra, rb);
    join(g, a, b);
    return false;
  });
  for (const { a, b } of closing) if (encloses(w, pathIn(g, a, b))) join(g, a, b);
  return g;
}
// A stub of one tile beside the road it leaves (it touches the road before the junction or after it) is no way of its own: parted. Not a
// green, nor a tile before a gate.
function trim(w: World, g: Graph, doors: Set<number>) {
  for (const i of [...g.keys()]) {
    const [x] = joins(g, i);
    if (joins(g, i).length !== 1 || greenAt(w, i) || doors.has(i) || joins(g, x).length < 3) continue;
    if (!joins(g, x).some((y) => y !== i && w.nb.slice(i * 6, i * 6 + 6).includes(y))) continue;
    part(g, i, x);
    g.delete(i);
  }
}

// ---- the ways through it ----
const at = (w: World, i: number): Pt =>
  greenAt(w, i) ? [w.hx[i] + 0.3 * w.R, w.hy[i] + 0.34 * w.R] : [w.hx[i], w.hy[i]]; // on a green, the open ground by the well
const unit = (a: Pt, b: Pt): Pt => {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
};
// Where a way goes on from tile i, by the tile it comes from: the ways out paired straightest first, only pairs that run fairly straight
// on (120 degrees or more); at a tile with two ways out they are one way whatever the turn.
function runsOn(w: World, g: Graph, i: number) {
  const out = joins(g, i),
    on = new Map<number, number>(),
    pairs: { a: number; b: number; cos: number; s: number }[] = [];
  const c: Pt = [w.hx[i], w.hy[i]],
    dir = out.map((j) => unit(c, [w.hx[j], w.hy[j]]));
  for (let x = 0; x < out.length; x++)
    for (let y = x + 1; y < out.length; y++)
      pairs.push({
        a: out[x],
        b: out[y],
        cos: Math.round(100 * (dir[x][0] * dir[y][0] + dir[x][1] * dir[y][1])),
        s: Math.min(link(w, i, out[x]), link(w, i, out[y])),
      });
  pairs.sort((p, q) => p.cos - q.cos || q.s - p.s);
  for (const p of pairs) {
    if (on.has(p.a) || on.has(p.b) || (out.length > 2 && p.cos > -45)) continue;
    on.set(p.a, p.b);
    on.set(p.b, p.a);
  }
  return on;
}
// The network's links gathered into ways, each run on through every junction it goes straight through; longest first.
function strokes(w: World, g: Graph): Way[] {
  const on = new Map([...g.keys()].map((i) => [i, runsOn(w, g, i)])),
    done = new Set<string>(),
    key = (a: number, b: number) => (a < b ? `${a},${b}` : `${b},${a}`),
    ways: Way[] = [];
  const follow = (tiles: number[]) => {
    for (;;) {
      const [a, b] = tiles.slice(-2),
        next = on.get(b)?.get(a);
      if (next === undefined || done.has(key(b, next))) return tiles;
      done.add(key(b, next));
      tiles.push(next);
    }
  };
  for (const i of g.keys())
    for (const j of joins(g, i)) {
      if (done.has(key(i, j))) continue;
      done.add(key(i, j));
      const ahead = follow([i, j]),
        tiles = [...follow([j, i]).slice(2).reverse(), ...ahead];
      const width = tiles.length >= ROADS.main ? ROADS.width.main : ROADS.width.side;
      ways.push({ tiles, widths: tiles.map(() => width), from: -1, to: -1 });
    }
  return ways.sort((a, b) => b.tiles.length - a.tiles.length || a.tiles[0] - b.tiles[0]);
}
// The footpath from a farm's gate at tile `from` to the nearest tile `there`, over the most worn ground; none within ROADS.reach.
function pathTo(w: World, from: number, there: (i: number) => boolean) {
  const far = new Map([[from, 0]]),
    prev = new Map<number, number>(),
    open = [from];
  while (open.length) {
    open.sort((a, b) => (far.get(b) ?? 0) - (far.get(a) ?? 0) || b - a);
    const x = open.pop() as number,
      d = far.get(x) ?? 0;
    if (x !== from && there(x)) {
      const tiles = [x];
      for (let p = prev.get(x); p !== undefined; p = prev.get(p)) tiles.push(p);
      return tiles.reverse();
    }
    if (d > ROADS.reach) break;
    for (let k = 0; k < 6; k++) {
      const y = w.nb[x * 6 + k];
      if (!walked(w, y) && !(y >= 0 && greenAt(w, y))) continue;
      const e = d + (w.worn[y] === 1 ? 1.8 : 1);
      if (e >= (far.get(y) ?? Infinity)) continue;
      if (!far.has(y)) open.push(y);
      far.set(y, e);
      prev.set(y, x);
    }
  }
  return null;
}
// On from a road's loose end `i`, reached from `before`: the most walked tile that does not turn back beside the way, while it is a path.
function runOut(w: World, g: Graph, onFoot: Set<number>, before: number, i: number) {
  const tiles = [before, i];
  while (tiles.length < ROADS.on + 2) {
    const [a, x] = tiles.slice(-2);
    let best = -1;
    for (let k = 0; k < 6; k++) {
      const y = w.nb[x * 6 + k];
      if (!walked(w, y) || w.worn[y] < 2 || g.has(y) || tiles.includes(y)) continue;
      if (w.nb.slice(y * 6, y * 6 + 6).includes(a)) continue;
      if (best < 0 || link(w, x, y) > link(w, x, best)) best = y;
    }
    if (best < 0) break;
    tiles.push(best);
    if (onFoot.has(best)) break;
  }
  return tiles.slice(1);
}

// ---- their shape ----
// The nearest point to p on the line, how far it is, and the line's direction there.
function nearest(p: Pt, line: Pt[]) {
  let q = line[0],
    dir: Pt = [1, 0],
    far = Infinity;
  for (let k = 1; k < line.length; k++) {
    const a = line[k - 1],
      dx = line[k][0] - a[0],
      dy = line[k][1] - a[1],
      l2 = dx * dx + dy * dy || 1,
      t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)),
      x = a[0] + t * dx,
      y = a[1] + t * dy,
      d = Math.hypot(p[0] - x, p[1] - y);
    if (d >= far) continue;
    far = d;
    q = [x, y];
    dir = unit(a, line[k]);
  }
  return { q, dir, far };
}
// The ground the ways are drawn on: which tile a point is on, and the rivers' courses by tile (draw/rivers lines), each [points, width].
type Ground = {
  w: World;
  loc: Locator;
  courses: Map<number, { line: Pt[]; width: number }[]>;
  fords: Map<number, Ford[]>;
};
function coursesAt(gr: Ground, i: number) {
  const had = gr.courses.get(i);
  if (had) return had;
  const { w } = gr,
    lines = i >= 0 && w.river[i] && !w.water[i] ? Rivers.lines(w, i) : [];
  lines.sort((a, b) => Number(a.trib) - Number(b.trib)); // the main course first
  const list = lines.map((l) => ({ line: l.map(([x, y]): Pt => [x, y]), width: Math.max(...l.map((p) => p[2])) }));
  gr.courses.set(i, list);
  return list;
}
// Which bank of tile i's river p is on: 1 or -1, one sign all down the course.
function sideOf(gr: Ground, i: number, p: Pt) {
  const [main] = coursesAt(gr, i),
    { q, dir } = nearest(p, main.line);
  return dir[0] * (p[1] - q[1]) - dir[1] * (p[0] - q[0]) < 0 ? -1 : 1;
}
// p moved off the water of the rivers in its tile and those round it, onto the bank `side` of them.
function ashore(gr: Ground, p: Pt, side: number, half: number): Pt {
  const { w } = gr,
    t = gr.loc(p[0], p[1], [0, 0]);
  if (t < 0) return p;
  let out = p;
  for (let k = -1; k < 6; k++)
    for (const { line, width } of coursesAt(gr, k < 0 ? t : w.nb[t * 6 + k])) {
      const { q, dir, far } = nearest(out, line),
        off = width / 2 + half + ROADS.bank,
        on = dir[0] * (out[1] - q[1]) - dir[1] * (out[0] - q[0]) < 0 ? -1 : 1;
      if (on === side && far >= off) continue;
      if (on !== side && far > off + 0.5 * w.R) continue; // another reach, not the one it walks along
      out = [q[0] - dir[1] * off * side, q[1] + dir[0] * off * side];
    }
  return out;
}
// Where a way over river tiles goes: along the bank it comes by, once straight over at the ford that lies best for it, and on along the other
// bank. tiles[a..b] are the river tiles, `into` and `out` the places before and after them (null where the way ends on the river).
function overRiver(gr: Ground, way: Way, a: number, b: number, into: Pt | null, out: Pt | null): Knot[] {
  const { w } = gr,
    tiles = way.tiles.slice(a, b + 1),
    s1 = out ? sideOf(gr, tiles[tiles.length - 1], out) : 0,
    s0 = into ? sideOf(gr, tiles[0], into) : s1 || 1,
    last = s1 || s0;
  let ford = -1,
    at: { q: Pt; dir: Pt } | null = null,
    best = Infinity;
  if (into && out && s0 !== last)
    tiles.forEach((i, k) => {
      const { line } = coursesAt(gr, i)[0];
      for (let n = 1; n < line.length - 1; n++) {
        if (w.river[i] >= KIND.brook && n !== MID) continue; // a stream or a river has one ford, at the middle of its tile (draw/rivers)
        const d =
          Math.hypot(line[n][0] - into[0], line[n][1] - into[1]) + Math.hypot(line[n][0] - out[0], line[n][1] - out[1]);
        if (d >= best) continue;
        best = d;
        ford = k;
        at = { q: line[n], dir: unit(line[n - 1], line[n + 1]) };
      }
    });
  return tiles.flatMap((i, k): Knot[] => {
    const width = way.widths[a + k],
      [course] = coursesAt(gr, i);
    if (k === ford && at) {
      const { q, dir } = at as { q: Pt; dir: Pt },
        off = course.width / 2 + width / 2 + ROADS.bank;
      const had = gr.fords.get(i) ?? [], // ways that share a ford share its bed, as wide as the widest
        same = had.find((f) => f.x === q[0] && f.y === q[1]);
      if (same) same.width = Math.max(same.width, width);
      else gr.fords.set(i, [...had, { x: q[0], y: q[1], dir: [-dir[1], dir[0]], wide: course.width, width }]);
      return [s0, 0, last].map((side, n) => {
        const e = off * (n === 0 ? s0 : n === 2 ? last : 0);
        return { x: q[0] - dir[1] * e, y: q[1] + dir[0] * e, width, held: true, side };
      });
    }
    const side = ford < 0 || k < ford ? s0 : last,
      [x, y] = ashore(gr, [w.hx[i], w.hy[i]], side, width / 2);
    return [{ x, y, width, held: false, side }];
  });
}
// A smooth wander of the land's own, so a long road is not ruled with a ruler: [-0.5, 0.5] by place and purpose.
function wander(w: World, x: number, y: number, s: number) {
  const l = ROADS.bends * w.R;
  return 0.5 * Math.sin(x / l + 2.1 * Math.sin(y / l + s) + 1.7 * s) * Math.cos(y / (1.3 * l) + s);
}
// The knots a way is laid through, before it is eased: in at a gate, by its tiles' places, along the banks and over the fords.
// `first` and `last`: where it meets the lines already drawn.
function knots(gr: Ground, way: Way, first: Pt | null, last: Pt | null): Knot[] {
  const { w } = gr,
    { tiles, widths } = way,
    river = (i: number) => coursesAt(gr, i).length > 0,
    place = (k: number): Pt | null => (k >= 0 && k < tiles.length ? at(w, tiles[k]) : null),
    house = (h: number): Pt | null => (h >= 0 ? [w.hx[h], w.hy[h]] : null),
    out: Knot[] = [];
  const gate = (h: number, i: number, width: number) =>
    [ROADS.yard * w.R, w.HW / 2].map((d): Knot => {
      const u = unit([w.hx[h], w.hy[h]], [w.hx[i], w.hy[i]]);
      return { x: w.hx[h] + u[0] * d, y: w.hy[h] + u[1] * d, width, held: true, side: 0 };
    });
  if (way.from >= 0) out.push(...gate(way.from, tiles[0], widths[0]));
  for (let k = 0; k < tiles.length; k++) {
    const i = tiles[k];
    if (!river(i)) {
      const [x, y] = at(w, i),
        far = greenAt(w, i) ? 0 : 2 * ROADS.wander * w.R;
      out.push({
        x: x + far * wander(w, x, y, 1),
        y: y + far * wander(w, x, y, 2),
        width: widths[k],
        held: false,
        side: 0,
      });
      continue;
    }
    const a = k;
    while (k + 1 < tiles.length && river(tiles[k + 1])) k++;
    out.push(
      ...overRiver(gr, way, a, k, place(a - 1) ?? house(way.from) ?? first, place(k + 1) ?? house(way.to) ?? last),
    );
  }
  if (way.to >= 0) out.push(...gate(way.to, tiles[tiles.length - 1], widths[widths.length - 1]).reverse());
  // a meeting stands in for its tile's own place, unless that is a ford it comes over
  if (first) out.splice(0, out[0].held ? 0 : 1, { x: first[0], y: first[1], width: widths[0], held: true, side: 0 });
  if (last) {
    if (!out[out.length - 1].held) out.pop();
    out.push({ x: last[0], y: last[1], width: widths[widths.length - 1], held: true, side: 0 });
  }
  return out;
}
// The knots with more between them, ROADS.step apart.
function spaced(w: World, line: Knot[]): Knot[] {
  const out = [line[0]];
  for (let k = 1; k < line.length; k++) {
    const a = line[k - 1],
      b = line[k],
      n = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.y - a.y) / (ROADS.step * w.R))),
      ford = a.held && b.held && (a.side !== 0 || b.side !== 0); // over the water, straight
    for (let s = 1; s < n; s++) {
      const t = s / n;
      out.push({
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
        width: a.width + (b.width - a.width) * t,
        held: ford,
        side: ford ? 0 : t < 0.5 ? a.side : b.side,
      });
    }
    out.push(b);
  }
  return out;
}
// The line without the knots that have drawn close together (easing round a yard or a gate bunches them), which would turn it in a few steps.
const sparse = (w: World, line: Knot[]) => {
  const out: Knot[] = [];
  line.forEach((p, k) => {
    const a = out[out.length - 1],
      last = line[line.length - 1];
    const near = (b: Knot) => Math.hypot(p.x - b.x, p.y - b.y) < 0.6 * ROADS.step * w.R;
    if (p.held || k === 0 || k === line.length - 1 || !(near(a) || near(last))) out.push(p);
  });
  return out;
};
// The middles of the tiles a way may not lie on, of the one p is on and those round it: yards and water.
function barred(gr: Ground, p: Knot): Pt[] {
  const { w } = gr,
    t = gr.loc(p.x, p.y, [0, 0]);
  if (t < 0) return [];
  return [t, ...[0, 1, 2, 3, 4, 5].map((k) => w.nb[t * 6 + k])]
    .filter((i) => i >= 0 && (w.water[i] || w.dev[i] === 3))
    .map((i): Pt => [w.hx[i], w.hy[i]]);
}
// Whether a way `half` wide to each side may lie at (x, y): it touches none of those tiles, the hexes measured across their three pairs of sides.
function free(w: World, bars: Pt[], x: number, y: number, half: number) {
  for (const [hx, hy] of bars) {
    const dx = Math.abs(x - hx),
      dy = Math.abs(y - hy);
    if (Math.max(dx, dx / 2 + (dy * Math.sqrt(3)) / 2) < w.HW / 2 + half + 1.5) return false;
  }
  return true;
}
// The line eased into one curve, each knot drawn toward the middle of its neighbours time and again while it keeps off yards and water. A
// yard of its own is no ground for it either, but for the held knots at the gate.
function eased(gr: Ground, line: Knot[]): Knot[] {
  const bars = line.map((p) => barred(gr, p));
  let now = line;
  for (let n = 0; n < ROADS.ease; n++)
    now = now.map((p, k) => {
      if (k === 0 || k === now.length - 1) return p;
      const a = now[k - 1],
        b = now[k + 1],
        width = p.width / 2 + (a.width + b.width) / 4;
      if (p.held) return { ...p, width };
      let to: Pt = [p.x / 2 + (a.x + b.x) / 4, p.y / 2 + (a.y + b.y) / 4];
      if (p.side) to = ashore(gr, to, p.side, p.width / 2);
      if (!free(gr.w, bars[k], to[0], to[1], p.width / 2) && free(gr.w, bars[k], p.x, p.y, p.width / 2))
        return { ...p, width };
      return { ...p, x: to[0], y: to[1], width };
    });
  return now;
}
// ---- the network of a world ----
// The key of what the network is worked out from: the stages and doublings of the wear, what stands on the tiles, and the gates.
// @reads w.worn, w.wear, w.gate: per tile, over the whole map each time a chunk is painted; drawn as they stand, no rule of play asked
function keyOf(w: World) {
  let h = w.N;
  for (let i = 0; i < w.N; i++) {
    const s = w.worn[i] ? 64 * w.worn[i] + heat(w, i) : 0,
      g = w.dev[i] === 3 && w.gate ? w.gate[i] + 2 : 0;
    if (s || w.dev[i]) h = Math.imul(h ^ (i * 4096 + s * 40 + w.dev[i] * 8 + g), 2654435761);
  }
  return h;
}
// The houses by the tile outside their gate.
function gatesOf(w: World) {
  const gates = new Map<number, number[]>();
  for (let h = 0; h < w.N; h++) {
    const d = w.dev[h] === 3 ? door(w, h) : -1;
    if (d >= 0) gates.set(d, [...(gates.get(d) ?? []), h]);
  }
  return gates;
}
// The way carried on by a footpath from its last tile: `tiles` begins there. `gives`: it narrows away at its end.
function carry(way: Way, tiles: number[], gives: boolean) {
  const { foot, end } = ROADS.width,
    more = tiles.slice(1);
  way.tiles.push(...more);
  way.widths.push(...more.map((_, k) => (gives ? foot + ((end - foot) * (k + 1)) / more.length : foot)));
}
const reversed = (way: Way) => {
  way.tiles.reverse();
  way.widths.reverse();
  [way.from, way.to] = [way.to, way.from];
};
// Every way of the network, the roads first, longest first. A road that ends before a gate runs on into the yard; one with a loose end is
// carried on by the footpath from the gate that comes to it, or by the one that runs out from it, as one line. Every gate left over has
// a short lane to the road outside it, or a footpath to the nearest.
function waysOf(w: World, g: Graph, gates: Map<number, number[]>): Way[] {
  const roads = strokes(w, g),
    road = (i: number) => joins(g, i).length > 0,
    loose = (i: number) => joins(g, i).length === 1 && !greenAt(w, i),
    onFoot = new Set<number>(),
    ends = new Set<number>(),
    paths: Way[] = [],
    { gate, foot } = ROADS.width;
  for (const way of roads)
    for (let n = 0; n < 2; n++, reversed(way)) {
      const last = way.tiles[way.tiles.length - 1];
      if (loose(last)) way.to = gates.get(last)?.shift() ?? -1;
      if (loose(last) && way.to < 0) ends.add(last);
    }
  for (const [d, houses] of [...gates].sort((a, b) => a[0] - b[0]))
    for (const h of houses) {
      if (road(d) || onFoot.has(d) || greenAt(w, d)) {
        paths.push({ tiles: [d], widths: [gate], from: h, to: -1 });
        continue;
      }
      const tiles = pathTo(w, d, (i) => road(i) || onFoot.has(i));
      if (!tiles) continue;
      for (const i of tiles) if (!road(i)) onFoot.add(i);
      const end = tiles[tiles.length - 1],
        way = roads.find((r) => ends.has(end) && (r.tiles[0] === end || r.tiles[r.tiles.length - 1] === end));
      if (!way) {
        paths.push({ tiles, widths: tiles.map(() => foot), from: h, to: -1 });
        continue;
      }
      ends.delete(end);
      if (way.tiles[way.tiles.length - 1] !== end) reversed(way);
      carry(way, tiles.reverse(), false);
      way.to = h;
    }
  for (const way of roads)
    for (let n = 0; n < 2; n++, reversed(way)) {
      const last = way.tiles[way.tiles.length - 1];
      if (!ends.has(last)) continue;
      const tiles = runOut(w, g, onFoot, way.tiles[way.tiles.length - 2], last);
      carry(way, tiles, !onFoot.has(tiles[tiles.length - 1]));
      for (const t of tiles.slice(1)) onFoot.add(t);
    }
  return [...roads, ...paths];
}
// Where a way that comes to tile i from p meets the line that runs through it, wherever in the tile that is: by a river on the bank it comes
// by, else on the other.
function meeting(gr: Ground, i: number, p: Pt, line: Pt[] | undefined): Pt | null {
  if (!line) return null;
  const { w } = gr,
    mid: Pt = [(w.hx[i] + p[0]) / 2, (w.hy[i] + p[1]) / 2],
    [course] = coursesAt(gr, i);
  let on = line;
  if (course) {
    const dry = line.filter((q) => nearest(q, course.line).far > course.width / 2 + ROADS.bank),
      here = dry.filter((q) => sideOf(gr, i, q) === sideOf(gr, i, p));
    on = here.length ? here : dry;
  }
  if (!on.length) return null;
  const { q, far } = nearest(mid, on.length > 1 ? on : [on[0], on[0]]);
  return far < 1.5 * w.R ? q : null;
}
// The way's line, eased.
function shape(gr: Ground, way: Way, through: Map<number, Pt[]>): Knot[] {
  const { w } = gr,
    { tiles, from, to } = way,
    n = tiles.length - 1,
    ends = (i: number, h: number, next: number) => (h >= 0 ? null : meeting(gr, i, at(w, next), through.get(i))),
    first = ends(tiles[0], from, n ? tiles[1] : to),
    last = ends(tiles[n], to, n ? tiles[n - 1] : from),
    line = knots(gr, way, first, last);
  return eased(gr, sparse(w, eased(gr, spaced(w, line))));
}
// The lines cut into short curves, by the tile each has its middle on: each from the middle between two knots, bent by the next, to the
// middle after it, so they run into each other with no corner.
function cut(loc: Locator, lines: Knot[][]) {
  const byTile = new Map<number, Curve[]>();
  for (const line of lines)
    for (let k = 1; k < line.length; k++) {
      const a = line[k - 1],
        p = line[k],
        b = line[k + 1],
        from: Pt = k === 1 ? [a.x, a.y] : [(a.x + p.x) / 2, (a.y + p.y) / 2];
      if (!b && k > 1) break; // the last knot ends the curve before
      const end = k + 2 >= line.length,
        to: Pt = !b ? [p.x, p.y] : end ? [b.x, b.y] : [(p.x + b.x) / 2, (p.y + b.y) / 2],
        via: Pt = b ? [p.x, p.y] : [(a.x + p.x) / 2, (a.y + p.y) / 2],
        i = loc(via[0], via[1], [0, 0]);
      byTile.set(i, [...(byTile.get(i) ?? []), [...from, ...via, ...to, p.width]]);
    }
  return byTile;
}
function build(w: World, key: number): Network {
  const loc = hexLocator(w),
    gr: Ground = { w, loc, courses: new Map(), fords: new Map() },
    g = graph(w),
    gates = gatesOf(w),
    through = new Map<number, Pt[]>(),
    lines: Knot[][] = [];
  trim(w, g, new Set(gates.keys()));
  for (const way of waysOf(w, g, gates)) {
    const line = shape(gr, way, through);
    if (line.length > 1) lines.push(line);
    for (const i of way.tiles)
      if (!through.has(i))
        through.set(
          i,
          line.map((p): Pt => [p.x, p.y]),
        );
  }
  return { key, byTile: cut(loc, lines), fords: gr.fords };
}
const NETWORKS = new WeakMap<World, Network>(); // lint-allow: derived from the world alone, built again when its key changes
// The world's network as its ground now stands.
function network(w: World): Network {
  if (w.foot) return smallNetwork(w);
  const key = keyOf(w),
    had = NETWORKS.get(w);
  if (had && had.key === key) return had;
  const net = build(w, key);
  NETWORKS.set(w, net);
  return net;
}
// The same drawn from the small hexes: anew when a house, a gate or a field has changed, or enough of the wear (draw/smallroads LINES.anew).
type Small = { net: Network; levels: Levels; foot: World['foot'] };
const SMALLS = new WeakMap<World, Small>(); // lint-allow: derived from the world, for the picture alone
function smallNetwork(w: World): Network {
  let key = w.N;
  for (let i = 0; i < w.N; i++)
    if (w.dev[i])
      key = Math.imul(key ^ (i * 64 + w.dev[i] * 8 + (w.dev[i] === 3 && w.gate ? w.gate[i] + 1 : 0)), 2654435761);
  const was = SMALLS.get(w),
    had = was && was.foot === w.foot ? was : null,
    now = levelsOf(w, had ? had.levels : null),
    worn = !had || now.changed > LINES.anew * now.shown;
  if (had && !worn && had.net.key === key) return had.net;
  const levels = had && !worn ? had.levels : now.levels,
    net = { key, ...smallRoads(w, levels) };
  SMALLS.set(w, { net, levels, foot: w.foot });
  return net;
}
// The tiles whose curves differ between two networks: a change at one tile may move a way some tiles off.
function changed(a: Network | null, b: Network) {
  if (a === b) return [];
  const same = (i: number) => String(a?.byTile.get(i)) === String(b.byTile.get(i));
  return [...new Set([...(a ? a.byTile.keys() : []), ...b.byTile.keys()])].filter((i) => !same(i));
}
export type { Curve, Ford, Network };
export { ROADS, door, greenWays, network, changed };

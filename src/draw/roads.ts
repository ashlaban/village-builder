// @sys draw/roads [presentation]: the roads' network on the map, worked out from the worn tiles: which are joined, and the curves they are drawn as
import type { World } from '../types.ts';
import { hexLocator } from '../world/grid.ts';
// ===== The road network (Kim, 22 Dec 2026). The simulation wears tiles (sim/paths); drawn from tile centre to tile centre they made
// spokes and stubs. So the lanes are read as one network: joined into ways, each way run on through its junctions, straightened and rounded. =====

// A piece of a way: a quadratic curve [x0, y0, cx, cy, x1, y1] in map units, its width and its stage (3 a lane, 2 a footpath).
type Curve = [number, number, number, number, number, number, number, number];
type Pt = [number, number];
type Locator = ReturnType<typeof hexLocator>;
// The curves by the tile each has its middle on, and the key of the ground they were worked out from.
type Network = { key: number; byTile: Map<number, Curve[]> };
// A way before it is shaped: its tiles in order, the houses whose gate it runs to at its first and last tile (-1 none), its width and
// stage, and whether it narrows away at its end.
type Way = { tiles: number[]; from: number; to: number; width: number; stage: number; fades: boolean };

const ROADS = {
  // the wear from which a tile is a road: a lane, a way several households share (Kim, VB-402). A lesser way is drawn only where it
  // carries a road on, as a footpath: from a farm's gate to the road, and on from a road's loose end (Kim, 22 Dec 2026)
  lane: 3,
  width: { main: 9.5, side: 7.5, gate: 5.5, foot: 4.6 },
  main: 6, // tiles from which a way is a main one
  straighten: 0.42, // how far, in hex radii, a way may leave its tiles' centres: a zigzag of centres (0.43 R either side) runs straight
  round: 1.6, // the longest corner's rounding, in hex radii
  yard: 0.45, // how far from a house's middle its way ends, in hex radii: inside the gate, short of the buildings
  reach: 9, // the furthest a gate's footpath looks for a road, in tiles of path
  on: 7, // the furthest a road's loose end runs on as a footpath, in tiles
  piece: 0.8, // the longest piece of a curve, in hex radii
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
      ways.push({ tiles, from: -1, to: -1, width, stage: 3, fades: false });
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
// The nearest point to p on the line, and how far it is.
function nearest(p: Pt, line: Pt[]) {
  let q = line[0],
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
    if (d < far) {
      far = d;
      q = [x, y];
    }
  }
  return { q, far };
}
// Whether a line of `points` keeps to open ground: no point of it, nor the way's sides there, over a yard or water. own: the yards it runs to.
function clear(w: World, loc: Locator, points: Pt[], own: number[]) {
  const o = [0, 0],
    side = 0.18 * w.R;
  for (let k = 1; k < points.length; k++) {
    const a = points[k - 1],
      b = points[k],
      n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (0.3 * w.R))),
      [ux, uy] = unit(a, b);
    for (let s = 0; s <= n; s++)
      for (const e of [-side, side]) {
        const i = loc(a[0] + ((b[0] - a[0]) * s) / n - uy * e, a[1] + ((b[1] - a[1]) * s) / n + ux * e, o);
        if (i < 0 || w.water[i] || (w.dev[i] === 3 && !own.includes(i))) return false;
      }
  }
  return true;
}
// The way straightened: a run of its points is one straight line if all lie near it and it keeps to open ground.
function straighten(w: World, loc: Locator, points: Pt[], own: number[]): Pt[] {
  if (points.length < 3) return points;
  const ends = [points[0], points[points.length - 1]];
  let worst = 1,
    far = -1;
  for (let k = 1; k < points.length - 1; k++) {
    const d = nearest(points[k], ends).far;
    if (d > far) {
      far = d;
      worst = k;
    }
  }
  if (far <= ROADS.straighten * w.R && clear(w, loc, ends, own)) return ends;
  return [
    ...straighten(w, loc, points.slice(0, worst + 1), own).slice(0, -1),
    ...straighten(w, loc, points.slice(worst), own),
  ];
}
// Its corners rounded, each by a curve from a point before it to a point after it, less where the yard inside the corner is in the way.
function round(w: World, loc: Locator, points: Pt[], own: number[]): Pt[] {
  const out = [points[0]];
  for (let k = 1; k < points.length - 1; k++) {
    const p = points[k],
      a = points[k - 1],
      b = points[k + 1],
      u = unit(p, a),
      v = unit(p, b);
    let d = Math.min(
        ROADS.round * w.R,
        Math.hypot(a[0] - p[0], a[1] - p[1]) / 2,
        Math.hypot(b[0] - p[0], b[1] - p[1]) / 2,
      ),
      arc: Pt[] = [];
    for (let tries = 0; tries < 4; tries++, d /= 2) {
      arc = [];
      for (let t = 0; t <= 8; t++) {
        const s = (1 - t / 8) ** 2 * d,
          e = (t / 8) ** 2 * d;
        arc.push([p[0] + u[0] * s + v[0] * e, p[1] + u[1] * s + v[1] * e]);
      }
      if (clear(w, loc, arc, own)) break;
    }
    out.push(...arc);
  }
  out.push(points[points.length - 1]);
  return out;
}
// The line a way is drawn along: from yard to yard where it ends at gates.
function shape(w: World, loc: Locator, way: Way) {
  const own = [way.from, way.to].filter((h) => h >= 0),
    points = way.tiles.map((i) => at(w, i)),
    yard = (h: number, out: Pt): Pt => {
      const c: Pt = [w.hx[h], w.hy[h]],
        u = unit(c, out);
      return [c[0] + u[0] * ROADS.yard * w.R, c[1] + u[1] * ROADS.yard * w.R];
    };
  const line = straighten(w, loc, points, own);
  if (way.from >= 0) line.unshift(yard(way.from, points[0]));
  if (way.to >= 0) line.push(yard(way.to, points[points.length - 1]));
  return round(w, loc, line, own);
}
// The line with its first point moved onto the nearest of `lines` beside it, so a side way meets the road as a T, wherever that is in the tile.
function meet(w: World, line: Pt[], lines: Pt[][]): Pt[] {
  let hit: Pt | null = null,
    drop = 0,
    far = 1.2 * w.R;
  for (const other of lines)
    for (let k = 0; k < Math.min(2, line.length); k++) {
      const n = nearest(line[k], other);
      if (n.far >= far) continue;
      far = n.far;
      hit = n.q;
      drop = k;
    }
  return hit ? [hit, ...line.slice(Math.min(line.length - 1, Math.max(1, drop)))] : line;
}
const turned = (line: Pt[]) => [...line].reverse();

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
// A way as it is drawn, with the line it runs along.
type Drawn = { way: Way; line: Pt[] };
// The houses by the tile outside their gate.
function gatesOf(w: World) {
  const gates = new Map<number, number[]>();
  for (let h = 0; h < w.N; h++) {
    const d = w.dev[h] === 3 ? door(w, h) : -1;
    if (d >= 0) gates.set(d, [...(gates.get(d) ?? []), h]);
  }
  return gates;
}
// The roads, longest first. A road that ends before a gate runs on into the yard (its house is taken out of `gates`), and one that ends
// where a longer runs on through meets that one.
function roadsOf(w: World, loc: Locator, g: Graph, gates: Map<number, number[]>): Drawn[] {
  const through = new Map<number, Pt[]>(),
    meets = (i: number) => [through.get(i) ?? []].filter((line) => line.length),
    yardAt = (i: number) => (joins(g, i).length === 1 && !greenAt(w, i) ? (gates.get(i)?.shift() ?? -1) : -1);
  return strokes(w, g).map((way) => {
    const first = way.tiles[0],
      last = way.tiles[way.tiles.length - 1];
    way.from = yardAt(first);
    way.to = yardAt(last);
    let line = shape(w, loc, way);
    if (first !== last) {
      line = meet(w, line, meets(first));
      line = turned(meet(w, turned(line), meets(last)));
    }
    for (const i of way.tiles.slice(1, -1)) if (!through.has(i)) through.set(i, line);
    return { way, line };
  });
}
// The ways that tie the rest to the roads: from each gate left, a short lane to the road or green outside it or a footpath to the
// nearest one, and from each road's loose end a footpath on.
function tiesOf(w: World, loc: Locator, g: Graph, gates: Map<number, number[]>, roads: Drawn[]): Drawn[] {
  const lines = roads.map((d) => d.line),
    road = (i: number) => joins(g, i).length > 0,
    onFoot = new Set<number>(),
    ties: Drawn[] = [];
  const tie = (tiles: number[], from: number, width: number, fades: boolean) => {
    const way: Way = { tiles, from, to: -1, width, stage: 2, fades },
      line = shape(w, loc, way);
    ties.push({ way, line: from < 0 ? meet(w, line, lines) : turned(meet(w, turned(line), lines)) });
  };
  const { gate, foot } = ROADS.width;
  for (const [d, houses] of [...gates].sort((a, b) => a[0] - b[0]))
    for (const h of houses) {
      if (road(d) || onFoot.has(d) || greenAt(w, d)) {
        tie([d], h, gate, false);
        continue;
      }
      const tiles = pathTo(w, d, (i) => road(i) || onFoot.has(i));
      if (!tiles) continue;
      tie(tiles, h, foot, false);
      for (const i of tiles) if (!road(i)) onFoot.add(i);
    }
  for (const { way } of roads)
    for (const [i, yard] of [
      [way.tiles[0], way.from],
      [way.tiles[way.tiles.length - 1], way.to],
    ]) {
      if (yard >= 0 || joins(g, i).length !== 1 || greenAt(w, i)) continue;
      const tiles = runOut(w, g, onFoot, joins(g, i)[0], i);
      if (tiles.length < 2) continue;
      tie(tiles, -1, foot, !onFoot.has(tiles[tiles.length - 1]));
      for (const t of tiles.slice(1)) onFoot.add(t);
    }
  return ties;
}
// The lines cut into short curves, by the tile each has its middle on.
function cut(w: World, loc: Locator, drawn: Drawn[]) {
  const byTile = new Map<number, Curve[]>(),
    o = [0, 0];
  for (const { way, line } of drawn)
    for (let k = 1; k < line.length; k++) {
      const [ax, ay] = line[k - 1],
        dx = line[k][0] - ax,
        dy = line[k][1] - ay,
        n = Math.ceil(Math.hypot(dx, dy) / (ROADS.piece * w.R)), // none where two points fall together
        width = way.fades ? way.width * Math.max(0.35, 1 - (0.65 * k) / line.length) : way.width;
      for (let s = 0; s < n; s++) {
        const p = (t: number): Pt => [ax + (dx * (s + t)) / n, ay + (dy * (s + t)) / n],
          m = p(0.5),
          i = loc(m[0], m[1], o),
          list = byTile.get(i) ?? [];
        list.push([...p(0), ...m, ...p(1), width, way.stage]);
        byTile.set(i, list);
      }
    }
  return byTile;
}
function build(w: World, key: number): Network {
  const loc = hexLocator(w),
    g = graph(w),
    gates = gatesOf(w);
  trim(w, g, new Set(gates.keys()));
  const roads = roadsOf(w, loc, g, gates);
  return { key, byTile: cut(w, loc, [...roads, ...tiesOf(w, loc, g, gates, roads)]) };
}
const NETWORKS = new WeakMap<World, Network>(); // lint-allow: derived from the world alone, built again when its key changes
// The world's network as its ground now stands.
function network(w: World): Network {
  const key = keyOf(w),
    had = NETWORKS.get(w);
  if (had && had.key === key) return had;
  const net = build(w, key);
  NETWORKS.set(w, net);
  return net;
}
// The tiles whose curves differ between two networks: a change at one tile may move a way some tiles off.
function changed(a: Network | null, b: Network) {
  if (a === b) return [];
  const same = (i: number) => String(a?.byTile.get(i)) === String(b.byTile.get(i));
  return [...new Set([...(a ? a.byTile.keys() : []), ...b.byTile.keys()])].filter((i) => !same(i));
}
export type { Curve, Network };
export { ROADS, door, greenWays, network, changed };

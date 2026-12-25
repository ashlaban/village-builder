// @sys sim/sea [kernel]: the way over the open sea between islands: a village's landing, the way from shore to shore and when it is ice-free
import type { State, World } from '../types.ts';
import * as VB from '../vb.ts';
import { cliffSide } from '../world/cliffs.ts';
import { SPEED } from './rules.ts';
import { bfs, hexSteps, landComponents } from './hex.ts';
import { Heap, canWalk, routeHours } from './routes.ts';
import { seaShut } from './climate.ts';

// @tunable BOATS: a journey by boat (design.md, Climate and travel beyond walking, Modes and vehicles). `pace`: what a tile of sea costs the
// one who rows, against a tile of meadow walked, and `put` what it costs more to put out (VB-190's plan: 0.5 and 3). `row`: the most hours
// at the oars from shore to shore, so that nobody is out at sea at night; a longer crossing is not made. Any boat crosses the open sea
// while it is ice-free (Kim, 25 Dec 2026). `landing`: how many walking steps from its green a village's landing may lie. `ahead`: the days
// the sea must be free of ice still, in a normal winter, for a boat to put out: it has to come home again.
const BOATS = Object.freeze({ pace: 0.5, put: 3, row: 10, landing: 16, ahead: 4 });
const MOST = (BOATS.row * SPEED - BOATS.put) / BOATS.pace; // tiles

type Sea = {
  land: Int32Array;
  landings: Map<number, number>;
  ways: Map<number, number[] | null>;
  coasts: Map<number, Map<number, number>>;
};
const SEAS = new WeakMap<World, Sea>(); // lint-allow: derived from the generated land and water alone, which do not change in play
function seaOf(w: World) {
  let s = SEAS.get(w);
  if (!s) SEAS.set(w, (s = { land: landComponents(w).id, landings: new Map(), ways: new Map(), coasts: new Map() }));
  return s;
}
// The island tile i is of (sim/hex landComponents), -1 on water.
const islandOf = (w: World, i: number) => (i < 0 ? -1 : seaOf(w).land[i]);
// Whether a boat can be put out from land tile i: a side of it is open sea, with no cliff between.
function shore(w: World, i: number) {
  if (w.water[i] || w.river[i]) return false;
  for (let k = 0; k < 6; k++) {
    const j = w.nb[i * 6 + k];
    if (j >= 0 && w.ocean[j] && !cliffSide(w, i, k)) return true;
  }
  return false;
}
// The landing by a green on tile `green`: the shore tile fewest steps over land from it, within BOATS.landing; -1 for an inland village.
function landingOf(w: World, green: number) {
  const M = seaOf(w).landings;
  let at = M.get(green);
  if (at === undefined) {
    at = -1;
    let least = Infinity;
    const { dist } = bfs(w, green, BOATS.landing, (j) => !w.water[j] && !w.river[j]);
    for (const [t, d] of dist) if ((d < least || (d === least && t < at)) && shore(w, t)) [at, least] = [t, d];
    M.set(green, at);
  }
  return at;
}
VB.counter(
  'seaTiles',
  'Tiles of sea searched for the ways boats take from shore to shore, each way once a world (sim/sea seaWay)',
);
// The shortest way over the open sea from tile a to tile b, both ends in it, or null when there is none of MOST tiles; a and b are shores,
// or a the tile of sea a boat has come to.
function seaWay(w: World, a: number, b: number) {
  const { ways } = seaOf(w),
    k = a * w.N + b;
  let p = ways.get(k);
  if (p !== undefined) return p;
  const back = ways.get(b * w.N + a);
  p = back !== undefined ? back && back.slice().reverse() : hexSteps(w, a, b) > MOST ? null : searchSea(w, a, b);
  ways.set(k, p);
  return p;
}
// By steps, the one nearest the straight line among the ways as short (as sim/routes ahead: a boat is rowed straight).
function searchSea(w: World, a: number, b: number) {
  const steps = new Map([[a, 0]]),
    from = new Map<number, number>(),
    done = new Set<number>(),
    open = new Heap(),
    lx = w.hx[b] - w.hx[a],
    ly = w.hy[b] - w.hy[a],
    off = 1e-3 / ((Math.hypot(lx, ly) || 1) * w.HW);
  open.push(0, a);
  while (open.size) {
    const i = open.pop();
    if (done.has(i)) continue;
    done.add(i);
    VB.count.seaTiles++;
    if (i === b) break;
    const d = (steps.get(i) ?? 0) + 1;
    for (let k = 0; k < 6; k++) {
      const j = w.nb[i * 6 + k];
      if (j < 0 || !(w.ocean[j] || (j === b && w.ocean[i])) || cliffSide(w, i, k)) continue;
      if (d >= (steps.get(j) ?? Infinity) || d + hexSteps(w, j, b) > MOST) continue;
      steps.set(j, d);
      from.set(j, i);
      open.push(d + hexSteps(w, j, b) + Math.abs((w.hx[j] - w.hx[a]) * ly - (w.hy[j] - w.hy[a]) * lx) * off, j);
    }
  }
  if (!done.has(b)) return null;
  const p = [b];
  while (p[0] !== a) p.unshift(from.get(p[0]) as number);
  return p;
}
// Hours to row way p, putting out with it.
const rowHours = (p: number[]) => (BOATS.put + BOATS.pace * (p.length - 1)) / SPEED;
// The shores of other islands a boat put out from shore tile `from` comes to within BOATS.row: tile -> hours at the oars. One search over
// the sea a shore, kept (land and water do not change in play).
function coastsFrom(w: World, from: number) {
  const { coasts } = seaOf(w),
    known = coasts.get(from);
  if (known) return known;
  const out = new Map<number, number>(),
    steps = new Map([[from, 0]]),
    queue = [from],
    here = islandOf(w, from);
  for (let head = 0; head < queue.length; head++) {
    const i = queue[head],
      d = (steps.get(i) as number) + 1;
    VB.count.seaTiles++;
    if (d > MOST) break;
    for (let k = 0; k < 6; k++) {
      const j = w.nb[i * 6 + k];
      if (j < 0 || cliffSide(w, i, k)) continue;
      if (w.ocean[j]) {
        if (!steps.has(j)) queue.push(j);
        if (!steps.has(j)) steps.set(j, d);
      } else if (w.ocean[i] && !w.water[j] && !w.river[j] && islandOf(w, j) !== here && !out.has(j))
        out.set(j, (BOATS.put + BOATS.pace * d) / SPEED);
    }
  }
  coasts.set(from, out);
  return out;
}
// Whether way p is free of ice now, and in a normal winter for `ahead` days more.
const iceFree = (st: State, p: number[], ahead = 0) => !p.some((t) => st.w.ocean[t] && seaShut(st, t, ahead));

// Whether the sea parts tiles a and b now: on two islands, and no ice to walk over.
const seaBetween = (st: State, a: number, b: number) => islandOf(st.w, a) !== islandOf(st.w, b) && !canWalk(st, a, b);

// A boat's two shores on a journey (its stay's `boat`, sim/boating): where it is kept, and the landing on the other island.
type Shores = { home: number; far: number };
// The parts of such a way, all found: the walk to the boat, the way rowed and the walk on, a walk by its two ends.
type Over = { walk: [number, number]; row: number[]; on: [number, number] };
// The parts of a way from tile `from` to tile `to` on another island by a boat between its shores `s`: the walk to it, the way over the sea
// (`from` itself at sea: from there), the walk on; null when `to` lies on neither shore's island, or on `from`'s own, or there is no such way over the sea.
// The boat lies on the side its rower is: it is out for that journey alone.
function partsOver(w: World, s: Shores, from: number, to: number): Over | null {
  const here = islandOf(w, from),
    there = islandOf(w, to),
    land = there === islandOf(w, s.home) ? s.home : there === islandOf(w, s.far) ? s.far : -1;
  if (here === there || land < 0) return null;
  const out = here < 0 ? from : land === s.home ? s.far : s.home;
  if (here >= 0 && here !== islandOf(w, out)) return null;
  const row = seaWay(w, out, land);
  return row && { walk: [from, out], row, on: [land, to] };
}
// Those parts when a pawn at `from` can go to `to` by the boat now, with ways on foot to it and from it and the sea free of ice; else null.
function canCross(st: State, s: Shores, from: number, to: number, ahead = 0) {
  const p = partsOver(st.w, s, from, to),
    walks = ([i, j]: number[]) => i === j || canWalk(st, i, j);
  return p && iceFree(st, p.row, ahead) && walks(p.walk) && walks(p.on) ? p : null;
}
// The hours of a way found: the walk to the boat, the rowing and the walk on.
const overHours = (st: State, p: Over) =>
  routeHours(st, p.walk[0], p.walk[1]) + rowHours(p.row) + routeHours(st, p.on[0], p.on[1]);
export type { Shores, Over };
export { BOATS, islandOf, seaBetween, landingOf, seaWay, coastsFrom, rowHours, overHours, partsOver, canCross };

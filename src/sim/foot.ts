// @sys sim/foot [kernel]: the ground inside the tiles: the wear of each of their 49 small hexes (world/nested), and what crossing one costs
import type { World } from '../types.ts';
import { B } from '../world/biomes.ts';
import { FINE } from '../world/nested.ts';
import { sideOf, hasYard, onGround } from '../world/yards.ts';
import { lines as riverLines, noise } from '../world/courses.ts';
import type { Line } from '../world/courses.ts';
import { terrainCost, iced } from './walking.ts';
import { marks } from '../coast/shape.ts';
// ===== Kim, 23 Dec 2026: a tile is big and holds many small paths. Which tiles a walk takes, and how long it lasts, is the tiles' matter
// (sim/routes, sim/paths); where in them it goes is found over the small hexes (sim/smallhex) by the costs here. =====

// @tunable SMALL: at: the crossings from which a small hex is worn to stage 1, 2, 3, 4 (halving as PATHS), set once a game day; ease: the
// share of the ground's cost each stage takes off, so that walkers follow each other's way, the one thing that makes a field or a meadow
// cheaper to cross here than there (Kim, 2 Jan 2027; whether a route takes the field at all is sim/walking DISCOMFORT.crop); wild: the share of rough
// ground's extra cost that counts; water and ford: a small hex in the river, and one at its ford; bank: how far from the
// water, in map units, a small hex still counts as in it; wall: one kept for a building of a yard (world/yards), which walkers go round.
const SMALL = {
  at: [0, 5, 20, 80, 320],
  ease: [0, 0.1, 0.25, 0.42, 0.52],
  wild: 0.6,
  water: 14,
  ford: 2.5,
  bank: 3.5,
  wall: 9,
};
// ===== Kim, 2 Jan 2027: the trample tax. A small hex of a field walked bare bears no crop, so the field yields a forty-ninth less for
// each (sim/fields yieldParts). Sowing a field wipes its wear (clearFoot): a ploughed field has no way left in it. What a step costs is
// untouched: a standing crop changes nothing here (SMALL, above). =====
// @tunable TRAMPLE: stage: the wear level, 0 to 4, from which a small hex bears nothing: a count of SMALL.at[stage] crossings (80 at
// level 3), which fades as wear does
const TRAMPLE = { stage: 3 };
// The small hexes of tile t walked bare as it is trodden now, of 49.
function trodden(w: World, t: number) {
  const stage = w.foot.get(t)?.stage;
  let n = 0;
  if (stage) for (let s = 0; s < 49; s++) if (stage[s] >= TRAMPLE.stage) n++;
  return n;
}
// The share of a crop on tile t that its treading takes.
const troddenShare = (w: World, t: number) => trodden(w, t) / 49;
// Tile t's wear is gone: its field is ploughed and sown.
function clearFoot(w: World, t: number) {
  if (w.foot.delete(t)) unprice(w, t);
}
// ---- the wear ----
// A tile's small hexes: their crossings and their stage, set once a day.
type Foot = { n: Float32Array; stage: Uint8Array };
// @state w.foot: a Map of tile to {n, stage}: the crossings of its 49 small hexes, fading as w.wear does, and their stage (SMALL.at), set once
//   a game day; a tile nobody crosses has none
// @notstock w.foot: ways (the wear of walking, fords and bridges, passage, the ground compiled, a house's gate)
// Fresh wear for a world, with its tiles' (sim/paths initWear).
function initFoot(w: World) {
  w.foot = new Map();
}
// The wear of tile t's small hexes, made if it has none.
function feetAt(w: World, t: number) {
  let f = w.foot.get(t);
  if (!f) w.foot.set(t, (f = { n: new Float32Array(49), stage: new Uint8Array(49) }));
  return f;
}
const bare = (w: World, t: number) => w.dev[t] === 3 || !!w.water[t]; // a yard and water take no wear
// A walker enters small hex c, with n crossings (sim/legs treadTo).
function treadCell(w: World, c: number, n = 1) {
  const t = Math.floor(c / 49);
  if (!bare(w, t)) feetAt(w, t).n[c - t * 49] += n;
}
// Small hex c is worn by n crossings at the least: a way laid by hand or blazed (sim/paths).
function layCell(w: World, c: number, n: number) {
  const t = Math.floor(c / 49);
  if (bare(w, t)) return;
  const f = feetAt(w, t);
  f.n[c - t * 49] = Math.max(f.n[c - t * 49], n);
}
// Once a game day: every count fades by f, one under half a crossing is gone, and the stages are set.
function fadeFoot(w: World, f: number) {
  for (const [t, { n, stage }] of w.foot) {
    let any = false,
      moved = false;
    for (let s = 0; s < 49; s++) {
      if (!n[s]) continue;
      const v = w.dev[t] === 3 ? 0 : n[s] * f;
      n[s] = v < 0.5 ? 0 : v;
      if (n[s]) any = true;
      let k = 4;
      while (k > 0 && n[s] < SMALL.at[k]) k--;
      if (k !== stage[s]) {
        stage[s] = k;
        moved = true;
      }
    }
    if (moved || !any) unprice(w, t);
    if (!any) w.foot.delete(t);
  }
}

// ---- what a small hex costs ----
// The ground's unevenness about a point, in [0, 1], a lattice point every l map units.
const rough = (w: World, x: number, y: number, l: number, s: number) => (noise(w, x / l, y / l, s) + 1) / 2;
// The costs of a world, a level a table, with room only for the tiles a walk has asked for (few: 1,953 of 56,000 on a medium island after
// 2 game days, 24 Dec 2026), each given the next place when first asked for: slot[t] is tile t's place, -1 for none, and `n` the places
// given. Each table is in the order of the nested grid: the 49 small hexes of tile t from slot[t] x 49, its seven (the mean of the three
// cheapest in each: a way crosses about three) from slot[t] x 7; key[t] is what a tile's were worked out from, -1 for nothing yet.
// Derived from the world alone: a tile's are worked out when first asked for, and again when its ground or its stages change. The tables
// are replaced as they grow: read them off Costs after the tiles are priced.
type Costs = { key: Int32Array; slot: Int32Array; n: number; fine: Float64Array; mid: Float64Array };
const ROOM = 256; // the places the tables start with; doubled when they are full
const COSTS = new WeakMap<Map<number, Foot>, Costs>(); // lint-allow: derived, kept by the world's w.foot: a world laid or loaded again has a new one
function costsOf(w: World): Costs {
  let c = COSTS.get(w.foot);
  if (!c) {
    c = {
      key: new Int32Array(w.N).fill(-1),
      slot: new Int32Array(w.N).fill(-1),
      n: 0,
      fine: new Float64Array(ROOM * 49),
      mid: new Float64Array(ROOM * 7),
    };
    COSTS.set(w.foot, c);
  }
  return c;
}
// Tile t's place in the tables, given it now if it has none.
function placeIn(c: Costs, t: number) {
  if (c.slot[t] >= 0) return c.slot[t];
  if (c.n * 7 === c.mid.length) {
    const { fine, mid } = c;
    c.fine = new Float64Array(fine.length * 2);
    c.mid = new Float64Array(mid.length * 2);
    c.fine.set(fine);
    c.mid.set(mid);
  }
  return (c.slot[t] = c.n++);
}
// What the river's line l makes a point (x, y) of tile t cost: nothing beside it, much in the water, less at the tile's one ford, which is at
// the middle of its course.
function wading(w: World, t: number, l: Line, x: number, y: number) {
  for (let q = 1; q < l.length; q++) {
    const [ax, ay, wide] = l[q - 1],
      dx = l[q][0] - ax,
      dy = l[q][1] - ay,
      p = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    if (Math.hypot(x - ax - p * dx, y - ay - p * dy) >= wide / 2 + SMALL.bank) continue;
    const mid = l[l.length >> 1];
    // @reads w.crossing: per small hex, as the way inside a tile is searched
    if (!w.crossing[t] || Math.hypot(x - mid[0], y - mid[1]) >= wide / 2 + 6) return SMALL.water;
    return SMALL.ford;
  }
  return 0;
}
const BUILT: Uint8Array[] = []; // lint-allow: derived from the yards' tables alone, by the side a yard is laid by
// Which of the 49 small hexes of the yard on tile t are kept for a building (world/yards): 1, or 0 where one walks.
function builtOver(w: World, t: number) {
  const side = sideOf(w, t);
  return (BUILT[side] ??= Uint8Array.from(FINE.x, (x, s) => (onGround(side, x * w.HW, FINE.y[s] * w.HW) ? 1 : 0)));
}
// Tile t's costs are worked out again when next asked for.
function unprice(w: World, t: number) {
  costsOf(w).key[t] = -1;
}
// @reads w.soil, w.veg: the key of what a tile's costs were worked out from, looked at for every tile a search opens
// Tile t's costs in the tables are those of its ground as it stands.
function price(w: World, c: Costs, t: number) {
  const ice = iced(w, t),
    key =
      w.dev[t] +
      (ice ? 16 : 0) +
      32 * (w.crossing ? w.crossing[t] : 0) +
      256 * w.biome[t] +
      65536 * ((w.soil ? w.soil[t] : 0) * 16 + (w.veg ? w.veg[t] : 0)) +
      16777216 * (hasYard(w, t) ? sideOf(w, t) + 1 : 0);
  if (c.key[t] === key) return;
  c.key[t] = key;
  const own = placeIn(c, t),
    at = own * 49,
    stage = w.foot.get(t)?.stage,
    ground = w.dev[t] || w.water[t] ? 1 : Math.min(6, 1 + (terrainCost(w, t) - 1) * SMALL.wild),
    wood = w.dev[t] === 0 && (w.biome[t] === B.FOREST || w.biome[t] === B.PINE),
    river = w.river && w.river[t] && !w.water[t] && !ice ? riverLines(w, t) : [],
    walls = hasYard(w, t) ? builtOver(w, t) : null,
    coast = ice ? null : marks(w, t); // null but in the finer coast's trial (coast/shape): the tile's small hexes under water
  for (let s = 0; s < 49; s++) {
    const x = w.hx[t] + FINE.x[s] * w.HW,
      y = w.hy[t] + FINE.y[s] * w.HW;
    let v = ground;
    v *= 0.75 + 0.5 * rough(w, x, y, 22, 7) + (wood ? 0.7 * rough(w, x, y, 11, 9) : 0);
    v *= 1 - SMALL.ease[stage ? stage[s] : 0];
    for (const l of river) v = Math.max(v, wading(w, t, l, x, y));
    if (walls && walls[s]) v = SMALL.wall;
    if (coast && !coast[s]) v = SMALL.water;
    c.fine[at + s] = v;
  }
  for (let m = 0; m < 7; m++) c.mid[own * 7 + m] = cheapest(c.fine, at + m * 7);
}
// The mean of the three least of the seven costs from `at`
function cheapest(fine: Float64Array, at: number) {
  let a = Infinity,
    b = Infinity,
    c = Infinity; // a <= b <= c
  for (let i = at; i < at + 7; i++) {
    const v = fine[i];
    if (v < a) ((c = b), (b = a), (a = v));
    else if (v < b) ((c = b), (b = v));
    else if (v < c) c = v;
  }
  return (a + b + c) / 3;
}

export type { Foot };
export {
  TRAMPLE,
  trodden,
  troddenShare,
  clearFoot,
  SMALL,
  initFoot,
  treadCell,
  layCell,
  fadeFoot,
  costsOf,
  price,
  builtOver,
};

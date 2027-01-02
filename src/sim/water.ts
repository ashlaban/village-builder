// @sys sim/water [kernel]: the walk to fresh water as a field of the map (w.freshWalk): the hours on foot over pathless ground from each land tile to
import type { State, World, Village, Farmstead } from '../types.ts';
import * as VB from '../vb.ts';
import { good, FRESH, FRESHES, WELL, NO_WELL, BANDS, band, bandHours, bandMid, sourceNear } from '../world/water.ts';
import { minHeap } from '../gen/rivers.ts';
import { SPEED, YEAR, SETTLE } from './rules.ts';
import { hexSteps } from './hex.ts';
import { TERRAIN, terrainCost, slopeFactor, stepCost, through } from './walking.ts';
// The farmstead fields this module owns, declared beside their code (the shared record is src/types.ts's Farmstead; TypeScript merges them).
declare module '../types.ts' {
  interface Farmstead {
    water?: any;
  }
}
// the nearest source that is not marsh, searched once from the land as generated; and each farm's source (farmstead.water): where its
// household draws its water, of what class and how long the walk, found by one search outward from the house (VB-1582); the wells the
// map starts with and a well's entry on the map (w.fresh); how good a farm's water is (goodness) and the health it gives (Kim, 26 Dec
// 2026: water is no task, good water a bonus); and a site's water before a house stands there (siteLack, siteWater: VB-1583; plotLack, a
// plot's site in a village: VB-1596)

const yearOf = (t: number) => Math.floor(t / YEAR);

// @tunable WATER: a farm's water (design.md, Water by the site; Kim, 26 Dec 2026: good water gives health; the numbers Proposed). search:
// the hours one way beyond which a farm has no water in reach; marshShy: a household draws at a marsh only when no good source lies within
// this much further walk one way; far: the walk one way, in hours, from which good water gives nothing more than none: its goodness falls in
// a line from 1 at the door to 0 there; ill: the part of the illnesses and of their deaths that water of goodness 1 spares; worth: the
// hours a year a household gives for water at the door over none, by which its head weighs a well and a site.
const WATER = { search: 8, marshShy: 0.5, far: 1, ill: 0.2, worth: 75 };

// What tile i costs to cross with no path, no field and no house on it: its ground's cost (sim/walking terrainCost), a river's tile only at
// a crossing, as a ford. It reads the generated fields alone, so the walk is the same whatever has been built or worn since.
const bare = (w: World, i: number) =>
  // @reads w.crossing: per tile, in the walk from the water over the whole map
  w.water[i] ? Infinity : w.river[i] ? (w.crossing[i] ? TERRAIN.ford : Infinity) : terrainCost(w, i);
// The walk in hours of every land tile to the nearest source of good water (design.md, Water by the site, The walk to water, as a
// field): one search outward from every source at once. A river's tile is drawn at where it runs (0); a lake at its bank, half a step
// of the bank's ground from the water; a step costs what sim/walking's stepCost does on bare ground (the mean of its two tiles, a closed
// end as meadow, times the slope), at SPEED tiles of meadow an hour. Infinity on water and where no source can be walked to (an islet).
// Wells and worn ways are not in it: it is what a pawn would guess from the land; a farm's real walk is its route's (VB-1582).
function walks(w: World) {
  const { N, nb } = w,
    walk = new Float32Array(N).fill(Infinity),
    done = new Uint8Array(N),
    heap = minHeap(walk),
    open = (i: number) => {
      const c = bare(w, i);
      return c < Infinity ? c : 1;
    };
  for (let i = 0; i < N; i++) {
    if (!good(w, i)) continue;
    if (!w.water[i]) {
      walk[i] = 0;
      heap.push(i);
      continue;
    }
    for (let k = 0; k < 6; k++) {
      const j = nb[i * 6 + k];
      if (j < 0 || w.water[j] || good(w, j)) continue;
      const c = Math.fround((1 + open(j)) / 2 / SPEED);
      if (c < walk[j]) {
        walk[j] = c;
        heap.push(j);
      }
    }
  }
  while (heap.size) {
    const i = heap.pop();
    if (done[i]) continue;
    done[i] = 1;
    VB.count.waterSettled++;
    if (walk[i] > 0 && bare(w, i) === Infinity) continue; // a tile nobody crosses is walked to, not through
    for (let k = 0; k < 6; k++) {
      const j = nb[i * 6 + k];
      if (j < 0 || done[j] || w.water[j]) continue;
      const c = Math.fround(walk[i] + (((open(i) + open(j)) / 2) * slopeFactor(w, i, j)) / SPEED);
      if (c < walk[j]) {
        walk[j] = c;
        heap.push(j);
      }
    }
  }
  return walk;
}
// Lay the walk on a world that has none: called where a world enters a state (sim/scenarios makeState, sim/saves load before the
// saved fields are put back), when its land is still as generated. Never recomputed: natural sources do not move.
function layWalk(w: World) {
  // @state w.freshWalk: Float32Array per tile; hours on foot over pathless ground to the nearest source of fresh water that is not
  //   marsh (w.fresh), 0 on a river's tile, Infinity on water and where none can be walked to; laid once from the land as generated,
  //   not saved (a load lays it again on its freshly generated world); the tile card and the Water overlay read it (VB-1581)
  // @notstock w.freshWalk: the generated world
  if (!w.freshWalk && w.fresh) w.freshWalk = walks(w);
}
// ---- a farm's source (VB-1582; design.md, Water by the site, A farm's source) ----
const running = (c: number) => c === FRESH.BROOK || c === FRESH.STREAM || c === FRESH.RIVER;
// What a household of the farm with its house on `house`, of village v, may draw standing on tile i, a code of FRESH or 0: at a well
// that is its own (on its house's tile) or its village's (v.well, its tile), at running water on the water's own tile, at a lake from
// its bank, at marsh on it or at its edge. Good water before marsh where a tile has both.
function drawnAt(w: World, i: number, house: number, v: Village | null) {
  const c = w.fresh[i];
  if (c === FRESH.WELL) {
    if (i === house || (!!v && v.well === i)) return c;
  } else if (running(c)) return c;
  let cls = c === FRESH.MARSH ? c : 0;
  for (let k = 0; k < 6; k++) {
    const j = w.nb[i * 6 + k];
    if (j < 0) continue;
    if (w.fresh[j] === FRESH.LAKE) return FRESH.LAKE;
    if (w.fresh[j] === FRESH.MARSH) cls = FRESH.MARSH;
  }
  return cls;
}
VB.counter(
  'sourceSettled',
  "Tiles settled by the searches for a farm's source of water: one a farm on its first morning, at a well's finishing in its village " +
    'and once a year on its planning day, each stopping at the first source (sim/water; VB-1582)',
);
// The source of a house on tile `house` in village v: {tile, cls, walk}, the tile its household stands on to draw (-1: none in reach),
// the source's class (w.fresh's code) and the walk one way in hours. One search outward from the house over the ground as it is walked
// now (sim/walking stepCost: the worn ways and the ground's cost), which stops at the first tile the household may draw at; bounded at
// WATER.search hours. Marsh is a last resort: the first marsh found is kept and the search goes on WATER.marshShy hours further for
// good water. A river's tile away from its fords is walked to, never through, as a route's end is. The tiles settled are counted
// (sourceSettled): tens beside water, hundreds inland.
function source(w: World, house: number, v: Village | null) {
  const { N, nb } = w,
    g = new Float32Array(N).fill(Infinity),
    done = new Uint8Array(N),
    heap = minHeap(g);
  let bound = WATER.search * SPEED,
    marsh = -1;
  g[house] = 0;
  heap.push(house);
  while (heap.size) {
    const i = heap.pop();
    if (done[i]) continue;
    done[i] = 1;
    VB.count.sourceSettled++;
    if (g[i] > bound) break;
    const cls = drawnAt(w, i, house, v);
    if (cls && cls !== FRESH.MARSH) return { tile: i, cls, walk: Math.round((g[i] / SPEED) * 1000) / 1000 };
    if (cls && marsh < 0) {
      marsh = i;
      bound = Math.min(bound, g[i] + WATER.marshShy * SPEED);
    }
    if (i !== house && !through(w, i)) continue;
    for (let k = 0; k < 6; k++) {
      const j = nb[i * 6 + k];
      if (j < 0 || done[j] || w.water[j] || !(through(w, j) || running(w.fresh[j]))) continue;
      const c = Math.fround(g[i] + stepCost(w, i, j));
      if (c > bound || c >= g[j]) continue;
      g[j] = c;
      heap.push(j);
    }
  }
  return marsh < 0
    ? { tile: -1, cls: FRESH.NONE, walk: 0 }
    : { tile: marsh, cls: FRESH.MARSH, walk: Math.round((g[marsh] / SPEED) * 1000) / 1000 };
}
// Farm f's source is found: at its founding (its first morning: sourceOf), when a well is finished in its village (wellDug) and once
// a year on its household's planning day, since paths wear in and grow over.
function find(st: State, f: Farmstead) {
  // @state farmstead.water: {tile, cls, walk, year}: where the farm's household draws its water: the tile it stands on to draw (a
  //   source's own tile, or a lake's bank or a marsh's edge; -1 when none lies within WATER.search hours), the source's class (w.fresh's
  //   code; 0 with none), the walk one way in hours as the ground was when it was found, and the year it was found in; absent until
  //   the farm's first morning (sim/water find, VB-1582)
  // @notstock farmstead.water: land, buildings and their records (fields, meadows, a site's timber)
  f.water = { ...source(st.w, f.house, st.villages[f.village]), year: yearOf(st.t) };
  return f.water;
}
const sourceOf = (st: State, f: Farmstead) => f.water || find(st, f);
// ---- how good a farm's water is (design.md, Water by the site, Good water) ----
// The silt of the source on a tile for farm f's household (0: none): a silting well's (sim/wells registers it: gradual wear, Kim 14 Dec);
// the layer that knows the well tells it, as this kernel knows only the map.
let siltAt: (st: State, tile: number, f: Farmstead) => number = () => 0;
const siltsBy = (fn: typeof siltAt) => {
  siltAt = fn;
};
// The goodness, 0 to 1, of good water `walk` hours off, and what a household lacks by it, in hours a year (WATER.worth).
const near = (walk: number) => Math.max(0, 1 - walk / WATER.far);
const lack = (walk: number) => WATER.worth * (1 - near(walk));
// The goodness of farm f's water, 0 to 1: by the walk to its source, less a silting well's silt; 0 at a marsh and with none in reach.
function goodness(st: State, f: Farmstead) {
  const s = sourceOf(st, f);
  return s.tile < 0 || s.cls === FRESH.MARSH ? 0 : near(s.walk) * (1 - siltAt(st, s.tile, f));
}
// What the water of farm f lacks of the best, 0 to 1: none until its first morning finds its source (a rule's reading writes nothing).
const wanting = (st: State, f: Farmstead) => (f.water ? 1 - goodness(st, f) : 0);
// What the water of its household's farm leaves of a pawn's chance to fall ill and to die (sim/deaths): 1 with no farm, and until the
// farm's first morning finds its source (a rule's reading writes nothing).
const illness = (st: State, p: { household?: number | null }) => {
  const at = p.household == null ? null : st.households[p.household].farmstead;
  return at === null || !st.farmsteads[at].water ? 1 : 1 - WATER.ill * goodness(st, st.farmsteads[at]);
};
// Farm f's water as the page tells it and its head weighs it (sim/wells): {good (its goodness), lack (the hours a year its head would
// give for water at the door)} and, with no source in reach, {none: true, search}; else {name (the source's), poor, walk, silt}.
function waterOf(st: State, f: Farmstead) {
  const s = sourceOf(st, f),
    good = goodness(st, f),
    q = { good, lack: WATER.worth * (1 - good) };
  return s.tile < 0
    ? { none: true as const, search: WATER.search, ...q }
    : {
        name: FRESHES[s.cls].name,
        poor: !!FRESHES[s.cls].poor,
        walk: s.walk,
        silt: siltAt(st, s.tile, f),
        ...q,
      };
}
// ---- a site's water, before a house stands there (VB-1583; design.md, Water by the site, The site's access, shown before placing) ----
// What a well of its own costs a house on tile i, in hours a year: the digging at the middle of the ground's band (the head's estimate:
// never the depth) spread over WELL.payYears; Infinity where no well can be dug.
const ownWell = (w: World, i: number) =>
  w.waterDepth[i] < NO_WELL ? bandMid(band(w.waterDepth[i])) / WELL.payYears : Infinity;
// What a house on tile i, in a village of its own, would lack by its water, in hours a year (0 at the door to WATER.worth with none near:
// no site is refused for its water): the least of the walk to fresh water as the land shows it (w.freshWalk) and a well of the site's own.
// Array reads, nothing searched (a candidate of sim/settle, at most a searching village's reach a round).
const siteLack = (w: World, i: number) => Math.min(lack(w.freshWalk[i]), ownWell(w, i));
// The village a house on tile i would join: the one whose centre is the nearest within SETTLE.centreApart steps, as close farms are
// one village in play (sim/byhand farmAt); null where it would be a village of its own.
function joins(st: State, i: number) {
  let v = null,
    vd = SETTLE.centreApart;
  for (const u of st.villages) {
    const d = hexSteps(st.w, u.center, i);
    if (d < vd) {
      vd = d;
      v = u;
    }
  }
  return v;
}
// What a house on each tile of `tiles` (a Map or Set of the walkable tiles round the green: sim/expansion findSite's reach) joining
// village v on a plot would lack by its water, in hours a year (VB-1596): a Map by tile of the least of what the round's search weighs
// (siteLack: fresh water by the land's walk, a well of the site's own) and the walk to the village's well, where it has one. The
// walks to the well are one search outward from the green over the ground as it is walked now, shared by all the tiles and kept
// within them (sourceSettled: at most the tiles given), a step costed as it is walked towards the well.
function plotLack(w: World, v: Village, tiles: Map<number, unknown> | Set<number>) {
  const out = new Map();
  for (const t of tiles.keys()) out.set(t, siteLack(w, t));
  if (v.well === null || w.fresh[v.well] !== FRESH.WELL) return out;
  const g = new Float32Array(w.N).fill(Infinity),
    done = new Uint8Array(w.N),
    heap = minHeap(g);
  g[v.center] = 0;
  heap.push(v.center);
  while (heap.size) {
    const i = heap.pop();
    if (done[i]) continue;
    done[i] = 1;
    VB.count.sourceSettled++;
    if (out.has(i)) out.set(i, Math.min(out.get(i), lack(g[i] / SPEED)));
    if (i !== v.center && !through(w, i)) continue;
    for (let k = 0; k < 6; k++) {
      const j = w.nb[i * 6 + k];
      if (j < 0 || done[j] || !tiles.has(j)) continue;
      const c = Math.fround(g[i] + stepCost(w, j, i));
      if (c < g[j]) {
        g[j] = c;
        heap.push(j);
      }
    }
  }
  return out;
}
// A site's water as its leader would reckon it before placing the house on tile i (design.md, In the leader's choice): {good, lack, by,
// source, village, well}. lack: what the house would lack by its water in hours a year, the least of what follows; good: the goodness of
// that water (a well's: 1); by: which it is ('source', 'village', 'well', or 'none': no water in reach and no well in the ground); source:
// {name, walk, lack}, the nearest good water by the land's walk (w.freshWalk; null beyond WATER.search); village: {name, walk, lack}, the
// well of the village v the site would join (joins, unless given; null where it has none nearer than other water), by one search outward
// from the site over the ground as it is walked now; well: {band, name, range ([least, most] hours of digging), dig (the estimate, the
// band's middle), lack (the digging spread over WELL.payYears)}, null where none can be dug. An estimate, never the depth: the band is
// all a pawn knows before it digs.
function siteWater(st: State, i: number, v = joins(st, i)) {
  const w = st.w,
    opts: [string, number, number][] = [];
  let walk = w.freshWalk[i] < WATER.search ? w.freshWalk[i] : Infinity,
    village = null,
    cls: number = FRESH.NONE;
  if (v && v.well !== null) {
    const s = source(w, i, v);
    if (s.cls === FRESH.WELL) village = { name: v.name, walk: s.walk, lack: lack(s.walk) };
    else if (s.tile >= 0 && s.cls !== FRESH.MARSH && s.walk < walk) {
      walk = s.walk; // good water nearer than the green, as walked now
      cls = s.cls;
    }
  }
  if (!cls) {
    const at = walk < Infinity ? sourceNear(w, i) : -1;
    if (at >= 0) cls = w.fresh[at];
  }
  const src = cls ? { name: FRESHES[cls].name, walk, lack: lack(walk) } : null,
    k = band(w.waterDepth[i]),
    well =
      w.waterDepth[i] < NO_WELL
        ? {
            band: BANDS[k].key,
            name: BANDS[k].name,
            range: bandHours(k),
            dig: bandMid(k),
            lack: ownWell(w, i),
          }
        : null;
  if (src) opts.push(['source', src.lack, near(src.walk)]);
  if (village) opts.push(['village', village.lack, near(village.walk)]);
  if (well) opts.push(['well', well.lack, 1]);
  opts.sort((a, b) => a[1] - b[1]);
  const [by, least, good] = opts[0] || ['none', WATER.worth, 0];
  return { good, lack: least, by, source: src, village, well };
}
// A well stands on `tile` from now: a source on the map, and the farms it changes find their sources again: those of village v (its
// own well, sim/green), or farm f alone (a household's, at its house: sim/wells), each with a source found. `stands` false: the well
// there has silted up (VB-2137 part 5, sim/wells), no source until it is maintained, and the same farms find theirs again.
function wellDug(st: State, tile: number, v: Village | null, f: Farmstead | null = null, stands = true) {
  const w = st.w,
    marsh = w.fresh[tile] === FRESH.MARSH;
  w.fresh[tile] = stands ? FRESH.WELL : FRESH.NONE;
  if (marsh)
    // a well dug in a marsh tile: the farms that drew there look again
    for (const o of st.farmsteads)
      if (o.water && (o.water.tile === tile || (o.water.tile >= 0 && hexSteps(w, o.water.tile, tile) === 1)))
        find(st, o);
  if (v) for (const id of v.farmsteads) if (st.farmsteads[id].water) find(st, st.farmsteads[id]);
  if (f && f.water) find(st, f);
}
// A save from before the well was a tile (VB-1584): a village's well was a boolean, the well on its green, which is its centre.
function wellsLoaded(st: State) {
  for (const v of st.villages) if (typeof v.well !== 'number') v.well = v.well === true ? v.center : null;
}
// The wells a run starts with (design.md, At the start), on a world as generated: a village that starts with its green has its well on
// the green's tile; where the farms have stood for years (`stood`: not the founders' landing nor the lone settler's), a farm more than
// WELL.startWalk hours from any source has a well on its house's tile, where its ground has one. A world seeded again starts from
// its natural sources.
function startWells(w: World, villages: Village[], farmsteads: Farmstead[], stood: boolean) {
  for (let i = 0; i < w.N; i++) if (w.fresh[i] === FRESH.WELL) w.fresh[i] = FRESH.NONE;
  for (const v of villages) if (v.well !== null) w.fresh[v.well] = FRESH.WELL;
  if (!stood) return;
  for (const f of farmsteads) {
    if (f.household === null || w.fresh[f.house] !== FRESH.NONE || !(w.waterDepth[f.house] < NO_WELL)) continue;
    const s = source(w, f.house, villages[f.village]);
    if (s.tile < 0 || s.walk > WELL.startWalk) w.fresh[f.house] = FRESH.WELL;
  }
}
VB.reviewStage({
  at: 10,
  owner: 'sim/water',
  on: ['day'],
  note: "the farm's fresh water found again, once a year",
  run: (st: State, d) => {
    if (d.plan.holder.type !== 'household') return;
    const hh = st.households[d.plan.holder.id],
      f = hh.farmstead === null ? null : st.farmsteads[hh.farmstead];
    if (f && f.water && f.water.year !== yearOf(st.t)) find(st, f);
  },
});
VB.migration(30, wellsLoaded); // an older save's well, a boolean, is its tile (VB-1584)
const X_PAGE = ['waterOf', 'siteWater'] as const;
export {
  X_PAGE as PAGE,
  WATER,
  near,
  layWalk,
  source,
  find,
  sourceOf,
  lack,
  siltsBy,
  goodness,
  wanting,
  illness,
  waterOf,
  siteLack,
  plotLack,
  siteWater,
  wellDug,
  wellsLoaded,
  startWells,
};

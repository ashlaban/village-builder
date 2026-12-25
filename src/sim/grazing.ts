// @sys sim/grazing [material]: herding and grazing pressure (VB-136): the pasture, the herder, the way out to the outland (VB-446), the pressure and the milk
import type { Household, State, Job, Herd, World, Agent, Farmstead, Village } from '../types.ts';
import type { Post } from './kinds.ts';
import type { Cal } from './rules.ts';
import { onTile } from '../world/grid.ts';
import { BONUS, LANDMARK, hayBonus, kindAt } from '../world/landmarks.ts';
import * as VB from '../vb.ts';
import { DAY, YEAR, SEASON_DAYS, HERD, CLAIMS, stalled, cal } from './rules.ts';
import * as M_sim_methods from './methods.ts';
import { bfs, hexSteps } from './hex.ts';
import { walkable, herdStep } from './walking.ts';
import { route, findRoute, ROUTE } from './routes.ts';
import { claimsOn } from './claims.ts';
import { wetBank } from './crops.ts';
import { hayOver } from './windows.ts';
import { on } from './events.ts';
import type { Pasture } from '../types.ts';
import { jobs } from './tasks.ts';
import { AGES } from './ages.ts';
import { B } from '../world/biomes.ts';
import { VEG, SOIL } from '../world/terrain.ts';
// The village fields this module owns, declared beside their code (the shared record is src/types.ts's Village; TypeScript merges them).
declare module '../types.ts' {
  interface Village {
    droveway?: Droveway;
  }
}
// The household fields this module owns, declared beside their code (the shared record is src/types.ts's Household; TypeScript merges them).
declare module '../types.ts' {
  interface Household {
    pasture?: Pasture;
  }
}
//   (VB-709)

/** A village's way out to the outland (@state village.droveway, sim/grazing wayOf): the season it was chosen in, its outland pasture's tile
 * (-1 for none) and the route from the green to it. */
export interface Droveway {
  season: number;
  to: number;
  tiles: number[];
}

// The way a herd is driven (VB-329): the route search, never onto a standing crop (sim/walking herdStep); not cached, as a pawn's
// route is (the droveway is searched once a season, its legs are short). Like route(), [to] when there is none.
const herdRoute = (st: State, from: number, to: number, cls = 0) =>
  findRoute(st.w, from, to, ROUTE.reach, cls, herdStep) || [to];

// docs/review-animals.md, G6: a herd adds pressure only on the tile it grazes with its herder, and the pressure halves each year, as worn
// paths do; forest spread reads it (VB-091; GRAZE in sim/spread). A herd's herder and the day it was last taken out are the herd's
// (st.herds[], sim/herds), written here.
// ---- the pressure ----
// @state w.graze: Float32Array per tile; grazing pressure (1 a cow-hour on the pasture, HERD.herding) against the year's scale: the
//   pressure now is w.graze[i] / 2 ** ((t - y) / YEAR), y the start of the game year, so it halves each game year in closed form with no
//   pass over the tiles (Rules for cost, 3); written against the scale, and put back on the new year's scale (halved) once a year, at the
//   year's first step (halveGraze). Written here only.
const yearScale = (st: State) => 2 ** ((st.t - YEAR * Math.floor(st.t / YEAR)) / YEAR);
const grazeOf = (st: State, i: number) => st.w.graze[i] / yearScale(st);
// n units of pressure on the tile, and HERD.herding.nb of them on each neighbour.
function graze(st: State, tile: number, n: number) {
  const w = st.w,
    g = w.graze,
    k = n * yearScale(st),
    side = k * HERD.herding.nb;
  g[tile] += k;
  for (let d = 0; d < 6; d++) {
    const j = w.nb[tile * 6 + d];
    if (j >= 0) g[j] += side;
  }
}
// ---- the grass (Kim, 2 Dec 2026: grazing as a stock of grass a tile, in cow-days) ----
// @state w.grass: Float32Array per tile; the cow-days of grass standing on it at its day w.grassAt (grazed, sim/grazing; mown, sim/meadows),
//   so its grass now is read in closed form (grassOf), with no pass over the tiles to grow it (Rules for cost, 3). 0 at the year's first
//   step (halveGraze). Written here only.
// @state w.grassAt: Float32Array per tile; the day of the game year, fractional, at which w.grass was last written. Written here only.
// The grass land tile t grows as it lies, a share of a full meadow's (HERD.herding.grass): its vegetation's (a wood's by its forest type)
// times its soil's, more by a flower meadow (world/landmarks hayBonus); none on bare ground and in the tundra's cold. 0 where nothing
// grazes. Allocates nothing.
// @reads w.soil, w.veg: per tile, as its grass
function groundGrass(w: World, t: number) {
  const G = HERD.herding.grass,
    v = w.veg[t];
  if (w.biome[t] === B.TUNDRA) return 0;
  return (v === VEG.WOOD ? (G.wood[w.biome[t]] ?? 0) : (G.veg[v] ?? 0)) * (G.soil[w.soil[t]] ?? 0) * hayBonus(w, t);
}
// Whether land tile t is ground for a hay meadow (sim/meadows): open (no wood) on a soil that is not stony, sand or rock, with grass.
const meadowGround = (w: World, t: number) =>
  w.veg[t] !== VEG.WOOD &&
  (w.soil[t] === SOIL.TILL || w.soil[t] === SOIL.PEAT || w.soil[t] === SOIL.LEACHED) &&
  groundGrass(w, t) > 0;
// The food a unit of hay (a cow-day) brings, in rations: the herds' milk and meat over the hay they eat (measured on populous small seed 7,
// year 4: 742 rations from 2,970 hay).
const HAY_FOOD = 0.25;
// The food a year lost with the flower meadow on tile t were it ploughed up: the hay its bonus adds on it and round it (0 on a tile with
// none). A head's reckoning (sim/fieldplans). Allocates nothing.
function flowerHay(w: World, t: number) {
  if (kindAt(w, t) !== LANDMARK.MEADOW) return 0;
  let n = groundGrass(w, t);
  for (let d = 0; d < 6; d++) {
    const j = w.nb[t * 6 + d];
    if (j >= 0 && !w.water[j]) n += groundGrass(w, j);
  }
  return n * HERD.herding.grassFull * (1 - 1 / BONUS.hay) * HAY_FOOD;
}
// The most grass that stands on tile t, in cow-days (Kim, 2 Dec: it stays capped until mown): HERD.herding.grassFull × its ground's grass
// (0 where nothing grazes), more on wet ground and on cleared land (w.dev 1, the developed land a hay meadow is; no other developed tile is
// grazed or mown).
function grassCap(w: World, t: number) {
  const H = HERD.herding,
    g = groundGrass(w, t);
  return g && H.grassFull * g * (wetBank(w, t) ? H.wet : 1) * (w.dev[t] === 1 ? H.cleared : 1);
}
// The day of the game year now, fractional.
const yearDay = (st: State) => (st.t - YEAR * Math.floor(st.t / YEAR)) / DAY;
// Growing days between days a and b of the year: only spring and summer grow, to HERD.herding.growDays.
const growing = (a: number, b: number) =>
  Math.max(0, Math.min(b, HERD.herding.growDays) - Math.min(a, HERD.herding.growDays));
// The grass standing on tile t now, in cow-days: what stood at w.grassAt and what grew since, at HERD.herding.growth caps over the
// growing days (Kim, 2 Dec: a year grows about 1.8 caps, so a tile may be mown twice), never above the cap.
function grassOf(st: State, t: number) {
  const w = st.w,
    cap = grassCap(w, t);
  if (!w.grass || !w.grassAt)
    return cap * Math.min(1, (HERD.herding.growth * growing(0, yearDay(st))) / HERD.herding.growDays);
  const grew = (cap * HERD.herding.growth * growing(w.grassAt[t], yearDay(st))) / HERD.herding.growDays;
  return Math.min(cap, w.grass[t] + grew);
}
// The grass that will stand on tile t at the end of the growing days if nothing grazes or mows it (the yield lens's end-of-season figure).
function grassEnd(st: State, t: number) {
  const cap = grassCap(st.w, t),
    now = grassOf(st, t),
    grew = (cap * HERD.herding.growth * growing(yearDay(st), HERD.herding.growDays)) / HERD.herding.growDays;
  return Math.min(cap, now + grew);
}
// The grass on tile t set to n now.
function setGrass(st: State, t: number, n: number) {
  const w = st.w;
  if (!w.grass || !w.grassAt) {
    w.grass = new Float32Array(w.N); // a save from before the grass
    w.grassAt = new Float32Array(w.N);
  }
  w.grass[t] = n;
  w.grassAt[t] = yearDay(st);
}
// n cow-days of grass eaten from tile t, at most what stands there: what was eaten.
function eat(st: State, t: number, n: number) {
  const g = grassOf(st, t),
    take = Math.min(n, g);
  setGrass(st, t, g - take);
  return take;
}
// Tile t mown for hay: its standing grass, all taken; it grows again from nothing.
function mow(st: State, t: number) {
  const g = grassOf(st, t);
  setGrass(st, t, 0);
  return g;
}
// At midnight (sim/clock, CALENDAR): every herd is back by its farm for the night (one whose herder went elsewhere than home).
function herdsBack(st: State) {
  const live = st.liveHouseholds;
  if (!live) throw new Error('herdsBack: st.liveHouseholds is not set');
  for (const id of live) for (const hid of st.households[id].herds) st.herds[hid].herder = null;
}
// At the year's first step (sim/clock, CALENDAR): the pressure is put on the new year's scale, and the year's grass is still to grow.
function halveGraze(st: State) {
  const g = st.w.graze;
  for (let i = 0; i < g.length; i++) if (g[i] !== 0) g[i] *= 0.5;
  if (st.w.grass) st.w.grass.fill(0);
  if (st.w.grassAt) st.w.grassAt.fill(0);
}
// ---- the herds and their pasture ----
// The household's grazing animals: [head of cattle, sheep].
function heads(st: State, hh: Household) {
  let cattle = 0,
    sheep = 0;
  for (const id of hh.herds) {
    const hd = st.herds[id];
    if ('head' in hd) cattle += hd.head.length;
    else sheep += hd.ewes + hd.rams + hd.lambs;
  }
  return [cattle, sheep];
}
// The pressure an hour of the household's herds on a pasture: 1 a head of cattle, HERD.herding.sheep a sheep.
const herdLoad = (st: State, hh: Household) => {
  const [cattle, sheep] = heads(st, hh);
  return cattle + sheep * HERD.herding.sheep;
};
// A tile the household's herds may graze: open land or wood (by its grass), not a field, a house, a green or a meadow but the farm's own
// mown and carried (its aftermath) or left unmown past haymaking (Kim, 2 Dec: a hay tile is closed from spring until mown), not another
// household's. `greens`: the villages' centres, when the caller has them.
function grazable(st: State, hh: Household, t: number, greens: Set<number> | null = null) {
  const w = st.w,
    f = st.farmsteads[hh.farmstead];
  if (!groundGrass(w, t) || w.water[t] || w.river[t]) return false;
  const owner = st.owner;
  if (!owner) throw new Error('grazable: st.owner is not set');
  if (owner[t] > 0 && owner[t] !== hh.id + 1) return false;
  if (greens ? greens.has(t) : st.villages.some((v) => v.center === t)) return false;
  if (!st.used.has(t)) return true;
  const m = f.meadows.find((q) => q.tile === t);
  return !!m && (m.stage === 'aftermath' || (m.stage === 'grass' && hayOver(cal(st.t))));
}
// ---- the herds' way to the outland (VB-446; design.md, Worn paths, last paragraph: the cattle lanes, fägator, that led the herds through
// the infield to the outland pastures; Infield, outland and wilderness: the outland is the village's common pasture) ----
// A tile of village v's outland: its own land (its green, farms and plots are turned away by `open`, none grazable), or free land it
// claims as outland.
function ofOutland(st: State, v: Village, t: number) {
  const owner = st.owner;
  if (!owner) throw new Error('ofOutland: st.owner is not set');
  const n = owner[t];
  if (n === -v.id - 1) return true;
  return n === 0 && claimsOn(st, t).some((c) => c.by.type === 'village' && c.by.id === v.id && c.why === 'outland');
}
// Open pasture for any herd: grass, no water, not in use, not a green.
const open = (st: State, t: number, greens: Set<number>) =>
  groundGrass(st.w, t) > 0 && !st.w.water[t] && !st.w.river[t] && !st.used.has(t) && !greens.has(t);
VB.counter(
  'pastureTiles',
  "Tiles within reach of a house searched for its herds' pasture, once a grazing day a household (sim/herds; VB-136), and of a " +
    "green for its herds' way out, once a season a village (sim/grazing wayOf; VB-446)",
);
VB.counter(
  'droveWays',
  'Ways out to the outland chosen, a route search each, once a season a village with herds (sim/grazing wayOf; VB-446)',
);
// @state village.droveway: absent until its herds first go out, then {season (the game season it was chosen in, day / SEASON_DAYS), to
//   (the tile of its outland pasture the way leads to, -1 for none), tiles (the route from the green to `to`, the green first; [] for
//   none)}: the one way all its herds are driven out by that season, so that their crossings fall on the same tiles and wear a cattle lane
//   (VB-446). Chosen at the first herding of a season, by one search over the outland and one route search, and kept for the season
//   (Rules for cost: one search a village a season). Plain data; written here only.
// @notstock village.droveway: land, buildings and their records (fields, meadows, a site's timber)
// its centre moved (sim/green: the green laid out, a lone farm's house moved): the way out from the old one is no longer the village's,
// chosen again at its herds' next going out (VB-2088, small-y40 day 612)
on('centreMoved', 'sim/grazing', (st: State, { v }) => {
  v.droveway = undefined;
});
function wayOf(st: State, v: Village, c: Cal) {
  const season = Math.floor(c.day / SEASON_DAYS);
  if (v.droveway && v.droveway.season === season) return v.droveway;
  const w = st.w,
    H = HERD.herding,
    greens = new Set(st.villages.map((u) => u.center));
  let to = -1,
    bs = -Infinity;
  // the outland pasture's tile of the most grass standing, nearest the green, as a household's pasture is chosen, out of the
  // village: farther from the green than its farthest house
  const dist = bfs(w, v.center, CLAIMS.outReach, walkable(w)).dist;
  let yards = 0;
  for (const fid of v.farmsteads) yards = Math.max(yards, dist.get(st.farmsteads[fid].house) ?? CLAIMS.outReach);
  for (const [t, d] of dist) {
    VB.count.pastureTiles++;
    if (d <= yards || !open(st, t, greens) || !ofOutland(st, v, t)) continue;
    const s = grassOf(st, t) / H.grassFull - H.perStep * d;
    if (s > bs) {
      bs = s;
      to = t;
    }
  }
  let tiles: number[] = [];
  if (to >= 0) {
    VB.count.droveWays++;
    const p = herdRoute(st, v.center, to);
    if (p[0] === v.center && p.length > 1) tiles = p.slice();
    else to = -1; // no way by land: a fallback's straight line is never walked
  }
  v.droveway = { season, to, tiles };
  return v.droveway;
}
// The household's way out this season, or null: its village's, while it leads anywhere.
function wayFor(st: State, hh: Household, c: Cal) {
  const v = st.villages[st.farmsteads[hh.farmstead].village];
  if (!v || !(v.center >= 0)) return null;
  const way = wayOf(st, v, c);
  return way.to >= 0 ? way : null;
}
// The few steps from the way's end to a pasture by it, each to the walkable neighbour nearest the pasture, with no search; null where
// that is blocked (water between), for the cheapest route instead.
function straight(w: World, from: number, to: number) {
  const p = [from],
    pass = walkable(w);
  for (let i = from, n = 0; i !== to; n++) {
    if (n > HERD.herding.around) return null;
    let next = -1,
      nd = hexSteps(w, i, to);
    for (let k = 0; k < 6; k++) {
      const j = w.nb[i * 6 + k];
      if (j < 0 || !pass(j, i, k)) continue;
      const d = hexSteps(w, j, to);
      if (d < nd) {
        nd = d;
        next = j;
      }
    }
    if (next < 0) return null;
    p.push((i = next));
  }
  return p;
}
// The route a herder walks with its herds between its household's pasture at the end of the way out and anywhere farther (sim/legs
// setOut), or null for the cheapest route: from `from` to the way's tile nearest it, along the way, and from the way's end to the
// pasture; the reverse coming home. Two routes from the cache and the way's tiles: no search of its own (VB-446).
function droveRoute(st: State, a: Agent, from: number, to: number, cls: number) {
  const pw = st.pawns[a.id],
    hh = pw && pw.household !== null ? st.households[pw.household] : null,
    pa = hh && hh.pasture;
  if (!pa || pa.to === undefined || from < 0 || to < 0) return null;
  const herding = !!a.job && a.job.kind === 'herd';
  if (!herding && !driven(st, a.id)) return null;
  const v = st.villages[st.farmsteads[hh.farmstead].village],
    way = v && v.droveway,
    w = st.w;
  if (!way || way.to !== pa.to || way.tiles.length < 2) return null;
  const near = (t: number) => hexSteps(w, way.to, t) <= HERD.herding.around,
    out = near(to) && !near(from);
  if (!out && !(near(from) && !near(to))) return null;
  const far = out ? from : to,
    end = out ? to : from,
    T = way.tiles;
  let k = 0;
  for (let i = 1, kd = hexSteps(w, far, T[0]); i < T.length; i++) {
    const d = hexSteps(w, far, T[i]);
    if (d < kd) {
      kd = d;
      k = i;
    }
  }
  const a1 = far === T[k] ? [far] : herdRoute(st, far, T[k], cls),
    a2 = straight(w, way.to, end) || herdRoute(st, way.to, end, cls);
  if (a1[0] !== far || a2[0] !== way.to) return null;
  const whole = a1.concat(T.slice(k + 1), a2.slice(1));
  return out ? whole : whole.reverse();
}
// A new pasture: a grazable tile within HERD.herding.steps steps of the house, or, given the village's way out this season, within
// HERD.herding.around steps of the way's end; the most grass standing, nearest. -1 when there is none.
function pasture(st: State, hh: Household, way: Droveway | null = null) {
  const w = st.w,
    H = HERD.herding,
    f = st.farmsteads[hh.farmstead],
    greens = new Set(st.villages.map((v) => v.center));
  let best = -1,
    bs = -Infinity;
  for (const [t, d] of bfs(w, way ? way.to : f.house, way ? H.around : H.steps, walkable(w)).dist) {
    VB.count.pastureTiles++;
    if ((!way && d < 1) || !grazable(st, hh, t, greens)) continue;
    const s = grassOf(st, t) / H.grassFull - H.perStep * d;
    if (s > bs) {
      bs = s;
      best = t;
    }
  }
  return best;
}
// @state household.pasture: absent until the household's herds first go out, then {tile, since (the game day it was chosen)}, and `to`
//   (VB-446) when it was chosen at the end of its village's way out (village.droveway.to): the pasture its herder takes them to each
//   grazing day (sim/grazing; VB-136). A herd keeps its pasture, as herds were kept on one ground for days or weeks and moved on when it
//   was eaten down: a new one is chosen only when it may no longer be grazed (a field, a meadow to be mown, another's, out of reach of the
//   house, or not at the end of this season's way), or when its grass would not feed the herds a day (Kim, 2 Dec: the grass a stock).
//   So its routes are walked again and stay in the cache, and the search runs once in days (Rules for cost).
//   A village with a way out sends its herds by it, its outland being its common pasture (design.md, Infield, outland and wilderness);
//   one with none, or a herd with no grazable tile at its end, grazes by the house as before.
// @notstock household.pasture: land, buildings and their records (fields, meadows, a site's timber)
function todaysPasture(st: State, hh: Household, c: Cal) {
  const p = hh.pasture,
    H = HERD.herding,
    f = st.farmsteads[hh.farmstead],
    way = wayFor(st, hh, c);
  if (
    p &&
    (way && p.to === way.to ? true : p.to === undefined && hexSteps(st.w, f.house, p.tile) <= H.steps) &&
    grazable(st, hh, p.tile) &&
    grassOf(st, p.tile) >= herdLoad(st, hh)
  )
    return p.tile;
  let t = way ? pasture(st, hh, way) : -1;
  const fed = p?.fed; // what they ate yesterday goes with them: this morning's milk is read from it (milkFactor)
  if (way && t >= 0) hh.pasture = { tile: t, since: c.day, to: way.to, fed };
  else if ((t = pasture(st, hh)) >= 0) hh.pasture = { tile: t, since: c.day, fed };
  return t;
}
// The fleeces herd hd has still to give at the fold on day c (VB-679): those grown by the shearing day and not yet shorn, until the end of
// summer, when an unshorn fleece is shed on the pasture (0 after it, though the field stays until the next shearing day). Allocates nothing.
const unshorn = (hd: Herd, c: Cal) => {
  const n = hd.species === 'sheep' ? (hd.fleece ?? 0) : 0; // cattle grow none
  return n > 0 && c.doy >= HERD.shear && c.doy < HERD.eweEnd ? n : 0;
};
// The herds are out with the herder: taken to pasture by pawn `id` today; a flock waiting at the fold to be shorn stays in (VB-679).
function driveOut(st: State, hh: Household, id: number, c: Cal) {
  for (const hid of hh.herds) {
    const hd = st.herds[hid];
    if (unshorn(hd, c) > 0) continue;
    hd.herder = id;
    hd.herded = c.day;
  }
}
// The herder is home: its household's herds with it are back by the farm.
function driveHome(st: State, hh: Household, id: number) {
  for (const hid of hh.herds) if (st.herds[hid].herder === id) st.herds[hid].herder = null;
}
// Head the pawn drives (its household's herds out with it), 0 for none: on the move they wear the tiles it crosses (sim/agents).
function driven(st: State, id: number) {
  const p = st.pawns[id],
    hh = p.household === null ? null : st.households[p.household];
  if (!hh || !hh.herds.length) return 0;
  let n = 0;
  for (const hid of hh.herds) {
    const hd = st.herds[hid];
    if (hd.herder === id) n += 'head' in hd ? hd.head.length : hd.ewes + hd.rams + hd.lambs;
  }
  return n;
}
// The day before c's was a grazing day on which the herd stayed by the farm (no herder took it out by HERD.herding.by): its cows give
// half their milk, and its cattle may stray into a crop (sim/byre).
const unherded = (st: State, herd: Herd, c: Cal) =>
  !stalled(cal((c.day - 1) * DAY)) && herd.herded !== c.day && herd.herded !== c.day - 1;
// Short grass lowers the milk (VB-709; Kim, 2 Dec: the grass a stock): the factor on a household's herds' milk of the day (milked in the
// morning, they give what yesterday's grazing made), the share of a day's grass for them they ate out yesterday (hh.pasture.fed),
// between HERD.herding.floor and 1. 1 with no pasture or none eaten out yesterday (an unherded herd's milk is halved by its own rule).
const milkFactor = (st: State, hh: Household) => {
  const need = herdLoad(st, hh),
    fed = hh.pasture && hh.pasture.fed;
  if (!fed || fed.day !== Math.floor(st.t / DAY) - 1 || !(need > 0)) return 1;
  return Math.max(HERD.herding.floor, Math.min(1, fed.n / need));
};
// ---- the job kind (sim/kinds): a herder takes the household's herds to the day's pasture (drawn when the job is first posted) and
// watches them there HERD.herding.hours by the clock (a child as long as a man: `rate`, sim/work manning), adding their pressure each
// hour, then brings them home (sim/agents onward). An ordinary task: the herder does nothing else meanwhile (Kim, 18 Dec 2026: the
// minded charge removed; the herding idea needs rework, VB-2211) ----
const KIND = {
  verb: 'Herding the animals',
  go: 'Taking the animals to pasture',
  name: 'Herd the animals',
  at: ['pasture'],
  needs: ['cattle', 'sheep'],
  gives: [],
  label: 'Herding',
  anim: null,
  hours: HERD.herding.hours,
  hands: 1,
  type: 'herding',
  minAge: AGES.child,
  rate: HERD.herding.rate,
  window: { from: HERD.herding.from },
  spot: onTile('roaming'),
  urgency: (st: State, j: Job, c: Cal, U: Record<string, number>) => U.herd,
  draw: (st: State, j: Job) => todaysPasture(st, st.households[j.owner.id], cal(st.t)),
  // the pressure is added, and the grass eaten (a day's grass for the herds over the herding's hours), by whole hours on the pasture, as
  // each is completed (a part hour left when the herder leaves is not counted); reckoned with the hours since (sim/agents, VB-472), from
  // the hours done before
  worked: (st: State, j: Job, dt: number, a: Agent | null, from: number) => {
    const hh = st.households[j.owner.id],
      load = herdLoad(st, hh),
      p = hh.pasture,
      day = Math.floor(st.t / DAY);
    for (let n = Math.floor(j.done + 1e-9) - Math.floor(from + 1e-9); n > 0; n--) {
      graze(st, j.site, load);
      const got = eat(st, j.site, load / HERD.herding.hours);
      if (p && p.tile === j.site) p.fed = { day, n: (p.fed && p.fed.day === day ? p.fed.n : 0) + got };
    }
  },
  // each grazing day, from HERD.herding.from until HERD.herding.by, for a household with animals whose herds are not out today already
  available: (st: State, hh: Household, f: Farmstead, c: Cal, post: Post) => {
    if (
      stalled(c) ||
      c.hour < HERD.herding.from ||
      c.hour >= HERD.herding.by ||
      !hh.herds.length ||
      !(herdLoad(st, hh) > 0)
    )
      return;
    const key = `herd:h${hh.id}:${c.day}`;
    if (!st.jobs.has(key) && hh.herds.some((id) => st.herds[id].herded === c.day)) return;
    post(key, f.house, { farm: f });
  },
};
// the herds go out with the herder as it sets out for the pasture
M_sim_methods.labour(KIND, {
  setOut: (st: State, a: Agent, j: Job) => driveOut(st, st.households[j.owner.id], a.id, cal(st.t)),
});
jobs('sim/grazing', { herd: KIND }, { herd: [510, ['farm', 40]] });
export {
  groundGrass,
  meadowGround,
  yearScale,
  grazeOf,
  grassCap,
  flowerHay,
  HAY_FOOD,
  grassOf,
  grassEnd,
  setGrass,
  eat,
  mow,
  milkFactor,
  graze,
  herdsBack,
  halveGraze,
  heads,
  herdLoad,
  grazable,
  pasture,
  todaysPasture,
  droveRoute,
  driveOut,
  unshorn,
  driveHome,
  driven,
  unherded,
  KIND,
};

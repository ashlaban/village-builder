// @sys sim/grazing [material]: herding and grazing pressure (VB-136): the pasture, the herder, the way out to the outland (VB-446), the pressure and the milk
import type { Household, State, Job, Herd, World, Agent, Farmstead, Village } from '../types.ts';
import type { Post } from './kinds.ts';
import type { Cal } from './rules.ts';
import { onTile } from '../world/grid.ts';
import { BONUS, LANDMARK, hayBonus, kindAt } from '../world/landmarks.ts';
import * as VB from '../vb.ts';
import { DAY, YEAR, SEASON_DAYS, HERD, CLAIMS, YEAR_DAYS, WEEK_DAYS, stalled, cal } from './rules.ts';
import * as M_sim_methods from './methods.ts';
import { bfs, hexSteps } from './hex.ts';
import { walkable, herdStep } from './walking.ts';
import { route, findRoute, ROUTE } from './routes.ts';
import { claimsOn } from './claims.ts';
import { wetBank } from './crops.ts';
import { hayOver } from './windows.ts';
import { on, emit } from './events.ts';
import type { GrazingLand, Pasture } from '../types.ts';
import { jobs } from './tasks.ts';
import { AGES } from './ages.ts';
import { B } from '../world/biomes.ts';
import { VEG, SOIL } from '../world/terrain.ts';
// The data of the events this module emits (sim/events), declared beside their emits.
declare module './events.ts' {
  interface EventData {
    /** milk fetched from the pasture is in the house: the rations (sim/byre) */
    milkHome: { household: number; n: number };
  }
}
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
    grazing?: GrazingLand;
  }
  interface Agent {
    /** the farm, not its own, whose herds or milk it has with it */
    herdsFor?: number;
  }
}
// @state agent.herdsFor: absent but while a hand hired or lent to another household has its herds or their milk with it: that household, to whose
//   farm it takes them before it goes home. Written here only.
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
// At midnight (sim/clock, CALENDAR): the herds on their pasture have grazed the day (grazeDay); one still with a herder is back by its farm
// (its herder went elsewhere than home). Those still out when the stall begins stay out until they are led home.
function herdsBack(st: State) {
  const live = st.liveHouseholds;
  if (!live) throw new Error('herdsBack: st.liveHouseholds is not set');
  for (const id of live) {
    const hh = st.households[id];
    for (const hid of hh.herds) {
      const herd = st.herds[hid];
      herd.herder = null;
      if (!(loadOf(herd) > 0)) offPasture(herd); // none of it left
    }
    if (hh.herds.some((hid) => st.herds[hid].afield)) grazeDay(st, hh);
  }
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
const loadOf = (hd: Herd) => ('head' in hd ? hd.head.length : (hd.ewes + hd.rams + hd.lambs) * HERD.herding.sheep);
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
// ---- the pastures a farm holds (Kim, 30 Dec 2026: "one big continuous region that you can expand/shrink/reshape"; who holds it, on a card:
// "Each farm its own", in the place of the village's shared common of 16 Nov; and "several pastures if there is not enough room") ----
// The standard cows tile t feeds through the grazing season (a sheep is HERD.herding.sheep of one): the grass that grows on it in a year over the days
// the herds are out. 2 on full grass, 0.8 under broadleaf.
const cowsOn = (w: World, t: number) => (grassCap(w, t) * HERD.herding.growth) / (YEAR_DAYS - HERD.stallDays);
// The tiles of the household's pastures: as its head has drawn them, else as they were laid out.
const landOf = (hh: Household) => (hh.grazing ? (hh.grazing.drawn ?? hh.grazing.tiles) : []);
// The other households whose herds graze a tile: tile -> their ids. Two farms' pastures meet only where a head has drawn its own over
// another's; the grass there is one stock, eaten by whoever comes first (sim/herdlook reckons it in even shares).
function othersLand(st: State, hh: Household) {
  const by = new Map<number, number[]>();
  for (const id of st.liveHouseholds ?? []) {
    const o = st.households[id];
    if (o !== hh && o.herds.length) for (const t of landOf(o)) by.set(t, [...(by.get(t) ?? []), id]);
  }
  return by;
}
// The standard cows that `tiles`, the household's pastures, feed; `others` (othersLand): a tile it shares feeds it its even part.
const cowsFed = (st: State, tiles: number[], others: Map<number, number[]>) =>
  tiles.reduce((s, t) => s + cowsOn(st.w, t) / (1 + (others.get(t)?.length ?? 0)), 0);
// The free ground household hh's herds could graze within HERD.herding.lay.reach steps of its house: tile -> steps
function pastureGround(st: State, hh: Household) {
  const greens = new Set(st.villages.map((v) => v.center)),
    out = new Map<number, number>();
  for (const [t, d] of bfs(st.w, st.farmsteads[hh.farmstead].house, HERD.herding.lay.reach, walkable(st.w)).dist)
    if (d > 0 && pasturable(st, hh, t, greens)) out.set(t, d);
  return out;
}
// Whether tile t may lie in the household's pastures: what its herds may graze, out of the yards, not a meadow, and no other village's land.
function pasturable(st: State, hh: Household, t: number, greens: Set<number>) {
  const own = st.owner ? st.owner[t] : 0;
  return (
    !st.used.has(t) && !(own < 0 && own !== -st.farmsteads[hh.farmstead].village - 1) && grazable(st, hh, t, greens)
  );
}
VB.counter(
  'pasturesLaid',
  "Times a household's pastures were laid out: each spring, and when they no longer feed its herds (sim/grazing)",
);
// The household's pastures as they would be laid out for `want` cows: tile by tile until they feed them. Each pasture grows from the tile that serves
// best (its cows, less
// HERD.herding.lay.step a step from the house, more for one held already) by its best neighbour, more for one that rounds it off; where it is
// closed in before the herds are fed, another is begun. No tile of another farm's pastures but one it holds already, drawn over by that farm's head,
// and those of `claimed`, laid out as if they were its own (sim/grassclaims).
function layOut(st: State, hh: Household, want: number, claimed: Set<number> | null = null) {
  const w = st.w,
    L = HERD.herding.lay,
    house = st.farmsteads[hh.farmstead].house,
    held = new Set(hh.grazing && hh.grazing.house === house ? hh.grazing.tiles : []),
    taken = othersLand(st, hh);
  if (claimed) for (const t of claimed) taken.delete(t);
  const feeds = (t: number) => cowsFed(st, [t], taken);
  const worth = new Map<number, number>(); // the tiles free to it -> how well each serves
  for (const [t, d] of pastureGround(st, hh))
    if (!taken.has(t) || held.has(t)) worth.set(t, feeds(t) - L.step * d + (held.has(t) ? L.keep : 0));
  const got = new Set<number>();
  let fed = 0;
  while (fed < want - 1e-6 && got.size < worth.size) {
    let best = -1,
      bs = -Infinity;
    const edge = new Map<number, number>(); // the free neighbours of what it has -> the sides each shares with it
    for (const t of got)
      for (let k = 0; k < 6; k++) {
        const j = w.nb[t * 6 + k];
        if (j >= 0 && worth.has(j) && !got.has(j)) edge.set(j, (edge.get(j) ?? 0) + 1);
      }
    for (const t of edge.size ? edge.keys() : worth.keys()) {
      if (got.has(t)) continue;
      const s = (worth.get(t) ?? 0) + L.round * (edge.get(t) ?? 0);
      if (s > bs) {
        bs = s;
        best = t;
      }
    }
    if (best < 0) break;
    got.add(best);
    fed += feeds(best);
  }
  return [...got].sort((a, b) => a - b);
}
function layGrazing(st: State, hh: Household, c: Cal) {
  VB.count.pasturesLaid++;
  const tiles = layOut(st, hh, herdLoad(st, hh)),
    house = st.farmsteads[hh.farmstead].house;
  hh.grazing = { ...hh.grazing, tiles, laid: c.day, house, drawn: undefined };
}
// The head's own drawing of its pastures (sim/herdplan), or null: laid out by the rule again, from what it held before
function drawGrazing(st: State, hh: Household, tiles: number[] | null) {
  if (!tiles && !hh.grazing?.drawn) return;
  const house = st.farmsteads[hh.farmstead].house;
  const g = hh.grazing ?? { tiles: [], laid: -1, house },
    others = tiles ? null : othersLand(st, hh); // what another farm has taken of it since is not taken back
  hh.grazing = {
    ...g,
    tiles: others ? g.tiles.filter((t) => !others.has(t)) : g.tiles,
    drawn: tiles ? [...tiles] : undefined,
  };
}
// The household's pastures as the rule would lay them out for its herds with the hexes `claimed` of others' its own (sim/grassclaims)
const layOver = (st: State, hh: Household, claimed: Set<number>) => layOut(st, hh, herdLoad(st, hh), claimed);
// The household's pastures changed, as laid out and as drawn: hexes claimed of another farm's, or given to one (sim/grassclaims)
function reshapeGrazing(hh: Household, change: (land: number[]) => number[]) {
  const g = hh.grazing!;
  hh.grazing = { ...g, tiles: change(g.tiles), drawn: g.drawn && change(g.drawn) };
}
// The household has no herds left: the land laid out for them is free to others, and laid out anew once it has some (sim/droving)
function leaveLand(hh: Household) {
  if (hh.grazing) hh.grazing = { ...hh.grazing, tiles: [], laid: -1 };
}
// The pastures the household would have this grazing season, or the next once it is over: laid out already, or as they will be
const grazingAhead = (st: State, hh: Household, c: Cal, want: number) =>
  hh.grazing && (hh.grazing.drawn || (laidThisYear(st, hh, c) && !stalled(c))) ? landOf(hh) : layOut(st, hh, want);
// The pastures of household hh over years of `want` cows and `drawn` land (its head's own; else as the rule lays them out), the first this
// grazing season or, once it is over, the next: {look: [{tiles, feeds, shared (the tiles other farms graze too)}], cows (free ground in
// reach -> the cows it feeds alone), others: [{id, tiles, feeds}] (the other farms' pastures near by), by (their tiles -> their ids)}.
function grazingYears(st: State, hh: Household, years: { want: number; drawn?: number[] }[]) {
  const c = cal(st.t),
    by = othersLand(st, hh),
    house = st.farmsteads[hh.farmstead].house,
    greens = new Set(st.villages.map((v) => v.center)),
    // a tile made a field or a meadow since leaves the pasture at the next tending: shown gone at once
    still = (o: Household, tiles: number[]) => tiles.filter((t) => pasturable(st, o, t, greens)),
    near = (t: number) => hexSteps(st.w, house, t) <= HERD.herding.lay.reach + 2,
    look = years.map(({ want, drawn }, y) => {
      const tiles = still(hh, drawn ?? (y ? layOut(st, hh, want) : grazingAhead(st, hh, c, want)));
      return { tiles, feeds: cowsFed(st, tiles, by), shared: tiles.filter((t) => by.has(t)) };
    }),
    others = [...new Set([...by].filter(([t]) => near(t)).flatMap(([, ids]) => ids))].map((id) => {
      const o = st.households[id],
        tiles = still(o, landOf(o));
      return { id, tiles, feeds: cowsFed(st, tiles, othersLand(st, o)) };
    });
  return { look, cows: new Map([...pastureGround(st, hh).keys()].map((t) => [t, cowsOn(st.w, t)])), others, by };
}
const laidThisYear = (st: State, hh: Household, c: Cal) =>
  !!hh.grazing &&
  hh.grazing.house === st.farmsteads[hh.farmstead].house &&
  Math.floor(hh.grazing.laid / YEAR_DAYS) === Math.floor(c.day / YEAR_DAYS);
// @state household.grazing: absent until the household's herds first go out, then {tiles, laid, house, drawn}: the land it grazes, one region or several,
//   no tile in two farms' but where a head has drawn it so (`drawn`, in place of the rule's `tiles`; it stays as drawn). Laid out by its head on the first
//   grazing day of the year, keeping what it held as far as it serves; again when the
//   house is another, or when a tile lost to a field or a meadow, or a larger herd, leaves it short, at most once in HERD.herding.lay.wait days.
//   Let go, but for a head's own drawing, by a household whose herds are gone (leaveLand). Written here only.
function grazingLand(st: State, hh: Household, c: Cal) {
  const g = hh.grazing;
  const L = HERD.herding.lay,
    greens = new Set(st.villages.map((v) => v.center));
  const lost = landOf(hh).filter((t) => !pasturable(st, hh, t, greens));
  if (g && lost.length) {
    const left = landOf(hh).filter((t) => !lost.includes(t));
    if (g.drawn) g.drawn = left;
    else g.tiles = left;
  }
  if (g && g.drawn && g.house === st.farmsteads[hh.farmstead].house) return g.drawn;
  if (
    !laidThisYear(st, hh, c) ||
    !g ||
    (c.day - g.laid >= L.wait && cowsFed(st, g.tiles, othersLand(st, hh)) < herdLoad(st, hh) - 1e-6)
  )
    layGrazing(st, hh, c);
  return landOf(hh);
}
// The tile of the household's own land its herds go to today: of its pastures and its mown meadows, that with a day's grass for them that lies
// nearest, else that with the most; -1 with none.
function ownPasture(st: State, hh: Household, c: Cal) {
  const w = st.w,
    f = st.farmsteads[hh.farmstead],
    load = herdLoad(st, hh);
  let best = -1,
    bs = -Infinity;
  const after = f.meadows.map((m) => m.tile).filter((t) => grazable(st, hh, t));
  for (const t of grazingLand(st, hh, c).concat(after)) {
    const g = grassOf(st, t),
      s =
        Math.min(1, g / load) +
        (g >= load ? g / HERD.herding.grassFull : 0) -
        HERD.herding.perStep * hexSteps(w, f.house, t);
    if (g > 0 && s > bs) {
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
//   It is a tile of the household's own pastures (household.grazing; Kim, 30 Dec 2026), or its mown meadow. One near the end of its
//   village's way out is reached by it (`to`). A household that finds no land for pastures grazes any free tile near its house, as before.
// @notstock household.pasture: land, buildings and their records (fields, meadows, a site's timber)
//   Chosen for herds by the farm, who are then driven to it; those out stand where they were left (movedOn).
function todaysPasture(st: State, hh: Household, c: Cal) {
  const p = hh.pasture,
    H = HERD.herding,
    way = wayFor(st, hh, c);
  if (
    p &&
    (hh.grazing?.drawn || laidThisYear(st, hh, c)) &&
    onOwnLand(st, hh, p.tile) &&
    grassOf(st, p.tile) >= herdLoad(st, hh)
  )
    return p.tile;
  let t = ownPasture(st, hh, c);
  const fed = p?.fed; // what they ate yesterday goes with them: this morning's milk is read from it (milkFactor)
  if (t >= 0) {
    hh.pasture = { tile: t, since: c.day, fed };
    if (way && hexSteps(st.w, way.to, t) <= H.around) hh.pasture.to = way.to;
  } else if ((t = pasture(st, hh)) >= 0) hh.pasture = { tile: t, since: c.day, fed };
  return t;
}
// Whether tile t is the household's to graze still: of its pastures or a mown meadow of its own
const onOwnLand = (st: State, hh: Household, t: number) =>
  (landOf(hh).includes(t) || st.farmsteads[hh.farmstead].meadows.some((m) => m.tile === t)) && grazable(st, hh, t);
// The herds out, with their herder by them, where their grass is short or the land no longer the farm's: moved within the pasture they stand
// on, or (true) to be led home, and from there to another the next day.
function movedOn(st: State, hh: Household, c: Cal) {
  const p = hh.pasture;
  if (!p || (onOwnLand(st, hh, p.tile) && grassOf(st, p.tile) >= herdLoad(st, hh))) return false;
  const load = herdLoad(st, hh),
    here = pastureAt(st, hh, p.tile).filter((t) => onOwnLand(st, hh, t)),
    best = here.reduce((a, b) => (a < 0 || grassOf(st, b) > grassOf(st, a) ? b : a), -1);
  let to = best;
  if (best < 0 || grassOf(st, best) < load) {
    to = ownPasture(st, hh, c);
    // elsewhere only for a day's grass, or off land that is not theirs
    if (to >= 0 && !here.includes(to) && (grassOf(st, to) >= load || !here.length)) return true;
    to = best;
  }
  if (to < 0 || to === p.tile) return false;
  hh.pasture = { tile: to, since: c.day, fed: p.fed };
  return false;
}
// The fleeces herd hd has still to give at the fold on day c (VB-679): those grown by the shearing day and not yet shorn, until the end of
// summer, when an unshorn fleece is shed on the pasture (0 after it, though the field stays until the next shearing day). Allocates nothing.
const unshorn = (hd: Herd, c: Cal) => {
  const n = hd.species === 'sheep' ? (hd.fleece ?? 0) : 0; // cattle grow none
  return n > 0 && c.doy >= HERD.shear && c.doy < HERD.eweEnd ? n : 0;
};
// ---- out day and night (Kim, 30 Dec 2026: "the herd don't need to go home at night, but you need to tend them once a week, and bring home
// milk") ----
// @state herd.afield @open: absent for a herd by its farm, with its herder or away; true while it stays on its household's pasture
//   (household.pasture.tile), where a herder left it. Written here only.
// From the turning out to the stall the herds stay on their pasture. Once a game week a herder goes out to them, tends them and carries home the
// milk of those days; the milk of a week gone by untended is lost to the calves. The herds wander by themselves within the pasture they stand
// on; to another of the farm's pastures the herder moves them. A flock with its fleece grown is brought home to be shorn.
// Whether the herd is out on its household's pasture (else by the farm, or with a herder).
const onPasture = (hd: Herd) => !!hd.afield;
// The herd left elsewhere by its household (sim/droving): on its pasture no longer.
function offPasture(herd: Herd) {
  herd.afield = undefined;
}
// The household's herds that stand on the pasture. Allocates.
const herdsOut = (st: State, hh: Household) =>
  hh.herds.map((id) => st.herds[id]).filter((hd) => hd.afield && hd.at === undefined);
// The tiles of the pasture that t lies in: those of the household's land joined to it.
function pastureAt(st: State, hh: Household, t: number) {
  const land = new Set(landOf(hh)),
    got = [t];
  land.delete(t);
  for (const i of got)
    for (let k = 0; k < 6; k++) {
      const j = st.w.nb[i * 6 + k];
      if (land.delete(j)) got.push(j);
    }
  return got;
}
// The day the household's herds have grazed: a day's grass, and its pressure, from the tile they stand on, then from the richest of its pasture.
function grazeDay(st: State, hh: Household) {
  const p = hh.pasture,
    load = herdsOut(st, hh).reduce((s, hd) => s + loadOf(hd), 0);
  if (!p || !(load > 0)) return;
  const day = Math.floor(st.t / DAY) - 1, // the day ended
    H = HERD.herding;
  let left = load;
  for (let n = 0; left > 1e-6 && n < 6; n++) {
    if (n || !(grassOf(st, p.tile) >= left)) {
      let best = -1;
      for (const t of pastureAt(st, hh, p.tile))
        if (grazable(st, hh, t) && (best < 0 || grassOf(st, t) > grassOf(st, best))) best = t;
      if (best < 0 || !(grassOf(st, best) > 1e-6)) break;
      if (best !== p.tile) {
        p.tile = best;
        p.since = day + 1;
      }
    }
    const got = eat(st, p.tile, left);
    graze(st, p.tile, got * H.hours);
    left -= got;
  }
  p.fed = { day, n: load - left };
  wander(st, hh, day + 1);
}
// The herds wander on by themselves within their pasture (Kim, 30 Dec 2026: "they should move within the same pasture"): each day to the hex
// beside theirs with the most grass, where it holds more than the one they have grazed.
function wander(st: State, hh: Household, day: number) {
  const pasture = hh.pasture!,
    from = pasture.tile,
    land = landOf(hh);
  let best = from;
  for (let k = 0; k < 6; k++) {
    const j = st.w.nb[from * 6 + k];
    if (j >= 0 && land.includes(j) && grassOf(st, j) > grassOf(st, best) && grazable(st, hh, j)) best = j;
  }
  if (best === from) return;
  hh.pasture = { ...pasture, tile: best, since: day };
}
// n rations milked today of herds on the pasture: kept there until fetched.
function milkOut(hh: Household, n: number) {
  if (hh.grazing) hh.grazing.milk = (hh.grazing.milk ?? 0) + n;
}
// The herds still by the farm go out with the herder; a flock waiting at the fold to be shorn stays in (VB-679).
function driveOut(st: State, hh: Household, id: number, c: Cal) {
  if (homing(c)) return;
  takesFor(st, hh, id);
  for (const hid of hh.herds) {
    const hd = st.herds[hid];
    if (hd.afield || unshorn(hd, c) > 0) continue;
    hd.herder = id;
    hd.herded = c.day;
  }
}
// The last days before the stall, and in it, when the tending leads the herds home.
const homing = (c: Cal) => stalled(c) || c.doy >= HERD.stall[0] - 2;
// The herds tended on the pasture by pawn `id`: those it brought stay there, and it takes the milk; one to be shorn, and all of them before the
// stall or to be moved to another pasture, it leads home.
function tended(st: State, hh: Household, site: number, id: number, c: Cal) {
  takesFor(st, hh, id);
  // brought to the hex it was sent to; those out already are where they have wandered
  if (hh.pasture && hh.pasture.tile !== site && !herdsOut(st, hh).length)
    hh.pasture = { tile: site, since: c.day, fed: hh.pasture.fed };
  const all = homing(c) || movedOn(st, hh, c);
  for (const hid of hh.herds) {
    const hd = st.herds[hid];
    if (hd.at !== undefined || !(hd.afield || hd.herder === id)) continue;
    hd.herded = c.day;
    const home = all || unshorn(hd, c) > 0;
    hd.herder = home ? id : null;
    hd.afield = home ? undefined : true;
  }
  const g = hh.grazing;
  if (g && g.milk) {
    g.pail = { by: id, n: g.milk + (g.pail && g.pail.by === id ? g.pail.n : 0) };
    g.milk = 0;
  }
}
// Pawn `id` tends the herds of household hh: as another farm's hand it has them, and their milk, for that farm; those of a third it leaves.
function takesFor(st: State, hh: Household, id: number) {
  const a = st.agents[id];
  if (a.herdsFor !== hh.id) leaveHerds(st, id);
  if (st.pawns[id].household !== hh.id) a.herdsFor = hh.id;
}
// Pawn `id` can go on no longer with the herds or the milk of another farm it has with it, if it has any (it died, moved, or has no way there).
function leaveHerds(st: State, id: number) {
  const h = st.agents[id].herdsFor;
  if (h !== undefined) driveHome(st, st.households[h], id);
}
// The household of another farm whose herds or milk pawn `id` has still to take there, or null
function herdsOwed(st: State, id: number) {
  const h = st.agents[id].herdsFor;
  return h !== undefined && broughtTo(st, h, id) && !st.households[h].dissolved ? st.households[h] : null;
}
// Whether pawn `id` has herds of household h with it, or their milk
const broughtTo = (st: State, h: number, id: number) =>
  st.households[h].herds.some((k) => st.herds[k].herder === id) || st.households[h].grazing?.pail?.by === id;
// The herder is home: its household's herds with it are back by the farm. With `carried`, the milk it brings is there too
// (sim/byre); else (it died, or went elsewhere) the milk is left at the pasture for the next to fetch.
function driveHome(st: State, hh: Household, id: number, carried = false) {
  for (const hid of hh.herds) if (st.herds[hid].herder === id) st.herds[hid].herder = null;
  if (st.agents[id].herdsFor === hh.id) st.agents[id].herdsFor = undefined;
  const g = hh.grazing;
  if (!g || !g.pail || g.pail.by !== id) return;
  const n = g.pail.n;
  g.pail = undefined;
  if (!carried) return milkOut(hh, n);
  emit(st, 'milkHome', { household: hh.id, n });
}
// Whether pawn `id` has something of the pasture's to take home, or to the farm it tended for: the herds, or the milk.
function homeBound(st: State, id: number) {
  const h = st.pawns[id].household,
    g = h === null ? null : st.households[h].grazing;
  return driven(st, id) > 0 || (!!g && !!g.pail && g.pail.by === id) || herdsOwed(st, id) !== null;
}
// Head the pawn drives (the herds out with it, its household's or those of the farm it tends for), 0 for none: on the move they wear the
// tiles it crosses (sim/agents).
function driven(st: State, id: number) {
  const h = st.agents[id].herdsFor ?? st.pawns[id].household,
    hh = h === null ? null : st.households[h];
  if (!hh || !hh.herds.length) return 0;
  let n = 0;
  for (const hid of hh.herds) {
    const hd = st.herds[hid];
    if (hd.herder === id) n += 'head' in hd ? hd.head.length : hd.ewes + hd.rams + hd.lambs;
  }
  return n;
}
// The day before c's was a grazing day on which the herd stayed by the farm (not yet taken out), or on the pasture past its tending: by the farm
// its cows give half their milk, and either way its cattle may stray into a crop (sim/byre).
const unherded = (st: State, herd: Herd, c: Cal) =>
  !stalled(cal((c.day - 1) * DAY)) &&
  (herd.afield ? overdue(herd, c) : herd.herded !== c.day && herd.herded !== c.day - 1);
// Whether a herd on its pasture has gone longer than a game week without its tending: nobody has milked it since.
const overdue = (herd: Herd, c: Cal) => c.day - herd.herded > WEEK_DAYS;
// Short grass lowers the milk (VB-709; Kim, 2 Dec: the grass a stock): the factor on a household's herds' milk of the day (milked in the
// morning, they give what yesterday's grazing made), the share of a day's grass for them they ate out yesterday (hh.pasture.fed),
// between HERD.herding.floor and 1. 1 with no pasture or none eaten out yesterday (an unherded herd's milk is halved by its own rule).
const milkFactor = (st: State, hh: Household) => {
  const need = herdLoad(st, hh),
    fed = hh.pasture && hh.pasture.fed;
  if (!fed || fed.day < Math.floor(st.t / DAY) - 2 || !(need > 0)) return 1; // reckoned at midnight, before or after the day's milk
  return Math.max(HERD.herding.floor, Math.min(1, fed.n / need));
};
// ---- the job kind (sim/kinds): a herder goes to the household's pasture (drawn when the job is first posted), with the herds still by the farm,
// tends them HERD.herding.hours by the clock (a child as long as a man: `rate`, sim/work manning) and goes home with the milk ----
const KIND = {
  verb: 'Tending the animals',
  go: 'Going out to the animals',
  name: 'Tend the animals',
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
  // the more pressing the longer past the week they have gone untended
  urgency: (st: State, j: Job, c: Cal, U: Record<string, number>) => {
    const hh = st.households[j.owner.id];
    let late = 0;
    for (const id of hh.herds) {
      const hd = st.herds[id];
      if (hd.afield) late = Math.max(late, c.day - hd.herded - WEEK_DAYS);
    }
    return U.herd + Math.min(late, WEEK_DAYS) * HERD.herding.late;
  },
  // to be led home for the winter: the same day, before other work
  today: (st: State, j: Job, c: Cal) => homing(c) && herdsOut(st, st.households[j.owner.id]).length > 0,
  // to the herds that are out, where they stand; else to the pasture chosen for those by the farm
  draw: (st: State, j: Job) => {
    const hh = st.households[j.owner.id];
    return hh.pasture && herdsOut(st, hh).length ? hh.pasture.tile : todaysPasture(st, hh, cal(st.t));
  },
  done: (st: State, j: Job, hh: Household, c: Cal, id: number) => tended(st, hh, j.site, id, c),
  // on a grazing day, from HERD.herding.from until HERD.herding.by: for herds by the farm, not before the last days of the season; for those on
  // the pasture a game week after their last tending, when their fleece is grown, their land is another's or drawn elsewhere, and to lead
  // them home before the stall or in it
  available: (st: State, hh: Household, f: Farmstead, c: Cal, post: Post) => {
    if (
      (stalled(c) && !herdsOut(st, hh).length) ||
      c.hour < HERD.herding.from ||
      c.hour >= HERD.herding.by ||
      !hh.herds.length ||
      !(herdLoad(st, hh) > 0)
    )
      return;
    const key = `herd:h${hh.id}:${c.day}`,
      due = (hd: Herd) =>
        hd.at === undefined &&
        loadOf(hd) > 0 &&
        (hd.afield
          ? homing(c) || unshorn(hd, c) > 0 || c.day - hd.herded >= WEEK_DAYS || !onOwnLand(st, hh, hh.pasture!.tile)
          : !homing(c) && !(unshorn(hd, c) > 0) && hd.herded !== c.day);
    if (!st.jobs.has(key) && !hh.herds.some((id) => due(st.herds[id]))) return;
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
  pastureGround,
  grazingYears,
  landOf,
  layOver,
  reshapeGrazing,
  leaveLand,
  drawGrazing,
  layGrazing,
  grazingLand,
  todaysPasture,
  droveRoute,
  driveOut,
  milkOut,
  onPasture,
  offPasture,
  homeBound,
  unshorn,
  driveHome,
  leaveHerds,
  herdsOwed,
  driven,
  unherded,
  KIND,
};

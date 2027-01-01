// @sys sim/climate [kernel]: the climate by latitude (VB-807; design.md, Climate and travel beyond walking): a world's latitude, each tile's
import type { State, World } from '../types.ts';
import type { Cal } from './rules.ts';
import * as VB from '../vb.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import { DAY, SEASON_DAYS, YEAR_DAYS } from './rules.ts';
import * as Walk from './walking.ts';
import { groundChanged } from './routes.ts';
import { log } from './records.ts';
import { finish } from './rests.ts';
import type { Rests } from './rests.ts';
import { NORMAL, curve, normalCache } from '../world/climate.ts';
import { hexAt, rowOf } from '../world/grid.ts';
// curve of the year's temperature (its normal, w.tJan and w.tJul) and its winter's dates, worked out once a winter on autumn day 1 from
// the curve and the winter's warmth and fallen a day at a time; the hearth's fire by the curve; and how far a world's growing year lies
// from the middle world's. The weather (sim/weather) draws the seasons and the year's thaw and frost about the normal; this module holds
// the normal itself and the dates it gives the ground and the water: as a tile's date falls, it comes to the ground of its state
// (sim/walking's compiled ground, VB-808), and the ground of a normal winter is what the winter table of hours is searched over.

/** A winter's date (sim/climate DATES): the first day of its kind; 'open' is the state before the first of them falls. */
export type ClimateDate = 'frost' | 'lakeBears' | 'soundShut' | 'soundBears' | 'thaw' | 'open';
/** The climate of a run (sim/climate, @state st.climate): the winter reckoned on autumn day 1 of `year`, in the winter's warmth (-1 hard
 *  to 1 mild, sim/weather's draw); `day`, the last day of it (0 autumn day 1 to 47) whose dates have fallen, -1 before the first; `told`,
 *  the dates (a bit each, DATES' order) whose first fall this winter has been told. Each tile's dates are worked out from the world and
 *  the warmth (tileDates), never kept. */
export interface ClimateState {
  year: number;
  warmth: number;
  day: number;
  told: number;
}

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/climate', {
  climate: { keep: 'short' }, // a winter's date first falls somewhere on the map (VB-807)
});

// A table one domain reads lives in its domain (VB-419).
// @tunable CLIMATE: worlds, the four climates a world is made in, by the latitude of its middle row in degrees north (middle, the
//   default: every world made before VB-807 is the middle world); the normal's own numbers (degPerRow, janAt56, janPerDeg, julAt56,
//   julPerDeg, lapseKm) are world/climate NORMAL's, held here too. The year's curve of a tile's daily mean temperature runs between
//   NORMAL's January and July means; coldest, the winter day (1 to 12) the curve is coldest; swing, the degrees a hard (the winter's
//   warmth -1) or a mild (1) winter moves the cold half of the year at its coldest. The winter's dates, each the first day of its kind:
//   snow, the mean below which snow lies and the ground bears (the frost); lake, soundShut and sound, the degree-days of frost by which
//   lake ice bears, the sound shuts to boats and sound ice bears; rot, the degree-days of thaw by which no ice bears, snow goes and the
//   ground is soft (the thaw); open, those by which water is open and the ground firm. realDays, the days of freezing or thawing a game
//   day stands for (365 / 48). grow, the mean at which growth starts and ends: a world's thaw and first frost move by the days its curve
//   crosses it later or earlier than the middle world's (VB-354's draw stands on the middle world). NORMAL.lapseKm cools a tile's curve
//   with its height (world/climate tiles).
//   The days' spread (Kim, 20 Dec 2026: a mild winter with no ice at sea level is not intended): a real day's mean scatters about the
//   curve by daySpread degrees (some 4 to 5 in a Swedish winter), so a game day whose mean is 0 still holds about as many frosty real
//   days as mild ones. The frost is counted as what those days bring: each game day adds the degree-days below 0 its real days bring
//   on average, and takes `melt` of those above 0 (snow and ice melt slower than they form); never below 0. Snow lies (the frost) once
//   the mean falls below `snow` or that count reaches snowDD.
const CLIMATE = Object.freeze({
  worlds: Object.freeze({ southern: 57, middle: 59, northern: 62, farNorth: 65 }),
  ...NORMAL,
  coldest: 7,
  swing: 3,
  snow: -1,
  lake: 60,
  soundShut: 150,
  sound: 300,
  rot: 20,
  open: 60,
  realDays: 365 / 48,
  grow: 5,
  daySpread: 4.5,
  melt: 0.3,
  snowDD: 20,
});
const C = CLIMATE;

// The winter's dates, in the order they fall in a winter: each the first day of its kind (CLIMATE's thresholds).
const DATES: readonly ClimateDate[] = Object.freeze(['frost', 'lakeBears', 'soundShut', 'soundBears', 'thaw', 'open']);
const AUTUMN = 2 * SEASON_DAYS, // the day of the year (0-based) the dates are reckoned from
  COLDEST = 3 * SEASON_DAYS + C.coldest - 1, // the coldest day of the year, 0-based
  TURN = COLDEST - AUTUMN; // the coldest day, counted from autumn day 1
// A world's latitude, the middle world's for one made before it had one.
const latOf = (w: World) => (w && typeof w.lat === 'number' ? w.lat : C.worlds.middle);
// Where on the map a row lies, for the record's lines: its third, north to south.
const THIRDS = ['the north', 'the middle', 'the south'];
const thirdOf = (w: World, row: number) => THIRDS[Math.min(2, Math.floor((row * 3) / w.ROWS))];
// The curve at a latitude (world/climate curve): its yearly mean and half its range (the January and July means), in degrees.
// The day's mean on day doy (0-based) at a latitude, in a winter of warmth `warmth` (-1 hard to 1 mild, sim/weather's draw): the
// winter's warmth moves the cold half of the year only, by up to C.swing at its coldest.
function temp(lat: number, warmth: number, doy: number) {
  const { mean, amp } = curve(lat);
  return curveTemp(mean, amp, warmth, doy);
}
// The cosine of each day of the year about the coldest day, 1 there (curveTemp reads it some 48 times a curve).
const YEAR_COS: readonly number[] = Object.freeze(
  Array.from({ length: YEAR_DAYS }, (_, doy) => Math.cos((2 * Math.PI * (doy - COLDEST)) / YEAR_DAYS)),
);
function curveTemp(mean: number, amp: number, warmth: number, doy: number) {
  const c = YEAR_COS[doy];
  return mean - amp * c + (c > 0 ? C.swing * warmth * c : 0);
}
// The degrees below 0 a real day brings on average when the days' means scatter about t by CLIMATE.daySpread (normal): E[max(0, -X)],
// sigma phi(t / sigma) - t Phi(-t / sigma); the degrees above 0 are that plus t. Phi by Abramowitz and Stegun 7.1.26 (error under 1e-7).
function frostOf(t: number) {
  const sd = C.daySpread,
    z = -t / sd,
    x = Math.abs(z) / Math.SQRT2,
    k = 1 / (1 + 0.3275911 * x),
    erf =
      1 -
      ((((1.061405429 * k - 1.453152027) * k + 1.421413741) * k - 0.284496736) * k + 0.254829592) *
        k *
        Math.exp(-x * x),
    cdf = 0.5 * (1 + (z < 0 ? -erf : erf));
  return (sd * Math.exp(-0.5 * z * z)) / Math.sqrt(2 * Math.PI) - t * cdf;
}
// The winter's dates at a latitude in a winter of warmth `warmth` (datesOn, on the latitude's curve at sea level).
function datesOf(lat: number, warmth: number) {
  const { mean, amp } = curve(lat);
  return datesOn(mean, amp, warmth);
}
// The winter on a curve of yearly mean `mean` and half-range `amp` in a winter of warmth `warmth`, whatever the water's needs: frost, thaw
// and open, the days after autumn day 1 (0 to 47) those dates fall on, or null (no date where snow never lies); fdd, the degree-days of
// frost on each day from the frost to the thaw, which bearsOn reads the ice's dates from. The year is walked a day at a time from autumn
// day 1 (at most 48 steps), until the water is open.
interface WinterWalk {
  frost: number | null;
  thaw: number | null;
  open: number | null;
  fdd: number[];
}
// The mean above which a day only takes from the frost's count: `melt` of its thaw is more than the frost of even a day at 0 (frostOf falls
// as the mean rises).
const NO_FROST = ((1 - C.melt) * frostOf(0)) / C.melt;
function walkWinter(mean: number, amp: number, warmth: number): WinterWalk {
  const frosts: number[] = [];
  let frost: number | null = null,
    thaw: number | null = null,
    open: number | null = null,
    fdd = 0,
    tdd = 0;
  for (let k = 0; k < YEAR_DAYS && open === null; k++) {
    const t = curveTemp(mean, amp, warmth, (AUTUMN + k) % YEAR_DAYS);
    // the frost the day's real days bring, less `melt` of their thaw (CLIMATE: the days' spread); a warm day leaves a count of 0 at 0
    if (fdd !== 0 || !(t > NO_FROST)) {
      const below = frostOf(t);
      fdd = Math.max(0, fdd + (below - C.melt * (below + t)) * C.realDays);
    }
    if (frost === null && (t < C.snow || fdd >= C.snowDD)) frost = k;
    if (t < 0) tdd = 0;
    else if (frost !== null && k > TURN) tdd += t * C.realDays;
    if (frost === null) continue;
    if (thaw === null && k > TURN && tdd >= C.rot) thaw = k;
    if (thaw === null) frosts.push(fdd);
    else if (tdd >= C.open) open = k;
  }
  if (frost !== null && thaw === null) thaw = YEAR_DAYS - 1; // a winter that never ends is not this curve's; held in the year
  if (thaw !== null && open === null) open = Math.min(YEAR_DAYS - 1, thaw + 1);
  return { frost, thaw, open, fdd: frosts };
}
// The first day of a winter (walkWinter) its frost reaches `need` degree-days, or null: ice bears only from the frost and before the thaw.
function bearsOn(x: WinterWalk, need: number): number | null {
  if (x.frost === null || x.thaw === null) return null;
  for (let k = x.frost; k < x.thaw; k++) if (x.fdd[k - x.frost] >= need) return k;
  return null;
}
// The winter's dates on a curve (walkWinter), each as the days after autumn day 1 it falls on (0 to 47), or null; they fall in the order
// of DATES. shut and bears, the degree-days by which the water shuts to boats and its ice bears (a sea tile's own, seaIce; CLIMATE's
// sound by default); lake, those by which lake ice bears (a lake tile's own by its depth, seaIce; CLIMATE's lake by default).
function datesOn(
  mean: number,
  amp: number,
  warmth: number,
  shut: number = C.soundShut,
  bears: number = C.sound,
  lake: number = C.lake,
): Record<ClimateDate, number | null> {
  const x = walkWinter(mean, amp, warmth);
  return {
    frost: x.frost,
    lakeBears: bearsOn(x, lake),
    soundShut: bearsOn(x, shut),
    soundBears: bearsOn(x, bears),
    thaw: x.thaw,
    open: x.open,
  };
}
// The day of the year (0-based, fractional) the normal curve rises through C.grow in spring, and falls through it in autumn.
function growDays(lat: number) {
  const { mean, amp } = curve(lat),
    x = Math.max(-1, Math.min(1, (mean - C.grow) / amp)),
    half = (Math.acos(x) * YEAR_DAYS) / (2 * Math.PI);
  return { on: COLDEST + half - YEAR_DAYS, off: COLDEST - half };
}
// How many days a world's thaw lies after the middle world's, and its first frost before it (negative: earlier, warmer): VB-354's
// draw stands on the middle world, and a colder world's falls later in spring and earlier in autumn. The world's latitude, not its
// band's: a field's band, and its height (C.lapseKm), are for a later task (VB-807's close call).
const shifts = new Map(); // a pure function of the latitude, kept once a latitude; not state
function shiftOf(w: World) {
  const lat = latOf(w);
  if (!shifts.has(lat)) {
    const at = growDays(lat),
      mid = growDays(C.worlds.middle);
    shifts.set(lat, Object.freeze({ thaw: Math.round(at.on - mid.on), frost: Math.round(at.off - mid.off) }));
  }
  return shifts.get(lat);
}

// ---- the hearth's fire by the climate (Kim, 19 Dec 2026: firewood follows the temperature, the same yearly total on the middle world) ----
// The day's mean on day doy (0-based) of a curve of yearly mean `mean` and half-range `amp`, in a winter of warmth `warmth` (temp's rule).
function dayMean(mean: number, amp: number, warmth: number, doy: number) {
  const c = Math.cos((2 * Math.PI * (doy - COLDEST)) / YEAR_DAYS);
  return mean - amp * c + (c > 0 ? C.swing * warmth * c : 0);
}
// @tunable FIRE: cook, the loads of firewood a day a hearth burns whatever the weather (cooking, baking, brewing, light); base, the
//   day's mean (°C) below which the house is heated; year, the loads a cottage's hearth burns in a normal year on the middle world at sea
//   level, inland and in the open (12 game days a season times today's former table, 3.2 + 0.6 + 1 + 0.7 a day: Kim chose the same
//   yearly total), from which PER_DEG, the loads a day for each degree below base, is set (refDegrees); lee, the share of the heating a tile in full
//   lee of a rise (w.shelter 1) is spared (heat lost to the wind: a starting value). The day's use is cook + PER_DEG x the degrees below
//   base x (1 - lee x shelter), on the tile's own curve (w.tJan, w.tJul) and, in the cold half of the year, the winter's warmth.
const FIRE = Object.freeze({ cook: 0.6, base: 10, year: 66, lee: 0.15 });
// The degree-days below FIRE.base of a normal year of the middle world at sea level, inland: what PER_DEG is set on.
function refDegrees() {
  const { mean, amp } = curve(C.worlds.middle);
  let d = 0;
  for (let k = 0; k < YEAR_DAYS; k++) d += Math.max(0, FIRE.base - dayMean(mean, amp, 0, k));
  return d;
}
const PER_DEG = (FIRE.year - FIRE.cook * YEAR_DAYS) / refDegrees();
// A tile's curve [mean, amp] (its normal, w.tJan and w.tJul); tile -1, or a world with no normal kept, the world's middle row at sea
// level, inland (curve at its latitude).
// @reads w.tJan, w.tJul: the tile's normal, read per tile in every reckoning of its curve (world/landmarks springWarmth raises it by a spring)
function tileCurve(w: World, tile: number) {
  if (tile < 0 || !w.tJan) return curve(latOf(w));
  const jan = w.tJan[tile],
    jul = w.tJul[tile];
  return { mean: (jan + jul) / 2, amp: (jul - jan) / 2 };
}
// The heating spared by the lee at a tile (1 - FIRE.lee x w.shelter).
const leeOf = (w: World, tile: number) => (tile >= 0 && w.shelter ? 1 - FIRE.lee * w.shelter[tile] : 1);
// The loads a cottage's hearth on `tile` burns on day doy in a winter of warmth `warmth`.
function fireOn(w: World, tile: number, doy: number, warmth: number) {
  const { mean, amp } = tileCurve(w, tile);
  return FIRE.cook + PER_DEG * Math.max(0, FIRE.base - dayMean(mean, amp, warmth, doy)) * leeOf(w, tile);
}
// The normal use of a cottage's hearth on `tile` (a normal winter), a day of each season [spring, summer, autumn, winter], the mean over
// its days: what a head plans by (principle "The future is someone's estimate"). Kept a tile, once a world: a pure function of the world.
const SEASON_USE = normalCache<Map<number, readonly number[]>>(); // lint-allow: closure derived from the world alone; holds nothing of a run
function fireUse(w: World, tile: number): readonly number[] {
  let m = SEASON_USE.get(w);
  if (!m) SEASON_USE.set(w, (m = new Map()));
  let u = m.get(tile);
  if (!u) {
    const s = [0, 0, 0, 0];
    for (let k = 0; k < YEAR_DAYS; k++) s[Math.floor(k / SEASON_DAYS)] += fireOn(w, tile, k, 0) / SEASON_DAYS;
    m.set(tile, (u = Object.freeze(s)));
  }
  return u;
}
// What a cottage's hearth on `tile` burns a day of season `season` (0 spring to 3 winter) this year: the mean of the season's days on its
// curve, in the winter's warmth this climate year was reckoned in (a normal one's, fireUse, when the winter is neither hard nor mild).
// A day burns its season's mean, as the year's other daily rules read their season.
function fireSeason(st: State, tile: number, season: number) {
  const warmth = st.climate?.warmth ?? 0;
  if (!warmth) return fireUse(st.w, tile)[season];
  let s = 0;
  for (let k = season * SEASON_DAYS; k < (season + 1) * SEASON_DAYS; k++) s += fireOn(st.w, tile, k, warmth);
  return s / SEASON_DAYS;
}
// What it burns today (fireSeason, in today's season).
const fireToday = (st: State, tile: number) =>
  fireSeason(st, tile, Math.floor(((st.t / DAY) % YEAR_DAYS) / SEASON_DAYS));

// ---- the sea's ice (Kim, 19 Dec 2026: the temperature and the wind model the sea's freezing) ----
// @tunable SEA_ICE: the degree-days of frost a sea tile takes to shut to boats and for its ice to bear. Before any ice forms the water
//   cools through: perMetre degree-days a metre of its depth, down to mix metres (the water under it does not turn over in winter; the
//   Baltic's winter mixing reaches some 40 to 60 m); then the ice thickens to bear in grow more, about a lake's. Waves keep the water from
//   skinning and break thin ice: both are times 1 + fetch x speed / fetch-scale, fetch the open water the wind runs over to the tile (in
//   tiles, up to reach), from the prevailing side (a share prevail) and from all six (the rest), smoothed over the tile's neighbours
//   `smooth` times, and speed the airflow's at the tile (w.flow, in open winds). Starting values, on physics only: cooling a column of
//   water a degree takes some 4 MJ/m3; open water gives up some 25 W/m2 a degree, some 2 MJ/m2 a degree-day.
//   A current (w.current, gen/currents; Kim, 20 Dec 2026) keeps water open longer: it stirs up warmer water from below and carries
//   new ice away, so a sound with a current (a strömdrag) freezes last and bears last, the old danger of ice roads. Both needs are
//   times 1 + (speed / current)^2: some 4% more at 5 cm/s, twice at 25 cm/s, five times at 50 (a narrow sound's).
const SEA_ICE = Object.freeze({
  perMetre: 4,
  mix: 40,
  grow: 50,
  fetchScale: 15,
  reach: 80,
  prevail: 0.5,
  smooth: 8,
  current: 0.25,
});
// The open water from tile i to land along (dx, dy), in tiles, up to SEA_ICE.reach (past the map's edge: the open sea).
function fetchRay(w: World, i: number, dx: number, dy: number, step: number) {
  for (let k = 0; k < SEA_ICE.reach; k++) {
    const t = hexAt(w, w.hx[i] + dx * step * (k + 1), w.hy[i] + dy * step * (k + 1));
    if (t < 0) return SEA_ICE.reach;
    if (!w.water[t]) return k;
  }
  return SEA_ICE.reach;
}
// The open water from each tile to land towards its six neighbours, together: fetchRay's six straight lines, each read off the neighbour's
// own, so that a wide sea costs a step a tile and not a ray.
function fetchAround(w: World) {
  const N = w.N,
    all = new Uint16Array(N),
    run = new Uint8Array(N); // the line's length from each tile, one direction at a time (up to SEA_ICE.reach)
  for (let d = 0; d < 6; d++) {
    const back = d === 0 || d > 3; // E, SW, SE: the neighbour has the higher number, so the last tile goes first
    for (let n = 0; n < N; n++) {
      const i = back ? N - 1 - n : n,
        j = w.nb[i * 6 + d];
      run[i] = j < 0 ? SEA_ICE.reach : !w.water[j] ? 0 : Math.min(SEA_ICE.reach, 1 + run[j]);
      all[i] += run[i];
    }
  }
  return all;
}
// Each sea tile's fetch, in tiles (SEA_ICE): 0 off the sea; on a world with no wind, none.
// @reads w.hx, w.hy, w.wind, w.ocean, w.water: the tile's place, the prevailing wind and the open water it runs over
function seaFetch(w: World) {
  const N = w.N,
    f = new Float32Array(N);
  if (!w.hx || !w.wind || !w.ocean) return f;
  const step = Math.sqrt(3) * w.R,
    [wx, wy] = w.wind,
    P = SEA_ICE.prevail;
  const all = fetchAround(w);
  for (let i = 0; i < N; i++) if (w.ocean[i]) f[i] = P * fetchRay(w, i, -wx, -wy, step) + ((1 - P) * all[i]) / 6;
  for (let n = 0; n < SEA_ICE.smooth; n++) {
    const g = f.slice();
    for (let i = 0; i < N; i++) {
      if (!w.ocean[i]) continue;
      let s = g[i],
        c = 1;
      for (let k = 0; k < 6; k++) {
        const j = w.nb[i * 6 + k];
        if (j >= 0 && w.ocean[j]) ((s += g[j]), c++);
      }
      f[i] = s / c;
    }
  }
  return f;
}
// Each sea tile's degree-days of frost to shut to boats (shut) and for its ice to bear (bears), SEA_ICE: kept a world, never saved;
// CLIMATE's sound off the sea and on a world made before the wind's flow. lake: each lake tile's degree-days for its ice to bear by
// the same physics, its water cooled through to its depth (w.level - w.he; Kim, 20 Dec 2026: lake ice by depth) and no waves (a lake's
// fetch is short): a lake 1 m deep bears at 54, 4 m at 66, 14 m at 106; CLIMATE's lake elsewhere (it stands for the lakes on land
// tiles' own dates) and on a world made before lakes stood at their own level. A lake tile shuts and bears as sound no sooner.
type IceNeed = { shut: Float32Array; bears: Float32Array; lake: Float32Array };
const SEA_NEED = new WeakMap<World, IceNeed>(); // lint-allow: closure derived from the world; holds nothing of a run
// @reads w.he, w.metres, w.flow, w.ocean, w.current, w.level, w.water: the sea's depth (w.he below 0, on the land's scale), the wind
//   and the water's current at the tile, a lake's surface
function seaIce(w: World) {
  let m = SEA_NEED.get(w);
  if (m) return m;
  const N = w.N,
    shut = new Float32Array(N).fill(C.soundShut),
    bears = new Float32Array(N).fill(C.sound),
    lake = new Float32Array(N).fill(C.lake);
  if (w.level && w.water && w.he) {
    const metres = w.metres || 120;
    for (let i = 0; i < N; i++) {
      if (!w.water[i] || (w.ocean && w.ocean[i]) || !(w.level[i] > 0)) continue;
      const z = Math.min(SEA_ICE.mix, Math.max(0, w.level[i] - w.he[i]) * metres);
      lake[i] = SEA_ICE.perMetre * z + SEA_ICE.grow;
      shut[i] = Math.max(shut[i], lake[i]);
      bears[i] = Math.max(bears[i], lake[i]);
    }
  }
  if (w.ocean && w.flow && w.he) {
    const fetch = seaFetch(w),
      metres = w.metres || 120;
    for (let i = 0; i < N; i++) {
      if (!w.ocean[i]) continue;
      const z = Math.min(SEA_ICE.mix, -Math.min(0, w.he[i]) * metres),
        wave = 1 + (fetch[i] * Math.hypot(w.flow[2 * i], w.flow[2 * i + 1])) / SEA_ICE.fetchScale,
        stir = w.current ? 1 + (Math.hypot(w.current[2 * i], w.current[2 * i + 1]) / SEA_ICE.current) ** 2 : 1;
      shut[i] = Math.max(C.lake, stir * wave * SEA_ICE.perMetre * z); // the dates keep their order: no sea shuts before the lakes bear
      bears[i] = Math.max(shut[i], stir * wave * (SEA_ICE.perMetre * z + SEA_ICE.grow));
    }
  }
  SEA_NEED.set(w, (m = { shut, bears, lake }));
  return m;
}

// ---- each tile's winter (Kim, 19 Dec 2026: the bands replaced by each tile's own dates, by game day) ----
// A tile's dates, on its own curve (w.tJan, w.tJul: its latitude, height and the open sea), in a winter of a given warmth: kept a world
// and a warmth (each curve, to a hundredth of a degree, walked once, and each tile's ice dates read from its curve's walk by its own needs), never saved.
// dates[6 i + d] the day (0 to 47 after autumn day 1) date DATES[d] falls on tile i, NONE where it does not; byDay[k] the tiles some date
// falls on, day k.
const NONE = 255;
interface TileDates {
  dates: Uint8Array;
  byDay: Int32Array[];
  first: Map<string, number>; // firstDate's answers, each looked for over the tiles once
}
// The world's curves, each to a hundredth of a degree: of[i] the number of tile i's, at[c] curve c's [mean, half-range]. The same every
// winter, so a new winter's warmth only walks them (a medium map's 56 000 tiles have some 14 000).
interface TileCurves {
  of: Int32Array;
  at: [number, number][];
}
const CURVES = normalCache<TileCurves>(); // lint-allow: closure derived from the world alone; holds nothing of a run
function curvesOf(w: World): TileCurves {
  let cs = CURVES.get(w);
  if (cs) return cs;
  const seen = new Map<number, number>();
  CURVES.set(w, (cs = { of: new Int32Array(w.N), at: [] }));
  for (let i = 0; i < w.N; i++) {
    const { mean, amp } = tileCurve(w, i),
      m100 = Math.round(mean * 100),
      a100 = Math.round(amp * 100),
      key = m100 * 1e4 + a100; // one small number a curve: a half-range is far under 100 degrees
    let c = seen.get(key);
    if (c === undefined) {
      seen.set(key, (c = cs.at.length));
      cs.at.push([m100 / 100, a100 / 100]);
    }
    cs.of[i] = c;
  }
  return cs;
}
const TILE_DATES = normalCache<Map<number, TileDates>>(); // lint-allow: closure derived from the world and a warmth; holds nothing of a run
const tileDates = (w: World, warmth: number): TileDates =>
  TILE_DATES.get(w)?.get(warmth) ?? finish(datesSteps(w, warmth));
// The same worked out, a rest after every few thousand tiles (sim/rests): a new winter's, as it is reckoned.
const REST = 4096;
function* datesSteps(w: World, warmth: number): Rests<TileDates> {
  let m = TILE_DATES.get(w);
  if (!m) TILE_DATES.set(w, (m = new Map()));
  let td = m.get(warmth);
  if (td) return td;
  const N = w.N,
    dates = new Uint8Array(6 * N),
    curves = curvesOf(w),
    walks: WinterWalk[] = [],
    count = new Int32Array(YEAR_DAYS);
  for (const [mean, amp] of curves.at) {
    walks.push(walkWinter(mean, amp, warmth));
    if (walks.length % REST === 0) yield;
  }
  const sea = seaIce(w);
  for (let i = 0; i < N; i++) {
    if (i % REST === 0) yield;
    const x = walks[curves.of[i]];
    // in DATES' order
    dates[6 * i] = x.frost ?? NONE;
    dates[6 * i + 1] = bearsOn(x, 5 * Math.round(sea.lake[i] / 5)) ?? NONE;
    dates[6 * i + 2] = bearsOn(x, 5 * Math.round(sea.shut[i] / 5)) ?? NONE;
    dates[6 * i + 3] = bearsOn(x, 5 * Math.round(sea.bears[i] / 5)) ?? NONE;
    dates[6 * i + 4] = x.thaw ?? NONE;
    dates[6 * i + 5] = x.open ?? NONE;
    let last = -1;
    for (let k = 0; k < 6; k++) {
      const d = dates[6 * i + k];
      if (d !== NONE && d !== last) count[(last = d)]++;
    }
  }
  const byDay = Array.from(count, (n) => new Int32Array(n)),
    at = new Int32Array(YEAR_DAYS);
  for (let i = 0; i < N; i++) {
    if (i % REST === 0) yield;
    let last = -1;
    for (let k = 0; k < 6; k++) {
      const d = dates[6 * i + k];
      if (d !== NONE && d !== last) byDay[(last = d)][at[d]++] = i;
    }
  }
  td = { dates, byDay, first: new Map() };
  // a winter's dates are wanted through that winter only: the normal's (warmth 0) and the last few winters' are kept, the oldest let go
  for (const k of m.keys()) if (m.size >= 4 && k !== 0) m.delete(k);
  m.set(warmth, td);
  return td;
}
// Tile i's state on day k (after autumn day 1) of a winter whose dates are `td`: the last of DATES fallen by then, 'open' before the
// first.
function stateIn(td: TileDates, i: number, k: number): ClimateDate {
  const d = stateNo(td.dates, i, k);
  return d < 0 ? 'open' : DATES[d];
}
// The same as its place in DATES, -1 before the first: for a pass over the whole map (draw/season looksSteps).
function stateNo(dates: Uint8Array, i: number, k: number) {
  let s = -1;
  for (let d = 0; d < 6; d++) {
    const x = dates[6 * i + d];
    if (x !== NONE && x <= k) s = d;
  }
  return s;
}
// @state st.climate: {year, warmth, day, told} (ClimateState): the winter reckoned on autumn day 1 of `year` in warmth `warmth`; day, the
//   last day of it whose dates have fallen; told, the dates whose first fall has been told. Plain data; written only here.
// @drawn st.climate (the winter's warmth, drawn ahead on autumn day 1, and so each tile's dates): .climate
//   (VB-1686) A decider reads a tile's state now (tileState), or the normal winter's ground (normalGround).
// A date falls at DATE_HOUR of its day, when nobody is out (VB-808: no pawn is on the ice when it stops bearing).
const DATE_HOUR = 4;
// The days after autumn day 1 of `year` whose DATE_HOUR has come by hour t (-1 before the first).
const dayAt = (year: number, t: number) => Math.floor((t - DATE_HOUR) / DAY) - ((year - 1) * YEAR_DAYS + AUTUMN);
// The hour day k after autumn day 1 of `year` falls at.
const dayStart = (year: number, k: number) => ((year - 1) * YEAR_DAYS + AUTUMN + k) * DAY + DATE_HOUR;
// The winter that begins this autumn (`year`, in a winter of warmth `warmth`): what is left of the last winter falls first.
function reckon(st: State, year: number, warmth: number) {
  if (st.climate) fallDue(st, Infinity, true); // anything left of the last winter has fallen by now
  st.climate = { year, warmth, day: -1, told: 0 };
  if (st.w.ground) layGround(st); // a new winter: every tile open again until its first date
}
// The same as autumn begins (sim/clock), a rest while the winter's dates are worked out, before anything is changed.
function* reckonSteps(st: State, year: number, warmth: number): Rests {
  yield* datesSteps(st.w, warmth);
  yield;
  reckon(st, year, warmth);
}
// The date (its number in DATES) that tile i coming to date d tells of: only a lake tells of lake ice and only the sea of sound ice; a tile
// without that ice tells of the last date before it that it has (every tile has dates for all of them, for its ground).
const [FROST, LAKE_BEARS, SOUND_SHUT, SOUND_BEARS] = [0, 1, 2, 3];
function toldAs(w: World, i: number, d: number) {
  if (d < LAKE_BEARS || d > SOUND_BEARS) return d;
  if (w.ocean[i]) return d >= SOUND_SHUT ? d : FROST;
  return w.water[i] ? LAKE_BEARS : FROST;
}
// The days whose DATE_HOUR has come by hour t fall: each tile a date falls on comes to the ground of its state, and the first fall of
// each date this winter is told, with where it came first (none when `quiet`: a run's start, or the rest of a winter at the next).
function fallDue(st: State, t: number, quiet = false) {
  const cl = st.climate;
  if (!cl) return;
  const to = Math.min(YEAR_DAYS - 1, t === Infinity ? YEAR_DAYS - 1 : dayAt(cl.year, t));
  if (to <= cl.day) return;
  const td = tileDates(st.w, cl.warmth),
    w = st.w;
  let changed = 0;
  for (let k = cl.day + 1; k <= to; k++) {
    const first: number[][] = [[], [], [], [], [], []];
    for (const i of td.byDay[k]) {
      const s = stateIn(td, i, k);
      if (w.ground) changed += Walk.setTile(w, i, GROUND_OF[s]);
      const d = toldAs(w, i, DATES.indexOf(s));
      if (!(cl.told & (1 << d))) first[d].push(i);
    }
    cl.day = k;
    for (let d = 0; d < 6; d++) {
      if (!first[d].length) continue;
      cl.told |= 1 << d;
      if (quiet) continue;
      let rows = 0;
      for (const i of first[d]) rows += rowOf(w, i);
      const where = thirdOf(w, Math.round(rows / first[d].length));
      log(st, `${LINES[DATES[d]]}, first in ${where}.`, { kind: 'climate', date: DATES[d] });
    }
  }
  if (changed) groundChanged(st);
}
const LINES = Object.freeze({
  frost: 'Snow lies and the ground bears',
  lakeBears: 'The lakes ice over and bear',
  soundShut: 'The sound skins over and shuts to boats',
  soundBears: 'The sound ice bears',
  thaw: 'The thaw: the ice no longer bears, the snow goes, the ground is soft',
  open: 'The water is open and the ground firm',
});
// A run's start at hour st.t (sim/scenarios): the winter reckoned on the last autumn day 1 at or before now, in its winter's warmth;
// what has fallen by now is set quietly.
function seedClimate(st: State, c: Cal, warmth: number) {
  Walk.dropGround(st.w); // compiled again at the run's first step, on the tiles' states (VB-808)
  st.climate = null;
  reckon(st, c.season >= 2 ? c.year : c.year - 1, warmth);
  fallDue(st, st.t, true);
}
// Whether a date is due by hour t (sim/clock's entry at DATE_HOUR).
const dateDue = (st: State, t: number) =>
  !!st.climate && dayAt(st.climate.year, t) > st.climate.day && st.climate.day < YEAR_DAYS - 1;
// The first hour this winter date `date` falls on any tile of kind `where` ('lake': a lake tile; else any tile), or null: what the
// winter table of hours is built on (sim/villagehours).
function firstDate(st: State, date: ClimateDate, where: 'lake' | 'any' = 'any') {
  const cl = st.climate; // drawn-allow: the date compared with today only, by sim/villagehours
  if (!cl) return null;
  const td = tileDates(st.w, cl.warmth),
    d = DATES.indexOf(date),
    w = st.w;
  let first = td.first.get(date + where);
  if (first === undefined) {
    first = NONE;
    for (let i = 0; i < w.N; i++) {
      if (where === 'lake' && !(w.water[i] && !w.ocean[i])) continue;
      const x = td.dates[6 * i + d];
      if (x < first) first = x;
    }
    td.first.set(date + where, first);
  }
  return first === NONE ? null : dayStart(cl.year, first);
}
// ---- the ground by season (VB-808; design.md, Climate and travel beyond walking, The ground by season) ----
// The ground of each state of a tile, as sim/walking's flags (GROUND): what each date brings, from the frost to firm ground.
const G = Walk.GROUND;
const SNOW = G.snow | G.marsh,
  ICE = SNOW | G.lake;
const GROUND_OF = Object.freeze({
  open: 0,
  frost: SNOW,
  lakeBears: ICE,
  soundShut: ICE,
  soundBears: ICE | G.sea,
  thaw: G.soft,
});
// The world's ground compiled on the tiles' states (sim/walking compileGround): at a run's first step (sim/clock), at a load and as a
// winter is reckoned.
function layGround(st: State) {
  const w = st.w,
    flags = new Uint8Array(w.N);
  for (let i = 0; i < w.N; i++) flags[i] = GROUND_OF[tileState(st, i)];
  Walk.compileGround(w, flags);
}
const NORMAL_GROUND = normalCache<{ flags: Uint8Array | null }>(); // lint-allow: closure derived from the world alone; holds nothing of a run
// The ground of a normal winter (warmth 0) of the world's climate, a tile's flags: each tile at the deepest ground its normal winter
// reaches (sound ice, lake ice, snow, or none). What people know of the winter ways (principle "The future is someone's estimate"), for
// the winter table of hours (sim/villagehours); null where no tile has lake ice in a normal winter.
// Worked out once a world: the table asks for it at each of its steps.
function normalGround(w: World) {
  let m = NORMAL_GROUND.get(w);
  if (!m) NORMAL_GROUND.set(w, (m = { flags: layNormalGround(w) }));
  return m.flags;
}
function layNormalGround(w: World) {
  const td = tileDates(w, 0),
    flags = new Uint8Array(w.N),
    L = DATES.indexOf('lakeBears'),
    S = DATES.indexOf('soundBears'),
    F = DATES.indexOf('frost');
  let ice = false;
  for (let i = 0; i < w.N; i++) {
    const at = (d: number) => td.dates[6 * i + d] !== NONE;
    if (at(L)) ice = true;
    flags[i] = GROUND_OF[at(S) ? 'soundBears' : at(L) ? 'lakeBears' : at(F) ? 'frost' : 'open'];
  }
  return ice ? flags : null;
}
// Tile i's state now (what VB-808 and on read): the last of its dates this winter fallen by now.
function tileState(st: State, i: number): ClimateDate {
  const cl = st.climate;
  return cl && cl.day >= 0 ? stateIn(tileDates(st.w, cl.warmth), i, cl.day) : 'open';
}
// Whether tile i of the sea is shut to boats by its ice now: from its freeze-up until its open water; or, with `ahead`, would be within so
// many days in a normal winter.
function seaShut(st: State, i: number, ahead = 0) {
  const cl = st.climate; // drawn-allow: this winter's dates compared with today only
  if (!cl) return false;
  const day = (warmth: number, d: ClimateDate) => tileDates(st.w, warmth).dates[6 * i + DATES.indexOf(d)],
    fallen = (d: ClimateDate) => day(cl.warmth, d) !== NONE && day(cl.warmth, d) <= cl.day;
  if (fallen('soundShut') && !fallen('open')) return true;
  const shuts = ahead ? day(0, 'soundShut') : NONE;
  return shuts !== NONE && shuts > cl.day && shuts <= cl.day + ahead;
}
// Whether the run has a climate yet (a run seeded before its first winter is reckoned has none).
const hasClimate = (st: State) => !!st.climate;
// The ground of tile i's state now (sim/walking's flags, GROUND_OF).
const groundOf = (st: State, i: number) => GROUND_OF[tileState(st, i)];
// Tile i's state on day k after autumn day 1 of a normal winter (warmth 0): what the archipelago editor shows for its start date.
const normalState = (w: World, i: number, k: number) => stateIn(tileDates(w, 0), i, k);
// The ground of each tile at hour t in a normal winter (normalState), a tile's flags (sim/walking withGround): the ground a walk crosses
// in a world with no run (the editor's, at its start date; page/reach).
function normalGroundAt(w: World, t: number) {
  const k = ((Math.floor(t / DAY) % YEAR_DAYS) - AUTUMN + YEAR_DAYS) % YEAR_DAYS, // days since autumn day 1
    flags = new Uint8Array(w.N);
  for (let i = 0; i < w.N; i++) flags[i] = GROUND_OF[normalState(w, i, k)];
  return flags;
}
// Tile i's normal winter's dates (warmth 0), as days after autumn day 1, or null: what the season's look turns its colours by.
function normalDates(w: World, i: number) {
  const td = tileDates(w, 0),
    at = (x: ClimateDate) => {
      const v = td.dates[6 * i + DATES.indexOf(x)];
      return v === NONE ? null : v;
    };
  return { frost: at('frost'), thaw: at('thaw'), open: at('open'), shuts: at('soundShut') !== null };
}
// Whether tile i's ground is frozen now: from its frost to its thaw
const frozenAt = (st: State, i: number) => (groundOf(st, i) & G.snow) !== 0;
// The hour from which tile i's ground can be dug, `t` or later: at the thaw where it is frozen now, or is expected to be at t. Reckoned by a
// normal winter's dates (principle "The future is someone's estimate"), never this winter's.
function digsFrom(st: State, i: number, t: number) {
  const { frost, thaw } = normalDates(st.w, i),
    now = t <= st.t,
    k = (((Math.floor(t / DAY) - AUTUMN) % YEAR_DAYS) + YEAR_DAYS) % YEAR_DAYS;
  if (now ? !frozenAt(st, i) : frost === null || thaw === null || k < frost || k >= thaw) return t;
  const days = thaw !== null && thaw > k ? thaw - k : 1; // a thaw later than usual: any day now
  return (Math.floor(t / DAY) + days) * DAY;
}
// The tiles' dates this winter and in a normal one, six a tile in DATES' order, and the last day fallen: what tileState and normalDates
// read a tile at a time, for a pass over the whole map. Null with no climate yet.
function winterDates(st: State) {
  const cl = st.climate;
  return cl && { now: tileDates(st.w, cl.warmth).dates, normal: tileDates(st.w, 0).dates, day: cl.day };
}
VB.migration(10, layGround); // the ground compiled on the tiles' states, from the land as loaded (VB-808)
export {
  CLIMATE,
  SEA_ICE,
  seaIce,
  FIRE,
  fireOn,
  fireUse,
  fireSeason,
  fireToday,
  DATES,
  latOf,
  curve,
  temp,
  datesOf,
  datesOn,
  frostOf,
  tileDates,
  tileState,
  seaShut,
  fetchRay,
  fetchAround,
  groundOf,
  hasClimate,
  normalState,
  normalDates,
  frozenAt,
  digsFrom,
  stateNo,
  winterDates,
  firstDate,
  dateDue,
  growDays,
  shiftOf,
  reckon,
  fallDue,
  seedClimate,
  layGround,
  reckonSteps,
  normalGround,
  normalGroundAt,
};

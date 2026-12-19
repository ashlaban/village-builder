// @sys sim/climate [kernel]: the climate by latitude (VB-807; design.md, Climate and travel beyond walking): a world's latitude, the map read in
import type { State, World } from '../types.ts';
import type { Cal } from './rules.ts';
import * as VB from '../vb.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import { DAY, SEASON_DAYS, YEAR_DAYS } from './rules.ts';
import * as Due from './due.ts';
import * as Walk from './walking.ts';
import { groundChanged } from './routes.ts';
import { log } from './records.ts';
import { NORMAL, curve } from '../world/climate.ts';
// bands of rows, each band's curve of the year's temperature, and the winter's dates, reckoned once a year on autumn day 1 from the
// curve and the winter's warmth and taken from a due-queue as they fall; and how far a world's growing year lies from the middle world's.
// The weather (sim/weather) draws the seasons and the year's thaw and frost about the normal; this module holds the normal itself, by
// latitude, and the dates it gives the ground and the water: as a date falls, its band's rows come to the ground of its state
// (sim/walking's compiled ground, VB-808), and the ground of a normal winter is what the winter table of hours is searched over.

/** A winter's date (sim/climate DATES): the first day of its kind; 'open' is the state before the first of them falls. */
export type ClimateDate = 'frost' | 'lakeBears' | 'soundShut' | 'soundBears' | 'thaw' | 'open';
/** The climate of a run (sim/climate, @state st.climate): the winter reckoned on autumn day 1 of `year`, each band's latitude, state and
 *  dates (each a game hour, or null), and the dates still due by hour then band. */
export interface ClimateState {
  year: number;
  /** the winter's warmth it was reckoned in (-1 hard to 1 mild, sim/weather's draw): the hearth's fire reads it (fireToday) */
  warmth?: number;
  bands: { lat: number; state: ClimateDate; dates: Record<ClimateDate, number | null> }[];
  due: { at: number; band: number; date: ClimateDate }[];
}

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/climate', {
  climate: { keep: 'short' }, // a winter's date falls in a band of the map (VB-807)
});

// A table one domain reads lives in its domain (VB-419).
// @tunable CLIMATE: worlds, the four climates a world is made in, by the latitude of its middle row in degrees north (middle, the default:
//   every world made before VB-807 is the middle world); the normal's own numbers (degPerRow, janAt56, janPerDeg, julAt56, julPerDeg,
//   lapseKm) are world/climate NORMAL's, held here too; bands, the map read in that many bands of rows, each at its middle row and at sea
//   level. The year's curve of a band's daily mean temperature runs between NORMAL's January and July means; coldest, the winter day (1 to
//   12) the curve is coldest; swing, the degrees a hard (the winter's warmth -1) or a mild (1) winter moves the cold half of the year at its
//   coldest. The winter's dates, each the first day of its kind: snow, the mean below which snow lies and the ground bears (the frost);
//   lake, soundShut and sound, the degree-days of frost by which lake ice bears, the sound shuts to boats and sound ice bears; rot, the
//   degree-days of thaw by which no ice bears, snow goes and the ground is soft (the thaw); open, those by which water is open and the
//   ground firm. realDays, the days of freezing or thawing a game day stands for (365 / 48). grow, the mean at which growth starts and
//   ends: a world's thaw and first frost move by the days its curve crosses it later or earlier than the middle world's (VB-354's draw
//   stands on the middle world). NORMAL.lapseKm, for a field's thaw and frost on high ground: read by no rule of the run yet
//   (docs/tuning.md); the generator's tundra reads it.
const CLIMATE = Object.freeze({
  worlds: Object.freeze({ southern: 57, middle: 59, northern: 62, farNorth: 65 }),
  ...NORMAL,
  bands: 3,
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
});
const C = CLIMATE;

// The winter's dates, in the order they fall in a winter: each the first day of its kind (CLIMATE's thresholds).
const DATES: readonly ClimateDate[] = Object.freeze(['frost', 'lakeBears', 'soundShut', 'soundBears', 'thaw', 'open']);
const AUTUMN = 2 * SEASON_DAYS, // the day of the year (0-based) the dates are reckoned from
  COLDEST = 3 * SEASON_DAYS + C.coldest - 1, // the coldest day of the year, 0-based
  TURN = COLDEST - AUTUMN; // the coldest day, counted from autumn day 1
// A world's latitude, the middle world's for one made before it had one.
const latOf = (w: World) => (w && typeof w.lat === 'number' ? w.lat : C.worlds.middle);
// The band of a row (0 the northmost), and a band's latitude, read at its middle row: row 0 is the map's north.
const bandOfRow = (w: World, row: number) => Math.min(C.bands - 1, Math.floor((row * C.bands) / w.ROWS));
const bandLat = (w: World, b: number) => latOf(w) + (w.ROWS / 2 - ((b + 0.5) * w.ROWS) / C.bands) * C.degPerRow;
const BAND_NAMES = ['the north', 'the middle', 'the south'];
const bandName = (b: number) => (C.bands === 3 ? BAND_NAMES[b] : `band ${b + 1}`);
// The curve at a latitude (world/climate curve): its yearly mean and half its range (the January and July means), in degrees.
// The day's mean on day doy (0-based) at a latitude, in a winter of warmth `warmth` (-1 hard to 1 mild, sim/weather's draw): the
// winter's warmth moves the cold half of the year only, by up to C.swing at its coldest.
function temp(lat: number, warmth: number, doy: number) {
  const { mean, amp } = curve(lat),
    c = Math.cos((2 * Math.PI * (doy - COLDEST)) / YEAR_DAYS);
  return mean - amp * c + (c > 0 ? C.swing * warmth * c : 0);
}
// The winter's dates at a latitude in a winter of warmth `warmth`, each as the days after autumn day 1 it falls on (0 to 47), or null:
// the year walked once, a day at a time, from autumn day 1 (48 steps, once a year a band). No date where snow never lies; the dates fall
// in the order of DATES.
function datesOf(lat: number, warmth: number) {
  const d: Record<ClimateDate, number | null> = {
    frost: null,
    lakeBears: null,
    soundShut: null,
    soundBears: null,
    thaw: null,
    open: null,
  };
  let fdd = 0,
    tdd = 0;
  for (let k = 0; k < YEAR_DAYS; k++) {
    const t = temp(lat, warmth, (AUTUMN + k) % YEAR_DAYS);
    if (d.frost === null && t < C.snow) d.frost = k;
    if (t < 0) {
      fdd += -t * C.realDays;
      tdd = 0;
    } else if (fdd > 0 && k > TURN) tdd += t * C.realDays;
    if (d.frost === null) continue;
    if (d.lakeBears === null && fdd >= C.lake) d.lakeBears = k;
    if (d.soundShut === null && fdd >= C.soundShut) d.soundShut = k;
    if (d.soundBears === null && fdd >= C.sound) d.soundBears = k;
    if (d.thaw === null && k > TURN && tdd >= C.rot) d.thaw = k;
    if (d.thaw !== null && d.open === null && tdd >= C.open) d.open = k;
  }
  if (d.frost !== null && d.thaw === null) d.thaw = YEAR_DAYS - 1; // a winter that never ends is not this curve's; held in the year
  if (d.thaw !== null && d.open === null) d.open = Math.min(YEAR_DAYS - 1, d.thaw + 1);
  for (const k of ['lakeBears', 'soundShut', 'soundBears'] as const)
    if (d[k] !== null && d.thaw !== null && d[k] >= d.thaw) d[k] = null; // bears only before the thaw
  return d;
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
const SEASON_USE = new WeakMap<World, Map<number, readonly number[]>>(); // lint-allow: closure derived from the world alone; holds nothing of a run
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

// ---- the state and the due-queue ----
// @state st.climate: {year, bands: [{lat, state, dates}], due: [{at, band, date}]}: the winter reckoned on autumn day 1 of `year`; a
//   band's latitude, its state (the name of the last of DATES fallen, 'open' before the first) and its dates (each of DATES a game
//   hour, DATE_HOUR of its day, or null); due, the dates still to fall, by hour then band. Plain data; written only here. Missing in a
//   save made before VB-807, until the next autumn.
// @drawn st.climate (its bands' dates and due, the winter's dates reckoned ahead on autumn day 1): .climate
//   (VB-1686) A decider reads a band's state now (bandState), or the normal winter's ground (normalGround).
const atOf = (e: ClimateState['due'][number]) => e.at;
// A date falls at DATE_HOUR of its day, when nobody is out (VB-808: no pawn is on the ice when it stops bearing).
const DATE_HOUR = 4;
const dayStart = (year: number, k: number) => ((year - 1) * YEAR_DAYS + AUTUMN + k) * DAY + DATE_HOUR;
// The winter that begins this autumn (`year`, in a winter of warmth `warmth`), reckoned for every band: its dates go into the queue.
function reckon(st: State, year: number, warmth: number) {
  if (st.climate) fallDue(st, Infinity, true); // anything left of the last winter has fallen by now
  const w = st.w,
    bands: ClimateState['bands'] = [],
    due: ClimateState['due'] = [];
  for (let b = 0; b < C.bands; b++) {
    const lat = bandLat(w, b),
      d = datesOf(lat, warmth),
      dates: Record<ClimateDate, number | null> = {
        frost: null,
        lakeBears: null,
        soundShut: null,
        soundBears: null,
        thaw: null,
        open: null,
      };
    for (const k of DATES) {
      const day = d[k];
      if (day === null) continue;
      const at = dayStart(year, day);
      dates[k] = at;
      due.push({ at, band: b, date: k });
    }
    const was = st.climate && st.climate.bands[b];
    bands.push({ lat: Math.round(lat * 1000) / 1000, state: was ? was.state : 'open', dates });
  }
  due.sort((a, b) => a.at - b.at || a.band - b.band || DATES.indexOf(a.date) - DATES.indexOf(b.date));
  st.climate = { year, warmth, bands, due };
}
// The dates due by hour t fall: each sets its band's state, and a line says so (none when `quiet`: a run's start).
function fallDue(st: State, t: number, quiet = false) {
  const cl = st.climate;
  if (!cl || !cl.due.length || cl.due[0].at > t) return;
  for (const e of Due.take(cl.due, t, atOf)) {
    cl.bands[e.band].state = e.date;
    groundOfBand(st, e.band);
    if (!quiet) log(st, `${LINES[e.date]} in ${bandName(e.band)}.`, { kind: 'climate', band: e.band, date: e.date });
  }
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
  Walk.dropGround(st.w); // compiled again at the run's first step, on the bands' states (VB-808)
  st.climate = null;
  reckon(st, c.season >= 2 ? c.year : c.year - 1, warmth);
  fallDue(st, st.t, true);
}
// ---- the ground by season (VB-808; design.md, Climate and travel beyond walking, The ground by season) ----
// The ground of each state of a band, as sim/walking's flags (GROUND): what each date brings, from the frost to firm ground.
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
// The rows of band b, first and last.
const bandRows = (w: World, b: number) => [
  Math.ceil((b * w.ROWS) / C.bands),
  Math.ceil(((b + 1) * w.ROWS) / C.bands) - 1,
];
// The world's ground compiled on the bands' states (sim/walking compileGround): at a run's first step (sim/clock) and at a load.
function layGround(st: State) {
  const w = st.w,
    rows = new Uint8Array(w.ROWS);
  for (let r = 0; r < w.ROWS; r++) rows[r] = GROUND_OF[bandState(st, bandOfRow(w, r))];
  Walk.compileGround(w, rows);
}
// The ground of a normal winter (warmth 0) of the world's climate, a row's flags: each band at the deepest ground its normal winter
// reaches (sound ice, lake ice, snow, or none). What people know of the winter ways (principle "The future is someone's estimate"), for the winter table
// of hours
// (sim/villagehours); null where no band has lake ice in a normal winter.
function normalGround(w: World) {
  const deep: number[] = [];
  let ice = false;
  for (let b = 0; b < C.bands; b++) {
    const d = datesOf(bandLat(w, b), 0),
      s =
        d.soundBears !== null ? 'soundBears' : d.lakeBears !== null ? 'lakeBears' : d.frost !== null ? 'frost' : 'open';
    if (d.lakeBears !== null) ice = true;
    deep.push(GROUND_OF[s]);
  }
  if (!ice) return null;
  const rows = new Uint8Array(w.ROWS);
  for (let r = 0; r < w.ROWS; r++) rows[r] = deep[bandOfRow(w, r)];
  return rows;
}
// Band b's rows come to the ground of its state; where any tile's cost changed, the routes cached are emptied now (sim/routes).
function groundOfBand(st: State, b: number) {
  if (!st.w.ground) return;
  const [lo, hi] = bandRows(st.w, b);
  if (!st.climate) throw new Error(`groundOfBand: a band's date fell in a run with no climate (band ${b})`);
  if (Walk.setRows(st.w, lo, hi, GROUND_OF[st.climate.bands[b].state])) groundChanged(st);
}
// A band's state now (what VB-808 and on will read), by band or by a tile's row.
const bandState = (st: State, b: number): ClimateDate => (st.climate ? st.climate.bands[b].state : 'open');
VB.migration(10, layGround); // the ground compiled on the bands' states, from the land as loaded (VB-808)
export {
  CLIMATE,
  FIRE,
  fireOn,
  fireUse,
  fireSeason,
  fireToday,
  DATES,
  latOf,
  bandOfRow,
  bandLat,
  bandName,
  curve,
  temp,
  datesOf,
  growDays,
  shiftOf,
  reckon,
  fallDue,
  seedClimate,
  bandState,
  layGround,
  normalGround,
};

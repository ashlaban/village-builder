// @sys sim/weather [kernel]: the seasons' weather a crop asks for (VB-354; design.md, Crops and the weather): for the archipelago, each season's
import type { State, World, Field } from '../types.ts';
import type { Cal } from './rules.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import { SEASON_DAYS, YEAR_DAYS, DAY, cal } from './rules.ts';
import { CROPS } from './crops.ts';
import type { Sown } from './crops.ts';
import { next as rnd, fromState } from './rng.ts';
import { log } from './records.ts';
import { normalCache } from '../world/climate.ts';
import { shiftOf, CLIMATE, curve, latOf } from './climate.ts';
// warmth and wetness drawn at its start, and each year's thaw and first autumn frost; read by the crops and the meadows at reaping and
// mowing, by the sowing window (the thaw) and by the frost's day. The world layer's climate (target-v2 4.2) until the weather branch
// answers the same question a region.

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/weather', {
  weather: { keep: 'short' }, // a season's weather, named as it begins (VB-354)
});

// @tunable SEASONS: the seasons' names, in the year's order
const SEASONS = ['spring', 'summer', 'autumn', 'winter'];
// The draw (Agreed, 11 Nov, starting values): a season's warmth and wetness each from -1 to 1 about the normal, most seasons near it (the
// sum of two draws: a triangle); the thaw on spring day 1 to 4 (sday 0 to 3, `thaw` the weights of each), the first frost on autumn day 8
// to 12 (sday 7 to 11, `frost` the weights from `frostFrom`), most often on sday 11, where it was fixed before (the design's "most often
// 11, where it is fixed today" read as the code's sday, as sim/rules' haul does; VB-354's close call). A crop's reading R (the sum of its row's terms, CROPS
// weather) gives the harvest factor base x (1 + scale x R), within `range`: base and scale are set so barley's factor has the mean and
// spread of the yearly factor it replaces (0.75 to 1.2 evenly: mean 0.975, deviation 0.13; tests/weather.js prints both). ripen: the
// (ripen, the days a cold or warm summer moved a crop's ripening, gave way to the degree-days of GROW.)
const WEATHER = Object.freeze({
  base: 1.076,
  scale: 1.87,
  range: Object.freeze([0.5, 1.3]),
  thaw: Object.freeze([1, 1, 1, 1]),
  frostFrom: 7,
  frost: Object.freeze([1, 1, 1, 2, 10]),
  // A hard year (Kim, 13 Dec 2026: bad-year shocks, so debt comes earlier): drawn as the year begins, `p` of years, `again` of those
  // after a hard one (they came in runs: 1596-1603 in Sweden). Its summer comes in cold and wet and its autumn wet (warmth and wetness
  // drawn evenly within `summer` and `autumn`), so crops ripen late and read badly at reaping, and its first frost falls on an autumn
  // sday drawn from `frost` (weights from `frostFrom`, early): a crop still standing then is lost (sim/fields fieldsFrost). Starting
  // values.
  hard: {
    p: 0.1, // Kim, 13 Dec 2026 (0 draws nothing: no hard years)
    again: 0.3,
    summer: Object.freeze({ warmth: Object.freeze([-1, -0.4]), wetness: Object.freeze([0.3, 1]) }),
    autumn: Object.freeze({ warmth: Object.freeze([-1, 0]), wetness: Object.freeze([0.3, 1]) }),
    frostFrom: 2,
    frost: Object.freeze([1, 1, 1, 1]),
  }, // p and again may be set by a test or a run (WEATHER.hard.p = 0: no hard years)
});
type Stream = ReturnType<typeof fromState>;
const pick = (r: Stream, weights: readonly number[]) => {
  let x = rnd(r) * weights.reduce((s, w) => s + w, 0);
  for (let i = 0; i < weights.length; i++) if ((x -= weights[i]) < 0) return i;
  return weights.length - 1;
};
const round2 = (x: number) => Math.round(x * 100) / 100;
const tri = (r: Stream) => round2(rnd(r) + rnd(r) - 1);
// within [lo, hi], peaked at its middle like tri, and of tri's two draws (a hard season leaves the stream where a normal one would)
const within = (r: Stream, [lo, hi]: readonly number[]) => round2(lo + ((hi - lo) * (rnd(r) + rnd(r))) / 2);
// A season's [warmth, wetness]: about the normal, or a hard year's summer and autumn (WEATHER.hard)
function drawSeason(r: Stream, hard: boolean | undefined, season: number): [number, number] {
  const H = hard ? (season === 1 ? WEATHER.hard.summer : season === 2 ? WEATHER.hard.autumn : null) : null;
  return H ? [within(r, H.warmth), within(r, H.wetness)] : [tri(r), tri(r)];
}
// @state st.weather: [{year, seasons: [[warmth, wetness] for each season drawn so far], thaw, frost, hard (WEATHER.hard)}]: this
//   year's weather, and last year's (rye stands across two), oldest first, nothing older; warmth and wetness from -1 to 1, thaw a spring sday, frost an autumn
//   sday. Plain data; written only here.
// @drawn st.weather frost (the year's first frost, drawn in spring for a day of autumn): frostDay, frostDayAt, .weather
// @drawn st.weather thaw (drawn as spring begins, for a day of it): thawDay
// (the winter's season is drawn ahead on autumn day 1, VB-807)
// @drawn st.weather seasons: winterAhead, season, reading, factor, cropFactor, grown, ripeBy, spoilOn
//   (VB-1686) Read only by this module and the natural processes that realise them (tests/dependencies.js, DRAWN); a decider reads
//   frostExpected, or frostSeen once the frost has fallen.
function newYear(st: State, year: number) {
  const r = st.rng.weather,
    H = WEATHER.hard,
    last = st.weather[st.weather.length - 1],
    hard = H.p > 0 && rnd(st.rng.hardYears) < (last && last.hard ? H.again : H.p);
  st.weather.push({
    year,
    seasons: [],
    thaw: pick(r, WEATHER.thaw),
    frost: hard ? H.frostFrom + pick(r, H.frost) : WEATHER.frostFrom + pick(r, WEATHER.frost),
    hard,
  });
  while (st.weather.length > 2) st.weather.shift();
}
// A season begins (sim/clock, the first step of its first day): its warmth and wetness are drawn, on spring's after the year's days, and
// a line names them (not at a run's start: `quiet`). Drawn once: a run seeded or loaded within the season keeps what it has.
function seasonBegins(st: State, c: Pick<Cal, 'year' | 'season'>, quiet = false) {
  const now = st.weather[st.weather.length - 1];
  if (c.season === 0 && (!now || now.year < c.year)) newYear(st, c.year);
  const y = st.weather[st.weather.length - 1];
  if (y.seasons.length === c.season + 1 && !quiet)
    return void log(st, `${words(c.season, y.seasons[c.season])}.`, said(c)); // drawn ahead
  if (y.seasons.length !== c.season) return;
  const r = st.rng.weather,
    s = drawSeason(r, y.hard, c.season);
  y.seasons.push(s);
  if (!quiet) log(st, `${words(c.season, s)}.`, said(c));
}
const said = (c: Pick<Cal, 'season'>) => ({ kind: 'weather', n: c.season });
// This year's winter's warmth (-1 hard to 1 mild), asked on autumn day 1 by the climate's reckoning of the winter's dates (sim/climate,
// VB-807): the winter's season is drawn ahead, after autumn's, from the same stream in the same order, so the draws are those the
// winter's first day would have made (nothing else draws from it), and its line is still told as the winter begins.
function winterAhead(st: State) {
  const y = st.weather[st.weather.length - 1];
  if (y.seasons.length === 3) {
    const r = st.rng.weather;
    y.seasons.push(drawSeason(r, y.hard, 3));
  }
  return y.seasons[3][0];
}
// The weather at the start of a run (sim/scenarios): last year whole, as the rye sown in its autumn stood it, and this year's spring.
function seedWeather(st: State, c: Cal) {
  st.weather = [];
  newYear(st, c.year - 1);
  const r = st.rng.weather;
  for (let s = 0; s < 4; s++) st.weather[0].seasons.push(drawSeason(r, st.weather[0].hard, s));
  for (let s = 0; s <= c.season; s++) seasonBegins(st, { year: c.year, season: s }, true);
}
const WARM = ['cold', '', 'warm'],
  WET = ['dry', '', 'wet'],
  band = (x: number) => (x < -1 / 3 ? 0 : x > 1 / 3 ? 2 : 1);
function words(season: number, [w, r]: number[]) {
  const name = SEASONS[season][0].toUpperCase() + SEASONS[season].slice(1),
    said = [WARM[band(w)], WET[band(r)]].filter(Boolean);
  return said.length ? `${name} comes in ${said.join(' and ')}` : `${name} comes in as most do`;
}
// The season `s` of the year `ago` years back (0: this year), [warmth, wetness], or the normal [0, 0] for one not drawn yet or forgotten.
function season(st: State, s: number, ago = 0): [number, number] {
  const y = st.weather[st.weather.length - 1 - ago];
  return (y && y.seasons[s]) || [0, 0];
}
// A reading of `terms` (a crop's row's weather, or the meadows'), at the time of the harvest of this year: the sum of its terms.
function reading(st: State, terms: Sown['weather']) {
  let sum = 0;
  for (const [s, kind, k] of terms) {
    const [w, r] = s < 0 ? season(st, 4 + s, 1) : season(st, s);
    if (kind === 'w') sum += k * w;
    else if (kind === 'r') sum += k * r;
    else if (kind === 'dry') sum -= k * Math.max(0, -r);
    else if (kind === 'wet') sum -= k * Math.max(0, r);
    else if (kind === 'bare') sum -= k * Math.max(0, -w) * Math.max(0, -r);
    else throw new Error(`weather: no term ${kind}`);
  }
  return sum;
}
// The harvest factor of a reading: what multiplies the yield at reaping or mowing in place of the yearly factor it replaces.
const factorOf = (sum: number) =>
  Math.min(WEATHER.range[1], Math.max(WEATHER.range[0], WEATHER.base * (1 + WEATHER.scale * sum)));
const factor = (st: State, terms: Sown['weather']) => factorOf(reading(st, terms));
const cropFactor = (st: State, crop: string) => factor(st, CROPS[crop].weather || []);
// ---- ripening by warmth (Kim, 19 Dec 2026: the windows follow warmth; first batch: ripening, calibrated to today's dates) ----
// @tunable GROW: a sown crop ripens once the degree-days of its field's tile since its sowing reach the crop's need: each game day adds
//   max(0, its mean - base) times CLIMATE.realDays (365 / 48 real days a game day: a game year is a full real year, Kim 19 Dec), its
//   mean the tile's normal curve through its January and July means (w.tJan, w.tJul) moved by `warmth` degrees per unit of its season's
//   drawn warmth (-1 cold to 1 warm). A crop's need is what its CROPS `ripe` game days give on the usual field: the middle world, at sea
//   level, `hold` of the open sea's hold (the median of farm field tiles, populous small, seeds 3, 7, 11, 42: July 0.5 to 0.8 degrees
//   below inland, gdd ~1,390 against 1,470), sown on `usual`'s day of its season (spring day 7, autumn day 4: the median sowing,
//   populous small seed 7, 4 years). So the usual field ripens on today's days, a colder one later and a warmer one sooner. Starting values.
const GROW = Object.freeze({
  base: 5, // degrees C, world/climate NORMAL.growBase: the mean above which a crop grows
  hold: 0.7,
  usual: Object.freeze({ 0: 6, 2: 3 } as Record<number, number>), // sday, by the season of a crop's sowing window
  warmth: 1.5, // degrees C a season of warmth 1 lies above its normal, -1 below (in place of WEATHER.ripen: +2 days to -1 at summer)
  margin: 3, // game days a spring crop's window keeps between its expected ripening and the expected frost (reaping, the stooks drying)
});
const COLDEST_DOY = 3 * SEASON_DAYS + CLIMATE.coldest - 1; // as sim/climate's COLDEST
// A day's mean (degrees C) on day of the year doy, on the curve through January mean jan and July mean jul (coldest on COLDEST_DOY).
const meanOn = (jan: number, jul: number, doy: number) =>
  (jan + jul) / 2 - ((jul - jan) / 2) * Math.cos((2 * Math.PI * (doy - COLDEST_DOY)) / YEAR_DAYS);
// The degree-days a game day of mean t adds (real days: CLIMATE.realDays a game day).
const degreesOf = (t: number) => Math.max(0, t - GROW.base) * CLIMATE.realDays;
// A tile's January and July means (w.tJan, w.tJul); for a world made before the per-tile normal, its latitude's inland at sea level.
// @reads w.tJan, w.tJul: the tile's normal, read per tile in every reckoning of its curve (world/landmarks springWarmth raises it by a spring)
function tileCurve(w: World, tile: number): [number, number] {
  if (w && w.tJan && w.tJul) return [w.tJan[tile], w.tJul[tile]];
  const c = curve(latOf(w));
  return [c.mean - c.amp, c.mean + c.amp];
}
// Each tile's normal degree-days by day of the year (YEAR_DAYS values), made once a world and tile: not state.
const normals = normalCache<Map<number, Float64Array>>();
function normalDegrees(w: World, tile: number) {
  let m = normals.get(w);
  if (!m) normals.set(w, (m = new Map()));
  let a = m.get(tile);
  if (!a) {
    const [jan, jul] = tileCurve(w, tile);
    a = new Float64Array(YEAR_DAYS);
    for (let d = 0; d < YEAR_DAYS; d++) a[d] = degreesOf(meanOn(jan, jul, d));
    m.set(tile, a);
  }
  return a;
}
// Crop k's need: the degree-days of its CROPS ripe days on the usual field from its usual sowing day (GROW). Made once a crop.
const needs = new Map<string, number>();
function needOf(k: string) {
  let n = needs.get(k);
  if (n === undefined) {
    const C = CROPS[k] as Sown,
      c = curve(CLIMATE.worlds.middle),
      jan = c.mean - c.amp + CLIMATE.seaJan * GROW.hold,
      jul = c.mean + c.amp + CLIMATE.seaJul * GROW.hold,
      from = C.sow[0] * SEASON_DAYS + (GROW.usual[C.sow[0]] ?? 0);
    n = 0;
    for (let d = 0; d < C.ripe; d++) n += degreesOf(meanOn(jan, jul, (from + d) % YEAR_DAYS));
    needs.set(k, n);
  }
  return n;
}
// The drawn warmth of game day `day`'s season (-1 to 1), 0 for one not drawn or forgotten (st.weather keeps this year and last).
function warmthOn(st: State, day: number) {
  const c = cal(day * DAY),
    y = st.weather.find((x) => x.year === c.year);
  return (y && y.seasons[c.season] && y.seasons[c.season][0]) || 0;
}
// The degree-days field fd has had from its sowing to the start of game day `day` (its days sown to day - 1), each day's season's
// drawn warmth counted: what ripens it (sim/fields). A natural process's reading of the draw (DRAWN).
function grown(st: State, fd: Field, day: number) {
  if (fd.sown === null || fd.sown === undefined) return 0;
  const [jan, jul] = tileCurve(st.w, fd.tile);
  let s = 0;
  for (let d = fd.sown; d < day; d++) s += degreesOf(meanOn(jan, jul, d % YEAR_DAYS) + GROW.warmth * warmthOn(st, d));
  return s;
}
// Whether field fd's crop is ripe on game day `day` by its degree-days (sim/fields).
const ripeBy = (st: State, fd: Field, day: number) => grown(st, fd, day) >= needOf(fd.crop);
// The game days crop k sown on tile `tile` on game day `sown` is expected to take to ripen, on the tile's normal curve (no draw: what a
// head or the page expects, Principles: the future is someone's estimate); null where it would not ripen within a year.
function ripeAfter(w: World, tile: number, k: string, sown: number) {
  const a = normalDegrees(w, tile),
    need = needOf(k);
  let s = 0;
  for (let n = 0; n < YEAR_DAYS; n++) {
    s += a[(((sown + n) % YEAR_DAYS) + YEAR_DAYS) % YEAR_DAYS];
    if (s >= need) return n + 1;
  }
  return null;
}
// The game day field fd's crop is expected ripe (ripeAfter from its sowing), or Infinity where it would not ripen: unsown, its sowing.
function ripeExpected(w: World, fd: Field) {
  const sown = fd.sown ?? 0,
    n = ripeAfter(w, fd.tile, fd.crop, sown);
  return n === null ? Infinity : sown + n;
}
// This year's thaw (a spring sday: no ground is tilled or sown before it) and first frost (an autumn sday): the year's draw, which is the
// middle world's, moved by the days a colder or a warmer world's curve lies from it (sim/climate shiftOf, VB-807; none on the middle
// world), within the season.
const year = (st: State) => st.weather[st.weather.length - 1];
const inSeason = (d: number) => Math.max(0, Math.min(SEASON_DAYS - 1, d));
const thawDay = (st: State) => inSeason(year(st).thaw + shiftOf(st.w).thaw);
const frostDay = (st: State) => inSeason(year(st).frost + shiftOf(st.w).frost);
// The first frost a head expects: the draw's most usual day on its world's climate, never this year's drawn day, which nobody knows
// before it falls (Principles: the future is someone's estimate; VB-1551, VB-1175). An autumn sday. Whatever plans ahead for the frost
// (the asker's window, reaping's urgency, the harvest's outlook, the review before the frost) reads this; what the frost does reads frostDay.
const frostExpected = (st: State) =>
  inSeason(WEATHER.frostFrom + WEATHER.frost.indexOf(Math.max(...WEATHER.frost)) + shiftOf(st.w).frost);
// The year's frost seen: its autumn sday once it has fallen (from its first step, when sim/clock's frost runs), else null; what a
// decider may know of the draw (VB-1686: frostDay is the natural processes').
function frostSeen(st: State) {
  const c = cal(st.t),
    d = frostDay(st);
  return c.season > 2 || (c.season === 2 && c.sday >= d) ? d : null;
}
// ---- the sowing window by the tile's warmth (Kim, 19 Dec 2026; second batch, today's dates kept on the usual field) ----
// The days of the year (0-based, fractional) a curve of January mean jan and July mean jul rises through GROW.base in spring (on) and
// falls through it in autumn (off), as sim/climate growDays does for a latitude.
function crossOf(jan: number, jul: number) {
  const mean = (jan + jul) / 2,
    amp = (jul - jan) / 2,
    x = Math.max(-1, Math.min(1, (mean - GROW.base) / amp)),
    half = (Math.acos(x) * YEAR_DAYS) / (2 * Math.PI);
  return { on: COLDEST_DOY + half - YEAR_DAYS, off: COLDEST_DOY - half };
}
// The usual field's curve (GROW): the middle world at sea level, GROW.hold of the open sea's hold.
function usualCurve(): [number, number] {
  const c = curve(CLIMATE.worlds.middle);
  return [c.mean - c.amp + CLIMATE.seaJan * GROW.hold, c.mean + c.amp + CLIMATE.seaJul * GROW.hold];
}
// How many game days tile `tile`'s spring comes after the usual field's, and its autumn's end before it (whole days; negative: a
// warmer tile's sooner and later), by the days its curve crosses GROW.base: what moves its sowing windows from CROPS sow. Not state.
const shifts = normalCache<Map<number, { spring: number; autumn: number }>>();
function sowShift(w: World, tile: number) {
  let m = shifts.get(w);
  if (!m) shifts.set(w, (m = new Map()));
  let s = m.get(tile);
  if (!s) {
    const t = crossOf(...tileCurve(w, tile)),
      u = crossOf(...usualCurve());
    s = Object.freeze({ spring: Math.round(t.on - u.on), autumn: Math.round(u.off - t.off) });
    m.set(tile, s);
  }
  return s;
}
// ---- the frost per tile (Kim, 19 Dec 2026; third batch, today's days kept on the usual field) ----
// The year's first frost on tile `tile` (an autumn sday): the year's draw, which is the usual field's, sooner on a tile whose autumn
// ends sooner (sowShift: a colder tile) and later on a warmer one, within the season. What takes the crops still out on that tile
// (sim/fields fieldsFrost). A natural process's reading of the draw (DRAWN).
const frostDayAt = (st: State, tile: number) => inSeason(year(st).frost - sowShift(st.w, tile).autumn);
// The first frost a head expects on tile `tile` (an autumn sday): the draw's most usual day, moved as frostDayAt (no draw: Principles,
// the future is someone's estimate). What a field's reaping deadline, its urgency and its window's close read.
const frostExpectedAt = (w: World, tile: number) =>
  inSeason(WEATHER.frostFrom + WEATHER.frost.indexOf(Math.max(...WEATHER.frost)) - sowShift(w, tile).autumn);
// The frost seen on tile `tile`: its autumn sday once it has fallen there, else null (as frostSeen, a decider's reading).
function frostSeenAt(st: State, tile: number) {
  const c = cal(st.t),
    d = frostDayAt(st, tile);
  return c.season > 2 || (c.season === 2 && c.sday >= d) ? d : null;
}
// The first frost a head expects on tile `tile` of world w, as a day of the year.
const frostDoyOf = (w: World, tile: number) => 2 * SEASON_DAYS + frostExpectedAt(w, tile);
// Crop k's sowing window as days of the year [first, last] (null for a crop that is not sown): its CROPS sow, and on tile `tile` of
// world w moved by the tile's warmth (sowShift: a spring window by its spring, an autumn one earlier by its autumn's end; within its
// season), a spring crop's last day then the last on which it still ripens (ripeAfter, the tile's normal) GROW.margin days before the frost the head
// expects. Last below first: it does not ripen there. No tile, or a fallow's tilling: CROPS sow as it stands, the usual field's.
function sowSpanAt(k: string, w?: World | null, tile?: number | null) {
  const C = CROPS[k],
    W = C && C.sow;
  if (!W) return null;
  const span = [W[0] * SEASON_DAYS + W[1], W[0] * SEASON_DAYS + W[2]];
  if (!w || tile === null || tile === undefined || C.fallow) return span;
  const s = sowShift(w, tile),
    d = W[0] === 0 ? s.spring : W[0] === 2 ? -s.autumn : 0,
    s0 = W[0] * SEASON_DAYS,
    inIt = (x: number) => Math.max(s0, Math.min(s0 + SEASON_DAYS - 1, x)); // within its season, as the thaw's draw keeps
  // a colder tile's window moves later (a spring) or sooner (rye) whole; a warmer one opens sooner and keeps CROPS' last day, so that
  // warmth never shortens it
  span[0] = inIt(span[0] + d);
  span[1] = inIt(span[1] + (W[0] === 0 ? Math.max(0, d) : d));
  if (!C.winter) {
    const frost = frostDoyOf(w, tile) - GROW.margin;
    while (span[1] >= span[0] && span[1] + (ripeAfter(w, tile, k, span[1]) ?? YEAR_DAYS) > frost) span[1]--;
  }
  return span;
}
// Whether crop k ripens on tile `tile` of world w: its window there is not shut by the frost (sowSpanAt). A fallow course, or a crop
// not sown, does. What a head's choice and the player's refuse (sim/rotations; Kim, 19 Dec 2026), and the Yield overlay marks.
function ripensOn(w: World, tile: number, k: string) {
  const C = CROPS[k];
  if (!C || C.fallow || !C.sow) return true;
  const span = sowSpanAt(k, w, tile);
  return !span || span[1] >= span[0];
}
// Why crop k would not ripen on tile `tile`, in numbers: {need (its degree-days, needOf), got (the tile's normal degree-days from its
// window's first day, or from day of the year `from`, to GROW.margin days before the frost the head expects), first and frost (days of
// the year)}; for the page.
function ripenReckoning(w: World, tile: number, k: string, from?: number) {
  const span = sowSpanAt(k, w, tile),
    a = normalDegrees(w, tile),
    first = from !== undefined ? from : span ? span[0] : 0,
    frost = frostDoyOf(w, tile);
  let got = 0;
  for (let d = first; d < frost - GROW.margin; d++) got += a[d % YEAR_DAYS];
  return { need: needOf(k), got, first, frost };
}
// Whether crop k sown on tile `tile` on game day `day` would ripen too late: not GROW.margin days before the frost the head expects
// that year (ripeAfter, the tile's normal; a winter crop stands the frost, so never). What the player is warned of when it sows out of
// its window (Kim, 19 Dec 2026: the player sows any day the ground is open, warned, not refused); the heads keep to the windows.
function sownLate(w: World, tile: number, k: string, day: number) {
  const C = CROPS[k];
  if (!C || C.fallow || C.winter || !C.sow) return false;
  const doy = ((day % YEAR_DAYS) + YEAR_DAYS) % YEAR_DAYS,
    n = ripeAfter(w, tile, k, day);
  return n === null || doy + n > frostDoyOf(w, tile) - GROW.margin;
}
// Whether the ground of tile `tile` is open for sowing on c: from this year's thaw (the draw, moved by the tile's spring) to the first
// frost seen there, never in winter. The player's sowing out of a window asks it in place of the window (sim/fieldwork).
function groundOpen(st: State, tile: number, c: Cal) {
  if (c.season === 3) return false;
  if (c.season === 0 && c.sday < year(st).thaw + sowShift(st.w, tile).spring) return false;
  return !(c.season === 2 && c.sday >= frostDayAt(st, tile));
}
// Is crop k's window open on c (on tile `tile`'s window, sowSpanAt, when one is named), the thaw passed for a crop sown in spring: the
// year's drawn thaw (an sday), moved by the tile's spring on a tile, by the world's (thawDay) with none.
function sowOpen(st: State, k: string, c: Cal, tile?: number | null) {
  const W = CROPS[k].sow,
    span = sowSpanAt(k, st.w, tile);
  if (!span) return false;
  const onTile = tile !== null && tile !== undefined && !CROPS[k].fallow,
    thaw = onTile
      ? W[0] * SEASON_DAYS + Math.max(W[1], year(st).thaw) + sowShift(st.w, tile).spring
      : W[0] * SEASON_DAYS + thawDay(st),
    first = W[0] === 0 ? Math.max(span[0], thaw) : span[0];
  const doy = c.season * SEASON_DAYS + c.sday; // from the season and its day, which every caller gives (a bare {season, sday} too)
  return doy >= first && doy <= span[1];
}
// ---- spoiling by the weather (Kim, 20 Dec 2026: only food and fodder spoil, by wet and warmth all year, not from the frost) ----
// @tunable SPOIL: the share of food or fodder lying out (sheaves in stooks, mown hay, loads of grain, hay, fish, game or wild food left
//   lying, an estate's food) lost in a game day: `share` on a day of mean `warm` degrees C in a season of normal wetness, in proportion
//   to the day's mean above 0 C (none in frost: cold keeps), times `wet` to the season's drawn wetness (-1 dry to 1 wet: half to twice),
//   at most `most`. The day's mean is the tile's normal curve moved by its season's warmth (GROW.warmth). Starting values (Proposed):
//   on the usual field a summer game day loses ~5%, an autumn one ~1-3%, a winter one nothing.
const SPOIL = Object.freeze({ share: 0.05, warm: 15, wet: 2, most: 0.5 });
const spoilShare = (t: number, wetness: number) =>
  Math.min(SPOIL.most, (SPOIL.share * Math.max(0, t) * SPOIL.wet ** wetness) / SPOIL.warm);
// The share of food or fodder lying on tile `tile` lost on game day `day`, by that day's drawn season (warmth and wetness): what the
// day's spoiling takes (sim/lying decay, sim/fields stooksDecay, sim/meadows hayDecay). A natural process's reading of the draw (DRAWN).
function spoilOn(st: State, tile: number, day: number) {
  const [jan, jul] = tileCurve(st.w, tile),
    c = cal(day * DAY),
    y = st.weather.find((x) => x.year === c.year),
    [warmth, wetness] = (y && y.seasons[c.season]) || [0, 0];
  return spoilShare(meanOn(jan, jul, day % YEAR_DAYS) + GROW.warmth * warmth, wetness);
}
// What is left of food or fodder lying on tile `tile` over the `days` game days from game day `from`, by the normal weather (warmth and
// wetness 0): a head's estimate (sim/outlook, sim/camp); no draw read.
function keepExpected(w: World, tile: number, from: number, days: number) {
  const [jan, jul] = tileCurve(w, tile);
  let k = 1;
  for (let d = 0; d < days; d++) k *= 1 - spoilShare(meanOn(jan, jul, (from + d) % YEAR_DAYS), 0);
  return k;
}
const X_PAGE = ['SEASONS'] as const;
export {
  X_PAGE as PAGE,
  SEASONS,
  WEATHER,
  seasonBegins,
  seedWeather,
  winterAhead,
  season,
  reading,
  factorOf,
  factor,
  cropFactor,
  GROW,
  needOf,
  grown,
  ripeBy,
  ripeAfter,
  ripeExpected,
  thawDay,
  frostDay,
  frostExpected,
  frostSeen,
  sowOpen,
  sowSpanAt,
  frostDayAt,
  frostExpectedAt,
  frostSeenAt,
  sownLate,
  groundOpen,
  ripensOn,
  ripenReckoning,
  sowShift,
  SPOIL,
  spoilOn,
  keepExpected,
};

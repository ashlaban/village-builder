// @sys sim/weather [kernel]: the seasons' weather a crop asks for (VB-354; design.md, Crops and the weather): for the archipelago, each season's
import type { State, World } from '../types.ts';
import type { Cal } from './rules.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import { SEASON_DAYS, cal } from './rules.ts';
import { CROPS } from './crops.ts';
import type { Sown } from './crops.ts';
import { next as rnd, fromState } from './rng.ts';
import { log } from './records.ts';
import { shiftOf } from './climate.ts';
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
// days a cold summer (warmth -1) puts on a ripening crop's ripening, and those a warm one (1) takes off.
const WEATHER = Object.freeze({
  base: 1.076,
  scale: 1.87,
  range: Object.freeze([0.5, 1.3]),
  thaw: Object.freeze([1, 1, 1, 1]),
  frostFrom: 7,
  frost: Object.freeze([1, 1, 1, 2, 10]),
  ripen: Object.freeze({ late: 2, early: 1 }),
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
// @drawn st.weather frost (the year's first frost, drawn in spring for a day of autumn): frostDay, .weather
// @drawn st.weather thaw (drawn as spring begins, for a day of it): thawDay
// @drawn st.weather seasons (the winter's, drawn ahead on autumn day 1, VB-807): winterAhead, season, reading, factor, cropFactor, ripeShift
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
  for (let s = 0; s < 4; s++) st.weather[0].seasons.push([tri(r), tri(r)]);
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
// Days the summer's warmth adds to a ripening crop's `ripe` (negative: takes off); 0 for a crop that does not read it, or before summer.
function ripeShift(st: State, crop: string) {
  if (!CROPS[crop].ripens) return 0;
  const w = season(st, 1)[0];
  return w < 0 ? Math.round(-w * WEATHER.ripen.late) : -Math.round(w * WEATHER.ripen.early);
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
// Is crop k's window (its row's sow: [season, first day, last day]) open on c, the thaw passed for a crop sown in spring.
function sowOpen(st: State, k: string, c: Cal) {
  const W = CROPS[k].sow;
  return c.season === W[0] && c.sday >= (W[0] === 0 ? Math.max(W[1], thawDay(st)) : W[1]) && c.sday <= W[2];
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
  ripeShift,
  thawDay,
  frostDay,
  frostExpected,
  frostSeen,
  sowOpen,
};

// @sys draw/season [presentation]: the season's look of the map, a tile at a time (VB-083; design.md, Climate and travel beyond walking): the tint of
import type { State, World } from '../types.ts';
import { B } from '../world/biomes.ts';
import { DAY, SEASON_DAYS, YEAR_DAYS } from '../sim/rules.ts';
import * as Climate from '../sim/climate.ts';
// the land, the snow and the ice of each tile, read from its state and its normal winter's dates (sim/climate) and the hour; and the colours
// the land, the water and the ways are painted in for each. It reads the run and writes nothing (Rules for cost 7).

// The land's tint: summer's full green, spring's fresh green, autumn's ochre and russet, winter's bare broadleaf with no snow, snow.
const TINT = Object.freeze({ summer: 0, spring: 1, autumn: 2, bare: 3, snow: 4 });
// The ice on a tile's water: none, ice that does not bear (the freeze-up and the break-up), ice that bears.
const ICE = Object.freeze({ none: 0, weak: 1, bears: 2 });
// How long the turn of the colours lasts, in days: the leaves turn `autumn` days before the tile's frost (snow lies), and the green is
// fresh from the thaw to `spring` days after the water is open. A look, not a rule: no decider reads it.
const TURN = Object.freeze({ autumn: 8, spring: 10 });
const SNOWY = new Set(['frost', 'lakeBears', 'soundShut', 'soundBears']);
// A tile's look as one code: tint, lake and river ice, sea ice by each sea tile's own dates (sim/climate seaIce, as the ice is walked).
const code = (tint: number, lake: number, sea: number) => tint * 9 + lake * 3 + sea;
const tintOf = (c: number) => (c / 9) | 0,
  lakeOf = (c: number) => ((c / 3) | 0) % 3,
  seaOf = (c: number) => c % 3;
// The tint of the calendar alone, where the tile has no frost this year (or no climate yet): autumn's last days and the winter bare,
// spring's first days fresh.
function calendarTint(t: number) {
  const doy = Math.floor(t / DAY) % YEAR_DAYS,
    season = Math.floor(doy / SEASON_DAYS),
    day = doy % SEASON_DAYS;
  if (season === 3) return TINT.bare;
  if (season === 2 && day >= SEASON_DAYS - TURN.autumn) return TINT.autumn;
  if (season === 0 && day < TURN.spring) return TINT.spring;
  return TINT.summer;
}
// The look of a tile in state `state` (sim/climate tileState) with normal winter `n` (sim/climate normalDates: its normal frost, open
// water and whether its sound shuts, days after autumn day 1), at hour t: snow from the frost to the thaw; the leaves turning
// TURN.autumn days before the normal frost and until snow lies, bare from winter's first day where the normal frost has passed and none
// does (a mild winter; Kim, 26 Dec 2026), the green fresh from the thaw to TURN.spring days after its normal open
// water; lake ice from the frost, bearing from lakeBears; sea ice from soundShut, bearing from soundBears; at the thaw no ice bears,
// until the water is open (the sea's where the sound shuts in a normal winter). No state: the calendar's tint. The normal's dates are the
// look's: the year's own are a draw ahead of the day (sim/climate's @drawn), read by no one before they fall.
const AUTUMN = 2 * SEASON_DAYS,
  WINTER = 3 * SEASON_DAYS;
type Normal = { frost: number | null; open: number | null; shuts: boolean };
function tileLook(state: string | null, n: Normal | null, t: number) {
  if (!state || !n) return code(calendarTint(t), ICE.none, ICE.none);
  const doy = Math.floor(t / DAY) % YEAR_DAYS,
    frost = n.frost === null ? null : (AUTUMN + n.frost) % YEAR_DAYS,
    open = n.open === null ? null : (AUTUMN + n.open) % YEAR_DAYS;
  let tint, lake, sea;
  if (SNOWY.has(state)) tint = TINT.snow;
  else if (state === 'thaw') tint = TINT.spring;
  else if (frost === null || open === null) tint = calendarTint(t);
  else if (doy >= WINTER && doy >= frost) tint = TINT.bare;
  else if (doy >= AUTUMN) tint = doy >= frost - TURN.autumn ? TINT.autumn : TINT.summer;
  else tint = doy < open + TURN.spring ? TINT.spring : TINT.summer;
  if (state === 'frost') lake = ICE.weak;
  else if (SNOWY.has(state)) lake = ICE.bears;
  else lake = state === 'thaw' ? ICE.weak : ICE.none;
  if (state === 'soundShut') sea = ICE.weak;
  else if (state === 'soundBears') sea = ICE.bears;
  else sea = state === 'thaw' && n.shuts ? ICE.weak : ICE.none;
  return code(tint, lake, sea);
}
// Each tile's look now (a Uint8Array of codes, a tile), for the painters; a run with no climate yet, its normal winter's tint. In steps
// of SLICE tiles, so that the page spreads the map over frames (page/chunks seasonRound); the hour and the winter's day are those it began
// at. A look follows from the tile's state and its normal winter's dates, and few of these are on a map: each is worked out once.
const SLICE = 2048,
  FROST = Climate.DATES.indexOf('frost'),
  SHUT = Climate.DATES.indexOf('soundShut'),
  OPEN = Climate.DATES.indexOf('open');
function* looksSteps(st: State): Generator<void, Uint8Array, void> {
  const w = st.w,
    t = st.t,
    out = new Uint8Array(w.N),
    W = Climate.winterDates(st);
  if (!W) return out.fill(tileLook(null, null, t));
  const looks = new Map<number, number>();
  for (let i = 0; i < w.N; i++) {
    const no = Climate.stateNo(W.now, i, W.day),
      key =
        (no + 1) * 2 ** 24 +
        W.normal[6 * i + FROST] * 2 ** 16 +
        W.normal[6 * i + SHUT] * 2 ** 8 +
        W.normal[6 * i + OPEN];
    let c = looks.get(key);
    if (c === undefined)
      looks.set(key, (c = tileLook(no < 0 ? 'open' : Climate.DATES[no], Climate.normalDates(w, i), t)));
    out[i] = c;
    if (i % SLICE === SLICE - 1) yield;
  }
  return out;
}
// The same in one go.
function tileLooks(st: State) {
  const steps = looksSteps(st);
  for (;;) {
    const r = steps.next();
    if (r.done) return r.value;
  }
}
// Each tile's look at hour t in a normal winter (warmth 0) of the world's climate, with no run: the state its normal dates have brought
// by then. What the archipelago editor shows for the start date chosen (page/editor).
function normalLooks(w: World, t: number) {
  const out = new Uint8Array(w.N),
    k = ((Math.floor(t / DAY) % YEAR_DAYS) - AUTUMN + YEAR_DAYS) % YEAR_DAYS; // days since autumn day 1
  for (let i = 0; i < w.N; i++) out[i] = tileLook(Climate.normalState(w, i, k), Climate.normalDates(w, i), t);
  return out;
}
// ---- the colours ----
// The tint mixes a land tile's own colour towards a colour by an amount, by biome: [r, g, b, amount]. Pine stays green; snow lies thinner
// on the eye where trees stand. By TINT, then biome code (world/biomes B).
const toward = (c: number[], k: number) => [c[0], c[1], c[2], k];
const FRESH = [168, 204, 112],
  OCHRE = [204, 170, 92],
  RUSSET = [178, 110, 62],
  BARE = [146, 128, 102],
  STRAW = [184, 170, 124],
  SNOW = [240, 243, 247];
const MIX: Record<number, Record<number, number[]>> = [];
MIX[TINT.summer] = {};
MIX[TINT.spring] = {
  [B.MEADOW]: toward(FRESH, 0.35),
  [B.FOREST]: toward(FRESH, 0.3),
  [B.HEATH]: toward(FRESH, 0.12),
};
MIX[TINT.autumn] = {
  [B.MEADOW]: toward(OCHRE, 0.45),
  [B.FOREST]: toward(RUSSET, 0.5),
  [B.HEATH]: toward(RUSSET, 0.3),
  [B.MARSH]: toward(OCHRE, 0.3),
  [B.HILLS]: toward(OCHRE, 0.2),
};
MIX[TINT.bare] = {
  [B.MEADOW]: toward(STRAW, 0.45),
  [B.FOREST]: toward(BARE, 0.55),
  [B.HEATH]: toward(BARE, 0.3),
  [B.MARSH]: toward(STRAW, 0.35),
};
MIX[TINT.snow] = {};
for (let b = B.BEACH; b <= B.ROCKS; b++)
  MIX[TINT.snow][b] = toward(SNOW, b === B.PINE ? 0.62 : b === B.FOREST ? 0.74 : 0.84);
// The ice: that which bears is white and solid, that which does not is a thin blue-grey with pale streaks and cracks; the same on a lake, a river and
// the sea (principle "Like is shown alike"), and the key says which is which (page/chunks).
const ICE_RGB = Object.freeze([null, [148, 174, 184], [226, 234, 240]]);
const ICE_STREAK = Object.freeze([null, [206, 220, 226], [204, 216, 226]]);
const ICE_CSS = Object.freeze(['', 'rgb(148,174,184)', 'rgb(226,234,240)']);
// The roads under snow (draw/paths Palette): snow trodden brown, so none is taken for a frozen river's blue (Kim, 22 Dec 2026).
const TRODDEN = Object.freeze({
  shade: 'rgba(110,100,92,0.20)',
  edge: 'rgba(120,104,88,0.75)',
  earth: 'rgb(203,192,176)',
  pale: 'rgba(226,218,204,0.8)',
  dark: 'rgba(122,98,72,0.5)',
  light: 'rgba(240,238,232,0.8)',
  tuft: 'rgba(146,128,88,0.8)',
});
export {
  TINT,
  ICE,
  TURN,
  code,
  tintOf,
  lakeOf,
  seaOf,
  tileLook,
  looksSteps,
  tileLooks,
  normalLooks,
  MIX,
  ICE_RGB,
  ICE_STREAK,
  ICE_CSS,
  TRODDEN,
};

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
// TURN.autumn days before the normal frost and until snow lies, the green fresh from the thaw to TURN.spring days after its normal open
// water; lake ice from the frost, bearing from lakeBears; sea ice from soundShut, bearing from soundBears; at the thaw no ice bears,
// until the water is open (the sea's where the sound shuts in a normal winter). No state: the calendar's tint. The normal's dates are the
// look's: the year's own are a draw ahead of the day (sim/climate's @drawn), read by no one before they fall.
const AUTUMN = 2 * SEASON_DAYS;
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
// Each tile's look now (a Uint8Array of codes, a tile), for the painters; a run with no climate yet, its normal winter's tint.
function tileLooks(st: State) {
  const w = st.w,
    out = new Uint8Array(w.N);
  const on = Climate.hasClimate(st);
  for (let i = 0; i < w.N; i++)
    out[i] = tileLook(on ? Climate.tileState(st, i) : null, Climate.normalDates(w, i), st.t);
  return out;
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
// Whether the reeds on tile i stand withered to straw: from the first frost until the thaw.
const withered = (look: Uint8Array | null, i: number) => !!look && tintOf(look[i]) >= TINT.autumn;
const ICE_RGB = Object.freeze([null, [148, 174, 184], [226, 234, 240]]);
const ICE_STREAK = Object.freeze([null, [206, 220, 226], [204, 216, 226]]);
const ICE_CSS = Object.freeze(['', 'rgb(148,174,184)', 'rgb(226,234,240)']);
// The ways under snow: trodden snow, blue-grey at the edge and pressed pale in the middle (paths' LOOK.layers, a layer a width).
const TRODDEN = Object.freeze([
  [2.3, [null, 'rgba(120,140,160,0.14)', 'rgba(120,140,160,0.20)', 'rgba(120,140,160,0.26)']],
  [1.35, [null, 'rgba(110,128,146,0.22)', 'rgba(104,122,142,0.36)', 'rgba(98,116,138,0.46)']],
  [1, [null, 'rgba(198,206,214,0.55)', 'rgba(196,204,214,0.88)', 'rgba(192,202,212,0.95)']],
  [0.42, [null, null, 'rgba(226,230,236,0.45)', 'rgba(230,234,240,0.6)']],
] as const);
export {
  TINT,
  ICE,
  TURN,
  code,
  tintOf,
  lakeOf,
  seaOf,
  tileLook,
  tileLooks,
  normalLooks,
  MIX,
  ICE_RGB,
  ICE_STREAK,
  ICE_CSS,
  withered,
  TRODDEN,
};

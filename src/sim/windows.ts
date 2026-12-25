// @sys sim/windows [kernel]: the land year's season windows (VB-2131): for each task with one, its last day of the year and what closes it;
// the asker's window (sim/hands), the reasons (sim/reasons), the deadlines (sim/ahead) and the haymaking (sim/meadows) read it
import type { Job, State, World } from '../types.ts';
import { SEASON_DAYS, DAY, WORK, YEAR, HERD, shownYear, cal } from './rules.ts';
import { CROPS } from './crops.ts';
import { frostExpected, frostExpectedAt, sowSpanAt } from './weather.ts';

// The haymaking window: mown from the day HERD.herding.mowAt of a tile's cap of grass stands, grown from nothing at the year's start
// (sim/grazing grassOf; Kim, 2 Dec: hay is the standing grass), not before summer, to autumn's day MOW_LAST (game days)
const MOW_LAST = 2;
// the calendar's day (sim/calendar), as far as the windows read it
type Day = { season: number; sday: number };
// A day of the year: season * SEASON_DAYS + day
const doyOf = (c: Day) => c.season * SEASON_DAYS + c.sday;
// The haymaking window as days of the year, [first, last]
const HAYING = Object.freeze([
  Math.max(SEASON_DAYS, Math.ceil((HERD.herding.growDays * HERD.herding.mowAt) / HERD.herding.growth)),
  2 * SEASON_DAYS + MOW_LAST,
]);
// Crop k's day it is lost standing, [season, day], or null (sim/fields lostRipe)
const lostOf = (k: keyof typeof CROPS) => {
  const C = CROPS[k];
  return C && 'lost' in C ? C.lost : null; // no crop named: none
};
// Crop k's sowing window as days of the year, [first, last], or null for a crop that is not sown: on tile `tile` of world w, moved by
// its warmth and closed by the frost (sim/weather sowSpanAt); with no tile, CROPS sow (the usual field's)
const sowSpan = (k: keyof typeof CROPS, w?: World | null, tile?: number | null) => sowSpanAt(String(k), w, tile);
// For each task kind with a season window: `by`, what closes it (the sowing of its job's field's crop; the frost the head expects,
// sim/weather frostExpected, never this year's draw: VB-1175; the haymaking); `due`, the task in a few words; `presses`, whether the
// window presses the asker (sim/hands: help asked, levies at risk, the voice, the reasons); the slaughter's is closed by the household's
// hay (`onHayEnd`, below; Kim, 25 Dec 2026). Haymaking presses too (land year step 6,
// Kim 30 Nov: a closing window, as the field tasks' are).
const WINDOWS: Readonly<Record<string, { by: string; due: string; presses: boolean }>> = Object.freeze({
  plow: { by: 'sowing', due: 'to be ploughed', presses: true },
  sow: { by: 'sowing', due: 'to be sown', presses: true },
  reap: { by: 'frost', due: 'to be reaped', presses: true },
  haul: { by: 'frost', due: 'to be carried in', presses: true },
  mow: { by: 'haymaking', due: 'to be mown', presses: true },
  slaughter: { by: 'hay', due: 'to be slaughtered', presses: true },
});
// The last day a household's hay feeds the animals of slaughter job j (sim/byre's, given at load: it reads the herds, a later module's), as a
// day of the year (past the year's end where the hay lasts into the spring), or null while it is not known to run out.
type HayEnd = (st: State, j: Job, c: Day) => number | null;
let hayEnd: HayEnd | null = null;
const onHayEnd = (fn: HayEnd) => (hayEnd = fn);
// The last day of the year of task j's window, or null for a task with none; c, the day it is asked on
function lastDay(st: State, j: Job, c: Day = cal(st.t)) {
  const W = WINDOWS[j.kind];
  if (!W) return null;
  if (W.by === 'sowing') {
    const s = j.field ? sowSpan(j.field.crop, st.w, j.field.tile) : null;
    return s && s[1];
  }
  if (W.by === 'haymaking') return HAYING[1];
  if (W.by === 'hay') return hayEnd && hayEnd(st, j, c);
  // a crop lost standing on a day of its own (rye, CROPS lost: Kim 1 Dec) is reaped and carried in by the day before it, else by the frost
  // (its field's tile's; with no tile, the usual field's)
  const L = j.field ? lostOf(j.field.crop) : null,
    tile = j.field?.tile;
  return L
    ? L[0] * SEASON_DAYS + L[1] - 1
    : 2 * SEASON_DAYS + (tile === undefined ? frostExpected(st) : frostExpectedAt(st.w, tile));
}
// The asker's window: the last day of the year on which task j can be done, or null when it has none that presses or it is past
function windowEnd(st: State, j: Job, c: Day) {
  const W = WINDOWS[j.kind],
    end = W && W.presses ? lastDay(st, j, c) : null;
  return end === null || end < doyOf(c) ? null : end;
}
// A window of days of the year, span [first, last], in game hours: this year's, or next year's once this year's has closed: {opens
// (its first day's start of work; for a sowing, the thaw not reckoned), close (its last day's end of work), next (whether next year's)}
function hoursOf(st: State, span: readonly number[]) {
  const y0 = Math.floor(st.t / YEAR) * YEAR,
    close = (y: number) => y + span[1] * DAY + WORK[1],
    y = close(y0) >= st.t ? y0 : y0 + YEAR;
  const opens = y + span[0] * DAY + WORK[0];
  // `next`: in the sim's next year (its year turns in spring); `later`: in the next year as the page shows it (from winter II, rules
  // SHOWN_DOY), the one its words name ("next year"; the playtest of 10 Dec: winter's Plant read "the end of the sowing next year")
  return { opens, close: close(y), next: y > y0, later: shownYear(opens) > shownYear(st.t) };
}
// Whether c falls in the haymaking window, and whether this year's is over
const haying = (c: Day) => doyOf(c) >= HAYING[0] && doyOf(c) <= HAYING[1];
const hayOver = (c: Day) => doyOf(c) > HAYING[1];
export { MOW_LAST, HAYING, WINDOWS, onHayEnd, lostOf, hoursOf, doyOf, sowSpan, lastDay, windowEnd, haying, hayOver };

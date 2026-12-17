// @sys sim/value [material]: what an hour of a task is worth, in days of survival (Kim, 4 Dec: design.md, Task values), and the urgency
// a kind takes from it. Each kind that is valued says its own worth beside its rules (its record's `worth`): cooking (sim/chores),
// hoeing and sowing (sim/fieldwork), the wood trip and the cutting (sim/wood), fishing (sim/drying); its urgency is VALUE.scale times
// its days an hour. A day is the household's: a ration over its daily need, a unit of firewood over its hearth's day. A day counts more
// the shorter its store is (VALUE's curve of the cover to the need's deadline; for firewood also its runway); a day of warmth counts VALUE.warmth
// of a day of food (Kim: a missed harvest has threshold effects, wood can always be cut); a day gained a season later counts
// VALUE.delay of one now. Not yet in it (Kim, 4 Dec): a missed meal's mood and the long-term health of cooked and varied food, so
// cooking's worth is only the grain it saves; the head's estimate by its skill (design.md, The head's value choice). Reads only.
import type { Household, State } from '../types.ts';
import { SEASON_DAYS, YEAR_DAYS, cal } from './rules.ts';
import { foodReach } from './foodneed.ts';
import { fireOf } from './house.ts';
import { isHand } from './ages.ts';

// @tunable VALUE (Proposed, 4 Dec: Kim kept delay as a start; warmth tuned from 0.5 to 0.35 on Kim's word, 12 founders seeds: hunger
// 1.71 to 0.14 summed, the worst 33 to 12, no-wood days 0.39 to 0.54 a household-year; the rest a start to tune): warmth, a day of
// warmth against a day of food; delay, a day gained a season later against one gained now; scale, the urgency of a day an hour, on the
// scale of the kinds not yet valued (MATCH.urgency).
// One need against its own deadline (Kim, 14 Dec 2026: proposal 5 with coupling D; VB-2174), in two parts. Cover: a day of a need is
// worth more the less of it is held against the need to its deadline (food to the next harvest, warmth to the end of the coming winter):
// each need's chance of getting through, 1 - b·e^(-k·cover) (`fail`, fitted to the share of households that went hungry or cold within 12
// game days at each cover: main f0963f2, populous small seeds 3 and 7, years 2-6, 36k household-days), whose log's slope is read as 1 at
// cover 1, at most `cap` times. Food's time pressure (Kim, 15 Dec: hunger comes only where the gap cannot be closed before the harvest,
// main 8 seeds, years 2-9, 255k household-days): the hours the gap takes at `rate` rations an hour against `free` hours a hand a day until
// the harvest; it lifts a day's worth from 1 at `from` to `top` at 1 and beyond. Warmth's runway (Kim, 14 Dec): the fire's safety now,
// the days the fuel lasts at the burn of the `horizon` days ahead; a household runs cold within 12 days with the chance e^(-runway/tau)
// (tau 2.3 days, winter and spring), and fuel that lengthens the runway is worth the horizon's days of that chance it takes off; warmth's
// time pressure added nothing (the same data). Proposed (Kim, 14 Dec: as starting values): warmth 1, the deadlines doing what its 0.35
// did; cap 3; from 0.5, top 3, free 4 hours, rate 0.25 rations an hour (fishing and gathering: the fields do not close the gap).
const VALUE = Object.freeze({
  warmth: 1,
  delay: 0.9,
  scale: 2.5,
  cap: 3,
  fail: Object.freeze({ food: Object.freeze({ b: 0.33, k: 2.2 }), fuel: Object.freeze({ b: 0.86, k: 3.5 }) }),
  runway: Object.freeze({ tau: 2.3, horizon: 12 }),
  from: 0.5,
  top: 3,
  free: 4,
  rate: 0.25,
});
const WINTER = 3;
// The slope of the log chance of getting through at cover c (k b e^(-kc) / (1 - b e^(-kc))), as a share of its slope at cover 1, capped.
type Fail = { b: number; k: number };
const slope = (f: Fail, c: number) => f.k / (Math.exp(f.k * c) / f.b - 1);
function coverWorth(need: 'food' | 'fuel', c: number) {
  const f = VALUE.fail[need];
  if (!(c > 0)) return VALUE.cap;
  return Math.min(VALUE.cap, slope(f, c) / slope(f, 1));
}
// The days of cold a runway from `from` to `to` days takes off: the horizon's days times the fall in the chance of running cold.
const runwayWorth = (from: number, to: number) =>
  VALUE.runway.horizon *
  (Math.exp(-Math.max(0, from) / VALUE.runway.tau) - Math.exp(-Math.max(0, to) / VALUE.runway.tau));
// The lift of food's worth by its time pressure p (the gap's hours over the hours left): 1 up to VALUE.from, VALUE.top at 1 and beyond.
function pressureWorth(p: number) {
  const x = Math.min(1, Math.max(0, (p - VALUE.from) / (1 - VALUE.from)));
  return 1 + (VALUE.top - 1) * x * x;
}
// Food's time pressure on household hh: `gap` rations short of the harvest's need, `days` days off.
function pressure(st: State, hh: Household, gap: number, days: number) {
  if (!(gap > 0)) return 0;
  let hands = 0;
  for (const id of hh.members) if (isHand(st, st.pawns[id])) hands++;
  const left = hands * VALUE.free * Math.max(0, days);
  return left > 0 ? gap / VALUE.rate / left : Infinity;
}
// The days that r more units are worth to a need held at `held` against `reach` to its deadline, `daily` a day: the cover's worth at the
// middle of the step times the step in days.
const needDays = (need: 'food' | 'fuel', held: number, reach: number, r: number, daily: number) =>
  (r / daily) * coverWorth(need, reach > 0 ? (held + r / 2) / reach : Infinity);

export type Worth = { days: number; hours: number; perHour: number };
const worth = (days: number, hours: number): Worth => ({ days, hours, perHour: hours > 0 ? days / hours : 0 });
// The urgency of a task worth w: VALUE.scale times its days an hour.
const urgencyOf = (w: Worth) => VALUE.scale * w.perHour;

// The days of food that r more rations are to household hh (Kim, 14 Dec: one need against its own deadline): their days of need, worth
// by the cover of its stores to the next harvest (VALUE's curve) and its time pressure; a gain `seasons` on (a crop) is weighed by the stores it comes to:
// those held less what is eaten till then, against a year from its harvest; and a day of it counts VALUE.delay a season. 0 with nobody to feed.
function foodDays(st: State, hh: Household, r: number, seasons = 0) {
  const R = foodReach(st, hh);
  if (!(R.need > 0) || r === 0) return 0;
  let { held, reach } = R;
  if (seasons > 0) {
    held = Math.max(0, held - R.need * seasons * SEASON_DAYS);
    reach += R.need * (YEAR_DAYS - R.days);
    return needDays('food', held, reach, r, R.need) * VALUE.delay ** seasons;
  }
  return needDays('food', held, reach, r, R.need) * pressureWorth(pressure(st, hh, reach - held, R.days));
}
// The firewood household hh's hearth burns from now to the end of the next winter, its mean a day over those days, and a year's.
function woodReach(st: State, hh: Household) {
  const c = cal(st.t),
    use = st.ECON.woodUse,
    fire = fireOf(st, hh);
  let want = (SEASON_DAYS - c.sday) * use[c.season] * fire,
    days = SEASON_DAYS - c.sday;
  for (let s = c.season; s !== WINTER;) {
    s = (s + 1) % 4;
    want += SEASON_DAYS * use[s] * fire;
    days += SEASON_DAYS;
  }
  return { want, perDay: want / days, yearUse: (use[0] + use[1] + use[2] + use[3]) * SEASON_DAYS * fire };
}
// The firewood household hh's hearth burns a day, on average over the VALUE.runway.horizon days ahead (autumn's runway counts the winter's
// burn as it comes).
function burnAhead(st: State, hh: Household) {
  const c = cal(st.t),
    use = st.ECON.woodUse,
    H = VALUE.runway.horizon;
  let n = 0;
  for (let d = 0; d < H; d++) n += use[Math.floor(((((c.doy + d) % YEAR_DAYS) + YEAR_DAYS) % YEAR_DAYS) / SEASON_DAYS)];
  return (n / H) * fireOf(st, hh);
}
// The days of warmth that w more units of firewood are to household hh holding `held` (its free fuel), times VALUE.warmth: their days of
// burning, worth by the cover of the pile its plan wants this season (`goal`, the wood target's; the end of the next winter's burning with
// none), and the days of cold they take off the runway at the burn of the days ahead.
function warmthDays(st: State, hh: Household, w: number, held: number, goal: number | null = null) {
  const R = woodReach(st, hh);
  if (!(R.perDay > 0) || w === 0) return 0;
  const reach = goal !== null && goal > 0 ? goal : R.want,
    burn = burnAhead(st, hh),
    now = burn > 0 ? runwayWorth(held / burn, (held + w) / burn) : 0;
  return VALUE.warmth * (needDays('fuel', held, reach, w, R.perDay) + now);
}
export { VALUE, worth, urgencyOf, foodDays, warmthDays, coverWorth, runwayWorth, pressureWorth, burnAhead };

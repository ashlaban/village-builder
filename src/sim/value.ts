// @sys sim/value [material]: what an hour of a task is worth, in days of survival (Kim, 4 Dec: design.md, Task values), and the urgency
// a kind takes from it. Each kind that is valued says its own worth beside its rules (its record's `worth`): cooking (sim/chores),
// hoeing and sowing (sim/fieldwork), the wood trip and the cutting (sim/wood), fishing (sim/drying); its urgency is VALUE.scale times
// its days an hour. A day is the household's: a ration over its daily need, a unit of firewood over its hearth's day. A day counts more
// the shorter its store is (sim/foodneed stockWorth, the need rule's curve, read for firewood too); a day of warmth counts VALUE.warmth
// of a day of food (Kim: a missed harvest has threshold effects, wood can always be cut); a day gained a season later counts
// VALUE.delay of one now. Not yet in it (Kim, 4 Dec): a missed meal's mood and the long-term health of cooked and varied food, so
// cooking's worth is only the grain it saves; the head's estimate by its skill (design.md, The head's value choice). Reads only.
import type { Household, State } from '../types.ts';
import { SEASON_DAYS, YEAR_DAYS, cal } from './rules.ts';
import { stockWorth, foodReach } from './foodneed.ts';
import { fireOf } from './house.ts';

// @tunable VALUE (Proposed, 4 Dec: Kim kept delay as a start; warmth tuned from 0.5 to 0.35 on Kim's word, 12 founders seeds: hunger
// 1.71 to 0.14 summed, the worst 33 to 12, no-wood days 0.39 to 0.54 a household-year; the rest a start to tune): warmth, a day of
// warmth against a day of food; delay, a day gained a season later against one gained now; woodBeyondYears, the years of firewood past which a unit
// counts NEED.beyond (as food's); scale, the urgency of a day an hour, on the scale of the kinds not yet valued (MATCH.urgency).
const VALUE = Object.freeze({ warmth: 0.35, delay: 0.9, woodBeyondYears: 2, scale: 2.5 });
const WINTER = 3;

export type Worth = { days: number; hours: number; perHour: number };
const worth = (days: number, hours: number): Worth => ({ days, hours, perHour: hours > 0 ? days / hours : 0 });
// The urgency of a task worth w: VALUE.scale times its days an hour.
const urgencyOf = (w: Worth) => VALUE.scale * w.perHour;

// The days of food that r more rations are to household hh, weighed by its stores (the need rule's curve: a ration is worth
// NEED.empty at empty stores, 1 at stores that reach the harvest, NEED.beyond past two years), over its daily need. A gain `seasons` on
// (a crop) is weighed by the stores it comes to: those held less what is eaten till then, against a year from its harvest; and a day of
// it counts VALUE.delay a season. 0 with nobody to feed.
function foodDays(st: State, hh: Household, r: number, seasons = 0) {
  const R = foodReach(st, hh);
  if (!(R.need > 0) || r === 0) return 0;
  let { held, reach } = R;
  if (seasons > 0) {
    held = Math.max(0, held - R.need * seasons * SEASON_DAYS);
    reach += R.need * (YEAR_DAYS - R.days);
  }
  const ample = Math.max(reach, R.ample);
  return ((stockWorth(held + r, reach, ample) - stockWorth(held, reach, ample)) / R.need) * VALUE.delay ** seasons;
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
// The days of warmth that w more units of firewood are to household hh holding `held` (its free fuel), weighed as food's against the
// pile its plan wants this season (`goal`, the wood target's; the end of the next winter's burning with none), times VALUE.warmth.
function warmthDays(st: State, hh: Household, w: number, held: number, goal: number | null = null) {
  const R = woodReach(st, hh);
  if (!(R.perDay > 0) || w === 0) return 0;
  const reach = goal !== null && goal > 0 ? goal : R.want,
    ample = Math.max(reach, VALUE.woodBeyondYears * R.yearUse);
  return (VALUE.warmth * (stockWorth(held + w, reach, ample) - stockWorth(held, reach, ample))) / R.perDay;
}
export { VALUE, worth, urgencyOf, foodDays, warmthDays };

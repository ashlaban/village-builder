// @sys sim/value [material]: what an hour of a task is worth, in days of survival (Kim, 4 Dec: design.md, Task values), and the urgency
// a kind takes from it. Each kind that is valued says its own worth beside its rules (its record's `worth`): cooking (sim/chores),
// hoeing and sowing (sim/fieldwork), the wood trip and the cutting (sim/wood), fishing (sim/drying); its urgency is VALUE.scale times
// its days an hour. A day is the household's: a ration over its daily need, a unit of firewood over its hearth's day. A day counts more
// the shorter its store is (sim/foodneed stockWorth, the need rule's curve, read for firewood too); a day of warmth counts VALUE.warmth
// of a day of food (Kim: a missed harvest has threshold effects, wood can always be cut); a day gained a season later counts
// VALUE.delay of one now. Not yet in it (Kim, 4 Dec): a missed meal's mood and the long-term health of cooked and varied food, so
// cooking's worth is only the grain it saves; the head's estimate by its skill (design.md, The head's value choice). Reads only.
import type { Household, State } from '../types.ts';
import { SEASON_DAYS, cal } from './rules.ts';
import { stockWorth, foodReach } from './foodneed.ts';
import { fireOf } from './house.ts';

// @tunable VALUE (Proposed, 4 Dec: Kim kept warmth and delay as a start, the rest a start to tune): warmth, a day of warmth against a
// day of food; delay, a day gained a season later against one gained now; woodBeyondYears, the years of firewood past which a unit
// counts NEED.beyond (as food's); scale, the urgency of a day an hour, on the scale of the kinds not yet valued (MATCH.urgency).
const VALUE = Object.freeze({ warmth: 0.5, delay: 0.9, woodBeyondYears: 2, scale: 2.5 });
const WINTER = 3;

export type Worth = { days: number; hours: number; perHour: number };
const worth = (days: number, hours: number): Worth => ({ days, hours, perHour: hours > 0 ? days / hours : 0 });
// The urgency of a task worth w: VALUE.scale times its days an hour.
const urgencyOf = (w: Worth) => VALUE.scale * w.perHour;

// The days of food that r more rations are to household hh now, weighed by its stores (the need rule's curve: a ration is worth
// NEED.empty at empty stores, 1 at stores that reach the harvest, NEED.beyond past two years), over its daily need; a day gained
// `seasons` on counted VALUE.delay a season. 0 with nobody to feed.
function foodDays(st: State, hh: Household, r: number, seasons = 0) {
  const R = foodReach(st, hh);
  if (!(R.need > 0) || r === 0) return 0;
  return (
    ((stockWorth(R.held + r, R.reach, R.ample) - stockWorth(R.held, R.reach, R.ample)) / R.need) *
    VALUE.delay ** seasons
  );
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
// The days of warmth that w more units of firewood are to household hh holding `held` (its free fuel), weighed as food's by what it
// burns to the end of the next winter, times VALUE.warmth.
function warmthDays(st: State, hh: Household, w: number, held: number) {
  const R = woodReach(st, hh);
  if (!(R.perDay > 0) || w === 0) return 0;
  const ample = Math.max(R.want, VALUE.woodBeyondYears * R.yearUse);
  return (VALUE.warmth * (stockWorth(held + w, R.want, ample) - stockWorth(held, R.want, ample))) / R.perDay;
}
export { VALUE, worth, urgencyOf, foodDays, warmthDays };

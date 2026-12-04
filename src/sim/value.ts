// @sys sim/value [agency]: what an hour of a task is worth, in days of survival (Kim, 4 Dec: design.md, Task values). The first kinds:
// cooking, sowing, wood and fishing. Read only: nothing in play reads it yet (the next step switches the four kinds' urgency to it).
// A day is the household's: a ration over its daily need, a unit of firewood over its hearth's day. A day counts more the shorter
// its store is (sim/foodneed stockWorth, the need rule's curve, read for firewood too); a day of warmth counts VALUE.warmth of a day of
// food (Kim: a missed harvest has threshold effects, wood can always be cut); a day gained a season later counts VALUE.delay of one now.
// The true amounts, as yet: the head's estimate by its skill (design.md, The head's value choice) is a later step.
import type { Household, State } from '../types.ts';
import { SEASON_DAYS, FISH, cal } from './rules.ts';
import { CROPS } from './crops.ts';
import { fieldYield } from './estimate.ts';
import { stockWorth, foodReach } from './foodneed.ts';
import { dailyNeed } from './hunger.ts';
import { fireOf } from './house.ts';
import { fuelFree, WOOD_HOURS } from './wood.ts';
import { fishingPlace, BOAT } from './drying.ts';
import { stock } from './fish.ts';

// @tunable VALUE (Proposed, 4 Dec: a start to tune): warmth, a day of warmth against a day of food; delay, a day gained a season later
// against one gained now; wood.beyondYears, the years of firewood past which a unit counts NEED.beyond (as food's); fishHours, a fishing
// trip's hours (drying.ts' fishing kind); cookHours, the cook's (chores.ts').
const VALUE = Object.freeze({ warmth: 0.5, delay: 0.9, woodBeyondYears: 2, fishHours: 3, cookHours: 2 });
const WINTER = 3;

// The days of food that r more rations are to household hh now, weighed by its stores (the need rule's curve: a ration is worth
// NEED.empty at empty stores, 1 at stores that reach the harvest, NEED.beyond past two years), over its daily need. 0 with nobody to feed.
function foodDays(st: State, hh: Household, r: number) {
  const R = foodReach(st, hh);
  if (!(R.need > 0) || r === 0) return 0;
  return (stockWorth(R.held + r, R.reach, R.ample) - stockWorth(R.held, R.reach, R.ample)) / R.need;
}
// The firewood household hh's hearth burns from now to the end of the next winter, and its mean a day over those days.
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
  return { want, perDay: want / days, yearUse: use.reduce((a: number, b: number) => a + b, 0) * SEASON_DAYS * fire };
}
// The days of warmth that w more units of firewood are to household hh now, weighed as food's by its pile against what it burns to the
// end of the next winter, times VALUE.warmth.
function warmthDays(st: State, hh: Household, w: number) {
  const R = woodReach(st, hh);
  if (!(R.perDay > 0) || w === 0) return 0;
  const held = fuelFree(st, hh),
    ample = Math.max(R.want, VALUE.woodBeyondYears * R.yearUse);
  return (VALUE.warmth * (stockWorth(held + w, R.want, ample) - stockWorth(held, R.want, ample))) / R.perDay;
}
// Seasons from now to the start of season s (0 when it is s now).
const seasonsTo = (now: number, s: number) => (s - now + 4) % 4;

export type Worth = { days: number; hours: number; perHour: number };
const worth = (days: number, hours: number): Worth => ({ days, hours, perHour: hours > 0 ? days / hours : 0 });

// Cooking the next day's meals: the grain it saves over eating it uncooked (a ration of grain feeds ECON.uncooked uncooked), at one
// source in the pot. A missed meal's mood and the pot's long-term health (Kim, 4 Dec) are not built yet, so not counted.
function cook(st: State, hh: Household): Worth {
  const need = dailyNeed(st, hh);
  return worth(foodDays(st, hh, need * (1 / st.ECON.uncooked - 1)), VALUE.cookHours);
}
// Sowing a field of `crop` (by default barley) not yet hoed: its expected crop less its seed, a day of it counted VALUE.delay for each
// season to the harvest (autumn), over the hoeing and the sowing.
function sow(st: State, hh: Household, crop = 'barley'): Worth {
  const C = CROPS[crop];
  if (!C || C.fallow) return worth(0, 0);
  const net = fieldYield(crop) - (C.seed ?? 0),
    k = seasonsTo(cal(st.t).season, 2);
  return worth(foodDays(st, hh, net) * VALUE.delay ** k, C.hours.plow + (C.hours.sow ?? 0));
}
// A felling trip: a tree's timber (ECON.woodPerTrip units of firewood once cut), over the felling and the cutting. The walk is not
// counted yet (the pawn controller's pickWood gives the tile, twice its crow distance from the house).
function wood(st: State, hh: Household): Worth {
  return worth(warmthDays(st, hh, st.ECON.woodPerTrip), WOOD_HOURS.fell + WOOD_HOURS.cut);
}
// A fishing trip: its catch at the household's fishing place (its stock now; from a boat BOAT.catch times it), over the trip's hours.
// No place: nothing.
function fish(st: State, hh: Household): Worth {
  const f = hh.farmstead === null ? null : st.farmsteads[hh.farmstead];
  const p = f ? fishingPlace(st, hh, f) : null;
  if (!p) return worth(0, VALUE.fishHours);
  const n = FISH.trip * stock(st, p.water) * (p.boat ? BOAT.catch * (p.leaky ? BOAT.leaky : 1) : 1);
  return worth(foodDays(st, hh, n), VALUE.fishHours);
}
const KINDS: Readonly<Record<string, (st: State, hh: Household) => Worth>> = Object.freeze({ cook, sow, wood, fish });
// Each first kind's worth to household hh now, by kind.
function values(st: State, hh: Household) {
  const out: Record<string, Worth> = {};
  for (const [k, fn] of Object.entries(KINDS)) out[k] = fn(st, hh);
  return out;
}
export { VALUE, KINDS, values, foodDays, warmthDays };

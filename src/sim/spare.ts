// @sys sim/spare [material]: how much grain a household can spare, and for what: the one answer, its rules side by side
import type { Household, State, Store } from '../types.ts';
import * as Stores from './stores.ts';
import { apart, dailyNeed, keptOf } from './hunger.ts';
import {
  askDaysAt,
  foodHeld,
  foodReach,
  foodSum,
  grainWorth,
  yearToHarvest,
  FOOD,
  FOOD_LASTING,
  NEED,
} from './foodneed.ts';
import { MARRIAGE, YEAR_DAYS } from './rules.ts';
import { bufferOf } from './traits.ts';

// How much a household can spare depends on what is asked of it: grain it would eat is not grain it would sell. So the asker says what
// for, and the household answers by that purpose's rule (Kim, 26 Dec 2026). All rules hold back the seed, all but `eat` and `build` what is
// a member's own (sim/hunger apart), and:
//   eat    nothing more: the grain it may cook, pack for a road or grind (sim/pot, sim/quern and sim/hunger, which load before this
//          module, ask sim/stores aboveSeed, the same rule)
//   pay    its floor, HELP.floorDays of its need: a debt, a price, a wage, a share, a brewing; no deal takes it lower (VB-182)
//   give   20 to 60 days of its need, by its head's generosity (sim/traits bufferOf): the yearly gift to the village store
//   hire   its floor and SPARE.hireYears of its need: wages on its own projects (Kim, 22 Dec 2026)
//   ease   its floor and SPARE.easeYears of its need: wages for everyday work, a neighbour's day in place of its own (sim/daywork)
//   show   SPARE.buildYears of its need, the grain counted alone: the wages of a great house (sim/greathouse), so that it is raised from
//          what would mostly rot
//   lend   its floor and its need to the next harvest
//   feed   its floor and its need to the harvest after next, so that it eats though the next one fails: for its animals (sim/fodder;
//          Kim, 27 Dec 2026). What it eats meanwhile takes nothing from it, so what is counted on in autumn is there all winter
//   build  SPARE.buildYears of its need, all its lasting food counted, not grain alone: a project taken up (VB-255)
//   sell   NEED.beyondYears of its need, all its food counted, and never its floor (Kim, 13 Dec 2026: "a rich one sells its grain
//          beyond two years' need")
// A village's store holds back the seed of its common fields, whatever it is asked for.
export type Use = 'eat' | 'pay' | 'give' | 'hire' | 'ease' | 'show' | 'lend' | 'feed' | 'build' | 'sell';

// @tunable SPARE: hireYears, the years of its need a household keeps beyond its floor before it hires hands for a project (a season;
//   Kim, 22 Dec 2026: it was the means to marry, 1.5 years); easeYears, the years it keeps beyond its floor before it pays for everyday work
//   (Proposed, 27 Dec 2026: what a rich farm holds beyond two years mostly rots); buildYears, the years of its need it keeps before it takes up a project
//   (the means to marry's measure is the first value, VB-255).
const SPARE = Object.freeze({ hireYears: 0.25, easeYears: 2, buildYears: MARRIAGE.means });

const aboveFloor = (st: State, hh: Household) => Stores.grainOf(hh) - keptOf(st, hh);
const RULES: Record<Use, (st: State, hh: Household) => number> = {
  eat: (st, hh) => Stores.grainOf(hh) - Stores.reserved(st, hh, 'grain'),
  pay: aboveFloor,
  give: (st, hh) =>
    Stores.grainOf(hh) - Stores.reserved(st, hh, 'grain') - apart(st, hh) - bufferOf(st, hh.holder) * dailyNeed(st, hh),
  hire: (st, hh) => aboveFloor(st, hh) - SPARE.hireYears * (dailyNeed(st, hh) * YEAR_DAYS),
  ease: (st, hh) => aboveFloor(st, hh) - SPARE.easeYears * (dailyNeed(st, hh) * YEAR_DAYS),
  show: (st, hh) => aboveFloor(st, hh) - SPARE.buildYears * (dailyNeed(st, hh) * YEAR_DAYS),
  lend: (st, hh) => aboveFloor(st, hh) - askDaysAt(st) * dailyNeed(st, hh),
  feed: (st, hh) =>
    aboveFloor(st, hh) +
    // grain ground or cooked is still the household's food: a grinding takes nothing from what it can spare
    Math.min(0, foodSum(st, hh, FOOD.flour | FOOD.meals) - (yearToHarvest(st.t) + 1) * YEAR_DAYS * dailyNeed(st, hh)),
  build: (st, hh) =>
    foodSum(st, hh, FOOD_LASTING) -
    Stores.reserved(st, hh, 'grain') * grainWorth(st, hh) -
    SPARE.buildYears * YEAR_DAYS * dailyNeed(st, hh),
  sell: (st, hh) => {
    // most households fall short of the two years alone: their seed and reserve need no reckoning
    const beyond = foodHeld(hh, st) - NEED.beyondYears * YEAR_DAYS * dailyNeed(st, hh);
    if (beyond <= 0) return beyond;
    const { held, ample } = foodReach(st, hh);
    return Math.min(held - ample, aboveFloor(st, hh));
  },
};
const isHousehold = (x: Store): x is Household => 'farmstead' in x;
// The rations household or village x holds above what it keeps when asked for `use`; below 0, what it lacks of that.
const margin = (st: State, x: Store, use: Use) =>
  isHousehold(x) ? RULES[use](st, x) : Stores.grainOf(x) - Stores.reserved(st, x, 'grain');
// The rations x can spare for `use`: 0 when it holds no more than it keeps.
const spare = (st: State, x: Store, use: Use) => Math.max(0, margin(st, x, use));
// What household hh can pay out now, in whole rations.
const payable = (st: State, hh: Household) => Math.floor(spare(st, hh, 'pay') + 1e-9);
export { SPARE, margin, spare, payable };

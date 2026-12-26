// @sys sim/foodneed [material]: how a household values food in exchange, given its stores and the time until harvest
import type { Household, State } from '../types.ts';
import { DAY, YEAR_DAYS, SEASON_DAYS, ECON, HELP } from './rules.ts';
import * as Rules from './registry.ts';
import { bufferOf } from './traits.ts';
import * as Goods from './goods.ts';
import { FOODS } from './goods.ts';
import { grainOf, reserved, sheavesOf, larderFood, heldOf, COUNTED } from './stores.ts';
import * as Pot from './pot.ts';
import { dailyNeed } from './hunger.ts';

// ---- need (VB-299; design.md, The fair: Need; target-v2 5.1): what a quantity of a good is worth to the household taking it now, in rations of
// its welfare; the sum of each good's term, by the module that knows the need (food here, animals sim/byre, tar and ale sim/exchange). The
// context is {hh, good (a good of sim/goods), n (quanta; below 0, what giving them up costs), kept (rations' worth of keeping goods it
// holds to pass on)}; sim/deal's needValue reads it. A term allocates nothing. ----
// The context of need: the household taking (null between reads), the good (of sim/goods), the quanta, the keeping goods' worth held.
export type NeedCtx = { hh: Household | null; good: Goods.Good | null; n: number; kept: number };
Rules.declare({ id: 'need', owner: 'sim/foodneed', combine: 'sum', base: () => 0 });
const NEED = { empty: 3, beyond: 0.5, beyondYears: 2, lacking: 1.2, lackingShare: 0.2 };
const AUTUMN = 2;
// Days to the next harvest, the start of autumn; in autumn, while it comes in, a season. Allocates nothing.
function toHarvest(t: number) {
  const doy = Math.floor(t / DAY) % YEAR_DAYS,
    season = Math.floor(doy / SEASON_DAYS);
  return season === AUTUMN
    ? SEASON_DAYS
    : season < AUTUMN
      ? AUTUMN * SEASON_DAYS - doy
      : YEAR_DAYS - doy + AUTUMN * SEASON_DAYS;
}
// Days of food a household asks for, and a lender keeps: enough to reach the next harvest, and at least HELP.askDays (a season's); in
// autumn, while the harvest comes in, a season's. From 12 days (late summer, autumn) to 36 (the start of winter).
const askDaysAt = (st: State) => Math.max(HELP.askDays, toHarvest(st.t));
// The part of a year, of 1, from time t to the harvest of the coming autumn, or, in autumn, to next year's: 1 as autumn starts, and
// falling evenly to 0 as the next one does.
function yearToHarvest(t: number) {
  const y = (t / DAY - AUTUMN * SEASON_DAYS) / YEAR_DAYS;
  return 1 - (y - Math.floor(y));
}
// ---- the food a household holds (Kim, 11 Dec 2026): the one reading of it, part by part, in rations. A rule that asks "how much food
// has this household" names the parts it means and asks foodSum; nobody else adds up the stores' fields. The parts: the threshed grain
// (seed included: a rule that holds the seed back takes Stores.reserved from it itself, at its grainWorth), the flour, the cooked meals,
// the sheaves in the barn (grain once threshed), the larder (fish, meat, butter and the like) and the fresh food not past its day.
// Every rule counts all of it (Kim, 11 Dec 2026: grain milled or standing in sheaves is the same food), with one exception: fresh food
// spoils in days, so a rule that looks a season or more ahead leaves it out.
//   FOOD_ALL      every part                 days of food and the fair's need (below), the overview, the outlook (its grain apart)
//   FOOD_LASTING  every part but the fresh   the means to marry (sim/matching), the spare for a project (sim/projectmenu)
// Allocates nothing. ----
const FOOD = { grain: 1, flour: 2, meals: 4, sheaves: 8, larder: 16, fresh: 32 } as const;
const FOOD_ALL = FOOD.grain | FOOD.flour | FOOD.meals | FOOD.sheaves | FOOD.larder | FOOD.fresh,
  FOOD_LASTING = FOOD_ALL & ~FOOD.fresh;
// The rations household hh holds in the parts named (FOOD's bits, or one of the sums above), added in FOOD's order.
// Grain is counted as the pot makes it (Kim, 11 Dec 2026: the estimate counts the flour bonus honestly): a ration a unit where the
// household can grind it (a working quern, a mill in reach: the rule `grinds`, sim/quern's), else 1 / ECON.unground, as grain cooked
// whole; the sheaves likewise, grain once threshed. Flour is a ration a unit.
Rules.declare({ id: 'grinds', owner: 'sim/foodneed', combine: 'sum', base: () => 0 });
const grindCtx: { hh: Household | null } = { hh: null }; // reused: the read allocates nothing
const grinds = (st: State, hh: Household) => ((grindCtx.hh = hh), Rules.value(st, 'grinds', grindCtx) > 0);
// What a unit of household hh's grain gives in the pot, in rations.
const grainWorth = (st: State | null, hh: Household) => (!st || grinds(st, hh) ? 1 : 1 / ECON.unground);
function foodSum(st: State, hh: Household, parts: number) {
  let n = 0;
  const g = parts & (FOOD.grain | FOOD.sheaves) ? grainWorth(st, hh) : 1;
  if (parts & FOOD.grain) n += grainOf(hh) * g;
  if (parts & FOOD.flour) n += heldOf(hh, 'flour');
  if (parts & FOOD.meals) n += heldOf(hh, 'meals');
  if (parts & FOOD.sheaves) n += sheavesOf(hh) * g;
  if (parts & FOOD.larder) n += larderFood(hh);
  if (parts & FOOD.fresh) n += st ? Pot.freshHeld(st, hh) : 0;
  return n;
}
// The food a household holds, in rations: every part of it (VB-119; read with st, for the fresh batches past their day); and in days of its
// need (Infinity with nobody to feed).
const foodHeld = (hh: Household, st: State) => foodSum(st, hh, FOOD_ALL);
function daysOfFood(st: State, hh: Household) {
  const need = dailyNeed(st, hh);
  return need > 0 ? foodHeld(hh, st) / need : Infinity;
}
// Household hh's food against the year ahead: its daily need, the food it holds, the days to the harvest, `reach` (the stores that
// reach the harvest with the seed reserve and its head's buffer) and `ample` (NEED.beyondYears of need), in rations.
function foodReach(st: State, hh: Household) {
  const need = dailyNeed(st, hh),
    held = foodHeld(hh, st),
    days = toHarvest(st.t);
  const reach = reserved(st, hh, 'grain') * grainWorth(st, hh) + (days + bufferOf(st, hh.holder)) * need;
  return { need, held, days, reach, ample: Math.max(reach, NEED.beyondYears * YEAR_DAYS * need) };
}
// The food a household holds of one source of the pot, in rations (FOODS' source; dried fish 'fish'; grain at its
// grainWorth, with the sheaves and the flour, but not the peas, a source of their own).
function sourceHeld(st: State, hh: Household, source: string) {
  let s =
    source === 'grain'
      ? (grainOf(hh) - grainOf(hh, 'peas') + sheavesOf(hh)) * grainWorth(st, hh) + heldOf(hh, 'flour')
      : 0;
  for (const l of hh.larder) {
    const f = FOODS[l.kind],
      g = Goods.GOODS.get(l.kind),
      src = f ? f.source : g ? g.source : null;
    if (src === source) s += l.n;
  }
  for (const k of COUNTED) if (FOODS[k].source === source) s += heldOf(hh, k); // the larder's counted foods (salted butter)
  for (const b of hh.fresh) if (FOODS[b.food].source === source) s += b.qty; // fresh batches (VB-119), stale ones too: a read for a deal
  return s;
}
// The worth of a household's food stock from 0 to s rations: a ration is worth NEED.empty at empty stores, falling in a line to 1 at
// `reach` (stores that reach the next harvest with the reserve), 1 up to `ample` (two years' need), NEED.beyond beyond it.
function stockWorth(s: number, reach: number, ample: number) {
  if (s <= 0) return NEED.empty * s;
  if (s <= reach) return NEED.empty * s - ((NEED.empty - 1) * s * s) / (2 * reach);
  const atReach = ((NEED.empty + 1) / 2) * reach;
  return s <= ample ? atReach + (s - reach) : atReach + (ample - reach) + NEED.beyond * (s - ample);
}
// Food: the change in the stock's worth; and a food the pot lacks (its source held below a fifth of the need to the next harvest) counts
// NEED.lacking times for the part of it that fills that fifth.
Rules.contribute({
  rule: 'need',
  source: 'sim/foodneed',
  key: 'food',
  label: 'Food against the year ahead',
  tunables: ['TRAITS.acts.generosity.reserve', 'HELP.floorDays', 'NEED.empty', 'NEED.beyond', 'NEED.lacking'],
  value: (st: State, c: NeedCtx) => {
    if (!c.good) throw new Error('need of food read without a good');
    const units = c.n * c.good.quantum * c.good.rations;
    if (units === 0) return 0;
    if (!c.hh) throw new Error('need of food read without a household');
    const hh = c.hh,
      r = c.good.id === 'grain' ? units * grainWorth(st, hh) : units, // the grain dealt weighed as the grain held
      { need, held, days, reach, ample } = foodReach(st, hh);
    if (!(need > 0)) return NEED.beyond * r;
    const worth = stockWorth(held + r, reach, ample) - stockWorth(held, reach, ample);
    if (c.good.source === null) return worth;
    const fifth = NEED.lackingShare * days * need,
      src = sourceHeld(st, hh, c.good.source);
    const lo = Math.max(0, Math.min(src, src + r)),
      hi = Math.min(fifth, Math.max(src, src + r)),
      filled = Math.max(0, hi - lo);
    return worth * (1 + ((NEED.lacking - 1) * filled) / Math.abs(r));
  },
});
export {
  NEED,
  FOOD,
  FOOD_ALL,
  FOOD_LASTING,
  foodSum,
  grainWorth,
  toHarvest,
  askDaysAt,
  yearToHarvest,
  foodHeld,
  foodReach,
  daysOfFood,
  stockWorth,
};

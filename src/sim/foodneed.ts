// @sys sim/foodneed [material]: how a household values food in exchange, given its stores and the time until harvest
import type { Household, State } from '../types.ts';
import { FOODS, DAY, YEAR_DAYS, SEASON_DAYS } from './rules.ts';
import * as Rules from './registry.ts';
import { bufferOf } from './traits.ts';
import * as Goods from './goods.ts';
import { larderOf } from './larder.ts';
import { grainOf, reserved } from './stores.ts';
import * as Pot from './pot.ts';
import { dailyNeed } from './hunger.ts';

// ---- need (VB-299; design.md, The fair: Need; target-v2 5.1): what a quantity of a good is worth to the household taking it now, in rations of
// its welfare; the sum of each good's term, by the module that knows the need (food here, animals sim/byre, tar and ale sim/exchange). The
// context is {hh, good (a good of sim/goods), n (quanta; below 0, what giving them up costs), kept (rations' worth of keeping goods it
// holds to pass on)}; sim/exchange's needValue reads it. A term allocates nothing. ----
// The context of need: the household taking (null between reads), the good (of sim/goods), the quanta, the keeping goods' worth held.
export type NeedCtx = { hh: Household | null; good: Goods.Good | null; n: number; kept: number };
Rules.declare({ id: 'need', owner: 'sim/foodneed', combine: 'sum', base: () => 0 });
const NEED = { empty: 3, beyond: 0.5, beyondYears: 2, lacking: 1.2, lackingShare: 0.2 };
const AUTUMN = 2;
// Days to the next harvest, the start of autumn; in autumn, while it comes in, a season (as help's askDaysAt). Allocates nothing.
function toHarvest(t: number) {
  const doy = Math.floor(t / DAY) % YEAR_DAYS,
    season = Math.floor(doy / SEASON_DAYS);
  return season === AUTUMN
    ? SEASON_DAYS
    : season < AUTUMN
      ? AUTUMN * SEASON_DAYS - doy
      : YEAR_DAYS - doy + AUTUMN * SEASON_DAYS;
}
// The food a household holds, in rations: its grain and flour, its larder and its fresh food (VB-119; read with st, for the batches past their day);
// and in days of its need (Infinity with nobody to feed).
const foodHeld = (hh: Household, st: State) =>
  grainOf(hh) + (hh.flour || 0) + larderOf(hh) + (st && hh.fresh.length ? Pot.freshHeld(st, hh) : 0);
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
  const reach = reserved(st, hh, 'grain') + (days + bufferOf(st, hh.holder)) * need;
  return { need, held, days, reach, ample: Math.max(reach, NEED.beyondYears * YEAR_DAYS * need) };
}
// The food a household holds of one source of the pot (FOODS' source; dried fish 'fish').
function sourceHeld(st: State, hh: Household, source: string) {
  let s = source === 'grain' ? grainOf(hh) + hh.flour : 0;
  for (const l of hh.larder) {
    const f = FOODS[l.kind],
      g = Goods.GOODS.get(l.kind),
      src = f ? f.source : g ? g.source : null;
    if (src === source) s += l.n;
  }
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
    const r = c.n * c.good.quantum * c.good.rations;
    if (r === 0) return 0;
    if (!c.hh) throw new Error('need of food read without a household');
    const hh = c.hh,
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
export { NEED, toHarvest, foodHeld, foodReach, daysOfFood, stockWorth };

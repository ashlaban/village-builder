// @sys sim/deal [agency]: one yes or no for every offer that moves goods (Kim, 13 Dec 2026: every deal is an offer; acceptance in days
// of survival): a side takes a deal when it keeps its floor and what it gets, less what it gives, plus its allowance toward the other
// side is not below zero (target-v2 5.1: need decides acceptance, customary worth decides value and books the residual). Each term is
// in days of survival of the side's household: rations of its welfare (the rule `need`, sim/foodneed's stock curve, summed with the other
// goods' terms) over its daily need, as sim/value counts a day. A basis that values its goods otherwise says so (`value`): a gift is
// weighed at its customary worth (its size), hours hired at what the taker pays (sim/smith's thread, to come). Reads only.
// The shape is a deal's, below the offer (Kim: prepare for a deal record later): two sides, each giving lots of goods, so the fair's
// swap, a gift (nothing back), an ask, a loan and a sale at the door read one check.
import type { Household, State } from '../types.ts';
import { dailyNeed } from './hunger.ts';
import type { NeedCtx } from './foodneed.ts';
import * as Rules from './registry.ts';
import * as Goods from './goods.ts';
import * as Norms from './norms.ts';

const TOLERANCE = 1e-9;

// A lot of a deal: n units of a good (quanta at the fair, rations of grain in a gift). kept, for a lot taken: the customary worth of the
// keeping goods the taker already holds to pass on (needValue, below).
export type DealLot = { good: string; n: number; kept?: number };
// How a basis values a side's lots in rations of its welfare, when not by need: (st, hh, lot, sign) => rations, sign -1 for a lot given
// (a cost, returned below zero) and +1 for one taken.
export type LotValue = (st: State, hh: Household, lot: DealLot, sign: 1 | -1) => number;
// One side's weighing: the household it answers for; what it gives and what it gets; its allowance toward the other side in rations
// (the basis's rule: `allowance` for a gift or an ask, `dealAllowance` for a swap; 0 for none); whether its floor holds (the basis knows
// what the floor counts: the store, or a dealer's load beside it); and the basis's own value, if any.
export type Side = {
  hh: Household;
  gives: readonly DealLot[];
  gets: readonly DealLot[];
  allowance: number;
  floorOk: boolean;
  value?: LotValue;
};
// The verdict: gain and allowance in days of survival, floorOk, and accept (floorOk and gain + allowance not below zero).
export type Verdict = { gain: number; allowance: number; floorOk: boolean; accept: boolean };

// A keeping good is worth its customary worth to a taker with no need of it, for the quanta that keep what it holds to pass on within
// KEEPING.cap rations' worth (design.md, The fair, Keeping goods: 100, Kim 12 Dec 2026; was 30: the fair's worth a household +35%).
const KEEPING = { cap: 100 };
const needCtx: NeedCtx = {
  hh: null,
  good: null,
  n: 0,
  kept: 0,
}; // reused, so needValue allocates nothing
// What n quanta of a good are worth to household hh now, in rations of its welfare (n below 0: what giving them up costs it, as a negative);
// kept: the customary worth of the keeping goods it already holds to pass on. The greater of its need and, taking a keeping good, its
// worth as one.
function needValue(st: State, hh: Household, good: string, n: number, kept = 0) {
  const g = Goods.goodOf(good);
  needCtx.hh = hh;
  needCtx.good = g;
  needCtx.n = n;
  needCtx.kept = kept;
  const v = Rules.value(st, 'need', needCtx);
  needCtx.hh = null;
  if (!(n > 0) || !g.keeping) return v;
  const worth = Norms.norm('worth', good),
    keep = Math.min(n, Math.floor((KEEPING.cap - kept) / worth + 1e-9));
  return keep > 0 ? Math.max(v, keep * worth) : v;
}
// A lot's worth by need, the default
const byNeed: LotValue = (st, hh, lot, sign) => needValue(st, hh, lot.good, sign * lot.n, lot.kept ?? 0);

// The days of survival r rations of welfare are to household hh: over its daily need (one ration a day for a household with nobody to
// feed, so a store's own deal still reads in rations).
function daysOf(st: State, hh: Household, r: number) {
  const need = dailyNeed(st, hh);
  return need > 0 ? r / need : r;
}
// How side s weighs a deal (allocates nothing but its verdict).
function weigh(st: State, s: Side): Verdict {
  const v = s.value ?? byNeed;
  let r = 0;
  for (const lot of s.gets) r += v(st, s.hh, lot, 1);
  for (const lot of s.gives) r += v(st, s.hh, lot, -1);
  const gain = daysOf(st, s.hh, r),
    allowance = daysOf(st, s.hh, s.allowance);
  return { gain, allowance, floorOk: s.floorOk, accept: s.floorOk && gain + allowance >= -TOLERANCE };
}

export { weigh, daysOf, byNeed, needValue, KEEPING, TOLERANCE };

// @sys sim/needs [agency]: the head's order of its household's needs (pawn controller step 4; Kim, 3 Dec: design.md, One planning interface
import type { State } from '../types.ts';
import { NEEDS, TIERS } from './targets.ts';
import { supplyOutlook, FRAME } from './outlook.ts';
import * as Traits from './traits.ts';
import { onNeedWeight } from './day.ts';
import type { Household, Job } from '../types.ts';
// for heads and the player): the head fills the lowest tier that is not met, its shortest need first, as it reckons them. How long a
// need lasts is the head's own estimate, its supply outlook (sim/outlook: the centre and the range its skill gives); where on that range
// the head reads is its caution, from its traits. Read only, for the page and for the steps that choose by it (the order of the day).

// @tunable CAUTION (Proposed, 3 Dec: Kim, the trait mapping a start to tune): where on its doubt a head reads how long a supply lasts,
// from its likeliest (0) to its worst (1): `base` plus `generosity` times (its generosity less a half), a reserve-minded head reading
// lower (VB-520: generosity holds the household's reserve). Within [0, 1].
const CAUTION = Object.freeze({ base: 0.5, generosity: 0.8 });
// The supply of the outlook each need is read by (food, warmth and fodder); the others are met by their targets (sim/targets ordersView).
const SUPPLY: Readonly<Record<string, 'food' | 'fuel' | 'hay'>> = Object.freeze({
  food: 'food',
  warmth: 'fuel',
  fodder: 'hay',
});
// The caution of household hid's head (CAUTION), a half with no head.
function cautionOf(st: State, head: number | null) {
  if (head === null || !st.pawns[head]) return CAUTION.base;
  const g = Traits.of(st, head, 'generosity');
  return Math.min(1, Math.max(0, CAUTION.base + CAUTION.generosity * (g - 0.5)));
}
export type NeedRow = {
  need: string;
  tier: string;
  // seasons the head reckons the need lasts (0 to FRAME), read at its caution between its likeliest and its worst; null where no
  // outlook reads it (a need met by its targets) or nothing needs it
  held: number | null;
  lo: number | null;
  mid: number | null;
  met: boolean | null; // lasts the frame by the head's reading; null where unread
};
// Household hid's needs in the order its head fills them: the unmet ones by tier (survival first), the shortest first within a tier;
// then the met ones, and last those no outlook reads, each in NEEDS' order. Null with no outlook yet (before the first review).
function needOrder(st: State, hid: number): NeedRow[] | null {
  const O = supplyOutlook(st, hid);
  if (!O) return null;
  const k = cautionOf(st, O.head ?? null),
    rows: NeedRow[] = [];
  for (const [need, N] of Object.entries(NEEDS)) {
    const sup = SUPPLY[need],
      s = sup ? O[sup] : null,
      read = !!s && s.state !== 'none';
    const held = read ? Math.round((s.mid - k * (s.mid - s.lo)) * 100) / 100 : null;
    rows.push({
      need,
      tier: TIERS[N.tier],
      held,
      lo: read ? s.lo : null,
      mid: read ? s.mid : null,
      met: held === null ? null : held >= FRAME,
    });
  }
  const rank = (r: NeedRow) => (r.met === false ? 0 : r.met === true ? 1 : 2);
  return rows
    .map((r, i) => ({ r, i }))
    .sort(
      (a, b) =>
        rank(a.r) - rank(b.r) ||
        (rank(a.r) === 0
          ? TIERS.indexOf(a.r.tier) - TIERS.indexOf(b.r.tier) || (a.r.held ?? 0) - (b.r.held ?? 0)
          : 0) ||
        a.i - b.i,
    )
    .map((x) => x.r);
}
// @tunable KIND_NEED (Proposed, 4 Dec: a start, to refine with Kim): the need each job kind's work serves, for the order of the day;
//   a kind not named serves none here (building, crafts, upkeep: their own targets order them).
const KIND_NEED: Readonly<Record<string, string>> = Object.freeze({
  ...Object.fromEntries(
    [
      'plow',
      'sow',
      'reap',
      'haul',
      'thresh',
      'leftGrain',
      'fish',
      'gather',
      'hunt',
      'rackfish',
      'dry',
      'milk',
      'slaughter',
    ].map((k) => [k, 'food']),
  ),
  ...Object.fromEntries(['cook', 'grind', 'millgrain', 'grindAtMill', 'salt'].map((k) => [k, 'food'])),
  ...Object.fromEntries(['wood', 'firewood', 'cutpile'].map((k) => [k, 'warmth'])),
  ...Object.fromEntries(['mow', 'hay', 'leftHay'].map((k) => [k, 'fodder'])),
  brew: 'drink',
});
// @tunable NEED_WEIGHT (Proposed, 4 Dec): how much the head's order of needs weighs in the day: a task serving a need the head reckons
// short has its fit times 1 + `short` × the share of the frame the need falls short (sim/day byNeeds); 0 leaves the day as it was.
// Off (0) until Kim's call (4 Dec): at 1, populous small, 10 years, seeds 1, 3, 5, 7, 11, 13, 21, 42: living 3,281 to 3,268, deaths of
// starvation 50 to 64, hungry days 2,053 to 2,063; six seeds grew, seed 13 fell from 395 to 341 living.
const NEED_WEIGHT = { short: 0 };
// The weight of each task in household hh's day by its head's order of needs (sim/day byNeeds), or null when none is short.
function weightOf(st: State, hh: Household) {
  if (!NEED_WEIGHT.short) return null;
  const order = needOrder(st, hh.id);
  if (!order) return null;
  const short = new Map<string, number>();
  for (const r of order) if (r.met === false && r.held !== null) short.set(r.need, Math.max(0, 1 - r.held / FRAME));
  if (!short.size) return null;
  return (j: Job) => {
    const n = KIND_NEED[j.kind];
    const s = n === undefined ? undefined : short.get(n);
    return s === undefined ? 1 : 1 + NEED_WEIGHT.short * s;
  };
}
onNeedWeight(weightOf);
const X_PAGE = ['needOrder'] as const;
export { CAUTION, KIND_NEED, NEED_WEIGHT, needOrder, cautionOf, weightOf, X_PAGE as PAGE };

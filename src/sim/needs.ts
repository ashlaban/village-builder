// @sys sim/needs [agency]: the head's order of its household's needs (pawn controller step 4; Kim, 3 Dec: design.md, One planning interface
import type { State } from '../types.ts';
import { NEEDS, TIERS } from './targets.ts';
import { supplyOutlook, FRAME } from './outlook.ts';
import * as Traits from './traits.ts';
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
const X_PAGE = ['needOrder'];
export { CAUTION, needOrder, cautionOf, X_PAGE as PAGE };

// @sys sim/living [material]: how a pawn lives, and the level its health heals to: its food, its water, the room in its house, its clothes and
// the warmth of its hearth. A well kept person mends to 100; one who lives poorly mends only so far, and works the slower for it.
// Design: design.md, People (Health). Kim, 4 Dec 2026: food has long-term effects on health, uncooked below cooked below varied cooked;
// 2 Jan 2027: health follows how people live.
import type { Household, State, Pawn } from '../types.ts';
import * as Rules from './registry.ts';
import * as Water from './water.ts';
import * as Dress from './dress.ts';
import { crowded, roomOf } from './house.ts';

// @tunable LIVING (Proposed, starting values; Kim, 2 Jan 2027: health follows how people live): the share of its health a pawn lives
//   without, by what it lacks: fare, by the day's food (sim/hunger fareOf): plain, cooked of one food or with no pot and clay crockery to
//   make it varied, and uncooked; short, going wholly hungry; water, no good water at the farm; crowd, for each share of the household the
//   house has no room for; rags, clothes worn to nothing; cold, a hearth without wood the winter through. days: the days in which its
//   level goes the most of the way to where it lives now (a twelfth of what is left each day: a season).
const LIVING = { plain: 0.15, uncooked: 0.25, short: 0.3, water: 0.1, crowd: 0.3, rags: 0.1, cold: 0.2, days: 12 };
declare module '../types.ts' {
  interface Pawn {
    level?: number;
  }
  interface Household {
    fare?: number;
  }
}
// @state pawn.level: the level, 0 to 100, its health heals to; absent, 100: a newborn's and a settler's, until its first day's meal at
//   a farm. Each day at home it goes a share of the way to what it lives by (settle). Away it stands still. Written only here.
// @notstock household.fare: how good the day's food was, no quantity
// @state household.fare: what the last day's food was, 0 (varied and cooked) to LIVING.uncooked, the day's rations weighed. Written only here.
type Lives = { p: Pawn; hh: Household };
const LEVEL = 'health.level';
Rules.declare<Lives>({ id: LEVEL, owner: 'sim/living', combine: 'product', base: () => 100 });
// What lacks: the share of its health a pawn lives without, 0 to 1; told in the panel by its label
const lacks = (
  key: string,
  label: string,
  tunables: string[],
  lack: (st: State, c: Lives) => number,
  note?: (st: State, c: Lives) => string,
) =>
  Rules.contribute<Lives>({
    rule: LEVEL,
    source: 'sim/living',
    key,
    label,
    tunables: tunables.map((k) => `LIVING.${k}`),
    range: [0, 1],
    value: (st, c) => 1 - lack(st, c),
    note,
  });
lacks(
  'fare',
  'Plain food',
  ['plain', 'uncooked'],
  (_st, { hh }) => hh.fare ?? 0,
  (_st, { hh }) => ((hh.fare ?? 0) > LIVING.plain ? 'Uncooked food' : 'Plain food'),
);
lacks('short', 'Hunger', ['short'], (_st, { p }) => LIVING.short * p.hunger);
lacks('water', 'Poor water', ['water'], (st, { hh }) =>
  hh.farmstead === null ? 0 : LIVING.water * Water.wanting(st, st.farmsteads[hh.farmstead]),
);
lacks('crowd', 'A crowded house', ['crowd'], (st, { hh }) =>
  crowded(st, hh) ? LIVING.crowd * (1 - roomOf(st.farmsteads[hh.farmstead!]) / hh.members.length) : 0,
);
// no step at rags: from the day the clothes want renewing (DRESS.mend) to nothing left of them
lacks(
  'rags',
  'Worn clothes',
  ['rags'],
  (st, { p }) => LIVING.rags * Math.max(0, 1 - Dress.worth(st, p) / Dress.DRESS.mend),
);
// A cold house is sim/hunger's to tell (household.cold)

// Where the health of pawn p of household hh would settle, living as it does now
const aimOf = (st: State, p: Pawn, hh: Household) => Rules.value(st, LEVEL, { p, hh });
// The level pawn p's health heals to now
const levelOf = (p: Pawn) => p.level ?? 100;
// The day's food of household hh told: `cooked` and `uncooked` rations of it, and whether the cooked was varied
function eats(hh: Household, cooked: number, uncooked: number, varied: boolean) {
  const all = cooked + uncooked;
  if (all > 0) hh.fare = ((varied ? 0 : LIVING.plain) * cooked + LIVING.uncooked * uncooked) / all;
}
// A day at home of pawn p in household hh: its level goes a day's share of the way to where it lives now
function settle(st: State, p: Pawn, hh: Household) {
  const aim = aimOf(st, p, hh);
  p.level = levelOf(p) + (aim - levelOf(p)) / LIVING.days;
}
// Where pawn id's health settles and why, for its panel: {settles, parts: [{key, label, points}]}, the points taken off 100 one after
// another, so that they sum to it; null with no farm to live at
function livingView(st: State, id: number) {
  const p = st.pawns[id],
    hh = p.household === null ? null : st.households[p.household];
  if (!hh || hh.farmstead === null) return null;
  const why = Rules.explain(st, LEVEL, { p, hh });
  let left = why.base;
  const parts = why.parts.map(({ key, label, note, factor }) => {
    const points = left * (1 - factor);
    left -= points;
    return { key, label: note ?? label, points };
  });
  return { settles: why.value, parts };
}
export { LIVING, lacks, aimOf, livingView, levelOf, eats, settle };

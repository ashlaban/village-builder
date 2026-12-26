// @sys sim/chest [agency]: the chest (a trial, 26 Dec 2026): iron laid by as savings. A head with grain beyond what its house needs buys
// iron for some of it, for iron does not rot; a house short of food lets its iron go again
// Design: design.md, Goods, production and animals (Kim, 26 Dec 2026: a chest of iron and copper before silver, so that a rich farm's surplus
// has somewhere lasting to go). The chest is no store of its own: it is how much iron the head means to hold beyond its tools' and wares'
// need, one more use of iron (sim/ironwork alsoTakes), so it is ordered, smelted, bought at a door or at the fair as any iron is. A dowry
// and the shares of an inheritance count it (sim/terms) and are paid partly in it (sim/paying).
import type { Household, State } from '../types.ts';
import * as VB from '../vb.ts';
import { on } from './events.ts';
import { YEAR_DAYS } from './rules.ts';
import { dailyNeed } from './hunger.ts';
import { daysOfFood } from './foodneed.ts';
import { unplanned } from './records.ts';
import * as Iron from './ironwork.ts';
import * as Norms from './norms.ts';
import * as Spare from './spare.ts';
import * as Stores from './stores.ts';
import { fetcherOf, setAside } from './gifts.ts';

declare module '../types.ts' {
  interface Household {
    chest?: number;
  }
}
declare module './events.ts' {
  interface EventData {
    /** household `from` gives blooms of its chest to `to`, of a dowry or a share; `gave` hears how many */
    chestGiven: { from: Household; to: Household; n: number; gave: number[] };
  }
}
// @state household.chest: the blooms of iron its head means to keep laid by as savings; absent for none. Written only here.
// @notstock household.chest: a target; the iron itself is the store's
// @tunable CHEST (Proposed): years, the years of its need a household keeps in grain beyond the next harvest before it lays iron by;
//   step, the most blooms it means to add in a season; low, the days of food under which it lets its iron go (it is then sold as any
//   spare iron is, at its door and at the fair)
const CHEST = { years: 0.5, step: 3, low: 45 };
const GOOD = 'metal/iron';
const price = () => Norms.norm('worth', GOOD);
VB.counter('chestLaid', 'Blooms heads meant to add to their chests (sim/chest)');
VB.counter('chestOpened', 'Blooms heads let go of, short of food (sim/chest)');

Iron.alsoTakes({ blooms: (st: State, hh: Household) => hh.chest ?? 0, worth: price });

// Once a season, the head weighs its grain: more than it needs, it means to lay by some iron; short of food, it lets go what it has
function review(st: State, hh: Household) {
  if (hh.dissolved || hh.farmstead === null || hh.holder === null || unplanned(st, hh.holder)) return;
  const chest = hh.chest ?? 0;
  if (chest > 0 && daysOfFood(st, hh) < CHEST.low) {
    VB.count.chestOpened += chest;
    hh.chest = undefined;
    return;
  }
  const surplus = Spare.spare(st, hh, 'lend') - CHEST.years * YEAR_DAYS * dailyNeed(st, hh),
    can = Math.min(CHEST.step, Math.floor(surplus / price())),
    has = Math.max(0, Stores.heldOf(hh, GOOD) - Iron.mendingKept(st, hh));
  if (can >= 1) {
    // (what it still waits for is not asked for twice)
    const next = Math.max(chest, Math.floor(Math.min(chest, has)) + can);
    VB.count.chestLaid += next - chest;
    hh.chest = next;
  } else if (has < chest) hh.chest = Math.floor(has) || undefined; // used up meanwhile, with no grain to buy it back
}
VB.reviewStage({
  at: 152,
  owner: 'sim/chest',
  on: ['season'],
  note: 'iron laid by for grain beyond the need, or let go when short of food',
  run: (st, d) => {
    if (d.plan.holder.type === 'household') review(st, st.households[d.plan.holder.id]);
  },
});
const keep = (hh: Household, n: number) => {
  hh.chest = (hh.chest ?? 0) + n || undefined;
};
// n blooms of `from`'s chest given to `to`: set aside at its house and fetched home; `to` keeps them as savings. Returns what was given.
function give(st: State, from: Household, to: Household, n: number) {
  const k = Math.min(n, from.chest ?? 0, Math.floor(Iron.freeIron(st, from) + 1e-9));
  if (!(k >= 1) || from === to || fetcherOf(st, to) < 0 || setAside(st, from, to, k, 'share', GOOD) !== true) return 0;
  keep(from, -k);
  keep(to, k);
  return k;
}
on('chestGiven', 'sim/chest', (st, d) => {
  d.gave.push(give(st, d.from, d.to, d.n));
});
export { CHEST, give };

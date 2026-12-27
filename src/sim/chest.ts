// @sys sim/chest [agency]: the chest: iron and copper laid by as savings. A head with grain beyond what its house needs buys metal for some
// of it, for metal does not rot; a house short of food lets its metal go again
// Design: design.md, Goods, production and animals (Kim, 26 Dec 2026: a chest of iron and copper before silver, so that a rich farm's surplus
// has somewhere lasting to go; 27 Dec 2026: iron for tools comes first). The chest is no store of its own: it is how much metal the head
// means to hold beyond its household's use, a saving of the good (sim/targets savings), so it is ordered, smelted, bought at a door or at the
// fair as any metal is, after those who need it for use. A dowry and the shares of an inheritance count it (sim/terms) and are paid partly
// in it (sim/paying).
import type { Household, State } from '../types.ts';
import * as VB from '../vb.ts';
import { on } from './events.ts';
import { YEAR_DAYS } from './rules.ts';
import { dailyNeed } from './hunger.ts';
import { daysOfFood } from './foodneed.ts';
import { notLivingWhy, unplanned } from './records.ts';
import * as Asks from './asks.ts';
import * as Norms from './norms.ts';
import * as Spare from './spare.ts';
import * as Stores from './stores.ts';
import * as Targets from './targets.ts';
import * as Terms from './terms.ts';
import { fetcherOf, setAside } from './gifts.ts';
import { outFetching } from './journeys.ts';
import { issue, register } from './commands.ts';

declare module '../types.ts' {
  interface Household {
    chest?: Record<string, number>;
  }
  interface VerbArgs {
    layBy: { good: string; n: number };
  }
}
declare module './events.ts' {
  interface EventData {
    /** household `from` gives metal of its chest to `to`, worth at most `most` rations, of a dowry or a share; `gave` hears what it is worth */
    chestGiven: { from: Household; to: Household; most: number; gave: number[] };
  }
}
// @state household.chest: {[metal]: pieces its head means to keep laid by as savings}; absent for none. Written only here.
// @notstock household.chest: a target; the metal itself is the store's
// @tunable CHEST (Proposed): years, the years of its need a household keeps in grain beyond the next harvest before it lays metal by;
//   step, the most pieces it means to add in a season; low, the days of food under which it lets its metal go (it is then sold as any
//   spare metal is, at its door and at the fair)
const CHEST = { years: 0.5, step: 3, low: 45 };
const METALS = ['metal/iron', 'metal/copper'];
const price = (good: string) => Norms.norm('worth', good);
const inChest = (hh: Household, good: string) => hh.chest?.[good] ?? 0;
VB.counter('chestLaid', 'Pieces of metal heads meant to add to their chests (sim/chest)');
VB.counter('chestOpened', 'Pieces of metal heads let go of, short of food (sim/chest)');
VB.counter('chestMakers', 'Households weighed as makers of copper by a head that saves, once a season (sim/chest)');

Targets.savings(inChest);

function mean(hh: Household, good: string, n: number) {
  const chest = { ...hh.chest, [good]: n };
  if (!(n > 0)) delete chest[good];
  hh.chest = Object.keys(chest).length ? chest : undefined;
}
// What household hh holds of a metal beyond its use of it
const beyondUse = (st: State, hh: Household, good: string) =>
  Math.max(0, Stores.heldOf(hh, good) - Targets.useOf(st, hh, good));
// Whether household hh can come by a metal: iron is had everywhere (at the fair at least), copper only where it or one it deals with can
// make it, the veins being few
function comesBy(st: State, hh: Household, good: string) {
  if (good === 'metal/iron' || Asks.canMake(st, hh, good)) return true;
  for (const v of Asks.dealsWith(st, hh))
    for (const id of st.villages[v].farmsteads) {
      const o = st.farmsteads[id].household;
      VB.count.chestMakers++;
      if (o !== null && !st.households[o].dissolved && Asks.canMake(st, st.households[o], good)) return true;
    }
  return false;
}
// layBy(target: a household, {good, n}): its head means to keep n pieces of a metal laid by, 0 to let it go (then spare, as any metal is)
register('layBy', {
  name: 'Lay metal by',
  does: 'Say how much iron or copper the household keeps as savings.',
  check: (st: State, c) => {
    const why = notLivingWhy(st, c.actor);
    if (why) return why;
    const hh = st.households[c.target],
      { good, n } = c.args ?? {};
    if (!hh || hh.dissolved || hh.holder !== c.actor) return 'only the head of the household lays by for it';
    if (!METALS.includes(good)) return 'only iron and copper are laid by';
    return Number.isInteger(n) && n >= 0 ? null : 'say how many pieces to keep (n)';
  },
  run: (st: State, c) => {
    const hh = st.households[c.target],
      more = c.args.n - inChest(hh, c.args.good);
    if (more > 0) {
      VB.count.chestLaid += more;
    } else {
      VB.count.chestOpened += -more;
    }
    mean(hh, c.args.good, c.args.n);
  },
});
const layBy = (st: State, hh: Household, good: string, n: number) =>
  issue(st, { actor: hh.holder!, verb: 'layBy', target: hh.id, args: { good, n }, source: 'planner' });
// Once a season, the head weighs its grain: more than it needs, it means to lay by some metal, the one it has least of by worth of those
// it does not still wait for; short of food, it lets go what it has
function review(st: State, hh: Household) {
  if (hh.dissolved || hh.farmstead === null || hh.holder === null || unplanned(st, hh.holder)) return;
  if (hh.chest && daysOfFood(st, hh) < CHEST.low) {
    for (const good in hh.chest) layBy(st, hh, good, 0);
    return;
  }
  const surplus = Spare.spare(st, hh, 'lend') - CHEST.years * YEAR_DAYS * dailyNeed(st, hh);
  if (surplus < price('metal/iron')) {
    // used up meanwhile, with no grain to buy it back
    // (what it was given and has gone to fetch is still its own)
    if (outFetching(st, hh)) return;
    for (const good in hh.chest) {
      const has = Math.floor(beyondUse(st, hh, good) + 1e-9);
      if (has < inChest(hh, good)) layBy(st, hh, good, has);
    }
    return;
  }
  const waited = (good: string) => Math.max(0, inChest(hh, good) - beyondUse(st, hh, good)) * price(good),
    waits = METALS.reduce((n, good) => n + waited(good), 0),
    byWorth = [...METALS].sort((a, b) => inChest(hh, a) * price(a) - inChest(hh, b) * price(b));
  for (const good of byWorth) {
    const can = Math.min(CHEST.step, Math.floor((surplus - waits + waited(good)) / price(good))),
      had = inChest(hh, good),
      // (what it still waits for is not asked for twice)
      next = Math.floor(Math.min(had, beyondUse(st, hh, good)) + 1e-9) + can;
    if (can < 1 || next <= had || !comesBy(st, hh, good)) continue;
    layBy(st, hh, good, next);
    return;
  }
}
VB.reviewStage({
  at: 152,
  owner: 'sim/chest',
  on: ['season'],
  note: 'metal laid by for grain beyond the need, or let go when short of food',
  run: (st, d) => {
    if (d.plan.holder.type === 'household') review(st, st.households[d.plan.holder.id]);
  },
});
// Up to n rations' worth of `from`'s chest given to `to`, in whole pieces: set aside at its house and fetched home; `to` keeps them as
// savings. Returns what was given, in rations.
function give(st: State, from: Household, to: Household, n: number) {
  if (!from.chest || from === to || fetcherOf(st, to) < 0) return 0;
  const { lots } = Terms.chestLots(from, n);
  let gave = 0;
  for (const good in lots) {
    const k = Math.min(lots[good], Math.floor(Stores.heldOf(from, good) - Targets.heldFor(st, from, good) + 1e-9));
    if (!(k >= 1) || setAside(st, from, to, k, { kind: 'share', good }) !== true) continue;
    mean(from, good, inChest(from, good) - k);
    mean(to, good, inChest(to, good) + k);
    gave += k * price(good);
  }
  return gave;
}
on('chestGiven', 'sim/chest', (st, d) => {
  d.gave.push(give(st, d.from, d.to, d.most));
});
export { CHEST, give };

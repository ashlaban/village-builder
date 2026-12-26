// @sys sim/wealth [agency]: what a household is worth, by what it is made of, its change since the year began, and its place among the farms
//   (VB-2267; Kim, 26 Dec 2026: "Show wealth and order prices"), for the portrait of its head. In rations, at custom's worth.
// It reads what the stores, the herds, the tools and the obligations hold, and writes only the year's mark.
import type { Household, State } from '../types.ts';
import * as VB from '../vb.ts';
import * as Goods from './goods.ts';
import * as Norms from './norms.ts';
import * as Obligations from './obligations.ts';
import { capitalOf } from './farmdue.ts';
import * as Stores from './stores.ts';
import * as Toolset from './toolset.ts';
import { worthLeft } from './enforcement.ts';
import { FOOD, foodSum } from './foodneed.ts';
import { movableWorth } from './terms.ts';
import { cal, YEAR } from './rules.ts';

declare module '../types.ts' {
  interface Household {
    worthAt?: { year: number; n: number };
  }
}
// @state household.worthAt: {year, n}: what the household was worth, in rations, on the first midnight it was seen in the calendar year
//   `year`; absent before its first. Written only here.
// @notstock household.worthAt: a reckoning, no quantity of a good
VB.counter(
  'wealthWalk',
  'Households whose worth is reckoned, all of them once a year and for a place among them (sim/wealth)',
);

// What a household's worth is made of. Land and buildings are left out: custom has no worth for them. A debt owed to it counts until it is
// past due (`late`, told apart: most of those are never paid in full); what it owes counts whole.
const FROM = ['food', 'animals', 'goods', 'tools', 'lent', 'owes'] as const;
type From = (typeof FROM)[number];
const LARDER = FOOD.flour | FOOD.meals | FOOD.sheaves | FOOD.larder;

// The worth of n of a good, in rations: a food its rations, any other good custom's worth of it (none: 0)
const isFood = (good: string) => Goods.isGrain(good) || good in Goods.FOODS || good === 'flour' || good === 'meals';
const worthOf = (good: string, n: number) =>
  isFood(good) ? n : (n / (Goods.goodOf(good)?.quantum ?? 1)) * (Norms.norm('worth', good) ?? 0);
function goodsWorth(hh: Household) {
  let n = 0;
  for (const [good, held] of Stores.heldGoods(hh)) {
    if (isFood(good) || Norms.norm('worth', good) === undefined) continue;
    const by = Stores.gradesOf(hh, good);
    if (by) by.forEach((k, grade) => (n += worthOf(good, k) * Norms.norm('workmanship', grade)));
    else n += worthOf(good, held);
  }
  return n;
}
const toolsWorth = (hh: Household) =>
  Toolset.KIT.reduce(
    (n, t) =>
      n +
      Toolset.condition(hh, t) * Norms.norm('worth', `tool/${t}`) * Norms.norm('workmanship', Toolset.gradeOf(hh, t)),
    0,
  );
function debts(st: State, hh: Household) {
  const party = { type: 'household' as const, id: hh.id },
    of = (as: 'debtor' | 'creditor') =>
      Obligations.due(st, party, as).filter((o) => (o.kind === 'loan' || o.kind === 'rent') && Obligations.isLive(o)),
    sum = (list: ReturnType<typeof of>) => list.reduce((n, o) => n + worthLeft(o), 0),
    late = (o: { status: string }) => o.status === 'overdue' || o.status === 'defaulted',
    owed = of('creditor');
  const { owned, borne } = capitalOf(st, hh); // the yearly dues it owns and bears (sim/farmdue)
  return {
    lent: sum(owed.filter((o) => !late(o))) + owned,
    late: sum(owed.filter(late)),
    owes: -sum(of('debtor')) - borne,
  };
}
// Household hh's worth: {total, from (each part, in FROM's order), late (owed to it and past due, not counted)}
function worth(st: State, hh: Household) {
  VB.count.wealthWalk++;
  const { late, ...due } = debts(st, hh),
    parts: Record<From, number> = {
      food: Stores.grainOf(hh) + foodSum(st, hh, LARDER),
      animals: movableWorth(st, hh) - Stores.grainOf(hh),
      goods: goodsWorth(hh),
      tools: toolsWorth(hh),
      ...due,
    },
    from = FROM.map((k) => ({ k, v: parts[k] }));
  return { total: from.reduce((n, x) => n + x.v, 0), from, late };
}
const headed = (st: State, id: number) => {
  const hh = st.households[id];
  return hh && !hh.dissolved && hh.farmstead !== null && hh.holder !== null ? hh : null;
};
// The first midnight of a calendar year, and a new household's first: what it is worth is marked, for the change over the year
function markWorth(st: State) {
  const year = cal(st.t).year;
  for (const id of st.liveHouseholds ?? []) {
    const hh = headed(st, id);
    if (hh && hh.worthAt?.year !== year) hh.worthAt = { year, n: worth(st, hh).total };
  }
}
// The household pawn id is the head of as the player reads its worth: worth() with `year`, since the year began (null before its first
// mark): the change, the grain its sales brought home, and what spoiled of its goods in the store and lying out. Null for one who heads
// none. It only reads.
function wealthOf(st: State, id: number) {
  const p = st.pawns[id],
    hh = p.household === null ? null : headed(st, p.household);
  if (!hh || hh.holder !== id) return null;
  const now = worth(st, hh),
    at = hh.worthAt;
  if (!at) return { ...now, year: null };
  const sold = Stores.broughtIn(hh, 'sale', (at.year - 1) * YEAR).reduce(
      (n, e) => n + (Goods.isGrain(e.good) ? e.n : 0),
      0,
    ),
    spoiled = Stores.yearTotals(hh, at.year, 'spoilage', 'lying').reduce((n, x) => n - worthOf(x.good, x.n), 0);
  return { ...now, year: { change: now.total - at.n, sold, spoiled } };
}
// That household's place by worth among the farms of its village and of the whole map: [place, of how many] each. It reckons every
// household's worth, so the page asks only while it is shown.
function wealthPlace(st: State, id: number) {
  const mine = st.households[st.pawns[id].household as number],
    home = st.farmsteads[mine.farmstead as number].village,
    total = worth(st, mine).total;
  let near = 0,
    all = 0,
    nearAbove = 0,
    above = 0;
  for (const h of st.liveHouseholds ?? []) {
    const hh = headed(st, h);
    if (!hh) continue;
    const here = st.farmsteads[hh.farmstead as number].village === home ? 1 : 0,
      more = hh !== mine && worth(st, hh).total > total + 1e-9 ? 1 : 0;
    near += here;
    all++;
    nearAbove += here * more;
    above += more;
  }
  return { village: [nearAbove + 1, near], all: [above + 1, all] };
}
const X_PAGE = ['wealthOf', 'wealthPlace'] as const;
export { X_PAGE as PAGE, markWorth, wealthOf, wealthPlace };

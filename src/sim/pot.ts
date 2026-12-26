// @sys sim/pot [material]: fresh food (fish, gathered food) held in batches by the day it came in and lost past its shelf life when the store is next
import type { Household, State } from '../types.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import { DAY, FISH, ECON, SEASON_DAYS, HEALTH, cal } from './rules.ts';
import { CROPS } from './crops.ts';
import { log, atFarm } from './records.ts';
import { keepsDays, FOODS } from './goods.ts';
import * as Stores from './stores.ts';
// The household fields this module owns, declared beside their code (the shared record is src/types.ts's Household; TypeScript merges them).
declare module '../types.ts' {
  interface Household {
    seedSeason: number;
    fresh: any[];
  }
}
// touched; the pot, where the cook makes the coming day's meals from fresh food, dried fish and grain, and a pot of several foods goes further
// Design: design.md, Economy and jobs (Goods and the farming year: Mixed meals, Meals); VB-119 (Kim, 30 Oct, 10 and 11 Nov). Beside sim/stores,
// whose operations it moves food with (record, put, take, takeSpare, cookLarder), as sim/dig: the stores module is at the lint's size.
// VB-388 (Kim, 12 Nov): the cook cooks the seed a short household would eat; fishing for the pot waits while fresh fish covers two days.
// VB-009: flour from the quern (sim/quern) goes in before grain, at 1:1; grain cooked unground gives 1 / ECON.unground a ration (FOODS).

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/pot', {
  seedEaten: { keep: 'generation' },
});

const { record, put, take, takeSpare, cookLarder, reserved, grainOf, mealsFrom } = Stores;
// ---- fresh food (FOODS held 'fresh': fish, gathered food): batches {food, day (the game day it came in), qty (units)}, oldest first.
// A batch older than its food's keeps is lost; nothing walks the households to spoil them: a batch's loss is read from its day when the
// household's fresh store is next touched (settle: the catch, the pot, the meal; Rules for cost, 3), and freshHeld reads a stale batch as
// gone before then. A day's trips merge into one batch, so a food holds at most its keeping's days and one batches. ----
// @state household.fresh: the household's fresh food, a list of batches by day (each a food, its day and its amount in units); written only here.
// A batch of fresh food: its food, the game day it came in, and its amount in units.
type Batch = { food: string; day: number; qty: number };
const today = (st: State) => Math.floor(st.t / DAY);
const stale = (st: State, b: Batch) => today(st) - b.day > keepsDays(b.food); // its food's keeping (sim/goods, VB-683)
function setFresh(hh: Household, list: Batch[]) {
  hh.fresh = list;
}
const openFresh = (hh: Household) => {
  setFresh(hh, []);
}; // an older save's household (sim/saves)
function check(st: State, hh: Household, n: number) {
  if (!Number.isFinite(n) || n < 0) throw new Error(`pot: invalid amount ${n}`);
  if (!hh || hh.dissolved || !('farmstead' in hh)) throw new Error("pot: fresh food is a living household's");
}
// Drops the batches past their shelf life, each noted as spoilage of its food.
function settle(st: State, hh: Household) {
  if (!hh.fresh.length) return;
  let lost = false;
  for (const b of hh.fresh)
    if (stale(st, b)) {
      record(st, hh, b.food, -b.qty, 'spoilage');
      lost = true;
    }
  if (lost)
    setFresh(
      hh,
      hh.fresh.filter((b) => !stale(st, b)),
    );
}
function putFresh(st: State, hh: Household, food: string, n: number, why: string) {
  check(st, hh, n);
  if (!FOODS[food] || FOODS[food].held !== 'fresh') throw new Error(`pot: ${food} is not fresh food`);
  settle(st, hh);
  if (n <= 0) return 0;
  record(st, hh, food, n, why);
  const d = today(st),
    same = hh.fresh.find((b) => b.food === food && b.day === d);
  if (same) {
    same.qty += n;
    return n;
  }
  hh.fresh.push({ food, day: d, qty: n });
  return n;
}
// Fresh food held, of one food or (food null) all, of the foods eaten uncooked only when raw; batches past their day do not count. Reads only.
function freshHeld(st: State, hh: Household, food: null | string = null, raw = false) {
  let s = 0;
  for (const b of hh.fresh)
    if ((food === null || b.food === food) && (!raw || FOODS[b.food].raw) && !stale(st, b)) s += b.qty;
  return s;
}
// Takes up to n units of fresh food, the oldest batches first (of one food, of any when food is null, of raw foods only when raw);
// returns {food: n} taken, adding to `into` when given.
function takeFresh(
  st: State,
  hh: Household,
  n: number,
  why: string,
  food: null | string = null,
  raw = false,
  into: Record<string, number> = {},
) {
  check(st, hh, n);
  settle(st, hh);
  let left = n;
  for (const b of hh.fresh) {
    if (left <= 1e-12) break;
    if ((food !== null && b.food !== food) || (raw && !FOODS[b.food].raw)) continue;
    const k = Math.min(b.qty, left);
    b.qty -= k;
    left -= k;
    record(st, hh, b.food, -k, why);
    into[b.food] = (into[b.food] || 0) + k;
  }
  if (hh.fresh.some((b) => b.qty <= 1e-9))
    setFresh(
      hh,
      hh.fresh.filter((b) => b.qty > 1e-9),
    );
  return into;
}
// Fishing for the pot waits while the fresh fish held covers FISH_WAIT days of the pot (VB-388): `need` is the household's day.
const FISH_WAIT = 2;
const fishCovered = (st: State, hh: Household, need: number) =>
  hh.fresh.length > 0 && freshHeld(st, hh, 'fish') >= FISH_WAIT * need;
// ---- the pot (design.md, Meals): the cook makes up to `want` meals from the household's fresh food, what spoils first going in first,
// then dried fish (VB-300), then flour (VB-009), then grain above the seed reserve, then, for a short household, the seed (VB-388). A food is a source when
// it gives ECON.potShare of the pot's rations (grain and flour one source; fresh and dried fish one, FOODS' source); a pot of k sources
// makes 1 / ECON.pot[k] times its rations in meals.
// The cook fills the smallest pot that makes the meals wanted (a pot of 3 sources first, then 2, then 1), or, short of food, puts in all
// there is. Dried fish is kept for the months without fresh fish (winter and spring before FISH.from, the fishing season's start): only
// then does it go in, and only up to WINTER_FISH of the pot with the fresh fish in it, the most fish a pot of two sources holds with
// grain still a source; sim/drying dries that share of the winter's need (VB-388), so the store lasts the winter. ----
const WINTER_FISH = 1 - ECON.potShare;
// scratch, reused: the pot allocates little on the cook's hour
type PotScratch = { units: Record<string, number>; sources: Map<string, number> };
const POT: PotScratch = { units: {}, sources: new Map() };
function sourcesOf(units: Record<string, number>) {
  const S = POT.sources;
  S.clear();
  let total = 0;
  for (const food in units) {
    const r = mealsFrom(food, units[food]);
    total += r;
    S.set(FOODS[food].source, (S.get(FOODS[food].source) || 0) + r);
  }
  let k = 0;
  for (const r of S.values()) if (r > 0 && r >= ECON.potShare * total - 1e-9) k++;
  return k;
}
const potFactor = (k: number) => ECON.pot[Math.min(k, ECON.pot.length - 1)];
const iced = (st: State) => {
  const c = cal(st.t);
  return c.season === 3 || (c.season === 0 && c.sday < FISH.from);
};
// The fish put by for the winter: dried on the rack, or herring salted (Kim, 6 Dec); one in the pot, under dried fish's name.
const KEPT_FISH = ['dried fish', 'salt herring'];
function driedHeld(hh: Household) {
  let s = 0;
  for (const kind of KEPT_FISH) s += Stores.larderFood(hh, kind);
  return s;
}
// Fills `units` with a pot of `target` rations meant to hold `sources` sources (0: whatever there is, in order): fresh food oldest first,
// then dried fish (only up to what leaves each other source its share, of a pot of two WINTER_FISH, with
// the fresh fish in it), then peas (up to what leaves flour or grain a source), then flour, then grain (spare at most: the grain
// above the seed reserve, and the seed the cook may take). Returns the rations it could not fill. Reads only.
function fill(
  st: State,
  hh: Household,
  target: number,
  spare: number,
  dried: number,
  sources: number,
  units: Record<string, number>,
  pulses: number,
) {
  for (const k in units) delete units[k];
  let left = target;
  for (const b of hh.fresh) {
    if (left <= 1e-12) break;
    if (stale(st, b)) continue;
    const r = Math.min(mealsFrom(b.food, b.qty), left);
    units[b.food] = (units[b.food] || 0) + r / FOODS[b.food].worth;
    left -= r;
  }
  const d = Math.min(
    dried,
    left,
    sources ? Math.max(0, (1 - ECON.potShare * (sources - 1)) * target - mealsFrom('fish', units.fish || 0)) : Infinity,
  );
  if (d > 0) {
    units['dried fish'] = d / FOODS['dried fish'].worth;
    left -= d;
  }
  // pulses (peas, VB-349) are a source of their own: first, up to what leaves flour or grain a source, else after the grain
  let pu = sources ? Math.min(pulses, (left - ECON.potShare * target) / FOODS.pulses.worth) : 0;
  if (pu > 0) {
    units.pulses = pu;
    left -= mealsFrom('pulses', pu);
  } else pu = 0;
  const fl = Math.min(Stores.heldOf(hh, 'flour'), left / FOODS.flour.worth);
  if (fl > 0) {
    units.flour = fl;
    left -= mealsFrom('flour', fl);
  }
  const g = Math.min(spare - pulses, left / FOODS.grain.worth);
  if (g > 0) {
    units.grain = g;
    left -= mealsFrom('grain', g);
  }
  pu = Math.min(pulses - pu, left / FOODS.pulses.worth);
  if (pu > 0) {
    units.pulses = (units.pulses || 0) + pu;
    left -= mealsFrom('pulses', pu);
  }
  return left;
}
// Cooks the pot, with up to `seed` rations of the seed reserve after the grain above it (VB-388); returns its number of sources (0: nothing cooked).
// `waste` (VB-2216): with no cooking pot the meals are cooked improvised: they go `waste` as far and their variety counts for nothing
// (sim/pottery COOKPOT); 1: all of the food, only no variety (a pot, but wooden crockery: sim/crockery mealsGo); 0 for a pot and clay.
function pot(st: State, hh: Household, want: number, seed = 0, waste = 0) {
  check(st, hh, want);
  check(st, hh, seed);
  settle(st, hh);
  const free = Stores.aboveSeed(st, hh),
    spare = free + Math.min(seed, grainOf(hh) - free),
    peas = hh.grain.peas || 0,
    pulses = peas > 0 ? Math.min(spare, Math.max(0, peas - reserved(st, hh, Stores.grainGood('peas')))) : 0, // the peas above their seed
    dried = iced(st) ? driedHeld(hh) : 0,
    units = POT.units;
  let k = 0;
  if (want > 0 && waste > 0) {
    // improvised: one plain pot of what the meals need before the waste
    if (fill(st, hh, want / waste, spare, dried, 0, units, pulses) > 1e-9)
      fill(st, hh, Infinity, spare, dried, 0, units, pulses);
    k = sourcesOf(units);
  } else if (want > 0) {
    let done = false;
    for (let s = ECON.pot.length - 1; s >= 1 && !done; s--) {
      // the factor a pot of s sources needs; the last, a full pot of any
      const left = fill(st, hh, want * potFactor(s), spare, dried, s > 1 ? s : 0, units, pulses);
      k = sourcesOf(units);
      done = left <= 1e-9 && (s === 1 || Math.min(k, ECON.pot.length - 1) === s);
    }
    if (!done) {
      fill(st, hh, Infinity, spare, dried, 0, units, pulses);
      k = sourcesOf(units);
    } // short of food: all there is
  } else for (const f in units) delete units[f];
  let meals = 0,
    plain = 0;
  for (const food in units) {
    const n = units[food];
    if (!(n > 0)) continue;
    let got;
    if (food === 'grain') {
      got = takeSpare(st, hh, Math.min(n, Math.max(0, free - pulses)), 'cooking', undefined, 'peas');
      if (n - got > 1e-12) got += take(st, hh, 'grain', n - got, 'seedMeal', undefined, 'seedLast'); // the seed, of each crop as it is held (as sim/hunger's)
    } else if (food === 'pulses') got = take(st, hh, Stores.grainGood('peas'), n, 'cooking');
    else if (food === 'dried fish') {
      got = 0; // the kept fish: dried, then salt herring
      for (const kind of KEPT_FISH) if (n - got > 1e-12) got += cookLarder(st, hh, kind, n - got);
      plain += mealsFrom(food, got);
    } // its meals put, 1 to 1
    else if (food === 'flour') got = take(st, hh, 'flour', n, 'cooking');
    else got = takeFresh(st, hh, n, 'cooking', food)[food] || 0;
    meals += mealsFrom(food, got);
  }
  // improvised, the kept fish put 1 to 1 already bear none of the waste where the pot's other foods cannot carry it
  const add = waste > 0 ? Math.max(0, meals * waste - plain) : meals / potFactor(k) - plain;
  if (meals > plain && add > 0) put(st, hh, 'meals', add, 'cooking');
  return meals > 0 ? k : 0;
}
// Whether household hh may eat its seed (Kim, 8 Dec: the seed is the last thing eaten, only before starving): a member at home is
// near starving, health below HEALTH.seedBelow (where hunger begins to risk a life, HEALTH.riskBelow). Before that the household goes
// hungry and keeps its seed for the sowing. Read by the meal (sim/hunger feedHousehold) and its pot (seedForMeal).
function seedLast(st: State, hh: Household) {
  for (const id of hh.members) {
    const p = st.pawns[id];
    if (p.died === null && st.agents[p.id]?.away === undefined && p.health < HEALTH.seedBelow) return true;
  }
  return false;
}
// The seed the coming day's meal would eat (VB-388; as sim/hunger's feedHousehold): the grain that cooks what `want` rations lack after
// the grain above the reserve, the flour, the fresh food and the larder, at most the seed held. One sum of the larder's lots; read when
// the meal is cooked.
function seedForMeal(st: State, hh: Household, want: number) {
  const g = grainOf(hh),
    free = Stores.aboveSeed(st, hh);
  // kept for the sowing (sim/hunger seedKept, VB-1973)
  const lent =
    hh.seedLent && st.t < hh.seedLent.until ? Math.max(0, Math.min(hh.seedLent.lent - hh.seedLent.sown, g - free)) : 0;
  if (!(want > 0) || g - free - lent <= 1e-9 || !seedLast(st, hh)) return 0;
  let other = mealsFrom('grain', free) + Stores.heldOf(hh, 'flour') + (hh.fresh.length ? freshHeld(st, hh) : 0);
  other += Stores.larderFood(hh);
  return Math.max(0, Math.min(g - free - lent, (want - other) / FOODS.grain.worth)); // grain, cooked unground (VB-009)
}
// The day's pot of a household whose day needs `need` rations: the meals still missing, with the seed the meal would eat (VB-388);
// nothing where there is nothing to cook. `waste`: cooked improvised, with no pot (pot's); given as a function, asked only if it cooks.
function cookMeal(st: State, hh: Household, need: number, waste: number | (() => number) = 0) {
  if (!cookable(st, hh, need)) return 0;
  const want = Math.max(0, need - Stores.heldOf(hh, 'meals')),
    seed = seedForMeal(st, hh, want),
    k = pot(st, hh, want, seed, typeof waste === 'number' ? waste : waste());
  if (seed > 0 && grainOf(hh) < reserved(st, hh, 'grain') - 1e-9) seedTold(st, hh);
  return k;
}
// The fields the seed eaten leaves unsown, told once a season at most (VB-282; sim/hunger's meal and the cook).
function seedTold(st: State, hh: Household) {
  const season = Math.floor(st.t / (SEASON_DAYS * DAY)),
    f = st.farmsteads[hh.farmstead];
  if (hh.seedSeason === season) return;
  hh.seedSeason = season;
  const short = Math.max(0, Math.ceil((reserved(st, hh, 'grain') - grainOf(hh)) / CROPS.barley.seed - 1e-9));
  if (short)
    log(st, `${f.name} eats the seed it kept back: ${short === 1 ? 'a field' : short + ' fields'} may go unsown.`, {
      kind: 'seedEaten',
      n: short,
      ...atFarm(f),
    });
}
// Something to cook for a household whose day needs `need` rations and lacks meals: flour, grain above the seed reserve, fresh food, or
// the seed the meal would eat.
const cookable = (st: State, hh: Household, need: number) =>
  Stores.heldOf(hh, 'meals') < need &&
  (Stores.heldOf(hh, 'flour') > 0 ||
    Stores.aboveSeed(st, hh) > 0 ||
    (hh.fresh.length > 0 && freshHeld(st, hh) > 0) ||
    seedForMeal(st, hh, need - Stores.heldOf(hh, 'meals')) > 0);
// The household's spare food, in rations: grain above the seed reserve, flour, cooked meals and fresh food (fishing's and gathering's urgency).
const spareFood = (st: State, hh: Household) =>
  Stores.aboveSeed(st, hh) +
  Stores.heldOf(hh, 'flour') +
  Stores.heldOf(hh, 'meals') +
  (hh.fresh.length ? freshHeld(st, hh) : 0);
export {
  seedLast,
  FISH_WAIT,
  WINTER_FISH,
  openFresh,
  settle,
  putFresh,
  freshHeld,
  takeFresh,
  fishCovered,
  driedHeld,
  pot,
  cookMeal,
  seedTold,
  cookable,
  spareFood,
};

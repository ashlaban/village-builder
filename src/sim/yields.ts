// @sys sim/yields [material]: a head's remembered yield of each source of food (VB-767): a household's yearly tally of rations by source, booked by
import type { Household, State } from '../types.ts';
import * as VB from '../vb.ts';
import { FIELDS } from './rules.ts';
import { CROPS } from './crops.ts';
import * as Traits from './traits.ts';
// The household fields this module owns, declared beside their code (the shared record is src/types.ts's Household; TypeScript merges them).
declare module '../types.ts' {
  interface Household {
    yields?: HouseholdYields;
  }
}
// sim/stores with each food operation, closed at the head's planning day after the harvest into a ring of FIELDS.memory years a source;
// what the head expects of a source (poor and mean), how cautious it is, and what it trusts its sources other than its fields to bring
// (trusted, which sim/fieldplans' fieldsWanted takes off the food its fields must grow: VB-768).
// Design: docs/plans/VB-189.md section 5.5; principle "The future is someone's estimate" (the future is someone's estimate).

/** A household's yield memory (@state household.yields, sim/yields): rations booked by source since the last close (tally), the years kept
 * of each (ring, the latest last) and the game year of the last close (closed). */
export interface HouseholdYields {
  tally: Record<string, number>;
  ring: Record<string, number[]>;
  closed: number;
}

// The sources, and which reason books to which; days worked for others are paid as a 'wage'; a 'share' is a dowry, a portion
// or an inheritance, given once and not a year's work. What a
// household earns by dealing, goods made or work done at its forge, is booked at the deal by `dealt`, not as the grain comes home
// (VB-2218).
const SOURCES = Object.freeze(['fields', 'animals', 'fish', 'wild', 'deals', 'work', 'gifts']);
const BY_KIND: Record<string, string> = {
  harvest: 'fields',
  milk: 'animals',
  butter: 'animals',
  meat: 'animals',
  catch: 'fish',
  gathering: 'wild',
  hunt: 'wild',
  gift: 'gifts',
  share: 'gifts',
  wage: 'work', // a day's hire paid into the household (sim/hands, sim/service)
};
const FOOD_GIFT = (good: string) =>
  good === 'grain' || good === 'meals' || good === 'flour' || String(good).startsWith('grain/');
// @state household.yields: {tally: {[source]: rations >= 0} (booked since the last close; deals is net, so it may be below 0), ring:
//   {[source]: [rations a year, the latest last, at most FIELDS.memory]}, closed (the game year of the last close)}; the head's memory
//   is the farm's, kept by its heir (VB-767)
// @notstock household.yields: ledgers and statistics of what moved (sim/stores, sim/hunger)
function make(): HouseholdYields {
  const tally: Record<string, number> = {},
    ring: Record<string, number[]> = {};
  for (const s of SOURCES) {
    tally[s] = 0;
    ring[s] = [];
  }
  return { tally, ring, closed: 0 };
}
const of = (hh: Household) => hh.yields || (hh.yields = make());
// A food operation, as sim/stores books it: n rations of `good` into a household for `why` (n > 0 only; what is taken out is no yield).
// What a booking is for: its kind (a key of BY_KIND, else no yield), and the harvest's detail (first load; its crop, barley by default).
// `back`: its own come back to it, a gift never fetched: no yield.
type Booking = { kind: string; first?: boolean; crop?: string; back?: string };
function book(hh: Household, good: string, n: number, why: Booking) {
  if (!(n > 0) || why.back !== undefined) return;
  const s = BY_KIND[why.kind];
  if (s === undefined) return;
  if ((s === 'gifts' || s === 'work') && !FOOD_GIFT(good)) return;
  if (good === 'hide') return; // a hunt's hide comes home with its meat, and is no food
  if (why.kind === 'harvest' && why.first) {
    const row = CROPS[why.crop || 'barley'];
    if (!row) throw new Error(`yields: no crop ${why.crop} to take the seed of`);
    if (row.fallow) throw new Error(`yields: fallow is not sown, so it has no seed`);
    n = Math.max(0, n - row.seed); // the seed sown from the store
  }
  if (!hh.yields) hh.yields = make();
  hh.yields.tally[s] += n;
}
// Household hh took n rations of food in a deal, or gave them (n < 0): for goods at a door or a gathering, a debt for goods repaid, work
// at its forge. Every food counts, given and taken, so that what a household only passes on, and the fish it swaps for grain, bring it
// nothing twice; what it paid in food for goods it sold on, or worked, is off what they brought (design.md, A craftsman's food; VB-2218).
function dealt(hh: Household, n: number) {
  if (!hh.yields) hh.yields = make();
  hh.yields.tally.deals += n;
}
function close(hh: Household, year: number) {
  if (!hh.yields) hh.yields = make();
  for (const s of SOURCES) {
    hh.yields.ring[s].push(Math.max(0, hh.yields.tally[s])); // a year's deals that cost more food than they brought are no yield
    if (hh.yields.ring[s].length > FIELDS.memory) hh.yields.ring[s].shift();
    hh.yields.tally[s] = 0;
  }
  hh.yields.closed = year;
}
// What the head expects of a source: the second lowest and the mean of its ring; with under 3 years, poor 0 and half the mean so far.
function expects(st: State, hh: Household, source: string) {
  const r = of(hh).ring[source],
    years = r.length;
  if (!years) return { poor: 0, mean: 0, years };
  let sum = 0;
  for (let i = 0; i < years; i++) sum += r[i];
  const mean = sum / years;
  if (years < 3) return { poor: 0, mean: mean / 2, years };
  const low = r.slice().sort((a: number, b: number) => a - b);
  return { poor: low[1], mean, years };
}
// 0 bold to 1 cautious, from the head's bias on fields (sim/plans' plan.head.bias.fields); 0.5 for a head with none.
function caution(st: State, hh: Household) {
  const plan = st.plans && st.plans.households.get(hh.id),
    b = plan && plan.head ? plan.head.bias.fields : 1;
  return Math.max(0, Math.min(1, 0.5 + (b - 1) / (2 * Traits.HEAD.bias)));
}
// What the head trusts its sources other than its fields to bring in a year (VB-768; design.md, Fields a household wants): over each,
// c x its poor year + (1 - c) x its mean, c the head's caution; what it was given (gifts and help) at its poor year only, whatever the
// caution: a head does not plan on charity (a close call, backlog/VB-768.md). Nothing while the head remembers fewer than FIELDS.trustFrom
// years (the household sizes its fields as before it had a memory). {total, by: {[source]: rations}, years, c}; a few reads, no draw.
function trusted(st: State, hh: Household) {
  if (!hh.yields) return { total: 0, by: {}, years: 0, c: 0.5 }; // read without making the record (a constructed household, the start)
  const c = caution(st, hh),
    by: Record<string, number> = {};
  let total = 0,
    years = 0;
  for (const s of SOURCES) {
    if (s === 'fields') continue;
    const e = expects(st, hh, s);
    years = Math.max(years, e.years);
    const n = s === 'gifts' ? e.poor : c * e.poor + (1 - c) * e.mean;
    by[s] = n;
    total += n;
  }
  if (years < FIELDS.trustFrom) return { total: 0, by: {}, years, c };
  return { total, by, years, c };
}
// The head's planning day after the harvest (winter's first review of the household): the tally closes into the ring.
VB.reviewStage({
  at: 20,
  owner: 'sim/yields',
  on: ['day'],
  note: "winter's first planning day: the year's tally of yields closes",
  run: (st: State, d) => {
    if (d.c.season !== 3 || d.plan.holder.type !== 'household') return;
    const hh = st.households[d.plan.holder.id];
    if (!hh.dissolved && of(hh).closed !== d.c.year) close(hh, d.c.year);
  },
});
// What each source brought in the last year closed, in rations: {} before the first close, or for a household new since
const lastYear = (hh: Household): Record<string, number> => {
  const r: Record<string, number> = {},
    ring = hh.yields ? hh.yields.ring : {};
  for (const s in ring) if (ring[s].length) r[s] = ring[s][ring[s].length - 1];
  return r;
};
export { SOURCES, book, dealt, expects, caution, trusted, of, close, lastYear };

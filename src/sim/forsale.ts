// @sys sim/forsale [kernel]: what each household has to spare for its neighbours: counted by itself once a night, a number the others read
import type { Household, State } from '../types.ts';
import * as VB from '../vb.ts';
import { atLoad } from './registry.ts';

declare module '../types.ts' {
  interface Household {
    forSale?: Record<string, number>;
  }
}

// What a household can spare is its own reckoning (its food to the harvest, its own need of the good), not one for each neighbour who
// looks for a seller to make again (Kim, 26 Dec 2026). So each counts it as the night's planning begins (sim/jobs morningReview), and a
// buyer reads the numbers to choose whom to ask. The one asked still looks in its store before it says yes: a count is no promise.
// @state household.forSale: {[what]: number}, as counted this night, and again when it promises some to a buyer: the units it sells of
//   each good (above 0 only), and what the counts' owners keep beside them (sim/foodbuy's `kept`); absent in a household that has not
//   counted yet. Written only here.
// @notstock household.forSale: a reading of the stores, no quantity held
type Count = (st: State, hh: Household) => number;
const COUNTS: [string, Count][] = [];
// Declared at load by the module that sells the good: what household hh has of it to sell now, 0 or less for none.
function counts(what: string, fn: Count) {
  atLoad();
  if (COUNTS.some(([k]) => k === what)) throw new Error(`sim/forsale: ${what} counted twice`);
  COUNTS.push([what, fn]);
}
VB.counter('forSale', 'Households that counted what they can spare, once a night and at each sale (sim/forsale)');
function count(st: State, hh: Household) {
  VB.count.forSale++;
  const out: Record<string, number> = {};
  for (const [what, fn] of COUNTS) {
    const n = fn(st, hh);
    if (n > 0) out[what] = n;
  }
  hh.forSale = out;
}
function countAll(st: State) {
  for (const id of st.liveHouseholds ?? []) if (st.households[id].farmstead !== null) count(st, st.households[id]);
}
// What household hh counted this night of `what`: 0 for none, and before its first count.
const offered = (hh: Household, what: string) => hh.forSale?.[what] ?? 0;
export { counts, count, countAll, offered };

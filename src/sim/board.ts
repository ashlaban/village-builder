// @sys sim/board [kernel]: the notice board: what every household sells, lacks and pays to have done, put up by itself for the others to read
import type { Farmstead, Household, State } from '../types.ts';
import * as VB from '../vb.ts';
import { neighbours } from './farmways.ts';
import { atLoad } from './registry.ts';

declare module '../types.ts' {
  interface Household {
    forSale?: Record<string, number>;
  }
}

// One board for every household and every pawn, played or not (Kim, 27 Dec 2026: "the nexus for hired jobs and trades"). What a household has
// to say is its own reckoning, made by the module whose matter it is and declared here at load; whoever looks for goods, buyers, hands or
// paid work reads the board and asks no module how its neighbours live. A notice is no promise: the one asked still looks in its store before
// it says yes. Everyone knows all of it (Kim, 21 Dec: information is the only thing that can teleport).
type Count = (st: State, hh: Household) => number;
const declare = (side: string, list: [string, unknown][], what: string) => {
  atLoad();
  if (list.some(([k]) => k === what)) throw new Error(`sim/board: ${side} ${what} declared twice`);
};

// ---- for sale: counted by the seller once a night, as the planning begins (sim/jobs morningReview; Kim, 26 Dec 2026), since many read it ----
// @state household.forSale: {[what]: number}, as counted this night, and again when it promises some to a buyer: the units it sells of
//   each good (above 0 only), and what the counts' owners keep beside them (sim/foodbuy's `kept`); absent in a household that has not
//   counted yet. Written only here.
// @notstock household.forSale: a reading of the stores, no quantity held
const SELLS: [string, Count][] = [];
// What household hh has of `what` to sell now, 0 or less for none
function sells(what: string, fn: Count) {
  declare('sells', SELLS, what);
  SELLS.push([what, fn]);
}
VB.counter('forSale', 'Households that counted what they can spare, once a night and at each sale (sim/board)');
function count(st: State, hh: Household) {
  VB.count.forSale++;
  const out: Record<string, number> = {};
  for (const [what, fn] of SELLS) {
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
// The households that sell `what` within `reach` steps of farm f, nearest first: each [household, its farm, the steps]
function* sellers(st: State, f: Farmstead, what: string, reach: number) {
  for (const x of neighbours(st, f, reach)) if (offered(x[0], what) > 0) yield x;
}

// ---- wanted: read when asked, few do ----
const WANTS: [string, Count][] = [];
// What household hh lacks of `what` and would buy now, 0 or less for none
function wants(what: string, fn: Count) {
  declare('wants', WANTS, what);
  WANTS.push([what, fn]);
}
// What household hh would buy now, [what, units] each
const wanted = (st: State, hh: Household) =>
  WANTS.map(([what, fn]): [string, number] => [what, fn(st, hh)]).filter(([, n]) => n > 0);

// ---- paid work: read when asked, since the work and the purse change by the hour ----
/** What a household pays to have done today, of one kind of work: the hands it still takes and the rations it has for their wages. */
export interface Work {
  most: number;
  spare: number;
}
/** A hand who would come: the hours it is hired for, its walk there and back, the wage an hour, and what it is worth to the hirer. */
export interface Hand {
  id: number;
  hours: number;
  walk: number;
  rate: number;
  gain: number;
}
/** A kind of paid work, as the module that hires for it declares it. */
export interface Hiring<W extends Work = Work> {
  offer(st: State, hh: Household): W | null; // what household hh pays for now, or null
  hands(st: State, hh: Household, w: W): Hand[]; // the neighbours who would come for it, the hirer's choice first
  // whether hand id may still come, others of its household having gone to work elsewhere since; absent: it may
  still?(st: State, id: number): boolean;
  // what pawn id would do of it with `left` hours of the day after its walk: the kinds of task, most hours first; or null
  forPawn(
    st: State,
    hh: Household,
    w: W,
    id: number,
    left: number,
  ): { kinds: string[]; hours: number; rate: number } | null;
}
export type WorkKind = 'field' | 'project' | 'daily';
const HIRES: [WorkKind, Hiring][] = [];
function hires<W extends Work>(work: WorkKind, H: Hiring<W>) {
  declare('hires', HIRES, work);
  HIRES.push([work, H as unknown as Hiring]);
}
// The paid work household hh has on the board now, each with who declared it
const work = (st: State, hh: Household) =>
  HIRES.flatMap(([kind, H]) => {
    const w = H.offer(st, hh);
    return w ? [{ kind, w, H }] : [];
  });
export { sells, count, countAll, offered, sellers, wants, wanted, hires, work };

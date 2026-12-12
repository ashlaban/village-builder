// @sys sim/woodsale [agency]: timber and firewood bought at a neighbour's woodpile (Kim, 11 Dec 2026: "make timber a thing that can be
// traded", "make firewood tradeable as well, this matters for the town later"; design.md section 8, Timber and firewood as goods): a
// household short of fuel or of its buildings' timber buys a back load where that costs fewer hours than felling it (the walk to the
// seller and back and the price in work hours, against the walk to its own wood and the felling: no rule of distance; Kim, 11 Dec), from
// the nearest household that takes the order; a member walks to the seller's woodpile once the load is ready and carries it home, and the
// household pays at the door in spare grain (the buyer brings goods, as a swap does), else on goodwill. Firewood is felled and cut to
// order (the seller's pile goal grows by what it has promised, plan.sold); timber is sold from what a household spares. Sold at home
// only: the felling site waits.
// @state plan.buy (a household's standing plan): {good ('wood' | 'timber'), from (the selling household), n (units), made (game hours)}
//   while it means to buy a back load, else null. @state plan.sold: the firewood the household has promised buyers and not yet seen
//   fetched (0 none). Both written only here: at the plan's review (sim/plans calls reviewBuy) and when the load is home (the kind `buy`).
// @state st.woodSales: absent until the first sale, else {[good]: {sales, units, rations}} since the start. Written only here.
import type { Household, State, Agent, Farmstead, Job, HouseholdPlan } from '../types.ts';
import type { Cal } from './rules.ts';
import type { Post } from './kinds.ts';
import type { Goal } from './methods.ts';
import { onTile } from '../world/grid.ts';
import * as VB from '../vb.ts';
import { TRAVEL, SPEED, cal } from './rules.ts';
import * as M_sim_methods from './methods.ts';
import * as Norms from './norms.ts';
import * as Stores from './stores.ts';
import { fuelFree } from './stores.ts';
import { floorOf } from './hunger.ts';
import { hexSteps } from './hex.ts';
import { targetOf } from './steps.ts';
import { book } from './relations.ts';
import { timberOf, timberFree, WOOD_HOURS } from './wood.ts';
import { homeSites } from './building.ts';
import * as Projects from './projects.ts';
import { jobs } from './tasks.ts';

/** What a household means to buy (sim/woodsale, @state plan.buy). */
export interface WoodBuy {
  good: 'wood' | 'timber';
  from: number;
  n: number;
  made: number;
}
// @tunable BUY (Proposed, 11 Dec 2026): reach, the walking steps within which a buyer looks for a seller (a day's walk, the wood's `far`);
// perHour, the rations a game hour of work is worth (tar's, as the goods' worth is reckoned: sim/norms), by which a buyer weighs the
// price against the hours it would spend felling the load itself; margin, the units a seller of timber keeps beyond its own need;
// orders, the firewood a household promises buyers at once; most, the units one order asks (fetched a back load a trip); lapse,
// the game hours an order waits before it lapses (a season).
const BUY = Object.freeze({ reach: 27, perHour: 0.5, margin: 3, orders: 24, most: 12, lapse: 12 * 24 });
const TOLERANCE = 1e-9;
const load = (st: State) => st.ECON.woodPerTrip; // a back load of timber or firewood, a tree's
const price = (good: string) => Norms.norm('worth', good); // a quantum is a back load
const farmOf = (st: State, hh: Household) =>
  hh.dissolved || hh.farmstead === null ? null : st.farmsteads[hh.farmstead];
const seasonGoal = (st: State, hh: Household) => {
  const T = targetOf(st.plans.households.get(hh.id), 'wood');
  return T ? T.seasons[cal(st.t).season] : 0;
};
// What household hh lacks: the fuel its season's goal wants beyond its free fuel and loose timber, and the timber its buildings at the
// farm lack beyond the timber home.
const fuelShort = (st: State, hh: Household) => Math.max(0, seasonGoal(st, hh) - fuelFree(st, hh) - timberFree(st, hh));
const timberShort = (st: State, hh: Household) => {
  let lack = 0;
  for (const n of homeSites(st, hh)) lack += Projects.lacks(n.site, n.need);
  return Math.max(0, lack - timberOf(hh));
};
// What household hh can spare of `good`: firewood above its season's goal and a margin; timber no building holds back, beyond what its
// own fire wants cut.
function spare(st: State, hh: Household, good: string) {
  if (!farmOf(st, hh)) return 0;
  if (good === 'wood') return fuelFree(st, hh) - seasonGoal(st, hh);
  return timberFree(st, hh) - Math.max(0, seasonGoal(st, hh) - fuelFree(st, hh)) - BUY.margin;
}
const soldOf = (st: State, hh: Household) => st.plans.households.get(hh.id)?.sold ?? 0;
// Whether household hh takes an order of `good`: firewood while it has wood of its own to fell and its promises are under BUY.orders; timber
// while it spares a back load now.
function takes(st: State, hh: Household, good: string) {
  const f = farmOf(st, hh);
  if (!f) return false;
  if (good === 'timber') return spare(st, hh, good) + TOLERANCE >= load(st);
  return st.villages[f.village].wood.length > 0 && soldOf(st, hh) + load(st) <= BUY.orders + TOLERANCE;
}
// The firewood promised by buy b let go, or fetched: off its seller's goal.
function release(st: State, b: WoodBuy) {
  if (b.good !== 'wood') return;
  const plan = st.plans.households.get(b.from);
  if (plan) plan.sold = Math.max(0, plan.sold - b.n);
}
// The hours household hh would spend on a back load of `good` itself: the walk to its village's nearest wood and back, the felling and,
// for firewood, the cutting; Infinity with no wood to fell.
function ownHours(st: State, hh: Household, f: Farmstead, good: string) {
  const wood = st.villages[f.village].wood;
  if (!wood.length) return Infinity;
  let near = Infinity;
  for (const t of wood) near = Math.min(near, hexSteps(st.w, f.house, t));
  return (2 * near) / SPEED + load(st) * (WOOD_HOURS.fell + (good === 'wood' ? WOOD_HOURS.cut : 0));
}
VB.counter(
  'woodSeek',
  'Households weighed as sellers of timber or firewood by a household short of it, on its planning day (sim/woodsale)',
);
// The nearest household within BUY.reach of household hh that takes an order of a back load of `good`, and for which buying beats felling:
// the buyer's walk there and back and the seller's own hours on the load, against the buyer's own hours (ownHours), or null.
function seek(st: State, hh: Household, f: Farmstead, good: 'wood' | 'timber') {
  const own = ownHours(st, hh, f, good);
  let best: Household | null = null,
    bestD = Infinity;
  for (const id of st.liveHouseholds ?? []) {
    if (id === hh.id) continue;
    VB.count.woodSeek++;
    const o = st.households[id],
      g = farmOf(st, o);
    if (!g) continue;
    const d = hexSteps(st.w, f.house, g.house);
    if (d > BUY.reach || d >= bestD || (2 * d) / SPEED >= own || !takes(st, o, good)) continue;
    // the seller's hours on the load, its own walk to its wood included (what the price stands for), and the buyer's walk there and back
    if ((2 * d) / SPEED + ownHours(st, o, g, good) >= own) continue;
    best = o;
    bestD = d;
  }
  return best;
}
// At each review of the household's standing plan (sim/plans): a buy dropped when the household no longer lacks, or its seller no longer
// spares; on its planning day (why 'day'), a household short of fuel (first) or timber looks for a seller.
function reviewBuy(st: State, plan: HouseholdPlan, hh: Household, why: string) {
  const f = farmOf(st, hh);
  const b = plan.buy;
  if (b) {
    const short = b.good === 'wood' ? fuelShort(st, hh) : timberShort(st, hh),
      from = st.households[b.from];
    const gone =
      from.dissolved || (b.good === 'timber' && spare(st, from, b.good) + TOLERANCE < Math.min(b.n, load(st)));
    if (!f || short <= TOLERANCE || gone || st.t > b.made + BUY.lapse) {
      release(st, b);
      plan.buy = null;
    }
  }
  if (plan.buy || !f || why !== 'day') return;
  const short = fuelShort(st, hh),
    good = short > TOLERANCE ? 'wood' : timberShort(st, hh) > TOLERANCE ? 'timber' : null;
  if (!good) return;
  const from = seek(st, hh, f, good);
  if (!from) return;
  // firewood: the shortfall in back loads, up to BUY.most and what the seller may still promise; timber: a back load
  const P = load(st),
    room = BUY.orders - soldOf(st, from),
    n =
      good === 'wood'
        ? Math.max(P, Math.min(Math.ceil(short / P - TOLERANCE) * P, BUY.most, Math.floor(room / P) * P))
        : P;
  plan.buy = { good, from: from.id, n, made: st.t };
  if (good === 'wood') st.plans.households.get(from.id)!.sold += n;
}
const salesOf = (st: State, good: string) => {
  const S = st.woodSales || (st.woodSales = {});
  return S[good] || (S[good] = { sales: 0, units: 0, rations: 0 });
};
// The load is home: taken from the seller's pile into the buyer's, paid at the door in the buyer's spare grain, the rest booked as goodwill
// owed to the seller's head; the buy closed. A seller that no longer spares it, or is gone, leaves the buy open for the next review.
function boughtHome(st: State, j: Job, hh: Household) {
  const plan = st.plans.households.get(hh.id),
    b = plan ? plan.buy : null;
  if (!plan || !b || b.from !== j.from) return;
  const from = st.households[b.from];
  const n = Math.min(b.n, load(st));
  if (from.dissolved || spare(st, from, b.good) + TOLERANCE < n) return; // not ready: fetched again once it is
  const got = Stores.take(st, from, b.good, n, { kind: 'sale', to: st.farmsteads[hh.farmstead].name });
  Stores.put(st, hh, b.good, got, { kind: 'sale', from: st.farmsteads[from.farmstead].name });
  const owed = (price(b.good) * got) / load(st),
    grain = Math.min(owed, Math.max(0, Stores.grainOf(hh) - floorOf(st, hh)));
  if (grain > TOLERANCE) {
    const parts: Record<string, number> = {};
    const paid = Stores.takeSpare(st, hh, grain, { kind: 'sale', to: st.farmsteads[from.farmstead].name }, parts);
    Stores.put(st, from, 'grain', paid, { kind: 'sale', from: st.farmsteads[hh.farmstead].name }, parts);
  }
  if (owed - grain > TOLERANCE && from.holder !== null && hh.holder !== null && from.holder !== hh.holder)
    book(st, from.holder, hh.holder, owed - grain);
  const S = salesOf(st, b.good);
  S.sales++;
  S.units += got;
  S.rations += owed;
  // a back load fetched: off the order and the seller's promise; the order closed once all is home
  release(st, { ...b, n: got });
  const left = b.n - got;
  plan.buy = left > TOLERANCE ? { ...b, n: left } : null;
}
// The kind `buy`: a member walks to the seller's woodpile and carries the back load home, posted at the household's farm while its plan
// means to buy.
const KIND = {
  verb: 'Loading the wood',
  go: 'Going to buy wood',
  name: 'Buy wood',
  at: ['farm'],
  needs: [],
  gives: ['timber', 'firewood'],
  label: 'Buying wood',
  anim: null,
  hours: 0.25,
  hands: 1,
  type: 'wood',
  spot: onTile('chopping'), // by the seller's woodpile
  urgency: (st: State, j: Job, c: Cal, U: Record<string, number>) => U.other,
  available: (st: State, hh: Household, f: Farmstead, c: Cal, post: Post) => {
    const plan = st.plans.households.get(hh.id),
      b = plan ? plan.buy : null;
    if (!b) return;
    const from = st.households[b.from];
    if (from.dissolved || from.farmstead === null || spare(st, from, b.good) + TOLERANCE < Math.min(b.n, load(st)))
      return; // once ready
    post(`buy:h${hh.id}:${b.from}`, st.farmsteads[from.farmstead].house, { farm: f, from: b.from });
  },
};
M_sim_methods.carry(KIND, 'buy', {
  look: 'logs',
  words: 'Carrying the wood home',
  deliver: (st: State, j: Job, hh: Household) => boughtHome(st, j, hh), // left at the door: the load is the seller's until it is paid
  name: 'bought',
  op: 'load',
  run: (st: State, j: Job, g: Goal, at: number, a: Agent) => {
    a.load = TRAVEL.load;
  },
  met: (st: State, g: Goal) => (g.job.made || 0) > 0,
});
jobs('sim/woodsale', { buy: KIND }, { buy: [530, ['farmAfterPlans', 350]] });
export { BUY, KIND, reviewBuy, spare, takes, seek, fuelShort, timberShort };

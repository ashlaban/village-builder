// @sys sim/woodsale [agency]: timber and firewood bought at a neighbour's woodpile (Kim, 11 Dec 2026: "make timber a thing that can be
// traded", "make firewood tradeable as well, this matters for the town later"; design.md section 8, Timber and firewood as goods): a
// household short of fuel or of its buildings' timber buys a back load where that costs fewer hours than felling it (the walk to the
// seller and back and the price in work hours, against the walk to its own wood and the felling: no rule of distance; Kim, 11 Dec), from
// the nearest household that takes the order; a member walks to the seller's woodpile once the load is ready and carries it home, and the
// household pays at the door in spare grain (the buyer brings goods, as a swap does), else on credit (sim/credit), else on
// goodwill. Firewood is felled and cut to
// order (the seller's pile goal grows by what it has promised, plan.sold); timber is sold from what a household spares. Sold at home
// only: the felling site waits. Made goods too (BUY.goods; design.md section 8, Made goods at the door, Proposed): a household that lacks
// tar, iron or salt and cannot make it where it lives fetches a quantum from the nearest neighbour holding it beyond its need, and pays alike.
// @state plan.buy (a household's standing plan): {good ('wood' | 'timber' | a good of BUY.goods), from (the selling household), n (units), made (game hours)}
//   while it means to buy a back load, else null; `anyway`: its head ordered it for a wish of its own, so it stands without a lack.
// @state plan.sold: the firewood the household has promised buyers and not yet seen
//   fetched (0 none). Both written only here: at the plan's review (sim/plans calls reviewBuy) and when the load is home (the kind `buy`).
// @state st.woodSales: absent until the first sale, else {[good]: {sales, units, rations}} since the start. Written only here.
import type { Household, State, Agent, Farmstead, Job, HouseholdPlan } from '../types.ts';
import type { Cal } from './rules.ts';
import { headedBy } from './records.ts';
import type { Post } from './kinds.ts';
import type { Goal } from './methods.ts';
import { onTile } from '../world/grid.ts';
import * as VB from '../vb.ts';
import { TRAVEL, SPEED, cal, YEAR } from './rules.ts';
import * as M_sim_methods from './methods.ts';
import * as Norms from './norms.ts';
import * as Stores from './stores.ts';
import { passed } from './traffic.ts';
import { fuelFree } from './stores.ts';
import { hexSteps } from './hex.ts';
import * as Board from './board.ts';
import { neighbours } from './farmways.ts';
import { byLand } from './villagehours.ts';
import { targetOf, byHead } from './steps.ts';
import { sellEwes, leadable } from './droving.ts';
import { stalled } from './herds.ts';
import { kept } from './fodder.ts';
import { settle } from './credit.ts';
import { timberOf, timberFree, timberSpare, WOOD_HOURS } from './wood.ts';
import { homeSites } from './building.ts';
import * as Projects from './projects.ts';
import { jobs } from './tasks.ts';
import * as Targets from './targets.ts';
import * as Goods from './goods.ts';
import * as Offers from './offers.ts';
import * as Obligations from './obligations.ts';
import * as Deal from './deal.ts';
import { issue } from './commands.ts';
import { eventKinds } from './eventkinds.ts';
import { on } from './events.ts';
import type { Offer } from '../types.ts';
import { refOf } from './party.ts';

/** What a household means to buy (sim/woodsale, @state plan.buy). */
export interface WoodBuy {
  good: string;
  from: number;
  n: number;
  made: number;
  /** the seller's promise (sim/obligations, kind `order`): what it owes the buyer, in rations of customary worth */
  ob?: number;
  /** its head's own wish: bought though the household does not lack it */
  anyway?: true;
}
// @tunable BUY (Proposed, 11 Dec 2026): reach, the walking steps within which a buyer looks for a seller (a day's walk, the wood's `far`);
// perHour, the rations a game hour of work is worth (tar's, as the goods' worth is reckoned: sim/norms), by which a buyer weighs the
// price against the hours it would spend felling the load itself; margin, the units a seller of timber keeps beyond its own need;
// orders, the firewood a household promises buyers at once; most, the units one order asks (fetched a back load a trip); lapse,
// the game hours an order waits before it lapses (a season).
// goods (Proposed, 12 Dec 2026, thread "Investigate how future ideas work together": make to order beyond firewood): the made goods a
// household that asked for one (sim/asks) fetches at the door of a neighbour who holds it beyond its own need, as timber is fetched, and
// quanta, the most of a good one trip fetches, in quanta (one where it is not named: a barrel, a bloom, a sack; wool is light), and
// goodsLapse, the game hours such an order waits for its maker's season (a year: tar is burnt in early summer, salt boiled in summer).
const BUY = Object.freeze({
  reach: 27,
  perHour: 0.5,
  margin: 3,
  orders: 24,
  most: 12,
  lapse: 12 * 24,
  goods: Object.freeze(['tar', 'metal/iron', 'charcoal', 'salt', 'wool', 'sheep']),
  quanta: Object.freeze({ wool: 4, sheep: 4 }) as Readonly<Record<string, number>>,
  goodsLapse: YEAR,
});
const isGood = (good: string) => good !== 'wood' && good !== 'timber';
const onFoot = (good: string) => good === 'sheep'; // led home, not carried
const TOLERANCE = 1e-9;
const load = (st: State) => st.ECON.woodPerTrip; // a back load of timber or firewood, a tree's
const price = (good: string) => Norms.norm('worth', good); // a quantum is a back load
// the least dealt of a good (a back load of wood; a quantum of a made good, a barrel, a bloom, a sack), what one trip fetches at most,
// and its price a unit
const leastOf = (st: State, good: string) => (isGood(good) ? Goods.goodOf(good).quantum : load(st));
const tripOf = (st: State, good: string) => leastOf(st, good) * (BUY.quanta[good] ?? 1);
const unitPrice = (st: State, good: string) => price(good) / (isGood(good) ? Goods.goodOf(good).quantum : load(st));
const farmOf = (st: State, hh: Household) =>
  hh.dissolved || hh.farmstead === null ? null : st.farmsteads[hh.farmstead];
const seasonGoal = (st: State, hh: Household) => {
  const T = targetOf(st.plans.households.get(hh.id), 'wood');
  return T ? T.seasons[cal(st.t).season] : 0;
};
// What household hh lacks: the fuel its season's goal wants beyond its free fuel and loose timber, and the timber its buildings at the
// farm lack beyond the timber home.
const fuelShort = (st: State, hh: Household) => Math.max(0, seasonGoal(st, hh) - fuelFree(st, hh) - timberFree(st, hh));
// What household hh lacks of a made good of BUY.goods it cannot make where it lives (what makes it ask for it, sim/asks): its need beyond
// what it holds; 0 where it can make the good, or needs none.
function goodShort(st: State, hh: Household, good: string) {
  const M = Targets.MADE.get(good);
  if (!M) return 0;
  const need = Targets.need(st, hh, good);
  if (!Number.isFinite(need) || need <= TOLERANCE) return 0;
  const lack = need - M.held(st, hh);
  if (lack <= TOLERANCE) return 0;
  return M.most(st, hh, farmOf(st, hh), Targets.hands(st, hh) * Targets.TARGET.spareHours) > 0 ? 0 : lack;
}
const shortOf = (st: State, hh: Household, good: string) =>
  good === 'wood' ? fuelShort(st, hh) : good === 'timber' ? timberShort(st, hh) : goodShort(st, hh, good);
const timberShort = (st: State, hh: Household) => {
  let lack = 0;
  for (const n of homeSites(st, hh)) lack += Projects.lacks(n.site, n.need);
  return Math.max(0, lack - timberOf(hh));
};
// What household hh can spare of `good`: firewood above its season's goal and a margin; timber no building holds back, beyond what its
// own fire wants cut.
function spare(st: State, hh: Household, good: string) {
  if (!farmOf(st, hh)) return 0;
  if (onFoot(good))
    // never a member's own (sim/herds kept)
    return Targets.madeOf(good).held(st, hh) - Math.max(Targets.need(st, hh, good), kept(st, hh, 'ewe'));
  if (isGood(good)) return Targets.madeOf(good).held(st, hh) - Targets.need(st, hh, good);
  if (good === 'wood') return fuelFree(st, hh) - seasonGoal(st, hh);
  return timberSpare(st, hh) - Math.max(0, seasonGoal(st, hh) - fuelFree(st, hh)) - BUY.margin; // none a plan holds back
}
const soldOf = (st: State, hh: Household) => st.plans.households.get(hh.id)?.sold ?? 0;
// Whether household hh takes an order of `good`: firewood while it has wood of its own to fell and its promises are under BUY.orders; timber
// while it spares a back load now.
function takes(st: State, hh: Household, good: string) {
  const f = farmOf(st, hh);
  if (!f) return false;
  const least = leastOf(st, good);
  // one that holds less than that spares none, whatever its need (never under 0, and dearer to reckon): most neighbours asked
  if (isGood(good) && Targets.madeOf(good).held(st, hh) + TOLERANCE < least) return false;
  if (good === 'timber' || isGood(good)) return spare(st, hh, good) + TOLERANCE >= least;
  return st.villages[f.village].wood.length > 0 && soldOf(st, hh) + load(st) <= BUY.orders + TOLERANCE;
}
// Timber and the made goods are counted by their seller once a night (sim/board); firewood is felled to order, so there is none to count.
const COUNTED = ['timber', ...BUY.goods];
for (const good of COUNTED)
  Board.sells(good, (st, hh) => {
    if (!farmOf(st, hh)) return 0;
    if (isGood(good) && !(Targets.madeOf(good).held(st, hh) > 0)) return 0; // nothing held: its need is not reckoned
    const n = spare(st, hh, good);
    return n + TOLERANCE >= leastOf(st, good) ? n : 0;
  });
// Whether household hh sells `good` to one who asks: it counted some this night (a good that is counted), and has it still.
const sells = (st: State, hh: Household, good: string) =>
  (!COUNTED.includes(good) || Board.offered(hh, good) > 0) && takes(st, hh, good);
// The firewood promised by buy b let go, or fetched: off its seller's goal.
function release(st: State, b: WoodBuy) {
  if (b.good !== 'wood') return;
  const plan = st.plans.households.get(b.from);
  if (plan) plan.sold = Math.max(0, plan.sold - b.n);
}
// The order of a household's plan let go before its load came home: its seller's promise ends with it.
function dropBuy(st: State, plan: HouseholdPlan, why: string) {
  const b = plan.buy;
  if (!b) return;
  release(st, b);
  plan.buy = null;
  if (b.ob !== undefined) Obligations.lapse(st, b.ob, why);
}
on('householdEnds', 'sim/woodsale', (st: State, d) => {
  const plan = st.plans.households.get(d.household);
  if (plan) dropBuy(st, plan, 'the buyer household is gone');
});
// A save from before (25 Dec 2026) kept the promises made to buyers since gone: counted anew from the orders out.
VB.migration(143, (st: State) => {
  const sold = new Map<number, number>();
  for (const { buy: b } of st.plans.households.values())
    if (b && b.good === 'wood') sold.set(b.from, (sold.get(b.from) ?? 0) + b.n);
  for (const id of st.plans.households.keys()) {
    const plan = st.plans.households.get(id)!,
      n = sold.get(id) ?? 0;
    if (Math.abs(plan.sold - n) > TOLERANCE) plan.sold = n;
  }
});
// The hours household hh would spend on a back load of `good` itself: the walk to its village's nearest wood and back, the felling and,
// for firewood, the cutting; Infinity with no wood to fell.
function ownHours(st: State, hh: Household, f: Farmstead, good: string) {
  const wood = st.villages[f.village].wood;
  if (!wood.length) return Infinity;
  let near = Infinity;
  for (const t of wood) near = Math.min(near, hexSteps(st.w, f.house, t));
  return (2 * near) / SPEED + load(st) * (WOOD_HOURS.fell + (good === 'wood' ? WOOD_HOURS.cut : 0));
}
// The households within BUY.reach of farm f that may sell `good`, nearest first: those with a notice up (sim/board); any, for the firewood
const sellersNear = (st: State, f: Farmstead, good: string) =>
  COUNTED.includes(good) ? Board.sellers(st, f, good, BUY.reach) : neighbours(st, f, BUY.reach);
VB.counter(
  'goodSeek',
  'Households weighed as sellers of a made good by a household that lacks it and cannot make it (sim/woodsale)',
);
// Whether seller o, a played pawn's household, turned household hh's order of `good` down lately
const turnedDown = (st: State, hh: Household, o: Household, good: string) =>
  Offers.turnedDown(st, { basis: 'sale', from: hh.holder!, to: o.holder!, gives: null, wants: { good } });
// Whether household hh, on farm f, would order `good` of household o, on farm g `d` steps off, by its own rule: o sells it and a way leads
// there by land; a made good on foot has a way home in a day, and wood is worth the walk: the buyer's walk there and back and the seller's
// hours on the load, its own walk to its wood included (what the price stands for), against the buyer's own hours (ownHours)
function wouldOrder(st: State, hh: Household, f: Farmstead, o: Household, g: Farmstead, d: number, good: string) {
  if (!sells(st, o, good) || !byLand(st, f.village, g.village) || turnedDown(st, hh, o, good)) return false;
  if (isGood(good)) {
    if (Targets.leftFor(st, hh, o, good, spare(st, o, good)) + TOLERANCE < leastOf(st, good)) return false;
    return !onFoot(good) || leadable(st, hh, g.house);
  }
  return (2 * d) / SPEED + ownHours(st, o, g, good) < ownHours(st, hh, f, good);
}
// The nearest household within BUY.reach of household hh that spares a quantum of made good `good` now, or null. The buyer cannot make the
// good where it lives, so there are no own hours to weigh: the reach alone bounds the walk.
function seekGood(st: State, hh: Household, f: Farmstead, good: string) {
  for (const [o, g, d] of sellersNear(st, f, good)) {
    VB.count.goodSeek++;
    if (wouldOrder(st, hh, f, o, g, d, good)) return o;
  }
  return null;
}
VB.counter(
  'woodSeek',
  'Households weighed as sellers of timber or firewood by a household short of it, on its planning day (sim/woodsale)',
);
// The nearest household within BUY.reach of household hh that takes an order of a back load of `good`, and for which buying beats felling:
// (wouldOrder), or null.
function seek(st: State, hh: Household, f: Farmstead, good: string) {
  const own = ownHours(st, hh, f, good);
  for (const [o, g, d] of sellersNear(st, f, good)) {
    if ((2 * d) / SPEED >= own) return null; // nor is any farther one worth the walk
    VB.count.woodSeek++;
    if (wouldOrder(st, hh, f, o, g, d, good)) return o;
  }
  return null;
}
// What household hh, which lacks `short` of `good`, orders of seller `from`, who takes its order. Firewood: the shortfall in back loads, up to BUY.most and
// what the seller may still promise; timber: a back load; a made good: the lack in whole quanta, as far as a trip and the seller's spare go.
function lotFor(st: State, hh: Household, from: Household, good: string, short: number) {
  const q = leastOf(st, good),
    whole = (n: number, up = TOLERANCE) => Math.floor(n / q + up) * q;
  if (good === 'timber') return q;
  if (good === 'wood')
    return Math.max(q, Math.min(whole(short, 1 - TOLERANCE), BUY.most, whole(BUY.orders - soldOf(st, from), 0)));
  return Math.min(
    tripOf(st, good),
    whole(short, 1 - TOLERANCE),
    whole(Targets.leftFor(st, hh, from, good, spare(st, from, good))),
  );
}
// What it would order now, on the board for whoever has it (sim/board): one order at a time
for (const good of ['wood', ...COUNTED])
  Board.wants(good, (st, hh) => (!farmOf(st, hh) || purchaseOf(st, hh) || asking(st, hh) ? 0 : shortOf(st, hh, good)));
// At each review of the household's standing plan (sim/plans): a buy dropped when the household no longer lacks, or its seller no longer
// spares; on its planning day (why 'day'), a household short of fuel (first) or timber looks for a seller.
function reviewBuy(st: State, plan: HouseholdPlan, hh: Household, why: string) {
  const f = farmOf(st, hh);
  const b = plan.buy;
  if (b) {
    const short = shortOf(st, hh, b.good),
      from = st.households[b.from];
    const gone =
      from.dissolved || (b.good !== 'wood' && spare(st, from, b.good) + TOLERANCE < Math.min(b.n, tripOf(st, b.good)));
    if (
      !f ||
      (short <= TOLERANCE && !b.anyway) ||
      gone ||
      st.t > b.made + (isGood(b.good) ? BUY.goodsLapse : BUY.lapse)
    )
      dropBuy(st, plan, 'the order is no longer wanted');
  }
  if (plan.buy || !f || why !== 'day' || asking(st, hh)) return;
  // firewood for a pile below its goal is bought here only where no head plans the warmth (sim/ways orders it, by the needs graph)
  const short = fuelShort(st, hh),
    good = short > TOLERANCE && !byHead(st, hh.id) ? 'wood' : timberShort(st, hh) > TOLERANCE ? 'timber' : null;
  const from = good ? seek(st, hh, f, good) : null;
  if (good && from) {
    order(st, hh, from, good, lotFor(st, hh, from, good, short));
    return;
  }
  // no wood to buy: a made good it lacks and cannot make, a quantum fetched from the nearest neighbour that spares one (the first such
  // good of BUY.goods)
  for (const g of BUY.goods) {
    if (goodShort(st, hh, g) <= TOLERANCE) continue;
    const o = seekGood(st, hh, f, g);
    if (!o) continue;
    order(st, hh, o, g, lotFor(st, hh, o, g, goodShort(st, hh, g)));
    return;
  }
}
// ---- the basis `sale` (sim/offers; Kim, 13 Dec 2026: every deal is an offer): the buyer's holder wants {good, n} of the seller's holder
// and gives its grain at the door, a back load's customary worth (paid when it is fetched, boughtHome). The seller weighs it by the one
// check (sim/deal): its floor is that it takes the order (takes: firewood while it has wood to fell and room to promise; timber or a made
// good while it spares a trip of it now), and what it gives is spare beyond its own need, so it costs it nothing by need. A yes is the
// order: the buyer's plan means to buy (plan.buy), and the firewood promised is on the seller's goal (plan.sold). A no is an honest
// cannot, remembered by no one. ----
// The open sale offer household hh's holder made, waiting on a played seller's answer: it orders nothing else meanwhile
const asking = (st: State, hh: Household) => st.offers.some((o) => o.basis === 'sale' && o.from === hh.holder);
// The units of `good` household hh has on order and not yet home: its plan's purchase agreed (plan.buy) and its offer still asked.
const onOrder = (st: State, hh: Household, good: string) => {
  const b = st.plans.households.get(hh.id)?.buy;
  let n = b && b.good === good ? b.n : 0;
  for (const o of st.offers)
    if (o.basis === 'sale' && o.from === hh.holder && o.wants && o.wants.good === good) n += o.wants.n;
  return n;
};
// The units of `good` household `from` has sold and its buyers have still to fetch
function promised(st: State, from: Household, good: string) {
  let n = 0;
  for (const { buy: b } of st.plans.households.values()) if (b && b.from === from.id && b.good === good) n += b.n;
  return n;
}
// Household hh orders n of `good` from household `from`, an offer from holder to holder; `anyway`: though it lacks none. True when it is made
function order(st: State, hh: Household, from: Household, good: string, n: number, anyway = false) {
  if (hh.holder === null || from.holder === null) return false;
  const gives = { good: 'grain', n: unitPrice(st, good) * n };
  const wants = { good, n, ...(anyway ? { anyway } : {}) };
  return (
    issue(st, {
      actor: hh.holder,
      verb: 'offer',
      target: from.holder,
      args: { basis: 'sale', wants, gives },
      source: 'planner',
    }) === true
  );
}
const sold: Deal.LotValue = (st, hh, lot, sign) => (sign < 0 ? 0 : Deal.byNeed(st, hh, lot, sign)),
  saleLot: Deal.DealLot = { good: '', n: 0 },
  payLot: Deal.DealLot = { good: 'grain', n: 0 },
  seller: Deal.Side = {
    hh: null as unknown as Household,
    gives: [saleLot],
    gets: [payLot],
    allowance: 0,
    floorOk: true,
    value: sold,
  };
Offers.basis('sale', {
  books: 'nothing',
  proposal: true,
  wait: () => Offers.PROPOSAL.days,
  check: (st: State, o: Offer) => {
    const buyer = headedBy(st, o.from),
      sellerHh = typeof o.to === 'number' ? headedBy(st, o.to) : null;
    if (!buyer) return "a sale is ordered by a household's holder";
    if (!sellerHh) return "a sale is made with a household's holder";
    if (buyer === sellerHh) return "one cannot buy from one's own household";
    const w = o.wants;
    if (!w || typeof w.good !== 'string' || !(w.good === 'wood' || w.good === 'timber' || BUY.goods.includes(w.good)))
      return 'only timber, firewood and the made goods of the door are sold';
    if (!(Number.isFinite(w.n) && w.n > 0)) return `cannot buy ${w.n}`;
    if (!(o.gives && o.gives.good === 'grain' && o.gives.n >= 0)) return 'a sale is paid in grain';
    return { parties: { from: refOf(buyer), to: refOf(sellerHh) } };
  },
  answers: (st: State, o: Offer) => [{ key: 'to', by: o.to as number, yes: null }],
  weigh: (st: State, o: Offer) => {
    const hh = headedBy(st, o.to as number);
    if (!hh) return false;
    saleLot.good = o.wants.good;
    saleLot.n = o.wants.n;
    payLot.n = o.gives.n;
    seller.hh = hh;
    seller.floorOk = takes(st, hh, o.wants.good);
    return Deal.weigh(st, seller).accept;
  },
  refused: () => {}, // an honest cannot: nobody remembers it
  memory: false,
  what: (st: State, o: Offer) => `an order of ${Math.round(o.wants.n)} ${o.wants.good}`,
  settle: (st: State, o: Offer) => {
    const buyer = headedBy(st, o.from),
      from = headedBy(st, o.to as number);
    if (!buyer || !from) return 'the buyer or the seller is gone';
    const plan = st.plans.households.get(buyer.id);
    if (!plan) return 'the buyer has no plan';
    const good = o.wants.good,
      n = o.wants.n;
    // one order at a time: an earlier one still out (timber's or a made good's, when its head finds the fuel short) is let go
    dropBuy(st, plan, 'another order took its place');
    // the yes is the seller's promise, owed to the buyer in the order's customary worth until it lapses (sim/obligations)
    const ob = Obligations.create(st, {
      kind: 'order',
      debtor: { type: 'household', id: from.id },
      creditor: { type: 'household', id: buyer.id },
      owes: { rations: unitPrice(st, good) * n },
      due: st.t + (isGood(good) ? BUY.goodsLapse : BUY.lapse) + 1,
    });
    plan.buy = { good, from: from.id, n, made: st.t, ob, ...(o.wants.anyway === true ? { anyway: true } : {}) };
    Board.count(st, from); // what is promised it no longer has to sell
    if (good === 'wood') st.plans.households.get(from.id)!.sold += n;
    return true;
  },
});
const salesOf = (st: State, good: string) => {
  const S = st.woodSales || (st.woodSales = {});
  return S[good] || (S[good] = { sales: 0, units: 0, rations: 0 });
};
// The load is home: taken from the seller's pile into the buyer's, paid at the door in the buyer's spare grain, the rest on credit or
// goodwill to the seller (sim/credit settle); the order met, the buy closed. A seller that no longer spares it, or is gone, leaves the
// buy open for the next review.
function boughtHome(st: State, j: Job, hh: Household) {
  const plan = st.plans.households.get(hh.id),
    b = plan ? plan.buy : null;
  if (!plan || !b || b.from !== j.from) return;
  const from = st.households[b.from];
  const n = Math.min(b.n, tripOf(st, b.good));
  if (from.dissolved || spare(st, from, b.good) + TOLERANCE < n) return; // not ready: fetched again once it is
  let got: number;
  if (onFoot(b.good)) got = sellEwes(st, from, hh, n);
  else {
    got = Stores.take(st, from, b.good, n, { kind: 'sale', to: st.farmsteads[hh.farmstead].name });
    Stores.put(st, hh, b.good, got, { kind: 'sale', from: st.farmsteads[from.farmstead].name });
    passed(st, from, hh, b.good, got);
  }
  // paid at the fetching (sim/credit settle): the grain set down at the buyer's house as the seller's, brought home by the seller's
  // household as any grain of its own left lying (the job leftGrain) when its head plans it; the rest on credit, else goodwill
  settle(st, from, hh, unitPrice(st, b.good) * got);
  orderMet(st, hh, b, got);
}
// `got` of order b handed over and paid for: off the order and the seller's promise; the order closed once all is home
function orderMet(st: State, hh: Household, b: WoodBuy, got: number) {
  const plan = st.plans.households.get(hh.id)!;
  const owed = unitPrice(st, b.good) * got,
    S = salesOf(st, b.good),
    left = b.n - got;
  release(st, { ...b, n: got });
  plan.buy = left > TOLERANCE ? { ...b, n: left } : null;
  if (b.ob !== undefined && owed > TOLERANCE) Obligations.fulfil(st, b.ob, owed, 'sale');
  S.sales++;
  S.units += got;
  S.rations += owed;
}
// What household hh means to buy now, or null; and the goods of the door it lacks, may order now and finds on no farm it can walk to
// ([good, units]): what it looks for over the sea (sim/seabuy). Sheep are led on foot.
const purchaseOf = (st: State, hh: Household) => st.plans.households.get(hh.id)?.buy ?? null;
function notOnFoot(st: State, hh: Household): [string, number][] {
  const f = farmOf(st, hh);
  if (!f || purchaseOf(st, hh) || asking(st, hh)) return [];
  return BUY.goods
    .filter((good) => !onFoot(good))
    .map((good): [string, number] => [good, goodShort(st, hh, good)])
    .filter(([good, n]) => n > TOLERANCE && !seekGood(st, hh, f, good));
}
// The kind `buy`: a member walks to the seller's woodpile and carries the back load home, posted at the household's farm while its plan
// means to buy.
const KIND = {
  verb: 'Loading what was bought',
  go: 'Going to buy goods',
  name: 'Buy goods',
  words: (st: State, j: Job) => {
    const b = j.owner.type === 'household' ? st.plans.households.get(j.owner.id)?.buy : null;
    if (!b) return {};
    const what = b.good === 'wood' ? 'firewood' : b.good.split('/')[0] === 'metal' ? b.good.split('/')[1] : b.good;
    return onFoot(b.good)
      ? { verb: `Gathering the ${what} bought`, go: `Going to buy ${what}`, back: `Leading the ${what} home` }
      : { verb: `Loading the ${what}`, go: `Going to buy ${what}`, back: `Carrying the ${what} home` };
  },
  at: ['farm'],
  needs: [],
  gives: ['timber', 'firewood'],
  per: { gives: { timber: load, firewood: load } }, // a back load bought (tripOf)
  label: 'Buying goods',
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
    if (
      from.dissolved ||
      from.farmstead === null ||
      spare(st, from, b.good) + TOLERANCE < Math.min(b.n, tripOf(st, b.good))
    )
      return; // once ready
    if (!byLand(st, f.village, st.farmsteads[from.farmstead].village)) return; // fetched by boat (sim/seabuy)
    if (onFoot(b.good) && stalled(c)) return; // no sheep is led through the winter
    post(`buy:h${hh.id}:${b.from}`, st.farmsteads[from.farmstead].house, { farm: f, from: b.from });
  },
};
M_sim_methods.carry(KIND, 'buy', {
  look: 'logs',
  words: 'Carrying home what was bought',
  deliver: (st: State, j: Job, hh: Household) => boughtHome(st, j, hh), // left at the door: the load is the seller's until it is paid
  name: 'bought',
  op: 'load',
  run: () => TRAVEL.load,
  met: (st: State, g: Goal) => (g.job.made || 0) > 0,
});
// The kinds of event it writes on the record (sim/eventkinds): what was still owed of an order, lapsed
eventKinds('sim/woodsale', { order: { keep: 'short' } });
// the kind of promise a sale's yes makes (sim/obligations): one term, the order's lapse; nothing follows its end but the order's own review
Obligations.kind('order', { every: null, term: (t: number) => t + BUY.lapse, ended: () => 'lapsed' });
jobs('sim/woodsale', { buy: KIND }, { buy: [530, ['farmAfterPlans', 350]] });
export {
  BUY,
  KIND,
  reviewBuy,
  orderMet,
  dropBuy,
  purchaseOf,
  notOnFoot,
  order,
  asking,
  onOrder,
  promised,
  spare,
  takes,
  seek,
  seekGood,
  sells,
  lotFor,
  wouldOrder,
  fuelShort,
  timberShort,
  goodShort,
  unitPrice,
};

// @sys sim/fair [agency]: the fair (VB-302; design.md, The fair: barter between villages): a dealer of each household at a gathering carries its
import type {
  State,
  Household,
  Pawn,
  Offer,
  OfferSide,
  Load,
  Lot,
  FairDay,
  FairRecord,
  Quanta,
  CommandOf,
} from '../types.ts';
import type { Cal } from './rules.ts';
import * as VB from '../vb.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import * as Norms from './norms.ts';
import { DAY, TRAVEL, GATHERING, cal } from './rules.ts';
import * as Rules from './registry.ts';
import { on } from './events.ts';
import { issue, register } from './commands.ts';
import { next as rnd } from './rng.ts';
import { log, personEvent, fullName, living, age, unplanned } from './records.ts';
import { book, remember } from './relations.ts';
import { herdOf, makeHerd, hasTeam } from './herds.ts';
import * as Lying from './lying.ts';
import * as Goods from './goods.ts';
import { takeFood, addFood, larderOf } from './larder.ts';
import * as Stores from './stores.ts';
import { floorOf } from './hunger.ts';
import * as Offers from './offers.ts';
import { needValue, propriety, spares, KEEPING } from './exchange.ts';
import * as Carts from './carts.ts';
import { bed, travelling, placeOf, tileAt } from './pose.ts';
//   household's margin as a load, swaps it in whole quanta with the dealers it meets there (need accepts, customary worth books the
//   residual as goodwill), and carries what it holds home; the swap (an offer on the basis `swap` of sim/offers, settled by the verb
//   `swap`), the fair's counts and its log line
// @state pawn.load: absent or null, else {household (the household whose goods it carries), until (the game hour the gathering ends:
//   from then the load goes into that household's store once its dealer is home), lots[] ({good, n (units: rations, barrels, hides), parts
//   (grain: rations by crop), until (a larder good's: when it spoils), head (an animal's: its record in the herd it left, the lot one
//   head), got (true: taken in a swap, to be passed on)}), cap (what the load may weigh: the back's, or the cart's it has out, VB-1478)}:
//   what the pawn carries to exchange. Written only here; plain data, saved with the pawn.
// @state st.fair: absent until the first load, else {loads[] (ids of the pawns with a load, in the order they were loaded), fairs[] (the
//   fairs held this year: {host (village), year, dealers, proposals, deals, worth ({good: rations of customary worth that changed hands}),
//   noChange (refused deals both sides would have taken at a ratio whole quanta cannot make), hard (hard bargains), told (its log line is
//   written)}), goods ({good: {packed, home, laid, lost}}: units packed from the stores, put back, laid where a dealer fell on the road (sim/lying),
//   and lost with it)}.
//   Written only here; plain data, saved.

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/fair', {
  fair: {}, // the fair at a gathering: its deals, what changed hands, those that failed for want of change (VB-302)
  swap: { keep: 'short' }, // a deal at the fair, each side's (VB-302)
});

// The tunables (the agent's starting values; design.md, The fair): the goods a load may hold (an animal walks beside its dealer and weighs nothing, VB-1478);
// the most animals a dealer leads (animals); the weight of a lump in rations of a back load (3 sacks or lots, or 2 barrels, a back; a
// hide is light); the hours of a fair's day in
// which dealers propose, a slice of them each hour, [from, to); the others it proposes to after its partners; a quantum is packed while
// giving it up costs its household at most `bring` times its customary worth (its margin), and `room` of the back load is left for
// what it takes (a sack, or a lot); the played pawn's hours to answer.
const ANIMALS = ['cattle/heifer', 'cattle/steer', 'cattle/cow']; // an ox is the team's, and stays
// The weight in rations of a back load of each lump (goods' lump name); a lump not listed here weighs nothing (sim/asks carried).
const WEIGHT: Record<string, number> = { sack: 10, lot: 10, barrel: 15, hide: 5, bloom: 5, whetstone: 1, head: 0 };
const FAIR = {
  goods: [
    'grain',
    'butter',
    'salt meat',
    'dried fish',
    'tar',
    'hide',
    'salt',
    'iron',
    'whetstone/slate',
    'whetstone/sandstone',
    ...ANIMALS,
  ],
  animals: 2,
  weight: WEIGHT,
  hours: [10, 16],
  others: 4,
  bring: 1,
  room: 10,
  answerHours: 1,
};
const TOLERANCE = 1e-9;
const worth = (good: string) => Norms.norm('worth', good);
const quantum = (good: string) => Goods.goodOf(good).quantum;
const weightOf = (good: string) => FAIR.weight[Goods.goodOf(good).lump as keyof typeof FAIR.weight];
const isAnimal = (good: string) => Goods.goodOf(good).unit === 'head';
const inLarder = (good: string) => good !== 'grain' && Goods.goodOf(good).class === 'food';
// The load dealer id carries: read where a swap's check has already found both carry one (swapWhy).
function loadOf(st: State, id: number): Load {
  const l = st.pawns[id].load;
  if (!l) throw new Error(`pawn ${id} deals without a load`);
  return l;
}
const fairOf = (st: State): FairRecord => st.fair || (st.fair = { loads: [], fairs: [], goods: {} });
const tally = (st: State, good: string) => {
  const g = fairOf(st).goods;
  return g[good] || (g[good] = { packed: 0, home: 0, laid: 0, lost: 0 });
};
// ---- a load: lots of goods in a pawn's custody ----
// Units of `good` in load l; its weight in rations of a back load; the customary worth of the keeping goods it took to pass on.
function held(l: Load, good: string) {
  let n = 0;
  for (const x of l.lots) if (x.good === good) n += x.n;
  return n;
}
function weight(l: Load) {
  let w = 0;
  for (const x of l.lots) w += (x.n / quantum(x.good)) * weightOf(x.good);
  return w;
}
function kept(l: Load) {
  let v = 0;
  for (const x of l.lots) if (x.got && Goods.goodOf(x.good).keeping) v += (x.n / quantum(x.good)) * worth(x.good);
  return v;
}
// The goods load l holds, each once, in FAIR.goods' order
const goodsIn = (l: Load) => FAIR.goods.filter((g) => held(l, g) >= quantum(g) - TOLERANCE);
// n units of `good` taken out of load l, the lots that spoil first first (grain's crops in proportion): the lots taken
function takeOut(l: Load, good: string, n: number) {
  const out: Lot[] = [];
  const lots = l.lots.filter((x) => x.good === good).sort((a, b) => (a.until ?? Infinity) - (b.until ?? Infinity));
  for (const x of lots) {
    if (n <= TOLERANCE) break;
    const k = Math.min(x.n, n),
      part: Lot = { good, n: k };
    if (x.parts) {
      const parts: Record<string, number> = {};
      for (const c in x.parts) {
        parts[c] = (x.parts[c] * k) / x.n;
        x.parts[c] -= parts[c];
      }
      part.parts = parts;
    }
    if (x.until !== undefined) part.until = x.until;
    if (x.head) part.head = x.head;
    x.n -= k;
    n -= k;
    out.push(part);
  }
  l.lots = l.lots.filter((x) => x.n > TOLERANCE);
  return out;
}
// What household hh can spare of a good for the load: grain above its floor, the rest what it holds
function spare(st: State, hh: Household, good: string) {
  if (good === 'grain') return Stores.grainOf(hh) - floorOf(st, hh);
  if (isAnimal(good)) {
    const subtype = Goods.goodOf(good).subtype;
    return hh.farmstead !== null && subtype !== null && spares(st, hh, subtype) ? 1 : 0;
  }
  if (good === 'tar') return hh.tar || 0;
  if (good === 'hide') return hh.hides || 0;
  if (good === 'salt') return hh.salt || 0; // boiled at a spring (VB-700)
  if (good === 'iron') return hh.iron || 0; // smelted from bog ore (VB-701)
  if (Goods.kindIn(good) !== null && Goods.baseOf(good) === 'whetstone') return Stores.heldOf(hh, good); // VB-743
  return larderOf(hh, good);
}
VB.counter(
  'fairPack',
  "A good weighed for a dealer's load as it sets out for the gathering, once a year (sim/fair, VB-302)",
);
// What giving up a quantum of `good` costs household hh by need, against its customary worth; null when it has none to spare
function cost(st: State, hh: Household, good: string) {
  VB.count.fairPack++;
  return spare(st, hh, good) + TOLERANCE < quantum(good) ? null : -needValue(st, hh, good, -1) / worth(good);
}
// A quantum of `good` taken from household hh's store into a lot, through sim/stores with the reason 'fair'
function packLot(st: State, hh: Household, good: string): Lot {
  const n = quantum(good),
    why = { kind: 'fair', to: 'the fair' };
  if (isAnimal(good)) {
    // the head leaves its herd (as sim/droving's giveAnimal takes it; its hay stays in the barn, the beast is back in days)
    const src = herdOf(st, hh, 'cattle');
    if (!src) throw new Error(`${good} packed without a herd`); // spare counts a head only in a herd
    const [head] = src.head.splice(
      src.head.findIndex((h) => h.kind === Goods.goodOf(good).subtype),
      1,
    );
    src.cull = src.cull.filter((e) => src.head.some((h) => h.id === e.head));
    return { good, n: 1, head };
  }
  if (good === 'grain') {
    const parts: Record<string, number> = {};
    return { good, n: Stores.takeSpare(st, hh, n, why, parts), parts };
  }
  if (!inLarder(good)) return { good, n: Stores.take(st, hh, good, n, why) };
  let until = Infinity;
  for (const x of hh.larder) if (x.kind === good && x.n > TOLERANCE) until = Math.min(until, x.until);
  const got = takeFood(st, hh, n, Infinity, good);
  Stores.record(st, hh, good, -got, why);
  return { good, n: got, until };
}
// Lot x goes into household hh's store (a larder good spoils by its own date)
function unpackLot(st: State, hh: Household, x: Lot) {
  const why = { kind: 'fair', from: 'the fair' };
  const herd = x.head ? herdOf(st, hh, 'cattle') || makeHerd(st, hh, 'cattle') : null;
  if (herd && x.head)
    herd.head.push(x.head); // led home by the dealer who got it
  else if (x.good === 'grain') Stores.put(st, hh, 'grain', x.n, why, x.parts);
  else if (!inLarder(x.good)) Stores.put(st, hh, x.good, x.n, why);
  else {
    addFood(st, hh, x.good, x.n, Math.max(0, ((x.until ?? Infinity) - st.t) / DAY));
    Stores.record(st, hh, x.good, x.n, why);
  }
  tally(st, x.good).home += x.n;
}
// The dealer of household hh sets out for the gathering (sim/gathering's 'gatheringSetOut', as it takes its pack): the household's first
// goer of GATHERING.adult or more loads its margin, the goods that cost it least by need against their worth first, a quantum while
// giving it up costs no more than FAIR.bring times its worth, up to a back load (TRAVEL.load) less FAIR.room for what it takes. One with
// nothing to spare carries none.
function loadUp(st: State, d: { pawn: number; household: number | null; until: number }) {
  if (d.household === null) return; // a pawn of no household deals for none
  const p = st.pawns[d.pawn],
    hh = st.households[d.household];
  if (!p.alive || p.load || age(st, p) < GATHERING.adult || hh.dissolved) return;
  const f = fairOf(st);
  if (f.loads.some((id: number) => st.pawns[id].load?.household === hh.id)) return;
  const order: [number, string][] = [];
  for (const g of FAIR.goods) {
    const c = cost(st, hh, g);
    if (c !== null && c <= FAIR.bring) order.push([c, g]);
  }
  order.sort((a, b) => a[0] - b[0] || FAIR.goods.indexOf(a[1]) - FAIR.goods.indexOf(b[1]));
  const lots: Lot[] = [];
  // what it carries: the household's best cart free, an ox cart if its team is (sim/carts), else the back's load
  let w = 0,
    animals = 0;
  const cap = hh.farmstead === null ? TRAVEL.load : Carts.lend(st, hh, p.id, hasTeam(st, hh));
  for (const [, g] of order)
    while (w + weightOf(g) <= cap - FAIR.room + TOLERANCE) {
      if (isAnimal(g) && animals >= FAIR.animals) break;
      const c = cost(st, hh, g);
      if (c === null || c > FAIR.bring) break;
      const x = packLot(st, hh, g);
      tally(st, g).packed += x.n;
      lots.push(x);
      w += weightOf(g);
      if (isAnimal(g)) animals++;
    }
  if (!lots.length) {
    Carts.unlend(st, hh, p.id, false);
    return;
  }
  p.load = { household: hh.id, until: d.until, lots, cap };
  f.loads.push(p.id);
}
on('gatheringSetOut', loadUp);
// The load goes home: its lots into the household's store (the one it was packed for, else the dealer's own), or lost with nobody to
// take them; the dealer carries none. The swaps it offered or was offered that are still open lapse with the load they were to be
// made from (VB-1598: the played pawn's answer was waited for; the question leaves its prompt with the offer), before the goods go.
function unload(st: State, p: Pawn, lost = false) {
  const l = p.load,
    f = fairOf(st);
  if (!l) return;
  for (const o of st.offers.filter((x) => x.basis === 'swap' && (x.from === p.id || x.to === p.id)))
    Offers.conclude(st, o, p.alive ? 'the fair is over' : `${fullName(p)} has died`);
  let hh: Household | null = st.households[l.household];
  if (hh.dissolved)
    hh = p.household === null || st.households[p.household].dissolved ? null : st.households[p.household];
  for (const x of l.lots)
    if (hh && !lost && (!x.head || hh.farmstead !== null)) unpackLot(st, hh, x);
    else tally(st, x.good).lost += x.n;
  const owner = st.households[l.household];
  if (!owner.dissolved) Carts.unlend(st, owner, p.id); // the cart and its team are home
  p.load = null;
  f.loads.splice(f.loads.indexOf(p.id), 1);
}
// A dealer is home: in its house for the night, not away, at no occasion
function atHome(st: State, p: Pawn) {
  const a = st.agents[p.id];
  if (!a || a.away !== undefined || a.occasion != null || !a.inside || p.household === null) return false;
  const hh = st.households[p.household];
  return !hh.dissolved && hh.farmstead !== null && bed(st, a) === st.farmsteads[hh.farmstead].house;
}
// A dealer who dies: at home its load goes into the store; on the road its grain lies where it fell, for its household to fetch
// (sim/lying), and the rest is lost (counted)
on('died', (st: State, d: { pawn: number }) => {
  const p = st.pawns[d.pawn],
    l = p.load;
  if (!l) return;
  if (atHome(st, p)) return unload(st, p);
  const a = st.agents[p.id],
    hh = st.households[l.household];
  if (a && !hh.dissolved)
    for (const x of takeOut(l, 'grain', held(l, 'grain'))) {
      const [px, py] = travelling(a) ? placeOf(st, a) : [a.x, a.y];
      Lying.leave(
        st,
        'leftGrain',
        x.n,
        tileAt(st, px, py),
        { type: 'household', id: hh.id },
        { x: px, y: py, of: { parts: x.parts } },
      );
      tally(st, 'grain').laid += x.n;
    }
  // an animal on the road is found by its household's own: it goes back to the herd it left
  if (a && !hh.dissolved && hh.farmstead !== null)
    for (const x of l.lots)
      if (x.head) {
        unpackLot(st, hh, x);
        x.n = 0;
      }
  l.lots = l.lots.filter((x) => x.n > TOLERANCE);
  unload(st, p, true);
});
// ---- the swap ----
// Whether pawns a and b are in one place: at one occasion, or on one tile and neither on the road (Kim, 16 Nov: a swap is never agreed
// at a distance)
function together(st: State, a: number, b: number) {
  const x = st.agents[a],
    y = st.agents[b];
  if (!x || !y) return false;
  if (x.occasion != null) return x.occasion === y.occasion;
  return !travelling(x) && !travelling(y) && tileAt(st, ...placeOf(st, x)) === tileAt(st, ...placeOf(st, y));
}
let allowFrac = false; // SHADOW (fair-trade investigation): fractional quanta in the shadow's checks only
const termsOk = (t: Quanta | undefined): boolean =>
  !!t && FAIR.goods.includes(t.good) && (allowFrac || (process.env.FAIR_VARIANT || "").includes("half") || Number.isInteger(t.n)) && t.n > 0;
// Why pawn `from` may not swap `gives` (quanta of a good from its load) for `wants` (quanta from pawn to's), or null: both living with a
// load, in one place, the goods held, custom allows them (land is never offered), and both loads still within a back load after.
function swapWhy(
  st: State,
  from: number,
  to: number | OfferSide,
  gives: Quanta | undefined,
  wants: Quanta | undefined,
) {
  const p = st.pawns[from],
    q = typeof to === 'number' && Number.isInteger(to) ? st.pawns[to] : null;
  if (typeof to !== 'number' || !q || !q.alive || from === to) return `there is no other pawn ${to} to deal with`;
  const pl = p.load,
    ql = q.load;
  if (!pl || !ql) return 'each deals from a load it carries';
  if (pl.household === ql.household) return 'one does not deal with its own household';
  if (st.households[pl.household].dissolved || st.households[ql.household].dissolved)
    return 'one deals for a household that is gone';
  if (!gives || !wants || !termsOk(gives) || !termsOk(wants) || gives.good === wants.good)
    return `cannot swap ${JSON.stringify(gives)} for ${JSON.stringify(wants)}`;
  if (!together(st, from, to)) return `${fullName(p)} and ${fullName(q)} are not in one place`;
  const g = gives.n * quantum(gives.good),
    t = wants.n * quantum(wants.good);
  if (held(pl, gives.good) + TOLERANCE < g) return `${fullName(p)} carries no ${g} ${gives.good}`;
  if (held(ql, wants.good) + TOLERANCE < t) return `${fullName(q)} carries no ${t} ${wants.good}`;
  const wg = gives.n * weightOf(gives.good),
    wt = wants.n * weightOf(wants.good);
  if (weight(pl) - wg + wt > pl.cap + TOLERANCE || weight(ql) - wt + wg > ql.cap + TOLERANCE)
    return 'it would load one of them beyond its load';
  const hp = st.households[pl.household],
    hq = st.households[ql.household];
  if (propriety(st, hp, gives.good, wants.good) === 'none' || propriety(st, hq, wants.good, gives.good) === 'none')
    return 'custom does not allow it';
  return null;
}
const ctx: { giver: number | null; receiver: number | null; from: Household | null; to: Household | null } = {
  giver: null,
  receiver: null,
  from: null,
  to: null,
}; // reused, so the allowance allocates nothing
VB.counter(
  'fairWeigh',
  'A swap weighed by a dealer at the fair: the dealers present times their proposals, three days a year (sim/fair, VB-302)',
);
// How pawn `me` (dealing for its load's household) weighs giving `gives` for `wants` from pawn `other`: {gain (by need), allowance (toward
// the other: goodwill and opinion, near zero between strangers), floorOk, accept}. The quanta may be fractional, to ask what a deal at
// an exact ratio would do (the count of deals that failed for want of change).
function weigh(st: State, me: number, other: number, gives: Quanta, wants: Quanta) {
  VB.count.fairWeigh++;
  const l = loadOf(st, me),
    hh = st.households[l.household],
    oh = st.households[loadOf(st, other).household];
  // a keeping good is given up at its worth at least, as anyone takes it at its worth (design.md, Keeping goods): it passes for need,
  // not round the green
  const give = needValue(st, hh, gives.good, -gives.n),
    cost = Math.max(-give, Goods.goodOf(gives.good).keeping ? gives.n * worth(gives.good) : 0);
  const gain = needValue(st, hh, wants.good, wants.n, kept(l)) - cost;
  ctx.giver = me;
  ctx.receiver = other;
  ctx.from = hh;
  ctx.to = oh;
  const allowance = Rules.value(st, 'dealAllowance', ctx);
  ctx.from = ctx.to = null;
  // food given from the load leaves the household its floor, counting what it carries (the store itself is not touched by a deal)
  const floorOk =
    gives.good !== 'grain' ||
    Stores.grainOf(hh) + held(l, 'grain') - gives.n * quantum('grain') >= floorOf(st, hh) - TOLERANCE;
  const slack = +(process.env.FAIR_SLACK || 0) * Math.max(gives.n * worth(gives.good), wants.n * worth(wants.good));
  return { gain, allowance, floorOk, accept: floorOk && gain + allowance >= -slack - TOLERANCE };
}
const words = (t: Quanta) => {
  const g = Goods.goodOf(t.good);
  return `${t.n} ${g.lump}${t.n === 1 ? '' : 's'}${g.lump === t.good ? '' : ` of ${t.good}`}`;
};
// The fair at the occasion pawn id stands at (a day of a gathering), or null
function fairAt(st: State, id: number) {
  const a = st.agents[id],
    o = a && a.occasion != null ? st.occasions.find((x) => x.id === a.occasion) : null;
  if (!o || o.kind !== 'gathering') return null;
  const year = cal(st.t).year,
    f = fairOf(st);
  let r: FairDay | undefined = f.fairs.find((x) => x.host === o.village && x.year === year);
  if (!r) {
    r = { host: o.village, year, dealers: 0, proposals: 0, deals: 0, worth: {}, noChange: 0, hard: 0, told: false };
    f.fairs.push(r);
  }
  return r;
}
// The verb's act (only the verb `swap` calls it): the goods change loads, custody to custody, and the residual in customary worth is
// booked between the two who dealt; a hard bargain is remembered against the side that drove it.
function swapLoads(st: State, c: CommandOf<'swap'>) {
  const from = c.actor,
    to: number = c.target,
    { gives, wants } = c.args;
  if (!gives || !wants) return; // the check has found both
  const p = st.pawns[from],
    q = st.pawns[to];
  const pl = loadOf(st, from),
    ql = loadOf(st, to);
  const a = takeOut(pl, gives.good, gives.n * quantum(gives.good)),
    b = takeOut(ql, wants.good, wants.n * quantum(wants.good));
  for (const x of a) ql.lots.push({ ...x, got: true });
  for (const x of b) pl.lots.push({ ...x, got: true });
  const { give: wg, get: wt } = worthOf(gives, wants);
  if (wg > wt) book(st, from, to, wg - wt);
  else if (wt > wg) book(st, to, from, wt - wg);
  const hp = st.households[pl.household],
    hq = st.households[ql.household],
    fair = fairAt(st, from);
  let hard = false;
  if (propriety(st, hp, gives.good, wants.good) === 'hard') {
    remember(st, from, to, 'hardBargain'); // the side that gave its animal for food in want remembers the one who drove it
    hard = true;
  }
  if (propriety(st, hq, wants.good, gives.good) === 'hard') {
    remember(st, to, from, 'hardBargain');
    hard = true;
  }
  if (fair) {
    fair.deals++;
    if (hard) fair.hard++;
    fair.worth[gives.good] = (fair.worth[gives.good] || 0) + wg;
    fair.worth[wants.good] = (fair.worth[wants.good] || 0) + wt;
  }
  const text = (x: Quanta, y: Quanta, other: number) =>
    `Swapped ${words(x)} for ${words(y)} with ${fullName(st.pawns[other])}`;
  personEvent(st, from, 'swap', text(gives, wants, to), { other: to, n: Math.round(wg) });
  personEvent(st, to, 'swap', text(wants, gives, from), false);
}
// swap(target, {gives, wants}): the actor gives `gives` ({good, n quanta}) from its load for `wants` from the target's, settling an offer
// on the basis `swap` both said yes to: everything changes or nothing (target-v2, 4.1)
register('swap', {
  check: (st: State, c: CommandOf<'swap'>) =>
    living(st, c.actor) ||
    (c.source !== 'offer' ? 'a swap is settled from an offer both said yes to' : null) ||
    swapWhy(st, c.actor, c.target, c.args && c.args.gives, c.args && c.args.wants),
  run: (st: State, c: CommandOf<'swap'>) => swapLoads(st, c),
});
// The basis `swap` (VB-690): the maker offers goods from its load for goods from the other's, and weighs it first (the played pawn is not
// bound by its allowance: The gift, The player's gift); the other answers by its need and allowance. A no is no slight: nobody
// remembers it, and the fair counts it.
Offers.basis('swap', {
  books: 'goodwill',
  wait: () => FAIR.answerHours / DAY,
  memory: false,
  what: (st: State, o: Offer) => `a swap of ${words(o.gives)} for ${words(o.wants)}`,
  check: (st: State, o: Offer, c) => {
    const from = Offers.pawnSide(o.from, 'swap');
    const why = swapWhy(st, from, o.to, o.gives, o.wants);
    if (why) return why;
    if (c.source !== 'player' && !weigh(st, from, Offers.pawnSide(o.to, 'swap'), o.gives, o.wants).accept)
      return `${fullName(st.pawns[from])} would not gain by it`;
    return {};
  },
  answers: (st: State, o: Offer) => [{ key: 'to', by: Offers.pawnSide(o.to, 'swap'), yes: null }],
  // both still carry their loads: an open swap lapses when either is unpacked (unload)
  weigh: (st: State, o: Offer) =>
    weigh(st, Offers.pawnSide(o.to, 'swap'), Offers.pawnSide(o.from, 'swap'), o.wants, o.gives).accept,
  refused: () => {},
  settle: (st: State, o: Offer) =>
    issue(st, {
      actor: Offers.pawnSide(o.from, 'swap'),
      verb: 'swap',
      target: Offers.pawnSide(o.to, 'swap'),
      args: { gives: o.gives, wants: o.wants },
      source: 'offer',
    }),
});
// What the played pawn is told before it gives grain below its household's floor in a swap (The gift, The player's gift): null, or the
// rations under the floor after it. Reads only.
function swapWarning(st: State, id: number, gives: Quanta | undefined) {
  const l = st.pawns[id].load;
  if (!l || !gives || gives.good !== 'grain') return null;
  const hh = st.households[l.household],
    below = floorOf(st, hh) - (Stores.grainOf(hh) + held(l, 'grain') - gives.n * quantum('grain'));
  return below > TOLERANCE ? { below } : null;
}
// ---- the player's swap (VB-303; design.md, The gathering, What the player sees) ----
// A swap's customary worth, in rations: {give, get}, of what the actor gives and of what it gets; the residual booked is give less get.
// One reckoning, for the swap (swapLoads) and for what its dialog says would be booked (swapTerms).
const worthOf = (gives: Quanta, wants: Quanta) => ({
  give: gives.n * worth(gives.good),
  get: wants.n * worth(wants.good),
});
// A load's goods as the swap dialog shows them: each good it holds a quantum of, {good, n (whole quanta), lump, worth (rations of
// customary worth a quantum)}
const sideOf = (l: Load) =>
  goodsIn(l).map((g) => ({
    good: g,
    n: Math.floor(held(l, g) / quantum(g) + TOLERANCE),
    lump: Goods.goodOf(g).lump,
    worth: worth(g),
  }));
// The fair pawn id is at, as its dialog shows it: null when it carries no load or stands at no gathering; else {mine (its load's
// goods), dealers[] ({id, household, goods}: those at the same gathering, in one place with it by swapWhy's measure, with a load of another
// household, by id)}. Reads only.
function fairSides(st: State, id: number) {
  const p = st.pawns[id],
    a = st.agents[id],
    l = p && p.load;
  if (!p || !p.alive || !l || !a || a.occasion == null || !st.fair) return null;
  const o = st.occasions.find((x) => x.id === a.occasion);
  if (!o || o.kind !== 'gathering') return null;
  const dealers: { id: number; household: number; goods: ReturnType<typeof sideOf> }[] = [];
  for (const d of st.fair.loads) {
    const ql = st.pawns[d].load,
      b = st.agents[d];
    if (d === id || !st.pawns[d].alive || !ql || ql.household === l.household || !b || b.occasion !== o.id) continue;
    dealers.push({ id: d, household: ql.household, goods: sideOf(ql) });
  }
  dealers.sort((x, y) => x.id - y.id);
  return { mine: sideOf(l), dealers };
}
// A swap's terms as the dialog shows them before it is offered: {why (null, or why it cannot be offered: sim/fair's swapWhy), give and get
// (the customary worth, in rations, of what the player gives and of what it asks), residual (give less get: what the other would owe it,
// booked as goodwill; below 0, what it would owe), warning (swapWarning: grain under its household's floor)}. Reads only.
function swapTerms(st: State, id: number, other: number, gives: Quanta, wants: Quanta) {
  const { give, get } = worthOf(gives, wants);
  return {
    why: swapWhy(st, id, other, gives, wants),
    give,
    get,
    residual: give - get,
    warning: swapWarning(st, id, gives),
  };
}
// ---- finding deals (design.md, The fair: Trade partners; Cost) ----
// Whether a deal would only pass one keeping good for another: dealer `me` needs what it would take (its need alone, with no room left
// for goods to pass on) no more than what it would give. Such a deal moves no need, only lumps between friends; nobody proposes it.
function passesOnly(st: State, me: number, gives: Quanta, wants: Quanta) {
  if (!Goods.goodOf(gives.good).keeping || !Goods.goodOf(wants.good).keeping) return false;
  const hh = st.households[loadOf(st, me).household];
  return needValue(st, hh, wants.good, wants.n, KEEPING.cap) <= -needValue(st, hh, gives.good, -gives.n) + TOLERANCE;
}

// ===== SHADOW (investigation only, not for merge): at each proposal, which other ways of dealing would have found a deal both take =====
const SH: Record<string, number> = ((globalThis as any).__FAIR_SHADOW = (globalThis as any).__FAIR_SHADOW || {});
const shInc = (k: string) => (SH[k] = (SH[k] || 0) + 1);
const SHW: Record<string, number> = ((globalThis as any).__FAIR_SHADOW_W = (globalThis as any).__FAIR_SHADOW_W || {});
const shW = (k: string, w: number) => (SHW[k] = (SHW[k] || 0) + w);
// both sides' margins (gain + allowance) on a swap, or null when it cannot be made
function margins(st: State, me: number, other: number, gives: Quanta, wants: Quanta, frac = false) {
  allowFrac = frac;
  const why = swapWhy(st, me, other, gives, wants);
  allowFrac = false;
  if (why) return null;
  if (passesOnly(st, me, gives, wants)) return null;
  const a = weigh(st, me, other, gives, wants),
    b = weigh(st, other, me, wants, gives);
  if (!a.floorOk || !b.floorOk) return null;
  return { a: a.gain + a.allowance, b: b.gain + b.allowance };
}
// a bundle: me gives n1 of g1 and 1 of g2 for tn of t; margins by summing need over the two goods given
function bundleMargins(st: State, me: number, other: number, g1: string, n1: number, g2: string, t: string, tn: number) {
  const m1 = margins(st, me, other, { good: g1, n: n1 }, { good: t, n: tn });
  const m2 = margins(st, me, other, { good: g2, n: 1 }, { good: t, n: tn });
  if (!m1 || !m2) return null;
  const l = loadOf(st, me),
    hh = st.households[l.household],
    oh = st.households[loadOf(st, other).household];
  const cost = (h: Household, g: string, n: number) =>
    Math.max(-needValue(st, h, g, -n), Goods.goodOf(g).keeping ? n * worth(g) : 0);
  const aGain = needValue(st, hh, t, tn, kept(l)) - cost(hh, g1, n1) - cost(hh, g2, 1);
  const ql = loadOf(st, other);
  const bGain =
    needValue(st, oh, g1, n1, kept(ql)) + needValue(st, oh, g2, 1, kept(ql) + n1 * worth(g1)) - cost(oh, t, tn);
  // allowances as read in the single-good weighs (same pair)
  const wA = weigh(st, me, other, { good: g1, n: n1 }, { good: t, n: tn }),
    wB = weigh(st, other, me, { good: t, n: tn }, { good: g1, n: n1 });
  return { a: aGain + wA.allowance, b: bGain + wB.allowance };
}
function shadow(st: State, me: number, other: number, best: { gives: Quanta; wants: Quanta } | null) {
  const pl = st.pawns[me].load!,
    ql = st.pawns[other].load!;
  shInc('meetings');
  const found: Record<string, boolean> = {};
  const dealWorth = (g: Quanta, w: Quanta) => Math.max(g.n * worth(g.good), w.n * worth(w.good));
  // 0: today's proposal, as the other would answer it
  if (best) {
    const m = margins(st, me, other, best.gives, best.wants);
    if (m && m.b >= -TOLERANCE) found.base = true;
    if (m)
      for (const s of [0.1, 0.25])
        if (m.b >= -s * dealWorth(best.gives, best.wants) - TOLERANCE) found['slack' + s] = true;
  }
  const G = goodsIn(pl),
    T = goodsIn(ql);
  for (const g of G)
    for (const t of T) {
      if (g === t) continue;
      // 1: haggling: any whole quanta 1..6 on each side that both take
      for (let gn = 1; gn <= 6; gn++)
        for (let tn = 1; tn <= 6; tn++) {
          if (held(pl, g) + TOLERANCE < gn * quantum(g) || held(ql, t) + TOLERANCE < tn * quantum(t)) continue;
          const m = margins(st, me, other, { good: g, n: gn }, { good: t, n: tn });
          if (!m) continue;
          const dw = dealWorth({ good: g, n: gn }, { good: t, n: tn });
          if (m.a >= -TOLERANCE && m.b >= -TOLERANCE) found.haggle = true;
          if (m.a >= -0.1 * dw - TOLERANCE && m.b >= -0.1 * dw - TOLERANCE) found.haggleSlack = true;
        }
      // 2: half lots for the food goods (quantum 10 rations: a half sack), whole quanta otherwise
      const sg = quantum(g) >= 10 ? 0.5 : 1,
        stp = quantum(t) >= 10 ? 0.5 : 1;
      for (let gn = sg; gn <= 6; gn += sg)
        for (let tn = stp; tn <= 6; tn += stp) {
          if (held(pl, g) + TOLERANCE < gn * quantum(g) || held(ql, t) + TOLERANCE < tn * quantum(t)) continue;
          const m = margins(st, me, other, { good: g, n: gn }, { good: t, n: tn }, true);
          if (m && m.a >= -TOLERANCE && m.b >= -TOLERANCE) found.half = true;
        }
      // 3: the exact ratio, the residual a debt to be settled later (whole quanta given, the other side by worth)
      for (let gn = 1; gn <= 3; gn++) {
        const tn = (gn * worth(g)) / worth(t);
        if (held(pl, g) + TOLERANCE < gn * quantum(g) || held(ql, t) + TOLERANCE < tn * quantum(t)) continue;
        const m = margins(st, me, other, { good: g, n: gn }, { good: t, n: tn }, true);
        if (m && m.a >= -TOLERANCE && m.b >= -TOLERANCE) found.exact = true;
      }
      // 4: bundles: n1 of g plus one of a second good of mine, for tn of t
      for (const g2 of G) {
        if (g2 === g || g2 === t) continue;
        for (let n1 = 1; n1 <= 3; n1++)
          for (let tn = 1; tn <= 4; tn++) {
            if (held(pl, g) + TOLERANCE < n1 * quantum(g) || held(ql, t) + TOLERANCE < tn * quantum(t)) continue;
            const m = bundleMargins(st, me, other, g, n1, g2, t, tn);
            if (m && m.a >= -TOLERANCE && m.b >= -TOLERANCE) found.bundle = true;
          }
      }
    }
  for (const k of Object.keys(found)) shInc(k);
  if (found.haggle || found.half || found.exact || found.bundle) shInc('anyNoDebt');
  if (Object.keys(found).length) shInc('any');
  // the goods pairs where only the exact ratio works (what wants change)
  if (best && !found.base) shInc('baseFail_' + best.gives.good + '>' + best.wants.good);
}
// Dealer `me` proposes to `other` the deal best for itself that it would take, among one quantum of each of the other's goods for the
// whole quanta of each of its own nearest its worth, and one of its own for the other's nearest; it makes the offer, and the other
// answers. A refused deal that both would have taken at the exact ratio of worth failed for want of change.
function propose(st: State, fair: FairDay, me: number, other: number) {
  const pl = st.pawns[me].load,
    ql = st.pawns[other].load;
  if (!pl || !ql || pl.household === ql.household) return;
  let best: { gives: Quanta; wants: Quanta; score: number } | null = null;
  for (const g of goodsIn(pl))
    for (const t of goodsIn(ql)) {
      if (g === t) continue;
      const k = worth(t) / worth(g);
      const V = process.env.FAIR_VARIANT || '';
      const grid = V.includes('grid'),
        half = V.includes('half');
      const cands: number[][] = [];
      if (grid) {
        const sg = half && quantum(g) >= 10 ? 0.5 : 1,
          stp = half && quantum(t) >= 10 ? 0.5 : 1;
        for (let a = sg; a <= 6 + TOLERANCE; a += sg) for (let b = stp; b <= 6 + TOLERANCE; b += stp) cands.push([a, b]);
      } else if (half) {
        const r2 = (x: number, q: number) => (q >= 10 ? Math.max(0.5, Math.round(x * 2) / 2) : Math.max(1, Math.round(x)));
        cands.push([r2(k, quantum(g)), 1], [1, r2(1 / k, quantum(t))]);
      } else
        cands.push([Math.max(1, Math.round(k)), 1], [1, Math.max(1, Math.round(1 / k))]);
      for (const [gn, tn] of cands) {
        const gives = { good: g, n: gn },
          wants = { good: t, n: tn };
        if (half) allowFrac = true;
        const why = swapWhy(st, me, other, gives, wants);
        allowFrac = false;
        if (why || passesOnly(st, me, gives, wants)) continue;
        const w = weigh(st, me, other, gives, wants);
        // grid: haggling, the offers going back and forth until one both take: the best for the proposer among those the other takes
        if (grid && w.accept && !weigh(st, other, me, wants, gives).accept) continue;
        if (w.accept && (!best || w.gain + w.allowance > best.score))
          best = { gives, wants, score: w.gain + w.allowance };
      }
    }
  if (process.env.FAIR_SHADOW) shadow(st, me, other, best);
  if (!best) return;
  fair.proposals++;
  const before = fair.deals;
  issue(st, {
    actor: me,
    verb: 'offer',
    target: other,
    args: { basis: 'swap', gives: best.gives, wants: best.wants },
    source: 'pawn',
  });
  if (fair.deals > before || unplanned(st, other)) return; // its controller answers (VB-1776)
  // at the ratio of worth, with no lump left over: what the other would give for what it is offered
  const exact = { good: best.wants.good, n: (best.gives.n * worth(best.gives.good)) / worth(best.wants.good) };
  if (weigh(st, me, other, best.gives, exact).accept && weigh(st, other, me, exact, best.gives).accept) fair.noChange++;
}
// Each hour of a fair's day (FAIR.hours): at each gathering, the dealers present with a load, in seeded order, each in one hour of the
// day (its place among them by id), propose to every dealer present it holds a goodwill balance with, then to FAIR.others others drawn
// at random (sim/rng's stream `fair`). The work grows with the dealers present, not with their pairs (rule 2): VB.count.fairWeigh.
function dealHour(st: State, fr: FairRecord, slot: number, slots: number) {
  const by = new Map<number, number[]>();
  for (const id of fr.loads) {
    const a = st.agents[id];
    if (!st.pawns[id].alive || !a || a.occasion == null) continue;
    if (!by.has(a.occasion)) by.set(a.occasion, []);
    by.get(a.occasion)!.push(id);
  }
  for (const ids of by.values()) {
    const fair = fairAt(st, ids[0]);
    if (!fair) continue;
    if (slot === 0) fair.dealers = Math.max(fair.dealers, ids.length);
    ids.sort((x: number, y: number) => x - y);
    const mine = ids.filter((id: number, i: number) => i % slots === slot && !unplanned(st, id)); // its own rule, not its controller's
    for (let i = mine.length - 1; i > 0; i--) {
      const j = Math.floor(rnd(st.rng.fair) * (i + 1));
      [mine[i], mine[j]] = [mine[j], mine[i]];
    }
    const here = new Set(ids);
    for (const me of mine) {
      const m = st.pawns[me].goodwill,
        asked = new Set([me]);
      if (m) for (const b of m.keys()) if (here.has(b) && !asked.has(b)) asked.add(b) && propose(st, fair, me, b);
      for (let k = 0; k < FAIR.others && asked.size < ids.length; k++) {
        const b = ids[Math.floor(rnd(st.rng.fair) * ids.length)];
        if (!asked.has(b)) asked.add(b) && propose(st, fair, me, b);
      }
    }
  }
}
// The fair's log line, at the last hour of a gathering's last day: who dealt, the deals and what changed hands by good, the deals that
// failed for want of change, the hard bargains
function tell(st: State) {
  for (const r of fairOf(st).fairs) {
    if (r.told || st.occasions.some((o) => o.kind === 'gathering' && o.village === r.host && o.start > st.t)) continue;
    r.told = true; // its count is told in the gathering's report (sim/gathering, VB-303), at the end of the last day
  }
}
// Each hour while loads are out (sim/clock): at a fair's hours its dealers deal, at its last its line is told; at any hour a dealer
// home again once its gathering is over puts its load into its household's store.
function fairHour(st: State, c: Cal) {
  const [h0, h1] = FAIR.hours;
  const fr = fairOf(st);
  if (c.hour >= h0 && c.hour < h1) dealHour(st, fr, c.hour - h0, h1 - h0);
  if (c.hour === h1) tell(st);
  for (const id of [...fr.loads]) {
    const p = st.pawns[id];
    if (p.alive && p.load && st.t >= p.load.until && atHome(st, p)) unload(st, p);
  }
  const year = cal(st.t).year;
  fr.fairs = fr.fairs.filter((r) => r.year === year || !r.told);
}
// PAGE: what it gives the page through the Sim facade (src/sim.ts joins the lists, VB-1944)
const X_PAGE = ['fairSides', 'swapTerms'] as const;
export { FAIR, fairHour, swapWhy, swapWarning, held, weight, fairSides, swapTerms, X_PAGE as PAGE };

// @sys sim/gifts [agency]: how a gift gets from here to there (VB-228): the verbs `give`, the offer of a gift, and `deliver`, what a yes settles: carried,
import type { State, Household, Village, CommandOf, Gift, GiftStop, LyingLoad } from '../types.ts';
import * as VB from '../vb.ts';
import * as Obligations from './obligations.ts';
import * as M_sim_roles from './roles.ts';
import { on } from './events.ts';
import { register } from './commands.ts';
import { age, home, leaves, leaveCost, hungerLoss, unplanned } from './records.ts';
import { hoursBetween } from './villagehours.ts';
import * as Lying from './lying.ts';
import * as Stores from './stores.ts';
import { passed } from './traffic.ts';
import { cannotOffer, giftOf, make, delivery } from './offers.ts';
import type { Goods } from './offers.ts';
import { booked, settleGift } from './exchange.ts';
import { stayOf, fetchJourney, rowsBoat } from './pose.ts';
import { sendOut, addFetchStop, bear, onBearer, outFetching } from './journeys.ts';
import { passage } from './boating.ts';
import { seaBetween } from './sea.ts';
import { atLeast } from './ages.ts';
import { toRef } from './party.ts';
import { heldFor, freeToGo } from './journeyplan.ts';
import type { Rests } from './rests.ts';
// hauled or fetched (sim/journeys) between places, booked at once within one farmstead (sim/exchange); and a new household's start in life,
// laid at the homes it was taken from and borne or fetched (VB-675, layStart)

// A stop's or a load's good: absent for grain, so what grain lies and is carried keeps its old shape (sim/deal: any good is handed over)
const goodOf = (good: string) => (good === 'grain' ? {} : { good });

// A gift of n grain from household `from` to household `to`, further than a day's walk (VB-291; Kim, 10 Nov: carried, not sent): the
// grain leaves the giver's store as the carrier, one of its adults, sets out; the receiver books it when he arrives (delivered).
// Only the verb `deliver` calls it.
function carryGift(st: State, o: Goods) {
  if (o.carrier === undefined || !('farmstead' in o.from) || !('farmstead' in o.to))
    throw new Error('carryGift: a gift carried goes from one household to another, with its carrier (VB-291)');
  const a = st.agents[o.carrier],
    parts: Record<string, number> = {};
  Stores.take(st, o.from, o.good, o.n, { kind: 'gift', to: st.farmsteads[o.to.farmstead].name }, parts);
  passed(st, o.from, o.to, o.good, o.n);
  const f = st.farmsteads[o.to.farmstead];
  sendOut(st, a, o.from, o.to, { village: f.village, farm: f.id }, { to: o.to.id, n: o.n, parts, ...goodOf(o.good) });
}
// ---- a gift fetched (VB-461; AGENTS.md, the hard rule: a gift changes owner where it lies and waits there until someone fetches it) ----
// A gift to household hh from another farmstead, or from a village store, is set aside where it lies (the giver's house, the green where
// the store stands) as hh's, and a member of hh fetches it, TRAVEL.load a trip, walking home with each load; it is hh's to eat as each
// load comes in. One member fetches all of hh's gifts of the day, a stop after the other.
// j.gift of a fetch: {to (household), held (the grain on his back, 0 on the way out), parts, stops: [{at (tile), from (household id, or
// null), village (the store's village, or null), name, left (grain still lying there), parts}]}.
// The member of household hh who fetches its gift: the one already fetching or about to (not a bride bearing a hanging of hers to
// her new home, who takes on nothing more: she may be on her way to her wedding), else its youngest of 14 or more who is not away nor
// carrying a load home; -1 when none can go.
const bearsOwn = (g: Gift) =>
  'stops' in g &&
  ((g.held > 0 && g.good === 'hanging' && g.as === 'share') ||
    g.stops.some((s) => s.good === 'hanging' && s.as === 'share'));
function fetcherOf(st: State, hh: Household) {
  return fetchJourney(st, hh, (g) => !bearsOwn(g))?.pawn ?? haulerOf(st, hh, worth(st, hh));
}
// What a gift fetched home brings household hh's dependants, in health a day (sim/records leaves): the hunger it eases, its members'
// (sim/hunger hungerLoss), the minder's own with them (VB-1693: the lone parent's hunger is its child's keeping too).
function worth(st: State, hh: Household) {
  let w = 0;
  for (const id of hh.members) if (st.pawns[id].alive) w += hungerLoss(st, st.pawns[id]);
  return w;
}
// The youngest member of household hh of 14 or more who is free to go (sim/journeyplan freeToGo), or -1: who goes for a gift, or takes the
// household's quarter to the green (VB-849); the last keeper at home with a child under 7 goes only when what the going brings its
// household (`worth`, health a day: a fetch the hunger it eases; a haul nothing) outweighs the child's day alone (VB-1693: sim/records
// leaves), and a keeper who leaves none behind goes before it
function haulerOf(st: State, hh: Household, worth = 0) {
  let best = -1,
    bound = false;
  for (const id of hh.members) {
    const p = st.pawns[id];
    if (!p.alive || !atLeast(st, p, 'youth') || !freeToGo(st, id)) continue;
    const free = leaveCost(st, id) === 0;
    if (!free && !leaves(st, id, worth)) continue;
    if (best < 0 || (free && bound) || (free === !bound && age(st, p) < age(st, st.pawns[best]))) {
      best = id;
      bound = !free;
    }
  }
  return best;
}
// Who makes an errand whose goer cannot (sim/journeys): a fetch as any fetcher's, weighed by what it brings home
onBearer((st, hh, fetching) => haulerOf(st, hh, fetching ? worth(st, hh) : 0));
// The verb `give`'s gift o {from, to, n} set aside and fetched by o.fetcher (fetcherOf): its records at once (sim/exchange booked), its
// grain taken from the giver to lie where it is, a stop of the fetcher's journey.
function fetchGift(st: State, o: Goods & { to: Household; fetcher: number }) {
  const from = o.from,
    store = !('farmstead' in from),
    name = store ? from.name + "'s store" : st.farmsteads[from.farmstead].name,
    parts: Record<string, number> = {},
    to = st.farmsteads[o.to.farmstead];
  const why = { kind: o.keep ? 'keep' : o.loan ? 'loan' : 'gift', to: to.name };
  let left = o.n;
  if (o.crops)
    // a seed loan: the crop short where the lender holds it (VB-2045), the rest in its proportion
    for (const c in o.crops) left -= Stores.take(st, from, 'grain/' + c, Math.min(left, o.crops[c]), why, parts);
  if (left > 1e-9) Stores.take(st, from, o.good, left, why, parts);
  if (!store && !o.loan) passed(st, from, o.to, o.good, o.n);
  if (!o.loan) booked(st, from, o.to, o.n, name, o.by, o.good); // a loan books an obligation, not goodwill (sim/loans, VB-312)
  const stop: GiftStop = {
    at: store ? from.center : st.farmsteads[from.farmstead].house,
    from: store ? null : from.id,
    village: store ? from.id : null,
    name,
    keep: o.keep === true,
    left: o.n,
    parts,
    ...goodOf(o.good),
  };
  if (o.loan) stop.loan = true;
  goFetch(st, o.fetcher, o.to, stop, store ? from.id : st.farmsteads[from.farmstead].village);
}
// Pawn `by` of household `to` fetches what lies at `stop` (in village v): a stop more of the fetch he is on, or a fetch of its own
function goFetch(st: State, by: number, to: Household, stop: GiftStop, v: number) {
  const a = st.agents[by];
  if (addFetchStop(st, a.id, stop)) return;
  const farm = stop.from === null ? null : st.households[stop.from].farmstead;
  sendOut(st, a, to, to, { village: v, farm }, { to: to.id, held: 0, parts: {}, stops: [stop] });
}
// A loan's repayment to village v's store: grain of household `from`, n of it, set aside at its house and hauled to the green by one of
// it (haulerOf). True, or why not.
function haulToStore(st: State, from: Household, v: Village, n: number) {
  const f = st.farmsteads[from.farmstead],
    parts: Record<string, number> = {},
    by = haulerOf(st, from);
  if (by < 0) return noneWhy(st, from, 'no one of the household can carry it');
  Stores.take(st, from, 'grain', n, { kind: 'loan', to: v.name + "'s store" }, parts);
  sendOut(st, st.agents[by], from, from, null, {
    to: from.id,
    village: v.id,
    haul: true,
    loan: true,
    held: 0,
    parts: {},
    stops: [{ at: f.house, from: from.id, village: null, name: f.name, left: n, parts }],
  });
  return true;
}
// Goods of household `from` set aside at its house as household `to`'s, and fetched by one of `to`'s (`carrier`, chosen already, else
// its fetcherOf; with none, they lie there for its hands, sim/lying); within one farmstead they change owner where they lie. Owed to a
// village's store, grain is carried to the green by one of `from`'s (haulerOf). True, or why not (nothing is set aside).
// `kind`, what they are booked as: 'loan', a debt repaid (sim/paying, the verb `repay`) or a levied day paid for (sim/levies, the verb
// `commute`; Kim, 16 Nov: carried back when due); 'rent', 'share' or 'wage', dues (sim/paying); 'sale', goods bought far off
// (sim/tradeparty, sim/seabuy, sim/foodbuy) or an order fetched from its maker (sim/asks), its pieces of one `grade` a call.
// `hold`: a sale left in the seller's store, held for the buyer until its fetcher takes it up there (sim/targets holds).
type SetAside = {
  kind?: 'loan' | 'rent' | 'share' | 'wage' | 'sale';
  good?: string;
  grade?: number;
  hold?: boolean;
  carrier?: number;
};
function setAside(
  st: State,
  from: Household,
  to: Household | Village,
  n: number,
  { kind = 'loan', good = 'grain', grade, hold = false, carrier = -1 }: SetAside = {},
) {
  const f = st.farmsteads[from.farmstead],
    parts: Record<string, number> = {};
  if (good !== 'grain' && !('farmstead' in to)) return "a village's store is repaid only in grain";
  if (!('farmstead' in to)) return haulToStore(st, from, to, n);
  if (good !== 'grain' && from.farmstead !== to.farmstead && carrier < 0 && fetcherOf(st, to) < 0)
    return 'no one of the household owed can fetch it';
  const name = st.farmsteads[to.farmstead].name;
  const graded = grade === undefined ? {} : { grade };
  if (!hold) Stores.take(st, from, good, n, { kind, to: name, ...graded }, parts);
  // lending is no trade (sim/obligations has it), and a held sale is bought only as it is taken up (sim/journeys)
  if (!hold && kind !== 'loan') passed(st, from, to, good, n);
  if (from.farmstead === to.farmstead) {
    Stores.put(st, to, good, n, { kind, from: f.name, ...graded }, parts);
    return true;
  }
  const stop: GiftStop = {
    at: f.house,
    from: from.id,
    village: null,
    name: f.name,
    keep: false,
    ...(kind === 'loan' ? { loan: true } : { as: kind }),
    left: n,
    parts,
    ...goodOf(good),
    ...graded,
    ...(hold ? { hold: true } : {}),
  };
  const by = carrier >= 0 ? carrier : fetcherOf(st, to);
  if (by >= 0) goFetch(st, by, to, stop, f.village);
  else Lying.leave(st, 'leftGrain', n, f.house, { type: 'household', id: to.id }, { of: { parts } });
  return true;
}
// A pawn's stake lying at another house than its home is fetched home by one of its household (VB-1696; Kim, 4 Dec 2026: "carried
// when its holder moves"): each day, each part (sim/stores stakeParts) is taken up as a stop of the household's fetcher (fetcherOf;
// with none free, it waits for the next day), and it is the pawn's again load by load where it is put down (sim/journeys fetchStop).
function* fetchStakes(st: State): Rests {
  for (const id of st.living || []) {
    const p = st.pawns[id];
    if (!p.stakeAt || p.household === null) continue;
    const hh = st.households[p.household];
    for (const [f, n] of Stores.stakeParts(p)) {
      if (f === hh.farmstead || !(n > 1e-9)) continue;
      const by = fetcherOf(st, hh);
      if (by < 0) break; // none free today
      const farm = st.farmsteads[f],
        parts: Record<string, number> = {},
        got = Stores.takeStakeAt(st, p, f, { kind: 'provisions', to: st.farmsteads[hh.farmstead].name }, parts);
      const stop: GiftStop = {
        at: farm.house,
        from: null,
        village: null,
        name: farm.name,
        left: got,
        parts,
        stake: id,
        farm: f,
      };
      goFetch(st, by, hh, stop, farm.village);
      yield;
    }
  }
}
// A household's quarter for its village's store (VB-849: the yearly filling, carried): grain of o.from, o.n of it, is set aside at its
// house, and o.hauler, one of its members (haulerOf), carries it to the green (`v.center`) TRAVEL.load a trip; it is in the store only as
// each load arrives. The journey's gift is a fetch's, reversed: {to (the giving household), village, held, parts, stops: [its house]}.
function haulGift(st: State, o: Goods & { from: Household; hauler: number }) {
  const parts: Record<string, number> = {},
    house = st.farmsteads[o.from.farmstead];
  Stores.take(st, o.from, o.good, o.n, { kind: 'gift', to: 'the village store' }, parts);
  sendOut(st, st.agents[o.hauler], o.from, o.from, null, {
    to: o.from.id,
    village: o.to.id,
    haul: true,
    held: 0,
    parts: {},
    stops: [{ at: house.house, from: o.from.id, village: null, name: house.name, left: o.n, parts, ...goodOf(o.good) }],
  });
}
// ---- a start in life laid where it was taken (VB-675; AGENTS.md, the hard rule: nothing is in the new store before someone brought it) ----
// New household hh's grain came from `piles` [[household, n]], the homes it was taken from (a settler's stake, a parent's gift). What is
// still in its store (a settler's journey took its pack from it) is taken out and laid at those homes, by crop in proportion, as hh's:
// each pile is borne by the grown of hh on their way there from that farm, a share each (sim/journeys bear), else by any of them on the
// way, else fetched by one of hh at home (fetcherOf); with none, it lies there for the farm's hands (sim/lying, leftGrain). None bears
// it whose occasion is to come (heldFor: a bride walks to her wedding, and her dowry is fetched by another or lies).
// A bearer's stops in layStart's map, its list made on its first stop.
function stopsOf(borne: Map<number, GiftStop[]>, id: number) {
  const list = borne.get(id) || [];
  if (!borne.has(id)) borne.set(id, list);
  return list;
}
// What is left of each pile once the packs (`packs`, the grain the settlers' journeys took from the start: sim/journeys setOut) are
// taken: from the piles at the farms the settlers set out from, by each one's pack (VB-1175, from VB-675: a settler packs where it
// stands, not from a pile at another farm); what those piles cannot give, from all of the piles alike. [[household, left]], in the
// order of the piles; the lefts sum to the start less the packs.
function startShares(st: State, hh: Household, piles: Array<[number, number]>, packs: number): Array<[number, number]> {
  if (!(packs > 1e-9)) return piles;
  const weight = piles.map(([h]) => {
    const f = st.households[h].farmstead;
    return hh.members.reduce((s, id) => {
      const j = stayOf(st, id);
      return j && j.why === 'move' && j.from === f ? s + j.food : s;
    }, 0);
  });
  const W = weight.reduce((s, x) => s + x, 0),
    own = piles.map(([, m], i) => (W > 0 ? Math.min(m, (packs * weight[i]) / W) : 0)),
    rest = packs - own.reduce((s, x) => s + x, 0),
    left = piles.map(([, m], i) => m - own[i]),
    L = left.reduce((s, x) => s + x, 0);
  return piles.map(([h], i) => [h, L > 0 ? left[i] * Math.max(0, 1 - rest / L) : left[i]]);
}
function layStart(st: State, hh: Household, piles: Array<[number, number]>) {
  const total = piles.reduce((s, [, n]) => s + n, 0),
    n = Math.min(total, Stores.grainOf(hh));
  if (!(n > 1e-9)) return;
  const parts: Record<string, number> = {};
  Stores.take(st, hh, 'grain', n, { kind: 'provisions', laid: true }, parts);
  const going = hh.members.filter((id) => {
    const j = stayOf(st, id);
    return atLeast(st, st.pawns[id], 'youth') && j && j.why === 'move' && !j.back && !heldFor(st, id);
  });
  // over the sea the one with the boat bears it, load by load: the others have no boat to go back by (sim/journeys)
  const rower = going.find((id) => rowsBoat(st, id));
  if (rower !== undefined) going.splice(0, going.length, rower);
  // with a child under 7 in the household and more than one grown on the way, the eldest bears nothing (VB-1602): it walks straight
  // to the new home and is there with the child, while the others bear the start, load by load
  else if (going.length > 1 && hh.members.some((id) => st.pawns[id].alive && !atLeast(st, st.pawns[id], 'child'))) {
    let eldest = 0;
    for (let i = 1; i < going.length; i++) if (st.pawns[going[i]].born < st.pawns[going[eldest]].born) eldest = i;
    going.splice(eldest, 1);
  }
  // a lone settler with a child under 7 bears nothing (VB-1606): the road is days of loads and the child would sit at the new farm with
  // no one of 7 or over; the start lies for the farm's hands (sim/lying, leftGrain) and is fetched by day, when fetcherOf weighs it
  else if (
    going.length === 1 &&
    hh.members.every((id) => id === going[0] || !st.pawns[id].alive || !atLeast(st, st.pawns[id], 'youth')) &&
    hh.members.some((id) => st.pawns[id].alive && !atLeast(st, st.pawns[id], 'child'))
  )
    going.splice(0);
  const borne = new Map<number, GiftStop[]>(); // bearer -> its stops
  const lying: GiftStop[] = [];
  for (const [h, share] of startShares(st, hh, piles, total - n)) {
    const old = st.households[h],
      f = st.farmsteads[old.farmstead];
    if (!(share > 1e-9)) continue;
    const mine = going.filter((id) => stayOf(st, id)?.from === f.id),
      by = mine.length ? mine : going,
      k = (share / n) * (1 / (by.length || 1));
    const stop = (frac: number): GiftStop => {
      const p: Record<string, number> = {};
      for (const c in parts) p[c] = parts[c] * frac;
      return { at: f.house, from: h, village: null, name: f.name, start: true, left: n * frac, parts: p };
    };
    if (!by.length) {
      lying.push(stop(share / n));
      continue;
    }
    for (const id of by) stopsOf(borne, id).push(stop(k));
  }
  for (const [id, stops] of borne) if (!bear(st, id, hh.id, stops)) lying.push(...stops);
  if (!lying.length) return;
  const by = lying.some((s) => overSea(st, hh, s.at)) ? -1 : fetcherOf(st, hh); // over the sea: by boat, when one can go (fetchLeft)
  if (by >= 0) {
    if (!lying.every((s) => addFetchStop(st, by, s))) {
      const dest = { village: st.farmsteads[hh.farmstead].village, farm: null };
      sendOut(st, st.agents[by], hh, hh, dest, { to: hh.id, held: 0, parts: {}, stops: lying });
    }
    return;
  }
  for (const s of lying)
    Lying.leave(st, 'leftGrain', s.left, s.at, { type: 'household', id: hh.id }, { of: { parts: s.parts } });
}
// ---- grain or goods of its own lying on another island (Kim, 25 Dec 2026: settlers by boat): a start or a portion laid at the old home over the sea, or
// what a fetcher gone home to rest left there: no work for its hands at home, but fetched by its boat, load by load ----
const overSea = (st: State, hh: Household, tile: number) => seaBetween(st, st.farmsteads[hh.farmstead].house, tile);
const leftOver = (st: State, l: LyingLoad) => {
  if ((l.kind !== 'leftGrain' && l.kind !== 'leftGoods') || l.owner.type !== 'household') return false;
  const hh = st.households[l.owner.id];
  return !hh.dissolved && overSea(st, hh, l.tile);
};
Lying.keep(leftOver);
// One of household hh sets out for the first such pile at a farm its boat can reach now.
function fetchLeft(st: State, hh: Household) {
  if (!hh.boat) return;
  const piles = (Lying.ownedPiles(st, { type: 'household', id: hh.id }) ?? []).filter((l) => leftOver(st, l));
  if (!piles.length || outFetching(st, hh)) return;
  const by = fetcherOf(st, hh);
  if (by < 0) return;
  for (const l of piles) {
    const f = st.farmsteads.find((g) => g.house === l.tile);
    if (!f || !passage(st, hh, f.id)) continue;
    const had: Record<string, number> = l.of.parts ?? {},
      whole = Object.values(had).reduce((x, y) => x + y, 0),
      parts: Record<string, number> = {};
    for (const c in had) parts[c] = (had[c] * l.n) / whole; // less what has spoilt
    const stop: GiftStop = {
      at: l.tile,
      from: f.household,
      village: null,
      name: f.name,
      start: true,
      left: l.n,
      parts,
    };
    if (l.of.good !== undefined) stop.good = l.of.good;
    if (l.of.grade !== undefined) stop.grade = l.of.grade;
    Lying.take(st, l.id, l.n);
    sendOut(
      st,
      st.agents[by],
      hh,
      hh,
      { village: f.village, farm: f.id },
      { to: hh.id, held: 0, parts: {}, stops: [stop] },
    );
    return;
  }
}
VB.reviewStage({
  at: 163,
  owner: 'sim/gifts',
  on: ['day'],
  note: 'its grain left on another island fetched by its boat',
  run: (st: State, { plan }) => {
    const hh = st.households[plan.holder.id];
    if (!hh.dissolved && hh.farmstead !== null && hh.holder !== null && !unplanned(st, hh.holder)) fetchLeft(st, hh);
  },
});
// Why gift g (sim/offers giftOf) cannot be fetched, or null: one to a household from another farmstead or a village store, with no
// carrier, is set aside where it lies and fetched by a member of the receiving household (VB-461), who must be free to go.
const fetched = (g: Goods): g is Goods & { to: Household } =>
  !g.carrier && 'farmstead' in g.to && !('farmstead' in g.from && g.from.farmstead === g.to.farmstead);
// A household's gift to its village's store, with no carrier, is carried to the green by a member of the giving household (VB-849).
const hauled = (g: Goods): g is Goods & { from: Household } =>
  !g.carrier && 'farmstead' in g.from && !('farmstead' in g.to);
// Why none of household hh can go: `other`, unless the one who could weighed a child under 7 left alone and stays (VB-1693), and the
// reason names that.
function noneWhy(st: State, hh: Household, other: string) {
  for (const id of hh.members)
    if (leaveCost(st, id) > 0)
      return `${other}: the last keeper at home weighs a child left alone, which the going would cost more than it brings`;
  return other;
}
function fetchWhy(st: State, g: string | Goods) {
  if (typeof g !== 'string' && hauled(g))
    return haulerOf(st, g.from) < 0 ? noneWhy(st, g.from, 'no one of the household can carry it') : null;
  // a store's grain goes to a household, never at once to another store (VB-1111: what is left for settleGift is within one farmstead)
  if (typeof g !== 'string' && !('farmstead' in g.from) && !('farmstead' in g.to))
    return 'a village store gives only to a household';
  if (typeof g === 'string' || !fetched(g)) return null;
  return fetcherOf(st, g.to) < 0 ? noneWhy(st, g.to, 'no one of the household can fetch it') : null;
}
// A `give` command as the offer of a gift (VB-690): to the receiving household's holder, or the household or village itself where no pawn
// holds it; the terms are the command's args
function giftOffer(st: State, c: CommandOf<'give'>) {
  const t = c.target,
    hh = Number.isInteger(t) && home(st, t) ? st.households[t] : null,
    to = hh && hh.holder !== null ? hh.holder : Number.isInteger(t) ? toRef('household', t) : t;
  return { actor: c.actor, verb: 'offer', target: to, args: { basis: 'gift', gives: c.args }, source: c.source };
}
// The arguments of this module's verbs (sim/commands), declared beside their handlers: rows of src/types.ts's VerbArgs.
declare module '../types.ts' {
  interface VerbArgs {
    deliver: Record<string, any>;
    give: { carrier?: any; fromKeep?: any; good?: any; keep?: any; n?: any };
  }
}
// give(target, {good, n, carrier}) (source 'help', 'player'; VB-216): the offer of a gift, made by the actor's household, or its village
// store, to household `target` or the village store (target {village}); refused when it would take the giver below its floor or beyond
// its allowance (sim/exchange). The receiver's holder answers it; a yes delivers it.
register('give', {
  name: 'Give',
  does: 'Offer a gift of goods to another household or the village store.',
  check: (st: State, c) =>
    cannotOffer(st, giftOffer(st, c)) || fetchWhy(st, giftOf(st, c.actor, c.target, c.args, c.source)),
  // help (source 'help') answers a hungry household's ask (sim/help): its receiver said yes in asking
  run: (st: State, c) =>
    make(st, giftOffer(st, c), c.source === 'help' || (c.args && c.args.keep === true) ? ['to'] : []),
});
// deliver(target, {good, n, carrier}) (source 'offer' only: what a yes settles): the actor's household, or village store, hands over n
// of good to household `target` or the village store; with a carrier (a pawn of the giving household) it is carried to the receiver
// and booked there when he arrives (VB-291); from another farmstead or a village store with none, it is set aside where it lies and
// fetched by a member of the receiving household (VB-461: fetchWhy). Refused when the goods are no longer there.
register('deliver', {
  name: 'Deliver',
  does: 'A gift agreed is carried to its receiver, or set aside where it lies.',
  check: (st: State, c) => {
    if (c.source !== 'offer') return 'goods are delivered only as an offer settles';
    const g = delivery(st, c);
    return typeof g === 'string' ? g : fetchWhy(st, g);
  },
  run: (st: State, c) => {
    const g = delivery(st, c);
    if (typeof g === 'string') throw new Error(`deliver: ${g}`); // its check let it through
    // a gift from a keep's own (VB-2097) leaves the retired's saving as it leaves the store
    const k = g.by !== undefined ? Obligations.keepOf(st, g.by) : null;
    if (k && g.fromKeep === k.id) Obligations.setKeep(st, k.id, { saved: Math.max(0, k.saved - g.n) });
    if (g.carrier !== undefined) carryGift(st, g);
    else if (hauled(g))
      haulGift(st, Object.assign(g, { hauler: haulerOf(st, g.from) })); // set aside, carried to the green (VB-849)
    else if (fetched(g))
      fetchGift(st, Object.assign(g, { fetcher: fetcherOf(st, g.to) })); // set aside, fetched (VB-461)
    else settleGift(st, g);
  },
});
on('startLaid', 'sim/gifts', (st: State, e) => layStart(st, e.hh, e.piles));
// A hanging given with a match or as a share (sim/heirlooms): borne by its owner, on the way from that house to its new home (a bride to her
// wedding: one light piece, where she stands), else fetched by one of its household, else it lies there for its household's hands
on('heirloomGiven', 'sim/gifts', (st: State, { from, to, grade, by }) => {
  const f = st.farmsteads[from.farmstead],
    good = 'hanging',
    why = { kind: 'share', pawn: by, grade };
  Stores.take(st, from, good, 1, why);
  if (from.farmstead === to.farmstead) return void Stores.put(st, to, good, 1, why);
  passed(st, from, to, good, 1);
  const stop: GiftStop = {
    at: f.house,
    from: from.id,
    village: null,
    name: f.name,
    as: 'share',
    left: 1,
    parts: {},
    good,
    grade,
  };
  if (bear(st, by, to.id, [stop], f.id)) return;
  const c = fetcherOf(st, to);
  if (c >= 0) goFetch(st, c, to, stop, f.village);
  else Lying.leaveGoods(st, stop, 1, f.house, { type: 'household', id: to.id });
});
export { setAside, startShares, fetchStakes, fetcherOf, worth };

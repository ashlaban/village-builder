// @sys sim/landsale [agency]: a field sold to a neighbour for grain, at a price that follows its rent (Kim, 25 Nov and 26 Dec 2026)
import type { Farmstead, Field, Household, Offer, State } from '../types.ts';
import * as VB from '../vb.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import { SHARES, YEAR_DAYS } from './rules.ts';
import * as Own from './ownership.ts';
import * as Obligations from './obligations.ts';
import * as Traits from './traits.ts';
import * as Credit from './credit.ts';
import { avradOf } from './soil.ts';
import { dailyNeed } from './hunger.ts';
import { margin, payable, spare } from './spare.ts';
import * as Offers from './offers.ts';
import { issue } from './commands.ts';
import { opinionOf } from './relations.ts';
import { withinDay } from './villagehours.ts';
import { log, atHousehold, holdingOf, kinNear, played, unplanned } from './records.ts';
import { toRef } from './party.ts';
// Once a year, at its village's autumn meeting (a public act), after the year's rents are laid and before loans fall due, a household whose
// debts past due are more than it can pay offers its poorest field for sale. The neighbours within a day's walk bid; the price is what the
// second would give, and near kin able to pay it come first. A played pawn sells when it likes, by the same quote. Each sale is an offer of
// the seller's holder to the buyer's (the basis `fieldSale`): a played buyer is asked first, at what the best other would give, and where
// it says no or does not answer the field goes to that one. The price is set against what the seller owes the buyer, the rest is grain
// fetched from the buyer's house, and the seller farms on as its tenant at the avrad, as after a foreclosure (sim/enforcement).
// Design: design.md, Land and rights (Land is bartered and sold).

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/landsale', {
  landSold: { group: 'land' }, // a field, or a farm with its last field, sold to a neighbour or to kin
});
// @tunable LANDSALE (starting values): years, the years' rent a field is worth to the least and the most ambitious buyer, the least also the
// price below which none is bid (Kim, 26 Dec 2026: the price follows the field's rent; 500 to 700 rations at a rent of some 36); field and
// farm, the debt past due beyond what it can pay, in fields' worth (SHARES.perField), above which a household sells a field, or its last
// with the farm (where a neutral head gives one for debt, sim/fieldasked); keep, the years of its need a buyer keeps beyond its floor.
const LANDSALE = { years: [14, 20], field: 0.8, farm: 2, keep: 1 };
VB.counter('landOffered', 'Fields offered for sale by households in debt (sim/landsale)');
VB.counter('landSold', 'Fields sold to a neighbour or kin (sim/landsale)');
VB.counter('landSoldFor', 'The prices of the fields sold, in rations (sim/landsale)');
VB.counter('landPaidDebt', 'Rations of the prices of fields sold met by what the seller owed the buyer (sim/landsale)');
VB.counter('landBidders', 'Households weighed as the buyer of a field for sale (sim/landsale)');

const DEBTS = ['loan', 'rent'];
const worthLeft = (o: ReturnType<typeof Obligations.due>[number]) => Obligations.left(o) * (o.each ?? 1);
// What household hh owes on loans and rents, to `to` alone or to all; `late`: only what is past due
const owes = (st: State, hh: Household, late: boolean, to: Household | null = null) =>
  DEBTS.flatMap((k) => Obligations.due(st, toRef('household', hh.id), 'debtor', k))
    .filter((o) => (!late || o.status === 'overdue' || o.status === 'defaulted') && (!to || owedTo(o, to)))
    .sort((a, b) => a.due - b.due || a.id - b.id);
const owedTo = (o: { creditor: { type: string; id: number } }, to: Household) =>
  o.creditor.type === 'household' && o.creditor.id === to.id;
const sum = (os: ReturnType<typeof owes>) => os.reduce((n, o) => n + worthLeft(o), 0);

type Lot = { f: Farmstead; fd: Field; last: boolean };
// The fields household hh may sell: those it owns and works on its farm; one that is the last of them takes the farm with it
function lots(st: State, hh: Household): Lot[] {
  if (hh.dissolved || Own.standsEmpty(st, hh.id)) return [];
  const f = st.farmsteads[hh.farmstead],
    mine = (o: { type: string; id: number } | null) => !!o && o.type === 'household' && o.id === hh.id;
  if (!mine(Own.ownerOf(st, f.house))) return [];
  const T = Own.titles(st),
    own = f.fields.filter((fd) => !T.has(fd.tile) && mine(Own.ownerOf(st, fd.tile)));
  return own.map((fd) => ({ f, fd, last: own.length === 1 }));
}
const least = (rent: number) => Math.round(rent * LANDSALE.years[0]);
// What household B can pay household S for land now: its grain above its floor, and what S owes it
const purse = (st: State, S: Household, B: Household) => spare(st, B, 'pay') + sum(owes(st, S, false, B));
// What B's head would give for a field of S of rent `rent`: the years' rent it is worth to it, by its ambition, at most what it can pay and
// keep LANDSALE.keep years of its need
function worthTo(st: State, S: Household, B: Household, rent: number) {
  const [lo, hi] = LANDSALE.years,
    keep = LANDSALE.keep * YEAR_DAYS * dailyNeed(st, B),
    can = Math.max(0, margin(st, B, 'pay') - keep) + sum(owes(st, S, false, B));
  return Math.floor(Math.min(rent * (lo + (hi - lo) * Traits.of(st, B.holder!, 'ambition')), can));
}
type Bid = { hh: Household; most: number; kin: boolean };
// The neighbours within a day's walk of S who would pay for a field of rent `rent`, the highest first, and the played ones who could
function bids(st: State, S: Household, rent: number) {
  const v = st.farmsteads[S.farmstead].village,
    near = new Set(kinNear(st, S.holder!)),
    heads: Bid[] = [],
    asked: Bid[] = [];
  for (const id of st.liveHouseholds ?? []) {
    const hh = st.households[id],
      by = hh.holder;
    if (hh.id === S.id || hh.dissolved || by === null || !st.pawns[by].alive) continue;
    if (Own.standsEmpty(st, hh.id) || !withinDay(st, v, st.farmsteads[hh.farmstead].village)) continue;
    VB.count.landBidders++;
    if (opinionOf(st, S.holder!, by) < Credit.LOAN.enmity) continue;
    const mine = played(st, by),
      most = mine ? Math.floor(purse(st, S, hh)) : worthTo(st, S, hh, rent);
    if (most >= least(rent)) (mine ? asked : heads).push({ hh, most, kin: hh.members.some((m) => near.has(m)) });
  }
  const order = (a: Bid, b: Bid) => b.most - a.most || a.hh.id - b.hh.id;
  return { heads: heads.sort(order), asked: asked.sort(order) };
}
export type Quote = { to: Household; price: number; kin: boolean };
// Who has a field of S of rent `rent`, and for how much, or null: what the second would give, never below the least; near kin able to pay
// it before the highest. A played household that can pay what the best other would give comes before them, but not before kin unless it
// is kin itself; `asking` false leaves the played out.
function quote(st: State, S: Household, rent: number, asking = true): Quote | null {
  const { heads, asked } = bids(st, S, rent),
    price = heads.length > 1 ? heads[1].most : least(rent),
    B = heads.find((b) => b.kin && b.most >= price) ?? heads[0],
    top = heads.length ? heads[0].most : least(rent);
  if (asking)
    for (const b of asked) {
      const o = { basis: 'fieldSale', from: S.holder!, to: b.hh.holder!, gives: null, wants: { good: 'grain' } };
      if (b.most >= top && (b.kin || !B || !B.kin) && !Offers.turnedDown(st, o))
        return { to: b.hh, price: top, kin: b.kin };
    }
  return B ? { to: B.hh, price, kin: B.kin } : null;
}
// Household B has the field of S for `price`: what S owes it is met first, the rest paid in grain; S stays on it as B's tenant
function sell(st: State, S: Household, B: Household, { f, fd, last }: Lot, price: number) {
  const why = `bought for ${price}`,
    rent = avradOf(st, [fd]),
    key = last ? f.house : Own.split(st, f, fd, why);
  Own.transfer(st, key, 'own', toRef('household', B.id), 'bought', why);
  Own.grant(st, key, 'use', toRef('household', S.id), rent, why);
  st.farmDirty.add(f.id);
  let left = price;
  for (const o of owes(st, S, false, B)) {
    const n = Math.min(left / (o.each ?? 1), Obligations.left(o));
    if (!(n > 1e-9)) continue;
    left -= n * (o.each ?? 1);
    Obligations.fulfil(st, o.id, n, 'a field sold');
  }
  VB.count.landPaidDebt += price - left;
  if (left >= 1) Credit.settle(st, S, B, Math.floor(left));
  VB.count.landSold++;
  VB.count.landSoldFor += price;
  const what = last ? 'its farm, with the last field,' : 'a field',
    to = st.farmsteads[B.farmstead].name;
  log(st, `${f.name} sells ${what} to ${to} for ${price} rations, and farms it as tenants.`, {
    kind: 'landSold',
    pawn: S.holder,
    other: B.holder,
    n: price,
    ...atHousehold(st, S),
  });
}
const sides = (st: State, o: Offer) => {
  const S = typeof o.from === 'number' ? holdingOf(st, o.from) : null,
    B = typeof o.to === 'number' ? holdingOf(st, o.to) : null;
  return { S, B, lot: S && lots(st, S).find((x) => x.fd.tile === o.gives?.field) };
};
// the basis `fieldSale` (offer(target: the buyer's holder, {basis: 'fieldSale', gives: {field: its tile}, wants: {good: 'grain', n: the
// price}})): the check adds to what is given the farm, the rent it will bring and whether the farm goes with it
Offers.basis('fieldSale', {
  books: 'a tenancy',
  memory: false,
  proposal: true,
  wait: () => Offers.PROPOSAL.days,
  check: (st: State, o: Offer) => {
    const { S, B, lot } = sides(st, o),
      n = o.wants && o.wants.n;
    if (!S || S.holder !== o.from) return 'land is sold by the holder of a household';
    if (!B || B.holder !== o.to || B.id === S.id) return 'land is sold to the holder of another household';
    if (!lot) return 'the household has no such field of its own to sell';
    if (!o.wants || o.wants.good !== 'grain' || !(Number.isInteger(n) && n > 0)) return 'land is sold for grain';
    if (Offers.stands(st, 'fieldSale', (g) => g.field === lot.fd.tile)) return 'the field is offered to another';
    if (purse(st, S, B) < n) return 'the buyer cannot pay that';
    return {
      gives: { field: lot.fd.tile, farm: lot.f.id, rent: avradOf(st, [lot.fd]), last: lot.last },
      parties: { from: toRef('household', S.id), to: toRef('household', B.id) },
    };
  },
  answers: (st: State, o) => [{ key: 'to', by: o.to as number, yes: null }],
  weigh: (st: State, o: Offer) => {
    const { S, B, lot } = sides(st, o);
    return !!S && !!B && !!lot && worthTo(st, S, B, avradOf(st, [lot.fd])) >= o.wants.n;
  },
  what: (st: State, o: Offer) =>
    `${o.gives.last ? 'the farm' : 'a field'} of ${st.farmsteads[o.gives.farm].name} for ${o.wants.n} rations`,
  settle: (st: State, o: Offer) => {
    const { S, B, lot } = sides(st, o);
    if (!S || !B || !lot) return 'the field is no longer its to sell';
    if (purse(st, S, B) < o.wants.n) return 'the buyer can no longer pay';
    sell(st, S, B, lot, o.wants.n);
    return true;
  },
  lapsed: (st: State, o: Offer, why) => {
    Offers.lapsed(st, o, why);
    toAnother(st, o);
  },
  refused: (st: State, o: Offer, no) => {
    Offers.refused(st, o, no);
    toAnother(st, o);
  },
});
// S's head offers `lot` to the household quoted, when there is one
function offerLot(st: State, S: Household, lot: Lot, asking: boolean) {
  const q = quote(st, S, avradOf(st, [lot.fd]), asking);
  if (!q) return;
  const args = { basis: 'fieldSale', gives: { field: lot.fd.tile }, wants: { good: 'grain', n: q.price } };
  issue(st, { actor: S.holder!, verb: 'offer', target: q.to.holder!, args, source: 'planner' });
}
// A field a played buyer did not take goes to the best of the others, if its seller is not played and would sell it still
function toAnother(st: State, o: Offer) {
  const { S, lot } = sides(st, o);
  if (S && lot && typeof o.to === 'number' && played(st, o.to) && sellsNow(st, S)?.last === lot.last)
    offerLot(st, S, lot, false);
}
// The field household S would sell now, its poorest, or null: its head not played, its debts past due beyond what it can pay
function sellsNow(st: State, S: Household): Lot | null {
  if (S.dissolved || S.holder === null || !st.pawns[S.holder].alive) return null;
  if (played(st, S.holder) || unplanned(st, S.holder)) return null; // a sale is for good: a played head's is its own choice
  const short = (sum(owes(st, S, true)) - payable(st, S)) / SHARES.perField;
  if (short <= LANDSALE.field) return null;
  const lot = lots(st, S).sort((a, b) => a.fd.nutrients - b.fd.nutrients || a.fd.id - b.fd.id)[0];
  return !lot || (lot.last && short <= LANDSALE.farm) ? null : lot;
}
// Village v's sales, at its meeting: each household of it in debt beyond its means offers one field
function sales(st: State, v: number) {
  for (const fid of [...st.villages[v].farmsteads]) {
    const id = st.farmsteads[fid].household,
      S = id === null ? null : st.households[id],
      lot = S && sellsNow(st, S);
    if (!S || !lot || Offers.stands(st, 'fieldSale', (g) => g.field === lot.fd.tile)) continue;
    VB.count.landOffered++;
    offerLot(st, S, lot, true);
  }
}
// ---- for the page: what household hh could sell ----
export interface LandLot {
  /** the field's tile */
  tile: number;
  /** its avrad, owed a year once it is sold */
  rent: number;
  /** the farm goes with it */
  last: boolean;
  /** the buyer and its price, read only for the field `open`; null: nobody near would pay the least */
  quote: Quote | null;
}
const landLots = (st: State, hh: Household, open: number | null = null): LandLot[] =>
  hh.holder === null
    ? []
    : lots(st, hh).map(({ fd, last }) => {
        const rent = avradOf(st, [fd]);
        return { tile: fd.tile, rent, last, quote: open === fd.tile ? quote(st, hh, rent, false) : null };
      });
const PAGE = ['landLots'] as const;
export { PAGE, LANDSALE, sales, quote, landLots };

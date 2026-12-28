// @sys sim/courtsale [agency]: a neighbour's meadow or field bought for a great house, by a farm with no land of its own beside its yard
import type { Farmstead, Household, Offer, State } from '../types.ts';
import * as VB from '../vb.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import * as Credit from './credit.ts';
import * as Offers from './offers.ts';
import { AVRAD, avradOf } from './soil.ts';
import { HAY_FOOD } from './grazing.ts';
import { HAY } from './meadows.ts';
import { LANDSALE } from './landsale.ts';
import { courtOf, courtSites, layCourt } from './court.ts';
import type { CourtSite } from './court.ts';
import { readyWhy } from './greathouse.ts';
import { issue } from './commands.ts';
import { opinionOf } from './relations.ts';
import { spare } from './spare.ts';
import { toRef } from './party.ts';
import { atHousehold, fullName, holdingOf, log } from './records.ts';
// Kim, 27 Dec 2026: "or you have to buy the land from someone else". The buyer's holder offers grain for the tile, and the holder of the
// farm it is of says yes or no, a played one asked first as for any proposal. The tile leaves that farm and is the
// buyer's court at once (sim/court): the seller gives the land up, and does not farm on as a tenant, as in sim/landsale. The price is
// the most a field is worth there, LANDSALE.years' upper end of its avrad; a meadow's avrad is reckoned by the food its hay brings. A farm
// does not sell its last field.

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/courtsale', {
  courtBought: { group: 'land' }, // the land for a farm's court bought of a neighbour
});
VB.counter('courtAsked', 'Offers made for a neighbour’s land beside a yard, for a great house (sim/courtsale)');
VB.counter('courtBought', 'Tiles bought of a neighbour for a great house (sim/courtsale)');

export interface CourtLot {
  tile: number;
  from: 'meadow' | 'field';
  /** the farm it is of, and that farm's holder */
  farm: number;
  holder: number;
  price: number;
}
const priceOf = (st: State, s: CourtSite) =>
  LANDSALE.years[1] *
  (s.from === 'field'
    ? avradOf(st, [s.holding])
    : s.from === 'meadow'
      ? Math.max(1, Math.round(AVRAD.share * HAY * s.holding.inherent * HAY_FOOD))
      : 0);
// The land household hh could buy for its court, a meadow before a field: none while it is not ready for a great house (`why`), or has
// land of its own for one
function sitesOf(st: State, hh: Household) {
  const f = st.farmsteads[hh.farmstead];
  if (hh.dissolved || hh.holder === null || readyWhy(st, hh) || courtOf(f) !== null || courtSites(st, f).length)
    return [];
  return courtSites(st, f, 'bought');
}
const holderOf = (st: State, f: Farmstead) => (f.household === null ? null : st.households[f.household].holder);
function courtLots(st: State, hh: Household): CourtLot[] {
  const out: CourtLot[] = [];
  for (const s of sitesOf(st, hh)) {
    const holder = s.farm && holderOf(st, s.farm);
    if (s.from !== 'free' && holder !== null && st.pawns[holder].alive)
      out.push({ tile: s.tile, from: s.from, farm: s.farm.id, holder, price: priceOf(st, s) });
  }
  return out;
}
const offerOf = (hh: Household, l: CourtLot) => ({
  basis: 'courtSale',
  gives: { good: 'grain', n: l.price },
  wants: { field: l.tile },
  from: hh.holder!,
  to: l.holder,
});
// The lot a head not played would make an offer for now, or null: the first it can pay with `keep` left of its grain to spare for show
// (sim/spare), whose holder has not lately said no and holds it in no enmity
const courtDeal = (st: State, hh: Household, keep: number) =>
  courtLots(st, hh).find(
    (l) =>
      spare(st, hh, 'show') >= l.price + keep &&
      opinionOf(st, l.holder, hh.holder!) >= Credit.LOAN.enmity &&
      !Offers.turnedDown(st, offerOf(hh, l)) &&
      !Offers.stands(st, 'courtSale', (g, o) => o.wants.field === l.tile || o.from === hh.holder),
  ) ?? null;
// Household hh's head makes the offer for lot l; what came of it, as sim/commands says
function askFor(st: State, hh: Household, l: CourtLot) {
  VB.count.courtAsked++;
  const { basis, gives, wants } = offerOf(hh, l);
  return issue(st, {
    actor: hh.holder!,
    verb: 'offer',
    target: l.holder,
    args: { basis, gives, wants },
    source: 'pawn',
  });
}
const lotOf = (st: State, o: Offer) => {
  const hh = typeof o.from === 'number' ? holdingOf(st, o.from) : null;
  return { hh, lot: hh && courtLots(st, hh).find((l) => l.tile === o.wants?.field && l.holder === o.to) };
};
// the basis `courtSale` (offer(target: the holder of the farm the tile is of, {basis: 'courtSale', gives: {good: 'grain', n: the price},
// wants: {field: the tile}}))
Offers.basis('courtSale', {
  books: 'nothing',
  memory: false,
  proposal: true,
  wait: () => Offers.PROPOSAL.days,
  check: (st: State, o: Offer) => {
    const { hh, lot } = lotOf(st, o),
      n = o.gives?.n;
    if (!hh || hh.holder !== o.from) return 'land is bought by the holder of a household';
    if (!lot) return 'there is no such land beside the yard to buy for a great house';
    if (o.gives?.good !== 'grain' || !(Number.isInteger(n) && n > 0)) return 'land is bought for grain';
    if (spare(st, hh, 'pay') < n) return `the household cannot pay ${n}`;
    if (Offers.stands(st, 'courtSale', (g, x) => x.wants.field === lot.tile)) return 'an offer is made for it already';
    return {
      wants: { field: lot.tile, farm: lot.farm, meadow: lot.from === 'meadow' },
      parties: { from: toRef('household', hh.id), to: toRef('household', st.farmsteads[lot.farm].household!) },
    };
  },
  answers: (st: State, o) => [{ key: 'to', by: o.to as number, yes: null }],
  weigh: (st: State, o: Offer) => {
    const { lot } = lotOf(st, o);
    return !!lot && o.gives.n >= lot.price && opinionOf(st, o.to as number, o.from) >= Credit.LOAN.enmity;
  },
  what: (st: State, o: Offer) =>
    `${o.gives.n} rations for a ${o.wants.meadow ? 'meadow' : 'field'} of ${st.farmsteads[o.wants.farm].name}`,
  settle: (st: State, o: Offer) => {
    const { hh, lot } = lotOf(st, o),
      s = hh && lot && sitesOf(st, hh).find((x) => x.tile === lot.tile);
    if (!hh || !lot || !s) return 'the land can no longer be sold';
    if (spare(st, hh, 'pay') < o.gives.n) return 'the buyer can no longer pay';
    const g = st.farmsteads[lot.farm],
      S = st.households[g.household!],
      f = st.farmsteads[hh.farmstead];
    layCourt(st, hh, f, s);
    Credit.settle(st, S, hh, o.gives.n);
    VB.count.courtBought++;
    log(
      st,
      `${fullName(st.pawns[hh.holder!])} of ${f.name} buys a ${lot.from} of ${g.name} for ${o.gives.n} rations, to build on.`,
      { kind: 'courtBought', pawn: hh.holder, other: S.holder, n: o.gives.n, ...atHousehold(st, hh) },
    );
    return true;
  },
});
const PAGE = ['courtLots'] as const;
export { PAGE, courtLots, courtDeal, askFor };

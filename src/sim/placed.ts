// @sys sim/placed [agency]: an animal placed out, a trade between two farms for a term of years (Kim, 26 and 27 Dec 2026; design.md, Animals:
//   An animal placed out): its owner gives a cow, a heifer or some ewes into another farm's keeping. The keeper leads them home, has their
//   milk, wool and young, pays a yearly rent with its other rents, and at the term's end owes their customary worth as any debt, dead or
//   alive. Either farm proposes it (sim/offers, the basis `placing`); a third may buy the animals off a farm that cannot winter them and
//   place them itself, one offer the seller and the keeper both answer. The claim is an obligation (kind `placed`).
import type { Answer, Beast, CattleHerd, Household, Obligation, Offer, State } from '../types.ts';
import * as VB from '../vb.ts';
import * as Obligations from './obligations.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import * as Offers from './offers.ts';
import { DAY, HERD, YEAR, YEAR_DAYS, cal, stalled } from './rules.ts';
import { TEXTILE } from './textile.ts';
import { animals, marginOf, wouldGo } from './byre.ts';
import { cowWanted } from './exchange.ts';
import { ewesOf, hayHeld, herdOf, herdsOf, keepBack, kept, winterNeed, years } from './herds.ts';
import { cowsAway, leadable, leadAway, leadEwes } from './droving.ts';
import { LOAN, settle } from './credit.ts';
import { issue } from './commands.ts';
import { opinionOf } from './relations.ts';
import { spare } from './spare.ts';
import { purchaseOf, spare as spareAtDoor } from './woodsale.ts';
import { log, atHousehold, holdingOf, unplanned } from './records.ts';
import { hexSteps } from './hex.ts';
import { refOf, toRef } from './party.ts';
import * as Norms from './norms.ts';
import * as M_sim_facilityrecords from './facilityrecords.ts';

/** The animals of a placing (an offer's gives when their owner proposes it, its wants when the keeper does): a beast by its herd and head,
 *  or n ewes; `seller`, the household they are bought of to be placed, where they are not the owner's own. */
export interface PlacedLot {
  good: string;
  n: number;
  herd?: number;
  head?: number;
  seller?: number;
}
/** What the keeper gives for them: the part of their worth paid as rent a year, and the years until it owes that worth. */
export interface PlacedTerms {
  rent: number;
  years: number;
}
// @tunable PLACED (Proposed but for rent and years): rent, the part of its worth an animal pays a year (Kim: 4 rations for a cow of 40);
// years, the terms an unplayed head proposes, the first the keeper would take (Kim: 10 years); most, the longest term and the highest rent
// there is; least, the rent an owner asks for an animal it could keep, or buys to place; care, the part of what an animal yields that its
// keeper's work on it is worth; day, the day of the year owners look for keepers (the hay in, the offer's days over before the count);
// ewesDay, the day they look for the ewes', once the farms that would buy some at the door have each had a planning day; spring, the day
// farms with no cow ask for one, before the haymaking; tries, the farms weighed for one animal; ewes, the most in a lot.
const PLACED = {
  rent: 0.1,
  years: [10, 5],
  most: { rent: 0.25, years: 15 },
  least: 0.05,
  care: 0.25,
  day: 26,
  ewesDay: 28,
  spring: 8,
  tries: 12,
  ewes: 4,
};
M_sim_eventkinds.eventKinds('sim/placed', { placed: { keep: 'generation' } });
VB.counter('animalsPlaced', 'Animals placed with a keeper for a term of years (sim/placed)');
VB.counter('ewesPlaced', 'Of those, ewes (sim/placed)');
VB.counter('placedAsked', 'Of those, asked for by the keeper (sim/placed)');
VB.counter('placedBought', 'Of those, bought by a third farm to be placed (sim/placed)');
VB.counter('placedEnded', 'Placings whose term ended, their worth owed as a debt from then (sim/placed)');
VB.counter('placedRent', 'Rent laid for placed animals, in rations (sim/placed)');
VB.counter('keepersWeighed', 'Farms weighed as keeper, owner or buyer of an animal (sim/placed)');
VB.counter('placeNone', 'Animals that would go and found no keeper (sim/placed)');

const RENT_DAY = (t: number) => Obligations.kind('rent')!.term(t);
const TOLERANCE = 1e-9;
Obligations.kind('placed', {
  every: null,
  term: (t: number) => RENT_DAY(t + YEAR / 2),
  ended: (st: State, o: Obligation) => (toDebt(st, o), 'overdue'), // one the rent day did not reach (its keeper's farm with no head)
});
const claims = (st: State, hh: Household, as: 'debtor' | 'creditor') =>
  Obligations.due(st, toRef('household', hh.id), as, 'placed');
const amountOf = (o: Obligation) => (o.owes.goods ?? 0) * (o.each ?? 0);
// A calf is reckoned as the heifer she is by spring
const classOf = (h: Beast) => (h.kind === 'cow' ? 'cattle/cow' : 'cattle/heifer');
const isEwes = (lot: PlacedLot) => lot.good === 'sheep';
const worthOf = (lot: PlacedLot) => lot.n * Norms.norm('worth', lot.good);
const females = (st: State, hh: Household) => {
  const out: { herd: CattleHerd; head: Beast }[] = [];
  for (const herd of herdsOf(st, hh))
    if (herd.species === 'cattle') for (const head of herd.head) if (head.sex === 'f') out.push({ herd, head });
  return out;
};
// The keeper does not give, sell or lead away what it keeps for another
keepBack((st, hh, kind) => {
  if (kind !== 'cow' && kind !== 'ewe') return 0;
  let n = 0;
  for (const o of claims(st, hh, 'debtor')) if ((o.good === 'sheep') === (kind === 'ewe')) n += o.owes.goods ?? 0;
  return n;
});

const isLive = (hh: Household | null | undefined): hh is Household =>
  !!hh && !hh.dissolved && hh.farmstead !== null && hh.holder !== null;
const village = (st: State, hh: Household) => st.farmsteads[hh.farmstead].village;
const house = (st: State, hh: Household) => st.farmsteads[hh.farmstead].house;
const heads = (st: State) =>
  (st.liveHouseholds ?? []).map((id) => st.households[id]).filter((hh) => isLive(hh) && st.pawns[hh.holder!].alive);
const enemies = (st: State, a: Household, b: Household) =>
  opinionOf(st, a.holder!, b.holder!) < LOAN.enmity || opinionOf(st, b.holder!, a.holder!) < LOAN.enmity;
// The beast of lot in household hh's herds, or null
const beastOf = (st: State, hh: Household, lot: PlacedLot) =>
  females(st, hh).find((x) => x.herd.id === lot.herd && x.head.id === lot.head) ?? null;
// The hay lot eats a stall day, and the byre places it takes
const hayOf = (lot: PlacedLot, head: Beast | null) => lot.n * HERD.hay[head ? head.kind : 'ewe'];

// ---- what each side makes of it ----
// Whether household hh can keep lot: for cattle a standing byre and a place in it; hay for the winter by the margin of its village's
// custom, or, while the grass still grows, hands and a meadow to mow
function hasRoom(st: State, hh: Household, lot: PlacedLot, head: Beast | null) {
  if (head) {
    if (!M_sim_facilityrecords.standing(st, st.farmsteads[hh.farmstead], 'byre')) return false;
    if (animals(st, hh).reduce((s, a) => s + a.room * a.n, 0) + 1 > HERD.byre) return false;
  }
  const need = winterNeed(st, hh) + hayOf(lot, head) * HERD.stallDays;
  if (hayHeld(st, hh) >= need * HERD.margins[marginOf(st, hh)]) return true;
  const c = cal(st.t);
  return !stalled(c) && c.doy < HERD.shear && cowWanted(st, hh);
}
// What lot yields a year beside its keep, in rations of customary worth: a cow's milk and calves, a ewe's milk, wool and lambs, less the
// keeper's work
const yieldOf = (lot: PlacedLot) =>
  (1 - PLACED.care) *
  (isEwes(lot)
    ? lot.n *
      (Norms.norm('worth', 'wool') * (TEXTILE.hanks / TEXTILE.perLength) +
        HERD.eweMilk * HERD.lamb * (HERD.eweEnd - HERD.stall[1]) +
        HERD.lamb * (1 + HERD.twins) * (1 - HERD.lambDeath) * HERD.meat.lamb)
    : HERD.calve *
      (HERD.milk * (YEAR_DAYS - HERD.stallDays) + ((1 - HERD.calfDeath) * Norms.norm('worth', 'cattle/heifer')) / 2)); // half her calves are heifers
// What a keeper gains by lot on these terms, in rations: its yield over the term while a cow is grown and not old, and what is left at its
// end, less the rent and the worth then owed. A flock keeps its number by its lambs.
function gainOf(st: State, lot: PlacedLot, head: Beast | null, T: PlacedTerms) {
  const worth = worthOf(lot),
    pays = worth * (1 + T.rent * T.years);
  if (!head) return yieldOf(lot) * T.years + worth - pays;
  const age = years(st, head),
    milks = Math.max(0, Math.min(T.years, HERD.old.cow - age) - Math.max(0, HERD.grown - age)),
    old = (age + T.years) / HERD.old.cow,
    stays = Math.max(HERD.meat.cow, Norms.norm('worth', 'cattle/cow') * (1 - old));
  return yieldOf(lot) * milks + stays - pays;
}
const keeperTakes = (st: State, hh: Household, lot: PlacedLot, head: Beast | null, T: PlacedTerms) =>
  gainOf(st, lot, head, T) > 0 && hasRoom(st, hh, lot, head);
// The animals of household hh the autumn count would send off, as lots to place: beasts young enough, and ewes its hay will not carry
function doomed(st: State, hh: Household): { lot: PlacedLot; head: Beast | null }[] {
  const out: { lot: PlacedLot; head: Beast | null }[] = [];
  if (!hh.herds.length) return out;
  // what it keeps for others it does not place
  let owes = claims(st, hh, 'debtor').filter((o) => o.good !== 'sheep').length;
  const go = wouldGo(st, hh).filter((x) => x.head.sex === 'f' && years(st, x.head) < HERD.old.cow - 2);
  owes -= females(st, hh).length - go.length;
  for (const { herd, head } of go)
    if (owes-- <= 0) out.push({ lot: { good: classOf(head), n: 1, herd: herd.id, head: head.id }, head });
  for (let n = ewesToSpare(st, hh); n > 0; n -= PLACED.ewes)
    out.push({ lot: { good: 'sheep', n: Math.min(n, PLACED.ewes) }, head: null });
  return out;
}
// The ewes household hh has for sale at its door now (sim/woodsale: those its hay will not carry, before the count)
function ewesToSpare(st: State, hh: Household) {
  if (!(ewesOf(st, hh) > 0)) return 0;
  let n = Math.floor(spareAtDoor(st, hh, 'sheep') + TOLERANCE);
  if (n > 0)
    for (const id of st.plans.households.keys()) {
      const b = purchaseOf(st, st.households[id]);
      if (b && b.good === 'sheep' && b.from === hh.id) n -= b.n; // sold already
    }
  return Math.max(0, n);
}
// Whether household hh would part with lot: one the count would send off gladly, one it can do without where it gets `least` for it
function partsWith(st: State, hh: Household, lot: PlacedLot, enough: boolean) {
  if (isEwes(lot)) return ewesToSpare(st, hh) >= lot.n;
  if (wouldGo(st, hh).some((x) => x.head.id === lot.head)) return true;
  // never its last, nor one it keeps for another (no hay goes with her, so what the barn holds does not matter: sim/herds canSpare)
  const cow = lot.good === 'cattle/cow',
    has = females(st, hh).filter((x) => !cow || x.head.kind === 'cow').length;
  return enough && has > Math.max(1, kept(st, hh, 'cow'));
}
// Whether household hh would buy lot to place it: its price in grain beyond its own year, and the rent worth it
const buys = (st: State, hh: Household, lot: PlacedLot, T: PlacedTerms) =>
  T.rent >= PLACED.least - TOLERANCE && spare(st, hh, 'sell') >= worthOf(lot);

// ---- the basis `placing` (sim/offers): the owner's holder gives a lot (PlacedLot) and wants terms (PlacedTerms) of the keeper's, or the
// keeper's gives terms and wants the lot. With a seller, its holder answers too: a beast bought and placed in one. ----
const headed = (st: State, id: unknown) => {
  const hh = typeof id === 'number' && st.pawns[id] ? holdingOf(st, id) : null;
  return isLive(hh) ? hh : null;
};
// The sides of placing o, or why it is none
function sides(st: State, o: Pick<Offer, 'from' | 'to' | 'gives' | 'wants'>) {
  const by = headed(st, o.from),
    to = headed(st, o.to);
  if (!by || !to) return 'an animal is placed by one household head with another';
  if (by === to) return 'one cannot place an animal at home';
  const asked = !!o.wants && typeof o.wants.good === 'string',
    lot: PlacedLot | null = asked ? o.wants : o.gives,
    terms: PlacedTerms | null = asked ? o.gives : o.wants;
  if (!lot || !terms) return 'an animal is placed for a rent and a term';
  const owner = asked ? to : by,
    keeper = asked ? by : to;
  let seller: Household | null = null;
  if (lot.seller !== undefined) {
    seller = st.households[lot.seller] ?? null;
    if (asked || !isLive(seller) || seller === owner || seller === keeper) return 'there is no such seller';
  }
  return { asked, lot, terms, owner, keeper, seller, from: seller ?? owner };
}
type Placing = Exclude<ReturnType<typeof sides>, string>;
// Why the placing cannot be, whatever anyone thinks of it, or null
function placeWhy(st: State, P: Placing) {
  const { lot, terms, owner, keeper, seller, from } = P;
  if (!(terms.rent >= 0 && terms.rent <= PLACED.most.rent)) return 'there is no such rent';
  if (!(Number.isInteger(terms.years) && terms.years >= 1 && terms.years <= PLACED.most.years))
    return `an animal is placed for 1 to ${PLACED.most.years} years`;
  if (!(Number.isInteger(lot.n) && lot.n > 0)) return `cannot place ${lot.n} animals`;
  if (isEwes(lot)) {
    if (ewesOf(st, from) < lot.n) return 'the ewes are not there';
  } else {
    const x = beastOf(st, from, lot);
    if (lot.n !== 1 || !x || classOf(x.head) !== lot.good) return 'the animal is not there';
  }
  if (!leadable(st, keeper, house(st, from))) return 'it is too far to lead an animal home in a day';
  if (seller && spare(st, owner, 'pay') < worthOf(lot)) return 'the buyer has not the grain to pay for it';
  return null;
}
const sidesOf = (st: State, o: Offer) => {
  const P = sides(st, o);
  if (typeof P === 'string') throw new Error(`sim/placed: ${P}`);
  return P;
};
// What the head who gives answer `key` would say
function weighs(st: State, P: Placing, key: string) {
  const { lot, terms, owner, keeper, seller, from } = P,
    x = isEwes(lot) ? null : beastOf(st, from, lot);
  if (!isEwes(lot) && !x) return false;
  if (key === 'keeper') return !enemies(st, owner, keeper) && keeperTakes(st, keeper, lot, x && x.head, terms);
  if (key === 'seller') return !enemies(st, owner, seller!) && partsWith(st, seller!, lot, true);
  return !enemies(st, owner, keeper) && partsWith(st, owner, lot, terms.rent >= PLACED.least - TOLERANCE);
}
const lotWords = (lot: PlacedLot) =>
  isEwes(lot) ? (lot.n === 1 ? 'a ewe' : `${lot.n} ewes`) : lot.good === 'cattle/cow' ? 'a cow' : 'a heifer';
Offers.basis('placing', {
  books: 'an obligation',
  proposal: true,
  // before the count, no longer than till it comes: what it sends off is past placing
  wait: (st: State) => {
    const left = HERD.countDay - (st.t % YEAR) / DAY;
    return left > 0 && left < Offers.PROPOSAL.days ? left : Offers.PROPOSAL.days;
  },
  check: (st: State, o: Offer) => {
    const P = sides(st, o);
    if (typeof P === 'string') return P;
    return (
      placeWhy(st, P) ?? {
        parties: { from: refOf(P.asked ? P.keeper : P.owner), to: refOf(P.asked ? P.owner : P.keeper) },
      }
    );
  },
  answers: (st: State, o: Offer) => {
    const P = sidesOf(st, o),
      out: Answer[] = [{ key: P.asked ? 'owner' : 'keeper', by: o.to as number, yes: null }];
    if (P.seller) out.push({ key: 'seller', by: P.seller.holder!, yes: null });
    return out;
  },
  weigh: (st: State, o: Offer, a: Answer) => {
    const P = sides(st, o);
    return typeof P !== 'string' && weighs(st, P, a.key);
  },
  refused: () => {}, // an honest cannot: nobody remembers it
  memory: false,
  what: (st: State, o: Offer) => {
    const P = sides(st, o);
    if (typeof P === 'string') return 'an animal to keep';
    const rent = Math.round(worthOf(P.lot) * P.terms.rent * 10) / 10;
    return `${lotWords(P.lot)} to keep for ${P.terms.years} years, for ${rent} grain a year and ${worthOf(P.lot)} owed at the end`;
  },
  settle: (st: State, o: Offer) => {
    const P = sides(st, o);
    if (typeof P === 'string') return 'one of them is gone';
    const why = placeWhy(st, P);
    if (why) return why;
    handOver(st, P);
    return true;
  },
});
// The animals are the keeper's to lead home from where they stand, and it owes the owner their rent and, at the term's end, their worth
function handOver(st: State, P: Placing) {
  const { lot, terms, owner, keeper, seller, from } = P,
    x = isEwes(lot) ? null : beastOf(st, from, lot);
  if (seller) settle(st, seller, owner, worthOf(lot));
  if (x) leadAway(st, from, keeper, x.herd, x.head.id);
  else leadEwes(st, from, keeper, lot.n);
  Obligations.create(st, {
    kind: 'placed',
    debtor: { type: 'household', id: keeper.id },
    creditor: { type: 'household', id: owner.id },
    owes: { goods: lot.n },
    good: lot.good,
    each: Norms.norm('worth', lot.good),
    rent: terms.rent,
    due: RENT_DAY(st.t + YEAR / 2) + (terms.years - 1) * YEAR,
  });
  VB.count.animalsPlaced += lot.n;
  if (isEwes(lot)) {
    VB.count.ewesPlaced += lot.n;
  }
  if (P.asked) {
    VB.count.placedAsked += lot.n;
  }
  if (seller) {
    VB.count.placedBought += lot.n;
  }
  const words = x ? x.head.name : lotWords(lot);
  log(
    st,
    `${words[0].toUpperCase() + words.slice(1)} of ${st.farmsteads[from.farmstead].name} ${lot.n > 1 ? 'are' : 'is'} placed with ` +
      `${st.farmsteads[keeper.farmstead].name}${seller ? ` by ${st.farmsteads[owner.farmstead].name}` : ''} for ${terms.years} years.`,
    { kind: 'placed', n: lot.n, ...atHousehold(st, keeper) },
  );
}
// The term is over: what was placed is the keeper's, and its worth is owed as a loan is
function toDebt(st: State, o: Obligation) {
  const worth = amountOf(o),
    keeper = o.debtor.type === 'household' ? st.households[o.debtor.id] : null;
  if (keeper && keeper.farmstead !== null)
    Obligations.create(st, {
      kind: 'loan',
      debtor: o.debtor,
      creditor: o.creditor,
      owes: { rations: worth },
      enforcer: { type: 'village', id: village(st, keeper) },
      lent: worth,
      source: 'credit',
    });
  Obligations.fulfil(st, o.id, Obligations.left(o), { kind: 'loan', id: o.id });
  VB.count.placedEnded++;
}
// The rent of the year, laid with the rents of land (sim/reckoning) and paid as they are; a term that ends with it is a debt from now
function layPlacedRents(st: State) {
  for (const hh of heads(st))
    for (const o of claims(st, hh, 'debtor')) {
      if (st.t - o.since < YEAR / 2) continue;
      const n = (o.rent ?? 0) * amountOf(o);
      if (n > TOLERANCE)
        Obligations.create(st, { kind: 'rent', debtor: o.debtor, creditor: o.creditor, owes: { rations: n } });
      VB.count.placedRent += n;
      if (o.due <= st.t + YEAR / 2) toDebt(st, o);
    }
}

// ---- the unplayed heads' own proposals ----
const near = (st: State, from: Household) => {
  const v = village(st, from),
    at = house(st, from);
  return (hh: Household) => (village(st, hh) === v ? 0 : hexSteps(st.w, at, house(st, hh)));
};
// The first terms keeper hh would take lot on, or null
const termsFor = (st: State, hh: Household, lot: PlacedLot, head: Beast | null): PlacedTerms | null => {
  for (const n of PLACED.years) {
    const T = { rent: PLACED.rent, years: n };
    if (keeperTakes(st, hh, lot, head, T)) return T;
  }
  return null;
};
const offer = (st: State, by: Household, to: Household, gives: object, wants: object) =>
  issue(st, {
    actor: by.holder!,
    verb: 'offer',
    target: to.holder!,
    args: { basis: 'placing', gives, wants },
    source: 'planner',
  }) === true;
const declined = (st: State, by: Household, to: Household, wants: object | null) =>
  Offers.turnedDown(st, { basis: 'placing', from: by.holder!, to: to.holder!, gives: null, wants });
// Lot of household `from` finds a keeper: in its village, then the nearest, one with no such animal before one with, then the one with
// least grain. The farm with most grain to spare in reach buys it to place it; else its owner places it.
function place(st: State, from: Household, lot: PlacedLot, head: Beast | null, all: Household[], taken: Set<number>) {
  const far = near(st, from),
    has = (hh: Household) => ((head ? females(st, hh).length : ewesOf(st, hh)) ? 1 : 0),
    at = house(st, from),
    list = all
      .filter((hh) => hh !== from && !taken.has(hh.id) && far(hh) <= HERD.reach && hasRoom(st, hh, lot, head))
      .filter((hh) => head || purchaseOf(st, hh)?.good !== 'sheep') // it has bought its own
      .map((hh) => ({ hh, far: far(hh), has: has(hh), grain: spare(st, hh, 'pay') }))
      .sort((a, b) => a.far - b.far || a.has - b.has || a.grain - b.grain || a.hh.id - b.hh.id)
      .slice(0, PLACED.tries);
  for (const { hh: keeper } of list) {
    VB.count.keepersWeighed++;
    const T = termsFor(st, keeper, lot, head);
    if (!T || !leadable(st, keeper, at)) continue;
    const buyer = all
        .filter((hh) => hh !== from && hh !== keeper && far(hh) <= HERD.reach && !unplanned(st, hh.holder!))
        .filter((hh) => buys(st, hh, lot, T) && !enemies(st, hh, from) && !enemies(st, hh, keeper))
        .map((hh) => ({ hh, n: spare(st, hh, 'sell') }))
        .sort((a, b) => b.n - a.n || a.hh.id - b.hh.id)[0]?.hh,
      owner = buyer ?? from;
    if ((!buyer && (unplanned(st, from.holder!) || enemies(st, from, keeper))) || declined(st, owner, keeper, null))
      continue;
    if (!offer(st, owner, keeper, buyer ? { ...lot, seller: from.id } : lot, T)) continue;
    taken.add(keeper.id);
    return;
  }
  VB.count.placeNone += lot.n;
}
// Once a year, the beasts on PLACED.day and the ewes on PLACED.ewesDay: each farm's that the count would send off are offered to a keeper
function placeAnimals(st: State, ewes = false) {
  const all = heads(st),
    lots = all
      .map((hh) => ({ hh, go: doomed(st, hh).filter((x) => isEwes(x.lot) === ewes) }))
      .filter((x) => x.go.length),
    taken = new Set<number>(lots.map((x) => x.hh.id)); // short itself: no keeper
  for (const { hh, go } of lots) for (const { lot, head } of go) place(st, hh, lot, head, all, taken);
}
// In spring, before the haymaking: each farm that wants a cow and has a byre, the one with least grain first, asks the nearest farm that
// can do without one for her keeping
function askForCows(st: State) {
  const all = heads(st),
    wanting = all
      .filter(
        (hh) =>
          !unplanned(st, hh.holder!) &&
          cowWanted(st, hh) &&
          !cowsAway(st, hh) &&
          M_sim_facilityrecords.standing(st, st.farmsteads[hh.farmstead], 'byre'),
      )
      .sort((a, b) => spare(st, a, 'pay') - spare(st, b, 'pay') || a.id - b.id);
  for (const keeper of wanting) {
    const far = near(st, keeper),
      owners = all
        .filter((hh) => hh !== keeper && far(hh) <= HERD.reach && females(st, hh).length > 1)
        .sort((a, b) => far(a) - far(b) || a.id - b.id)
        .slice(0, PLACED.tries);
    for (const owner of owners) {
      VB.count.keepersWeighed++;
      const lot = lotsFrom(st, owner, keeper).find((x) => x.lot.good !== 'sheep');
      if (!lot || declined(st, keeper, owner, lot.lot) || !leadable(st, keeper, house(st, owner))) continue;
      if (offer(st, keeper, owner, lot.terms, lot.lot)) break;
    }
  }
}
// The lots owner would let keeper have and keeper would take, with the terms, the youngest grown cow first
function lotsFrom(st: State, owner: Household, keeper: Household) {
  const out: { lot: PlacedLot; terms: PlacedTerms }[] = [];
  if (enemies(st, owner, keeper)) return out;
  const beasts = females(st, owner).sort(
    (a, b) => +(b.head.kind === 'cow') - +(a.head.kind === 'cow') || b.head.born - a.head.born || a.head.id - b.head.id,
  );
  for (const { herd, head } of beasts) {
    const lot = { good: classOf(head), n: 1, herd: herd.id, head: head.id },
      terms = termsFor(st, keeper, lot, head);
    if (terms && partsWith(st, owner, lot, terms.rent >= PLACED.least)) out.push({ lot, terms });
  }
  return out;
}

// ---- the page's panel (page/ui2keeper) ----
// What household hh may propose to household other: {place: its own animals, and those of farms about that would sell them for it to place
// ({..lot, name, price}), keep: the other's it could ask to keep}, each with the worth of one
function placingLots(st: State, hh: Household, other: Household) {
  const row = (from: Household, x: { herd: CattleHerd; head: Beast }) => ({
      lot: { good: classOf(x.head), n: 1, herd: x.herd.id, head: x.head.id } as PlacedLot,
      name: x.head.name,
      age: Math.floor(years(st, x.head)),
      most: 1,
      each: Norms.norm('worth', classOf(x.head)),
      price: 0,
      farm: st.farmsteads[from.farmstead].name,
    }),
    ewes = (from: Household, n: number) => ({
      lot: { good: 'sheep', n: 1 } as PlacedLot,
      name: 'Ewes',
      age: 0,
      most: n,
      each: Norms.norm('worth', 'sheep'),
      price: 0,
      farm: st.farmsteads[from.farmstead].name,
    }),
    of = (from: Household) => [
      ...females(st, from).map((x) => row(from, x)),
      ...(ewesOf(st, from) ? [ewes(from, ewesOf(st, from))] : []),
    ];
  const out = of(hh),
    far = near(st, hh);
  for (const from of heads(st)) {
    if (from === hh || from === other || far(from) > HERD.reach || !leadable(st, other, house(st, from))) continue;
    for (const { lot, head } of doomed(st, from)) {
      const base = head ? row(from, { herd: herdOf(st, from, 'cattle')!, head }) : ewes(from, lot.n);
      out.push({ ...base, lot: { ...lot, seller: from.id }, price: base.each });
    }
  }
  return { place: out, keep: of(other) };
}
// What would come of proposing it: why it cannot be proposed, or the heads asked, each with what it would answer (null: a played one)
function placingAsked(st: State, actor: number, target: number, gives: object, wants: object) {
  const o = Offers.drafted(st, { actor, target, args: { basis: 'placing', gives, wants }, source: 'player' });
  if (typeof o === 'string') return o;
  return o.answers.map((a) => ({ by: a.by, key: a.key, yes: weighs(st, sidesOf(st, o), a.key) }));
}
const PAGE = ['placingLots', 'placingAsked'] as const;
export { PLACED, PAGE, placeAnimals, askForCows, layPlacedRents, placingLots, placingAsked, gainOf };

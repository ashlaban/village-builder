// @sys sim/credit [agency]: paying for goods, and buying now to pay at harvest (Kim, 13 Dec 2026: credit beyond food, one general system
// for any want; design doc "Credit beyond food", Decided 13 Dec): a buyer pays what it owes a seller in spare grain at once (settle);
// what it cannot, the seller (a household, never a village's store) takes as a promise, a loan of kind `loan` (source `credit`) repaid
// at the end of autumn as a grain loan is (sim/loans), with what the practice "Loans of grain are repaid" adds; overdue, defaulted,
// pressed and heard as any loan (sim/enforcement), so a debt for goods can end in days owed or a field taken. A seller trusts a buyer up
// to its security: CREDIT.share of a median year's harvest of the fields it owns (a field let to it counts nothing), less what it owes
// on loans already; a buyer it holds in enmity (LOAN.enmity) gets none. What is beyond that is booked as goodwill (sim/relations book).
// Every sale that is paid goes through settle: the door (sim/woodsale), an animal in a deal (sim/exchange); work done for another (a smith's) is paid by the same rule (the event workDone).
import type { Field, Household, State } from '../types.ts';
import * as VB from '../vb.ts';
import * as Obligations from './obligations.ts';
import * as Stores from './stores.ts';
import * as Yields from './yields.ts';
import { inForce } from './customs.ts';
import { avradOf } from './soil.ts';
import { ownerOf } from './ownership.ts';
import { book, opinionOf } from './relations.ts';
import { floorOf } from './hunger.ts';
import * as Lying from './lying.ts';
import { passed } from './traffic.ts';
import { on } from './events.ts';

// @tunable LOAN: the terms of every loan, of grain (sim/loans) or for goods (design.md, Grain loans; Interest and due; Overdue and
// default). Grain is lent in whole sacks; a lender refuses one whose holder it holds below `enmity` in opinion; what custom adds to
// what is repaid, by the practice "Loans of grain are repaid" (Kim, 13 Dec 2026: goods' credit too); the harvests a loan falls due at
// before it is defaulted.
const LOAN: { sack: number; enmity: number; adds: Record<string, number>; dues: number } = {
  sack: 10,
  enmity: -0.3,
  adds: { quarter: 0.25, asLent: 0 },
  dues: 2,
};
// @tunable CREDIT (Proposed, 13 Dec 2026): share, the part of a median year's harvest of the fields a buyer owns that a seller trusts it
// for (its security; Kim, 13 Dec: lend more against owned fields); least, the rations below which no promise is taken (goodwill).
const CREDIT = { share: 0.5, least: 1 };
VB.counter('creditSales', 'Sales paid in part with a promise, a loan for goods (sim/credit)');
VB.counter('creditRations', 'Rations of goods bought on credit, before interest (sim/credit)');

const TOLERANCE = 1e-9;
// The fields household hh owns: its farm's and those of farms it holds titles in, whose owner is it (a field let to it is not).
function ownedFields(st: State, hh: Household): Field[] {
  const farms = new Set<number>([hh.farmstead]),
    out: Field[] = [];
  if (st.titles)
    for (const t of st.titles.values()) if (t.owner.type === 'household' && t.owner.id === hh.id) farms.add(t.farm);
  for (const id of farms)
    for (const fd of st.farmsteads[id].fields) {
      const o = ownerOf(st, fd.tile);
      if (o && o.type === 'household' && o.id === hh.id) out.push(fd);
    }
  return out;
}
// What household hh may still be trusted for, in rations: CREDIT.share of its owned fields' median harvest, less its loans' unpaid.
function creditOf(st: State, hh: Household) {
  if (hh.dissolved) return 0;
  const fds = ownedFields(st, hh);
  if (!fds.length) return 0;
  let owes = 0; // in rations: a loan of goods at its good's worth (sim/loans)
  for (const o of Obligations.due(st, { type: 'household', id: hh.id }, 'debtor', 'loan'))
    owes += Obligations.left(o) * (o.each ?? 1);
  return Math.max(0, avradOf(st, fds, CREDIT.share) - owes);
}
// What household `seller` trusts household `buyer` for now: its credit, or 0 when the seller's holder holds it in enmity.
function trusts(st: State, seller: Household, buyer: Household) {
  const by = seller.holder;
  if (by === null || seller.dissolved || seller.id === buyer.id) return 0;
  if (buyer.holder !== null && opinionOf(st, by, buyer.holder) < LOAN.enmity) return 0;
  return creditOf(st, buyer);
}
// Household `buyer` owes household `seller` n rations for goods it could not pay at once: the seller takes a promise for what it trusts
// the buyer for, and the rest is goodwill to its credit (between the holders). Returns the rations promised.
function owing(st: State, seller: Household, buyer: Household, n: number) {
  if (!(n > TOLERANCE) || seller.id === buyer.id) return 0;
  const trusted = trusts(st, seller, buyer),
    promised = trusted >= CREDIT.least ? Math.min(n, trusted) : 0;
  if (promised > TOLERANCE) {
    const village = st.farmsteads[buyer.farmstead].village;
    Obligations.create(st, {
      kind: 'loan',
      debtor: { type: 'household', id: buyer.id },
      creditor: { type: 'household', id: seller.id },
      owes: { rations: promised * (1 + LOAN.adds[inForce(st, 'loans', village)]) },
      enforcer: { type: 'village', id: village },
      lent: promised,
      source: 'credit', // a loan for goods, not grain lent (sim/loans' own have none)
    });
    VB.count.creditSales++;
    VB.count.creditRations += promised;
  }
  const rest = n - promised,
    by = seller.holder;
  if (rest > TOLERANCE && by !== null && buyer.holder !== null && by !== buyer.holder) book(st, by, buyer.holder, rest);
  return promised;
}
// Household `buyer` pays household `seller` n rations for goods: in its grain above its floor at once, set down at its own house as the
// seller's (put straight in on one farmstead), which the seller's household brings home as grain of its own left lying (sim/lying, the
// job leftGrain): nothing teleports; the rest owing. Returns {paid, promised} in rations; the rest was goodwill.
function settle(st: State, seller: Household, buyer: Household, n: number) {
  const f = st.farmsteads[buyer.farmstead],
    grain = Math.min(n, Math.max(0, Stores.grainOf(buyer) - floorOf(st, buyer)));
  let paid = 0;
  if (grain > TOLERANCE) {
    const parts: Record<string, number> = {};
    paid = Stores.takeSpare(st, buyer, grain, { kind: 'sale', to: st.farmsteads[seller.farmstead].name }, parts);
    if (buyer.farmstead === seller.farmstead)
      Stores.put(st, seller, 'grain', paid, { kind: 'sale', from: f.name }, parts);
    else Lying.leave(st, 'leftGrain', paid, f.house, { type: 'household', id: seller.id }, { of: { parts } });
  }
  Yields.dealt(seller, paid);
  Yields.dealt(buyer, -paid);
  passed(st, buyer, seller, 'grain', paid);
  return { paid, promised: owing(st, seller, buyer, n - paid) };
}
// As settle, but the grain is put in the seller's own hands, who stands at the buyer's door (sim/selling): at most `room` rations of it, by
// crop into `parts`, which the seller carries home; the rest owing.
function payInHand(
  st: State,
  seller: Household,
  buyer: Household,
  n: number,
  room: number,
  parts: Record<string, number>,
) {
  const grain = Math.min(n, room, payable(st, buyer)),
    paid =
      grain > TOLERANCE
        ? Stores.takeSpare(st, buyer, grain, { kind: 'sale', to: st.farmsteads[seller.farmstead].name }, parts)
        : 0;
  Yields.dealt(seller, paid);
  Yields.dealt(buyer, -paid);
  passed(st, buyer, seller, 'grain', paid);
  return { paid, promised: owing(st, seller, buyer, n - paid) };
}
// Work done for a client at the maker's workshop (a smith's: sim/ironwork paySmith) is paid as goods are, in full: the client's grain above
// its floor into the maker's store, where the client is, and the rest owing (Kim, 24 Dec 2026; VB-2240).
on('workDone', 'sim/credit', (st, { maker, client, price }) => {
  const parts: Record<string, number> = {},
    { paid } = payInHand(st, maker, client, price, Infinity, parts);
  if (paid > 0)
    Stores.put(st, maker, 'grain', paid, { kind: 'sale', from: st.farmsteads[client.farmstead].name }, parts);
});
// The grain buyer can pay at the door now (settle's grain: what it holds above its floor).
const payable = (st: State, buyer: Household) => Math.max(0, Stores.grainOf(buyer) - floorOf(st, buyer));
export { LOAN, CREDIT, settle, payInHand, payable, owing, creditOf, trusts, ownedFields };

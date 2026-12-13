// @sys sim/credit [agency]: buy now, pay at harvest (Kim, 13 Dec 2026: credit beyond food, one general system for any want; design doc
// "Credit beyond food", Decided 13 Dec): what a buyer cannot pay at once in spare grain, the seller (a household, never a village's store)
// takes as a promise, a loan of kind `loan` repaid at the end of autumn as a grain loan is, with what the practice "Loans of grain are
// repaid" adds; overdue, defaulted, pressed and heard as any loan (sim/enforcement), so a debt for goods can end in days owed or a field
// taken. A seller trusts a buyer up to its security: CREDIT.share of a median year's harvest of the fields it owns (a field let to it
// counts nothing), less what it owes on loans already; a buyer it holds in enmity (LOAN.enmity) gets none. What is beyond that is
// booked as goodwill, as before (sim/relations book). Reads the shared check's terms nowhere: the sale itself is weighed where it is
// made (sim/woodsale; sim/deal once door sales are offers).
import type { Field, Household, State } from '../types.ts';
import * as VB from '../vb.ts';
import * as Obligations from './obligations.ts';
import { inForce } from './customs.ts';
import { LOAN, refuses } from './loans.ts';
import { avradOf } from './soil.ts';
import { ownerOf } from './ownership.ts';
import { book } from './relations.ts';

// @tunable CREDIT (Proposed, 13 Dec 2026): share, the part of a median year's harvest of the fields a buyer owns that a seller trusts it
// for (its security; Kim, 13 Dec: lend more against owned fields); least, the least a promise is taken for (less is goodwill).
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
  const fds = ownedFields(st, hh);
  if (!fds.length) return 0;
  const owes = Obligations.owed(st, { kind: 'household', id: hh.id }, 'debtor', 'loan');
  return Math.max(0, avradOf(st, fds, CREDIT.share) - owes);
}
// Household `buyer` owes household `seller` n rations for goods it could not pay at once: the seller takes a
// promise for what it trusts the buyer for, and the rest is goodwill to its credit (between the holders). Returns the rations promised.
function owing(st: State, seller: Household, buyer: Household, n: number) {
  if (!(n > TOLERANCE) || seller.id === buyer.id) return 0;
  const by = seller.holder,
    trusted = by === null || refuses(st, seller, by, buyer) ? 0 : creditOf(st, buyer),
    promised = trusted >= CREDIT.least ? Math.min(n, trusted) : 0;
  if (promised > TOLERANCE) {
    const village = st.farmsteads[buyer.farmstead].village;
    Obligations.create(st, {
      kind: 'loan',
      debtor: { kind: 'household', id: buyer.id },
      creditor: { kind: 'household', id: seller.id },
      owes: { rations: promised * (1 + LOAN.adds[inForce(st, 'loans', village)]) },
      enforcer: { kind: 'village', id: village },
      lent: promised,
      source: 'credit', // a loan for goods, not grain lent (sim/loans' own have none)
    });
    VB.count.creditSales++;
    VB.count.creditRations += promised;
  }
  const rest = n - promised;
  if (rest > TOLERANCE && by !== null && buyer.holder !== null && by !== buyer.holder) book(st, by, buyer.holder, rest);
  return promised;
}
export { CREDIT, owing, creditOf, ownedFields };

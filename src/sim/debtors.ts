// @sys sim/debtors [agency]: who rents of a household and who owes it, gathered a household at a time (VB-2201), for the page's list
import type { Household, Obligation, State } from '../types.ts';
import * as Obligations from './obligations.ts';
import * as Tenancy from './tenancy.ts';
import * as Enforcement from './enforcement.ts';
// It reads what the ownership of land (sim/ownership), the tenancies (sim/tenancy) and the obligations hold, and writes nothing.
// The kinds of debt gathered: each other thing owed to a household (a keep, a wage, a share) stays a line of its own (sim/paying debtsOf)
const GATHERED = ['loan', 'rent', 'days'];
interface Debtor {
  /** the household that rents or owes */
  id: number;
  /** its tenancies of this household: the fields let, the rent of them all a year (rations), the hour the first lease runs out (null for
   *  no tenancy), and whether notice is given on one */
  tenant: boolean;
  fields: number;
  rent: number;
  leaseEnds: number | null;
  notice: boolean;
  /** what it owes: rents and loans, in rations of worth, and how many loans; the days of work, with the days that work off a debt */
  rentOwed: number;
  loans: number;
  loansOwed: number;
  days: number;
  /** of the rents and loans: past due, unpaid after two harvests (a debt that can be pressed), and pressed, for the next meeting */
  overdue: number;
  defaulted: number;
  atMeeting: number;
  /** the debts household hh's holder can press now (the verb press), by id */
  press: number[];
}
// Every household that holds land of household hh by a tenancy or owes it a loan, a rent or days of work: the tenants first, the most
// rent a year first, then the others, the most owed first.
function debtorsOf(st: State, hh: Household): Debtor[] {
  if (!hh || hh.dissolved) return [];
  const by = new Map<number, Debtor>();
  const of = (id: number) => {
    let r = by.get(id);
    if (!r) {
      r = {
        id,
        tenant: false,
        fields: 0,
        rent: 0,
        leaseEnds: null,
        notice: false,
        rentOwed: 0,
        loans: 0,
        loansOwed: 0,
        days: 0,
        overdue: 0,
        defaulted: 0,
        atMeeting: 0,
        press: [],
      };
      by.set(id, r);
    }
    return r;
  };
  for (const x of Tenancy.leasesOf(st, hh)) {
    const r = of(x.tenant);
    r.tenant = true;
    r.fields += x.fields;
    r.rent += x.rent;
    r.notice ||= x.notice;
    r.leaseEnds = r.leaseEnds === null ? x.ends : Math.min(r.leaseEnds, x.ends);
  }
  for (const o of Obligations.due(st, { type: 'household', id: hh.id }, 'creditor'))
    if (GATHERED.includes(o.kind) && o.debtor.type === 'household') owes(st, hh, of(o.debtor.id), o);
  return [...by.values()].sort(
    (a, b) =>
      Number(b.tenant) - Number(a.tenant) ||
      b.rent - a.rent ||
      b.loansOwed + b.rentOwed - a.loansOwed - a.rentOwed ||
      a.id - b.id,
  );
}
function owes(st: State, hh: Household, r: Debtor, o: Obligation) {
  if (!Obligations.isLive(o)) return;
  if (o.kind === 'days') {
    r.days += Obligations.left(o);
    return;
  }
  const n = Enforcement.worthLeft(o);
  if (o.kind === 'rent') r.rentOwed += n;
  else {
    r.loans++;
    r.loansOwed += n;
  }
  if (o.status === 'overdue') r.overdue += n;
  if (o.status !== 'defaulted') return;
  r.defaulted += n;
  if (Enforcement.pressed(st, o.id)) r.atMeeting += n;
  else if (Enforcement.choiceWhy(st, hh.holder, o.id) === null) r.press.push(o.id);
}
const PAGE = ['debtorsOf'] as const;
export { PAGE, GATHERED, debtorsOf };

// @sys sim/debtors [agency]: who rents of a household and who owes it, gathered a household at a time (VB-2201), for the page's list
import type { Household, Obligation, State, Title } from '../types.ts';
import * as Obligations from './obligations.ts';
import * as Tenancy from './tenancy.ts';
import * as Enforcement from './enforcement.ts';
import { askOf } from './fieldasked.ts';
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
  /** the leases run out and not yet renewed or ended (the Decisions renewLease and endLease), by key, and the rent a year of all it
   *  rents once they are renewed */
  leasesOut: number[];
  rentAnew: number;
  /** its loans and rents, the longest due first */
  debts: Debt[];
  /** what the next meeting would give for the debts pressed and those that can be, if it upheld them (sim/enforcement wouldWin) */
  wins: { fields: number; days: number };
  /** the field that can be asked of it for its debts (sim/fieldasked): the first debt met, the worth of those met, and whether the
   *  farm goes with it; null when none can */
  ask: { debt: number; worth: number; last: boolean } | null;
}
interface Debt {
  id: number;
  kind: string;
  /** what is left: in rations of worth */
  left: number;
  status: string;
  due: number | null;
  /** pressed, for the next meeting; or days of work laid for it by the last one, still running */
  at: 'meeting' | 'working' | null;
  /** the creditor's holder can press it or give it a year more (the verbs press, extend); can forgive it: a debt unpaid after two
   *  harvests by the verb forgive, a rent past due by the Decision forgiveRent */
  press: boolean;
  forgive: 'forgive' | 'forgiveRent' | null;
}
const blank = (id: number): Debtor => ({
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
  leasesOut: [],
  rentAnew: 0,
  debts: [],
  wins: { fields: 0, days: 0 },
  ask: null,
});
// Every household that holds land of household hh by a tenancy or owes it a loan, a rent or days of work: the tenants first, the most
// rent a year first, then the others, the most owed first.
function debtorsOf(st: State, hh: Household): Debtor[] {
  if (!hh || hh.dissolved) return [];
  const by = new Map<number, Debtor>();
  const of = (id: number) => {
    let r = by.get(id);
    if (!r) {
      r = blank(id);
      by.set(id, r);
    }
    return r;
  };
  const out = new Set(Tenancy.leasesOut(st, hh).map(([key]) => key));
  for (const x of Tenancy.leasesOf(st, hh)) {
    const r = of(x.tenant);
    r.tenant = true;
    r.fields += x.fields;
    r.rent += x.rent;
    r.notice ||= x.notice;
    if (out.has(x.key)) r.leasesOut.push(x.key);
    r.rentAnew += out.has(x.lead) ? x.anew : x.rent;
    r.leaseEnds = r.leaseEnds === null ? x.ends : Math.min(r.leaseEnds, x.ends);
  }
  const owed = Obligations.due(st, { type: 'household', id: hh.id }, 'creditor').filter(
    (o) => GATHERED.includes(o.kind) && o.debtor.type === 'household',
  );
  for (const o of owed) owes(st, hh, of(o.debtor.id), o);
  for (const r of by.values()) {
    r.debts.sort((a, b) => (a.due ?? -1) - (b.due ?? -1) || a.id - b.id);
    const ask = askOf(st, hh, st.households[r.id]);
    if (ask) r.ask = { debt: ask.met[0].id, worth: ask.worth, last: ask.last };
    const next = new Set(r.debts.filter((x) => x.press || x.at === 'meeting').map((x) => x.id));
    r.wins = Enforcement.wouldWin(
      st,
      owed.filter((o) => next.has(o.id)),
    );
  }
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
  const dead = o.status === 'defaulted',
    meeting = Enforcement.pressed(st, o.id),
    press = dead && Enforcement.choiceWhy(st, hh.holder, o.id) === null;
  if (o.status === 'overdue') r.overdue += n;
  if (dead) r.defaulted += n;
  if (meeting) r.atMeeting += n;
  r.debts.push({
    id: o.id,
    kind: o.kind,
    left: n,
    status: o.status,
    due: dead ? null : o.due,
    at: meeting ? 'meeting' : dead && !press ? 'working' : null,
    press,
    forgive: dead ? 'forgive' : o.kind === 'rent' && o.status === 'overdue' ? 'forgiveRent' : null,
  });
}
/** One household hh rents land of (or a village, or an heir), all its leases together. */
interface Landlord {
  owner: Title['owner'];
  fields: number;
  rent: number;
  /** the rent unpaid, and of it what is overdue and unpaid after two harvests */
  owed: number;
  overdue: number;
  defaulted: number;
  leases: ReturnType<typeof Tenancy.leasesHeld>;
}
// Those household hh rents land of (Kim, 25 Dec 2026), the most rent a year first; its leases with each, the first to run out first.
function landlordsOf(st: State, hh: Household): Landlord[] {
  if (!hh || hh.dissolved) return [];
  const by = new Map<string, Landlord>(),
    key = (o: { type: string; id: number }) => `${o.type}:${o.id}`;
  for (const x of Tenancy.leasesHeld(st, hh)) {
    const k = key(x.owner),
      l = by.get(k) || { owner: x.owner, fields: 0, rent: 0, owed: 0, overdue: 0, defaulted: 0, leases: [] };
    l.fields += x.fields;
    l.rent += x.rent;
    l.leases.push(x);
    by.set(k, l);
  }
  for (const o of Obligations.due(st, { type: 'household', id: hh.id }, 'debtor', 'rent')) {
    const l = by.get(key(o.creditor));
    if (!l || !Obligations.isLive(o)) continue;
    const n = Enforcement.worthLeft(o);
    l.owed += n;
    if (o.status === 'overdue') l.overdue += n;
    if (o.status === 'defaulted') l.defaulted += n;
  }
  for (const l of by.values()) l.leases.sort((a, b) => (a.ends ?? Infinity) - (b.ends ?? Infinity) || a.tile - b.tile);
  return [...by.values()].sort((a, b) => b.rent - a.rent || a.owner.id - b.owner.id);
}
const PAGE = ['debtorsOf', 'landlordsOf'] as const;
export { PAGE, landlordsOf, GATHERED, debtorsOf };

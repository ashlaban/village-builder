// @sys sim/paying [agency]: paying what is owed, one way for all of it (Kim, 24 Dec 2026): a loan, a rent, a sibling's share, a servant's wage
import type { CommandOf, Household, Obligation, Pawn, State, Village } from '../types.ts';
import * as VB from '../vb.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import { YEAR } from './rules.ts';
import { on, emit } from './events.ts';
import { issue, register } from './commands.ts';
import * as Terms from './terms.ts';
import { personEvent, log, atHousehold, unplanned, kinNear } from './records.ts';
import { remember } from './relations.ts';
import * as Stores from './stores.ts';
import * as Yields from './yields.ts';
import * as Obligations from './obligations.ts';
import { LOAN, payInGoods, worthOf } from './credit.ts';
import { tender } from './tender.ts';
import * as Spare from './spare.ts';
import { setAside } from './gifts.ts';
import { toRef } from './party.ts';
import { payInAnimals, animalsFor } from './droving.ts';
import { spareIn, goodOfLoan, grainEach, harvestAfter, nameOf } from './loans.ts';
// The household fields this module owns, declared beside their code (the shared record is src/types.ts's Household; TypeScript merges them).
declare module '../types.ts' {
  interface Household {
    debtsPaidIn?: number;
  }
  interface ObligationBase {
    withheld?: boolean; // a debt its played debtor did not pay when last due though it had grain to spare (Kim, 14 Dec 2026)
  }
}
// Every payment is the verb `repay` of the debtor household's holder, against one obligation, in part or whole:
// - from what: its grain above its floor (sim/hunger floorOf: its seed and HELP.floorDays of food), whatever is owed; a loan of goods
//   from what it spares of the good, else in grain; only a share also in animals (Kim, 24 Dec 2026); a rent or a wage owed a household
//   first in the goods both would as soon deal in, butter (Kim, 27 Dec 2026; sim/tender).
// - where to: a pawn who lives in the household, or in none, is paid into its stake, where the grain lies; anyone else's is set aside
//   at the debtor's house and fetched home by the creditor's household, or hauled to the green for a village's store (sim/gifts setAside).
// - when: a loan at the end of autumn; wages, shares and rents at the year's reckoning (payDues). A played holder pays when it chooses,
//   from the pawn's Obligations tab: nothing it owes is paid for it, and what it leaves stays owed.

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/paying', {
  loanRepaid: { keep: 'generation' }, // a loan's repayment at the harvest, in whole or in part (VB-312)
  loanDefaulted: { keep: 'generation' }, // a loan unpaid after its second harvest (VB-312; VB-315 hears it)
});
// The kinds paid at the reckoning, in the order a household pays them, and what the one paid is told of
const DUES: Record<string, string> = { wage: 'wages', share: 'the share owed', rent: 'the rent of its fields' };
const payable = (o: Obligation) => o.kind === 'loan' || o.kind in DUES;
type Creditor = Household | Village | Pawn;
const isPawn = (x: Creditor): x is Pawn => 'given' in x;
const isHousehold = (x: Creditor): x is Household => 'farmstead' in x && !isPawn(x);
const creditorOf = (st: State, o: Obligation): Creditor =>
  o.creditor.type === 'pawn'
    ? st.pawns[o.creditor.id]
    : o.creditor.type === 'village'
      ? st.villages[o.creditor.id]
      : st.households[o.creditor.id];
// Whose store what household hh pays creditor `to` goes to: a pawn's own household's, or null for its stake
function payee(st: State, hh: Household, to: Creditor): Household | Village | null {
  if (!isPawn(to)) return to;
  const own = to.household === null || to.household === hh.id ? null : st.households[to.household];
  return own && !own.dissolved ? own : null;
}
// ---- what can be paid ----
// What household hh can pay now of o in what it owes: its grain above its floor; of a good other than grain, what it spares of it, in
// whole units; at most what is left
const canPay = (st: State, hh: Household, o: Obligation) =>
  Math.min(
    Obligations.left(o),
    o.good ? Math.max(0, Math.floor(spareIn(st, hh, o.good) + 1e-9)) : Spare.payable(st, hh),
  );
// What household hh can repay now of a loan of goods o in grain, in units of its good (a part of one too: what custom adds to a few
// units lent), each at its worth and the premium (grainEach); 0 where grain is owed
const canPayGrain = (st: State, hh: Household, o: Obligation) =>
  !o.good ? 0 : Math.min(Obligations.left(o), Spare.payable(st, hh) / grainEach(o));
// The animals household hh could lead off toward a share o now, a kind each of one's worth at most what is left (sim/droving
// animalsFor); none for anything else owed, nor for one with no other household to take them
function canLead(st: State, hh: Household, o: Obligation) {
  const to = o.kind === 'share' ? payee(st, hh, creditorOf(st, o)) : null;
  return to && 'farmstead' in to ? animalsFor(st, hh, to, Obligations.left(o)) : [];
}
// What household hh could pay now of a rent or a wage o in goods instead of grain (sim/tender), and their worth; none for anything else
// owed, nor to one with no other household to take them
function canTender(st: State, hh: Household, o: Obligation) {
  const to = o.kind === 'rent' || o.kind === 'wage' ? payee(st, hh, creditorOf(st, o)) : null;
  return to && 'farmstead' in to ? tender(st, hh, to, Obligations.left(o)) : [];
}
// What of a share o household hh could pay from its chest now, in rations (sim/chest); 0 for anything else owed, nor for one with no
// other household to take it
function canPayMetal(st: State, hh: Household, o: Obligation) {
  const to = o.kind === 'share' ? payee(st, hh, creditorOf(st, o)) : null;
  return to && 'farmstead' in to && to !== hh ? Terms.fromChest(hh, Obligations.left(o)) : 0;
}
// ---- the act ----
// repay(target: an obligation's id, {n, grain?, animals?, goods?, metal?}): the debtor household's holder pays n of it in what is owed; or,
// of a loan of goods, (grain) in grain at the good's worth and the premium; or, of a share, (animals: their kinds) in animals worth up to
// n, or (metal) in iron and copper of the household's chest worth up to n; or, of a rent or a wage, (goods) in goods worth up to n, as
// many as suit both
function repayWhy(st: State, c: CommandOf<'repay'>) {
  const o = Obligations.liveOf(st, c.target),
    { n, grain, animals, goods, metal } = c.args ?? {};
  if (!o || !payable(o)) return `there is nothing unpaid under ${c.target}`;
  const hh = st.households[o.debtor.id];
  if (hh.dissolved) return 'the household that owes it is gone';
  if (hh.holder === null || c.actor !== hh.holder)
    return 'what is owed is paid by the head of the household that owes it';
  if (grain === true && !o.good) return 'what is owed in grain is paid in grain';
  if (!(Number.isFinite(n) && n > 0)) return `cannot pay ${n}`;
  if (animals) {
    if (n > Obligations.left(o) + 1e-9) return 'more than is owed';
    if (!canLead(st, hh, o).some((a) => animals.includes(a.kind) && a.worth <= n))
      return 'it has no such animal to spare';
  } else if (goods) {
    if (n > Obligations.left(o) + 1e-9) return 'more than is owed';
    if (!canTender(st, hh, o).length) return 'it has no goods that both would deal in';
  } else if (metal === true) {
    if (n > canPayMetal(st, hh, o) + 1e-9) return 'its chest does not hold so much';
  } else if (n > (grain === true ? canPayGrain(st, hh, o) : canPay(st, hh, o))) return `cannot pay ${n}`;
  const to = creditorOf(st, o);
  if (isPawn(to) ? !to.alive : isHousehold(to) && to.dissolved) return 'the one owed is gone';
  return null;
}
VB.counter('duesPaid', 'Rations paid of wages, shares and rents owed (sim/paying)');
VB.counter('loanRepaid', 'Grain of loans repaid, in rations (sim/paying, VB-312)');
VB.counter(
  'goodsRepaidInGrain',
  'Grain paid for loans of goods the debtor lacked, at worth and the premium, in rations (sim/paying)',
);
// The arguments of this module's verbs (sim/commands), declared beside their handlers: rows of src/types.ts's VerbArgs.
declare module '../types.ts' {
  interface VerbArgs {
    repay: { n?: any; grain?: any; animals?: string[]; goods?: boolean; metal?: boolean };
  }
}
register('repay', {
  name: 'Pay',
  does: 'Pay what the household owes: a loan, a rent, a share or a wage.',
  check: repayWhy,
  run: (st, c) => {
    const o = Obligations.liveOf(st, c.target);
    if (!o) throw new Error(`repay: nothing owed under ${c.target}`); // its check found it
    const hh = st.households[o.debtor.id];
    return o.kind === 'loan' ? repayLoan(st, hh, o, c.args.n, c.args.grain === true) : payDue(st, hh, o, c.args);
  },
});
// What household hh still owes pawn `to` of a kind, in rations
const stillOwed = (st: State, hh: Household, to: Pawn, kind: string) =>
  Obligations.due(st, toRef('pawn', to.id), 'creditor', kind)
    .filter((o) => o.debtor.id === hh.id)
    .reduce((n, o) => n + Obligations.left(o), 0);
// n of a wage, a share or a rent paid, in grain, animals, goods or metal: booked at once (a right moves at once), and the pawn owed
// remembers it
function payDue(
  st: State,
  hh: Household,
  o: Obligation,
  { n, animals, goods, metal }: { n?: any; animals?: string[]; goods?: boolean; metal?: boolean },
) {
  const to = creditorOf(st, o),
    at = payee(st, hh, to),
    why = isPawn(to) ? { kind: o.kind, pawn: to.id } : { kind: o.kind, id: o.id };
  let paid = n;
  if (animals) {
    paid = payInAnimals(st, hh, at as Household, n, animals); // led home by its household (sim/herds)
    Obligations.fulfil(st, o.id, paid, why);
  } else if (goods) {
    paid = worthOf(payInGoods(st, hh, at as Household, n, o.kind)); // brought home by its household (sim/lying)
    Obligations.fulfil(st, o.id, paid, why);
  } else if (metal) {
    const gave: number[] = [];
    emit(st, 'chestGiven', { from: hh, to: at as Household, most: n, gave }); // fetched home by its household (sim/chest)
    paid = gave[0] ?? 0;
    if (!(paid > 0)) return 'no one of the household owed can fetch it';
    Obligations.fulfil(st, o.id, paid, why);
  } else if (at) {
    const r = setAside(st, hh, at, n, { kind: o.kind as 'wage' | 'share' | 'rent' });
    if (r !== true) return r;
    Obligations.fulfil(st, o.id, n, why);
  } else Obligations.fulfil(st, o.id, n, why, { from: hh, to: to as Pawn, good: 'grain' });
  VB.count.duesPaid += paid;
  if (isPawn(to)) {
    const rest = Math.round(stillOwed(st, hh, to, o.kind)),
      what = animals ? `animals worth ${paid}` : goods ? `goods worth ${paid}` : metal ? `metal worth ${paid}` : paid;
    personEvent(
      st,
      to.id,
      o.kind,
      `Was paid ${what} rations of ${DUES[o.kind]}${rest > 0 ? `, ${rest} still owed` : ''}`,
      { n: paid, ...atHousehold(st, hh) },
    );
  }
  return true;
}
// n of a loan repaid, in its good or in grain for it
function repayLoan(st: State, hh: Household, o: Obligation, n: number, inGrain: boolean) {
  const to = creditorOf(st, o) as Household | Village,
    good = goodOfLoan(o),
    rations = inGrain ? Math.ceil(n * grainEach(o) - 1e-9) : n;
  const r = inGrain ? setAside(st, hh, to, rations) : setAside(st, hh, to, n, { good });
  if (r !== true) return r;
  Obligations.fulfil(st, o.id, n, { kind: 'loan', id: o.id });
  if (o.source === 'credit' && isHousehold(to)) {
    Yields.dealt(to, n); // the price of goods, paid late (sim/credit): a deal's food, as at the door
    Yields.dealt(hh, -n);
  }
  if (good === 'grain') {
    VB.count.loanRepaid += n;
  } else if (inGrain) {
    VB.count.goodsRepaidInGrain += rations;
  }
  const left = Obligations.left(o),
    paid = inGrain ? `${rations} grain for ${n} ${good}` : `${n} ${good}`,
    text = `Repaid ${paid} of a loan to ${nameOf(st, to)}${left > 1e-9 ? `, ${Math.round(left)} ${good} still owed` : ''}`;
  if (hh.holder !== null) personEvent(st, hh.holder, 'loanRepaid', text, { n, ...atHousehold(st, hh) });
  else log(st, `${nameOf(st, hh)}: ${text}.`, { kind: 'loanRepaid', pawn: null, ...atHousehold(st, hh) });
  return true;
}
// ---- when: what falls due is paid as far as it can be ----
// Household hh pays what it can of o now that it is due: in what is owed; the rest of a loan of goods in grain at the premium (Kim, 14
// Dec 2026: lacking it, one trades for it at a premium), of a share in animals (VB-140). A played holder's is left to it: what it could
// have paid is withheld, and a debt withheld is never written off at a hearing (sim/enforcement extendLoan); unable, it is not. Returns
// what was paid, in units of what is owed.
function payWhatItCan(st: State, hh: Household, o: Obligation) {
  const by = hh.holder;
  if (by === null) return 0;
  delete o.withheld;
  if (unplanned(st, by)) {
    if (canPay(st, hh, o) + canPayGrain(st, hh, o) > 0 || canTender(st, hh, o).length) o.withheld = true;
    return 0;
  }
  const before = o.delivered,
    pay = (args: { n: number; grain?: boolean; animals?: string[]; goods?: boolean; metal?: boolean }) =>
      args.n > 0 && issue(st, { actor: by, verb: 'repay', target: o.id, args, source: 'pawn' });
  pay({ n: canPayMetal(st, hh, o), metal: true });
  if (canTender(st, hh, o).length) pay({ n: Obligations.left(o), goods: true });
  if (Obligations.isLive(o)) pay({ n: canPay(st, hh, o) });
  pay({ n: canPayGrain(st, hh, o), grain: true });
  const led = canLead(st, hh, o);
  if (led.length) pay({ n: Obligations.left(o), animals: led.map((a) => a.kind) });
  return o.delivered - before;
}
// The year's reckoning (sim/reckoning), when the year's wages and rents are laid: each household pays the wages, then the shares, then
// the rents it owes, each kind the oldest first. What cannot be paid stays owed.
VB.counter('duesWeighed', 'Wages, shares and rents owed, weighed for payment at the reckoning (sim/paying)');
function payDues(st: State) {
  for (const id of st.liveHouseholds ?? []) {
    const hh = st.households[id];
    for (const kind in DUES)
      for (const o of [...Obligations.due(st, toRef('household', id), 'debtor', kind)]) {
        VB.count.duesWeighed++;
        payWhatItCan(st, hh, o);
      }
  }
}
// What a pawn was owed ends with its life (design.md, Shares still owed)
on('died', 'sim/paying', (st: State, { pawn }) => {
  for (const kind in DUES)
    for (const o of [...Obligations.due(st, toRef('pawn', pawn), 'creditor', kind)])
      Obligations.lapse(st, o.id, 'the one owed has died');
});
// ---- a debt defaulted, paid down from spare grain (Kim, 14 Dec 2026: a debt left unpaid after two harvests is still paid from grain
// when there is grain to spare; repayments may be partial) ----
// @state household.debtsPaidIn: the year (whole years since the start) in which its holder last paid down its loans defaulted, or
//   absent; written only here. It pays them down once a year, at its first plan review after the harvest (the end of autumn).
// @notstock household.debtsPaidIn: ledgers and statistics of what moved (sim/stores, sim/hunger)
VB.counter(
  'defaultedRepaid',
  'Loans defaulted paid down after a harvest, from spare goods or grain, in rations of worth (sim/paying)',
);
// Household hh pays down its loans defaulted, oldest first, once a year after the harvest; a debt so met ends its case and its days
// owed (sim/enforcement paidDown). True when it paid any.
function payDefaulted(st: State, hh: Household) {
  const year = Math.floor(st.t / YEAR);
  if (hh.dissolved || hh.debtsPaidIn === year || hh.holder === null || !st.pawns[hh.holder].alive) return false;
  if (st.t < harvestAfter(year * YEAR)) return false; // before this year's harvest is in (the end of autumn)
  let paid = false,
    refused = false;
  for (const o of [...Obligations.due(st, toRef('household', hh.id), 'debtor', 'loan')]) {
    if (o.status !== 'defaulted') continue;
    const n = payWhatItCan(st, hh, o);
    if (!(n > 0)) {
      // with something to pay with, but nobody free to bring it
      if (!o.withheld && canPay(st, hh, o) + canPayGrain(st, hh, o) > 0) refused = true;
      continue;
    }
    VB.count.defaultedRepaid += n * (o.each ?? 1);
    paid = true;
  }
  if (paid || !refused) hh.debtsPaidIn = year; // else tried again at the next review
  return paid;
}
VB.reviewStage({
  at: 141,
  owner: 'sim/paying',
  on: ['day', 'store'],
  note: 'loans defaulted paid down',
  run: (st: State, d) => {
    if (d.plan.holder.type === 'household') payDefaulted(st, st.households[d.plan.holder.id]);
  },
});
VB.counter(
  'loanDefaulted',
  'Grain of loans defaulted, in rations unpaid after the second harvest (sim/paying, VB-312)',
);
Obligations.kind('loan', {
  every: null,
  dues: LOAN.dues,
  term: harvestAfter,
  // at its due, the end of autumn: the debtor repays what it can; unpaid, it is overdue and due at the next harvest, or defaulted
  ended: (st: State, o) => {
    payWhatItCan(st, st.households[o.debtor.id], o);
    return 'overdue';
  },
  // lapsed with a party gone and none to take it on (design.md, Partial failure): the creditor's holder remembers the debtor's holder,
  // or, the holder dead (as it is when its household dissolves with none to take it on), the eldest of its living near kin (VB-315)
  lapsed: (st: State, o) => {
    const cr = creditorOf(st, o),
      hh = st.households[o.debtor.id],
      a = cr ? ('holder' in cr ? cr.holder : 'alderman' in cr ? cr.alderman : null) : null;
    if (a === null || a === undefined || !st.pawns[a].alive || hh.holder === null) return;
    let b: number | null = hh.holder;
    if (!st.pawns[b].alive) {
      b = null;
      for (const q of kinNear(st, hh.holder))
        if (st.pawns[q].alive && q !== a && (b === null || st.pawns[q].born < st.pawns[b].born)) b = q;
    }
    if (b !== null && b !== a) remember(st, a, b, 'debtUnpaid');
  },
  // at the second harvest unpaid: told; it stays live, for its creditor to press, extend or forgive (sim/enforcement, VB-315)
  defaulted: (st: State, o) => {
    const hh = st.households[o.debtor.id],
      left = Math.round(Obligations.left(o)),
      to = creditorOf(st, o) as Household | Village,
      text = `efaulted on a loan from ${to ? nameOf(st, to) : 'another'}: ${left} ${goodOfLoan(o)} unpaid after two harvests`;
    VB.count.loanDefaulted += Math.round(Obligations.left(o) * (o.each ?? 1)); // in rations of worth
    if (hh.holder !== null)
      personEvent(st, hh.holder, 'loanDefaulted', `D${text}`, { n: left, ...atHousehold(st, hh) });
    else log(st, `${nameOf(st, hh)} d${text}.`, { kind: 'loanDefaulted', pawn: null, ...atHousehold(st, hh) });
  },
});
// ---- the household's obligations, for the page's Obligations tab (Kim, 14 Dec 2026: repaid from an "Obligations" tab) ----
// What household hh owes and is owed, live: [{id, kind, as ('debtor' | 'creditor'), household (the other party's, or null), with (its
// name), left, unit ('rations' | 'days' | 'hours', or a loan's good), status, due (the hour, or null once defaulted), payable (it owes it,
// and pays it by the verb repay), pay (of what it owes: what it can pay now in that unit; else 0), payGrain (of a loan of goods, the units
// it can repay in grain), animals (of a share, the kinds it can pay it in now and their worth), goods (of a rent or
// a wage, the goods it can pay it in now and their worth: sim/tender), fetched (what it pays is set down for
// another to fetch, not put to the savings of one with no other household), each (the grain a unit so costs), placed (of animals placed
// out, else null: the rent a year and the worth owed when their term ends, sim/placed)}], what it owes first, then
// the oldest first.
function debtsOf(st: State, hh: Household) {
  if (!hh || hh.dissolved) return [];
  const out = [];
  for (const as of ['debtor', 'creditor'] as const)
    for (const o of Obligations.due(st, { type: 'household', id: hh.id }, as)) {
      if (!Obligations.isLive(o) || Obligations.left(o) <= 1e-9) continue;
      const other = as === 'debtor' ? o.creditor : o.debtor,
        name =
          other.type === 'village'
            ? `${st.villages[other.id].name}'s store`
            : other.type === 'household'
              ? st.households[other.id].farmstead === null
                ? 'a household'
                : st.farmsteads[st.households[other.id].farmstead].name
              : st.pawns[other.id].given,
        worth = Obligations.left(o) * (o.each ?? 1);
      out.push({
        id: o.id,
        kind: o.kind,
        source: o.source ?? null,
        as,
        household: other.type === 'household' ? other.id : null,
        with: name,
        left: Obligations.left(o),
        unit: o.good ?? Obligations.measureOf(o),
        status: o.status,
        due: o.status === 'defaulted' ? null : o.due,
        payable: as === 'debtor' && payable(o),
        pay: as === 'debtor' && payable(o) ? canPay(st, hh, o) : 0,
        payGrain: as === 'debtor' && payable(o) ? canPayGrain(st, hh, o) : 0,
        animals: as === 'debtor' ? canLead(st, hh, o) : [],
        goods: as === 'debtor' ? canTender(st, hh, o) : [],
        fetched: as === 'debtor' && payable(o) && payee(st, hh, creditorOf(st, o)) !== null,
        each: grainEach(o),
        placed: o.rent === undefined ? null : { rent: o.rent * worth, worth },
      });
    }
  return out;
}
const PAGE = ['debtsOf'] as const;
export { PAGE, debtsOf, canPay, canPayGrain, payWhatItCan, payDues, payDefaulted };

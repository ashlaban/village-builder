// @sys sim/enforcement [agency]: a loan defaulted ends somewhere (VB-315; design.md, Loans, obligations and cases: Pressing; Cases at the
import type {
  Field,
  State,
  Household,
  Pawn,
  KeepObligation,
  Obligation,
  PartyRef,
  CommandOf,
  OwnerRef,
  Party,
  Village,
  Farmstead,
} from '../types.ts';
import * as VB from '../vb.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import { inForce, IDX, OFF } from './customs.ts';
import { YEAR, YEAR_DAYS, SEASON_DAYS, DAY, SHARES, KEEP } from './rules.ts';
import * as M_sim_registry from './registry.ts';
import { on, emit } from './events.ts';
import { register, issue } from './commands.ts';
import { defineKind, ask } from './questions.ts';
import type { Question } from './questions.ts';
import * as Own from './ownership.ts';
import {
  personEvent,
  log,
  fullName,
  atHousehold,
  holdingOf,
  unplanned,
  voiceOf,
  spouseOf,
  headedBy,
} from './records.ts';
import { SOCIAL } from './ties.ts';
import * as Traits from './traits.ts';
import { opinionOf, remember, book } from './relations.ts';
import * as M_sim_stores from './stores.ts';
import * as Obligations from './obligations.ts';
import { dailyNeed, floorOf } from './hunger.ts';
import { OUTER } from './days.ts';
import * as M_sim_gifts from './gifts.ts';
import { harvestAfter } from './loans.ts';
import { avradOf } from './soil.ts';
import { declareDecision } from './decisions.ts';
import { toRef, party, fromKey } from './party.ts';
// The data of the events this module emits (sim/events), declared beside their emits (a field's type is the subscribers' contract).
declare module './events.ts' {
  interface EventData {
    farmReclaimed: { household: number; pawn: number };
  }
}
// The obligation fields this module owns, declared beside their code (the shared record is src/types.ts's ObligationBase).
declare module '../types.ts' {
  interface ObligationBase {
    extensions?: number; // the hearings that would not uphold a defaulted debt, each extending it a year (CASE.writeOff)
  }
}
// meeting; Remedies; Partial failure; target-v2 4.5): on its planning day the creditor's holder presses, extends a year or forgives it
// (the verbs press, extend, forgive); a debt pressed is a case on the agenda of the debtor's village's next meeting, heard there by the
// village's practice (sim/questions); upheld, the debtor household owes days of work (an outer levy of source `debt`, sim/levies), each
// day worked or commuted booked against the loan; not upheld, the loan is extended a year and its creditor's holder remembers it. Under
// "land", or "labour, then land" for days unworked in their year, an upheld case takes a field instead (foreclosure, VB-316; design.md,
// Land and rights: Foreclosure): its own passes to the creditor, its use stays with the debtor's household, now its tenant, owing its avrad,
// a fixed rent a year (sim/soil AVRAD, laid at the reckoning by sim/heirland layRents). Rent unpaid is pressed as a loan is.

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/enforcement', {
  debtPressed: { keep: 'generation' }, // a debt defaulted pressed by its creditor
  debtExtended: { keep: 'generation' }, // a debt defaulted extended a year, by its creditor or a hearing
  debtForgiven: { keep: 'generation' }, // a debt defaulted forgiven by its creditor
  case: {}, // a case heard at a village's meeting, and its ruling
  foreclosed: {}, // a field (or the farm with its last field) passed to a creditor by a ruling, its old household its tenant (VB-316)
  keepPressed: {}, // a retired pawn's keep pressed, kept short (VB-1315)
});

// @tunable CASE: pressing and hearing a debt (design.md, Pressing; Cases at the meeting). The creditor's holder weighs debt × (the debt
// left over its own household's year's need) + ambition × (its ambition − 0.5) − opinion × (its opinion of the debtor's holder): it
// presses above `press`, forgives below `forgive`, and extends a year between. A voice upholds when base + its opinion of the
// creditor's holder − its opinion of the debtor's − owing (its household has a loan or rent defaulted itself: not one still
// running, nor days owed; Kim, 24 Dec 2026) + leaning × (its attitude to "land" less
// that to "labour" on "Debts are paid with") is above 0. The agent's starting values (VB-315), not measured. `writeOff`: the times a
// meeting may refuse a debt; the next refusal writes it off (Kim, 13 Dec 2026).
const CASE = {
  debt: 2,
  ambition: 1,
  opinion: 1,
  press: 0,
  forgive: -0.3,
  base: 0.1,
  owing: 0.3,
  leaning: 1,
  writeOff: 3,
};
// the memory a creditor's holder keeps of a debtor whose debt it was refused at a hearing, or that lapsed with its household
Object.assign(SOCIAL.memories, {
  debtUnpaid: { label: 'Left a debt to us unpaid', v: -0.15, cap: -0.45, days: 3 * YEAR_DAYS },
  // the debtor's holder and spouse of the creditor's holder, at a foreclosure (VB-316): fading over 10 years
  tookField: { label: 'Took our field', v: -0.3, cap: -0.6, days: 10 * YEAR_DAYS },
  // a retired pawn of the holder whose household kept its keep short (VB-1315; plan VB-1122, section 3): fading over 3 years
  keptShort: { label: 'Kept me short', v: -0.2, cap: -0.4, days: 3 * YEAR_DAYS },
});
// @tunable TENANCY: a field foreclosed (VB-316; design.md, Remedies; slices.md 3.5; VB-184's decisions): taken when the debt left is at
//   least `least` rations (half a field's worth, SHARES.perField / 2), a debtor's debts to one creditor counted together (Kim, 22 and
//   24 Dec 2026); its tenant owes its avrad a year (sim/soil AVRAD; Kim, 13 Dec 2026: the avrad the only rent, no days at the owner's
//   harvest).
const TENANCY = { least: SHARES.perField / 2 };
const BASIS = 'foreclosed';
// the kinds of debt pressed and heard: a loan defaulted, and a rent unpaid two moving rounds (VB-316)
const DEBTS = ['loan', 'rent'];
// @state st.cases: the debts pressed and not yet heard, absent until the first: [{loan (the id of a loan defaulted, sim/obligations, or of
//   a keep pressed by its retired pawn, VB-1315),
//   by (the pawn who pressed it), since (the hour)}], one a loan, in the order pressed. Heard at the debtor's village's meeting and
//   dropped there, or when the loan closes (forgiven, paid, lapsed). Written only here.
const cases = (st: State) => st.cases || (st.cases = []);
const caseOf = (st: State, id: number) => (st.cases ? st.cases.find((c) => c.loan === id) : undefined);
// Whether debt id is pressed and waits for its hearing (sim/debtors)
const pressed = (st: State, id: number) => !!caseOf(st, id);
function drop(st: State, id: number) {
  if (!st.cases) return;
  const at = st.cases.findIndex((c) => c.loan === id);
  if (at >= 0) st.cases.splice(at, 1);
}
const hhName = (st: State, hh: Household) => st.farmsteads[hh.farmstead].name;
const villageOfHh = (st: State, hh: Household) => (hh.farmstead === null ? null : st.farmsteads[hh.farmstead].village);
// The obligation with id: read where obligations exist (sim/obligations makes the first); none yet is a crash, as it always was
const oblOf = (st: State, id: number): Obligation => {
  if (!st.obligations) throw new Error('no obligation has been made yet');
  return st.obligations[id];
};
// The keep with id, or null when it is not a keep (none made yet, or another kind)
const keepOf = (st: State, id: number): KeepObligation | null => {
  const o = st.obligations && st.obligations[id];
  return o && o.kind === 'keep' ? o : null;
};
// The pawn who acts for a party (sim/party): a household's holder, a village's alderman, a pawn itself; null for none living
const agentFor = (st: State, ref: PartyRef) => party(st, ref).actor;
const nameOfParty = (st: State, party: PartyRef) =>
  party.type === 'village' ? `${st.villages[party.id].name}'s store` : hhName(st, st.households[party.id]);
// The debtor household's holder, or null
const debtorHolder = (st: State, o: Obligation) => {
  const hh = st.households[o.debtor.id];
  return hh && !hh.dissolved && hh.holder !== null && st.pawns[hh.holder].alive ? hh.holder : null;
};
// The days owed that work off loan o (sim/levies' levies of source `debt` with o's id), live
const levies = (st: State, o: Obligation) =>
  Obligations.due(st, o.creditor, 'creditor', 'days').filter((x) => x.debt === o.id);
// A loan defaulted waits for its creditor's choice: no case pressed, no levy of its days still running (one overdue, its year over
// with days unworked, goes back to the choice: design.md, Remedies)
const waiting = (st: State, o: Obligation) =>
  o.status === 'defaulted' && !caseOf(st, o.id) && !levies(st, o).some((x) => x.status !== 'overdue');
const isDebt = (st: State, id: number) =>
  !!(st.obligations && st.obligations[id] && DEBTS.includes(st.obligations[id].kind));
// Why pawn `actor` may not press keep o now, or null (VB-1315): it is the retired pawn kept, living in the house that keeps it, the keep
// was short KEEP.shortDays this year, and its case is not on an agenda already
function keepWhy(st: State, actor: number, o: KeepObligation) {
  if (!Obligations.isLive(o) || o.creditor.id !== actor) return 'only the one kept presses its keep';
  if (st.pawns[actor].household !== o.debtor.id)
    return 'the keep is pressed by one who lives in the house that keeps it';
  if (o.short.year !== Math.floor(st.t / YEAR) || o.short.days < KEEP.shortDays) return 'the keep was not kept short';
  if (o.pressedIn === Math.floor(st.t / YEAR) || caseOf(st, o.id)) return 'the keep is pressed already';
  return null;
}
// Why pawn `actor` may not choose for loan id now (press, extend), or null
function choiceWhy(st: State, actor: number | null, id: number) {
  const o = st.obligations && isDebt(st, id) ? st.obligations[id] : null;
  if (!o || o.status !== 'defaulted') return `there is no loan ${id} defaulted`;
  if (agentFor(st, o.creditor) !== actor) return 'only the one who acts for the creditor chooses';
  if (!waiting(st, o)) return 'the debt is pressed already';
  const hh = st.households[o.debtor.id];
  if (!hh || hh.dissolved || villageOfHh(st, hh) === null) return 'the household that owes it is gone';
  return null;
}
VB.counter('debtsPressed', 'Debts defaulted pressed by their creditors, a case each (sim/enforcement, VB-315)');
VB.counter(
  'debtsExtended',
  'Debts defaulted extended a year, by their creditors or a hearing (sim/enforcement, VB-315)',
);
VB.counter('debtsForgiven', 'Debts defaulted forgiven by their creditors (sim/enforcement, VB-315)');
VB.counter(
  'debtsWeighed',
  "Loans defaulted weighed at their creditor's holder's planning day (sim/enforcement, VB-315)",
);
// What is left of a debt, in rations of customary worth: a loan of goods (sim/loans) at its good's worth a unit; and in words, in its
// own good (Kim, 14 Dec 2026: a debt of goods stays a debt of goods; no difference between a grain debt and a good debt)
const worthLeft = (o: Obligation) => Obligations.left(o) * (o.each ?? 1);
const debtWords = (...debts: Obligation[]) => {
  const by = new Map<string, number>();
  for (const o of debts) by.set(o.good ?? 'grain', (by.get(o.good ?? 'grain') ?? 0) + Obligations.left(o));
  return [...by].map(([good, n]) => `${Math.round(n)} ${good}`).join(' and ');
};
const worthOf = (debts: Obligation[]) => debts.reduce((n, o) => n + worthLeft(o), 0);
// An event's detail: the debt left, at the debtor's household
const at = (st: State, o: Obligation) => ({
  n: Math.round(Obligations.left(o)),
  ...atHousehold(st, st.households[o.debtor.id]),
});
VB.counter('keepsPressed', 'Keeps pressed by their retired pawn, kept short, a case each (sim/enforcement, VB-1315)');
// A keep pressed: the years running it has been, and its case on the agenda of its village's next meeting
function pressKeep(st: State, c: CommandOf<'press'>, o: KeepObligation) {
  const y = Math.floor(st.t / YEAR);
  Obligations.setKeep(st, o.id, { pressed: o.pressedIn === y - 1 ? o.pressed + 1 : 1, pressedIn: y });
  cases(st).push({ loan: o.id, by: c.actor, since: st.t });
  VB.count.keepsPressed++;
  const hh = st.households[o.debtor.id];
  personEvent(
    st,
    c.actor,
    'keepPressed',
    `Pressed ${hhName(st, hh)} for its keep, kept short, to be heard at the meeting`,
    {
      n: o.short.days,
      other: hh.holder,
      ...atHousehold(st, hh),
    },
  );
}
// press(target: a loan defaulted, or a keep kept short, VB-1315): a case on the agenda of the debtor's village's next meeting
register('press', {
  name: 'Press',
  does: 'Bring a defaulted loan or a keep kept short to the village meeting.',
  check: (st: State, c) => {
    const k = keepOf(st, c.target);
    return k ? keepWhy(st, c.actor, k) : choiceWhy(st, c.actor, c.target);
  },
  run: (st: State, c) => {
    const k = keepOf(st, c.target);
    if (k) return pressKeep(st, c, k);
    const o = oblOf(st, c.target);
    cases(st).push({ loan: o.id, by: c.actor, since: st.t });
    VB.count.debtsPressed++;
    const debt = debtWords(o),
      text = `Pressed ${hhName(st, st.households[o.debtor.id])} for a debt of ${debt}, to be heard at its village's meeting`;
    personEvent(st, c.actor, 'debtPressed', text, at(st, o));
  },
});
// The loan extended a year: due again at the first harvest at least half a year on, defaulted if unpaid there. A meeting that would
// not uphold it (`refused`) counts against it: refused CASE.writeOff times already, it is written off instead (Kim, 13 Dec 2026:
// debtors' meetings no longer keep a debt alive forever; a creditor's own year more does not count): given up as lost, its worth booked
// as goodwill as a debt forgiven. True when written off.
VB.counter(
  'debtsWrittenOff',
  'Debts written off after CASE.writeOff refusals at a hearing (sim/enforcement; Kim, 13 Dec 2026)',
);
function extendLoan(st: State, o: Obligation, refused = false) {
  // a hearing's refusal counts toward the write-off only for a debtor unable to pay, never one that withheld what it could (sim/loans)
  if (refused && !o.withheld) {
    const n = (o.extensions ?? 0) + 1;
    if (n > CASE.writeOff) {
      writeOff(st, o);
      return true;
    }
    o.extensions = n;
  }
  Obligations.extend(st, o.id, harvestAfter(st.t + YEAR / 2));
  VB.count.debtsExtended++;
  return false;
}
function writeOff(st: State, o: Obligation) {
  const by = agentFor(st, o.creditor),
    dh = debtorHolder(st, o),
    left = worthLeft(o),
    hh = st.households[o.debtor.id];
  drop(st, o.id);
  for (const x of levies(st, o)) Obligations.lapse(st, x.id, 'the debt they worked off was written off');
  if (by !== null) Obligations.forgive(st, o.id, by);
  else Obligations.lapse(st, o.id, 'written off, with none to act for its creditor');
  if (by !== null && dh !== null && by !== dh && left > 0) book(st, by, dh, left);
  VB.count.debtsWrittenOff++;
  if (by !== null)
    personEvent(
      st,
      by,
      'debtForgiven',
      `Wrote off a debt of ${Math.round(left)} grain, refused at ${CASE.writeOff} hearings`,
      {
        n: Math.round(left),
        other: dh,
        ...atHousehold(st, hh),
      },
    );
}
// extend(target: a loan defaulted): its creditor's agent gives it a year more
register('extend', {
  name: 'Give more time',
  does: 'A creditor gives a defaulted loan a year more.',
  check: (st: State, c) => choiceWhy(st, c.actor, c.target),
  run: (st: State, c) => {
    const o = oblOf(st, c.target);
    extendLoan(st, o);
    const text = `Gave ${hhName(st, st.households[o.debtor.id])} a year more to repay ${debtWords(o)}`;
    personEvent(st, c.actor, 'debtExtended', text, at(st, o));
  },
});
// forgive(target: a loan defaulted), through sim/levies' verb: its creditor's agent lets the debt go, its worth booked as goodwill to
// its credit with the debtor's holder (The gift)
function forgiveWhy(st: State, c: CommandOf<'forgive'>) {
  const o = oblOf(st, c.target);
  if (o.status !== 'defaulted') return `there is no loan ${o.id} defaulted`;
  return agentFor(st, o.creditor) === c.actor ? null : 'only the one who acts for the creditor forgives';
}
function forgiveDebt(st: State, c: CommandOf<'forgive'>) {
  const o = oblOf(st, c.target),
    n = worthLeft(o),
    dh = debtorHolder(st, o),
    name = hhName(st, st.households[o.debtor.id]);
  drop(st, o.id);
  for (const x of levies(st, o)) Obligations.lapse(st, x.id, 'the debt they worked off was forgiven');
  Obligations.forgive(st, o.id, c.actor);
  if (dh !== null && dh !== c.actor && n > 0) book(st, c.actor, dh, n);
  VB.count.debtsForgiven++;
  personEvent(st, c.actor, 'debtForgiven', `Forgave ${name} a debt of ${Math.round(n)} grain`, {
    n: Math.round(n),
    other: dh,
    ...atHousehold(st, st.households[o.debtor.id]),
  });
}
// The creditor's holder's choice for loan o (design.md, Pressing): the verb it issues
function choose(st: State, by: number, o: Obligation) {
  const dh = debtorHolder(st, o),
    own = holdingOf(st, by),
    need = own ? dailyNeed(st, own) * YEAR_DAYS : 0,
    left = worthLeft(o),
    x =
      CASE.debt * (need > 0 ? left / need : 1) +
      CASE.ambition * (Traits.of(st, by, 'ambition') - 0.5) -
      CASE.opinion * (dh !== null ? opinionOf(st, by, dh) : 0);
  return x > CASE.press ? 'press' : x < CASE.forgive ? 'forgive' : 'extend';
}
// Whether holder `by` has asked debt o's debtor for a field and waits for the answer: the debt is chosen for once it is refused
// (sim/fieldasked)
const fieldAsked = (st: State, by: number, o: Obligation) =>
  o.creditor.type === 'household' &&
  st.offers.some((x) => x.basis === 'fieldForDebt' && x.from === by && x.to === debtorHolder(st, o));
// Whether holder `by` would press debt o at its next planning day, and may, with no ask for a field open for it
const wouldPress = (st: State, by: number, o: Obligation) =>
  !fieldAsked(st, by, o) && choiceWhy(st, by, o.id) === null && choose(st, by, o) === 'press';
// The choice of holder `by` for debt o carried out, where it may choose
function decide(st: State, by: number, o: Obligation) {
  if (choiceWhy(st, by, o.id) === null)
    issue(st, { actor: by, verb: choose(st, by, o), target: o.id, args: {}, source: 'planner' });
}
// At a household's planning day its holder chooses for each loan defaulted it is owed, and, as alderman, for its village store's
VB.reviewStage({
  at: 150,
  owner: 'sim/enforcement',
  on: ['day'],
  note: 'loans defaulted pressed, extended or forgiven',
  run: (st: State, d) => {
    if (d.plan.holder.type !== 'household' || !st.obligationsBy) return;
    const hh = st.households[d.plan.holder.id],
      by = hh.holder;
    if (hh.dissolved || by === null || !st.pawns[by].alive || unplanned(st, by)) return;
    const v = villageOfHh(st, hh),
      owed = [toRef('household', hh.id)];
    if (v !== null && st.villages[v].alderman === by) owed.push(toRef('village', v));
    for (const party of owed)
      for (const kind of DEBTS)
        for (const o of Obligations.due(st, party, 'creditor', kind)) {
          if (o.status !== 'defaulted') continue;
          VB.count.debtsWeighed++;
          if (!fieldAsked(st, by, o)) decide(st, by, o);
        }
  },
});
// ---- the hearing (design.md, Cases at the meeting) ----
VB.counter('casesHeard', "Cases heard at a village's meeting (sim/enforcement, VB-315)");
VB.counter('casesUpheld', "Cases upheld at a village's meeting (sim/enforcement, VB-315)");
VB.counter(
  'caseBallots',
  "Voices weighed on a case at a village's meeting, at most its voices a case (sim/enforcement, VB-315)",
);
// Pawn id's leaning on case q: above 0 it upholds
// (a keep's case, q.keep: by the voice's opinions alone, VB-1315; it owes no debt of the kind, and the debt's remedy is not at stake)
function lean(st: State, id: number, q: Question) {
  const p = st.pawns[id],
    k = OFF[IDX.debtsPaid];
  let x = CASE.base + (q.keep ? 0 : CASE.leaning * (p.att[k + 2] - p.att[k]));
  if (id === q.creditor) x += 1;
  else if (q.creditor !== null) x += opinionOf(st, id, q.creditor);
  if (id === q.debtor) x -= 1;
  else if (q.debtor !== null) x -= opinionOf(st, id, q.debtor);
  if (
    !q.keep &&
    p.household !== null &&
    Obligations.due(st, { type: 'household', id: p.household }, 'debtor').some(
      (o: Obligation) => DEBTS.includes(o.kind) && o.status === 'defaulted',
    )
  )
    x -= CASE.owing;
  return x;
}
defineKind('case', {
  procedure: 'vote',
  procedureOf: (st: State, body: number | null) => (inForce(st, 'judges', body) === 'alderman' ? 'agent' : 'vote'),
  // options: 0 not upheld (extended), 1 upheld; each voice one ballot
  evaluate: (st: State, q) => {
    const S = [0, 0];
    for (const id of q.voices) {
      VB.count.caseBallots++;
      S[lean(st, id, q) > 0 ? 1 : 0]++;
    }
    return { support: S, need: [0, 0] };
  },
  choose: (st: State, q, p) => (lean(st, p, q) > 0 ? 1 : 0),
  fallback: () => 0, // no alderman to break the tie: extended
});
// The days of work a debt of n rations is worth: a day for each OUTER.worth (3) rations, the last part counted whole
const daysFor = (n: number) => Math.ceil(n / OUTER.worth - 1e-9);
VB.counter('debtDaysOwed', 'Days of work owed for debts upheld at a hearing (sim/enforcement, VB-315)');
// Upheld under labour: the debtor household owes days of work to the creditor within a year (an outer levy of source `debt`, asked by
// the creditor's holder by season); also under land and labour then land where no field can be taken (Partial failure). The days laid,
// or false.
function labour(st: State, o: Obligation) {
  const by = agentFor(st, o.creditor),
    days = daysFor(worthLeft(o));
  if (by === null || !(days > 0)) return false;
  for (const x of levies(st, o)) Obligations.lapse(st, x.id, 'laid anew at the hearing');
  const r = issue(st, {
    actor: by,
    verb: 'levy',
    source: 'planner',
    args: { debtor: o.debtor, creditor: o.creditor, source: 'debt', days, due: st.t + YEAR, debt: o.id },
  });
  if (r !== true) return false;
  VB.count.debtDaysOwed += days;
  return days;
}
const partyOf = (ref: PartyRef): Party => {
  if (ref.type !== 'household' && ref.type !== 'village' && ref.type !== 'pawn')
    throw new Error(`partyOf: a ${ref.type} cannot own land`);
  return { type: ref.type, id: ref.id };
};
const sameParty = (p: OwnerRef | null | undefined, ref: PartyRef) => !!p && p.type === ref.type && p.id === ref.id;
// The field debt o may take of its debtor's farm, or null: the fields the debtor owns and works there and not split off (a field
// already let or taken has its own title), the one of least worth (soil, then id); `last` when it is the farm's last, which passes with
// the house and yard (the farm's own title).
function fieldToTake(st: State, o: Obligation) {
  const pool = fieldsOpen(st, o);
  if (!pool.length) return null;
  pool.sort((a, b) => a.nutrients - b.nutrients || a.id - b.id);
  return { f: st.farmsteads[st.households[o.debtor.id].farmstead], fd: pool[0], last: pool.length === 1 };
}
function fieldsOpen(st: State, o: Obligation): Field[] {
  const hh = st.households[o.debtor.id];
  if (!hh || hh.dissolved || hh.farmstead === null || o.creditor.type === 'pawn') return [];
  const f = st.farmsteads[hh.farmstead],
    farm = st.titles && st.titles.get(f.house);
  if (farm && !sameParty(farm.owner, o.debtor)) return [];
  return f.fields.filter(
    (fd: Field) => !(st.titles && st.titles.has(fd.tile)) && sameParty(Own.ownerOf(st, fd.tile), o.debtor),
  );
}
VB.counter(
  'fieldsForeclosed',
  'Fields passed to a creditor by a ruling of land, a field a case (sim/enforcement, VB-316)',
);
VB.counter(
  'farmsForeclosed',
  'Farms passed to a creditor with their last field, the old family their tenant (sim/enforcement, VB-316)',
);
// ---- a debtor's debts to one creditor, judged together (Kim, 22 and 24 Dec 2026) ----
const samePair = (a: Obligation, b: Obligation) =>
  a.debtor.type === b.debtor.type &&
  a.debtor.id === b.debtor.id &&
  a.creditor.type === b.creditor.type &&
  a.creditor.id === b.creditor.id;
VB.counter('debtsJoined', 'Debts of a creditor read for those one debtor owes it with o (sim/enforcement, joined)');
// The defaulted debts between o's debtor and its creditor that land may be taken for: those `sure` says, and those whose year of days
// has run out unworked (their case says so, or their levy ends by tonight). A debt whose days still run is left out: its year is the
// debtor's. The largest first.
function joined(st: State, o: Obligation, sure: (x: Obligation) => boolean) {
  const out: Obligation[] = [],
    tonight = (Math.floor(st.t / DAY) + 1) * DAY;
  for (const kind of DEBTS)
    for (const x of Obligations.due(st, o.creditor, 'creditor', kind)) {
      VB.count.debtsJoined++;
      if (x.status !== 'defaulted' || !samePair(x, o)) continue;
      const c = caseOf(st, x.id);
      if (sure(x) || (c && c.unworked) || levies(st, x).some((l) => l.due <= tonight)) out.push(x);
    }
  return out.sort((a, b) => worthLeft(b) - worthLeft(a) || a.id - b.id);
}
// Of debts (the largest first), those one field meets: the largest, and each other that still fits within the field's worth, so that a
// creditor never gives up more by the debts' being joined than it would by each alone; or null when they are not worth `least`.
function forOneField(debts: Obligation[]) {
  const met: Obligation[] = [];
  for (const o of debts) if (!met.length || worthOf(met) + worthLeft(o) <= SHARES.perField + 1e-9) met.push(o);
  return met.length && worthOf(met) >= TENANCY.least - 1e-9 ? met : null;
}
// What one field asked of a debtor for `debts` (all its own, to one creditor) would meet, before any meeting (sim/fieldasked): {met: the
// debts, worth, words, last: the farm goes with it}, or null when they are too small or it has no field to give
function fieldFor(st: State, debts: Obligation[]) {
  const met = forOneField([...debts].sort((a, b) => worthLeft(b) - worthLeft(a) || a.id - b.id)),
    take = met && fieldToTake(st, met[0]);
  return met && take ? { met, worth: worthOf(met), words: debtWords(...met), last: take.last } : null;
}
// The debts `met` (one debtor's, to one creditor) are met by a field of the debtor's (design.md, Remedies: Land; Land and rights:
// Foreclosure): split off its farm (or, the last, the farm with it), its own passed to the creditor, its use kept by the debtor's
// household at its avrad (sim/soil AVRAD); the field's worth above the debts booked as goodwill to the debtor's holder, their days owed
// lapsed, the debts met. `agreed`: given by the debtor's holder when asked (sim/fieldasked), so nobody remembers it as taken. Returns
// {f, last}, or null.
function foreclose(st: State, met: Obligation[], agreed = false) {
  const o = met[0],
    take = fieldToTake(st, o);
  if (!take) return null;
  const { f, fd, last } = take,
    by = agentFor(st, o.creditor),
    dh = debtorHolder(st, o),
    left = worthOf(met),
    why = `${agreed ? 'given' : 'foreclosed'} for a debt of ${debtWords(...met)}`,
    key = last ? f.house : Own.split(st, f, fd, why);
  Own.transfer(st, key, 'own', partyOf(o.creditor), BASIS, why);
  Own.grant(st, key, 'use', partyOf(o.debtor), avradOf(st, [fd]), why); // its avrad, a fixed rent a year (sim/fields)
  if (st.farmDirty) st.farmDirty.add(f.id);
  for (const m of met)
    for (const x of levies(st, m)) Obligations.lapse(st, x.id, 'the debt they worked off was met by a field');
  if (by !== null && dh !== null && by !== dh && SHARES.perField - left > 1e-9)
    book(st, dh, by, SHARES.perField - left);
  for (const m of met) Obligations.fulfil(st, m.id, Obligations.left(m), agreed ? 'a field given' : 'foreclosed');
  if (agreed) return { f, last };
  VB.count.fieldsForeclosed++;
  if (last) {
    VB.count.farmsForeclosed++;
  }
  if (by !== null && dh !== null && by !== dh) {
    const sp = spouseOf(st, dh);
    for (const id of [dh, sp])
      if (id !== null && id !== undefined && st.pawns[id].alive) remember(st, id, by, 'tookField');
  }
  return { f, last };
}
// Upheld: by the village's practice of "Debts are paid with" (design.md, Remedies), a field when land is taken (under land, or under
// labour then land for days unworked in their year) and the debts left are half a field's worth, and another while the rest are; for
// the debts pressed that no field met, days of work. {fields: [{field: {f, last}, unpaid}], days, by debt, `none`: those for which
// nothing could be laid}.
function remedy(st: State, pressed: Obligation[], land: Obligation[]) {
  const fields: { field: { f: Farmstead; last: boolean }; unpaid: string; worth: number }[] = [];
  for (let left = land, met = forOneField(left); met; met = forOneField(left)) {
    const unpaid = debtWords(...met),
      worth = worthOf(met),
      field = foreclose(st, met);
    if (!field) break;
    fields.push({ field, unpaid, worth });
    left = left.filter((x) => Obligations.isLive(x));
  }
  const laid: Obligation[] = [],
    none: Obligation[] = [];
  let days = 0;
  for (const o of pressed) {
    if (!Obligations.isLive(o)) continue;
    const n = labour(st, o);
    if (n) days += n;
    (n ? laid : none).push(o);
  }
  return { fields, days, laid, none };
}
// The debts land may be taken for at the hearing of the debts pressed (one debtor's, to one creditor), read before their cases drop
function landFor(st: State, pressed: Obligation[]) {
  const o = pressed[0];
  // A village store's debt is paid in days of work only (Kim, 13 Dec 2026): land taken for a debt goes to households, never a village.
  if (o.creditor.type === 'village') return [];
  const how = inForce(st, 'debtsPaid', villageOfHh(st, st.households[o.debtor.id]));
  return how === 'labour' ? [] : joined(st, o, (x) => how === 'land' && pressed.includes(x));
}
// What the debts `pressed` (one debtor's, to one creditor) would win if the next meeting upheld them, as `remedy` would give it, read
// before the hearing: the fields, and the days of work for the debts no field meets
function wouldWin(st: State, pressed: Obligation[]) {
  if (!pressed.length) return { fields: 0, days: 0 };
  const open = fieldsOpen(st, pressed[0]).length,
    met = new Set<Obligation>();
  let left = landFor(st, pressed),
    fields = 0;
  for (let one = forOneField(left); one && fields < open; one = forOneField(left)) {
    for (const o of one) met.add(o);
    left = left.filter((o) => !met.has(o));
    fields++;
  }
  return { fields, days: pressed.reduce((n, o) => n + (met.has(o) ? 0 : daysFor(worthLeft(o))), 0) };
}
// The line for a case upheld by taking a field (remedy's `field`), and the creditor's event of it.
type CaseWords = {
  who: string;
  against: string;
  votes: string;
  unpaid: string;
  creditor: number | null;
  debtor: number | null;
};
function foreclosed(
  st: State,
  s: Village,
  o: Obligation,
  field: { f: Farmstead; last: boolean },
  worth: number,
  w: CaseWords,
) {
  const hh = st.households[o.debtor.id];
  const to = nameOfParty(st, o.creditor),
    what = field.last ? `the farm of ${field.f.name}, with its last field,` : 'a field';
  if (w.creditor !== null)
    personEvent(
      st,
      w.creditor,
      'foreclosed',
      `Took ${field.last ? 'the farm' : 'a field'} of ${hhName(st, hh)} for a debt`,
      {
        other: w.debtor,
        n: Math.round(worth),
        ...atHousehold(st, hh),
      },
    );
  return (
    `At the ${s.name} meeting: ${w.who} case against ${w.against} was upheld${w.votes}; ` +
    `${what} passes to ${to} for the ${w.unpaid} unpaid, and ${hhName(st, hh)} farms it as tenants.`
  );
}
// Village s's cases, at its meeting (sim/meetings, before its alderman's office is settled): the debts pressed whose debtor lives in it,
// a debtor's to one creditor as one case (Kim, 22 and 24 Dec 2026), put to its voices (those of `people` with a voice, the parties'
// households standing aside unless "One's own cause" lets them vote) or to its alderman. The lines for the meeting log.
function hear(st: State, s: Village, people: Pawn[]) {
  if (!st.cases || !st.cases.length) return [];
  const out: string[] = [];
  for (const c of st.cases.slice()) {
    const o = oblOf(st, c.loan);
    if (o.kind === 'keep') {
      const txt = hearKeep(st, s, people, o);
      if (txt) out.push(txt);
      continue;
    }
    if (o.status !== 'defaulted') {
      drop(st, o.id);
      continue;
    }
    if (!caseOf(st, o.id) || villageOfHh(st, st.households[o.debtor.id]) !== s.id) continue; // heard with another of its debtor's
    out.push(...hearDebts(st, s, people, o));
  }
  return out;
}
// The case of debt o and of every other pressed between its debtor and its creditor, one ruling for them all. Its lines.
function hearDebts(st: State, s: Village, people: Pawn[], o: Obligation) {
  const out: string[] = [],
    hh = st.households[o.debtor.id],
    pressed = cases(st)
      .map((c) => oblOf(st, c.loan))
      .filter((x) => x.status === 'defaulted' && DEBTS.includes(x.kind) && samePair(x, o)),
    land = landFor(st, pressed);
  for (const x of pressed) drop(st, x.id);
  const creditor = agentFor(st, o.creditor),
    debtor = debtorHolder(st, o),
    aside = inForce(st, 'ownCause', s.id) === 'aside',
    parties = new Set([o.debtor.id, o.creditor.type === 'household' ? o.creditor.id : -1]),
    voices = people
      .filter((p: Pawn) => voiceOf(st, p, s) > 0 && !(aside && p.household !== null && parties.has(p.household)))
      .map((p: Pawn) => p.id);
  const upheld =
    ask(st, { kind: 'case', body: s.id, current: null, options: 2, loan: o.id, creditor, debtor, voices }) === 1;
  VB.count.casesHeard++;
  if (upheld) {
    VB.count.casesUpheld++;
  }
  const b = st.decisionLog && st.decisionLog[0],
    votes = b && b.kind === 'case' && b.procedure === 'vote' ? `, by ${b.support[1]} to ${b.support[0]}` : '',
    who = creditor !== null ? `${fullName(st.pawns[creditor])}'s` : `${nameOfParty(st, o.creditor)}'s`,
    against = debtor !== null ? fullName(st.pawns[debtor]) : hhName(st, hh),
    head = `At the ${s.name} meeting: ${who} case against ${against} was`;
  const say = (txt: string, days = 0) => {
    log(st, txt, { kind: 'case', pawn: creditor, other: debtor, n: days, ...atHousehold(st, hh) });
    out.push(txt);
  };
  const r = upheld ? remedy(st, pressed, land) : { fields: [], days: 0, laid: [], none: pressed };
  for (const { field, unpaid, worth } of r.fields)
    say(foreclosed(st, s, o, field, worth, { who, against, votes, unpaid, creditor, debtor }));
  if (r.days)
    say(
      `${head} upheld${votes}; ${hhName(st, hh)} owes ${r.days} days of work for the ${debtWords(...r.laid)} unpaid.`,
      r.days,
    );
  if (r.none.length) {
    const gone = r.none.filter((x) => extendLoan(st, x, !upheld)).length,
      kept = r.none.length - gone,
      it = (n: number) => (r.none.length === 1 ? 'the debt is' : n === 1 ? '1 debt is' : `${n} debts are`);
    if (creditor !== null && debtor !== null && creditor !== debtor) remember(st, creditor, debtor, 'debtUnpaid'); // not of itself (VB-2088)
    const then = [gone ? `${it(gone)} written off` : '', kept ? `${it(kept)} extended a year` : ''];
    say(
      `${head} ${upheld ? 'upheld, with none to call the days' : 'not upheld'}${votes}; ${then.filter(Boolean).join(', ')}.`,
    );
  }
  return out;
}
// ---- the keep's case (VB-1315; plan VB-1122, section 3; design.md, The retired: The keep short) ----
VB.counter('keepCasesHeard', "Keeps' cases heard at a village's meeting (sim/enforcement, VB-1315)");
VB.counter('keepCasesUpheld', "Keeps' cases upheld at a village's meeting (sim/enforcement, VB-1315)");
VB.counter(
  'farmsReclaimed',
  'Farms given back to their old holder by a keep upheld after KEEP.reclaim years pressed (sim/enforcement, VB-1315)',
);
// Keep o's case at village s's meeting, as a debt's (the voices, the parties' household standing aside unless "One's own cause" lets
// it vote, or the alderman): upheld, the household is ordered to give the keep (its retired served with the first at a short meal for a
// year, sim/hunger), and, pressed KEEP.reclaim years running, the farm is given back to its old holder (as the provincial laws allowed:
// the plan's close call). Not upheld, nothing follows. The line for the meeting log, or null when the case is not this village's.
function hearKeep(st: State, s: Village, people: Pawn[], o: KeepObligation) {
  const hh = st.households[o.debtor.id];
  if (!Obligations.isLive(o) || !hh || hh.dissolved || !st.pawns[o.creditor.id].alive) {
    drop(st, o.id);
    return null;
  }
  if (villageOfHh(st, hh) !== s.id) return null;
  drop(st, o.id);
  const creditor = o.creditor.id,
    debtor = hh.holder !== null && st.pawns[hh.holder].alive ? hh.holder : null,
    aside = inForce(st, 'ownCause', s.id) === 'aside',
    voices = people
      .filter((p: Pawn) => voiceOf(st, p, s) > 0 && !(aside && p.household === hh.id))
      .map((p: Pawn) => p.id);
  const q = { kind: 'case', body: s.id, current: null, options: 2, loan: o.id, keep: true, creditor, debtor, voices },
    upheld = ask(st, q) === 1;
  VB.count.keepCasesHeard++;
  const b = st.decisionLog && st.decisionLog[0],
    votes = b && b.kind === 'case' && b.procedure === 'vote' ? `, by ${b.support[1]} to ${b.support[0]}` : '',
    who = fullName(st.pawns[creditor]),
    against = debtor !== null ? fullName(st.pawns[debtor]) : hhName(st, hh),
    head = `At the ${s.name} meeting: ${who}'s case for a keep kept short by ${against} was`;
  let txt;
  if (!upheld) txt = `${head} not upheld${votes}.`;
  else {
    VB.count.keepCasesUpheld++;
    const back = o.pressed >= KEEP.reclaim ? reclaimer(st, hh, o) : null;
    if (back !== null) {
      VB.count.farmsReclaimed++;
      txt = `${head} upheld${votes}; pressed ${o.pressed} years running, ${hhName(st, hh)} is given back to ${fullName(st.pawns[back])}.`;
      const sp = spouseOf(st, back);
      for (const k of [...Obligations.due(st, { type: 'household', id: hh.id }, 'debtor', 'keep')])
        if (k.creditor.id === back || k.creditor.id === sp) {
          drop(st, k.id);
          Obligations.lapse(st, k.id, 'the farm was given back to its old holder');
        }
      emit(st, 'farmReclaimed', { household: hh.id, pawn: back }); // sim/heirs gives it back (transfer, 'reclaim')
    } else {
      Obligations.setKeep(st, o.id, { ordered: st.t + YEAR });
      txt = `${head} upheld${votes}; ${hhName(st, hh)} is to give the keep in full.`;
    }
  }
  log(st, txt, { kind: 'case', pawn: creditor, other: debtor, n: o.short.days, ...atHousehold(st, hh) });
  return txt;
}
// Who of keep o's pawn and its spouse held the farm, alive and retired in household hh: the one it goes back to, or null
function reclaimer(st: State, hh: Household, o: KeepObligation) {
  const id = o.held ? o.creditor.id : spouseOf(st, o.creditor.id);
  if (id === null || id === undefined) return null;
  const p = st.pawns[id];
  return p.alive && p.retired && p.household === hh.id ? id : null;
}
// A day short (sim/hunger's walk of members): counted in its year; at KEEP.shortDays the retired remembers it of the holder and, its
// own agent's choice when it is not played, presses the keep
VB.counter(
  'keepShortDays',
  'Days a retired pawn went short while its store held its ration (sim/enforcement, VB-1315)',
);
on('keepShort', 'sim/enforcement', (st: State, d) => {
  const o = Obligations.due(st, { type: 'pawn', id: d.pawn }, 'creditor', 'keep').find(
    (x) => x.debtor.id === d.household,
  );
  if (!o) return;
  VB.count.keepShortDays++;
  const y = Math.floor(st.t / YEAR),
    days = (o.short.year === y ? o.short.days : 0) + 1;
  Obligations.setKeep(st, o.id, { short: { year: y, days } });
  if (days !== KEEP.shortDays) return;
  const holder = st.households[d.household].holder;
  if (holder !== null && holder !== d.pawn && st.pawns[holder].alive) remember(st, d.pawn, holder, 'keptShort');
  if (!unplanned(st, d.pawn)) issue(st, { actor: d.pawn, verb: 'press', target: o.id, args: {}, source: 'planner' });
});
// a retired pawn whose keep a hearing ordered given eats with the first at a short meal (sim/hunger)
M_sim_registry.contribute({
  rule: 'meal.first',
  source: 'sim/enforcement',
  key: 'keep',
  label: 'A keep ordered given',
  tunables: [],
  value: (st: State, p: Pawn) => (Obligations.keepOrdered(st, p.id) ? 1 : 0),
});
// The keep ends at its pawn's death
on('died', 'sim/enforcement', (st: State, d) => {
  if (!st.obligationsBy) return;
  for (const o of [...Obligations.due(st, { type: 'pawn', id: d.pawn }, 'creditor', 'keep')]) {
    drop(st, o.id);
    Obligations.lapse(st, o.id, 'the one kept has died');
  }
});
// ---- the days worked off (design.md, Remedies: each hour is booked against the debt) ----
VB.counter('debtDaysGiven', 'Days of work given against a debt, worked or commuted, in days (sim/enforcement, VB-315)');
Obligations.onPaid('days', 'sim/enforcement', (st: State, x, n: number, why: string) => {
  if (x.debt === undefined) return;
  const o = oblOf(st, x.debt);
  VB.count.debtDaysGiven += n;
  if (!Obligations.isLive(o)) return;
  const r = Math.min((n * OUTER.worth) / (o.each ?? 1), Obligations.left(o)); // a loan of goods: the units the days are worth
  if (r > 0) Obligations.fulfil(st, o.id, r, why === 'days worked' ? 'debt worked' : 'debt commuted');
});
// A loan (or rent) paid in part, by its days or in grain: its days owed at most what is left of it is worth, and none once it is met
const paidDown = (st: State, o: Obligation) => {
  for (const x of levies(st, o)) {
    if (!Obligations.isLive(x)) continue;
    const over = Obligations.left(x) - (Obligations.isLive(o) ? daysFor(worthLeft(o)) : 0);
    if (over > 1e-9)
      Obligations.lapse(st, x.id, 'the debt they worked off is paid', Obligations.isLive(o) ? over : null);
  }
  if (!Obligations.isLive(o)) drop(st, o.id);
};
// A loan (or rent) lapsed (its household dissolved with none to take it on): its case is dropped and its days owed lapse with it
const lapsed = (st: State, o: Obligation) => {
  drop(st, o.id);
  for (const x of levies(st, o)) Obligations.lapse(st, x.id, 'the debt they worked off lapsed');
};
for (const kind of DEBTS) {
  Obligations.onPaid(kind, 'sim/enforcement', paidDown);
  Obligations.onLapsed(kind, 'sim/enforcement', lapsed);
}
// ---- labour, then land: a debt's days unworked in their year (design.md, Remedies; Outer levies, A debt's days unworked) ----
// sim/levies, at a debt levy's last day with days left: under "labour, then land", a debt left that is half a field's worth, together
// with the debtor's others to that creditor whose year of days is out too (joined), and can take a
// field goes to the debtor's village's next meeting as a case (`unworked`: land is taken there); d.heard says so, and the levy is not
// laid again.
on('debtUnworked', 'sim/enforcement', (st: State, d) => {
  const o = d.levy.debt !== undefined ? oblOf(st, d.levy.debt) : null;
  if (!o || !Obligations.isLive(o)) return;
  const hh = st.households[o.debtor.id];
  if (!hh || hh.dissolved || villageOfHh(st, hh) === null) return;
  if (inForce(st, 'debtsPaid', villageOfHh(st, hh)) !== 'labourLand') return;
  if (o.creditor.type === 'village') return; // a village store's debt takes no land (Kim, 13 Dec 2026)
  if (!forOneField(joined(st, o, (x) => x === o)) || !fieldToTake(st, o)) return;
  const by = agentFor(st, o.creditor);
  if (by === null) return;
  const c = caseOf(st, o.id); // pressed already, between its due and the next morning: heard as days unworked
  if (c) c.unworked = true;
  else cases(st).push({ loan: o.id, by, since: st.t, unworked: true });
  d.heard = true;
});
// ---- forgiving the rent (Kim, 7 Dec 2026: the tenant carries the bad year unless the owner forgives the rent, as a Decision) ----
// @tunable FORGIVE_RENT: a head not played weighs forgiving a rent its household is owed and its tenant could not pay at the round at
// base + opinion x its opinion of the tenant's holder (-1 to 1) + generosity x its generosity (0 to 1) + short, where the tenant holds
// less grain than its floor (sim/hunger floorOf); sim/decisions takes it from DECIDE.take (0.5). Starting values.
const FORGIVE_RENT = { base: 0.1, opinion: 0.4, generosity: 0.2, short: 0.3 };
// The rents household hh is owed that are still unpaid after a rent day and not on a meeting's agenda
const rentsUnpaid = (st: State, hh: Household) =>
  Obligations.due(st, { type: 'household', id: hh.id }, 'creditor', 'rent').filter(
    (o: Obligation) =>
      Obligations.isLive(o) && Obligations.left(o) > 0 && !caseOf(st, o.id) && !!st.households[o.debtor.id],
  );
VB.counter('rentsForgiven', "Rents forgiven by the owner's Decision (sim/enforcement; Kim, 7 Dec 2026)");
declareDecision('forgiveRent', {
  label: 'Forgive the rent',
  icon: 'grain',
  title: (st, id, a: any) => {
    const o = oblOf(st, a.rent);
    return `Forgive ${hhName(st, st.households[o.debtor.id])} ${Math.round(Obligations.left(o))} grain of rent`;
  },
  who: (st, id) => {
    const hh = headedBy(st, id);
    return !!hh && rentsUnpaid(st, hh).length > 0;
  },
  options: (st, id) => rentsUnpaid(st, headedBy(st, id)!).map((o: Obligation) => ({ rent: o.id })),
  prereqs: (st, id, a: any) => {
    const o = st.obligations && st.obligations[a.rent],
      hh = headedBy(st, id),
      owed =
        !!o &&
        !!hh &&
        o.kind === 'rent' &&
        Obligations.isLive(o) &&
        o.creditor.id === hh.id &&
        o.creditor.type === 'household';
    return [{ k: 'rent unpaid', sort: 'position', have: owed ? 1 : 0, need: 1, unit: '', met: owed }];
  },
  weigh: (st, id, a: any) => {
    const o = oblOf(st, a.rent),
      th = st.households[o.debtor.id],
      dh = debtorHolder(st, o);
    return (
      FORGIVE_RENT.base +
      FORGIVE_RENT.opinion * (dh !== null ? opinionOf(st, id, dh) : 0) +
      FORGIVE_RENT.generosity * Traits.of(st, id, 'generosity') +
      (M_sim_stores.grainOf(th) < floorOf(st, th) ? FORGIVE_RENT.short : 0)
    );
  },
  take: (st, id, a: any) => {
    const o = oblOf(st, a.rent),
      n = Obligations.left(o),
      dh = debtorHolder(st, o),
      name = hhName(st, st.households[o.debtor.id]);
    drop(st, o.id);
    for (const x of levies(st, o)) Obligations.lapse(st, x.id, 'the rent they worked off was forgiven');
    Obligations.forgive(st, o.id, id);
    if (dh !== null && dh !== id && n > 0) book(st, id, dh, n);
    VB.count.rentsForgiven++;
    return `Forgave ${name} a rent of ${Math.round(n)} grain`;
  },
});
export {
  CASE,
  FORGIVE_RENT,
  TENANCY,
  BASIS,
  hear,
  isDebt,
  pressed,
  choiceWhy,
  worthLeft,
  wouldWin,
  wouldPress,
  decide,
  fieldFor,
  DEBTS,
  forgiveWhy,
  forgiveDebt,
  daysFor,
  fieldToTake,
  foreclose,
  extendLoan,
};

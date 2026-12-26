// @sys sim/fieldasked [agency]: a field asked of a debtor for its debts (Kim, 24 Dec 2026: "Ask the debtor for a field"), which it may refuse
import type { Household, Obligation, Offer, State } from '../types.ts';
import * as VB from '../vb.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import * as Offers from './offers.ts';
import * as Obligations from './obligations.ts';
import * as Enforcement from './enforcement.ts';
import { SHARES } from './rules.ts';
import { issue } from './commands.ts';
import { aboveFloor } from './hunger.ts';
import { opinionOf } from './relations.ts';
import { holdingOf, log, atHousehold, unplanned } from './records.ts';
import { toRef } from './party.ts';
// A creditor's holder may ask for a field of its debtor's farm against the debts unpaid after two harvests, whether or not their days are
// being worked off: as many debts as one field meets, worth half a field at least, as at a hearing (sim/enforcement forOneField). The
// debtor's holder answers. A yes is what a ruling of land would give, by agreement: the debts met, the field the creditor's, the debtor's
// household its tenant at its avrad (sim/enforcement foreclose), and no grudge. A no leaves the debts as they were: they can be pressed.
// While an answer is open the creditor's holder, not played, waits with its choice, and makes it at the no.
// Design: design.md, Exchange, Loans, obligations and cases (Asking for a field; the numbers Proposed).

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/fieldasked', {
  fieldGiven: { group: 'land' }, // a field given to a creditor for the debts it met, its old household its tenant
});
// @tunable FIELDASK (Proposed): an unplayed debtor's holder gives the field when debt x the fields' worth of debt it cannot pay from its
//   grain above its floor (at most `most`) + its opinion of the asker (-1 to 1) is above `keep`, or above `home` for its last field, which
//   takes the house with it. Starting values: neutral, it gives a field for some 0.8 of a field's worth it cannot pay, and its farm for
//   two fields' worth.
const FIELDASK = { debt: 0.5, most: 3, keep: 0.4, home: 1 };
VB.counter('fieldsAsked', 'Fields asked of a debtor for its debts, by heads not played (sim/fieldasked)');
VB.counter('fieldsGiven', 'Fields given to a creditor by the debtor asked (sim/fieldasked)');
// The defaulted debts of household D to household C
const defaulted = (st: State, C: Household, D: Household): Obligation[] =>
  Enforcement.DEBTS.flatMap((kind) => Obligations.due(st, toRef('household', C.id), 'creditor', kind)).filter(
    (o) => o.status === 'defaulted' && o.debtor.type === 'household' && o.debtor.id === D.id,
  );
// The field C can ask of D for them (sim/enforcement fieldFor), or null
const askOf = (st: State, C: Household, D: Household) =>
  D.holder === null ? null : Enforcement.fieldFor(st, defaulted(st, C, D));
const parties = (st: State, o: Offer) => ({
  C: typeof o.from === 'number' ? holdingOf(st, o.from) : null,
  D: typeof o.to === 'number' ? holdingOf(st, o.to) : null,
});
// the basis `fieldForDebt` (offer(target: the debtor household's holder, {basis: 'fieldForDebt'}))
Offers.basis('fieldForDebt', {
  books: 'nothing',
  memory: false,
  proposal: true,
  wait: () => Offers.PROPOSAL.days,
  check: (st: State, o: Offer) => {
    const { C, D } = parties(st, o);
    if (!C || C.holder !== o.from) return 'a field is asked by the holder of a household';
    if (!D || D.holder !== o.to || C.id === D.id) return 'a field is asked of the holder of a household that owes';
    if (!askOf(st, C, D))
      return 'no field can be asked: its debts unpaid after two harvests are too small, or it has none to give';
    return { parties: { from: toRef('household', C.id), to: toRef('household', D.id) } };
  },
  answers: (st: State, o) => [{ key: 'to', by: o.to as number, yes: null }],
  weigh: (st: State, o: Offer) => {
    const { C, D } = parties(st, o),
      ask = C && D && askOf(st, C, D);
    if (!ask || !C || !D || C.holder === null || D.holder === null) return false;
    const owed = defaulted(st, C, D).reduce((n, x) => n + Enforcement.worthLeft(x), 0),
      short = Math.max(0, owed - Math.max(0, aboveFloor(st, D))) / SHARES.perField;
    return (
      FIELDASK.debt * Math.min(FIELDASK.most, short) + opinionOf(st, D.holder, C.holder) >
      (ask.last ? FIELDASK.home : FIELDASK.keep)
    );
  },
  what: (st: State, o: Offer) => {
    const { C, D } = parties(st, o),
      ask = C && D && askOf(st, C, D);
    if (!ask || !D) return 'a field for a debt';
    const farm = st.farmsteads[D.farmstead].name;
    return `${ask.last ? `the farm of ${farm}, with its last field,` : `a field of ${farm}`} for its debt of ${ask.words}`;
  },
  settle: (st: State, o: Offer) => {
    const { C, D } = parties(st, o),
      ask = C && D && askOf(st, C, D);
    if (!ask || !C || !D) return 'the debts no longer reach a field';
    const took = Enforcement.foreclose(st, ask.met, true);
    if (!took) return 'it has no field to give';
    VB.count.fieldsGiven++;
    const to = st.farmsteads[C.farmstead].name;
    log(
      st,
      `${took.f.name} gives ${took.last ? 'its farm, with the last field,' : 'a field'} to ${to} for ${ask.words} unpaid, and farms it as tenants.`,
      { kind: 'fieldGiven', pawn: C.holder, other: D.holder, n: Math.round(ask.worth), ...atHousehold(st, D) },
    );
    return true;
  },
  // left unanswered it lapses, and the creditor decides on the debts as after a no
  lapsed: (st: State, o: Offer, why) => {
    Offers.lapsed(st, o, why);
    toldNo(st, o);
  },
  refused: (st: State, o: Offer, no) => {
    Offers.refused(st, o, no);
    toldNo(st, o);
  },
});
// The debts stay unpaid after a field asked for them was not given: their creditor, not played, decides on each now
function toldNo(st: State, o: Offer) {
  if (o.id === undefined || typeof o.from !== 'number' || unplanned(st, o.from)) return; // answered at once: chosen for the same day
  const { C, D } = parties(st, o);
  if (C && D && C.holder === o.from) for (const x of defaulted(st, C, D)) Enforcement.decide(st, o.from, x);
}
// At a household's planning day its holder, not played, asks each debtor whose debts it is about to press for a field first
// (sim/enforcement, at 150): a yes settles them, a no leaves them to be pressed.
VB.reviewStage({
  at: 149,
  owner: 'sim/fieldasked',
  on: ['day'],
  note: 'a field asked of a debtor for its debts',
  run: (st: State, d) => {
    if (d.plan.holder.type !== 'household') return;
    const C = st.households[d.plan.holder.id],
      by = C.holder;
    if (C.dissolved || by === null || !st.pawns[by].alive || unplanned(st, by)) return;
    const asked = new Set<number>();
    for (const kind of Enforcement.DEBTS)
      for (const o of [...Obligations.due(st, toRef('household', C.id), 'creditor', kind)]) {
        if (o.status !== 'defaulted' || o.debtor.type !== 'household' || asked.has(o.debtor.id)) continue;
        if (!Enforcement.wouldPress(st, by, o)) continue;
        asked.add(o.debtor.id);
        const D = st.households[o.debtor.id];
        if (D.holder === null || !askOf(st, C, D)) continue;
        VB.count.fieldsAsked++;
        issue(st, { actor: by, verb: 'offer', target: D.holder, args: { basis: 'fieldForDebt' }, source: 'planner' });
      }
  },
});
export { FIELDASK, askOf };

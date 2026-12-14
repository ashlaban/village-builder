// @sys sim/obligations [social]: every explicit claim of one party on another (VB-310; target-v2, 4.4): what is owed, by whom, to whom and by when,
import type {
  Household,
  Holder,
  State,
  Obligation,
  ObligationSide,
  DaysObligation,
  KeepObligation,
  LoanObligation,
  PartyRef,
} from '../types.ts';
import * as VB from '../vb.ts';
import { DAY, YEAR, YEAR_DAYS, SEASON_DAYS, ASK } from './rules.ts';
import { emit } from './events.ts';
import * as Due from './due.ts';
import { personEvent, log, fullName, atHousehold } from './records.ts';
import * as Stores from './stores.ts';
import { afterLoad, byName } from './registry.ts';
import { key as keyOf, toRef } from './party.ts';
// The data of the events this module emits (sim/events), declared beside their emits (a field's type is the subscribers' contract).
declare module './events.ts' {
  interface EventData {
    paid: { o: Obligation; part: number };
  }
}
// with a due-queue; a kind (KINDS) says when its term ends. The first kind is the heirs' share still owed (design.md, Handover and shares)

/** An obligation's common fields (sim/obligations, @state st.obligations); each kind adds its own below. */
export interface ObligationBase {
  id: number;
  kind: string;
  debtor: PartyRef;
  creditor: PartyRef;
  owes: { rations?: number; hours?: number; days?: number; wood?: number; milk?: number; goods?: number };
  /** what a loan of goods is counted in (owes.goods): the good, its units (sim/loans; absent on a loan of grain) */
  good?: string;
  /** a loan of goods: the rations of customary worth of a unit of its good (sim/norms), as it was lent */
  each?: number;
  due: number;
  every: number | null;
  enforcer: PartyRef | null;
  status: string;
  delivered: number;
  since: number;
  /** an outer levy's ('debt', 'keep', 'patron', 'torp', 'routine', 'due'); none on the other kinds */
  source?: string;
  /** dues missed, on a kind with dues (a loan, a rent: sim/obligations kind) */
  missed?: number;
  /** an outer levy's days named and breaches (DaysObligation), emptied as any obligation closes (sim/obligations close) */
  named?: { day: number; pawn: number | null }[];
  breaches?: { day: number; K: number; by: number }[];
  /** the hour it closed (met, forgiven or lapsed); absent while it lives */
  ended?: number;
}
/** The parties' live obligations (sim/obligations, @state st.obligationsBy): a party's key ('household:3') to its sorted ids. */
export interface ObligationsBy {
  debtor: Record<string, number[]>;
  creditor: Record<string, number[]>;
}
/** What an obligation is made from (sim/obligations create): the common fields, and those of its kind. */
export interface ObligationDraft {
  kind: string;
  debtor: PartyRef;
  creditor: PartyRef;
  owes: ObligationBase['owes'];
  due?: number;
  every?: number | null;
  enforcer?: PartyRef | null;
  source?: string;
  lent?: number;
  good?: string;
  each?: number;
  held?: boolean;
  terms?: DaysObligation['terms'];
  window?: [number, number] | null;
  why?: { step: any; of: any } | null;
  debt?: number;
}

// @state st.obligations: the obligations by id ({id: record}, an id never reused: st.obligationSeq is the next), each kept while it
//   lives and for CLOSED_KEPT after it closes, then dropped at a year's turn (prune), unless a live debt's days still name it:
//   {id, kind (a key of KINDS), debtor, creditor (party refs:
//   {type: 'household' | 'village' | 'pawn', id}), owes ({rations: n} or {hours: n}), due (the hour its term ends), every (hours from one
//   term to the next, or null: a single term), enforcer (a party ref, or null: social only), status ('open', 'part', 'overdue' while it
//   lives; a loan defaulted ('defaulted', VB-315) lives too, out of the due-queue, until its creditor presses, extends or forgives it
//   (sim/enforcement); 'met', 'forgiven', 'lapsed' once closed), delivered (of what it owes), since (the hour it was made), ended (the
//   hour it closed; absent while it lives)}; written
//   only here; absent until the first. A `days` one, an outer levy (VB-462, VB-1767; design.md, Outer levies), also has source ('debt',
//   'keep', 'patron', 'torp', 'routine', 'due'), terms ({names: 'levied' | 'levier' | 'together', notice (days), substitute, commute (rations a
//   day, or null), carry, onBreach}: the draft's, sim/days TERMS by source), window ([first, last] game day the days asked may
//   be named in, or null until its levier asks), asked (the days asked in the window, less the hours worked of them over OUTER.hours),
//   named ([{day, pawn (an id, or null: picked on the day)}], by day: the days named and not yet come), worked (the days worked) and
//   breaches ([{day, K (what the levied head reckoned keeping it would cost, rations), by (that head's id)}]: the breaches its levier's
//   agent has still to let stand or forgive at its next planning day, VB-1769; emptied as it closes); a debt's (VB-315) may have debt
//   (the id of the loan its days work off, sim/enforcement: each day worked or commuted is booked against it).
//   A `loan` one (VB-312, sim/loans) also has lent (the grain lent, before what custom adds) and
//   missed (its dues passed unpaid: overdue at the first, defaulted at the second).
//   A `keep` one (VB-1315, the retired's keep: debtor the new holder's household, creditor the retired pawn) owes {rations (one adult's
//   a year), wood (KEEP.wood loads a winter), milk (1: one cow's milk, or 0 where the farm had no cow)}, met at the table and never
//   delivered; it also has short ({year, days}: the days short in that game year, sim/hunger), pressed (the years running it was
//   pressed), pressedIn (the year it last was, or null), ordered (the hour until which a hearing's order to give it holds, or null)
//   and held (true: the keep of the old holder itself, to whom a hearing may give the farm back; false: its spouse's); saved (grain: the
//   retired's own in its household's store, KEEP.spare of its ration a day set aside, at most a year's keep and what the store holds,
//   held back from the household's other spending as a reservation, VB-2097) and giftIn (the game season it last gave from it, or null).
// @state st.obligationSeq: the id the next obligation made takes (create); absent until the first. Written only here.
// @state st.obligationsDue @cache: the ids of the obligations whose term runs (status open or part), sorted by due, then id: the due-queue
//   (Rules for cost, 4). A cache owned here.
// @state st.obligationsBy @cache: {debtor, creditor}, each a party's key ('household:3') to the sorted ids of its live obligations (open,
//   part or overdue); a party with none has no key (Rules for cost, 1). A cache owned here, read through `due`.
// What sim/stores moves when a part is delivered in goods (fulfil): from whom, to whom, which good.
type Goods = { from: Holder; to: Holder; good: string };
type Why = Parameters<typeof Stores.move>[5];
// One more due missed (a kind with dues: a loan, a rent); how many now.
const missedOnce = (o: Obligation) => (o.missed = (o.missed ?? 0) + 1);
const AUTUMN = 2; // the season of the moving round (sim/clock)
// A kind: every (its terms' length, null for one term), term(t) (the hour the term running at t ends).
export type ObligationKind = {
  every: number | null;
  term: (t: number) => number;
  dues?: number;
  ended?(st: State, o: Obligation): string;
  defaulted?(st: State, o: Obligation): void;
  lapsed?(st: State, o: Obligation): void;
};
const KINDS: Record<string, ObligationKind> = {
  // a sibling's share still owed is paid at each moving round (sim/cottage payOwed): its term ends with the round's first day
  share: {
    every: YEAR,
    term: (t) => {
      const end = (Math.floor(t / YEAR) * YEAR_DAYS + AUTUMN * SEASON_DAYS + ASK.day + 1) * DAY;
      return end > t ? end : end + YEAR;
    },
  },
  // a servant's wage for a year served (VB-637, sim/service): owed at the moving round that ends the year and paid there, as a share
  // is; what is not paid stays owed to the next round
  wage: {
    every: YEAR,
    term: (t) => {
      const end = (Math.floor(t / YEAR) * YEAR_DAYS + AUTUMN * SEASON_DAYS + ASK.day + 1) * DAY;
      return end > t ? end : end + YEAR;
    },
  },
  // the share of a harvest owed the owner of land its user works (VB-034, sim/heirland: half of an heir's fields' until its house
  // stands; a tenancy's quarter, VB-316): owed as the sheaves come in, paid at the moving round from the grain above the user's
  // reserve, as a share is; unpaid at the round's end it is overdue, and at the next defaulted, pressed as a loan is (sim/enforcement)
  rent: {
    every: null,
    dues: 2,
    term: (t) => {
      const end = (Math.floor(t / YEAR) * YEAR_DAYS + AUTUMN * SEASON_DAYS + ASK.day + 1) * DAY;
      return end > t ? end : end + YEAR;
    },
  },
  // an outer levy (VB-462, VB-1767; sim/levies): owes {days}, a source of TERMS; it runs to its due (the year's end unless laid with
  // one). A debt's days then stand (overdue: VB-315 says what follows), and so do those whose terms carry; the rest lapse, told once.
  days: {
    every: null,
    term: (t) => (Math.floor(t / YEAR) + 1) * YEAR,
    // a day of a debt lent to another household (sim/levies transfer: terms.lent) is not a debt to it, and lapses unworked
    ended: (st: State, o: DaysObligation) =>
      (o.source === 'debt' && !o.terms.lent) || o.terms.carry ? 'overdue' : 'lapsed',
  },
  // the retired's keep (VB-1315; sim/heirs transfer books it, sim/enforcement presses it): met at the table, its term a year, rolled on
  // at each year's end; ended at the retired pawn's death
  keep: {
    every: YEAR,
    term: (t) => (Math.floor(t / YEAR) + 1) * YEAR,
  },
};
afterLoad('sim/obligations', 0, () => byName(KINDS)); // in the order of the names, never the load order (VB-2123)
// A kind contributed by the module whose rules carry it out (a loan: sim/loans, VB-312), before the first seed. Its row may also have
// ended ((st, o) => what it becomes at its due, 'overdue' or 'lapsed', unless its kind's verbs meet it there), dues (how many times a
// single-term obligation falls due: one still unpaid at a due before the last is overdue and due again at its next term, `missed`
// counting them; at the last it is defaulted) and defaulted ((st, o): told as it is), and lapsed ((st, o): what follows its lapse).
// kind(name) alone reads its row, or null.
function kind(name: string, row?: ObligationKind) {
  if (row === undefined) return KINDS[name] || null;
  if (KINDS[name]) throw new Error(`obligation kind ${name} is declared twice`);
  KINDS[name] = row;
}
const LIVE = ['open', 'part', 'overdue', 'defaulted'];
const isLive = (o: Obligation) => LIVE.includes(o.status);
// In the due-queue: a term running, or overdue with a due still to come (missed under its kind's dues)
const running = (o: Obligation) =>
  o.status === 'open' ||
  o.status === 'part' ||
  (o.status === 'overdue' && o.missed !== undefined && o.missed < (KINDS[o.kind].dues || 0));
// What an obligation owes is counted in: rations, days, units of a good (a loan of goods: o.good) or hours.
const measureOf = (o: Obligation) =>
  o.owes.rations !== undefined
    ? 'rations'
    : o.owes.days !== undefined
      ? 'days'
      : o.owes.goods !== undefined
        ? 'goods'
        : 'hours';
const amount = (o: Obligation) => o.owes[measureOf(o)] ?? 0;
const left = (o: Obligation) => amount(o) - o.delivered;
const NONE: never[] = [];
type Side = ObligationSide;
const SIDES: Side[] = ['debtor', 'creditor'];
// The records, the due-queue and the parties' lists, made with the first obligation (create): read where one is known to exist.
function made(st: State) {
  const all = st.obligations,
    queue = st.obligationsDue,
    by = st.obligationsBy;
  if (!all || !queue || !by) throw new Error('no obligation has been made yet');
  return { all, queue, by };
}
const at = (st: State, id: number) => made(st).all[id];
// ---- the caches: the due-queue and the parties' live obligations ----
// st.obligationsDue's order (sim/due): by the obligation's due, then its id.
const dueOf = (id: number, st: State) => at(st, id).due,
  idOf = (id: number) => id;
function enqueue(st: State, o: Obligation) {
  Due.insert(made(st).queue, o.id, o.due, o.id, dueOf, idOf, st);
}
function dequeue(st: State, o: Obligation) {
  const queue = made(st).queue,
    i = queue.indexOf(o.id);
  if (i >= 0) queue.splice(i, 1);
}
function index(st: State, as: Side, party: PartyRef, id: number) {
  const by = made(st).by[as],
    k = keyOf(party),
    ids = by[k] || (by[k] = []);
  let at = ids.length;
  while (at > 0 && ids[at - 1] > id) at--;
  ids.splice(at, 0, id);
}
function unindex(st: State, as: Side, party: PartyRef, id: number) {
  const by = made(st).by[as],
    k = keyOf(party),
    ids = by[k];
  if (!ids) return;
  const at = ids.indexOf(id);
  if (at >= 0) ids.splice(at, 1);
  if (!ids.length) delete by[k];
}
// The caches as the records make them: {due, by}, to be compared with st.obligationsDue and st.obligationsBy (tests, the invariants).
function rebuilt(st: State) {
  const all = st.obligations ? Object.values(st.obligations) : NONE,
    by: ObligationsBy = { debtor: {}, creditor: {} };
  const due = all
    .filter(running)
    .sort((x, y) => x.due - y.due || x.id - y.id)
    .map((o) => o.id);
  for (const o of all) {
    if (!isLive(o)) continue;
    for (const as of SIDES) (by[as][keyOf(o[as])] || (by[as][keyOf(o[as])] = [])).push(o.id);
  }
  return { due, by };
}
// A closed obligation leaves the queue and both parties' lists; its record stays.
function close(st: State, o: Obligation, status: string) {
  o.status = status;
  o.ended = st.t;
  if (o.kind === 'days') {
    o.named = []; // its days named are over with it (Rules for cost, 9)
    o.breaches = [];
  }
  dequeue(st, o);
  unindex(st, 'debtor', o.debtor, o.id);
  unindex(st, 'creditor', o.creditor, o.id);
}
// Told once in the record, at the pawn who is a party to it (the creditor first), at the household that is.
function tell(st: State, o: Obligation, text: string) {
  const pawn = o.creditor.type === 'pawn' ? o.creditor.id : o.debtor.type === 'pawn' ? o.debtor.id : null,
    body = [o.debtor, o.creditor].find((x) => x.type === 'household'),
    place = body ? atHousehold(st, st.households[body.id]) : {};
  if (pawn !== null) personEvent(st, pawn, o.kind, text, { n: 0, ...place });
  else log(st, `${text}.`, { kind: o.kind, pawn: null, ...place });
}
const unit = (o: Obligation) =>
  o.owes.rations !== undefined
    ? 'rations'
    : o.owes.days !== undefined
      ? 'days of work'
      : o.owes.goods !== undefined
        ? (o.good ?? 'goods')
        : 'hours of work';
// ---- the operations ----
// An obligation of its kind: a keep's, a levy's and a loan's own fields after the common ones, the others as they are.
function ofKind(st: State, base: ObligationBase, draft: ObligationDraft): Obligation {
  const kind = draft.kind;
  if (kind === 'keep')
    return {
      ...base,
      kind,
      short: { year: Math.floor(st.t / YEAR), days: 0 },
      pressed: 0,
      pressedIn: null,
      ordered: null,
      held: !!draft.held,
      saved: 0,
      giftIn: null,
    };
  if (kind === 'days') return levyOf(base, draft);
  if (kind === 'loan') {
    if (base.missed === undefined || draft.lent === undefined)
      throw new Error('a loan is made with its dues and what is lent');
    return { ...base, kind, missed: base.missed, lent: draft.lent };
  }
  if (kind === 'share' || kind === 'wage' || kind === 'rent' || kind === 'order') return { ...base, kind };
  throw new Error(`obligation kind ${kind} has no record`);
}
// An outer levy's terms, window and days named (sim/levies), the step it serves and the loan its days work off.
function levyOf(base: ObligationBase, draft: ObligationDraft): DaysObligation {
  const days = base.owes.days;
  if (base.source === undefined || days === undefined)
    throw new Error('an outer levy is made with its source and days');
  const window: [number, number] | null = draft.window ? [draft.window[0], draft.window[1]] : null;
  return {
    ...base,
    kind: 'days',
    source: base.source,
    owes: { ...base.owes, days },
    terms: { ...draft.terms },
    window,
    asked: window ? days : 0,
    named: [],
    worked: 0,
    breaches: [],
    ...(draft.why ? { why: { step: draft.why.step, of: draft.why.of } } : {}), // the step it serves (a routine's, VB-1768)
    ...(draft.debt !== undefined ? { debt: draft.debt } : {}), // the loan its days work off (VB-315, sim/enforcement)
  };
}
// A new obligation of draft {kind, debtor, creditor, owes, due?, every?, enforcer?}: its term is its kind's unless the draft names one.
// Returns its id.
function create(st: State, draft: ObligationDraft) {
  const K = KINDS[draft.kind];
  if (!K) throw new Error(`no obligation kind ${draft.kind}`);
  if (!st.obligations) {
    st.obligations = {};
    st.obligationSeq = 0;
    st.obligationsDue = [];
    st.obligationsBy = { debtor: {}, creditor: {} };
  }
  const base: ObligationBase = {
    id: st.obligationSeq ?? 0,
    kind: draft.kind,
    debtor: { type: draft.debtor.type, id: draft.debtor.id },
    creditor: { type: draft.creditor.type, id: draft.creditor.id },
    owes: { ...draft.owes },
    due: draft.due !== undefined ? draft.due : K.term(st.t),
    every: draft.every !== undefined ? draft.every : K.every,
    enforcer: draft.enforcer ? { type: draft.enforcer.type, id: draft.enforcer.id } : null,
    status: 'open',
    delivered: 0,
    since: st.t,
    ...(draft.source ? { source: draft.source } : {}),
    ...(K.dues ? { missed: 0 } : {}), // dues missed (a loan, VB-312)
    ...(draft.lent !== undefined ? { lent: draft.lent } : {}), // a loan's grain lent, before what custom adds (VB-312)
    ...(draft.good !== undefined ? { good: draft.good, each: draft.each ?? 1 } : {}), // a loan of goods (sim/loans)
  };
  const o = ofKind(st, base, draft);
  st.obligations[o.id] = o;
  st.obligationSeq = o.id + 1;
  enqueue(st, o);
  index(st, 'debtor', o.debtor, o.id);
  index(st, 'creditor', o.creditor, o.id);
  return o.id;
}
// The live obligations party has as `as` ('creditor': what it is owed; 'debtor': what it owes), of one kind when given, oldest first.
function due(st: State, party: PartyRef, as: Side, kind: 'days'): DaysObligation[];
function due(st: State, party: PartyRef, as: Side, kind: 'keep'): KeepObligation[];
function due(st: State, party: PartyRef, as?: Side, kind?: string | null): Obligation[];
function due(st: State, party: PartyRef, as: Side = 'creditor', kind: string | null = null): Obligation[] {
  const ids = st.obligationsBy ? st.obligationsBy[as][keyOf(party)] : null;
  if (!ids) return NONE;
  const out = ids.map((id: number) => at(st, id));
  return kind === null ? out : out.filter((o: Obligation) => o.kind === kind);
}
// What is left to deliver of the live obligations party has as `as`, of one kind when given.
const owed = (st: State, party: PartyRef, as: Side = 'creditor', kind: string | null = null) =>
  due(st, party, as, kind).reduce((s: number, o: Obligation) => s + left(o), 0);
// n of what is owed is delivered against obligation id, or against several of one debtor and creditor (ids, the oldest first): part or
// whole. `goods` ({from, to, good}): the n are moved by sim/stores, in one movement, for the reason `why`; without it they came another
// way (animals led, hours worked) and are only booked. A levy's days count as worked only for the reason 'days worked' (a day
// commuted is paid, not worked: VB-1769). One met leaves the caches: the caller tells the payment, which knows its words.
// Returns null, or why not.
function fulfil(st: State, id: number | number[], n: number, why: Why, goods: Goods | null = null) {
  const list = (Array.isArray(id) ? id : [id]).map((k) => at(st, k));
  if (!list.every((o) => o && isLive(o))) return 'the obligation is closed';
  if (!(n > 0) || n > list.reduce((s, o) => s + left(o), 0) + 1e-9) return 'more than is owed';
  if (goods) Stores.move(st, goods.from, goods.to, goods.good, n, why);
  for (const o of list) {
    const part = Math.min(n, left(o));
    if (!(part > 0)) continue;
    n -= part;
    o.delivered += part;
    emit(st, 'paid', { o, part }); // sim/class reads the rents, interest and wages (VB-318)
    if (o.kind === 'days') {
      if (why === 'days worked') o.worked += part; // hours worked, not a day commuted
      o.asked = Math.max(0, o.asked - part);
    }
    // Met within rounding (parts of hours or rations summed: 3.9999999999999996 of 4), and then booked as whole (VB-1175's run).
    if (left(o) <= 1e-9) {
      o.delivered = amount(o);
      close(st, o, 'met');
    } else if (o.status === 'open') o.status = 'part';
    for (const f of PAID[o.kind] || NONE) f(st, o, part, why); // booked on (a debt's day against its loan, VB-315)
  }
  return null;
}
// What follows a part delivered of a kind's obligation, contributed at load by the module whose rule it is: f(st, o, n, why), after the
// part is booked (sim/enforcement: a debt's day worked is booked against its loan). Code, never saved state.
type Paid = (st: State, o: any, n: number, why?: any) => void;
const PAID: Record<string, Paid[]> = {};
// a kind's contributions in the order of their owners' names (VB-2123: never the load order)
const OWNERS: Record<string, string[]> = {};
function placed<F>(list: F[], kind: string, owner: string, f: F) {
  const by = (OWNERS[kind] ||= []);
  let i = list.length;
  while (i > 0 && by[i - 1] > owner) i--;
  list.splice(i, 0, f);
  by.splice(i, 0, owner);
}
function onPaid(kind: string, owner: string, f: Paid) {
  placed((PAID[kind] ||= []), 'paid ' + kind, owner, f);
}
// What follows a lapse of a kind's obligation, contributed at load by the module whose rule it is: f(st, o), after it is closed
// (sim/enforcement: a loan's case is dropped, its days owed lapse). Code, never saved state.
type Lapsed = (st: State, o: any) => void;
const LAPSED: Record<string, Lapsed[]> = {};
function onLapsed(kind: string, owner: string, f: Lapsed) {
  placed((LAPSED[kind] ||= []), 'lapsed ' + kind, owner, f);
}
// A loan defaulted is extended (VB-315, sim/enforcement): overdue again, falling due once more at `due`, and defaulted if unpaid there.
function extend(st: State, id: number, due: number) {
  const o = at(st, id) as LoanObligation;
  if (!o || o.status !== 'defaulted') return 'only a debt defaulted is extended';
  o.status = 'overdue';
  o.due = due;
  o.missed = (KINDS[o.kind].dues || 1) - 1;
  enqueue(st, o);
  return null;
}
// An outer levy's working fields, written by sim/levies through this one door (VB-1767): any of {window, asked, named} (its days
// asked in a window by its levier, named by whoever its terms say), breaches (those its levier's agent has still to answer).
function setLevy(
  st: State,
  id: number,
  fields: Partial<Pick<DaysObligation, 'window' | 'asked' | 'named' | 'breaches'>>,
) {
  const o = at(st, id) as DaysObligation;
  if (fields.window !== undefined) o.window = fields.window && [fields.window[0], fields.window[1]];
  if (fields.asked !== undefined) o.asked = fields.asked;
  if (fields.named !== undefined) o.named = fields.named.map((e) => ({ day: e.day, pawn: e.pawn }));
  if (fields.breaches !== undefined) o.breaches = fields.breaches.map((b) => ({ day: b.day, K: b.K, by: b.by }));
}
// A keep's working fields (VB-1315, VB-2097), written by sim/enforcement and sim/gifts through this one door: any of {short, pressed,
// pressedIn, ordered, saved, giftIn}.
function setKeep(
  st: State,
  id: number,
  fields: Partial<Pick<KeepObligation, 'short' | 'pressed' | 'pressedIn' | 'ordered' | 'saved' | 'giftIn'>>,
) {
  const o = at(st, id) as KeepObligation;
  if (fields.short !== undefined) o.short = { year: fields.short.year, days: fields.short.days };
  if (fields.pressed !== undefined) o.pressed = fields.pressed;
  if (fields.pressedIn !== undefined) o.pressedIn = fields.pressedIn;
  if (fields.ordered !== undefined) o.ordered = fields.ordered;
  if (fields.saved !== undefined) o.saved = fields.saved;
  if (fields.giftIn !== undefined) o.giftIn = fields.giftIn;
}
// ---- the keep's own (VB-2097; design.md, The retired: Gifts from its own) ----
// The live keep of retired pawn id, or null
function keepOf(st: State, id: number): KeepObligation | null {
  const list = st.obligationsBy ? st.obligationsBy.creditor[`pawn:${id}`] : null;
  if (!list) return null;
  for (const k of list) {
    const o = at(st, k);
    if (o.kind === 'keep' && isLive(o)) return o;
  }
  return null;
}
// What of keep o's saved grain its household's store still holds: the retired's own to give (a hungry household's meal may have eaten
// into it, as it eats its seed)
function ownOf(st: State, o: KeepObligation) {
  const hh = st.households[o.debtor.id];
  return hh && !hh.dissolved ? Math.max(0, Math.min(o.saved, Stores.grainOf(hh))) : 0;
}
// The grain household hh holds back as its retired members' own: counted in its reserved grain (sim/stores holdBack), so that a meal,
// a gift, a deal or a sale of the household's does not spend it. Members walked, the keep looked up only for a retired one.
Stores.holdBack((st: State, hh: Household) => {
  let n = 0;
  for (const id of hh.members) {
    if (!st.pawns[id].retired) continue;
    const o = keepOf(st, id);
    if (o && o.debtor.id === hh.id && o.saved > 0) n += o.saved;
  }
  return n;
});
// An older save's keeps, made before the keep's own (VB-2097): nothing saved, no gift given
VB.migration(96, (st: State) => {
  if (!st.obligations) return;
  for (const o of Object.values(st.obligations))
    if (o.kind === 'keep' && o.saved === undefined) {
      o.saved = 0;
      o.giftIn = null;
    }
});
// A keep ordered given by a hearing (VB-1315, sim/enforcement), still in force, of retired pawn id: it is served with the first at a
// short meal (sim/hunger)
function keepOrdered(st: State, id: number) {
  const list = st.obligationsBy ? st.obligationsBy.creditor[`pawn:${id}`] : null;
  if (!list) return false;
  for (const k of list) {
    const o = at(st, k);
    if (o.kind === 'keep' && o.ordered !== null && st.t < o.ordered) return true;
  }
  return false;
}
// n of obligation o is struck (forgiven or lapsed in part, VB-1769: a day of a levy released or breached): what it owes is lowered by
// n, and a levy's days asked with it. True where only a part went; false where n reaches what is left, for the whole to close.
function strike(st: State, id: number, n: number | null | undefined) {
  const ob = at(st, id);
  if (n === null || n === undefined || n >= left(ob) - 1e-9) return false;
  ob.owes[measureOf(ob)] = amount(ob) - n;
  if (ob.kind === 'days') ob.asked = Math.max(0, ob.asked - n);
  return true;
}
// The creditor's pawn `by` lets go of what is left of obligation id, or of n of it (VB-1769: a day of a levy released).
function forgive(st: State, id: number, by: number, n: number | null = null) {
  const o = at(st, id);
  if (!o || !isLive(o)) return 'the obligation is closed';
  if (!(n === null || n > 0)) return 'nothing to forgive';
  if (strike(st, o.id, n)) {
    tell(
      st,
      o,
      `${n} ${unit(o)} of the ${o.kind} ${o.source ? `(${o.source}) ` : ''}were let go by ${fullName(st.pawns[by])}`,
    );
    return null;
  }
  n = left(o);
  close(st, o, 'forgiven');
  tell(st, o, `What was still owed of the ${o.kind} (${n} ${unit(o)}) was forgiven by ${fullName(st.pawns[by])}`);
  return null;
}
// What is left of obligation id, or n of it (VB-1769: a day of a levy breached), can no longer be paid or claimed (why: 'the one owed
// has died'). A part is struck without a line of the record: its caller tells it.
function lapse(st: State, id: number, why: string, n: null | number = null) {
  const o = at(st, id);
  if (!o || !isLive(o)) return 'the obligation is closed';
  if (!(n === null || n > 0)) return 'nothing to lapse';
  if (strike(st, o.id, n)) return null;
  n = left(o);
  close(st, o, 'lapsed');
  tell(st, o, `What was still owed of the ${o.kind} (${n} ${unit(o)}) lapsed: ${why}`);
  const K = KINDS[o.kind];
  if (K?.lapsed) K.lapsed(st, o); // remembered (a loan, by its creditor's holder: VB-315)
  for (const f of LAPSED[o.kind] || NONE) f(st, o); // what hangs on it closes too (a loan's case and days owed, VB-315)
  return null;
}
// Obligation id passes to a successor: to = {debtor} or {creditor}, a party ref. A right, so it moves at once (AGENTS.md, the hard rule).
function transfer(st: State, id: number, to: Partial<Record<Side, PartyRef>>) {
  const o = at(st, id);
  if (!o || !isLive(o)) return 'the obligation is closed';
  for (const as of SIDES) {
    const party = to[as];
    if (!party) continue;
    unindex(st, as, o[as], o.id);
    o[as] = { type: party.type, id: party.id };
    index(st, as, o[as], o.id);
  }
  return null;
}
// Household hh dissolves (sim/heirs extinct, once its people are placed): each obligation it is debtor or creditor of that still runs
// passes to `to`, the household that takes on its estate (design, A dissolved debtor), or lapses with no one to pass to, or when it
// would owe itself. Returns the number passed and lapsed.
function dissolving(st: State, hh: Household, to: number | null | undefined) {
  if (!st.obligationsBy) return { passed: 0, lapsed: 0 };
  const me = toRef('household', hh.id),
    out = { passed: 0, lapsed: 0 };
  for (const as of SIDES) {
    const other = as === 'debtor' ? 'creditor' : 'debtor';
    for (const id of [...(st.obligationsBy[as][keyOf(me)] || [])]) {
      const o = at(st, id);
      if (to === null || to === undefined || (o[other].type === 'household' && o[other].id === to)) {
        lapse(
          st,
          id,
          as === 'debtor'
            ? 'its debtor household was dissolved, with none to take it on'
            : 'its creditor household was dissolved, with none to take it on',
        );
        out.lapsed++;
      } else {
        transfer(st, id, { [as]: { type: 'household', id: to } });
        out.passed++;
      }
    }
  }
  return out;
}
VB.counter(
  'obligationsDue',
  'Obligations whose term ended at a step, taken off the due-queue (sim/obligations, VB-310)',
);
// Each step: the obligations whose term has ended, and only those (Rules for cost, 4). One of a kind with terms goes on to its next
// term, as it stands; one with a single term is what its kind's `ended` makes it (overdue by default, waiting out of the queue for
// who enforces it, VB-315; a loan is paid there, or overdue and due again, or defaulted: sim/loans).
function step(st: State) {
  const q = made(st).queue;
  while (q.length && at(st, q[0]).due <= st.t) {
    const o = at(st, q[0]);
    VB.count.obligationsDue++;
    if (o.every) {
      q.shift();
      while (o.due <= st.t) o.due += o.every;
      enqueue(st, o);
    } else {
      const K = KINDS[o.kind],
        to = K.ended ? K.ended(st, o) : 'overdue'; // still queued as it ends: what it issues sees the caches whole (a loan's repay)
      dequeue(st, o);
      if (!isLive(o)) continue; // met, or lapsed, as it ended
      if (to === 'lapsed') {
        o.status = 'overdue';
        lapse(st, o.id, 'its year ended with the days not called');
      } else if (K.dues && missedOnce(o) >= K.dues) {
        if (K.defaulted) K.defaulted(st, o);
        o.status = 'defaulted'; // live, out of the queue: its creditor presses, extends or forgives it (VB-315, sim/enforcement)
      } else {
        o.status = to;
        if (K.dues) {
          o.due = K.term(o.due); // due again at its next term (a loan overdue)
          enqueue(st, o);
        }
      }
    }
  }
}
// ---- the closed ones dropped (bounded state: Rules for cost, 9) ----
// How long a closed obligation is kept after it closes: its record is read by id only while what names it lives (a levy's day today,
// an ask of a day, a loan's case), all of which end with it or within days; a year more is margin.
const CLOSED_KEPT = 2 * YEAR;
VB.counter(
  'obligationsPruned',
  "Closed obligations dropped at the year's turn, CLOSED_KEPT after they closed (sim/obligations)",
);
// At a year's turn: every obligation closed CLOSED_KEPT ago or more is dropped, but a loan whose days owed (a live levy's `debt`) still
// name it. One walk over the records, once a year (Rules for cost, 5); play never reads a closed one past that (VB-310's records were
// kept for good until 12 Dec 2026, when a 200-year save held 400,000 of them).
function prune(st: State) {
  const all = st.obligations;
  if (!all) return;
  const named = new Set<number>(),
    before = st.t - CLOSED_KEPT;
  for (const o of Object.values(all)) if (isLive(o) && o.kind === 'days' && o.debt !== undefined) named.add(o.debt);
  for (const o of Object.values(all))
    if (o.ended !== undefined && o.ended <= before && !named.has(o.id)) {
      delete all[o.id]; // lint-allow: owner sim/obligations drops its own closed record
      VB.count.obligationsPruned++;
    }
}
// An older save's obligations, an array, become the record by id (12 Dec 2026)
VB.migration(97, (st: State) => {
  const all: unknown = st.obligations;
  if (!Array.isArray(all)) return;
  for (const o of all as Obligation[]) if (!isLive(o) && o.ended === undefined) o.ended = o.since; // closed before 12 Dec: dropped at the next turn
  st.obligations = Object.fromEntries((all as Obligation[]).map((o) => [o.id, o]));
  st.obligationSeq = all.length;
});
// ---- the heirs' shares (design.md, Handover and shares: Shares still owed) ----
// Household hh owes pawn id n rations of its share. As pawn.owedFrom did, the farm that owes last owes all: what earlier farms still
// owe the pawn passes to hh (VB-1155 gives each farm its own debt).
function oweShare(st: State, hh: Household, id: number, n: number) {
  // each share keeps its debtor: a sibling owed by two farms is paid by each (VB-1155)
  return create(st, {
    kind: 'share',
    debtor: { type: 'household', id: hh.id },
    creditor: { type: 'pawn', id },
    owes: { rations: n },
  });
}
// The rations of shares pawn id is still owed.
const shareOwed = (st: State, id: number) =>
  st.obligationsBy ? owed(st, { type: 'pawn', id }, 'creditor', 'share') : 0;
// The open obligations of a kind owed to pawns (the siblings' shares, unless another kind is named: a servant's wages), grouped by the
// pawn owed, in the order of the pawns' ids: [[pawn id, its obligations, the oldest first], ...].
function openShares(st: State, kind = 'share') {
  const out: [number, Obligation[]][] = [];
  for (const k of Object.keys(st.obligationsBy ? st.obligationsBy.creditor : {})) {
    if (!k.startsWith('pawn:')) continue;
    const id = +k.slice(5),
      list = due(st, { type: 'pawn', id }, 'creditor', kind);
    if (list.length) out.push([id, list]);
  }
  return out.sort((a, b) => a[0] - b[0]);
}
const X_PAGE = ['shareOwed'] as const;
// What obligation id owes, counted afresh (a loan of goods defaulted becomes a debt of grain at its good's worth, sim/loans): owes
// replaced, nothing yet delivered of it, its good dropped; lent (a loan's) in the new measure.
function rebook(st: State, id: number, owes: ObligationBase['owes'], lent?: number) {
  const o = at(st, id);
  o.owes = { ...owes };
  o.delivered = 0;
  delete o.good;
  delete o.each;
  if (lent !== undefined && 'lent' in o) o.lent = lent;
}
export {
  rebook,
  X_PAGE as PAGE,
  measureOf,
  kind,
  create,
  isLive,
  setLevy,
  setKeep,
  keepOf,
  ownOf,
  keepOrdered,
  due,
  owed,
  fulfil,
  forgive,
  lapse,
  transfer,
  extend,
  onPaid,
  onLapsed,
  dissolving,
  step,
  prune,
  rebuilt,
  left,
  oweShare,
  shareOwed,
  openShares,
};

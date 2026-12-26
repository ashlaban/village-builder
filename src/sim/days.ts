// @sys sim/days [agency]: the day's duty of the outer levies (VB-462, VB-1767; design.md, Outer levies, Worked): the compiled index of the pawns
import type { State } from '../types.ts';
import { DAY } from './rules.ts';
import * as Obligations from './obligations.ts';
// on a day named today, read by the check of every task (the basis `owed`) and by the modules below sim/levies, which seats it at the
// day's first step; each hour a pawn on duty works is booked here against its household's levy (kind `days` of sim/obligations).

// @tunable OUTER: an outer levy's day (VB-1767; design.md, Outer levies, The terms, the ladder and the breach): a day is `hours` work
// hours of one adult, named at least `notice` days ahead; `worth` rations its worth (the worth table's day's work, every commuting
// source's rate); `hunger`, `breach` and `lotMax` are the head's breach judgement's and the routine's lots' (VB-1768, VB-1769).
const OUTER = { hours: 8, notice: 3, worth: 3, hunger: 2, breach: 2, lotMax: 3, others: 0.5 };
// The terms of an outer levy by its source (design.md's table): who names the day, the notice, whether another adult may be sent,
// the rate it may be commuted at (null: not for sale), whether the days unworked at the window's end carry over, and what a breach books
// (onBreach: 'memory', goodwill, is the one kind built, and nothing reads the field yet: sim/levies breachCost); summer, where set, the
// most of its days its levier calls at summer's turn (else all still owed).
const TERMS = {
  routine: {
    names: 'levied',
    notice: OUTER.notice,
    substitute: true,
    commute: null,
    carry: false,
    onBreach: 'memory',
  },
  keep: {
    names: 'levied',
    notice: OUTER.notice,
    substitute: true,
    commute: OUTER.worth,
    carry: false,
    onBreach: 'memory',
  },
  debt: {
    names: 'levied',
    notice: OUTER.notice,
    substitute: true,
    commute: OUTER.worth,
    carry: false,
    onBreach: 'memory',
  },
  patron: {
    names: 'levied',
    notice: OUTER.notice,
    substitute: true,
    commute: OUTER.worth,
    carry: false,
    onBreach: 'memory',
  },
  // a torp's days to the farm it stands under (sim/torp; Kim, 4 Dec 2026)
  torp: {
    names: 'levied',
    notice: OUTER.notice,
    substitute: true,
    commute: null,
    carry: false,
    onBreach: 'memory',
    summer: 2, // the most of its days called at summer's turn, the torp's own harvest (Kim, 7 Dec: capped; the number Proposed)
  },
  due: { names: 'levier', notice: OUTER.notice, substitute: false, commute: null, carry: true, onBreach: 'memory' },
};
// @state st.daysToday @cache: {day, by: {pawn id: [obligation id, hours worked today, 1 once its day is given]}, ends: [the debt levies
//   whose last day it is with a day of them named, settled the next morning] (absent: none)}: the pawns on duty today, the compiled index
//   of a task's check (Rules for cost, 6); a cache rebuilt from the levies' days named at each day's first step (sim/levies step).
//   Written only here.
const today = (st: State) => Math.floor(st.t / DAY);
// The obligation at index i of st.obligations (sim/obligations), whose day a pawn's hours are booked against: its absence is an error.
const obligationAt = (st: State, i: number) => {
  if (!st.obligations) throw new Error('sim/days: st.obligations is missing');
  return st.obligations[i];
};
// The household a pawn works for today, or null: one lookup, for the check of every task.
function on(st: State, id: number) {
  const d = st.daysToday;
  if (!d || d.day !== today(st)) return null;
  const e = d.by[id];
  return e && e[1] < OUTER.hours - 1e-9 ? obligationAt(st, e[0]).creditor.id : null;
}
// The kind of the body pawn id works for today ('household' | 'village'), or null: Days.on's id is of that kind (VB-1768: a routine's
// day is the village's).
function kindOn(st: State, id: number) {
  const d = st.daysToday;
  if (!d || d.day !== today(st)) return null;
  const e = d.by[id];
  return e && e[1] < OUTER.hours - 1e-9 ? obligationAt(st, e[0]).creditor.type : null;
}
// Pawn id's duty today is over before its hours (a routine's work done, its days released, VB-1768): nothing more is booked.
function release(st: State, id: number) {
  const d = st.daysToday,
    e = d && d.day === today(st) ? d.by[id] : null;
  if (e) e[1] = OUTER.hours;
}
// Whether pawn id has booked its day's hours today: its day owed is given (sim/agents' hours a pawn may work now read it)
function given(st: State, id: number) {
  const d = st.daysToday,
    e = d && d.day === today(st) ? d.by[id] : null;
  return !!e && e[1] >= OUTER.hours - 1e-9;
}
// Pawn id has worked dt hours on a task of its creditor's: booked against the days owed, at most OUTER.hours a day.
function worked(st: State, id: number, dt: number) {
  const d = st.daysToday,
    e = d && d.by[id];
  if (!e) return;
  const n = Math.min(dt, OUTER.hours - e[1]);
  if (!(n > 0)) return;
  e[1] += n;
  const o = obligationAt(st, e[0]);
  if (Obligations.isLive(o))
    Obligations.fulfil(st, o.id, Math.min(n / OUTER.hours, Obligations.left(o)), 'days worked');
}
// The day's index begun for game day D, empty (sim/levies' step seats its pawns): the index itself.
function begin(st: State, D: number) {
  st.daysToday = { day: D, by: {} };
  return st.daysToday;
}
// Pawn id is on duty today under obligation oid; its hours are given (sim/levies' step, once its load is in).
function seat(st: State, id: number, oid: number) {
  const d = st.daysToday;
  if (d) d.by[id] = [oid, 0, 0]; // begun at the day's first step
}
// Debt levy oid ends today with a day of it named: sim/levies' step settles what is left at the next day's first step.
function endsToday(st: State, oid: number) {
  const d = st.daysToday;
  if (d) (d.ends = d.ends || []).push(oid);
}
function markGiven(st: State, id: number) {
  const d = st.daysToday;
  if (d) d.by[id][2] = 1;
}
export { OUTER, TERMS, on, kindOn, release, given, worked, begin, seat, endsToday, markGiven };

// @sys sim/daylist [derived]: a member's list of its household's day laid out from now (VB-477's timetable; Kim, 3 Dec: one timetable):
//   each entry's walk, hours as a looker reckons them, and its start and end, end to end. Read by the strip's today (sim/strip) and by
//   the head's plan, whose tasks given to members are laid where their day puts them (sim/ahead layAway). Writes nothing
import type { State, Job, HouseholdDay } from '../types.ts';
import * as VB from '../vb.ts';
import { SPEED } from './rules.ts';
import { findRoute, routeCost } from './routes.ts';
import { KINDS } from './kinds.ts';
import { atWork, placeOf, tileAt } from './pose.ts';
import { attentionOf, doneOf } from './work.ts';
import * as Estimate from './estimate.ts';

// A range of hours as a looker reckons it (sim/estimate).
type Range = { lo: number; mid: number; hi: number };
// An entry of a member's list laid out today (listOf).
type Entry = {
  key: string;
  kind: string;
  label: string;
  site: number;
  done: number;
  part: boolean;
  walk: number;
  lo: number;
  mid: number;
  hi: number;
  side: boolean;
  unseen: unknown[];
  start: Range;
  end: Range;
};
// The walking hours between two tiles by the route a pawn would take; every judgement reckons with the walk.
// A view writes nothing (VB-477 review, F1): a route the cache holds, either way, is read; else one is searched and not kept, so that
// looking at the page never changes the saved cache, nor what its bound would evict. None found: the walk's own fallback.
function walkHours(st: State, from: number, to: number) {
  if (from === to || from < 0 || to < 0) return 0;
  const N = st.w.N,
    back = st.pathCache.get(to * N + from),
    p = st.pathCache.get(from * N + to) ||
      (back && back[0] === to ? back.slice().reverse() : null) ||
      findRoute(st.w, from, to) || [to]; // none found: as the walk's own fallback
  return routeCost(st.w, p) / SPEED;
}
// The tile pawn id stands on, or works at.
function tileOf(st: State, id: number) {
  const a = st.agents[id];
  if (a.job && atWork(a)) return a.job.site;
  const [x, y] = placeOf(st, a);
  return tileAt(st, x, y);
}
// The exact share done of task j, 0 to 1 (progress so far is seen, and exact).
const shareDone = (st: State, j: Job) => {
  const h = j.hours ?? KINDS[j.kind].hours ?? 0;
  return h > 0 ? Math.min(1, doneOf(st, j) / h) : 0;
};
VB.counter(
  'timetableEntry',
  "Entries of a member's list laid out in a strip's today, a view asked by the page (sim/strip, VB-477)",
);
// ---- today's list (VB-477's timetable) ----
// Member id's list in household day `day`, as pawn `who` reckons it (head: the head's pawn, whose share of hours a part is given by):
// {now (the key of the task in hand, or null), entries, rest (the keys of its list it was given no hours of: taken when the others are
// done or closed), free (its hours of the horizon given no task)}. An entry: {key, kind, label, site, walk (hours from the last place),
// lo, mid, hi (its hours, the looker's range, with the hands the day gives it: sim/estimate handsFor), start and end ({lo, mid, hi},
// hours from now, laid end to end), part (the member is given a part of it: its range is the share of the head's hours), side (a task
// held beside its work: no hours of its own), done (the share done, exact), unseen (the causes the looker's judgement does not reckon
// with)}.
function listOf(st: State, day: HouseholdDay, head: number | null, who: number | null, id: number) {
  const a = st.agents[id],
    list = day.lists[id],
    entries: Entry[] = [],
    rest: string[] = [],
    t = { lo: 0, mid: 0, hi: 0 };
  let at = tileOf(st, id);
  for (let i = 0; i < list.length; i++) {
    VB.count.timetableEntry++;
    const key = list[i],
      j = st.jobs.get(key);
    if (!j) continue; // its task is gone
    const fit = day.fits ? day.fits[id][i] : null;
    if (fit !== null && fit < 0) {
      rest.push(key);
      continue;
    }
    const head0 = { key, kind: j.kind, label: KINDS[j.kind].label, site: j.site, done: shareDone(st, j), part: false };
    let e: Omit<Entry, 'start' | 'end'>;
    if (attentionOf(j) !== 'full') {
      e = { ...head0, walk: 0, lo: 0, mid: 0, hi: 0, side: true, unseen: [] };
    } else {
      const hands = Estimate.handsFor(st, j, id),
        r = Estimate.estimate(st, who, j, hands),
        given = day.hours ? day.hours[id][i] : 0;
      let f = 1;
      // a member given fewer hours than the task takes is given its part: the looker's range at the head's share
      if (given > 0) {
        const h = who === head ? r : Estimate.estimate(st, head, j, hands);
        if (Number.isFinite(h.mid) && given < h.mid - 1e-9) f = given / h.mid;
      }
      e = {
        ...head0,
        walk: walkHours(st, at, j.site),
        lo: r.lo * f,
        mid: r.mid * f,
        hi: r.hi * f,
        part: f < 1,
        side: false,
        unseen: r.unseen,
      };
      at = j.site;
    }
    const start = { lo: t.lo + e.walk, mid: t.mid + e.walk, hi: t.hi + e.walk };
    t.lo = start.lo + e.lo;
    t.mid = start.mid + e.mid;
    t.hi = start.hi + e.hi;
    entries.push({ ...e, start, end: { lo: t.lo, mid: t.mid, hi: t.hi } });
  }
  return { now: a.job ? a.job.key : null, entries, rest, free: day.free && id in day.free ? day.free[id] : null };
}
export type { Entry, Range };
export { listOf, walkHours, tileOf, shareDone };

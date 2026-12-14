// @sys sim/daylist [derived]: a member's list of its household's day laid out from now (VB-477's timetable; Kim, 3 Dec: one timetable):
//   each entry's walk, hours as a looker reckons them, and its start and end, end to end. Read by the strip's today (sim/strip) and by
//   the head's plan, whose tasks given to members are laid where their day puts them (sim/ahead layAway). Writes nothing
import type { State, Job, HouseholdDay } from '../types.ts';
import * as VB from '../vb.ts';
import { SPEED, DAY } from './rules.ts';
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
// lo, mid, hi (its hours, the looker's range, with the hands the day gives it: sim/estimate handsFor, and the walk home laden:
// homeLeg), start and end ({lo, mid, hi}, hours from now, laid end to end), part (the member is given a part of it: its range is
// the share of the head's hours), side (a task
// held beside its work: no hours of its own), done (the share done, exact), unseen (the causes the looker's judgement does not reckon
// with)}.
function listOf(st: State, day: HouseholdDay, head: number | null, who: number | null, id: number) {
  const a = st.agents[id],
    list = day.lists[id],
    entries: Entry[] = [],
    rest: string[] = [],
    fixed: Entry[] = []; // the recurring tasks' hours held, at their windows
  let at = tileOf(st, id);
  for (let i = 0; i < list.length; i++) {
    VB.count.timetableEntry++;
    const key = list[i],
      j = st.jobs.get(key),
      H = day.held && day.held[key];
    if (!j && H) fixed.push(heldEntry(st, key, H, day.hours ? day.hours[id][i] : 0));
    if (!j) continue; // its task is gone, or not yet posted
    const fit = day.fits ? day.fits[id][i] : null;
    if (fit !== null && fit < 0) {
      rest.push(key);
      continue;
    }
    const e = entryOf(st, day, head, who, id, i, j, at);
    if (!e.side) at = Estimate.homeLeg(st, j).home ?? j.site; // a load carried home leaves it at home
    entries.push(e);
  }
  const all = layAround(entries, fixed);
  return { now: a.job ? a.job.key : null, entries: all, rest, free: day.free && id in day.free ? day.free[id] : null };
}
// Entry i of member id's list, task j, as pawn `who` reckons it, walked from tile `at`; its start and end laid by layAround.
function entryOf(
  st: State,
  day: HouseholdDay,
  head: number | null,
  who: number | null,
  id: number,
  i: number,
  j: Job,
  at: number,
): Entry {
  const zero = { lo: 0, mid: 0, hi: 0 },
    head0 = { key: j.key, kind: j.kind, label: KINDS[j.kind].label, site: j.site, done: shareDone(st, j), part: false };
  if (attentionOf(j) !== 'full')
    return { ...head0, walk: 0, lo: 0, mid: 0, hi: 0, side: true, unseen: [], start: zero, end: zero };
  const hands = Estimate.handsFor(st, j, id),
    r = Estimate.estimate(st, who, j, hands),
    given = day.hours ? day.hours[id][i] : 0;
  let f = 1;
  // a member given fewer hours than the task takes is given its part: the looker's range at the head's share
  if (given > 0) {
    const h = who === head ? r : Estimate.estimate(st, head, j, hands);
    if (Number.isFinite(h.mid) && given < h.mid - 1e-9) f = given / h.mid;
  }
  // the walks home laden after the work, and out again between its loads, are the task's steps too (Kim, 3 Dec), in its hours; a part
  // given has its share of them
  const back = Estimate.legsHours(Estimate.homeLeg(st, j, walkHours));
  return {
    ...head0,
    walk: walkHours(st, at, j.site),
    lo: (r.lo + back) * f,
    mid: (r.mid + back) * f,
    hi: (r.hi + back) * f,
    part: f < 1,
    side: false,
    unseen: r.unseen,
    start: zero,
    end: zero,
  };
}
// A recurring task's hours held in its window (sim/day heldJobs; plan.day.held H = [kind, from, to]), h hours: laid at its window's
// opening from now, from where the member is then (not walked).
function heldEntry(st: State, key: string, H: [string, number, number], h: number): Entry {
  const from = Math.max(0, H[1] - (st.t - Math.floor(st.t / DAY) * DAY));
  return {
    key,
    kind: H[0],
    label: KINDS[H[0]].label,
    site: -1,
    done: 0,
    part: false,
    walk: 0,
    lo: h,
    mid: h,
    hi: h,
    side: false,
    unseen: [],
    start: { lo: from, mid: from, hi: from },
    end: { lo: from + h, mid: from + h, hi: from + h },
  };
}
// The entries laid end to end from now, each with its walk, around the hours held (`fixed`): an entry begun before a held one breaks
// off for it and goes on after it, in two parts (the member called to the chore at its hour, back at its work after); all of them in the
// order they fall.
function layAround(entries: Entry[], fixed: Entry[]) {
  const t = { lo: 0, mid: 0, hi: 0 },
    out: Entry[] = [];
  fixed.sort((x, y) => x.start.mid - y.start.mid);
  // the block a part laid from s0 for h hours runs into, or null
  const into = (s0: number, h: number) => fixed.find((F) => h > 0 && s0 < F.end.mid && s0 + h > F.start.mid) || null;
  for (const e of entries) {
    let s0 = t.mid + e.walk,
      left = e.mid,
      F = into(s0, left);
    for (let n = 0; F && n < fixed.length; n++, F = into(s0, left)) {
      if (F.start.mid > s0 + 1e-9) {
        const h = F.start.mid - s0; // the part before the chore
        out.push(part(e, s0, h, t));
        left -= h;
      }
      s0 = F.end.mid;
    }
    out.push(part(e, s0, left, t));
  }
  return fixed.length ? [...out, ...fixed].sort((x, y) => x.start.mid - y.start.mid) : out;
}
// Entry e's part of h hours laid from s0 (the middle of its range), its range's ends moved alike; the cursor t moved to its end.
function part(e: Entry, s0: number, h: number, t: Range): Entry {
  const d = s0 - t.mid,
    f = e.mid > 0 ? h / e.mid : 1,
    start = { lo: t.lo + d, mid: s0, hi: t.hi + d },
    end = { lo: start.lo + e.lo * f, mid: s0 + h, hi: start.hi + e.hi * f };
  t.lo = end.lo;
  t.mid = end.mid;
  t.hi = end.hi;
  return { ...e, lo: e.lo * f, mid: h, hi: e.hi * f, part: e.part || f < 1, start, end };
}
export type { Entry, Range };
export { listOf, walkHours, tileOf, shareDone };

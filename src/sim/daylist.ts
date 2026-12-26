// @sys sim/daylist [derived]: a member's list of its household's day laid out from now (VB-477's timetable; Kim, 3 Dec: one timetable):
//   each entry's walk, hours as a looker reckons them, and its start and end, end to end. Read by the strip's today (sim/strip) and by
//   the head's plan, whose tasks given to members are laid where their day puts them (sim/ahead layAway). Writes nothing
import type { State, Job, HouseholdDay } from '../types.ts';
import * as VB from '../vb.ts';
import { SPEED, DAY, WORK } from './rules.ts';
import { routeHours, crow } from './routes.ts';
import { KINDS } from './kinds.ts';
import { atWork, placeOf, tileAt } from './pose.ts';
import { doneOf } from './work.ts';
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
  unseen: unknown[];
  start: Range;
  end: Range;
};
// The walking hours between two tiles by the route a pawn would take (sim/routes routeHours).
const walkHours = routeHours;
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
// done or closed; once the working day is over, also of those it was given a part of, but for the one in hand), free (its hours of the
// horizon given no task)}. An entry: {key, kind, label, site, walk (hours from the last place),
// lo, mid, hi (its hours, the looker's range, with the hands the day gives it: sim/estimate handsFor, and the walk home laden:
// homeLeg), start and end ({lo, mid, hi}, hours from now, laid end to end), part (the member is given a part of it: its range is
// the share of the head's hours), done (the share done, exact), unseen (the causes the looker's judgement does not reckon
// with)}.
function listOf(st: State, day: HouseholdDay, head: number | null, who: number | null, id: number) {
  const a = st.agents[id],
    list = day.lists[id],
    entries: Entry[] = [],
    rest: string[] = [];
  let at = tileOf(st, id);
  for (let i = 0; i < list.length; i++) {
    VB.count.timetableEntry++;
    const key = list[i],
      j = st.jobs.get(key);
    if (!j) continue; // its task is gone, or not yet posted
    const fit = day.fits ? day.fits[id][i] : null;
    if (fit !== null && fit < 0) {
      rest.push(key);
      continue;
    }
    const e = entryOf(st, day, head, who, id, i, j, at);
    if (e.part && !(leftToday(st) > 0) && a.job !== j) {
      rest.push(key);
      continue;
    }
    at = Estimate.homeLeg(st, j).home ?? j.site; // a load carried home leaves it at home
    entries.push(e);
  }
  return {
    now: a.job ? a.job.key : null,
    entries: layEnd(entries),
    rest,
    free: day.free && id in day.free ? day.free[id] : null,
  };
}
// The hours of today's working day still to come.
const leftToday = (st: State) => WORK[1] - Math.min(WORK[1], Math.max(WORK[0], st.t - Math.floor(st.t / DAY) * DAY));
// Entry i of member id's list, task j, as pawn `who` reckons it, walked from tile `at`; its start and end laid by layEnd.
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
  const hands = Estimate.handsFor(st, j, id),
    r = Estimate.estimate(st, who, j, hands),
    given = day.hours ? day.hours[id][i] : 0;
  let f = 1;
  // a member given fewer hours than the task takes is given its part: the looker's range at the head's share. The hours given hold the
  // walk out, the work and the walks beside it, the walks by the crow (sim/day man): what is left after the walk out is the share's. They
  // are the hours of the whole day, not lessened as it is worked: a part ends with the working day at the latest
  if (given > 0) {
    const h = who === head ? r : Estimate.estimate(st, head, j, hands),
      whole = h.mid + Estimate.legsHours(Estimate.homeLeg(st, j)),
      out = crow(st, at, j.site);
    if (Number.isFinite(whole) && given - out < whole - 1e-9)
      f = Math.max(0, Math.min(given, leftToday(st)) - out) / whole;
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
    unseen: r.unseen,
    start: zero,
    end: zero,
  };
}
// The entries laid end to end from now, each with its walk.
function layEnd(entries: Entry[]): Entry[] {
  let t = { lo: 0, mid: 0, hi: 0 };
  return entries.map((e) => {
    const start = { lo: t.lo + e.walk, mid: t.mid + e.walk, hi: t.hi + e.walk },
      end = { lo: start.lo + e.lo, mid: start.mid + e.mid, hi: start.hi + e.hi };
    t = end;
    return { ...e, start, end };
  });
}
export type { Entry, Range };
export { listOf, walkHours, tileOf, shareDone };

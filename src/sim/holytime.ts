// @sys sim/holytime [agency]: the hours the faith claims of its people's work (Kim, 28 Dec 2026; design.md section 10, Religion: The hours
//   claimed): the parish plans its holy days for the season, each household's plan sets their hours aside, and on the day each who goes
//   has them taken out of its day before it is given work. A level plans within what the one above has claimed (Obligations and windows)
import type { Household, Occasion, Pawn, State } from '../types.ts';
import * as VB from '../vb.ts';
import { DAY, RITE, EVENING, SEASON_DAYS, WORK, cal } from './rules.ts';
import * as Traits from './traits.ts';
import { ofAge } from './ages.ts';
import { unplanned } from './records.ts';
import { churchRule } from './customs.ts';
import { causeOf, faithOf, faithAt } from './faith.ts';
import { handsOf, seasonKey } from './grants.ts';

// A holy day of a parish's season as its villages' plans hold it: its game day, what it is, in whose village, and the working hours it
// takes of one who goes, the walks there and home with it.
type HolyDay = { day: number; kind: 'rite' | 'evening'; seat: number; hours: number };
declare module '../types.ts' {
  interface Village {
    holy?: { at: number; faith: number; days: HolyDay[] };
  }
  interface State {
    holyToday?: { day: number; by: Record<number, HolyClaim> };
  }
}
// One pawn's hours claimed today: from and to (game hours, within the working day), the occasion and its village, whether it went.
type HolyClaim = {
  from: number;
  to: number;
  kind: 'rite' | 'evening';
  of: number;
  village: number;
  went: boolean;
};
// @state village.holy: {at (the season, year × 4 + season), faith (the parish's), days (its people's holy days of that season for which work rests, in order)},
//   laid at each season's start by sim/venues planHolyDays; absent before the first. Written only here.
// @notstock village.holy: a plan of dates, no goods
// @state st.holyToday: {day, by: {pawn id: the hours claimed of it}} of the last day a gathering that stops work was called; written only
//   here: laid as it is called (sim/venues), a pawn's cut to the hours it spends there as it joins and leaves (sim/occasions).

// The chance that pawn id of village vid comes to a gathering of its faith: to the rite by its piety, or whatever its piety where the
// village has voted it a duty (sim/customs churchRule); to the village evening by its sociability. Who preaches a cause misses neither.
const isBound = (st: State, vid: number) => churchRule(st, vid) === 'bound';
const comes = (st: State, id: number, kind: HolyDay['kind'], vid: number) =>
  causeOf(st, st.pawns[id])
    ? 1
    : kind === 'rite' && isBound(st, vid)
      ? RITE.bound
      : kind === 'rite'
        ? RITE.come + RITE.piety * Traits.of(st, id, 'piety')
        : EVENING.come * (0.5 + Traits.of(st, id, 'sociability'));
// The hours of the working day of game hour `at` that lie in [from, to].
function working(from: number, to: number, at = from) {
  const d = Math.floor(at / DAY) * DAY;
  return Math.max(0, Math.min(to, d + WORK[1]) - Math.max(from, d + WORK[0]));
}
// The working hours a gathering from hour `from` to `to` of a day takes of one who walks `walk` hours to it.
const hoursOf = (from: number, to: number, walk: number) => working(from - walk, to + walk, from);
// The holy days of village vid's season `at` (its parish's plan) laid on its record: of the faith its people keep (sim/faith).
function plan(st: State, vid: number, at: number, days: HolyDay[]) {
  st.villages[vid].holy = { at, faith: faithAt(st, vid), days: [...days].sort((a, b) => a.day - b.day) };
}
// Household hh's village's plan of season `at`, or null.
function planFor(st: State, hh: Household, at: number) {
  const vid = hh.farmstead === null ? null : st.farmsteads[hh.farmstead].village,
    H = vid === null ? undefined : st.villages[vid].holy;
  return H && H.at === at ? H : null;
}
VB.counter('holyReckoned', "Members' hours of a season's holy days reckoned for a household's plan (sim/holytime)");
// The share of holy day d's hours still to come at game hour t: they end with the walk home from the rite, or as the evening begins,
// within the working day (hoursOf).
function toCome(d: HolyDay, t: number) {
  const end =
    d.day * DAY + Math.min(WORK[1], d.kind === 'rite' ? RITE.hour + (RITE.hours + d.hours) / 2 : EVENING.hour);
  return d.hours > 0 ? Math.min(1, Math.max(0, (end - t) / d.hours)) : 0;
}
// The hours the faith is reckoned to claim of household hh on each holy day of season `at` from game day `from` on: [[day, hours]], each
// of its adults' hours (at a rite, those of that faith) by the chance it goes, times its hands (`hands`). Given a game hour `now`, only the hours of each
// still to come by then (toCome): of a holy day gone by since the morning, nothing.
function claims(st: State, hh: Household, at: number, from: number, hands: (p: Pawn) => number, now = -Infinity) {
  const H = planFor(st, hh, at),
    vid = hh.farmstead === null ? null : st.farmsteads[hh.farmstead].village;
  if (!H || vid === null) return [];
  return H.days
    .filter((d) => d.day >= from)
    .map((d): [number, number] => {
      let n = 0;
      for (const id of hh.members) {
        const p = st.pawns[id];
        if (!p.alive || !ofAge(st, p) || (d.kind === 'rite' && faithOf(p) !== H.faith)) continue;
        VB.count.holyReckoned++;
        n += Math.min(1, comes(st, id, d.kind, vid)) * d.hours * hands(p);
      }
      return [d.day, n * toCome(d, now)];
    });
}
// The same by game week of the season that begins on game day `first`, for the labour budget (sim/levies weeksOf) and, from the hour
// `now`, the hands of a game week on the page (sim/projectview weeksOf).
function byWeek(
  st: State,
  hh: Household,
  at: number,
  first: number,
  from: number,
  hands: (p: Pawn) => number,
  now = -Infinity,
) {
  const w = [0, 0, 0];
  for (const [day, h] of claims(st, hh, at, from, hands, now)) w[Math.floor((day - first) / (SEASON_DAYS / 3))] += h;
  return w;
}
// The hours the faith is reckoned to claim of household hid from today to the season's end, for the page. Reads only.
function setAside(st: State, hid: number) {
  const c = cal(st.t);
  return claims(st, st.households[hid], seasonKey(c), c.day, (p) => handsOf(st, p)).reduce((n, d) => n + d[1], 0);
}
VB.counter('holyClaimed', 'Pawns whose working hours a gathering of their faith claimed for the day (sim/holytime)');
// A gathering that stops work is called today: the hours it takes are claimed of each who is asked and plans by itself, from when it
// sets out until it is home again. A pawn on its own commands goes when it is told to (sim/occasions), and is claimed as it joins.
function lay(st: State, o: Occasion) {
  const day = Math.floor(o.start / DAY);
  if (!st.holyToday || st.holyToday.day !== day) st.holyToday = { day, by: {} };
  if (!o.overrides) return;
  for (const g of o.asked) if (!unplanned(st, g.id)) claim(st, o, g.id, g.leave, g.hours);
}
function claim(st: State, o: Occasion, id: number, from: number, walk: number) {
  const T = st.holyToday,
    to = Math.min(o.end + walk, Math.floor(o.start / DAY) * DAY + WORK[1]);
  if (!T || o.village === null || !(to > from) || (o.kind !== 'rite' && o.kind !== 'evening')) return;
  VB.count.holyClaimed++;
  T.by[id] = { from, to, kind: o.kind, of: o.id, village: o.village, went: false };
}
// The claim on pawn id on game day `day` (today's by default), or null.
function claimOf(st: State, id: number, day = Math.floor(st.t / DAY)) {
  const T = st.holyToday;
  return (T && T.day === day && T.by[id]) || null;
}
// The stretches of work reckoned from hour `from` to `to` when it is laid round the claim on pawn id today: [[from, to]].
function around(st: State, id: number, from: number, to: number): [number, number][] {
  const c = claimOf(st, id),
    start = c ? Math.max(c.from, st.t) : to;
  if (!c || c.to <= st.t || to <= start) return [[from, to]];
  const gone = c.to - start;
  if (from >= start) return [[from + gone, to + gone]];
  return [
    [from, start],
    [c.to, to + gone],
  ];
}
// Pawn id sets out for occasion o: its claim runs from now, laid where it was told to go and had none.
function went(st: State, id: number, o: Occasion) {
  if (!o.overrides) return;
  const had = claimOf(st, id);
  if (!had || had.of !== o.id) claim(st, o, id, st.t, 0);
  const c = claimOf(st, id);
  if (!st.holyToday || !c || c.of !== o.id || c.went) return;
  st.holyToday.by[id] = { ...c, from: Math.max(c.from, st.t), went: true };
}
// Pawn id is sent elsewhere before occasion oid is over: the claim ends there.
function left(st: State, id: number, oid: number) {
  const c = claimOf(st, id);
  if (!st.holyToday || !c || c.of !== oid) return;
  st.holyToday.by[id] = { ...c, to: Math.max(c.from, Math.min(c.to, st.t)) };
}
// The working hours claimed of pawn id today: [those still to come, all that count against its day]. One that never went owes nothing for
// the hours gone by.
function today(st: State, id: number, day: number): [number, number] {
  const c = claimOf(st, id, day);
  if (!c) return [0, 0];
  const ahead = working(Math.max(c.from, st.t), c.to, c.from);
  return [ahead, c.went ? working(c.from, c.to) : ahead];
}
export type { HolyClaim, HolyDay };
const X_PAGE = ['setAside', 'claimOf', 'around'] as const;
export {
  X_PAGE as PAGE,
  setAside,
  isBound,
  comes,
  hoursOf,
  plan,
  claims,
  byWeek,
  lay,
  claimOf,
  around,
  went,
  left,
  today,
};

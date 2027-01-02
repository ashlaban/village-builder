// @sys sim/worn [agency]: being worn out (Kim, 2 Jan 2027): the hours a pawn has worked a day of late, what they take from its work, and the
//   days it is off work: the rest planned for it (the verb `rest`, sim/resting) and its own wedding (sim/unwed)
import type { Agent, Pawn, State } from '../types.ts';
import { DAY, TICKS } from './rules.ts';
import { on } from './events.ts';
import { workedOf } from './legs.ts';
import { weddingDay } from './unwed.ts';
declare module '../types.ts' {
  interface Pawn {
    worn?: { hours: number; today: number; off: number[] };
  }
}
// @state pawn.worn: absent until the pawn's first work or first planned rest, else {hours (the hours it has worked a day of late: a mean that
//   each midnight moves 1/WORN.days of the way to the day just ended), today (hours worked since midnight, booked as each leg of work ends),
//   off (the game days it is to rest, ascending, today's the first; one past is dropped at midnight)}. Written only here; plain data, saved.

// @tunable WORN: being worn out (Proposed, 2 Jan 2027). days: game days, how far back "of late" reaches; from: hours a day of late above
//   which a pawn is worn; slow: how much longer its work takes for each hour beyond; bad: hours a day of late from which it is badly worn.
// No cap is needed: a day holds only so many hours, and the mean never passes the longest of them.
const WORN = { days: 8, from: 10, slow: 0.2, bad: 11 };

const ofLate = (p: Pawn) => p.worn?.hours ?? 0;
// The share of its work pawn p loses to being worn out, 0 when it is not (sim/work rateOf)
const slowed = (p: Pawn) =>
  p.worn === undefined ? 0 : 1 - 1 / (1 + WORN.slow * Math.max(0, p.worn.hours - WORN.from));
// How worn pawn id is, for its plan and the page: null when it is not, else {level (1 worn, 2 badly worn), slower (the share of its work
// lost), hours (worked a day of late)}
function wornOf(st: State, id: number) {
  const p = st.pawns[id],
    hours = ofLate(p);
  return hours > WORN.from ? { level: hours >= WORN.bad ? 2 : 1, slower: slowed(p), hours } : null;
}
// The rest days planned for pawn id, today's among them, ascending
const restDays = (st: State, id: number): readonly number[] => st.pawns[id].worn?.off ?? [];
const today = (st: State) => Math.floor(st.t / DAY);
const restsToday = (st: State, id: number) => restDays(st, id).includes(today(st));
// Whether pawn id does no work on game day `day`: a rest planned for it, or its own wedding
const dayOff = (st: State, id: number, day = today(st)) => restDays(st, id).includes(day) || weddingDay(st, id) === day;
// Its days off still to come, today's among them, ascending, each {day, kind}: what the plans show of them (sim/ahead)
function daysOff(st: State, id: number): { day: number; kind: 'rest' | 'wedding' }[] {
  const wed = weddingDay(st, id),
    out: { day: number; kind: 'rest' | 'wedding' }[] = restDays(st, id)
      .filter((day) => day >= today(st) && day !== wed)
      .map((day) => ({ day, kind: 'rest' }));
  if (wed !== null) out.push({ day: wed, kind: 'wedding' });
  return out.sort((a, b) => a.day - b.day);
}
const fresh = () => ({ hours: 0, today: 0, off: [] as number[] });
// Pawn id is to rest on game day `day`, or no longer (sim/resting)
function setRest(st: State, id: number, day: number, off: boolean) {
  const p = st.pawns[id];
  p.worn ??= fresh();
  const w = p.worn;
  w.off = off ? [...new Set([...w.off, day])].sort((a, b) => a - b) : w.off.filter((d) => d !== day);
}
// A leg of work has ended, its walk included (l.by: whoever opened it, as sim/levies books it; its own time has none): hours worked
on('legOver', 'sim/worn', (st: State, a: Agent) => {
  const h = workedOf(st, a, st.tick - (st.tick % (DAY * TICKS))),
    p = st.pawns[a.id];
  if (!(h > 0)) return;
  p.worn ??= fresh();
  p.worn.today += h;
});
// At midnight (sim/clock): the day just ended is taken into the hours of late, a leg of work still under way with it up to now, and the
// rest days past are dropped
function wornDay(st: State) {
  const d = today(st);
  for (const id of st.living ?? []) {
    const p = st.pawns[id],
      a = st.agents[id],
      on = a ? workedOf(st, a, st.tick - DAY * TICKS) : 0;
    if (on > 0) p.worn ??= fresh();
    const w = p.worn;
    if (w === undefined) continue;
    w.today += on;
    w.hours += (w.today - w.hours) / WORN.days;
    w.today = 0;
    if (w.off.length && w.off[0] < d) w.off = w.off.filter((x) => x >= d);
  }
}
export { WORN, slowed, wornOf, restDays, restsToday, dayOff, daysOff, setRest, wornDay };

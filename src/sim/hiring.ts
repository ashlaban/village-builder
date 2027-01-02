// @sys sim/hiring [agency]: the morning's hiring off the notice board (design.md section 7, Grain buys hours): each hand goes where it is paid best
import type { State, Household } from '../types.ts';
import * as VB from '../vb.ts';
import * as Board from './board.ts';
import type { Hand, Hiring, Work, WorkKind } from './board.ts';
import * as Hands from './hands.ts';
import * as Builders from './builders.ts';
import * as Ahead from './hireahead.ts';
import * as Stores from './stores.ts';
import { keptOf } from './hunger.ts';
import { hourWorth } from './levies.ts';
import { isOpen } from './kinds.ts';
import { doneOf } from './work.ts';
import { finish } from './rests.ts';
import type { Rests } from './rests.ts';
// Every household that pays for work today has it on the board (sim/board): its field work it cannot do in time (below), its building
// (sim/builders), its everyday work (sim/daywork). A hand reads them all and goes to the one that leaves it most over what its hours, the
// walk among them, are worth at home; the hirer takes the one it wants most of those who come. Those turned away look again, until nobody
// comes. So a wage below a neighbour's gets no hands while the neighbour still takes some.

interface FieldWork extends Work {
  hours: number;
}
// The field work open for household hh's hands (a job it may lend to: sim/hands fieldKind), and the hours left of it
function fieldWork(st: State, hh: Household) {
  const by = new Map<string, number>();
  for (const j of st.jobsBy.get(`household:${hh.id}`) || [])
    if (Hands.fieldKind(j.kind) && isOpen(st, j))
      by.set(j.kind, (by.get(j.kind) ?? 0) + (j.hours ?? 0) - doneOf(st, j));
  return by;
}
// A head whose field work would not be done in time, and whose asks were not answered in full, pays for the rest (Hands.askFor), above its
// floor of grain; to those who work for grain, at the wage of any other work.
const field: Hiring<FieldWork> = {
  offer(st, hh) {
    const short = Hands.unmet(st, hh);
    if (short < Hands.HANDS.least) return null;
    const had = Hands.promised(st, hh, 'field'),
      most = Hands.HANDS.hires - had.taken,
      spare = Stores.grainOf(hh) - keptOf(st, hh) - had.wage;
    if (most <= 0 || spare < Hands.projectWage(Hands.HANDS.least, Hands.CUSTOM)) return null;
    return { most, spare, hours: short };
  },
  hands: (st, hh, w) => Builders.handsFor(st, hh, undefined, w.hours),
  forPawn(st, hh, w, id, left) {
    const open = fieldWork(st, hh);
    if (!open.size) return null;
    return {
      kinds: [...open].sort((x, y) => y[1] - x[1]).map(([k]) => k),
      hours: Builders.hoursFor(left, w.hours),
      rate: Hands.projectRate(st, hh),
    };
  },
};
Board.hires('field', field);

VB.counter('noticesPut', 'Notices of paid work on the board as the morning hiring begins (sim/hiring)');
VB.counter('hireRounds', 'Rounds of the morning hiring, each hand going to the notice that pays it best (sim/hiring)');
interface Notice {
  hh: Household;
  kind: WorkKind;
  H: Hiring;
  hands: Hand[]; // who would come, the hirer's choice first, whose wage it can pay
  ask: Hand[]; // those of them who come only with their head's yes, a day ahead (sim/hireahead)
}
const noticesOf = (st: State, hh: Household): Notice[] =>
  Board.work(st, hh).map(({ kind, w, H }) => {
    const come = H.hands(st, hh, w).filter((h) => Hands.projectWage(h.hours, h.rate) <= w.spare);
    return {
      hh,
      kind,
      H,
      hands: come.filter((h) => !Ahead.asksFirst(st, h.id)),
      ask: come.filter((h) => Ahead.asksFirst(st, h.id)),
    };
  });
// The hands of households `of` (all, by their ids) are hired for the day, off the board, those promised for it first; who is still short then
// asks the heads of farms planned by hand for the next
const hireAll = (st: State, of?: readonly number[]) => finish(hireSteps(st, of));
// The same, a rest after each household's notices and each round of the hiring (sim/rests).
function* hireSteps(st: State, of: readonly number[] = st.liveHouseholds ?? []): Rests {
  Ahead.sendPromised(st, (hh) => [...fieldWork(st, hh).values()].reduce((n, h) => n + h, 0));
  const by = new Map<number, Notice[]>();
  for (const id of [...of].sort((x, y) => x - y)) {
    const N = st.households[id].dissolved ? [] : noticesOf(st, st.households[id]);
    if (N.length) by.set(id, N);
    VB.count.noticesPut += N.length;
    yield;
  }
  const worths = new Map<number, number>(); // an hour's worth at home, by household
  const worthOf = (id: number) => {
    const home = st.pawns[id].household!;
    let w = worths.get(home);
    if (w === undefined) worths.set(home, (w = hourWorth(st, st.households[home])));
    return w;
  };
  const gone = new Set<number>(); // the households one of whose hands is hired: the others may be needed at home now
  const comes = (n: Notice, id: number) =>
    !Hands.lentToday(st, id) && (!gone.has(st.pawns[id].household!) || (n.H.still?.(st, id) ?? true));
  while (by.size) {
    VB.count.hireRounds++;
    // where each hand goes: what the day there leaves it over the same hours at home
    const goes = new Map<number, { n: Notice; gain: number }>();
    for (const N of by.values())
      for (const n of N)
        for (const h of n.hands) {
          const gain = h.rate * h.hours - worthOf(h.id) * (h.hours + h.walk),
            had = goes.get(h.id);
          if (!had || gain > had.gain) goes.set(h.id, { n, gain });
        }
    if (!goes.size) break;
    // each hirer takes one of those who came, then says anew what it still pays for: one purse for all its work
    for (const [id, N] of by) {
      const n = N.find((x) => x.hands.some((h) => goes.get(h.id)?.n === x)),
        h = n?.hands.find((x) => goes.get(x.id)?.n === n);
      if (!n || !h || !comes(n, h.id)) continue;
      const hh = n.hh;
      Hands.hireFor(st, hh, n.kind, h.id, h.hours, h.rate);
      gone.add(st.pawns[h.id].household!);
      const left = noticesOf(st, hh);
      if (left.length) by.set(id, left);
      else by.delete(id);
      yield;
    }
    for (const N of by.values()) for (const n of N) n.hands = n.hands.filter((h) => comes(n, h.id));
  }
  for (const N of by.values()) {
    const n = N.find((x) => x.ask.length);
    if (n) Ahead.ask(st, n.hh, n.kind, n.ask);
  }
}
export { hireAll, hireSteps };

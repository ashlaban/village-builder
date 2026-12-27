// @sys sim/daywork [agency]: who a head hires by the day for its household's everyday work (design.md section 7, Grain buys hours)
import type { State, Household, Job } from '../types.ts';
import * as VB from '../vb.ts';
import { KINDS, isOpen } from './kinds.ts';
import { doneOf } from './work.ts';
import { windowEnd } from './windows.ts';
import type { Cal } from './rules.ts';
import { cal } from './rules.ts';
import * as Stores from './stores.ts';
import * as Spare from './spare.ts';
import * as Hands from './hands.ts';
import * as Builders from './builders.ts';
import * as Board from './board.ts';
import type { Hand, Hiring } from './board.ts';
import { does } from './fit.ts';
import { unplanned, notLivingWhy } from './records.ts';
import { register } from './commands.ts';
import { yearlyRations } from './fieldplans.ts';
import { hourWorth } from './levies.ts';
import { everyday } from './eligibility.ts';
// A head with grain beyond what it keeps for years pays a neighbour who has less for a day of its household's work: spinning, grinding,
// tending the animals, the fields (sim/eligibility everyday). So a rich farm turns grain that would rot into hours, and the neighbour
// lives by other work than its own fields. The purse, the wage and the day's lending are sim/hands'; who is in reach, sim/builders'.

VB.counter(
  'dayworkWeighed',
  'Hands weighed by a head hiring for everyday work, at the morning allotment (sim/daywork)',
);
// @tunable DAYWORK (Proposed, 27 Dec 2026): `most`, the hands a household hires a morning; `need`, what each year of its need a neighbour
//   lacks to SPARE.easeYears counts for it, against the share of its day the walk takes: the poorer is asked before the nearer.
//   `own`, the share of its hands' working hours a household is reckoned to give its own dated work (heldBack), the rest going to its walks,
//   meals and chores.
const DAYWORK = Object.freeze({ most: 2, need: 0.1, own: 0.5 });
// The everyday work household hh has open today beyond the task each member is called to first (sim/day startDay): the hours left of each task.
// One hand's work that a member begins the day with is not there for another.
function openWork(st: State, hh: Household) {
  const day = st.plans.households.get(hh.id)?.day,
    first = new Set<string>(),
    by = new Map<Job, number>();
  for (const id in day?.lists) {
    const i = (day.hours[id] ?? []).findIndex((h) => h > 0);
    if (i >= 0) first.add(day.lists[id][i]);
  }
  for (const j of st.jobsBy.get(`household:${hh.id}`) || []) {
    const K = KINDS[j.kind];
    if (!everyday(j.kind) || !isOpen(st, j) || (K.hands === 1 && first.has(j.key))) continue;
    by.set(j, (j.hours ?? K.hours) - doneOf(st, j));
  }
  return by;
}
// The tasks of `work` that are pawn id's to do (sim/fit does: a man spins no wool), with their hours
const doable = (st: State, id: number, work: Map<Job, number>) => [...work].filter(([j]) => does(st, st.pawns[id], j));
const hoursOf = (work: Iterable<[Job, number]>) => {
  let n = 0;
  for (const [, h] of work) n += h;
  return n;
};
// The hands household hh keeps at home for its own work with a last day (sim/windows windowEnd: its sowing, haymaking, reaping, the slaughter
// before its hay is out), taken in the order those days come: as many as do it in time. Without it both hands of a small farm worked for
// neighbours day after day while its hay went uncut and its animals starved before the slaughter (27 Dec 2026).
function heldBack(st: State, hh: Household, c: Cal) {
  const rows: [number, number][] = [];
  for (const j of st.jobsBy.get(`household:${hh.id}`) || []) {
    const end = isOpen(st, j) ? windowEnd(st, j, c) : null;
    if (end !== null) rows.push([end, (j.hours ?? KINDS[j.kind].hours) - doneOf(st, j)]);
  }
  rows.sort((x, y) => x[0] - y[0]);
  let need = 0,
    hands = 0;
  for (const [end, left] of rows) {
    need += left;
    hands = Math.max(hands, need / (DAYWORK.own * Math.max(1, Hands.hoursTo(st, c, end))));
  }
  return Math.ceil(hands);
}
// The hands household o can let go for the day now, each with the hours it has: those its own dated work does not keep at home
function letGo(st: State, o: Household) {
  const home = Hands.spareOf(st, o, true),
    free = home.length && home.length - heldBack(st, o, cal(st.t));
  return home.slice(0, Math.max(0, free));
}
// The neighbours who would come today for `work`, best first: grown hands of households that keep no such grain themselves, for whom the
// wage beats what the hours, the walk among them, are worth at home (sim/levies hourWorth).
function handsFor(st: State, hh: Household, work: Map<Job, number>) {
  const rate = Hands.projectRate(st, hh),
    out: Hand[] = [];
  for (const { o, walk, left } of Builders.neighbours(st, hh)) {
    if (Spare.spare(st, o, 'ease') > 0) continue;
    const worth = hourWorth(st, o),
      lacks = Math.max(0, Spare.SPARE.easeYears - Stores.grainOf(o) / Math.max(1, yearlyRations(st, o)));
    for (const [id, whole] of letGo(st, o)) {
      VB.count.dayworkWeighed++;
      const hours = Math.floor(Math.min(whole - walk, left, hoursOf(doable(st, id, work))));
      if (hours < Hands.HANDS.least || rate * hours < worth * (hours + walk)) continue;
      out.push({ id, hours, walk, rate, gain: hours / (hours + walk) + DAYWORK.need * lacks });
    }
  }
  return out.sort((x, y) => y.gain - x.gain || y.hours - x.hours || x.id - y.id);
}
// What household hh would hire for today: its open everyday work, the hands it still takes and the rations it has for their wages (sim/spare
// `ease`, less the wages promised already), or null when it hires nobody. A head planned by its controller hires while it has said to (the verb
// hireDaywork). Read by its own morning's hire and by one who looks for work (sim/notices).
function offer(st: State, hh: Household) {
  if (hh.holder === null || hh.farmstead === null || (unplanned(st, hh.holder) && !hh.daywork)) return null;
  const had = Hands.promised(st, hh, 'daily'),
    most = DAYWORK.most - had.taken,
    spare = Spare.spare(st, hh, 'ease') - had.wage;
  if (most <= 0 || spare < Hands.projectWage(Hands.HANDS.least, Hands.CUSTOM)) return null;
  let work = openWork(st, hh);
  for (const [id, hours] of had.left) work = lessened(work, doable(st, id, work), hours);
  return hoursOf(work) < Hands.HANDS.least ? null : { work, most, spare };
}
// `work` as a hand who does `hours` of it leaves it, its own tasks `mine` taken in their order
function lessened(work: Map<Job, number>, mine: [Job, number][], hours: number) {
  const out = new Map(work);
  let rest = hours;
  for (const [j, left] of mine) {
    const took = Math.min(rest, left);
    out.set(j, left - took);
    rest -= took;
  }
  return out;
}
const daily: Hiring<NonNullable<ReturnType<typeof offer>>> = {
  offer,
  hands: (st, hh, w) => handsFor(st, hh, w.work),
  still: (st, id) => letGo(st, st.households[st.pawns[id].household!]).some(([x]) => x === id),
  forPawn(st, hh, w, id, left) {
    const mine = doable(st, id, w.work),
      by = new Map<string, number>();
    for (const [j, h] of mine) if (h > 0) by.set(j.kind, (by.get(j.kind) ?? 0) + h);
    return {
      kinds: [...by].sort((x, y) => y[1] - x[1]).map(([k]) => k),
      hours: Math.floor(Math.min(left, hoursOf(mine))),
      rate: Hands.projectRate(st, hh),
    };
  },
};
Board.hires('daily', daily);
// ---- the verb: a head says whether neighbours are hired for the household's everyday work ----
declare module '../types.ts' {
  interface Household {
    daywork?: boolean;
  }
  interface VerbArgs {
    hireDaywork: { on: boolean };
  }
}
// @state household.daywork: true while its head has said that neighbours are hired each morning for the household's everyday work (the verb
//   hireDaywork; Proposed, 27 Dec 2026); absent otherwise. Read only for a head planned by its controller: any other hires by its own rule
//   (hire). Written only here.
// @notstock household.daywork: a choice
register('hireDaywork', {
  name: 'Hire hands by the day',
  does: 'Say whether neighbours are hired each morning for the everyday work of the household.',
  check: (st: State, c) => {
    const why = notLivingWhy(st, c.actor);
    if (why) return why;
    const hh = st.households[c.target];
    if (!hh || hh.dissolved || hh.holder !== c.actor) return 'only the head of the household hires for it';
    return typeof c.args?.on === 'boolean' ? null : 'say whether to hire (on)';
  },
  run: (st: State, c) => {
    st.households[c.target].daywork = c.args.on || undefined;
  },
});
export { DAYWORK, handsFor, heldBack, openWork, offer };

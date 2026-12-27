// @sys sim/notices [agency]: the notice board: the paid work a pawn could take today, and taking it (design.md section 7, Grain buys hours)
import type { State, Household } from '../types.ts';
import * as VB from '../vb.ts';
import { DAY, WORK } from './rules.ts';
import * as Hand from './hand.ts';
import { release } from './agents.ts';
import * as Skills from './skills.ts';
import { planning } from './steps.ts';
import * as Days from './days.ts';
import * as Hands from './hands.ts';
import * as Builders from './builders.ts';
import * as Daywork from './daywork.ts';
import { dealsWith } from './asks.ts';
import { atLeast } from './ages.ts';
import { illNow } from './deaths.ts';
import { notLivingWhy } from './records.ts';
import { register } from './commands.ts';
// The heads who hire choose their hands each morning (sim/builders, sim/daywork). A pawn on its own plan is asked by nobody: it looks for
// itself. What it is offered is what the head would hire for by its own rule, at the same wage and from the same purse; whether the wage is
// worth its day is for the pawn to say. Nothing is kept: a notice is a reading of the household as it stands.

// A household's offer of paid work today, as pawn id would take it
export interface Notice {
  household: number; // who hires
  work: 'daily' | 'project'; // its everyday work (sim/daywork), or what it builds (sim/builders)
  kinds: string[]; // the kinds of work there are, most hours first
  hours: number; // the hours it is hired for
  walk: number; // the hours of the walk there and back, unpaid
  rate: number; // the rations an hour
  wage: number; // the rations for all the hours
}
VB.counter('noticesRead', 'Households read for paid work by a pawn looking for it (sim/notices)');
const hoursLeft = (st: State) => Math.max(0, WORK[1] - Math.max(WORK[0], st.t % DAY));
// Why pawn id can take no paid work now, wherever it is; or null
function lookWhy(st: State, id: number) {
  const why = notLivingWhy(st, id);
  if (why) return why;
  const p = st.pawns[id],
    hh = p.household === null ? null : st.households[p.household];
  if (!atLeast(st, p, 'youth')) return 'too young to hire out';
  if (!hh || hh.dissolved || hh.farmstead === null) return 'only one of a farm hires out by the day';
  if (illNow(st, id)) return 'ill in bed';
  if (Hands.on(st, id) !== null) return 'already at work for another farm today';
  if (Hands.lentToday(st, id)) return 'has worked for another farm today'; // one job a day, as for any hand (sim/hands spareOf)
  if (st.agents[id].away !== undefined) return 'away from home';
  if (Days.on(st, id) !== null) return 'owes the day to another';
  if (hoursLeft(st) < Hands.HANDS.least) return "the day's work is nearly over";
  return null;
}
// What household o would hire pawn id for today, its walk there and back `walk` hours, `left` hours of the working day after it
function offersOf(st: State, id: number, o: Household, walk: number, left: number) {
  const out: Notice[] = [],
    add = (work: Notice['work'], kinds: string[], hours: number, rate: number, spare: number) => {
      const wage = Hands.projectWage(hours, rate);
      if (hours >= Hands.HANDS.least && wage <= spare)
        out.push({ household: o.id, work, kinds, hours, walk, rate, wage });
    };
  const built = Builders.offer(st, o);
  if (built && !(built.least && built.craft && Skills.level(st, id, built.craft) < built.least)) {
    const done = Builders.speedAt(st, id, built.craft) / Builders.ownSpeed(st, o, built.craft);
    add(
      'project',
      [built.kind],
      Builders.hoursFor(left, built.hours),
      Hands.projectRate(st, o, done, Hands.CUSTOM),
      built.spare,
    );
  }
  const daily = Daywork.offer(st, o);
  if (daily) {
    const mine = Daywork.doable(st, id, daily.work),
      by = new Map<string, number>();
    for (const [j, h] of mine) if (h > 0) by.set(j.kind, (by.get(j.kind) ?? 0) + h);
    add(
      'daily',
      [...by].sort((x, y) => y[1] - x[1]).map(([k]) => k),
      Math.floor(Math.min(left, Daywork.hoursOf(mine))),
      Hands.projectRate(st, o),
      daily.spare,
    );
  }
  return out;
}
// The paid work pawn id could take now, in the villages its household deals with, the best pay for the hours worked and walked first
function notices(st: State, id: number): Notice[] {
  if (lookWhy(st, id)) return [];
  const hh = st.households[st.pawns[id].household!],
    home = st.farmsteads[hh.farmstead!].village,
    out: Notice[] = [];
  for (const { o, walk, left } of Builders.neighbours(st, hh)) {
    VB.count.noticesRead++;
    // its day is planned, and its head has asked those it would (sim/plandays); it deals with this village too
    const made = st.plans.households.get(o.id)?.day?.made;
    if (made === undefined || Math.floor(made / DAY) !== Math.floor(st.t / DAY)) continue;
    if (st.farmsteads[o.farmstead!].village !== home && !dealsWith(st, o).includes(home)) continue;
    out.push(...offersOf(st, id, o, walk, left));
  }
  const pay = (n: Notice) => n.wage / (n.hours + n.walk);
  return out.sort((x, y) => pay(y) - pay(x) || y.hours - x.hours || x.household - y.household);
}
// ---- the verbs: a pawn takes the work, or goes home from it ----
declare module '../types.ts' {
  interface VerbArgs {
    takeHire: { work: 'daily' | 'project' };
    leaveHire: Record<string, never>;
  }
}
const offered = (st: State, id: number, household: number, work: unknown) =>
  notices(st, id).find((n) => n.household === household && n.work === work);
register('takeHire', {
  name: 'Work for pay',
  does: 'Work for another farm today, for a wage in grain.',
  check: (st: State, c) => {
    const why = lookWhy(st, c.actor);
    if (why) return why;
    return offered(st, c.actor, c.target, c.args?.work) ? null : 'that farm has no such work to pay for now';
  },
  run: (st: State, c) => {
    const n = offered(st, c.actor, c.target, c.args.work)!;
    const a = st.agents[c.actor],
      by = st.pawns[c.actor].control;
    if (by && !by.auto) planning(st, c.actor); // one on its own plan is sent to it by its plan's feeder (sim/controller feed)
    if (a.job && !(Hand.held(a) > 0)) release(st, a); // the work in hand is left for it, but a load on its way is brought in first
    Hands.hireFor(st, st.households[n.household], n.work, c.actor, n.hours, n.rate);
  },
});
register('leaveHire', {
  name: 'Leave the paid work',
  does: 'Leave the work for another farm, paid for the hours done.',
  check: (st: State, c) => (Hands.hired(st, c.actor) ? null : 'not hired by another farm today'),
  run: (st: State, c) => Hands.leave(st, c.actor),
});
// The paid work pawn id is at today, or null (the page asks here for all of the board)
const hireOf = Hands.hireOf;
// PAGE: what it gives the page through the Sim facade (src/sim.ts joins the lists, VB-1944)
const X_PAGE = ['notices', 'lookWhy', 'hireOf'] as const;
export { notices, lookWhy, hireOf, X_PAGE as PAGE };

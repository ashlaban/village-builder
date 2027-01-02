// @sys sim/resting [agency]: a day of rest as a planned thing (Kim, 2 Jan 2027: being worn out, "with a rest you plan"): the verb `rest`, for the
//   pawn itself and for its household's head, and the rule by which a head that plans for itself rests its worn people
import type { Household, State, VerbArgs } from '../types.ts';
import type { Cal } from './rules.ts';
import * as VB from '../vb.ts';
import { DAY, YEAR_DAYS } from './rules.ts';
import { register, issue } from './commands.ts';
import { fullName, holdingOf, notLivingWhy, unplanned } from './records.ts';
import { isHand } from './ages.ts';
import { illNow } from './deaths.ts';
import { doyOf, windowEnd } from './windows.ts';
import * as Hand from './hand.ts';
import { release } from './agents.ts';
import { promisedOf } from './hireahead.ts';
import { byHand } from './steps.ts';
import * as Days from './days.ts';
import * as Hands from './hands.ts';
import * as Obligations from './obligations.ts';
import { wornOf, restDays, restsToday, setRest } from './worn.ts';
import { weddingDay } from './unwed.ts';

// @tunable REST: a head's own rule (Proposed, 2 Jan 2027). clear: game days; while work of the farm must be done within as many, nobody is
//   rested. A day of rest costs a day's work and is won back over about the week after (sim/worn WORN), so it pays unless the work ends first.
const REST = { clear: 4 };

const today = (st: State) => Math.floor(st.t / DAY);
// Why pawn id cannot rest on game day `day`, or null: its day is another farm's, or its household's lord's
function takenWhy(st: State, id: number, day: number) {
  const hid = st.pawns[id].household,
    name = fullName(st.pawns[id]);
  if (promisedOf(st, id).some((x) => x.day === day)) return `${name} is promised to another farm that day`;
  if (day === today(st) && (Days.on(st, id) !== null || Hands.on(st, id) !== null))
    return `${name} works for others today`;
  if (hid !== null)
    for (const o of Obligations.due(st, { type: 'household', id: hid }, 'debtor', 'days'))
      if (o.named.some((e) => e.pawn === id && e.day === day)) return `${name} owes that day's work`;
  return weddingDay(st, id) === day ? `${name} is off work that day already` : null;
}
declare module '../types.ts' {
  interface VerbArgs {
    rest: { day: number; off?: boolean };
  }
}
// rest({day, off}): pawn `target` does no work on game day `day`, whole, or is to work after all (off). Given by the pawn itself or the head of
// its household. Begun today, it lets its task go (which keeps its progress) and goes
// home, once a load in hand is brought in.
register('rest', {
  name: 'Rest',
  does: 'Keep a day free of work, to get over being worn out.',
  sources: ['player', 'pawn'],
  check: (st: State, c) => {
    const id = c.target,
      g = (c.args || {}) as VerbArgs['rest'];
    if (!Number.isInteger(id) || !st.pawns[id]) return 'rest is for a pawn';
    const why = notLivingWhy(st, c.actor) || notLivingWhy(st, id);
    if (why) return why;
    const hid = st.pawns[id].household;
    if (c.actor !== id && (hid === null || holdingOf(st, c.actor)?.id !== hid))
      return 'a rest is given by the pawn itself or the head of its household';
    if (!Number.isInteger(g.day) || g.day < today(st) || g.day >= today(st) + YEAR_DAYS)
      return 'a rest is for a day within the year';
    if (g.off) return restDays(st, id).includes(g.day) ? null : 'no rest is planned that day';
    return restDays(st, id).includes(g.day) ? 'it rests that day already' : takenWhy(st, id, g.day);
  },
  run: (st: State, c) => {
    const id = c.target,
      g = c.args as VerbArgs['rest'],
      a = st.agents[id];
    setRest(st, id, g.day, !g.off);
    if (g.off || g.day !== today(st) || !a || a.away !== undefined) return;
    // home, a load in hand brought to its store first (the verb goHome); one at home already lets its task go
    const gone = a.occasion === null && issue(st, { actor: id, verb: 'goHome', source: 'planner' }) === true;
    if (!gone && a.job && !(Hand.held(a) > 0)) release(st, a);
  },
});
VB.counter('restsGiven', 'Days of rest a head gave its worn people by its own rule (sim/resting)');
// Whether work of household hh must be done within REST.clear game days: an open job whose window closes by then (sim/windows)
function presses(st: State, hh: Household, c: Cal) {
  for (const j of st.jobsBy.get(`household:${hh.id}`) || []) {
    const end = windowEnd(st, j, c);
    if (end !== null && end - doyOf(c) < REST.clear) return true;
  }
  return false;
}
// Each midnight, before the day is allotted (sim/clock): in each household whose head plans it itself, those worn out rest today, the most
// worn first and at most half the hands, so that the animals and the fire are seen to; nobody while work presses, nor one still out with a load at midnight.
function restsOfDay(st: State, c: Cal) {
  for (const hid of st.liveHouseholds ?? []) {
    const hh = st.households[hid];
    if (hh.holder === null || byHand(st, hid)) continue;
    const hands = hh.members.filter(
        (id) => isHand(st, st.pawns[id]) && st.agents[id]?.away === undefined && !illNow(st, id),
      ),
      worn = hands.filter(
        (id) => wornOf(st, id) !== null && !restsToday(st, id) && !unplanned(st, id) && !st.agents[id].job,
      );
    if (!worn.length || presses(st, hh, c)) continue;
    worn.sort((a, b) => wornOf(st, b)!.hours - wornOf(st, a)!.hours || a - b);
    let n = Math.max(1, Math.floor(hands.length / 2)) - hands.filter((id) => restsToday(st, id)).length;
    for (const id of worn) {
      if (n <= 0) break;
      if (
        issue(st, { actor: hh.holder, verb: 'rest', target: id, args: { day: today(st) }, source: 'pawn' }) === true
      ) {
        VB.count.restsGiven++;
        n--;
      }
    }
  }
}
// What the page may ask before it offers a rest: why pawn `id` cannot rest on `day`, or null
const restWhy = (st: State, id: number, day: number) => takenWhy(st, id, day);
// PAGE: what it gives the page through the Sim facade (src/sim.ts joins the lists, VB-1944)
const X_PAGE = ['restWhy'] as const;
export { REST, restsOfDay, restWhy, X_PAGE as PAGE };

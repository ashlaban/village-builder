// @sys sim/journeyplan [agency]: a journey planned for a later day, as a dated task of the household's plan (Kim, 25 Dec 2026: "yes to all":
//   a journey is a task of the plan, as a gift and a loan are). One rule for every kind: it stands in the plan with the one who goes
//   named, sets out at 6:00 of its day (or at the hour the player set it to), waits up to JOURNEY.wait days while the goer is away, and is
//   called off with a word in the goer's life when it cannot be made; until it sets out it may be moved, given to another or removed like
//   any task; and the goer is sent on no other errand in the day before it (sim/gifts haulerOf). A kind (journey) says only who may go,
//   what the way takes, and how it sets out.
import type { GoalKind, GoalStep } from './kinds.ts';
import type { Household, PawnTask, RecordStep, State } from '../types.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import * as VB from '../vb.ts';
import { DAY, WORK, setsOut } from './rules.ts';
import { fullName, personEvent } from './records.ts';
import * as Steps from './steps.ts';
import { goals } from './tasks.ts';

const JOURNEY = { wait: 4 }; // the game days a journey waits for a goer who is away (Kim, 25 Dec 2026)

M_sim_eventkinds.eventKinds('sim/journeyplan', {
  journeyOff: { keep: 'short' }, // a planned journey was called off, and why
});
VB.counter(
  'journeysOff',
  'Planned journeys called off: they could not be made, or their goer stayed away (sim/journeyplan)',
);

/** A kind of planned journey, as its module declares it. */
export interface Journey {
  noun: string;
  name: string; // its name in the plan ('Selling trip')
  icon: string; // as a TileAct's (sim/kinds)
  each?: boolean; // one a goer, not one a household (a visit)
  any?: boolean; // another goes in place of a goer who cannot (goods to be fetched, which need no one in particular)
  off: string; // what is said of one called off ('Stayed at home and sold nothing')
  /** The game day it is put off to, whoever goes and wherever they are, or null (the village's gathering comes first) */
  later?(st: State, hh: Household, who: number, goal: PawnTask): number | null;
  /** Who goes when the plan names nobody (it was given to no one by hand), or -1 */
  goer(st: State, hh: Household, goal: PawnTask): number;
  /** The walking hours, there and back */
  hours(st: State, hh: Household, who: number, goal: PawnTask): number;
  /** Sets it out now with `who`, who is at home: null, or why it cannot be made (nothing is then written) */
  setOut(st: State, hh: Household, who: number, goal: PawnTask): string | null;
}
const JOURNEYS = new Map<string, Journey>();
const kindOf = (s: RecordStep) => JOURNEYS.get(s.what.goal.kind);
type Where = { hh: Household; task: PawnTask };

// Declares journey kind `name` of module `owner`: a goal kind of its own (sim/tasks), at `order`
function journey(owner: string, name: string, order: number, J: Journey) {
  JOURNEYS.set(name, J);
  const goal: GoalKind = {
    noun: J.noun,
    tileAct: { name: J.name, icon: J.icon, offer: J.name, done: J.noun },
    mark: null,
    kinds: [],
    which: ['gone'],
    journey: true,
    // planned by its own verb, which names what it carries: nothing stands at a bare tile, so none is offered there
    at: (st: State, hid: number, _tile: number, task): Where | null => {
      const hh = st.households[hid];
      return task && !hh.dissolved && hh.farmstead !== null ? { hh, task } : null;
    },
    none: () => `a ${J.noun} is planned by its own act`,
    why: () => null,
    // one step, its walk, from the hour it sets out
    steps: (st: State, hid: number, { hh, task }: Where): GoalStep[] => {
      const s = Steps.taskSteps(st, hid).find((x) => x.what.goal === task),
        who = s ? s.who[0] : hh.holder,
        h = who === undefined || who === null ? 0 : J.hours(st, hh, who, task);
      return [
        {
          kind: name,
          hours: 0,
          n: 1,
          from: s ? Steps.startsAt(s) : -Infinity,
          what: 'the morning it sets out',
          trip: { go: Number.isFinite(h) ? h : 0, lift: 0, back: 0 },
        },
      ];
    },
    gone: () => null, // it leaves the plan as it sets out, or as it is called off (journeysDue)
    deadline: () => null,
  };
  goals(owner, { [name]: [goal, order] });
}
// The journey of kind `name` in household hid's plan, `who` going (anyone, when not said), or null: at most one a kind, or one a goer
function stepOf(st: State, hid: number, name: string, who?: number): RecordStep | null {
  for (const s of Steps.taskSteps(st, hid))
    if (s.what.goal.kind === name && (who === undefined || s.who[0] === who)) return s;
  return null;
}
// What the journeys of kind `name` in household hid's plan are for: their goals
const journeyGoals = (st: State, hid: number, name: string): PawnTask[] =>
  Steps.taskSteps(st, hid)
    .map((s) => s.what.goal)
    .filter((g) => g.kind === name);
// Household hid's plan holds the journey `goal` ({kind, site, and its kind's own fields}) for game day `on` (the next
// morning, when not said or past), `who` going, in place of any of its kind (of the same goer, for a kind each has its own of); `mine`:
// planned by a head who plans by hand, so its own task, else the default author's
function planJourney(st: State, hid: number, who: number, goal: PawnTask, mine: boolean, on = 0) {
  callOff(st, hid, goal.kind, JOURNEYS.get(goal.kind)?.each ? who : undefined);
  const day = Math.floor(st.t / DAY),
    from = Math.max(on, day * DAY + WORK[0] >= st.t ? day : day + 1);
  if (mine) Steps.addTask(st, { type: 'household', id: hid }, goal, Infinity, { from }, [who]);
  else Object.assign(Steps.headTask(st, hid, goal, 'journey'), { from, who: [who] });
}
// The journey of kind `name` (and goer `who`, when said) leaves household hid's plan, if there is one: whether there was
function callOff(st: State, hid: number, name: string, who?: number) {
  const s = stepOf(st, hid, name, who);
  if (s) Steps.dropTaken(st, hid, s);
  return !!s;
}
// Whether pawn id is to set out on a journey within the day, or waits to: it goes on no other errand
function heldForJourney(st: State, id: number) {
  const hid = st.pawns[id].household;
  if (hid === null || st.households[hid].dissolved) return false;
  return Steps.taskSteps(st, hid).some(
    (s) => kindOf(s) !== undefined && s.who[0] === id && Steps.startsAt(s) - st.t < DAY,
  );
}
// Each hour of the working day (sim/clock): the journeys due set out, those at 6:00 or at the hour the player gave them; one whose goer
// is away waits for the next morning, at most JOURNEY.wait days from its day; one that cannot be made is called off.
function journeysDue(st: State) {
  const now = Math.floor(st.t),
    hour = now % DAY;
  if (!setsOut(st.t)) return;
  for (const hid of st.liveHouseholds ?? []) {
    for (const s of Steps.taskSteps(st, hid)) {
      const J = kindOf(s),
        at = Steps.startsAt(s);
      if (J && at < now + 1 && (hour === WORK[0] || Math.floor(at) === now)) dueNow(st, st.households[hid], s, J, at);
    }
  }
}
// Who makes the journey of step s now: the one the plan names, else J.goer's, who also goes for one who cannot where any may; or -1
function goerNow(st: State, hh: Household, s: RecordStep, J: Journey): number {
  if (!s.who.length) return J.goer(st, hh, s.what.goal);
  const who = s.who[0],
    p = st.pawns[who];
  if (!J.any || (p.alive && p.household === hh.id && st.agents[who].away === undefined)) return who;
  const other = J.goer(st, hh, s.what.goal);
  return other >= 0 ? other : who;
}
// The journey of step s, due since game hour `at`: out, put off, called off, or waiting on
function dueNow(st: State, hh: Household, s: RecordStep, J: Journey, at: number) {
  if (hh.farmstead === null) return; // the hour's tidy drops it (sim/controller)
  const who = goerNow(st, hh, s, J),
    p = who >= 0 ? st.pawns[who] : null;
  let why: string | null = null;
  const later = p && J.later ? J.later(st, hh, who, s.what.goal) : null;
  if (later !== null) return Steps.openFrom(s, later);
  if (p && (!p.alive || p.household !== hh.id))
    why = `${fullName(p)} ${p.alive ? 'is no longer of the household' : 'has died'}`;
  else if (!p || !st.agents[who] || st.agents[who].away !== undefined) {
    if (Math.floor(st.t / DAY) - Math.floor(at / DAY) < JOURNEY.wait) return;
    why = p ? `away from home for ${JOURNEY.wait} days` : 'nobody was free to go';
  } else why = J.setOut(st, hh, who, s.what.goal);
  Steps.dropTaken(st, hh.id, s);
  if (why === null) return;
  VB.count.journeysOff++;
  // told in the goer's life; in the head's, of one no longer there
  const of = p && p.alive && p.household === hh.id ? who : hh.holder;
  if (of !== null) personEvent(st, of, 'journeyOff', `${J.off}: ${why}`, { household: hh.id });
}
export { JOURNEY, journey, stepOf as journeyOf, journeyGoals, planJourney, callOff, heldForJourney, journeysDue };

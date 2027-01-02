// @sys sim/journeyplan [agency]: a journey planned for a later day, as a dated task of the household's plan (Kim, 25 Dec 2026: "yes to all":
//   a journey is a task of the plan, as a gift and a loan are). One rule for every kind: it stands in the plan with the one who goes
//   named, sets out at 6:00 of its day (or at the hour the player set it to), waits up to JOURNEY.wait days while the goer is away, and is
//   called off with a word in the goer's life when it cannot be made; until it sets out it may be moved, given to another or removed like
//   any task; and the goer is sent on no other errand in the day before it (sim/gifts haulerOf). A kind (journey) says only who may go,
//   what the way takes, and how it sets out. One made by several households together (a trading party) stands in the plan of each, and
//   sets out, waits or is called off as one.
import type { GoalKind, GoalStep } from './kinds.ts';
import * as Hand from './hand.ts';
import type { Household, PawnTask, RecordStep, State } from '../types.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import * as VB from '../vb.ts';
import { DAY, WORK, setsOut } from './rules.ts';
import { fullName, personEvent } from './records.ts';
import * as Steps from './steps.ts';
import { restsToday } from './worn.ts';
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
  any?: boolean; // another goes in place of a goer who cannot (goods to be fetched, which need no one in particular)
  /** Whether planned step s is this same journey, which a new one replaces (any of its kind in the household's plan, when not said) */
  same?(s: RecordStep, who: number, goal: PawnTask): boolean;
  off: string; // what is said of one called off ('Stayed at home and sold nothing')
  /** The game day it is put off to, whoever goes and wherever they are, or null (the village's gathering comes first) */
  later?(st: State, hh: Household, who: number, goal: PawnTask): number | null;
  /** Who goes when the plan names nobody (it was given to no one by hand), or -1; not asked of a shared one */
  goer?(st: State, hh: Household, goal: PawnTask): number;
  /** The walking hours, there and back */
  hours(st: State, hh: Household, who: number, goal: PawnTask): number;
  /** Sets it out now with `who`, who is at home: null, or why it cannot be made or waits (nothing is then written) */
  setOut?(st: State, hh: Household, who: number, goal: PawnTask): Outcome;
  /** A journey several households make together, in place of goer and setOut */
  shared?: {
    /** The households that have it in their plan, each its step */
    members(st: State, goal: PawnTask): Member[];
    /** Sets it out now for them all */
    setOut(st: State, goal: PawnTask): Outcome;
    /** Once it is out: null, or why household hh got nothing from it */
    missed(st: State, hh: Household, goal: PawnTask): string | null;
  };
}
export type Member = { hh: Household; s: RecordStep };
/** Of a journey due: null, it is out; why it cannot be made; or it waits for a goer, `away` why it is called off when it waited too long */
export type Outcome = null | string | { away: string };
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
// morning, when not said or past), `who` going (-1: nobody named), in place of the same one (Journey.same); `mine`:
// planned by a head who plans by hand, so its own task, else the default author's
function planJourney(st: State, hid: number, who: number, goal: PawnTask, mine: boolean, on = 0) {
  const same = JOURNEYS.get(goal.kind)?.same;
  for (const s of Steps.taskSteps(st, hid))
    if (s.what.goal.kind === goal.kind && (!same || same(s, who, goal))) Steps.dropTaken(st, hid, s);
  const day = Math.floor(st.t / DAY),
    from = Math.max(on, day * DAY + WORK[0] > st.t ? day : day + 1), // at 6:00 itself the day's journeys have set out
    hands = who < 0 ? [] : [who];
  if (mine) Steps.addTask(st, { type: 'household', id: hid }, goal, Infinity, { from }, hands);
  else Object.assign(Steps.headTask(st, hid, goal, 'journey'), { from, who: hands });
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
// @asks agent.fetching, st.occasions: their writers (sim/journeys, sim/occasions) load after the modules that ask
// Whether an occasion not yet over is held for pawn id (a wedding's couple, VB-276): it bears and fetches nothing until it is over
const heldFor = (st: State, id: number) => st.occasions.some((o) => o.for.includes(id));
// Whether pawn id carries its household's goods to the fair (sim/fair, a later module, gives the question at load; none before it)
let dealing: (st: State, id: number) => boolean = () => false;
const onDealing = (fn: (st: State, id: number) => boolean) => (dealing = fn);
// Whether pawn id may be sent on an errand for its household now: not away nor carrying a load; nor one an occasion is held for and not
// yet over (VB-276: a bride does not go for her dowry on the eve of her wedding), one fetching a child home (VB-1240: it would set out
// with the child left waiting), one about to set out on a journey planned (Kim, 25 Dec 2026), nor its dealer with the fair's load packed
// (sim/fair: the load set down on the way, no fair dealt)
function freeToGo(st: State, id: number) {
  const a = st.agents[id];
  if (a.away !== undefined || Hand.held(a) > 0 || a.fetching !== undefined) return false;
  return !heldFor(st, id) && !heldForJourney(st, id) && !dealing(st, id);
}
// Each hour (sim/clock): one whose goer has died or left the household is called off at once, however far off its day (a shared one, or one any may
// make: it names nobody). In the working day the journeys due set out, those at 6:00 or at the hour the player gave them; one whose goer
// is away waits for the next morning, at most JOURNEY.wait days from its day; one that cannot be made is called off.
function journeysDue(st: State) {
  const now = Math.floor(st.t),
    hour = now % DAY;
  const out = setsOut(st.t);
  for (const hid of st.liveHouseholds ?? []) {
    for (const s of Steps.taskSteps(st, hid)) {
      const J = kindOf(s),
        at = Steps.startsAt(s);
      if (!J) continue;
      const why = goneWhy(st, hid, s);
      if (why !== null && !J.shared && !J.any) {
        endIt(st, [{ hh: st.households[hid], s }], J, s.what.goal, why);
        continue;
      }
      if (why !== null) Steps.handStep(s, -1);
      if (out && at < now + 1 && (hour === WORK[0] || Math.floor(at) === now)) dueNow(st, st.households[hid], s, J, at);
    }
  }
}
// Who makes the journey of step s now: the one the plan names, else J.goer's, who also goes for one away or resting where any may; or -1
function goerNow(st: State, hh: Household, s: RecordStep, J: Journey): number {
  const named = s.who.length ? s.who[0] : -1,
    other =
      named < 0 || (J.any && (st.agents[named].away !== undefined || restsToday(st, named)))
        ? (J.goer?.(st, hh, s.what.goal) ?? -1)
        : -1;
  return other < 0 ? named : other;
}
// The journey of step s, due since game hour `at`: out, put off, called off, or waiting on
function dueNow(st: State, hh: Household, s: RecordStep, J: Journey, at: number) {
  if (hh.farmstead === null) return; // the hour's tidy drops it (sim/controller)
  const goal: PawnTask = s.what.goal,
    who = goerNow(st, hh, s, J),
    later = J.later ? J.later(st, hh, who, goal) : null;
  if (later !== null) return Steps.openFrom(s, later);
  if (!J.shared && who >= 0 && restsToday(st, who)) return; // a rest planned for its goer: it sets out the morning after
  const out = J.shared ? J.shared.setOut(st, goal) : alone(st, hh, who, J, goal);
  let why: string | null;
  if (out === null) why = null;
  else if (typeof out === 'string') why = out;
  else if (Math.floor(st.t / DAY) - Math.floor(at / DAY) < JOURNEY.wait) return;
  else why = out.away;
  endIt(st, J.shared ? J.shared.members(st, goal) : [{ hh, s }], J, goal, why);
}
// Why the one named in step s of household hid can no longer go at all, or null
function goneWhy(st: State, hid: number, s: RecordStep) {
  const p = s.who.length ? st.pawns[s.who[0]] : null;
  if (!p || (p.alive && p.household === hid)) return null;
  return `${fullName(p)} ${p.alive ? 'is no longer of the household' : 'has died'}`;
}
// A journey leaves the plans of its members: set out (why null), or called off, and each told why
function endIt(st: State, members: Member[], J: Journey, goal: PawnTask, why: string | null) {
  if (why !== null) {
    VB.count.journeysOff++;
  }
  for (const m of members) {
    Steps.dropTaken(st, m.hh.id, m.s);
    const no = why ?? (J.shared ? J.shared.missed(st, m.hh, goal) : null);
    if (no !== null) tellOff(st, m.hh, m.s.who[0] ?? -1, `${J.off}: ${no}`);
  }
}
// One household's own journey set out with `who`, when they are home
function alone(st: State, hh: Household, who: number, J: Journey, goal: PawnTask): Outcome {
  const p = who >= 0 ? st.pawns[who] : null;
  if (!p || !st.agents[who] || st.agents[who].away !== undefined)
    return { away: p ? `away from home for ${JOURNEY.wait} days` : 'nobody was free to go' };
  return J.setOut!(st, hh, who, goal);
}
// Why a journey was called off, told in the life of the one to go; in the head's, of one no longer there or never named
function tellOff(st: State, hh: Household, who: number, text: string) {
  const p = who >= 0 ? st.pawns[who] : null,
    of = p && p.alive && p.household === hh.id ? who : hh.holder;
  if (of !== null) personEvent(st, of, 'journeyOff', text, { household: hh.id });
}
export {
  JOURNEY,
  journey,
  stepOf as journeyOf,
  journeyGoals,
  planJourney,
  callOff,
  heldForJourney,
  heldFor,
  onDealing,
  freeToGo,
  journeysDue,
};

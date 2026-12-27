// @sys sim/sleepers [agency]: sleep for every pawn (VB-1645): the hours each owes (pawn.sleep), reckoned by SLEEP (sim/sleep) once an hour over
import type { State, VerbArgs } from '../types.ts';
import type { Cal } from './rules.ts';
import * as VB from '../vb.ts';
import { WORK, DAY, TICKS } from './rules.ts';
import { register, issue } from './commands.ts';
import { isLiving } from './records.ts';
import { SLEEP, AWAKE, tiredMood, tiredHealth } from './sleep.ts';
import { unbound, tileHere, bed } from './pose.ts';
import { release, free, goHome, idle, noWay } from './agents.ts';
import { controlOf } from './controller.ts';
import { restingOnRoad, waiting } from './standing.ts';
// The pawn fields this module owns, declared beside their code (the shared record is src/types.ts's Pawn; TypeScript merges them).
declare module '../types.ts' {
  interface Pawn {
    sleep?: any;
  }
}
//   the living, the played pawn as any (VB-1776); the verb `sleep`, for the player and a pawn's own rule; and that rule, which sleeps a
//   pawn that owes a whole night when it is free in the working day

// @state pawn.sleep: absent until the pawn is first reckoned (and in a save made before VB-1645), else {owed (hours of sleep it owes, 0
//   to SLEEP.cap), asleep (boolean: it slept when last reckoned), at (the step, st.tick, last reckoned), until (null, or the game time a
//   sleep begun by the verb `sleep` ends)}; written here only; read by sim/sleep's owedBy for mood (sim/mood) and health (sim/hunger).
//   The played pawn's hours were st.player.sleep before VB-1645: sim/player hands them over once (adopt).
// Asleep: under the verb `sleep`, once it is in where it sleeps, or, with no way home, where it stands; at rest on the road at night on a
// journey (its bed is where it stands, sim/pose); or indoors where it sleeps (its house, its booth, or its bed under the open sky before
// the booth stands, VB-1544; away, its stay's bed) with nothing in hand.
function sleeping(st: State, id: number) {
  const a = st.agents[id],
    s = st.pawns[id].sleep;
  // under the verb, one that had no way home (goHome) sleeps where it stands
  const lies = s && s.until !== null && st.t < s.until && !a.inside && !a.path && unbound(a) && a.occasion === null;
  if (lies && (st.pawns[id].household !== null || a.away !== undefined) && noWay(st, a, bed(st, a))) return true;
  if (restingOnRoad(a)) return !a.leg || a.leg.kind === 'wait';
  if (!a.inside || a.job || a.path || !unbound(a) || a.occasion !== null) return false;
  if (st.pawns[id].household === null && a.away === undefined) return false;
  return tileHere(st, a) === bed(st, a);
}
const fresh = (st: State) => ({ owed: 0, asleep: false, at: st.tick, until: null });
VB.counter(
  'sleepReckon',
  'Pawns whose sleep owed was reckoned: each living pawn once an hour, the played pawn each step (sim/sleepers, VB-1645)',
);
// The time since pawn id was last reckoned, taken as it is now: an hour awake owes AWAKE, an hour asleep pays one, within 0 and
// SLEEP.cap. Once a step at most; not for the dead.
function reckon(st: State, id: number) {
  if (!isLiving(st, id)) return;
  const p = st.pawns[id];
  if (!p.sleep) p.sleep = fresh(st);
  const s = p.sleep;
  if (s.at === st.tick) return;
  VB.count.sleepReckon++;
  const asleep = sleeping(st, id),
    hours = (st.tick - s.at) / TICKS;
  s.owed = Math.min(SLEEP.cap, Math.max(0, s.owed + (asleep ? -hours : AWAKE * hours)));
  s.asleep = asleep;
  s.at = st.tick;
  if (s.until !== null && st.t >= s.until) s.until = null;
}
// The played pawn's hours kept by sim/player before VB-1645 ({owed, asleep, at}) become its own.
type OldSleep = { owed: number; asleep: boolean; at: number };
function adopt(st: State, id: number, old: OldSleep) {
  st.pawns[id].sleep = { owed: old.owed, asleep: old.asleep, at: old.at, until: null };
}
VB.counter(
  'sleepOwn',
  "Sleeps begun by a pawn's own rule, one that owed a whole night and was free in the working day (sim/sleepers, VB-1645)",
);
// A pawn's own rule: in the working day, one that owes a whole night (SLEEP.health.over) and is free, with nothing in hand, sleeps off
// what it owes over SLEEP.mood.over (from a night lost, 4 hours at 6:00), then goes on with its day. Not a played pawn the player
// drives (its automatic behaviour off): its sleep is the player's to choose.
function ownRule(st: State, id: number) {
  const s = st.pawns[id].sleep,
    a = st.agents[id];
  if (!s || !a) return; // not reckoned: a pawn with no agent
  if (!(s.owed >= SLEEP.health.over) || (s.until !== null && st.t < s.until)) return;
  if (a.job || a.path || !unbound(a) || a.occasion !== null || waiting(st, a)) return;
  if (!controlOf(st, id).auto) return; // its own logic is off (sim/controller)
  const hours = Math.max(1, Math.ceil(s.owed - SLEEP.mood.over));
  if (issue(st, { actor: id, verb: 'sleep', args: { hours }, source: 'pawn' }) === true) {
    VB.count.sleepOwn++;
  }
}
// Each hour (sim/clock), over the living: each reckoned, and in the working day the own rule.
function hour(st: State, c: Cal) {
  const day = c.hour >= WORK[0] && c.hour < WORK[1];
  if (!st.living) throw new Error('st.living is not set: the living are cached at seed and load (sim/records)');
  for (const id of st.living) {
    reckon(st, id);
    if (day) ownRule(st, id);
  }
}
// The game time a sleep begun now ends: args.hours from now, or the next args.until o'clock (by default the start of work).
function sleepUntil(st: State, args: VerbArgs['sleep']) {
  if (args && args.hours !== undefined) return st.t + args.hours;
  const h = args && args.until !== undefined ? args.until : WORK[0];
  let u = Math.floor(st.t / DAY) * DAY + h;
  if (u <= st.t) u += DAY;
  return u;
}
// The arguments of this module's verbs (sim/commands), declared beside their handlers: rows of src/types.ts's VerbArgs.
declare module '../types.ts' {
  interface VerbArgs {
    sleep: { hours?: any; until?: any };
  }
}
// sleep({until | hours}): the pawn leaves the job in hand (which keeps its progress), goes to where it sleeps and sleeps until the hour
// args.until of the day (by default the start of work), or for args.hours; the act lasts until then. The player's, and a pawn's own
// rule's (ownRule). Refused for the dead, the travelling, one with no place to sleep, or an hour that is none.
register('sleep', {
  name: 'Sleep',
  does: 'Go to bed and sleep until an hour.',
  sources: ['player', 'pawn'],
  check: (st: State, c) => {
    const why = free(st, c.actor);
    if (why) return why;
    if (st.pawns[c.actor].household === null && st.agents[c.actor].away === undefined)
      return `pawn ${c.actor} has no place to sleep`;
    const g = c.args || {};
    if (g.hours !== undefined && !(g.hours > 0 && g.hours <= SLEEP.cap)) return `cannot sleep ${g.hours} hours`;
    if (g.hours === undefined && g.until !== undefined && !(g.until >= 0 && g.until < 24))
      return `there is no hour ${g.until} to sleep until`;
    return null;
  },
  run: (st: State, c) => {
    const a = st.agents[c.actor],
      until = sleepUntil(st, c.args);
    reckon(st, c.actor); // the hours before it lies down are reckoned as they were
    st.pawns[c.actor].sleep.until = until;
    if (a.job) release(st, a);
    if (!(a.inside && !a.path && tileHere(st, a) === bed(st, a))) goHome(st, a);
    idle(st, a, until);
    return { until };
  },
  active: (st: State, c, ref) => st.t < ref.until,
  frees: true,
});
// The page's read (the Sim facade): the played pawn's hours owed and whether it sleeps, as of now (VB-1840, review of VB-1776 F5: the
// hourly reckoning lags up to an hour): the time since its last reckoning projected as `reckon` would take it now, without writing; the
// mood and health terms of those hours (mood as its card shows it, rounded; health what the day's reckoning would take). Null with no
// pawn played.
function sleepOf(st: State) {
  const pl = st.player;
  if (!pl) return null;
  const id = pl.pawn,
    s = st.pawns[id].sleep;
  let owed = s ? s.owed : 0,
    asleep = !!(s && s.asleep);
  if (s && s.at !== st.tick && st.pawns[id].died === null) {
    asleep = sleeping(st, id);
    const hours = (st.tick - s.at) / TICKS;
    owed = Math.min(SLEEP.cap, Math.max(0, owed + (asleep ? -hours : AWAKE * hours)));
  }
  return { owed, asleep, mood: Math.round(tiredMood(owed)), health: tiredHealth(owed) };
}
// PAGE: what it gives the page through the Sim facade (src/sim.ts joins the lists, VB-1944)
const X_PAGE = ['sleepOf'] as const;
export { sleeping, reckon, adopt, hour, sleepOf, X_PAGE as PAGE };

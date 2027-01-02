// @sys sim/work [agency]: a task's work as a block: its progress reckoned in closed form from the rate of the hands at it,
import type { Household, State, Pawn, Agent, Job, OwnerRef, Task } from '../types.ts';
import type { JobKind } from './kinds.ts';
import * as VB from '../vb.ts';
import * as M_sim_rules from './rules.ts';
import { cal, TICKS, DAY, HUNGER, HEALTH, HERD } from './rules.ts';
import { says } from './methods.ts';
import { workRate } from './roles.ts';
import * as Due from './due.ts';
import { age } from './records.ts';
import * as Skills from './skills.ts';
import * as M_sim_occupations from './occupations.ts';
import { tillShare } from './crops.ts';
import { hasTeam } from './herds.ts';
import { ploughs } from './ard.ts';
import * as Toolset from './toolset.ts';
import { book as bookHours } from './fields.ts';
import * as Progress from './progress.ts';
import * as Parts from './parts.ts';
import { emit } from './events.ts';
import * as Carts from './carts.ts';
import { KINDS } from './kinds.ts';
import * as Days from './days.ts';
import * as Hands from './hands.ts';
import { atWork as inWork } from './pose.ts';
import { atLeast, isHand } from './ages.ts';
declare module './events.ts' {
  interface EventData {
    partsNew: Job; // a part of its field is done, or its work cut anew (sim/laying)
  }
}
// The household fields this module owns, declared beside their code (the shared record is src/types.ts's Household; TypeScript merges them).
declare module '../types.ts' {
  interface Household {
    workHours?: number[];
  }
}
// its end in the due-queue st.workDue, a hand's rate and the ox team; split from sim/agents (VB-422)

const carted = (K: JobKind) => !!says(K, 'carted'); // a kind whose work goes faster with a cart in hand: its method's work step says it (VB-1821)
const { workTick } = Progress;

// st.jobs by key, and st.jobsBy by owner ('household:3', 'village:1'); every job leaves both together.
const ownerKey = (o: OwnerRef) => `${o.type}:${o.id}`;
// Work hours a pawn does in an hour: by role and age (children), slowed by hunger and poor health.
const rateOf = (st: State, p: Pawn) =>
  workRate(p.role, age(st, p)) * (1 - HUNGER.slow * p.hunger) * (1 - (HEALTH.slow * (100 - p.health)) / 100);
// The pawn drives the household's oxen (VB-138): it is the first hand on the household's earliest ploughing job that has hands,
// and the household has an ard (sim/ard) and a team that no hand has out with the ox cart (VB-649; Kim, 25 Dec 2026: with one left standing it is home).
// Derived each time, so the team is never in two places.
function withOxen(st: State, a: Agent) {
  const j = a.job;
  if (!j || !inWork(a) || j.claims[0] !== a.id || j.owner.type !== 'household' || !HERD.team.kinds.includes(j.kind))
    return false;
  let first = null;
  for (const q of st.jobsBy.get(ownerKey(j.owner)) || [])
    if (HERD.team.kinds.includes(q.kind) && q.claims.length && (!first || q.id < first.id)) first = q;
  const hh = st.households[j.owner.id];
  return first === j && ploughs(st, hh) && !Carts.oxOut(st, hh);
}
// The household's team may draw the ox cart: it has a team, at no plough and with no hand's cart on the road (VB-335; sim/carts).
function teamFree(st: State, hh: Household) {
  if (!hasTeam(st, hh) || Carts.oxOut(st, hh)) return false;
  // whoever drives it: a helper of another household ploughs with this one's team, and a member lent with the other's
  for (const j of st.jobsBy.get(`household:${hh.id}`) || [])
    if (teamKind(j) && j.claims.length && withOxen(st, st.agents[j.claims[0]])) return false;
  return true;
}
// ---- work as a block (VB-472; design.md section 7, A leg, and its end; docs/review-blocks.md, step 2): a worker is not stepped ----
// @state job.done @open, job.at, job.rate: the task's hours done when it was last reckoned, the tick it was reckoned at, and the hours of work
//   its hands at work do together in a game hour since; its progress now is
//   done + rate × the hours since (doneOf; sim/progress holds its closed form, read by every other module). Reckoned, and its end queued again, when a
//   hand joins or leaves, when a hand's rate may have changed (after the meal; an ox team gone to another task), at the end of work, at
//   its end, and at a cut. `done` is exact while no hand is at work, and below the task's hours otherwise. at and rate are absent until the
//   task is first reckoned. Written only here; plain data, saved.
// @state job.due: the tick at whose step the task's work is done, as last reckoned, or null with no hands at work (absent until reckoned).
// @state st.workDue: the tasks under work (a hand at work; rate > 0), each
//   once, sorted by due, then id: a due-queue (Rules for cost 4), bounded by the tasks under work; plain data, saved; absent until the
//   first. A step takes what is due (dueWork) and nothing else.
// A step's work is done as the step's legs begin to be taken (stepAgents, dueWork): the tick up to which the hands have worked, so a hand
// leaving at the calendar's hour (before the legs) does not work that step, and one joining in or after them works from the next. Between
// steps (a fresh or a loaded run, st.stepAt absent or both its marks at the tick) the step now has been worked.
// @state agent.pace @of sim/agents (VB-475): the hand's pace over its work leg, a multiplier on its rate (rateOf) at full attention: its skill at the
//   kind's type of work and the leg's mishap, and its level at the kind's craft (sim/skills workPace), drawn as the work leg begins
//   (arrived); the level read then holds for the leg, the hours practised raising it as the task is reckoned (settle); read only while it is at
//   work; absent until its first work leg (it reads 1). Written only here.
const hoursOfJob = (j: Task) => j.hours ?? KINDS[j.kind].hours;
const atWork = (st: State, j: Job, id: number) => {
  const b = st.agents[id];
  return b.job === j && inWork(b);
};
// The hours of work j's hands do together in a game hour now: rateOf, the tools' condition (VB-701), the ox team and the cart's part
// in carting (a hand at carting takes a free cart as it is reckoned, as it did each step). A kind with a `rate` is watched, not
// laboured (the herd): each hand at it counts that rate by the clock, whatever its age, pace or tools. `take` false reads only.
function manning(st: State, j: Job, take = false) {
  const K = KINDS[j.kind];
  let rate = 0;
  if (K.rate !== undefined) {
    for (const id of j.claims || []) if (atWork(st, j, id)) rate += K.rate;
    return rate;
  }
  for (const [, r] of handsAt(st, j, take)) rate += r;
  return rate;
}
// The hands at work at j, [[pawn id, the hours of work it does in a game hour]] (manning)
function handsAt(st: State, j: Job, take = false) {
  const K = KINDS[j.kind],
    out: [number, number][] = [];
  for (const id of j.claims || []) {
    if (!atWork(st, j, id)) continue;
    const a = st.agents[id],
      ox = withOxen(st, a),
      pid = st.pawns[id].household,
      hh = carted(K) && pid !== null ? st.households[pid] : null;
    out.push([
      id,
      rateOf(st, st.pawns[id]) *
        (a.pace ?? 1) *
        Toolset.rate(st, j, ox) * // worn tools slow ploughing, reaping and felling (VB-701)
        (ox ? teamRate(j) : 1) *
        (hh ? (take ? Carts.carting : Carts.cartingRate)(st, hh, id, teamFree(st, hh)) : 1),
    ]);
  }
  return out;
}
VB.counter(
  'workReckon',
  'Tasks under work reckoned, with their hours since (sim/work settle: a hand joins or leaves, the end of work, the meal; VB-472)',
);
// The task's progress brought up to tick t (the hands' work so far, at the rate last reckoned), with its kind's `worked` for each hand
// at work over the hours since, and a plot's hours by pawn. Before its hands change.
function settle(st: State, j: Job, t = workTick(st)) {
  if (j.at === undefined || j.at === null) {
    j.at = t;
    j.rate = 0;
    return;
  }
  if (!(t > j.at)) return;
  const dt = (t - j.at) / TICKS,
    from = j.done;
  j.at = t;
  if (j.rate === undefined || !(j.rate > 0)) return;
  VB.count.workReckon++;
  const K = KINDS[j.kind];
  j.done = from + dt * j.rate;
  const drawn = j.drawn ?? 0; // the hours of work done wear the household's tools (VB-701): the ard's its ploughshare
  Toolset.wear(st, j, dt * (j.rate - drawn));
  if (drawn > 0) Toolset.wear(st, j, dt * drawn, true);
  if (Parts.partsOf(st, j).length) countParts(st, j, dt * j.rate);
  for (const id of j.claims) {
    if (!atWork(st, j, id)) continue;
    if (K.worked) K.worked(st, j, dt, st.agents[id], from);
    if (j.plot) j.plot.hours[id] = (j.plot.hours[id] || 0) + dt;
    countWork(st, id, dt, t);
    M_sim_occupations.worked(st, id, dt, K.craft); // the hours worked, for the occupation it is called by (VB-365)
    Skills.learn(st, id, K.type, K.craft, dt, j.claims); // hours at work raise the hand's practice at its craft, or at its type (VB-360, VB-2254)
    if (j.field && j.farm) bookHours(j.field, st.pawns[id].household === j.farm.household, dt); // VB-462: the class reads it
    if (st.agents[id].basis === 'owed') Days.worked(st, id, dt);
    else if (st.agents[id].basis === 'helper' || st.agents[id].basis === 'hired') Hands.worked(st, id, dt);
    else if (st.agents[id].basis !== 'volunteer') countToday(st, id, dt, t); // a gift to the village is no hour of the household's levy
  }
}
// @state job.drawn: absent, or the part of job.rate that is the hand's with the ox team, as last reckoned: that work wears the ploughshare,
//   the rest the spade (sim/toolset). Written only here; plain data, saved.
// @state job.parted: absent, or the hands at a field cut into parts whose own is done while others' are not (sim/parts): they leave it at the
//   next step (dueWork), for what comes next in the plan. Written only here; plain data, saved.
// Of the `hours` of work done at job j, each hand's go to its part of the field
function countParts(st: State, j: Job, hours: number) {
  const hands = handsAt(st, j),
    all = hands.reduce((n, [, r]) => n + r, 0);
  if (!(all > 0)) return;
  const off = Parts.worked(
    st,
    j,
    hands.map(([id, r]) => [id, (hours * r) / all]),
  );
  if (off.length) j.parted = [...new Set([...(j.parted ?? []), ...off])];
}
// A part of job j is done, not the whole: its hands leave the field, by leave(st, a), and the others go on
function partDone(st: State, j: Job, leave: (st: State, a: Agent) => void) {
  const off = j.parted ?? [];
  delete j.parted;
  for (const id of off) if (atWork(st, j, id)) leave(st, st.agents[id]);
  if (off.length) emit(st, 'partsNew', j);
  rerate(st, j, false);
}
// @state st.workToday (VB-1760): absent until the first hour worked, then {day (game day), by: {pawn id: hours}}: the clock hours each
//   pawn has worked today at full attention on tasks of its own household or village (a day owed or lent is booked by sim/days and
//   sim/hands), against which its levy left today is reckoned (sim/levies); begun afresh with the day's first hour worked. Written only
//   here, as a task's work is reckoned (settle): an addition a hand. VB-1761's booking of the hours takes it over.
function countToday(st: State, id: number, dt: number, t: number) {
  const day = Math.floor(t / TICKS / DAY);
  let w = st.workToday;
  if (!w || w.day !== day) w = st.workToday = { day, by: {} };
  w.by[id] = (w.by[id] || 0) + Math.min(dt, t / TICKS - day * DAY); // only today's part of a span reckoned late
}
// The clock hours pawn id has worked today on its own household's or village's tasks, as last reckoned (one lookup).
const workedToday = (st: State, id: number, day: number) => {
  const w = st.workToday;
  return w && w.day === day ? w.by[id] || 0 : 0;
};
// @state household.workHours (VB-255): [season (year * 4 + season of cal, of the hours counted), hours, last]: the hours its working hands
//   (Traits' hands: 14 to 59, not retired) worked at full attention on any task this season, and `last` those of the season before (0
//   when that season was not the one before); absent until its first hour of work. Counted as a task's work is reckoned (settle), so it
//   costs an addition a hand; read by sim/projectmenu (idleShare) at a head's review. Written only here.
// @notstock household.workHours: ledgers and statistics of what moved (sim/stores, sim/hunger)
function countWork(st: State, id: number, dt: number, t: number) {
  const p = st.pawns[id],
    hh = p.household === null ? null : st.households[p.household];
  if (!hh || !isHand(st, p)) return;
  const c = cal(t / TICKS),
    key = c.year * 4 + c.season,
    W = hh.workHours;
  if (!W) hh.workHours = [key, dt, 0];
  else if (W[0] === key) W[1] += dt;
  else {
    W[2] = W[0] === key - 1 ? W[1] : 0;
    W[0] = key;
    W[1] = dt;
  }
}
// How many times faster the ox team does task j: HERD.team's rate over its ploughing, the sowing that goes with it done by hand.
const teamRate = (j: Task) => {
  const till = j.kind === 'plow' ? tillShare(j.field?.crop) : 1;
  return 1 / (till / HERD.team.rate + 1 - till);
};
const teamKind = (j: Task) => j.owner && j.owner.type === 'household' && HERD.team.kinds.includes(j.kind);
// The rate after the hands changed (settle first), and the end queued again; the household's other tasks under the ox team are
// reckoned again too, as the team goes to its earliest task with hands (withOxen); but not one whose end falls due at this step
// (unsettled): its work is finished as reckoned, and reckoning it again now queued its end a step on, past its hours (VB-1760).
const unsettled = (st: State, q: Job) => q.due !== null && q.due !== undefined && q.due <= st.tick;
function rerate(st: State, j: Job, others = true) {
  if (j.at === undefined || j.at === null) settle(st, j);
  j.rate = manning(st, j, true);
  const ox = teamKind(j) && j.claims.length && withOxen(st, st.agents[j.claims[0]]);
  if (ox) j.drawn = handsAt(st, j)[0][1];
  else delete j.drawn;
  queue(st, j);
  if (!others || !teamKind(j)) return;
  for (const q of st.jobsBy.get(ownerKey(j.owner)) || [])
    if (q !== j && (q.rate || 0) > 0 && teamKind(q) && !unsettled(st, q)) {
      settle(st, q);
      rerate(st, q, false);
    }
}
// The ox team or a cart of household hh is taken or free again (a team task dropped, a cart taken, home or left): its tasks under work that the team or
// a cart speeds are reckoned again, so the next takes them up at once, as the stepping did at its next step.
function retune(st: State, hh: Household) {
  if (!hh || hh.dissolved) return;
  for (const q of [...(st.jobsBy.get(`household:${hh.id}`) || [])])
    if ((q.rate || 0) > 0 && (teamKind(q) || carted(KINDS[q.kind])) && !unsettled(st, q)) {
      settle(st, q);
      rerate(st, q, false);
    }
}
// st.workDue's order (sim/due): by the job's due step, then its id.
const jobDue = (j: Job) => {
    if (j.due === null || j.due === undefined) throw new Error(`task ${j.id} is in the work queue with no due step`); // queue sets it first
    return j.due;
  },
  jobId = (j: Job) => j.id;
function unqueue(st: State, j: Job) {
  const q = st.workDue;
  if (!q || j.due === null || j.due === undefined) return;
  Due.remove(q, j, j.due, j.id, jobDue, jobId);
}
// The task is taken down (sim/agents dropJob): its end is out of the queue.
function dequeue(st: State, j: Job) {
  unqueue(st, j);
  j.due = null;
}
// The task's end from its progress and rate: the step whose work finishes it (whole steps: the clock stands), into the queue.
function queue(st: State, j: Job) {
  unqueue(st, j);
  if (j.rate === undefined || !(j.rate > 0)) {
    j.due = null;
    return;
  }
  if (j.at === undefined) throw new Error(`task ${j.id} is queued before it is reckoned`); // rerate reckons it first
  const left = (hoursOfJob(j) - j.done) / j.rate,
    // or the first of its parts' end
    first = j.parted ? 0 : Parts.partsOf(st, j).length ? Parts.until(st, j, handsAt(st, j)) : Infinity;
  j.due = j.at + Math.max(1, Math.ceil(Math.min(left, first) * TICKS - 1e-7));
  const q = st.workDue || (st.workDue = []);
  Due.insert(q, j, j.due, j.id, jobDue, jobId);
}
// Every task under work reckoned now (the end of work, after the meal: a hand's rate may have changed).
function reckonAll(st: State) {
  for (const j of [...(st.workDue || [])]) {
    settle(st, j);
    rerate(st, j, false);
  }
}
// The job's hours done now, worked out from its last reckoning with no stepping.
const doneOf = (st: State, j: Task) => Progress.doneOf(st, j, hoursOfJob(j));
// The tasks whose end is due at this step (sim/agents stepAgents, as its legs begin to be taken): each is reckoned, finished, and
// ended by its first hand at work, end(st, a) (what the end means is sim/agents'); one with no hand at work is taken out of the queue. Due
// too is the end of a part of one: its hands leave it, leave(st, a).
function dueWork(st: State, end: (st: State, a: Agent) => void, leave: (st: State, a: Agent) => void) {
  const q = st.workDue;
  while (q && q.length && q[0].due <= st.tick) {
    const j = q[0];
    settle(st, j);
    if (hoursOfJob(j) - j.done > 1e-6 && Parts.partsOf(st, j).length) {
      partDone(st, j, leave);
      continue;
    }
    const id = j.claims.find((x: number) => atWork(st, j, x));
    if (id === undefined) {
      q.shift();
      j.rate = 0;
      j.due = null;
      continue;
    }
    if (j.done < hoursOfJob(j)) j.done = hoursOfJob(j); // the due step's work finishes it (rounding)
    end(st, st.agents[id]);
    if (q[0] === j && j.due <= st.tick) unqueue(st, j); // a guard: an end never waits on itself
  }
}
// The work of a's task is done (dueWork): its load is taken home, it cuts another, or the task is complete.
const X_PAGE = ['withOxen'] as const;
export {
  teamRate,
  X_PAGE as PAGE,
  manning,
  settle,
  rerate,
  retune,
  dequeue,
  teamKind,
  ownerKey,
  rateOf,
  withOxen,
  teamFree,
  doneOf,
  workedToday,
  reckonAll,
  dueWork,
};

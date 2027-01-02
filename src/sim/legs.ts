// @sys sim/legs [agency]: a pawn's leg (a walk, a wait or work) and the one due-queue of walks and waits: a walk set out on, begun, cut, its pace
import type { State, Agent, World } from '../types.ts';
import * as VB from '../vb.ts';
import * as Hand from './hand.ts';
import { DAY, TICKS, WORK, SPEED, HERD, TRAVEL } from './rules.ts';
import { emit } from './events.ts';
import * as Due from './due.ts';
import { stepCost, tileCost, iced, gateMiss } from './walking.ts';
import { cliffSide } from '../world/cliffs.ts';
import { route } from './routes.ts';
import { tread } from './paths.ts';
import { gatePoint } from './entrances.ts';
import { smallWay } from './smallhex.ts';
import { treadCell } from './foot.ts';
import { driven, droveRoute } from './grazing.ts';
import { workTick } from './progress.ts';
import * as Carts from './carts.ts';
import { unbound, tileAt, along, poseAt, boatOf, stayOf } from './pose.ts';
import { BOATS } from './sea.ts';
import type { Over } from './sea.ts';
// The data of the events this module emits (sim/events), declared beside their emits (a field's type is the subscribers' contract).
declare module './events.ts' {
  interface EventData {
    legChanged: Agent;
    legOver: Agent;
  }
}
// The agent fields this module owns, declared beside their code (the shared record is src/types.ts's Agent; TypeScript merges them).
declare module '../types.ts' {
  interface Agent {
    x: number;
    y: number;
    path: any[] | null;
    seg: number;
    face: number;
    stride: number;
    leg?: any;
  }
}
// told again and ended, its tiles trodden; split from sim/agents (VB-422). What a walk's end means for the pawn is sim/agents'

// ---- legs (VB-471, VB-473; design.md section 7, A leg, and its end; docs/review-blocks.md, step 3): a pawn is touched when its leg is due ----
// @state agent.path, agent.x, agent.y: described with st.agents[] (sim/scenarios); written here
// @state agent.leg: the leg the pawn is in, or null (none: free, waiting for the working day's start; or dead):
//   a walk {kind 'walk', t, x, y, seg, pace, h, end, due, s}: a.path walked from point seg, begun at place (x, y) after the step of tick t
//     (it moves from step t + 1), at `pace` (map units of meadow a game hour); h[k] the hours from its start to path point seg + 1 + k;
//     `end` the step it arrives at, `due` the step it ends at (its end, or a journey's stop for the night); s the stride at its start (the page's);
//   a wait {kind 'wait', t, due}: a free pawn (or one resting on the road) whose pause ends at step `due`, in the working hours;
//   work {kind 'work', t, x, y, seg 0}: the tick and place its work began (its end is its task's, in st.workDue; the page walks a
//     field's rows from it).
//   A walk or work leg of a task of its household's or village's carries `by`, who opened it (VB-1761; Whose an hour is): 'owed' (a
//   day owed or hands lent, the basis), 'head' (its head's allotment, call or duty: the planner's command) or 'pawn' (of its own accord:
//   its own or the player's command); a leg with none (a wait, a walk with no task, a task of its own) is the pawn's own.
//   Written only here, at a leg's start and end (`by` again as the task's basis is set: restamp); plain data, saved.
// @state st.legDue: the ids of the pawns whose walk or wait is under way, each once, sorted by their leg's due, then id: one due-queue for
//   walks, waits and the legs of journeys (Rules for cost 4), bounded by the living; plain data, saved; built from the pawns' state when
//   absent (a fresh run, an older save). A step takes what is due (stepAgents) and nothing else.
// The legs as agent.leg holds them (above); `by` is who opened a task's leg (stamp).
type Who = 'owed' | 'head' | 'pawn' | 'gift';
export type Walk = {
  kind: 'walk';
  t: number;
  x: number;
  y: number;
  seg: number;
  pace: number;
  h: number[];
  end: number;
  due: number;
  by?: Who;
};
type Work = { kind: 'work'; t: number; x: number; y: number; seg: number; by?: Who };
type Wait = { kind: 'wait'; t: number; due: number; by?: Who };
type Leg = Walk | Work | Wait;
// A point of a walk's path: [x, y, the cost of the step that ends there, the tile it enters or -1, the small hex it lies in or -1; none
// where the walk goes from tile to tile] (setOut).
type PathPoint = [number, number, number?, number?, number?];
type WalkListener = (path: PathPoint[]) => void;
// The callback dueLegs gives each due leg to (sim/agents stepAgents).
type LegFn = (st: State, a: Agent, l: Leg) => void;
// A walk begun before or while the step's legs are taken moves this step (its start is the step before); one begun after, from the next.
const walkTick = (st: State) => (!st.stepAt || st.stepAt.walked === st.tick ? st.tick : st.tick - 1);
// Whether pawn a sets out on a walk in this very step
const startsNow = (st: State, a: Agent) => a.leg?.kind === 'walk' && a.leg.t >= walkTick(st);
// The first step a pawn freed now may look for work at: this one while its legs are being taken (or before), else the next.
const pollTick = (st: State) => (!st.stepAt || st.stepAt.walked === st.tick ? st.tick + 1 : st.tick);
// The first step at or after game time u (a pause ends when st.t reaches it).
function tickOf(u: number) {
  let k = Math.ceil(u * TICKS);
  if ((k - 1) / TICKS >= u) k--;
  if (k / TICKS < u) k++;
  return k;
}
const working = (k: number) => {
  const h = Math.floor(k / TICKS) % DAY;
  return h >= WORK[0] && h < WORK[1];
};
// The pace of a walking pawn in map units of meadow a game hour.
const paceOf = (st: State, a: Agent) => SPEED * st.w.HW * Carts.pace(st, a);
// st.legDue's order (sim/due): by the pawn's leg's due, then its id.
const legAt = (id: number, st: State) => st.agents[id].leg.due,
  pawnId = (id: number) => id;
// The walk step runs for every pawn on a leg each step of the clock, and sim/agents loads after this module:
// @reads agent.journey, agent.idleUntil, agent.homeward, agent.basis, agent.opener, st.stepAt: the hot walk step
// The queue, built from the pawns' state the first time it is needed (a fresh run, an older save).
function legsOf(st: State) {
  if (!st.legDue) {
    st.legDue = [];
    for (const p of st.pawns) {
      const a = st.agents[p.id];
      if (!p.alive || !a) continue;
      const was = a.leg;
      if (was) emit(st, 'legOver', a); // an older save's leg: its hours so far booked before it is built again (sim/levies)
      a.leg = null;
      if (a.journey === 'rest') roadWait(st, a);
      else if (a.path)
        begin(st, a); // from where it stands now
      else if (a.job)
        // a task's hand standing is at its work, which goes on
        a.leg =
          was && was.kind === 'work'
            ? stamp(a, { kind: 'work', t: was.t, x: was.x, y: was.y, seg: 0 })
            : workLeg(st, a);
      else if (unbound(a)) waitLeg(st, a);
    }
  }
  return st.legDue;
}
const workLeg = (st: State, a: Agent) => stamp(a, { kind: 'work', t: st.tick, x: a.x, y: a.y, seg: 0 });
// Who opened the leg of pawn a's task (agent.leg's `by`), or undefined: the pawn's own.
function whose(a: Agent): Who | undefined {
  const j = a.job,
    o = j && j.owner;
  if (!o || (o.type !== 'household' && o.type !== 'village')) return undefined;
  if (a.basis === 'owed' || a.basis === 'helper' || a.basis === 'hired') return 'owed';
  if (a.basis === 'volunteer') return 'gift'; // its own hours given to its village (sim/levies)
  return a.opener === 'head' ? 'head' : 'pawn';
}
function stamp(a: Agent, l: Leg): Leg {
  const by = whose(a);
  if (by) l.by = by;
  else delete l.by;
  return l;
}
// The hours of work of pawn a's leg since midnight, its walks included, as it ends (legOver): none for a wait, or for its own time
const workedOf = (st: State, a: Agent) =>
  a.leg && a.leg.by && a.leg.kind !== 'wait'
    ? Math.max(0, st.tick - Math.max(a.leg.t, st.tick - (st.tick % (DAY * TICKS)))) / TICKS
    : 0;
// The task's basis is set (sim/agents' command work): the leg it set out on is told who opened it again.
function restamp(st: State, a: Agent) {
  if (a.leg && a.leg.kind !== 'wait') stamp(a, a.leg);
}
function enqueue(st: State, a: Agent) {
  const q = st.legDue;
  if (!q) throw new Error('the legs queue is not built yet'); // legsOf builds it at the first step
  if (!Number.isFinite(a.leg.due)) throw new Error(`pawn ${a.id}'s ${a.leg.kind} leg is due at no step`); // a NaN jams the queue (VB-255)
  Due.insert(q, a.id, a.leg.due, a.id, legAt, pawnId, st);
}
// The pawn's leg is over (or replaced): out of the queue.
function unleg(st: State, a: Agent) {
  const l = a.leg,
    q = st.legDue;
  if (l) emit(st, 'legOver', a); // its hours are booked (sim/levies, VB-1761)
  if (l && (l.kind === 'walk' || l.kind === 'wait') && q) {
    Due.remove(q, a.id, l.due, a.id, legAt, pawnId, st);
  }
  a.leg = null;
}
// A free pawn (no walk, no task in hand) waits: until its pause ends, and at least until step `from`; a wait that would end outside the
// working hours is none, and the working day's start takes it (dayStart).
function waitLeg(st: State, a: Agent, from = pollTick(st)) {
  legsOf(st);
  unleg(st, a);
  if (!st.pawns[a.id].alive) return;
  const due = Math.max(from, tickOf(a.idleUntil));
  if (working(due)) {
    a.leg = { kind: 'wait', t: st.tick, due };
    enqueue(st, a);
  }
  emit(st, 'legChanged', a); // a journey's fetch is looked at as the leg begins (sim/journeys)
}
// A pawn on a journey rests on the road until its next leg, at the next 6:00 (VB-287).
function roadWait(st: State, a: Agent) {
  legsOf(st);
  unleg(st, a);
  a.leg = { kind: 'wait', t: st.tick, due: nextLeg(st.t) * TICKS };
  enqueue(st, a);
}
// The walk along a.path from where the pawn is (a.x, a.y, past point a.seg) is a leg: the hours to each point at its pace, its end the
// step they reach (whole steps: the clock stands), cut short on a journey at the night's stop (the last step before WORK[1],
// or before the hour its stay `lasts` until).
function begin(st: State, a: Agent) {
  legsOf(st);
  unleg(st, a);
  const P = a.path,
    pace = paceOf(st, a),
    h: number[] = [];
  if (!P) throw new Error(`pawn ${a.id}'s walk has no path`);
  let s = 0,
    x = a.x,
    y = a.y;
  for (let i = a.seg + 1; i < P.length; i++) {
    const p = P[i];
    s += (Math.hypot(p[0] - x, p[1] - y) * (p[2] === undefined ? 1 : p[2])) / pace;
    h.push(s);
    x = p[0];
    y = p[1];
  }
  const t = walkTick(st),
    end = t + Math.max(1, Math.ceil(s * TICKS - 1e-9));
  let due = end;
  if (a.journey === 'walk') {
    const day = Math.floor((t + 1) / (DAY * TICKS));
    const ends = stayOf(st, a.id)?.lasts ?? WORK[1];
    due = Math.min(end, Math.max(t + 1, (day * DAY + ends) * TICKS - 1));
    if (due < end) due = ashore(st, a, h, t, due);
  }
  a.leg = stamp(a, { kind: 'walk', t, x: a.x, y: a.y, seg: a.seg, pace, h, end, due });
  if (st.pawns[a.id].alive) enqueue(st, a);
  emit(st, 'legChanged', a); // a journey's fetch is looked at as the leg begins (sim/journeys)
}
// Nobody sleeps on the ice (VB-808; design.md, The ground by season): a journey's leg that would stop for the night on ice, or on the
// way onto it, stops instead at the end of the last stretch of its walk wholly on land, the shore, to cross in the morning. Segment k
// of the walk runs from point k - 1 (the start for k = 0) to point k, reached at h[k] hours; a point's tile is the one it entered.
// Nor at sea: one who goes by boat puts out only when it is over before the night, and waits by the boat till morning if it is not.
function ashore(st: State, a: Agent, h: number[], t: number, due: number) {
  const w = st.w,
    P = a.path,
    boat = !!boatOf(st, a.id),
    tiles = [tileAt(st, a.x, a.y)];
  if (!P) throw new Error(`pawn ${a.id}'s walk has no path`);
  for (let k = 0; k < h.length; k++) {
    const p = P[a.seg + 1 + k];
    // over the small hexes, the tile the point lies on
    tiles.push(p[4] !== undefined || boat ? tileAt(st, p[0], p[1]) : p[3] !== undefined && p[3] >= 0 ? p[3] : tiles[k]);
  }
  const e = (due - t) / TICKS,
    bad = (t: number) => iced(w, t) || (boat && t >= 0 && !!w.ocean[t]),
    wet = (k: number) => bad(tiles[k]) || bad(tiles[k + 1]);
  let k = 0;
  while (k < h.length && h[k] <= e) k++;
  if (k >= h.length || !wet(k)) return due;
  let j = k - 1;
  while (j >= 0 && wet(j)) j--;
  if (j < 0 && boat && !w.ocean[tiles[0]]) return t + 1; // at the boat, too late in the day
  return j < 0 ? due : Math.max(t + 1, t + Math.floor(h[j] * TICKS));
}
VB.counter(
  'walkPoint',
  'Path points passed, their tiles trodden as a walk ends or is cut (sim/legs treadTo; VB-205, VB-473)',
);
// The tiles entered from point `from` to point `to` are trodden; the herds a herder drives wear the way too (VB-136): only a herder out
// with them, or bringing them home, can drive any.
function treadTo(st: State, a: Agent, from: number, to: number) {
  for (let i = from + 1; i <= to; i++) {
    VB.count.walkPoint++;
    const P = a.path;
    if (!P) throw new Error(`pawn ${a.id}'s walk has no path`);
    const t = P[i][3] ?? -1,
      c = P[i][4] ?? -1;
    if (t < 0 && c < 0) continue;
    const n = (a.job && a.job.kind === 'herd') || !!a.homeward ? 1 + HERD.herding.move * driven(st, a.id) : 1;
    if (t >= 0) tread(st.w, t, n);
    if (c >= 0) treadCell(st.w, c, n);
  }
}
// hours reach, facing the way it went (a.x, a.y, a.seg, and the page's face and stride: written at a leg's start and end only).
function stopAt(st: State, a: Agent, l: Walk, e: number) {
  const [i, x, y] = along(a, l, e);
  treadTo(st, a, l.seg, i);
  [a.x, a.y, a.face, a.stride] = poseAt(a, l, e, i, x, y);
  a.seg = i;
}
// A walk is cut where it has come to; `keep` keeps its route, to walk on from there (a pace changed); `quiet` leaves its side task to
// the walk that follows.
function halt(st: State, a: Agent, keep = false, quiet = false) {
  const l = a.leg;
  if (!l || l.kind !== 'walk') {
    if (!keep) a.path = null; // a route kept on the road, dropped
    return;
  }
  unleg(st, a);
  stopAt(st, a, l, Math.max(0, workTick(st) - l.t) / TICKS);
  if (!keep) a.path = null;
  if (!quiet) emit(st, 'legChanged', a);
}
// A walk's pace changed (what it carries): it goes on from where it has come to, at the new pace.
function repace(st: State, a: Agent) {
  if (!a.path || !a.leg || a.leg.kind !== 'walk' || paceOf(st, a) === a.leg.pace) return;
  halt(st, a, true, true);
  begin(st, a);
}
// The load class a route is chosen for (sim/walking DISCOMFORT.load, VB-448): 0 unladen, 1 a load on the back, 2 with a cart.
// As Carts.pace reads it: a load beyond the back's with a cart out for it goes by the cart.
const loadClass = (st: State, a: Agent) => (!Hand.held(a) ? 0 : Carts.pace(st, a) < TRAVEL.pace.back ? 2 : 1);
// The next 6:00 after game time t (t itself excluded at 6:00 sharp).
function nextLeg(t: number) {
  const day = Math.floor(t / DAY);
  return day * DAY + WORK[0] + (t - day * DAY < WORK[0] ? 0 : DAY);
}
// The way to (x, y) in `tile` from tile to tile along route p (null: straight there): from middle to middle, through the gates.
// It starts where the pawn is, or at `at` (a boat's landing, from which it walks on).
function tileWay(
  st: State,
  a: Agent,
  p: number[] | null,
  tile: number,
  x: number,
  y: number,
  at = [a.x, a.y],
): PathPoint[] {
  const w = st.w,
    way: PathPoint[] = [[at[0], at[1]]];
  if (!p || p.length < 2) {
    way.push([x, y, tile >= 0 && tileCost(w, tile) < Infinity ? tileCost(w, tile) : 1, p ? tile : -1]);
    return way;
  }
  const from = p[0],
    n = p.length - 1,
    last = stepCost(w, p[n - 1], tile),
    // a house is left and entered through its gate (VB-1951; sim/entrances): the walk passes the gate's point
    out = w.gate && w.nb[from * 6 + w.gate[from]] === p[1] ? gatePoint(w, from) : null,
    into = w.gate && w.nb[tile * 6 + w.gate[tile]] === p[n - 1] ? gatePoint(w, tile) : null;
  if (out) way.push([out[0], out[1], stepCost(w, from, p[1]), -1]);
  for (let s = 1; s < n; s++) {
    const t = p[s];
    way.push([w.hx[t] + a.ox * 0.4, w.hy[t] + a.oy * 0.4, stepCost(w, p[s - 1], t), t]);
  }
  if (into) way.push([into[0], into[1], last, -1]); // the gate's point; the house is entered at the walk's end, as without one
  way.push([x, y, last, tile]);
  return way;
}
// The side of tile `from` that neighbour `tile` lies on, 0 to 5, or -1 for a tile not beside it
function sideTo(w: World, from: number, tile: number) {
  for (let d = 0; d < 6; d++) if (w.nb[from * 6 + d] === tile) return d;
  return -1;
}
// The way to (x, y) in `tile`: each point [x, y, cost, tile] carries the cost of the step that ends there, so a pawn walks slower over
// rough ground, and the tile it enters there (-1 when it stays in the tile), whose wear the step adds to (sim/paths).
// `near` (an idle stroll, VB-468): to a neighbouring tile it walks straight over, with no route search.
// A walk in hand is cut first, where it has come to; the new one is a leg from there (begin). sim/agents' walkTo sets the pawn out.
function setOut(st: State, a: Agent, tile: number, x: number, y: number, near?: boolean) {
  if (a.path) halt(st, a, false, true);
  const w = st.w,
    from = tileAt(st, a.x, a.y),
    side = near && from >= 0 ? sideTo(w, from, tile) : -1,
    // not through a house's side that is no gate (VB-1951), nor over a cliff (world/cliffs)
    step = side >= 0 && !gateMiss(w, from, tile) && !cliffSide(w, from, side),
    cls = loadClass(st, a),
    // a herder with its herds goes by its village's way out (sim/grazing, VB-446)
    p = step
      ? [from, tile]
      : from >= 0 && from !== tile
        ? droveRoute(st, a, from, tile, cls) || route(st, from, tile, cls)
        : null;
  const ok = !!p && p[0] === from,
    tiles = tileWay(st, a, ok ? p : null, tile, x, y),
    way = (ok && p.length > 1 ? smallWay(w, p, tiles) : null) || tiles;
  a.path = way;
  if (walkListener !== null) walkListener(way);
  a.seg = 0;
  begin(st, a);
}
// The way to (x, y) in `tile` on another island by a boat (sim/sea partsOver, a way found: canCross): walked to the boat, rowed over the
// sea, walked on, all one walk of the pawn's. A point at sea carries no tile: nothing is trodden there.
function setOutOver(st: State, a: Agent, over: Over, tile: number, x: number, y: number) {
  if (a.path) halt(st, a, false, true);
  const w = st.w,
    cls = loadClass(st, a),
    onFoot = (from: number, to: number, tx: number, ty: number, at?: number[]) => {
      const p = from === to ? [from] : route(st, from, to, cls),
        tiles = tileWay(st, a, p, to, tx, ty, at);
      return (p.length > 1 ? smallWay(w, p, tiles) : null) || tiles;
    },
    { walk, row, on } = over,
    boat = walk[1],
    toBoat: PathPoint[] = w.ocean[boat] ? [[a.x, a.y]] : onFoot(walk[0], boat, w.hx[boat], w.hy[boat]),
    atSea = row.slice(1).map((t, k): PathPoint => [w.hx[t], w.hy[t], BOATS.pace + (k ? 0 : BOATS.put), -1]),
    way = [...toBoat, ...atSea, ...onFoot(on[0], on[1], x, y, [w.hx[on[0]], w.hy[on[0]]]).slice(1)];
  a.path = way;
  if (walkListener !== null) walkListener(way);
  a.seg = 0;
  begin(st, a);
}
// The one listener of walks set out on (VB-2042): the page's Walks map mode sets it while it is on and clears it when it is off; it is
// given each walk's points as setOut has laid them, reads them and keeps nothing of the state's, so the run is the same with it or not.
// Off (null, the default), setOut's work for it is that one check.
let walkListener: WalkListener | null = null;
const listenWalks = (fn: WalkListener | null) => {
  walkListener = fn || null;
};
// The pawn is put at (x, y) (by the door of its bed; a newborn where its mother is), its leg and route left as they are.
function putAt(st: State, a: Agent, x: number, y: number) {
  a.x = x;
  a.y = y;
}
// The pawn has come to its task: its work leg begins, here and now (the page walks a field's rows from it).
function workAt(st: State, a: Agent) {
  a.leg = workLeg(st, a);
}
// Walk leg l is due (sim/agents walkEnd): at its route's end, the pawn stands there, every tile of the rest of the way trodden, and true;
// on a journey, stopped for the night, it stands where it has come to, and false.
function walked(st: State, a: Agent, l: Walk) {
  if (l.due >= l.end) {
    stopAt(st, a, l, l.h.length ? l.h[l.h.length - 1] : 0); // at its route's end
    a.path = null;
    return true;
  }
  stopAt(st, a, l, (l.due - l.t) / TICKS);
  return false;
}
VB.counter(
  'walkStep',
  'Legs a step takes from the due-queue as they end: walks and waits (sim/legs dueLegs, for sim/agents stepAgents; VB-473)',
);
VB.counter(
  'legDeferred',
  "Legs that came due a second time in one step, a pawn's next leg begun and ended within it, put off to the next step (sim/legs dueLegs)",
);
// The legs due at this step are taken from the queue, in order, each pawn's leg ended (null) and given to fn(st, a, leg) (sim/agents
// stepAgents): what the pawn does next is fn's. A pawn's leg ends at most once a step (Kim, 10 Dec): a leg it begins at this step that
// would end at it too (a walk to the next tile, dated from the step before: walkTick) is put off to the next step, so the step always
// ends. Without this, a pawn sent back and forth between two near tiles walked on for ever within one step (seed 4, year 12).
function dueLegs(st: State, fn: LegFn) {
  const q = st.legDue;
  if (!q) throw new Error('the legs queue is not built yet'); // legsOf builds it at the first step
  const ended = new Set<number>();
  while (q.length && legAt(q[0], st) <= st.tick) {
    const id = q.shift();
    if (id === undefined) throw new Error('the legs queue is empty');
    const a = st.agents[id],
      l = a.leg;
    if (ended.has(id)) {
      // its second leg this step: it ends at the next (begun after this step)
      const d = st.tick + 1 - l.due; // the whole leg a step later: begun after this step, as walkTick gives it then
      l.t += d;
      l.due += d;
      if (l.kind === 'walk') l.end += d;
      enqueue(st, a);
      VB.count.legDeferred++;
      continue;
    }
    ended.add(id);
    emit(st, 'legOver', a); // its hours are booked (sim/levies, VB-1761)
    a.leg = null;
    VB.count.walkStep++;
    fn(st, a, l);
  }
}
export {
  workedOf,
  startsNow,
  legsOf,
  waitLeg,
  roadWait,
  unleg,
  halt,
  begin,
  repace,
  setOut,
  setOutOver,
  sideTo,
  listenWalks,
  putAt,
  workAt,
  walked,
  dueLegs,
  restamp,
};

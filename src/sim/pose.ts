// @sys sim/pose [material]: where a pawn is, read only: the tile at a map point, and a walker's place, pose and hours left, worked out from its leg
import type { State, Household, Agent, Stay, Consignment, Gift, FetchedGift } from '../types.ts';
import * as VB from '../vb.ts';
import { TICKS } from './rules.ts';
import { hexAt } from '../world/grid.ts';
import { homeTile } from '../world/yards.ts';
import { workTick } from './progress.ts';
import type { Walk } from './legs.ts';
// (sim/legs) at any moment between its start and its end, and its bed; split from sim/agents (VB-422)

// The tile at map point (x, y), or -1 off the map: the grid's one locator (world/grid hexAt, VB-1505). A farm's court counts as its house's
// tile (world/yards homeTile): who stands by the great house stands at the farm.
const tileAt = (st: State, x: number, y: number) => homeTile(st.w, hexAt(st.w, x, y));
// The tile the pawn is on now (placeOf: a walker along its leg).
const tileHere = (st: State, a: Agent) => {
  const [x, y] = placeOf(st, a);
  return tileAt(st, x, y);
};
// The tile the pawn's walk ends on (the last point of a.path).
const endTile = (st: State, a: Agent) => {
  if (!a.path) throw new Error(`pawn ${a.id} has no path to end on`);
  const p = a.path[a.path.length - 1];
  return tileAt(st, p[0], p[1]);
};
// How far walk leg l has come e hours after its start: [the last path point passed, x, y].
function along(a: Agent, l: Walk, e: number) {
  const h = l.h,
    P = a.path;
  if (!(e > 0) || !h.length) return [l.seg, l.x, l.y];
  if (!P) throw new Error(`pawn ${a.id} has no path to walk`);
  if (e >= h[h.length - 1]) {
    const p = P[P.length - 1];
    return [P.length - 1, p[0], p[1]];
  }
  let lo = 0,
    hi = h.length - 1; // the first point not yet reached: h[lo] > e (halving: Rules for cost)
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (h[m] <= e) lo = m + 1;
    else hi = m;
  }
  const i = l.seg + 1 + lo,
    h0 = lo > 0 ? h[lo - 1] : 0,
    p0 = lo > 0 ? P[i - 1] : [l.x, l.y],
    p1 = P[i],
    r = h[lo] > h0 ? (e - h0) / (h[lo] - h0) : 0;
  return [i - 1, p0[0] + (p1[0] - p0[0]) * r, p0[1] + (p1[1] - p0[1]) * r];
}
VB.counter(
  'walkPlace',
  'Places worked out along a walk (placeOf of a walking pawn: talk, nearness, company, a cut; VB-473)',
);
// Where the pawn is now, worked out from its leg: for a walk, the hours since its start along its route; else where it stands (a pawn at
// work stands at its task's spot: the rows of a field are the page's).
function placeOf(st: State, a: Agent): [number, number] {
  const l = a.leg;
  if (!a.path || !l || l.kind !== 'walk') return [a.x, a.y];
  VB.count.walkPlace++;
  const [, x, y] = along(a, l, (workTick(st) - l.t) / TICKS);
  return [x, y];
}
// The way the pawn faces and the stride it has come to, e hours into walk leg l, standing at point i, (x, y) (the page's pose), into `out`.
function poseAt(a: Agent, l: Walk, e: number, i: number, x: number, y: number, out: number[] = []) {
  const P = a.path;
  if (!P) throw new Error(`pawn ${a.id} has no path to pose on`);
  const dx = i + 1 < P.length ? P[i + 1][0] - x : x - (i > l.seg ? P[i - 1][0] : l.x);
  out[0] = x;
  out[1] = y;
  out[2] = Math.abs(dx) > 0.3 ? Math.sign(dx) : a.face;
  out[3] = (a.stride || 0) + (e * l.pace) / 3.4;
  return out;
}
// Walk leg l ends e hours in (its end, a cut, a journey's night): the tiles entered so far are trodden, and the pawn stands where its
// The hours a walk still takes from now.
function walkHours(st: State, a: Agent) {
  const l = a.leg;
  if (!a.path || !l || l.kind !== 'walk' || !l.h.length) return 0;
  return Math.max(0, l.h[l.h.length - 1] - (workTick(st) - l.t) / TICKS);
}
// The page's view of a pawn at time `at` (a tick, fractional: the page draws between steps, VB-474; the step now if absent): [x, y,
// face, stride], a walker's worked out from its leg, ahead of the simulation by less than a step and never past the leg's due; read only.
// It is written into `out` and that returned: the page asks it of every pawn every frame, and gives one list for them all.
function poseOf(st: State, a: Agent, at = workTick(st), out: number[] = []) {
  const l = a.leg;
  if (!a.path || !l || l.kind !== 'walk') {
    out[0] = a.x;
    out[1] = a.y;
    out[2] = a.face;
    out[3] = a.stride || 0;
    return out;
  }
  const e = Math.max(0, Math.min(at, l.due) - l.t) / TICKS,
    [i, x, y] = along(a, l, e);
  return poseAt(a, l, Math.min(e, l.h.length ? l.h[l.h.length - 1] : 0), i, x, y, out);
}
// ---- the bed (VB-783; design.md, Sleeping away from home): where a pawn's day starts and ends; the stays are sim/journeys's ----
// This module is the read side of sim/legs and sim/agents, which load after it and after its readers:
// @asks agent.leg, agent.face, agent.stride, agent.homeward, agent.journey: their writers load after the modules that ask
// A pawn on a journey is in agent.journey 'walk' while it walks a leg and 'rest' before its first leg and between legs, when it rests and
// keeps its route (a.path, a.seg).
const travelling = (a: Agent) => a.journey === 'walk' || a.journey === 'rest';
// A pawn's state for its task is read from its leg and its hands, never kept (VB-1751; design.md section 7, The task as a plan): at
// its work, in a work leg; a load in hand (sim/hand), which only a task's hand holds; else out for it, walking. Bound for nothing: no
// task in hand, not walking home to its bed, on no journey (the pawn's own time, and the planner's to offer).
const atWork = (a: Agent) => !!a.job && !!a.leg && a.leg.kind === 'work';
const unbound = (a: Agent) => !a.job && !a.homeward && !travelling(a);
// The open stay of pawn id (st.away, by the index agent.away), or null.
function stayOf(st: State, id: number): Stay | null {
  const k = st.agents[id].away;
  if (k === undefined) return null;
  for (const s of st.away) if (s.id === k) return s;
  return null;
}
// The open stay of pawn id, read where it is known to be away (on the road, at its bed away).
function stayIn(st: State, id: number): Stay {
  const s = stayOf(st, id);
  if (!s) throw new Error(`pawn ${id} is not away`);
  return s;
}
// Whether a stay's gift is fetched or hauled (sim/gifts; VB-461, VB-849): it has the places it lies at; a carried gift has none.
const fetched = (g: Gift | null | undefined): g is FetchedGift => !!g && 'stops' in g;
// The shores of the boat pawn id's journey goes by, its own (st.away[].boat) or one it is rowed over in (ferry), or undefined; the
// journey household hh's boat is out on, if it is; and the one a member of household hh is out on to fetch its gifts (sim/gifts).
// @asks st.away[].brings, st.away[].ferry, st.away[].boat, st.away[].why, st.away[].gift, st.consignments: sim/journeys loads after those that ask
const boatOf = (st: State, id: number) => {
  const s = stayOf(st, id);
  return s?.boat ?? s?.ferry;
};
// Whether pawn id is out with a boat itself, and not rowed by another
const rowsBoat = (st: State, id: number) => stayOf(st, id)?.boat !== undefined;
// The pawn that pawn id is out to bring back over the sea, until it is there, or undefined; whether one is out for pawn id (sim/ferrying)
const bringsOf = (st: State, id: number) => stayOf(st, id)?.brings;
const sentFor = (st: State, id: number) => st.away.some((j) => j.brings === id);
const boatJourney = (st: State, hh: Household) => st.away.find((s) => s.boat !== undefined && s.boat.hh === hh.id);
// What is on its way or about to be: the open stays and the consignments not yet set out, each with its pawn, why and gift
const underWay = (st: State): (Stay | Consignment)[] =>
  st.consignments.length ? [...st.away, ...st.consignments] : st.away;
const fetchJourney = (st: State, hh: Household, may: (gift: Gift) => boolean = () => true) =>
  underWay(st).find(
    (s) => s.why === 'fetch' && s.gift?.to === hh.id && st.pawns[s.pawn].household === hh.id && may(s.gift),
  );
// The bed (design: Sleeping away from home, The bed): the tile pawn a's day starts from and ends at. Its household's house; away, its
// stay's bed; on the road, where it stands; walking home from a stay, the house again.
function bed(st: State, a: Agent) {
  const s = a.away === undefined ? null : stayOf(st, a.id);
  if (s !== null) {
    if (s.bed === null) return tileHere(st, a);
    if (!s.back) return s.bed;
  }
  const home = st.pawns[a.id].household;
  if (home === null) throw new Error(`pawn ${a.id} has no household`);
  return st.farmsteads[st.households[home].farmstead].house;
}
// PAGE: what it gives the page through the Sim facade (src/sim.ts joins the lists, VB-1944)
const X_PAGE = ['placeOf', 'poseOf'] as const;
export {
  stayIn,
  fetched,
  tileAt,
  tileHere,
  endTile,
  along,
  poseAt,
  placeOf,
  walkHours,
  poseOf,
  travelling,
  atWork,
  unbound,
  stayOf,
  boatOf,
  rowsBoat,
  boatJourney,
  bringsOf,
  sentFor,
  fetchJourney,
  underWay,
  bed,
  X_PAGE as PAGE,
};

// @sys sim/boating [material]: a household's boat taken on a journey to another island and back: whether it may go, its hours, and where it is left
import type { State, Household, Stay } from '../types.ts';
import { BOATS, landingOf, islandOf, overHours, seaWay, canCross } from './sea.ts';
import type { Shores } from './sea.ts';
import { boatAfloat, boatLost } from './drying.ts';
import { tileAt, placeOf, boatJourney } from './pose.ts';

type Passage = { boat: Shores & { hh: number }; hours: number };
// @reads household.boat, st.away[].boat: this module's subject, kept by sim/drying (it is fished from) and sim/journeys (the journey)
// The passage household hh's boat gives one of it to farmstead `to` on another island now, or null: a sound boat on the open sea, lying at
// home, a landing by the farmstead's village, and a way free of ice there and back.
const passage = (st: State, hh: Household, to: number) =>
  passageTo(st, hh, st.farmsteads[to].village, st.farmsteads[to].house);
// The same to village v's green, or tile `at` of it.
const passageTo = (st: State, hh: Household, v: number, at = st.villages[v].center) =>
  passageBy(st, hh, landingOf(st.w, st.villages[v].center), at, BOATS.ahead);
// The same by the landing `far` to tile `at` of its island, the sea to stay open `ahead` days in a normal winter.
function passageBy(st: State, hh: Household, far: number, at: number, ahead: number): Passage | null {
  const w = st.w,
    b = hh.boat,
    from = st.farmsteads[hh.farmstead];
  if (!b || !w.ocean[b.water] || islandOf(w, from.house) === islandOf(w, at) || !boatAfloat(st, hh, from)) return null;
  if (far < 0) return null;
  const boat = { hh: hh.id, home: b.tile, far },
    p = canCross(st, boat, from.house, at, ahead);
  return p && { boat, hours: overHours(st, p) };
}
// Whether household hh's boat could take one of it to village v on another island when the sea is open: it has one there is a way for.
function seaLink(st: State, hh: Household, v: number) {
  const b = hh.boat;
  return !!b && !!st.w.ocean[b.water] && wayFrom(st, b.tile, v);
}
// Whether a boat put out from shore tile `shore` has a way over the sea to village v on another island
function wayFrom(st: State, shore: number, v: number) {
  const w = st.w,
    far = landingOf(w, st.villages[v].center);
  return far >= 0 && islandOf(w, far) !== islandOf(w, shore) && seaWay(w, shore, far) !== null;
}
// The shores of a boat rowed now between the islands of tiles `from` and `to` to take one over to its new home (a journey `ferry`,
// sim/ferrying), or null.
function aboard(st: State, from: number, to: number): Shores | null {
  const isle = (t: number) => islandOf(st.w, t),
    [a, b] = [isle(from), isle(to)];
  for (const { why, boat } of st.away)
    if (why === 'ferry' && boat && a !== b && [isle(boat.home), isle(boat.far)].every((k) => k === a || k === b))
      return { home: boat.home, far: boat.far };
  return null;
}
// The journey `stay` is over, or its pawn has died: a boat not brought home lies on the other shore, or drifts, and is its household's no more.
function boatLeft(st: State, stay: Stay) {
  const b = stay.boat;
  if (!b) return;
  const at = islandOf(st.w, tileAt(st, ...placeOf(st, st.agents[stay.pawn])));
  if (at !== islandOf(st.w, b.home)) boatLost(st, st.households[b.hh], at < 0 ? 'adrift' : 'left on the other shore');
}
// Where household hh's boat is to be seen: the shore tile it lies on, and the pawn who rows it while it is at sea. It follows its rower.
function boatSeen(st: State, hh: Household): { tile: number; rower: number | null } | null {
  if (!hh.boat) return null;
  const s = boatJourney(st, hh);
  if (!s?.boat) return { tile: hh.boat.tile, rower: null };
  const at = islandOf(st.w, tileAt(st, ...placeOf(st, st.agents[s.pawn])));
  if (at < 0) return { tile: s.boat.home, rower: s.pawn };
  return { tile: at === islandOf(st.w, s.boat.home) ? s.boat.home : s.boat.far, rower: null };
}
export type { Passage };
export { passage, passageTo, passageBy, seaLink, wayFrom, aboard, boatLeft, boatSeen };

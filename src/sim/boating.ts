// @sys sim/boating [agency]: a household's boat taken on a journey to another island and back: whether it may go, its hours, and where it is left
import type { State, Household, Stay } from '../types.ts';
import { routeHours } from './routes.ts';
import { BOATS, landingOf, islandOf, rowHours, canCross } from './sea.ts';
import type { Shores } from './sea.ts';
import { boatAfloat, boatLost } from './drying.ts';
import { tileAt, placeOf, boatJourney } from './pose.ts';

type Passage = { boat: Shores & { hh: number }; hours: number };
// @reads household.boat, st.away[].boat: this module's subject, kept by sim/drying (it is fished from) and sim/journeys (the journey)
// The passage household hh's boat gives one of it to farmstead `to` on another island now, or null: a sound boat on the open sea, lying at
// home, a landing by the farmstead's village, and a way free of ice there and back.
function passage(st: State, hh: Household, to: number): Passage | null {
  const w = st.w,
    b = hh.boat,
    from = st.farmsteads[hh.farmstead],
    f = st.farmsteads[to];
  if (!b || !w.ocean[b.water] || islandOf(w, from.house) === islandOf(w, f.house) || !boatAfloat(st, hh, from))
    return null;
  const far = landingOf(w, st.villages[f.village].center);
  if (far < 0) return null;
  const boat = { hh: hh.id, home: b.tile, far },
    p = canCross(st, boat, from.house, f.house, BOATS.ahead);
  return (
    p && { boat, hours: routeHours(st, p.walk[0], p.walk[1]) + rowHours(p.row) + routeHours(st, p.on[0], p.on[1]) }
  );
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
export { passage, boatLeft, boatSeen };

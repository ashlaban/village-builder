// @sys sim/land [material]: the one writer of which tiles are in use (st.used) and of the ground's mark (w.dev) (Kim, 13 Dec 2026: one owner
//   of land; docs/design 06 "One owner of land"). A tile taken for a field, meadow, house, green, plot or site is in use until released; the
//   ground's mark says how it walks and is drawn: wild (its terrain), worked (a field's or meadow's developed ground), the green, a house.
//   The generator lays its first villages before play (sim/layout finishLand, makeFarmstead's `used`) and marks them there.
import type { State } from '../types.ts';
import { costChanged } from './routes.ts';
import { woodTaken } from './territory.ts';
import { faceGate, clearGate } from './entrances.ts';

// The ground's marks (w.dev)
const GROUND = { wild: 0, worked: 1, green: 2, house: 3 } as const;
type Ground = (typeof GROUND)[keyof typeof GROUND];
// Tile t is taken into use: no longer its village's wood (sim/territory, VB-326) nor free for another use.
function take(st: State, t: number) {
  st.used.add(t);
  woodTaken(st, t);
}
// Tile t is no longer in use (its title and owner are its owners' to end).
function release(st: State, t: number) {
  st.used.delete(t);
}
// Tile t's ground is marked `mark`: on a change it walks anew (sim/routes) and is drawn anew. Returns the mark it had.
function ground(st: State, t: number, mark: Ground) {
  const was = st.w.dev[t];
  if (was === mark) return was;
  st.w.dev[t] = mark;
  costChanged(st, t);
  st.biomeDirty.add(t);
  return was;
}
// A house raised on tile t, its gate turned toward `toward` (the village's centre, -1: the nearest way; sim/entrances): routes go round it
// from now on.
function raise(st: State, t: number, toward: number) {
  st.w.dev[t] = GROUND.house;
  faceGate(st.w, t, toward); // the gate turned on the ground as it stood, then the ground walks anew
  costChanged(st, t);
  st.biomeDirty.add(t);
}
// The house on tile t razed: wild ground again, its gate gone with it.
function raze(st: State, t: number) {
  st.w.dev[t] = GROUND.wild;
  clearGate(st.w, t);
  costChanged(st, t);
  st.biomeDirty.add(t);
}
export { GROUND, take, release, ground, raise, raze };

// @sys sim/land [material]: the one writer of which tiles are in use (st.used) and of the ground's mark (w.dev) (Kim, 13 Dec 2026: one owner
//   of land; docs/design 06 "One owner of land"). A tile taken for a field, meadow, house, green, plot or site is in use until released; the
//   ground's mark says how it walks and is drawn: wild (its terrain), worked (a field's or meadow's developed ground), the green, a house.
//   The generator lays its first villages before play (sim/layout finishLand, makeFarmstead's `used`) and marks them there.
import type { State, PartyRef } from '../types.ts';
import { LANDMARK, kindAt } from '../world/landmarks.ts';
import { costChanged, byLandAllYear } from './routes.ts';
import { woodTaken } from './territory.ts';
import { faceGate, clearGate, openCourt } from './entrances.ts';
import { emit } from './events.ts';
// The data of the event this module emits (sim/events), declared beside its emit.
declare module './events.ts' {
  interface EventData {
    razed: { tile: number };
  }
}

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
// The tile over side `side` of the house on tile `house` becomes its court (world/yards): closed ground as a house's, in use.
function court(st: State, house: number, side: number) {
  const t = st.w.nb[house * 6 + side];
  take(st, t);
  st.w.dev[t] = GROUND.house;
  openCourt(st.w, house, side);
  costChanged(st, t);
  st.biomeDirty.add(t);
  return t;
}
// The house on tile t razed: wild ground again, its gate gone with it, which the forest may take (sim/spread, on `razed`).
function raze(st: State, t: number) {
  st.w.dev[t] = GROUND.wild;
  clearGate(st.w, t);
  costChanged(st, t);
  st.biomeDirty.add(t);
  emit(st, 'razed', { tile: t });
}
// ---- why not here: one answer for every use, the heads' searches and the player's verbs alike (VB-253) ----
// A use of land (a field, a hay meadow, ...) declared by the module whose land it is: `ground(st, t)` why tile t's own ground cannot
// serve it (fixed words, so a search allocates nothing), or null.
type Use = { ground: (st: State, t: number) => string | null };
const USES: Record<string, Use> = {};
function use(name: string, row: Use) {
  if (USES[name]) throw new Error(`land use ${name} is declared twice`);
  USES[name] = row;
}
// Whether the landmark on tile t, if any, bars `name`: each bars all, but a flower meadow is mown as a hay meadow or broken to a field.
const landmarkBars = (st: State, t: number, name: string) => {
  const k = kindAt(st.w, t);
  return k > 0 && !(k === LANDMARK.MEADOW && (name === 'field' || name === 'meadow'));
};
// Why tile t cannot be taken for `name` by one who may take in `free` tiles, with the houses and greens standing or planned `built` and the
// block its farmed land may lie in `may` (sim/layout farmedLand), or null: its ground, then claimed, built on, in use, outside the block.
// Fixed words: a search asks it of every tile in reach.
function bar(
  st: State,
  t: number,
  name: string,
  free: (t: number) => boolean,
  built: Set<number>,
  may: (t: number) => boolean,
) {
  return (
    USES[name].ground(st, t) ??
    (landmarkBars(st, t, name)
      ? 'a landmark stands there'
      : !free(t)
        ? 'the land there is claimed'
        : built.has(t)
          ? 'a house or the green is there'
          : st.used.has(t)
            ? 'the land there is in use'
            : !may(t)
              ? "the land there is outside the farm's block"
              : null)
  );
}
// Whether farm f's makers reach tile t by land all year from their village's green, the open ground they come from (sim/routes
// byLandAllYear; from the house alone a pocket would pass); a world with no run yet (the generator's {w}) is not asked. A field's and a
// meadow's site alike.
// @reads st.pathCache: whether a run is under way (the generator's world has none), as sim/fieldplans read it before
const byLand = (st: State, village: number, t: number) =>
  !st.pathCache || byLandAllYear(st, st.villages[village].center, t);
// ---- what a holder holds ----
// The land party `ref` holds in use (the party lookup's land): a household its farm's house, fields and meadows; a village its green, its
// common fields and the plots it has cleared; a pawn none of its own. Tiles, read where the records lie.
type Held = { house: number | null; green: number | null; fields: number[]; meadows: number[]; plots: number[] };
// What another module's records say a party holds, contributed at load by the module whose records they are (sim/green: a village's
// green; sim/commons: its common fields): a part of Held, or null. In the order of the owners' names.
type Holds = (st: State, ref: PartyRef) => Partial<Held> | null;
const HOLDS: [string, Holds][] = [];
function holds(owner: string, f: Holds) {
  let i = HOLDS.length;
  while (i > 0 && HOLDS[i - 1][0] > owner) i--;
  HOLDS.splice(i, 0, [owner, f]);
}
function held(st: State, ref: PartyRef): Held {
  const out: Held = { house: null, green: null, fields: [], meadows: [], plots: [] };
  if (ref.type === 'household') {
    const hh = st.households[ref.id];
    if (hh && !hh.dissolved && hh.farmstead !== null) {
      const f = st.farmsteads[hh.farmstead];
      out.house = f.house;
      for (const fd of f.fields) out.fields.push(fd.tile);
      for (const m of f.meadows) out.meadows.push(m.tile);
    }
  } else if (ref.type === 'village') {
    const v = st.villages[ref.id];
    if (v) for (const p of v.plots || []) for (const tr of p.tiles) out.plots.push(tr.tile);
  }
  for (const [, f] of HOLDS) {
    const part = f(st, ref);
    if (!part) continue;
    if (part.green !== undefined) out.green = part.green;
    if (part.house !== undefined) out.house = part.house;
    for (const k of ['fields', 'meadows', 'plots'] as const) for (const t of part[k] || []) out[k].push(t);
  }
  return out;
}
export { GROUND, take, release, ground, raise, court, raze, use, bar, byLand, holds, held };

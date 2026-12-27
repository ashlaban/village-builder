// @sys sim/footways [kernel]: the ways people have walked over the small hexes, kept for each place they lead to, for later walkers to join
import type { World } from '../types.ts';
import * as VB from '../vb.ts';
// ===== Kim, 25 Dec 2026: "Build shared ways". The ways walked to a place run together like streams to a river: from each small hex of them
// the next one is kept. A later walker looks for a way only until it meets them (sim/smallhex), and follows them from there. =====

// @tunable FOOTWAYS: days: how many game days the ways to a place are kept before they are found afresh, over the wear and the ground as
// they then are; join: how much cheaper than the best way met so far another may still turn out, as a share, for the search to stop, so
// that it stops early; share: what following a kept way counts for less than its cost, so that people join it soon; stretch: how many
// tiles of a long walk are searched at once at most, and rest: the fewest (sim/smallhex inStretches)
const FOOTWAYS = { days: 12, join: 0.3, share: 0.25, stretch: 9, rest: 3 };
// The ways to one place (a small hex): `days` since the first was found; `next`, from each small hex on them to the one after; `ground`,
// what each of their tiles was like (its key in sim/foot's costs): where it has changed, the ways through it are given up.
type Footways = { days: number; next: Map<number, number>; ground: Map<number, number> };
// @state w.footways: a Map of small hex to {days, next, ground}: the ways walked to it, kept FOOTWAYS.days game days (sim/smallhex)
// @notstock w.footways: ways (where people have walked, for others to follow)
function initFootways(w: World) {
  w.footways = new Map();
}
VB.migration(15, (st) => {
  if (!st.w.footways) initFootways(st.w); // a save from before 25 Dec 2026 has none
});
// The ways kept to small hex `end`; undefined for none.
const waysTo = (w: World, end: number): Footways | undefined => w.footways.get(end);
// Which end of a walk from small hex a to b its way is kept by: the one with the more ways to it already; with none yet, a house, where
// its people's ways all end, or else b.
function endKept(w: World, a: number, b: number) {
  const to = w.footways.get(a),
    at = w.footways.get(b);
  if (to || at) return (to?.next.size ?? -1) > (at?.next.size ?? -1) ? a : b;
  const house = (c: number) => w.dev[Math.floor(c / 49)] === 3;
  return house(a) && !house(b) ? a : b;
}
// The way `cells` to the place `end`, or to where it meets the ways there, is kept with them; `groundOf`: what a tile of it is like.
function keepWay(w: World, end: number, cells: number[], groundOf: (t: number) => number) {
  let f = w.footways.get(end);
  if (!f) w.footways.set(end, (f = { days: 0, next: new Map(), ground: new Map() }));
  for (let k = 0; k < cells.length; k++) {
    const t = Math.floor(cells[k] / 49),
      now = groundOf(t),
      was = f.ground.get(t);
    if (was !== now) {
      if (was !== undefined) for (let s = 0; s < 49; s++) f.next.delete(t * 49 + s);
      f.ground.set(t, now);
    }
    if (k < cells.length - 1) f.next.set(cells[k], cells[k + 1]);
  }
}
// Once a game day: the ways grow a day older, and those kept long enough are let go.
function ageFootways(w: World) {
  for (const [end, { days, next, ground }] of w.footways) {
    if (days + 1 >= FOOTWAYS.days) w.footways.delete(end);
    else w.footways.set(end, { days: days + 1, next, ground });
  }
}
export type { Footways };
export { FOOTWAYS, initFootways, waysTo, endKept, keepWay, ageFootways };

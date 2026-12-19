// @sys world/landmarks [kernel]: natural landmarks (Kim, 19 Dec 2026): the codes and names of what may stand on a tile as a landmark
// (w.landmark), and each one's name, worked out from the world's seed and its tile, so that a map and its editor agree without keeping it
// design.md section 17, Natural landmarks: only a few to an archipelago, from the generator, the editor and (later) play; each a bonus to
// plan around, mild and a trade-off; taking one away a large project. gen/landmarks lays them; their rules are a later step.
import type { World } from '../types.ts';

// @state w.landmark: Uint8Array per tile; the landmark standing there, a LANDMARK code (0 none); laid by gen/landmarks and the editor's
//   Landmark tool (setLandmark), kept by a save
// @notstock w.landmark: the generated world
// A landmark's kind, w.landmark's codes: none, a giant oak, an erratic boulder (a stone the ice left).
const LANDMARK = Object.freeze({ NONE: 0, OAK: 1, BOULDER: 2 });
// By code: key, the name of the kind, a line on what it is (the tile panel's tooltip), and the names a map gives its landmarks of the kind.
const LANDMARKS = [
  { key: 'none', name: '', say: '', names: [] as string[] },
  {
    key: 'oak',
    name: 'Giant oak',
    say: 'An oak many centuries old that nobody fells',
    names: ['Storeken', 'Tingseken', 'Gamleken', 'Kungseken', 'Fridseken', 'Ekebacken'],
  },
  {
    key: 'boulder',
    name: 'Erratic boulder',
    say: 'A huge stone the ice left behind',
    names: ['Jättestenen', 'Trollstenen', 'Stora stenen', 'Bjässen', 'Grå hästen', 'Kastestenen'],
  },
];
// The name of the landmark on tile i (none: ''): one of its kind's names, picked by the world's seed and the tile, and, where two of a kind
// on one map would share it, the one first in tile order keeps it and the next takes the following name.
function nameOf(w: Pick<World, 'landmark' | 'seed'>, i: number) {
  const k = kindAt(w, i);
  if (!k) return '';
  const names = LANDMARKS[k].names,
    pick = (t: number) => (((w.seed * 7919) ^ (t * 2654435761)) >>> 0) % names.length;
  let before = 0;
  for (let t = 0; t < i; t++) if (w.landmark[t] === k && pick(t) === pick(i)) before++;
  return names[(pick(i) + before) % names.length];
}
// The kind of landmark on tile i, a LANDMARK code (0 none, and none on a world made without them: a test's constructed world).
const kindAt = (w: Pick<World, 'landmark'>, i: number) => (w.landmark ? w.landmark[i] : 0);
// Tile i's landmark set to kind k (LANDMARK.NONE takes it away): false on water, or if it already stood there.
function setLandmark(w: Pick<World, 'landmark' | 'water'>, i: number, k: number) {
  if (w.water[i] || w.landmark[i] === k) return false;
  w.landmark[i] = k;
  return true;
}
// The tiles that hold a landmark, in tile order.
function landmarks(w: Pick<World, 'landmark'>) {
  const out: number[] = [];
  if (w.landmark) for (let i = 0; i < w.landmark.length; i++) if (w.landmark[i]) out.push(i);
  return out;
}

export { LANDMARK, LANDMARKS, kindAt, nameOf, setLandmark, landmarks };

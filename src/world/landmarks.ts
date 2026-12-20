// @sys world/landmarks [kernel]: natural landmarks (Kim, 19 Dec 2026): the codes and names of what may stand on a tile as a landmark
// (w.landmark), and each one's name, worked out from the world's seed and its tile, so that a map and its editor agree without keeping it
// design.md section 17, Natural landmarks: only a few to an archipelago, from the generator, the editor and (later) play; each a bonus to
// plan around, mild and a trade-off; taking one away a large project. gen/landmarks lays them; their rules are a later step.
import type { World } from '../types.ts';
import { COVER } from '../gen/biomes.ts';
import { growDegrees } from './climate.ts';

// @state w.landmark: Uint8Array per tile; the landmark standing there, a LANDMARK code (0 none); laid by gen/landmarks and the editor's
//   Landmark tool (setLandmark), kept by a save
// @notstock w.landmark: the generated world
// A landmark's kind, w.landmark's codes: none, a giant oak, an erratic boulder (a stone the ice left), a seal skerry (a bare rock out at
// sea where the grey seals haul out), a never-freezing spring (ground water welling up warm enough that the ground round it never
// freezes, in a deep valley).
const LANDMARK = Object.freeze({ NONE: 0, OAK: 1, BOULDER: 2, SEAL: 3, SPRING: 4 });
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
  {
    key: 'seal',
    name: 'Seal skerry',
    say: 'A bare rock out at sea where the seals haul out',
    names: ['Sälskäret', 'Själgrund', 'Kobben', 'Sälhällan', 'Storkobben', 'Sälgrundet'],
  },
  {
    key: 'spring',
    name: 'Never-freezing spring',
    say: 'A spring that never freezes; the ground round it stays green all winter',
    names: ['Heliga källan', 'Olofs källa', 'Trefaldighetskällan', 'Varmkällan', 'Källsprånget', 'Sankta Annas källa'],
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
// Tile i's landmark set to kind k (LANDMARK.NONE takes it away): false on water, for a giant oak north of the oak line (growing
// degree-days w.gdd below COVER.oakGdd: Kim, 20 Dec 2026, the generator's rule too), for a seal skerry with no water beside it, or if it
// already stood there.
function setLandmark(
  w: Pick<World, 'landmark' | 'water'> & { gdd?: Float32Array; nb?: Int32Array },
  i: number,
  k: number,
) {
  if (w.water[i] || w.landmark[i] === k) return false;
  if (k === LANDMARK.OAK && w.gdd && w.gdd[i] < COVER.oakGdd) return false;
  if (k === LANDMARK.SEAL && w.nb && !w.nb.slice(i * 6, i * 6 + 6).some((j) => j >= 0 && w.water[j])) return false;
  w.landmark[i] = k;
  listed.delete(w.landmark);
  return true;
}
// The tiles that hold a landmark, in tile order.
function landmarks(w: Pick<World, 'landmark'>) {
  const out: number[] = [];
  if (w.landmark) for (let i = 0; i < w.landmark.length; i++) if (w.landmark[i]) out.push(i);
  return out;
}

// @tunable BONUS: what a landmark gives (design.md section 17, Natural landmarks; Kim 19 Dec 2026: mild, a bonus to plan around, a
// trade-off; Proposed). A giant oak: a gathering trip on the oak's tile or within `forageRing` steps of it brings home `forage` times as
// much (acorns and the nuts and mushrooms of the old oak's shade), and its tile is gathering ground though it be grass; a talk held within
// `talkRing` steps of it (a green by the oak, a meeting under it) grows the pair's tie `talk` times as much. An erratic boulder: a
// cairn set on a border tile within `cairnRing` steps of it stands for good (the boulder marks the border: CLAIMS.cairnYears does not run
// out); a farm within `stoneReach` walking steps of its house may carve its memorial stone on the boulder (a rune stone in place: no load
// of stone fetched, one carving to a boulder), and that stone gives `stone` times the standing of a granite stone (sim/memorial). A seal
// skerry: a fishing trip to water within `fishRing` steps of it brings home `fish` times as much (seal meat and blubber with the catch,
// where the herring the seals follow run), and a house with such a bank in reach fishes there first (sim/fish). A never-freezing spring
// (Kim, 19 Dec 2026: a few tiles snow free all year, by the temperature work's degree-days): the tiles within `springRing` steps of it
// have a January mean of at least `springJan` °C (w.tJan, and w.gdd from it), so no snow lies there, the thaw comes early and the frost
// late (sim/climate, sim/weather read the tile's curve); the spring's own tile is never a field. Sowing stays in its season's window
// (year-round windows would be new winter rules: Kim's call).
const BONUS = {
  forage: 1.5,
  forageRing: 1,
  talk: 1.5,
  talkRing: 2,
  cairnRing: 1,
  stoneReach: 6,
  stone: 1.5,
  fish: 1.5,
  fishRing: 3,
  springJan: 3,
  springRing: 1,
};
// Whether a landmark of kind k stands on tile i or within r hex steps of it.
// (the few landmark tiles kept per w.landmark array, listed again when setLandmark changes one; hex steps on the grid)
const listed = new WeakMap<Uint8Array, number[]>();
function near(w: Pick<World, 'landmark' | 'COLS'>, i: number, k: number, r: number) {
  if (!w.landmark || i < 0) return false;
  let tiles = listed.get(w.landmark);
  if (!tiles) listed.set(w.landmark, (tiles = landmarks(w)));
  const C = w.COLS,
    ay = (i / C) | 0,
    aq = (i % C) - ((ay - (ay & 1)) >> 1);
  for (const t of tiles) {
    if (w.landmark[t] !== k) continue;
    const by = (t / C) | 0,
      dq = aq - ((t % C) - ((by - (by & 1)) >> 1)),
      dr = ay - by;
    if ((Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2 <= r) return true;
  }
  return false;
}
// A gathering trip's take on tile i, as a share of an ordinary one: BONUS.forage by a giant oak, else 1.
const forageBonus = (w: Pick<World, 'landmark' | 'COLS'>, i: number) =>
  near(w, i, LANDMARK.OAK, BONUS.forageRing) ? BONUS.forage : 1;
// A fishing trip's catch from water tile i, as a share of an ordinary one: BONUS.fish by a seal skerry, else 1.
const fishBonus = (w: Pick<World, 'landmark' | 'COLS'>, i: number) =>
  near(w, i, LANDMARK.SEAL, BONUS.fishRing) ? BONUS.fish : 1;
// A talk's tie on tile i, as a share of an ordinary one: BONUS.talk by a giant oak, else 1.
const talkBonus = (w: Pick<World, 'landmark' | 'COLS'>, i: number) =>
  near(w, i, LANDMARK.OAK, BONUS.talkRing) ? BONUS.talk : 1;

// The warmth of the never-freezing springs laid into a world's normal: every land tile within BONUS.springRing of a spring gets a January
// mean of at least BONUS.springJan, and its growing degree-days again from its curve (world/climate growDegrees). Called by the generator
// once the landmarks are laid (before anything reads the world: sim/weather and sim/climate keep what they work out from the curve per
// world) and by the editor after it paints one.
function springWarmth(w: Pick<World, 'landmark' | 'COLS' | 'N' | 'tJan' | 'tJul' | 'gdd' | 'water'>) {
  for (let i = 0; i < w.N; i++)
    if (!w.water[i] && w.tJan[i] < BONUS.springJan && near(w, i, LANDMARK.SPRING, BONUS.springRing)) {
      w.tJan[i] = BONUS.springJan;
      w.gdd[i] = growDegrees(w.tJan[i], w.tJul[i]);
    }
}
// Whether a cairn on tile i stands for good: an erratic boulder within BONUS.cairnRing steps marks the border.
const lastingCairn = (w: Pick<World, 'landmark' | 'COLS'>, i: number) => near(w, i, LANDMARK.BOULDER, BONUS.cairnRing);

export {
  LANDMARK,
  LANDMARKS,
  BONUS,
  lastingCairn,
  kindAt,
  nameOf,
  setLandmark,
  landmarks,
  near,
  forageBonus,
  fishBonus,
  springWarmth,
  talkBonus,
};

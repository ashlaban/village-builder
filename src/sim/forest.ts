// @sys sim/forest [kernel]: felling, regrowth and clearing of forest tiles
import type { State, World, Village } from '../types.ts';
import { B, treeStage, setBiome, wooded } from '../world/biomes.ts';
import { YEAR_DAYS, WOOD } from './rules.ts';
import { emit } from './events.ts';
import { next } from './rng.ts';
import { costChanged, crow } from './routes.ts';
import { woodTaken } from './territory.ts';

const REGROW_YEARS = 30; // a partly felled tile regains its trees, linearly, in this many game years
// Hours to fell a wooded tile's trees and to grub out its stumps (VB-031; also thick scrub cleared, sim/spread).
const FELL_HOURS = 10,
  GRUB_HOURS = 6;

function stageChanged(st: State, tile: number, was: number) {
  if (treeStage(st.w, tile) !== was) st.treeDirty.add(tile);
}

// A tile with no trees left becomes meadow, for good unless the forest spreads back into it (sim/spread, which hears cutBare); a village
// whose wood held it reckons its wood again (sim/territory).
function clearTile(st: State, tile: number) {
  const w = st.w;
  w.trees[tile] = 0;
  w.treesMax[tile] = 0;
  st.regrow.delete(tile);
  setBiome(w, tile, B.MEADOW);
  st.treeDirty.add(tile);
  st.biomeDirty.add(tile);
  costChanged(st, tile);
  woodTaken(st, tile);
  emit(st, 'cutBare', { tile });
}

// The tiles a trip of village v may cut on: those of the village's wood that keep more than WOOD.thin of their trees, else those with any.
function woodTiles(st: State, v: Village) {
  const w = st.w,
    thick = v.wood.filter((t) => w.trees[t] > WOOD.thin * w.treesMax[t]);
  return thick.length ? thick : v.wood.filter((t) => w.trees[t] > 0);
}
// The tile a firewood trip of village v cuts on (VB-326), drawn when its job is posted from the stream rng.forest: evenly among its
// woodTiles; -1 when it has none.
function drawWood(st: State, v: Village) {
  const ts = woodTiles(st, v);
  return ts.length ? ts[Math.floor(next(st.rng.forest) * ts.length)] : -1;
}
// @tunable PICK (Proposed, 4 Dec; pawn controller step 4c, Kim's answers pending): the head's choice of the tile a felling trip of its
// household cuts on: of village v's woodTiles, the one whose walk there and back from `from` (its house) it reckons shortest, each walk
// as a head reckons it (sim/routes crow) times 1 + d × (2u - 1), u drawn from rng.forest, d = `sure` + `unseen` × (1 - its skill) (the
// spread of sim/outlook's DOUBT: a tenth either way under the best head, half under the worst), so that a poor head picks a worse tile
// more often. The value of every trip is one load, so the most per hour is the shortest walk. -1 when the wood has none.
const PICK = Object.freeze({ sure: 0.1, unseen: 0.4 });
function pickWood(st: State, v: Village, from: number, skill: number) {
  const d = PICK.sure + PICK.unseen * (1 - skill);
  let best = -1,
    least = Infinity;
  for (const t of woodTiles(st, v)) {
    const h = 2 * crow(st, from, t) * (1 + d * (2 * next(st.rng.forest) - 1));
    if (h < least) {
      least = h;
      best = t;
    }
  }
  return best;
}

// A completed firewood trip fells one tree on its tile: a forest tile grows it back (st.regrow), scrub as the front grows (sim/spread).
function fellTree(st: State, tile: number) {
  const w = st.w;
  if (tile < 0 || w.trees[tile] <= 0) return;
  const was = treeStage(w, tile);
  w.trees[tile] = Math.max(0, w.trees[tile] - 1);
  if (w.trees[tile] <= 0) {
    clearTile(st, tile);
    return;
  }
  if (wooded(w, tile)) st.regrow.add(tile);
  stageChanged(st, tile, was);
}

// Every tree standing on `tile` felled at once (a plot's or a new field's felling step, VB-031, VB-1525): the stumps stay until grubbed
// (clearTile), nothing grows back. Returns the trees felled, whole ones (ECON.woodPerTrip loads each: a plot's walls, a field's wood).
function fellAll(st: State, tile: number) {
  const w = st.w,
    n = Math.floor(w.trees[tile]);
  w.trees[tile] = 0;
  st.regrow.delete(tile);
  st.treeDirty.add(tile);
  return n;
}

// Once a game day: tiles with some trees but fewer than their maximum grow back.
function growTrees(st: State) {
  const w = st.w;
  for (const tile of st.regrow) {
    const max = w.treesMax[tile],
      was = treeStage(w, tile);
    w.trees[tile] = Math.min(max, w.trees[tile] + max / (REGROW_YEARS * YEAR_DAYS));
    if (w.trees[tile] >= max) st.regrow.delete(tile);
    stageChanged(st, tile, was);
  }
}
export { FELL_HOURS, GRUB_HOURS, wooded, fellAll, fellTree, drawWood, pickWood, woodTiles, PICK, growTrees, clearTile };

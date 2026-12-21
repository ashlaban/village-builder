// @sys world/cliffs [kernel]: the cliffs of the land: which sides of a tile are a cliff, and which of the two tiles is the top
import type { World } from '../types.ts';

// A cliff is a face too steep to walk, narrower than a tile (a hex is 150 m across), so it lies on the side between two tiles (Kim,
// 20 Dec 2026: a hard block, with an above and a below). w.cliff holds a tile's six sides as bits, in w.nb's order, set on both tiles
// of a side, and w.brow those of them the tile is the top of. The generator lays them on the land's drops, the higher tile the top, and
// the editor's hand anywhere on land, whatever the heights (gen/cliffs); a world made by hand
// (the tests' tiny worlds) may have none, so every question answers for a world without w.cliff too.
type Cliffs = Pick<World, 'cliff' | 'nb'>;

// Whether the side of tile i toward its neighbour in direction d (w.nb's order) is a cliff.
const cliffSide = (w: Pick<World, 'cliff'>, i: number, d: number) => !!w.cliff && ((w.cliff[i] >> d) & 1) === 1;
// Whether a cliff lies between the neighbouring tiles a and b: no step crosses it, up or down.
function cliffBetween(w: Cliffs, a: number, b: number) {
  const c = w.cliff;
  if (!c || !c[a]) return false;
  for (let d = 0; d < 6; d++) if ((c[a] >> d) & 1 && w.nb[a * 6 + d] === b) return true;
  return false;
}
// Whether tile i has a cliff on any side.
const cliffed = (w: Pick<World, 'cliff'>, i: number) => !!w.cliff && w.cliff[i] !== 0;
// Whether tile i is the top of the cliff on its side d.
const cliffTop = (w: Pick<World, 'brow'>, i: number, d: number) => ((w.brow[i] >> d) & 1) === 1;
// The height a cliff's top and foot are told by: the land's, or the water's surface (w.level).
const cliffHeight = (w: Pick<World, 'he' | 'water' | 'level'>, i: number) =>
  Math.max(0, w.water[i] ? (w.level ? w.level[i] : 0) : w.he[i]);
// Every cliff of the world once, as [top, foot, d]: the higher tile, the lower, and the side's direction from the top.
function cliffList(w: Pick<World, 'cliff' | 'brow' | 'nb' | 'N'>) {
  const out: [number, number, number][] = [];
  if (!w.cliff) return out;
  for (let i = 0; i < w.N; i++) {
    if (!w.cliff[i]) continue;
    for (let d = 0; d < 6; d++) {
      const j = w.nb[i * 6 + d];
      if (j >= 0 && cliffTop(w, i, d)) out.push([i, j, d]);
    }
  }
  return out;
}
export { cliffSide, cliffTop, cliffBetween, cliffed, cliffHeight, cliffList };

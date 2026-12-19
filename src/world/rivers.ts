// @sys world/rivers [kernel]: what the water running through a tile is called, by its flow
import type { World } from '../types.ts';

// A river tile's w.river (its catchment) below `brook` is a brook, below `stream` a stream, and a river from there: the names the drawn
// widths 8 and 16 gave at the default hex size R = 28 (Kim, 23 November: the name goes by the flow, not by how wide it is drawn); a
// brook ends at 40 (Kim, 19 Dec 2026), and is waded anywhere (gen/rivers).
const KIND = { brook: 40, stream: 225 };
// What the tile card calls the water through tile i, or null.
const kind = (w: World, i: number) =>
  !w.river[i] ? null : w.river[i] < KIND.brook ? 'Brook' : w.river[i] < KIND.stream ? 'Stream' : 'River';
export { KIND, kind };

// @sys world/rivers [kernel]: what the water running through a tile is called, by its flow, and where it runs white, by its drop
import type { World } from '../types.ts';

// A river tile's w.river (its catchment) below `brook` is a brook, below `stream` a stream, and a river from there: the names the drawn
// widths 8 and 16 gave at the default hex size R = 28 (Kim, 23 November: the name goes by the flow, not by how wide it is drawn); a
// brook ends at 40 (Kim, 19 Dec 2026), and is waded anywhere (gen/rivers).
const KIND = { brook: 40, stream: 225 };
// What the tile card calls the water through tile i, or null.
const kind = (w: World, i: number) =>
  !w.river[i] ? null : w.river[i] < KIND.brook ? 'Brook' : w.river[i] < KIND.stream ? 'Stream' : 'River';
// White water where a river drops steeply (Kim, 22 Dec 2026): from `rapid` metres down a tile's course rapids, from `fall` metres a fall.
const WHITE = { rapid: 8, fall: 20 };
type Course = Pick<World, 'river' | 'riverTo' | 'water' | 'he' | 'metres'> & { level?: Float32Array };
// The metres river tile i's water drops to the next tile of its course, a lake's surface or the sea's included.
function dropOf(w: Course, i: number) {
  const j = w.riverTo[i];
  return (w.he[i] - (w.water[j] ? (w.level ? w.level[j] : 0) : w.he[j])) * w.metres;
}
// How white tile i's river runs: 0 not (a brook never does), 1 rapids, 2 a fall.
function whiteOf(w: Course, i: number) {
  const drop = w.river[i] >= KIND.brook && !w.water[i] ? dropOf(w, i) : 0;
  return drop >= WHITE.fall ? 2 : drop >= WHITE.rapid ? 1 : 0;
}
export { KIND, kind, dropOf, whiteOf };
export type { Course };

// @sys sim/lands [kernel]: which tiles hang together on foot, so that a way to another island is told impossible without a search
import type { World } from '../types.ts';
import type { Steps } from './walking.ts';
// Whether no route can lead between tiles a and b whatever it costs: they lie on lands no open step joins (another island, and no ice).
// A search finds it only by walking the whole of a's land, and most pairs of farms in an archipelago are such (1 Jan 2027: three of four,
// 2 ms each, several a household of the night's planning). Each open tile has its land's number (`lands`, in one sweep); a closed end (a
// house) lies on those of the open tiles round it. A house's gate is not asked, and a tile closed since keeps its number: lands may be
// told as one that are not, when the search answers, never as apart that are one.
function landsApart(w: World, T: Steps, a: number, b: number) {
  const L = T.lands || (T.lands = landsOf(w, T)),
    on = (t: number, l: number) => {
      if (L[t] >= 0) return L[t] === l;
      for (let d = 0; d < 6; d++) if (T.slope[t * 6 + d] < Infinity && L[w.nb[t * 6 + d]] === l) return true;
      return false;
    };
  if (L[a] >= 0) return !on(b, L[a]) && !beside(w, a, b);
  for (let d = 0; d < 6; d++) {
    const j = w.nb[a * 6 + d];
    if (j === b || (T.slope[a * 6 + d] < Infinity && L[j] >= 0 && on(b, L[j]))) return false;
  }
  return true;
}
function beside(w: World, a: number, b: number) {
  for (let d = 0; d < 6; d++) if (w.nb[a * 6 + d] === b) return true;
  return false;
}
function landsOf(w: World, { cost, slope }: Steps) {
  const L = new Int32Array(w.N).fill(-1),
    q = new Int32Array(w.N);
  let n = 0;
  for (let i = 0; i < w.N; i++) {
    if (L[i] >= 0 || !(cost[i] < Infinity)) continue;
    let tail = 0;
    q[tail++] = i;
    L[i] = n;
    for (let head = 0; head < tail; head++)
      for (let d = 0; d < 6; d++) {
        const k = q[head] * 6 + d,
          j = w.nb[k];
        if (j < 0 || L[j] >= 0 || !(cost[j] < Infinity) || slope[k] === Infinity) continue;
        L[j] = n;
        q[tail++] = j;
      }
    n++;
  }
  return L;
}
export { landsApart };

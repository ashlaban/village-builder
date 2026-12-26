// @sys gen/cliffs [kernel]: where the generator lays cliffs: the sharpest steps of the relief, in runs, never walling land off
import type { World } from '../types.ts';
import { FACE } from '../world/terrain.ts';

// @tunable CLIFFS: the generator's cliffs (Kim, 21 Dec 2026). A side between two tiles is a cliff where the land drops at least `drop`
// metres across it (GenOptions cliffs, `drop` when none is given; water at its own level, so a high shore is a sea cliff) and no
// sharper step continues the fall: none down from its foot, none down onto its top. So a hillside gets one cliff where it is steepest,
// not a stair of them. Cliffs that touch at a corner make a run; a run of fewer than `run` sides is dropped (a lone face reads as a
// mistake). No cliff stands on a side of a river's tile (a fall is for later), nor between two water tiles. And no land is walled off: where
// the cliffs would cut ground from the rest of its island, the lowest of them are left out until it is joined again (`lay`).
// drop: the least drop of a world raised with no choice made, the game's own worlds (Kim, 21 Dec 2026: cliffs in the game); levels:
// the drops the editor's Cliffs choice stands for (none, few, some, many), in metres.
const CLIFFS = { run: 3, drop: FACE, levels: [0, 45, 35, 25] };

type Land = Pick<World, 'N' | 'nb' | 'he' | 'water' | 'hx' | 'hy' | 'R'> & {
  level: Float32Array;
  river?: World['river'];
};

type Face = { top: number; foot: number; d: number; m: number; ends: string[] };
// The height a side's fall is told by: the land's, or the water's surface (0 at sea, a lake's own level).
const height = (t: Land, i: number) => Math.max(0, t.water[i] ? t.level[i] : t.he[i]);
// Every side the land falls at least `drop` metres across, from its top, that is the sharpest step of its fall (CLIFFS).
function faces(t: Land, metres: number, drop: number) {
  const { N, nb, water, hx, hy, R } = t,
    fall = (i: number, j: number) => (height(t, i) - height(t, j)) * metres, // metres down from i to j
    wet = (i: number) => !!t.river && t.river[i] > 0,
    key = (x: number, y: number) => Math.round(x * 2) + ',' + Math.round(y * 2),
    out: Face[] = [];
  for (let i = 0; i < N; i++) {
    if (water[i] || wet(i)) continue;
    for (let d = 0; d < 6; d++) {
      const j = nb[i * 6 + d];
      if (j < 0 || wet(j)) continue;
      const m = fall(i, j);
      if (m < drop) continue;
      let sharpest = true;
      for (let e = 0; e < 6 && sharpest; e++) {
        const below = nb[j * 6 + e],
          above = nb[i * 6 + e];
        if (below >= 0 && below !== i && fall(j, below) > m) sharpest = false;
        if (above >= 0 && above !== j && fall(above, i) > m) sharpest = false;
      }
      if (!sharpest) continue;
      // the side's two corners, named by where they lie, so that faces meeting at a corner find each other
      const mx = (hx[i] + hx[j]) / 2,
        my = (hy[i] + hy[j]) / 2,
        l = Math.hypot(hx[j] - hx[i], hy[j] - hy[i]),
        px = (-(hy[j] - hy[i]) / l) * (R / 2),
        py = ((hx[j] - hx[i]) / l) * (R / 2);
      out.push({ top: i, foot: j, d, m, ends: [key(mx + px, my + py), key(mx - px, my - py)] });
    }
  }
  return out;
}
// The faces that stand in a run of at least CLIFFS.run, a run being faces joined through shared corners.
function inRuns(all: Face[]) {
  const at = new Map<string, Face[]>();
  for (const f of all)
    for (const c of f.ends) {
      const l = at.get(c);
      if (l) l.push(f);
      else at.set(c, [f]);
    }
  const seen = new Set<Face>();
  let kept: Face[] = [];
  for (const f of all) {
    if (seen.has(f)) continue;
    const run = [f];
    seen.add(f);
    for (let q = 0; q < run.length; q++)
      for (const c of run[q].ends)
        for (const g of at.get(c) || [])
          if (!seen.has(g)) {
            seen.add(g);
            run.push(g);
          }
    if (run.length >= CLIFFS.run) kept = kept.concat(run);
  }
  return kept;
}
// The faces of `kept` that wall no land off: the land's tiles are joined over every side that is no cliff, then the lowest cliffs
// that still part two pieces of ground are left out (the fewest that join them, lowest first).
function open(t: Land, kept: Face[]) {
  const { N, nb, water } = t,
    part = new Int32Array(N);
  for (let i = 0; i < N; i++) part[i] = i;
  const find = (i: number) => {
    while (part[i] !== i) i = part[i] = part[part[i]];
    return i;
  };
  const barred = new Set<number>();
  for (const f of kept) {
    barred.add(f.top * 6 + f.d);
    barred.add(f.foot * 6 + ((f.d + 3) % 6));
  }
  for (let i = 0; i < N; i++) {
    if (water[i]) continue;
    for (let d = 0; d < 6; d++) {
      const j = nb[i * 6 + d];
      if (j > i && !water[j] && !barred.has(i * 6 + d)) part[find(i)] = find(j);
    }
  }
  return [...kept]
    .sort((a, b) => a.m - b.m || a.top - b.top || a.d - b.d)
    .filter((f) => {
      if (water[f.foot]) return true;
      const a = find(f.top),
        b = find(f.foot);
      if (a !== b) part[a] = b; // this cliff would wall ground off: left out
      return a === b;
    });
}
// The cliffs of the land t for a least drop of `drop` metres (`metres`: what w.he 1 stands for): { cliff, brow }, a tile's sides as
// bits in w.nb's order (world/cliffs). CLIFFS.drop when no drop is given; none at 0.
function lay(t: Land, metres: number, drop = CLIFFS.drop) {
  const cliff = new Uint8Array(t.N),
    brow = new Uint8Array(t.N);
  if (!(drop > 0)) return { cliff, brow };
  // the runs are asked again of what `open` leaves: a cliff left out may cut its run short
  for (const f of inRuns(open(t, inRuns(faces(t, metres, drop))))) {
    cliff[f.top] |= 1 << f.d;
    brow[f.top] |= 1 << f.d;
    cliff[f.foot] |= 1 << ((f.d + 3) % 6);
  }
  return { cliff, brow };
}
// ---- by hand (the editor's Cliff brush) ----
// The side between two tiles, laid by hand, is named by its key: the lower-numbered tile's number times 6, and its direction to the other.
type Hand = Pick<World, 'cliff' | 'brow' | 'nb' | 'water'>;
// A side's key from either of its tiles, or -1 at the map's edge.
function keyOf(w: Pick<World, 'nb'>, i: number, d: number) {
  const j = w.nb[i * 6 + d];
  return j < 0 ? -1 : i < j ? i * 6 + d : j * 6 + ((d + 3) % 6);
}
// What stands on side `key`: 0 no cliff, 1 a cliff with the lower-numbered tile its top, 2 with the other.
function get(w: Hand, key: number) {
  const i = (key / 6) | 0,
    d = key % 6;
  return !((w.cliff[i] >> d) & 1) ? 0 : (w.brow[i] >> d) & 1 ? 1 : 2;
}
// Lays what `get` tells on side `key`; the land stands over the water whatever is asked. True if anything changed; none between two
// water tiles. Heights are not moved: a cliff by hand is a face on the land as it is.
function set(w: Hand, key: number, to: number) {
  const i = (key / 6) | 0,
    d = key % 6,
    j = w.nb[key],
    e = (d + 3) % 6;
  if (j < 0 || (w.water[i] && w.water[j])) return false;
  const v = !to ? 0 : w.water[i] ? 2 : w.water[j] ? 1 : to;
  if (get(w, key) === v) return false;
  const put = (a: Uint8Array, t: number, k: number, on: boolean) => {
    a[t] = on ? a[t] | (1 << k) : a[t] & ~(1 << k);
  };
  put(w.cliff, i, d, v > 0);
  put(w.cliff, j, e, v > 0);
  put(w.brow, i, d, v === 1);
  put(w.brow, j, e, v === 2);
  return true;
}
export { CLIFFS, lay, keyOf, get, set };

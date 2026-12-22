// @sys gen/skerry [kernel]: the seal skerry the generator raises out of the sea off a coast where farms will lie, when no natural one is near them
// design.md section 17, Natural landmarks (Kim, 22 Dec 2026: a bare islet near a farmed coast is rare, so one is raised). gen/landmarks
// says when and gives the country's weight; here are the site and the tiles. Listed before gen/landmarks.
import type { World } from '../types.ts';
import { B } from '../world/biomes.ts';
import { layersOf } from '../world/terrain.ts';

// @tunable RAISED: the raised islet (Proposed, 22 Dec 2026): its seal tile `off` steps from the nearest land, so that the water off that
// coast is within the seals' fishing ring and a sound of open water stays between; its second tile no nearer land; `river` the steps kept
// from a river's mouth, so that none is stopped; `height` metres above the sea; the sea floor falls away from it by `fall` metres a tile's
// circumradius (87 m), shoaling the sea as far as `shoal` of them; `moist` its ground, of 0 to 1.
const RAISED = { off: 3, river: 4, height: 3, fall: 6, shoal: 4, moist: 0.3 };

type Sea = Pick<
  World,
  | 'N'
  | 'nb'
  | 'water'
  | 'ocean'
  | 'river'
  | 'landDist'
  | 'he'
  | 'hp'
  | 'hm'
  | 'metres'
  | 'rain'
  | 'biome'
  | 'soil'
  | 'veg'
  | 'elev'
  | 'STEP'
  | 'CW'
  | 'CH'
  | 'hx'
  | 'hy'
  | 'R'
> & { offLimits: (i: number) => boolean }; // the sea along the map's border, where no land lies (gen.ts BORDER)
// The kind of open sea `far` steps from the nearest land.
const seaOf = (far: number) => (far <= 2 ? B.SHALLOW : far <= 12 ? B.SEA : B.DEEP);
// The tiles within n steps of tile i, nearest first, i among them; null where the map ends within them.
function around(g: Pick<World, 'nb'>, i: number, n: number) {
  const out = [i],
    seen = new Set(out);
  for (let r = 0, from = 0; r < n; r++) {
    const to = out.length;
    for (; from < to; from++)
      for (let d = 0; d < 6; d++) {
        const j = g.nb[out[from] * 6 + d];
        if (j < 0) return null;
        if (!seen.has(j)) (seen.add(j), out.push(j));
      }
  }
  return out;
}
// The second tile of an islet raised at tile i, the one farthest from land; -1 where none can be raised.
function site(g: Sea, i: number) {
  if (!g.ocean[i] || g.landDist[i] !== RAISED.off || g.offLimits(i)) return -1;
  const near = around(g, i, RAISED.river);
  if (!near || near.some((j) => g.river[j] > 0)) return -1;
  let two = -1;
  for (const j of near.slice(1, 7))
    if (g.ocean[j] && !g.offLimits(j) && g.landDist[j] >= RAISED.off && (two < 0 || g.landDist[j] > g.landDist[two]))
      two = j;
  return two;
}
// The islet's height at a distance of `far` circumradii from the middle of one of its tiles, in units of w.he: its top, then the sea floor
// falling away from it.
const slope = (g: Sea, far: number) => (far <= 0.8 ? RAISED.height : (0.8 - far) * RAISED.fall) / g.metres;
// The height grid and the sea floor of the tiles raised to that round tile t, so that the sea is shoal there.
function lift(g: Sea, t: number) {
  const far = (x: number, y: number) => Math.hypot(x - g.hx[t], y - g.hy[t]) / g.R,
    from = (at: number) => Math.max(0, Math.ceil((at - RAISED.shoal * g.R) / g.STEP)),
    to = (at: number, cells: number) => Math.min(cells - 1, Math.floor((at + RAISED.shoal * g.R) / g.STEP));
  for (let y = from(g.hy[t]); y <= to(g.hy[t], g.CH); y++)
    for (let x = from(g.hx[t]); x <= to(g.hx[t], g.CW); x++) {
      const d = far(x * g.STEP, y * g.STEP),
        k = y * g.CW + x;
      if (d <= RAISED.shoal) g.elev[k] = Math.max(g.elev[k], slope(g, d));
    }
  for (const j of around(g, t, 2) ?? []) if (g.ocean[j]) g.he[j] = Math.max(g.he[j], slope(g, far(g.hx[j], g.hy[j])));
}
// The islet of tiles i and two raised in place: bare rock a little above the sea, the lowest of the land, with the rain of the nearest
// coast, and the sea's distance to land and its kind laid again round it.
function raise(g: Sea, i: number, two: number) {
  const coast = (around(g, i, RAISED.off) ?? []).find((j) => !g.water[j]),
    isle = [i, two];
  for (const t of isle) {
    g.water[t] = g.ocean[t] = 0;
    g.he[t] = RAISED.height / g.metres;
    g.hp[t] = 0;
    g.hm[t] = RAISED.moist;
    g.rain[t] = coast === undefined ? 0 : g.rain[coast];
    g.biome[t] = B.ROCKS;
    [g.soil[t], g.veg[t]] = layersOf(B.ROCKS, false);
    g.landDist[t] = 0;
  }
  for (const t of isle) lift(g, t);
  for (let h = 0; h < isle.length; h++)
    for (let d = 0; d < 6; d++) {
      const j = g.nb[isle[h] * 6 + d];
      if (j < 0 || g.landDist[j] <= g.landDist[isle[h]] + 1) continue;
      g.landDist[j] = g.landDist[isle[h]] + 1;
      if (g.ocean[j]) g.biome[j] = seaOf(g.landDist[j]);
      isle.push(j);
    }
}
export { RAISED, seaOf, site, raise };
export type { Sea };

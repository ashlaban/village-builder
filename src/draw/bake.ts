// @sys draw/bake [presentation]: rasterizing the map into levels of detail, including land, water and decorations
import type { World } from '../types.ts';
import { hexLocator, hexAt, csample, inside } from '../world/grid.ts';
import { cliffBetween, cliffed } from '../world/cliffs.ts';
import { B, treeStage } from '../world/biomes.ts';
import { LANDMARK, kindAt } from '../world/landmarks.ts';
import { mulberry32 } from '../gen/noise.ts';
import { PIGMENTS, SEA, LAKE } from './pigments.ts';
import * as Season from './season.ts';
import * as M_draw_paths from './paths.ts';
import * as M_draw_rivers from './rivers.ts';
import * as M_draw_marks from './marks.ts';
import type { Ctx, Mark, Sprites } from './marks.ts';
import type { Paint } from './paint.ts';

// Level-of-detail pyramid: every chunk is TEX x TEX texels; each level up covers 3x3 chunks of the one below.
const TEX = 512;
const LV = [
  { size: 512, scale: 1 },
  { size: 1536, scale: 1 / 3 },
  { size: 4608, scale: 1 / 9 },
];
// The tiles' season looks (a code a tile), or none (summer's).
type Looks = Uint8Array | null;
// Stops the bake where its data is missing, rather than painting a tile wrong.
const missing = (what: string): never => {
  throw new Error(`missing ${what}`);
};
const byY = (a: Mark, b: Mark) => a.y - b.y;

// The open sea's depth, mid band SEA[3]: what the far sea mostly is, and the colour past the map's edge (page/setup's background).
const OPEN = 0.75;

// Low-resolution water colour layer, one texel per coarse cell: a painted sea, in flat bands of blue-grey that darken away from the
// land, each blended into the next over a narrow edge; a lake is one flat colour.
// P: the world's paint (draw/paint).
function bakeWater(w: World, P: Paint, ctx: CanvasRenderingContext2D) {
  const { CW, CH, elev, KS, STEP } = w;
  const img = ctx.createImageData(CW, CH),
    D = img.data;
  // Toward the map's edge the sea settles into the open sea's band (OPEN), the stage's background beyond the edge (page/setup), so the map
  // blends into the sea the camera may look out on (page/setup clampCam): the last EDGE map units inside its outline (world/grid inside,
  // a rectangle or a hexagon), in a smooth ramp.
  const EDGE = 900 * KS;
  for (let cy = 0; cy < CH; cy++)
    for (let cx = 0; cx < CW; cx++) {
      const k = cy * CW + cx,
        i = P.chex[k];
      let c = LAKE;
      if (!(i >= 0 && w.biome[i] === B.LAKE)) {
        const x = cx * STEP,
          y = cy * STEP,
          e = Math.max(0, 1 - Math.max(0, inside(w, x, y)) / EDGE),
          t = e * e * (3 - 2 * e),
          sea =
            0.85 * (1 - Math.exp(-P.cdist[k] / ((120 + w.macro[k] * 70) * KS))) +
            0.15 * Math.min(1, Math.max(0, -elev[k]) * 1.5),
          depth = sea + (OPEN - sea) * t;
        const u = Math.max(0, Math.min(0.9999, depth)) * (SEA.length - 1),
          n = Math.floor(u + 0.5),
          fr = u + 0.5 - n;
        const a = SEA[Math.max(0, n - 1)],
          b = SEA[n],
          q = n > 0 && fr < 0.12 ? 0.5 + fr / 0.24 : 1;
        c = [a[0] + (b[0] - a[0]) * q, a[1] + (b[1] - a[1]) * q, a[2] + (b[2] - a[2]) * q];
      }
      D[k * 4] = c[0];
      D[k * 4 + 1] = c[1];
      D[k * 4 + 2] = c[2];
      D[k * 4 + 3] = 255;
    }
  ctx.putImageData(img, 0, 0);
}

// One chunk of the land layer at level l (0 = full detail), in the world's paint P. Transparent over open water.
// Generator: yields every 16 texel rows so the caller can spread work across frames. look: the tiles' season looks (draw/season
// tileLooks), or none for summer's: the land tinted and under snow, the water iced, a tile at a time (VB-083).
const INK = [44, 32, 28]; // the contour's colour (page/farmart's MP.line)
// How the relief's light tells on the land (Kim, 21 Dec 2026): it nears `most` in a smooth curve instead of stopping at a limit, so that a
// steep side keeps its biome's colour; `half` is the slope of the light where the curve bends; `tint` is the colour it leans to, by `lean`
// of its strength: a cool shadow, a warm lit side.
const LIGHT = Object.freeze({
  dark: { most: 0.42, half: 0.42, tint: [70, 84, 116], lean: 0.45 },
  lit: { most: 0.13, half: 0.3, tint: [255, 236, 190], lean: 0.3 },
});
// The colour rgb (three numbers, changed in place) under the light sh (the relief's, less 1), which tells on its biome by `shade`.
function lightOn(rgb: number[], sh: number, shade: number) {
  const side = sh < 0 ? LIGHT.dark : LIGHT.lit,
    told = side.most * Math.tanh(Math.abs(sh) / side.half) * shade,
    lean = told * side.lean,
    f = (sh < 0 ? 1 - told : 1 + told) * (1 - lean);
  for (let n = 0; n < 3; n++) rgb[n] = rgb[n] * f + side.tint[n] * lean;
}
// The brush texture `tile` (draw/paint) at x, y, bilinear.
function noiseAt(tile: Float32Array, x: number, y: number) {
  const xf = Math.floor(x),
    yf = Math.floor(y),
    tx = x - xf,
    ty = y - yf;
  const x0 = xf & 255,
    y0 = yf & 255,
    x1 = (x0 + 1) & 255,
    y1 = (y0 + 1) & 255;
  const a = tile[y0 * 256 + x0],
    b = tile[y0 * 256 + x1],
    c = tile[y1 * 256 + x0],
    d = tile[y1 * 256 + x1];
  return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
}
// Two kinds of ground meet on a wandering line, not on the hexagon's side (Kim, 21 Dec 2026): how far it strays from the side at most, in
// map units, and how far off the water it begins, so that the coast keeps its contour.
const WANDER = Object.freeze({ far: 13, shore: 3 });
// Whether land tile i's ground may run into its neighbour j's, or j's into it: not over water, a cliff, or a field's or yard's straight side.
const runsInto = (w: World, i: number, j: number) =>
  j >= 0 && !w.water[j] && !(w.dev && (w.dev[i] || w.dev[j])) && !cliffBetween(w, i, j);
// Whether tile i meets another kind of ground, or the same in another season's look.
function meetsOther(w: World, i: number, look: Looks) {
  for (let d = 0; d < 6; d++) {
    const j = w.nb[i * 6 + d];
    if (!runsInto(w, i, j)) continue;
    if (w.biome[j] !== w.biome[i] || (look && Season.tintOf(look[j]) !== Season.tintOf(look[i]))) return true;
  }
  return false;
}
// The tile whose ground is painted at x, y, which lies in land tile i, dx, dy from its middle: i itself, or a neighbour it wanders into;
// -1 by the shore, where the coast's own jitter holds.
function groundAt(w: World, tile: Float32Array, i: number, x: number, y: number, dx: number, dy: number) {
  const a = dx,
    b = 0.5 * dx - 0.866 * dy,
    c = -0.5 * dx - 0.866 * dy;
  if (w.AP - Math.max(Math.abs(a), Math.abs(b), Math.abs(c)) > WANDER.far) return i;
  for (let d = 0; d < 6; d++) {
    const off = d % 3 === 0 ? a : d % 3 === 1 ? b : c,
      j = w.nb[i * 6 + d];
    if (w.AP - (d < 3 ? off : -off) < WANDER.shore && (j < 0 || w.water[j])) return -1;
  }
  const j = hexAt(
    w,
    x + (noiseAt(tile, x * 1.3, y * 1.3) - 0.5) * 2 * WANDER.far,
    y + (noiseAt(tile, x * 1.3 + 97, y * 1.3 + 31) - 0.5) * 2 * WANDER.far,
  );
  return j !== i && runsInto(w, i, j) ? j : i;
}
function* bakeChunk(w: World, P: Paint, l: number, cx: number, cy: number, img: ImageData, look: Looks = null) {
  const { W, H, AP, COLS, biome, nb, water, ocean, landDist } = w,
    { tile, tr, tg, tb } = P,
    shade = l === 2 ? P.shade : P.soft;
  const lv = LV[l],
    inv = 1 / lv.scale,
    x0 = cx * lv.size,
    y0 = cy * lv.size;
  const full = l === 0,
    far = l === 2;
  const D = img.data,
    loc = hexLocator(w),
    o = [0, 0],
    rgb = [0, 0, 0],
    pr = new Float32Array(6);
  // the ice on water tile i by its own look: a lake's from the frost, the sea's by its own dates (sim/climate seaIce)
  const iceOf = (i: number, looks: Uint8Array) => (ocean[i] ? Season.seaOf(looks[i]) : Season.lakeOf(looks[i]));
  // the contour of the coast, in map units: at least most of a texel wide, blended over half a texel
  const COAST = Math.max(1.5, 0.8 * inv),
    SOFT = 0.5 * inv;
  const tn = (x: number, y: number) => noiseAt(tile, x, y);
  let of = -1, // the tile last asked about, and whether its ground meets another kind
    meets = false;
  for (let ty = 0; ty < TEX; ty++) {
    const y = y0 + (ty + 0.5) * inv;
    if (y < H)
      for (let tx = 0, p = ty * TEX * 4; tx < TEX; tx++, p += 4) {
        const x = x0 + (tx + 0.5) * inv;
        if (x >= W) break;
        let i = loc(x, y, o);
        if (i < 0 || (water[i] && (far || landDist[i] > 1) && !(look && iceOf(i, look)))) continue;
        let dx = o[0],
          dy = o[1];
        if (!far && !water[i] && i !== of) {
          of = i;
          meets = meetsOther(w, i, look);
        }
        const ground = !far && !water[i] && meets ? groundAt(w, tile, i, x, y, dx, dy) : -1;
        if (ground >= 0) {
          if (ground !== i) dx = dy = 0; // inside the neighbour's ground, clear of its sides
          i = ground;
        } else if (full) {
          // hand-painted tile edges: jitter only matters near an edge, and only re-locates within 2.4 units of one
          const ed0 = AP - Math.max(Math.abs(dx), Math.abs(0.5 * dx - 0.866 * dy), Math.abs(-0.5 * dx - 0.866 * dy));
          if (ed0 < 7.6) {
            const jx = (tn(x * 0.09, y * 0.09) - 0.5) * 3.2,
              jy = (tn(x * 0.09 + 97, y * 0.09 + 31) - 0.5) * 3.2;
            if (ed0 < 2.4) {
              i = loc(x + jx, y + jy, o);
              if (i < 0) continue;
              dx = o[0];
              dy = o[1];
            } else {
              dx += jx;
              dy += jy;
            }
          }
        }
        const pa = dx,
          pb = 0.5 * dx - 0.866 * dy,
          pc = -0.5 * dx - 0.866 * dy;
        if (water[i]) {
          const ic = look ? iceOf(i, look) : 0;
          if (ic) {
            // ice: flat, mottled, with streaks along the wind; the land's contour runs round it as round open water
            const c = Season.ICE_RGB[ic] ?? missing(`ice colour ${ic}`),
              s = Season.ICE_STREAK[ic] ?? missing(`ice streak ${ic}`),
              m = 1 + (tn(x * 0.05 + 5, y * 0.05 + 11) - 0.5) * 0.08,
              q = tn(x * 0.03 + 17, y * 0.22 + 3) > 0.66 ? 0.7 : 0;
            D[p] = (c[0] + (s[0] - c[0]) * q) * m;
            D[p + 1] = (c[1] + (s[1] - c[1]) * q) * m;
            D[p + 2] = (c[2] + (s[2] - c[2]) * q) * m;
            D[p + 3] = 255;
            continue;
          }
          if (far) continue;
          // the shore: a band of limewash along the land and, on the closer levels, one fine line off it
          let md = 99;
          pr[0] = pa;
          pr[1] = pb;
          pr[2] = pc;
          pr[3] = -pa;
          pr[4] = -pb;
          pr[5] = -pc;
          for (let d = 0; d < 6; d++) {
            const j = nb[i * 6 + d];
            if (j >= 0 && !water[j] && AP - pr[d] < md) md = AP - pr[d];
          }
          const A =
            Math.max(md < 3.2 ? 0.86 : 0, Math.max(0, 1 - Math.abs(md - 7.6) / (0.55 * Math.max(1, inv * 0.6))) * 0.5) *
            (ocean[i] ? 1 : 0.7);
          if (A > 0.002) {
            D[p] = 238;
            D[p + 1] = 238;
            D[p + 2] = 222;
            D[p + 3] = A * 255;
          }
          continue;
        }
        // Land, as a mural's ground: the tile's flat pigment with the mottling of old plaster, under the light of the land's own relief
        // (so that height reads), with no bevel round a tile: one dark contour along the coast.
        const bt = biome[i];
        let f = 1 + (tn(x * 0.045 + 7, y * 0.045 + 3) - 0.5) * 0.07;
        if (!far) f += (tn(x * 0.8, y * 0.8) - 0.5) * 0.035;
        else if (bt === B.FOREST || bt === B.PINE) f *= tn(x * 0.12, y * 0.12) > 0.5 ? 1.04 : 0.9; // far view: canopy stands in for the trees
        const sh = csample(w, shade, x, y) - 1;
        const aa = Math.abs(pa),
          ab = Math.abs(pb),
          ac = Math.abs(pc);
        let mp, dir;
        if (aa >= ab && aa >= ac) {
          mp = aa;
          dir = pa > 0 ? 0 : 3;
        } else if (ab >= ac) {
          mp = ab;
          dir = pb > 0 ? 1 : 4;
        } else {
          mp = ac;
          dir = pc > 0 ? 2 : 5;
        }
        const ed = AP - mp,
          jn = nb[i * 6 + dir];
        let k = 0;
        if (jn >= 0 && water[jn]) k = Math.min(1, Math.max(0, (COAST - ed) / SOFT)) * (far ? 0.8 : 1);
        rgb[0] = tr[i];
        rgb[1] = tg[i];
        rgb[2] = tb[i];
        const m = look && Season.MIX[Season.tintOf(look[i])][bt];
        for (let n = 0; n < 3; n++) rgb[n] = (m ? rgb[n] + (m[n] - rgb[n]) * m[3] : rgb[n]) * f;
        lightOn(rgb, sh, (PIGMENTS[bt] ?? missing(`pigment ${bt}`)).shade);
        for (let n = 0; n < 3; n++) D[p + n] = rgb[n] + (INK[n] - rgb[n]) * k;
        D[p + 3] = 255;
      }
    if ((ty & 15) === 15) yield ty / TEX;
  }
}

// A wood's trees (Kim, 21 Dec 2026: a wood, not an orchard): the fewest on a full tile, how far from its middle they stand, in tile radii,
// so that the wood runs on over the tiles' sides, and a tree's size, the least and the most more. By a field, a yard or a cliff they keep in,
// for those are drawn over a crown that leans across the side.
const WOOD = Object.freeze({ trees: 9, room: 0.86, edged: 0.62, least: 0.72, more: 0.5 });
function edged(w: World, i: number) {
  if (cliffed(w, i)) return true;
  if (w.dev) for (let d = 0; d < 6; d++) if (w.nb[i * 6 + d] >= 0 && w.dev[w.nb[i * 6 + d]]) return true;
  return false;
}
// The trees of wooded tile i, as many of its full count as its trees' stage shows, into items; each tree is drawn from rnd whether or not
// it is shown, so that the others stand still as the wood is felled.
type Spot = (radii: number) => number[];
function woodOn(w: World, i: number, pines: boolean, tint: number, rnd: () => number, spot: Spot, items: Mark[]) {
  const n = WOOD.trees + ((rnd() * 2.4) | 0),
    room = edged(w, i) ? WOOD.edged : WOOD.room,
    shown = w.trees ? Math.max(1, Math.round((n * treeStage(w, i)) / 4)) : n;
  for (let k = 0; k < n; k++) {
    const [x, y] = spot(room),
      t = rnd() < (pines ? 0.92 : 0.15) ? 'pine' : 'broad',
      item: Mark = { t, x, y, sc: WOOD.least + rnd() * WOOD.more, v: (rnd() * 10) | 0, k: tint };
    if (k < shown) items.push(item);
  }
}
// Decorations for one chunk. Items come from every tile near the chunk, so objects that straddle
// a chunk edge are drawn identically on both sides.
// look: the rows' season looks, as bakeChunk's: a broadleaf tree in its season's leaves or bare, no flowers out of their season.
// A chunk's items made ready to draw: none on rivers or paths, then the landmarks of its rows and columns [r0, r1, c0, c1] added
// (world/landmarks: each one large figure a little below its tile's centre, in place of the tile's own items, the oak in its season's
// leaves by look; none thinned away by what runs past), all sorted by y.
function placeItems(w: World, items: Mark[], [r0, r1, c0, c1]: number[], look: Looks) {
  M_draw_paths.thin(w, M_draw_rivers.thin(w, items, hexLocator(w)), hexLocator(w));
  for (let row = r0; row <= r1; row++)
    for (let col = c0; col <= c1; col++) {
      const i = row * w.COLS + col,
        k = kindAt(w, i),
        at = { x: w.hx[i], y: w.hy[i] + w.R * 0.3, sc: w.R / 28 };
      if (k === LANDMARK.OAK) items.push({ t: 'oak', ...at, k: look ? Season.tintOf(look[i]) : 0 });
      else if (k === LANDMARK.BOULDER) items.push({ t: 'boulder', ...at });
      else if (k === LANDMARK.SEAL) items.push({ t: 'seals', ...at });
      else if (k === LANDMARK.SPRING) items.push({ t: 'spring', ...at });
    }
  return items.sort(byY);
}
function decorateChunk(w: World, ctx: Ctx, l: number, cx: number, cy: number, S: Sprites, look: Looks = null) {
  if (l >= 2) return;
  const { R, HW, AP, COLS, ROWS, hx, hy, biome, seed } = w;
  const lv = LV[l],
    sc = lv.scale,
    x0 = cx * lv.size,
    y0 = cy * lv.size,
    x1 = x0 + lv.size,
    y1 = y0 + lv.size;
  const full = l === 0,
    M = 36,
    items: Mark[] = [];
  const r0 = Math.max(0, Math.floor((y0 - M - R) / (1.5 * R)) - 1),
    r1 = Math.min(ROWS - 1, Math.ceil((y1 + M - R) / (1.5 * R)) + 1);
  const c0 = Math.max(0, Math.floor((x0 - M - AP) / HW) - 1),
    c1 = Math.min(COLS - 1, Math.ceil((x1 + M - AP) / HW) + 1);
  for (let row = r0; row <= r1; row++)
    for (let col = c0; col <= c1; col++) {
      const i = row * COLS + col,
        b = w.trees && w.trees[i] > 0 && biome[i] < B.FOREST ? B.FOREST : biome[i]; // scrub drawn as wood (VB-091)
      if (hx[i] < x0 - M - R || hx[i] > x1 + M + R || hy[i] < y0 - M - R || hy[i] > y1 + M + R) continue;
      const rnd = mulberry32((seed * 31 + i * 2654435761) >>> 0),
        tint = look ? Season.tintOf(look[i]) : 0,
        snow = tint === Season.TINT.snow;
      if (kindAt(w, i)) continue; // a landmark's figure stands there: placeItems
      const spot = (rr: number) => {
        const a = rnd() * Math.PI * 2,
          d = Math.sqrt(rnd()) * rr * R;
        return [hx[i] + Math.cos(a) * d, hy[i] + Math.sin(a) * d * 0.9];
      };
      if (b === B.FOREST || b === B.PINE) {
        woodOn(w, i, b === B.PINE, tint, rnd, spot, items);
      } else if (b === B.MEADOW) {
        const u = rnd();
        if (u < 0.07) {
          const [x, y] = spot(0.4);
          items.push({ t: 'broad', x, y, sc: 0.95, v: (rnd() * 10) | 0, k: tint });
        } else if (u < 0.13) {
          const [x, y] = spot(0.5);
          items.push({ t: 'shrub', snow, x, y, v: (rnd() * 4) | 0 });
        }
        const s = (rnd() * 1e9) >>> 0; // drawn whether or not the flowers are out, so the stones fall alike in every season
        if (full && tint <= Season.TINT.spring) items.push({ t: 'flowers', x: hx[i], y: hy[i], s });
        if (full && w.stones) {
          for (let k = Math.ceil(w.stones[i] / 70); k > 0; k--) {
            const [x, y] = spot(0.6);
            items.push({ t: 'stone', snow, x, y, r: 1.8 + rnd() * 2 });
          }
        }
      } else if (b === B.HEATH) {
        const n = 2 + ((rnd() * 2) | 0);
        for (let k = 0; k < n; k++) {
          const [x, y] = spot(0.65);
          items.push({ t: 'shrub', snow, x, y, v: (rnd() * 4) | 0 });
        }
        if (full && rnd() < 0.5) {
          const [x, y] = spot(0.6);
          items.push({ t: 'stone', snow, x, y, r: 2 + rnd() * 2 });
        }
      } else if (b === B.HILLS) {
        if (rnd() < 0.12) {
          const [x, y] = spot(0.5);
          items.push({ t: 'pine', x, y, sc: 0.85, v: (rnd() * 8) | 0 });
        }
        if (full) {
          const n = 1 + ((rnd() * 3) | 0);
          for (let k = 0; k < n; k++) {
            const [x, y] = spot(0.65);
            items.push({ t: 'stone', snow, x, y, r: 2 + rnd() * 3 });
          }
        }
        for (let k = 1 + ((rnd() * 2) | 0); k > 0; k--) {
          const [x, y] = spot(0.5);
          items.push({ t: 'hump', snow, x, y, wd: R * (0.36 + rnd() * 0.2), h: R * (0.17 + rnd() * 0.1) });
        }
      } else if (b === B.MOUNTAIN || b === B.TUNDRA) {
        for (let k = 1 + ((rnd() * 2) | 0); k > 0; k--) {
          const [x, y] = spot(0.5),
            wd = R * (0.42 + rnd() * 0.2) * (b === B.TUNDRA ? 1.15 : 1);
          // bare fell: its snow is the winter's, as on any ground (draw/season)
          items.push({ t: 'crag', x, y: y + R * 0.3, wd, h: wd * (1.25 + rnd() * 0.35), snow, v: rnd() });
        }
      } else if (b === B.MARSH) {
        items.push({ t: 'marsh', x: hx[i], y: hy[i], s: (rnd() * 1e9) >>> 0 });
      } else if (b === B.BEACH || b === B.ROCKS) {
        for (let k = b === B.ROCKS ? 2 + ((rnd() * 2) | 0) : full && rnd() < 0.15 ? 1 : 0; k > 0; k--) {
          const [x, y] = spot(0.5);
          items.push({ t: 'stone', snow, x, y, r: b === B.ROCKS ? 2.5 + rnd() * 3 : 1.8 + rnd() * 2 });
        }
      }
    }
  placeItems(w, items, [r0, r1, c0, c1], look);
  ctx.setTransform(sc, 0, 0, sc, -x0 * sc, -y0 * sc);
  M_draw_marks.draw(ctx, items, S, R, full, mulberry32);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

export { bakeWater, bakeChunk, groundAt, decorateChunk, LV, TEX };

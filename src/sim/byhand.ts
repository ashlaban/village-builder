// @sys sim/byhand [kernel]: what is placed by hand on a settlement generator: the editor's farm, field or green on a very tile; the market town's packed plots
import type { World, Farmstead } from '../types.ts';
import { kindAt } from '../world/landmarks.ts';
import { SETTLE } from './rules.ts';
import type { TESTBED as TestbedRule } from './rules.ts';
import type { settlementGenerator } from './layout.ts';
import { openGround as farmable, clearable } from './crops.ts';
import { hexSteps, bfs } from './hex.ts';
import { walkable } from './walking.ts';
import { nextTo, placeFields, loneVillage, farmIn, fieldOn } from './layout.ts';

// A field or a meadow placed by hand is of the farm nearest within HAND_REACH steps (sim/meadows' own reach).
const HAND_REACH = 6;
// The settlement generator of sim/layout, as it stands before finish().
type Gen = ReturnType<typeof settlementGenerator>;
// gen: a settlementGenerator of sim/layout, before its finish(). Each is false (null) where the tile cannot take what is placed.
// A farm on this very tile, with three fields: it joins the village whose centre is the nearest within SETTLE.centreApart steps, as
// close farms are one village in play, or is a village of its own, as a lone farm is. Null where the tile cannot bear a house (not
// farmable, taken, ground kept open) or finds no fields. greens: the tiles placed as greens; a farm that is a village of its own has
// the nearest of them within SETTLE.centreApart steps as its centre from the start, so that the farms placed after it are measured
// from the green they will gather round (a village placed in the editor is kept as its houses and its green: page/editplace). A placed
// green nearer the house than any village's centre is a new village's, so a village laid close by another keeps its farms.
// bend (the editor; Kim, 20 Dec 2026: the hard rules only "not on water" and "one thing per tile", a natural
// landmark among them; the rest warnings, handWarnings): the house stands on any land not taken, beside another or with no room for fields as it may.
function farmAt(w: World, gen: Gen, house: number, greens: number[] = [], bend = false) {
  const { used, farmsteads, villages, fieldsAt, yards } = gen;
  if (w.water[house] || w.river[house] || kindAt(w, house) || used.has(house)) return null;
  if (!bend && (!clearable(w, house) || yards.has(house))) return null;
  let v = null,
    vd = SETTLE.centreApart + 1;
  for (const u of villages) {
    const d = hexSteps(w, u.center, house);
    if (d < vd) {
      vd = d;
      v = u;
    }
  }
  let green = -1;
  for (const g of greens) {
    const d = hexSteps(w, g, house);
    if (g !== house && !used.has(g) && d < vd && !villages.some((u) => u.center === g)) {
      vd = d;
      green = g;
      v = null;
    }
  }
  // its fields by the gate it will have, toward its village's centre (VB-1951), as the generator places them
  const found = placeFields(w, used, house, 3, yards, null, true, v ? v.center : house);
  if (!found && !bend) return null;
  const fields = found || [];
  if (!v) {
    v = loneVillage(gen.rand, villages, house);
    if (green >= 0) v.center = green;
    villages.push(v);
  }
  const f = farmIn(w, used, v, house, fields, farmsteads, fieldsAt, yards);
  farmsteads.push(f);
  return f;
}
// A green with a well on this very tile: of the village with no green whose centre is the nearest within SETTLE.centreApart steps; the
// green is its centre from then on. False where the tile is taken or water, or no such village is near.
// bend: with no such village near, the green is a village of its own, which the farms placed near it join (farmAt's greens).
function greenAt(w: World, gen: Gen, tile: number, bend = false) {
  const { used, villages, yards } = gen;
  if (w.water[tile] || w.river[tile] || kindAt(w, tile) || used.has(tile)) return false;
  let v = null,
    vd = SETTLE.centreApart + 1;
  for (const u of villages) {
    const d = hexSteps(w, u.center, tile);
    if (!u.green && d < vd) {
      vd = d;
      v = u;
    }
  }
  if (!v && !bend) return false;
  if (!v) {
    v = loneVillage(gen.rand, villages, tile);
    villages.push(v);
  }
  v.center = tile;
  v.green = true;
  v.well = tile; // the well's tile (VB-1584)
  used.add(tile);
  for (let k = 0; k < 6; k++) {
    const j = w.nb[tile * 6 + k];
    if (j >= 0) yards.add(j);
  }
  return true;
}
// A field on this very tile: of the farm whose house is nearest, within HAND_REACH steps. False where the tile cannot be a field (not
// farmable, taken, a yard) or no farm is near enough. of: the house of the farm it is painted for in the editor (Kim, 20 Dec 2026: few
// hard limits), whose field it is however far, on any farmable tile not taken; -1 for the nearest.
// bend: any land not taken, of the nearest farm however far.
// A field on ground where nothing grows (bent) has no fertility, 0 in place of the NaN of a soil with no row (sim/crops fertility).
function barrenZero(f: Farmstead) {
  const fd = f.fields[f.fields.length - 1];
  if (fd && !Number.isFinite(fd.inherent)) fd.inherent = 0;
}
function fieldAt(w: World, gen: Gen, tile: number, of = -1, bend = false) {
  if (w.water[tile] || w.river[tile] || kindAt(w, tile) || gen.used.has(tile)) return false;
  if (of >= 0) {
    const g = gen.farmsteads.find((x) => x.house === of);
    if (!g || (!bend && !clearable(w, tile))) return false;
    fieldOn(w, gen.used, g, tile);
    barrenZero(g);
    gen.fieldsAt.add(tile);
    return true;
  }
  if (!bend && (!clearable(w, tile) || gen.yards.has(tile))) return false;
  let f = null,
    fd = bend ? Infinity : HAND_REACH + 1;
  for (const g of gen.farmsteads) {
    const d = hexSteps(w, g.house, tile);
    if (d < fd) {
      fd = d;
      f = g;
    }
  }
  if (!f) return false;
  fieldOn(w, gen.used, f, tile);
  barrenZero(f);
  gen.fieldsAt.add(tile);
  return true;
}

// ---- a row village, for the editor alone (Kim, 21 Dec 2026: the generator keeps its one form, the cluster) ----
// ROW: a farm's fields in its strip; how far from the middle of the row its green may lie from a green that stands already.
const ROW = { fields: 3, greenApart: 4 };
type RowFarm = { house: number; fields: number[] };
// The way out from a line at its i-th tile, on side s (1 or -1): a unit vector square to the line as it runs there.
function outOf(w: World, line: number[], i: number, s: number) {
  const a = line[Math.max(0, i - 2)],
    b = line[Math.min(line.length - 1, i + 2)],
    dx = w.hx[b] - w.hx[a],
    dy = w.hy[b] - w.hy[a],
    n = Math.hypot(dx, dy) || 1;
  return [(-dy / n) * s, (dx / n) * s];
}
// The free tile next beyond t, going out from p along (ux, uy) and keeping to that line; -1 where none lies that way.
function beyond(w: World, free: (t: number) => boolean, p: number, t: number, [ux, uy]: number[]) {
  let best = -1,
    bs = 0;
  for (let k = 0; k < 6; k++) {
    const j = w.nb[t * 6 + k];
    if (j < 0 || !free(j)) continue;
    const on = (w.hx[j] - w.hx[t]) * ux + (w.hy[j] - w.hy[t]) * uy,
      off = Math.abs((w.hx[j] - w.hx[p]) * uy - (w.hy[j] - w.hy[p]) * ux),
      sc = on - 0.5 * off;
    if (on > w.HW * 0.45 && (best < 0 || sc > bs)) {
      best = j;
      bs = sc;
    }
  }
  return best;
}
// The tile of the line for the row's green: the free one nearest its middle; -1 where a green stands near already.
function rowGreen(w: World, line: number[], taken: Set<number>, greens: number[]) {
  const mid = line[line.length >> 1];
  let green = -1;
  if (greens.some((g) => hexSteps(w, g, mid) <= ROW.greenApart)) return green;
  for (const t of line)
    if (
      !w.water[t] &&
      !w.river[t] &&
      !kindAt(w, t) &&
      !taken.has(t) &&
      (green < 0 || hexSteps(w, t, mid) < hexSteps(w, green, mid))
    )
      green = t;
  return green;
}
// The farms of a row along `line` (tiles in their order, as drawn): one at every `gap`th tile, on alternating sides of the line, the
// house beside it and up to ROW.fields fields in a strip behind the house, straight away from the line. A farm whose side has no room
// (the shore, a river, poor ground, a tile taken) stands on the other; with no room on either it is left out. The line itself stays
// open, as the lane, with the green on it (rowGreen; -1 for none, as for a lone farm).
function rowOf(w: World, line: number[], gap: number, taken: Set<number>, greens: number[] = []) {
  const lane = new Set(line),
    held = new Set<number>(),
    free = (t: number) => clearable(w, t) && !taken.has(t) && !lane.has(t) && !held.has(t);
  // the house and the strip there would be room for on that side
  const strip = (i: number, s: number) => {
    const u = outOf(w, line, i, s),
      tiles: number[] = [];
    for (let t = line[i]; tiles.length <= ROW.fields; tiles.push(t)) {
      t = beyond(w, free, line[i], t, u);
      if (t < 0) break;
    }
    return tiles;
  };
  const farms: { i: number; s: number; house: number; fields: number[] }[] = [];
  let side = 1;
  for (let i = 0; i < line.length; i += gap) {
    const here = strip(i, side),
      there = strip(i, -side),
      s = here.length > 2 || here.length >= there.length ? side : -side,
      tiles = s === side ? here : there;
    if (tiles.length < 2) continue; // a house with no field behind it is no farm of a row
    held.add(tiles[0]);
    farms.push({ i, s, house: tiles[0], fields: [] });
    side = -s;
  }
  // the fields, once every house has its tile: each farm its next one in turn, so that strips meeting in a bend share the land
  for (let n = 0; n < ROW.fields; n++)
    for (const f of farms) {
      if (f.fields.length < n) continue;
      const t = beyond(w, free, line[f.i], n ? f.fields[n - 1] : f.house, outOf(w, line, f.i, f.s));
      if (t < 0) continue;
      held.add(t);
      f.fields.push(t);
    }
  return {
    farms: farms.map(({ house, fields }): RowFarm => ({ house, fields })),
    green: farms.length > 1 ? rowGreen(w, line, taken, greens) : -1,
  };
}

// The market town (VB-778; design.md, Starting scenarios), a test bed known to decay and no evidence that a town emerges: TESTBED.plots
// plot households set within 2 steps of each other, at the village with most people within TESTBED.reach steps. Placed at the start by
// the generators' own farmstead (a house and one field where one is free); nothing after the start holds the place together. Returns the
// farmsteads laid; their households' sizes are drawn by the scenario.
function packPlots(w: World, gen: Gen, TESTBED: typeof TestbedRule, sizes: number[]) {
  const { used, villages, farmsteads, yards, fieldsAt } = gen;
  let hub = null,
    most = -1;
  for (const v of villages) {
    let n = 0;
    for (const f of farmsteads) if (hexSteps(w, v.center, f.house) <= TESTBED.reach) n += sizes[f.id] || 0;
    if (n > most) {
      most = n;
      hub = v;
    }
  }
  if (!hub) return [];
  const free = (t: number) => farmable(w, t) && !used.has(t);
  const room = (c: number) => [...bfs(w, c, 2, walkable(w)).dist.keys()].filter(free).length;
  // the anchor: the free tile within 6 steps of the village's centre with the most free ground within 2 steps of it
  let anchor = -1,
    best = -1;
  for (const [t] of [...bfs(w, hub.center, 6, walkable(w)).dist].sort((a, b) => a[1] - b[1] || a[0] - b[0])) {
    const n = free(t) ? room(t) : -1;
    if (n > best) {
      best = n;
      anchor = t;
    }
  }
  if (anchor < 0) return [];
  const near = [...bfs(w, anchor, 2, walkable(w)).dist].sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  const at: Farmstead[] = [];
  for (const [t] of near) {
    if (at.length >= TESTBED.plots) break;
    if (!free(t) || at.some((u) => hexSteps(w, u.house, t) > 2)) continue;
    const f = farmIn(w, used, hub, t, [], farmsteads, fieldsAt, yards);
    farmsteads.push(f);
    at.push(f);
  }
  // the houses first, then each a field where one is free (the houses leave less ground than the fields would)
  for (const f of at) {
    const field = placeFields(w, used, f.house, 1, yards);
    if (field) {
      fieldOn(w, used, f, field[0]);
      fieldsAt.add(field[0]);
    }
  }
  return at;
}
export { HAND_REACH, farmAt, greenAt, fieldAt, rowOf, packPlots };

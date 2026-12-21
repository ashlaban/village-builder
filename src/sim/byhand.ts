// @sys sim/byhand [kernel]: what is placed by hand on a settlement generator: the editor's farm, field or green on a very tile; the market town's packed plots
import type { World, Farmstead } from '../types.ts';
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
// from the green they will gather round (a village placed in the editor is kept as its houses and its green: page/editplace).
// bend (the editor; Kim, 20 Dec 2026: the hard rules only "not on water" and "one thing per tile", the rest warnings, handWarnings):
// the house stands on any land not taken, beside another or with no room for fields as it may.
function farmAt(w: World, gen: Gen, house: number, greens: number[] = [], bend = false) {
  const { used, farmsteads, villages, fieldsAt, yards } = gen;
  if (w.water[house] || w.river[house] || used.has(house)) return null;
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
  // its fields by the gate it will have, toward its village's centre (VB-1951), as the generator places them
  const found = placeFields(w, used, house, 3, yards, null, true, v ? v.center : house);
  if (!found && !bend) return null;
  const fields = found || [];
  if (!v) {
    v = loneVillage(gen.rand, villages, house);
    let gd = SETTLE.centreApart + 1;
    for (const g of greens) {
      const d = hexSteps(w, g, house);
      if (g !== house && !used.has(g) && d < gd && !villages.some((u) => u.center === g)) {
        gd = d;
        v.center = g;
      }
    }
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
  if (w.water[tile] || w.river[tile] || used.has(tile)) return false;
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
  if (w.water[tile] || w.river[tile] || gen.used.has(tile)) return false;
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
export { HAND_REACH, farmAt, greenAt, fieldAt, packPlots };

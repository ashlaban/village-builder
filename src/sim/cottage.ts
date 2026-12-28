// @sys sim/cottage [social]: a finished cottage becomes a farmstead and a household (start in life from shares); owed shares are paid down
import type { State, Household, Farmstead, Village, ProjectPlan, Obligation, Pawn, CommandOf } from '../types.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import { SHARES, ECON } from './rules.ts';
import { SOIL } from './crops.ts';
import { emit } from './events.ts';
import { issue, register } from './commands.ts';
import * as names from './names.ts';
import { makeFarmstead } from './layout.ts';
import { personEvent, log, fullName, atHousehold } from './records.ts';
import { wallsOf } from './cottageplan.ts';
import { landed, goesWith } from './holding.ts';
import { startHerd, payInAnimals } from './droving.ts';
import * as Stores from './stores.ts';
import * as Obligations from './obligations.ts';
import { livePlots, finished } from './expansion.ts';
import { shareWood } from './building.ts';
import { heldOf, settle } from './heirland.ts';
import { foundHousehold } from './membership.ts';
import { newHouse } from './house.ts';
import { siteWell } from './wells.ts';
import { reckonWood, woodTaken } from './territory.ts';
import { costChanged } from './routes.ts';
// The data of the events this module emits (sim/events), declared beside their emits (a field's type is the subscribers' contract).
declare module './events.ts' {
  interface EventData {
    founding: { plot: ProjectPlan };
    siteSettled: { site: number };
  }
}

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/cottage', {
  cottage: { group: 'land', notice: 'farm', skip: 'farm', word: 'new cottages' },
});

// A new farm's name (VB-026, VB-401): by the generators the village's culture prefers, their order drawn by weight, not one another
// farm of the village has; owner is its first holder. Drawn from the house tile's own stream, not st.rng.
function farmName(st: State, v: Village, f: Farmstead, owner: Pawn | null = null) {
  const rand = names.tileRand(f.house),
    others = v.farmsteads.filter((id: number) => id !== f.id).map((id: number) => st.farmsteads[id]);
  return names.farmName(
    { w: st.w, f, village: v, owner, farms: [f, ...others], fresh: true },
    new Set(others.map((g) => g.name)),
    rand,
    names.farmOrder(names.prefsOf(st, v.id).farm, rand),
  );
}
// Whether pawn id can move into a new farm: alive, and neither it nor its spouse holds one (VB-153; sim/holding's bar `landed`).
const canMoveIn = (st: State, id: number | null) => id !== null && st.pawns[id].alive && !landed(st, id);
// The roof is on: the plot's holder and spouse (and their minor children) move into a new farmstead of the plot's house and field.
// Their stakes (shares already paid out, VB-032) become the household's grain; shares still owed stay a debt of the farm they came from.
// `plot`: the plot's project plan (sim/plans), finished here and kept as the village's record of the plot (village.plots, sim/expansion).
// a household's plot whose heir can no longer take it passes to the village, which allots it (VB-255): true where it now waits for the
// one picked, who moves in by its own Decision "Move to …" as into any roofed plot (sim/moving), and only then founds its village
// A torp on new land that its holder moves into founds its village first (sim/torp, the event founding).
function plotToVillage(st: State, plot: ProjectPlan, to: number | null) {
  if (plot.newLand !== undefined && to !== null && canMoveIn(st, to)) emit(st, 'founding', { plot });
  if (plot.by === undefined || canMoveIn(st, to)) return false;
  issue(st, {
    actor: null,
    verb: 'plotToVillage',
    target: plot.by,
    args: { plan: plot.id, why: 'the heir it was built for cannot take it' },
    source: 'construction',
  });
  // nobody picked, or a house by an heir's fields that are not the pick's: the cottage stands empty (finishCottage)
  if (plot.to === null || (plot.split && !heldOf(st, plot).length)) return false;
  emit(st, 'plotRoofed', { plan: plot });
  return true;
}
// The cottage's farm raised on tile `house` in village v: its gate faces its way (sim/entrances faceGate), so routes are reckoned from it
// anew (sim/routes).
function raiseFarm(st: State, house: number, fields: number[], v: Village) {
  const f = makeFarmstead(st.w, st.farmsteads.length, house, fields, v, st.used);
  costChanged(st, house);
  return f;
}
// `start`: the grain those who move bring beyond their stakes, made up from their old homes (sim/farmclaims provisions), with where
// each part lies (sim/moving's plot way); none for a torp granted.
// `members` and `followers`: its party (a settlers' plot's, sim/sites), else its holder's own (goesWith).
type Start = { grain?: Record<string, number>; piles?: [number, number][]; members?: number[]; followers?: number[] };
// The farm of plot `plot`'s cottage on tile `house`, raised in village v for `holder`: its first field where the plot has one, fresh where
// broken on ground never farmed (VB-149); occupied, its house new, no fence yet.
function newFarm(st: State, plot: ProjectPlan, v: Village, holder: Pawn, house: number) {
  const fieldTr = plot.split ? null : plot.steps[0].places!.find((t) => t.kind === 'field'); // a plot begun before VB-1951, or a settlers' site
  const f = raiseFarm(st, house, fieldTr ? [fieldTr.tile] : [], v);
  if (fieldTr && fieldTr.fresh) f.fields[0].nutrients = SOIL.fresh;
  // the first farm of a village founded with it (one with no farm yet) bears the village's name (Erikstorp), as a settler's did
  f.name = !v.farmsteads.length ? v.name : farmName(st, v, f, holder);
  if (plot.rung) f.rung = plot.rung; // lint-allow: owner a new farm that starts as a farmhouse (sim/cottageplan)
  newHouse(st, f);
  f.emptySince = null;
  f.fence = null;
  st.farmsteads.push(f);
  return f;
}
// The move into farm f told: a settlers' party leaving its homes (`n` of them), or one's own into a new cottage.
function movedIn(
  st: State,
  plot: ProjectPlan,
  holder: Pawn,
  f: Farmstead,
  v: Village,
  hh: Household,
  n: number,
  burnt: number,
) {
  personEvent(st, holder.id, 'moved', `Moved into the new farmstead ${f.name}`, false); // recorded below
  const party = plot.siteNo !== undefined,
    smoke = burnt > 0 ? `; ${Math.round(burnt)} loads of the plot's wood are burnt where they lie` : '',
    more = n > 1 && party ? ` with ${n - 1} more` : '';
  log(st, `${fullName(holder)} moves${more} into the new farmstead ${f.name} in ${v.name}${smoke}.`, {
    kind: party ? 'left' : 'cottage', // a settlers' party leaves its homes (sim/sites)
    pawn: holder.id,
    ...(party ? { n } : {}),
    ...atHousehold(st, hh),
  });
}
// The plot's household founded on its farm f. The plot's wood (VB-328) is its pile up to its winter goal, then goes to the piles of those
// who worked the plot; the rest is burnt (loads). A settlers' party leaves for new land, and a head may give a child of its a portion
// (sim/terms endow); its old homes give it wood as any new household's do.
function foundOn(st: State, plot: ProjectPlan, f: Farmstead, holder: Pawn, members: number[], start: Start) {
  const left = Math.max(0, wallsOf(plot).wood || 0),
    mine = Math.min(left, ECON.woodWinter),
    { grain, piles, followers } = start;
  const hh = foundHousehold(st, f, members, holder.id, {
    stakes: true,
    unhomed: true,
    wood: mine,
    grain,
    piles,
    followers,
    settlers: plot.siteNo !== undefined,
  });
  return { hh, burnt: shareWood(st, plot, left - mine) };
}
function finishCottage(st: State, plot: ProjectPlan, start: Start = {}) {
  if (plot.to === undefined) throw new Error(`The plot ${plot.id} has no holder to move in`); // null is none yet; the old code crashed here
  if (plotToVillage(st, plot, plot.to)) return;
  const v = st.villages[plot.village !== undefined ? plot.village : plot.holder.id]; // a household's plot for its heir names it (VB-255)
  if (plot.to === null) {
    log(st, `The new cottage in ${v.name} stands empty.`, { kind: 'empty', village: v.id });
    return;
  }
  const holder = st.pawns[plot.to],
    tiles = plot.steps[0].places;
  // the holder died, or took another farm or married onto one (VB-153) meanwhile, or a house by an heir's fields (VB-034) whose fields
  // it no longer owns (it died meanwhile: they went back): the roof stands, nobody is to live there
  if (!canMoveIn(st, holder.id) || (plot.split && !heldOf(st, plot).length)) {
    plot.to = null;
    log(st, `The new cottage in ${v.name} stands empty.`, { kind: 'empty', village: v.id });
    return;
  }
  if (!tiles) throw new Error(`The cottage plan in ${v.name} has no places`); // the old code crashed on them here
  const houseTr = tiles.find((t) => t.kind === 'house');
  if (!houseTr) throw new Error(`The cottage plan in ${v.name} has no house tile`); // the old code crashed on it here
  const f = newFarm(st, plot, v, holder, houseTr.tile);
  const members = start.members || goesWith(st, holder.id); // the start in life every way to a farm shares (sim/holding)
  siteWell(st, f, v); // a site chosen for the well it means to dig (VB-1587)
  woodTaken(st, f.house);
  if (plot.split) settle(st, plot, f); // its fields leave the farm they were split from (sim/heirland)
  v.farmsteads.push(f.id);
  v.plots.push({
    id: plot.plot,
    village: v.id,
    intended: plot.intended,
    holder: holder.id,
    started: plot.started,
    farmstead: f.id,
    tiles: tiles.map((t) => ({ tile: t.tile, kind: t.kind })),
    ...(plot.by !== undefined ? { by: plot.by } : {}), // built by a household for its heir (VB-255)
    ...(plot.split ? { split: true } : {}), // by fields split off to an heir (VB-034)
    ...(plot.holder.type === 'village' ? { common: true } : {}), // cleared by the village (sim/torp: what it owes it)
  });
  emit(st, 'stepDone', { type: plot.holder.type, id: plot.holder.id, plan: plot }); // the roof on: the plan is finished (sim/plans)
  const from = new Set(members.map((id) => st.pawns[id].household));
  const { hh, burnt } = foundOn(st, plot, f, holder, members, start);
  reckonWood(st, v); // a farm founded: the village's wood is reckoned again (VB-326)
  // a cow and two ewes from the old household, when that leaves it a cow and its winter hay (VB-140)
  const oldId = [...from].find((id): id is number => id !== null && id !== hh.id),
    oldHh = oldId === undefined ? null : st.households[oldId];
  if (oldHh && !oldHh.dissolved) startHerd(st, oldHh, hh);
  movedIn(st, plot, holder, f, v, hh, members.length, burnt);
  if (plot.siteNo !== undefined) emit(st, 'siteSettled', { site: plot.siteNo }); // its site ends (sim/sites)
}
// The arguments of this module's verbs (sim/commands), declared beside their handlers: rows of src/types.ts's VerbArgs.
declare module '../types.ts' {
  interface VerbArgs {
    finishCottage: { village?: any; grain?: any; piles?: any; members?: number[]; followers?: number[] };
  }
}
// The plot a command `finishCottage` names, or undefined
const plotNamed = (st: State, c: CommandOf<'finishCottage'>) => {
  const v = st.villages[c.args && c.args.village];
  return v && livePlots(st, v).find((p) => p.plot === c.target);
};
register('finishCottage', {
  name: 'Finish the cottage',
  does: 'A cottage under way is done and the household moves in.',
  check: (st: State, c) => {
    const plot = plotNamed(st, c);
    return plot && finished(plot) ? null : 'there is no finished cottage';
  },
  run: (st: State, c) => {
    const plot = plotNamed(st, c),
      { grain, piles, members, followers } = c.args;
    if (plot) finishCottage(st, plot, { grain, piles, members, followers });
  },
});
export { farmName, finishCottage };

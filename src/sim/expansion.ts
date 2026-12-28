// @sys sim/expansion [material]: clearing a new plot for those who want to move out, and posting its cottage's stages: site, jobs, progress, release;
import type { State, World, Household, Job, Village, ProjectPlan, SitePlace } from '../types.ts';
import type { JobKind, Post } from './kinds.ts';
import type { Cal } from './rules.ts';
import * as VB from '../vb.ts';
import { B, wooded } from '../world/biomes.ts';
import { kindAt } from '../world/landmarks.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import { FIELDS, ECON, SETTLE, SPEED } from './rules.ts';
import { openGround as farmable, clearable, SOIL } from './crops.ts';
import { emit, on } from './events.ts';
import { bfs, hexSteps, cutsOff, rimFull } from './hex.ts';
import { walkable, cutTests } from './walking.ts';
import { plotLack, lack } from './water.ts';
import { gateSide, gateSteps } from './entrances.ts';
import { FIELD_REACH, farmedLand } from './layout.ts';
import { carryFrom, carryRank, fieldOption, type CarryOption } from './carry.ts';
import { siteMeadows, housesOf } from './livelihood.ts';
import { MEADOW_MAX } from './meadows.ts';
import { stock } from './fish.ts';
import { setOwner } from './ownership.ts';
import { log, fullName } from './records.ts';
import * as Projects from './projects.ts';
import type { PartyKind } from './party.ts';
import { workStake } from './claims.ts';
import { freeFor, woodTaken, hearthWhy } from './territory.ts';
import { clearTile, fellAll, FELL_HOURS, GRUB_HOURS } from './forest.ts';
import { thick, clearScrub, tended } from './spread.ts';
import * as Stores from './stores.ts';
import { BREAK_HOURS, clearHours, builtTiles } from './fieldplans.ts';
import { breakGround, wasBroken } from './fieldrec.ts';
import { finishFell, finishGrub } from './newground.ts';
import { onField } from './fieldwork.ts';
import { doneOf, keptDone } from './progress.ts';
import * as M_sim_cottageplan from './cottageplan.ts';
import {
  COTTAGE,
  villageOf,
  wallsOf,
  timberNeed,
  waitsForTimber,
  cottageSteps,
  finishCottageStage,
  siteWalls,
} from './cottageplan.ts';
import { setStones } from './ground.ts';
import { kind, jobs, sharedRule } from './tasks.ts';
import * as Land from './land.ts';
// The data of the events this module emits (sim/events), declared beside their emits (a field's type is the subscribers' contract).
declare module './events.ts' {
  interface EventData {
    plotCleared: { plot: any };
    plotPassed: { plot: any };
    plotReleased: { plan: ProjectPlan };
    projectHanded: { plan: ProjectPlan; type: PartyKind; id: number };
  }
}
// a plot under way is a project plan of its village (sim/plans, VB-123), a plot built a record in village.plots; who gets a plot, and the
// moving round's plots, are sim/allotment's; the cottage's stages themselves, a plot's and a settler household's, sim/cottageplan's

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/expansion', {
  plotStarted: { group: 'land' },
});

const homeSiteOf = M_sim_cottageplan.homeSite;
// The site of household hh's farm's own cottage under way (sim/sites farmSite, VB-1937), or null.
const homeSite = (st: State, hh: Household) => (hh.farmstead === null ? null : homeSiteOf(st, hh.farmstead));

const MAX_PLOTS = 2,
  REACH = 6,
  CROWDED = 2; // the most houses a plot's house may touch: open ground on most sides (as the generator's crowd; Kim, 14 Dec 2026)
VB.counter(
  'plotWalk',
  "Holders with a project plan under way walked for the households' plots for their heirs, as a village's plots are asked for " +
    '(sim/expansion livePlots; VB-255)',
);
// @state village.plots[] @open: the village's plots built, {id, village, intended, holder (who moved in), started, farmstead, tiles: [{tile, kind
//   'house' | 'field'}], split (true: its house built by fields split off to its holder, VB-034), by (the household that built it for
//   its heir), home (a torp's home farm, sim/torp)}, appended when the cottage's
//   household moves in (sim/cottage). A plot under way is a project plan of its village
//   (st.plans.projects; a village's other project is its green, sim/green), {..., what: 'plot', plot (its number in the village: the plots built and under
//   way before it), intended, to (the pawn it is allotted to once cleared, or null), hours ({pawn: hours worked on it}), started, steps,
//   split (VB-034: the tiles of the fields split off to `intended` at a handover, its house built by them; absent on a plot cleared)}:
//   the steps are its clearing, of several places (each {tile, kind 'house' | 'field', steps (fell, grub, clear, break), i, fresh}, one
//   task a place, worked side by side), then the cottage's stages at the house ({kind, place, hours, done (hours worked)}; the walls also
//   `wood`, the timber brought to the site, which nothing else may take: VB-328).
//   A plot for a head's heir (VB-255: a project of the head, sim/projectmenu) is a project plan of the heir's household with the same steps,
//   and `village` (the village it lies in) and `by` (the household building it); `village` is on every plot made since (a village's
//   plot without it lies in its holder's village: villageOf). A household's plot whose heir cannot take it, or that the household gives
//   up or leaves behind as it dissolves, passes to its village as a plot of the village's own (handToVillage), with its tiles, its
//   work and its timber where they lie.
// The plots under way in village v: its own (not its green, VB-058), then those its households build for their heirs (VB-255), from the
// index of the latter (st.plans.projects.heirPlots: VB.count.plotWalk, an entry each).
function livePlots(st: State, v: Village) {
  const out = Projects.projectsOf(st, 'village', v.id).filter((p: ProjectPlan) => p.what === 'plot'),
    H = st.plans && st.plans.projects && st.plans.projects.heirPlots;
  if (H)
    for (const p of H) {
      VB.count.plotWalk++;
      if (p.village === v.id) out.push(p);
    }
  return out;
}
const { tilesOf } = Projects;
// Why village v has no wood for one more hearth, or null (sim/territory hearthWhy): its households and the plots under way in it.
const newHearthWhy = (st: State, v: Village) => hearthWhy(st, v, livePlots(st, v).length);
const activePlots = (st: State, v: Village) => livePlots(st, v).filter((p: ProjectPlan) => p.open < 1);
// A household's plot cleared with no one named to have it (Kim, 28 Dec 2026): built all the same, for its head to grant or let.
const unnamed = (p: ProjectPlan) => p.by !== undefined && !p.split && p.intended === undefined;
const building = (p: ProjectPlan) => p.open >= 1 && (p.to !== null || unnamed(p));
// The cottage's stage the plot stands at (as COTTAGE's index; COTTAGE.length once the roof is on), or -1 while it is cleared.
const cottageAt = (p: ProjectPlan) => {
  if (p.open < 1) return -1;
  const k = p.steps[p.open];
  const finished = k.done !== undefined && k.hours !== undefined && k.done >= k.hours;
  return p.open - 1 + (finished && p.open === p.steps.length - 1 ? 1 : 0);
};
// Whether the cottage of plot p is finished: its last step stays open until its people move in (sim/cottage), so read this, not the step
const finished = (p: ProjectPlan) => cottageAt(p) >= COTTAGE.length;
// Whether the work on plot p is stopped while its household's surplus is gone (plan.paused, sim/projectmenu)
const stopped = (p: ProjectPlan) => p.paused !== undefined;
// The cottages being built in village v that need timber, for sim/building's trips (VB-328, VB-1407): {key, site, need, dest, owner}, each
// plot's (the village's, or a household's for its heir, VB-255), its wood on its walls step.
const plotTimber = (st: State, v: Village) =>
  livePlots(st, v)
    // a paused torp's walls wait (sim/projectmenu); a settlers' plot fetches its own timber (sim/sites)
    .filter((p: ProjectPlan) => building(p) && !stopped(p) && p.siteNo === undefined)
    .map((plot: ProjectPlan) => ({
      key: `timber:v${v.id}.${plot.plot}`,
      site: wallsOf(plot),
      need: timberNeed(plot.open - 1, wallsOf(plot)),
      dest: wallsOf(plot).place,
      owner: plot.holder,
    }));
const stepsFor = (w: World, tile: number, kind: string) => [
  ...(wooded(w, tile) || thick(w, tile) ? ['fell', 'grub'] : []), // thick scrub as forest (VB-091)
  'clear',
  ...(kind === 'field' && !wasBroken(w, tile) ? ['break'] : []), // ground broken before is a field once cleared
];
const stepHours = (st: State, tr: SitePlace) => {
  const s = tr.steps[tr.i];
  return s === 'fell' ? FELL_HOURS : s === 'grub' ? GRUB_HOURS : s === 'clear' ? clearHours(st, tr.tile) : BREAK_HOURS;
};
// The hours of clearing on a plot's tiles: those left, or with `all` every step's
const clearingLeft = (st: State, tiles: SitePlace[], all: boolean) =>
  tiles.reduce((n, tr) => {
    for (let i = all ? 0 : tr.i; i < tr.steps.length; i++) n += stepHours(st, { ...tr, i });
    return n;
  }, 0);
// Tile t lies in region reg of world w, or touches it.
function nearRegion(w: World, t: number, reg: number) {
  if (w.region[t] === reg) return true;
  for (let k = 0; k < 6; k++) {
    const n = w.nb[t * 6 + k];
    if (n >= 0 && w.region[n] === reg) return true;
  }
  return false;
}
// A house tile and one field tile within REACH steps of the green: the village's outland or wilderness (sim/territory), passable, off the
// rivers, in the village's region or one touching it. The house stands where its farm carries its household with the fewest hours
// (carryRank); the field lies 1 to FIELD_REACH steps from it, where farmed land may lie (farmedLand: beside a house, off the ring round
// the green, no nearer the green than the house); and the farm has room (roomAt). Null when there is no room, or no wood for another
// hearth (newHearthWhy; Kim, 11 Dec 2026).
// The site is scored as the generator scores a house's (sim/carry: the hours a person a year feeding a household takes there; Kim, 14 Dec
// 2026): its fields within reach by the walk out of the gate, the fishing and the meadows it could make, and the day's water, the
// hours a year a house there would lack by it (VB-1596; sim/water plotLack: the least of fresh water, the village's well and a well of its own)
// A house touches at most
// CROWDED others. No site is refused for its water. Cost: the walks to the village's well are one search outward from the green within
// the reach, shared by all the sites and made when the first is scored; none for a caller that asks only whether the village has room
// (water false: the walk to the green stands in, and no site is refused for its water, so the answer is the same).
// Room for a farm whose house is h (VB-154): free farmable tiles within FIELD_REACH walking steps of h, unused and free for village vid
// (its outland or wilderness; vid null: wilderness only, for a new village; sim/territory), that `taken` does not exclude; counted up to
// FIELDS.room. A farm needs FIELDS.room of them besides its first field for more fields, meadow and pasture.
// cleared: a wooded tile counts as the meadow it becomes when grubbed (sim/crops clearable; a new village's site, VB-786).
function roomAt(
  st: State,
  h: number,
  taken: (t: number) => boolean = () => false,
  vid: number | null = null,
  cleared = false,
) {
  const w = st.w,
    may = cleared ? clearable : farmable;
  let n = 0;
  for (const [t] of bfs(w, h, FIELD_REACH, walkable(w)).dist) {
    if (may(w, t) && freeFor(st, t, vid) && !st.used.has(t) && !taken(t) && ++n >= FIELDS.room) break;
  }
  return n;
}
// The field options of [tile, steps out] pairs (sim/carry fieldOption).
const fieldsAt = (w: World, near: [number, number][]) =>
  near.map(([t, d]) => fieldOption(w, t, d)).filter((o): o is CarryOption => o !== null);
// The most meadows a site is reckoned with, as a household may have (sim/livelihood carryOf).
const MOST = { meadow: MEADOW_MAX };
function findSite(st: State, v: Village, water = true) {
  if (newHearthWhy(st, v)) return null;
  const w = st.w,
    vreg = w.region[v.center],
    cand = [],
    built = builtTiles(st),
    fields = new Set();
  for (const f of st.farmsteads) {
    for (const fd of f.fields) fields.add(fd.tile);
    if (f.household !== null)
      for (const p of Projects.projectsOf(st, 'household', f.household)) fields.add(p.steps[p.open].place); // its projects (sim/projects)
  }
  for (const u of st.villages)
    for (const p of [...(u.plots || []), ...livePlots(st, u)])
      for (const tr of tilesOf(p)) if (tr.kind === 'field') fields.add(tr.tile);
  const reach = bfs(w, v.center, REACH, walkable(w)).dist;
  let lacks = null;
  for (const [t, d] of reach) {
    if (d < 1 || !freeFor(st, t, v.id) || st.used.has(t) || v.wood.includes(t) || w.river[t] || kindAt(w, t)) continue;
    if (w.biome[t] === B.MOUNTAIN || w.biome[t] === B.TUNDRA || !nearRegion(w, t, vreg)) continue;
    cand.push([t, d]);
  }
  const fieldOk = (t: number) => farmable(w, t) && !wooded(w, t) && !built.has(t);
  const fieldCandidates = cand.filter(([t]) => fieldOk(t)).map(([t]) => t);
  const { shut, end: house } = cutTests(w); // only a house is closed: fields are crossed by all
  let best = null,
    bs = -Infinity;
  const houses = housesOf(st);
  for (const [h, d] of cand) {
    const may = farmedLand(w, st.villages, v, h, st);
    // a house may not close a way, since no route crosses one, nor close the green in (VB-402)
    if (cutsOff(w, h, shut, house) || (v.green && rimFull(w, v.center, h, house))) continue;
    // the land it would farm, by the walk out of the gate the house would have (VB-1951): it weighs the site, and no field is placed
    // (Kim, 27 Nov); its best field is the plot's land
    const out = gateSteps(w, h, FIELD_REACH, gateSide(w, h, v.center)),
      near: [number, number][] = [];
    for (const t of fieldCandidates) {
      const steps = out.get(t);
      if (steps !== undefined && steps >= 1 && !fields.has(t) && may(t)) near.push([t, steps]);
    }
    let touch = 0;
    for (let k = 0; k < 6; k++) if (built.has(w.nb[h * 6 + k])) touch++;
    if (touch > CROWDED || !near.length) continue; // crowding a rule, not a score (Kim, 14 Dec 2026); and a field found
    // what the site carries (sim/carry: hours a person a year to feed a household; Kim, 14 Dec 2026), its fields by the walk out of the
    // gate; the water plotLack's when weighed, else the walk to the green's well, as the generator's
    const lacking = water ? (lacks ||= plotLack(w, v, reach)).get(h) : lack(d / SPEED),
      c = carryFrom(w, h, fieldsAt(w, near), lacking, siteMeadows(st, h), (j) => stock(st, j), MOST, houses),
      s = carryRank(c),
      f = (c.options.find((o) => o.kind === 'field') ?? { tile: -1 }).tile;
    if (f < 0 || roomAt(st, h, (t) => t === f || t === h || fields.has(t) || built.has(t), v.id) < FIELDS.room)
      continue;
    if (s > bs) {
      bs = s;
      best = { house: h, land: f };
    }
  }
  return !best || best.land < 0 ? null : best;
}
// A house site for fields split off a farm to an heir (VB-034; design.md, Handover and shares: a sibling who gets fields needs a house
// next to them): a tile of village v's land within FIELD_REACH steps of every one of `fields` (tiles), free and buildable as findSite's (no natural landmark),
// not closing a way or the green in, touching at most CROWDED houses, the best by what it carries with those fields (sim/carry).
// {house, fields}, or null. Cost: one walk of FIELD_REACH steps from the first field.
function splitSite(st: State, v: Village, fields: number[]) {
  const w = st.w,
    built = builtTiles(st),
    houses = housesOf(st),
    { shut, end: house } = cutTests(w);
  let best = null,
    bs = -Infinity;
  for (const [h] of bfs(w, fields[0], FIELD_REACH, walkable(w)).dist) {
    if (!freeFor(st, h, v.id) || st.used.has(h) || built.has(h) || v.wood.includes(h) || w.river[h] || kindAt(w, h))
      continue;
    if (w.biome[h] === B.MOUNTAIN || w.biome[h] === B.TUNDRA) continue;
    if (!fields.every((t: number) => hexSteps(w, h, t) >= 1 && hexSteps(w, h, t) <= FIELD_REACH)) continue;
    if (cutsOff(w, h, shut, house) || (v.green && rimFull(w, v.center, h, house))) continue;
    let touch = 0;
    for (let k = 0; k < 6; k++) if (built.has(w.nb[h * 6 + k])) touch++;
    if (touch > CROWDED) continue; // crowding a rule, not a score (Kim, 14 Dec 2026): open ground on most sides
    const s = carryRank(
      carryFrom(
        w,
        h,
        fieldsAt(
          w,
          fields.map((t) => [t, hexSteps(w, h, t)]),
        ),
        (2 * hexSteps(w, v.center, h)) / SPEED,
        siteMeadows(st, h),
        (j) => stock(st, j),
        MOST,
        houses,
      ),
    ); // as findSite's
    if (s > bs) {
      bs = s;
      best = { house: h, fields: [...fields] };
    }
  }
  return best;
}
// A plot begun in village v for pawn `intended`: the village's, or (by, a household id) that household's project for its heir (VB-255).
// A site with `fields` (splitSite) is a house only, for the fields split off to `intended` (VB-034): the plot's `split`. `rung`: the farm
// starts as a farmhouse, not a cottage (a head's own project alone).
function startPlot(
  st: State,
  v: Village,
  intended: number | undefined,
  by: number | null = null,
  site: { house: number; land?: number; fields?: number[] } | null = findSite(st, v),
  rung?: 'timber',
) {
  if (!site) return false;
  const w = st.w,
    // the house alone: a new plot places no field (Kim, 27 Nov); its household makes its fields as any head does (sim/fieldplans)
    tiles: { tile: number; kind: string; steps?: ReturnType<typeof stepsFor>; i?: number }[] = [
      { tile: site.house, kind: 'house' },
    ];
  for (const tr of tiles) {
    tr.steps = stepsFor(w, tr.tile, tr.kind);
    tr.i = 0;
    setOwner(st, tr.tile, { type: 'village', id: v.id });
    Land.take(st, tr.tile);
    if (tr.kind === 'house') {
      Land.raise(st, tr.tile, v.center); // its gate, on the side its field was chosen by (VB-1951); routes go round it from now on
    }
  }
  // its project plan, made by sim/plans: the clearing of its tiles, then the cottage's stages
  const cottage = cottageSteps(site.house, rung);
  emit(st, 'projectBegun', {
    type: by === null ? 'village' : 'household',
    id: by === null ? v.id : by,
    project: {
      what: 'plot',
      village: v.id,
      ...(by === null ? {} : { by }),
      plot: plotNumber(st, v),
      ...(intended === undefined ? {} : { intended }),
      to: null,
      hours: {},
      started: st.t,
      ...(site.fields ? { split: [...site.fields] } : {}),
      ...(rung ? { rung } : {}),
      steps: [{ kind: 'clear', places: tiles }, ...cottage],
    },
  });
  st.villageDirty.add(v.id);
  if (by === null && intended !== undefined)
    log(
      st,
      `${v.name} sets out to ${site.fields ? 'build a house by the fields of' : 'clear a plot for'} ${fullName(st.pawns[intended])}.`,
      {
        kind: 'plotStarted',
        pawn: intended,
        village: v.id,
      },
    ); // a household's for its heir is told as its head's project (sim/projectmenu)
  return true;
}
// The next plot's number in village v: one past the highest of its plots built and under way, so no two live plots share one (a
// household's plot given up leaves no gap to be numbered twice while it stands).
function plotNumber(st: State, v: Village) {
  let n = -1;
  for (const p of v.plots) n = Math.max(n, p.id);
  for (const p of livePlots(st, v)) if (p.plot !== undefined) n = Math.max(n, p.plot);
  return n + 1;
}
// A household's plot passes to its village (VB-255): the village holds it as a plot of its own from now (sim/plans moves the record);
// cleared, it goes to the pawn it was to go to while that one can still take it, else as the village allots its plots (sim/allotment).
function handToVillage(st: State, plot: ProjectPlan, why: string) {
  const v = st.villages[villageOf(plot)],
    by = plot.by;
  emit(st, 'projectHanded', { plan: plot, type: 'village', id: v.id });
  delete plot.by;
  if (by === undefined) throw new Error('sim/expansion: a plot handed to its village has no household');
  const hh = st.households[by],
    f = hh.farmstead !== null ? st.farmsteads[hh.farmstead] : null;
  log(st, `${f ? `${f.name}'s` : 'A'} plot for its heir in ${v.name} passes to the village: ${why}.`, {
    kind: 'plot',
    village: v.id,
  });
  emit(st, 'plotPassed', { plot }); // cleared, who is to have it now (sim/allotment)
}
// The verb plotToVillage (sim/commands, below this module, tells it by an event): household d.household's plot d.plan passes to its
// village (the head gives it up, the household dissolves, its heir cannot take it).
on('plotToVillage', 'sim/expansion', (st: State, d) => {
  const plot = Projects.projectsOf(st, 'household', d.household).find((p: ProjectPlan) => p.id === d.plan);
  if (plot) handToVillage(st, plot, d.why);
});
// A head's farm for its heir (VB-255) is a torp: sim/torp hears the verb heirFarm and begins the plot at the torp's site.
// A plot asked for at the moving round and granted (the basis `land`, sim/farmclaims; VB-692): begun for the asker at the site the
// round found, or, with none named, at one found now.
on('plotGranted', 'sim/expansion', (st: State, d) => {
  const v = st.villages[d.village];
  startPlot(st, v, d.pawn, null, d.site || findSite(st, v));
});
// The village gives a plot up: its tiles go back to the common ground (owner, st.used, w.dev), the plan is dropped, and what was built on
// it, its cleared ground, its walls' timber and the cottage's stages, is left to the weather: told.
function releasePlot(st: State, v: Village, plot: ProjectPlan) {
  for (const tr of tilesOf(plot)) {
    setOwner(st, tr.tile, null);
    Land.release(st, tr.tile);
    Land.raze(st, tr.tile); // its cottage's gate goes with it
  }
  emit(st, 'plotReleased', { plan: plot });
  st.villageDirty.add(v.id);
  log(st, `${v.name} gives up a cleared plot that nobody came for.`, { kind: 'plot', village: v.id });
}
// The open jobs of all active plots: one per tile, for the tile's current step. [key, kind, site, extra]
type PlotWork = { plot: ProjectPlan; tr?: SitePlace; cottage?: boolean; done?: number; hours: number };
function plotJobs(st: State) {
  const out: [string, string, number, PlotWork][] = [];
  for (const v of st.villages)
    for (const plot of activePlots(st, v)) {
      if (stopped(plot)) continue; // a torp paused while its household's surplus is gone (sim/projectmenu)
      if (plot.siteNo !== undefined) continue; // a settlers' plot is posted for its party (sim/sites siteWork)
      for (const tr of tilesOf(plot)) {
        if (tr.i >= tr.steps.length) continue;
        out.push([
          `plot:v${v.id}.${plot.plot}.${tr.tile}`,
          tr.steps[tr.i],
          tr.tile,
          { plot, tr, hours: stepHours(st, tr) },
        ]);
      }
    }
  for (const v of st.villages)
    for (const plot of livePlots(st, v).filter(building)) {
      if (stopped(plot) || plot.siteNo !== undefined) continue;
      const k = plot.steps[plot.open],
        { kind, place, hours, done } = M_sim_cottageplan.stageOf(k),
        key = `plot:v${v.id}.${plot.plot}.cottage`;
      if (finished(plot)) continue; // the roof is on
      k.done = keptDone(st, key, hours, done); // hours worked on the open stage persist while the job is dropped and posted again
      if (waitsForTimber(wallsOf(plot), plot.open - 1)) continue; // the walls wait for their timber (sim/building)
      out.push([key, kind, place, { plot, cottage: true, done: k.done, hours }]);
    }
  return out;
}
// 0..1: finished steps of the plot's tiles, with the hours already worked on the open ones (a task's progress now, sim/progress).
function plotProgress(st: State, plot: ProjectPlan) {
  let total = 0,
    got = 0;
  for (const tr of tilesOf(plot)) {
    total += tr.steps.length;
    got += tr.i;
    if (tr.i < tr.steps.length) {
      for (const j of st.jobs.values()) {
        if (j.tr !== tr) continue;
        if (j.hours === undefined) throw new Error(`sim/expansion: plot job ${j.key} has no hours`);
        got += Math.min(1, doneOf(st, j, j.hours) / j.hours);
      }
    }
  }
  return total ? got / total : 1;
}
// A tile's step is done: stumps stay after felling (its trees the plot's wood), grubbing turns the wood into meadow, clearing takes the
// stones, breaking turns the soil.
function finishStep(st: State, j: Job) {
  if (j.cottage) {
    const k = j.plot.steps[j.plot.open];
    return k && k.kind === j.kind ? finishCottageStage(st, j.plot) : undefined; // a stage not the open one ends nothing
  }
  const { plot, tr } = j;
  if (!tr || tr.i >= tr.steps.length) return;
  const v = st.villages[villageOf(plot)];
  workTile(st, tr, () => wallsOf(plot));
  st.villageDirty.add(v.id);
  if (!tilesOf(plot).every((q) => q.i >= q.steps.length)) return;
  emit(st, 'stepDone', { type: plot.holder.type, id: plot.holder.id, plan: plot }); // its tiles cleared: the cottage's first stage opens (sim/plans)
  emit(st, 'plotCleared', { plot }); // who is to have it (sim/allotment)
}
// The open step of tile tr of a new farm is done, a plot's or a settlers' site's (sim/sites): one rule for both; wallsOf, where the
// felled trees go. Stumps stay after felling,
// its trees the walls' wood (3 loads a tree, VB-328); grubbing turns the wood into meadow; clearing takes the stones and the scrub below
// half cover (VB-091); the last step of a field's, the breaking (or the clearing of ground broken before), makes it farmed land, ground never broken
// starting fresh (VB-149). Worked on, the tile is kept open from the
// forest a year (sim/spread); the next step opens.
function workTile(st: State, tr: SitePlace, wallsOf: () => { wood?: number }) {
  const w = st.w,
    step = tr.steps[tr.i];
  if (step === 'fell') {
    const walls = wallsOf(); // read only on felling: a plan without walls throws (sim/cottageplan)
    walls.wood = (walls.wood ?? 0) + fellAll(st, tr.tile) * ECON.woodPerTrip;
  } else if (step === 'grub') clearTile(st, tr.tile);
  else if (step === 'clear') {
    setStones(w, tr.tile, 0);
    clearScrub(st, tr.tile);
  }
  if (tr.kind === 'field' && tr.i === tr.steps.length - 1) {
    // developed ground walks as open ground (sim/routes, tileCost): from wild ground, or, in an older save,
    // from a given-up site's house (dev 3, VB-789) that a later plot breaks for a field (VB-2088: the 40-year save, year 10)
    Land.ground(st, tr.tile, Land.GROUND.worked);
    tr.fresh = breakGround(w, tr.tile) === SOIL.fresh;
  }
  tended(st, tr.tile);
  delete tr.done; // the hours kept of a loaded farm site's open step, spent
  tr.i++;
  st.biomeDirty.add(tr.tile);
}
// A plot's steps are kinds of their own (fell and grub here, sim/fieldwork's clear and break, sim/building's cottage stages), posted for a
// plot too (plotWork): a job of a plot (`j.plot`) ends in its step's finish (finishStep), any other as its kind says. sim/kinds joins
// these kinds as this gives them, as sim/commons' common for a common field's (VB-1821: no inline case at a job's end, sim/agents).
const PLOT_KINDS = ['fell', 'grub', 'clear', 'break', ...COTTAGE];
const plotted = (KINDS: Record<string, JobKind>) =>
  Object.fromEntries(
    PLOT_KINDS.map((k) => {
      const own = KINDS[k].done;
      return [
        k,
        {
          ...KINDS[k],
          done: (st: State, j: Job, hh: Household, c: Cal, by: number) =>
            j.plot ? finishStep(st, j) : own && own(st, j, hh, c, by),
        },
      ];
    }),
  );
// A household's own step of felling or grubbing is done (VB-786: a settler's first field and its house on a forest site, sim/fieldplans
// fellSteps): felling takes the trees, as a plot's does, its timber to the household's cottage walls while it lives in a booth (3 loads a
// tree, VB-328), else to its woodpile; grubbing turns the wood into meadow. The plan's next step opens.
function finishOwnClearing(st: State, j: Job, hh: Household) {
  const plan = Projects.onProject(st, j);
  if (!plan || !hh) return;
  const w = st.w,
    s = Projects.workStep(plan.steps[plan.open]),
    tile = s.place;
  if (s.kind === 'fell') {
    const loads = Math.floor(w.trees[tile]) * ECON.woodPerTrip,
      home = hh.farmstead === null ? null : M_sim_cottageplan.homePlan(st, hh.farmstead);
    const walls = home ? siteWalls(home) : null;
    if (walls) walls.wood += loads;
    else if (loads > 0) Stores.put(st, hh, 'wood', loads, 'timber');
    fellAll(st, tile); // its trees to 0, no regrowth (sim/forest)
    woodTaken(st, tile); // felled bare, it leaves its village's wood as a tile cut bare does (sim/forest; VB-326)
  } else clearTile(st, tile);
  tended(st, tile); // worked on: kept open from the forest a year (sim/spread)
  st.biomeDirty.add(tile);
  if (hh.farmstead !== null) st.farmDirty.add(hh.farmstead);
  emit(st, 'stepDone', { type: 'household', id: hh.id, plan }); // the next step opens (sim/plans)
}
// Asked once for the island, not per village: the open step of each tile of every active plot, then each building plot's cottage stage,
// owned by the plot's village (sim/expansion).
function plotWork(st: State, holder: unknown, at: number, c: Cal, post: Post) {
  for (const [key, kind, site, extra] of plotJobs(st)) post(key, site, extra, kind, extra.plot.holder);
}
// The job kinds (sim/kinds joins them into KINDS; a kind's fields are described there).
const KINDS = {
  fell: kind({
    words: {
      verb: 'Felling trees',
      go: 'Going to fell trees',
      name: 'Fell trees',
      label: 'Fell',
    },
    where: {
      at: ['woods'],
      needs: [],
      gives: ['timber'],
      anim: 'chop',
    },
    work: {
      hours: 10,
      hands: Infinity,
      type: 'wood',
      // also a household's step, on a wood broken to a field (VB-1525; sim/projects' landProject posts it, sim/newground ends it) or on a
      // settler's forest site while it lives in its booth (VB-786: finishOwnClearing); a plot's step ends in finishStep (plotted)
      project: true,
    },
    find: {
      available: plotWork,
    },
    ends: {
      worked: (st: State, j: Job) => j.farm && workStake(st, j),
      done: (st: State, j: Job, hh: Household) => {
        const plan = Projects.onProject(st, j);
        if (!plan) return;
        if (plan.what === 'field' && j.farm && hh && !homeSite(st, hh)) finishFell(st, j.farm, hh, plan);
        else finishOwnClearing(st, j, hh);
      },
    },
  }),
  grub: kind({
    words: {
      verb: 'Grubbing out stumps',
      go: 'Going to grub out stumps',
      name: 'Grub out stumps',
      label: 'Grub',
    },
    where: {
      at: ['land'],
      needs: [],
      gives: [],
      anim: 'hoe',
      field: true,
      spot: onField,
    },
    work: {
      hours: 6,
      hands: Infinity,
      type: 'tilling',
      // also a household's step, on a wood broken to a field (VB-1525; sim/projects' landProject posts it, sim/newground ends it) or on a
      // settler's forest site while it lives in its booth (VB-786: finishOwnClearing); a plot's step ends in finishStep (plotted)
      project: true,
    },
    find: {
      available: plotWork,
    },
    ends: {
      worked: (st: State, j: Job) => j.farm && workStake(st, j),
      done: (st: State, j: Job, hh: Household) => {
        const plan = Projects.onProject(st, j);
        if (!plan) return;
        if (plan.what === 'field' && j.farm && hh && !homeSite(st, hh)) finishGrub(st, j.farm, hh, plan);
        else finishOwnClearing(st, j, hh);
      },
    },
  }),
};
const X_PAGE = ['plotProgress'] as const;
jobs('sim/expansion', KINDS, { fell: 230, grub: 240 });
sharedRule('sim/expansion', 'island', 10, plotWork);
export {
  workTile,
  X_PAGE as PAGE,
  KINDS,
  plotWork,
  plotted,
  building,
  livePlots,
  tilesOf,
  startPlot,
  handToVillage,
  releasePlot,
  cottageAt,
  finished,
  stopped,
  unnamed,
  roomAt,
  findSite,
  newHearthWhy,
  splitSite,
  plotJobs,
  plotProgress,
  finishStep,
  activePlots,
  MAX_PLOTS,
  plotTimber,
  plotNumber,
  stepsFor,
  stepHours,
  clearingLeft,
};

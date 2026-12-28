// @sys sim/sites [material]: a party's site of a new farm (VB-787; design.md, Moving to new land, Settling in steps): staked at the moving round, its
import type {
  ProjectPlan,
  Claim,
  Field,
  Household,
  Job,
  OwnerRef,
  PlanStep,
  SitePlace,
  SiteStage,
  State,
  Village,
  Farmstead,
  VerbArgs,
} from '../types.ts';
import type { Cal } from './rules.ts';
import type { JobKind, Post } from './kinds.ts';
import * as VB from '../vb.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import * as M_sim_rules from './rules.ts';
import { ECON, BUILD, CLAIMS, SETTLE, WOOD } from './rules.ts';
import { passageBy } from './boating.ts';
import { BOATS } from './sea.ts';
import * as M_sim_crops from './crops.ts';
import { issue } from './commands.ts';
import * as names from './names.ts';
import { walkable } from './walking.ts';
import { costChanged } from './routes.ts';
import * as M_sim_layout from './layout.ts';
import * as M_sim_ownership from './ownership.ts';
import { log, fullName, isHolder, spouseOf, childrenOf, atFarm, unplanned } from './records.ts';
import * as M_sim_projects from './projects.ts';
import * as CL from './claims.ts';
import * as M_sim_stores from './stores.ts';
import { fellSteps } from './fieldplans.ts';
import { keptDone } from './progress.ts';
import {
  COTTAGE,
  cottageSteps,
  waitsForTimber,
  siteWalls,
  farmTimber,
  stageBuilt,
  wallsOf as planWalls,
  sitePlan,
  stageOf,
} from './cottageplan.ts';
import { stepsFor, stepHours, workTile, plotNumber, cottageAt, finished } from './expansion.ts';
import { on, emit } from './events.ts';
import { fetchTimber, cottageWaits, woodBy } from './building.ts';
import type { TimberSite } from './building.ts';
import * as M_sim_projectplans from './projectplans.ts';
import { trailOf } from './trails.ts';
import { newHouse } from './house.ts';
import { sharedRule } from './tasks.ts';
import { atLeast, ofAge } from './ages.ts';
import * as Land from './land.ts';
import { toRef } from './party.ts';
// The farmstead fields this module owns, declared beside their code (the shared record is src/types.ts's Farmstead; TypeScript merges them).
declare module './events.ts' {
  interface EventData {
    plotFor: { plot: ProjectPlan; to: number };
    siteLeft: { plan: ProjectPlan; farm: Farmstead | null }; // a site given up, its plan gone; the empty farm left there, or null
  }
}
declare module '../types.ts' {
  interface Farmstead {
    booth?: any;
  }
}
// house tile and first field cleared and its cottage built by the party's members from their old households, until the move founds the
// household (the Decision "Move to …", sim/moving, into its plot as into any plot's); the site's jobs, their ends, the leader's stake
// on its tiles, and the leader who follows a dead one

// A site's plot: its tiles' steps and the cottage's stages, the open stage's index.
interface SitePlot {
  places: SitePlace[];
  steps: SiteStage[];
  open: number;
}
interface SiteBase {
  id: number;
  party: { all: number[]; followers: number[] };
  from: number;
  village: number | null;
  house: number;
  booth: number | null;
  stage: string;
  since: number;
  tried: Record<string, number>;
  told?: number;
}
// A site staked by a party's leader (stakeSite): its field, and the leader's stake on its tiles.
interface StakedSite extends SiteBase {
  leader: number;
  field: number;
  farm?: undefined;
  /** the hours worked on its plot when its stake was last renewed */
  worked?: number;
  /** over the sea: the shore tile by it where the party's boat lands, and is kept once they live there */
  landing?: number;
}
// A farm's own site (farmSite): no leader, party or stake, its farm's id.
export type { StakedSite };
export interface FarmSite extends SiteBase {
  leader: null;
  field: null;
  farm: number;
}
export type Site = StakedSite | FarmSite;
// A save's cottage plan as a farm's own site (sitesLoaded): the house tile's steps, the stages and the open one, the hours done on it.
interface FarmAt {
  steps: string[];
  i: number;
  stages: SiteStage[];
  open: number;
  done: number;
}

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/sites', {
  siteTrail: {},
  siteRoofed: {},
  siteWaits: {}, // the move from a roofed site waits, with why, once a season
  siteLeader: {}, // the party's next adult leads the site after its leader's death
  siteGivenUp: {},
});

// @state st.siteSeq: the next site's id (see st.sites[])
// @state st.sites[]: the sites under way, one a party, in the order staked (by id), each {id, leader (the pawn whose stake it is), party
//   {all (the leader first), followers}, from (the village it was staked from), village (the small village it joins, or null: a new one),
//   house, field (tiles), plot {places: [{tile, kind 'house' | 'field', steps (fell, grub, clear, break), i, fresh, done (a loaded
//   farm site's hours on its open step, or absent)}], steps (the
//   cottage's stages at the house, as a plot's: {kind, place, hours, done}, the walls also `wood`), open (the stage under way, 3 once the
//   roof is on)}, booth (the tile beside the house where its workers lodge and raise their booth, or null), stage ('trail' while the
//   leader's trail to it is blazed, 'building', 'roofed'), since (game hours), hours ({pawn: hours worked at it}), told (the season the
//   log last said why the move waits, or absent), tried ({pawn: day it last set out to lodge there, or found it could not})};
//   st.siteSeq, the next id. Written here (staked, worked, its leader followed, given up) and by sim/settle (staked by the verb
//   stakeSite, ended by the move). The stake on its tiles is the leader's claim (sim/claims, holder {type: 'pawn'}), renewed by each step.
//   A site on another island has `landing`, the shore tile by it the party's boat comes to (sim/settle siteOver).
//   A farm's own site (VB-1937; farmSite) has `farm`, the farmstead whose household is founded already and owns its work (the lone
//   settler's, sim/scenarios landAlone and sim/upgrade beginCottage; a booth household's in a save before it, sitesLoaded): leader null,
//   its party empty, field null, booth null, no stake (the farm's own tiles), stage 'building' until the roof ends it (roofOn).
// The live index, pawn id -> its site, of the parties' members, and farmstead id -> its farm's own site: kept beside st.sites and made
// again when st.sites is another array (a load, a new state). Not saved.
type SiteIndex = { of: Site[]; by: Map<number, StakedSite>; farms: Map<number, FarmSite> };
const IX = new WeakMap<State, SiteIndex>();
function index(st: State) {
  let x = IX.get(st);
  if (!x || x.of !== st.sites) {
    x = { of: st.sites, by: new Map(), farms: new Map() };
    for (const s of st.sites || []) {
      if (staked(s)) for (const id of s.party.all) x.by.set(id, s);
      else x.farms.set(s.farm, s);
    }
    IX.set(st, x);
  }
  return x;
}
const siteOf = (st: State, id: number): StakedSite | null =>
  st.sites && st.sites.length ? index(st).by.get(id) || null : null;
// The site of farm fid's own cottage (farmSite), or null.
const ofFarm = (st: State, fid: number): FarmSite | null =>
  st.sites && st.sites.length ? index(st).farms.get(fid) || null : null;
const staked = (s: Site): s is StakedSite => s.farm === undefined;
const byId = (st: State, id: number) => (st.sites || []).find((s) => s.id === id) || null;
// The shore a party over the sea lands at for site `id`; undefined for one reached on foot, or none
const landingOf = (st: State, id: number) => {
  const s = byId(st, id);
  return s && staked(s) ? s.landing : undefined;
};
// The tiles of a site a stake or a house move holds: its house, and its field where it has one.
const tilesOf = (s: Site): number[] => (s.field === null ? [s.house] : [s.house, s.field]);
const leaderClaim = (s: StakedSite) => toRef('pawn', s.leader);
const ownerOf = (st: State, s: Site): OwnerRef | null => {
  if (!staked(s)) {
    const f = st.farmsteads[s.farm];
    return f.household === null ? null : { type: 'household', id: f.household };
  }
  const p = st.pawns[s.leader];
  return p.household === null ? null : { type: 'household', id: p.household };
};
// ---- staking ----
// A site staked by the party's leader (sim/settle's verb stakeSite): its tiles marked used and staked by the leader, the house's ground
// developed (routes go round it), its booth's tile beside the house, and the leader's trail from the home green (VB-447's verb blaze;
// none where no wood lies between). The site.
function stakeSite(st: State, a: VerbArgs['stakeSite']) {
  const leader = a.party.all[0],
    s: StakedSite = {
      id: st.siteSeq++,
      leader,
      party: { all: [...a.party.all], followers: [...(a.party.followers || [])] },
      from: a.from,
      village: a.village === undefined ? null : a.village,
      house: a.house,
      field: a.field,
      booth: boothTile(st, a.house, a.field),
      stage: 'building',
      since: st.t,
      tried: {},
      ...(a.landing === undefined ? {} : { landing: a.landing }),
    };
  st.given = st.given.filter((g) => g.house !== s.house); // a site given up is taken up again
  for (const t of [s.house, s.field]) {
    Land.take(st, t);
    CL.addClaim(st, t, leaderClaim(s), 'site');
  }
  Land.ground(st, s.house, Land.GROUND.house);
  st.sites.push(s);
  for (const id of s.party.all) index(st).by.set(id, s);
  beginPlot(st, s);
  const home = st.villages[s.from].center;
  // over the sea nothing is blazed: the site lies by its shore
  if (
    s.landing === undefined &&
    issue(st, { actor: leader, verb: 'blaze', args: { from: home, to: s.house }, source: 'pawn' }) === true
  )
    s.stage = 'trail';
  st.villageDirty.add(s.from);
  return s;
}
// Site s's plot (VB-787 as one building project with the plots': step 4 of "One way to a new farm", 14 Dec 2026): a plot plan of its
// leader's household in the village it joins (or the one it set out from, for new land), its tiles' steps then the cottage's stages,
// to be its party's (`to` its leader from the stake; its `siteNo` the site): counted among the village's plots under way (its hearths,
// its plots at a time), posted for its party (siteWork), each step finished as a plot's (sim/expansion finishStep).
function beginPlot(st: State, s: StakedSite) {
  const hid = st.pawns[s.leader].household,
    v = st.villages[s.village === null ? s.from : s.village],
    places = [
      { tile: s.house, kind: 'house' },
      { tile: s.field, kind: 'field' },
    ].map((tr) => ({ ...tr, steps: stepsFor(st.w, tr.tile, tr.kind), i: 0 }));
  if (hid === null) throw new Error(`sim/sites: site ${s.id}'s leader has no household`);
  emit(st, 'projectBegun', {
    type: 'household',
    id: hid,
    project: {
      what: 'plot',
      village: v.id,
      plot: plotNumber(st, v),
      siteNo: s.id,
      ...(s.village === null ? { newLand: s.from } : {}), // its village founded at the move-in (sim/torp's founding)
      intended: s.leader,
      to: s.leader,
      hours: {},
      started: st.t,
      steps: [{ kind: 'clear', places }, ...cottageSteps(s.house)],
    },
  });
}
// The passage to site s over the sea by its leader's household's boat now, the sea to stay open `days` more, or null (sim/boating).
function passageOver(st: State, s: StakedSite, days: number) {
  const hid = st.pawns[s.leader].household;
  return hid === null || s.landing === undefined
    ? null
    : passageBy(st, st.households[hid], s.landing, s.booth ?? s.house, days + BOATS.ahead);
}
// The party of site s that moves: all of it; over the sea those who live with the leader, whose household's boat takes them.
function movers(st: State, s: StakedSite) {
  const { all, followers } = s.party,
    aboard = (id: number) => s.landing === undefined || st.pawns[id].household === st.pawns[s.leader].household;
  return { all: all.filter(aboard), followers: followers.filter(aboard) };
}
// Why a party cannot move over the sea to its site today: it is not all at home, or its boat has no open way. Null for one that can, or walks.
function crossingWhy(st: State, s: StakedSite) {
  if (s.landing === undefined) return null;
  if (movers(st, s).all.some((id) => st.agents[id].away !== undefined)) return 'home';
  return passageOver(st, s, SETTLE.openSea) ? null : 'boat';
}
// Site s's plan: a settlers' plot plan (beginPlot), or a farm's own cottage plan (farmSite).
function planOf(st: State, s: Site): ProjectPlan {
  const plan = findPlan(st, s);
  if (!plan) throw new Error(`sim/sites: site ${s.id} has no plan`);
  return plan;
}
const findPlan = (st: State, s: Site) =>
  sitePlan(st, s.id, staked(s) ? st.pawns[s.leader].household : st.farmsteads[s.farm].household);
// Site s's plan as a plot: its tiles, the cottage's stages, the stage under way (COTTAGE.length once roofed).
function plotOf(st: State, s: Site): SitePlot {
  const plan = planOf(st, s);
  return {
    places: M_sim_projects.tilesOf(plan),
    steps: plan.steps.slice(1).map(stageOf),
    open: Math.max(0, cottageAt(plan)),
  };
}
// A farm's own site (VB-1937): the cottage of farm f, whose household is founded, built as a site's is (its house tile cleared by
// its steps, then the stages), its household's own work (farmWork). `at` (a save's cottage plan, sitesLoaded): the house tile's steps
// done and the cottage's stages as they stand. The site.
function farmSite(st: State, f: Farmstead, at: FarmAt | null = null): FarmSite {
  const s: FarmSite = {
    id: st.siteSeq++,
    leader: null,
    party: { all: [], followers: [] },
    from: f.village,
    village: f.village,
    house: f.house,
    field: null,
    farm: f.id,
    booth: null,
    stage: 'building',
    since: st.t,
    tried: {},
  };
  st.sites.push(s);
  index(st).farms.set(f.id, s);
  st.farmDirty.add(f.id);
  const place: SitePlace = {
    tile: f.house,
    kind: 'house',
    steps: at ? at.steps : houseSteps(st, f.house),
    i: at ? at.i : 0,
  };
  if (at && at.done > 0) place.done = at.done; // the hours of a save's open fell or grub step, kept (farmWork)
  const plan = farmPlan(st, s, f, [place], at ? at.stages : cottageSteps(f.house));
  if (place.i < place.steps.length) return s;
  if (at)
    plan.open = 1 + Math.min(at.open, COTTAGE.length - 1); // lint-allow: owner a save's stages as they stood
  else emit(st, 'stepDone', { type: plan.holder.type, id: plan.holder.id, plan }); // no clearing: the foundation opens (sim/plans)
  return s;
}
// Farm site s's plan, the farm household's (a farm whose household ended: its village's, kept for the next), as a plot's: the house
// tile's steps, then the stages (step 4 of "One way to a new farm": one building project for every new farm).
function farmPlan(st: State, s: FarmSite, f: Farmstead, places: SitePlace[], stages: SiteStage[]) {
  emit(st, 'projectBegun', {
    type: f.household === null ? 'village' : 'household',
    id: f.household === null ? f.village : f.household,
    project: {
      what: 'cottage',
      village: f.village,
      siteNo: s.id,
      hours: {},
      started: st.t,
      steps: [{ kind: 'clear', places }, ...stages],
    },
  });
  return planOf(st, s);
}
// The steps of a farm's own house tile before its cottage: felled and grubbed where wooded, as the cottage plan's were (sim/fieldplans
// fellSteps); not grubbed for thick scrub nor cleared of scrub and stones, the tile being its yard already.
const houseSteps = (st: State, house: number) => fellSteps(st, house).map((k) => k.kind);
// A farm's own site's work, asked at each farm after its plans (sim/kinds): its house tile's open step, then the cottage's open stage,
// the walls waiting for their timber (farmTimber, fetched by sim/building timberWork); none while the cottage waits (sim/building
// cottageWaits: the household roofless, or outside the slack in its shelter unless its plan asks). Jobs of the household's own, ranked by
// role as any (no party), and before other work while it sleeps in its shelter (MATCH.urgency.shelter, j.shelter).
function farmWork(st: State, hh: Household, f: Farmstead, c: Cal, post: Post) {
  const s = ofFarm(st, f.id);
  if (!s || cottageWaits(st, hh, f, c)) return;
  const plan = planOf(st, s);
  if (plan.holder.type !== 'household' || plan.holder.id !== hh.id)
    emit(st, 'projectHanded', { plan, type: 'household', id: hh.id }); // the farm's household now
  const base = { plot: plan, home: true, shelter: true }, // home: asked at the farm (sim/jobs islandJob), ranked by role (sim/fit)
    tr = plan.steps[0].places![0];
  if (plan.open < 1) {
    const key = `site:s${s.id}.${tr.tile}`,
      hours = stepHours(st, tr);
    if (tr.done) tr.done = keptDone(st, key, hours, tr.done); // a save's open step begun (sitesLoaded)
    post(key, tr.tile, { ...base, tr, hours, ...(tr.done ? { done: tr.done } : {}) }, tr.steps[tr.i]);
    return;
  }
  if (finished(plan) || waitsForTimber(planWalls(plan), plan.open - 1)) return;
  const k = plan.steps[plan.open],
    key = `site:s${s.id}.cottage`;
  if (k.hours === undefined) throw new Error(`sim/sites: site ${s.id}'s stage ${k.kind} has no hours`);
  k.done = keptDone(st, key, k.hours, k.done ?? 0); // lint-allow: owner hours on its open stage kept, as a plot's (sim/expansion plotJobs)
  post(key, s.house, { ...base, cottage: true, done: k.done, hours: k.hours }, k.kind);
}
// The roof on farm f's own site (VB-1937; as sim/cottageplan's roofOn was): the household leaves its shelter, taken down (the cottage
// stands on its tile in its place; in a save before VB-1666, the booth beside the house is left to rot), the timber left over goes to its
// woodpile, the farm's rung is the cottage's, and the site ends. Its household was founded before: nobody moves, nothing is founded.
function roofOn(st: State, s: FarmSite) {
  const f = st.farmsteads[s.farm],
    hh = f.household === null ? null : st.households[f.household],
    wood = wallsOf(st, s).wood;
  if (hh && wood > 0) M_sim_stores.put(st, hh, 'wood', wood, 'timber');
  f.rung = null; // lint-allow: owner the cottage built on its farm's own site has its roof (VB-1937)
  newHouse(st, f);
  f.shelter = null; // lint-allow: owner the shelter taken down when the cottage on its tile has its roof (VB-1666)
  st.farmDirty.add(f.id);
  end(st, s);
  if (!hh) return;
  log(
    st,
    `The new cottage at ${f.name} in ${st.villages[f.village].name} has its roof; ${fullName(st.pawns[hh.holder])} leaves the shelter.`,
    { kind: 'cottage', pawn: hh.holder, ...atFarm(f) },
  );
}
// The booth's tile: the nearest open tile beside the house that is not the field, nobody's, unused. Null where there is none.
function boothTile(st: State, house: number, field: number) {
  const w = st.w;
  for (let k = 0; k < 6; k++) {
    const t = w.nb[house * 6 + k];
    if (t < 0 || t === field || w.water[t] || st.used.has(t)) continue;
    if (!st.owner) throw new Error('sim/sites: the state has no ownership grid');
    if (st.owner[t] !== 0 || st.claims.has(t)) continue;
    if (walkable(w)(t)) return t;
  }
  return null;
}
// ---- the work ----
// The hours still to work at site s: its tiles' open steps and the cottage's stages.
function hoursLeft(st: State, s: Site) {
  const plot = plotOf(st, s);
  let h = 0;
  for (const tr of plot.places)
    for (let i = tr.i; i < tr.steps.length; i++) {
      const hours = stepHours(st, { ...tr, i });
      h += hours - (i === tr.i ? keptDone(st, `site:s${s.id}.${tr.tile}`, hours, tr.done ?? 0) : 0);
    }
  for (let i = plot.open; i < plot.steps.length; i++) h += plot.steps[i].hours - (plot.steps[i].done || 0);
  return h;
}
const roofed = (st: State, s: Site) => plotOf(st, s).open >= COTTAGE.length;
// Site s's walls stage, where its wood lies (VB-328): its plot plan's, or a farm's own site's.
const wallsOf = (st: State, s: Site): { wood: number } => siteWalls(planOf(st, s));
// The keys of site s's jobs, the ones a lodger there is away for (sim/journeys): its tiles' steps, the cottage's stage, the timber trips.
const jobKeys = (s: Site) => [
  `site:s${s.id}.${s.house}`,
  `site:s${s.id}.${s.field}`,
  `site:s${s.id}.cottage`,
  `timber:s${s.id}`,
  `timber:s${s.id}b`,
];
// Whether member id of site s works there: of 14 and over, and not a mother who nurses (design.md, Settling in steps, 3); nobody once its
// plan has gone with the household it was made in, its leader married out of it, until the day's prune gives the site up (VB-2312).
const worksAt = (st: State, s: Site, id: number) => {
  const p = st.pawns[id];
  return p.alive && atLeast(st, p, 'youth') && !((p.nursingUntil ?? 0) > st.t) && findPlan(st, s) !== null;
};
// The nearest tile with trees within 4 steps of the house, for the walls' timber where the site's own felling gave too little; over the
// sea, where no village's wood is in reach instead, within a farm's own wood's reach.
const woodFor = (st: State, s: Site) => woodBy(st, s.house, staked(s) && s.landing !== undefined ? WOOD.reach : 4);
// The sites' work, asked once for the island (Rules for cost, 1: the live sites only, at most six jobs each): for each site past its
// trail, the open step of each of its tiles (side by side), then, once the house tile is cleared, the cottage's open stage, its walls
// waiting for their timber (felled on the site, else fetched from the nearest wood). Owned by the leader's household, whose members of the
// party take them (j.party, sim/fit). A site whose leader is dead passes to the party's next adult, or is given up.
function siteWork(st: State, holder: unknown, at: number, c: Cal, post: Post) {
  if (!st.sites || !st.sites.length) return;
  for (const s of [...st.sites]) {
    if (!staked(s) || !prune(st, s)) continue;
    const owner = ownerOf(st, s);
    if (!owner || s.stage === 'roofed') continue;
    if (s.stage === 'trail') {
      if (trailOf(st, s.leader)) continue;
      s.stage = 'building';
      log(st, `${fullName(st.pawns[s.leader])}'s trail to the site of a new farm is blazed.`, {
        kind: 'siteTrail',
        pawn: s.leader,
        village: s.from,
      });
    }
    const plan = planOf(st, s);
    if (plan.holder.id !== owner.id) emit(st, 'projectHanded', { plan, type: 'household', id: owner.id }); // its leader's household now
    renewStake(st, s, plan);
    const base = { party: s.party.all, plot: plan };
    if (plan.open < 1) {
      for (const tr of M_sim_projects.tilesOf(plan))
        if (tr.i < tr.steps.length)
          post(`site:s${s.id}.${tr.tile}`, tr.tile, { ...base, tr, hours: stepHours(st, tr) }, tr.steps[tr.i], owner);
      continue;
    }
    const k = plan.steps[plan.open],
      key = `site:s${s.id}.cottage`,
      walls = planWalls(plan);
    if (waitsForTimber(walls, plan.open - 1)) {
      const fell = st.w.trees[s.house] > 0 ? s.house : woodFor(st, s);
      if (fell === null && s.landing !== undefined) continue; // no village's wood is in reach over the sea
      const n: TimberSite = { key: `timber:s${s.id}`, site: walls, need: BUILD.timber, dest: s.house, owner };
      if (fell !== null) n.fell = fell;
      fetchTimber(st.villages[s.from], n, post);
      continue;
    }
    if (k.hours === undefined) throw new Error(`sim/sites: site ${s.id}'s stage ${k.kind} has no hours`);
    k.done = keptDone(st, key, k.hours, k.done ?? 0); // lint-allow: owner hours on its open stage kept, as a plot's (sim/expansion plotJobs)
    post(key, s.house, { ...base, cottage: true, done: k.done, hours: k.hours }, k.kind, owner);
  }
}
// The leader's stake on site s renewed by work on its plot since it was last (as each step renewed it before).
function renewStake(st: State, s: StakedSite, plan: ProjectPlan) {
  let h = 0;
  for (const id in plan.hours) h += plan.hours[id];
  if (h <= (s.worked ?? 0)) return;
  s.worked = h;
  for (const t of tilesOf(s)) CL.renewClaim(st, t, leaderClaim(s));
}
// The party has moved into site `site`'s new farm (sim/cottage finishCottage): the site ends, the leader's stake with it.
on('siteSettled', 'sim/sites', (st: State, d) => {
  const s = byId(st, d.site);
  if (s) end(st, s);
});
// A step of a farm's own cottage done: its farm is drawn anew (page/settlement: the cottage by stage).
on('stepDone', 'sim/sites', (st: State, d) => {
  const s = d.plan && d.plan.siteNo !== undefined && d.plan.what === 'cottage' ? byId(st, d.plan.siteNo) : null;
  if (s && !staked(s)) st.farmDirty.add(s.farm);
});
// The roof on site plan.siteNo's cottage (sim/cottageplan finishCottageStage): told, and the move tried.
on('settlersRoofed', 'sim/sites', (st: State, d) => {
  const s = d.plan.siteNo === undefined ? null : byId(st, d.plan.siteNo);
  if (!s) return;
  if (!staked(s)) return roofOn(st, s); // a farm's own: its household leaves its shelter
  s.stage = 'roofed';
  log(st, `The cottage at the site of ${fullName(st.pawns[s.leader])}'s new farm has its roof.`, {
    kind: 'siteRoofed',
    pawn: s.leader,
    village: s.from,
  });
  tryMove(st, s);
});
// The move is tried (the Decision "Move to …" as into any plot, its prerequisites the provisions): when the roof's job ends, on the
// leader's household's planning day, and each day while it waits (sim/moving). Short of it, the log says why once a season.
function tryMove(st: State, s: StakedSite) {
  if (!prune(st, s) || !roofed(st, s)) return;
  // the party moves by its leader's Decision "Move to …" (sim/moving; Kim, 8 Dec 2026): a leader not played takes it now,
  // a played one when the player does
  if (unplanned(st, s.leader)) return;
  const plan = planOf(st, s),
    args = { key: 'move', args: { way: 'plot', village: plan.village, plot: plan.plot } }, // as any plot's (sim/moving)
    r = issue(st, { actor: s.leader, verb: 'choose', args, source: 'pawn' });
  if (r === true || typeof r !== 'string') return;
  const season = Math.floor(st.t / (M_sim_rules.DAY * M_sim_rules.SEASON_DAYS));
  if (s.told === season) return;
  s.told = season;
  log(st, `${fullName(st.pawns[s.leader])}'s new cottage stands, but the move waits: ${r}.`, {
    kind: 'siteWaits',
    pawn: s.leader,
    village: s.from,
  });
}
VB.reviewStage({
  at: 100,
  owner: 'sim/sites',
  on: ['day'],
  note: "a new farm's site roofed: its party moves",
  run: (st: State, d) => {
    if (d.plan.holder.type !== 'household' || !st.sites || !st.sites.length) return;
    for (const s of st.sites)
      if (staked(s) && s.stage === 'roofed' && st.pawns[s.leader].household === d.plan.holder.id) {
        tryMove(st, s);
        return;
      }
  },
});
// Whether pawn id stays in a site's party: alive, holding no household, nor married to one who holds one (a member who has taken a
// farm since the stake, or married into one, stays there; VB-787's gate, populous 11: a holder who left with a party left its household
// without its head).
const stays = (st: State, id: number) => {
  if (!st.pawns[id].alive || isHolder(st, id)) return false;
  const sp = spouseOf(st, id);
  return sp === null || !isHolder(st, sp);
};
// Site s's party without those who no longer stay, and their children under 18 with them; its leader gone, the next adult leads
// (follow). Whether the site goes on.
function prune(st: State, s: StakedSite) {
  // its plan went with the household it was made in (a leader who joined another household, the old one dissolved and its plans
  // dropped: populous small seed 7, day 237): the site is given up, as one nobody is left to lead
  if (!findPlan(st, s)) {
    end(st, s, 'its plan went with the household it was made in');
    return false;
  }
  if (s.party.all.every((id: number) => stays(st, id))) return true;
  const gone = new Set<number>(s.party.all.filter((id: number) => !stays(st, id)));
  for (const id of [...gone]) for (const c of childrenOf(st, id)) if (!ofAge(st, st.pawns[c])) gone.add(c);
  s.party.followers = s.party.followers.filter((id: number) => !gone.has(id));
  const leaderGone = gone.has(s.leader);
  s.party.all = s.party.all.filter((id: number) => !gone.has(id) || (leaderGone && id === s.leader));
  IX.delete(st);
  return !leaderGone || follow(st, s);
}
// The leader of site s has died, or no longer stays: the party's next adult living leads, the stake passing to it; with none, the site is given up.
function follow(st: State, s: StakedSite) {
  s.party.all = s.party.all.filter((id: number) => id !== s.leader && stays(st, id));
  s.party.followers = s.party.followers.filter((id: number) => stays(st, id));
  const next = s.party.all.find((id: number) => ofAge(st, st.pawns[id]) && st.pawns[id].household !== null);
  const old = leaderClaim(s);
  if (next === undefined) {
    end(st, s, 'nobody of the party is left to lead it');
    return false;
  }
  s.leader = next;
  emit(st, 'plotFor', { plot: planOf(st, s), to: next }); // its plot is the next leader's (sim/allotment)
  s.party.all = [next, ...s.party.all.filter((id: number) => id !== next)];
  s.party.followers = s.party.followers.filter((id: number) => id !== next);
  for (const t of [s.house, s.field]) {
    CL.dropClaim(st, t, old);
    CL.addClaim(st, t, leaderClaim(s), 'site');
  }
  IX.delete(st);
  log(st, `${fullName(st.pawns[next])} now leads the party building a new farm.`, {
    kind: 'siteLeader',
    pawn: next,
    village: s.from,
  });
  return true;
}
// Site s ends (moved into, or given up): out of st.sites and the index, the leader's stake dropped; given up (`why`), nothing built is
// removed (VB-789): its tiles stand as they are, unmarked, routes crossing them again, with the hours done kept (st.given) for the next
// search to count, and a cottage whose roof is on is a farm with no household, an empty farm for anyone the claims' custom allows
// (Empty farms).
function end(st: State, s: Site, why: string | null = null) {
  const plan = findPlan(st, s), // none once moved into (sim/cottage finishCottage)
    plot = plan ? plotOf(st, s) : null,
    worked = plan ? plan.hours : {};
  if (staked(s)) for (const t of [s.house, s.field]) CL.dropClaim(st, t, leaderClaim(s));
  if (plan) {
    M_sim_stores.releaseAll(plan);
    M_sim_projectplans.remove(st, plan); // its work stands on its tiles; its walls' timber goes as the site's (sim/settle)
  }
  st.sites.splice(st.sites.indexOf(s), 1);
  IX.delete(st);
  if (why === null) return;
  for (const t of tilesOf(s)) Land.release(st, t);
  const hours = Object.values(worked as Record<string, number>).reduce((a, h) => a + h, 0),
    v = st.villages[s.village === null ? s.from : s.village];
  let kept = '';
  // over the sea nobody of the old village would come to it: its work stands for the next party
  if (staked(s) && s.stage === 'roofed' && plot && s.landing === undefined) {
    const farm = emptyFarm(st, s, v, plot);
    if (plan) emit(st, 'siteLeft', { plan, farm });
    kept = ', its roofed cottage an empty farm';
  } else {
    if (plan) emit(st, 'siteLeft', { plan, farm: null });
    if (staked(s)) Land.raze(st, s.house); // the ground marked a house's from the stake (stakeSite): walked over again
    if (hours > 0) {
      st.given = st.given.filter((g) => g.house !== s.house);
      st.given.push({ house: s.house, hours: Math.round(hours * 10) / 10 });
      kept = ', its work left standing';
    }
  }
  log(st, `The site of a new farm from ${st.villages[s.from].name} is given up: ${why}${kept}.`, {
    kind: 'siteGivenUp',
    village: s.from,
  });
}
// The roofed cottage of a site given up: a farm of village v with no household, derelict as it stands (condition 1 from today), its
// first field its own where it was broken.
function emptyFarm(st: State, s: StakedSite, v: Village, plot: SitePlot) {
  const ftr = plot.places.find((tr) => tr.kind === 'field'),
    broken = !!ftr && ftr.i >= ftr.steps.length;
  if (broken) Land.take(st, s.field);
  const f = M_sim_layout.makeFarmstead(st.w, st.farmsteads.length, s.house, broken ? [s.field] : [], v, st.used);
  if (broken && ftr.fresh) f.fields[0].nutrients = M_sim_crops.SOIL.fresh; // lint-allow: owner as sim/settle settleFarm: broken on ground never farmed
  newHouse(st, f);
  f.emptySince = st.t;
  st.farmsteads.push(f);
  v.farmsteads.push(f.id);
  const rand = names.tileRand(f.house),
    others = v.farmsteads.filter((id) => id !== f.id).map((id) => st.farmsteads[id]);
  f.name = names.farmName(
    { w: st.w, f, village: v, owner: st.pawns[s.leader], farms: [f, ...others], fresh: true },
    new Set(others.map((g) => g.name)),
    rand,
    names.farmOrder(names.prefsOf(st, v.id).farm, rand),
  ); // as sim/cottage farmName
  for (const t of [f.house, ...f.fields.map((fd: Field) => fd.tile)])
    M_sim_ownership.setOwner(st, t, { type: 'village', id: v.id });
  costChanged(st, s.house);
  st.farmDirty.add(f.id);
  st.villageDirty.add(v.id);
  st.given = st.given.filter((g) => g.house !== s.house);
  return f;
}
// A save from before the sites (VB-787): none under way. A save from before VB-1937: a farm with no cottage yet (farmstead.booth) is
// at the rung of its shelter (farmstead.rung 'shelter'), and the cottage plan of its household (a settler household's, or the lone
// settler's) is its farm's own site at step 3, the house tile's steps done as the plan had them and the open stage kept; a plan its
// village held for a farm whose household ended is that farm's site as well, kept for its next household (farmWork asks it then).
function sitesLoaded(st: State) {
  st.sites ??= [];
  st.given ??= [];
  st.siteSeq ??= 0;
  for (const x of st.sites) if ('plot' in x) plotLoaded(st, x as Site & { plot?: SitePlot; hours?: unknown });
  if (!st.farmsteads.some((f) => 'booth' in f)) return;
  const P = M_sim_projects,
    { remove } = M_sim_projectplans;
  for (const f of st.farmsteads) {
    const booth = f.booth;
    delete f.booth; // lint-allow: owner a save's mark of a farm with no cottage, read as its rung (VB-1937)
    if (!booth) continue;
    f.rung = 'shelter'; // lint-allow: owner as above
    const mine = (p: { what: string; farmstead?: number }) => p.what === 'cottage' && p.farmstead === f.id,
      plan =
        (f.household !== null && P.projectsOf(st, 'household', f.household).find(mine)) ||
        P.projectsOf(st, 'village', f.village).find(mine);
    if (!plan) continue;
    M_sim_stores.releaseAll(plan); // its walls' timber goes with the site (the stages copied)
    remove(st, plan);
    const first = plan.steps.findIndex((k: PlanStep) => COTTAGE.includes(k.kind)),
      stages = plan.steps.slice(first).map((k) => ({ ...stageOf(k) })),
      open = Math.max(0, plan.open - first),
      steps = plan.steps.slice(0, first).map((k: PlanStep) => k.kind),
      done = plan.open < first ? plan.steps[plan.open].done || 0 : 0;
    farmSite(st, f, { steps, i: Math.min(plan.open, first), stages, open, done });
  }
}
// A save's site from before its plan (step 4 of "One way to a new farm"), a settlers' or a farm's own: its tiles' steps and the
// cottage's stages as its plan's, the cottage's stage open once its tiles are cleared.
function plotLoaded(st: State, s: Site & { plot?: SitePlot; hours?: unknown }) {
  const old = s.plot as SitePlot;
  delete s.plot; // lint-allow: owner a save's site plot, now its plan
  delete s.hours; // lint-allow: owner as above: the hours are its plan's
  if (staked(s)) beginPlot(st, s);
  const plan = staked(s) ? planOf(st, s) : farmPlan(st, s, st.farmsteads[s.farm], old.places, old.steps),
    cleared = old.places.every((tr) => tr.i >= tr.steps.length);
  plan.steps = [{ ...plan.steps[0], places: old.places }, ...old.steps]; // lint-allow: owner as above
  plan.open = cleared ? 1 + Math.min(old.open, COTTAGE.length - 1) : 0; // lint-allow: owner as above
}
// Once a day, after the claims lapse (sim/claims lapseClaims): a site whose leader's stake lapsed (CLAIMS.years unworked) is given up,
// as a household's stake is (sim/stakes lapsedStakes); before, the site stood on with no stake (VB-2088).
function lapsedSites(st: State, dropped: [number, Claim][]) {
  for (const [, c] of dropped) {
    if (c.by.type !== 'pawn' || c.why !== 'site') continue;
    const s = st.sites.find((x) => staked(x) && x.leader === c.by.id);
    if (s) end(st, s, `its stake lay unworked for ${CLAIMS.years} years`);
  }
}
VB.migration(90, sitesLoaded); // an older save has no sites under way (VB-787)
sharedRule('sim/sites', 'farmAfterPlans', 30, farmWork);
sharedRule('sim/sites', 'island', 70, siteWork);
export {
  landingOf,
  lapsedSites,
  sitesLoaded,
  siteOf,
  ofFarm,
  farmSite,
  houseSteps,
  byId,
  staked,
  passageOver,
  movers,
  crossingWhy,
  stakeSite,
  plotOf,
  planOf,
  hoursLeft,
  jobKeys,
  worksAt,
  roofed,
  end,
  tryMove,
  wallsOf,
};

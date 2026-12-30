// @sys sim/building [material]: the cottage's stages as job kinds, and what building takes (VB-328): timber felled in the village's wood and carried to
import type { Goal } from './methods.ts';
import * as Hand from './hand.ts';
import type { JobKind, Post } from './kinds.ts';
import type {
  Farmstead,
  Household,
  Job,
  State,
  World,
  Agent,
  HouseholdPlan,
  Pawn,
  Village,
  Booth,
  Shelter,
  ProjectPlan,
  OwnerRef,
} from '../types.ts';
import type { Cal } from './rules.ts';
import { onTile } from '../world/grid.ts';
import { B } from '../world/biomes.ts';
import { rockKey } from '../world/geology.ts';
import { BUILD, ECON, SEASON_DAYS, SPEED, TRAVEL, YEAR, BOOTH, WOOD } from './rules.ts';
import * as M_sim_methods from './methods.ts';
import * as Methods from './methods.ts';
import { HOUSE, houseCondition, keepHouse, roofNow } from './house.ts';
import { emit, on } from './events.ts';
import { headTasks, plansIn, taskAt, goalGot } from './steps.ts';
import { register } from './commands.ts';
import { bfs, hexSteps } from './hex.ts';
import { walkable } from './walking.ts';
import { islandOf } from './sea.ts';
import { findRoute } from './routes.ts';
import { log, atFarm, notLivingWhy } from './records.ts';
import * as Projects from './projects.ts';
import { freeFor } from './territory.ts';
import { addClaim, dropClaim } from './claims.ts';
import { fellTree } from './forest.ts';
import { pickWood, resite } from './woodpick.ts';
import { level } from './skills.ts';
import * as Lying from './lying.ts';
import { goodOf, bears } from './goods.ts';
import * as Carts from './carts.ts';
import * as Stores from './stores.ts';
import * as Fac from './facilityrecords.ts';
import * as Targets from './targets.ts';
import { wantsStone as wantsQuern, hewable as hewableQuern } from './quern.ts';
import * as Whet from './whetstone.ts';
import * as Workshops from './workshops.ts';
import * as M_sim_ironwork from './ironwork.ts';
import * as Memorial from './memorial.ts';
import { keptDone } from './progress.ts';
import { farmTimber, wallsOf } from './cottageplan.ts';
import { plotTimber } from './expansion.ts';
import { stoneLacking, stoneIn } from './wells.ts';
import * as Stonewalls from './stonewalls.ts';
import { heldFarms } from './ownership.ts';
import { fenceCondition, keepFence } from './belongings.ts';
import { setStones } from './ground.ts';
import { kind, jobs, goals, sharedRule } from './tasks.ts';
import { cutHeld } from './cutting.ts';
import type { GoalKind } from './kinds.ts';
// The data of the events this module emits (sim/events), declared beside their emits (a field's type is the subscribers' contract).
declare module './events.ts' {
  interface EventData {
    boothGone: number;
    boothRaised: Booth;
    shelterRaised: Farmstead;
  }
}
// The farmstead fields this module owns, declared beside their code (the shared record is src/types.ts's Farmstead; TypeScript merges them).
declare module '../types.ts' {
  interface Farmstead {
    grade: string;
    shelter?: Shelter | null;
  }
}
// every site that lacks it, one rule over the sites their modules name (VB-1407), and the plot's wood shared out when the plot is given;
// raising a house onto a stone foundation, with stone picked or quarried for it (VB-332); a booth, staked as its maker's project plan and
// raised (VB-784, VB-1172), standing until it rots, the booths away from
// home; a farm's shelter on its own house tile, the first rung of its house, raised by its household before its cottage (VB-1666)

// A site that lacks timber (fetchTimber): its key, the site whose wood counts the loads, the loads it needs, where they go, whose they
// are, and the tile it is felled on when that is its own.
export type TimberSite = {
  key: string;
  site: { wood?: number };
  need: number;
  dest: number | undefined;
  owner: OwnerRef;
  fell?: number;
  shelter?: boolean;
};
// A booth staked and not yet raised: its maker's project plan (below).
export type BoothPlan = ProjectPlan & { booth: number; tile: number; guests: number[] };
const isBooth = (plan: ProjectPlan): plan is BoothPlan => plan.what === 'booth';

// The load the household's heap lacks for a thing it wants (VB-743 beside the quern): the quern's first, then a whetstone's, then a
// grindstone's, a workshop's (sim/workshops), a memorial stone's (any rock: sim/memorial); `hewable` tells whether a rock is one it can be had of.
const wantsStone = (st: State, hh: Household) =>
  wantsQuern(st, hh) ||
  Whet.wantsCut(st, hh) ||
  Whet.wantsHew(st, hh) ||
  Workshops.wantsStone(st, hh) ||
  Memorial.wantsLoad(st, hh);
// The tests of the rocks the loads wanted can be had of, the first wanted first: the quern's, the whetstone's, the grindstone's, a
// memorial stone's (sim/memorial carvable), and null, any rock, for a workshop's and where `any` (the foundation's, a well's lining).
function stoneTests(st: State, hh: Household, any: boolean) {
  const out: (((rock: string) => boolean) | null)[] = [];
  if (wantsQuern(st, hh)) out.push(hewableQuern);
  if (Whet.wantsCut(st, hh)) out.push(Whet.cuttable);
  if (Whet.wantsHew(st, hh)) out.push(Whet.hewable);
  if (Memorial.wantsLoad(st, hh)) out.push(Memorial.carvable);
  if (any || Workshops.wantsStone(st, hh)) out.push(null);
  return out;
}

// Design (Land and ecology, Timber; Agreed, Kim, 10 Nov): a cottage's walls take BUILD.timber loads (six trees, 3 loads a tree as a firewood
// trip's); a plot's felled tiles give their trees as its wood (sim/expansion, plot.wood); a cottage or booth short of it fells the rest in
// the village's wood before its walls are raised, as firewood trips whose load goes to the site (site.wood: a plot's or a booth's cottage's walls step).
// The timber trips (VB-328, VB-1407), one rule for every site that lacks timber: each module names its sites ({key, site, need, dest, owner,
// and fell: the site's own tile when it is felled there}; sim/expansion a plot's cottage, sim/cottageplan a booth's, sim/projects a project step that
// carries `timber`, this module a staked booth), and a trip is posted for each load the site lacks (sim/projects, lacks), at most two at a
// time, from the village's wood (none where it has none, sim/territory) or the site's own tile.
function fetchTimber(v: Village, n: TimberSite | null, post: Post, home = false) {
  if (!n) return;
  const from = n.fell ?? (v.wood.length ? v.wood[0] : null),
    k = Math.min(2, Math.ceil(Projects.lacks(n.site, n.need) / ECON.woodPerTrip));
  if (from === null) return;
  for (let i = 0; i < k; i++) {
    const extra: Record<string, unknown> = { village: v.id, timberFor: n.site, dest: n.dest };
    if (n.fell !== undefined) extra.onSite = true;
    if (n.shelter) extra.shelter = true; // a roofless household's booth (VB-1544): MATCH.urgency.shelter
    if (home) extra.toPile = true; // felled into its household's timber pile, which the site draws on (drawHome)
    post(`${n.key}${i ? 'b' : ''}`, from, extra, 'timber', n.owner);
  }
}
// Asked once for the island: in each village with wood, its cottages being built on a plot (the village's, or a household's for its heir),
// then at each farm its booth's cottage and each of its household's open project steps that carries timber (a boat, VB-300; a cart, a
// barn's walls, VB-255; several at once, VB-1414).
function timberWork(st: State, holder: unknown, at: unknown, c: Cal, put: Post) {
  const post: Post = (key, site, extra, kind, owner) => {
    // a trip that stands is for the step its project is at now, which may be a later one than when it was posted, and ranks as it does now:
    // one posted before the slack opened kept its rank, and the walls waited for their timber (VB-2449)
    const j = st.jobs.get(key);
    if (j && extra) {
      j.timberFor = extra.timberFor;
      if (extra.shelter) j.shelter = true;
      else delete j.shelter;
    }
    put(key, site, { ...extra, isle: true }, kind, owner);
  };
  for (const v of st.villages) {
    // the timber at home first, however it came: felled, bought or given, in a village with no wood too (Kim, 26 Dec 2026)
    for (const id of v.farmsteads) {
      const h = st.farmsteads[id].household;
      if (h !== null) drawHome(st, st.households[h]);
    }
    if (!v.wood.length) continue;
    for (const n of plotTimber(st, v)) fetchTimber(v, n, post);
    for (const id of v.farmsteads) {
      const f = st.farmsteads[id];
      fetchTimber(v, shelterTimber(st, f) || cottageTimber(st, f, c), post, true); // the shelter's, then its cottage's (VB-1666, VB-1937)
      for (const n of Projects.timberOf(st, f)) fetchTimber(v, n, post, atFarm_(st, f, n));
    }
  }
}
// ---- one timber pile (Kim, 11 Dec 2026: "separate the timber task from the firewood task"; design.md section 6, Timber) ----
// Felling fills the household's timber pile, whatever the felling is for: the firewood goal's trips (sim/wood) and the trips of a building
// at the farm (its shelter, its cottage's walls, a project step within FARM_NEAR steps of its house: a barn, a cart, an outbuilding, the
// timber house) set their loads down at home, and the building draws on the pile (drawHome) as cutting does on what no building holds
// back (sim/wood timberKept). A building away from the farm (a boat at its shore, a booth at a staked site, a plot's cottage) is still
// fed by its own trips to its site.
const FARM_NEAR = 2;
const atFarm_ = (st: State, f: Farmstead, n: TimberSite) =>
  n.dest !== undefined && hexSteps(st.w, n.dest, f.house) <= FARM_NEAR;
// The timber sites at household hh's farm that lack timber: its shelter's, its cottage's walls, its project steps at the farm.
function homeSites(st: State, hh: Household): TimberSite[] {
  if (hh.dissolved || hh.farmstead === null) return [];
  const f = st.farmsteads[hh.farmstead],
    out: TimberSite[] = [];
  const sh = shelterTimber(st, f),
    co = farmTimber(st, f);
  for (const n of [sh, co, ...Projects.timberOf(st, f)]) if (n && atFarm_(st, f, n)) out.push(n);
  return out;
}
// The timber household hh holds at home taken into a building site while it lacks some of its need (through sim/stores, the reason 'build',
// what a project's step spends); the loads taken.
function fillFromHome(st: State, hh: Household, { site, need }: Pick<TimberSite, 'site' | 'need'>) {
  const n = Math.min(Stores.heldOf(hh, 'timber') - cutHeld(st, hh), Projects.lacks(site, need)); // not what a cutting reserved
  if (!(n > 0)) return 0;
  const took = Stores.take(st, hh, 'timber', n, 'build');
  site.wood = (site.wood || 0) + took;
  return took;
}
// The timber at home taken into the sites at household hh's farm while they lack it, in the order of homeSites; the loads taken.
function drawHome(st: State, hh: Household) {
  let got = 0;
  for (const n of homeSites(st, hh)) got += fillFromHome(st, hh, n);
  return got;
}
on('timberHome', 'sim/building', (st: State, { household }) => drawHome(st, st.households[household]));
on('stepDone', 'sim/building', (st: State, { type, id }) =>
  type === 'household' && id !== null && st.households[id] ? drawHome(st, st.households[id]) : 0,
);
// The walls' timber of farm f's own cottage (farmTimber), ranked as the cottage's stages are (sim/sites farmWork: before other work once
// the cottage does not wait, MATCH.urgency.shelter): ranked below it, the trips never came before the day was full, and the walls
// waited all year for their wood (VB-2166).
function cottageTimber(st: State, f: Farmstead, c: Cal) {
  const n: TimberSite | null = farmTimber(st, f);
  if (n && f.household !== null && !cottageWaits(st, st.households[f.household], f, c)) n.shelter = true;
  return n;
}
// Settlers build their cottage (sim/settle): the open stage of their household's cottage plan (sim/cottageplan).
// A household with no roof yet raises its shelter on the house tile first (VB-1544, VB-1666; design.md, Settling in steps, 3): its
// cottage waits. One that sleeps in its shelter (or, settled before VB-1666, in a booth of its own beside the house) raises the cottage
// in the slack of the year, as a house is raised (slack, below), and then before other work (MATCH.urgency.shelter): the shelter roofs it
// meanwhile, and a lone settler's hands go to the fields when they are due (VB-1544: the harvest lost to the frost otherwise, and the
// cottage never done in the slack's other work). A farm settled before VB-1666 with no booth staked (sim/settle's mark) builds at once.
// The own plan of household hh's head (its plan record's steps, sim/steps, VB-1754; its controller's before), or null.
// The tasks its head planned for household hh: its own plan's and the household's (sim/steps headTasks).
const headPlan = (st: State, hh: Household) => headTasks(st, hh.id);
// Whether the plan of household hh's head holds the upgrade task of farm f's cottage (VB-1660): a step its controller authored, which
// stands: the plan says when the cottage's stages are worked, not the slack (VB-1753, design.md section 7, Authors: the default author
// does not rewrite what is authored; it was the played head with automatic behaviour off, whoever authored the cottage).
const cottageAsked = (st: State, hh: Household, f: Farmstead) => {
  return headPlan(st, hh).some(
    (t) => t.key === undefined && t.kind === 'upgrade' && t.site === f.house && t.what === 'cottage',
  );
};
// Whether the cottage of household hh's farm f waits (its farm's site, sim/sites farmWork, VB-1937): while the household sleeps under
// the open sky; and, sleeping in its shelter (or, settled before VB-1666, in a booth of its own beside the house), outside the slack
// of the year unless its plan asks for the cottage.
function cottageWaits(st: State, hh: Household, f: Farmstead, c: Cal) {
  const own = !!f.shelter || homeBooth(st, hh, f);
  return (own && !slack(c) && !cottageAsked(st, hh, f)) || roofless(st, hh);
}
// The shelter's raising while it does not stand (VB-1666); the cottage follows as its farm's site (sim/sites farmWork).
function shelterRule(st: State, hh: Household, f: Farmstead, c: Cal, post: Post) {
  if (f.shelter && !shelterStands(st, f)) shelterWork(st, hh, f, post);
}
// ---- the shelter on the house tile: the ladder's first rung (VB-1666; Kim, 24 Nov 2026: the booth removed in favour of the ladder) ----
// @state plan.guests, farmstead.grade: written here (a farm's grade is described with st.farmsteads[], sim/scenarios)
// @state st.boothSeq: the next booth's id (see st.booths[]) (a farm's grade is described with st.farmsteads[], sim/scenarios)
// @state farmstead.shelter: absent or null on a farm with no shelter (its cottage roofed; a farm settled before VB-1666, whose booth
//   staked or raised beside the house stays its roof, read as before, until its cottage is roofed); on a farm with no cottage yet
//   (f.rung === 'shelter') the shelter of poles, bark and turf on its own house tile, as a booth is (BOOTH: its timber, hours, room and wear):
//   {cleared (its ground cleared, the first step: BOOTH.clear hours of the job clearsite), wood (loads brought, BOOTH.wood to raise
//   it), done (hours of its raising, kept while the job is dropped), built (the game hour it was raised, null while it is being
//   raised), cond, condAt (its condition at condAt, worn as a booth's: boothCondition)}. Written here
//   (stakeShelter, its timber's loads, the raising, raised again when worn to nothing) and by sim/cottageplan's roofOn, which takes it
//   down when the cottage built on its tile has its roof. No entry of st.booths: those are the booths away from home (sim/journeys).
const shelterStands = (st: State, f: Farmstead) =>
  !!f.shelter && f.shelter.built !== null && boothCondition(st, f.shelter) > 0;
// The shelter of farm f is begun on its house tile (sim/camp placeFarmstead, sim/settle settleFarm, sim/scenarios landAlone): its
// timber, then its raising, worked by its household (timberWork, shelterRule).
function stakeShelter(st: State, f: Farmstead) {
  f.shelter = { cleared: false, wood: 0, done: 0, built: null, cond: 1, condAt: st.t };
  st.farmDirty.add(f.id);
  st.visualDirty = true;
}
// The shelter's timber site while it is being raised and lacks loads (as cottageTimber's), or null.
function shelterTimber(st: State, f: Farmstead): TimberSite | null {
  const s = f.shelter;
  if (!s || !s.cleared || s.built !== null || f.household === null || Projects.lacks(s, BOOTH.wood) <= 0) return null;
  const owner: OwnerRef = { type: 'household', id: f.household };
  return { key: `timber:f${f.id}`, site: s, need: BOOTH.wood, dest: f.house, owner, shelter: true };
}
// The raising of farm f's shelter once its wood lies there; one worn to nothing is raised again where it stood, its timber fetched anew.
function shelterWork(st: State, hh: Household, f: Farmstead, post: Post) {
  const s = f.shelter;
  if (!s) return;
  if (s.built !== null) Object.assign(s, { wood: 0, done: 0, built: null, cond: 1, condAt: st.t }); // its ground stays cleared
  if (!s.cleared) {
    // the ground cleared first (Kim, 15 Dec): then its timber is fetched (shelterTimber) and it is raised
    const owner: OwnerRef = { type: 'household', id: hh.id };
    post(`clearsite:f${f.id}`, f.house, { farm: f, shelter: true }, 'clearsite', owner);
    return;
  }
  if (Projects.lacks(s, BOOTH.wood) > 0) return;
  const key = `shelter:f${f.id}`;
  s.done = keptDone(st, key, BOOTH.hours, s.done);
  post(key, f.house, { farm: f, done: s.done, hours: BOOTH.hours, shelter: true }, 'shelter');
}
// The shelter is raised: its household sleeps under it from tonight, its wood (the fire's, as a booth's) put on the household's pile.
function finishShelter(st: State, j: Job) {
  const f = j.farm,
    s = f.shelter;
  if (!s || s.built !== null) return;
  const hh = f.household === null ? null : st.households[f.household];
  if (hh && s.wood > 0) Stores.put(st, hh, 'wood', s.wood, 'timber');
  Object.assign(s, { wood: 0, done: BOOTH.hours, built: st.t, cond: 1, condAt: st.t });
  st.farmDirty.add(f.id);
  st.visualDirty = true;
  emit(st, 'shelterRaised', f);
}
// ---- a booth (VB-784; design.md, Sleeping away from home) ----
// @state st.booths[]: the booths that stand, live ones only (one that has rotted away is taken out), in the order of their ids, each {id,
//   tile, by (the household it is for: its maker's when raised), maker (the pawn who staked it), guests (pawns its maker lets in besides
//   the household's), built (game hours), wood (loads lying at its tile, its fire), cond (0..1 at condAt), condAt}; st.boothSeq: the next
//   id, never reused, taken when a booth is staked.
// A booth staked and not yet raised is its maker's project plan (VB-1172; sim/projects, holder {type: 'pawn', id: the maker}): {...,
//   what: 'booth', booth (the id it will stand under), tile, guests, steps: [{kind: 'clearsite', place: tile, hours: BOOTH.clear},
//   {kind: 'timber', place: tile, hours: 0, timber: BOOTH.wood, wood (loads brought)}, {kind: 'booth', place: tile, hours: BOOTH.hours}]}:
//   the ground cleared, the wood, then the raising; the record is made when it is raised.
const boothAt = (st: State, tile: number | null) =>
  st.booths.length ? st.booths.find((b) => b.tile === tile) || null : null;
// The booths staked and not yet raised: each a pawn's plan (few: a pawn's plans are its booths and a restoration). Allocates nothing.
function stakedEach(st: State, fn: (plan: BoothPlan) => void) {
  const P = st.plans && st.plans.projects;
  if (!P || !P.pawn.size) return;
  for (const list of P.pawn.values()) for (const plan of list as ProjectPlan[]) if (isBooth(plan)) fn(plan);
}
// The staked booth on `tile`, or of id `bid`, or null.
function stakedBy(st: State, test: (plan: BoothPlan) => boolean) {
  const P = st.plans && st.plans.projects;
  if (!P || !P.pawn.size) return null;
  for (const list of P.pawn.values())
    for (const plan of list as ProjectPlan[]) if (isBooth(plan) && test(plan)) return plan;
  return null;
}
const stakedAt = (st: State, tile: number | null) => stakedBy(st, (p) => p.tile === tile);
const stakedId = (st: State, bid: number | undefined) => stakedBy(st, (p) => p.booth === bid);
// A booth's condition now: it wears by closed form from condAt, whoever sleeps in it (a stay renews nothing).
const boothCondition = (st: State, b: { cond: number; condAt: number }) =>
  Math.max(0, b.cond - ((st.t - b.condAt) / YEAR) * BOOTH.wear);
// Whether pawn id may sleep in booth b: its household's own, or whom its maker let in.
const boothOpenTo = (st: State, b: Booth, id: number) => st.pawns[id].household === b.by || b.guests.includes(id);
// Whether household hh sleeps under the open sky (VB-1544; sim/hunger warmHouse): its farm has no cottage yet (f.rung === 'shelter') and the booth one
// of its members staked is not yet raised. Once it stands they sleep under it, its fire their hearth's, the household's pile (the
// booth's rule, VB-785, as a heated house); a booth farm's household that staked none (sim/settle's settlers, until VB-787 has them
// raise one) sleeps as in a house, as before. Read once a day for a booth farm's household only; few booths stand or are staked.
// Its booth is the one beside the farm's house (a booth a member raises away from home, to work there, is not its roof).
function roofless(st: State, hh: Household) {
  const f = hh.farmstead === null ? null : st.farmsteads[hh.farmstead];
  if (!f || f.rung !== 'shelter') return false;
  if (f.shelter) return !shelterStands(st, f); // VB-1666: the shelter on the house tile
  if (homeBooth(st, hh, f)) return false;
  if (f.camp === true) return true; // a camp (sim/camp, VB-1655): nothing stands on the farm
  return !!stakedBy(st, (p) => st.pawns[p.holder.id].household === hh.id && hexSteps(st.w, p.tile, f.house) <= 1);
}
// Whether a booth of household hh stands beside the house of its farm f.
const homeBooth = (st: State, hh: Household, f: Farmstead) =>
  st.booths.some((b) => b.by === hh.id && hexSteps(st.w, b.tile, f.house) <= 1);
// Why pawn id cannot raise a booth at `tile`, or null: ground nobody else owns or has staked, and no booth on it or staked there.
function raiseBoothWhy(st: State, id: number, tile: number) {
  const p = st.pawns[id],
    hh = p.household === null ? null : st.households[p.household];
  if (!hh || hh.dissolved || hh.farmstead === null) return `pawn ${id} has no household to raise a booth for`;
  if (!(Number.isInteger(tile) && tile >= 0 && tile < st.w.N)) return `there is no tile ${tile}`;
  if (st.w.water[tile] || st.used.has(tile)) return `tile ${tile} is not open ground`;
  if (boothAt(st, tile)) return `a booth stands on tile ${tile}`;
  if (stakedAt(st, tile)) return `a booth is staked on tile ${tile}`;
  return freeFor(st, tile, st.farmsteads[hh.farmstead].village) ? null : `tile ${tile} is owned or staked by another`;
}
// Pawn id stakes a booth at tile (the verb `raiseBooth`, its only caller), for its household and the pawns `guests` names: its project
// plan, the wood and then the raising (sim/projectplans makes it on projectBegun). The booth's id.
function raiseBooth(st: State, id: number, tile: number, guests: number[] = []) {
  const bid = st.boothSeq++;
  st.visualDirty = true; // its ground cleared once work begins (page/settlement)
  // the ground is its maker's claim while the booth is staked (Kim, 15 Dec: a staked tile is claimed), unrealised as a stake is; the
  // pawn's, not its household's, as the plan is (a settler who founds a household of its own keeps it); dropped as the booth stands
  // (finishBooth) or its plan is dropped (below)
  addClaim(st, tile, { type: 'pawn', id }, 'booth');
  emit(st, 'projectBegun', {
    type: 'pawn',
    id,
    project: {
      what: 'booth',
      booth: bid,
      tile,
      guests: [...guests],
      steps: [
        { kind: 'clearsite', place: tile, hours: BOOTH.clear }, // its ground cleared first (Kim, 15 Dec)
        { kind: 'timber', place: tile, hours: 0, timber: BOOTH.wood, wood: 0 },
        { kind: 'booth', place: tile, hours: BOOTH.hours },
      ],
    },
  });
  return bid;
}
// The nearest tile with trees within `reach` steps of `tile`, none in use, or null.
function woodBy(st: State, tile: number, reach: number) {
  for (const [t] of bfs(st.w, tile, reach, walkable(st.w)).dist) if (st.w.trees[t] > 0 && !st.used.has(t)) return t;
  return null;
}
// The staked booths' work, asked once for the island (Rules for cost, 1: the live plans only): for each, owned by its maker's household,
// the timber trips while its wood step lacks loads (felled on its tile where that is wooded, else fetched from the village's wood, as a
// timber trip is), the step done once its wood lies there, then the raising. A plan whose maker has died or has no farm to go out from is
// given up, its wood left lying.
function stakedWork(st: State, holder: unknown, at: unknown, c: Cal, post: Post) {
  stakedEach(st, (plan) => {
    const p = st.pawns[plan.holder.id],
      hh = p.household === null ? null : st.households[p.household];
    if (p.died !== null || !hh || hh.dissolved || hh.farmstead === null) {
      emit(st, 'projectGivenUp', { plan });
      return;
    }
    const f = st.farmsteads[hh.farmstead],
      owner: OwnerRef = { type: 'household', id: hh.id },
      s = plan.steps[plan.open],
      shelter = roofless(st, hh); // the booth its household sleeps in, so far under the open sky: before other work (VB-1544)
    if (s.kind === 'clearsite') {
      const extra: Record<string, unknown> = { boothOf: p.id, boothId: plan.booth };
      if (shelter) extra.shelter = true;
      post(`clearsite:o${plan.booth}`, plan.tile, extra, 'clearsite', owner);
      return;
    }
    if (s.kind === 'timber') {
      const need = s.timber ?? 0;
      if (Projects.lacks(s, need) > 0) {
        const n: TimberSite = { key: `timber:o${plan.booth}`, site: s, need, dest: plan.tile, owner, shelter };
        if (st.w.trees[plan.tile] > 0) n.fell = plan.tile;
        else if (islandOf(st.w, plan.tile) !== islandOf(st.w, f.house)) {
          const near = woodBy(st, plan.tile, WOOD.reach); // over the sea no village's wood is in reach
          if (near === null) return;
          n.fell = near;
        }
        fetchTimber(st.villages[f.village], n, post);
        return;
      }
      emit(st, 'stepDone', { type: 'pawn', id: p.id, plan }); // its wood lies there: the raising opens
    }
    const extra: Record<string, unknown> = { boothOf: p.id, boothId: plan.booth };
    if (shelter) extra.shelter = true;
    post(`booth:o${plan.booth}`, plan.tile, extra, 'booth', owner);
  });
}
// Why the maker of booth `bid` cannot let pawn `id` in, or null (VB-984): only the pawn who staked it says whom it sleeps, before it is
// built (its plan's guests) and after (the booth's); its own household needs no leave.
function letInWhy(st: State, actor: number, bid: number | undefined, id: number) {
  const b = st.booths.find((x) => x.id === bid) || null,
    plan = b ? null : stakedId(st, bid);
  const maker = b ? b.maker : plan ? plan.holder.id : null;
  if (maker === null) return `there is no booth ${bid}`;
  if (maker !== actor) return `pawn ${actor} did not make booth ${bid}`;
  if (!(Number.isInteger(id) && st.pawns[id] && st.pawns[id].alive)) return `there is no living pawn ${id}`;
  const open = b
    ? boothOpenTo(st, b, id)
    : st.pawns[id].household === st.pawns[actor].household || (plan !== null && plan.guests.includes(id));
  return open ? `booth ${bid} is open to pawn ${id} already` : null;
}
// The arguments of this module's verbs (sim/commands), declared beside their handlers: rows of src/types.ts's VerbArgs.
declare module '../types.ts' {
  interface VerbArgs {
    dropBooth: Record<string, any>;
    letIn: { pawn?: any };
    raiseBooth: { guests?: any };
  }
}
// letIn(booth, {pawn}) (VB-984): the maker lets a pawn sleep in its booth; a right, so it holds at once wherever the maker stands.
register('letIn', {
  name: 'Let in',
  does: 'The maker of a booth lets another person sleep in it.',
  check: (st: State, c) =>
    (st.pawns[c.actor] && st.pawns[c.actor].alive ? null : `pawn ${c.actor} is not living`) ||
    letInWhy(st, c.actor, c.target, c.args && c.args.pawn),
  run: (st: State, c) => {
    const b = st.booths.find((x) => x.id === c.target);
    if (b) b.guests.push(c.args.pawn);
    else {
      const plan = stakedId(st, c.target); // a booth not yet raised: its plan's guests, this module's (VB-1172)
      if (plan) plan.guests.push(c.args.pawn); // lint-allow: owner a staked booth's guests are this module's (@state plan.guests)
    }
  },
});
// raiseBooth(tile, {guests}) (VB-784, VB-1172): stake a booth on ground nobody else owns or has staked, for the pawn's household and the
// guests named: the pawn's project plan, which its household's pawns work (the wood, then BOOTH.hours of work). Staking takes no time, so
// a pawn on the road or lodging away may stake one.
register('raiseBooth', {
  name: 'Raise a booth',
  does: 'Stake a booth on free ground for the household and its guests, and build it.',
  check: (st: State, c) => notLivingWhy(st, c.actor) || raiseBoothWhy(st, c.actor, c.target),
  run: (st: State, c) => {
    raiseBooth(st, c.actor, c.target, (c.args && c.args.guests) || []);
  },
});
// Why pawn `actor` cannot give up booth `bid`, or null: it staked it, and it is not yet raised.
function dropBoothWhy(st: State, actor: number, bid: number | undefined) {
  const plan = stakedId(st, bid);
  if (!plan) return st.booths.some((b) => b.id === bid) ? `booth ${bid} stands already` : `no booth ${bid} is staked`;
  return plan.holder.id === actor ? null : `pawn ${actor} did not stake booth ${bid}`;
}
// dropBooth(booth) (VB-1172): its maker gives up a booth staked and not yet raised: its plan is dropped (sim/projectplans' dropProject),
// the wood brought left lying at its tile for the household to fetch.
register('dropBooth', {
  name: 'Drop a booth',
  does: 'Give up a booth staked and not yet raised.',
  check: (st: State, c) => notLivingWhy(st, c.actor) || dropBoothWhy(st, c.actor, c.target),
  run: (st: State, c) => {
    emit(st, 'projectGivenUp', { plan: stakedId(st, c.target) });
    st.visualDirty = true;
  },
});
// A booth plan dropped (given up, or its maker gone): the loads brought to its tile lie there, its household's to fetch home as firewood
// (sim/lying's leftTimber), or to rot at the frost; with no household, they lie for the frost.
on('projectDropped', 'sim/building', (st: State, d) => {
  const plan = d.plan;
  if (plan.what !== 'booth') return;
  const p = st.pawns[plan.holder.id],
    owner = p.household === null ? plan.holder : { type: 'household', id: p.household };
  dropClaim(st, plan.tile, { type: 'pawn', id: plan.holder.id }); // its stake's claim goes with it
  const wood = boothWood(plan);
  if (!(wood > 0)) return;
  Lying.leave(st, 'leftTimber', (wood / ECON.woodPerTrip) * TRAVEL.load, plan.tile, owner);
});
// The loads of wood brought to a staked booth: its timber step's.
const boothWood = (plan: ProjectPlan) => plan.steps.find((x) => x.kind === 'timber')?.wood ?? 0;
// The ground of a booth or a shelter is cleared (the job clearsite): the booth's plan on to its timber, the shelter's mark set.
function finishClearing(st: State, j: Job) {
  if (j.boothId !== undefined) {
    const plan = stakedId(st, j.boothId);
    if (!plan || plan.holder.id !== j.boothOf || plan.steps[plan.open].kind !== 'clearsite') return;
    emit(st, 'stepDone', { type: 'pawn', id: plan.holder.id, plan });
  } else if (j.farm && j.farm.shelter) {
    j.farm.shelter.cleared = true;
    st.farmDirty.add(j.farm.id);
  }
  st.visualDirty = true; // the cleared ground drawn (page/settlement)
}
// A night's fire in booth b (VB-785): what its wood holds of `want`, taken (a booth's wood is its own, written only here and by the
// raising); returns the amount burnt.
function burnBooth(st: State, booth: Booth, want: number) {
  const b = st.booths[st.booths.indexOf(booth)],
    n = Math.min(b.wood || 0, want);
  b.wood = (b.wood || 0) - n;
  return n;
}
// The raising is done: the booth stands, whole, from now, for its maker's household and its guests, the wood brought lying at it (its
// fire); its plan is finished, and the stays that sleep at its tile are under its roof (sim/journeys).
function finishBooth(st: State, j: Job) {
  const plan = stakedId(st, j.boothId);
  if (!plan || plan.holder.id !== j.boothOf) return;
  dropClaim(st, plan.tile, { type: 'pawn', id: plan.holder.id }); // the booth stands: its stake's claim is done
  const b = {
    id: plan.booth,
    tile: plan.tile,
    by: st.pawns[plan.holder.id].household,
    maker: plan.holder.id,
    guests: [...plan.guests],
    built: st.t,
    wood: boothWood(plan),
    cond: 1,
    condAt: st.t,
  };
  let i = st.booths.length;
  while (i > 0 && st.booths[i - 1].id > b.id) i--;
  st.booths.splice(i, 0, b);
  emit(st, 'stepDone', { type: 'pawn', id: plan.holder.id, plan });
  emit(st, 'boothRaised', b);
  st.visualDirty = true;
}
// Booths worn to nothing are gone and their tile is as it was; a stay that slept there is under the open sky from then. Daily, over the
// live booths only.
function rotBooths(st: State) {
  if (!st.booths.length) return;
  const gone = st.booths.filter((b) => boothCondition(st, b) <= 0);
  if (!gone.length) return;
  for (const b of gone) emit(st, 'boothGone', b.tile);
  st.booths = st.booths.filter((b) => !gone.includes(b));
  st.visualDirty = true;
}
// ---- a stone foundation (VB-332; design, Land and ecology, Stone, and Goods of place, A well-kept house) ----
// A house is built on the bare ground (f.grade 'ground'); its household may raise it onto stone ('stone'), which lifts its standing term and
// slows its wear (HOUSE, sim/house). Stone is wanted only while the household means to raise its house: its plan's building step
// (plan.build, opened at a review by sim/plans from buildStep), not a standing target, so heaps do not grow without use.
const STONES_PER_LOAD = 25; // as clearing loads them (sim/fields, sim/meadows)
const pickable = (w: World, t: number) => w.biome[t] === B.MEADOW && w.stones[t] > BUILD.keepStones;
// a tile stone is quarried on: a biome of BUILD.quarryOn, of a rock quarried there (VB-733: heath, where its rock is bedded)
const quarry = (w: World, t: number) => {
  const rocks = BUILD.quarryOn[w.biome[t]];
  return rocks === null || (rocks !== undefined && rocks.includes(rockKey(w, t) ?? ''));
};
// Where the household's stone comes from: the nearest tile within BUILD.stoneReach walking steps of its house where a load may be picked (a
// meadow tile of its own land or its village's outland holding more than a meadow keeps), else the nearest hills or mountain tile, not
// another's land, to quarry; {tile, kind ('pick' | 'quarry')}, or {tile: -1, kind: null} when there is none (its heap may still fill
// from clearing). `hew`: the load is for a quern, a whetstone, a grindstone or a memorial stone, so a quarry is of a rock it can be had of
// (VB-733), and a tile is picked, whose load is granite, only where granite will do.
const rockAt = (w: World, t: number) => rockKey(w, t) || 'granite';
// The rock of a load of the kind ('pick' | 'quarry') got on tile t: a picked one is granite, the field stone the ice left.
const loadRock = (w: World, kind: string, t: number) => (kind === 'quarry' ? rockAt(w, t) : 'granite');
// Whether tile t is farm f's household's own or its village's outland, and whether it lies within the hours' walk of a stone trip
const stoneOwn = (st: State, f: Farmstead, t: number) =>
  st.owner![t] === (f.household ?? 0) + 1 || (st.owner![t] === -f.village - 1 && !st.used.has(t));
const stoneNear = (w: World, f: Farmstead, t: number) => findRoute(w, f.house, t, BUILD.stoneWalk * SPEED) !== null;
function stoneSource(st: State, f: Farmstead, hew: ((rock: string) => boolean) | null) {
  const w = st.w,
    O = st.owner;
  if (!O) return { tile: -1, kind: null };
  const own = (t: number) => stoneOwn(st, f, t);
  const picked = !hew || hew('granite'); // whether a picked load will do
  // Proposed (merge of VB-332 with VB-359, 11 Nov): the tile is also within BUILD.stoneWalk hours' walk of the house, so that a trip up a
  // steep slope does not end in the dark (tests/daylight.js); the nearest few of each kind are tried, nearest first.
  const near = (t: number) => stoneNear(w, f, t),
    picks: [number, number][] = [],
    rocks: [number, number][] = [];
  for (const [t, d] of bfs(w, f.house, BUILD.stoneReach, walkable(w)).dist) {
    if (pickable(w, t) && picked && own(t)) picks.push([d, t]);
    else if (quarry(w, t) && (O[t] === 0 || own(t)) && (!hew || hew(rockAt(w, t)))) rocks.push([d, t]);
  }
  const first = (list: [number, number][]) => {
    const c = list
      .sort((a: number[], b: number[]) => a[0] - b[0] || a[1] - b[1])
      .slice(0, 6)
      .find((e: number[]) => near(e[1]));
    return c ? c[1] : -1;
  };
  const pick = first(picks),
    rock = pick >= 0 ? -1 : first(rocks);
  return pick >= 0 ? { tile: pick, kind: 'pick' } : { tile: rock, kind: rock >= 0 ? 'quarry' : null };
}
// The building step a household's plan holds after a review: open while its house stands on the ground, lived in by it, and it has no
// large project under way when the step would open (the head's prudence, its own choice: a household makes its land first; not for
// the played head's foundation task, which goes beside any other, VB-1668); its source kept while a load can still be got there.
// It is also open, whatever the house and the land, while the household wants a quern and its heap lacks the load to hew it from (VB-009);
// then its source is one that gives such a load, and one of another rock is searched again (VB-733); where none is in reach,
// the source is one for the next thing wanted, so that what cannot be had holds up nothing else. And while its head means to
// dig a well and the heap lacks the lining's stone (sim/wells, VB-1584): in a booth too, where the site was chosen for its well
// (farmstead.wellMeant, VB-1587), and then for that stone alone. None while its head holds off projects (sim/projects heldOff: the
// played head with automatic behaviour off, VB-1661; Kim, 24 Nov 2026: nothing the head would plan by itself while the player plans):
// the step is the head's own rule, as a project begun by it is, and one open when the hold began is closed; but for the foundation
// alone while the player's plan holds its task (VB-1663, sim/upgrade's chain foundation: the plan's task asks the head's rule for it).
// And while it means to lay the walls of a building in stone and its heap lacks the loads (sim/stonewalls, VB-370), the player's task as
// the foundation's.
function buildStep(st: State, plan: HouseholdPlan, hh: Household) {
  const f = hh.farmstead !== null ? st.farmsteads[hh.farmstead] : null,
    held = Projects.heldOff(st, hh.id);
  if (held && !foundationAsked(st, hh, f) && !(f && Stonewalls.askedOf(st, hh, f))) return null;
  const old = plan.build || null,
    quern = !held && !!f && wantsStone(st, hh),
    well = !held && !!f && (f.rung !== 'shelter' || !!f.wellMeant) && stoneLacking(st, hh, f) > 0,
    walls = !!f && Stonewalls.stoneShort(st, hh, f) > 0,
    other = quern || well || walls;
  if (
    !f ||
    f.household !== hh.id ||
    (f.rung === 'shelter' && !well) ||
    (f.grade !== 'ground' && !other) ||
    (!old && !other && !foundationAsked(st, hh, f) && Projects.ownOf(st, hh.id))
  )
    return null;
  const tests = quern ? stoneTests(st, hh, well || walls || f.grade === 'ground') : [null],
    first = tests[0];
  // kept while a load can still be got there and is of a rock the first thing wanted can be had of; one with no source is searched again
  if (
    old &&
    old.kind &&
    (!first || first(loadRock(st.w, old.kind, old.tile))) &&
    (old.kind !== 'pick' || pickable(st.w, old.tile))
  )
    return old;
  let step = stoneSource(st, f, first);
  for (let i = 1; step.tile < 0 && i < tests.length; i++) step = stoneSource(st, f, tests[i]);
  return step;
}
// Whether the plan of household hh's head (its controller's, VB-1746; the played pawn's before) holds the foundation task of farm f's
// house (VB-1663): a step authored, which stands (the raising is posted when the plan says, not in the slack: VB-1753).
const foundationAsked = (st: State, hh: Household, f: Farmstead | null) => {
  return !!f && headPlan(st, hh).some((t) => t.key === undefined && t.kind === 'stonebase' && t.site === f.house);
};
// The slack of the year, when a house is raised: the first half of summer, and winter.
const slack = (c: Cal) => (c.season === 1 && c.sday < SEASON_DAYS / 2) || c.season === 3;
// The household's building step: loads to its heap, two trips at a time, while it lacks the foundation's stone; then, in the slack, the
// raising itself. Read from its plan; nothing is searched here.
function stoneWork(st: State, hh: Household, f: Farmstead, c: Cal, post: Post) {
  const plan = st.plans.households.get(hh.id),
    step = plan && plan.build;
  if (!step || f.household !== hh.id) return;
  const kind = step.kind ?? undefined; // a kind wherever the step has a tile
  const well = stoneLacking(st, hh, f) > 0; // the lining's stone for the well its head means to dig (VB-1584), a trip at a time
  if (f.rung === 'shelter') {
    // a booth's household gathers no stone but its site's well's (VB-1587): its cottage is laid on the ground
    if (well && step.tile >= 0) post(`${step.kind}:h${hh.id}`, step.tile, { farm: f }, kind);
    return;
  }
  if (f.grade !== 'ground' || (Projects.heldOff(st, hh.id) && !foundationAsked(st, hh, f))) {
    // no foundation to lay: the step is open for a quern's load (VB-009), one trip, while the heap holds none of a rock it is hewn of, or
    // for the walls of a building (VB-370)
    if (step.tile < 0) return;
    const short = Stonewalls.stoneShort(st, hh, f);
    if (short > 0) bringStone(st, hh, f, step, short, post);
    else if (well || wantsStone(st, hh)) post(`${step.kind}:h${hh.id}`, step.tile, { farm: f }, kind);
    return;
  }
  if (Stores.heldOf(hh, 'stone') >= BUILD.foundationStone) {
    if (slack(c) || foundationAsked(st, hh, f)) post(`raise:f${f.id}`, f.house, { farm: f }, 'raise'); // the plan says when (VB-1663, VB-1753)
    if (well && step.tile >= 0) post(`${step.kind}:h${hh.id}`, step.tile, { farm: f }, kind);
    return;
  }
  if (step.tile < 0) return;
  bringStone(st, hh, f, step, BUILD.foundationStone - Stores.heldOf(hh, 'stone'), post);
}
// The trips for `lacks` loads of stone from the building step's place, two at a time
function bringStone(
  st: State,
  hh: Household,
  f: Farmstead,
  step: { tile: number; kind: string | null },
  lacks: number,
  post: Post,
) {
  const kind = step.kind ?? undefined,
    lies = kind === 'pick' ? stoneLies(st.w, step.tile) : Infinity,
    each = KINDS[step.kind as 'pick' | 'quarry'].hours,
    trip = (want: number) => {
      const loads = Carts.loadsFor(hh, 'stone', each, Math.min(want, lies));
      return { farm: f, loads, hours: loads * each };
    },
    first = trip(lacks);
  post(`${step.kind}:h${hh.id}`, step.tile, first, kind);
  if (lacks > first.loads) post(`${step.kind}:h${hh.id}b`, step.tile, trip(lacks - first.loads), kind);
}
// ---- stone as a task of the plan (Kim, 28 Dec 2026: "Stone should be ordered in batches, as is timber"): n loads picked or quarried on a
// tile, each trip carried home, whatever the household wants stone for; once that tile is picked bare the order goes on at the nearest place
// that has more, since a meadow tile often holds but a load or two ----
const STONES_MAX = 20;
const stonesKey = (hid: number, tile: number) => `stones:h${hid}:${tile}`;
// The kind of work that gets stone on tile t, whether or not any is left to pick; null where there is none to be had
const stoneKind = (w: World, t: number) => (w.biome[t] === B.MEADOW ? 'pick' : quarry(w, t) ? 'quarry' : null);
// The loads a picked tile gives, what it holds over what a meadow keeps, the last load begun; a quarry has no end
const stoneLies = (w: World, t: number) =>
  stoneKind(w, t) === 'pick' ? Math.max(0, Math.ceil((w.stones[t] - BUILD.keepStones) / STONES_PER_LOAD)) : Infinity;
// Why the household of farm f may not get stone on tile t, or null: stones to pick on its own or its village's free land, or rock on
// that or on no one's, within the reach of its trips (stoneSource).
function stonesWhy(st: State, f: Farmstead, t: number) {
  const kind = stoneKind(st.w, t);
  if (!kind) return 'there is no stone here';
  if (stoneLies(st.w, t) <= 0) return 'too few stones lie here to pick';
  if (!stoneOwn(st, f, t) && !(kind === 'quarry' && st.owner![t] === 0)) return "it is another's land";
  if (!bfs(st.w, f.house, BUILD.stoneReach, walkable(st.w)).dist.has(t))
    return `it lies beyond ${BUILD.stoneReach} steps of the house`;
  return stoneNear(st.w, f, t) ? null : 'the way there is too long for a day';
}
// Whether the stone task at tile t of household hid waits for no trip still on its way and finds nothing more to pick there
const stonesBare = (st: State, hid: number, t: number) => stoneLies(st.w, t) <= 0 && !st.jobs.has(stonesKey(hid, t));
// The place such a task of farm f's household goes on at, one no other stone task of its is at, or -1
function stonesNext(st: State, hid: number, f: Farmstead) {
  const { tile } = stoneSource(st, f, null);
  return tile >= 0 && !taskAt(st, hid, 'stones', tile) ? tile : -1;
}
const stonesGoal: GoalKind = {
  noun: 'gathering stone',
  mark: null,
  kinds: ['pick', 'quarry'],
  which: ['gathered', 'gone'],
  keyed: true,
  args: (g) => {
    const n = g.n === undefined || g.n === null ? 1 : g.n;
    return Number.isInteger(n) && n >= 1 && n <= STONES_MAX
      ? { n, got: 0 }
      : `cannot plan ${g.n} loads of stone (1 to ${STONES_MAX})`;
  },
  at: (st: State, hid: number, tile: number, task) => {
    const hh = st.households[hid],
      f = hh.farmstead === null ? null : st.farmsteads[hh.farmstead];
    if (!f || hh.dissolved || !stoneKind(st.w, tile)) return null;
    const t = task || taskAt(st, hid, 'stones', tile);
    return { f, hh, tile, n: t ? t.n : 1, got: t ? t.got : 0 };
  },
  none: (tile: number) => `there is no stone at ${tile}`,
  why: (st: State, { f, tile }) => stonesWhy(st, f, tile),
  steps: (st: State, hid: number, { tile, n, got }) =>
    got < n ? [{ kind: stoneKind(st.w, tile)!, n: n - got, from: -Infinity, keys: [stonesKey(hid, tile)] }] : [],
  // with its tile bare and no other place to go on at, it ends once its last load is home
  gone: (st: State, { hh, f, n, got, tile }) =>
    got >= n ? 'gathered' : stonesBare(st, hh.id, tile) && stonesNext(st, hh.id, f) < 0 ? 'gone' : null,
  deadline: () => null,
  // the plan asks its head at once for a trip it would post but has not, so a task added is worked the same day
  ask: (st: State, hid: number, task) => !!task && !st.jobs.has(stonesKey(hid, task.site)),
};
goals('sim/building', { stones: [stonesGoal, 2097] });
// The trips of the stone tasks of household hh's plans, one at a time at each task's tile
function stonesWork(st: State, hh: Household, f: Farmstead, c: Cal, post: Post) {
  if (f.household !== hh.id) return;
  for (const t of plansIn(st, hh.id).flatMap((p) => p.tasks)) {
    if (t.key !== undefined || t.kind !== 'stones' || (t.got ?? 0) >= (t.n ?? 1)) continue;
    if (stonesBare(st, hh.id, t.site)) {
      const next = stonesNext(st, hh.id, f);
      if (next < 0) continue;
      t.site = next;
    }
    const kind = stoneKind(st.w, t.site);
    if (!kind || stonesWhy(st, f, t.site) !== null) continue;
    const each = KINDS[kind].hours,
      want = Math.min((t.n ?? 1) - (t.got ?? 0), stoneLies(st.w, t.site)),
      loads = Carts.loadsFor(hh, 'stone', each, want);
    post(stonesKey(hh.id, t.site), t.site, { farm: f, loads, hours: loads * each }, kind);
  }
}
// A load carried home onto the heap; a picked load off its tile, as clearing takes them. A quarried load is of its tile's bedrock; a
// picked one is granite, the field stone the ice left (Decided, 11 Nov; VB-733), as is a quarry's on a world made without the ground layers.
// A basket of stone picked or broken (VB-1748: made where the work is done): the picked tile's stones fall as the work ends; the load,
// one heap's unit, is the pawn's.
function stoneTaken(st: State, a: Agent, j: Job) {
  const loads = Carts.loadsOf(j);
  if (j.kind === 'pick') {
    setStones(st.w, j.site, Math.max(0, st.w.stones[j.site] - STONES_PER_LOAD * loads));
    st.biomeDirty.add(j.site);
  }
  return loads * bears('stone');
}
// Home with the basket: the stone onto the heap (a lying basket fetched: `j.site` is where it was taken, sim/lying).
function stoneHome(st: State, j: Job, hh: Household, f: Farmstead, a: Agent) {
  Stores.put(st, hh, 'stone/' + loadRock(st.w, j.kind, j.site), Hand.held(a), j.kind);
  if (j.key === stonesKey(hh.id, j.site)) goalGot(st, hh.id, 'stones', j.site, Hand.held(a) / bears('stone'));
  stoneIn(st, hh); // a site's well is begun with the last load of its lining (sim/wells, VB-1587)
}
// The house raised: the foundation's stone off the heap, and the house on stone from now (its condition carried over at this hour, so the
// closed form wears it at the stone's rate from here).
function raised(st: State, j: Job, hh: Household) {
  const f = j.farm;
  if (f.grade !== 'ground' || Stores.heldOf(hh, 'stone') < BUILD.foundationStone) return;
  Stores.take(st, hh, 'stone', BUILD.foundationStone, 'foundation');
  keepHouse(st, f);
  f.grade = 'stone';
  st.biomeDirty.add(f.house);
  st.farmDirty.add(f.id);
  log(st, `The house at ${f.name} is raised onto a stone foundation.`, { kind: 'cottage', ...atFarm(f) });
}
// ---- a barn (VB-255; BUILD.barn): a project of its household at the house, by the cottage's stages, its walls waiting for their timber ----
// The farm's barn (VB-255, VB-1911): the facility `barn` of its farm (sim/facilities, loaded after this module; its row in sim/ladder
//   OUTBUILDINGS), a second store building on its block, drawn beside the house, where its hay keeps (a farm
//   with one loses BUILD.barn.loss as much hay: sim/byre spoilHay). Every farm that stands at seeding has one (seedBarns, VB-1898), but a
//   camp landed by hand (noBarn); a save keeps the barns it had. One a farm; it goes with the farm, not the household.

// The making's plan record of farm f's barn (sim/projectmenu declares the making): its stages from the half-built one's open stage, if any.
const barnSteps = (st: State, f: Farmstead) => Fac.stepsOn(st, 'barn', f);
// A stage of the barn done: the next opens (sim/plans), the barn raised by it (sim/facilityrecords raiseOn); with the roof on, the farm has
// its barn. The holder is the farm's household (j.owner), not the hand's who ends it.
const barnBuilt = (st: State, j: Job, hh: Household, plan: ProjectPlan) => Fac.raiseOn(st, plan);
const barnStage = (st: State, j: Job) =>
  Projects.stepEnds(st, j, j.owner && j.owner.type === 'household' ? st.households[j.owner.id] : null, barnBuilt);
// At seeding (sim/scenarios makeState; VB-1898, as the byre): every farm has its barn; a camp landed by hand has none.
function seedBarns(st: State) {
  for (const f of st.farmsteads) Fac.seedOn(st, f, 'barn');
}
const noBarn = (st: State, f: Farmstead) => Fac.raze(st, f, 'barn');
const barnStage_ = (verb: string, go: string, name: string, label: string, anim: string, i: number) => ({
  verb,
  go,
  name,
  label,
  anim,
  hours: BUILD.barn.hours[i],
  hands: Infinity,
  type: 'wood',
  craft: 'building', // every phase of a building alike (Kim, 14 Dec 2026)
  project: true,
  spot: onTile('barn'),
  done: barnStage,
});
// The job kinds of building (sim/kinds takes them in). The cottage's stages: a plot's (j.plot) posted by sim/kinds' plotWork and
// finished by sim/expansion's plotted, as a site's (a settlers' plot, a farm's own cottage) posted by sim/sites (siteWork, farmWork, VB-1937).
// the cottage's row of hours (BUILD.house, VB-2164), and the hours of one timber trip: its timber phase over its trips
const ROW = BUILD.house.cottage,
  TRIP_HOURS = ROW.timber / (BUILD.timber / ECON.woodPerTrip);
const stage = (verb: string, go: string, name: string, label: string, anim: string, hours: number) => ({
  verb,
  go,
  name,
  label,
  anim,
  hours,
  hands: Infinity,
  type: 'wood',
  craft: 'building', // every phase of a house alike (Kim, 14 Dec 2026; VB-360's skill)
  done: () => {}, // a plot's or a site's (j.plot) ends in sim/expansion's plotted
  urgency: (st: State, j: Job, c: Cal, U: Record<string, number>) => (j.shelter ? U.shelter : U.other),
  available: () => {}, // posted by sim/sites (farmWork, siteWork) and sim/expansion (plotWork)
});
// where a stage is worked, what it takes and what it gives (sim/kinds, PLACES and THINGS; VB-1124)
const info = <K extends object>(at: string[], needs: string[], gives: string[], K: K) => ({ ...K, at, needs, gives });
const KINDS: Record<string, JobKind> = {
  foundation: info(
    ['site'],
    [],
    [],
    stage(
      'Laying the foundation',
      'Going to lay a foundation',
      'Lay the foundation',
      'Foundation',
      'heave',
      ROW.foundation,
    ),
  ),
  walls: info(
    ['site'],
    ['timber'],
    [],
    stage('Raising the log walls', 'Going to raise the walls', 'Raise the walls', 'Walls', 'chop', ROW.walls),
  ),
  // the hearth and the door (VB-2164): the fireplace of stones laid on the floor, the door hung, before the roof closes the house
  hearth: info(
    ['site'],
    [],
    [],
    stage('Laying the hearth', 'Going to lay the hearth', 'Lay the hearth', 'Hearth', 'mallet', ROW.hearth),
  ),
  roof: info(
    ['site'],
    [],
    ['house'],
    stage('Laying the turf roof', 'Going to lay the roof', 'Lay the roof', 'Roof', 'roof', ROW.roof),
  ),
  barnbase: info(
    ['farm'],
    ['stone'],
    [],
    barnStage_("Laying the barn's sill stones", 'Going to build the barn', "Lay the barn's sills", 'Barn', 'heave', 0),
  ),
  barnwalls: info(
    ['farm'],
    ['timber'],
    [],
    barnStage_("Raising the barn's walls", 'Going to build the barn', 'Raise the barn', 'Barn', 'chop', 1),
  ),
  barnroof: info(
    ['farm'],
    [],
    ['barn'],
    barnStage_('Roofing the barn', 'Going to build the barn', 'Roof the barn', 'Barn', 'roof', 2),
  ),
  timber: kind({
    words: {
      verb: 'Felling timber',
      go: 'Heading to the woods for timber',
      name: 'Fell timber',
      label: 'Timber',
    },
    where: {
      at: ['woods'],
      needs: [],
      gives: ['timber'],
      anim: 'chop',
      spot: onTile('felling'),
    },
    // a trip's share of the cottage's timber phase (BUILD.house: its hours over its trips), any building's trip alike; building skill
    // speeds it as it does every phase of a house (Kim, 14 Dec 2026)
    work: {
      hours: TRIP_HOURS,
      hands: 1,
      type: 'wood',
      craft: 'building',
    },
    find: {
      available: timberWork,
    },
    value: {
      urgency: (st: State, j: Job, c: Cal, U: Record<string, number>) => (j.shelter ? U.shelter : U.other),
    },
    ends: {
      draw: (st: State, j: Job) =>
        j.onSite || j.village === undefined ? j.site : pickWood(st, st.villages[j.village], j.dest ?? j.site, 0),
    },
  }),
  // The ground of a booth or a farm's shelter cleared, the first step of its building (Kim, 15 Dec 2026): BOOTH.clear hours at its tile,
  // posted by the booth's work (stakedWork) and the shelter's (shelterWork)
  clearsite: kind({
    words: {
      verb: 'Clearing the ground',
      go: 'Going to clear the ground',
      name: 'Clear the ground',
      label: 'Clear',
    },
    where: {
      at: ['site'],
      needs: [],
      gives: [],
      anim: 'hoe',
    },
    work: {
      hours: BOOTH.clear,
      hands: Infinity,
      type: 'wood',
      craft: 'building',
    },
    value: {
      urgency: (st: State, j: Job, c: Cal, U: Record<string, number>) => (j.shelter ? U.shelter : U.other),
    },
    ends: {
      done: finishClearing,
    },
  }),
  // A booth's raising (VB-784): BOOTH.hours at its tile once its wood lies there
  booth: kind({
    words: {
      verb: 'Raising a booth',
      go: 'Going to raise a booth',
      name: 'Raise a booth',
      label: 'Booth',
    },
    where: {
      at: ['site'],
      needs: [],
      gives: ['booth'],
      anim: 'lift',
    },
    work: {
      hours: BOOTH.hours,
      hands: Infinity,
      type: 'wood',
      craft: 'building', // VB-360
    },
    find: {
      available: stakedWork,
    },
    value: {
      urgency: (st: State, j: Job, c: Cal, U: Record<string, number>) => (j.shelter ? U.shelter : U.other),
    },
    ends: {
      done: finishBooth,
    },
  }),
  // The shelter's raising (VB-1666): BOOTH.hours on the house tile once its wood lies there
  shelter: kind({
    words: {
      verb: 'Raising the shelter',
      go: 'Going to raise the shelter',
      name: 'Raise the shelter',
      label: 'Shelter',
    },
    where: {
      at: ['site'],
      needs: [],
      gives: ['house'],
      anim: 'lift',
    },
    work: {
      hours: BOOTH.hours,
      hands: Infinity,
      type: 'wood',
      craft: 'building',
    },
    find: {
      available: shelterRule,
    },
    value: {
      urgency: (st: State, j: Job, c: Cal, U: Record<string, number>) => U.shelter,
    },
    ends: {
      done: finishShelter,
    },
  }),
  // Timber left lying at a boat's shore when its plan was given up (sim/plans' leftWood, VB-645), and the firewood a house left at its
  // landing: a goal of the owner's while any lies (sim/lying BRING, VB-1814), its piles the stray method's, home to the woodpile.
  leftTimber: kind({
    words: {
      verb: 'Taking up timber',
      go: 'Going for timber left lying',
      name: 'Fetch timber left lying',
      label: 'Timber',
    },
    where: {
      at: ['road'],
      needs: [],
      gives: ['timber'],
    },
    work: {
      hours: 0.5,
      type: 'wood',
      hands: 1,
    },
    value: {
      urgency: (st: State, j: Job, c: Cal, U: Record<string, number>) => U.haul,
    },
  }),
  // The grain of a gift whose bearer died on the road (sim/journeys' dropStay, VB-850): lying where he fell, fetched home to the store of
  // the household it was set aside for (its village's, if that is gone), by crop as it was: a goal of the owner's while any lies
  // (sim/lying BRING, VB-1814), its piles the stray method's.
  leftGrain: kind({
    words: {
      verb: 'Taking up grain',
      go: 'Going for grain left lying',
      name: 'Fetch grain left lying',
      label: 'Grain',
    },
    where: {
      at: ['road'],
      needs: [],
      gives: ['grain'],
    },
    work: {
      hours: 0.5,
      type: 'tilling',
      hands: 1,
    },
    value: {
      urgency: (st: State, j: Job, c: Cal, U: Record<string, number>) => U.haul,
    },
  }),
  // Trade goods left lying (pots, cloth, salted food: sim/lying leaveGoods), where their carrier died or their store was gone: a goal of the
  // owner's while any lies, its piles the stray method's, home to the store with their grade (Kim, 25 Dec 2026).
  leftGoods: kind({
    words: {
      verb: 'Taking up goods',
      go: 'Going for goods left lying',
      name: 'Fetch goods left lying',
      label: 'Goods',
    },
    where: {
      at: ['road'],
      needs: [],
      gives: ['pots', 'cookpot', 'cloth', 'dried fish', 'salt meat', 'butter'],
    },
    work: {
      hours: 0.5,
      type: 'upkeep',
      hands: 1,
    },
    value: {
      urgency: (st: State, j: Job, c: Cal, U: Record<string, number>) => U.haul,
    },
  }),
  pick: kind({
    words: {
      verb: 'Picking stones',
      go: 'Going to pick stones',
      name: 'Pick stones',
      label: 'Stones',
    },
    where: {
      at: ['land'],
      needs: [],
      gives: ['stone'],
      anim: 'hoe',
    },
    work: {
      hours: BUILD.pickHours,
      hands: 1,
      type: 'tilling',
    },
    find: {
      available: stoneWork,
    },
    value: {
      urgency: (st: State, j: Job, c: Cal, U: Record<string, number>) => U.repair,
    },
    ends: {
      make: stoneTaken,
    },
  }),
  quarry: kind({
    words: {
      verb: 'Breaking stone',
      go: 'Going to the quarry',
      name: 'Quarry stone',
      label: 'Quarry',
    },
    where: {
      at: ['hills'],
      needs: [],
      gives: ['stone'],
      anim: 'pick',
    },
    work: {
      hours: BUILD.quarryHours,
      hands: 1,
      type: 'tilling',
    },
    find: {
      available: stoneWork,
    },
    value: {
      urgency: (st: State, j: Job, c: Cal, U: Record<string, number>) => U.repair,
    },
    ends: {
      make: stoneTaken,
    },
  }),
  raise: kind({
    words: {
      verb: 'Laying a stone foundation',
      go: 'Going to raise the house',
      name: 'Raise the house onto stone',
      label: 'Foundation',
    },
    where: {
      at: ['house'],
      needs: ['stone'],
      gives: ['house'],
      anim: 'heave',
      spot: onTile('foundation'),
    },
    work: {
      hours: BUILD.foundationHours,
      hands: 2,
      type: 'upkeep',
      craft: 'building', // VB-360
    },
    find: {
      available: stoneWork,
    },
    value: {
      urgency: (st: State, j: Job, c: Cal, U: Record<string, number>) => U.repair,
    },
    ends: {
      done: (st: State, j: Job) => raised(st, j, st.households[j.farm.household]),
    },
  }),
};
// The wood a given plot leaves once its new household has had its share (`left` loads): to the woodpiles of the households that worked
// the plot, most hours first, each up to its winter goal (ECON.woodWinter); the rest is burnt where it lies. Returns the loads burnt.
function shareWood(st: State, plot: ProjectPlan, left: number) {
  const by = new Map<Household, number>();
  for (const [id, h] of Object.entries(plot.hours as Record<string, number>)) {
    const p = st.pawns[Number(id)],
      hh = p && p.alive && p.household !== null ? st.households[p.household] : null;
    if (hh && !hh.dissolved) by.set(hh, (by.get(hh) || 0) + h);
  }
  for (const [hh] of [...by].sort((a, b) => b[1] - a[1] || a[0].id - b[0].id)) {
    if (left <= 0) break;
    const n = Math.min(left, Math.max(0, ECON.woodWinter - Stores.heldOf(hh, 'wood')));
    if (n > 0) {
      Stores.put(st, hh, 'wood', n, 'plot');
      left -= n;
    }
  }
  const walls = wallsOf(plot);
  walls.wood = 0;
  return left;
}
// The upkeep of built things, the fence and the house: job kinds too, joined by sim/kinds after the green's and the work day's, where
// they stood (the order of the kinds is part of saved state: sim/plans' due-queue holds an index into the windowed ones).
const UPKEEP = {
  mend: kind({
    words: {
      verb: 'Mending the fence',
      go: 'Going to mend the fence',
      name: 'Mend the fence',
      label: 'Mending',
    },
    where: {
      at: ['fence'],
      needs: [],
      gives: ['fence'],
      anim: 'mallet',
      spot: (st: State, a: Agent, j: Job) => {
        const w = st.w,
          s = j.stretch;
        return [s.mx + (w.hx[j.site] - s.mx) * 0.25, s.my + (w.hy[j.site] - s.my) * 0.25 + 3];
      },
    },
    work: {
      hours: 2.5,
      hands: 1,
      type: 'upkeep',
    },
    find: {
      // a stretch worn below fenceMendBelow: of the farm's fence, the household's; asked at a village (no farm), of the village's own
      available: (st: State, holder: unknown, at: Village, c: Cal, post: Post, f?: Farmstead) => {
        const E = st.ECON;
        if (f) {
          if (f.fence)
            for (const s of f.fence)
              if (fenceCondition(st, s) < E.fenceMendBelow)
                post(`mend:f${f.id}.${s.id}`, s.tile, { stretch: s, farm: f });
          return;
        }
        for (const s of at.fence)
          if (fenceCondition(st, s) < E.fenceMendBelow)
            post(`mend:v${at.id}.${s.id}`, s.tile, { stretch: s }, 'mend', { type: 'village', id: at.id });
      },
    },
    value: {
      urgency: (st: State, j: Job, c: Cal, U: Record<string, number>) =>
        (1 - fenceCondition(st, j.stretch)) * U.mendPerCond,
    },
    ends: {
      // mended whole with the fence pole its mender carried from its house, else patched (VB-121, sim/ironwork)
      done: (st: State, j: Job, hh: Household, c: Cal, aid: number) => {
        keepFence(st, j.stretch, M_sim_ironwork.mendTo(st, st.agents[aid], fenceCondition(st, j.stretch)));
      },
    },
  }),
  repair: kind({
    words: {
      // the house's upkeep (VB-306): 4 work hours raise its condition 0.1, offered once it is under 0.8
      verb: 'Mending the house',
      go: 'Going to mend the house',
      name: 'Mend the house',
      label: 'House',
    },
    where: {
      at: ['house'],
      needs: [],
      gives: ['house'],
      anim: 'mallet',
    },
    work: {
      hours: HOUSE.hours,
      hands: 1,
      type: 'upkeep',
    },
    find: {
      // (not under a worn-out roof: it is laid anew first, sim/roof newroof)
      available: (st: State, hh: Household, f: Farmstead, c: Cal, post: Post) => {
        if (
          f.household === hh.id &&
          f.rung !== 'shelter' &&
          houseCondition(st, f) < HOUSE.mendBelow &&
          roofNow(st, f) > 0
        )
          post(
            `repair:f${f.id}`,
            f.house,
            f.rung === 'hall' ? { farm: f, hours: HOUSE.hours * HOUSE.hallHours } : { farm: f },
          );
        // the houses of the farms it holds in trust, once they get really bad (VB-2137; Kim, 1 Dec)
        for (const g of heldFarms(st, hh.id))
          if (g.rung !== 'shelter' && houseCondition(st, g) < HOUSE.heldMendBelow && roofNow(st, g) > 0)
            post(`repair:f${g.id}`, g.house, { farm: g });
      },
    },
    value: {
      urgency: (st: State, j: Job, c: Cal, U: Record<string, number>) => U.repair,
    },
    ends: {
      done: (st: State, j: Job) => {
        const f = j.farm;
        keepHouse(st, f, Math.min(1, houseCondition(st, f) + HOUSE.raise));
      },
    },
  }),
};
// the mender sets out with a fence pole from its house, if its household has one (VB-121, sim/ironwork)
M_sim_methods.labour(UPKEEP.mend, { setOut: (st: State, a: Agent) => M_sim_ironwork.takePole(st, a) });
// The timber as a goal (VB-1812; design.md section 7, The task as a plan): a tree felled on the drawn
// tile as the work ends (VB-1748), its timber a back load carried to the building site (`j.dest`); a carrier cut on the way leaves it
// lying as the household's timber, which the stray method of its next timber goal carries to that goal's site.

// The hand who sets out to fell a building's timber chooses its tile afresh, by its own building skill (sim/woodpick; Kim, 13 Dec), while
// it is the only hand on it: a trip felled on its own site (onSite) or for no village keeps its tile.
function fetchFrom(st: State, a: Agent, j: Job) {
  if (j.onSite || j.village === undefined || j.claims.length > 1) return;
  const t = pickWood(st, st.villages[j.village], j.dest ?? j.site, level(st, a.id, 'building'));
  if (t >= 0) resite(st, j, t);
}
Methods.carry(KINDS.timber, 'timber', {
  look: 'logs',
  setOut: fetchFrom,
  words: 'Carrying timber to the building site',
  // its load lies at the site, not in the store: no ledger books it (VB-1705), the site's wood counts it
  // a building's at the farm: set down on its household's timber pile, which the building draws on (drawHome)
  deliver: (st: State, j: Job) => {
    const hh = j.toPile && j.owner && j.owner.type === 'household' ? st.households[j.owner.id] : null;
    if (hh && !hh.dissolved) {
      Stores.put(st, hh, 'timber', ECON.woodPerTrip, 'felling');
      drawHome(st, hh);
    } else j.timberFor.wood = (j.timberFor.wood || 0) + ECON.woodPerTrip;
  },
  name: 'felled for the site',
  good: 'sitetimber',
  op: 'fell',
  to: 'dest',
  run: (st: State, j: Job, g: Goal, at: number, a: Agent) => {
    fellTree(
      st,
      st.w.trees[j.site] > 0 || j.village === undefined
        ? j.site
        : pickWood(st, st.villages[j.village], j.site, level(st, a.id, 'building')),
    );
    return TRAVEL.load;
  },
  met: (st: State, g: Goal) => (g.job.made || 0) > 0,
});
KINDS.timber.places = { dest: (st: State, g: Goal) => g.job.dest };
// the trips that make their good at the work go on from the world (VB-1749: sim/methods trip)
Methods.trip(KINDS.pick, 'stone', {
  look: 'basket',
  words: 'Carrying stones home',
  setOut: Carts.cartOut,
  deliver: stoneHome,
});
Methods.trip(KINDS.quarry, 'stone', {
  look: 'basket',
  words: 'Carrying stone home',
  setOut: Carts.cartOut,
  deliver: stoneHome,
});
// the timber and the grain left lying, brought home on a cart where one is free and the pile is more than a back load (VB-1814)
// the timber of the owner's left lying, in loads: the plan's reckoning of its trips (sim/estimate tripsOf)
KINDS.leftTimber.carried = (st: State, j: Job) =>
  (Lying.ownedPiles(st, j.owner) || []).reduce(
    (n, l) => n + (l.kind === 'leftTimber' && (j.pile ?? l.tile) === l.tile ? l.n : 0),
    0,
  );
Methods.bring(KINDS.leftTimber, 'leftTimber', {
  cart: true,
  back: TRAVEL.load,
  look: 'logs',
  words: 'Carrying timber home from where it was left',
  // VB-1667: the firewood a household left at its landing when its house moved (`j.moving`) comes home as it was, a load's share
  deliver: (st: State, j: Job, hh: Household, f: Farmstead, a: Agent) =>
    j.moving
      ? Stores.put(st, hh, 'wood', (ECON.woodPerTrip * Hand.held(a)) / TRAVEL.load, 'moving')
      : Stores.put(st, hh, 'wood', ECON.woodPerTrip * Math.max(1, Math.round(Hand.held(a) / TRAVEL.load)), 'timber'),
});
Methods.bring(KINDS.leftGrain, 'leftGrain', {
  cart: true,
  back: TRAVEL.load,
  look: 'sack',
  words: 'Carrying grain home from where it was left',
  deliver: (st: State, j: Job, hh: Household, f: Farmstead, a: Agent) => {
    const P = j.parts ?? {}, // the gift's grain by crop
      load = Hand.held(a),
      sum = Object.values(P).reduce((x, y) => x + y, 0),
      parts: Record<string, number> = {};
    for (const c in P) parts[c] = (P[c] * load) / sum;
    const at = j.owner.type === 'village' ? st.villages[j.owner.id] : hh;
    Stores.put(st, at, 'grain', load, j.moving ? 'moving' : { kind: 'gift', from: 'where it lay' }, parts);
  },
});
Methods.bring(KINDS.leftGoods, 'leftGoods', {
  look: 'basket',
  words: 'Carrying goods home from where they were left',
  deliver: (st: State, j: Job, hh: Household, f: Farmstead, a: Agent) => {
    const { good, grade } = j as { good?: string; grade?: number }; // as its pile recorded them (sim/lying leaveGoods)
    if (good === undefined) throw new Error('sim/building: goods brought home with no good');
    const load = Hand.held(a),
      n = goodOf(good).whole ? Math.round(load) : load; // ale sours by the barrel
    return Stores.put(st, hh, good, n, {
      kind: 'gift',
      from: 'where it lay',
      ...(grade === undefined ? {} : { grade }),
    });
  },
});
const X_PAGE = ['boothCondition', 'STONES_MAX', 'stoneKind', 'stoneLies'] as const;
jobs('sim/building', KINDS, {
  foundation: 250,
  walls: 260,
  hearth: 265,
  roof: 270,
  barnbase: 280,
  barnwalls: 290,
  barnroof: 300,
  timber: 310,
  clearsite: 315,
  booth: 320,
  shelter: 330,
  leftTimber: 350,
  leftGrain: 360,
  leftGoods: 365,
  pick: 370,
  quarry: 380,
  raise: 390,
});
jobs('sim/building', UPKEEP, {
  mend: [460, ['farmAfterPlans', 100], ['village', 10]],
  repair: [470, ['farmAfterPlans', 110]],
});
sharedRule('sim/building', 'farmAfterPlans', 20, shelterRule);
sharedRule('sim/building', 'farmAfterPlans', 140, stoneWork);
sharedRule('sim/building', 'farmAfterPlans', 141, stonesWork);
sharedRule('sim/building', 'island', 30, stakedWork);
sharedRule('sim/building', 'island', 40, timberWork);
export {
  TRIP_HOURS,
  quarry,
  X_PAGE as PAGE,
  UPKEEP,
  KINDS,
  boothAt,
  stakedAt,
  stakedEach,
  stakedWork,
  boothCondition,
  boothOpenTo,
  burnBooth,
  raiseBoothWhy,
  raiseBooth,
  roofless,
  homeSites,
  fillFromHome,
  shelterStands,
  stakeShelter,
  fetchTimber,
  woodBy,
  rotBooths,
  cottageWaits,
  shelterRule,
  timberWork,
  shareWood,
  stoneWork,
  buildStep,
  stoneSource,
  STONES_MAX,
  stoneKind,
  stoneLies,
  barnSteps,
  seedBarns,
  noBarn,
};

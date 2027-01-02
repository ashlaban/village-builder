// @sys sim/projects [material]: the project plans' record and its reads (VB-123; design.md section 7, Holders and plans), for every module: a holder's
import type {
  Household,
  State,
  Job,
  Farmstead,
  OwnerRef,
  ProjectLists,
  ProjectPlan,
  PlanStep,
  SitePlace,
  HolderRef,
} from '../types.ts';
import type { Post } from './kinds.ts';
import type { Cal } from './rules.ts';
import { emit } from './events.ts';
import { sharedRule } from './tasks.ts';
import { frozenAt, digsFrom } from './climate.ts';
import type { PartyKind } from './party.ts';
// The data of the events this module emits (sim/events), declared beside their emits (a field's type is the subscribers' contract).
declare module './events.ts' {
  interface EventData {
    projectBegun: { type: PartyKind; id: number; project: any }; // the new project, as its maker lays it out (sim/projectplans makeProject)
    projectGivenUp: { plan: ProjectPlan | null; text?: string | null; at?: any };
  }
}
// plans of steps, each opening when the one before is done; sim/plans writes them; what a building site lacks (VB-1407); and who may
// begin a project of its own and how a step's job ends (VB-1408)

// @state st.plans.projects @of sim/projectplans (VB-123): {household, village, pawn: Map of a holder's id to its project plans, in the order made}; a project
//   plan is {id, holder: {type, id}, kind: 'project', what ('field' | 'meadow' | 'boat' | 'cottage' ...: what it makes), steps: [{kind (an
//   opportunity kind of sim/kinds), place (a tile), hours (of work), stake (the why of the holder's claim the step works under, or absent),
//   spends ({[good]: n} taken from the holder's store when the step is done, or absent), timber and wood (loads it needs at its site and
//   loads brought, or absent; VB-300's boat), done (hours worked on a stage kept while its job is dropped, or absent)}], open (the index of
//   the open step), reserved, reasons (sim/stores)}. A settler household's cottage is its farm's own site (sim/sites, VB-1937),
//   not a plan; a 'cottage' plan of a save before it is made that site on its load (sim/sites sitesLoaded). A small construction (a cart, a boat, a tar
//   pit: a few days' work; Kim, 21 Nov 2026) is marked `small: true` by the starter that makes it: begun and built beside any other plan,
//   in a booth as in a house, one of a making (`what`) at a time (mayBegin), and not of the household's large projects (ownOf).
//   A plan begun while another of the household's under way has steps of a kind it has (VB-1651 for the played head's fields, VB-1668
//   for every head and making: sim/projectplans makeProject) is marked `side: true`, so that its steps' jobs are keyed apart
//   (landProject); absent on every other plan, so that a run with one project at a time keeps its keys.
//   A finished or dropped plan is removed, and a holder with none has no entry (Rules for cost, 1). st.plans.projectSeq: the last plan's id.
//   st.plans.projects.heirPlots (VB-255): the households' plots for their heirs under way (the same plans as in `household`), an index
//   of the live ones so that a village's plots are found without walking its households; written with the record, by sim/plans.
//   Written only by sim/plans (which hears the lower modules' changes by events: a step done, a right lost, a store short); read here.
// The plans a holder has (an empty list for none; never written to).
const NONE: never[] = [];
function projectsOf(st: State, type: PartyKind, id: number) {
  const P = st.plans && st.plans.projects,
    list = P && P[type].get(id);
  return list || NONE;
}
// The household's first large project of its own choosing under way (a field, a meadow, a barn, a plot for its heir), or null. No check
// refuses a project because another is under way (VB-1668; the limit of one removed, Kim, 21 Nov 2026): this is read by the head's own
// rule, its prudence of beginning one large project at a time (the land step, the aims' yearly look, the foundation's step of
// buildStep, the well's and the drain's looks, ownByre; how heads should choose among parallel projects is VB-1472's), by the verb
// dropProject, and by makeProject to mark a plan `side`. A settler household's cottage and a small construction (plan.small) are not
// counted. Those begun beside it (plan.side) come after it: the first made is the one read. Allocates nothing.
function ownOf(st: State, id: number) {
  for (const plan of projectsOf(st, 'household', id))
    if (plan.what !== 'cottage' && !plan.small && plan.siteNo === undefined) return plan;
  return null;
}
// The open step of the household's large project of its own choosing (ownOf), or null. Allocates nothing.
const openOf = (st: State, id: number) => {
  const plan = ownOf(st, id);
  return plan ? plan.steps[plan.open] : null;
};
// The plan of the holder whose open step is of `kind`, at `place` unless place is undefined, or null: the plan a job belongs to. `project`:
// the plan's id where the job names it, since several plans may have a step of a kind on one tile (a farm's outbuildings all stand on its
// house's). Allocates nothing.
function planAt(
  st: State,
  type: PartyKind,
  id: number,
  kind: string,
  place: number | undefined,
  project: number | undefined,
) {
  for (const plan of projectsOf(st, type, id)) {
    if (project !== undefined && plan.id !== project) continue;
    const s = plan.steps[plan.open];
    if (s && s.kind === kind && (place === undefined || s.place === place)) return plan;
  }
  return null;
}
// A plan's step by its kind (the first of that kind), or undefined: a plot's walls are stepOf(plot, 'walls') (VB-1407). Allocates nothing.
function stepOf(plan: ProjectPlan, kind: string) {
  for (const s of plan.steps) if (s.kind === kind) return s;
  return undefined;
}
// Plan step s with its tile and hours, which every step has but the ground of a plot; that is an error here
type WorkStep = PlanStep & { place: number; hours: number };
const isWork = (s: PlanStep): s is WorkStep => s.place !== undefined && s.hours !== undefined;
function workStep(s: PlanStep): WorkStep {
  if (!isWork(s)) throw new Error(`a step of ${s.kind} has no tile or no hours`);
  return s;
}
// A plot's tiles: its project plan's first step's places, or a plot built's (village.plots, its tiles).
type PlotTiles = { steps?: PlanStep[]; tiles?: SitePlace[] };
const tilesOf = (p: PlotTiles): SitePlace[] => {
  const tiles = p.steps ? p.steps[0].places : p.tiles;
  if (!tiles) throw new Error('sim/projects: a plot has no tiles');
  return tiles;
};
// What a building site lacks (VB-1407): the loads of timber still to bring to `site` (its `wood`, loads brought) for `need`, the loads its
// stage needs, which the site's module says (a project step's `timber`, a cottage's walls BUILD.timber, a staked booth's BOOTH.wood; none
// once its walls stand). The one read of it: sim/building posts the trips by it, and each site waits by it.
const lacks = (site: { wood?: number }, need: number | undefined) => Math.max(0, (need || 0) - (site.wood || 0));
// Whether a step has what it waits for at its site: a step with `timber` (loads it needs, VB-300's boat) once it lacks none.
const supplied = (s: PlanStep) => lacks(s, s.timber) === 0 && stoneShort(s) === 0;
// The loads of stone a step waits for at its site (the walls of a church: sim/churchstone); 0 for none
const stoneShort = (s: PlanStep) => Math.max(0, (s.stone ?? 0) - (s.brought ?? 0));
// Whether plan p's work waits for a season its head chose (a new field's: sim/courses layNew)
const waits = (st: State, p: ProjectPlan) => p.opens !== undefined && st.t < p.opens;
// A new field is grubbed, cleared and broken in ground that is not frozen (Kim, 30 Dec 2026: "winter and autumn should also be possible, but
// not frozen ground"); its trees may be felled in any weather
const DIGS = new Set(['grub', 'clear', 'break']);
const frozenOut = (st: State, p: ProjectPlan, s: PlanStep) =>
  p.what === 'field' && DIGS.has(s.kind) && s.place !== undefined && frozenAt(st, s.place);
// The hour from which step s of plan p can be worked, as far as its season and the frost let it: -Infinity, at once
function stepFrom(st: State, p: ProjectPlan, s: PlanStep) {
  const from = p.opens !== undefined && p.opens > st.t ? p.opens : st.t,
    digs = p.what === 'field' && DIGS.has(s.kind) && s.place !== undefined ? digsFrom(st, s.place, from) : from;
  return digs > st.t ? digs : -Infinity;
}
// The key of the timber trips of a project at farm id (a second one at a time has a `b` after it: sim/building fetchTimber)
const timberKey = (farm: number, plan: ProjectPlan) => `timber:b${farm}.${plan.id}`;
// The timber sites of farm f's household's open project steps that carry `timber` (a boat at its shore, VB-300; a cart, a barn's walls at
// the house, VB-255), one for every such plan (a barn, a cart and a boat may be under way at once, VB-1414): [{key (its plan's own),
// site, need, dest, owner}] for sim/building's timber trips, in the order of the plans; an empty list (not allocated) for none.
function timberOf(st: State, f: Farmstead) {
  if (f.household === null) return NONE;
  let out: { key: string; site: PlanStep; need: number; dest: number | undefined; owner: OwnerRef }[] = NONE;
  for (const plan of projectsOf(st, 'household', f.household)) {
    const s = plan.steps[plan.open];
    if (!s || !s.timber) continue;
    if (out === NONE) out = [];
    out.push({
      key: timberKey(f.id, plan),
      site: s,
      need: s.timber,
      dest: s.place,
      owner: { type: 'household', id: f.household },
    });
  }
  return out;
}
// Every live project plan, in the order of holders' types and ids (a few per village at most).
function forEach(st: State, fn: (plan: ProjectPlan) => void) {
  if (!st.plans || !st.plans.projects) return;
  for (const type of ['household', 'village', 'pawn'] as const)
    for (const list of st.plans.projects[type].values()) for (const plan of list) fn(plan);
}
// The holder a plan names: a household, a village or a pawn.
const holderOf = (st: State, ref: HolderRef) =>
  (ref.type === 'household' ? st.households : ref.type === 'village' ? st.villages : st.pawns)[ref.id];
// The restoration under way on farm id (a claimant's project plan, sim/farmclaims), or null: the claimants' plans are few.
function onFarm(st: State, id: number) {
  const P = st.plans && st.plans.projects;
  if (P) for (const list of P.pawn.values()) for (const plan of list) if (plan.farm === id) return plan;
  return null;
}
// Whether household id's head holds off projects (VB-253: the player chose none, plan.chosen.project, sim/plans), or its head's
// automatic behaviour is off (VB-1651: nothing is begun that its controller did not plan; VB-1753: any head's switch, the pawn's state,
// design.md section 15, A controller for any pawn; it was the played head's alone): no project of the household's is begun by its
// own rule (the land step, the head's look at a boat, a cart, a tar pit: sim/projectmenu) until the choice is cleared or the pawn left to
// itself; the controller's own verbs go through. Allocates nothing.
function heldOff(st: State, id: number) {
  const plan = st.plans && st.plans.households.get(id),
    hh = st.households[id],
    p = hh && hh.holder !== null ? st.pawns[hh.holder] : null;
  const c = p && p.control; // its head's controller (sim/controller): automatic behaviour off
  if (c && !c.auto) return true;
  return !!(plan && plan.chosen && plan.chosen.project === 'none');
}
// Whether household hh may begin the small construction `what` now (VB-1408, VB-1414; a cart, a boat, a tar pit): it lives, is not
// dissolved, its head does not hold off projects, and it has no plan of that making under way. Neither a booth nor another project
// stops it (Kim, 21 Nov 2026: small constructions are built beside any other). The one read of it for the head's yearly look (sim/projectmenu,
// VB-678), which then asks the making's own `want` (a cart, a boat, a tar pit). Allocates nothing.
function mayBegin(st: State, hh: Household, what: string) {
  return !!hh && !hh.dissolved && !heldOff(st, hh.id) && !underWay(st, hh.id, what);
}
// The one way the job j of household hh's project step ends (VB-1408): when an open step of hh's project plans is still j's (its kind,
// and its tile unless `ask` is { place: false }: sim/carts' cart today), the domain's effect(st, j, hh, plan, step) runs and the step is
// done (stepDone, naming that plan: sim/plans opens the next or finishes the plan). Whether it ended. hh is the step's holder, which the
// caller names (the hand's household, or a barn's j.owner).
const END = { place: true };
function stepEnds(
  st: State,
  j: Job,
  hh: Household | null,
  effect: (st: State, j: Job, hh: Household, plan: ProjectPlan, step: PlanStep) => void,
  ask = END,
) {
  const plan = hh ? planAt(st, 'household', hh.id, j.kind, ask.place ? j.site : undefined, j.project) : null;
  if (!hh || !plan) return false;
  effect(st, j, hh, plan, plan.steps[plan.open]);
  emit(st, 'stepDone', { type: 'household', id: hh.id, plan });
  return true;
}
// Whether household id is raising the facility fac now
const raises = (st: State, id: number, fac: number) =>
  projectsOf(st, 'household', id).some((plan) => plan.facility === fac);
// Whether household id has a plan of the making `what` under way (one of a making at a time, VB-1414). Allocates nothing.
function underWay(st: State, id: number, what: string) {
  for (const plan of projectsOf(st, 'household', id)) if (plan.what === what) return true;
  return false;
}
// The empty record, at seed (sim/plans makes st.plans) and at the load of a save made before project plans.
const emptyProjects = (): ProjectLists => ({
  household: new Map(),
  village: new Map(),
  pawn: new Map(),
  heirPlots: [],
});
// The plan of the job's household whose open step the job still is (not given up or contested away meanwhile; sim/plans, sim/stakes), or
// null: the one read of it, for the land steps' finishers (which end that plan) and sim/jobs' hourly sweep of project tasks.
const onProject = (st: State, j: Job) => planAt(st, 'household', j.owner.id, j.kind, j.site, j.project);
// The project household id hires hands for (sim/builders): what it builds at its house first (a large one, then its great house's
// decoration), since a played head may hold land beside it that it never works (a meadow); else its large one (ownOf); else its ard; or null
function hiresFor(st: State, id: number) {
  const farm = st.households[id].farmstead,
    house = farm === null ? -1 : st.farmsteads[farm].house;
  let decoration: ProjectPlan | null = null,
    ard: ProjectPlan | null = null;
  for (const p of projectsOf(st, 'household', id)) {
    if (p.what === 'decoration') decoration = p;
    else if (p.what === 'ard') ard = p;
    else if (!p.small && p.what !== 'cottage' && p.siteNo === undefined && p.steps[p.open]?.place === house) return p;
  }
  return decoration ?? ownOf(st, id) ?? ard;
}
// Whether j is work the project it hires for (hiresFor) can use now: its open step's job, or a trip for the timber or stone it waits for (VB-2225)
function servesOwn(st: State, j: Job) {
  const plan = j.owner.type === 'household' ? hiresFor(st, j.owner.id) : null,
    s = plan && plan.steps[plan.open];
  if (!plan || !s) return false;
  if (j.kind === s.kind && j.site === s.place) return true;
  if (j.kind === 'churchstone') return j.project === plan.id;
  const farm = st.households[j.owner.id].farmstead;
  if (j.kind !== 'timber' || farm === null) return false;
  const key = timberKey(farm, plan);
  return j.key === key || j.key === `${key}b`;
}
// The open steps of the household's project plans but a plot's and a cottage's (a new field's clear and break, a meadow, a boat...), each
// posted once the step before it is done, and not while it waits for timber (VB-300). A plot the household clears for its heir (VB-255) is
// posted as every plot is (plotWork). The key is the step's kind at the farm:
// a plan begun beside another with steps of a kind it has (`side`, VB-1651, VB-1668) adds its plan's id, so the keys of several plans
// under way do not meet (VB-1414).
const landProject = (st: State, hh: Household, f: Farmstead, c: Cal, post: Post) => {
  for (const p of projectsOf(st, 'household', hh.id)) {
    const s = p.what !== 'plot' && p.what !== 'cottage' ? p.steps[p.open] : null;
    if (!s || !supplied(s) || waits(st, p) || frozenOut(st, p, s)) continue;
    const { kind, place, hours } = workStep(s);
    post(p.side ? `${kind}:f${f.id}.p${p.id}` : `${kind}:f${f.id}`, place, { farm: f, hours, project: p.id }, kind);
  }
};
sharedRule('sim/projects', 'farmAfterPlans', 10, landProject);
export {
  planAt,
  onProject,
  hiresFor,
  servesOwn,
  supplied,
  stoneShort,
  landProject,
  stepFrom,
  projectsOf,
  ownOf,
  openOf,
  stepOf,
  workStep,
  tilesOf,
  lacks,
  timberOf,
  forEach,
  holderOf,
  onFarm,
  heldOff,
  mayBegin,
  underWay,
  raises,
  stepEnds,
  emptyProjects,
};

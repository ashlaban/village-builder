// @sys sim/plans [agency]: holders' standing plans (design.md section 7; VB-258, VB-248, VB-253): a standing plan per live household and village,
import type {
  Household,
  State,
  Farmstead,
  Field,
  Plans,
  HouseholdPlan,
  VillagePlan,
  ProjectPlan,
  PlanStep,
  Command,
  CommandOf,
  VerbArgs,
} from '../types.ts';
import type { Cal } from './rules.ts';
import type { OpCmd, PlanOp } from './controller.ts';
import * as VB from '../vb.ts';
import { TICKS, DAY, HERD, cal } from './rules.ts';
import { farmCourses } from './crops.ts';
import * as Steps from './steps.ts';
import { issue, register, VERBS } from './commands.ts';
import { emit, on } from './events.ts';
import { notLivingWhy, home } from './records.ts';
import * as Projects from './projects.ts';
import { makingOf } from './makings.ts';
import type { Making } from './makings.ts';
import * as M_sim_claims from './claims.ts';
import { trusted } from './yields.ts';
import * as Stores from './stores.ts';
import * as Targets from './targets.ts';
import { seedNeed } from './hunger.ts';
import { reviewWant } from './exchange.ts';
import { reviewBuy } from './woodsale.ts';
import { rotationWhy, turnWhy, swapWhy, fieldsChoice, rotationChoice } from './rotations.ts';
import { fieldsWanted, fieldWhy, pickField, beginField, letGoWhy, fieldToLetGo } from './fieldplans.ts';
import { takeRotation, outOfTurn, swapSteps, cropPlanWhy, layCrops } from './courses.ts';
import { letGo } from './fields.ts';
import { meadowWhy, pickMeadow, beginMeadow, wantsMeadow, wantsCowMeadow } from './meadows.ts';
import { buildStep } from './building.ts';
import { makeProject, drop as dropProject, dropAll, dropWords } from './projectplans.ts';
import { PLAN_OPS, HOUSEHOLD_TASK_OPS, reviewHome } from './controller.ts';
import {
  seasonNow,
  routinesOf,
  seasonal,
  templateOf,
  cultureOf,
  headSkill,
  horizonOf,
  ORDER_LEAST,
  chosenTargets,
  goodTargets,
  begin,
  reviewTargets,
  projectWood,
  setOrder,
} from './seasonal.ts';
import { founded, actorFor, editWhy, editRoutine } from './routines.ts';
import { reviewAfter, cadence, nextSlot, enqueue, dequeue } from './plandays.ts';
import type { PartyKind } from './party.ts';
// made, reviewed (its seasonal plan and targets, sim/seasonal; its rotation and sowing; its land step; the seed it holds back; a
// village's routines' steps, sim/routines) and dropped; and the head's choices of its plan, each through a verb of sim/commands

const SEED_CROP = 'barley',
  SEED = Stores.grainGood(SEED_CROP),
  OTHER_CROPS = Stores.CROP_LIST.filter((k) => k !== SEED_CROP);

const { projectsOf } = Projects;

const { targetOf } = Steps;
// @state plan.counted: written here (see plan.tiles)
// @state st.plans: {households: Map of household id to plan, villages: Map of village id to plan, pawns and stepSeq (sim/steps),
//   due: the due-queue, short: the morning's short of hands (sim/day), projects and projectSeq: the project plans (sim/projects, VB-123)}; a standing plan is
//   {holder: {type: 'household' | 'village', id}, kind: 'standing', nextReview (game hours: its next planning day's review), last (the day
//   of its last review), woke (the day of its last review woken by a store), replan (its
//   head edited its tasks: reviewed at the next review hour, its day allotted anew; sim/controller), dirty (sim/stores: a store crossed a target since the last
//   review), reserved, reasons (sim/stores' reservations)}, and a
//   household's also {season (sim/seasonal), tiles, counted}. One standing plan per undissolved household and per village; a dissolved household's plan
//   is dropped with it, so the maps hold only live holders (Rules for cost, 1). Its review asks each kind where it is available for the
//   holder (refreshJobs, sim/jobs) on the holder's planning day, and out of turn when a window closes or a store crosses a target.
// @state plan.tiles: {field, meadow}: the tile the plan names for its next field or meadow in place of the holder's choice, -1 for none;
//   named by the head's verb `tile` (VB-253), used once and cleared by the land step, or cleared there when it no longer passes.
//   plan.counted: the year its herds were last counted for the cull (sim/byre), or null.
// @state plan.chosen (a household's; VB-253): absent until its head first chooses through a verb (the player as head), then {hay (winters),
//   fields, wood (loads), cow (0 or 1), goods ({[made good]: n}, VB-698; absent until one is chosen): the head's targets in place of the
//   template's and the holder's rule's, each null for none;
//   project: 'none' (no project of the household's is begun by its own rule until cleared) or null}. Each lasts until cleared.
//   Written only by the head's verbs (setTarget, holdProject), applied by seasonal and reviewed; cow is read by sim/exchange.
// @state plan.build (a household's; VB-332): its building step, {tile, kind 'pick' | 'quarry' | null} (where its stone comes from; -1 and
//   null for nowhere in reach) while it means to raise its house onto stone, else null or absent; set at each review (sim/building's buildStep).
const mapOf = (st: State, type: string) => (type === 'household' ? st.plans.households : st.plans.villages);
// Whether a standing plan is a household's (the other is a village's).
const isHouseholdPlan = (plan: HouseholdPlan | VillagePlan): plan is HouseholdPlan => plan.holder.type === 'household';
// A household's targets, seasonal plan, tiles, cull record and reservation of seed, at its plan's making and at the load of a save
// without them.
function household(st: State, plan: HouseholdPlan) {
  const hh = st.households[plan.holder.id];
  begin(st, plan, hh);
  plan.tiles = { field: -1, meadow: -1 };
  plan.counted = null;
  reserveSeed(st, hh, plan);
  // the timber its buildings count on (sim/wood timberKept, which the stores follow): no cutting or sale takes it (Kim, 17 Dec 2026)
  if (plan.reasons[WALLS] !== 'walls') Stores.reserve(st, hh, plan, WALLS, 0, 'walls');
  if (plan.reasons[CUT] !== 'cut') Stores.reserve(st, hh, plan, CUT, 0, 'cut'); // and what its cutting will cut
}
const WALLS = 'timber:walls',
  CUT = 'timber:cut';
// The seed a household's plan holds back (VB-350; design.md, Seed, The reserve): of each crop of its farm's rotation, for the fields
// that sow it next (sim/hunger's seedNeed, which the stores follow between reviews); a crop it no longer sows is no longer held back.
function reserveSeed(st: State, hh: Household, plan: HouseholdPlan) {
  const f = hh.farmstead === null ? null : st.farmsteads[hh.farmstead],
    R = f && f.fields.length ? farmCourses(f.fields) : [];
  Stores.reserve(st, hh, plan, SEED, f ? seedNeed(st, hh, SEED_CROP) : 0, 'seed');
  for (const k of OTHER_CROPS) {
    const g = Stores.grainGood(k);
    if (R.includes(k) || (f && f.keeps && f.keeps.includes(k)))
      Stores.reserve(st, hh, plan, g, seedNeed(st, hh, k), 'seed');
    else if (plan.reasons[g] === 'seed') Stores.release(st, hh, plan, g, 'seed');
  }
}
// A holder's standing plan, made when the household is founded or the village is (and for every holder at seed and load). Its first
// review is at the next review hour, whatever its planning day.
function makePlan(st: State, type: PartyKind, id: number) {
  const base = Steps.record(
    {
      holder: { type, id },
      kind: 'standing',
      nextReview: reviewAfter(Math.floor(st.tick / TICKS) - 1),
      last: null,
      woke: null,
      replan: false,
      dirty: false,
      reserved: {},
      reasons: {},
      reviewed: null,
    },
    type,
    id,
  ); // its record of steps (VB-1752)
  if (type === 'household') {
    const plan: HouseholdPlan = { ...base, tiles: { field: -1, meadow: -1 }, ...HOUSEHOLD_EMPTY };
    st.plans.households.set(id, plan);
    for (const p of projectsOf(st, type, id)) Steps.link(st, p); // projects made before it (a settler's cottage)
    household(st, plan);
    enqueue(st, id);
    return plan;
  }
  const plan: VillagePlan = { ...base, routinesBy: '', routinesYear: 0, ...VILLAGE_EMPTY }; // routines set at once
  st.plans.villages.set(id, plan);
  for (const p of projectsOf(st, type, id)) Steps.link(st, p);
  founded(st, plan);
  return plan;
}
// The fields of a plan empty until first written (each described where it is written: @state plan.<field>); a household's head stays
// absent until first drawn (sim/seasonal newHead).
const HOUSEHOLD_EMPTY = {
  season: null,
  counted: null,
  levies: null,
  tally: null,
  day: null,
  build: null,
  budget: null,
  fit: null,
  outlook: null,
  thought: null,
  looked: null,
  weighed: null,
  grants: null,
  placed: null,
  bought: null,
  want: null,
  buy: null,
  sold: 0,
  aim: null,
  chosen: null,
  idea: null,
};
const VILLAGE_EMPTY = {
  looked: null,
  proposed: null,
  lotsAt: null,
  lotsOf: null,
  lotsHad: null,
  routineLeft: null,
  lotsRule: null,
  churchRule: null,
};
// A dissolved household's plan goes with it, its reservations with the plan, and its entries leave the due-queue.
function dropPlan(st: State, type: PartyKind, id: number) {
  mapOf(st, type).delete(id);
  dropAll(st, type, id); // its project plans with it
  if (type === 'household') dequeue(st, id);
}
// The standing plan of holder {type, id}, undefined for none (a dissolved household's).
function planOf(st: State, type: 'household', id: number): HouseholdPlan | undefined;
function planOf(st: State, type: 'village', id: number): VillagePlan | undefined;
function planOf(st: State, type: PartyKind, id: number): HouseholdPlan | VillagePlan | undefined;
function planOf(st: State, type: PartyKind, id: number) {
  return type === 'household' ? st.plans.households.get(id) : st.plans.villages.get(id);
}
// The plans of every live holder, at seed, and at the load of a save made before plans (VB-258).
// The plans of a new state, before any holder's: empty.
const emptyPlans = (): Plans => ({
  households: new Map(),
  villages: new Map(),
  pawns: new Map(),
  due: [],
  short: [],
  projects: Projects.emptyProjects(),
  projectSeq: 0,
  stepSeq: 0,
});
function seedPlans(st: State) {
  st.plans = emptyPlans();
  if (!st.liveHouseholds) throw new Error('seedPlans: st.liveHouseholds is missing');
  for (const id of st.liveHouseholds) makePlan(st, 'household', id);
  for (const v of st.villages) makePlan(st, 'village', v.id);
}
VB.counter(
  'planReview',
  "Plans reviewed: on each holder's planning day, when a window closes or a store crosses a target (sim/plans; VB-258, VB-249)",
);
// A plan reviewed now, for `why` (reviewWhy), a household's or a village's alike (one review for every body, Kim 14 Dec 2026): on its
// planning day its next is set by its cadence; a review out of turn leaves it. The flag of a store is cleared. Then its body's stages run
// (VB.reviewStage), each declared by its owner: a household's head's own part first (headStage), a village's alderman's (sim/routines).
function reviewed(st: State, plan: HouseholdPlan | VillagePlan, c: Cal, why = 'day') {
  const hour = c.day * DAY + c.hour;
  VB.count.planReview++;
  if (hour >= plan.nextReview) plan.nextReview = nextSlot(plan, cadence(st, plan), hour);
  plan.last = c.day;
  plan.reviewed = hour;
  if (why === 'store') plan.woke = c.day;
  plan.dirty = false; // lint-allow: owner the review has read the stores whose crossing sim/stores flagged
  plan.replan = false; // lint-allow: owner the review has read the tasks the head edited (sim/controller)
  // its stages (VB.reviewStage), for its body: a household's head's (its land, targets and stores first, headStage below), a village's
  // alderman's (sim/routines), acting when at home and planned
  const actor = isHouseholdPlan(plan)
    ? st.households[plan.holder.id].holder
    : actorFor(st, st.villages[plan.holder.id]);
  VB.runReviewStages(st, { plan, c, why: why as VB.ReviewWhy, actor });
}
// A household's review, its head's own part, before the other stages: its seasonal plan made in a season's first review, its rotation
// and what it sows where, its targets, a field let go after the harvest, its herds counted, its seed reserved, a cow wanted, timber or
// firewood bought, the building step.
function headStage(st: State, plan: HouseholdPlan, c: Cal, why: string, rethinks: boolean) {
  const hh = st.households[plan.holder.id];
  if (!seasonNow(plan, c)) seasonal(st, plan, c);
  const f = hh.farmstead === null ? null : st.farmsteads[hh.farmstead];
  const own = f && f.household === hh.id,
    H = plan.head ? { skill: headSkill(st, hh.id), pawn: plan.head.pawn } : null, // its foresight (VB-351)
    turn = own ? rotationChoice(st, f, hh, c, H) : null, // the rotation it holds (VB-350), by its rule
    actor = hh.holder, // a household acts through its head (VB-2130)
    byHand = Steps.byHand(st, hh.id);
  // a household planned by hand does only what its plan holds (Kim, 10 and 15 Dec): its rule's choice, the rotation first, else what it
  // sows where, is kept as an idea for the player to take (the field's panel), never carried out
  if (byHand) {
    const act = own && !turn ? fieldsChoice(st, f, hh, c, H) : null;
    plan.idea = turn
      ? { verb: 'rotation', args: { rotation: turn.to } }
      : act
        ? { verb: act.verb, args: { ...act.args } }
        : null;
  } else {
    plan.idea = null;
    if (turn)
      issue(st, {
        actor,
        verb: 'rotation',
        target: hh.id,
        args: { rotation: turn.to, short: turn.short },
        source: 'pawn',
      }); // through the verb the played head has (VB-355)
    const act = own ? fieldsChoice(st, f, hh, c, H) : null; // what it sows where (VB-351)
    if (act) issue(st, { actor, verb: act.verb, target: hh.id, args: act.args, source: 'pawn' });
  }
  if (rethinks) reviewTargets(st, plan, hh, c);
  else projectWood(st, plan, c); // the year's targets stand until the head thinks the year over (sim/surprise)
  // a field its other sources free is let go, on its planning day after the harvest (VB-768), through the head's verb; planned by hand it
  // keeps every field until the player lets one go
  const gone = own && !byHand && why === 'day' && c.season === 3 ? fieldToLetGo(st, plan, f, hh, c) : null;
  // spare land is let (Kim, 14 Dec 2026: proposed as a tenancy, sim/tenancy, before it is given back to the village for nothing)
  let proposed = false;
  if (gone) emit(st, 'fieldSpare', { household: hh.id, field: gone, proposed: () => (proposed = true) });
  if (gone && !proposed)
    issue(st, { actor, verb: 'letField', target: hh.id, args: { field: gone.id }, source: 'pawn' });
  if (c.doy >= HERD.countDay && plan.counted !== c.year && hh.herds.length) plan.counted = c.year;
  reserveSeed(st, hh, plan);
  reviewWant(st, plan, hh, why); // a cow wanted (VB-390): plan.want, sim/exchange's
  reviewBuy(st, plan, hh, why); // timber or firewood bought at a neighbour's woodpile: plan.buy, sim/woodsale's
  plan.build = buildStep(st, plan, hh); // the building step (VB-332): open while the house is to be raised onto stone, and where its stone comes from
}
// @state plan.idea (a household's standing plan): null, or {verb ('rotation', 'courses', 'sowOutOfTurn'), args}: what its head's rule
//   would do with the farm's fields at its last review while the household is planned by hand (sim/steps byHand); the page offers it
//   to the player, who takes it through the same verb. Null whenever the rule acts itself. Written only by headStage.
// On load (sim/saves): a plan saved before the idea has none
function ideaLoaded(st: State) {
  for (const plan of st.plans.households.values()) plan.idea ??= null;
}
VB.migration(131, ideaLoaded);
VB.reviewStage({
  at: 5,
  owner: 'sim/plans',
  note: "the head's land and stores: seasonal plan, rotation, sowing, targets, a field let go, seed, a cow, wood bought, the house",
  run: (st, { plan, c, why, due }) => headStage(st, plan, c, why, !!due?.rethink),
});
// The land projects by what they make: why a tile will not do, the holder's own pick of one (-1: none), and its beginning.
const LAND = {
  field: { why: fieldWhy, pick: pickField, begin: beginField },
  meadow: { why: meadowWhy, pick: pickMeadow, begin: beginMeadow },
};
type Land = keyof typeof LAND;
const isLand = (what: unknown): what is Land => what === 'field' || what === 'meadow';
// The land step (at each review of a household's plan): a new field while the household has fewer than the plan's target, else a hay
// meadow while it is short of one; none while its head holds off projects (VB-253; sim/projects' heldOff: also the played head with
// automatic behaviour off, VB-1651). The tile is the one the plan names, while it still
// passes the verb's check (cleared when it no longer does), else the holder's choice (pickField, pickMeadow); the field or meadow is
// begun through the head's verb `project`, the holder's rule as the player's (source 'pawn'; VB-253). `built`: the houses and greens,
// once for every farm's look (sim/fields, builtTiles).
function landStep(st: State, plan: HouseholdPlan | VillagePlan, f: Farmstead, hh: Household, built: Set<number>) {
  if (!isHouseholdPlan(plan)) throw new Error(`the land step of a ${plan.holder.type}'s plan: a household's only`);
  if (!Projects.heldOff(st, hh.id)) {
    // the head's prudence, its own choice and not a refusal (VB-1668): it begins a field or a meadow only with no large project under way
    if (!Projects.ownOf(st, hh.id) && f.fields.length < targetOf(plan, 'fields').level)
      landBy(st, plan, f, hh, 'field', built);
    if (!Projects.ownOf(st, hh.id) && (wantsMeadow(st, f, hh) || wantsCowMeadow(st, f, hh)))
      landBy(st, plan, f, hh, 'meadow', built);
  }
  reserveSeed(st, hh, plan); // a project begun holds its seed from now
}
// The holder's rule for the land project `what`: the plan's named tile, or its own pick, begun through the verb.
function landBy(st: State, plan: HouseholdPlan, f: Farmstead, hh: Household, what: Land, built: Set<number>) {
  let tile = plan.tiles[what];
  if (tile >= 0 && LAND[what].why(st, f, hh, tile, built)) tile = plan.tiles[what] = -1;
  if (tile < 0) tile = LAND[what].pick(st, f, hh, built);
  if (tile < 0) return;
  if (hh.holder === null) return; // a household acts through its head (VB-2130)
  issue(st, { actor: hh.holder, verb: 'project', target: hh.id, args: { what, tile }, source: 'pawn' });
}
// ---- the player as head (VB-253; design.md section 7, The player as head; section 15, Parity of command) ----
// The head's choices of its plan, each the act of a verb of sim/commands (setTarget, nameTile, setOrder, holdProject, beginLand,
// giveUp), which checks it first: a target, the tile of the next field or meadow, the order of the season's routines, the project.
// A target's bounds, [least, most], for the household's plan now: hay 0 to 3 winters' need, fields 0 to what its hands can till, the
// woodpile 0 to twice the winter's goal, a cow 0 (none wanted) or 1 (wanted while it holds a meadow and has no cattle).
const HAY_MOST = 3;
// A made good's (VB-698): 0 to its need and what the place and the hands allow beyond it (sim/targets).
function targetBounds(st: State, plan: HouseholdPlan, store: string) {
  if (Targets.isMade(store)) return Targets.bounds(st, st.households[plan.holder.id], store);
  if (store === 'hay') return [0, HAY_MOST];
  if (store === 'fields') return [0, targetOf(plan, 'fields').workable];
  if (store === 'wood') return [0, 2 * st.ECON.woodWinter];
  if (store === 'cow') return [0, 1];
  return null;
}
// Why n may not be the target of `store` in household id's plan, or null (n null: the choice cleared, the holder's rule again).
function targetWhy(st: State, id: number, store: string, n: number | null) {
  const plan = st.plans.households.get(id),
    b = plan && targetBounds(st, plan, store);
  if (!b) return `there is no target ${store}`;
  if (n === null) return null;
  if (!Number.isFinite(n) || n < b[0] || n > b[1]) return `${store} must be from ${b[0]} to ${b[1]}`;
  const whole = store === 'fields' || store === 'cow' || (Targets.isMade(store) && Targets.madeOf(store).whole);
  return whole && !Number.isInteger(n) ? `${store} must be a whole number` : null;
}
const choices = (plan: HouseholdPlan) =>
  plan.chosen || (plan.chosen = { hay: null, fields: null, wood: null, cow: null, project: null });
// The target of `store` becomes n (null: the template's and the holder's rule's again, from the next season's plan or review; a made
// good's at once).
function setTarget(st: State, id: number, store: string, n: number | null) {
  const plan = Steps.householdPlan(st, id),
    C = choices(plan);
  if (Targets.isMade(store)) {
    (C.goods || (C.goods = {}))[store] = n;
    goodTargets(st, plan, st.households[id]);
    return;
  }
  C[store] = n;
  chosenTargets(plan);
}
// The tile of the next field or meadow (`what`) becomes `tile`, or none (-1): the land step takes it when the household wants one.
function nameTile(st: State, id: number, what: string, tile: number) {
  const plan = Steps.householdPlan(st, id);
  plan.tiles[what] = tile;
}
// Why `steps` may not be the order of household id's routines this season, or null: the same routines as its seasonal plan's, each once.
function orderWhy(st: State, id: number, steps: unknown) {
  const plan = st.plans.households.get(id),
    R = plan && plan.season ? routinesOf(plan) : null;
  if (!R) return `the household has no seasonal plan`;
  if (!Array.isArray(steps) || steps.length !== R.length || new Set(steps).size !== steps.length)
    return `the order must name each of the season's ${R.length} routines once`;
  for (const k of steps) if (!R.includes(k)) return `${k} is not a routine of the season`;
  return null;
}
// The head holds off projects (on true) or lets its rule take them again (false).
function holdProject(st: State, id: number, on: boolean) {
  choices(Steps.householdPlan(st, id)).project = on ? 'none' : null;
}
// Why household hh may not begin the land project `what` on `tile` now, or null: a farm of its own, no project of the household's at
// the tile, and the tile's check (fieldWhy, meadowWhy: claims, reach, the farm's block). For every head, beside any other project
// (VB-1651, VB-1668): whether a head begins one beside another is its own rule's (the land step).
function landWhy(st: State, hh: Household, what: Land, tile: number) {
  const f = hh.farmstead === null ? null : st.farmsteads[hh.farmstead];
  if (!f || f.household !== hh.id) return `the household has no farm of its own`;
  for (const q of projectsOf(st, 'household', hh.id))
    if (q.steps.some((x: PlanStep) => x.place === tile))
      return `a ${q.what} of the household's is under way at ${tile}`;
  return LAND[what].why(st, f, hh, tile);
}
// The new field or meadow begun on `tile` (sim/fields' beginField, sim/meadows' beginMeadow: staked, or a stake contested), its project
// plan made (marked `side` by makeProject when begun beside another of its kinds, VB-1668); the plan's named tile used. Nothing is
// begun when a contest is lost.
function beginLand(st: State, hh: Household, what: Land, tile: number) {
  const f = st.farmsteads[hh.farmstead],
    p = LAND[what].begin(st, f, hh, tile);
  if (!p) return;
  makeProject(st, 'household', hh.id, p);
  const plan = Steps.householdPlan(st, hh.id);
  if (plan.tiles[what] === tile) plan.tiles[what] = -1;
  reviewHome(st, hh.id);
}
// The household's project under way given up by its head, and told; the stake it worked under is dropped with it (sim/claims: a stake
// is its household's project, sim/stakes), and the ground stays as the work left it.
function giveUp(st: State, hh: Household, plan: ProjectPlan) {
  const [text, at] = dropWords(st, plan, 'its head chose to');
  for (const s of plan.steps) if (s.stake && s.place !== undefined) M_sim_claims.dropClaim(st, s.place, plan.holder);
  dropProject(st, plan, text, at);
}
// What the head may choose, for the page (VB-256): the targets now (the head's, by its foresight and bias: VB-254), the custom's (its
// culture's template, unbiased; the fields its household's food asks), the head's own choices, their bounds, the named tiles, the
// season's order and the project under way (the large one, ownOf; `projects` every large one, VB-1651, VB-1668: side by side, each
// {id, what, step, tile}) and the small constructions beside it (VB-1414); the head's skill
// and horizon; or null for a household with no plan. Plain data, a copy.
function headView(st: State, id: number) {
  const plan = st.plans.households.get(id);
  if (!plan || !plan.season) return null;
  const F = targetOf(plan, 'fields'),
    C = plan.chosen || {},
    p = Projects.ownOf(st, id),
    c = cal(st.t),
    hh = st.households[id],
    M = templateOf(st, cultureOf(st, hh), c),
    skill = headSkill(st, id);
  const target = (store: string, now: number, custom: number | null) => ({
    now,
    custom,
    chosen: C[store] ?? null,
    bounds: targetBounds(st, plan, store),
  });
  // the custom's fields beside the head's: both capped at what the hands can till; the head's bias is applied before that cap (VB-485),
  // so the two differ only where the bias moves the fields under it
  const wanted = hh.farmstead === null ? 0 : fieldsWanted(st, hh, F.workable);
  const targets = {
      hay: target('hay', targetOf(plan, 'hay').level, M.hayWinters),
      // what the head counts on besides its fields, by source (VB-768: its own estimate, sim/yields' trusted), rations a year
      fields: { ...target('fields', F.level, wanted), counts: hh.farmstead === null ? [] : countsOn(st, hh) },
      wood: target('wood', targetOf(plan, 'wood').seasons[c.season], M.wood[c.season]),
      cow: target('cow', plan.want ? 1 : 0, null),
    },
    goods = Targets.view(st, hh, C.goods, plan.placed && plan.placed.goods);
  return {
    targets,
    goods,
    // the same targets as orders by need, in their tiers (Kim, 3 Dec; sim/targets ordersView)
    // what the household's plans reserve beside (the seed's reservation is the seed's order itself)
    needs: Targets.ordersView(targets, goods, (store) => (store === 'seed' ? 0 : Stores.reserved(st, hh, store))),
    head: plan.head
      ? { pawn: plan.head.pawn, skill, horizon: horizonOf(skill), keepsOrder: skill >= ORDER_LEAST }
      : null,
    tiles: { ...plan.tiles },
    order: routinesOf(plan),
    orderBy: plan.season.some((s) => s.what.routine && s.author === 'pawn') ? 'head' : 'template',
    project: p ? { id: p.id, what: p.what, step: p.steps[p.open].kind } : null,
    projects: Projects.projectsOf(st, 'household', id)
      .filter((q: ProjectPlan) => q.what !== 'cottage' && !q.small)
      .map((q: ProjectPlan) => ({ id: q.id, what: q.what, step: q.steps[q.open].kind, tile: q.steps[q.open].place })),
    small: Projects.projectsOf(st, 'household', id)
      .filter((q: ProjectPlan) => q.small)
      .map((q: ProjectPlan) => ({ id: q.id, what: q.what, step: q.steps[q.open].kind, tile: q.steps[q.open].place })),
    heldOff: C.project === 'none',
  };
}
// The rations a year the head counts on from each source besides its fields, the largest first, those of a ration or more (VB-768).
function countsOn(st: State, hh: Household) {
  const by = trusted(st, hh).by;
  return Object.keys(by)
    .filter((s) => by[s] >= 1)
    .sort((a, b) => by[b] - by[a])
    .map((source) => ({ source, rations: Math.round(by[source]) }));
}
// The head of household c.target, or why the actor is not: a living pawn that holds it, or {household} for a household with no holder
// (its own rule); the household has a standing plan (VB-253).
function heads(st: State, c: Command | OpCmd) {
  const id = c.target;
  if (!home(st, id) || !st.plans.households.has(id)) return `there is no household ${id} with a plan`;
  const hh = st.households[id];
  if (!Number.isInteger(c.actor)) return `only the head of the household changes its plan`;
  return (
    notLivingWhy(st, c.actor) ||
    (hh.holder !== c.actor ? `pawn ${c.actor} is not the head of the household: only its head changes its plan` : null)
  );
}
const farmOf = (st: State, c: Command | OpCmd) => {
  const hh = st.households[c.target];
  return hh.farmstead !== null && st.farmsteads[hh.farmstead].household === hh.id
    ? null
    : `the household has no farm of its own`;
};
// The tile a land project `what` is begun on: args.tile, else the tile the plan names, else the holder's own pick (-1: none).
function landTile(st: State, hh: Household, what: Land, args: VerbArgs['project']) {
  if (Number.isInteger(args.tile)) return args.tile;
  const named = Steps.householdPlan(st, hh.id).tiles[what];
  if (named >= 0) return named;
  return LAND[what].pick(st, st.farmsteads[hh.farmstead], hh);
}
// ---- the head's plan (VB-253; design.md section 7, The player as head; section 15, Parity of command): household `target`'s head
// chooses, the player in it (source 'player') or its own rule (source 'pawn'; the actor {household} for a household with no holder), and
// the same check binds both. A target or the hold on projects lasts until cleared, a tile until it is used, an order until the season's
// plan is made again ----
// target({store, n}): the plan's target of `store` becomes n, within its bounds (sim/plans' targetBounds: hay 0 to 3 winters, fields 0
// to what the hands can till, wood 0 to twice the winter's goal, cow 0 or 1); n null clears it, and the holder's rule sets it again
// ---- the verb `plan` (VB-1754; design.md section 7, The player's plan; docs/plans/four-scales/README.md, 3.6): the agent of a body
// writes steps of the body's plan, checked by the actor's position, never by whether it is played: any pawn its own (target {kind:
// 'pawn', id}: its routine, sleeping hours and ordered or dated tasks, the ops of sim/controller's PLAN_OPS), the head of a household
// the household's ({type: 'household', id}: the ops below, and sim/day's dayOrder by planOp). args {op, ...the op's own}. The verbs
// target, tile, order, project and dayOrder are its facades (planFacade), as Sim.plan(st, pawn, op, args) is (sim/player) ----
// A household's tasks (add, remove, move, keep, hand, date: sim/controller's, on the household's own; Kim, 3 Dec) beside the ops below.
// A village's (Kim, 14 Dec 2026: the played alderman edits the village plan by hand): routine({routine, on}) adds or drops a routine
// step of its year (sim/routines editWhy, editRoutine), by its alderman.
const VILLAGE_OPS: Record<string, PlanOp> = {
  routine: {
    check: (st: State, c) => editWhy(st, c.actor, c.target, c.args && c.args.routine, c.args && c.args.on),
    run: (st: State, c) => editRoutine(st, c.actor, c.target, c.args.routine, c.args.on),
  },
};
const OPS: Record<string, Record<string, PlanOp>> = {
  pawn: { ...PLAN_OPS },
  household: { ...HOUSEHOLD_TASK_OPS },
  village: VILLAGE_OPS,
};
// Op `op` of the plans of bodies of `kind`: {check(st, c), run(st, c)}, c with the body's id as its target and the op's own args.
// At load (sim/day's dayOrder).
const planOp = (kind: string, op: string, spec: PlanOp) => (OPS[kind][op] = spec);
// The op as it stands, for an op made of others (sim/laying's lay).
const opOf = (kind: string, op: string) => OPS[kind][op];
// The command an op is given: the body's id its target, its own args.
const opCmd = (c: CommandOf<'plan'>) => {
  const { op, ...args } = c.args;
  return { actor: c.actor, verb: op, target: c.target.id, args, source: c.source };
};
function bodyWhy(st: State, c: CommandOf<'plan'>) {
  const b = c.target;
  if (!b || !OPS[b.type] || !Number.isInteger(b.id))
    return "a plan is a pawn's, a household's or a village's: {type, id}";
  if (!c.args || !OPS[b.type][c.args.op]) return `there is no plan op ${c.args && c.args.op}`;
  if (b.type === 'household') return heads(st, opCmd(c));
  if (b.type === 'village') return null; // its op's check asks for the alderman (sim/routines editWhy)
  if (!st.pawns[b.id]) return `there is no pawn ${b.id}`;
  return c.actor !== b.id ? `pawn ${c.actor} plans its own plan only, not pawn ${b.id}'s` : notLivingWhy(st, b.id);
}
const planVerb = (household: Record<string, PlanOp>) => {
  Object.assign(OPS.household, household);
  return {
    check: (st: State, c: CommandOf<'plan'>) => bodyWhy(st, c) || OPS[c.target.type][c.args.op].check(st, opCmd(c)),
    run: (st: State, c: CommandOf<'plan'>) => {
      const out = OPS[c.target.type][c.args.op].run(st, opCmd(c));
      if (c.source === 'player' && c.target.type === 'village') villageReplan(st, c.target.id);
      else if (c.source === 'player' && EDITS.includes(c.args.op)) replan(st, c.actor);
      return out;
    },
  };
};
// The player edited a plan (Kim, 11 Dec: no member looks for work outside the plan): the plan of the actor's household is reviewed at the
// next review hour and its day allotted anew (sim/jobs), so that what the edit asks is posted and given to its hands within the hour.
// The ops that edit the work a plan holds (its tasks and routine; not its sleeping hours).
const EDITS = ['add', 'remove', 'move', 'keep', 'hand', 'date', 'lay', 'cut', 'routine'];
// Whether the player edited plan's work since its last review (replan): it is reviewed at the next review hour (sim/jobs).
const edited = (plan: HouseholdPlan | VillagePlan) => plan.replan;
// A village's plan edited by its alderman by hand: reviewed at the next review hour, its routines' work posted or taken down then.
function villageReplan(st: State, vid: number) {
  const plan = st.plans.villages.get(vid);
  if (plan) plan.replan = true;
}
declare module './events.ts' {
  interface EventData {
    planEdited: { household: number }; // the player edited its household's plan's work (replan): sim/jobs reviews it at once
    fieldSpare: { household: number; field: Field; proposed: () => void }; // a field the head would let go: sim/tenancy may propose it let
  }
}
function replan(st: State, id: number) {
  const hid = st.pawns[id] ? st.pawns[id].household : null,
    plan = hid === null ? undefined : st.plans.households.get(hid);
  if (!plan || hid === null) return;
  plan.replan = true;
  emit(st, 'planEdited', { household: hid }); // reviewed at once (sim/jobs)
}
on('goalSet', 'sim/plans', (st: State, { actor }) => replan(st, actor));
// A household's verb `op` as a facade of the verb plan: target the household, args the op's own.
const asPlan = (c: Command, op: string) => ({
  ...c,
  verb: 'plan',
  target: { type: 'household', id: c.target },
  args: { ...(c.args || {}), op },
});
const planFacade = (op: string, name: string, does: string) => ({
  name,
  does,
  check: (st: State, c: Command) => VERBS.plan.check(st, asPlan(c, op)),
  run: (st: State, c: Command) => VERBS.plan.run(st, asPlan(c, op)),
});
const making = (what: string) => makingOf(what) || `there is no project ${what}`;
// The arguments of this module's verbs (sim/commands), declared beside their handlers: rows of src/types.ts's VerbArgs.
declare module '../types.ts' {
  interface VerbArgs {
    courses: { a?: any; b?: any };
    cropPlan: {
      fields: { tile: number; courses: string[]; bare?: boolean[]; clear?: { year: number; season: number } | null }[];
    };
    dropProject: { hold?: any; id?: any };
    letField: { field?: any };
    plan: { n?: any; op?: any; steps?: any; store?: any; tile?: any; what?: any; routine?: any; on?: any };
    rotation: { rotation?: any; short?: any };
    sowOutOfTurn: { crop?: any; tile?: any };
  }
}
register('plan', {
  name: 'Plan',
  does: "Change the household's plan: a target, a tile, the order, a project.",
  ...planVerb({
    target: {
      check: (st: State, c) =>
        heads(st, c) ||
        (!c.args || c.args.n === undefined
          ? 'a target names n, or null to clear it'
          : targetWhy(st, c.target, c.args.store, c.args.n)),
      run: (st: State, c) => setTarget(st, c.target, c.args.store, c.args.n),
    },
    // tile({what, tile}): the tile of the next field or meadow (what) becomes `tile`, under the checks of the holder's own choice (sim/fields'
    // fieldWhy, sim/meadows' meadowWhy: claims, reach, the farm's block); tile null or -1 clears it
    tile: {
      check: (st: State, c) => {
        const why = heads(st, c) || farmOf(st, c),
          what = c.args && c.args.what;
        if (why) return why;
        if (!isLand(what)) return `there is no land project ${what}`;
        if (c.args.tile === null || c.args.tile === -1) return null;
        const hh = st.households[c.target];
        return LAND[what].why(st, st.farmsteads[hh.farmstead], hh, c.args.tile);
      },
      run: (st: State, c) => nameTile(st, c.target, c.args.what, c.args.tile === null ? -1 : c.args.tile),
    },
    // order({steps}): the season's routines in this order (the seasonal plan's, each once), until the next season's plan
    order: {
      check: (st: State, c) => heads(st, c) || orderWhy(st, c.target, c.args && c.args.steps),
      run: (st: State, c) => setOrder(st, c.target, c.args.steps),
    },
    // project({what, tile, ...}): begin a new field or meadow (what) now, on `tile`, else the tile the plan names, else the holder's own pick;
    // beside any other project, one a tile (VB-1651, VB-1668), and under the tile's checks. The land step is the holder's rule for it (sim/plans, source
    // 'pawn'). what 'none': the head holds off projects (its rule begins none: the land step, its yearly look at a boat, a cart, a tar pit,
    // its menu); null clears that. Any other what is a making of sim/makings (VB-678: a boat, a cart, a tar pit, a barn, a farm for the heir
    // with args.heir), under that making's one check, the same for every head, played or not; its plan is made here.
    project: {
      check: (st: State, c) => {
        const what = c.args && c.args.what,
          why = heads(st, c);
        if (why || what === 'none' || what === null) return why;
        const bad = farmOf(st, c);
        if (bad) return bad;
        const hh = st.households[c.target];
        if (!isLand(what)) {
          const M = making(what);
          return typeof M === 'string' ? M : M.why(st, hh, st.farmsteads[hh.farmstead], c.args);
        }
        const tile = landTile(st, hh, what, c.args);
        return tile < 0 ? `no tile within reach can be taken in for a ${what}` : landWhy(st, hh, what, tile);
      },
      run: (st: State, c) => {
        const what = c.args.what,
          hh = st.households[c.target];
        if (what === 'none' || what === null) holdProject(st, c.target, what === 'none');
        else if (isLand(what)) beginLand(st, hh, what, landTile(st, hh, what, c.args));
        else beginMaking(st, hh, makingOf(what), c.args);
      },
    },
  }),
});
// the plan's ops as verbs of their own, each with its name and line for the guide
const FACADES = {
  target: ['Set a target', 'Set how much of a good the household aims to keep.'],
  tile: ['Name a tile', 'Name the tile of the next field or meadow.'],
  order: ['Order the routines', "Set the order of the season's routines."],
  project: ['Begin a project', 'Begin a new field, meadow or making now.'],
} as const;
for (const op of ['target', 'tile', 'order', 'project'] as const)
  register(op, planFacade(op, FACADES[op][0], FACADES[op][1]));
// letField({field}) (VB-768): the head lets field `field` (its id) of its farm go, its tile back to the village (sim/fields' letGo): a
// field with no crop, sheaves or task on it (sim/fieldplans' letGoWhy); the same for every head, played or not.
register('letField', {
  name: 'Let a field go',
  does: 'The head lets a field go back to the village.',
  check: (st: State, c) => {
    const why = heads(st, c) || farmOf(st, c);
    if (why) return why;
    const f = st.farmsteads[st.households[c.target].farmstead],
      id = c.args && c.args.field,
      fd = f.fields.find((x) => x.id === id);
    return fd ? letGoWhy(st, f, fd) : `${f.name} has no field ${id}`;
  },
  run: (st: State, c) => {
    const f = st.farmsteads[st.households[c.target].farmstead],
      fd = f.fields.find((x) => x.id === c.args.field);
    if (!fd) throw new Error(`${f.name} has no field ${c.args.field}`);
    letGo(st, f, fd, cal(st.t));
  },
});
// A making begun (the verb project): the plan its module gives, made for the household (a small construction marked so), or begun by
// its module itself (heirFarm's plot, on its event: sim/torp).
function beginMaking(st: State, hh: Household, M: Making | null, args: VerbArgs['project']) {
  if (!M) throw new Error(`there is no making for ${args.what}`);
  const p = M.begin(st, hh, st.farmsteads[hh.farmstead], args);
  const plan =
    p &&
    makeProject(st, 'household', hh.id, M.small ? { ...p, what: args.what, small: true } : { ...p, what: args.what });
  if (plan && M.made) M.made(st, hh, st.farmsteads[hh.farmstead], plan);
  // planned by hand, its work is posted within the hour, so that the head can put it in the plan (VB-2415)
  if (plan) reviewHome(st, hh.id);
}
// The household's project of its own choosing that the verb dropProject gives up: the one of id when given (a field, a meadow, a barn, a
// boat, a cart, a tar pit...; never a settler household's cottage), else its large project (ownOf), else the first small one under way.
function droppable(st: State, hid: number, id: number | undefined) {
  const mine = (p: ProjectPlan) => p.what !== 'cottage' && (id === undefined || p.id === id);
  return (id === undefined && Projects.ownOf(st, hid)) || Projects.projectsOf(st, 'household', hid).find(mine) || null;
}
// dropProject({id, hold}): give up a project of the household's under way (args.id, the plan's id, when given: a field, a meadow, a boat,
// a tar pit, ...; the others under way stand), and with hold, hold off projects as project 'none' does
register('dropProject', {
  name: 'Drop a project',
  does: 'Give up a project under way, or hold off projects.',
  check: (st: State, c) => {
    const why = heads(st, c);
    if (why) return why;
    const id = c.args ? c.args.id : undefined;
    return droppable(st, c.target, id)
      ? null
      : id === undefined
        ? `the household has no project under way`
        : `the household has no project ${id} under way`;
  },
  run: (st: State, c) => {
    const plan = droppable(st, c.target, c.args ? c.args.id : undefined);
    if (plan) giveUp(st, st.households[c.target], plan);
    if (c.args && c.args.hold) holdProject(st, c.target, true);
  },
});
// rotation({rotation, hold, short}): the household's farm takes the rotation, any of the rules it has seed for, its fields staggered
// anew (VB-355; sim/fields' takeRotation, its checks rotationWhy: the seed of every crop of it, and no field under a crop it has
// not). hold: the head keeps it against the village's usual one; rotation null gives the choosing back to its rule, which reaches
// this verb with source 'pawn' (sim/plans; short: the crop whose seed ran out, when it falls back).
register('rotation', {
  name: 'Choose a rotation',
  does: "The head takes a rotation for the farm's fields.",
  check: (st: State, c) => {
    const why = heads(st, c) || farmOf(st, c);
    if (why || !c.args || !('rotation' in c.args)) return why || 'a rotation is named';
    const hh = st.households[c.target];
    return rotationWhy(st, st.farmsteads[hh.farmstead], hh, c.args.rotation);
  },
  run: (st: State, c) => {
    const hh = st.households[c.target];
    takeRotation(st, st.farmsteads[hh.farmstead], hh, c.args.rotation, c.args);
  },
});
// cropPlan({fields: [{tile, courses}]}): each field of the household's farm goes through courses of its own, one to five years from this one
// and then again (Kim, 30 Dec 2026; sim/courses layCrops, its checks cropPlanWhy: every field, as many years on each, what stands stays);
// kept until its head takes a rotation again (the verb rotation).
register('cropPlan', {
  name: 'Lay out the crops',
  does: 'The head says what each field bears, year by year.',
  check: (st: State, c) => {
    const why = heads(st, c) || farmOf(st, c);
    if (why || !c.args) return why || 'the crops are named';
    return cropPlanWhy(st, st.farmsteads[st.households[c.target].farmstead], c.args.fields, cal(st.t));
  },
  run: (st: State, c) => {
    const hh = st.households[c.target];
    layCrops(st, st.farmsteads[hh.farmstead], hh, c.args.fields);
  },
});
// sowOutOfTurn({tile, crop}): the field on `tile` bears `crop` this year in place of its course, and then goes on in its rotation
// (VB-355; sim/fields' outOfTurn, its checks turnWhy: the field free; sown at the crop's next sowing, Kim 15 Dec).
// crop 'fallow' rests it a year; the field's own course puts it back to its turn.
register('sowOutOfTurn', {
  name: 'Sow out of turn',
  does: 'A field bears another crop this year, then goes on in its rotation.',
  check: (st: State, c) => {
    const why = heads(st, c) || farmOf(st, c);
    if (why) return why;
    const hh = st.households[c.target],
      a = c.args || {};
    return turnWhy(st, st.farmsteads[hh.farmstead], hh, a.tile, a.crop, cal(st.t));
  },
  run: (st: State, c) => outOfTurn(st, st.farmsteads[st.households[c.target].farmstead], c.args.tile, c.args.crop),
});
// courses({a, b}): the fields on tiles a and b exchange their courses (VB-351; sim/fields' swapSteps, its checks swapWhy: two free fields
// of the farm at different steps), so that the worn field rests first and fresh land takes the crop
register('courses', {
  name: 'Swap courses',
  does: 'Two fields exchange their places in the rotation.',
  check: (st: State, c) => {
    const why = heads(st, c) || farmOf(st, c);
    if (why) return why;
    const a = c.args || {};
    return swapWhy(st.farmsteads[st.households[c.target].farmstead], a.a, a.b);
  },
  run: (st: State, c) => swapSteps(st, st.farmsteads[st.households[c.target].farmstead], c.args.a, c.args.b),
});
const X_PAGE = ['headView'] as const;
export {
  edited,
  X_PAGE as PAGE,
  planOp,
  opOf,
  emptyPlans,
  planFacade,
  heads,
  makePlan,
  dropPlan,
  planOf,
  seedPlans,
  reviewed,
  landStep,
  setTarget,
  nameTile,
  holdProject,
  beginLand,
  giveUp,
  headView,
};

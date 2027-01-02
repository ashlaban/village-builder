// @sys sim/kinds [agency]: the registry of job kinds: it joins the records each domain module declares (KINDS), builds each role's
import type {
  State,
  Job,
  Agent,
  Pawn,
  Village,
  Farmstead,
  OwnerRef,
  Household,
  PawnTask,
  Task,
  ProjectPlan,
  PlanStep,
} from '../types.ts';
import type { Cal } from './rules.ts';
import type { Goal, MethodDecl } from './methods.ts';
import { onTile } from '../world/grid.ts';
import * as M_sim_methods from './methods.ts';
import { ROLES, STAND_KEYS } from './roles.ts';
import { pawnPlan, householdTasks, villagePlan, holdsRoutine } from './steps.ts';
import { VERBS } from './commands.ts';
import { afterLoad } from './registry.ts';
import { joinJobs, sharedRule, GOALS as TASK_GOALS } from './tasks.ts';
import { landProject, projectsOf, stepFrom } from './projects.ts';
import * as M_sim_fieldwork from './fieldwork.ts';
import * as Fieldwork from './fieldwork.ts';
import { doneOf } from './progress.ts';
import * as Expansion from './expansion.ts';
import * as Commons from './commons.ts';
// ranks, and holds the order in which sim/jobs asks the kinds' rules (ASK). A kind's record lives with its domain (VB-418). It joins
//   the goal kinds likewise (GOALS, VB-1777: a task at a tile carried through several steps, for any pawn) and reads them (goalSteps)

// ---- the rules shared by the kinds a module posts together; each names its jobs' kinds ----
// The village's common fields (VB-100): their kinds, as at a farm's fields, while its meeting chose the routine.
function commonWork(st: State, v: Village, at: number, c: Cal, post: Post) {
  if (holdsRoutine(villagePlan(st, v.id), 'commons')) Commons.work(st, v, c, post, ASK.fieldAt);
}
// What a kind's `available` calls for each job it would post (sim/jobs' put): its key and site, what the job carries, and, for a
// rule shared by kinds, the kind and the owner when not the household's.
export type Post = (key: string, site: number, extra?: Record<string, any>, kind?: string, owner?: OwnerRef) => void;
// A kind's rhythm: how its work is timed in the day, in one record (thread "Review how game systems are registered and called", step 3):
//   every    1: daily work, its hours reserved before anything authored (VB-1755)
//   vital    carried on: a task begun is finished after the end of work; true, or a rule (while the house is cold)
//   evening  begun after work too, until MATCH.day.evening (sim/day eveningCall); true, or a rule
export type Rhythm = {
  every?: number;
  vital?: boolean | ((st: State, j: Job) => boolean);
  evening?: boolean | ((st: State, j: Job) => boolean);
};
export type Amount = number | ((st: State) => number);
// A kind's record (one row of KINDS). Its hooks take the state first. What it carries home and where are its methods' (sim/methods).
export type JobKind = {
  // what the pawn panel says while working (verb), walking there (go) and carrying home (back)
  verb: string;
  go: string;
  back?: string;
  name: string; // the job in the settlers panel
  label: string; // the job in the line that says why a pawn is idle
  anim?: string | null; // the page's work animation
  // where it is done, what it takes and what it gives: names of PLACES and THINGS, below
  at: string[];
  needs: string[];
  gives: string[];
  // how much of a thing one task uses and gives, where that is fixed (Kim, 17 Dec 2026: design 07, The needs graph, Amounts): a number
  // or a reading of the state's constants; a name not in `needs` or `gives` fails at load. Read by sim/ways.
  per?: { needs?: Record<string, Amount>; gives?: Record<string, Amount> };
  hours: number; // work hours to finish
  hands: number; // how many pawns may work one job at once
  type: string; // the type of work, which roles rank (ROLES in sim/roles)
  craft?: string; // whose level speeds a hand, and which its hours practise (SKILLS.crafts, sim/skills)
  field?: boolean; // worked row by row across the tile, at `pace` map units an hour as the page draws it
  pace?: number;
  methods?: MethodDecl[]; // methods and met are joined to the record at load (sim/methods)
  met?(st: State, g: Goal, v?: any): boolean; // whether its goal is met
  // what the work of a method's `work` step does, by the step's op (sim/doing); ends: the task is completed with it (its `done`)
  ops?: Record<
    string,
    { hours?: number; ends?: boolean; run(st: State, j: Job, g: Goal, at: any, a: Agent, cap: number): any }
  >;
  // the hour of the day its work can first fall due: the due-queue (sim/plans) asks it for each household from then, and again each hour
  // while it gives work, so it waits for no review of the plan
  window?: { from: number };
  // the places and the facts its methods name (sim/methods PLACE, {can: NAME})
  places?: Record<string, (st: State, g: Goal, v?: any) => any>;
  can?: Record<string, (st: State, g: Goal, p: any, v: any) => any>;
  stages?: string[]; // a field kind's: the field stages at which it can be available, the only ones it is asked at
  // the goods left lying that it brings home; strayCart: it fetches a free cart for them first where that pays
  strays?: (string | { good: string; look?: string; words?: string; deliver?: (...a: any[]) => unknown })[];
  spot?: (st: State, a: Agent, j: Job) => number[]; // where on the site the pawn stands
  // its weight in a bid (U is MATCH.urgency); absent: read from its worth (sim/fit), else 1
  urgency?: (st: State, j: Job, c: Cal, U: Record<string, number>) => number;
  today?: (st: State, j: Job, c: Cal) => boolean; // whether it is due today whatever its urgency (sim/day dueToday)
  // the goods its work goes into: where neighbours ordered them, it weighs at least what the orders pay (sim/fit)
  orders?: (j: Job) => readonly string[];
  // what an hour of it is worth, in days of survival (sim/value; its urgency is read from it)
  worth?: (st: State, j: Job, c: Cal) => { days: number; hours: number; perHour: number };
  done?: (st: State, j: Job, hh: any, c?: any, aid?: any) => any; // what finishing the work does
  // where it could be done now (VB-208): it calls post for each job. holder is the household (or the village), at the field, farm or
  // village asked about, f the household's farm. sim/jobs' refreshJobs asks the rules in the order of ASK, below
  // a common field's rules are asked with its village as f (sim/commons): method syntax, so the farm kinds' f stays bivariant
  available?(st: State, holder: any, at: any, c: Cal, post: Post, f?: Farmstead | Village): any;
  // whether `available` is asked at all now (sim/tasks guard): the season of its work, what the holder must hold
  when?: (st: State, holder: any, c: Cal) => boolean;
  // its hours for a normal crop, where they go by the crop's size: what a head that does not reckon with the size estimates (sim/estimate)
  norm?(st: State, j: Task): number;
  need?: (...a: any[]) => any; // the loads its job still wants, the most a cart takes up at once (sim/doing cap)
  loads?(st: State, j: Job): number; // the loads still to work, the one under way counted, where it goes on load after load (absent: one)
  // what a job that carries load after load home still has to carry, in TRAVEL's units, and the most a trip takes up (sim/estimate tripsOf)
  carried?(st: State, j: Job): number;
  tripMost?: number;
  rhythm?: Rhythm;
  draw?: (st: State, j: Job) => any; // its site, drawn when it is first posted, in place of the one its rule names
  words?: (st: State, j: Job) => any; // any of the panel's words, read from the state
  // what dt hours of work by pawn a do besides the progress, as the task is reckoned (from: its hours done before)
  worked?: (st: State, j: Job, dt: number, a: Agent | null, from: number) => any;
  // the good made where the work is done, as its work leg ends: returns how much, its load to carry (sim/hand); frac: the share of its
  // hours done
  make?: (st: State, a: Agent, j: Job, frac: number, hh: any) => number;
  rank?: (st: State, p: Pawn, j: Job, stand?: any) => number; // its own rank for pawn p, in place of its role's (sim/fit prioOf)
  project?: boolean; // a stage of a land project: its job ends with the project (sim/jobs)
  strayCart?: boolean;
  together?: boolean; // worked by all together: a bid does not fall for the hands already at it (MATCH.join, sim/fit)
  minAge?: number; // years
  least?: number; // the level of its `craft` (sim/skills) under which a pawn may not take it (sim/eligibility)
  who?: (st: State, j: Partial<Job>) => number | null; // the one pawn that does the task, or null for any who may (sim/eligibility)
  away?: boolean; // the work of a stay its pawn is out on: planned with its journey, so no suggestion where a head plans by hand (sim/jobs)
  accrues?: boolean; // its yield accrues with its hours (fishing, hunting, gathering): cut at its work, it makes the share done
  rate?: number; // watched by the clock, not laboured (the herd): each hand does `rate` hours of it a game hour, whatever its age or tools
  led?: boolean; // its load is an animal led: let go on the road, nothing lies (sim/doing)
};
// Every kind, in the order of the task kinds' declarations (sim/tasks: each module declares its kinds with an order number, beside
// their records): the order is part of saved state (st.plans.due holds an index into the windowed kinds, sim/plans) and of the ranks'
// order. The common fields' rule is this registry's own (above); after it, no job kind may be declared.
sharedRule('sim/kinds', 'village', 40, commonWork);
const KINDS: Record<string, JobKind> = {};
// ---- where a kind is worked, what it takes and what it gives (VB-1124): each kind's record declares `at` (the places of PLACES where its
// work is done), `needs` (the things of THINGS it takes or must find there: a good used up, a tool or a facility) and `gives` (the
// things it makes or brings home), beside its rule, as its name and hours are. The game's guide (page/guide) reads them, and a kind
// added to the game appears there; a name outside these lists fails at load. A thing names the good of the registry (sim/goods) or
// the food of FOODS (sim/goods) it is, where it is one; it says what a thing is, not what it is worth or how much a job gives. ----
const PLACES: Record<string, string> = {
  field: 'a field of the farm',
  meadow: 'a hay meadow',
  land: 'open land beside the farm, to make a field, a meadow or a plot',
  farm: 'the farmyard',
  house: 'in the house',
  barn: 'the barn',
  storehouse: 'the storehouse on posts, where the grain and the food keep (a farm without one keeps them in the house)',
  byre: 'the byre and the fold',
  pasture: 'the pasture and the outland',
  woods: 'the woods',
  water: 'a well, a spring, a lake or a river',
  shore: 'the shore',
  bog: 'a bog or a clay bank',
  hills: 'the hills, mountains and heath, where rock lies near the surface', // VB-733: heath, thin soil over rock
  spring: 'a salt spring',
  site: 'a building site',
  green: 'the village green',
  fence: 'the village fence',
  commons: "the village's commons",
  road: 'where a load was left lying',
};
const THINGS: Record<string, { name: string; good?: string; food?: string }> = {
  seed: { name: 'seed grain', food: 'grain' },
  sheaves: { name: 'sheaves' },
  grain: { name: 'grain', good: 'grain', food: 'grain' },
  flour: { name: 'flour', food: 'flour' },
  meals: { name: 'meals' },
  ale: { name: 'ale', good: 'ale' },
  hay: { name: 'hay' },
  manure: { name: 'manure' },
  firewood: { name: 'firewood' },
  timber: { name: 'timber' },
  stone: { name: 'stone' },
  clay: { name: 'clay' },
  pots: { name: 'pots', good: 'pot' },
  cookpot: { name: 'cooking pots', good: 'cookpot' },
  'crockery/clay': { name: 'clay crockery', good: 'crockery/clay' },
  rooftile: { name: 'roof tiles', good: 'rooftile' },
  'crockery/wood': { name: 'wooden crockery' },
  peat: { name: 'peat' },
  ore: { name: 'bog iron ore' },
  iron: { name: 'iron', good: 'metal/iron' },
  tools: { name: 'tools' },
  poles: { name: 'fence poles' },
  tar: { name: 'tar', good: 'tar' },
  charcoal: { name: 'charcoal', good: 'charcoal' },
  salt: { name: 'salt', good: 'salt' },
  meat: { name: 'meat', food: 'meat' },
  'salt meat': { name: 'salt meat', good: 'salt meat', food: 'salt meat' },
  milk: { name: 'milk', food: 'milk' },
  butter: { name: 'butter', good: 'butter', food: 'butter' },
  fish: { name: 'fish', food: 'fish' },
  'dried fish': { name: 'dried fish', good: 'dried fish', food: 'dried fish' },
  'salt herring': { name: 'salt herring', good: 'salt herring', food: 'salt herring' },
  'wild food': { name: 'berries, mushrooms and nuts', food: 'gathered' },
  hide: { name: 'hides', good: 'hide' },
  shoes: { name: 'shoes' },
  harness: { name: "the team's harness" },
  fleece: { name: 'fleece' },
  yarn: { name: 'yarn', good: 'yarn' },
  cloth: { name: 'cloth', good: 'cloth' },
  hanging: { name: 'a hanging', good: 'hanging' },
  loom: { name: 'a loom' },
  ard: { name: 'an ard' },
  bloomery: { name: 'a bloomery' }, // VB-364: where bog ore is smelted (sim/ironwork)
  'copper ore': { name: 'copper ore' },
  copper: { name: 'copper', good: 'metal/copper' },
  'copper furnace': { name: 'a copper furnace' }, // VB-738: where copper ore is smelted (sim/copper)
  kettle: { name: 'a copper kettle', good: 'kettle' },
  ironware: { name: 'ironware', good: 'ironware' },
  'cookpot/iron': { name: 'an iron pot', good: 'cookpot/iron' },
  cattle: { name: 'cattle', good: 'cattle/cow' },
  sheep: { name: 'sheep', good: 'sheep' },
  quern: { name: 'a hand quern', good: 'quern' },
  whetstone: { name: 'whetstones', good: 'whetstone' },
  grindstone: { name: 'a grindstone', good: 'grindstone' },
  cart: { name: 'a cart' },
  boat: { name: 'a fishing boat' },
  'tar pit': { name: 'a tar pit' },
  field: { name: 'a field' },
  meadow: { name: 'a hay meadow' },
  house: { name: 'the house' },
  barn: { name: 'a barn' },
  byre: { name: 'a byre' },
  storehouse: { name: 'a storehouse' },
  booth: { name: 'a booth' },
  fence: { name: 'the village fence' },
  green: { name: 'the village green' },
  well: { name: 'a well' },
  trail: { name: 'a trail' },
  facility: { name: 'a facility: a mill, a kiln, a bloomery' },
  millstones: { name: 'a pair of millstones' },
  memorial: { name: 'a memorial stone for the dead' },
};
// A job is open while it has work left and fewer workers than hands; a carried job whose work is done waits for its carrier.
const isOpen = (st: State, j: Job) =>
  j.claims.length < KINDS[j.kind].hands &&
  doneOf(st, j, j.hours ?? KINDS[j.kind].hours) < (j.hours ?? KINDS[j.kind].hours);
// The one rule of the work day's end for a task begun (VB-1547; design.md, The head calls): a task of a kind a household lives by (`vital`)
// whose hand is walking to it or at work is carried to its end; any other is let go (sim/clock, at WORK[1]). A load on its way home is
// brought in whatever its kind (sim/agents release).
const carriedOn = (st: State, j: Job) => {
  const v = KINDS[j.kind].rhythm?.vital;
  return v === true || (!!v && v(st, j));
};
// The kinds of a trip a goal carries whole (`whole`: the farmstead goal's droving and fetching from the landing, sim/camp), read from the
// goal kinds once: sim/agents onTrip.
let WHOLE: Set<string> | null = null;
const wholeTrip = (k: string) =>
  (WHOLE || (WHOLE = new Set(Object.values(TASK_GOALS).flatMap((g) => g.whole || [])))).has(k);
// Whether task j is daily work a household lives by now (VB-1755): a kind of `every` 1, while its `vital` rule, if it has one, holds (the
// fire: while the house is cold or the pile short, not the woodpile's stocking).
const dailyNow = (st: State, j: Job) => {
  const R = KINDS[j.kind].rhythm;
  return !!R && R.every === 1 && (typeof R.vital !== 'function' || !!R.vital(st, j));
};
// Each role's rank of every kind: its exception for the kind, else for the good a kind of strays brings (VB-1821: the hay left lying
// ranked as the hay, VB-611; sim/methods bring), else its rank of the kind's type of work, else 0.
const brings = (K: JobKind) => {
  if (!K.strays || !K.strays.length) return null;
  const stray = K.strays[0];
  return typeof stray === 'string' ? stray : stray.good;
};
// Where refreshJobs (sim/jobs) asks, in this order: for each occupied farm in turn, at each of its fields (field), at the farm (farm),
// and at the farm again after the household's plans for land (farmAfterPlans); then at each village (village), then once for the island
// (island). An entry is [kind, rule]: a kind's own rule posts that kind; a shared rule (kind null) names its jobs' kinds. A job's id is its
// posting order and matching visits jobs by id, so this order is part of the behaviour: two jobs new in the same hour keep their order.
// fieldAt: the field's rules by the field's stage (each kind's `stages`), in the order of `field`; refreshJobs asks only those.
// A rule of ASK (sim/jobs asks it): its kind, null for a shared rule (which names its jobs' kinds), and the function that posts its jobs.
export type AskRule = [string | null, NonNullable<JobKind['available']>];
const rule = (k: string | AskRule[1]): AskRule => {
  if (typeof k !== 'string') return [null, k];
  const available = KINDS[k].available;
  if (!available) throw new Error(`kind ${k} is asked by a rule but has no available (sim/kinds)`);
  return [k, available];
};
const ASK = {
  field: [] as AskRule[],
  farm: [] as AskRule[],
  farmAfterPlans: [] as AskRule[],
  village: [] as AskRule[],
  island: [] as AskRule[],
  fieldAt: {} as Record<string, AskRule[]>,
  stages: M_sim_fieldwork.STAGES, // the field stages each field kind is asked at (VB-1820)
};
// ---- goals (VB-1777; docs/plans/four-scales/README.md, 3.2): a task at a tile carried through several steps, for any pawn ----
// A goal kind is declared as data by the domain whose kinds carry its steps, beside their rules, with sim/tasks goals: a task kind with
// both parts (hay, wood, firewood) is a goal whose own job is one of its steps; sim/upgrade declares upgrade, stonebase and outbuilding
// at load, before the first seed. Each step is a job of a kind whose methods carry it (sim/methods, sim/doing).
export type GoalStep = {
  kind: string;
  hours?: number; // of one piece; absent: its kind's
  n: number; // pieces: a carrying's loads, else 1
  from: number; // the game hour it may begin while its job is not posted
  dries?: number; // days after the one the step before it ends on that it may begin, in the morning: the sheaves or the hay dry first
  what?: string; // what `from` waits for
  keys?: string[]; // its jobs, found by key and not at the tile
  posted?: boolean; // listed only while posted
  trip?: any;
  share?: number; // how much of it is the task's, a part of its field (sim/parts); absent: all of it
};
// A goal's act, as the player is offered it on a tile's ring and reads it in the plan (page/ui2land, page/ui2plan): its name, its short
// label on the ring (absent: the name), its icon ('act:NAME' or 'good:NAME', page/icons), what the ring offers (fresh: on a free tile, a
// new field or meadow begun), what one task of it does, and its recipe (where it is done, what it takes and gives: page/ui2place).
export type TileAct = {
  name: string;
  short?: string;
  icon: string;
  offer: string;
  fresh?: string;
  anew?: { name: string; icon: string }; // the work's name and icon on ground its tile is made of first
  done: string;
  recipe?: { at: string[]; needs: string[]; gives: string[]; says?: string };
};
// A goal kind's record. `where` is the goal's place record (a field, a tile, a farm), as its kind reads it.
export type GoalKind = {
  noun: string;
  tileAct?: TileAct;
  mark: string | null; // the land project a marked or a free tile begins: 'field' or 'meadow'
  project?: (st: State, hh: Household, tile: number) => any; // the project it would make, read only
  kinds: string[]; // the job kinds that carry it
  parts?: number; // its task may be a part of it, its `n` of so many (sim/parts)
  which: string[]; // why its task leaves
  // its own args, or why not
  args?: (g: any, st: State, id: number) => any;
  at: (st: State, hid: number, tile: number, task?: any) => any; // what of the household's stands at the tile for it, or null
  none: (tile: number) => any;
  why: (st: State, where: any, tile: number, id: number) => string | null; // why it takes no task now
  steps: (st: State, hid: number, where: any) => GoalStep[]; // in the order the work goes
  gone: (st: State, where: any) => string | null; // one of `which`, or null while it stands
  deadline(st: State, hid: number | null, where: any, frost?: any): { t: number; what: string } | null;
  act?: (st: State, id: number, where: any, tile: number) => any; // a command of its own before its steps
  // the household's rule that holds open step y's job back: [rule, ...args] of sim/controller's HOLDS, or null
  hold?: (st: State, hid: number, where: any, y: GoalStep, tile: number) => any[] | null;
  due?: (where: any, y: GoalStep) => any; // what is raised at the next ask of the review hour, or null
  ask?: (st: State, hid: number, task: any, steps: () => any) => boolean; // whether the plan asks its head now; steps(): those left
  whole?: string[]; // kinds whose trip is not left for the sleeping hours
  keyed?: boolean; // its jobs are its own by their keys only, not every job of its kinds (sim/drying's fishing: the rule's own trips are not)
  journey?: boolean; // a journey planned for its day: it sets out by itself then (sim/journeyplan), never fed to a pawn as a command
  once?: boolean; // its act done once is the whole task (sim/giftplan): met when begun (sim/controller planBegun)
};
// The goal kinds, as their modules declare them (sim/tasks goals); sim/upgrade's are declared after this module loads.
const GOALS: Record<string, GoalKind> = TASK_GOALS;
// Whether a task of goal kind g carries a job of kind k (any goal kind: the farmstead's booth, a rung's building, a gift's carrying).
const carriesAny = (g: string, k: string) => !!GOALS[g] && GOALS[g].kinds.includes(k);
// The goal kind of task t (a task at a tile: no key), or null for a task by key.
const goalOf = (t: PawnTask) => (t.key === undefined && GOALS[t.kind] ? t.kind : null);
const homeOf = (st: State, hid: number) => {
  const hh = st.households[hid];
  return hh.farmstead === null ? null : st.farmsteads[hh.farmstead];
};
// The open project of household hid making `what` (a field, a meadow) whose step stands at `tile`, or null.
function projectAt(st: State, hid: number, what: string, tile: number) {
  for (const p of projectsOf(st, 'household', hid)) {
    const s = p.steps[p.open];
    if (p.what === what && s && s.place === tile) return p;
  }
  return null;
}
// Whether household hid's head plans for itself (VB-1754: it holds a plan record of its own, sim/steps pawnPlan) or has planned tasks of
// the household's (sim/steps householdTasks).
const headPlans = (st: State, hid: number) =>
  pawnPlan(st, st.households[hid].holder) !== null || householdTasks(st, hid, false) !== null;
// What stands at `tile` for goal kind `name` of household hid: the kind's own (`at`); else, for a kind with a mark, its open project
// at the tile ({plan, f}), the tile the head has marked for its next field or meadow (sim/plans, plan.tiles; {mark, f, tile}), or, for a
// task already planned (`planned`), its tile as one the head's verb `project` begins a field or meadow on when the head plans for
// itself (VB-1651: no mark needed; {mark, f, tile, free: true}); null for nothing.
function goalWhere(
  st: State,
  hid: number | null,
  name: string,
  tile: number,
  planned = false,
  task: PawnTask | null = null,
) {
  if (hid === null || hid === undefined || !Number.isInteger(tile) || tile < 0) return null;
  const C = GOALS[name],
    where = C.at(st, hid, tile, task);
  if (where) return where;
  if (!C.mark) return null;
  const p = projectAt(st, hid, C.mark, tile);
  if (p) return { plan: p, f: homeOf(st, hid) };
  const plan = st.plans.households.get(hid);
  if (plan && plan.tiles && plan.tiles[C.mark] === tile) return { mark: C.mark, f: homeOf(st, hid), tile };
  return planned && headPlans(st, hid) ? { mark: C.mark, f: homeOf(st, hid), tile, free: true } : null;
}
// The head's check, through its own verb (sim/plans' project: only the head changes its plan), as a command.
const headCmd = (id: number, hid: number | null, args: Record<string, unknown>) => ({
  actor: id,
  verb: 'project',
  target: hid,
  args,
  source: 'player',
});
// Why pawn `id` cannot plan goal kind `name` at `tile`, or null, whoever plays it: a marked tile only by the head of the household,
// and any other tile where the head's verb `project` would begin the kind's field or meadow now (VB-1651).
function goalWhy(st: State, id: number, name: string, tile: number) {
  const hid = st.pawns[id].household,
    C = GOALS[name];
  if (!Number.isInteger(tile) || tile < 0) return `there is no tile ${tile}`;
  const where = goalWhere(st, hid, name, tile);
  if (!where) {
    if (!C.mark || hid === null || st.households[hid].holder !== id) return C.none(tile);
    const why = VERBS.project.check(st, headCmd(id, hid, { what: C.mark, tile }));
    return why === null ? null : `${C.none(tile)} (${why})`;
  }
  if (where.plan) return null;
  if (where.mark) return VERBS.project.check(st, headCmd(id, hid, { what: null }));
  return C.why(st, where, tile, id);
}
// The steps left of goal kind `name` at `tile` for household hid's task there, in the order the work goes: a project's (begun, or the
// one a marked or free tile would begin) at their own hours, then the kind's: {where, steps: [{kind, job (its job posted at the tile or
// by its keys, or null), hours, n, from, what (what its `from` waits for, or absent), trip, share}]}; null where nothing of the
// household's stands there. A task that is a part has its share of each step, and none whose share it has done. A step
// whose job is not posted now and that is listed only while posted (`posted`) is left out. Reads only.
function goalSteps(st: State, hid: number | null, name: string, tile: number, task: PawnTask | null = null) {
  const where = goalWhere(st, hid, name, tile, true, task);
  if (!where || hid === null) return null;
  const C = GOALS[name];
  let p: ProjectPlan | null = where.plan || null;
  if (!p && where.mark) {
    if (!C.project) throw new Error(`sim/kinds: goal kind ${name} marks a tile but has no project`);
    p = C.project(st, st.households[hid], tile);
  }
  const whole = C.parts && task && task.n !== undefined ? task.n / C.parts : 1,
    first: GoalStep[] = p
      ? p.steps
          .slice(where.plan ? p.open : 0)
          .map((s: PlanStep) => ({ kind: s.kind, hours: s.hours, n: 1, from: stepFrom(st, p!, s) }))
      : [];
  const js = st.jobsBy.get(`household:${hid}`),
    steps = [];
  for (const s of [...first, ...C.steps(st, hid, where)]) {
    const share = s.share ?? whole;
    if (!(share > 0)) continue;
    let job = null;
    if (s.keys)
      for (const k of s.keys) job = job || st.jobs.get(k) || null; // jobs found by key (the timber at the wood)
    else if (js && !where.mark) for (const j of js) if (j.kind === s.kind && j.site === tile) job = j;
    if (!job && s.posted) continue;
    const hours = s.hours ?? KINDS[s.kind].hours;
    const { kind, n, from, dries, what, trip, keys } = s;
    steps.push({ kind, job, hours, n, from, dries, what, trip, keys, share });
  }
  return { where, steps };
}
// Why a task of goal kind `name` leaves the plan now (one of the kind's `which`), or null: nothing of the household's stands there
// ('gone'); a project's tile, a marked one or a free one stands.
function goalGone(st: State, hid: number | null, name: string, tile: number, task: PawnTask | null = null) {
  const where = goalWhere(st, hid, name, tile, true, task);
  if (!where) return 'gone';
  return where.plan || where.mark ? null : GOALS[name].gone(st, where);
}
// The types of recurring work without a window (VB-1771; sim/day: duties), with each type's recurring kinds. Worked out once, never saved.
let DUTY: Map<string, Set<string>> | null = null;
function dutyTypes() {
  if (DUTY) return DUTY;
  DUTY = new Map();
  for (const k of Object.keys(KINDS)) {
    const K = KINDS[k];
    if (!K.rhythm || (K.rhythm.every !== 1 && !K.rhythm.vital)) continue;
    let set = DUTY.get(K.type);
    if (!set) DUTY.set(K.type, (set = new Set()));
    set.add(k);
  }
  return DUTY;
}
// The join (VB-2123), once every module has loaded (sim/registry afterLoad): every kind, in the order of the task kinds' declarations,
// wrapped as the commons, plots and sites need; the places and things checked; each role's ranks; the rules sim/jobs asks, in order.
function joinKinds() {
  const JOINED = joinJobs();
  Object.assign(KINDS, Object.fromEntries(JOINED.kinds));
  const F: Record<string, JobKind> = Commons.common(Fieldwork.KINDS);
  for (const k of Object.keys(F)) if (KINDS[k]) KINDS[k] = F[k];
  Object.assign(KINDS, Expansion.plotted(KINDS)); // a plot's step ends in its finish, through its kind's `done` (sim/expansion, VB-1821)
  // every kind that declares no methods of its own is work done at its site (sim/methods labour, VB-1750: no kind runs on the phases); an
  // indoor kind's work stands by the door of its house (as sim/agents' doorSpot)
  for (const k in KINDS) {
    const K = KINDS[k].methods ? KINDS[k] : M_sim_methods.labour(KINDS[k]);
    if (!K.spot && (K.methods || []).some((m) => m.steps.some((s) => s.inside))) K.spot = onTile('door');
  }
  for (const [k, K] of Object.entries(KINDS)) {
    const bad =
      !Array.isArray(K.at) || !K.at.length || K.at.some((p) => !PLACES[p])
        ? 'at'
        : (['needs', 'gives'] as const).find((f) => !Array.isArray(K[f]) || K[f].some((t) => !THINGS[t]));
    if (bad) throw new Error(`sim/kinds: kind ${k} declares no ${bad} of PLACES or THINGS`);
    for (const f of ['needs', 'gives'] as const)
      for (const t of Object.keys(K.per?.[f] ?? {}))
        if (!K[f].includes(t)) throw new Error(`sim/kinds: kind ${k} gives an amount of ${t} it does not list in ${f}`);
  }
  for (const r of Object.values(ROLES))
    r.prio = Object.fromEntries(
      Object.entries(KINDS).map(([k, K]) => {
        const b = brings(K);
        return [k, r.except[k] ?? (b === null ? undefined : r.except[b]) ?? r.work[K.type] ?? 0];
      }),
    );
  // A holder's ranks with the roles of its household's head pair absent (sim/roles STAND, VB-1545): `ranks[mask]`, for each kind the
  // highest of its own and each absent role's (bit i of the mask for STAND_KEYS[i]); ranks[0] is prio. Made once, at load.
  for (const r of Object.values(ROLES)) {
    const prio = r.prio;
    if (!prio) throw new Error('sim/kinds: a role has no prio to rank by');
    const ranks = [prio];
    r.ranks = ranks;
    for (let m = 1; m < 1 << STAND_KEYS.length; m++)
      ranks.push(
        Object.fromEntries(
          Object.keys(KINDS).map((k) => [
            k,
            STAND_KEYS.reduce((x, s, i) => {
              if (!(m & (1 << i))) return x;
              const standPrio = ROLES[s].prio;
              if (!standPrio) throw new Error(`sim/kinds: role ${s} has no prio`);
              return Math.max(x, standPrio[k]);
            }, prio[k]),
          ]),
        ),
      );
  }
  for (const g of ['field', 'farm', 'farmAfterPlans', 'village', 'island'] as const) ASK[g].push(...JOINED.ask[g]);
  for (const e of ASK.field) {
    if (e[0] === null) throw new Error('sim/kinds: a field rule has no kind');
    for (const g of ASK.stages[e[0]]) (ASK.fieldAt[g] ||= []).push(e);
  }
}
afterLoad('sim/kinds', 10, joinKinds);
const X_PAGE = ['KINDS'] as const;
export {
  X_PAGE as PAGE,
  KINDS,
  rule,
  dutyTypes,
  ASK,
  isOpen,
  carriedOn,
  wholeTrip,
  dailyNow,
  PLACES,
  THINGS,
  GOALS,
  goalOf,
  goalWhy,
  goalSteps,
  carriesAny,
  goalGone,
  headCmd,
};

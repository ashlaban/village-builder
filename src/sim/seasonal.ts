// @sys sim/seasonal [agency]: a household's seasonal plan and its targets (design.md section 7, How a holder chooses: the year, foresight; VB-252,
import type { Household, State, HouseholdPlan, RecordStep } from '../types.ts';
import type { Cal } from './rules.ts';
import { SEASON_DAYS, FIELDS, cal } from './rules.ts';
import { CROPS } from './crops.ts';
import { fireOf } from './house.ts';
import * as Rules from './registry.ts';
import { on } from './events.ts';
import * as Steps from './steps.ts';
import * as Traits from './traits.ts';
import * as Targets from './targets.ts';
import { fieldsWanted, fieldsWorkable } from './fieldplans.ts';
import { KINDS } from './kinds.ts';
// VB-254): its culture's template of the year as rules, compiled at the season's turn; the head who plans, its bias and the horizon its
// skill gives; the targets copied from the template, times the bias, with what the horizon projects and the head's own choices over them

const { targetOf } = Steps;
// @state plan.season (a household's; VB-252, VB-1752): its season's steps in the plan record (sim/steps), by the default author: the
//   targets first, each {target} with why {custom: 'template'}, then the season's routines ({routine: a kind of sim/kinds}) in the
//   template's order, each with why the target it serves ({step, of}: wood's, hay's) or {custom: 'template'}, its author 'pawn' once its
//   head set the order (VB-253's verb); each step from (the day it was made) and by (the season's last day). Made with the standing plan
//   and again at its first review in each season from its culture's template, the last season's steps folded then (the fields' and the
//   made goods' targets carried into the new); gone with the standing plan. The order is recorded, not yet enforced beyond what the role
//   rankings do (VB-023 enforces the first order).
// @state plan.head (a household's; VB-254): its head as planner, {pawn (the holder), since (game hours: when it became head), bias: {wood,
//   hay, seed, fields, hours}: its multipliers on the template's targets (hours, VB-476: its lean, on the hours its estimate gives a
//   task), each within Traits.HEAD.bias × (1 - its skill then) of 1}; drawn once
//   from the stream `traits` when the plan is made and when the holder changes (sim/heirs' event newHead), never at a review; null while
//   the household has no holder.
// The targets of plan.season (VB-248, VB-252, VB-1752; read through Steps.targetOf(plan, store)): wood {store, seasons: [the woodpile's
//   goal by season], second (a second hand cuts below it), ahead: {season, wood}}; hay {store, level (hay is made while the barn holds less
//   than this many winters' need), ahead}; seed {store, level (grain kept back for each field not yet sown)}; fields {store, level (the
//   fields wanted, times the bias), workable (those its hands can till), perHand (fields a working adult can till)}: wood's, hay's and
//   seed's copied from the template when the season's steps are made, each times its head's bias (VB-254), perHand from it; fields and
//   workable written at each review, which takes the land step; ahead (VB-254): what the head's horizon added at the last review to that
//   season's woodpile goal and to the hay, taken off again at the next. A made good's (VB-698) {store: the good, good, level: the head's
//   target on it, its choice or its household's need (sim/targets)}, compiled at each review, at a retarget and when the head sets one;
//   none before the first. Read by wood (sim/kinds), hayWanted (sim/meadows), seedNeed (sim/hunger), the review and its land step; the
//   goods' by the makers' rules through Targets.target.
// ---- the template of the year (design.md section 7, How a holder chooses: the year; VB-252) ----
// A culture's year as rules of sim/registry, so that a culture, a head's foresight (VB-254) or the player (VB-253) changes one row: for
// each season the routines in the order the work is done (year.order: a routine's place in the season, -1 when it is not done then), and
// a target for each store. Its first values are those of the code before it, the same for every culture: the woodpile is laid in for
// winter from summer on, so its goal is higher in summer and autumn; hay for one and a half winters (Kim, 12 Dec: was two; a reserve
// beyond the coming winter, which a far-seeing head does not add to: project); a field's seed; FIELDS.perHand fields a hand.
// ctx: {culture (an index of st.cenv.cultures; -1 for a household of none), season, routine (a kind of sim/kinds)}.
const HAY_WINTERS = 1.5;
const ROUTINES = [
  [
    'manure',
    'plow',
    'sow',
    'reclaim',
    'clear',
    'break',
    'meadow',
    'thresh',
    'wood',
    'mend',
    'water',
    'cook',
    'fodder',
    'milk',
    'fish',
  ],
  [
    'mow',
    'hay',
    'reclaim',
    'clear',
    'break',
    'meadow',
    'wood',
    'mend',
    'water',
    'cook',
    'fodder',
    'milk',
    'fish',
    'gather',
  ],
  [
    'reap',
    'haul',
    'mow',
    'hay',
    'thresh',
    'slaughter',
    'salt',
    'wood',
    'reclaim',
    'clear',
    'break',
    'meadow',
    'mend',
    'water',
    'cook',
    'fodder',
    'milk',
    'fish',
    'gather',
    'brew',
  ], // fishing last, gathering after it (VB-118), as a household checks it (VB-117); not in winter, under the ice
  ['thresh', 'wood', 'slaughter', 'salt', 'mend', 'water', 'cook', 'fodder', 'milk', 'brew'],
];
const ROUTINE_KINDS = [...new Set(ROUTINES.flat())];
Rules.afterLoad('sim/seasonal', 40, () => {
  for (const k of ROUTINE_KINDS) if (!KINDS[k]) throw new Error('The template names an unknown kind: ' + k);
});
// A template rule's context (see CTX below): the culture, season and routine it is read for.
type Ctx = { culture: number; season: number; routine: string };
// A culture's template of the year, compiled at a season's turn (templateOf): the woodpile's goal by season and the rest of its season's values.
type Template = {
  wood: number[];
  woodSecond: number;
  hayWinters: number;
  seed: number;
  perHand: number;
  steps: string[];
};
// A store's target as the what.target of a target step: wood {store, seasons, second, ahead}, hay {store, level, ahead}, the others {store, level, ...}.
type StoreTarget = {
  store: string;
  good?: string;
  level?: number;
  seasons?: number[];
  second?: number;
  ahead?: { season: number; wood: number } | number;
  workable?: number;
  perHand?: number;
};
const year = (id: string, base: (st: State, x: Ctx) => number) =>
  Rules.declare({ id: 'year.' + id, owner: 'sim/seasonal', combine: 'sum', base });
year('order', (st: State, x: Ctx) => ROUTINES[x.season].indexOf(x.routine));
// @tunable WOOD_BUDGET (Kim, 15 Dec 2026: the woodpile is laid in in summer and, mostly, winter, budgeted to last until the coming
//   winter; autumn is busy with the harvest, spring with sowing and breaking): `cut`, the seasons the head lays in wood (summer, winter);
//   `reserve`, the days of winter's burn (ECON.woodUse) the pile holds on top, the template's goal in every season (4 days: the head's
//   lead for wood, sim/wood WOOD_LEAD). The rest of the goal is the burn to the budget's end, added at each review (project).
const WINTER_SEASON = 3; // the season's index (spring 0 .. winter 3)
const WOOD_BUDGET = Object.freeze({ cut: Object.freeze([false, true, false, true]), reserve: 12 });
year('wood', (st: State) => WOOD_BUDGET.reserve * st.ECON.woodUse[WINTER_SEASON]);
year('woodSecond', (st: State) => st.ECON.woodTarget * 0.4);
year('hayWinters', () => HAY_WINTERS);
year('seed', () => CROPS.barley.seed);
year('perHand', () => FIELDS.perHand);
// The template compiled at the season's turn (Rules for cost, 6): per culture {wood: [by season], and of this season woodSecond,
// hayWinters, seed, perHand, steps: the routines in order}, made at its first need in a season, so a seasonal plan copies arrays and
// reads no rule (the woodpile's goal is kept for every season, since the kinds read it by the season of the hour). A
// cache of the rules, not state: never saved; a loaded run compiles it again from the same rules (one ctx, reused: value() allocates
// nothing, and neither does its caller per rule read).
const compiled = new WeakMap<State, { key: number; by: Map<number, Template> }>(),
  CTX: Ctx = { culture: -1, season: 0, routine: '' };
const seasonKey = (c: Cal) => c.year * 4 + c.season;
const rule = (st: State, id: string) => Rules.value(st, 'year.' + id, CTX);
function templateOf(st: State, culture: number, c: Cal) {
  let cache = compiled.get(st);
  if (!cache || cache.key !== seasonKey(c))
    compiled.set(st, (cache = { key: seasonKey(c), by: new Map<number, Template>() }));
  let T = cache.by.get(culture);
  if (T) return T;
  CTX.culture = culture;
  CTX.season = 0;
  CTX.routine = '';
  T = { wood: [0, 0, 0, 0], woodSecond: 0, hayWinters: 0, seed: 0, perHand: 0, steps: [] };
  for (let s = 0; s < 4; s++) {
    CTX.season = s;
    T.wood[s] = rule(st, 'wood');
  }
  CTX.season = c.season;
  T.woodSecond = rule(st, 'woodSecond');
  T.hayWinters = rule(st, 'hayWinters');
  T.seed = rule(st, 'seed');
  T.perHand = rule(st, 'perHand');
  const ranked: [number, string][] = [];
  for (const k of ROUTINE_KINDS) {
    CTX.routine = k;
    const n = rule(st, 'order');
    if (n >= 0) ranked.push([n, k]);
  }
  T.steps = ranked.sort((a, b) => a[0] - b[0]).map((e) => e[1]);
  cache.by.set(culture, T);
  return T;
}
// The culture of a household's village (-1: no farm, or no culture yet).
function cultureOf(st: State, hh: Household) {
  const s = hh.farmstead !== null && st.cenv ? st.cenv.settlements[st.farmsteads[hh.farmstead].village] : null;
  return s ? s.culture : -1;
}
// The routines that serve a target (their why): the woodpile's and the hay's; the others serve the custom's template.
const SERVES: Record<string, string> = { wood: 'wood', mow: 'hay', hay: 'hay' };
// The index of the first routine of a season's steps (the targets come first).
function targetsEnd(S: RecordStep[]) {
  let i = 0;
  while (i < S.length && S[i].what.target) i++;
  return i;
}
// The season's routines of household plan `plan`, in their order: the kinds.
function routinesOf(plan: HouseholdPlan) {
  const S = plan.season;
  if (!S) throw new Error(`household ${plan.holder.id}'s plan has no season's steps yet`);
  return S.slice(targetsEnd(S)).map((s) => s.what.routine);
}
// The household's season steps for the season of c, from its culture's template, its targets copied from it; from then on the review
// reads the plan, never the template, so a later change to one household's plan touches no other. The last season's steps are folded:
// their fields' and made goods' targets carried into the new ones.
function seasonal(st: State, plan: HouseholdPlan, c: Cal) {
  const id = plan.holder.id,
    T = templateOf(st, cultureOf(st, st.households[id]), c),
    F = targetOf(plan, 'fields'),
    of = Steps.keyOf(plan.body),
    from = c.day,
    by = c.day - c.sday + SEASON_DAYS - 1,
    list: RecordStep[] = [];
  const target = (t: StoreTarget) => {
    const s = Steps.make(st, { target: t }, { custom: 'template' }, { from, by, left: { lo: 0, mid: 0, hi: 0 } });
    list.push(s);
    return s;
  };
  const wood = target({ store: 'wood', seasons: [0, 0, 0, 0], second: 0, ahead: { season: 0, wood: 0 } }),
    hay = target({ store: 'hay', level: 0, ahead: 0 });
  target({ store: 'seed', level: 0 });
  target({ store: 'fields', level: F ? F.level : 0, workable: F ? F.workable : 0, perHand: 0 });
  for (const good of Targets.MADE.keys()) {
    const G = targetOf(plan, good);
    if (G) target({ store: good, good, level: G.level });
  }
  for (const k of T.steps) {
    const t = SERVES[k] === 'wood' ? wood : SERVES[k] === 'hay' ? hay : null;
    list.push(
      Steps.make(st, { routine: k }, t ? { step: t.id, of } : { custom: 'template' }, {
        from,
        by,
        left: { lo: 0, mid: 0, hi: 0 },
      }),
    );
  }
  plan.season = list;
  biased(st, plan, T);
  chosenTargets(plan);
  project(st, plan, c);
  return list;
}
// ---- foresight (design.md section 7, How a holder chooses: foresight; VB-254) ----
// A head's skill (Traits.skill) sets how far ahead it looks: under HORIZON[0] it reacts, working a store only once it has crossed its
// target; from HORIZON[0] it projects each store to the season's end; from HORIZON[1] a season further. Under ORDER_LEAST it does not keep
// the template's order (none is enforced yet: VB-023 was closed unmerged). Its bias, drawn once, multiplies the template's targets.
const HORIZON = Object.freeze([0.33, 0.67]),
  ORDER_LEAST = 0.1,
  UNBIASED = Object.freeze({ wood: 1, hay: 1, seed: 1, fields: 1, hours: 1 });
// The household's plan has a new head (its making, a succession): its record and bias, drawn now from the stream `traits`.
function newHead(st: State, plan: HouseholdPlan) {
  if (st.rng.seed) return; // while a scenario is seeded (its one stream): startHeads draws them once the streams are split
  const id = st.households[plan.holder.id].holder;
  if (id === null || id === undefined) {
    plan.head = null;
    return;
  }
  const s = Traits.skill(st, id, st.t),
    bias: Record<string, number> = {};
  for (const k of Object.keys(UNBIASED)) bias[k] = Traits.biasOf(st, s);
  plan.head = { pawn: id, since: st.t, bias };
}
// The household's targets made again for its new head, at once (VB-485): the template's of this season times the new head's bias, its
// projection, and the fields it wants, so that none waits for the next season or review. The season's steps themselves are kept: the
// order of its routines (the template's, or one set by the player or the old head) and their making day stand to the season's end, as
// a target the head chose does (plan.chosen), since a succession changes who plans, not what the season's work was set to be.
function retarget(st: State, plan: HouseholdPlan) {
  const hh = st.households[plan.holder.id],
    c = cal(st.t);
  if (!plan.season) {
    seasonal(st, plan, c);
  } else {
    biased(st, plan, templateOf(st, cultureOf(st, hh), c));
    chosenTargets(plan);
    project(st, plan, c);
  }
  if (hh.farmstead !== null) {
    const F = targetOf(plan, 'fields');
    F.workable = fieldsWorkable(st, hh, F.perHand);
    F.level = fieldsWanted(st, hh, F.workable, headBias(plan));
    chosenTargets(plan);
  }
  goodTargets(st, plan, hh);
}
// Every household's head at the start of a run, once the streams are split and the living have their traits; its targets made again.
function startHeads(st: State) {
  for (const plan of st.plans.households.values()) {
    newHead(st, plan);
    retarget(st, plan);
  }
}
on('newHead', 'sim/seasonal', (st: State, d) => {
  const plan = st.plans && st.plans.households.get(d.household);
  if (!plan) return;
  newHead(st, plan);
  retarget(st, plan);
});
// The skill of the head of household id's plan now; the middle for a household with no head.
function headSkill(st: State, id: number | null) {
  const plan = id === null ? undefined : st.plans.households.get(id),
    H = plan && plan.head;
  return H ? Traits.skill(st, H.pawn, H.since) : 0.5;
}
// Seasons ahead the head looks: 0 (it reacts), 1 (to the season's end) or 2 (a season further).
const horizonOf = (s: number) => (s < HORIZON[0] ? 0 : s < HORIZON[1] ? 1 : 2);
// The head's targets from the template's T, at the making of its season's steps: each times the head's bias, and the fields a hand can
// till. The review reads them from the plan from then on (VB-252); only what it projects ahead (project, below) is added at each review.
// The woodpile's are a cottage's times the house's own fire (sim/house fireOf: a timber house burns less, so its household cuts less;
// VB-1669).
function biased(st: State, plan: HouseholdPlan, T: Template) {
  const W = targetOf(plan, 'wood'),
    H = targetOf(plan, 'hay'),
    S = targetOf(plan, 'seed'),
    F = targetOf(plan, 'fields'),
    b = plan.head ? plan.head.bias : UNBIASED,
    w = b.wood * fireOf(st, st.households[plan.holder.id]);
  for (let s = 0; s < 4; s++) W.seasons[s] = T.wood[s] * w;
  W.second = T.woodSecond * w;
  H.level = T.hayWinters * b.hay;
  S.level = T.seed * b.seed;
  W.ahead = { season: 0, wood: 0 };
  H.ahead = 0;
  F.perHand = T.perHand;
}
// What the household will burn from today to the end of its wood budget (WOOD_BUDGET): in a season it lays in wood, to the end of
// the coming winter (from winter, the next one: wood felled in winter dries for the winter after); in a season it does
// not (spring, autumn), only to the start of the next season it does (summer, winter), so a busy season fells no more than the gap to it.
// The hearth's ECON.woodUse by season times the house's own fire (fire, sim/house fireOf).
function burnAhead(st: State, c: Cal, fire: number) {
  const use = st.ECON.woodUse,
    cut = WOOD_BUDGET.cut[c.season];
  let n = use[c.season] * (SEASON_DAYS - c.sday);
  for (let s = (c.season + 1) % 4; ; s = (s + 1) % 4) {
    if (!cut && WOOD_BUDGET.cut[s]) break;
    n += use[s] * SEASON_DAYS;
    if (cut && s === WINTER_SEASON) break;
  }
  return fire * n;
}
// What the head projects the household will burn before its horizon ends, at a review (design.md, How a holder chooses:
// foresight: a poor head reacts when a store crosses its target, a good one projects ahead): the template's target is the reserve
// every head keeps; a head that reacts projects nothing, and one that projects lays in besides what the hearth will burn to its
// horizon's end (burnAhead; the hay its herd will eat is not added: Kim, 12 Dec, above). Kept in the targets' ahead so that the next
// review takes it off before adding its own; none on a target the head chose (VB-253). The seed is held back from the harvest by every
// head (Reservations: the seed kept for sowing is the first), so the horizon does not move it; only the bias does. A few
// multiplications; draws nothing. (VB-485 had put the horizon in place of the template's look-ahead; withdrawn by the orchestrator,
// 16 Nov, as against the Decided mechanism: backlog/VB-485.md.)
function project(st: State, plan: HouseholdPlan, c: Cal) {
  const W = targetOf(plan, 'wood'),
    H = targetOf(plan, 'hay'),
    A = W.ahead,
    C = plan.chosen;
  W.seasons[A.season] -= A.wood;
  // hay is not projected (Kim, 12 Dec): the template's reserve already holds the coming winter, and the stall days added on autumn's
  // first day made hay wanted again with the window's last days left, a meadow more mown (a save's projection is taken off)
  H.level -= H.ahead;
  H.ahead = 0;
  let wood = burnAhead(st, c, fireOf(st, st.households[plan.holder.id]));
  if (C && C.wood !== null) wood = 0;
  W.seasons[c.season] += wood;
  A.season = c.season;
  A.wood = wood;
}
// The head's bias on the fields its household's food asks (sim/fields' fieldsWanted applies it to the sown fields, whole, before the
// hands cap them and the fallow ones go on top: VB-485, so that a hands-limited household's head is not cut by a low bias more often
// than it is raised by a high one; VB-350).
const headBias = (plan: HouseholdPlan) => (plan.head ? plan.head.bias.fields : 1);
// The head's targets over the plan's (at its making each season, at each review and when one is set): the woodpile's goal in every season.
function chosenTargets(plan: HouseholdPlan) {
  const C = plan.chosen;
  if (!C) return;
  const W = targetOf(plan, 'wood'),
    H = targetOf(plan, 'hay'),
    F = targetOf(plan, 'fields');
  if (C.hay !== null) H.level = C.hay;
  if (C.wood !== null) for (let s = 0; s < 4; s++) W.seasons[s] = C.wood;
  if (C.hay !== null) H.ahead = 0; // what was projected is gone with the target it was on (VB-254)
  if (C.wood !== null) W.ahead.wood = 0;
  if (C.fields !== null) F.level = Math.min(C.fields, F.workable);
}
// The head's target on each good its household makes (VB-698): its choice, else its rule's level now (sim/targets levelOf: the need,
// or the maker's own), a target step of the season's (made at its first compiling, after the other targets). On the head's planning
// day, at a retarget and when one is chosen: a few reads a made good, never in a step.
function goodTargets(st: State, plan: HouseholdPlan, hh: Household) {
  const C = plan.chosen && plan.chosen.goods,
    S = plan.season;
  for (const good of Targets.MADE.keys()) {
    const n = C ? C[good] : undefined,
      // beyond the need, what the head reckons it can place of the asks it read (sim/asks, VB-699: plan.placed)
      level =
        (n === undefined || n === null ? Targets.levelOf(st, hh, good) : n) +
        ((plan.placed && plan.placed.goods[good]) || 0) +
        // and, for dried fish, what its head took for the fair as a project of its own surplus (sim/projectmenu, VB-644)
        (good === 'dried fish' && plan.aim && plan.aim.fair ? plan.aim.fair : 0),
      G = targetOf(plan, good);
    if (G) G.level = level;
    else {
      if (!S) throw new Error(`household ${plan.holder.id}'s plan has no season's steps yet`);
      const s = Steps.make(
        st,
        { target: { store: good, good, level } },
        { custom: 'template' },
        { from: S[0].from, by: S[0].by, left: { lo: 0, mid: 0, hi: 0 } },
      );
      S.splice(targetsEnd(S), 0, s);
    }
  }
}
// A household's targets at its plan's making: its head, its season's steps and the fields it wants.
function begin(st: State, plan: HouseholdPlan, hh: Household) {
  plan.season = null;
  if (plan.head === undefined) newHead(st, plan);
  seasonal(st, plan, cal(st.t));
  if (hh.farmstead !== null) {
    const F = targetOf(plan, 'fields');
    F.workable = fieldsWorkable(st, hh, F.perHand);
    F.level = fieldsWanted(st, hh, F.workable, headBias(plan));
  }
}
// The targets of today's values at a review: the fields wanted (which the land step reads), the head's choices over them, what its
// horizon projects, and the made goods'.
function reviewTargets(st: State, plan: HouseholdPlan, hh: Household, c: Cal) {
  const F = targetOf(plan, 'fields');
  F.workable = fieldsWorkable(st, hh, F.perHand);
  F.level = fieldsWanted(st, hh, F.workable, headBias(plan));
  chosenTargets(plan);
  project(st, plan, c);
  goodTargets(st, plan, hh);
  lowerTargets(plan, c);
}
// The targets the head lowered at its season's first review, because the season did not fit its labour budget (sim/levies fit,
// VB-1778; design.md section 7, A season that does not fit): plan.fit.lowered, {store: what it gave up, in the store's units}, taken
// off the level of this season's fields and made goods once they are written of today's values (so it is never taken twice), at
// least 0 and whole where the store is counted whole (a field, a whole good); none on a target the head chose (plan.chosen). The seed,
// the woodpile and the hay are never lowered (sim/levies).
function lowerTargets(plan: HouseholdPlan, c: Cal) {
  const L = plan.fit && plan.fit.at === seasonKey(c) ? plan.fit.lowered : null;
  if (!L) return;
  const C = plan.chosen;
  for (const [store, n] of Object.entries(L)) {
    const G = targetOf(plan, store);
    if (!G || (store === 'fields' ? C && C.fields !== null : C && C.goods && C.goods[store] != null)) continue;
    const M = store === 'fields' ? null : Targets.MADE.get(store),
      whole = store === 'fields' || (M && M.whole);
    G.level = Math.max(0, whole ? Math.floor(G.level - n + 1e-9) : G.level - n);
  }
}
on('targetsLowered', 'sim/seasonal', (st: State, d) => lowerTargets(d.plan, d.c));
// Whether household plan `plan`'s season steps are of the season of c (made in it: `by` is its last day).
const seasonNow = (plan: HouseholdPlan, c: Cal) => {
  const S = plan.season;
  return !!S && S.length > 0 && S[0].by !== undefined && S[0].by >= c.day;
};
// The season's routines in the head's order, until the next season's steps are made (recorded; VB-023's enforcement was not merged):
// each routine's step kept, its author the head's verb.
function setOrder(st: State, id: number, steps: string[]) {
  const S = Steps.householdPlan(st, id).season;
  if (!S) throw new Error(`household ${id}'s plan has no season's steps yet`);
  const n = targetsEnd(S),
    by = new Map<string, RecordStep>();
  for (let i = n; i < S.length; i++) by.set(S[i].what.routine, S[i]);
  S.length = n;
  for (const k of steps) {
    const s = by.get(k);
    if (!s) throw new Error(`household ${id}'s plan has no step for the routine ${k}`);
    s.author = 'pawn';
    S.push(s);
  }
}
export {
  ROUTINES,
  cultureOf,
  routinesOf,
  seasonNow,
  templateOf,
  seasonal,
  startHeads,
  headSkill,
  horizonOf,
  ORDER_LEAST,
  chosenTargets,
  goodTargets,
  begin,
  reviewTargets,
  setOrder,
};

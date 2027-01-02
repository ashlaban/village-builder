// @sys sim: the public Sim object, joined from what each sim/* module gives the page, and what it composes itself
import type { State, Household, Job, PartyRef, Command, VerbArgs } from './types.ts';
import * as M_sim_eventkinds from './sim/eventkinds.ts';
import * as M_culture from './culture.ts';
import * as M_sim_rules from './sim/rules.ts';
import { TICKS } from './sim/rules.ts';
import * as M_sim_crops from './sim/crops.ts';
import * as M_sim_roles from './sim/roles.ts';
import * as M_sim_house from './sim/house.ts';
import * as Steps from './sim/steps.ts';
import * as M_sim_questions from './sim/questions.ts';
import * as M_sim_water from './sim/water.ts';
import * as M_sim_ownership from './sim/ownership.ts';
import * as M_sim_records from './sim/records.ts';
import * as M_sim_decisions from './sim/decisions.ts';
import * as M_sim_weather from './sim/weather.ts';
import * as M_sim_traits from './sim/traits.ts';
import * as M_sim_wishes from './sim/wishes.ts';
import * as M_sim_relations from './sim/relations.ts';
import * as M_sim_stories from './sim/stories.ts';
import * as M_sim_mood from './sim/mood.ts';
import * as M_sim_claims from './sim/claims.ts';
import * as M_sim_territory from './sim/territory.ts';
import * as M_sim_herds from './sim/herds.ts';
import * as M_sim_stores from './sim/stores.ts';
import * as M_sim_obligations from './sim/obligations.ts';
import * as M_sim_loans from './sim/loans.ts';
import * as M_sim_paying from './sim/paying.ts';
import * as M_sim_debtors from './sim/debtors.ts';
import * as M_sim_wealth from './sim/wealth.ts';
import * as M_sim_farmoffered from './sim/farmoffered.ts';
import * as M_sim_landsale from './sim/landsale.ts';
import * as M_sim_courtsale from './sim/courtsale.ts';
import * as M_sim_dig from './sim/dig.ts';
import * as M_sim_facilityrecords from './sim/facilityrecords.ts';
import * as M_sim_hunger from './sim/hunger.ts';
import * as M_sim_quern from './sim/quern.ts';
import * as M_sim_offers from './sim/offers.ts';
import * as M_sim_exchange from './sim/exchange.ts';
import * as M_sim_help from './sim/help.ts';
import * as M_sim_eventline from './sim/eventline.ts';
import * as M_sim_notable from './sim/notable.ts';
import * as M_sim_skip from './sim/skip.ts';
import { skipStop as skipStopWith } from './sim/skip.ts';
import * as M_sim_scopes from './sim/scopes.ts';
import * as M_sim_courses from './sim/courses.ts';
import * as M_sim_croplook from './sim/croplook.ts';
import * as M_sim_herdland from './sim/herdland.ts';
import * as M_sim_grassclaims from './sim/grassclaims.ts';
import * as M_sim_herdlook from './sim/herdlook.ts';
import * as M_sim_rotations from './sim/rotations.ts';
import * as M_sim_fieldplans from './sim/fieldplans.ts';
import * as M_sim_soil from './sim/soil.ts';
import * as M_sim_expansion from './sim/expansion.ts';
import * as M_sim_building from './sim/building.ts';
import { stakedEach } from './sim/building.ts';
import * as M_sim_landing from './sim/landing.ts';
import * as M_sim_camp from './sim/camp.ts';
import * as M_sim_routines from './sim/routines.ts';
import * as M_sim_pottery from './sim/pottery.ts';
import * as M_sim_crockery from './sim/crockery.ts';
import * as M_sim_copper from './sim/copper.ts';
import * as M_sim_hangings from './sim/hangings.ts';
import * as M_sim_heirlooms from './sim/heirlooms.ts';
import * as M_sim_toolset from './sim/toolset.ts';
import * as M_sim_workshops from './sim/workshops.ts';
import * as M_sim_goal from './sim/goal.ts';
import * as M_sim_forging from './sim/forging.ts';
import * as M_sim_melting from './sim/melting.ts';
import * as M_sim_potter from './sim/potter.ts';
import * as M_sim_drying from './sim/drying.ts';
import * as M_sim_memorial from './sim/memorial.ts';
import * as M_sim_kinds from './sim/kinds.ts';
import * as M_sim_pose from './sim/pose.ts';
import * as M_sim_pastimes from './sim/pastimes.ts';
import { line as pastimeLine } from './sim/pastimes.ts';
import * as M_sim_work from './sim/work.ts';
import { describe as doing } from './sim/agents.ts';
import * as M_sim_controller from './sim/controller.ts';
import { command } from './sim/controller.ts';
import * as M_sim_sleepers from './sim/sleepers.ts';
import * as M_sim_resting from './sim/resting.ts';
import * as M_sim_player from './sim/player.ts';
import * as M_sim_feast from './sim/feast.ts';
import { occasionLabel } from './sim/occasions.ts';
import * as M_sim_fair from './sim/fair.ts';
import * as M_sim_plans from './sim/plans.ts';
import * as M_sim_levies from './sim/levies.ts';
import { leviesOf } from './sim/levies.ts';
import * as M_sim_fit from './sim/fit.ts';
import * as M_sim_fosterlings from './sim/fosterlings.ts';
import * as M_sim_dynasty from './sim/dynasty.ts';
import * as M_sim_heirranking from './sim/heirranking.ts';
import * as M_sim_heirs from './sim/heirs.ts';
import * as M_sim_ladder from './sim/ladder.ts';
import * as M_sim_outlook from './sim/outlook.ts';
import * as M_sim_needs from './sim/needs.ts';
import * as M_sim_table from './sim/table.ts';
import * as M_sim_placetable from './sim/placetable.ts';
import * as M_sim_placed from './sim/placed.ts';
import * as M_sim_matching from './sim/matching.ts';
import * as M_sim_visits from './sim/visits.ts';
import * as M_sim_venues from './sim/venues.ts';
import * as M_sim_holytime from './sim/holytime.ts';
import * as M_sim_selling from './sim/selling.ts';
import * as M_sim_mending from './sim/mending.ts';
import * as M_sim_salttrip from './sim/salttrip.ts';
import * as M_sim_market from './sim/market.ts';
import * as M_sim_notices from './sim/notices.ts';
import * as M_sim_trading from './sim/trading.ts';
import * as M_sim_goalpath from './sim/goalpath.ts';
import * as M_sim_opportunities from './sim/opportunities.ts';
import { actorView, forPawn } from './sim/opportunities.ts';
import * as M_sim_overview from './sim/overview.ts';
import { villageSummary } from './sim/overview.ts';
import * as M_sim_society from './sim/society.ts';
import * as M_sim_villagename from './sim/villagename.ts';
import * as M_sim_lifecycle from './sim/lifecycle.ts';
import * as M_sim_meetings from './sim/meetings.ts';
import * as M_sim_round from './sim/round.ts';
import * as M_sim_reasons from './sim/reasons.ts';
import * as M_sim_planview from './sim/planview.ts';
import * as M_sim_points from './sim/points.ts';
import * as M_sim_ahead from './sim/ahead.ts';
import * as M_sim_projectview from './sim/projectview.ts';
import * as M_sim_whogoes from './sim/whogoes.ts';
import * as M_sim_strip from './sim/strip.ts';
import * as M_sim_scenarios from './sim/scenarios.ts';
import * as M_sim_clock from './sim/clock.ts';
import { advance } from './sim/clock.ts';
import * as M_sim_villagemap from './sim/villagemap.ts';
import * as M_sim_saves from './sim/saves.ts';
// The modules that give the page names (PAGE), in this order: the old load order, kept by this list (VB-376, VB-2123).
const PAGE_MODULES = [
  ['sim/eventkinds', M_sim_eventkinds],
  ['sim/rules', M_sim_rules],
  ['sim/crops', M_sim_crops],
  ['sim/roles', M_sim_roles],
  ['sim/house', M_sim_house],
  ['sim/water', M_sim_water],
  ['sim/ownership', M_sim_ownership],
  ['sim/records', M_sim_records],
  ['sim/decisions', M_sim_decisions],
  ['sim/weather', M_sim_weather],
  ['sim/traits', M_sim_traits],
  ['sim/wishes', M_sim_wishes],
  ['sim/relations', M_sim_relations],
  ['sim/stories', M_sim_stories],
  ['sim/mood', M_sim_mood],
  ['sim/claims', M_sim_claims],
  ['sim/territory', M_sim_territory],
  ['sim/herds', M_sim_herds],
  ['sim/stores', M_sim_stores],
  ['sim/obligations', M_sim_obligations],
  ['sim/dig', M_sim_dig],
  ['sim/facilityrecords', M_sim_facilityrecords],
  ['sim/hunger', M_sim_hunger],
  ['sim/quern', M_sim_quern],
  ['sim/exchange', M_sim_exchange],
  ['sim/help', M_sim_help],
  ['sim/eventline', M_sim_eventline],
  ['sim/notable', M_sim_notable],
  ['sim/skip', M_sim_skip],
  ['sim/scopes', M_sim_scopes],
  ['sim/rotations', M_sim_rotations],
  ['sim/courses', M_sim_courses],
  ['sim/croplook', M_sim_croplook],
  ['sim/herdland', M_sim_herdland],
  ['sim/grassclaims', M_sim_grassclaims],
  ['sim/herdlook', M_sim_herdlook],
  ['sim/fieldplans', M_sim_fieldplans],
  ['sim/soil', M_sim_soil],
  ['sim/expansion', M_sim_expansion],
  ['sim/building', M_sim_building],
  ['sim/camp', M_sim_camp],
  ['sim/routines', M_sim_routines],
  ['sim/pottery', M_sim_pottery],
  ['sim/crockery', M_sim_crockery],
  ['sim/copper', M_sim_copper],
  ['sim/heirlooms', M_sim_heirlooms],
  ['sim/hangings', M_sim_hangings],
  ['sim/toolset', M_sim_toolset],
  ['sim/workshops', M_sim_workshops],
  ['sim/goal', M_sim_goal],
  ['sim/forging', M_sim_forging],
  ['sim/melting', M_sim_melting],
  ['sim/potter', M_sim_potter],
  ['sim/drying', M_sim_drying],
  ['sim/memorial', M_sim_memorial],
  ['sim/kinds', M_sim_kinds],
  ['sim/pose', M_sim_pose],
  ['sim/pastimes', M_sim_pastimes],
  ['sim/work', M_sim_work],
  ['sim/controller', M_sim_controller],
  ['sim/sleepers', M_sim_sleepers],
  ['sim/resting', M_sim_resting],
  ['sim/player', M_sim_player],
  ['sim/loans', M_sim_loans],
  ['sim/paying', M_sim_paying],
  ['sim/debtors', M_sim_debtors],
  ['sim/wealth', M_sim_wealth],
  ['sim/farmoffered', M_sim_farmoffered],
  ['sim/landsale', M_sim_landsale],
  ['sim/courtsale', M_sim_courtsale],
  ['sim/feast', M_sim_feast],
  ['sim/fair', M_sim_fair],
  ['sim/plans', M_sim_plans],
  ['sim/levies', M_sim_levies],
  ['sim/fit', M_sim_fit],
  ['sim/fosterlings', M_sim_fosterlings],
  ['sim/dynasty', M_sim_dynasty],
  ['sim/heirranking', M_sim_heirranking],
  ['sim/heirs', M_sim_heirs],
  ['sim/ladder', M_sim_ladder],
  ['sim/outlook', M_sim_outlook],
  ['sim/needs', M_sim_needs],
  ['sim/matching', M_sim_matching],
  ['sim/table', M_sim_table],
  ['sim/placetable', M_sim_placetable],
  ['sim/placed', M_sim_placed],
  ['sim/visits', M_sim_visits],
  ['sim/venues', M_sim_venues],
  ['sim/holytime', M_sim_holytime],
  ['sim/selling', M_sim_selling],
  ['sim/mending', M_sim_mending],
  ['sim/salttrip', M_sim_salttrip],
  ['sim/market', M_sim_market],
  ['sim/notices', M_sim_notices],
  ['sim/trading', M_sim_trading],
  ['sim/goalpath', M_sim_goalpath],
  ['sim/opportunities', M_sim_opportunities],
  ['sim/overview', M_sim_overview],
  ['sim/society', M_sim_society],
  ['sim/villagename', M_sim_villagename],
  ['sim/lifecycle', M_sim_lifecycle],
  ['sim/meetings', M_sim_meetings],
  ['sim/round', M_sim_round],
  ['sim/reasons', M_sim_reasons],
  ['sim/planview', M_sim_planview],
  ['sim/points', M_sim_points],
  ['sim/ahead', M_sim_ahead],
  ['sim/projectview', M_sim_projectview],
  ['sim/whogoes', M_sim_whogoes],
  ['sim/strip', M_sim_strip],
  ['sim/scenarios', M_sim_scenarios],
  ['sim/villagemap', M_sim_villagemap],
  ['sim/clock', M_sim_clock],
  ['sim/saves', M_sim_saves],
] as const;
// Each module names what it gives the page beside its exports (VB-1944): `PAGE: [name, ...]` in its returned namespace, an entry the
// export's own name or [the name on Sim, the export's name]; `grep -rn "PAGE: \[" src` finds them. Sim joins the lists in the order
// of PAGE_MODULES; a name given twice, or also composed below, throws at load. What is left here composes several
// modules, or wraps one for the page: the skip's aids, the reads through the actor view, the debug list, the replay.

// The joined names as a type (VB-2124): each module's PAGE list, `as const`, read as {name on Sim: the export's type}, so the page's
// checker (tsconfig.page.json) knows every name Sim gives and a misspelt one fails.
type PageEntry = string | readonly [string, string];
type Given<NS> = NS extends { PAGE: readonly PageEntry[] }
  ? {
      [
        E in NS['PAGE'][number] as E extends readonly [infer N extends string, string] ? N : E & string
      ]: E extends readonly [string, infer X extends keyof NS] ? NS[X] : E extends keyof NS ? NS[E] : never;
    }
  : unknown;
type Both<U> = (U extends unknown ? (u: U) => void : never) extends (i: infer I) => void ? I : never;
type Joined = Both<Given<(typeof PAGE_MODULES)[number][1]>>;
const joined: Record<string, unknown> = {};
for (const [key, ns] of PAGE_MODULES) {
  if ((key as string) === 'sim' || !ns || typeof ns !== 'object' || !Array.isArray(ns.PAGE)) continue;
  const table: Record<string, unknown> = ns;
  for (const entry of ns.PAGE) {
    const [name, exp] = Array.isArray(entry) ? entry : [entry, entry];
    if (!(exp in ns)) throw new Error(`${key} gives the page ${name}, but exports no ${exp}`);
    if (Object.hasOwn(joined, name)) throw new Error(`${key} gives the page ${name}, already given`);
    joined[name] = table[exp];
  }
}

// What a pawn is doing, for its card: at or on its way to an occasion (VB-126), else as sim/agents tells it.
// its pastime and with whom (sim/pastimes, VB-1552),
const describe = (st: State, id: number) => occasionLabel(st, st.agents[id]) || pastimeLine(st, id) || doing(st, id);

// The outer levies body ({type, id}) lays and bears, with their terms and days named, read through the actor view (VB-1767).
const levies = (st: State, body: PartyRef) => leviesOf(actorView(st), body);

// Sim.command(st, cmd): the one door a controller issues through (VB-1757), keyed by the pawn it acts as (cmd.actor), each command
// recorded with its game time (sim/controller, st.commanded); Sim.points(st, pawn), the points open to its controller (sim/points)

// The skip's stop (VB-1101): sim/skip asks, when a year has run with no other stop, for the year's food in brief.
const skipAids = {
  brief(st: State, vid: number | null) {
    if (vid === null) return '';
    const s = villageSummary(st, vid);
    return `the last harvest ${Math.round(s.harvest.rations)} rations, the village's food lasts ${Math.round(s.food.days)} days`;
  },
};
const skipStop = (st: State, from: Parameters<typeof skipStopWith>[1]) => skipStopWith(st, from, skipAids);
// What a pawn may do here (and at tile `near`), read through its actor view (sim/opportunities).
const opportunities = (st: State, id: number, near = null) => forPawn(st, actorView(st, id), id, near);
// The plan record (VB-1752; sim/steps), read through the actor view: why(st, task), the chain of steps above a task, the one that
// opened it first; plans(st, {type, id}), a body's record, a copy, with its agent (the head, the alderman, the pawn itself).

const why = (st: State, j: Job) => Steps.chain(actorView(st), j);
function plans(st: State, body: PartyRef) {
  const view = actorView(st),
    r = Steps.recordOf(view, body);
  if (r)
    r.agent =
      body.type === 'household'
        ? (view.households[body.id].holder ?? null)
        : body.type === 'village'
          ? (M_sim_questions.agentOf(view, body.id) ?? null)
          : body.id;
  // a household's labour budget and its season's fit beside its season's steps (sim/levies, VB-1778)
  const plan = r && body.type === 'household' ? view.plans.households.get(body.id) : null;
  if (r && plan) {
    r.budget = plan.budget ? { ...plan.budget, weeks: plan.budget.weeks.slice() } : null;
    r.fit = plan.fit ? JSON.parse(JSON.stringify(plan.fit)) : null;
  }
  return r;
}
// Who of household hh may carry a gift of its holder's to household `to` (VB-1111): its members the verb `give` takes as the carrier,
// by the verb's own check (sim/offers giftOf), the holder first, then the others by id; none within one farmstead, where nothing is carried.
const giftCarriers = (st: State, hh: Household, to: Parameters<typeof M_sim_offers.giftOf>[2]) =>
  [hh.holder, ...hh.members.filter((id) => id !== hh.holder)].filter(
    (id) =>
      id !== null &&
      typeof M_sim_offers.giftOf(st, hh.holder, to, { good: 'grain', n: 1, carrier: id }, 'player') !== 'string',
  );
// The facade's direct mutators are debug (VB-681): the world's hand, for the page's debug drawer and the tests, never a pawn's act; a
// pawn acts by a verb (command, queue, head), whose check asks its right. tests/commands.js holds that none is a verb and that the page
// calls them only from its drawer.
// The world's rules run out of turn (refreshRoles, updateTies, refreshInterests, countDemand: the clock runs them) are its hand too (VB-1756).
const DEBUG = [
  'setOwner',
  'killPawn',
  'retireHolder',
  'holdMeetings',
  'askAll',
  'refreshRoles',
  'updateTies',
  'refreshInterests',
  'countDemand',
];

// Sim.replay(st, entries): the commands recorded since a save (entries of st.commanded, in order: a run's own record past the length the
// saved state's had), given again on st, the save loaded, each at its game time, the clock advanced to it (VB-1757). The run then goes
// on as it went, its record again the same. The frame (which pawn is played: Sim.inhabit, uninhabit, succeed), the debug drawer's
// direct mutators and the page's flags are not commands and are not recorded: a run that changed them since the save is not replayed.
function replay(st: State, entries: { tick: number; cmd: Command }[]) {
  for (const e of entries) {
    if (e.tick < st.tick) throw new Error(`replay: a command at tick ${e.tick}, the run at ${st.tick}`);
    advance(st, (e.tick - st.tick) / TICKS);
    command(st, JSON.parse(JSON.stringify(e.cmd)));
  }
  return st;
}

// The ops of the verb `plan` on a list of tasks (sim/controller taskOps).
const TASK_OPS = ['add', 'remove', 'move', 'keep', 'hand', 'date', 'start', 'lay', 'cut'];
const composed = {
  landing: M_sim_landing,
  Culture: M_culture,
  replay,
  DEBUG,
  opportunities,
  describe,
  // (st, pawn, op, args): pawn's verb `plan` on its own plan (VB-1754; sim/plans, its ops sim/controller's PLAN_OPS), a facade; a task
  // op of a household's head is on the household's plan (sim/steps taskHolder; Kim, 3 Dec: the head's tasks are the household's)
  plan: (st: State, id: number, op: string, args?: VerbArgs['plan'] | null) => {
    if (!Number.isInteger(id) || !st.pawns[id]) return `there is no pawn ${id}`;
    const h = TASK_OPS.includes(op) ? Steps.taskHolder(st, id) : id;
    return command(st, {
      actor: id,
      verb: 'plan',
      target: typeof h === 'number' ? { type: 'pawn', id } : h,
      args: { ...(args || {}), op },
      source: 'player',
    });
  },
  levies, // the outer levies a body lays and bears, with their terms, through the actor view (VB-1767)
  why,
  plans,
  // VB-1172: the tiles of the booths staked and not yet raised (each its maker's plan), for the page's ring of stakes; and (VB-1666)
  // the house tiles of the farms whose shelter is being raised (farmstead.shelter, built null), after them
  stakedBooths: (st: State) => {
    const out = [];
    stakedEach(st, (plan) => out.push(plan.tile));
    for (const f of st.farmsteads) if (f.shelter && f.shelter.built === null) out.push(f.house);
    return out;
  },
  // Of those, the tiles whose ground is cleared, the first step of their building (Kim, 15 Dec: so that a site being built looks it)
  stakedBegun: (st: State) => {
    const out = [];
    stakedEach(st, (plan) => {
      if (plan.steps[plan.open].kind !== 'clearsite') out.push(plan.tile); // its ground cleared, the first step
    });
    for (const f of st.farmsteads) if (f.shelter && f.shelter.built === null && f.shelter.cleared) out.push(f.house);
    return out;
  },
  moveCost: (st: State, pawn: number, tile: number) => M_sim_camp.moveCost(st, pawn, tile), // VB-1667
  giftCarriers,
  skipStop,
};
for (const name of Object.keys(composed))
  if (Object.hasOwn(joined, name)) throw new Error(`sim composes ${name}, which a module also gives the page`);
const Sim = { ...(joined as Joined), ...composed };
type SimAPI = typeof Sim;
declare global {
  var Sim: SimAPI;
}
export default Sim;

if (typeof globalThis !== 'undefined') globalThis.Sim = Sim; // the page script reads it; the bundle (VB-374) keeps the const local

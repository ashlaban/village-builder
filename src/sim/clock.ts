// @sys sim/clock: the calendar (one ordered table of what runs each step, hour, day, season and year) and Sim.advance
import type { State, Agent } from '../types.ts';
import type { Cal } from './rules.ts';
import * as Hand from './hand.ts';
import * as M_sim_graph from './graph.ts';
import * as M_sim_gifts from './gifts.ts';
import * as M_sim_keepown from './keepown.ts';
import * as M_sim_tradeparty from './tradeparty.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import { DAY, SEASON_DAYS, YEAR_DAYS, TICKS, cal, WORK, dark, HERD, SHOWN_DOY, FISH, ASK } from './rules.ts';
import { MATCH } from './roles.ts';
import { issue, register } from './commands.ts';
import { refreshRoutes, costChanged } from './routes.ts';
import { fadeWear } from './paths.ts';
import { log, startFold, foldHistory, commanded, unplanned } from './records.ts';
import { reckonSteps as reckonWinter, fallDue as climateDue, layGround, dateDue } from './climate.ts';
import { refreshHoursStep, ROW_STEPS, WINTER_AT, winterDay, winterStep } from './villagehours.ts';
import { seasonBegins, frostDay, frostSeen, winterAhead } from './weather.ts';
import { SOCIAL } from './ties.ts';
import { outdoors } from './encounters.ts';
import * as M_sim_projects from './projects.ts';
import { talkHour, fadeRelations } from './relations.ts';
import { reckonRenown } from './society.ts';
import { reckonVillages } from './villagename.ts';
import * as Works from './works.ts';
import { reckonLegacy } from './dynasty.ts';
import { lapseClaims } from './claims.ts';
import { lapsedStakes } from './stakes.ts';
import { growTrees } from './forest.ts';
import { herdsBack, halveGraze } from './grazing.ts';
import { spreadForest } from './spread.ts';
import { herdsDay, spring } from './herds.ts';
import { decay as lyingDecay } from './lying.ts';
import { frost as droveFrost } from './droving.ts';
import * as Stores from './stores.ts';
import * as M_sim_obligations from './obligations.ts';
import * as M_sim_pottery from './pottery.ts';
import { feedHousehold, spoilGrain } from './hunger.ts';
import { offerSteps } from './offers.ts';
import { fellShort } from './help.ts';
import { obligedStep } from './obliged.ts';
import { fieldsDay, fieldsFrost, stooksDecay } from './fields.ts';
import { meadowsSpring, hayDecay } from './meadows.ts';
import { herdPlansSpring, herdPlansTurn } from './herdplan.ts';
import { GRASSCLAIM, farmsClaim } from './grassclaims.ts';
import { passageDay } from './passage.ts';
import { byreDay, milkDone, autumnCounts, strays, shearing } from './byre.ts';
import { PLACED, placeSteps } from './placed.ts';
import { recount, deerGraze, browseCrops } from './deer.ts';
import { wearDay as leatherWear } from './leather.ts';
import { lapsedFarmClaims } from './farmclaims.ts';
import * as M_sim_building from './building.ts';
import { houseStructure } from './house.ts';
import { boatsRot } from './drying.ts';
import * as Workdays from './workdays.ts';
import * as Days from './days.ts';
import { onDuty } from './controller.ts';
import * as M_sim_sites from './sites.ts';
import { carriedOn } from './kinds.ts';
import * as M_sim_hands from './hands.ts';
import { travelling, placeOf } from './pose.ts';
import { ownTime } from './pastimes.ts';
import { reckonAll } from './work.ts';
import { finish } from './rests.ts';
import type { Rests } from './rests.ts';
import { placeByDoor, release, dropJob, stepAgents, rest, ordered } from './agents.ts';
import { fetchGoesOn, feedAway, dayAway, siteLodgers, strayConsignments } from './journeys.ts';
import * as M_sim_sleepers from './sleepers.ts';
import { playerStep } from './player.ts';
import * as Faith from './faith.ts';
import { occasionsDue, callMeetings, VILLAGE_STEPS } from './occasions.ts';
import { riteDay, callRites, eveningDay, callEvenings, parishes, planHolyDays } from './venues.ts';
import { packStep } from './gathering.ts';
import { fairHour } from './fair.ts';
import { markWorth } from './wealth.ts';
import * as M_sim_levies from './levies.ts';
import * as M_sim_voice from './voice.ts';
import { takeDay, startDay, abed, dutyRound, eveningCall, getAhead } from './day.ts';
import { refreshSteps, morningReview } from './jobs.ts';
import { MORNING, SETOUT } from './plandays.ts';
import { ownRung } from './upgrade.ts';
import { journeysDue } from './journeyplan.ts';
import { takeIn } from './service.ts';
import { dailyLife, deathSteps } from './lifecycle.ts';
import { meetingStage, MEETING_STAGES, MEETING, nightCulture, NIGHT_STEPS } from './meetings.ts';
import { askingSteps, lapseStale } from './asking.ts';
import { betrothalDay } from './betrothal.ts';
import { dayOff, wornDay } from './worn.ts';
import { restsOfDay } from './resting.ts';
import { movingDay } from './moving.ts';
import { fosterDay } from './fostering.ts';
import { anyAway } from './fosterlings.ts';
import { villageYear, matchSteps } from './round.ts';
import { dailyBirths } from './births.ts';

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/clock', {
  year: {},
});

// ---- the calendar (VB-241) ----
// CALENDAR is everything the clock runs, in the order it runs: each 6-minute step walks the table once, top to bottom, and runs each
// entry whose cadence and place the step reached and whose guard holds. The order decides outcomes (target-v2 3.3), so it is written
// here and nowhere else; tests/clock.js checks required ordering relationships; tests/spread.js exercises scheduled phases.
// An entry: {every, at, when, owner, run, note}.
//   every: 'step' | 'hour' | 'day' | 'season' | 'year', how often it comes round.
//   at: its place within that cadence, {hour, tick, season, sday, doy}. hour is the hour of the day; tick the 6-minute step counted
//     from the start of that hour (of hour 0 when no hour is given), so a tick may run past its hour (the night's culture, steps 1 to 40
//     of the day); either may be a range [from, to), to excluded. Left out: a 'step' entry runs on every step and an 'hour' entry at
//     the first step of every hour; a 'day', 'season' or 'year' entry at midnight (hour 0, tick 0). The date is for the long cadences
//     only: a 'season' entry runs on day sday of each season (0 when left out); a 'year' entry on day doy of the year, or on day sday
//     of season, (day 0 of the year when neither is given).
//   when: (st, c) => boolean, a guard that is not a place in the calendar: st.cenv, a list that is not empty, or a time that moves
//     with the date (the dark's end). Left out: always.
//   owner: the module whose rule the entry runs (a module of src/); note: what it is, in a few words.
//   run: (st, c, n): c is cal() of the step's hour (null for a 'step' entry with no date and no guard, which reads its own time), n
//     the step of the day (0 to DAY * TICKS - 1).
// It is code, never saved: compiled and frozen as this module loads (the last module before Sim, so nothing can register later).
// To add an entry: insert it below where it should run, add a focused test for any new scheduling relationship.
const STEPS_A_DAY = DAY * TICKS,
  mod = (x: number, m: number) => ((x % m) + m) % m;
const cenv = (st: State) => !!st.cenv;
// The autumn frost falls on the year's own day (sim/weather frostDay, VB-354), at its first step.
const AUTUMN = 2,
  frosty = (st: State, c: Cal) => c.season === AUTUMN && c.sday === frostDay(st);
type Place = {
  hour?: number | [number, number];
  tick?: number | [number, number];
  season?: number;
  sday?: number;
  doy?: number;
};
type Entry = {
  every: 'step' | 'hour' | 'day' | 'season' | 'year';
  at?: Place;
  when?: (st: State, c: Cal) => boolean;
  owner: string;
  note: string;
  run(st: State, c: Cal | null, n: number): Rests | void; // a pass that may rest part way (sim/rests), or done at once
};
const CALENDAR: Entry[] = [
  // ---- the season's weather, first of all that runs on a season's first step (VB-354) ----
  {
    every: 'season',
    owner: 'sim/weather',
    note: "a season begins: its warmth and wetness drawn (on spring's, the year's thaw and frost first)",
    run: (st: State, c: Cal) => seasonBegins(st, c),
  },
  {
    every: 'season',
    when: cenv,
    owner: 'sim/society',
    note: "a little of each adult's standing turns into renown",
    run: (st: State) => reckonRenown(st),
  },
  {
    every: 'season',
    owner: 'sim/works',
    note: 'the bridges and churches given are looked at: one too rotten is closed, one past its life falls in',
    run: (st: State) => Works.season(st),
  },
  {
    every: 'season',
    when: cenv,
    owner: 'sim/faith',
    note: 'beliefs drift, and each parish settles what it teaches',
    run: (st: State) => Faith.season(st, parishes(st)),
  },
  {
    every: 'season',
    owner: 'sim/venues',
    note: "each parish's holy days of the season laid on its villages' plans, for the households to plan round",
    run: (st: State) => planHolyDays(st),
  },
  {
    every: 'season',
    when: cenv,
    owner: 'sim/villagename',
    note: "each village's standing is reckoned, and a little of it turns into its renown",
    run: (st: State) => reckonVillages(st),
  },
  {
    every: 'year',
    when: cenv,
    owner: 'sim/dynasty',
    note: "a little of its living kin's renown turns into each dynasty's legacy",
    run: (st: State) => reckonLegacy(st),
  },
  // ---- the winter's dates (VB-807): reckoned on autumn's first step, after its weather; each falls at 4:00 of its day (VB-808) ----
  {
    every: 'season',
    when: (st: State, c: Cal) => c.season === AUTUMN,
    owner: 'sim/climate',
    note: "the winter reckoned, in its warmth (drawn ahead): each tile's dates follow from its curve",
    run: (st: State, c: Cal) => reckonWinter(st, c.year, winterAhead(st)),
  },
  {
    every: 'day',
    at: { hour: 4 }, // sim/climate's DATE_HOUR: when nobody is out (VB-808)
    when: (st: State) => dateDue(st, st.t),
    owner: 'sim/climate',
    note: "a day of the winter's dates falls due: the tiles its dates fall on, and a line for each date's first fall",
    run: (st: State) => climateDue(st, st.t),
  },
  // ---- each hour, at its first step ----
  {
    every: 'hour',
    owner: 'sim/sleepers',
    note: "each pawn's sleep owed reckoned, and in the working day one that owes a night sleeps (VB-1645)",
    run: (st: State, c: Cal) => M_sim_sleepers.hour(st, c),
  },
  {
    every: 'hour',
    at: { hour: [SOCIAL.talk.from, SOCIAL.talk.to] },
    when: cenv,
    owner: 'sim/relations',
    note: 'talk at its turns, and the hours at home',
    run: (st: State, c: Cal) => talkHour(st, c.hour, outdoors(st, placeOf)),
  },
  {
    every: 'hour',
    when: (st: State, c: Cal) => c.hour === Math.ceil(dark(c)[1]),
    owner: 'sim/agents',
    note: 'the dark ends: everyone indoors is by their door',
    run: (st: State) => {
      if (!st.living) throw new Error('calendar: st.living is not set (sim/records)');
      for (const id of st.living) {
        const a = st.agents[id];
        if (a.inside && !a.job) placeByDoor(st, a);
      }
    },
  },
  {
    every: 'hour',
    when: (st: State) => !!st.fair && st.fair.loads.length > 0,
    owner: 'sim/fair',
    note: 'the fair: the dealers at a gathering swap, and those home again unload (VB-302)',
    run: (st: State, c: Cal) => fairHour(st, c),
  },
  {
    every: 'hour',
    at: { hour: 0, tick: [MORNING.from, MORNING.from + MORNING.last + 1] },
    owner: 'sim/jobs',
    note: "the day's planning, spread over the night: the villages, then a share of the households a step (sim/plandays MORNING)",
    run: (st: State, c: Cal, n: number) => morningReview(st, c, n - MORNING.from),
  },
  {
    every: 'hour',
    at: { hour: [WORK[0], WORK[1] + 1] },
    owner: 'sim/jobs',
    note: "the day's reviews of the standing plans (sim/plandays reviewHour)",
    run: (st: State, c: Cal) => refreshSteps(st, c, false, null, null),
  },
  {
    every: 'hour',
    owner: 'sim/journeyplan',
    note: 'the journeys planned that are due set out in the working day; one whose goer is gone is called off',
    run: (st: State) => journeysDue(st),
  },
  {
    every: 'hour',
    owner: 'sim/journeys',
    note: 'the goods set aside whose trip left their plan without setting out are let go',
    run: (st: State) => strayConsignments(st),
  },
  {
    every: 'hour',
    at: { hour: [WORK[0], WORK[1]] },
    owner: 'sim/upgrade',
    note: 'a camp left to itself: its head places the farmstead, and begins the cottage once the booth stands (VB-1658)',
    run: (st: State) => ownRung(st),
  },
  {
    every: 'hour',
    at: { hour: [WORK[0] - 1, WORK[1]] },
    owner: 'sim/voice',
    note: "a member's leave (its head's dated grant) begins at its hour (VB-1763)",
    run: (st: State) => M_sim_voice.hour(st),
  },
  {
    every: 'hour',
    at: { hour: 0, tick: MORNING.from + MORNING.last },
    owner: 'sim/voice',
    note: "after the morning's allotment, the members' own asks of leave (VB-1555)",
    run: (st: State) => M_sim_voice.morning(st),
  },
  {
    every: 'hour',
    at: { hour: WORK[1] },
    owner: 'sim/agents',
    note: 'the work day ends: the tasks under work are reckoned (VB-472), and everyone free goes home',
    *run(st: State) {
      reckonAll(st);
      yield;
      if (!st.living) throw new Error('calendar: st.living is not set (sim/records)');
      for (const liveId of st.living) {
        const a = st.agents[liveId];
        if (st.pawns[a.id].died) continue;
        if (Hand.held(a) > 0) continue; // finish the delivery first
        if (ordered(st, a.id)) continue; // the player's command says otherwise (VB-169), its plan does not (Kim, 30 Dec 2026)
        if (a.occasion !== null) continue; // at an occasion until its end (sim/occasions, VB-126)
        if (travelling(a)) continue; // on the road it sleeps where it stopped (VB-287)
        if (fetchGoesOn(st, a)) continue; // a small child fetched to its new home, and its fetcher (sim/journeys, VB-1240)
        if (a.job && carriedOn(st, a.job)) continue; // a task lived by, finished (VB-1547)
        release(st, a, true); // a trip cut at its work carries its yield home (sim/agents tripHome, VB-1748)
        if (!a.inside && !(Hand.held(a) > 0)) issue(st, { actor: a.id, verb: 'goHome', source: 'planner' });
        yield;
      }
    },
  },
  {
    every: 'hour',
    at: { hour: WORK[1] },
    when: (st: State, c: Cal) => Workdays.isDay(st, c),
    owner: 'sim/workdays',
    note: "a village's work day ends: who turned out and who stayed away (VB-120); its jobs left free are taken down",
    run: (st: State, c: Cal) => {
      for (const v of st.villages) Workdays.judge(st, v, c);
      for (const j of [...st.jobs.values()]) if (Workdays.isWorkdayJob(j) && !j.claims.length) dropJob(st, j);
    },
  },
  {
    every: 'hour',
    at: { hour: [WORK[1], MATCH.day.evening] },
    owner: 'sim/day',
    note: 'the evening: a task that may be begun after work (firewood for a cold house), open and unmanned, calls a hand at home (VB-1547)',
    run: (st: State, c: Cal) => eveningCall(st, c),
  },
  // ---- each day, at midnight: the households, the land ----
  {
    every: 'day',
    owner: 'sim/hunger',
    note: 'the cows are milked, the fire burns wood (a house without is cold), the meal is cooked and eaten, grain and ale spoil',
    run: (st: State, c: Cal) => {
      if (!st.liveHouseholds) throw new Error('calendar: st.liveHouseholds is not set (sim/records)');
      const ended = cal(st.t - 1);
      for (const liveId of st.liveHouseholds) {
        const hh = st.households[liveId];
        if (hh.dissolved) continue;
        // the day's fire first, then the meal (VB-327: the cold reaches health); a booth farm's household with no roof yet sleeps
        // under the open sky (VB-1544)
        const f = hh.farmstead === null ? null : st.farmsteads[hh.farmstead],
          open = !!f && f.rung === 'shelter' && M_sim_building.roofless(st, hh);
        if (hh.herds.length) milkDone(st, hh, ended);
        feedHousehold(st, hh, c.season, open ? 'none' : undefined);
        spoilGrain(st, hh);
        Stores.spoilAle(st, hh);
      }
    },
  },
  {
    every: 'day',
    when: (st: State) => !!st.obligations,
    owner: 'sim/keepown',
    note: "after the meal, the keep's own set aside for each retired pawn, and an unplayed one's gift from it to kin short (VB-2097)",
    run: (st: State) => M_sim_keepown.keepDay(st),
  },
  {
    every: 'day',
    at: { hour: WORK[0] }, // a trip sets out only in a day's walking (sim/rules setsOut)
    owner: 'sim/gifts',
    note: "a pawn's stake lying at another house than its home is fetched home (VB-1696)",
    run: (st: State) => M_sim_gifts.fetchStakes(st),
  },
  {
    every: 'day',
    at: { hour: WORK[0] }, // a trip sets out only in a day's walking (sim/rules setsOut)
    when: (st: State) => M_sim_tradeparty.called(st),
    owner: 'sim/tradeparty',
    note: 'a trading party called has its carriers named; one nobody joined, or whose loads never came in, is given up',
    run: (st: State) => M_sim_tradeparty.partyDay(st),
  },
  {
    every: 'day',
    owner: 'sim/worn',
    note: 'the hours each pawn worked in the day just ended are taken into those of late',
    run: (st: State) => wornDay(st),
  },
  {
    every: 'day',
    owner: 'sim/resting',
    note: "a head that plans for itself rests its worn people today, unless the farm's work presses",
    run: (st: State, c: Cal) => restsOfDay(st, c),
  },
  {
    every: 'day',
    when: (st: State) => !!(st.workDue && st.workDue.length),
    owner: 'sim/agents',
    note: "after the meal a hand's rate may differ: the tasks under work are reckoned (VB-472)",
    run: (st: State) => reckonAll(st),
  },
  {
    every: 'day',
    when: (st: State) => st.away.length > 0,
    owner: 'sim/journeys',
    note: 'those away from home eat what they carry (VB-287, VB-783), and a lodger whose stay is over comes home',
    run: (st: State) => feedAway(st),
  },
  {
    every: 'day',
    owner: 'sim/stores',
    note: 'the village store spoils too',
    run: (st: State) => Stores.villageDay(st),
  },
  { every: 'day', owner: 'sim/forest', note: 'trees grow', run: (st: State) => growTrees(st) },
  {
    every: 'day',
    owner: 'sim/spread',
    note: 'the forest spreads into open land it borders, unless kept open (VB-091)',
    run: (st: State) => spreadForest(st),
  },
  {
    every: 'day',
    owner: 'sim/claims',
    note: 'unworked claims lapse, and the stakes and farm claims on them',
    run: (st: State) => {
      const lapsed = lapseClaims(st);
      lapsedStakes(st, lapsed);
      M_sim_sites.lapsedSites(st, lapsed);
      lapsedFarmClaims(st, lapsed);
    },
  },
  {
    every: 'day',
    owner: 'sim/paths',
    note: 'paths fade; a changed stage changes the cost of walking it',
    run: (st: State) => fadeWear(st, (tile: number) => costChanged(st, tile)),
  },
  {
    every: 'day',
    owner: 'sim/passage',
    note: 'fields in crop, and meadows in grass where the custom says so, are closed to routes through them (VB-816)',
    run: (st: State, c: Cal) => passageDay(st, c),
  },
  { every: 'day', owner: 'sim/routes', note: 'cached routes refreshed', run: (st: State) => refreshRoutes(st) },
  {
    every: 'day',
    owner: 'sim/fields',
    note: 'crops grow, untended fields go wild',
    run: (st: State, c: Cal) => fieldsDay(st, c),
  },
  {
    every: 'day',
    when: (st: State, c: Cal) => c.season === AUTUMN,
    owner: 'sim/fields',
    note: "the autumn frost takes the crops still out, on each field's tile's own day (sim/weather frostDayAt; Kim, 19 Dec 2026)",
    run: (st: State, c: Cal) => fieldsFrost(st, c),
  },
  {
    every: 'day',
    owner: 'sim/clock',
    note: 'an empty farm whose house has worn to nothing becomes a ruin',
    run: (st: State) => {
      // the house wears in closed form, empty or not (sim/house houseCondition, VB-2137); not while a claimant mends the farm (VB-033,
      // its restoration VB-123)
      for (const f of st.farmsteads)
        if (f.household === null && !f.ruin && !M_sim_projects.onFarm(st, f.id) && houseStructure(st, f) <= 0) {
          f.ruin = true;
          st.farmDirty.add(f.id);
        }
    },
  },
  {
    every: 'day',
    owner: 'sim/building',
    note: 'booths unkept rot away (VB-784)',
    run: (st: State) => M_sim_building.rotBooths(st),
  },
  // ---- the animals ----
  {
    every: 'day',
    owner: 'sim/herds',
    note: 'a new grazing spot for a herd whose old one was built on',
    run: (st: State, c: Cal) => herdsDay(st, c),
  },
  {
    every: 'year',
    at: { doy: HERD.springDay },
    owner: 'sim/herds',
    note: 'spring: the animals age, die, calve and lamb',
    run: (st: State) => spring(st),
  },
  {
    every: 'year',
    at: { doy: HERD.shear },
    owner: 'sim/byre',
    note: 'summer day 1: the sheep are shorn',
    run: (st: State) => shearing(st),
  },
  {
    every: 'year',
    owner: 'sim/pottery',
    note: 'a quarter of the pots break (VB-366)',
    run: (st: State) => M_sim_pottery.breakAll(st),
  },
  { every: 'year', owner: 'sim/meadows', note: 'the meadows are grass again', run: (st: State) => meadowsSpring(st) },
  {
    every: 'year',
    owner: 'sim/herdplan',
    note: "the year's haymaking joins the plan of a head that plans by hand",
    run: (st: State) => herdPlansSpring(st),
  },
  {
    every: 'year',
    at: { doy: SHOWN_DOY },
    owner: 'sim/herdplan',
    note: "the head's plan of its animals goes on to its next year",
    run: (st: State) => herdPlansTurn(st),
  },
  {
    every: 'year',
    at: { doy: GRASSCLAIM.day },
    owner: 'sim/grassclaims',
    note: "the herds out: farms claim what serves them better of a neighbour's pasture (Kim, 30 Dec 2026)",
    run: (st: State) => farmsClaim(st),
  },
  {
    every: 'day',
    owner: 'sim/fields',
    note: "stooks still out lose the day's share by the weather on their tile (VB-2001; Kim 20 Dec 2026)",
    run: (st: State) => stooksDecay(st),
  },
  {
    every: 'day',
    owner: 'sim/meadows',
    note: "mown hay still lying loses the day's share by the weather on its tile (VB-2001; Kim 20 Dec 2026)",
    run: (st: State) => hayDecay(st),
  },
  {
    every: 'day',
    when: (st: State) => st.lying !== undefined,
    owner: 'sim/lying',
    note: "food and fodder lying out lose the day's share by the weather on their tile (VB-1910; Kim 20 Dec 2026)",
    run: (st: State) => lyingDecay(st),
  },
  {
    every: 'day',
    when: frosty,
    owner: 'sim/droving',
    note: 'a herd left at a farm with nobody to keep it is taken in by the farm or lost (VB-674)',
    run: (st: State) => droveFrost(st),
  },
  {
    every: 'day',
    owner: 'sim/byre',
    note: 'food spoils, manure rots, the stalled herds eat their hay',
    run: (st: State, c: Cal) => byreDay(st, c),
  },
  {
    every: 'year',
    at: { season: 0, sday: FISH.from },
    owner: 'sim/drying',
    note: 'the ice is gone: a boat untarred too long has rotted (VB-301); heads weigh a boat at their look (VB-678)',
    run: (st: State) => boatsRot(st),
  },
  {
    every: 'year',
    at: { doy: PLACED.day },
    owner: 'sim/placed',
    note: 'heads offer the cattle their hay will not winter to a keeper (Kim, 26 Dec 2026)',
    run: (st: State) => placeSteps(st, false),
  },
  {
    every: 'year',
    at: { doy: PLACED.ewesDay },
    owner: 'sim/placed',
    note: 'and the ewes nobody has bought at the door (Kim, 27 Dec 2026)',
    run: (st: State) => placeSteps(st, true),
  },
  {
    every: 'year',
    at: { doy: HERD.countDay },
    owner: 'sim/byre',
    note: 'the autumn count: what goes to slaughter',
    run: (st: State) => autumnCounts(st),
  },
  {
    every: 'day',
    owner: 'sim/byre',
    note: 'cattle left unherded yesterday may stray into a crop (VB-136)',
    run: (st: State, c: Cal) => strays(st, c),
  },
  {
    every: 'day',
    owner: 'sim/grazing',
    note: 'the herds on the pasture have grazed the day; one left on the road is back by its farm (VB-136)',
    run: (st: State, c: Cal) => herdsBack(st),
  },
  {
    every: 'year',
    owner: 'sim/grazing',
    note: 'the grazing pressure halves (VB-136); the grass of the year still to grow',
    run: (st: State) => halveGraze(st),
  },
  {
    every: 'year',
    owner: 'sim/deer',
    note: "the forest edges counted again: each region's capacity for roe deer (VB-139)",
    run: (st: State) => recount(st),
  },
  {
    every: 'day',
    owner: 'sim/deer',
    note: 'the roe deer graze the forest edges (VB-139)',
    run: (st: State, c: Cal) => deerGraze(st, c),
  },
  {
    every: 'day',
    when: (st: State, c: Cal) => c.season === 1,
    owner: 'sim/deer',
    note: 'in summer, roe deer may get into a crop by a wood through a broken fence (VB-139)',
    run: (st: State) => browseCrops(st),
  },
  {
    every: 'day',
    owner: 'sim/leather',
    note: "a day's wear of each household's shoes, and of its team's harness (VB-911)",
    run: (st: State) => leatherWear(st),
  },
  // ---- the people ----
  {
    every: 'day',
    when: cenv,
    owner: 'sim/lifecycle',
    note: "ages, coming of age, orphans, the day's ties",
    run: (st: State) => dailyLife(st),
  },
  {
    every: 'season',
    when: cenv,
    owner: 'sim/relations',
    note: 'faded memories forgotten, ties to the dead dropped',
    run: (st: State) => fadeRelations(st),
  },
  {
    every: 'day',
    when: (st: State) => !!st.cenv && !!st.naturalDeaths,
    owner: 'sim/lifecycle',
    note: 'the death rolls',
    run: (st: State) => deathSteps(st),
  },
  { every: 'day', when: cenv, owner: 'sim/births', note: 'births', run: (st: State) => dailyBirths(st) },
  {
    every: 'day',
    at: { hour: WORK[0] }, // what a yes sets going (a gift fetched, a loan carried) sets out in a day's walking (sim/rules setsOut)
    when: cenv,
    owner: 'sim/offers',
    note: 'offers due close, the unanswered answered by their pawns (VB-293, VB-690)',
    run: (st: State) => (lapseStale(st), offerSteps(st)),
  },
  {
    every: 'day',
    at: { hour: ASK.hour },
    when: cenv,
    owner: 'sim/asking',
    note: 'the askings due: each who seeks reviews its wish and makes its offer (a match answered within days, the rest at the moving round; VB-823)',
    run: (st: State) => askingSteps(st),
  },
  {
    every: 'day',
    at: { hour: ASK.hour },
    when: (st: State) => !!st.betrothals && st.betrothals.length > 0,
    owner: 'sim/betrothal',
    note: 'the betrothed: a pair whose day has come marries; one not played names its day once its home stands and both are fed; one past its years lapses',
    run: (st: State) => betrothalDay(st),
  },
  {
    every: 'day',
    at: { hour: ASK.hour },
    when: cenv,
    owner: 'sim/moving',
    note: "the mended farms: a claimant not played moves in once its head says yes and it has a winter's food",
    run: (st: State) => movingDay(st),
  },
  {
    every: 'day',
    at: { hour: ASK.hour },
    when: anyAway,
    owner: 'sim/fostering',
    note: 'the children in another house: home at 14, a pupil at 18, or sooner for hunger there or the two heads enemies',
    run: (st: State) => fosterDay(st),
  },
  {
    every: 'day',
    at: { hour: ASK.hour },
    when: cenv,
    owner: 'sim/round',
    note: "wished matches, proposals and visits, each on the person's own asking day (Kim, 9 and 25 Dec 2026)",
    run: (st: State) => matchSteps(st),
  },
  {
    every: 'day',
    when: cenv,
    owner: 'sim/service',
    note: 'the short of people whose ask for food fell short yesterday taken in (VB-308, VB-691: sim/help fellShort)',
    run: (st: State) => {
      const short = fellShort(st);
      if (short.length) takeIn(st, short);
    },
  },
  // autumn day 9 from noon (sday 8), before the meetings of day 10 whose tie may read the table (VB-290): a village a step (VB-286)
  {
    every: 'year',
    at: { season: AUTUMN, sday: 8, hour: 12, tick: [0, ROW_STEPS] },
    owner: 'sim/villagehours',
    note: 'the walking hours between villages, a row a step (VB-286)',
    run: (st: State, c: Cal, n: number) => refreshHoursStep(st, n - 12 * TICKS),
  },
  // the day lake ice first bears in the middle band, from 5:00: the winter table, a village a step (VB-808)
  {
    every: 'day',
    at: { hour: WINTER_AT, tick: [0, ROW_STEPS] },
    when: winterDay,
    owner: 'sim/villagehours',
    note: "the walking hours between villages over a normal winter's ground, a row a step (VB-808)",
    run: (st: State, c: Cal, n: number) => winterStep(st, n - WINTER_AT * TICKS),
  },
  {
    every: 'year',
    at: { season: AUTUMN, sday: 9 },
    when: cenv,
    owner: 'sim/occasions',
    note: "the meeting's people called to the green (VB-126)",
    run: (st: State) => callMeetings(st),
  },
  // the day before the gathering (winter day 1), from the start of work: the goers lodged, then a village a step packs and walks to its
  // beds, then the gathering's days are called (VB-295)
  {
    every: 'year',
    at: { season: AUTUMN, sday: SEASON_DAYS - 1, hour: WORK[0], tick: [0, VILLAGE_STEPS + 2] },
    when: cenv,
    owner: 'sim/gathering',
    note: 'the goers to the gathering lodged, packed and asked to its days (VB-295)',
    run: (st: State, c: Cal, n: number) => packStep(st, n - WORK[0] * TICKS),
  },
  {
    every: 'day',
    when: (st: State, c: Cal) => riteDay(c),
    owner: 'sim/venues',
    note: "the season's rite called on each village green (VB-522)",
    run: (st: State) => callRites(st),
  },
  {
    every: 'day',
    when: (st: State, c: Cal) => eveningDay(c),
    owner: 'sim/venues',
    note: 'the evening on the green called in each village, on the last day of a game week (Kim, 27 Dec 2026)',
    run: (st: State) => callEvenings(st),
  },
  {
    every: 'day',
    owner: 'sim/wealth',
    note: "what each household is worth, marked as the year begins or at a new one's first midnight (VB-2267)",
    run: (st: State) => markWorth(st),
  },
  // ---- the year ----
  { every: 'year', owner: 'sim/clock', note: 'the year begins', run: (st: State, c: Cal) => newYear(st, c) },
  {
    every: 'year',
    owner: 'sim/stores',
    note: 'ledgers of dissolved households expire',
    run: (st: State) => Stores.prune(st),
  },
  {
    every: 'year',
    owner: 'sim/graph',
    note: "the dead's ended membership edges fold (VB-1698)",
    run: (st: State) => M_sim_graph.fold(st),
  },
  {
    every: 'year',
    owner: 'sim/records',
    note: "the record's fold of past years begins (VB-199)",
    run: (st: State) => startFold(st),
  },
  {
    every: 'year',
    when: (st: State) => !!st.obligations,
    owner: 'sim/obligations',
    note: 'the obligations closed two years ago or more are dropped (bounded state)',
    run: (st: State) => M_sim_obligations.prune(st),
  },
  {
    every: 'day',
    owner: 'sim/records',
    note: 'the fold goes on, a slice a day (VB-199)',
    run: (st: State) => foldHistory(st),
  },
  // ---- each step ----
  {
    every: 'step',
    owner: 'sim/occasions',
    note: 'those asked set out, and occasions end (VB-126)',
    run: (st: State) => occasionsDue(st),
  },
  {
    every: 'step',
    when: (st: State) => !!st.daysToday || !!st.obligationsDue,
    owner: 'sim/levies',
    note: "a day's calls come on duty and those who gave their hours go home (VB-462)",
    run: (st: State) => M_sim_levies.step(st),
  },
  {
    every: 'step',
    when: (st: State) => !!st.handsToday,
    owner: 'sim/hands',
    note: "the hands lent today who have given their hours go home, and a day's help closes with it (VB-470)",
    run: (st: State) => M_sim_hands.step(st),
  },
  {
    every: 'step',
    when: (st: State) => !!st.obligationsDue && st.obligationsDue.length > 0,
    owner: 'sim/obligations',
    note: 'the obligations whose term has ended go on to their next term, or are overdue (VB-310)',
    run: (st: State) => M_sim_obligations.step(st),
  },
  {
    every: 'step',
    at: { tick: [1, NIGHT_STEPS + 1] },
    when: cenv,
    owner: 'sim/meetings',
    note: "the night's culture, a settlement a step (VB-201)",
    run: (st: State, c: Cal, n: number) => nightCulture(st, n),
  },
  // ---- autumn: the meetings from noon of day 10, a village a step, then the cultures' years at 18:00 and the land meeting (VB-278);
  // the moving round's from noon of day 11: a village's round a step, then its three island-wide phases from 18:00 (VB-201, VB-277) ----
  {
    every: 'year',
    at: { ...MEETING, tick: [0, MEETING_STAGES] },
    when: cenv,
    owner: 'sim/meetings',
    note: "the meetings: a village's meeting a step, then the cultures' years and the land meeting (VB-278)",
    run: (st: State, c: Cal, n: number) => meetingStage(st, n - 12 * TICKS),
  },
  // the village year's reading (the moving round is gone: Kim, 9-11 Dec 2026; each job is done when asked)
  {
    every: 'year',
    at: { season: AUTUMN, sday: ASK.day, hour: 18 },
    when: cenv,
    owner: 'sim/round',
    note: 'the village year: wishes, who wants out, tenancies ended, cleared plots allotted afresh, the crowding read (no offers)',
    run: (st: State) => villageYear(st),
  },
];
// The year begins; the spring's forecast is gone (Kim, 11 Nov): its weather is named as each season begins (sim/weather).
function newYear(st: State, c: Cal) {
  log(st, `Year ${c.year} begins.`, { kind: 'year', n: c.year });
}
// Compiled once: each entry's steps of the day as a mask, and its date. A malformed entry fails here, at load.
const CADENCES = ['step', 'hour', 'day', 'season', 'year'],
  AT = ['hour', 'tick', 'season', 'sday', 'doy'];
function span(x: number | [number, number], hi: number, what: string, note: string) {
  const r: [number, number] = Array.isArray(x) ? x : [x, x + 1];
  if (!(r.length === 2 && Number.isInteger(r[0]) && Number.isInteger(r[1]) && r[0] >= 0 && r[0] < r[1] && r[1] <= hi)) {
    throw new Error(`calendar: ${note}: ${what} ${JSON.stringify(x)} is not in 0 to ${hi - 1}`);
  }
  return r;
}
function compile(e: Entry) {
  const at: Place = e.at || {},
    every = e.every,
    no = (k: keyof Place) => at[k] === undefined,
    bad = (why: string) => new Error(`calendar: ${e.note}: ${why}`);
  if (!CADENCES.includes(every)) throw bad(`no cadence ${every}`);
  if (typeof e.run !== 'function' || typeof e.owner !== 'string' || typeof e.note !== 'string')
    throw bad('an entry needs run, owner and note');
  for (const k of Object.keys(at)) if (!AT.includes(k)) throw bad(`no place at.${k}`);
  const dated = !no('season') || !no('sday') || !no('doy');
  if (dated && every !== 'season' && every !== 'year') throw bad('a date is for a season or a year entry');
  if (every === 'season' && (!no('season') || !no('doy'))) throw bad('a season entry takes sday only');
  if (every === 'year' && !no('doy') && (!no('season') || !no('sday'))) throw bad('doy, or season and sday');
  if (every === 'year' && no('season') !== no('sday')) throw bad('season and sday together');
  const steps = new Uint8Array(STEPS_A_DAY);
  if (every === 'step' && no('hour') && no('tick')) steps.fill(1);
  else if (every === 'hour' && no('hour')) {
    const [t0, t1] = span(at.tick ?? 0, TICKS, 'tick', e.note);
    for (let n = 0; n < STEPS_A_DAY; n++) if (n % TICKS >= t0 && n % TICKS < t1) steps[n] = 1;
  } else {
    const [h0, h1] = span(at.hour ?? 0, DAY, 'hour', e.note);
    const [t0, t1] = span(at.tick ?? 0, h1 - h0 > 1 ? TICKS : STEPS_A_DAY - h0 * TICKS, 'tick', e.note);
    for (let h = h0; h < h1; h++) for (let t = t0; t < t1; t++) steps[h * TICKS + t] = 1;
  }
  return Object.freeze({
    steps,
    run: e.run,
    when: e.when || null,
    bare: every === 'step' && !dated && !e.when,
    doy: every === 'year' && no('season') ? (at.doy ?? 0) : -1,
    season: every === 'year' ? (at.season ?? -1) : -1,
    sday: every === 'season' ? (at.sday ?? 0) : every === 'year' ? (at.sday ?? -1) : -1,
  });
}
const compiled = Object.freeze(CALENDAR.map(compile));
for (const e of CALENDAR) {
  if (e.at) Object.freeze(e.at);
  Object.freeze(e);
}
Object.freeze(CALENDAR);
// The table as rows, in order (tools/sim.js --report calendar, tests/clock.js): cadence, place, guard, owner, note.
const place = (at?: Place) =>
  Object.entries(at || {})
    .map(([k, v]) => `${k} ${Array.isArray(v) ? `${v[0]}-${v[1] - 1}` : v}`)
    .join(', ');
const calendarRows = () =>
  CALENDAR.map((e) => ({
    every: e.every,
    at: place(e.at),
    when: e.when ? 'guarded' : '',
    owner: e.owner,
    note: e.note,
  }));

// ---- the meter's laps (page/perf) ----
// Where a step's time goes, for a watcher outside: it is told -1 as a step begins and then each part's place in PARTS as the part ends,
// and reads a clock of its own, since the modules have none. It is told, never asked, so play is the same with or without one.
const PARTS = [
  ...calendarRows(),
  { every: 'step', at: '', when: '', owner: 'sim/player', note: "the player's queue, and the day's start" },
  { every: 'step', at: '', when: '', owner: 'sim/agents', note: 'the agents step: walking and working' },
  { every: 'step', at: '', when: '', owner: 'sim/day', note: 'free pawns decide what next, rest, obliged tasks' },
];
const OWN = CALENDAR.length; // the first part that is not a calendar entry
let watcher: ((part: number) => void) | null = null;
const watch = (f: ((part: number) => void) | null) => {
  watcher = f;
};

// ---- the clock (VB-235) ----
// @state st.tick: integer >= 0; the 6-minute steps done since hour 0, the clock's source of truth: an hour begins when st.tick % TICKS
//   is 0, and the hour, the day and the year the clock is working through are read from it (Math.floor(st.tick / TICKS) is the hour).
// @state st.t @open is st.tick / TICKS, written here only.
// Each 6-minute step that ends here runs the calendar's entries the step reached, in the table's order. The step of the day says what is
// due, so a save between two steps goes on. Nothing is allocated but the step's date, once, when an entry reads it.
function* stepEnds(st: State): Rests {
  const k = st.tick,
    hour = Math.floor(k / TICKS),
    n = mod(k, STEPS_A_DAY);
  let c = null;
  for (let i = 0; i < compiled.length; i++) {
    const e = compiled[i];
    if (!e.steps[n]) continue;
    if (e.bare) {
      const r = e.run(st, null, n);
      if (r) yield* r;
      if (watcher !== null) watcher(i);
      yield;
      continue;
    }
    if (c === null) c = cal(hour);
    if (
      (e.doy >= 0 && c.doy !== e.doy) ||
      (e.season >= 0 && c.season !== e.season) ||
      (e.sday >= 0 && c.sday !== e.sday)
    )
      continue;
    if (e.when !== null && !e.when(st, c)) continue;
    const r = e.run(st, c, n);
    if (r) yield* r;
    if (watcher !== null) watcher(i);
    yield;
  }
}
// The clock's arithmetic: moves st by `hours`, which must be whole 6-minute steps, a step at a time, calling each(st) after each. The
// page keeps the part of a step its frames have asked for and draws the pawns between steps (VB-244), so a seed is the same run in the
// page at any frame rate as headless. hours * TICKS is a float (0.7 * 10 is 7.000000000000001): it is taken as the whole number it is
// meant to be, so a run is the same by any chunks of whole steps. Any other number of hours, or a negative one, is refused with an
// error, not rounded (the orchestrator's choice for Kim, VB-244).
function stepsIn(hours: number) {
  const x = hours * TICKS,
    n = Math.round(x);
  if (!(Math.abs(x - n) < 1e-6) || n < 0)
    throw new Error(`advance: ${hours} hours is not a whole number of 6-minute steps`);
  return n;
}
function ticking(st: State, hours: number, each: (st: State) => void) {
  for (let n = stepsIn(hours); n > 0; n--) {
    st.tick++;
    st.t = st.tick / TICKS;
    each(st);
  }
}
const step = (st: State) => finish(stepSteps(st));
// One step, resting wherever a page may draw a frame (advanceWithin).
function* stepSteps(st: State): Rests {
  if (watcher !== null) watcher(-1);
  if (!st.w.ground) layGround(st); // the ground compiled at a run's first step (VB-808; a load compiles it at once)
  yield* stepEnds(st);
  playerStep(st); // the player's queue goes before the pawn's own logic (VB-169)
  const c = cal(st.t);
  const turn = (st.tick % (DAY * TICKS)) - WORK[0] * TICKS;
  if (turn >= 0 && turn < SETOUT.steps) yield* startDay(st, c, turn); // work starts: the days planned in the night begin
  if (watcher !== null) watcher(OWN);
  const all = stepAgents(st, c);
  if (watcher !== null) watcher(OWN + 1);
  yield;
  const own = st.controlled && st.controlled.length ? all.filter((a) => !unplanned(st, a.id)) : all, // any controller's pawn (VB-1745)
    sited = st.sites.length ? siteLodgers(st, own, c) : own, // a site's workers set out to lodge there (VB-787)
    idle = abed(st, st.away.length ? dayAway(st, sited) : sited); // a lodger works only what its stay names (VB-783); the ill keep to bed
  // each free pawn decides in turn, by the one decision the feeder makes for a pawn on its own plan (step 5c-2): a day owed or lent
  // (VB-462, VB-470), the next task of its household's day (VB-466); an automatic pawn with neither goes to its own time (it no longer
  // looks for work outside the plan: Kim, 11 Dec) (a pawn on its own plan stays idle, Kim 3 Dec)
  if (idle.length) {
    const onDuty = !!st.daysToday || !!st.handsToday;
    const left: Agent[] = []; // its own time after all have decided (a pastime may call another)
    for (const a of idle) {
      if (!freeAct(st, a, c, onDuty)) left.push(a);
      yield;
    }
    // one another's choice called to work meanwhile has none; one through its list early may get ahead (Kim, 14 Dec)
    for (const a of left) {
      if (!a.job && !getAhead(st, a, c)) ownTime(st, a);
      yield;
    }
  }
  rest(st, all); // one left free with nothing in hand looks again at the next step (VB-473)
  obligedStep(st); // the windows of the tasks a household gave its members (sim/obliged)
  if (watcher !== null) watcher(OWN + 2);
}
// A pawn on a plan of its own goes where the automatic step sends a free pawn (Kim, 5 Dec; step 5c-1, sim/controller feed): in the working
// hours to a day it owes or is lent for (dutyRound); to the work of the stay it is away on (dayAway: a stay's course, a journey's, is its
// own, so it is left to it); and to a far site's lodging (siteLodgers). True when that is where it is, or now goes. A member whose list ran
// out waits for the head's next plan (Kim, 11 Dec: no looking for work outside the plan).
onDuty((st: State, id: number) => {
  const a = st.agents[id];
  if (!a) return false;
  const c = cal(st.t),
    working = c.hour >= WORK[0] && c.hour < WORK[1],
    owes = working && (Days.on(st, id) !== null || M_sim_hands.on(st, id) !== null);
  if (a.away !== undefined) {
    if (!a.job && !a.path) dayAway(st, [a]);
    return true;
  }
  if (a.job || a.path) return owes;
  if (working && dayOff(st, id)) return true; // its own wedding or a rest planned for it: no work today
  if (st.sites.length && !siteLodgers(st, [a], c).length) return true;
  return owes && dutyRound(st, [a], new Set(), c).size > 0;
});
// Free pawn a's next act, as the automatic step and the feeder decide it alike: true when it went to work or was called.
function freeAct(st: State, a: Agent, c: Cal, onDuty: boolean) {
  if (onDuty && dutyRound(st, [a], new Set(), c).size) return true;
  return takeDay(st, [a], c).size > 0;
}
const advance = (st: State, hours: number) => {
  if (under) throw new Error('advance: a step is under way (advanceWithin); finish it first (finishStep)');
  ticking(st, hours, step);
};
// The same one step, for a page that must draw meanwhile: works until spent() says its time is up, at the next rest, and goes on where it
// was when asked again; true once the step is done. The run is the same as with advance if nothing else touches or asks the state while a
// step is under way: what does calls finishStep first.
let under: { st: State; steps: Rests } | null = null;
function advanceWithin(st: State, spent: () => boolean) {
  if (under && under.st !== st) finishStep();
  if (!under) {
    st.tick++;
    st.t = st.tick / TICKS;
    under = { st, steps: stepSteps(st) };
  } else if (watcher !== null) watcher(-2); // it goes on: the time it rested is no part's
  try {
    do {
      if (under.steps.next().done) {
        under = null;
        return true;
      }
    } while (!spent());
  } catch (e) {
    under = null;
    throw e;
  }
  return false;
}
function finishStep() {
  while (under) advanceWithin(under.st, () => false);
}
const stepUnderWay = (st: State | null) => under !== null && under.st === st;
// The arguments of this module's verbs (sim/commands), declared beside their handlers: rows of src/types.ts's VerbArgs.
declare module '../types.ts' {
  interface VerbArgs {
    skip: { hours?: any };
  }
}
// skip({hours}): the world goes on for that long (no actor), whole 6-minute steps (VB-244)
register('skip', {
  name: 'Let time pass',
  does: "The world goes on for some hours (no one's act).",
  sources: ['debug'], // the world goes on: no pawn's act (VB-681)
  check: (st: State, c) => {
    const h = c.args && c.args.hours;
    if (!(h > 0 && Number.isFinite(h))) return `cannot skip ${h} hours`;
    const x = h * TICKS;
    return Math.abs(x - Math.round(x)) < 1e-6 ? null : `cannot skip ${h} hours: not a whole number of 6-minute steps`;
  },
  run: (st: State, c) => advance(st, c.args.hours),
});
// PAGE: what it gives the page through the Sim facade (src/sim.ts joins the lists, VB-1944)
const X_PAGE = ['advance', 'advanceWithin', 'finishStep', 'stepUnderWay'] as const;
export {
  CALENDAR,
  calendarRows,
  PARTS,
  watch,
  advance,
  advanceWithin,
  finishStep,
  stepUnderWay,
  ticking,
  stepsIn,
  X_PAGE as PAGE,
};

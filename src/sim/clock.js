// @sys sim/clock: the calendar (one ordered table of what runs each step, hour, day, season and year) and Sim.advance
import * as M_sim_eventkinds from './eventkinds.js';
import { DAY, SEASON_DAYS, YEAR_DAYS, TICKS, cal, WORK, dark, HERD, FISH, ASK } from './rules.js';
import { MATCH } from './roles.js';
import { issue, register } from './commands.js';
import { next as rnd } from './rng.js';
import { refreshRoutes, costChanged } from './routes.js';
import { fadeWear } from './paths.js';
import { trustOf } from './ownership.js';
import { log, startFold, foldHistory, commanded, unplanned } from './records.js';
import { reckon as reckonWinter, fallDue as climateDue, layGround } from './climate.js';
import { refreshHoursStep, ROW_STEPS, WINTER_AT, winterDay, winterStep } from './villagehours.js';
import { seasonBegins, frostDay, frostSeen, winterAhead } from './weather.js';
import { SOCIAL } from './ties.js';
import { outdoors } from './encounters.js';
import * as M_sim_projects from './projects.js';
import { talkHour, fadeRelations } from './relations.js';
import { lapseClaims } from './claims.js';
import { lapsedStakes } from './stakes.js';
import { growTrees } from './forest.js';
import { herdsBack, halveGraze } from './grazing.js';
import { spreadForest } from './spread.js';
import { herdsDay, spring } from './herds.js';
import { frost as lyingFrost, decay as lyingDecay } from './lying.js';
import { frost as droveFrost } from './droving.js';
import * as Stores from './stores.js';
import * as M_sim_obligations from './obligations.js';
import * as M_sim_pottery from './pottery.js';
import { feedHousehold, spoilGrain } from './hunger.js';
import { dueOffers } from './offers.js';
import { fellShort } from './help.js';
import { fieldsDay, fieldsFrost, stooksDecay } from './fields.js';
import { meadowsSpring, hayDecay } from './meadows.js';
import { passageDay } from './passage.js';
import { byreDay, autumnCounts, strays, shearing } from './byre.js';
import { recount, deerGraze, browseCrops } from './deer.js';
import { wearDay as leatherWear } from './leather.js';
import { lapsedFarmClaims } from './farmclaims.js';
import * as M_sim_building from './building.js';
import { boatsRot } from './drying.js';
import { cartsFrost } from './carts.js';
import * as Workdays from './workdays.js';
import * as M_sim_sites from './sites.js';
import { carriedOn } from './kinds.js';
import * as M_sim_hands from './hands.js';
import { travelling, placeOf } from './pose.js';
import { ownTime } from './pastimes.js';
import { reckonAll } from './work.js';
import { dropMind } from './attention.js';
import { placeByDoor, release, dropJob, stepAgents, rest } from './agents.js';
import { feedAway, dayAway, siteLodgers } from './away.js';
import { fetchGoesOn } from './journeys.js';
import * as M_sim_sleepers from './sleepers.js';
import { playerStep } from './player.js';
import { occasionsDue, callMeetings, VILLAGE_STEPS } from './occasions.js';
import { riteDay, callRites } from './venues.js';
import { packStep } from './gathering.js';
import { fairHour } from './fair.js';
import * as M_sim_levies from './levies.js';
import * as M_sim_voice from './voice.js';
import { takeDay, abed, dutyRound, eveningCall } from './day.js';
import { refreshJobs, lookForWork } from './jobs.js';
import * as M_sim_drinking from './drinking.js';
import { ownRung } from './upgrade.js';
import { visitsDue } from './visits.js';
import { takeIn } from './service.js';
import { dailyLife, dailyDeaths } from './lifecycle.js';
import { meetingStage, MEETING_STAGES, MEETING, nightCulture, NIGHT_STEPS } from './meetings.js';
import { askingDay } from './asking.js';
import { roundPhase, ROUND_STEPS } from './round.js';
import { dailyBirths } from './births.js';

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
  //   owner: the module whose rule the entry runs (a module of src/manifest.json); note: what it is, in a few words.
  //   run: (st, c, n): c is cal() of the step's hour (null for a 'step' entry with no date and no guard, which reads its own time), n
  //     the step of the day (0 to DAY * TICKS - 1).
  // It is code, never saved: compiled and frozen as this module loads (the last module before Sim, so nothing can register later).
  // To add an entry: insert it below where it should run, add a focused test for any new scheduling relationship.
  const STEPS_A_DAY = DAY * TICKS,
    mod = (x, m) => ((x % m) + m) % m;
  const cenv = (st) => !!st.cenv;
  // The autumn frost falls on the year's own day (sim/weather frostDay, VB-354), at its first step.
  const AUTUMN = 2,
    frosty = (st, c) => c.season === AUTUMN && c.sday === frostDay(st);
  const CALENDAR = [
    // ---- the season's weather, first of all that runs on a season's first step (VB-354) ----
    {
      every: 'season',
      owner: 'sim/weather',
      note: "a season begins: its warmth and wetness drawn (on spring's, the year's thaw and frost first)",
      run: (st, c) => seasonBegins(st, c),
    },
    // ---- the winter's dates (VB-807): reckoned on autumn's first step, after its weather; each falls at 4:00 of its day (VB-808) ----
    {
      every: 'season',
      when: (st, c) => c.season === AUTUMN,
      owner: 'sim/climate',
      note: "the winter's dates reckoned for each band, from the curve and the winter's warmth (drawn ahead)",
      run: (st, c) => reckonWinter(st, c.year, winterAhead(st)),
    },
    {
      every: 'day',
      at: { hour: 4 }, // sim/climate's DATE_HOUR: when nobody is out (VB-808)
      when: (st) => !!st.climate && st.climate.due.length > 0 && st.climate.due[0].at <= st.t,
      owner: 'sim/climate',
      note: "a winter's date falls due: its band's state, and a line",
      run: (st) => climateDue(st, st.t),
    },
    // ---- each hour, at its first step ----
    {
      every: 'hour',
      owner: 'sim/sleepers',
      note: "each pawn's sleep owed reckoned, and in the working day one that owes a night sleeps (VB-1645)",
      run: (st, c) => M_sim_sleepers.hour(st, c),
    },
    {
      every: 'hour',
      at: { hour: [SOCIAL.talk.from, SOCIAL.talk.to] },
      when: cenv,
      owner: 'sim/relations',
      note: 'talk at its turns, and the hours at home',
      run: (st, c) => talkHour(st, c.hour, outdoors(st, placeOf)),
    },
    {
      every: 'hour',
      when: (st, c) => c.hour === Math.ceil(dark(c)[1]),
      owner: 'sim/agents',
      note: 'the dark ends: everyone indoors is by their door',
      run: (st) => {
        for (const id of st.living) {
          const a = st.agents[id];
          if (a.inside && !a.job) placeByDoor(st, a);
        }
      },
    },
    {
      every: 'hour',
      when: (st) => !!st.fair && st.fair.loads.length > 0,
      owner: 'sim/fair',
      note: 'the fair: the dealers at a gathering swap, and those home again unload (VB-302)',
      run: (st, c) => fairHour(st, c),
    },
    {
      every: 'hour',
      at: { hour: [WORK[0] - 1, WORK[1] + 1] },
      owner: 'sim/jobs',
      note: 'the review of the standing plans (sim/plandays reviewHour)',
      run: (st, c) => refreshJobs(st, c),
    },
    {
      every: 'hour',
      at: { hour: [WORK[0], WORK[1]] },
      owner: 'sim/upgrade',
      note: 'a camp left to itself: its head places the farmstead, and begins the cottage once the booth stands (VB-1658)',
      run: (st) => ownRung(st),
    },
    {
      every: 'hour',
      at: { hour: [WORK[0] - 1, WORK[1]] },
      owner: 'sim/voice',
      note: "a member's leave (its head's dated grant) begins at its hour; after the morning's allotment, the members' own asks of leave (VB-1555, VB-1763)",
      run: (st, c) => M_sim_voice.hour(st, c),
    },
    {
      every: 'hour',
      at: { hour: WORK[1] },
      owner: 'sim/agents',
      note: 'the work day ends: the tasks under work are reckoned (VB-472), tasks at the side let go, and everyone free goes home',
      run: (st) => {
        reckonAll(st);
        for (const liveId of st.living) {
          const a = st.agents[liveId];
          if (st.pawns[a.id].died) continue;
          if (a.mind) dropMind(st, a); // the herds are minded in the working hours only (VB-136)
          if (a.load > 0) continue; // finish the delivery first
          if (commanded(st, a.id)) continue; // the player's command says otherwise (VB-169)
          if (a.occasion !== null) continue; // at an occasion until its end (sim/occasions, VB-126)
          if (travelling(a)) continue; // on the road it sleeps where it stopped (VB-287)
          if (fetchGoesOn(st, a)) continue; // a small child fetched to its new home, and its fetcher (sim/journeys, VB-1240)
          if (a.job && carriedOn(st, a.job)) continue; // a task lived by, finished (VB-1547)
          release(st, a, true); // a trip cut at its work carries its yield home (sim/agents tripHome, VB-1748)
          if (!a.inside && !(a.load > 0)) issue(st, { actor: a.id, verb: 'goHome', source: 'planner' });
        }
      },
    },
    {
      every: 'hour',
      at: { hour: WORK[1] },
      when: (st, c) => Workdays.isDay(st, c),
      owner: 'sim/workdays',
      note: "a village's work day ends: who turned out and who stayed away (VB-120); its jobs left free are taken down",
      run: (st, c) => {
        for (const v of st.villages) Workdays.judge(st, v, c);
        for (const j of [...st.jobs.values()]) if (Workdays.isWorkdayJob(j) && !j.claims.length) dropJob(st, j);
      },
    },
    {
      every: 'hour',
      at: { hour: [WORK[1], MATCH.day.evening] },
      owner: 'sim/day',
      note: 'the evening: a task that may be begun after work (the water), open and unmanned, calls a hand at home (VB-1547)',
      run: (st, c) => eveningCall(st, c),
    },
    // ---- each day, at midnight: the households, the land ----
    {
      every: 'day',
      owner: 'sim/hunger',
      note: 'the fire burns wood (a house without is cold), meals, grain and ale spoil',
      run: (st, c) => {
        for (const liveId of st.liveHouseholds) {
          const hh = st.households[liveId];
          if (hh.dissolved) continue;
          // the day's fire first, then the meal (VB-327: the cold reaches health); a booth farm's household with no roof yet sleeps
          // under the open sky (VB-1544)
          const f = hh.farmstead === null ? null : st.farmsteads[hh.farmstead],
            open = !!f && f.rung === 'shelter' && M_sim_building.roofless(st, hh);
          feedHousehold(st, hh, c.season, open ? 'none' : undefined);
          spoilGrain(st, hh);
          Stores.spoilAle(st, hh);
        }
      },
    },
    {
      every: 'day',
      when: (st) => !!(st.workDue && st.workDue.length),
      owner: 'sim/agents',
      note: "after the meal a hand's rate may differ: the tasks under work are reckoned (VB-472)",
      run: (st) => reckonAll(st),
    },
    {
      every: 'day',
      when: (st) => st.away.length > 0,
      owner: 'sim/away',
      note: 'those away from home eat what they carry (VB-287, VB-783), and a lodger whose stay is over comes home',
      run: (st) => feedAway(st),
    },
    { every: 'day', owner: 'sim/stores', note: 'the village store spoils too', run: (st) => Stores.villageDay(st) },
    { every: 'day', owner: 'sim/forest', note: 'trees grow', run: (st) => growTrees(st) },
    {
      every: 'day',
      owner: 'sim/spread',
      note: 'the forest spreads into open land it borders, unless kept open (VB-091)',
      run: (st) => spreadForest(st),
    },
    {
      every: 'day',
      owner: 'sim/claims',
      note: 'unworked claims lapse, and the stakes and farm claims on them',
      run: (st) => {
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
      run: (st) => fadeWear(st, (tile) => costChanged(st, tile)),
    },
    {
      every: 'day',
      owner: 'sim/passage',
      note: 'fields in crop, and meadows in grass where the custom says so, are closed to routes through them (VB-816)',
      run: (st, c) => passageDay(st, c),
    },
    { every: 'day', owner: 'sim/routes', note: 'cached routes refreshed', run: (st) => refreshRoutes(st) },
    {
      every: 'day',
      owner: 'sim/fields',
      note: 'crops grow, weeding falls due, untended fields go wild',
      run: (st, c) => fieldsDay(st, c),
    },
    {
      every: 'day',
      when: frosty,
      owner: 'sim/fields',
      note: 'the autumn frost takes the crops still out',
      run: (st) => fieldsFrost(st),
    },
    {
      every: 'day',
      owner: 'sim/clock',
      note: 'empty farms decay, about 8% a year',
      run: (st) => {
        // not while a claimant mends the farm (VB-033); a house held in trust stands empty and decays as an empty farm's (VB-309)
        for (const f of st.farmsteads)
          if ((f.household === null || trustOf(st, f.household)) && !M_sim_projects.onFarm(st, f.id)) {
            // its restoration (VB-123)
            f.condition = Math.max(0, (f.condition ?? 1) - 0.08 / YEAR_DAYS);
            if (f.state === 'derelict' && f.condition < 0.15) {
              f.state = 'ruin';
              st.farmDirty.add(f.id);
            }
          }
      },
    },
    {
      every: 'day',
      owner: 'sim/building',
      note: 'booths unkept rot away (VB-784)',
      run: (st) => M_sim_building.rotBooths(st),
    },
    {
      every: 'day',
      owner: 'sim/clock',
      note: 'fences decay',
      run: (st, c) => {
        const decay = st.ECON.fenceDecay[c.season];
        for (const v of st.villages) for (const s of v.fence) decayFence(st, s, decay);
        for (const f of st.farmsteads) for (const s of f.fence || []) decayFence(st, s, decay);
      },
    },
    // ---- the animals ----
    {
      every: 'day',
      owner: 'sim/herds',
      note: 'a new grazing spot for a herd whose old one was built on',
      run: (st, c) => herdsDay(st, c),
    },
    {
      every: 'year',
      at: { doy: HERD.springDay },
      owner: 'sim/herds',
      note: 'spring: the animals age, die, calve and lamb',
      run: (st) => spring(st),
    },
    {
      every: 'year',
      at: { doy: HERD.shear },
      owner: 'sim/byre',
      note: 'summer day 1: the sheep are shorn',
      run: (st) => shearing(st),
    },
    {
      every: 'year',
      owner: 'sim/pottery',
      note: 'a quarter of the pots break (VB-366)',
      run: (st) => M_sim_pottery.breakAll(st),
    },
    { every: 'year', owner: 'sim/meadows', note: 'the meadows are grass again', run: (st) => meadowsSpring(st) },
    {
      every: 'day',
      when: (st) => frostSeen(st) !== null,
      owner: 'sim/fields',
      note: 'once the frost has come, stooks still out lose a share of themselves a day (VB-2001)',
      run: (st) => stooksDecay(st),
    },
    {
      every: 'day',
      when: (st) => frostSeen(st) !== null,
      owner: 'sim/meadows',
      note: 'once the frost has come, mown hay still lying loses a share of itself a day (VB-2001)',
      run: (st) => hayDecay(st),
    },
    {
      every: 'day',
      when: frosty,
      owner: 'sim/lying',
      note: 'the autumn frost takes the carts left standing from the loads lying (VB-611, VB-649)',
      run: (st) => lyingFrost(st),
    },
    {
      every: 'day',
      when: (st) => st.lying !== undefined && frostSeen(st) !== null,
      owner: 'sim/lying',
      note: 'once the frost has come, what lies out loses a share of itself a day (VB-1910)',
      run: (st) => lyingDecay(st),
    },
    {
      every: 'day',
      when: frosty,
      owner: 'sim/droving',
      note: 'a herd left at a farm with nobody to keep it is taken in by the farm or lost (VB-674)',
      run: (st) => droveFrost(st),
    },
    {
      every: 'day',
      when: frosty,
      owner: 'sim/carts',
      note: 'a cart left standing that nobody fetched is lost with the loads lying (VB-649)',
      run: (st) => cartsFrost(st),
    },
    {
      every: 'day',
      owner: 'sim/byre',
      note: 'food spoils, manure rots, the stalled herds eat their hay',
      run: (st, c) => byreDay(st, c),
    },
    {
      every: 'year',
      at: { season: 0, sday: FISH.from },
      owner: 'sim/drying',
      note: 'the ice is gone: a boat untarred too long has rotted (VB-301); heads weigh a boat at their look (VB-678)',
      run: (st) => boatsRot(st),
    },
    {
      every: 'year',
      at: { doy: HERD.countDay },
      owner: 'sim/byre',
      note: 'the autumn count: what goes to slaughter',
      run: (st) => autumnCounts(st),
    },
    {
      every: 'day',
      owner: 'sim/byre',
      note: 'cattle left unherded yesterday may stray into a crop (VB-136)',
      run: (st, c) => strays(st, c),
    },
    {
      every: 'day',
      owner: 'sim/grazing',
      note: 'every herd back by its farm for the night (VB-136)',
      run: (st) => herdsBack(st),
    },
    { every: 'year', owner: 'sim/grazing', note: 'the grazing pressure halves (VB-136)', run: (st) => halveGraze(st) },
    {
      every: 'year',
      owner: 'sim/deer',
      note: "the forest edges counted again: each region's capacity for roe deer (VB-139)",
      run: (st) => recount(st),
    },
    {
      every: 'day',
      owner: 'sim/deer',
      note: 'the roe deer graze the forest edges (VB-139)',
      run: (st, c) => deerGraze(st, c),
    },
    {
      every: 'day',
      when: (st, c) => c.season === 1,
      owner: 'sim/deer',
      note: 'in summer, roe deer may get into a crop by a wood through a broken fence (VB-139)',
      run: (st) => browseCrops(st),
    },
    {
      every: 'day',
      owner: 'sim/leather',
      note: "a day's wear of each household's shoes, and of its team's harness (VB-911)",
      run: (st) => leatherWear(st),
    },
    // ---- the people ----
    {
      every: 'day',
      when: cenv,
      owner: 'sim/lifecycle',
      note: "ages, coming of age, orphans, the day's ties",
      run: (st) => dailyLife(st),
    },
    {
      every: 'season',
      when: cenv,
      owner: 'sim/relations',
      note: 'faded memories forgotten, ties to the dead dropped',
      run: (st) => fadeRelations(st),
    },
    {
      every: 'day',
      when: (st) => !!st.cenv && !!st.naturalDeaths,
      owner: 'sim/lifecycle',
      note: 'the death rolls',
      run: (st) => dailyDeaths(st),
    },
    { every: 'day', when: cenv, owner: 'sim/births', note: 'births', run: (st) => dailyBirths(st) },
    {
      every: 'day',
      when: cenv,
      owner: 'sim/offers',
      note: 'offers due close, the unanswered answered by their pawns (VB-293, VB-690)',
      run: (st) => dueOffers(st),
    },
    {
      every: 'day',
      at: { hour: ASK.hour },
      when: cenv,
      owner: 'sim/asking',
      note: 'the askings due: each who seeks reviews its wish and makes its offer, due at the moving round (VB-823)',
      run: (st) => askingDay(st),
    },
    {
      every: 'day',
      at: { hour: WORK[0] },
      when: (st) => st.visits.length > 0,
      owner: 'sim/visits',
      note: "the visits due set out: a suitor's winter journey to a village beyond a day's walk (VB-289)",
      run: (st) => visitsDue(st),
    },
    {
      every: 'day',
      when: cenv,
      owner: 'sim/service',
      note: 'the short of people whose ask for food fell short yesterday taken in (VB-308, VB-691: sim/help fellShort)',
      run: (st) => {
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
      run: (st, c, n) => refreshHoursStep(st, n - 12 * TICKS),
    },
    // the day lake ice first bears in the middle band, from 5:00: the winter table, a village a step (VB-808)
    {
      every: 'day',
      at: { hour: WINTER_AT, tick: [0, ROW_STEPS] },
      when: winterDay,
      owner: 'sim/villagehours',
      note: "the walking hours between villages over a normal winter's ground, a row a step (VB-808)",
      run: (st, c, n) => winterStep(st, n - WINTER_AT * TICKS),
    },
    {
      every: 'year',
      at: { season: AUTUMN, sday: 9 },
      when: cenv,
      owner: 'sim/occasions',
      note: "the meeting's people called to the green (VB-126)",
      run: (st) => callMeetings(st),
    },
    // the day before the gathering (winter day 1), from the start of work: the goers lodged, then a village a step packs and walks to its
    // beds, then the gathering's days are called (VB-295)
    {
      every: 'year',
      at: { season: AUTUMN, sday: SEASON_DAYS - 1, hour: WORK[0], tick: [0, VILLAGE_STEPS + 2] },
      when: cenv,
      owner: 'sim/gathering',
      note: 'the goers to the gathering lodged, packed and asked to its days (VB-295)',
      run: (st, c, n) => packStep(st, n - WORK[0] * TICKS),
    },
    {
      every: 'day',
      when: (st, c) => riteDay(c),
      owner: 'sim/venues',
      note: "the season's rite called on each village green (VB-522)",
      run: (st) => callRites(st),
    },
    // ---- the year ----
    { every: 'year', owner: 'sim/clock', note: 'the year begins', run: (st, c) => newYear(st, c) },
    {
      every: 'year',
      owner: 'sim/stores',
      note: 'ledgers of dissolved households expire',
      run: (st) => Stores.prune(st),
    },
    {
      every: 'year',
      owner: 'sim/records',
      note: "the record's fold of past years begins (VB-199)",
      run: (st) => startFold(st),
    },
    {
      every: 'day',
      owner: 'sim/records',
      note: 'the fold goes on, a slice a day (VB-199)',
      run: (st) => foldHistory(st),
    },
    // ---- each step ----
    {
      every: 'step',
      owner: 'sim/occasions',
      note: 'those asked set out, and occasions end (VB-126)',
      run: (st) => occasionsDue(st),
    },
    {
      every: 'step',
      when: (st) => !!st.daysToday || !!st.obligationsDue,
      owner: 'sim/levies',
      note: "a day's calls come on duty and those who gave their hours go home (VB-462)",
      run: (st) => M_sim_levies.step(st),
    },
    {
      every: 'step',
      when: (st) => !!st.handsToday,
      owner: 'sim/hands',
      note: "the hands lent today who have given their hours go home, and a day's help closes with it (VB-470)",
      run: (st) => M_sim_hands.step(st),
    },
    {
      every: 'step',
      when: (st) => !!st.obligationsDue && st.obligationsDue.length > 0,
      owner: 'sim/obligations',
      note: 'the obligations whose term has ended go on to their next term, or are overdue (VB-310)',
      run: (st) => M_sim_obligations.step(st),
    },
    {
      every: 'step',
      when: (st) => !!st.thirstDue && st.thirstDue.length > 0,
      owner: 'sim/drinking',
      note: 'a pawn 36 hours without a drink leaves what it does and goes to drink (VB-1585); only those that ended a day thirsty are held',
      run: (st) => M_sim_drinking.step(st),
    },
    {
      every: 'step',
      at: { tick: [1, NIGHT_STEPS + 1] },
      when: cenv,
      owner: 'sim/meetings',
      note: "the night's culture, a settlement a step (VB-201)",
      run: (st, c, n) => nightCulture(st, n),
    },
    // ---- autumn: the meetings from noon of day 10, a village a step, then the cultures' years at 18:00 and the land meeting (VB-278);
    // the moving round's from noon of day 11: a village's round a step, then its three island-wide phases from 18:00 (VB-201, VB-277) ----
    {
      every: 'year',
      at: { ...MEETING, tick: [0, MEETING_STAGES] },
      when: cenv,
      owner: 'sim/meetings',
      note: "the meetings: a village's meeting a step, then the cultures' years and the land meeting (VB-278)",
      run: (st, c, n) => meetingStage(st, n - 12 * TICKS),
    },
    // the moving round lasts ASK.passes days (VB-692): on each, a village a step answers the offers due to its people; on the first, its
    // matches are offered, then demand, settlement and service from 18:00
    ...Array.from({ length: ASK.passes }, (_, d) => ({
      every: 'year',
      at: { season: AUTUMN, sday: ASK.day + d, hour: 12, tick: [0, ROUND_STEPS] },
      when: cenv,
      owner: 'sim/round',
      note:
        d === 0
          ? "the moving round, day 1: a village's step a step (its due offers, its matches), then demand, settlement and service " +
            '(VB-277, VB-692)'
          : `the moving round, day ${d + 1}: a village's step a step, its due offers answered` +
            `${d === ASK.passes - 1 ? '; then what is open lapses' : ''} (VB-692)`,
      run: (st, c, n) => roundPhase(st, n - 12 * TICKS, d),
    })),
  ];
  function decayFence(st, s, decay) {
    const before = s.cond;
    s.cond = Math.max(0, s.cond - decay * (0.5 + rnd(st.rng.fences)));
    if (before >= 0.45 !== s.cond >= 0.45) s.dirty = true;
  }
  // The year begins; the spring's forecast is gone (Kim, 11 Nov): its weather is named as each season begins (sim/weather).
  function newYear(st, c) {
    log(st, `Year ${c.year} begins.`, { kind: 'year', n: c.year });
  }
  // Compiled once: each entry's steps of the day as a mask, and its date. A malformed entry fails here, at load.
  const CADENCES = ['step', 'hour', 'day', 'season', 'year'],
    AT = ['hour', 'tick', 'season', 'sday', 'doy'];
  function span(x, hi, what, note) {
    const r = Array.isArray(x) ? x : [x, x + 1];
    if (!(
      r.length === 2 &&
      Number.isInteger(r[0]) &&
      Number.isInteger(r[1]) &&
      r[0] >= 0 &&
      r[0] < r[1] &&
      r[1] <= hi
    )) {
      throw new Error(`calendar: ${note}: ${what} ${JSON.stringify(x)} is not in 0 to ${hi - 1}`);
    }
    return r;
  }
  function compile(e) {
    const at = e.at || {},
      every = e.every,
      no = (k) => at[k] === undefined,
      bad = (why) => new Error(`calendar: ${e.note}: ${why}`);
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
  const place = (at) =>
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

  // ---- the clock (VB-235) ----
  // @state st.tick: integer >= 0; the 6-minute steps done since hour 0, the clock's source of truth: an hour begins when st.tick % TICKS
  //   is 0, and the hour, the day and the year the clock is working through are read from it (Math.floor(st.tick / TICKS) is the hour).
  // @state st.t @open is st.tick / TICKS, written here only.
  // Each 6-minute step that ends here runs the calendar's entries the step reached, in the table's order. The step of the day says what is
  // due, so a save between two steps goes on. Nothing is allocated but the step's date, once, when an entry reads it.
  function stepEnds(st) {
    const k = st.tick,
      hour = Math.floor(k / TICKS),
      n = mod(k, STEPS_A_DAY);
    let c = null;
    for (let i = 0; i < compiled.length; i++) {
      const e = compiled[i];
      if (!e.steps[n]) continue;
      if (e.bare) {
        e.run(st, null, n);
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
      e.run(st, c, n);
    }
  }
  // The clock's arithmetic: moves st by `hours`, which must be whole 6-minute steps, a step at a time, calling each(st) after each. The
  // page keeps the part of a step its frames have asked for and draws the pawns between steps (VB-244), so a seed is the same run in the
  // page at any frame rate as headless. hours * TICKS is a float (0.7 * 10 is 7.000000000000001): it is taken as the whole number it is
  // meant to be, so a run is the same by any chunks of whole steps. Any other number of hours, or a negative one, is refused with an
  // error, not rounded (the orchestrator's choice for Kim, VB-244).
  function stepsIn(hours) {
    const x = hours * TICKS,
      n = Math.round(x);
    if (!(Math.abs(x - n) < 1e-6) || n < 0)
      throw new Error(`advance: ${hours} hours is not a whole number of 6-minute steps`);
    return n;
  }
  function ticking(st, hours, each) {
    for (let n = stepsIn(hours); n > 0; n--) {
      st.tick++;
      st.t = st.tick / TICKS;
      each(st);
    }
  }
  function step(st) {
    if (!st.w.ground) layGround(st); // the ground compiled at a run's first step (VB-808; a load compiles it at once)
    stepEnds(st);
    playerStep(st); // the player's queue goes before the pawn's own logic (VB-169)
    const c = cal(st.t),
      all = stepAgents(st, c),
      own = st.controlled && st.controlled.length ? all.filter((a) => !unplanned(st, a.id)) : all, // any controller's pawn (VB-1745)
      mine = st.sites.length ? siteLodgers(st, own, c) : own, // a site's workers set out to lodge there (VB-787)
      idle = abed(st, st.away.length ? dayAway(st, mine) : mine); // a lodger works only what its stay names (VB-783); the ill keep to bed
    if (idle.length) {
      // each takes the next task of its day (VB-466); those it gave none look at the household's opportunities, whose day is then allotted
      // anew (VB-249), and take again; a hand lent to a neighbour works its tasks first (VB-470)
      const onDuty = !!st.daysToday || !!st.handsToday,
        got = onDuty ? dutyRound(st, idle, new Set(), c) : new Set();
      for (const a of takeDay(
        st,
        idle.filter((a) => !got.has(a)),
        c,
      ))
        got.add(a);
      const looked =
        got.size < idle.length
          ? lookForWork(
              st,
              idle.filter((a) => !got.has(a)),
              c,
            )
          : [];
      if (looked.length) for (const a of takeDay(st, looked, c)) got.add(a);
      for (const a of idle) if (!got.has(a)) ownTime(st, a);
    }
    rest(st, all); // one left free with nothing in hand looks again at the next step (VB-473)
  }
  const advance = (st, hours) => ticking(st, hours, step);
  // skip({hours}): the world goes on for that long (no actor), whole 6-minute steps (VB-244)
  register('skip', {
    sources: ['debug'], // the world goes on: no pawn's act (VB-681)
    check: (st, c) => {
      const h = c.args && c.args.hours;
      if (!(h > 0 && Number.isFinite(h))) return `cannot skip ${h} hours`;
      const x = h * TICKS;
      return Math.abs(x - Math.round(x)) < 1e-6 ? null : `cannot skip ${h} hours: not a whole number of 6-minute steps`;
    },
    run: (st, c) => advance(st, c.args.hours),
  });
  // PAGE: what it gives the page through the Sim facade (src/sim.js joins the lists, VB-1944)
  const X_PAGE = ['advance'];
export { CALENDAR, calendarRows, advance, ticking, stepsIn, X_PAGE as PAGE };


// @sys sim/roles [kernel]: the roles and their work (VB-419, from sim/rules): each role's ranks of the types of work, a child's working rate,
// and how hands are matched to tasks (MATCH)

import type { Pawn } from '../types.ts';
import { AGES } from './ages.ts';

// A role's row: its title (and the Swedish word), its rank 0 to 10 of each type of work and its exceptions by job kind; prio (each
// kind's rank) and ranks (by the head pair's absent roles) are filled in at load by sim/kinds.
export type Role = {
  title: string;
  sv: string;
  work: Record<string, number>;
  except: Record<string, number>;
  prio?: Record<string, number>;
  ranks?: Record<string, number>[];
};
// @tunable ROLES: roles and work: each role ranks types of work from 0 to 10 (`work`), with exceptions for single job kinds (`except`); sim/kinds gives
// every kind its type and fills in `prio`, each role's rank of every kind. Herding (VB-136; Kim, 31 Oct): child 8, daughter 6, son 5,
// retired 4, farmhand 3, farmer 2, and none for the mistress and the maid. Hunting (VB-139) is foraging for the men alone: none for the
// women, the retired and children. A village duty (VB-058: the green and its well; Kim, 30 Oct): farmhand and son 6, farmer 5, mistress, maid
// and daughter 3, below the farm's own work; none for the retired and children. A village work day (VB-120; Kim, 10 Nov): 8 for every
// adult whatever the role (WORKDAY.prio), none for children. Crafts (VB-121: the mending of the tools; slice 6's plan, VB-185):
// farmhand and son 7, farmer 6, retired 5, mistress 2, maid and daughter 1, none for children. Jobs carry an owner that decides who may take them ----
const ROLES: Record<string, Role> = {
  farmer: {
    title: 'Farmer',
    sv: 'bonde',
    work: {
      workday: 8,
      duty: 5,
      tilling: 10,
      tending: 10,
      harvest: 8,
      threshing: 8,
      wood: 7,
      upkeep: 6,
      crafts: 6,
      household: 2,
      husbandry: 3,
      foraging: 3,
      herding: 2,
    },
    except: { reap: 9, cook: 1, slaughter: 8, grind: 1 },
  },
  wife: {
    title: 'Mistress of the house',
    sv: 'husfru',
    work: {
      workday: 8,
      duty: 3,
      tilling: 2,
      tending: 5,
      harvest: 6,
      threshing: 2,
      wood: 2,
      upkeep: 2,
      crafts: 2,
      household: 9,
      husbandry: 9,
      foraging: 4,
    },
    except: { reap: 7, cook: 10, mow: 4, slaughter: 2, milk: 10, fish: 2, hunt: 0, grind: 7 },
  },
  farmhand: {
    title: 'Farmhand',
    sv: 'dräng',
    work: {
      workday: 8,
      duty: 6,
      tilling: 9,
      tending: 6,
      harvest: 8,
      threshing: 8,
      wood: 9,
      upkeep: 7,
      crafts: 7,
      household: 3,
      husbandry: 4,
      foraging: 6,
      herding: 3,
    },
    except: { cook: 0, slaughter: 8, gather: 3, grind: 1 },
  },
  maid: {
    title: 'Maid',
    sv: 'piga',
    work: {
      workday: 8,
      duty: 3,
      tilling: 1,
      tending: 4,
      harvest: 6,
      threshing: 2,
      wood: 2,
      upkeep: 1,
      crafts: 1,
      household: 10,
      husbandry: 10,
      foraging: 5,
    },
    except: { reap: 7, cook: 8, mow: 4, slaughter: 2, fish: 2, hunt: 0, grind: 7 },
  },
  son: {
    title: 'Son of the house',
    sv: 'son',
    work: {
      workday: 8,
      duty: 6,
      tilling: 9,
      tending: 6,
      harvest: 8,
      threshing: 8,
      wood: 9,
      upkeep: 7,
      crafts: 7,
      household: 3,
      husbandry: 3,
      foraging: 7,
      herding: 5,
    },
    except: { cook: 0, slaughter: 7, gather: 3, grind: 1 },
  },
  daughter: {
    title: 'Daughter of the house',
    sv: 'dotter',
    work: {
      workday: 8,
      duty: 3,
      tilling: 1,
      tending: 4,
      harvest: 6,
      threshing: 2,
      wood: 2,
      upkeep: 1,
      crafts: 1,
      household: 10,
      husbandry: 9,
      foraging: 6,
      herding: 6,
    },
    except: { reap: 7, cook: 8, mow: 4, slaughter: 2, fish: 2, hunt: 0, grind: 6 },
  },
  retired: {
    title: 'Retired',
    sv: 'undantag',
    work: {
      workday: 8,
      tending: 2,
      threshing: 2,
      upkeep: 2,
      crafts: 5,
      household: 3,
      husbandry: 3,
      foraging: 3,
      herding: 4,
    },
    except: { cook: 4, slaughter: 2, hunt: 0, grind: 3 },
  },
  child: {
    title: 'Child',
    sv: 'barn',
    work: { harvest: 3, foraging: 5, herding: 8 },
    except: { water: 6, haul: 4, hay: 4, mow: 0, hunt: 0 },
  },
};
// @tunable STAND: the roles a holder stands in for (VB-1545; Kim, 23 Nov: a lone holder gains the absent roles' ranks; design.md, A
// holder alone). Each key is a role of the household's head pair, with the roles that fill its place: the mistress's is filled by a
// mistress, a maid or a daughter of the house (each of whom ranks the household's work as she does or above). A role is absent when
// none of the members the head allots the day to (living, 7 or older, at home, not on a day owed elsewhere nor commanded; ill or
// nursing still count) holds a role that fills it, the holder apart; the holder then ranks each kind of work at the higher of its own
// rank and the absent role's (sim/kinds `ranks`; read in sim/fit prioOf). Only the holder stands in: a mistress left alone at home
// keeps her own ranks. The holder is always `farmer` (sim/heirs refreshRoles), so the farmer's place is never absent.
const STAND: Record<string, string[]> = { wife: ['wife', 'maid', 'daughter'] };
const STAND_KEYS = Object.keys(STAND);
// The absent roles among pawns `ps` (those the head allots the day to), the holder apart: a mask, bit i for STAND_KEYS[i]. One pass
// over the household's members, made once an allotment by its caller.
function absentMask(holder: number, ps: Pawn[]) {
  let m = (1 << STAND_KEYS.length) - 1;
  for (const p of ps)
    if (p.id !== holder)
      for (let i = 0; i < STAND_KEYS.length; i++) if (STAND[STAND_KEYS[i]].includes(p.role)) m &= ~(1 << i);
  return m;
}
// @tunable CHILD: a child's working rate, by its age
// Children of 7 to 13 work at a reduced rate: 0.3 at 7, rising 0.1 a year to 0.9 at 13; under 7 they take no jobs.
const CHILD = { base: 0.3, perYear: 0.1 }; // from sim/ages AGES.child
const workRate = (role: string, age: number) =>
  role === 'child' ? Math.min(1, CHILD.base + CHILD.perYear * (age - AGES.child)) : 1;
// @tunable MATCH: the fit of a pawn for a task, the head's day, help between households
// The fit of a pawn for a job (sim/fit): its role's priority for the kind times the job's urgency, less distanceWeight for each step
// from home; a good fit (priority above poorFit) never falls under `floor`. The head allots a household's day by it (VB-466); a
// further hand on a job counts for join of the one before (VB-102), so a free job comes first. When the day is allotted anew, a pawn
// at work leaves its job for one whose fit is above switchRatio × its own job's + switchMargin (VB-107).
// urgency: a job's weight in a bid, by kind (see the kinds in sim/kinds).
const MATCH = {
  poorFit: 2,
  // The head's day (VB-466): a task is given hands until they finish it within `horizon` working days, and a member is given tasks
  // up to its working hours of that time, never past the working day's end, its walks counted (sim/levies capacity, sim/day man); what
  // it may do besides follows in its list. Kim, 3 Dec: the day is planned once, at the hour before work, over the whole working day
  // (horizon 1; it was half a day, allotted again at 14:00 by VB-1546). `afternoon` is the hour the afternoon's urgencies change: water's
  // rises above cooking's, the cook's window opens (sim/chores); what it posts is slotted in, a task due today calling its hand. `evening`
  // (VB-1547): the hour after the end of work past which no task is begun, even of a kind that may be begun in the evening (the
  // water, sim/kinds `evening`): 20:00, so that a half-hour fetch is home before the dark at every season (sim/rules dark: 21:00 at
  // its earliest, midwinter).
  // `within` (VB-1926): the hours within which a member called while it has a load in hand, the call not urgent, aims to be at the
  // task it is called to, its load brought in first (design.md, A load in hand): a target its plan aims at, shown on its card; nothing
  // lapses if it is later.
  day: { horizon: 1, afternoon: 14, evening: 20, within: 1 },
  floor: 0.1, // a good fit (priority above poorFit) always bids at least the floor
  distanceWeight: 0.15,
  join: 0.8,
  switchRatio: 1.5,
  switchMargin: 1,
  // Help between households (VB-106, VB-470; design.md, Help between households): a head short of hands asks (sim/hands); the head
  // asked lends its adults of `minAge` or more for work of the `kinds` when `factor`, plus `kin` for near kin of the asker, plus its
  // opinion of the asker, is above nothing. The tie of a helper with each adult helped rises by `tie` for each `tieHours` it gave.
  help: {
    kinds: ['plow', 'sow', 'reap', 'haul', 'thresh', 'clear', 'break', 'mend'],
    // the wood kinds help takes too while the asker's pile runs short (their presses rule, sim/wood runShort; Kim, 16 Dec 2026: kin and
    // neighbours help a household that cannot keep its fire alone): asked for by the hours of its wood the asker's hands leave undone
    wood: ['wood', 'firewood'],
    factor: 0.5,
    kin: 1,
    tie: 0.2,
    tieHours: 4,
  },
  urgency: {
    field: 1,
    fieldPerDay: 8, // plow and sow: 1 + sday / 8
    reap: 1.3,
    reapFrostPerDay: 5,
    reapFrostWindow: 10, // days before the expected frost when reaping and hauling outrank the foraging of a household short of food (VB-2029)
    haul: 1.1, // reap: 1.3; both, in autumn, + the days gone of a season ending at the year's frost / 5 (sim/fieldwork frostNear)
    // woodLow: what a new household's first stock never takes an old home's pile below (sim/membership, sim/stores); wood,
    // cooking, sowing and fishing take their urgency from their worth (sim/value)
    woodLow: 8,
    waterMorning: 1.4,
    waterMorningHour: 10,
    water: 1,
    waterLate: 3.3, // VB-331: from the afternoon (day.afternoon): the water comes before the cooking
    brew: 0.5,
    mendPerCond: 2,
    other: 1,
    mow: 1,
    mowPerDay: 12, // mow: 1 + days into the haymaking window / 12 (sim/meadows)
    threshLater: 0.5, // threshing whose grain is not wanted within THRESH_AHEAD (sim/fieldwork): it waits for slack hours
    fodder: 1.5,
    slaughter: 1.2,
    shear: 1.4, // shearing at the fold (VB-679): the flock is kept in until it is done
    slaughterNow: 3,
    salt: 1.6, // the byre (sim/byre): slaughterNow when hay runs short
    milk: 1.5,
    milkLate: 0.8,
    milkLateHour: 10, // milking (VB-135): in the morning, less pressing after milkLateHour
    manure: 1.7, // carting manure (VB-137): before the hoeing, as the winter's dung went out before the plough
    manureSurplus: 0.5, // dung to spare (VB-718): after the hoeing and the sowing, so that it never makes a household sow late
    shelter: 3.5, // VB-1544: a roofless household's booth and its timber, above a cold one's wood (3), which burns in no hearth without a roof
    repair: 0.5, // the house's upkeep (VB-306): below the fields' work and the fence's mending
    herd: 1.5, // herding (VB-136): the animals' daily care, as milking and the byre
    fishCalm: 0.2,
    fishLean: 2,
    fishCalmDays: 24, // fishing (VB-117): 0.2 while spare food covers 24 days of need, rising in a line to 2 at none
    // A household out of food (VB-1549; Kim, 24 Nov: fix the inversion): under needDays of spare food the work that brings food in
    // (the kinds that read spare food: fishing, gathering, hunting) rises in a line to `need` at none, above the work whose payoff is
    // months away: at none the holder's foraging 3 x 8 = 24 is above his ploughing and sowing at their most pressing (10 x 2.4) and a
    // low woodpile (7 x 2.2); the water late (a mistress's 9 x 3.3) stays first. Over a few days only: one trip's catch lifts a
    // household of one past it, so the day's other work still gets its hours.
    need: 8,
    needDays: 3,
  },
};
// PAGE: what it gives the page through the Sim facade (src/sim.ts joins the lists, VB-1944)
const X_PAGE = ['ROLES'] as const;
export { ROLES, STAND, STAND_KEYS, absentMask, CHILD, workRate, MATCH, X_PAGE as PAGE };

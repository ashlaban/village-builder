// @sys sim/chores [material]: the job kinds of the household's daily work at the house: fetching water, cooking, brewing and gathering wild food;
import type { Goal } from './methods.ts';
import type { Household, State, Agent, Farmstead, Job, CartKind } from '../types.ts';
import type { JobKind, GoalKind } from './kinds.ts';
import type { Cal } from './rules.ts';
import { FRESH } from '../world/water.ts';
import { WORK, FISH, BREW, TRAVEL, cal } from './rules.ts';
import * as M_sim_methods from './methods.ts';
import * as M_sim_roles from './roles.ts';
import * as Water from './water.ts';
import { FORAGE, ground as forageGround, gather } from './forage.ts';
import { age } from './records.ts';
import { hasTeam } from './herds.ts';
import * as Stores from './stores.ts';
import { target } from './targets.ts';
import * as Pot from './pot.ts';
import * as Pottery from './pottery.ts';
import * as Crockery from './crockery.ts';
import * as Copper from './copper.ts';
import * as M_sim_thirst from './thirst.ts';
import { dailyNeed, floorOf, spareDays, spareUrgency } from './hunger.ts';
import * as Carts from './carts.ts';
import * as Value from './value.ts';
import { plansIn, taskAt, goalGot } from './steps.ts';
import { kind, jobs, goals } from './tasks.ts';
import { atLeast } from './ages.ts';
import { keptDone } from './progress.ts';
// The household fields this module owns, declared beside their code (the shared record is src/types.ts's Household; TypeScript merges them).
declare module '../types.ts' {
  interface Household {
    waterDay: number;
    cookDay: number;
    waterFor?: number;
    marshDay?: number;
  }
}
//   what turns something of the world (the well, the woods' berries) into something in the house (the wood: sim/wood, VB-2011)
// VB-418: these kinds have no domain module of their own. Each takes from one module (sim/water, sim/forage: the world) and puts into
// another (sim/stores, sim/pot), so it lives above both, in the material layer: the beginning of target-v2's production (4.3). `brew`
// goes to the ale's module when sim/stores is split (VB-416). sim/kinds joins KINDS into the registry, where a kind's fields are described.

const AFTERNOON = M_sim_roles.MATCH.day.afternoon,
  EVENING = M_sim_roles.MATCH.day.evening; // the hour past which no evening task is begun (VB-1547)

const { WATER, atHome } = Water;

// The household has fewer meals than the coming meal needs, grain, fresh food (VB-119) or seed it would eat (VB-388) to cook it from, and
// wood in the pile (VB-327: an empty pile cannot cook; the pot burns no wood of its own, the day's use is the hearth's) and the day's water
// in (VB-331: a dry day's meal is eaten uncooked).
const cookWanted = (st: State, hh: Household, c: Cal) =>
  hh.cookDay !== c.day &&
  hh.waterDay === c.day &&
  Stores.heldOf(hh, 'wood') > 0 &&
  Pot.cookable(st, hh, dailyNeed(st, hh));
// Ale is wanted (VB-305) while the household holds fewer barrels than its head's target (VB-698; BREW.stock by default) and has the grain
// for one above its floor (which holds the seed reserve): a household never brews grain it needs.
// ---- brewing as a task of the plan (Kim, 11 Dec 2026: an act on the homestead, "brew 2 barrels", that ends when they are brewed) ----
const BREWING_MAX = 10;
const brewKey = (hid: number) => `brew:h${hid}:plan`;
// Whether the household's grain above its floor (sim/hunger) makes a barrel.
const brewGrain = (st: State, hh: Household) => Stores.grainOf(hh) - floorOf(st, hh) >= BREW.grain;
// Whether a brewing task of household hid's members' plans has barrels left.
const brewPlanned = (st: State, hid: number) =>
  plansIn(st, hid).some((pp) =>
    pp.tasks.some(
      (t) => t.key === undefined && t.kind === 'brewing' && t.n !== undefined && t.got !== undefined && t.got < t.n,
    ),
  );
// brewing: n barrels of ale at the house (the task's tile), each a brewing of the kind brew there from spare grain, counted as it is
// brewed (goalGot); its barrels wait while the grain above the household's floor makes none. Its jobs are its own by key (`keyed`).
const brewingGoal: GoalKind = {
  noun: 'brewing',
  mark: null,
  kinds: ['brew'],
  which: ['brewed', 'gone'],
  keyed: true,
  args: (g) => {
    const n = g.n === undefined || g.n === null ? 1 : g.n;
    return Number.isInteger(n) && n >= 1 && n <= BREWING_MAX
      ? { n, got: 0 }
      : `cannot plan ${g.n} barrels to brew (1 to ${BREWING_MAX})`;
  },
  at: (st: State, hid: number, tile: number, task) => {
    const hh = st.households[hid],
      f = hh.farmstead === null ? null : st.farmsteads[hh.farmstead];
    if (!f || hh.dissolved || f.house !== tile) return null;
    const t = task || taskAt(st, hid, 'brewing', tile);
    return { f, hh, tile, n: t ? t.n : 1, got: t ? t.got : 0 };
  },
  none: (tile: number) => `ale is brewed at the household's house, not at ${tile}`,
  why: () => null,
  steps: (st: State, hid: number, { n, got }) =>
    got < n ? [{ kind: 'brew', n: n - got, from: -Infinity, keys: [brewKey(hid)] }] : [],
  gone: (st: State, { n, got }) => (got >= n ? 'brewed' : null),
  deadline: () => null,
  hold: (st: State, hid: number) => (brewGrain(st, st.households[hid]) ? null : ['brewgrain', BREW.grain]),
  ask: (st: State, hid: number, task) => !!task && !st.jobs.has(brewKey(hid)) && brewGrain(st, st.households[hid]),
};
goals('sim/chores', { brewing: [brewingGoal, 2100] });
const brewWanted = (st: State, hh: Household) =>
  Stores.aleOf(st, hh) < target(st, hh, 'ale') && Stores.grainOf(hh) - floorOf(st, hh) >= BREW.grain;
// Gathering: from summer day FORAGE.from + 1 to the end of autumn.
const gathering = (c: Cal) => (c.season === 1 && c.sday >= FORAGE.from) || c.season === 2;
// ---- the day's water, which grows with the household (VB-1586; design.md, Water by the site, The fetch grows with the household) ----
// @state household.waterFor: absent until the household's first load is brought (its first day counts as fetched, for all), then
//   the people the loads of day `waterDay` cover: WATER.hand a trip by hand, WATER.child a child's, WATER.cart a cart's barrel. The
//   day's water does not keep: the first load of a day begins the count anew (sim/chores, the water's deliver; sim/hunger reads it)
// The people today's loads cover.
const waterIn = (hh: Household, day: number) => (hh.waterDay !== day ? 0 : (hh.waterFor ?? Infinity));
// The household's people at home, those its water is for: sim/water's atHome, which the panel and the well's test read too.
// What a trip under way brings: its hand's load (`cover`, set as it sets out).
const coverOf = (j: Job) => j.cover ?? WATER.hand;
// The head's choice (Above the first): for `need` people still without water a cart of `kind` is the cheaper in hours than the trips
// by hand its barrel saves; never for those one trip by hand covers. The reckoning is sim/water's (dayFetch, VB-1604): the trip is
// the cart's when the day's fetch of those people would begin with one.
const cartPays = (walk: number, need: number, kind: CartKind, slow = 1) =>
  need > WATER.hand && Water.dayFetch(walk, need, kind, slow).cart > 0;
// The cart a barrel would go on now: a free hand cart, the faster with the same barrel, else the ox cart if its team is free
// (design.md, Carts, Taking a cart; `team`: as sim/work's teamFree says when a hand sets out, and as the head reckons before: it
// keeps a team and its ox cart is in); null with none. A cart goes where a walker does, until carts mind the ground (VB-810).
const barrelCart = (st: State, hh: Household, team = hasTeam(st, hh)) =>
  hh.carts.find((c) => c.kind === 'hand' && !Carts.out(st, c)) ||
  (team && hh.carts.find((c) => c.kind === 'ox' && !Carts.out(st, c))) ||
  null;
// The household's water trips: its jobs of the kind (a household's jobs, a few tens at most).
const waterTrips = (st: State, hh: Household) => {
  const out = [],
    mine = st.jobsBy.get(`household:${hh.id}`);
  if (mine) for (const j of mine) if (j.kind === 'water') out.push(j);
  return out;
};
// The worth of the next day's meals to household hh (sim/value): the grain they save over its eating its need uncooked (a ration of
// grain feeds ECON.uncooked uncooked), in days of food, over the cook's `hours` (the longer with no cooking pot).
const COOK_HOURS = 2;
const cookWorth = (st: State, hh: Household, hours: number) =>
  Value.worth(Value.foodDays(st, hh, dailyNeed(st, hh) * (1 / st.ECON.uncooked - 1)), hours);
const KINDS: Record<string, JobKind> = {
  water: kind({
    words: {
      verb: 'Drawing water',
      go: 'Going for water',
      name: 'Fetch water',
      label: 'Water',
    },
    where: {
      at: ['water'],
      needs: [],
      gives: ['water'],
      anim: 'draw',
      // by the curb of a well of the farm's own; by the sweep of a well on a green; else at the water's edge
      spot: (st: State, a: Agent, j: Job) => {
        const w = st.w;
        return j.site === j.farm.house
          ? [w.hx[j.site] - 1, w.hy[j.site] + 4]
          : w.fresh[j.site] === FRESH.WELL
            ? [w.hx[j.site] - 10 + a.ox * 0.2, w.hy[j.site] + 8]
            : [w.hx[j.site] + a.ox * 0.2, w.hy[j.site] + 4];
      },
    },
    work: {
      hours: Water.WATER.draw, // the drawing; the walk out and the walk home laden are walked (VB-1582)
      hands: 1,
      type: 'household',
    },
    find: {
      window: { from: WORK[0] - 1 },
      // once a day, from the hour before work until the evening's (VB-1547: the due-queue's last ask, at the end of work, leaves it
      // standing for the evening), at the farm's source (sim/water: the nearest source or well its household may draw at; found on the
      // farm's first morning); a farm with no source in reach posts none (VB-1582). The trips its people at home need (VB-1586),
      // each a job of its own: those under way stand; for whom they and the day's loads do not cover, a cart's trip where the
      // household's free cart is the cheaper, and trips by hand for the rest (the head's reckoning: who sets out decides, setOut).
      // Cost: a household that has its water is one comparison; else its members and its jobs, once an ask.
      available: (st: State, hh: Household, f: Farmstead, c: Cal, post) => {
        if (c.hour < WORK[0] - 1 || c.hour >= EVENING || waterIn(hh, c.day) >= hh.members.length) return;
        const s = Water.sourceOf(st, f);
        if (s.tile < 0) return;
        const extra = s.cls === FRESH.MARSH ? { farm: f, poor: true } : { farm: f },
          open = [];
        let need = atHome(st, hh) - waterIn(hh, c.day);
        for (const j of waterTrips(st, hh)) {
          if (!j.claims.length) open.push(j);
          else {
            need -= coverOf(j);
            post(j.key, j.site, extra);
          }
        }
        let cart = need > WATER.hand ? barrelCart(st, hh) : null;
        const slow = cart ? Water.drawSlow(st, s.tile, f) : 1;
        for (let k = 0, i = 0; need > 0; k++) {
          if (cart && cartPays(s.walk, need, cart.kind, slow)) need -= WATER.cart;
          else need -= WATER.hand;
          cart = null;
          if (k < open.length) {
            post(open[k].key, open[k].site, extra);
            continue;
          }
          let key;
          do key = `water:h${hh.id}:${c.day}${i++ ? `:${i}` : ''}`;
          while (st.jobs.has(key));
          post(key, s.tile, extra);
        }
      },
    },
    value: {
      // from the afternoon (14:00), the cook's hour, above cooking's (VB-331): the hand that would cook fetches the water first
      urgency: (st: State, j, c: Cal, U) =>
        c.hour >= AFTERNOON ? U.waterLate : c.hour < U.waterMorningHour ? U.waterMorning : U.water,
    },
    rhythm: {
      every: 1,
      // a recurring task from the hour before work to the evening's (Kim, 3 Dec: water, cooking and milking first)
      recur: { from: WORK[0] - 1, to: EVENING },
      vital: true, // a dry day costs the meal's cooking and health (VB-331): a fetch begun is finished after work (VB-1547)
      evening: true, // and one not yet begun may be, until MATCH.day.evening (Kim, 23 November: water after dark)
      first: true, // water first: it heads the list of the member best fit for it at the allotment (VB-1582)
    },
  }),
  cook: kind({
    words: {
      verb: 'Cooking at the hearth',
      go: 'Going home to cook',
      name: 'Cook',
      label: 'Cook',
    },
    where: {
      at: ['house'],
      needs: ['grain', 'water', 'firewood'],
      gives: ['meals'],
      anim: null,
    },
    work: {
      hours: COOK_HOURS,
      hands: 1,
      type: 'household',
    },
    find: {
      window: { from: AFTERNOON },
      // from 14:00 to the end of work, while the household is short of meals and has grain or fresh food to cook (cookWanted)
      available: (st: State, hh: Household, f: Farmstead, c: Cal, post) => {
        // with no cooking pot, improvised: the longer (sim/pottery COOKPOT, VB-2216)
        if (c.hour >= AFTERNOON && c.hour < WORK[1] && cookWanted(st, hh, c))
          post(
            `cook:h${hh.id}:${c.day}`,
            f.house,
            Pottery.improvised(st, hh)
              ? { farm: f, day: c.day, hours: COOK_HOURS * Pottery.COOKPOT.hours }
              : { farm: f, day: c.day },
          );
      },
    },
    value: {
      // its worth (sim/value, Kim 4 Dec): the grain the meals save over eating it uncooked; not yet a missed meal's mood nor the health
      // of cooked and varied food (Kim, 4 Dec), so it ranks low, and its deadline (late, vital) sees it done
      worth: (st: State, j) => cookWorth(st, st.households[j.farm.household], j.hours ?? COOK_HOURS),
    },
    rhythm: {
      every: 1,
      // in the evening, from two hours before the end of work to the evening's (it is carried past the end of work, as it is vital:
      // measured 3 Dec, a meal held inside the working day took its hours from the fields, seed 7 hungry ten times as often)
      recur: { from: WORK[1] - 2, to: EVENING },
      late: true, // the meal's deadline is today: unmanned, it calls its hand (sim/day)
      vital: true, // the day's meal: a pot under way is finished after the end of work (VB-119; Kim, 11 Nov; VB-1547)
    },
    ends: {
      // the meals still missing for the coming day, cooked in the pot: fresh food, dried fish in winter, grain, the seed it would eat (sim/pot)
      done: (st: State, j, hh: Household, c: Cal) => {
        // the pot and the crockery settled: a broken one's spare to use
        Pot.cookMeal(st, hh, dailyNeed(st, hh), Crockery.mealsGo(st, hh, Pottery.cooking(st, hh)));
        hh.cookDay = j.day ?? c.day;
      },
    },
  }),
  brew: kind({
    words: {
      verb: 'Brewing ale',
      go: 'Going home to brew',
      name: 'Brew ale',
      label: 'Brewing',
    },
    where: {
      at: ['house'],
      needs: ['grain', 'firewood'],
      gives: ['ale'],
      anim: null,
    },
    work: {
      hours: BREW.hours,
      hands: 1,
      type: 'household',
    },
    find: {
      // a brewing task's barrel, whenever grain enough is spare (the plan says so); and in autumn and winter, once the harvest is in,
      // while ale is wanted (brewWanted)
      available: (st: State, hh: Household, f: Farmstead, c: Cal, post) => {
        // with a copper kettle in use, a brewing of KETTLE.barrels in its own hours (sim/copper)
        const B = Copper.brewing(st, hh, Stores.grainOf(hh) - floorOf(st, hh)),
          o = B.barrels > 1 ? { farm: f, hours: B.hours } : { farm: f };
        if (brewPlanned(st, hh.id) && brewGrain(st, hh)) {
          // the task's job may have stood for days: not yet begun, it takes the hours of the brewing done now
          const j = st.jobs.get(brewKey(hh.id));
          if (j && !j.claims.length && !keptDone(st, j.key, Infinity, 0)) j.hours = o.hours;
          post(brewKey(hh.id), f.house, o);
        }
        if ((c.season === 2 || c.season === 3) && brewWanted(st, hh)) post(`brew:h${hh.id}:${c.day}`, f.house, o);
      },
    },
    value: {
      urgency: (st: State, j, c: Cal, U) => U.brew,
    },
    ends: {
      // a barrel from the grain, if it is still surplus when the work is done (a kettle's brewing as many as its grain allows, up to
      // KETTLE.barrels); a barrel of a brewing task counted on each
      done: (st: State, j, hh: Household) => {
        // (a kettle's brewing gives its barrels only while a kettle is still in use as it ends)
        const most =
          j.hours !== undefined && j.hours !== BREW.hours && Copper.inUse(st, hh) ? Copper.KETTLE.barrels : 1;
        let n = 0;
        while (n < most && brewGrain(st, hh) && Stores.brew(st, hh)) {
          n++;
          if (j.key === brewKey(hh.id) && hh.farmstead !== null)
            goalGot(st, hh.id, 'brewing', st.farmsteads[hh.farmstead].house);
        }
        if (n > 0) Copper.brewed(st, hh, n);
      },
    },
  }),
  gather: kind({
    words: {
      verb: 'Gathering berries, mushrooms and nuts',
      go: 'Going to the woods to gather',
      name: 'Gather wild food',
      label: 'Gathering',
    },
    where: {
      at: ['woods'],
      needs: [],
      gives: ['wild food'],
      anim: 'forage',
    },
    work: {
      hours: 3,
      hands: 1,
      type: 'foraging',
      // the baskets are fresh food, cooked in the pot or eaten as they are on a day without meals (sim/pot, VB-119)
      // gathered as the work ends (VB-1748), a cut trip what its hours so far have found
      accrues: true,
    },
    find: {
      // in the gathering season, at the house's gathering ground (sim/forage): one trip, two while spare food covers fewer than FISH.secondDays
      available: (st: State, hh: Household, f: Farmstead, c: Cal, post) => {
        if (!gathering(c)) return;
        const t = forageGround(st, f.house);
        if (t < 0) return;
        // the key names the tile, so a ground picked bare is left for the next one at the following review
        post(`gather:h${hh.id}:${t}`, t, { farm: f });
        if (spareDays(st, hh) < FISH.secondDays) post(`gather:h${hh.id}:${t}b`, t, { farm: f });
      },
    },
    value: {
      urgency: (st: State, j, c: Cal, U) => spareUrgency(st, j, U),
    },
    ends: {
      make: (st: State, a: Agent, j, frac) => {
        a.load = gather(st, j.site, frac);
      },
    },
  }),
};
// worked indoors (VB-1820: the work step says it, sim/methods labour; no field of the kind)
M_sim_methods.labour(KINDS.cook, { inside: true });
M_sim_methods.labour(KINDS.brew, { inside: true });
// the trips that make their good at the work go on from the world (VB-1749: sim/methods trip)
M_sim_methods.trip(KINDS.gather, 'wild', {
  look: 'basket',
  words: 'Carrying the baskets home',
  deliver: (st: State, j: Job, hh: Household, f: Farmstead, a: Agent) => {
    const load = a.load ?? 0; // no load in hand: nothing to put (as before, undefined > 0 is false)
    if (load > 0) Pot.putFresh(st, hh, 'gathered', load, 'gathering');
  },
});
// The day's water as a goal (VB-1812; design.md section 7, The task as a plan): the barrel taken as its hand sets out (setOut), the
// water drawn at the source into the buckets or the barrel, carried home and left at the door; a load cut on the way is spilt.
M_sim_methods.carry(KINDS.water, 'water', {
  look: 'buckets',
  words: 'Carrying water home',
  // a load is in, and the day's water with the first, for the people it covers (VB-1586: the household cooks once the first load
  // is in); marsh water is poor, and costs those it covers some health that day (sim/hunger; VB-1582); who drew it drank at the
  // source (sim/thirst, VB-1585). Left at the door (VB-1748): the water is drawn at the work and stands in its buckets or barrel; the
  // delivery books what came in, and a carrier cut on the road spills it (VB-1604)
  deliver: (st: State, j: Job, hh: Household, f: Farmstead, a: Agent) => {
    const day = cal(st.t).day;
    // (a day counted as fetched with no load brought, the household's first, has water for all: the count stays absent)
    if (hh.waterDay !== day) hh.waterFor = coverOf(j);
    else if (hh.waterFor !== undefined) hh.waterFor += coverOf(j);
    hh.waterDay = day;
    if (j.poor) hh.marshDay = hh.waterDay;
    if (a) M_sim_thirst.drank(st, st.pawns[a.id]);
  },
  // the hours of the trip besides the drawing, which the head counts in its hand's day: the walk out and home laden
  trip: (st: State, j: Job) => {
    const s = j.farm.water;
    if (!s || s.tile !== j.site) return 0;
    return j.cart ? (2 * s.walk) / TRAVEL.pace[j.cart] : Water.dayFetch(s.walk, 1).hours - WATER.draw;
  },
  // As its hand sets out (sim/agents start): what the trip will cover (j.cover: a child (under youth, sim/ages) carries one
  // bucket), and, where more people are still without water than a trip by hand covers, the cart: the head takes the household's
  // free cart when its barrel is the cheaper in hours (j.cart, its kind; the filling, j.hours), and the hand goes out and comes
  // home at the cart's pace, the cart out until it is home and worn as by any trip (sim/carts). With no cart free where one
  // would be the cheaper, a load went on the back while more waited: a miss the head counts. Returns the load it sets out with.
  setOut: (st: State, a: Agent, j: Job, teamFree) => {
    const p = st.pawns[a.id],
      hh = st.households[j.owner.id],
      s = j.farm.water,
      young = !atLeast(st, p, 'youth');
    delete j.cart;
    delete j.hours;
    // a silting well's water seeps in the slower: the drawing takes the longer (sim/wells WELL_KEEP.slow; gradual wear, Kim 14 Dec)
    const slow = Water.drawSlow(st, j.site, j.farm);
    if (slow > 1) j.hours = WATER.draw * slow;
    j.cover = young ? WATER.child : WATER.hand;
    if (young || p.household !== hh.id || !s || s.tile !== j.site) return 0;
    let need = atHome(st, hh) - waterIn(hh, cal(st.t).day);
    for (const q of waterTrips(st, hh)) if (q !== j && q.claims.length) need -= coverOf(q);
    if (need <= WATER.hand) return 0;
    const c = barrelCart(st, hh, !!teamFree && teamFree(st, hh));
    if (!c || !cartPays(s.walk, need, c.kind, slow)) {
      if (!c && cartPays(s.walk, need, 'hand', slow)) Carts.missed(st, hh);
      return 0;
    }
    Carts.take(st, hh, a.id, c.kind === 'ox');
    j.cart = c.kind;
    j.hours = WATER.fill * slow;
    j.cover = WATER.cart;
    return TRAVEL.hand; // the barrel: three back loads, as a hand cart carries
  },
  name: 'drawn at the source',
  op: 'draw',
  run: (st: State, j: Job, g, at: number, a: Agent) => {
    a.load = j.cart ? TRAVEL.hand : TRAVEL.load;
  },
  met: (st: State, g: Goal) => (g.job.made || 0) > 0,
});
KINDS.water.spills = true;
jobs('sim/chores', KINDS, {
  water: [60, ['farmAfterPlans', 70]],
  cook: [70, ['farmAfterPlans', 80]],
  brew: [80, ['farmAfterPlans', 90]],
  gather: [490, ['farmAfterPlans', 130]],
});
export { KINDS, BREWING_MAX, cookWanted };

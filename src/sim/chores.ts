// @sys sim/chores [material]: the job kinds of the household's work at the house: brewing, and gathering wild food;
import type { Household, State, Agent, Farmstead, Job } from '../types.ts';
import type { JobKind, GoalKind } from './kinds.ts';
import type { Cal } from './rules.ts';
import { FISH, BREW } from './rules.ts';
import * as M_sim_methods from './methods.ts';
import { FORAGE, ground as forageGround, gather } from './forage.ts';
import * as Stores from './stores.ts';
import { target } from './targets.ts';
import * as Pot from './pot.ts';
import * as Copper from './copper.ts';
import { margin } from './spare.ts';
import { spareDays, spareUrgency } from './hunger.ts';
import { plansIn, taskAt, goalGot } from './steps.ts';
import { kind, jobs, goals } from './tasks.ts';
import { keptDone } from './progress.ts';
//   what turns something of the world (the woods' berries) into something in the house (the wood: sim/wood, VB-2011). The day's
//   water, meals and milking are no work: they come with the day (sim/hunger; Kim, 26 Dec 2026)
// VB-418: these kinds have no domain module of their own. Each takes from one module (sim/forage: the world) and puts into
// another (sim/stores, sim/pot), so it lives above both, in the material layer: the beginning of target-v2's production (4.3). `brew`
// goes to the ale's module when sim/stores is split (VB-416). sim/kinds joins KINDS into the registry, where a kind's fields are described.

// Ale is wanted (VB-305) while the household holds fewer barrels than its head's target (VB-698; BREW.stock by default) and has the grain
// for one above its floor (which holds the seed reserve): a household never brews grain it needs.
// ---- brewing as a task of the plan (Kim, 11 Dec 2026: an act on the homestead, "brew 2 barrels", that ends when they are brewed) ----
const BREWING_MAX = 10;
const brewKey = (hid: number) => `brew:h${hid}:plan`;
// Whether the household's grain above its floor (sim/hunger) makes a barrel.
const brewGrain = (st: State, hh: Household) => margin(st, hh, 'pay') >= BREW.grain;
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
  Stores.aleOf(st, hh) < target(st, hh, 'ale') && margin(st, hh, 'pay') >= BREW.grain;
// Gathering: from summer day FORAGE.from + 1 to the end of autumn.
const gathering = (c: Cal) => (c.season === 1 && c.sday >= FORAGE.from) || c.season === 2;
const KINDS: Record<string, JobKind> = {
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
        const B = Copper.brewing(st, hh, margin(st, hh, 'pay')),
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
jobs('sim/chores', KINDS, {
  brew: [80, ['farmAfterPlans', 90]],
  gather: [490, ['farmAfterPlans', 130]],
});
export { KINDS, BREWING_MAX };

// @sys sim/forging [material]: what a household's own smithy makes because its head says so (VB-2414): n of one of the five tools, of
// the iron pot, of ironware or of the kettle, as a task of the plan. Kim, 28 Dec 2026: "The player should be able to just make the smithing
// goods if they want."
// The household's own want and its orders post their jobs by themselves (sim/ironwork forge, sim/ironpot, sim/copper); this is the work beyond
// them, for the store: to use, to sell, to give, and for the practice. It takes the same iron (or copper) free of what the household holds
// back, the same charcoal and the same hours, and its grade is drawn by the smith's skill as any other's. No head but a player's plans it.
import type { State, Farmstead, Household } from '../types.ts';
import type { GoalKind, Post } from './kinds.ts';
import type { Cal } from './rules.ts';
import { KIT } from './toolset.ts';
import type { Tool } from './toolset.ts';
import * as Iron from './ironwork.ts';
import * as Ironpot from './ironpot.ts';
import * as Ironware from './ironware.ts';
import * as Copper from './copper.ts';
import * as Workmanship from './workmanship.ts';
import { atLeast } from './ages.ts';
import * as Charcoal from './charcoal.ts';
import { plansIn, taskAt } from './steps.ts';
import { goals, sharedRule } from './tasks.ts';

const FORGING_MAX = 20;
// What can be made there: its job's kind, what one takes of which metal, and its hours
type Ware = { kind: string; good: string; metal: string; takes: number; hours: number; tool?: Tool };
const WARES: Record<string, () => Ware> = {
  ...Object.fromEntries(
    KIT.map((t) => [
      t,
      () => ({
        kind: 'forge',
        good: `tool/${t}`,
        metal: 'metal/iron',
        takes: Iron.takesOf(t),
        hours: Iron.forgeHoursOf(t),
        tool: t,
      }),
    ]),
  ),
  ironpot: () => ({
    kind: 'ironpot',
    good: Ironpot.GOOD,
    metal: 'metal/iron',
    takes: Ironpot.IRONPOT.iron,
    hours: Ironpot.IRONPOT.hours,
  }),
  ironware: () => ({
    kind: 'ironware',
    good: Ironware.GOOD,
    metal: 'metal/iron',
    takes: Ironware.IRONWARE.iron,
    hours: Ironware.IRONWARE.hours,
  }),
  kettle: () => ({
    kind: 'kettle',
    good: 'kettle',
    metal: 'metal/copper',
    takes: Copper.KETTLE.copper,
    hours: Copper.KETTLE.hours,
  }),
};
// The metal the household may work: what it holds beyond what it holds back and what it holds for buyers
const freeMetal = (st: State, hh: Household, metal: string) =>
  Math.max(0, metal === 'metal/iron' ? Iron.freeIron(st, hh) : Copper.freeCopper(st, hh));
// What keeps the next piece of ware W from being begun: the metal or the charcoal short, or null
const lacksFor = (st: State, hh: Household, W: Ware, metal = freeMetal(st, hh, W.metal)) =>
  metal < W.takes - 1e-9 ? W.metal : Iron.fired(hh, W.hours) ? null : 'charcoal';

const forgingGoal: GoalKind = {
  noun: 'forging',
  mark: null,
  kinds: ['forge', 'ironpot', 'ironware', 'kettle'],
  which: ['forged', 'gone'],
  keyed: true,
  args: (g) => {
    if (!WARES[g.what]) return `name what to forge (what): ${Object.keys(WARES).join(', ')}`;
    const n = g.n === undefined || g.n === null ? 1 : g.n;
    return Number.isInteger(n) && n >= 1 && n <= FORGING_MAX
      ? { n, got: 0, what: g.what }
      : `cannot plan ${g.n} pieces to forge (1 to ${FORGING_MAX})`;
  },
  at: (st: State, hid: number, tile: number, task) => {
    const hh = st.households[hid],
      f = hh.farmstead === null ? null : st.farmsteads[hh.farmstead];
    if (!f || hh.dissolved || f.house !== tile || !Iron.ownSmithy(st, hh)) return null;
    const t = task || taskAt(st, hid, 'forging', tile);
    return { f, hh, tile, what: t ? t.what : null, n: t ? t.n : 1, got: t ? t.got : 0 };
  },
  none: (tile: number) => `the household has no smithy of its own at ${tile}`,
  why: () => null,
  steps: (st: State, hid: number, { what, n, got }) =>
    what && got < n
      ? [
          {
            kind: WARES[what]().kind,
            hours: WARES[what]().hours,
            n: n - got,
            from: -Infinity,
            keys: [Iron.forgingKey(hid, what)],
          },
        ]
      : [],
  gone: (st: State, { n, got }) => (got >= n ? 'forged' : null),
  deadline: () => null,
  hold: (st: State, hid: number, { what }) => {
    const W = what && WARES[what](),
      short = W && lacksFor(st, st.households[hid], W);
    if (!short) return null;
    return short === 'charcoal'
      ? ['forging', 'charcoal', `${Math.round(Iron.fuelFor(st.households[hid], W.hours).need * 10) / 10} sacks`]
      : [
          'forging',
          short === 'metal/iron' ? 'iron' : 'copper',
          `${W.takes} ${W.metal === 'metal/iron' ? 'of a bloom' : 'bars'}`,
        ];
  },
  ask: (st: State, hid: number, task) =>
    !!task &&
    !st.jobs.has(Iron.forgingKey(hid, task.what)) &&
    lacksFor(st, st.households[hid], WARES[task.what]()) === null,
};
goals('sim/forging', { forging: [forgingGoal, 2101] });
// The pieces of the forging tasks of household hh's plans, one at a time a task, each while its metal and its charcoal are home
function forgingWork(st: State, hh: Household, f: Farmstead, c: Cal, post: Post) {
  if (f.household !== hh.id || !Iron.ownSmithy(st, hh)) return;
  const left: Record<string, number> = {};
  for (const t of plansIn(st, hh.id).flatMap((p) => p.tasks)) {
    if (t.key !== undefined || t.kind !== 'forging' || !t.what || (t.got ?? 0) >= (t.n ?? 1)) continue;
    const W = WARES[t.what]();
    left[W.metal] ??= freeMetal(st, hh, W.metal);
    if (lacksFor(st, hh, W, left[W.metal]) !== null) continue;
    left[W.metal] -= W.takes;
    post(
      Iron.forgingKey(hh.id, t.what),
      f.house,
      { farm: f, hours: W.hours, ...(W.tool ? { tool: W.tool } : {}) },
      W.kind,
    );
  }
}
sharedRule('sim/forging', 'farmAfterPlans', 396, forgingWork);
// What the page shows of the smithy of household hhId (page/ui2forge): the metal and the charcoal free to work, who may work there, and each
// thing that can be made, with what one takes, how many are in store and what its next piece lacks; null with no smithy of its own.
function forgingView(st: State, hhId: number) {
  const hh = st.households[hhId];
  if (!Iron.ownSmithy(st, hh)) return null;
  return {
    iron: freeMetal(st, hh, 'metal/iron'),
    copper: freeMetal(st, hh, 'metal/copper'),
    charcoal: Charcoal.held(hh),
    // those of the household old enough to work there, the best smith first
    hands: hh.members
      .filter((id) => st.pawns[id].alive && !st.pawns[id].retired && atLeast(st, st.pawns[id], 'youth'))
      .map((id) => ({ id, skill: Workmanship.skillFor(st, id, 'smithing') }))
      .sort((a, b) => b.skill - a.skill || a.id - b.id),
    wares: Object.keys(WARES).map((what) => {
      const W = WARES[what]();
      return { what, ...W, fuel: Iron.fuelFor(hh, W.hours).need, lacks: lacksFor(st, hh, W) };
    }),
  };
}
const PAGE = ['FORGING_MAX', 'forgingView'] as const;
export { PAGE, FORGING_MAX, WARES, forgingView };

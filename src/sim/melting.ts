// @sys sim/melting [material]: spare pieces of iron and copper worked back into metal at a household's own smithy (VB-2446), n of one ware
// as a task of the plan. Kim, 30 Dec 2026: what nobody ordered is melted down first, sold second.
// Only what is free goes: not the piece in use, nor one held for a buyer; the poorest grades first. It takes the smith's hours and
// charcoal, gives back most of the metal, and is practice as any work at the forge is. No head but a player's plans it.
import type { State, Household, Farmstead, Job } from '../types.ts';
import type { GoalKind, JobKind } from './kinds.ts';
import type { Cal } from './rules.ts';
import { onTile } from '../world/grid.ts';
import * as M_sim_methods from './methods.ts';
import * as Iron from './ironwork.ts';
import * as Stores from './stores.ts';
import * as Targets from './targets.ts';
import { WARES } from './forging.ts';
import { plansIn, taskAt, goalGot } from './steps.ts';
import { goals, jobs, kind } from './tasks.ts';

// @tunable MELT (VB-2446; Proposed): back, the part of a piece's metal that comes back (the rest burns off as scale); hours, the smith's
//   work on a bloom's or a bar's worth of old pieces (a forging anew takes 24); heat, the metal worked at one go; most, the pieces a
//   task may name.
const MELT = Object.freeze({ back: 0.8, hours: 4, heat: 0.5, most: 100 });
// The pieces one heat takes of a ware, and what a heat of n pieces takes in hours
const heatOf = (what: string) => Math.max(1, Math.floor(MELT.heat / WARES[what]().takes + 1e-9));
const hoursOf = (what: string, n: number) => n * WARES[what]().takes * MELT.hours;
// The wares of which a household has one in use that the store counts with the rest: one stays
const KEEPS = ['ironpot', 'ironware', 'kettle'];
// The pieces of a ware household hh may melt: whole ones, but the one that stays and those held for buyers
const spareOf = (st: State, hh: Household, what: string) => {
  const { good } = WARES[what]();
  const held = Stores.heldOf(hh, good) - (KEEPS.includes(what) ? 1 : 0) - Targets.heldFor(st, hh, good);
  return Math.max(0, Math.floor(held + 1e-9));
};
const meltKey = (hid: number, what: string) => `melt:h${hid}:${what}`;
// The pieces of the next heat of a task: what is left of it and spare, a heat's worth at most
const nextHeat = (st: State, hh: Household, what: string, left: number) =>
  Math.min(heatOf(what), left, spareOf(st, hh, what));
const meltingGoal: GoalKind = {
  noun: 'melting',
  mark: null,
  kinds: ['melt'],
  which: ['melted', 'gone'],
  keyed: true,
  args: (g) => {
    if (!WARES[g.what]) return `name what to melt down (what): ${Object.keys(WARES).join(', ')}`;
    const n = g.n === undefined || g.n === null ? 1 : g.n;
    return Number.isInteger(n) && n >= 1 && n <= MELT.most
      ? { n, got: 0, what: g.what }
      : `cannot plan ${g.n} pieces to melt down (1 to ${MELT.most})`;
  },
  at: (st: State, hid: number, tile: number, task) => {
    const hh = st.households[hid],
      f = hh.farmstead === null ? null : st.farmsteads[hh.farmstead];
    if (!f || hh.dissolved || f.house !== tile || !Iron.ownSmithy(st, hh)) return null;
    const t = task || taskAt(st, hid, 'melting', tile);
    return { f, hh, tile, what: t ? t.what : null, n: t ? t.n : 1, got: t ? t.got : 0 };
  },
  none: (tile: number) => `the household has no smithy of its own at ${tile}`,
  why: () => null,
  steps: (st: State, hid: number, { what, n, got }) =>
    what && got < n
      ? [
          {
            kind: 'melt',
            hours: hoursOf(what, Math.min(heatOf(what), n - got)),
            n: Math.ceil((n - got) / heatOf(what)),
            from: -Infinity,
            keys: [meltKey(hid, what)],
          },
        ]
      : [],
  gone: (st: State, { hh, what, n, got }) => (got >= n ? 'melted' : what && !spareOf(st, hh, what) ? 'gone' : null),
  deadline: () => null,
  hold: (st: State, hid: number, { what, n, got }) => {
    if (!what) return null;
    const hh = st.households[hid],
      hours = hoursOf(what, nextHeat(st, hh, what, n - got));
    return Iron.fired(hh, hours) ? null : ['melting', `${Math.round(Iron.fuelFor(hh, hours).need * 10) / 10} sacks`];
  },
  ask: (st: State, hid: number, task) => {
    if (!task || st.jobs.has(meltKey(hid, task.what))) return false;
    const hh = st.households[hid],
      n = nextHeat(st, hh, task.what, task.n - task.got);
    return n > 0 && Iron.fired(hh, hoursOf(task.what, n));
  },
};
goals('sim/melting', { melting: [meltingGoal, 2102] });
// A heat done: its pieces out of the store, the poorest first, and the metal of them in it
function melted(st: State, hh: Household, j: Job) {
  const what = Object.keys(WARES).find((w) => j.key === meltKey(hh.id, w)),
    t = what === undefined ? undefined : taskAt(st, hh.id, 'melting', j.site, what);
  if (what === undefined || !t) return;
  const n = nextHeat(st, hh, what, (t.n ?? 0) - (t.got ?? 0)),
    W = WARES[what](),
    hours = hoursOf(what, n);
  if (n <= 0 || !Iron.fired(hh, hours)) return;
  Iron.fire(st, hh, hours, 'melt');
  Stores.put(st, hh, W.metal, Stores.take(st, hh, W.good, n, 'melt') * W.takes * MELT.back, 'melt');
  goalGot(st, hh.id, 'melting', j.site, n, what);
}
const KINDS: Record<string, JobKind> = {
  melt: kind({
    words: {
      verb: 'Melting down ironwork',
      go: 'Going to the smithy to melt down ironwork',
      name: 'Melt down ironwork',
      label: 'Melting',
    },
    where: { at: ['house'], needs: [], gives: ['iron'], anim: 'mallet', spot: onTile('house') },
    work: {
      hours: MELT.heat * MELT.hours, // a full heat's; each job carries its own
      hands: 1,
      type: 'crafts',
      craft: 'smithing',
    },
    find: {
      // a heat of each task of the household's plans, while there is charcoal for it
      available: (st: State, hh: Household, f: Farmstead, c: Cal, post) => {
        for (const t of plansIn(st, hh.id).flatMap((p) => p.tasks)) {
          if (t.key !== undefined || t.kind !== 'melting' || !t.what) continue;
          const n = nextHeat(st, hh, t.what, (t.n ?? 0) - (t.got ?? 0));
          if (n <= 0 || !Iron.ownSmithy(st, hh) || !Iron.fired(hh, hoursOf(t.what, n))) continue;
          post(meltKey(hh.id, t.what), f.house, { farm: f, hours: hoursOf(t.what, n) });
        }
      },
    },
    value: { urgency: () => Iron.IRON.urgency },
    ends: { done: (st: State, j: Job, hh: Household) => melted(st, hh, j) },
  }),
};
M_sim_methods.labour(KINDS.melt, { inside: true });
jobs('sim/melting', KINDS, { melt: [781, ['farmAfterPlans', 389]] });
// What the page shows of it for household hhId (page/ui2melt): each ware with pieces to spare, how many, and what one gives back and takes;
// null with no smithy of its own.
function meltingView(st: State, hhId: number) {
  const hh = st.households[hhId];
  if (!Iron.ownSmithy(st, hh)) return null;
  return Object.keys(WARES)
    .map((what) => {
      const { good, metal, takes } = WARES[what](),
        hours = hoursOf(what, 1);
      return {
        what,
        good,
        metal,
        spare: spareOf(st, hh, what),
        back: takes * MELT.back,
        hours,
        fuel: Iron.fuelFor(hh, hours).need,
      };
    })
    .filter((x) => x.spare > 0);
}
const PAGE = ['MELT', 'meltingView'] as const;
export { PAGE, MELT, meltingView };

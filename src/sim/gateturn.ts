// @sys sim/gateturn [material]: turning a farmstead's gate (VB-1951 batch 2; Kim, 27 Nov 2026: the player may turn a farmstead's gate, a building's
import type { Household, State, Job, Agent, Farmstead, ProjectPlan } from '../types.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import { through } from './walking.ts';
import { costChanged } from './routes.ts';
import * as M_sim_entrances from './entrances.ts';
import { GATE, turnGate } from './entrances.ts';
import { log, atFarm } from './records.ts';
import * as Projects from './projects.ts';
import { declareMaking } from './makings.ts';
import { kind, jobs } from './tasks.ts';
//   entrance being a general property; not a church's): the small making `gate` (args {side}), a project of the household at its house
//   whose one step, the job kind turngate, moves the gate to that side when it is done (sim/entrances turnGate)

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/gateturn', {
  gateTurned: {}, // a farmstead's gate moved (VB-1951)
});

// Why household hh, holding farm f, may not turn its gate to side `side` now, or null: a side of the house (0 to 5) other than the
// gate's own, opening onto land a walk may cross; one turning at a time.
function gateWhy(st: State, hh: Household, f: Farmstead, side: number) {
  if (!f || f.household !== hh.id) return 'the household has no farm of its own';
  if (!Number.isInteger(side) || side < 0 || side > 5) return 'a gate is turned to a side of the house, 0 to 5';
  if (st.w.gate && st.w.gate[f.house] === side) return `${f.name}'s gate is on that side`;
  const n = st.w.nb[f.house * 6 + side];
  if (n < 0 || !through(st.w, n)) return 'that side opens onto nothing a walk may cross';
  return Projects.underWay(st, hh.id, 'gate') ? `${f.name}'s gate is being turned` : null;
}
declareMaking('gate', {
  small: true,
  why: (st: State, hh: Household, f: Farmstead, args) => gateWhy(st, hh, f, args && args.side),
  begin: (st: State, hh: Household, f: Farmstead, args) => ({
    side: args.side,
    steps: [{ kind: 'turngate', place: f.house, hours: GATE.turnHours }],
  }),
});
// The step done: the gate stands on its new side, and routes are reckoned from it (sim/routes costChanged).
function turned(st: State, j: Job, hh: Household, plan: ProjectPlan) {
  const f = j.farm;
  if (!f || typeof plan.side !== 'number' || !Number.isInteger(plan.side)) return;
  turnGate(st.w, f.house, plan.side);
  costChanged(st, f.house);
  st.farmDirty.add(f.id);
  log(st, `${f.name} has moved its gate.`, { kind: 'gateTurned', ...atFarm(f) });
}
const KINDS = {
  turngate: kind({
    words: {
      verb: 'Moving the gate',
      go: 'Going to move the gate',
      name: 'Move the gate',
      label: 'Gate',
    },
    where: {
      at: ['farm'],
      needs: [],
      gives: [],
      anim: 'mallet',
      // at the gate, on the house's own tile: a spot past the tile's edge (the gate point with the pawn's offset) is never reached as the
      // site, and its walker would set out again and again in the same step; it is drawn in toward the tile's middle until it is on it
      spot: (st: State, a: Agent, j: Job) => {
        const c = [st.w.hx[j.site], st.w.hy[j.site]],
          p = M_sim_entrances.gatePoint(st.w, j.site) || c;
        for (const k of [1, 0.75, 0.5, 0.25]) {
          const x = c[0] + (p[0] - c[0]) * k + a.ox * 0.3 * k,
            y = c[1] + (p[1] - c[1]) * k + a.oy * 0.3 * k;
          if (Math.hypot(x - c[0], y - c[1]) < st.w.R * 0.85) return [x, y]; // inside the hex's inner circle (R·√3/2)
        }
        return c;
      },
    },
    work: {
      hours: GATE.turnHours,
      hands: 2,
      type: 'wood',
      project: true,
    },
    ends: {
      done: (st: State, j: Job) =>
        Projects.stepEnds(st, j, j.owner && j.owner.type === 'household' ? st.households[j.owner.id] : null, turned),
    },
  }),
};
jobs('sim/gateturn', KINDS, { turngate: 940 });
export { KINDS, gateWhy };

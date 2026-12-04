// @sys sim/nextyear [derived]: where a pawn may live next year: its wish's rungs in its order, each with why it is shut now (the pawn panel)
import type { State } from '../types.ts';
import { SETTLE } from './rules.ts';
import { villageOf, fullName, spouseOf } from './records.ts';
import { wishesOf } from './wishes.ts';
import { onFarm } from './projects.ts';
import { claimable, barred as claimBar } from './farmclaims.ts';
import { staysWhy } from './heirs.ts';
import { serviceShut } from './places.ts';
import { actorView } from './opportunities.ts';

// Where pawn id may live next year, read through its actor view: its wish's ranking (sim/wishes, best first; a rung after 'stay' is one it
// declines) and, for each rung, why it is shut now (null: open), as the round would find it with no wish about moving out. `shut`: why no
// rung is asked of this pawn at all (under 18, retired, a holder or a holder's spouse), else null. Cheap facts only: whether a plot or
// new land is open is read from the last round's count of the crowded (v.crowded, sim/settle), not searched again. Read-only.
type NextRung = { rung: string; wanted: boolean; why: string | null };
function nextYear(st: State, id: number): { shut: string | null; rows: NextRung[] } {
  const view = actorView(st, id),
    p = view.pawns[id];
  if (!p || !p.alive) return { shut: 'not living', rows: [] };
  const base = staysWhy(view, p, null, null, null);
  if (base === 'under 18' || base === 'retired' || (base && base.startsWith('holds a farm')))
    return { shut: base, rows: [] };
  const hh = p.household === null ? null : view.households[p.household],
    vid = hh && !hh.dissolved ? villageOf(view, p) : null,
    v = vid === null ? null : view.villages[vid],
    rank = wishesOf(view, id).rank,
    stay = rank.indexOf('stay');
  const heir = base === 'heir to the farm at home' || base === 'heir to a farm';
  const emptyFarm = () => {
    if (!v) return 'it has no village';
    let restoring = null;
    for (const k of v.farmsteads) {
      const f = view.farmsteads[k];
      if (f.household !== null || !claimable(view, f)) continue;
      const pj = onFarm(view, f.id);
      if (!pj) return claimBar(view, id) || null;
      restoring = `${fullName(view.pawns[pj.holder.id])} is restoring ${f.name}`;
    }
    return restoring || `no farm of ${v.name} stands empty`;
  };
  const why: Record<string, () => string | null> = {
    heir: () => (heir ? null : 'not first in line for a farm'),
    match: () => (spouseOf(view, id) !== null ? 'married' : null),
    farm: emptyFarm,
    plot: () => (!v ? 'it has no village' : v.crowded ? `no room for a plot in ${v.name} at the last round` : null),
    party: () =>
      p.age < SETTLE.ages[0] || p.age > SETTLE.ages[1]
        ? `only from ${SETTLE.ages[0]} to ${SETTLE.ages[1]}`
        : !v
          ? 'it has no village'
          : !v.crowded
            ? `${v.name} still had room for plots at the last round`
            : null,
    service: () => serviceShut(view, p) || null,
    stay: () => null,
  };
  return {
    shut: null,
    rows: rank.map((r, i) => ({ rung: r, wanted: i < stay || r === 'stay', why: why[r] ? why[r]() : null })),
  };
}

const X_PAGE = ['nextYear'] as const;
export { nextYear, X_PAGE as PAGE };

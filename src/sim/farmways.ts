// @sys sim/farmways [kernel]: how far every farm lies from every other: the one table of distances between households, and the neighbours nearest first
import type { Farmstead, Household, State } from '../types.ts';
import { hexSteps } from '../world/grid.ts';
import { on } from './events.ts';
import { SPEED } from './rules.ts';
import { hoursBetween } from './villagehours.ts';

// A row for each farm asked about: the steps from its house to every farm's, by farm id, and the farms sorted by them (nearest first, then
// by id). Derived from where the houses stand, never saved: made anew when a farm is added or a house moves (sim/camp moveHouse).
type Row = { steps: Int32Array; order: Int32Array };
type Table = { farms: number; rows: (Row | undefined)[] };
const TABLES = new WeakMap<State, Table>(); // lint-allow: derived from the houses alone, emptied as one is built or moves
function rowOf(st: State, f: Farmstead): Row {
  let T = TABLES.get(st);
  if (!T || T.farms !== st.farmsteads.length) TABLES.set(st, (T = { farms: st.farmsteads.length, rows: [] }));
  const kept = T.rows[f.id];
  if (kept) return kept;
  const steps = Int32Array.from(st.farmsteads, (g) => hexSteps(st.w, f.house, g.house)),
    order = Int32Array.from(st.farmsteads, (g) => g.id).sort((a, b) => steps[a] - steps[b] || a - b);
  return (T.rows[f.id] = { steps, order });
}
on('houseMoved', 'sim/farmways', (st: State) => void TABLES.delete(st));
// The hex steps between the houses of farms f and g, as the crow flies.
const stepsApart = (st: State, f: Farmstead, g: Farmstead) => rowOf(st, f).steps[g.id];
// The walking hours one way over land between the houses of farms f and g: those between their villages (sim/villagehours), at least the
// walk as the crow flies; Infinity where no way leads by land. (21 Dec 2026: a reach by steps alone sent parties over water.)
function hoursApart(st: State, f: Farmstead, g: Farmstead) {
  const land =
    Number.isInteger(f.village) && Number.isInteger(g.village)
      ? hoursBetween(st, f.village, g.village, 'land')
      : Infinity;
  return Math.max(land, stepsApart(st, f, g) / SPEED);
}
// The households within `reach` steps of farm f's house but the one that lives there, nearest first, by id among those as near: each
// [household, its farm, the steps]. A caller that has found its neighbour stops, and those farther off are never looked at.
function* neighbours(st: State, f: Farmstead, reach: number): Generator<[Household, Farmstead, number]> {
  const { steps, order } = rowOf(st, f);
  for (let i = 0; i < order.length && steps[order[i]] <= reach;) {
    const d = steps[order[i]],
      ids: number[] = []; // the households as near as each other
    for (; i < order.length && steps[order[i]] === d; i++) {
      const id = st.farmsteads[order[i]].household;
      if (order[i] !== f.id && id !== null && !st.households[id].dissolved) ids.push(id);
    }
    for (const id of ids.sort((a, b) => a - b))
      yield [st.households[id], st.farmsteads[st.households[id].farmstead!], d];
  }
}
export { stepsApart, hoursApart, neighbours };

// @sys sim/herdpicks [material]: the head's plan of its animals by year (Kim, 30 Dec 2026): which it slaughters at each autumn count, which meadows it mows
import type { Beast, Household, State } from '../types.ts';
import { doyOf, hayOver } from './windows.ts';
import { SHOWN_DOY, HERD } from './rules.ts';
import { years } from './herds.ts';
import { byHand, householdTasks } from './steps.ts';

// The rows the head reckons its animals in: the young cattle, calves to those not yet grown, are one (Kim, 30 Dec 2026: "I see no gameplay
// difference").
const HERD_ROWS = ['cow', 'ox', 'bull', 'young', 'ewe', 'ram', 'lamb'] as const;
type HerdRow = (typeof HERD_ROWS)[number];
const YOUNG = ['calf', 'heifer', 'steer'];
const rowOf = (kind: string) => (YOUNG.includes(kind) ? 'young' : kind) as HerdRow;
// One year of the plan. `mow`: the tiles of the meadows mown. `cull`: by row, which of its animals go at the autumn count; a row it does
// not name goes by the count's rule (sim/byre). Of sheep, places in the row. Of cattle, in the plan's first year the ids of heads, and
// for a calf not born yet −1 less its place among the calves of that spring; in a later year −1 less its place in the row, the oldest first.
// `land`: the tiles of its pastures as its head has drawn them; absent, they are laid out by the rule (sim/grazing).
type HerdYear = { mow: number[]; cull: Partial<Record<HerdRow, number[]>>; land?: number[] };
declare module '../types.ts' {
  interface Household {
    /** @state src/sim/herdpicks.ts: absent, or the head's own plan of its animals: years[0] the year shown `from` (sim/rules shownYearOf) */
    herdPlan?: { from: number; years: HerdYear[] };
  }
}
// The head's plan of its animals, or null while it has none; and that plan kept, its first year the year shown `from`
const herdPlanOf = (hh: Household) => (hh.herdPlan ? { ...hh.herdPlan } : null);
function keepHerdPlan(hh: Household, from: number, years: HerdYear[]) {
  hh.herdPlan = { from, years };
}
const isCattle = (row: HerdRow) => row !== 'ewe' && row !== 'ram' && row !== 'lamb';
// Whether the autumn count of the shown year has been held already, and whether that year's haymaking is over
const counted = (doy: number) => doy >= HERD.countDay && doy < SHOWN_DOY;
const mowingOver = (c: { season: number; sday: number }) => doyOf(c) < SHOWN_DOY && hayOver(c);
// The places in a row of cattle (its animals, the oldest first; `id` absent: not born yet; `a`: its whole years) that `codes` name, in
// the plan's first year (`first`) or a later one.
function placesOf(row: { id?: number; a: number }[], codes: number[], first: boolean) {
  if (!first) return codes.map((k) => -1 - k).filter((i) => i < row.length);
  const calves = row.map((_, i) => i).filter((i) => row[i].a === 0);
  return codes
    .map((k) => (k >= 0 ? row.findIndex((q) => q.id === k) : (calves[-1 - k] ?? -1)))
    .filter((i, n, all) => i >= 0 && all.indexOf(i) === n);
}
// The codes of the animals at `places` of that row
function codesOf(row: { id?: number; a: number }[], places: number[], first: boolean) {
  if (!first) return places.map((i) => -1 - i);
  const calves = row.map((_, i) => i).filter((i) => row[i].a === 0);
  return places.filter((i) => i < row.length).map((i) => row[i].id ?? -1 - calves.indexOf(i));
}
// The head's own choice for this autumn's count among `heads`, the cattle of household hh, and its sheep: {has (a row it names), goes (a head
// goes), sheepOf (how many of n of a kind)}; null for a household whose head has no plan.
function cullPicks(st: State, hh: Household, heads: Beast[]) {
  const plan = hh.herdPlan;
  if (!plan) return null;
  const cull = plan.years[0].cull,
    gone = new Set<number>();
  for (const row of HERD_ROWS) {
    const codes = cull[row];
    if (!codes || !isCattle(row)) continue;
    const list = heads
      .filter((h) => rowOf(h.kind) === row)
      .map((h) => ({ id: h.id, a: Math.floor(years(st, h)) }))
      .sort((x, y) => y.a - x.a || x.id - y.id);
    for (const i of placesOf(list, codes, true)) gone.add(list[i].id);
  }
  return {
    has: (kind: string) => !!cull[rowOf(kind)],
    goes: (id: number) => gone.has(id),
    sheepOf: (kind: string, n: number) => Math.min(n, cull[rowOf(kind)]?.length ?? 0),
  };
}
// Whether household hh's head has said which meadows it mows, and mows the one on `tile`: true or false; null where it has not, and the
// household's want of hay decides (sim/meadows). By hand, the tasks of its plan say it, and only their work is posted (sim/jobs).
function mowPicked(st: State, hh: Household, tile: number) {
  if (!hh.herdPlan) return null;
  return byHand(st, hh.id) || hh.herdPlan.years[0].mow.includes(tile);
}
// The tiles at which household hid's plan holds a task of haymaking
const hayTasks = (st: State, hid: number) =>
  (householdTasks(st, hid)?.tasks ?? []).filter((t) => t.kind === 'hay').map((t) => t.site);
export {
  HERD_ROWS,
  rowOf,
  isCattle,
  counted,
  mowingOver,
  placesOf,
  codesOf,
  cullPicks,
  mowPicked,
  hayTasks,
  herdPlanOf,
  keepHerdPlan,
};
export type { HerdRow, HerdYear };

// @sys sim/herdplan [agency]: the head lays out its animals by year: the verb herdPlan, the year's turn, and the work it asks for by hand
import type { Household, State } from '../types.ts';
import type { HerdRow, HerdYear } from './herdpicks.ts';
import * as Steps from './steps.ts';
import { cal, SHOWN_DOY, shownYearOf } from './rules.ts';
import {
  HERD_ROWS,
  isCattle,
  counted,
  mowingOver,
  codesOf,
  placesOf,
  hayTasks,
  herdPlanOf,
  keepHerdPlan,
} from './herdpicks.ts';
import { HERD_YEARS, herdLook, meadowTiles } from './herdlook.ts';
import { cullWhy, chooseCull, cullMarks, flockOf } from './byre.ts';
import { herdsOf } from './herds.ts';
import { pastureGround } from './grazing.ts';
import { drawPastures, barredTiles } from './grassclaims.ts';
import { doyOf } from './windows.ts';
import { register } from './commands.ts';
import { emit, on } from './events.ts';

const same = (a: number[], b: number[]) => a.length === b.length && a.every((x) => b.includes(x));
// A row of this year's cattle of household hh as its head reckons it (sim/herdlook), {id, a}, with the calves still to be born
const cattleRow = (st: State, hh: Household, row: HerdRow) =>
  herdLook(st, hh.id)?.look[0].rows.find((r) => r.k === row)?.who ?? [];
// Why the head cannot lay its animals out as `plan`, or null: 1 to HERD_YEARS years, each {mow: tiles of meadows it has or is making,
// once each; cull: by row of sim/herdpicks HERD_ROWS the places of those that go, the oldest first; land, if it draws its pastures: their tiles, on free ground
// its herds can reach}. This year's haymaking stays as it was
// done once it is over.
function herdPlanWhy(st: State, hh: Household, plan: HerdYear[]) {
  if (!Array.isArray(plan) || plan.length < 1 || plan.length > HERD_YEARS)
    return `the animals are planned over 1 to ${HERD_YEARS} years`;
  const has = meadowTiles(st, hh),
    ground = plan.some((y) => y?.land) ? pastureGround(st, hh) : null;
  for (const y of plan) {
    if (!y || !Array.isArray(y.mow) || new Set(y.mow).size !== y.mow.length)
      return 'each year names the meadows mown, once each';
    const not = y.mow.find((t) => !has.includes(t));
    if (not !== undefined) return `there is no meadow of the household's at ${not}`;
    if (y.land !== undefined) {
      if (!Array.isArray(y.land) || new Set(y.land).size !== y.land.length)
        return 'each year names the land of its pastures, once each';
      const off = y.land.find((t) => !ground!.has(t));
      if (off !== undefined) return `the herds cannot graze at ${off}`;
      if (barredTiles(st, hh, y.land, plan.indexOf(y)).length)
        return 'the autumn meeting gave that land to another farm not long ago';
    }
    if (!y.cull || typeof y.cull !== 'object') return 'each year names the animals that go';
    for (const [k, places] of Object.entries(y.cull))
      if (
        !(HERD_ROWS as readonly string[]).includes(k) ||
        !Array.isArray(places) ||
        places.some((i) => !Number.isInteger(i) || i < 0 || i > 999) ||
        new Set(places).size !== places.length
      )
        return `there are no such ${k} to cull`;
  }
  if (mowingOver(cal(st.t))) {
    const was = herdLook(st, hh.id)!.meadows.filter((m) => m.mow[0]);
    if (
      !same(
        plan[0].mow,
        was.map((m) => m.tile),
      )
    )
      return 'the haymaking is over for this year';
  }
  return null;
}
// The head's plan kept (herdPlanWhy null); this year's work set going where it is due.
function layHerd(st: State, hh: Household, plan: HerdYear[]) {
  const c = cal(st.t),
    doy = doyOf(c);
  if (counted(doy)) {
    cullNow(st, hh, plan[0].cull);
    plan = [{ ...plan[0], cull: {} }, ...plan.slice(1)];
  }
  keepHerdPlan(
    hh,
    shownYearOf(c.year, doy),
    plan.map((y, i) => ({
      mow: [...y.mow],
      cull: Object.fromEntries(
        Object.entries(y.cull).map(([k, places]) => {
          const row = k as HerdRow;
          return [k, isCattle(row) ? codesOf(i ? [] : cattleRow(st, hh, row), places, i === 0) : [...places]];
        }),
      ),
      ...(y.land ? { land: [...y.land] } : {}),
    })),
  );
  drawPastures(st, hh, plan[0].land ?? null);
  layMowing(st, hh, true);
}
// After the count the head's picks are the cull itself, at once: the rows it names, the marks of the others as they are
function cullNow(st: State, hh: Household, cull: HerdYear['cull']) {
  const list: Parameters<typeof chooseCull>[2] = [];
  for (const hd of herdsOf(st, hh)) {
    const marks = cullMarks(hd);
    if (hd.species === 'sheep') {
      const flock = flockOf(hd);
      for (const sheep of ['ewe', 'ram', 'lamb'] as const) {
        const of = marks.filter((e) => e.who === sheep),
          lean = of.filter((e) => e.lean).length,
          want = cull[sheep] ? cull[sheep]!.filter((i) => i < flock[sheep]).length : of.length;
        for (let i = lean; i < want; i++) list.push({ herd: hd.id, sheep });
      }
      continue;
    }
    for (const k of HERD_ROWS) {
      if (!isCattle(k)) continue;
      const row = cattleRow(st, hh, k),
        picks = cull[k],
        goes = picks
          ? picks.filter((i) => i < row.length).map((i) => row[i].id!)
          : row.map((q) => q.id!).filter((id) => marks.some((e) => e.who === id));
      for (const head of goes)
        if (hd.head.some((h) => h.id === head) && !marks.some((e) => e.lean && e.who === head))
          list.push({ herd: hd.id, head });
    }
  }
  const was = herdsOf(st, hh).flatMap((hd) =>
      cullMarks(hd)
        .filter((e) => !e.lean)
        .map((e) => `${e.who}`),
    ),
    is = list.map((e) => `${e.head ?? e.sheep}`);
  if (was.sort().join() === is.sort().join()) return;
  chooseCull(st, hh, list);
  emit(st, 'planAsks', { household: hh.id });
  layCull(st, hh);
}
// ---- the plan of a head that plans by hand holds the work (sim/steps byHand: nothing is posted for it but what its plan carries) ----
// The haymaking of this year's meadows, a task each, from the spring until the haymaking is over; `off`: the tasks of meadows left out go.
function layMowing(st: State, hh: Household, off = false) {
  const c = cal(st.t);
  const plan = herdPlanOf(hh);
  if (!plan || !Steps.byHand(st, hh.id) || doyOf(c) >= SHOWN_DOY || mowingOver(c)) return;
  const mow = plan.years[0].mow,
    f = st.farmsteads[hh.farmstead],
    holder = { type: 'household' as const, id: hh.id },
    has = hayTasks(st, hh.id);
  let changed = false;
  for (const tile of meadowTiles(st, hh)) {
    const m = f.meadows.find((q) => q.tile === tile);
    if (m && m.stage !== 'grass') continue;
    const n = Steps.householdTasks(st, hh.id)?.tasks ?? [];
    if (mow.includes(tile) && !has.includes(tile)) Steps.addTask(st, holder, { kind: 'hay', site: tile }, n.length, {});
    else if (off && !mow.includes(tile) && has.includes(tile))
      Steps.dropTask(
        st,
        holder,
        n.findIndex((t) => t.kind === 'hay' && t.site === tile),
        null,
      );
    else continue;
    changed = true;
  }
  if (!changed) return;
  if (hh.holder !== null) Steps.planning(st, hh.holder);
  emit(st, 'planAsks', { household: hh.id });
}
// The slaughter of what is marked, one task at the house
function layCull(st: State, hh: Household) {
  if (!herdPlanOf(hh) || !Steps.byHand(st, hh.id)) return;
  const tasks = Steps.householdTasks(st, hh.id)?.tasks ?? [];
  if (tasks.some((t) => t.kind === 'cull') || !herdsOf(st, hh).some((hd) => cullMarks(hd).length)) return;
  const site = st.farmsteads[hh.farmstead].house;
  Steps.addTask(st, { type: 'household', id: hh.id }, { kind: 'cull', site }, tasks.length, {});
}
on('culled', 'sim/herdplan', (st: State, d) => layCull(st, st.households[d.household]));
// In spring, the meadows grass again (sim/clock, CALENDAR): the year's haymaking on the plan of each head that plans by hand
function herdPlansSpring(st: State) {
  for (const id of st.liveHouseholds || []) if (herdPlanOf(st.households[id])) layMowing(st, st.households[id]);
}
// The shown year turns (sim/clock, CALENDAR, on SHOWN_DOY): the plan's first year is over, and the next is its first. Over as many years as
// before: the last is mown again as it was, its count by the rule.
function herdPlansTurn(st: State) {
  for (const id of st.liveHouseholds || []) {
    const hh = st.households[id],
      plan = herdPlanOf(hh);
    if (!plan) continue;
    const last = plan.years[plan.years.length - 1],
      coming: HerdYear[] = [...plan.years.slice(1), { ...last, mow: [...last.mow], cull: {} }],
      cull: HerdYear['cull'] = {};
    if (plan.years.length > 1)
      for (const [k, codes] of Object.entries(coming[0].cull)) {
        const row = k as HerdRow,
          list = isCattle(row) ? cattleRow(st, hh, row) : [];
        cull[row] = isCattle(row) ? codesOf(list, placesOf(list, codes, false), true) : codes;
      }
    keepHerdPlan(hh, plan.from + 1, [{ ...coming[0], cull }, ...coming.slice(1)]);
    drawPastures(st, hh, coming[0].land ?? null);
  }
}
// Land the autumn meeting gave another farm (sim/grassclaims) is out of the years the head has planned.
on('pastureLost', 'sim/herdplan', (st: State, e) => {
  for (const y of herdPlanOf(st.households[e.loser])?.years ?? [])
    if (y.land) y.land = y.land.filter((t) => !e.tiles.includes(t));
});
// The arguments of this module's verbs (sim/commands), declared beside their handlers: rows of src/types.ts's VerbArgs.
declare module '../types.ts' {
  interface VerbArgs {
    herdPlan: { years: any };
  }
}
// herdPlan(household, {years}) (Kim, 30 Dec 2026): the head says for each year which meadows are mown and which animals go at the autumn count
// (herdPlanWhy). It holds for the autumn count and the haymaking (sim/byre, sim/meadows), in place of the household's rules.
register('herdPlan', {
  name: 'Lay out the animals',
  does: 'The head says which meadows are mown and which animals go, year by year.',
  check: (st: State, c) =>
    cullWhy(st, c.actor as number, c.target, {}) ||
    herdPlanWhy(st, st.households[c.target], c.args && (c.args.years as HerdYear[])),
  run: (st: State, c) => layHerd(st, st.households[c.target], c.args.years as HerdYear[]),
});
export { herdPlansSpring, herdPlansTurn };

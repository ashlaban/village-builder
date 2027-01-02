// @sys sim/herdlook [agency]: what a household's animals and meadows would come to, year by year, as its head has planned them (Kim, 30 Dec 2026)
import type { Farmstead, Household, State } from '../types.ts';
import type { HerdRow, HerdYear } from './herdpicks.ts';
import { cal, BUILD, HERD, SHOWN_DOY, YEAR_DAYS, SEASON_DAYS, shownYearOf, stallAhead } from './rules.ts';
import { HERD_ROWS, rowOf, isCattle, counted, mowingOver, placesOf, hayTasks, herdPlanOf } from './herdpicks.ts';
import { dailyHay, herdsOf, years, bullsNear, ramNear, hayHeld } from './herds.ts';
import { animals, cullMarks, ruleSends, youngBull } from './byre.ts';
import { HAY, MEADOW_MAX, hayWork, meadowFert, meadowOptions, meadowProject, meadowWhys } from './meadows.ts';
import { grassCap, pastureGround } from './grazing.ts';
import { projectsOf } from './projects.ts';
import { doyOf } from './windows.ts';
import { byHand } from './steps.ts';
import { heldOf } from './stores.ts';
import { goalSteps } from './kinds.ts';
import { handHours } from './estimate.ts';
import * as M_sim_facilityrecords from './facilityrecords.ts';

// A head's own reckoning on paper, at the normal weather and the rates of births and deaths; nothing here is stored or drawn; the verb
// herdPlan (sim/herdplan) reads its rows, no rule its sums. Every amount of hay is whole, so that a year adds up: what the barn holds, and is
// mown, less what spoils and is eaten, is what is left over, and that lies in the barn the spring after.
const HERD_YEARS = 5, // the most years planned
  SHOWN = 3, // those shown until the head plans
  // the share of the hay mown that is lost on the ground before it is home (populous, seeds 3, 5, 7 and 11, three years: 0.15 to 0.19)
  LYING_LOST = 0.15;
type Beast1 = { kind: string; sex: 'f' | 'm'; a: number; id?: number; name?: string; needed?: boolean }; // `a`: whole years
type Row = {
  k: HerdRow;
  n: number;
  goes: number[]; // the places in the row of those that go at the count, the oldest first
  own: boolean; // the head has said which
  forced: number[]; // of `goes`, those the byre has no room for
  each: number; // the hay one eats in the winter
  meals: number; // the meals of one
  who: { id?: number; name?: string; a: number }[]; // of cattle; no id: not born yet
};
type HerdLookYear = {
  barn: number;
  mown: number;
  spoils: number;
  eaten: number;
  left: number; // under 0: missing
  rows: Row[];
  goes: number;
  meals: number;
  days: number; // of the winter still to feed
  land?: number[]; // the pastures its head has drawn
};
// hours: of one hand, by year, as the plan and the tile's ring tell them; the making of a meadow in the first year it is mown
type MeadowLook = { tile: number; hay: number; hours: number[]; making: boolean; mow: boolean[]; done: boolean };

const farm = (st: State, hh: Household) => st.farmsteads[hh.farmstead];
// The meadows household hh has and is making: the tiles it can plan to mow
function meadowTiles(st: State, hh: Household) {
  const own = farm(st, hh).meadows.map((m) => m.tile),
    making = projectsOf(st, 'household', hh.id)
      .filter((p) => p.what === 'meadow' && p.steps[0].place !== undefined)
      .map((p) => p.steps[0].place as number);
  return [...own, ...making.filter((t) => !own.includes(t))];
}
// How many are put to `share` of n over the years, the rest of each year's kept for the next
function shares() {
  const rest = new Map<string, number>();
  return (what: string, n: number) => {
    const x = (rest.get(what) ?? 0) + n,
      k = Math.floor(x + 0.5);
    rest.set(what, x - k);
    return k;
  };
}
// The herd in spring: a year older, some lost, the young born. `sex`: the calves are heifer and bull calves in turn.
function afterSpring(list: Beast1[], part: ReturnType<typeof shares>, bull: boolean, ram: boolean, tail: number) {
  let out: Beast1[] = [];
  const bulls = bull || list.some((b) => b.kind === 'bull');
  for (const b of list) {
    const a = b.a + 1;
    let kind = b.kind;
    if (kind === 'calf') kind = b.sex === 'f' ? 'heifer' : bulls ? 'steer' : 'bull';
    if (kind === 'heifer' && a >= HERD.grown) kind = 'cow';
    if (kind === 'steer' && a >= HERD.grown) kind = 'ox';
    if (kind === 'lamb') kind = 'ewe';
    if (isCattle(rowOf(kind)) && a >= HERD.maxAge) continue;
    out.push({ ...b, a, kind, needed: b.needed || (kind === 'bull' && b.kind !== 'bull') });
  }
  if (!ram && !out.some((b) => b.kind === 'ram')) {
    const grown = out.find((b) => b.kind === 'ewe' && b.a === 1);
    if (grown) Object.assign(grown, { kind: 'ram', needed: true });
  }
  const lose = part(
    'ewe',
    out.reduce((n, b) => n + (b.kind === 'ewe' ? HERD.death.sheep : 0), 0),
  );
  for (let i = 0; i < lose; i++) {
    const at = out.findIndex((b) => b.kind === 'ewe');
    out = out.filter((_, j) => j !== at);
  }
  const of = (k: string) => out.filter((b) => b.kind === k).length;
  const calves = bulls ? part('calf', of('cow') * HERD.calve * (1 - HERD.calfDeath)) : 0,
    lambs = ram || of('ram') ? part('lamb', of('ewe') * HERD.lamb * (1 + HERD.twins) * (1 - HERD.lambDeath)) : 0;
  for (let i = 0; i < calves; i++) out.push({ kind: 'calf', sex: (tail + i) % 2 ? 'm' : 'f', a: 0 });
  for (let i = 0; i < lambs; i++) out.push({ kind: 'lamb', sex: 'f', a: 0 });
  return out;
}
// Household hh's animals now, those marked for slaughter too where the count is held (`marks`: they are the year's culls)
function herdNow(st: State, hh: Household) {
  const out: Beast1[] = [],
    marked = new Set<number>(),
    sheep: Record<string, number> = {};
  const held = counted(cal(st.t).doy);
  for (const a of animals(st, hh, held)) {
    if (a.head)
      out.push({
        kind: a.head.kind,
        sex: a.head.sex,
        a: Math.floor(years(st, a.head)),
        id: a.head.id,
        name: a.head.name,
        needed: a.head.kind === 'bull' && a.value >= 1,
      });
    else
      for (let i = 0; i < a.n; i++)
        out.push({ kind: a.sheep, sex: 'f', a: a.sheep === 'lamb' ? 0 : 1, needed: a.sheep === 'ram' && a.value >= 1 });
  }
  if (held)
    for (const hd of herdsOf(st, hh)) {
      for (const { who } of cullMarks(hd))
        if (typeof who === 'number') marked.add(who);
        else sheep[who] = (sheep[who] ?? 0) + 1;
    }
  return { list: out, marked, sheep };
}
// The rows of `list`: what goes at the count by the head's picks (`cull`, by row their places; a row not in it by the rule), and what the
// byre has no room for beside
function rowsOf(list: Beast1[], cull: Partial<Record<HerdRow, number[]>>, days: number, young: boolean, ram: boolean) {
  const order = ['calf', 'heifer', 'steer', 'cow', 'bull', 'ox'],
    cattle = list
      .filter((b) => isCattle(rowOf(b.kind)))
      .sort(
        (x, y) => order.indexOf(x.kind) - order.indexOf(y.kind) || (x.sex < y.sex ? -1 : x.sex > y.sex ? 1 : y.a - x.a),
      ),
    sent = ruleSends(
      cattle.map((b) => ({ kind: b.kind, sex: b.sex, years: b.a, needed: !!b.needed })),
      young,
    ),
    byRule = new Set([...sent].map((i) => cattle[i])),
    going = new Set<Beast1>();
  const rows: { k: HerdRow; of: Beast1[] }[] = HERD_ROWS.map((k) => ({
    k,
    of: placed(list, k),
  }));
  for (const { k, of } of rows) {
    const picks = cull[k];
    if (picks) for (const i of picks) of[i] && going.add(of[i]);
    else if (isCattle(k)) of.forEach((b) => byRule.has(b) && going.add(b));
    else if (k === 'ewe') of.slice(0, Math.round(of.length * HERD.oldEwe)).forEach((b) => going.add(b));
    else if (k === 'ram') of.filter((b) => !b.needed).forEach((b) => going.add(b));
    else {
      const males = Math.round(of.length / 2),
        kept = males && !ram && !list.some((b) => b.kind === 'ram') ? 1 : 0;
      of.slice(of.length - (males - kept)).forEach((b) => males > kept && going.add(b));
    }
  }
  const forced = new Set<Beast1>(),
    room = (b: Beast1) => (b.kind === 'calf' ? 0.5 : 1);
  let full = cattle.reduce((n, b) => n + (going.has(b) ? 0 : room(b)), 0);
  for (const b of cattle)
    if (full > HERD.byre && !going.has(b)) {
      forced.add(b);
      full -= room(b);
    }
  return {
    going: new Set([...going, ...forced]),
    rows: rows
      .filter((r) => r.of.length)
      .map(({ k, of }): Row => {
        const places = (s: Set<Beast1>) => of.map((_, i) => i).filter((i) => s.has(of[i]));
        return {
          k,
          n: of.length,
          goes: places(new Set([...going, ...forced])),
          own: !!cull[k],
          forced: places(forced),
          each: HERD.hay[of[0].kind] * days,
          meals: HERD.meat[of[0].kind],
          who: isCattle(k) ? of.map((b) => ({ id: b.id, name: b.name, a: b.a })) : [],
        };
      }),
  };
}
const placed = (list: Beast1[], k: HerdRow) =>
  list.filter((b) => rowOf(b.kind) === k).sort((x, y) => y.a - x.a || (x.id ?? 1e9) - (y.id ?? 1e9)); // the oldest first, the unborn last
// The head's picks of year y of its plan, by row their places in `herd`; for a count held already, those marked for slaughter
function picksOf(hh: Household, herd: Beast1[], y: number, now: ReturnType<typeof herdNow>, held: boolean) {
  const cull: Partial<Record<HerdRow, number[]>> = {};
  for (const k of HERD_ROWS) {
    const row = placed(herd, k),
      places = row.map((_, i) => i);
    if (held)
      cull[k] = isCattle(k)
        ? places.filter((i) => now.marked.has(row[i].id!))
        : places.slice(row.length - (now.sheep[k] ?? 0));
    else {
      const codes = herdPlanOf(hh)?.years[y].cull[k];
      if (codes) cull[k] = isCattle(k) ? placesOf(row, codes, y === 0) : codes.filter((i) => i < row.length);
    }
  }
  return cull;
}
// The meadows of household hh and what is mown of them: {tiles, made (by tile), hay (a tile's in an ordinary year), done (mown already this
// year), wild (the hay planned on other grass this year), picked (the tiles its head mows in year y; null: it has not said)}
function mowingOf(st: State, hh: Household, doy: number, open: boolean) {
  const f = farm(st, hh),
    plan = herdPlanOf(hh),
    tiles = meadowTiles(st, hh),
    made = new Map(f.meadows.map((m) => [m.tile, m])),
    reset = doy >= SHOWN_DOY, // last summer's hay is off them only in spring
    done = (t: number) => !reset && made.has(t) && made.get(t)!.stage !== 'grass',
    tasks = hayTasks(st, hh.id),
    hand = byHand(st, hh.id);
  const picked = (y: number): number[] | null => {
    if (y === 0 && !reset && (hand || !open)) return tiles.filter((t) => done(t) || (open && tasks.includes(t)));
    if (plan) return plan.years[y].mow.filter((t) => tiles.includes(t));
    return hand ? tiles.filter((t) => done(t) || tasks.includes(t)) : null;
  };
  return {
    tiles,
    made,
    done,
    picked,
    hay: (t: number) => Math.round(HAY * (made.get(t)?.inherent ?? meadowFert(st.w, t))),
    wild: reset ? 0 : Math.round(tasks.filter((t) => !tiles.includes(t)).reduce((s, t) => s + grassCap(st.w, t), 0)),
  };
}
// The meadows a head with no plan mows for `short` of hay: one after another, the best first (sim/meadows hayWanted)
function byWant(M: ReturnType<typeof mowingOf>, short: number) {
  const out: number[] = [];
  for (const t of [...M.tiles].sort((p, q) => M.hay(q) - M.hay(p)))
    if (short > 0) {
      out.push(t);
      short -= M.hay(t);
    }
  return out;
}
// What spoils in a year of what lies in the barn from day `from` and what is mown (`cut`: still to come home), until half the winter's is eaten
function spoilsOf(st: State, hh: Household, from: number, barn: number, mown: number, cut: number) {
  const loss = HERD.hayLoss * (M_sim_facilityrecords.standing(st, farm(st, hh), 'barn') ? BUILD.barn.loss : 1),
    share = (d: number) => Math.max(0, HERD.stall[0] + HERD.stallDays / 2 - d) / YEAR_DAYS,
    n = cut * LYING_LOST + loss * (barn * share(from) + mown * share(Math.max(from, 1.5 * SEASON_DAYS)));
  return Math.min(barn + mown, Math.round(n));
}
// The animals and meadows of household hid reckoned year by year from this one, by its head's plan (sim/herdplan) or, with none, by what
// it would do by its rules: {years, open (this year's hay is still to be made), counted (this year's count is held), spring (the barn is
// told as it will stand at the turn-out), meadows: MeadowLook[], wild (hay planned on other grass this year), look: HerdLookYear[]};
// null for a household with no farm.
function herdLook(st: State, hid: number) {
  const hh = st.households[hid];
  if (!hh || hh.dissolved || hh.farmstead === null) return null;
  const f = farm(st, hh),
    c = cal(st.t),
    doy = doyOf(c),
    held = counted(doy),
    n = herdPlanOf(hh)?.years.length ?? SHOWN,
    open = !mowingOver(c),
    winter = doy >= HERD.stall[0] && doy < SHOWN_DOY, // this year's winter has begun
    spring = !winter && (doy >= HERD.stall[0] || doy < HERD.stall[1]);
  const M = mowingOf(st, hh, doy, open),
    bull = bullsNear(st, f.house).length > 0,
    ram = ramNear(st, f.house),
    young = youngBull(st, f.house),
    part = shares(),
    now = herdNow(st, hh),
    unborn = doy >= SHOWN_DOY || doy < HERD.springDay; // this year's young
  let herd = unborn ? afterSpring(now.list, part, bull, ram, 0) : now.list;
  const rest = spring ? herdsOf(st, hh).reduce((s, hd) => s + dailyHay(hd), 0) * stallAhead(c) : 0,
    lying = Math.round(hayHeld(st, hh) - heldOf(hh, 'hay'));
  let barn = Math.max(0, Math.round(heldOf(hh, 'hay') - rest));
  const ground = herdPlanOf(hh)?.years.some((y) => y.land) ? pastureGround(st, hh) : null,
    drawn = (y: number) => herdPlanOf(hh)?.years[y].land?.filter((t) => ground!.has(t)); // less what became a field since
  const look: HerdLookYear[] = [],
    mows: number[][] = [];
  for (let y = 0; y < n; y++) {
    const days = y === 0 && winter ? stallAhead(c) : HERD.stallDays,
      { rows, going } = rowsOf(herd, picksOf(hh, herd, y, now, held && y === 0), days, young || y > 0, ram),
      eaten = Math.round(rows.reduce((s, r) => s + (r.n - r.goes.length) * r.each, 0)),
      mow = M.picked(y) ?? byWant(M, eaten * HERD.margins.hay - barn),
      cut = mow.reduce((s, t) => s + (y === 0 && M.done(t) ? 0 : M.hay(t)), 0) + (y === 0 ? M.wild : 0),
      mown = cut + (y === 0 ? lying : 0),
      spoils = spoilsOf(st, hh, y > 0 || doy >= SHOWN_DOY ? 0 : doy, barn, mown, cut),
      left = barn + mown - spoils - eaten,
      meals = Math.round(rows.reduce((s, r) => s + r.goes.length * r.meals, 0));
    mows.push(mow);
    look.push({ barn, mown, spoils, eaten, left, rows, goes: going.size, meals, days, land: drawn(y) });
    barn = Math.max(0, left);
    const kept = herd.filter((b) => !going.has(b));
    herd = afterSpring(kept, part, bull, ram, y + 1);
  }
  const meadows = M.tiles.map((tile): MeadowLook => ({
    tile,
    hay: M.hay(tile),
    hours: hayHours(
      st,
      f,
      hh,
      tile,
      open,
      mows.map((m) => m.includes(tile)),
    ),
    making: !M.made.has(tile),
    mow: mows.map((m) => m.includes(tile)),
    done: M.done(tile),
  }));
  return { years: n, from: shownYearOf(c.year, doy), open, counted: held, spring, wild: M.wild, look, meadows };
}
// The plan as the verb herdPlan takes it: the look's meadows, and by row the places of the animals the head has picked itself
function herdLists(L: NonNullable<ReturnType<typeof herdLook>>): HerdYear[] {
  return L.look.map((q, y) => ({
    ...(q.land ? { land: [...q.land] } : {}),
    mow: L.meadows.filter((m) => m.mow[y]).map((m) => m.tile),
    cull: Object.fromEntries(
      q.rows.filter((r) => r.own).map((r) => [r.k, r.goes.filter((i) => !r.forced.includes(i))]),
    ),
  }));
}
// The hours of hand of the hay of tile `tile` by year (`mow`: whether it is mown that year): what is left of this year's while its
// haymaking is to come or under way (`open`), a whole year's after; a tile that is no meadow yet is made in the first year it is mown.
function hayHours(st: State, f: Farmstead, hh: Household, tile: number, open: boolean, mow: boolean[]) {
  const own = f.meadows.find((m) => m.tile === tile),
    left = goalSteps(st, hh.id, 'hay', tile)?.steps,
    isHay = (x: { kind: string }) => x.kind === 'mow' || x.kind === 'hay',
    sum = (steps: Parameters<typeof handHours>[3]) => handHours(st, hh, tile, steps),
    year = sum(hayWork(own ? own.inherent : meadowFert(st.w, tile))),
    making = own
      ? 0
      : sum(
          left
            ? left.filter((x) => !isHay(x))
            : meadowProject(st, hh, tile).steps.map((x) => ({ kind: x.kind, hours: x.hours ?? 0, n: 1 })),
        ),
    first = mow.indexOf(true);
  return mow.map(
    (_, y) => (y === 0 && open && left ? sum(left.filter(isHay)) : year) + (y === Math.max(0, first) ? making : 0),
  );
}
// The tiles that household hid can make a new meadow of, the best for its work first, `most` of them: {tile, hay, hours (the making too)}
function newMeadows(st: State, hid: number, most: number) {
  const hh = st.households[hid],
    f: Farmstead = farm(st, hh),
    has = meadowTiles(st, hh);
  if (has.length >= MEADOW_MAX) return [];
  const why = meadowWhys(st, f, hh),
    out = meadowOptions(st, f)
      .filter((q) => !q.own && !has.includes(q.tile))
      .sort((a, b) => b.rations / b.hours - a.rations / a.hours);
  const free = [];
  for (const q of out) {
    if (free.length >= most) break;
    if (why(q.tile) === null) free.push(q.tile);
  }
  return free.map((tile) => ({
    tile,
    hay: Math.round(HAY * meadowFert(st.w, tile)),
    hours: hayHours(st, f, hh, tile, true, [true])[0],
  }));
}
const X_PAGE = ['herdLook', 'herdLists', 'newMeadows', 'HERD_YEARS'] as const;
export { X_PAGE as PAGE, HERD_YEARS, herdLook, herdLists, newMeadows, meadowTiles };
export type { HerdLookYear, MeadowLook };

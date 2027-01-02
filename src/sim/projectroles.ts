// @sys sim/projectroles [derived]: what a household's head has to look after before any of it is planned, by its roles (the Projects panel's start
// view, page/ui2projrole): how each thing stands beside what is wanted, and when it can be done. It writes nothing.
// Kim, 28 Dec 2026: "This is the initial view for the project plan. There should be several aspects [roles, Kim's word the same evening]...
// The farmer could suggest that fields are missing, plough one, and make sure they're in enough hay and firewood for winter." It says what
// is missing, never does it: the player chooses the work and its place (Kim, the same day: no buttons that solve the issue).
// Numbers the player can reason with (Kim, the same day): what is needed, what is at home, and what one field, meadow or tree gives.
import type { Farmstead, Household, State } from '../types.ts';
import { cal, DAY, FIELDS, SEASON_DAYS, YEAR_DAYS, shownYear } from './rules.ts';
import { CROPS, farmable } from './crops.ts';
import { cropPlan } from './courses.ts';
import { cropLook, newFood } from './croplook.ts';
import { yearlyRations } from './fieldplans.ts';
import { trusted } from './yields.ts';
import { expectedHay } from './meadows.ts';
import { grassCap } from './grazing.ts';
import { burnBySeason } from './house.ts';
import { fuelFree } from './wood.ts';
import { bfs } from './hex.ts';
import { supplyOutlook, standOf } from './outlook.ts';
import type { Stand } from './outlook.ts';
import type { Goods } from './projectgoods.ts';
import { hoursOf, sowSpan, hayOver, HAYING } from './windows.ts';

type Span = { open: number; close: number };
// food: rations a year. need: what the household eats, less `other`, what its head trusts its other sources to bring (sim/yields); has, each,
// next: harvestAhead; home: the food in store, and `until`, what is eaten from now to the end of the winter after that harvest; have: the
// fields held; planned: new ground being made or in the plan to be sown; mouths: its people
type Fields = {
  need: number;
  other: number;
  has: number;
  each: number;
  next: boolean;
  home: number;
  until: number;
  have: number;
  planned: number;
  mouths: number;
  when: Span;
};
// loads. store: at home; need: what the animals eat until the grass is up after the winter to come (or the rest of this one); each: a tile
// of the farm's hay meadows, or of the grass near it while it has none; share: the part of the need covered by the store and the
// haymaking planned, 1 for all of it; over: this year's haymaking is, and none can be planned before the spring (the year turns there)
type Hay = {
  store: number;
  need: number;
  each: number;
  share: number;
  safe: boolean;
  over: boolean;
  when: Span;
  stand: Stand;
};
// loads of firewood: what the house burns in a year and in its winter, what is at home, what a tree gives
type Fuel = { year: number; winter: number; store: number; each: number };
type Roles = { fields: Fields; hay: Hay | null; fuel: Fuel };

const NEAR = 4, // steps from the house the grass is read within
  FIELD_NEAR = 3, // and the ground a new field may be made on
  ONE = FIELDS.ordinary * (CROPS.barley.yield ?? 0) - (CROPS.barley.seed ?? 0); // a field's food on middling land, where none is near
const span = (st: State, days: readonly number[]): Span => {
  const { opens, close } = hoursOf(st, days);
  return { open: opens, close };
};
const mean = (list: number[]) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0);
// The harvest the next sowing is for, as the crop planning counts it (sim/croplook: one count, Kim, 2 Jan 2027): `has`, the food of the farm's
// fields that year, those being made and those the plan is to sow (`sown`) among them; `each`, what one field more would bring, on the
// ground near the house in its first year; `next`, whether it is the year after this one.
function harvestAhead(st: State, f: Farmstead, sown: number[], when: Span) {
  const y = shownYear(when.close) - shownYear(st.t),
    now = cropPlan(st, f.id),
    // the courses gone through once more, so that year y is among them
    laid = now?.fields.map((q) => ({ ...q, courses: [...q.courses, ...q.courses], bare: [...q.bare, ...q.bare] })),
    L = laid ? cropLook(st, f.id, laid) : null,
    there = new Set(now?.fields.map((q) => q.tile)),
    others = sown.filter((i) => !there.has(i)),
    near = [...bfs(st.w, f.house, FIELD_NEAR, (t) => farmable(st.w, t) || t === f.house).dist.keys()],
    one = (t: number) => newFood(st, t, 'barley');
  return {
    has: (L?.food[y] ?? 0) + others.reduce((n, t) => n + one(t), 0),
    each:
      mean(
        near
          .filter((t) => t !== f.house && farmable(st.w, t))
          .map(one)
          .filter((n) => n > 0),
      ) || ONE,
    planned: others.length + (now?.fields.filter((q) => q.making).length ?? 0),
    next: y > 0,
  };
}
function meadowHay(st: State, f: Farmstead) {
  if (f.meadows.length) return expectedHay(f) / f.meadows.length;
  const near = [...bfs(st.w, f.house, NEAR, () => true).dist.keys()];
  return mean(near.map((t) => grassCap(st.w, t)).filter((n) => n > 0));
}
// `sown`: the tiles the plan is to sow (its tasks `plant`). hay null: no animals to feed, or no outlook made yet
function rolesOf(st: State, hh: Household, f: Farmstead, sown: number[]): Roles {
  const O = supplyOutlook(st, hh.id),
    H = O?.hay,
    when = span(st, sowSpan('barley', st.w, f.house)!),
    need = yearlyRations(st, hh),
    winter = Math.floor(when.close / YEAR_DAYS / DAY + 1) * YEAR_DAYS, // the day the spring after that harvest begins
    held = f.fields.map((fd) => fd.tile),
    burns = burnBySeason(st, hh).map((day) => day * SEASON_DAYS);
  return {
    fields: {
      need,
      other: trusted(st, hh).total,
      ...harvestAhead(
        st,
        f,
        sown.filter((i) => !held.includes(i)),
        when,
      ),
      home: O?.food.parts.store ?? 0,
      until: (need * (winter - st.t / DAY)) / YEAR_DAYS,
      have: held.length,
      mouths: hh.members.length,
      when,
    },
    hay:
      H && H.state !== 'none'
        ? {
            store: H.parts.store,
            need: H.parts.need.reduce((a: number, b: number) => a + b, H.parts.needNext ?? 0),
            each: meadowHay(st, f),
            share: H.parts.share ?? 1,
            safe: H.state === 'safe',
            over: hayOver(cal(st.t)),
            when: span(st, HAYING),
            stand: standOf(H, O!.season),
          }
        : null,
    fuel: {
      year: burns.reduce((a: number, b: number) => a + b, 0),
      winter: burns[3],
      store: fuelFree(st, hh),
      each: st.ECON.woodPerTrip,
    },
  };
}
// How each thing the bonde looks after stands, one verdict for the panel's rows and for the alerts (page/ui2conds; Kim, 28 Dec 2026: the
// alerts are to be the farmer role's), by the one rule of the stores (sim/outlook standOf; Kim, 2 Jan 2027): 'ok' enough for a year with what is
// planned, 'red' too little before the coming winter is over, 'tight' later. Fields: the harvest the next sowing is for feeds the household a
// year; short of that, the food at home and the harvest last through the winter after it, or not. Fuel: by when the store is empty.
type Needs = { fields: Stand; hay: Stand; fuel: Stand };
function needsOf({ fields: F, hay: H }: Roles, { fuel }: Goods): Needs {
  return {
    fields: F.has >= F.need - F.other ? 'ok' : F.home + F.has >= F.until ? 'tight' : 'red',
    hay: H ? H.stand : 'ok',
    fuel: fuel.out === null ? 'ok' : fuel.short ? 'red' : 'tight',
  };
}
export type { Roles };
export { rolesOf, needsOf };

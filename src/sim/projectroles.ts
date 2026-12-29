// @sys sim/projectroles [derived]: what a household's head has to look after before any of it is planned, by its roles (the Projects panel's start
// view, page/ui2projrole): how each thing stands beside what is wanted, and when it can be done. It writes nothing.
// Kim, 28 Dec 2026: "This is the initial view for the project plan. There should be several aspects [roles, Kim's word the same evening]...
// The farmer could suggest that fields are missing, plough one, and make sure they're in enough hay and firewood for winter." It says what
// is missing, never does it: the player chooses the work and its place (Kim, the same day: no buttons that solve the issue).
// Numbers the player can reason with (Kim, the same day): what is needed, what is at home, and what one field, meadow or tree gives.
import type { Farmstead, Household, State } from '../types.ts';
import { cal, FIELDS, SEASON_DAYS } from './rules.ts';
import { CROPS, ROTATIONS } from './crops.ts';
import { rotationOf } from './rotations.ts';
import { yearlyRations } from './fieldplans.ts';
import { trusted } from './yields.ts';
import { expectedHay } from './meadows.ts';
import { grassCap } from './grazing.ts';
import { burnBySeason } from './house.ts';
import { fuelFree } from './wood.ts';
import { bfs } from './hex.ts';
import { supplyOutlook } from './outlook.ts';
import type { Goods } from './projectgoods.ts';
import { hoursOf, sowSpan, hayOver, HAYING } from './windows.ts';

type Span = { open: number; close: number };
// food: rations a year. need: what the household eats, less `other`, what its head trusts its other sources to bring (sim/yields); each: a
// field's in an ordinary year, its seed taken off, the mean of its rotation's courses, a fallow one bringing none; have: the fields held;
// planned: new ground in the plan to be sown; mouths: its people
type Fields = { need: number; other: number; each: number; have: number; planned: number; mouths: number; when: Span };
// loads. store: at home; need: what the animals eat until the grass is up after the winter to come (or the rest of this one); each: a tile
// of the farm's hay meadows, or of the grass near it while it has none; share: the part of the need covered by the store and the
// haymaking planned, 1 for all of it; over: this year's haymaking is, and none can be planned before the spring (the year turns there)
type Hay = { store: number; need: number; each: number; share: number; safe: boolean; over: boolean; when: Span };
// loads of firewood: what the house burns in a year and in its winter, what is at home, what a tree gives
type Fuel = { year: number; winter: number; store: number; each: number };
type Roles = { fields: Fields; hay: Hay | null; fuel: Fuel };

const NEAR = 4; // steps from the house the grass is read within
const span = (st: State, days: readonly number[]): Span => {
  const { opens, close } = hoursOf(st, days);
  return { open: opens, close };
};
const mean = (list: number[]) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0);
function fieldFood(st: State, hh: Household) {
  return mean(
    ROTATIONS[rotationOf(st, hh)].courses.map((k) => {
      const C = CROPS[k];
      return C.fallow ? 0 : FIELDS.expect * (C.yield ?? 0) - (C.seed ?? 0);
    }),
  );
}
function meadowHay(st: State, f: Farmstead) {
  if (f.meadows.length) return expectedHay(f) / f.meadows.length;
  const near = [...bfs(st.w, f.house, NEAR, () => true).dist.keys()];
  return mean(near.map((t) => grassCap(st.w, t)).filter((n) => n > 0));
}
// `sown`: the tiles the plan is to sow (its tasks `plant`). hay null: no animals to feed, or no outlook made yet
function rolesOf(st: State, hh: Household, f: Farmstead, sown: number[]): Roles {
  const H = supplyOutlook(st, hh.id)?.hay,
    held = f.fields.map((fd) => fd.tile),
    burns = burnBySeason(st, hh).map((day) => day * SEASON_DAYS);
  return {
    fields: {
      need: yearlyRations(st, hh),
      other: trusted(st, hh).total,
      each: fieldFood(st, hh),
      have: held.length,
      planned: new Set(sown.filter((i) => !held.includes(i))).size,
      mouths: hh.members.length,
      when: span(st, sowSpan('barley', st.w, f.house)!),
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
// alerts are to be the farmer role's): 'red' none or far too little, 'tight' too little, 'ok'. Fields: by the food those held and planned
// bring; hay: by the share of the need covered; fuel: by when the store is empty, before the winter is over or later in the year shown.
type Need = 'ok' | 'tight' | 'red';
type Needs = { fields: Need; hay: Need; fuel: Need };
function needsOf({ fields: F, hay: H }: Roles, { fuel }: Goods): Needs {
  const n = F.have + F.planned;
  return {
    fields: n * F.each >= F.need - F.other ? 'ok' : n ? 'tight' : 'red',
    hay: !H || H.safe ? 'ok' : H.share >= 0.5 ? 'tight' : 'red',
    fuel: fuel.out === null ? 'ok' : fuel.short ? 'red' : 'tight',
  };
}
export type { Roles };
export { rolesOf, needsOf };

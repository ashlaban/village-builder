// @sys sim/projectroles [derived]: what a household's head has to look after before any of it is planned, by its roles (the Projects panel's start
// view, page/ui2projrole): how each thing stands beside what is wanted, and when it can be done. It writes nothing.
// Kim, 28 Dec 2026: "This is the initial view for the project plan. There should be several aspects [roles, Kim's word the same evening]...
// The farmer could suggest that fields are missing, plough one, and make sure they're in enough hay and firewood for winter." It says what
// is missing, never does it: the player chooses the work and its place (Kim, the same day: no buttons that solve the issue).
// The reckoning is the head's own: its fields wanted (sim/fieldplans), its supply outlook (sim/outlook); the firewood is sim/projectgoods'.
import type { Farmstead, Household, State } from '../types.ts';
import { fieldsWanted } from './fieldplans.ts';
import { supplyOutlook } from './outlook.ts';
import { cal } from './rules.ts';
import { hoursOf, sowSpan, hayOver, HAYING } from './windows.ts';

type Span = { open: number; close: number };
// have: the fields held; planned: new ground in the plan to be sown; want: those the household lives on; mouths: its people
type Fields = { have: number; planned: number; want: number; mouths: number; when: Span };
// store: the hay at home; need: what the animals eat of it until the grass is up after the winter to come (or the rest of this one); share:
// the part of that covered by the store and the haymaking planned, 1 for all of it; over: this year's haymaking is, and none can be planned
// before the spring (the year turns there)
type Hay = { store: number; need: number; share: number; safe: boolean; over: boolean; when: Span };
type Roles = { fields: Fields; hay: Hay | null };

const span = (st: State, days: readonly number[]): Span => {
  const { opens, close } = hoursOf(st, days);
  return { open: opens, close };
};
// `sown`: the tiles the plan is to sow (its tasks `plant`). hay null: no animals to feed, or no outlook made yet
function rolesOf(st: State, hh: Household, f: Farmstead, sown: number[]): Roles {
  const H = supplyOutlook(st, hh.id)?.hay,
    held = f.fields.map((fd) => fd.tile);
  return {
    fields: {
      have: held.length,
      planned: new Set(sown.filter((i) => !held.includes(i))).size,
      want: fieldsWanted(st, hh),
      mouths: hh.members.length,
      when: span(st, sowSpan('barley', st.w, f.house)!),
    },
    hay:
      H && H.state !== 'none'
        ? {
            store: H.parts.store,
            need: H.parts.need.reduce((a: number, b: number) => a + b, H.parts.needNext ?? 0),
            share: H.parts.share ?? 1,
            safe: H.state === 'safe',
            over: hayOver(cal(st.t)),
            when: span(st, HAYING),
          }
        : null,
  };
}
export type { Roles };
export { rolesOf };

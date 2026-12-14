// @sys sim/party [kernel]: who a party is (Kim, 13 December 2026): the one way to name a household, a village or a pawn, the three
// that may own and owe; a building never owns. A module that holds a party keeps its ref, {type, id}, and asks here what it stands for
// (its household or village record, its store, the pawn who acts for it, whether it has ended) rather than branch on its type itself.
import type { Household, State, Village } from '../types.ts';

type PartyKind = 'household' | 'village' | 'pawn';
// A party as a record holds it: {type, id}. Plain data, saved.
interface PartyRef {
  type: PartyKind;
  id: number;
}
// What a party stands for, read now: its household or village record (null for the other kinds, or a household dissolved), the store
// it keeps (a household's or a village's; a pawn keeps none), the living pawn who acts for it (a household's holder, a village's
// alderman, a pawn itself; null for none living), and whether it has ended (a household dissolved, a pawn dead).
interface PartyNow {
  ref: PartyRef;
  household: Household | null;
  village: Village | null;
  store: Household | Village | null;
  actor: number | null;
  ended: boolean;
}

const living = (st: State, id: number | null | undefined) =>
  id !== null && id !== undefined && !!st.pawns[id] && st.pawns[id].alive ? id : null;

function party(st: State, ref: PartyRef): PartyNow {
  if (ref.type === 'household') {
    const hh = st.households[ref.id],
      ended = !hh || !!hh.dissolved;
    return {
      ref,
      household: ended ? null : hh,
      village: null,
      store: ended ? null : hh,
      actor: ended ? null : living(st, hh.holder),
      ended,
    };
  }
  if (ref.type === 'village') {
    const v = st.villages[ref.id] || null;
    return { ref, household: null, village: v, store: v, actor: v ? living(st, v.alderman) : null, ended: !v };
  }
  const alive = living(st, ref.id) !== null;
  return { ref, household: null, village: null, store: null, actor: alive ? ref.id : null, ended: !alive };
}
// The ref of a household or village record.
const refOf = (x: Household | Village): PartyRef & { type: 'household' | 'village' } =>
  'farmstead' in x ? { type: 'household', id: x.id } : { type: 'village', id: x.id };
// Whether two refs name the same party.
const same = (a: PartyRef | null | undefined, b: PartyRef | null | undefined) =>
  !!a && !!b && a.type === b.type && a.id === b.id;
// A party's key in an index: "type:id"; and the ref of a key.
const key = (ref: PartyRef) => `${ref.type}:${ref.id}`;
const fromKey = (k: string): PartyRef => {
  const [type, id] = k.split(':');
  return toRef(type, +id);
};
// The ref of party `type` `id`; a type that is no party throws (a building never owns).
const toRef = (type: string, id: number): PartyRef => {
  if (type !== 'household' && type !== 'village' && type !== 'pawn')
    throw new Error(`sim/party: a ${type} is no party`);
  return { type, id };
};

export { party, refOf, toRef, same, key, fromKey };
export type { PartyRef, PartyKind, PartyNow };

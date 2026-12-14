// @sys sim/party [kernel]: who a party is (Kim, 13 December 2026): the one way to name a household, a village or a pawn, the three
// that may own and owe; a building never owns. A module that holds a party keeps its ref, {kind, id}, and asks here what it stands for
// (its household or village record, its store, the pawn who acts for it, whether it has ended) rather than branch on the kind itself.
import type { Household, State, Village } from '../types.ts';

type PartyKind = 'household' | 'village' | 'pawn';
// A party as a record holds it: {kind, id}. Plain data, saved.
interface PartyRef {
  kind: PartyKind;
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
  if (ref.kind === 'household') {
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
  if (ref.kind === 'village') {
    const v = st.villages[ref.id] || null;
    return { ref, household: null, village: v, store: v, actor: v ? living(st, v.alderman) : null, ended: !v };
  }
  const alive = living(st, ref.id) !== null;
  return { ref, household: null, village: null, store: null, actor: alive ? ref.id : null, ended: !alive };
}
// The ref of a household or village record.
const refOf = (x: Household | Village): PartyRef =>
  'farmstead' in x ? { kind: 'household', id: x.id } : { kind: 'village', id: x.id };
// Whether two refs name the same party.
const same = (a: PartyRef | null | undefined, b: PartyRef | null | undefined) =>
  !!a && !!b && a.kind === b.kind && a.id === b.id;
// A party's key in an index: "kind:id"; and the ref of a key.
const key = (ref: PartyRef) => `${ref.kind}:${ref.id}`;
const fromKey = (k: string): PartyRef => {
  const [kind, id] = k.split(':');
  return toRef(kind, +id);
};
// The ref of party `kind` `id`; a kind that is no party throws (a building never owns).
const toRef = (kind: string, id: number): PartyRef => {
  if (kind !== 'household' && kind !== 'village' && kind !== 'pawn')
    throw new Error(`sim/party: a ${kind} is no party`);
  return { kind, id };
};

export { party, refOf, toRef, same, key, fromKey };
export type { PartyRef, PartyKind, PartyNow };

// @sys sim/heirname [social]: the Decision "Name the heir" (heir; design 05, Naming the heir; Kim, 25 Dec 2026): a head names, in life, which
//   of its children follows it. The one named comes first in the line for the farm (sim/heirranking) and is whom the player goes on as.
//   Under the custom "Chosen by the parent" it costs nothing; elsewhere the child passed over remembers it, and so do those of the
//   village who hold by another custom. There is no choice at the moment of death: the line is read as it stands.
import type { State, Household } from '../types.ts';
import * as VB from '../vb.ts';
import { YEAR_DAYS } from './rules.ts';
import { SOCIAL, tieOf } from './ties.ts';
import { declareDecision, type Effect } from './decisions.ts';
import { heirRanking, customHeir } from './heirranking.ts';
import { atLeast, ofAge } from './ages.ts';
import { spokenFor } from './unwed.ts';
import { opinionOf, remember } from './relations.ts';
import { heldBy } from './offers.ts';
import * as Customs from './customs.ts';
import * as Traits from './traits.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import {
  atHousehold,
  childrenOf,
  farmPractice,
  fullName,
  headedBy,
  householdsIn,
  log,
  personEvent,
} from './records.ts';

// The pawn field this module owns, declared beside its code (the shared record is src/types.ts's Pawn; TypeScript merges them).
declare module '../types.ts' {
  interface Pawn {
    heir?: number;
  }
}

M_sim_eventkinds.eventKinds('sim/heirname', {
  heirNamed: { group: 'life', personal: true }, // named by its parent to follow it
  passedOver: { group: 'life', personal: true }, // was to follow, and another was named, against the custom
});
Object.assign(SOCIAL.memories, {
  // of the head: by the one who stood first and was passed over against the custom, a breach (TRAITS.breach)
  passedOver: { label: 'Passed me over for the farm', v: -0.4, cap: -0.6, days: 8 * YEAR_DAYS },
  // of the head: by each grown pawn of its village with a tie to it that holds by another custom than the parent's choice
  setCustomAside: { label: 'Set the custom aside', v: -0.08, cap: -0.2, days: 3 * YEAR_DAYS },
});
// @tunable NAMING (Proposed, starting values): how a head not played weighs naming `to` over the one who stands first (taken from
// DECIDE.take, 0.5): base, plus opinion times how much better it thinks of `to`, plus fit times how much more `to` has of what a farm asks
// (the mean of body, husbandry and wits), less, against the custom, custom times 0.5 to 1.5 by its honour.
const NAMING = { base: 0.35, opinion: 0.5, fit: 0.8, custom: 0.25 };
const FARMS: readonly string[] = ['body', 'husbandry', 'wits'];

// @state pawn.heir: absent, or the id of the child the pawn named to follow it. Written only here, and never cleared: a child who dies
// leaves its own children in its place, and one who holds a better farm is passed over as any heir is (sim/heirranking).

// The children of the head of hh who could follow it (in the line by the customs, and who would take the farm) but do not stand first,
// and who does: {first, others}.
function choicesOf(st: State, hh: Household): { first: number | null; others: number[] } {
  const line = heirRanking(st, hh),
    kids = new Set(childrenOf(st, hh.holder));
  return { first: line.length ? line[0] : null, others: line.slice(1).filter((id) => kids.has(id)) };
}
// Whether naming `to` goes against the custom: the village does not leave it to the parent, and the customs alone give another first.
const against = (st: State, hh: Household, to: number) =>
  farmPractice(st, st.farmsteads[hh.farmstead]).birthOrder !== 'chosen' && customHeir(st, hh) !== to;
// Those of the village who hold it against the head: grown, of another household, with a tie to it, and leaning to another custom than
// the parent's choice.
function frowning(st: State, hh: Household): number[] {
  const D = Customs.IDX.birthOrder,
    chosen = Customs.optIndex('birthOrder', 'chosen'),
    out: number[] = [];
  for (const o of householdsIn(st, st.villages[st.farmsteads[hh.farmstead].village])) {
    if (o.id === hh.id) continue;
    for (const id of o.members) {
      const p = st.pawns[id];
      if (p.alive && ofAge(st, p) && p.leans[D] !== chosen && tieOf(st, id, hh.holder) > 0) out.push(id);
    }
  }
  return out;
}
const fit = (st: State, id: number) => FARMS.reduce((s, k) => s + Traits.of(st, id, k), 0) / FARMS.length;

declareDecision('heir', {
  label: 'Name the heir',
  icon: 'heir',
  standing: true,
  title: (st, id, a: any) => (Number.isInteger(a.to) ? `Name ${st.pawns[a.to].given} as heir` : 'Name the heir'),
  who: (st, id) => {
    const hh = headedBy(st, id);
    return !!hh && hh.farmstead !== null && childrenOf(st, id).length > 1;
  },
  options: (st, id) => choicesOf(st, headedBy(st, id)!).others.map((to) => ({ to })),
  prereqs: (st, id, a: any) => {
    const hh = headedBy(st, id),
      can = !!hh && Number.isInteger(a.to) && choicesOf(st, hh).others.includes(a.to),
      free = !heldBy(st, id, 'handover');
    return [
      { k: 'in line for the farm', sort: 'position', have: can ? 1 : 0, need: 1, unit: '', met: can },
      { k: 'farm not offered already', sort: 'position', have: free ? 1 : 0, need: 1, unit: '', met: free },
    ];
  },
  preview: (st, id, a: any) => {
    const hh = headedBy(st, id);
    if (!hh || !Number.isInteger(a.to)) return null;
    const E: Effect[] = [{ k: 'follows', pawn: a.to }];
    if (!against(st, hh, a.to)) return E;
    const { first } = choicesOf(st, hh),
      n = frowning(st, hh).length;
    if (first !== null) E.push({ k: 'resents', pawn: first });
    if (n) E.push({ k: 'frowned', pawn: id, n });
    return E;
  },
  // a head not played, by its own judgement: between children old enough to be known (from youth, when the traits have settled), and never
  // over one who is married or betrothed in the hope of the farm
  weigh: (st, id, a: any) => {
    const hh = headedBy(st, id)!,
      { first } = choicesOf(st, hh);
    if (first === null || !atLeast(st, st.pawns[a.to], 'youth') || !atLeast(st, st.pawns[first], 'youth')) return 0;
    if (spokenFor(st, first)) return 0;
    const N = NAMING;
    return (
      N.base +
      N.opinion * (opinionOf(st, id, a.to) - opinionOf(st, id, first)) +
      N.fit * (fit(st, a.to) - fit(st, first)) -
      (against(st, hh, a.to) ? N.custom * (0.5 + Traits.of(st, id, 'honour')) : 0)
    );
  },
  take: (st, id, a: any) => {
    const hh = headedBy(st, id)!,
      to = a.to as number,
      { first } = choicesOf(st, hh),
      cost = against(st, hh, to),
      farm = st.farmsteads[hh.farmstead].name;
    st.pawns[id].heir = to;
    VB.count.heirsNamed++;
    personEvent(st, to, 'heirNamed', `Was named to follow ${fullName(st.pawns[id])} at ${farm}`, {
      other: id,
      ...atHousehold(st, hh),
    });
    if (cost) {
      VB.count.heirsAgainst++;
      if (first !== null) {
        remember(st, first, id, 'passedOver');
        personEvent(st, first, 'passedOver', `Was passed over for ${farm}, for ${fullName(st.pawns[to])}`, {
          other: id,
          ...atHousehold(st, hh),
        });
      }
      for (const q of frowning(st, hh)) remember(st, q, id, 'setCustomAside');
    }
    log(st, `${fullName(st.pawns[id])} names ${fullName(st.pawns[to])} to follow at ${farm}.`, {
      kind: 'heirNamed',
      pawn: id,
      ...atHousehold(st, hh),
    });
    return `Named ${fullName(st.pawns[to])} as heir`;
  },
});
VB.counter('heirsNamed', 'Heirs named by their heads in life (sim/heirname)');
VB.counter(
  'heirsAgainst',
  'Heirs named against the custom of their village, the one passed over and the village holding it (sim/heirname)',
);

export { NAMING, choicesOf, against, frowning };

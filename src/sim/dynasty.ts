// @sys sim/dynasty [social]: a landed family's dynasty and its legacy (Kim, 26 Dec 2026): who founds one, who belongs to it by the culture's line
//   of descent, the legacy its living kin's renown builds up, and the Decision to found a junior branch
import type { Household, Pawn, State } from '../types.ts';
import * as VB from '../vb.ts';
import * as Customs from './customs.ts';
import { on } from './events.ts';
import { atHousehold, childrenOf, fullName, headedBy, log, personEvent, settlementIdOf } from './records.ts';
import { ofAge } from './ages.ts';
import { CLASS, isLanded, landedYears } from './class.ts';
import { declareDecision } from './decisions.ts';
import { opinionOf } from './relations.ts';
import * as M_sim_eventkinds from './eventkinds.ts';

M_sim_eventkinds.eventKinds('sim/dynasty', {
  dynasty: { group: 'life', personal: true }, // founded a dynasty, or a junior branch of one
});
// @tunable LEGACY: the third and slowest of a person's values (standing, renown, legacy: Kim, 26 Dec 2026), a dynasty's, not a person's own. Once a
// year it fades, by half in `half` years, then gains `gain` of the renown of all its living, which is not spent. A grown child of the
// dynasty begins with `start` of it as renown of its own (sim/society); a junior branch begins with `branch` of it, and the old dynasty loses none.
// The numbers Proposed, no source; what it weighs in each task is sim/regard's.
const LEGACY = { gain: 0.01, half: 100, start: 0.1, branch: 0.5 };
// @tunable BRANCHING (Proposed): how a head not played weighs founding a branch (taken from DECIDE.take, 0.5): base, less opinion times what it
// thinks of the dynasty's head, so it stays with one it thinks well of, and legacy times what the branch would begin without
const BRANCHING = { base: 0.65, opinion: 0.6, legacy: 0.1 };
// @state st.dynasties[]: every dynasty founded, in order, its place its id: {id, name (the farm it was founded at), founder, head (the living member
//   who leads it, or null once none lives), from (the dynasty it is a junior branch of, or null), since (the game hour), legacy}; absent until
//   the first, none ever dropped. Written here only.
// @state pawn.dynasty: absent for one of none, else its dynasty's id: from its birth by the line of its culture, or from a founding. Kept at marriage.
export interface Dynasty {
  id: number;
  name: string;
  founder: number;
  head: number | null;
  from: number | null;
  since: number;
  legacy: number;
}
declare module '../types.ts' {
  interface State {
    dynasties?: Dynasty[];
  }
  interface Pawn {
    dynasty?: number;
  }
}
const dynastyOf = (st: State, p: Pawn): Dynasty | null =>
  p.dynasty === undefined || !st.dynasties ? null : st.dynasties[p.dynasty];
const legacyOf = (st: State, p: Pawn) => dynastyOf(st, p)?.legacy ?? 0;
// ---- the line ----
// The parent whose line pawn p is of, by the practice its village's culture holds (sim/customs, descent).
function lineParent(st: State, p: Pawn) {
  const v = settlementIdOf(st, p),
    s = v === null ? null : st.cenv.settlements[v];
  return Customs.practiceOf(s && st.cenv.cultures[s.culture], 'descent') === 'mother' ? p.mother : p.father;
}
// The dynasty a child is born to: its line's; or its founder's own, whose children all begin the line with it.
function bornTo(st: State, p: Pawn) {
  const line = lineParent(st, p),
    of = line === null ? undefined : st.pawns[line].dynasty;
  if (of !== undefined) return of;
  for (const k of [p.father, p.mother]) {
    const d = k === null ? null : dynastyOf(st, st.pawns[k]);
    if (d && d.founder === k) return d.id;
  }
  return undefined;
}
on('born', 'sim/dynasty', (st: State, e) => {
  const p = st.pawns[e.child],
    of = bornTo(st, p);
  if (of === undefined) return;
  p.dynasty = of;
  const d = st.dynasties![of];
  if (d.head === null) d.head = p.id; // born after the last of its kin died
});
// Pawn id's descendants by the line, itself first: its own children, then those whose line runs through them, of the dynasty `was` (undefined:
// none) or of none, so that a branch takes no one of another, and a founder's children all go with it, as those born to it later do.
function descent(st: State, id: number, was: number | undefined) {
  const out = [id];
  for (let i = 0; i < out.length; i++)
    for (const c of childrenOf(st, out[i])) {
      const p = st.pawns[c];
      if (
        (p.dynasty === was || p.dynasty === undefined) &&
        !out.includes(c) &&
        (out[i] === id || lineParent(st, p) === out[i])
      )
        out.push(c);
    }
  return out;
}
// ---- founding ----
VB.counter('dynastiesFounded', 'Dynasties founded, junior branches among them (sim/dynasty)');
function found(st: State, hh: Household, from: Dynasty | null) {
  const list = st.dynasties || (st.dynasties = []),
    founder = hh.holder as number,
    d: Dynasty = {
      id: list.length,
      name: st.farmsteads[hh.farmstead].name,
      founder,
      head: founder,
      from: from ? from.id : null,
      since: st.t,
      legacy: from ? LEGACY.branch * from.legacy : 0,
    };
  for (const id of descent(st, founder, from ? from.id : undefined)) st.pawns[id].dynasty = d.id;
  list.push(d);
  VB.count.dynastiesFounded++;
  return d;
}
// A household's year is reckoned (sim/class): one landed, whose holder is of no dynasty, founds one; not a widow or widower who holds
// the farm with a living child of a dynasty.
on('livelihood', 'sim/dynasty', (st: State, e) => {
  for (const hh of e.households) {
    if (hh.holder === null || !isLanded(hh)) continue;
    if (st.pawns[hh.holder].dynasty !== undefined) continue;
    if (childrenOf(st, hh.holder).some((c) => st.pawns[c].alive && st.pawns[c].dynasty !== undefined)) continue;
    const d = found(st, hh, null);
    personEvent(st, d.founder, 'dynasty', `Founded the dynasty of ${d.name}`, atHousehold(st, hh));
    log(st, `${fullName(st.pawns[d.founder])}, now landed, founds the dynasty of ${d.name}.`, {
      kind: 'dynasty',
      pawn: d.founder,
      ...atHousehold(st, hh),
    });
  }
});
// ---- who leads it ----
VB.counter('dynastyWalk', 'Living pawns read for a dynasty: once a year for its legacy, and at the death of its head');
// Its head has died: a child of the head's before other kin, one who holds a farm before one who does not, then the eldest.
on('died', 'sim/dynasty', (st: State, e) => {
  const of = st.pawns[e.pawn].dynasty;
  if (of === undefined || !st.dynasties) return;
  const d = st.dynasties[of];
  if (d.head !== e.pawn) return;
  const rank = (p: Pawn) =>
    (p.father === e.pawn || p.mother === e.pawn ? 4 : 0) + (headedBy(st, p.id) ? 2 : 0) + (ofAge(st, p) ? 1 : 0);
  let best: Pawn | null = null;
  for (const id of st.living || []) {
    VB.count.dynastyWalk++;
    const p = st.pawns[id];
    if (p.dynasty !== d.id || id === e.pawn) continue;
    if (!best || rank(p) > rank(best) || (rank(p) === rank(best) && p.born < best.born)) best = p;
  }
  d.head = best ? best.id : null;
});
// ---- the legacy ----
// A year's turn of renown into legacy, as the year begins (sim/clock). One walk of the living, and one of the dynasties.
function reckonLegacy(st: State) {
  if (!st.dynasties) return;
  const sum = st.dynasties.map(() => 0);
  // @reads pawn.renown: the renown of every living pawn, summed once a year (sim/society, which owns it, loads after)
  for (const id of st.living || []) {
    VB.count.dynastyWalk++;
    const p = st.pawns[id];
    if (p.dynasty !== undefined) sum[p.dynasty] += p.renown ?? 0;
  }
  const kept = Math.pow(0.5, 1 / LEGACY.half);
  for (const d of st.dynasties) d.legacy = d.legacy * kept + LEGACY.gain * sum[d.id];
}
// ---- the junior branch (Kim, 26 Dec 2026: a member who becomes landed chooses to stay, or to found a branch) ----
declareDecision('branch', {
  label: 'Found a junior branch',
  icon: 'family',
  who: (st, id) => {
    const d = dynastyOf(st, st.pawns[id]);
    // not over the head of its own blood, who would go with it
    return !!d && d.head !== null && !!headedBy(st, id) && !descent(st, id, d.id).includes(d.head);
  },
  options: () => [{}],
  prereqs: (st, id) => {
    const hh = headedBy(st, id),
      ran = hh ? landedYears(hh) : 0;
    return [
      {
        k: 'living off land others work',
        sort: 'place',
        have: ran,
        need: CLASS.years,
        unit: 'years',
        met: ran >= CLASS.years,
      },
    ];
  },
  preview: (st, id) => {
    const d = dynastyOf(st, st.pawns[id]);
    if (!d) return null;
    const kin = descent(st, id, d.id).filter((k) => st.pawns[k].died === null);
    return [{ k: 'branches', pawn: id, n: kin.length - 1, legacy: LEGACY.branch * d.legacy }];
  },
  weigh: (st, id) => {
    const d = dynastyOf(st, st.pawns[id]);
    if (!d || d.head === null) return 0; // not open (who)
    const without = (1 - LEGACY.branch) * d.legacy;
    return BRANCHING.base - BRANCHING.opinion * opinionOf(st, id, d.head) - BRANCHING.legacy * without;
  },
  take: (st, id) => {
    const hh = headedBy(st, id)!,
      old = dynastyOf(st, st.pawns[id])!,
      d = found(st, hh, old);
    log(st, `${fullName(st.pawns[id])} founds the dynasty of ${d.name}, a junior branch of that of ${old.name}.`, {
      kind: 'dynasty',
      pawn: id,
      ...atHousehold(st, hh),
    });
    return `Founded the dynasty of ${d.name}, a junior branch of that of ${old.name}`;
  },
});
// ---- the page ----
// Pawn id's dynasty as the player reads it, or null: its legacy, what this year would add, its place among the living dynasties [place, of how
// many], its living members, the dynasty it branched from and those that branched from it.
function dynastyView(st: State, id: number) {
  const d = dynastyOf(st, st.pawns[id]);
  if (!d || !st.dynasties) return null;
  const kin = (st.living || []).filter((k) => st.pawns[k].dynasty === d.id),
    living = st.dynasties.filter((x) => x.head !== null || x === d);
  return {
    name: d.name,
    founder: d.founder,
    head: d.head,
    legacy: d.legacy,
    gain: LEGACY.gain * kin.reduce((s, k) => s + (st.pawns[k].renown ?? 0), 0),
    place: [1 + living.filter((x) => x.legacy > d.legacy + 1e-9).length, living.length] as [number, number],
    kin,
    from: d.from === null ? null : st.dynasties[d.from].name,
    branches: st.dynasties.filter((x) => x.from === d.id).map((x) => x.name),
  };
}
const PAGE = ['dynastyView'] as const;
export { PAGE, LEGACY, BRANCHING, dynastyOf, legacyOf, lineParent, descent, reckonLegacy, dynastyView };

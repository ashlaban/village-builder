// @sys sim/heirranking [social]: blood lines, succession customs and competing claims to a farm
import type { Farmstead, Household, State, Pawn } from '../types.ts';
import * as VB from '../vb.ts';
import { homeOf } from './fosterlings.ts';
import { childrenOf, spouseOf, holdingOf, practice, villageOf, householdsOfLine, ancestorsOf } from './records.ts';

// 1 for a pawn born outside marriage, else 0: its field is false once legitimated (sim/births) and absent for one born in marriage.
const bornOutside = (p: Pawn) => (p.outside === true ? 1 : 0);
// The pawn field this module owns, declared beside its code (the shared record is src/types.ts's Pawn; TypeScript merges them).
declare module '../types.ts' {
  interface Pawn {
    heir?: number;
  }
}
// @state pawn.heir: absent, or the id of the child the pawn named to follow it (sim/heirname, which asks nameHeir). Written only here, and
// never cleared: a child who dies leaves its own children in its place, and one who holds a better farm is passed over as any heir is.
function nameHeir(st: State, parent: number, child: number) {
  st.pawns[parent].heir = child;
}
// The child of `ids` (children of `parent`) named to come first: by `by`, else by the parent, else by the child's other parent, whose word
// stands for the one left (a widow follows her husband's until she names another).
function wordOn(st: State, by: number, parent: number, ids: number[]): number | undefined {
  const named = [st.pawns[by].heir, st.pawns[parent].heir].find((id) => id !== undefined && ids.includes(id));
  if (named !== undefined) return named;
  return ids.find((id) => {
    const p = st.pawns[id],
      other = p.father === parent ? p.mother : p.father;
    return other !== null && st.pawns[other].heir === id;
  });
}
// The order bloodLine asks a parent's children in: (parent, ids) => ids, the child the parent named first (`names`: see bloodLine), then
// by the customs `cu`.
function orderOf(
  st: State,
  line: number,
  cu: ReturnType<typeof practice>,
  homeId: number | null,
  names: number | false,
) {
  const after = cu.outside === 'after';
  const sexRank = (p: Pawn) =>
    cu.heirSex === 'sonsFirst'
      ? p.sex === 'm'
        ? 0
        : 1
      : cu.heirSex === 'daughtersFirst'
        ? p.sex === 'f'
          ? 0
          : 1
        : 0;
  return (parent: number, ids: number[]) => {
    const lead = names === false ? undefined : wordOn(st, parent === line ? names : parent, parent, ids);
    return [...ids].sort((a, b) => {
      if (a === lead || b === lead) return a === b ? 0 : a === lead ? -1 : 1;
      const pa = st.pawns[a],
        pb = st.pawns[b],
        s = (after ? bornOutside(pa) - bornOutside(pb) : 0) || sexRank(pa) - sexRank(pb);
      if (s) return s;
      if (cu.birthOrder === 'youngest') return pb.born - pa.born;
      if (cu.birthOrder === 'chosen') {
        const ha = homeOf(st, a) === homeId ? 0 : 1,
          hb = homeOf(st, b) === homeId ? 0 : 1;
        if (ha !== hb) return ha - hb;
      }
      return pa.born - pb.born;
    });
  };
}
// The living of pawn `line`'s blood in the order its customs `cu` give (sex, birth order; under "chosen" those of household `homeId`
// first, a child sent away among them): its children and their lines (a dead child's children stand in its place), to four generations;
// then, unless `nested`, its siblings and their lines and its parents' siblings and theirs: the father's side first, and after everyone
// on it the mother's (Kim, 25 Dec 2026): its other siblings by the mother, then the mother's siblings, by the same order and conditions.
// A side goes up by the father where he is on record, else by the mother. {out, direct, mothers}: direct the first part alone, mothers
// the mother's side's. A child born outside marriage (pawn.outside) stands by the custom `outside` (VB-555): as the others, after those
// born in marriage (before sex and birth order), or not at all, nor its line.
// The child a parent named (pawn.heir, sim/heirname; Kim, 25 Dec 2026) comes first among that parent's children, before sex, birth order
// and marriage. `names`: the holder whose word leads among `line`'s children (a widow's, over her husband's before her); false reads none.
function bloodLine(
  st: State,
  line: number,
  cu: ReturnType<typeof practice>,
  homeId: number | null,
  nested: boolean,
  names: number | false = line,
) {
  const barred = (id: number) => cu.outside === 'none' && st.pawns[id].outside === true;
  const order = orderOf(st, line, cu, homeId, names);
  const out: number[] = [],
    seen = new Set<number>();
  const lineOf = (id: number, depth: number) => {
    if (depth > 3) return;
    for (const c of order(id, childrenOf(st, id))) {
      if (seen.has(c)) continue;
      seen.add(c);
      if (barred(c)) continue;
      if (st.pawns[c].died === null) out.push(c);
      lineOf(c, depth + 1); // a dead child's children stand in their place; a living child's line follows them
    }
  };
  lineOf(line, 0);
  const direct = new Set(out);
  seen.add(line);
  const { father, mother } = st.pawns[line];
  // The siblings by `parent`, one of the line's own, then that parent's siblings, each with its line.
  const side = (parent: number | null) => {
    let anc = line;
    for (let up = 0; parent !== null && up < 2; up++) {
      for (const s of order(
        parent,
        childrenOf(st, parent).filter((q) => q !== anc),
      )) {
        if (seen.has(s)) continue;
        seen.add(s);
        if (barred(s)) continue;
        if (st.pawns[s].died === null) out.push(s);
        lineOf(s, 1);
      }
      anc = parent;
      seen.add(parent);
      const p: Pawn = st.pawns[parent];
      parent = p.father !== null ? p.father : p.mother;
    }
  };
  if (!nested) side(father !== null ? father : mother);
  const near = out.length;
  if (!nested && father !== null) side(mother);
  return { out, direct, mothers: new Set(out.slice(near)) };
}
// A person's successor (VB-1121): the first living of its line by the inheritance customs of its village (bloodLine, read as
// heirRanking reads it), whether or not it holds a farm. The widow's right to a farm, a successor's own holding, its refusal or its
// being passed over for the holding do not unmake it: it is the line's, not the holding's. Under "sons only" a daughter is not of the
// line. The line reaches as far as a farm of its would: its descendants to four generations, its siblings and theirs, its parents'
// siblings and theirs, by the father and then by the mother; past them it ends, and null is returned.
// `village` names the customs where the pawn has no household (the played pawn after its death: st.player.left.village).
function successorOf(st: State, id: number, village = null) {
  const p = st.pawns[id];
  if (!p) return null;
  const cu = practice(st, p.household !== null ? villageOf(st, p) : village !== null ? village : 0);
  const { out } = bloodLine(st, id, cu, p.household, false);
  const q = out.find((x) => x !== id && !(cu.heirSex === 'sons' && st.pawns[x].sex === 'f'));
  return q === undefined ? null : q;
}
// The place this heir would leave: its own holding, or its home if the spouse holds it.
function heirsPlace(st: State, id: number, deps: Set<number> | null = null) {
  const own = holdingOf(st, id);
  if (own) return own;
  const sp = spouseOf(st, id);
  if (sp === null) return null;
  if (deps) deps.add(sp);
  const homeId = st.pawns[id].household;
  const home = homeId === null ? null : st.households[homeId];
  return home && !home.dissolved && home.holder === sp ? home : null;
}
VB.counter('heirRank', 'All heirRanking calls, including nested rankings and indirect callers');
VB.counter('heirFirst', "firstHeir calls: the first of a farm's ranking alone, without the whole (sim/matching place)");
// The part of a ranking both heirRanking and firstHeir read: the line in order (bloodLine), those of it who may hold (inLine) and those
// who would not say no to the holding (ok). `says(id, why)` hears each no and returns false.
function lineUp(
  st: State,
  hh: Household,
  cu: ReturnType<typeof practice>,
  nested: boolean,
  deps: Set<number> | null,
  says: (id: number, why: () => string) => boolean,
  named = true, // false: the line as the customs alone give it, no head's word read
) {
  const f = st.farmsteads[hh.farmstead];
  const line = f.line !== undefined && f.line !== null ? f.line : hh.holder;
  const { out, direct, mothers } = bloodLine(st, line, cu, hh.id, nested, named && hh.holder);
  if (deps) {
    deps.add(line);
    deps.add(hh.holder);
  }
  const inLine = out.filter((id) => {
    if (deps) deps.add(id);
    return !(cu.heirSex === 'sons' && st.pawns[id].sex === 'f') && id !== hh.holder;
  });
  // Each one's answer: no, with why, when the place already held has at least as many fields.
  const ok = inLine.filter((id) => {
    const place = heirsPlace(st, id, deps);
    if (place && place !== hh && st.farmsteads[place.farmstead].fields.length >= f.fields.length)
      return says(id, () => {
        const where = st.farmsteads[place.farmstead].name;
        return `${place.holder === id ? 'holds' : 'lives at'} ${where} with at least as many fields`;
      });
    return true;
  });
  return { f, direct, mothers, inLine, ok };
}
// The claims [heir, household] of the other farms of the lines of `ids`' ancestors, at most four generations up (VB-224).
const claimsOf = (st: State, hh: Household, ids: number[], deps: Set<number> | null) =>
  ownFirstOf(
    st,
    hh,
    [...ancestorsOf(st, ids, 4)].flatMap((id) => {
      if (deps) deps.add(id);
      return householdsOfLine(st, id);
    }),
    deps,
  );
// Under the custom that an heir keeps the farm (ownHeir 'keeps'): heir `id`, first in the line of household o too, takes o if it has
// more fields (on a tie, its own parents').
function winsOther(st: State, f: Farmstead, id: number, o: number) {
  const n = st.farmsteads[st.households[o].farmstead].fields.length,
    p = st.pawns[id];
  return (
    n > f.fields.length ||
    (n === f.fields.length && (p.household === o || [p.father, p.mother].includes(st.households[o].holder)))
  );
}
// Who would inherit this farm now, in order, under the practice of its village. The order is whom the holding is offered to, and the
// passing over is what each would answer (VB-824; design.md, Succession: Handed on, and taken up): `asked`, an array, gets the whole
// line in the order asked, {id, no (why this one would not take it, or null)}; those with no null, in that order, are the ranking.
function heirRanking(
  st: State,
  hh: Household,
  cust: ReturnType<typeof practice> | null = null, // the village's practice (sim/records practice)
  nested = false,
  ownFirstSet: OwnFirst | null = null,
  deps: Set<number> | null = null,
  asked: { id: number; no: string | null }[] | null = null,
): number[] {
  VB.count.heirRank++;
  const cu = cust || practice(st, st.farmsteads[hh.farmstead].village);
  const no = asked ? new Map<number, string>() : null,
    nameOf = (o: Household) => st.farmsteads[o.farmstead].name,
    says = (id: number, why: () => string) => (no ? !no.set(id, why()) : false);
  const { f, direct, mothers, inLine, ok } = lineUp(st, hh, cu, nested, deps, says);
  const ask = (ids: number[]) => {
    if (asked && no) for (const id of ids) asked.push({ id, no: no.get(id) || null });
  };
  if (nested) return ok.filter((id) => direct.has(id));
  if (!ok.length) {
    ask(inLine);
    return ok; // No competing direct claim can change an empty ranking.
  }
  // a relative who is first in line for their own parents' farm steps behind the others here: farms are not
  // combined while someone else in the family can take this one. Direct heirs of this farm keep their place, and one of the father's
  // side stays before everyone on the mother's.
  // Only a farm whose line is a candidate's ancestor, at most four generations up (lineOf), can have the candidate first (VB-224).
  const claims = ownFirstSet ? ownFirstSet.filter((e) => e[1] !== hh.id) : claimsOf(st, hh, ok, deps);
  if (cu.ownHeir === 'keeps') {
    // nobody steps behind; an heir first in another farm's line too takes the farm with more fields (on a tie, their own
    // parents') and drops the other claim, which passes to the next in that line
    const kept = ok.filter((id) => {
      const won = claims.find((e) => e[0] === id && winsOther(st, f, id, e[1]));
      return won ? says(id, () => `is heir to ${nameOf(st.households[won[1]])}`) : true;
    });
    ask(inLine);
    return kept;
  }
  const ownFirst = new Set(claims.map((e) => e[0]));
  const back = (id: number) => !direct.has(id) && ownFirst.has(id);
  const rank = (id: number) => (mothers.has(id) ? 2 : 0) + (back(id) ? 1 : 0),
    placed = (ids: number[]) => [...ids].sort((a, b) => rank(a) - rank(b));
  ask(placed(inLine));
  return placed(ok);
}
// The first of heirRanking(st, hh) alone (undefined when the ranking is empty), the same one, at a fraction of the cost: the other farms'
// claims are read only for the candidates before the first who stays in its place, and for each only from its own ancestors' lines,
// which hold every claim it can have (a farm's nested line is its line's descendants to four generations). A direct heir never steps back,
// so the siblings' and the parents' siblings' lines are read only when no descendant may take the farm.
function firstHeir(st: State, hh: Household, deps: Set<number> | null = null): number | undefined {
  VB.count.heirFirst++;
  const cu = practice(st, st.farmsteads[hh.farmstead].village);
  const mine = (id: number) => claimsOf(st, hh, [id], deps).filter((e) => e[0] === id);
  // The line's own descendants come first in it (bloodLine), so they are read first, and the rest only when none of them is the one.
  const pick = (nested: boolean) => {
    const { f, direct, mothers, ok } = lineUp(st, hh, cu, nested, deps, () => false);
    if (cu.ownHeir === 'keeps') return ok.find((id) => !mine(id).some((e) => winsOther(st, f, id, e[1])));
    if (nested) return ok[0];
    const side = mothers.has(ok[0]) ? ok : ok.filter((id) => !mothers.has(id)); // the mother's side only when nobody comes before it
    const stays = side.find((id) => direct.has(id) || !mine(id).length);
    return stays !== undefined ? stays : ok[0];
  };
  const own = pick(true);
  return own !== undefined ? own : pick(false);
}
// The first descendant in the line for hh who would take it, by the customs alone, no head's word read (sim/heirname: whether a naming
// goes against them).
function customHeir(st: State, hh: Household): number | undefined {
  const cu = practice(st, st.farmsteads[hh.farmstead].village);
  return lineUp(st, hh, cu, true, null, () => false, false).ok[0];
}
// [heir, household id] for the first direct heir of each household other than hh (all households when hh is null). Callers that rank many
// households while nothing changes compute this once and pass it to heirRanking as ownFirstSet. `among`: only these household ids;
// `deps`: a Set that gets the pawns the rankings read.
function ownFirstOf(
  st: State,
  hh: Household | null = null,
  among: Iterable<number> | null = null,
  deps: Set<number> | null = null,
): OwnFirst {
  const out: OwnFirst = [];
  const pool = among || st.liveHouseholds;
  if (!pool) throw new Error('ownFirstOf: no households to rank (neither among nor st.liveHouseholds is set)');
  for (const id of pool) {
    const o = st.households[id];
    if (o !== hh) {
      const r = heirRanking(st, o, null, true, null, deps);
      if (r.length) out.push([r[0], o.id]);
    }
  }
  return out;
}
// PAGE: what it gives the page through the Sim facade (src/sim.ts joins the lists, VB-1944)
const X_PAGE = ['heirRanking'] as const;
// each other household's first heir, as [pawn, household] (ownFirstOf)
type OwnFirst = [number, number][];
export { heirsPlace, successorOf, heirRanking, firstHeir, customHeir, nameHeir, ownFirstOf, X_PAGE as PAGE };

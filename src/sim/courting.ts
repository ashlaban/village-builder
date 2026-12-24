// @sys sim/courting [social]: courting (VB-036; design.md, Traits, talk and stories: Courting): two unmarried pawns who have come to like each
import type { State, Pawn } from '../types.ts';
import { askOf } from './offers.ts';
import * as VB from '../vb.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import { YEAR } from './rules.ts';
import { on, emit } from './events.ts';
import { personEvent, fullName, settlementIdOf, practice } from './records.ts';
import { marriageBar } from './unwed.ts';
import { tieOf } from './ties.ts';
import { opinionOf, remember } from './relations.ts';
import { kinOk } from './matching.ts';
import { ofAge } from './ages.ts';
// The data of the events this module emits (sim/events), declared beside their emits (a field's type is the subscribers' contract).
declare module './events.ts' {
  interface EventData {
    courting: { man: number; woman: number };
  }
}
// The pawn fields this module owns, declared beside their code (the shared record is src/types.ts's Pawn; TypeScript merges them).
declare module '../types.ts' {
  interface Pawn {
    courting?: any;
    courtingSince?: any;
    courtRefused?: any;
  }
}
//   other court, from a good talk (no pass over pairs); it ends when the liking cools, one marries another or dies, or after COURT.years
//   with no offer of theirs open; a head's refusal of their match is remembered by both, who may ask for service at the next round. The
//   pair's own offer is made by sim/asking, and answered as a match (sim/marriage)

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/courting', {
  courting: { keep: 'generation', group: 'marriage', personal: true }, // a courtship begun, and ended unmarried (VB-036)
  courtingEnded: { keep: 'generation', group: 'marriage', personal: true },
});

// @tunable COURT: courting: who courts, how it grows and how it ends
// Courting (VB-036; design.md, Traits, talk and stories: Courting): two unmarried pawns of age (sim/ages) court once each holds the
// other at an opinion of `opinion` with a tie of `tie`, read when the two have a good talk; it ends when either's opinion of the other
// falls under `end`, or `years` after it began with no offer of theirs open. A refusal sends one of the two to ask for service at the
// next round when it holds the head who refused at an opinion under `leaveBelow` (a threshold on what the pawn feels, in place of
// the design's first chance of 0.5: principle "A wait is the thing waited for").
// A child on the way (VB-555; design.md, Courting: A child on the way): a courting woman conceives at `conceive` a year at the peak of
// the married women's curve (sim/births, by that curve and her hunger), so that about 5% of births come while courting; the
// pregnancy is known `known` days after, and the couple's offer is made then (sim/asking), postponed a day at a time while either
// is too hungry to marry, for at most `wait` days.
const COURT = Object.freeze({
  opinion: 0.4,
  tie: 1.5,
  end: 0.2,
  years: 3,
  leaveBelow: 0,
  conceive: 0.08,
  known: 12,
  wait: 12, // a season
});
// @state pawn.courting (VB-036): absent or null, else the id of the pawn it courts; the same on both sides (one at a time). Written
//   where a courtship starts (a good talk) and ends. Plain data, saved with the pawn.
// @state pawn.courtingSince: game hours, when the courtship began; null or absent when it courts nobody.
// @state pawn.courtRefused: absent or null, else {by (the pawn who refused the pair's match: a spokesman, or the head of the home), t
//   (game hours)}; only while it courts, cleared when the courtship ends and when the next moving round has read it (leavers).
// @state st.courtships @cache[]: the man's id of each courting couple, the index of the live ones (a cache with one writer: Rules for cost,
//   1), in the order they began. Plain data, saved.
const courts = (p: Pawn) => (Number.isInteger(p.courting) ? p.courting : null);
const village = (st: State, p: Pawn) => settlementIdOf(st, p);
// Why pawns a and b may not start to court, or null (the gate; design.md, Courting: Starting): two pawns of opposite
// sex, free to marry (sim/unwed) but for the years, of age (sim/ages) or more, courting nobody, no closer kin than the marriage limit in
// force in the man's village, each holding the other at an opinion of COURT.opinion (oa, ob: as the talk read them) with a tie of COURT.tie.
function barred(st: State, a: number, b: number, oa = opinionOf(st, a, b), ob = opinionOf(st, b, a)) {
  const pa = st.pawns[a],
    pb = st.pawns[b];
  if (!(oa >= COURT.opinion && ob >= COURT.opinion)) return 'they do not like each other enough';
  if (courts(pa) !== null || courts(pb) !== null) return 'one of them courts already';
  if (pa.sex === pb.sex) return 'two of one sex do not court';
  for (const p of [pa, pb]) {
    const bar = marriageBar(st, p); // one may court from 18, before it is of an age to marry
    if (bar !== null && bar !== 'young') return `one of them is ${bar}`;
  }
  if (!ofAge(st, pa) || !ofAge(st, pb)) return 'one of them is too young';
  if (!(tieOf(st, a, b) >= COURT.tie && tieOf(st, b, a) >= COURT.tie)) return 'they do not know each other well enough';
  const m = pa.sex === 'm' ? pa : pb;
  if (!kinOk(st, a, b, practice(st, village(st, m)))) return 'too close kin for the custom of the village';
  return null;
}
VB.counter('courtCheck', 'Good talks read for the start of a courtship: one check a good talk (sim/courting, VB-036)');
// A good talk of a and b (sim/relations' talk): one check, and they court if the gate allows. A life event of both; `courting` is
// emitted for the pair's own offer (sim/asking).
on('goodTalk', 'sim/courting', (st: State, d) => {
  VB.count.courtCheck++;
  if (barred(st, d.a, d.b, d.oa, d.ob) !== null) return;
  const [m, f] = st.pawns[d.a].sex === 'm' ? [d.a, d.b] : [d.b, d.a];
  for (const [id, other] of [
    [m, f],
    [f, m],
  ]) {
    const p = st.pawns[id];
    p.courting = other;
    p.courtingSince = st.t;
    personEvent(st, id, 'courting', `Began courting ${fullName(st.pawns[other])}`, {
      other,
      village: village(st, p),
    });
  }
  if (!st.courtships) throw new Error('courting: st.courtships is missing (seedCourtships has not run)');
  st.courtships.push(m);
  emit(st, 'courting', { man: m, woman: f });
});
function clear(p: Pawn) {
  p.courting = null;
  p.courtingSince = null;
  if (p.courtRefused) p.courtRefused = null;
}
const WHY = {
  cooled: 'their liking cooled',
  years: `${COURT.years} years went by, and they had not married`,
  married: 'one of them married another',
  died: 'death parted them',
};
// The courtship of pawn id ends: both court nobody, and what a head refused them is forgotten as a reason to leave. With `reason` (a
// key of WHY), a life event of each of the two still living; without (they have married each other), none: the marriage is the event.
function end(
  st: State,
  id: number,
  reason: keyof typeof WHY | null = null,
  why = reason === null ? undefined : WHY[reason],
) {
  const p = st.pawns[id],
    other = courts(p);
  if (other === null) return;
  if (!st.courtships) throw new Error('courting: st.courtships is missing (seedCourtships has not run)');
  const q = st.pawns[other],
    at = st.courtships.indexOf(p.sex === 'm' ? id : other);
  if (at >= 0) st.courtships.splice(at, 1);
  clear(p);
  clear(q);
  if (reason === null) return;
  for (const [x, y] of [
    [p, q],
    [q, p],
  ])
    if (x.alive)
      personEvent(st, x.id, 'courtingEnded', `No longer courting ${fullName(y)}: ${why}`, {
        other: y.id,
        village: village(st, x),
        reason,
      });
}
// Is the courtship of man m past COURT.years with no offer of theirs open (pawn.ask: the pair's offer is the man's)?
const overdue = (st: State, p: Pawn) => st.t - p.courtingSince > COURT.years * YEAR && askOf(st, p.id) === null;
// Why the courtship of p and the one it courts has run out, or null: the liking of either has cooled, or its years are over.
function ran(st: State, p: Pawn, o = opinionOf(st, p.id, p.courting)) {
  if (o < COURT.end || opinionOf(st, p.courting, p.id) < COURT.end) return 'cooled';
  const m = p.sex === 'm' ? p : st.pawns[p.courting];
  return overdue(st, m) ? 'years' : null;
}
// The pair is touched (sim/relations' touch: a's opinion of b, the one it courts, read as o)
on('courtTouched', 'sim/courting', (st: State, d) => {
  const why = ran(st, st.pawns[d.a], d.o);
  if (why) end(st, d.a, why);
});
on('married', 'sim/courting', (st: State, d) => {
  for (const [id, sp] of [
    [d.a, d.b],
    [d.b, d.a],
  ])
    end(st, id, courts(st.pawns[id]) === sp ? null : 'married');
});
on('died', 'sim/courting', (st: State, d) => end(st, d.pawn, 'died'));
VB.counter(
  'courtWalk',
  'Courting couples walked at the moving round: its review, and those a head refused (sim/courting, VB-036)',
);
// The moving round reads the couples, at its start: a courtship that has run out ends. One walk of the courting couples (courtWalk).
function review(st: State) {
  if (!st.courtships) throw new Error('courting: st.courtships is missing (seedCourtships has not run)');
  VB.count.courtWalk += st.courtships.length;
  for (const m of [...st.courtships]) {
    const why = ran(st, st.pawns[m]);
    if (why) end(st, m, why);
  }
}
// A head (`by`: a spokesman of one of the two, or the head of the home) refused the match of the courting man and woman: each of the
// two remembers that head for it (SOCIAL.memories.refusedCourting), and they keep courting.
function refused(st: State, man: number, woman: number, by: number) {
  for (const id of [man, woman]) {
    if (id === by || !st.pawns[id].alive) continue;
    if (st.pawns[by].alive) remember(st, id, by, 'refusedCourting');
    st.pawns[id].courtRefused = { by, t: st.t };
  }
}
// Those who would leave home for service now, whatever the hands at home: each of a courting couple whose match a head refused half a
// year or more ago, when it holds that head at an opinion under COURT.leaveBelow. Read daily (sim/asking courtDay; when asked, not at the
// round: Kim, 9 Dec 2026): the refusal is then behind them. One walk of the courting couples (courtWalk).
function leavers(st: State) {
  const out: number[] = [];
  if (!st.courtships) throw new Error('courting: st.courtships is missing (seedCourtships has not run)');
  VB.count.courtWalk += st.courtships.length;
  for (const m of st.courtships)
    for (const id of [m, st.pawns[m].courting]) {
      const p = st.pawns[id],
        r = p.courtRefused;
      if (!r || st.t - r.t < YEAR / 2) continue; // refused lately: they wait half a year
      p.courtRefused = null;
      if (opinionOf(st, id, r.by) < COURT.leaveBelow) out.push(id);
    }
  return out;
}
// The index at the start of a run (a scenario's people court nobody; a save from before courting)
function seedCourtships(st: State) {
  st.courtships = [];
  if (!st.living) throw new Error('courting: st.living is missing (seedCourtships needs the living list)');
  for (const id of st.living) if (st.pawns[id].sex === 'm' && courts(st.pawns[id]) !== null) st.courtships.push(id);
}
const X_courtedBy = (st: State, id: number) => courts(st.pawns[id]);
export { COURT, barred, review, refused, leavers, seedCourtships, X_courtedBy as courtedBy };

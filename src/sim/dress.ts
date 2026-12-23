// @sys sim/dress [material]: clothing that wears out (VB-363): each person's dress is a length of cloth worn out in DRESS.years, read in closed form;
import type { Household, State, Pawn } from '../types.ts';
import * as VB from '../vb.ts';
import { YEAR } from './rules.ts';
import { WORKMANSHIP } from './workmanship.ts';
import * as Stores from './stores.ts';
import * as Norms from './norms.ts';
import * as Finery from './finery.ts';
import { spouseOf } from './records.ts';
// The pawn fields this module owns, declared beside their code (the shared record is src/types.ts's Pawn; TypeScript merges them).
declare module '../types.ts' {
  interface Pawn {
    dress: any;
  }
}
// on the household's planning day a person whose dress is worn takes a length from the store; in rags winter costs more health and
// standing falls. Design: design.md, Goods, production and animals (The mill and the loom: Dress); backlog/VB-185.md.

// @tunable DRESS (VB-363; Proposed by slice 6's plan, 11 Nov): years: a length worn from new (1) to nothing (0), times the grade's life;
//   mend: the worth under which a person takes a new length at the household's planning day; rags: the worth under which it is rags;
//   cold: what the cold's health loss is multiplied by in rags; shame: the standing lost in rags; child: the share of a length a child
//   takes (its dress lasts the longer for it: it wears the span 1 / child as long); start: the worth the scenarios' first people start
//   at, [from, to], drawn.
const DRESS = { years: 3, mend: 0.3, rags: 0.1, cold: 1.5, shame: 0.1, child: 0.5, start: Object.freeze([0.3, 1]) };
// @state pawn.dress: {worth (at `at`), at (game hour), grade (of its cloth, sim/workmanship), span (absent: 1; 1 / DRESS.child for a
//   child's half length)}: the worth now is read in closed form, falling to 0 over DRESS.years times the grade's life times span; set at
//   the pawn's making (sim/records) and renewed only here
function worth(st: State, p: Pawn, ahead = 0) {
  const d = p.dress;
  if (!d) return 1;
  const life = DRESS.years * YEAR * WORKMANSHIP.life[d.grade] * (d.span || 1);
  return Math.max(0, d.worth - (st.t + ahead - d.at) / life);
}
// Whether p's dress will want a new length within `ahead` game hours (worth under DRESS.mend)
const due = (st: State, p: Pawn, ahead: number) => worth(st, p, ahead) < DRESS.mend;
const rags = (st: State, p: Pawn) => worth(st, p) < DRESS.rags;
// ---- good clothes, for a little standing (VB-2221) ----
// Whether p's dress shows: of good cloth or better (sim/finery FINERY.grade), and not yet in rags
const shows = (st: State, p: Pawn) => !!p.dress && p.dress.grade >= Finery.FINERY.grade && !rags(st, p);
// The holder of hh and the spouse, living there
function couple(st: State, hh: Household) {
  if (hh.holder === null) return [];
  const sp = spouseOf(st, hh.holder);
  return [hh.holder, sp]
    .filter((id) => id !== null && st.pawns[id].alive && st.pawns[id].household === hh.id)
    .map((id) => st.pawns[id!]);
}
// Whether household hh has cloth ordered of a weaver
// @reads st.asks, agent.maker: the open orders and whom each is ordered from (sim/asks, loaded after this module)
const waiting = (st: State, hh: Household) =>
  (st.asks?.open.cloth || []).some((a) => a.household === hh.id && a.maker !== null);
// What good clothes cost beyond the sound length the wearer needs anyway, in rations at custom's worth
const extra = () => Norms.norm('worth', 'cloth')! * (Norms.norm('workmanship', Finery.FINERY.grade) - 1);
// Those of the couple whose head wants them good clothes: whose dress is due within a year, so that the good length takes the place of
// another and adds none (wool is short), of a well-off head for whom the standing is worth more than the length costs beyond a sound one
// (an order given stands, though the grain runs down over the year, while a year's need is left)
function wantFine(st: State, hh: Household) {
  const waits = waiting(st, hh);
  if (!Finery.wellOff(st, hh, waits)) return [];
  return couple(st, hh).filter((p) => due(st, p, YEAR) && (waits || Finery.worthTo(st, hh, p, 'clothes') > extra()));
}
Finery.fine({ id: 'clothes', label: 'Good clothes', of: (st, hh, p) => (shows(st, p) ? Finery.FINERY.standing : 0) });
// A length of `grade` out of the store made into p's dress.
function clothe(st: State, p: Pawn, hh: Household, grade: number) {
  Stores.take(st, hh, 'cloth', 1, { kind: 'dress', grade });
  p.dress = { worth: 1, at: st.t, grade };
  if (p.role === 'child') p.dress.span = 1 / DRESS.child;
}
// The couple's good clothes, out of the store: each who wants them takes the best length, and the dress put off is handed down to the one
// of the household worst dressed, where it is the better one.
function dressUp(st: State, hh: Household) {
  if (Stores.bestGrade(hh, 'cloth') < Finery.FINERY.grade) return;
  for (const p of wantFine(st, hh)) {
    const best = Stores.bestGrade(hh, 'cloth');
    if (best < Finery.FINERY.grade) break;
    const left = worth(st, p),
      grade = p.dress ? p.dress.grade : 1;
    clothe(st, p, hh, best);
    let to: Pawn | null = null;
    for (const id of hh.members) {
      const q = st.pawns[id];
      if (q.alive && q.household === hh.id && q !== p && worth(st, q) < (to ? worth(st, to) : left)) to = q;
    }
    if (!to) continue;
    to.dress = { worth: left, at: st.t, grade };
    if (to.role === 'child') to.dress.span = 1 / DRESS.child;
  }
}
// The grade a take of cloth hands over (the least worth first, sim/stores takeCloth).
function gradeAtHand(hh: Household) {
  for (let g = 0; g < 5; g++) if (hh.cloth && hh.cloth[g] > 0) return g;
  return -1;
}
// A pawn takes a length from its household's store when its dress is under DRESS.mend; says whether it did.
function mend(st: State, p: Pawn, hh: Household) {
  if (worth(st, p) >= DRESS.mend) return false;
  const g = gradeAtHand(hh);
  if (g < 0) return false;
  clothe(st, p, hh, g);
  return true;
}
// The household's planning day (sim/plans' planReviewed, why 'day'): the head first, then the grown, then the children.
VB.reviewStage({
  at: 30,
  owner: 'sim/dress',
  on: ['day'],
  note: "clothes made from the cloth held: the couple's good ones, then the head first, the grown and the children",
  run: (st: State, d) => {
    if (d.plan.holder.type !== 'household') return;
    const hh = st.households[d.plan.holder.id];
    if (hh.dissolved || !hh.cloth || Stores.heldOf(hh, 'cloth') < 1) return;
    dressUp(st, hh);
    const order = (p: Pawn) => (p.id === hh.holder ? 0 : p.role === 'child' ? 2 : 1);
    const who = hh.members
      .map((id) => st.pawns[id])
      .filter((p) => p.alive && p.household === hh.id)
      .sort((a, b) => order(a) - order(b) || a.id - b.id);
    const waits = waiting(st, hh) ? wantFine(st, hh) : []; // they wear the old until the good length comes, but no rags
    for (const p of who)
      if (!(waits.includes(p) && !rags(st, p)) && !mend(st, p, hh) && Stores.heldOf(hh, 'cloth') < 1) break;
  },
});
export { DRESS, worth, due, rags, mend, shows, wantFine, dressUp };

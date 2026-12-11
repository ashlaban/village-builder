// @sys sim/eventline [derived]: an event of the record as every view reads it (VB-1946): whether it is told, whom of a household or line it
import type { State, Pawn, Farmstead } from '../types.ts';
import { ancestorsOf, fullName, age } from './records.ts';
import { CAUSES, COLD } from './deaths.ts';
// concerns, the grain a gift event received, and the event in one sentence; read by the chronicle (sim/notable) and the skip (sim/skip)

// ---- standing plans (sim/plans; Kim, 1 Dec 2026: every field present from the plan's making, empty until first written) ----
// A step of a plan record (sim/steps): its id, what it is, who does it, why, its author and state, and the season's or the year's
// timing fields of its kind. `what` and `why` differ by the step's kind: typed as their modules read them.
/** An event of the record as the views read it (sim/eventline, sim/skip, sim/notable): a folded slot of the record is a number, not one. */
export interface RecordEvent {
  t: number;
  kind: string;
  text?: string;
  reason?: string;
  pawn?: number;
  other?: number;
  household?: number | null;
  village?: number;
  farm?: number;
  fromFarm?: number;
  n?: number;
  cold?: boolean;
  self?: boolean;
}

// An event of the record in full that every view reads: not a folded slot (a number, sim/records), nor a pawn's own telling of an event
// recorded beside it (`self`), which only its life reads.
const told = (e: RecordEvent | number) => typeof e === 'object' && !e.self;
// A pawn's line: itself, its forebears and its descendants, this many generations up and down.
const GENERATIONS = 4;
const inLine = (st: State, a: number, b: number) =>
  a === b || ancestorsOf(st, [a], GENERATIONS).has(b) || ancestorsOf(st, [b], GENERATIONS).has(a);
// Does a birth, marriage or death concern pawn `about`: it happened in its household, or to someone of its line.
function concerns(st: State, ev: RecordEvent, about: number | null | undefined) {
  if (about === null || about === undefined || about < 0) return false;
  if (ev.household !== undefined && ev.household === st.pawns[about].household) return true;
  return (
    (ev.pawn !== undefined && inLine(st, about, ev.pawn)) || (ev.other !== undefined && inLine(st, about, ev.other))
  );
}
// The pawn or the farmstead an event names: an event that names none where its sentence reads one is a broken record, and the old reading
// crashed on it.
const pawnOf = (st: State, id: number | undefined): Pawn => {
  if (id === undefined) throw new Error('an event names no pawn');
  return st.pawns[id];
};
const farmOf = (st: State, id: number | undefined): Farmstead => {
  if (id === undefined) throw new Error('an event names no farm');
  return st.farmsteads[id];
};
// An event in one sentence. Most kinds carry their sentence; a death carries its cause and is told as the village log told it, and the
// births, marriages and deaths from before the start, seeded as history, carry none.
function eventLine(st: State, ev: RecordEvent) {
  if (ev.kind !== 'died') {
    // a cause taken up is told with its pawn's name, as the notice tells it (VB-082): "Took up the cause: ..." in its own history
    if (ev.kind === 'cause' && ev.reason === 'natural' && ev.text !== undefined && /^Took up/.test(ev.text))
      return `${fullName(pawnOf(st, ev.pawn))} took up${ev.text.slice(7)}.`;
    if (ev.text) return ev.text;
    if (ev.kind === 'born') return `${fullName(pawnOf(st, ev.pawn))} was born.`;
    if (ev.kind === 'holds') return `${fullName(pawnOf(st, ev.pawn))} holds ${farmOf(st, ev.farm).name}.`;
    return ev.kind === 'married'
      ? `${fullName(pawnOf(st, ev.pawn))} and ${fullName(pawnOf(st, ev.other))} married.`
      : '';
  }
  const p = pawnOf(st, ev.pawn),
    cause = ev.text === undefined ? undefined : CAUSES[ev.text];
  if (!cause) return `${fullName(p)} died ${ev.text || ''}`.trim() + '.';
  const where = ev.farm !== undefined ? farmOf(st, ev.farm).name : 'the island';
  return `${fullName(p)} of ${where} ${cause.log}${ev.cold ? COLD : ''}, aged ${age(st, p, ev.t)}.`;
}
// Grain received as a gift (sim/exchange's booked): {n, from (the giver's name)}, else null. The record tells it as text.
const GIFT_IN = /^Received (\d+) grain from (.+)$/;
function helpIn(ev: RecordEvent) {
  const m = ev.kind === 'gift' && typeof ev.text === 'string' ? GIFT_IN.exec(ev.text) : null;
  return m ? { n: +m[1], from: m[2] } : null;
}
const X_PAGE = ['eventLine'] as const;
export { X_PAGE as PAGE, told, inLine, concerns, eventLine, helpIn };

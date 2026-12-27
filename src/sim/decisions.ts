// @sys sim/decisions [kernel]: the Decisions (docs/plans/decisions.md; Kim, 5 Dec 2026): weighty acts with prerequisites, each kind declared at load by
// the module whose state it changes, offered when every prerequisite holds and taken through the one verb `choose`; it holds no kind's rule
import type { State } from '../types.ts';
import { atLoad, afterLoad, byName } from './registry.ts';
import { register, issue } from './commands.ts';
import { on } from './events.ts';
import * as VB from '../vb.ts';
import { personEvent } from './records.ts';
import * as M_sim_eventkinds from './eventkinds.ts';

// A Decision is never taken by itself: the player chooses, and a pawn not played decides by its judgement at its review (VB-1793). What
// a Decision is offered to is read, never stored: the kind's checks over the pawn's position now. (sim/questions is the meeting's
// procedure for a body's question with several voices; a Decision here is one pawn's act.)

// A prerequisite, read from the world now (VB-2159 section 3): its key within the kind, its sort (for the page's icon and the step an
// Ambition asks for), how much of it holds against how much is needed, in its unit, and whether it is met.
export type Prereq = {
  k: string;
  sort: 'material' | 'place' | 'social' | 'position';
  have: number;
  need: number;
  unit: string;
  met: boolean;
};
// What a Decision taken would bring, as data (Kim, 10 Dec 2026: the presentation may change completely, so the page writes the words):
// `granted`, pawn is granted the place (a torp, held under the home farm); `given`, pawn is given n of a good, of `due` where it is
// owed more than can be spared (the rest is not owed); `counted`, n rations of customary worth are counted against pawn's share, with
// the animals led away at the move added then where `plus` is 'herd'; `follows`, pawn is first in line to follow the one deciding;
// `resents`, pawn holds it against the one deciding; `frowned`, n of the village hold it against pawn;
// `raised`, pawn grows up in the house of `by` until that age, and grows toward the values `marks`; `taught`, pawn learns the
// craft from `by` until that age at most, and could be `word` at it by then; `pays`, pawn
// is owed n of a good a year, or (`once`) for the year begun alone.
export type Effect =
  | { k: 'granted'; pawn: number; place: 'torp' }
  | { k: 'given'; pawn: number; good: string; n: number; due?: number }
  | { k: 'counted'; pawn: number; n: number; plus?: 'herd' }
  | { k: 'follows'; pawn: number }
  | { k: 'resents'; pawn: number }
  | { k: 'frowned'; pawn: number; n: number }
  | { k: 'raised'; pawn: number; by: number; until: number; marks: { trait: string; high: boolean; word: string }[] }
  | { k: 'taught'; pawn: number; by: number; craft: string; until: number; word: string }
  /** pawn founds a junior branch with n of its living kin, which begins with this legacy (sim/dynasty) */
  | { k: 'branches'; pawn: number; n: number; legacy: number }
  | { k: 'pays'; pawn: number; n: number; good: string; once?: true }
  /** a journey there and back: its walking hours, the rations its walker eats, and the grain it carries out to pay */
  | { k: 'trip'; pawn: number; hours: number; food: number; pay: number };
// A kind (decisions.md section 2): `who`, the pawn's position only (a head, the one to marry, a grown member); `options`, what it may be
// taken for now (which son, which farm), each plain data; `prereqs` for one of them; `take` carries it out once the verb's check holds,
// and gives the record's words. `weigh` (the judgement of a pawn not played, 0 to 1: taken at its season review from DECIDE.take;
// reviewDecisions) and `preview` (what a yes would bring, as effects) are optional.
export type DecisionKind = {
  label: string; // "Grant the farm"
  icon: string; // the icon the screen and the alert show (a key of the page's icons)
  who(st: State, pawn: number): boolean;
  options(st: State, pawn: number): object[];
  prereqs(st: State, pawn: number, args: object): Prereq[];
  take(st: State, pawn: number, args: object): string; // the record's words of the act taken
  title?(st: State, pawn: number, args: object): string; // the row's words for one option ("Ask for the hand of Karin"), else the label
  weigh?(st: State, pawn: number, args: object): number;
  preview?(st: State, pawn: number, args: object): Effect[] | null;
  /** open at any time, no occasion of its own (naming the heir): its band is `any`, and it is neither counted nor told; or for which options */
  standing?: true | ((st: State, pawn: number, args: object) => boolean);
  lapses?(st: State, pawn: number, args: object): number | null; // when the offer lapses (st.t's hours), where it does (a portion)
};
const KINDS: Record<string, DecisionKind & { key: string }> = {}; // a row a key, declared at load, in the order declared
afterLoad('sim/decisions', 0, () => byName(KINDS)); // in the order of the names, never the load order (VB-2123)
function declareDecision(key: string, K: DecisionKind) {
  atLoad();
  if (Object.hasOwn(KINDS, key)) throw new Error('Duplicate decision: ' + key);
  for (const f of ['who', 'options', 'prereqs', 'take'] as const)
    if (typeof K[f] !== 'function') throw new Error(`Decision ${key} needs ${f}`);
  if (!K.label || !K.icon) throw new Error(`Decision ${key} needs a label and an icon`);
  KINDS[key] = Object.freeze({ ...K, key });
}
const kindOf = (key: string) => (typeof key === 'string' && Object.hasOwn(KINDS, key) ? KINDS[key] : null);

M_sim_eventkinds.eventKinds('sim/decisions', {
  decided: { group: 'life', personal: true }, // a Decision taken (decisions.md section 5: the event screen reads it)
});

// How far a Decision is from being taken: ready (every prerequisite met), close (at least half met), else later (decisions.md section 3).
// A standing kind's (K.standing) is `any` where it could be taken.
export type Band = 'ready' | 'close' | 'later' | 'any';
const bandOf = (P: Prereq[], standing = false): Band => {
  const met = P.filter((p) => p.met).length;
  return met === P.length ? (standing ? 'any' : 'ready') : 2 * met >= P.length ? 'close' : 'later';
};
// The Decisions open to pawn now, each option of each kind whose `who` holds: {key, label, title, icon, args, prereqs, band, preview,
// lapses}, in the order
// the kinds were declared, then their options'. A read: nothing is written.
function decisionsOf(st: State, pawn: number) {
  const p = Number.isInteger(pawn) ? st.pawns[pawn] : null;
  if (!p || !p.alive) return [];
  const out = [];
  for (const K of Object.values(KINDS)) {
    if (!K.who(st, pawn)) continue;
    for (const args of K.options(st, pawn)) {
      const prereqs = K.prereqs(st, pawn, args);
      const preview = K.preview ? K.preview(st, pawn, args) : null; // what a yes would bring, as the pawn reckons it
      const title = K.title ? K.title(st, pawn, args) : K.label,
        lapses = K.lapses ? K.lapses(st, pawn, args) : null;
      out.push({
        key: K.key,
        label: K.label,
        title,
        icon: K.icon,
        args,
        prereqs,
        band: bandOf(prereqs, typeof K.standing === 'function' ? K.standing(st, pawn, args) : K.standing),
        preview,
        lapses,
      });
    }
  }
  return out;
}
// The arguments of this module's verbs (sim/commands), declared beside their handlers: rows of src/types.ts's VerbArgs.
declare module '../types.ts' {
  interface VerbArgs {
    choose: { key: string; args?: object };
  }
}
// The verb: the actor takes Decision args.key for args.args. Any pawn, played or not, by the same check: the kind's position, and every
// prerequisite met. The act is the kind's; the record keeps it as the actor's life event.
register('choose', {
  name: 'Take a decision',
  does: 'Take a Decision whose conditions are met.',
  check: (st, c) => {
    const p = Number.isInteger(c.actor) ? st.pawns[c.actor] : null,
      K = c.args ? kindOf(c.args.key) : null;
    if (!p || !p.alive) return `there is no living pawn ${c.actor}`;
    if (!K) return `there is no decision ${c.args && c.args.key}`;
    if (!K.who(st, c.actor)) return `${K.label} is not this pawn's to decide`;
    const unmet = K.prereqs(st, c.actor, c.args.args || {}).filter((x) => !x.met);
    return unmet.length ? `not yet: ${unmet.map((x) => x.k).join(', ')}` : null;
  },
  run: (st, c) => {
    const K = KINDS[c.args.key],
      words = K.take(st, c.actor, c.args.args || {});
    const to = (c.args.args as { to?: unknown } | undefined)?.to; // the one it is taken for, where it names one (its face on the event screen)
    personEvent(st, c.actor, 'decided', words, { reason: K.key, ...(Number.isInteger(to) ? { other: to } : {}) });
    return null;
  },
});

// ---- a head not played (VB-1793; decisions.md section 6): at its household's season review it reads its ready Decisions and, of
// each kind that weighs, takes the option weighed best when it passes DECIDE.take; below, it waits for the next season. A kind with no
// `weigh` keeps its own rule (taken at once by its module). Same verb, same check, same event as the player's. ----
// @tunable DECIDE: take, the least weight (0 to 1, the kind's own scale) at which a head not played takes a Decision
const DECIDE = { take: 0.5 };
VB.counter('decisionsWeighed', 'Options weighed by heads not played at their season review (sim/decisions, VB-1793)');
function reviewDecisions(st: State, pawn: number) {
  const p = Number.isInteger(pawn) ? st.pawns[pawn] : null;
  if (!p || !p.alive || p.control) return 0; // a controller's pawn (the player's) decides through it
  let n = 0;
  for (const K of Object.values(KINDS)) {
    if (!K.weigh || !K.who(st, pawn)) continue;
    let best: object | null = null,
      top = DECIDE.take;
    for (const args of K.options(st, pawn)) {
      if (!K.prereqs(st, pawn, args).every((x) => x.met)) continue;
      VB.count.decisionsWeighed++;
      const w = K.weigh(st, pawn, args);
      if (w >= top) [best, top] = [args, w];
    }
    if (
      best &&
      issue(st, { actor: pawn, verb: 'choose', args: { key: K.key, args: best }, source: 'planner' }) === true
    )
      n++;
  }
  return n;
}
on('seasonJudged', 'sim/decisions', (st: State, d) => {
  if (!d.hh.dissolved && d.hh.holder !== null) reviewDecisions(st, d.hh.holder);
});

const PAGE = [['decisions', 'decisionsOf']] as const;
export { KINDS, DECIDE, declareDecision, kindOf, decisionsOf, bandOf, reviewDecisions, PAGE };

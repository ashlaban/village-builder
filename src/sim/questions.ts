// @sys sim/questions [kernel]: questions with several voices (target-v2 4.5): a body's question asked by kind, settled by the body's procedure
import type { State, OfferSide } from '../types.ts';
import { atLoad, afterLoad, byName } from './registry.ts';
import { issue } from './commands.ts';
// The village fields this module owns, declared beside their code (the shared record is src/types.ts's Village; TypeScript merges them).
declare module '../types.ts' {
  interface Village {
    acts?: { verb: 'gathering' | 'routines' | 'decide'; args: any }[];
  }
}
//   (a vote, or one pawn deciding), with its ballots kept for the year (VB-313)
// @state st.decisionLog[]: {t, body, kind, dim, procedure, current, chosen, support[], need, by}; newest first, the last 30 (VB-313)

// Who acts: a pawn's id; the settlement itself ({settlement}) only for the debug drawer's rally. A household acts through its head and a
// village through its alderman (Kim, 4 Dec 2026, VB-2130).
export type Actor = number | { settlement: number };

// Code, never saved state: kind -> {procedure, evaluate(st, q) -> {support[], need[]}, choose?(st, q, pawn), fallback(st, q)}. The module
// that poses a kind of question registers it at load. A question is plain data: {kind, body (a village id), current (the option in
// force, or null), options (their number), and what its kind's evaluation reads}; `dim` names a custom's question.
// A question: plain data, with what its kind's evaluation reads besides.
export type Question = {
  kind: string;
  body: number;
  current: number | null;
  options: number;
  dim?: number;
  [k: string]: any;
};
export type QuestionKind = {
  procedure: string;
  procedureOf?(st: State, body: number | null): string;
  evaluate(st: State, q: Question): { support: number[]; need: number[] };
  choose?(st: State, q: Question, pawn: number): number | null;
  fallback(st: State, q: Question): number | null;
};
// A procedure's result: the option chosen, the pawn who chose it (null when no pawn did), and the ballots it was settled by.
type Ballot = { chosen: number | null; by: number | null; support: number[]; need: number; settled?: boolean };
type Presider = (st: State, body: number) => number | null;
const KINDS: Record<string, QuestionKind> = {}; // a row a key, declared at load
afterLoad('sim/questions', 0, () => byName(KINDS)); // in the order of the names, never the load order (VB-2123)
function defineKind(kind: string, K: QuestionKind) {
  atLoad();
  if (KINDS[kind]) throw new Error('Duplicate kind of question: ' + kind);
  if (!K || !PROCEDURES[K.procedure] || typeof K.evaluate !== 'function' || typeof K.fallback !== 'function')
    throw new Error(`Question kind ${kind} needs a procedure, an evaluate and a fallback`);
  KINDS[kind] = K;
}
// Who presides over a body: the pawn a tie goes to. No body has one until the alderman (VB-314), which registers its finder here.
let presider: Presider = () => null;
function setPresider(f: Presider) {
  atLoad();
  presider = f;
}
// The body's agent (VB-673): the pawn who carries out what it decided, its presider while at home (not on the road, sim/journeys); null while
// the office is vacant or its holder away, and then the body's act waits. agentWhy: why pawn `actor` may not act for body now, or null.
function agentOf(st: State, body: number) {
  const p = presider(st, body);
  return p !== null && st.agents[p] && st.agents[p].away === undefined ? p : null;
}
function agentWhy(st: State, body: number, actor: Actor | OfferSide) {
  const p = presider(st, body);
  if (p === null) return `village ${body} has no alderman to act for it`;
  if (actor !== p) return `pawn ${actor} is not the alderman of village ${body}`;
  return agentOf(st, body) === null ? `the alderman of village ${body} is away` : null;
}
// @state village.acts: absent, or the acts its meeting decided that wait for its alderman, away when they were decided ([{verb, args}],
//   in order; VB-2130): carried out by him through the verbs when he is back (actsWaiting), `waited` among their args. Written only here;
//   plain data, saved.
// @notstock village.acts: acts to be done, no goods
// A body's act (VB-2130; Kim, 4 Dec 2026: a village acts through its head): its alderman carries out what its meeting decided, through
// the verb, with the village in its args; with him away it waits for him (village.acts). True when done now, 'waits', or why not.
type BodyAct = { verb: 'gathering' | 'routines' | 'decide'; args: Record<string, unknown> };
function actFor(st: State, body: number, act: BodyAct): true | string {
  const p = presider(st, body);
  if (p === null) return `village ${body} has no alderman to act for it`;
  const args = { ...act.args, village: body };
  if (agentOf(st, body) === null) {
    const v = st.villages[body];
    (v.acts || (v.acts = [])).push({ verb: act.verb, args: { ...args, waited: true } });
    return 'waits';
  }
  return issue(st, { actor: p, verb: act.verb, args, source: 'meeting' } as Parameters<typeof issue>[1]);
}
// The acts that waited for village v's alderman, carried out once he is back (a stage of the village's review, sim/routines).
function actsWaiting(st: State, body: number) {
  const v = st.villages[body],
    p = agentOf(st, body);
  if (!v.acts || p === null) return;
  const acts = v.acts;
  v.acts = undefined;
  for (const a of acts)
    issue(st, { actor: p, verb: a.verb, args: a.args, source: 'meeting' } as Parameters<typeof issue>[1]);
}
// The procedure a body settles a kind of question by: its practice of deciding where the kind reads one (procedureOf(st, body): a case,
// by "Who judges a case", VB-315), else the kind's default.
const procedureFor = (st: State, body: number | null, kind: string) =>
  KINDS[kind].procedureOf ? KINDS[kind].procedureOf(st, body) : KINDS[kind].procedure;
// A tie (two options with equal support where one must be chosen) goes to the presiding pawn, else the question's fallback.
function escalate(st: State, q: Question, K: QuestionKind) {
  const p = st ? presider(st, q.body) : null;
  return p !== null && K.choose ? { chosen: K.choose(st, q, p), by: p } : { chosen: K.fallback(st, q), by: null };
}
const PROCEDURES: Record<string, (st: State, q: Question, K: QuestionKind) => Ballot> = {
  // Voices weighted as the kind weighs them: the best supported option y (the first on equal support) displaces the one in force x only
  // where its support passes x's by the margin need[y]; with nothing in force, the best is chosen, and a tie at the top escalates.
  vote(st: State, q: Question, K: QuestionKind): Ballot {
    const { support: S, need } = K.evaluate(st, q),
      x = q.current;
    let y = 0;
    for (let j = 1; j < S.length; j++) if (S[j] > S[y]) y = j;
    if (x === null) {
      for (let j = y + 1; j < S.length; j++) if (S[j] === S[y]) return { ...escalate(st, q, K), support: S, need: 0 };
      return { chosen: y, by: null, support: S, need: 0 };
    }
    if (y === x) return { chosen: x, by: null, support: S, need: 0, settled: true };
    return { chosen: S[y] > S[x] * (1 + need[y]) ? y : x, by: null, support: S, need: need[y] };
  },
  // One pawn decides: the presiding pawn, through the kind's choice; with none, the question's fallback.
  agent(st: State, q: Question, K: QuestionKind): Ballot {
    return { ...escalate(st, q, K), support: [], need: 0 };
  },
};
// Asks q of its body and returns the option chosen. A contested question (an option other than the one in force put to it) keeps its
// ballots in st.decisionLog, where a state is given.
function ask(st: State, q: Question) {
  const K = KINDS[q.kind];
  if (!K) throw new Error('There is no kind of question ' + q.kind);
  const procedure = procedureFor(st, q.body, q.kind),
    r = PROCEDURES[procedure](st, q, K);
  if (st && !r.settled) {
    if (!st.decisionLog) st.decisionLog = [];
    st.decisionLog.unshift({
      t: st.t,
      body: q.body,
      kind: q.kind,
      dim: q.dim === undefined ? null : q.dim,
      procedure,
      current: q.current,
      chosen: r.chosen,
      support: r.support.map((v: number) => Math.round(v * 1000) / 1000),
      need: Math.round(r.need * 1000) / 1000,
      by: r.by,
    });
    if (st.decisionLog.length > LOG) st.decisionLog.length = LOG;
  }
  return r.chosen;
}
const LOG = 30;
// A pawn's voice put beforehand (VB-297; the door of target-v2 4.5): a question that gives a pawn a ballot reads the answer put here under
// the question's key; the player answers for the played pawn (the page checks that). @state st.answers: absent, or {pawn id: {key: option}},
// each kept until its question is put. `answer` returns true or why it cannot be taken; `answered` returns the option kept for the
// pawn and key (and forgets it), or null.
function answer(st: State, pawn: number, key: string, option: number) {
  if (!st.pawns[pawn] || !st.pawns[pawn].alive) return `pawn ${pawn} is not living`;
  if (!Number.isInteger(option) || option < 0) return `${option} is not an option`;
  if (!st.answers) st.answers = {};
  (st.answers[pawn] || (st.answers[pawn] = {}))[key] = option;
  return true;
}
function answered(st: State, pawn: string | number, key: string) {
  const a = st.answers && st.answers[pawn];
  if (!a || a[key] === undefined) return null;
  const o = a[key];
  delete a[key];
  if (!Object.keys(a).length) delete st.answers[pawn];
  return o;
}
export { answer, answered, ask, defineKind, setPresider, procedureFor, agentOf, agentWhy, actFor, actsWaiting, LOG };

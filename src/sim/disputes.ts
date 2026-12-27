// @sys sim/disputes [material]: two or more claims on one tile, settled by the "Disputed claims" custom: each claim's speaker and support, the
import type { Claim, HolderRef, Pawn, State } from '../types.ts';
import { YEAR, CLAIMS } from './rules.ts';
import { kinship, membersOf, voiceOf } from './records.ts';
import { tieOf } from './ties.ts';
import { cultureEnv } from './customs.ts';
import { strength } from './claims.ts';
import { regard } from './regard.ts';
// scores under each rule, the winner, and the grievance of the losers (split from sim/claims, VB-1176)

// @state household.grievance @open: written by aggrieve, below (the rules that would have let its losing claim win, until a game hour)
// @notstock household.grievance: a memory of a lost dispute (the rules that would have won it, until a time; sim/disputes)
// The pawn who speaks for a claim: a pawn's own, a household's holder; a village has none.
const speaker = (st: State, by: HolderRef): number | null =>
  by.type === 'pawn' ? by.id : by.type === 'household' ? st.households[by.id].holder : null;
// Voice-weighted support for each claim at the meeting of village vid: a village's claim has its own voices (meetings of two villages);
// a pawn's or household's has the voices of vid, each weighted by its tie to the speaker (the speaker's own voice counts in full).
function support(st: State, claims: Pick<Claim, 'by'>[], vid: number | null | undefined): number[] {
  const voiced = (sid: number) =>
    membersOf(st, sid)
      .map((p): [Pawn, number] => [p, voiceOf(st, p, cultureEnv(st).settlements[sid]) * regard(p, 'dispute')])
      .filter(([, v]) => v > 0);
  const here = vid === null || vid === undefined ? [] : voiced(vid);
  return claims.map((c) => {
    if (c.by.type === 'village') return voiced(c.by.id).reduce((s, [, v]) => s + v, 0);
    const sp = speaker(st, c.by);
    if (sp === null) return 0;
    return here.reduce((s, [p, v]) => s + v * (p.id === sp ? 1 : Math.min(1, tieOf(st, p.id, sp))), 0);
  });
}
// The score of each claim under a rule, higher wins; ties go to the first claim. ctx: {lastHolder (pawn id or null; no caller
// in play has one yet, so `kin` falls back to the first claim), village (id of the meeting that settles it)}.
type DisputeCtx = { lastHolder?: number | null; village?: number | null };
function scores(st: State, claims: Claim[], rule: string, ctx: DisputeCtx = {}): number[] {
  if (rule === 'strongest') return claims.map((c) => strength(st, c));
  if (rule === 'kin') {
    const memo = new Map<string, number>(),
      last = ctx.lastHolder ?? null;
    return claims.map((c) => {
      const sp = speaker(st, c.by);
      return last === null || sp === null ? 0 : kinship(st, sp, last, memo);
    });
  }
  if (rule === 'meeting') return support(st, claims, ctx.village);
  return claims.map(() => 0); // first: only the order counts
}
// The winning claim of `claims` under the rule (a key of the dispute custom).
function settle(st: State, claims: Claim[], rule: string, ctx: DisputeCtx = {}): Claim {
  const s = scores(st, claims, rule, ctx);
  let best = 0;
  for (let i = 1; i < claims.length; i++)
    if (s[i] > s[best] + 1e-9 || (Math.abs(s[i] - s[best]) <= 1e-9 && claims[i].seq < claims[best].seq)) best = i;
  return claims[best];
}
// The rules under which `claim` would have won: what a loser comes to argue for (self-interest, sim/society).
// The rules scores() knows, in the order of the custom's options (culture's `dispute`; tests/claims.js holds the two alike): named here,
// not read from culture, so the material layer reads nothing of the social one (VB-1176).
const DISPUTE = Object.freeze(['first', 'strongest', 'kin', 'meeting']);
const rulesFor = (st: State, claims: Claim[], claim: Claim, ctx: DisputeCtx = {}) =>
  DISPUTE.filter((r) => settle(st, claims, r, ctx) === claim);
// The households of a losing claim remember the rules that would have let them win, for CLAIMS.grievanceYears: their adults lean that way.
function aggrieve(st: State, claims: Claim[], winner: Claim, ctx: DisputeCtx = {}): void {
  for (const c of claims) {
    if (c === winner || c.by.type !== 'household') continue;
    const hh = st.households[c.by.id],
      rules = rulesFor(st, claims, c, ctx);
    if (!hh.dissolved && rules.length) hh.grievance = { rules, until: st.t + CLAIMS.grievanceYears * YEAR };
  }
}
export { speaker, support, scores, settle, rulesFor, aggrieve, DISPUTE };

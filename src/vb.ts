// @sys vb [kernel]: module namespace and the convention for registering modules
import type { State } from './types.ts';
// ===== Modules =====
// src/<path>.js is an ES module, read as VB['<path>'] by the tests, the tools and the page (src/load.js builds VB). A module imports what
// it needs: import { bfs } from './hex.ts'; the modules run in the order of their imports (VB-2123: src/load.js, written by
// `node tools/modules.js --load`, imports them all), so the imports may form no cycle. Grep `from './hex.ts'` or `'sim/hex'` for users.
// This module: the work counters and the migrations, which the others read as `import * as VB from './vb.ts'`.
// Work measurements only: never part of st or an input to a simulation decision. A module declares each counter at load, beside
// the loop it counts: VB.counter(name, meaning) (VB-1934; `grep -rn "VB.counter('" src`). VB.COUNTERS is the joined list, name to
// meaning, in the order of the names (sim/registry loaded, VB-2123). Loading the modules
// again (tools/q5.js) starts from this file, so the list is made anew.
export const COUNTERS: Record<string, string> = {};
export let count: Record<string, number> = {}; // made anew as each is declared: read it as VB.count, never kept by a module as it loads
export const counter = (name: string, meaning: string) => {
  if (Object.hasOwn(COUNTERS, name)) throw new Error(`counter ${name} declared twice`);
  COUNTERS[name] = meaning;
  count[name] = 0;
  // both kept in the order of the names, never the load order (VB-2123)
  const names = Object.keys(COUNTERS).sort();
  for (const k of names) {
    const meant = COUNTERS[k];
    delete COUNTERS[k];
    COUNTERS[k] = meant;
  }
  count = { ...Object.fromEntries(names.map((k) => [k, count[k]])) }; // copied whole, which the engine counts in fastest
};
export const resetCounts = () => {
  for (const name of Object.keys(COUNTERS)) count[name] = 0;
};
resetCounts();
// What a load fills in a field an older save lacks, or makes again from the land as loaded (VB-1945): the field's owner declares it at
// load, beside its code, VB.migration(at, fn) (`grep -rn "VB.migration(" src`), here since the owners load before sim/saves; sim/saves
// runs fn(st, data) on every load once the derived fields are rebuilt, in the order of `at` (numbers with room between them, never the
// load order). Two at one place are an error.
// fn(st, data): the state loaded and the save it came from (sim/saves load)
type Migration = { at: number; fn: (st: State, data: { seed: number }) => void };
export const MIGRATIONS: Migration[] = [];
export const migration = (at: number, fn: Migration['fn']) => {
  if (MIGRATIONS.some((m) => m.at === at)) throw new Error(`migration at ${at} declared twice`);
  MIGRATIONS.push({ at, fn });
  MIGRATIONS.sort((a, b) => a.at - b.at);
};
// The stages of a body's review (Kim, 10 Dec 2026: the AI's step A, docs/architecture/modules.md, Adding things; one review for every
// body, Kim 14 Dec 2026): what its head (a household's) or its alderman (a village's) does at the review of its plan after sim/plans' own
// part (sim/plans reviewed), each for the bodies `body` names (absent: a household's), each declared at load by the module whose state it
// changes, beside its code, VB.reviewStage({ at, owner, on, note, run }) (`grep -rn "VB.reviewStage(" src`), here since the owners load
// before and after sim/plans. sim/plans runs them in the order of `at` (numbers with room between them, never the load order), each
// only for a review whose `why` (sim/plandays reviewWhy: 'day', 'store', 'window') is one of `on` (absent: every review). Two at one
// place are an error. `node tools/review-stages.js` prints the list; tests/review-stages.js holds its order.
export type ReviewWhy = 'day' | 'store' | 'window' | 'edit';
export type ReviewBody = 'household' | 'village';
// actor: the pawn acting for a village now (its alderman, at home and planned; sim/routines actorFor), or null with none
export type ReviewData = { plan: any; c: any; why: ReviewWhy; actor?: number | null };
export type ReviewStage = {
  at: number;
  owner: string;
  body?: ReviewBody[];
  on?: ReviewWhy[];
  note: string;
  run: (st: State, d: ReviewData) => void;
};
export const REVIEW_STAGES: ReviewStage[] = [];
export const reviewStage = (s: ReviewStage) => {
  if (REVIEW_STAGES.some((x) => x.at === s.at)) throw new Error(`review stage at ${s.at} declared twice (${s.owner})`);
  REVIEW_STAGES.push(s);
  REVIEW_STAGES.sort((a, b) => a.at - b.at);
};
// The stages for review d, in the order of `at`, each where its `body` names d's plan's body and its `on` d's why (sim/plans reviewed;
// the tests).
const ASKS = new Set(['sim/help', 'sim/loans', 'sim/foodbuy']); // TRIAL: what is asked of others waits for 5:00
let waiting: [number, ReviewStage, ReviewData][] = [];
export const runAsks = (st: State, k: number) => {
  const now = waiting.filter((x) => x[0] % 9 === k);
  waiting = waiting.filter((x) => x[0] % 9 !== k);
  for (const [, s, d] of now) if (!st.households[d.plan.holder.id].dissolved) s.run(st, d);
};
export const runReviewStages = (st: State, d: ReviewData) => {
  const night = st.tick % 240 < 50;
  const body: ReviewBody = d.plan && d.plan.holder ? d.plan.holder.type : 'household';
  for (const s of REVIEW_STAGES)
    if (night && body === 'household' && ASKS.has(s.owner) && (!s.on || s.on.includes(d.why))) waiting.push([d.plan.holder.id, s, d]);
    else if ((s.body ? s.body.includes(body) : body === 'household') && (!s.on || s.on.includes(d.why))) s.run(st, d);
};

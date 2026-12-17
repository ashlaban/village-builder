// @sys sim/tasks [kernel]: the registry of task kinds: one declaration a kind, by the module that owns its work, with its place in the order
import type { JobKind, GoalKind } from './kinds.ts';
import { atLoad } from './registry.ts';

// One task kind, one name (Kim, 12 Dec 2026: one task kind instead of job kinds and goal kinds, thread "Review how game systems are
// registered and called"). A kind has as parts, as its work needs:
//   job   one step of work at a site, worked by a pawn (sim/kinds' JobKind: its words, hours, methods, rules, `available`);
//   goal  a task of the plan at a tile, carried through steps that are jobs of other kinds or its own (sim/kinds' GoalKind).
// A kind with both is a task of the plan whose own job is one of its steps (hay, firewood, wood, foundation).
// `order` places the kind in the joined order (numbers with room between them): sim/kinds' KINDS is in this order, and so are the job
// ids of jobs new in the same hour. `ask` places its job's own rule among the rules sim/jobs asks (ASK): each a group and a number
// there (a kind may be asked in two groups: the mending, at a farm and at a village).
export type AskWhere = 'field' | 'farm' | 'farmAfterPlans' | 'village' | 'island';
export type TaskDecl = { order: number; job?: JobKind; goal?: GoalKind; ask?: [AskWhere, number][] };
export type TaskKind = TaskDecl & { name: string; owner: string };
// A rule shared by the kinds a module posts together (it names each job's kind), placed among the rules as a kind's own is.
export type SharedRule = { where: AskWhere; order: number; rule: NonNullable<JobKind['available']>; owner: string };

const TASKS = new Map<string, TaskKind>();
const SHARED: SharedRule[] = [];
// The goal kinds, joined as they are declared: a goal may be declared after sim/kinds has joined the jobs (sim/upgrade's).
const GOALS: Record<string, GoalKind> = {};
let joined = false;

// Declares task kind `name` of module `owner`: refused twice, without a part, or with a job once sim/kinds has joined the jobs.
function task(owner: string, name: string, d: TaskDecl) {
  atLoad();
  if (TASKS.has(name)) throw new Error(`sim/tasks: ${name} declared twice (${TASKS.get(name)!.owner}, ${owner})`);
  if (!d.job && !d.goal) throw new Error(`sim/tasks: ${name} has neither a job nor a goal`);
  if (!Number.isFinite(d.order)) throw new Error(`sim/tasks: ${name} has no order`);
  if (d.job && joined) throw new Error(`sim/tasks: the job ${name} is declared after sim/kinds joined the jobs`);
  if (d.ask && !d.job?.available) throw new Error(`sim/tasks: ${name} is asked but has no available`);
  TASKS.set(name, { ...d, name, owner });
  if (d.goal) GOALS[name] = d.goal;
}
// Each kind of record `kinds` (a module's KINDS), as task(owner, name, {order, job, ask}) with the order and ask of `at`.
// `at`: a kind's order, or [order, ...its asks].
function jobs(
  owner: string,
  kinds: Record<string, JobKind>,
  at: Record<string, number | [number, ...[AskWhere, number][]]>,
) {
  for (const [name, a] of Object.entries(at)) {
    if (!kinds[name]) throw new Error(`sim/tasks: ${owner} has no kind ${name}`);
    const [order, ...ask] = Array.isArray(a) ? a : [a];
    task(owner, name, ask.length ? { order, job: kinds[name], ask } : { order, job: kinds[name] });
  }
}
// The goal kinds of module `owner`: a bare record is the goal part of the module's own job of that name (a task of the plan whose own
// job is one of its steps: hay, wood, firewood); [record, order] a kind that is a goal alone.
function goals(owner: string, at: Record<string, GoalKind | [GoalKind, number]>) {
  for (const [name, a] of Object.entries(at)) {
    if (Array.isArray(a)) {
      task(owner, name, { order: a[1], goal: a[0] });
      continue;
    }
    const t = TASKS.get(name);
    if (!t || t.owner !== owner || t.goal)
      throw new Error(`sim/tasks: ${owner} has no job ${name} of its own to make a goal of`);
    t.goal = a;
    GOALS[name] = a;
  }
}
// Declares a rule shared by several kinds, placed in group `where` at `order`.
function sharedRule(owner: string, where: AskWhere, order: number, rule: SharedRule['rule']) {
  atLoad();
  if (joined) throw new Error(`sim/tasks: ${owner}'s shared rule is declared after sim/kinds joined the jobs`);
  SHARED.push({ where, order, rule, owner });
}
// A kind's `when` (as a calendar row's, sim/clock): whether its rule is asked at all now, read before the rule (the season of its work,
// what the household must hold); its `available` is asked only while it holds, wherever it is asked (the review, the due-queue).
function guard(K: JobKind) {
  const when = K.when,
    available = K.available;
  if (!when || !available) return;
  K.available = (st, holder, at, c, post, f) => {
    if (when(st, holder, c)) available(st, holder, at, c, post, f);
  };
}
// For sim/kinds alone, once, as it joins the jobs: every kind with a job in order, and the rules of each group in order, each
// [kind, rule] (kind null for a shared rule). No job may be declared after.
function joinJobs() {
  if (joined) throw new Error('sim/tasks: the jobs are joined once');
  joined = true;
  // the goal kinds in the order of their kinds, never of their declarations (VB-2123)
  const goals = [...TASKS.values()].filter((t) => t.goal).sort((a, b) => a.order - b.order);
  for (const t of goals) delete GOALS[t.name];
  for (const t of goals) GOALS[t.name] = t.goal!;
  const kinds = [...TASKS.values()].filter((t) => t.job).sort((a, b) => a.order - b.order);
  for (const t of kinds) guard(t.job!);
  const asked: { where: AskWhere; order: number; kind: string | null; rule: SharedRule['rule'] }[] = [
    ...kinds.flatMap((t) =>
      (t.ask || []).map(([where, order]) => ({ where, order, kind: t.name, rule: t.job!.available! })),
    ),
    ...SHARED.map((s) => ({ where: s.where, order: s.order, kind: null, rule: s.rule })),
  ];
  for (const t of kinds)
    if (kinds.some((u) => u !== t && u.order === t.order)) throw new Error(`sim/tasks: two kinds at order ${t.order}`);
  const ask = (where: AskWhere) =>
    asked
      .filter((x) => x.where === where)
      .sort((a, b) => a.order - b.order)
      .map((x) => [x.kind, x.rule] as [string | null, SharedRule['rule']]);
  return {
    kinds: kinds.map((t) => [t.name, t.job!] as [string, JobKind]),
    ask: {
      field: ask('field'),
      farm: ask('farm'),
      farmAfterPlans: ask('farmAfterPlans'),
      village: ask('village'),
      island: ask('island'),
    },
  };
}
// ---- a job kind's record in facets (Kim, 13 Dec 2026: the record read in parts): kind({words, where, work, find, value, rhythm, ends})
// gives the flat record sim/kinds describes field by field, each field in the one facet it belongs to; a field in the wrong facet, or
// in none, is refused at load. The facets:
//   words   what is said of it: name, label, verb, go, back; `of` (st, j): words read from the state (the flat record's `words`)
//   where   where it is done, with what: at, needs, gives (the guide's recipe), per (their amounts a task), spot, anim, places, stages, field, reach
//   work    how it is worked: hours, hands, type, craft, pace, minAge, methods, met, ops, can, rate, together, mind, led, yields,
//           accrues, stock, spills, strayCart, project
//   find    when and where the household finds it: when, available, window, held
//   value   what it is worth: worth (days of survival an hour), urgency (a rule of its own), norm, rank, need
//   rhythm  how it is timed in the day (sim/kinds Rhythm), as it stands
//   ends    what its work does: done, worked, make, draw, strays
const FACETS = {
  words: ['name', 'label', 'verb', 'go', 'back', 'of'],
  where: ['at', 'needs', 'gives', 'per', 'spot', 'anim', 'places', 'stages', 'field', 'reach'],
  work: [
    'hours',
    'hands',
    'type',
    'craft',
    'pace',
    'minAge',
    'methods',
    'met',
    'ops',
    'can',
    'rate',
    'together',
    'mind',
    'led',
    'yields',
    'accrues',
    'stock',
    'spills',
    'strayCart',
    'project',
  ],
  find: ['when', 'available', 'window', 'held'],
  value: ['worth', 'urgency', 'norm', 'rank', 'need', 'loads', 'carried', 'tripMost'],
  ends: ['done', 'worked', 'make', 'draw', 'strays'],
} as const;
type Of<F extends keyof typeof FACETS> = Pick<JobKind, Exclude<(typeof FACETS)[F][number], 'of'> & keyof JobKind>;
export type KindFacets = {
  words: Of<'words'> & { of?: JobKind['words'] };
  where: Of<'where'>;
  work: Of<'work'>;
  find?: Of<'find'>;
  value?: Of<'value'>;
  ends?: Of<'ends'>;
  rhythm?: JobKind['rhythm'];
};
function kind(f: KindFacets): JobKind {
  const out: Record<string, unknown> = {};
  for (const [facet, v] of Object.entries(f)) {
    if (facet === 'rhythm') {
      out.rhythm = v;
      continue;
    }
    const keys: readonly string[] | undefined = FACETS[facet as keyof typeof FACETS];
    if (!keys) throw new Error(`sim/tasks kind: no facet ${facet}`);
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      if (!keys.includes(k)) throw new Error(`sim/tasks kind: ${k} is not of the facet ${facet}`);
      out[k === 'of' ? 'words' : k] = x;
    }
  }
  return out as JobKind;
}
// The declared task kinds, in order, and a module's shared rule by its function's name: for tools and tests.
const taskList = () => [...TASKS.values()].sort((a, b) => a.order - b.order);
function sharedRuleOf(owner: string, name: string) {
  const r = SHARED.find((s) => s.owner === owner && s.rule.name === name);
  if (!r) throw new Error(`sim/tasks: ${owner} declares no shared rule ${name}`);
  return r.rule;
}
export { kind, task, jobs, goals, sharedRule, joinJobs, taskList, sharedRuleOf, GOALS };

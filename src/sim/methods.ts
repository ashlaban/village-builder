// @sys sim/methods [kernel]: the task as a plan (design.md section 7, Plans at four scales; VB-1747): a goal's next leg read from the world. A kind
// declares its methods (KINDS[kind].methods), rows of steps of nine primitives, each step with the facts it needs and the facts it makes,
// read from the world and never kept on the task; `next` takes the rule for a load in hand, then the stray method, then the first method
// that applies, read from its last step to its first. The world is read through a view, the readers its caller gives, so the engine
// holds no domain and no state. Loaded before the kinds' modules, which declare their methods with its rows (`trip`, VB-1749).
import type { State, Job, Pawn, Agent, Household } from '../types.ts';
import type { JobKind } from './kinds.ts';

// A goal, the task a method leads to (sim/doing goalOf): the job's kind, its site, its owner and the job.
export type Goal = { kind: string; at: number; owner: any; amount: number; job: Job };
// ---- the vocabulary (docs/plans/four-scales/README.md, 3.2) ----
// The primitives: what a step does; carrying it out is the caller's (sim/agents, from VB-1775).
const PRIMS = ['go', 'fetch', 'work', 'load', 'haul', 'unload', 'return', 'wait', 'mind'];
// At most three methods a kind, of at most seven steps, and a good's piles read at no more than two places (Nothing searches).
const MAX = { methods: 3, steps: 7, wants: 2 };
// A method as a kind declares it: its steps, and `when` it applies (facts, or the kind's own reading; none: always).
export type MethodDecl = {
  name?: string;
  steps: StepDecl[];
  when?: FactDecl[] | ((st: State, g: Goal, p: Agent, v: MethodView) => boolean) | null;
};
// A fact, declared as data (one key of these):
//   {at: PLACE}: the pawn stands at the place;
//   {carries: GOOD}: it holds a load of the good, the goal's owner's; {carries: null}: its hands are empty;
//   {has: THING}: it holds the thing (the cart, a tool); {free: THING}: one of the goal's owner's is free to fetch;
//   {pile: GOOD, at: PLACE, min}: a pile of the goal's owner's good lies at the place, at least min (1; 'load': a load of the pawn's);
//   {store: GOOD, min}: the goal's owner's store holds at least min of the good (1; 'goal': the goal's amount);
//   {stage: NAME}: the goal's stage is done (its hours lie on the stage, sim/progress);
//   {can: NAME}: the kind's own reading of the world, kind.can[NAME](st, goal, pawn, view) (trees standing);
//   {met: true}: the goal is met, kind.met(st, goal, view);
//   {not: FACT}, {any: [FACT, ...]}; a step's list of facts holds when each holds.
// Any fact may carry `why`, the reason told when it is the one that blocks.
// A step that carries a good says what a load of it is (VB-1820: no kind's fields say it): its `haul` the load drawn (`look`, agent.carry)
// and the leg's words (`words`, sim/agents describe), its `unload` the good's delivery at its place (`deliver(st, j, hh, f, a)`, read
// by sim/doing for a good its kind sets down); a `work` step done indoors says so (`inside`: the pawn works in the house). VB-1821: a
// `load` step says where a load set down at its site goes (`setDown(st, j, a)`: back with the stooks or the cocks it was taken from); a
// `go` step what its hand takes as it sets out (`setOut(st, a, j, teamFree)`, sim/agents start: the water's barrel on a cart) and the
// hours of its trip besides the work (`trip(st, j)`, counted in its hand's day: sim/day, sim/ahead); a `work` step that goes faster with
// a cart in hand says so (`carted`: sim/work's rate).
// A PLACE is 'site' (the goal's `at`), 'store' (the goal's owner's store), 'stray' (the stray pile's place), 'home' (the store of the
// load's owner), 'here' (where the pawn stands), or a name the view reads (view.place: 'cart', where the cart stands).
const AT = 1,
  CARRIES = 2,
  HAS = 3,
  FREE = 4,
  PILE = 5,
  STORE = 6,
  STAGE = 7,
  CAN = 8,
  MET = 9,
  NOT = 10,
  ANY = 11;
const CODE = {
  at: AT,
  carries: CARRIES,
  has: HAS,
  free: FREE,
  pile: PILE,
  store: STORE,
  stage: STAGE,
  can: CAN,
  met: MET,
  not: NOT,
  any: ANY,
};
// What `next` returns besides a step: the goal met, and the steps of the rules before any method.
const DONE = 'done';
// A fact as a kind declares it (data, above), and as compiled: its code, what it names, and its parts (`sub` a not's, `subs` an any's).
type FactDecl = {
  at?: string | null;
  carries?: string | null;
  has?: string;
  free?: string;
  pile?: string;
  min?: number | string;
  store?: string;
  stage?: string;
  can?: string;
  met?: boolean;
  not?: FactDecl;
  any?: FactDecl[];
  why?: string;
};
type Fact = {
  code: number;
  place: string | null;
  good: string | null;
  thing: string | null;
  min: number | string;
  name: string | null;
  sub: Fact | null;
  subs: Fact[];
  why: string;
};
// What a step says of its load or its hand (above); a step as declared, and as compiled, with what `next` returns when it is blocked.
type Deliver = (st: State, j: any, hh: any, f: any, a: Agent) => unknown; // j: the task, as its pile recorded it (sim/doing)
type StepDecl = {
  prim: string;
  at?: string | null;
  good?: string;
  thing?: string;
  op?: string;
  pre?: FactDecl[];
  eff?: FactDecl[];
  look?: string;
  words?: string;
  deliver?: Deliver;
  setDown?: (st: State, j: Job, a: Agent) => unknown;
  setOut?: (st: State, a: Agent, j?: Job, teamFree?: (st: State, hh: Household) => boolean) => unknown;
  trip?: (st: State, j: any) => number; // j: a task, or sim/ahead's reckoning of one
  carted?: boolean;
  inside?: boolean;
  miss?: boolean;
};
// A leg `next` returns is one of three: a step, a stop, a rule's step (each reads as absent what the others hold).
export type Step = Omit<StepDecl, 'pre' | 'eff'> & {
  at: string | null;
  pre: Fact[];
  eff: Fact[];
  stops: Stop[];
  blocked?: undefined;
  rule?: undefined;
};
type Stop = { blocked: string; step: Step | null; fact: Fact | null } & {
  [k in Exclude<keyof Step, 'blocked'>]?: undefined;
};
type Rule = { prim: string; at: string; rule: true; blocked?: undefined } & {
  [k in Exclude<keyof Step, 'prim' | 'at' | 'rule' | 'blocked'>]?: undefined;
};
// What `next` returns as a leg: a step, a stop, or a rule's step.
export type Leg = Step | Rule | Stop;
// A place the view reads: a tile, or none.
type Place = number | null | undefined;
// The view `next` reads the world through (below, "reading the world"; sim/doing's VIEW).
export type MethodView = {
  plans: Record<string, Plan>;
  at(st: State, a: Agent): Place;
  hands(st: State, a: Agent): { good: string | null; n: number; owner: unknown } | null;
  held(st: State, a: Agent): string | null;
  carrying(st: State, g: Goal): boolean;
  has(st: State, a: Agent, thing: string | null): boolean;
  free(st: State, g: Goal, a: Agent, thing: string | null): boolean;
  place(st: State, g: Goal, a: Agent, name: string): Place;
  pile(st: State, at: Place, good: string | null, g: Goal): number;
  store(st: State, owner: unknown, good: string | null): number;
  storeOf(st: State, owner: unknown): Place;
  cap(st: State, a: Agent, good: string | null): number;
  stage(st: State, g: Goal, name: string | null): boolean;
  stray(st: State, g: Goal, good: string | null, x: Place, y: Place): Place;
};
type Plan = ReturnType<typeof plan>;
const RULE: Record<string, Rule> = {
  haul: { prim: 'haul', at: 'home', rule: true }, // a load off its goal, carried to its owner's store
  unload: { prim: 'unload', at: 'home', rule: true }, // and set down in it
  drop: { prim: 'unload', at: 'here', rule: true }, // its owner's store gone: set down where the pawn stands, a pile with title
  return: { prim: 'return', at: 'kept', rule: true }, // a thing held (the cart) taken back to where it is kept, the task over
};

// ---- compiling a kind's methods (at load; a kind with none is not compiled) ----
function describe(f: Fact): string {
  switch (f.code) {
    case AT:
      return `not at the ${f.place}`;
    case CARRIES:
      return f.good === null ? 'hands full' : `no ${f.good} in hand`;
    case HAS:
      return `no ${f.thing} in hand`;
    case FREE:
      return `no ${f.thing} free`;
    case PILE:
      return `no ${f.good} at the ${f.place}`;
    case STORE:
      return `no ${f.good} in the store`;
    case STAGE:
      return `${f.name} not done`;
    case CAN:
      return `cannot ${f.name}`;
    case MET:
      return 'not met';
    case NOT:
      return `not: ${f.sub ? describe(f.sub) : ''}`;
    default:
      return f.subs.map(describe).join(' and ');
  }
}
function fact(d: FactDecl, where: string): Fact {
  const keys = (Object.keys(d) as (keyof FactDecl)[]).filter((k) => k in CODE && !(k === 'at' && 'pile' in d)); // a pile's `at` is its place
  if (keys.length !== 1)
    throw new Error(`sim/methods: ${where}: a fact has one of ${Object.keys(CODE).join(', ')}: ${JSON.stringify(d)}`);
  const code = CODE[keys[0] as keyof typeof CODE],
    f: Fact = { code, place: null, good: null, thing: null, min: 1, name: null, sub: null, subs: [], why: '' };
  if (code === AT) f.place = d.at ?? null;
  else if (code === CARRIES) f.good = d.carries ?? null;
  else if (code === HAS) f.thing = d.has ?? null;
  else if (code === FREE) f.thing = d.free ?? null;
  else if (code === PILE) [f.good, f.place, f.min] = [d.pile ?? null, d.at || 'site', d.min ?? 1];
  else if (code === STORE) [f.good, f.min] = [d.store ?? null, d.min ?? 1];
  else if (code === STAGE) f.name = d.stage ?? null;
  else if (code === CAN) f.name = d.can ?? null;
  else if (code === NOT && d.not) f.sub = fact(d.not, where);
  else if (code === ANY && d.any) f.subs = d.any.map((x) => fact(x, where));
  f.why = d.why || describe(f);
  return f;
}
// Each pile a fact reads, [good, place]: the places where the kind makes or wants a good (a pile elsewhere is a stray).
const piles = (f: Fact): [string | null, string][] =>
  f.code === PILE
    ? [[f.good, f.place ?? 'site']]
    : f.code === NOT && f.sub
      ? piles(f.sub)
      : f.code === ANY
        ? f.subs.flatMap(piles)
        : [];
function step(d: StepDecl, where: string): Step {
  if (!PRIMS.includes(d.prim)) throw new Error(`sim/methods: ${where}: no primitive ${d.prim}`);
  const s: Step = {
    ...d,
    at: d.at || null,
    pre: (d.pre || []).map((x) => fact(x, where)),
    eff: (d.eff || []).map((x) => fact(x, where)),
    stops: [],
  };
  // what `next` returns when this step is the first not done and its precondition j does not hold, made once
  s.stops = s.pre.map((f) => ({ blocked: f.why, step: s, fact: f }));
  return s;
}
// Any of a pile, however little: what the stray pile's finding (view.stray) finds is taken up (VB-1749: a pile under 1 was found and
// never taken, and its goal walked between it and its site)
const ANY_N = 1e-9;
// The stray method (A stray pile): a pile of a good the goal uses, its owner's, lying where its kind neither makes nor wants it, is
// fetched to the owner's store, or to the place the kind's own rows set the good down (`to`: the building site of timber, VB-1812).
// Tried before a kind's own; one row a good.
// A kind that brings its strays on a cart (`strayCart`, the goods left lying, VB-1814) fetches one first where one is free and it pays.
const strayRow = (good: string, to: string | null = 'store', cart = false): StepDecl[] => [
  ...(cart ? [cartStep] : []),
  { prim: 'go', at: 'stray', good, pre: cart ? [cartOrNone] : [], eff: [{ at: 'stray' }] },
  {
    prim: 'load',
    at: 'stray',
    good,
    pre: [{ at: 'stray' }, { carries: null }, { pile: good, at: 'stray', min: ANY_N }],
    eff: [{ carries: good }],
  },
  { prim: 'haul', at: to, good, pre: [{ carries: good }], eff: [{ at: to }] },
  { prim: 'unload', at: to, good, pre: [{ carries: good }, { at: to }], eff: [{ not: { carries: good } }] },
];
// What the rows say of a load of each good (look, words, deliver), from their steps and the strays a kind brings (`{good, ...}`).
const SAID = ['look', 'words', 'deliver', 'setDown'] as const;
type Said = (typeof SAID)[number];
// what the rows say of a good's load
type GoodSays = { [x in Said]?: StepDecl[x] | null };
// A kind's plan: its methods compiled, the goods it uses (what its loads take up, and its `strays`: goods it takes up only where they
// lie stray, VB-1814, each `{good, look, words, deliver}` as a step says them), where it makes or wants them, its stray rows, what its
// rows say of each good's load, and where its loads are set down (`to`: its first unload's place; a kind of strays only, its owner's
// store; null for a kind that carries nothing, VB-1820: sim/ahead's walk home, sim/reasons' woodpile).
function plan(key: string, K: JobKind) {
  const M = K.methods,
    S = (K.strays || []).map((x) => (typeof x === 'string' ? x : x.good));
  if (!M || !Array.isArray(M) || (!M.length && !S.length) || M.length > MAX.methods)
    throw new Error(`sim/methods: ${key}: one to ${MAX.methods} methods`);
  const methods = M.map((m: MethodDecl, i: number) => {
    const where = `${key}, method ${m.name || i}`;
    if (!m.steps || !m.steps.length || m.steps.length > MAX.steps)
      throw new Error(`sim/methods: ${where}: one to ${MAX.steps} steps`);
    // `when`: facts (data), or the kind's own reading, (st, goal, pawn, view) => boolean; none: it always applies
    const facts = Array.isArray(m.when) ? m.when.map((x) => fact(x, where)) : null;
    return {
      name: m.name || String(i),
      when: Array.isArray(m.when) ? null : m.when || null,
      whenFacts: facts,
      steps: m.steps.map((s) => step(s, where)),
    };
  });
  const steps = methods.flatMap((m) => m.steps),
    read = steps.flatMap((s) => [...s.pre, ...s.eff]).flatMap(piles);
  const uses = [...new Set([...S, ...steps.flatMap((s) => (s.prim === 'load' && s.good ? [s.good] : []))])];
  const wants = uses.map((g) => [...new Set(read.filter((x) => x[0] === g).map((x) => x[1]))]);
  for (let i = 0; i < uses.length; i++)
    if (wants[i].length > MAX.wants)
      throw new Error(`sim/methods: ${key}: ${uses[i]} read at more than ${MAX.wants} places`);
  const toOf = (g: string) => (steps.find((s) => s.prim === 'unload' && s.good === g) || { at: 'store' }).at;
  const stray = uses.map((g) => strayRow(g, toOf(g), !!K.strayCart).map((s) => step(s, `${key}, stray ${g}`)));
  const none: Stop = { blocked: 'no method applies', step: null, fact: null };
  const goods: Record<string, GoodSays> = {};
  const said: Pick<StepDecl, 'good' | Said>[] = [
    ...steps,
    ...(K.strays || []).flatMap((x) => (typeof x === 'string' ? [] : [x])),
  ];
  for (const d of said)
    if (d.good && SAID.some((k) => d[k] !== undefined))
      for (const k of SAID)
        if (d[k] !== undefined)
          Object.assign((goods[d.good] ||= { look: null, words: null, deliver: null, setDown: null }), { [k]: d[k] });
  const un = steps.find((s) => s.prim === 'unload'),
    to = un ? un.at : S.length ? 'store' : null;
  return { key, kind: K, methods, uses, wants, stray, none, goods, to };
}
// What kind record K's rows say of the kind at one of their steps (VB-1821: no field of the kind says it): the first step's `key` (a go
// step's `setOut` and `trip`, a work step's `carted`), or null where none says it. Read from the record's methods at its first ask and
// kept with the record: a cache of the rules, not state (a record replaced is read anew).
const SAYS = new WeakMap<JobKind, { [k in keyof StepDecl]?: StepDecl[k] | null }>();
function says<k extends keyof StepDecl>(K: JobKind | null | undefined, key: k): StepDecl[k] | null {
  if (!K || !K.methods) return null;
  let m = SAYS.get(K);
  if (!m) SAYS.set(K, (m = {}));
  if (!(key in m)) {
    m[key] = null;
    for (const x of K.methods) for (const s of x.steps) if (m[key] === null && s[key] !== undefined) m[key] = s[key];
  }
  return m[key] ?? null;
}
// The plans of a table of kinds (sim/kinds' KINDS, or a test's), by key: only the kinds that declare methods.
function compile(kinds: Record<string, JobKind>) {
  const out: Record<string, Plan> = {};
  for (const key in kinds) if (kinds[key] && kinds[key].methods) out[key] = plan(key, kinds[key]);
  return out;
}

// ---- reading the world ----
// The view: the readers the caller gives (the test's world, and from VB-1775 the game's), every one plain reads:
//   plans (compile's), at(st, p) the pawn's place, hands(st, p) its load {good, n, owner} or null, held(st, p) the thing it holds or
//   null, has(st, p, thing), free(st, goal, p, thing), place(st, goal, p, name), pile(st, place, good, goal), store(st, owner, good),
//   storeOf(st, owner) the owner's store's place (null once it is gone), cap(st, p, good) a load of the pawn's, stage(st, goal, name),
//   stray(st, goal, good, a, b) the place of a pile of the goal's owner's good lying at neither place a nor b (indexed by owner, never a
//   scan of all piles), or null.
// Places are compared with ===; a place of the view's (a tile) is a number or a name, never a fresh object.
function where(st: State, name: string, g: Goal, p: Agent, v: MethodView, stray: Place): Place {
  switch (name) {
    case 'site':
      return g.at;
    case 'store':
      return v.storeOf(st, g.owner);
    case 'stray':
      return stray;
    case 'here':
      return v.at(st, p);
    case 'home': {
      const h = v.hands(st, p);
      return h ? v.storeOf(st, h.owner) : null;
    }
    default:
      return v.place(st, g, p, name);
  }
}
const least = (st: State, min: number | string, g: Goal, p: Agent, v: MethodView, good: string | null): number =>
  min === 'load' ? v.cap(st, p, good) : min === 'goal' ? g.amount : Number(min);
function holds(st: State, f: Fact, g: Goal, p: Agent, v: MethodView, K: JobKind, stray: Place): boolean {
  switch (f.code) {
    case AT:
      return v.at(st, p) === where(st, f.place ?? '', g, p, v, stray);
    case CARRIES: {
      const h = v.hands(st, p);
      return f.good === null ? !h : !!h && h.n > 0 && h.good === f.good && h.owner === g.owner;
    }
    case HAS:
      return v.has(st, p, f.thing);
    case FREE:
      return v.free(st, g, p, f.thing);
    case PILE:
      return v.pile(st, where(st, f.place ?? '', g, p, v, stray), f.good, g) >= least(st, f.min, g, p, v, f.good);
    case STORE:
      return v.store(st, g.owner, f.good) >= least(st, f.min, g, p, v, f.good);
    case STAGE:
      return !!v.stage(st, g, f.name);
    case CAN:
      return !!K.can && f.name !== null && !!K.can[f.name](st, g, p, v);
    case MET:
      return !!K.met && !!K.met(st, g, v);
    case NOT:
      return !!f.sub && !holds(st, f.sub, g, p, v, K, stray);
    default:
      for (let i = 0; i < f.subs.length; i++) if (holds(st, f.subs[i], g, p, v, K, stray)) return true;
      return false;
  }
}
function all(st: State, fs: Fact[], g: Goal, p: Agent, v: MethodView, K: JobKind, stray: Place) {
  for (let i = 0; i < fs.length; i++) if (!holds(st, fs[i], g, p, v, K, stray)) return false;
  return true;
}
// A row read backwards (a triangle table): the step nearest the goal whose precondition holds and whose effect does not; every
// effect holding, DONE; else the first step not done, blocked by its first precondition that does not hold.
function scan(
  st: State,
  steps: Step[],
  g: Goal,
  p: Agent,
  v: MethodView,
  K: JobKind,
  stray: Place,
): Step | Stop | typeof DONE {
  for (let i = steps.length - 1; i >= 0; i--) {
    const s = steps[i];
    if (!all(st, s.eff, g, p, v, K, stray) && all(st, s.pre, g, p, v, K, stray)) return s;
  }
  for (let i = 0; i < steps.length; i++) {
    const s = steps[i];
    if (all(st, s.eff, g, p, v, K, stray)) continue;
    for (let j = 0; j < s.pre.length; j++) if (!holds(st, s.pre[j], g, p, v, K, stray)) return s.stops[j];
  }
  return DONE;
}
// The rule for a load in hand (A load in hand): carried to its owner's store and set down there; set down where the pawn stands only
// when that store is gone. A pawn that cannot walk on (death, illness) sets its load down by its caller's act, never asked here.
function carryHome(st: State, p: Agent, v: MethodView, h: { owner: unknown }) {
  const to = v.storeOf(st, h.owner);
  if (to === null || to === undefined) return RULE.drop;
  return v.at(st, p) === to ? RULE.unload : RULE.haul;
}
const uses = (P: Plan, good: string | null) => good !== null && P.uses.indexOf(good) >= 0;
// The pawn's next leg toward goal g (null: no goal, the pawn free): a step of a method or of a rule, DONE, or {blocked, step, fact}.
// Reads only; allocates nothing (the steps and their reasons are made at compile).
function next(st: State, g: Goal | null, p: Agent, v: MethodView) {
  const P = g ? v.plans[g.kind] : null,
    h = v.hands(st, p);
  const met = !!P && !!g && !!P.kind.met && !!P.kind.met(st, g, v);
  // 1. a load off its goal, or the goal met or gone: carried home
  if (h && h.n > 0 && (!P || !g || met || h.owner !== g.owner || !uses(P, h.good))) return carryHome(st, p, v, h);
  if (!P || !g || met) return v.held(st, p) ? RULE.return : DONE;
  const K = P.kind;
  // 2. the stray method, with empty hands
  if (!h || !(h.n > 0))
    for (let i = 0; i < P.uses.length; i++) {
      const w = P.wants[i];
      const at = v.stray(
        st,
        g,
        P.uses[i],
        w.length ? where(st, w[0], g, p, v, null) : null,
        w.length > 1 ? where(st, w[1], g, p, v, null) : null,
      );
      if (at === null || at === undefined) continue;
      const s = scan(st, P.stray[i], g, p, v, K, at);
      if (s !== DONE && !s.blocked) return s;
    }
  // 3. the first method that applies
  for (let i = 0; i < P.methods.length; i++) {
    const m = P.methods[i];
    if (m.when ? !m.when(st, g, p, v) : m.whenFacts && !all(st, m.whenFacts, g, p, v, K, null)) continue;
    const s = scan(st, m.steps, g, p, v, K, null);
    // nothing this method can do with the load it holds: the rule takes it home
    if (s !== DONE && s.blocked && h && h.n > 0) return carryHome(st, p, v, h);
    if (s === DONE) return v.held(st, p) ? RULE.return : DONE;
    return s;
  }
  // a load of the goal's that no method of its own carries (a stray taken up by a kind with none, VB-1814): the rule takes it home
  if (h && h.n > 0) return carryHome(st, p, v, h);
  return P.none;
}
// Where a step returned by `next` goes or is done, for its caller to walk to (the stray pile's place found again).
function placeOf(st: State, s: Leg, g: Goal, p: Agent, v: MethodView) {
  if (!s.at || s.at === 'kept') return null;
  if (s.at !== 'stray') return where(st, s.at, g, p, v, null);
  if (s.good === undefined) return null; // a stray step names its good
  const P = v.plans[g.kind],
    i = P.uses.indexOf(s.good),
    w = P.wants[i];
  return v.stray(
    st,
    g,
    s.good,
    w.length ? where(st, w[0], g, p, v, null) : null,
    w.length > 1 ? where(st, w[1], g, p, v, null) : null,
  );
}

// ---- a trip whose good is made at the work (VB-1749; design.md section 7, The good is made where the work is done) ----
// The kinds that make their good as the work ends (`make`, sim/agents): fishing, hunting, gathering, digging, boiling salt, a basket of
// stone. One row: go to the site, work (the good made into the hand), or take up the owner's pile lying there (a trip cut there before),
// haul it home and set it down in the store. The good is named for the kind (a pile of it lies as the kind, sim/lying), so the stray
// method of the same kind's goal fetches a pile cut elsewhere. The goal is the trip: met once its work is done (`job.made`, counted by
// the work leg and by a trip cut by the day's end that carries its yield home, sim/agents tripHome); the load in hand then goes home by
// the rule for a load in hand. The kind record K is given its methods, `met` and its work's op; o says the load (look, words, deliver).
// @state job.made @open: absent until a trip's work is done (VB-1749), then the trips worked for the task (a kind of `trip`'s goal is met at one)
const tripRow = (good: string, o: Says): StepDecl[] => [
  { prim: 'go', at: 'site', pre: [], eff: [{ at: 'site' }] },
  { prim: 'work', op: 'make', at: 'site', pre: [{ at: 'site' }, { carries: null }], eff: [{ carries: good }] },
  {
    prim: 'load',
    good,
    at: 'site',
    pre: [{ at: 'site' }, { carries: null }, { pile: good, at: 'site', min: ANY_N }],
    eff: [{ carries: good }],
  },
  { prim: 'haul', good, at: 'store', look: o.look, words: o.words, pre: [{ carries: good }], eff: [{ at: 'store' }] },
  {
    prim: 'unload',
    good,
    at: 'store',
    deliver: o.deliver,
    pre: [{ carries: good }, { at: 'store' }],
    eff: [{ not: { carries: good } }],
  },
];
function trip(K: JobKind, good: string, o: Says = {}) {
  // a kind's record, given its methods at load (no state)
  Object.assign(K, {
    methods: [{ name: 'a trip', steps: tripRow(good, o) }],
    met: (st: State, g: Goal) => (g.job.made || 0) > 0,
  });
  K.ops = {
    make: {
      run: (st: State, j: Job, g: Goal, at: number, a: Agent) => {
        a.loadOf = null; // made in the hand: its delivery reads the task
        if (K.make) K.make(st, a, j, 1, st.households[g.owner]);
        j.made = (j.made || 0) + 1;
      },
    },
  };
  return K;
}

// ---- a load taken up or made at the work and carried to a place (VB-1812; design.md section 7, The task as a plan) ----
// The sheaves and the hay from the stooks and cocks of their field and meadow, timber felled for a building site, water drawn, stone
// for the well. One row: a cart fetched first where the kind says it pays (`cart`), go to the site, work (the load into the hand: the
// stooks pitched, the tree felled, the water drawn), or take up the owner's pile lying there, haul it to the place the kind carries to
// (`to`: the owner's store, or a place of the kind's, K.places, as the building site `j.dest`), and set it down there (the kind's
// delivery). The goal is the kind's own end (o.met: the stooks all in, a trip's work done) and no hand of it holding a load: so a
// load in hand goes on by this row to the kind's place, not by the rule for a load in hand to the store. The good is named for the
// kind unless o.good says (the building's timber, which the wood's `timber` is not). o: {op, run(st, j, g, at, a, cap): the load made
// in the hand (cap: the loads its cart or its back holds), met(st, g), source (true: K.can.source reads what the site holds; why),
// to, cart (true: K.can.cartPays), hours, reload (the hours of the work once a load was made: the task's from then on), look, words,
// deliver (what a load is: the steps' of `trip`), setDown, setOut, trip (what its steps say of it, VB-1821: above)}.
const cartOrNone: FactDecl = { any: [{ has: 'cart' }, { not: { free: 'cart' } }, { not: { can: 'cartPays' } }] };
const cartStep: StepDecl = {
  prim: 'fetch',
  thing: 'cart',
  at: 'cart',
  pre: [{ not: { has: 'cart' } }, { free: 'cart' }, { can: 'cartPays' }],
  eff: [cartOrNone],
};
// A load that goes home on a cart says so at its cart's step (`miss`, VB-1810): a hand of it that sets out with none free while one
// would pay carries on its back while more waits, a miss the head counts (sim/doing wanted).
const loadCart = { ...cartStep, miss: true };
// What a load is (`trip`, `bring`); what `carry` and `tend` take (above each).
type Says = { look?: string; words?: string; deliver?: Deliver };
type CarryOpts = Says & {
  good?: string;
  to?: string;
  source?: boolean;
  why?: string;
  cart?: boolean;
  op: string;
  name?: string;
  hours?: number;
  reload?: number;
  led?: boolean;
  setOut?: StepDecl['setOut'];
  setDown?: StepDecl['setDown'];
  trip?: StepDecl['trip'];
  met: (st: State, g: Goal) => unknown;
  run: (st: State, j: Job, g: Goal, at: number, a: Agent, cap: number) => void;
};
type TendOpts = {
  op: string;
  name?: string;
  hours?: number;
  cart?: boolean;
  carted?: boolean;
  run: (st: State, j: Job, g: Goal, at: number, a: Agent) => void;
};
function carry(K: JobKind, key: string, o: CarryOpts) {
  const good = o.good || key,
    to = o.to || 'store',
    src = o.source ? [{ can: 'source', why: o.why || 'nothing to take up' }] : [];
  const steps: StepDecl[] = [
    ...(o.cart ? [loadCart] : []),
    {
      prim: 'go',
      at: 'site',
      ...(o.setOut ? { setOut: o.setOut } : {}),
      ...(o.trip ? { trip: o.trip } : {}),
      pre: o.cart ? [cartOrNone] : [],
      eff: [{ at: 'site' }],
    },
    {
      prim: 'work',
      op: o.op,
      at: 'site',
      pre: [{ at: 'site' }, { carries: null }, ...src],
      eff: [{ carries: good }],
    },
    {
      prim: 'load',
      good,
      at: 'site',
      ...(o.setDown ? { setDown: o.setDown } : {}),
      pre: [{ at: 'site' }, { carries: null }, { pile: good, at: 'site', min: ANY_N }],
      eff: [{ carries: good }],
    },
    { prim: 'haul', good, at: to, look: o.look, words: o.words, pre: [{ carries: good }], eff: [{ at: to }] },
    {
      prim: 'unload',
      good,
      at: to,
      deliver: o.deliver,
      pre: [{ carries: good }, { at: to }],
      eff: [{ not: { carries: good } }],
    },
  ];
  Object.assign(K, {
    methods: [{ name: o.name || 'carried', steps }],
    met: (st: State, g: Goal, v: MethodView) => !!o.met(st, g) && !v.carrying(st, g),
  });
  if (o.led) K.led = true; // animals led: set down off the door, nothing lies and the goal is unmet (sim/doing unload)
  K.ops = {
    [o.op]: {
      hours: o.hours,
      run: (st: State, j: Job, g: Goal, at: number, a: Agent, cap: number) => {
        a.loadOf = null; // made in the hand: its delivery reads the task
        o.run(st, j, g, at, a, cap);
        if ((a.load ?? 0) > 0) {
          a.carry = o.look ?? null;
          j.made = (j.made || 0) + 1;
          if (o.reload) j.hours = o.reload;
        }
      },
    },
  };
  return K;
}
// Work at the site with no load in hand (VB-1812: the manure carted): a cart fetched where one is free and the kind says it pays, go,
// work; met once the work is done (`job.made`), and the cart then taken back by the rule for a thing held. o.carted: the work goes
// faster with the cart in hand (its step says it, VB-1821).
function tend(K: JobKind, o: TendOpts) {
  const steps: StepDecl[] = [
    ...(o.cart ? [cartStep] : []),
    { prim: 'go', at: 'site', pre: o.cart ? [cartOrNone] : [], eff: [{ at: 'site' }] },
    {
      prim: 'work',
      op: o.op,
      at: 'site',
      ...(o.carted ? { carted: true } : {}),
      pre: [{ at: 'site' }],
      eff: [{ met: true }],
    },
  ];
  Object.assign(K, {
    methods: [{ name: o.name || 'tended', steps }],
    met: (st: State, g: Goal) => (g.job.made || 0) > 0,
  });
  K.ops = {
    [o.op]: {
      hours: o.hours,
      run: (st: State, j: Job, g: Goal, at: number, a: Agent) => {
        o.run(st, j, g, at, a);
        j.made = (j.made || 0) + 1;
      },
    },
  };
  return K;
}

// ---- a good left lying with no goal of its own (VB-1814; design.md section 7, A stray pile) ----
// The timber, the grain, the hay and a cart left lying (a plan given up, a carrier fallen on the road, a house moved from its landing):
// no goal of the owner's uses them (the wood's is the timber of its trees, the hay's the cocks of its meadow, while it is mown), so each
// is the stray of a goal of its own, the owner's to bring home: no method but the stray one, met when none of the good lies stray and
// no hand of it carries a load. o: {cart (a cart fetched first where one is free and the pile is more than `back`), back, look, words,
// deliver (what a load is: the steps' of `trip`)}.
function bring(K: JobKind, good: string, o: Says & { cart?: boolean; back?: number } = {}) {
  const lies = (st: State, g: Goal, v: MethodView) => v.stray(st, g, good, null, null);
  Object.assign(K, {
    methods: [],
    strays: [{ good, look: o.look, words: o.words, deliver: o.deliver }],
    strayCart: !!o.cart,
    met: (st: State, g: Goal, v: MethodView) => {
      const at = lies(st, g, v);
      return (at === null || at === undefined) && !v.carrying(st, g);
    },
    can: {
      cartPays: (st: State, g: Goal, p: Pawn, v: MethodView) => {
        const at = lies(st, g, v);
        return at !== null && at !== undefined && v.pile(st, at, good, g) > (o.back ?? 0);
      },
    },
  });
  return K;
}

// ---- work done at the task's site (VB-1750; design.md section 7, The task as a plan) ----
// Every kind with no load to carry and no charge to hold: go to the site (an indoor kind's is its house, where it stands by the door,
// its `spot`), and work there; the work's end is the kind's own (`ends`: sim/agents' complete runs its `done`, or finishes a plot's
// step). Met once its work is done (`job.made`); the hours of a work cut short lie on the posted task, the stage's record (sim/progress),
// for whoever takes it up next. o: {inside (true: worked in the house, VB-1820: the step says it, not the kind)}.
function labour(K: JobKind, o: { setOut?: StepDecl['setOut']; inside?: boolean } = {}) {
  const steps: StepDecl[] = [
    { prim: 'go', at: 'site', ...(o.setOut ? { setOut: o.setOut } : {}), pre: [], eff: [{ at: 'site' }] },
    {
      prim: 'work',
      op: 'labour',
      at: 'site',
      ...(o.inside ? { inside: true } : {}),
      pre: [{ at: 'site' }],
      eff: [{ met: true }],
    },
  ];
  Object.assign(K, { methods: [{ name: 'worked', steps }], met: (st: State, g: Goal) => (g.job.made || 0) > 0 });
  K.ops = {
    labour: {
      ends: true,
      run: (st: State, j: Job) => {
        j.made = (j.made || 0) + 1;
      },
    },
  };
  return K;
}
// ---- a charge held across other legs (design.md section 7, A held charge; VB-1750) ----
// The herd at the side, spinning beside it: a kind that is minded (`mind`) is held by its holder beside its task and its walks, within
// the kind's `reach` of where it stands (sim/attention holds it, the charge's one name); its row is a walk to its site and the minding
// there, which a pawn with nothing in hand sets out for. Its end is the kind's own, when its hours are minded (sim/agents' sideEnded).
function mind(K: JobKind) {
  const steps: StepDecl[] = [
    { prim: 'go', at: 'site', pre: [], eff: [{ at: 'site' }] },
    { prim: 'mind', at: 'site', pre: [{ at: 'site' }], eff: [{ met: true }] },
  ];
  Object.assign(K, {
    methods: [{ name: 'minded', steps }],
    mind: true,
    met: (st: State, g: Goal) => (g.job.made || 0) > 0,
  });
  return K;
}

export { PRIMS, MAX, DONE, RULE, compile, says, next, placeOf, trip, carry, tend, bring, labour, mind };

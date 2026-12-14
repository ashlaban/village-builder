// @sys sim/pastimes [social]: own time (VB-1552; design.md, Work, Own time; target-v2, section 4.5): the table of pastimes (who may choose each,
import type { State, Pawn, Agent, CommandOf, VerbArgs } from '../types.ts';
import type { Cal } from './rules.ts';
import * as VB from '../vb.ts';
import { DAY, WORK, cal } from './rules.ts';
import * as Skills from './skills.ts';
import { CHILD } from './roles.ts';
import { issue, register } from './commands.ts';
import { next as rnd } from './rng.ts';
import { living, age, settlementIdOf, siblingsOf, childrenOf, fullName } from './records.ts';
import { tieOf } from './ties.ts';
import { act } from './traits.ts';
import { atHome, callerRule } from './encounters.ts';
import { companyFor, opinionOf } from './relations.ts';
import { unbound, tileAt, placeOf, travelling } from './pose.ts';
import { goingHome, waiting, waitsTill } from './standing.ts';
import { atLeast, stage } from './ages.ts';
// The agent fields this module owns, declared beside their code (the shared record is src/types.ts's Agent; TypeScript merges them).
declare module '../types.ts' {
  interface Agent {
    pastime?: any;
  }
}
// The pawn fields this module owns, declared beside their code (the shared record is src/types.ts's Pawn; TypeScript merges them).
declare module '../types.ts' {
  interface Pawn {
    sat?: number;
  }
}
//   where it is spent, with whom, what weighs for it, its words for the card), the choice of a pawn the planner found no task (ownTime),
//   the verb `pastime`, which the played pawn has too, and the pawn's pastime (agent.pastime). A pastime is a walk and a wait: it reads
//   no plan, no store and no mood, makes and uses no good, and has only the effects of the encounter it puts the pawn in (sim/encounters)

// @tunable IDLE: how long an idle pawn waits before it looks for work again
// An idle pawn the planner found no work looks again after wait[0] to wait[1] hours (VB-245; Kim, 10 Nov: 2 to 4, from 0.75 to 2). It hears of new
// work meanwhile through the hourly refresh, looks again when its wait ends (a leg in sim/agents' queue, VB-473), and of an occasion by the asking.
// The wait is its pastime's length (VB-1552).
const IDLE = { wait: [4, 8] };
// @tunable PASTIME: what weighs for each pastime in a pawn's own time
// weights: of the pastimes the draw is among (a visit, the green, the fire, play); a visit's times the pawn's sociability (0.5 to 1.5,
// the trait's `seek`) and, as the green's, 1 / (1 + the walk / `walk` map units); the fire's times `winter` in winter, `old` from
// `oldFrom` years and `weak` under `weakUnder` health. play: the ages that play. visit: from this age. yard: one out of doors within this
// many map units of its house is at home for a caller. callers: at most this many are weighed for a visit, and listed for the played pawn.
const PASTIME = {
  weights: { visit: 2, green: 1, fire: 1, play: 2 },
  winter: 3,
  old: 2,
  weak: 2,
  weakUnder: 50,
  walk: 400,
  yard: 60,
  callers: 6,
};
const WINTER = 3; // cal(t).season

const farmOf = (st: State, p: Pawn) =>
  p.household === null ? null : st.farmsteads[st.households[p.household].farmstead];
const villageOf = (st: State, p: Pawn) => {
  const f = farmOf(st, p);
  return f && f.village !== null && f.village !== undefined ? st.villages[f.village] : null;
};
const given = (st: State, id: number) => st.pawns[id].given;
// Free out of doors, as sim/relations' company reads it: whom a pawn may join.
const idles = (st: State, b: Agent) => !b.inside && !b.job && unbound(b) && st.pawns[b.id].alive;
// At home for a caller: in its own house, or standing out of doors within PASTIME.yard of it; not one away or on the road.
function atFarm(st: State, id: number) {
  const b = st.agents[id],
    f = farmOf(st, st.pawns[id]);
  if (!f || travelling(b) || b.away !== undefined) return false;
  if (b.inside) return atHome(st, b);
  return !b.path && Math.hypot(b.x - st.w.hx[f.house], b.y - st.w.hy[f.house]) <= PASTIME.yard;
}
const walkOf = (st: State, a: Agent, tile: number) =>
  1 / (1 + Math.hypot(a.x - st.w.hx[tile], a.y - st.w.hy[tile]) / PASTIME.walk);
// Whether q is one p might call on: a parent, a child, a sibling, or a close friend (pawn.bands, sim/relations: the friends a pawn
// keeps a list of; a friend below that line would be found only by a pass over all it knows).
const near = (st: State, p: Pawn, q: Pawn) =>
  p.father === q.id ||
  p.mother === q.id ||
  q.father === p.id ||
  q.mother === p.id ||
  (p.father !== null && p.father === q.father) ||
  (p.mother !== null && p.mother === q.mother) ||
  (!!p.bands && p.bands.get(q.id) === 1);
// Why pawn p may not call on pawn id now, or null: near kin or a close friend, at home on another farm of p's village.
function callWhy(st: State, p: Pawn, id: number) {
  const q = st.pawns[id];
  if (!q || !q.alive || id === p.id) return `there is no one ${id} to visit`;
  const f = farmOf(st, p),
    g = farmOf(st, q);
  if (!near(st, p, q)) return `${fullName(q)} is neither near kin nor a close friend`;
  if (!f || !g || g === f) return `${fullName(q)} lives on the same farm`;
  if (g.village !== f.village || villageOf(st, p) === null) return `${fullName(q)} lives in another village`;
  return atFarm(st, id) ? null : `${fullName(q)} is not at home`;
}
VB.counter(
  'visitWeighed',
  'Near kin and close friends looked at as ones to call on, in the choice of a pastime (sim/pastimes callers, VB-1552)',
);
// Those pawn p might call on now, into `out` (at most PASTIME.callers): its parents, children and siblings, then its close friends.
function callers(st: State, p: Pawn, out: number[]) {
  out.length = 0;
  const add = (id: number | null) => {
    if (id === null || out.length >= PASTIME.callers || out.includes(id)) return;
    VB.count.visitWeighed++;
    if (callWhy(st, p, id) === null) out.push(id);
  };
  add(p.father);
  add(p.mother);
  for (const id of childrenOf(st, p.id)) add(id);
  for (const id of siblingsOf(st, p.id)) add(id);
  if (p.bands) for (const [id, band] of p.bands) if (band === 1) add(id);
  return out;
}
// Whether pawn p has anyone it might call on in its village, at home or not (sim/voice: a reason to ask leave for a visit): its parents,
// children and siblings, then its close friends, living on another farm of its village; the first such, or null.
function someoneToVisit(st: State, p: Pawn) {
  const f = farmOf(st, p);
  if (!f || villageOf(st, p) === null) return null;
  const there = (id: number | null) => {
    if (id === null || id === undefined) return false;
    const q = st.pawns[id],
      g = q && q.alive ? farmOf(st, q) : null;
    return !!g && g !== f && g.village === f.village;
  };
  if (there(p.father)) return p.father;
  if (there(p.mother)) return p.mother;
  for (const id of childrenOf(st, p.id)) if (there(id)) return id;
  for (const id of siblingsOf(st, p.id)) if (there(id)) return id;
  if (p.bands) for (const [id, band] of p.bands) if (band === 1 && there(id)) return id;
  return null;
}
// How much p would be with q: liking (never one it dislikes) and familiarity, as company weighs it.
const liking = (st: State, p: Pawn, id: number) =>
  Math.max(0, 0.05 + opinionOf(st, p.id, id)) * (1 + Math.min(tieOf(st, p.id, id), 1));

// ---- the table (design.md, Own time). Each pastime: name, the played pawn's word for it; who(st, a, p), why this pawn may not choose
// it, or null; weight(st, a, p, c), what weighs for it in the draw (absent: it is not drawn, see ownTime); partner, when it is spent with
// one pawn named: withWhy(st, a, p, id), why not with that one, or null; at(st, a, p, id), where it is spent: {home: true} (indoors at
// home) or {tile, x, y, spread: [x, y] (the pawn stands within it), farm (the farm called at), errand (a walk no talk breaks off)}, or
// why there is no such place; words(st, a, r), what the card says of pawn a at pastime r (null: the card says what it said). ----
const spot = (st: State, tile: number, spread: number[], dy = 6) => ({
  tile,
  x: st.w.hx[tile],
  y: st.w.hy[tile] + dy,
  spread,
});
// A pastime's place: a spot to stand within (its tile, the point, and the spread it is stood within; the farm called at, and whether
// the walk there is an errand), or {home: true}: indoors at home.
type Spot = { home?: false; tile: number; x: number; y: number; spread: number[]; farm?: number; errand?: boolean };
type Where = Spot | { home: true; farm?: undefined };
// The pawn's pastime as `of` reads it (agent.pastime, @state above): its kind, the pawn it is spent with and the farm (null where none),
// the hour it began and the hour it ends.
type PastimeRecord = { kind: string; with: number | null; farm: number | null; at: number; until: number };
// A pastime's row, as the table's head says.
type Pastime = {
  name: string;
  who: (st: State, a: Agent, p: Pawn) => string | null;
  weight?: (st: State, a: Agent, p: Pawn, c: Cal, list?: number[]) => number;
  partner?: boolean;
  withWhy?: (st: State, a: Agent, p: Pawn, id: number) => string | null;
  at(st: State, a: Agent, p: Pawn, id: number | null): Where; // a method: a partner pastime is always given its partner
  words: (st: State, a: Agent, r: PastimeRecord) => string | null;
};
const PASTIMES: Record<string, Pastime> = {
  // by the herd, for one who holds it at the side (VB-136): it waits within reach of the pasture; always, where it is open
  herd: {
    name: 'Stay by the herd',
    who: (st: State, a) => (a.mind && a.mind.some((c) => c.kind === 'herd') ? null : 'it minds no herd'),
    at: (st: State, a) => {
      const herd = a.mind && a.mind.find((c) => c.kind === 'herd');
      if (!herd) throw new Error(`pawn ${a.id} minds no herd`);
      return spot(st, herd.site, [16, 8], 0);
    },
    words: () => null,
  },
  // company: join one it likes who is also free out of doors in its village (sim/relations companyFor, as built: at SOCIAL.seek by
  // its sociability, tried before the draw)
  company: {
    name: 'Keep company',
    who: (st: State, a, p: Pawn) => (atLeast(st, p, 'youth') ? null : 'children play'),
    partner: true,
    withWhy(st: State, a, p: Pawn, id: number) {
      const b = st.agents[id];
      if (!b || id === a.id || !idles(st, b)) return `pawn ${id} is not free out of doors`;
      const v = settlementIdOf(st, p);
      return v !== null && settlementIdOf(st, st.pawns[id]) === v ? null : `pawn ${id} is not of its village`;
    },
    at(st: State, a, p: Pawn, id: number) {
      const [x, y] = placeOf(st, st.agents[id]); // where it is now, a walker along its leg (VB-473)
      return { tile: tileAt(st, x, y), x, y, spread: [16, 8] };
    },
    words: (st: State, a, r) => {
      if (r.with === null) throw new Error(`a company pastime has no pawn to keep company with`);
      return a.path ? `Walking over to ${given(st, r.with)}` : `Keeping ${given(st, r.with)} company`;
    },
  },
  // a visit: walk to the farm of near kin or a close friend in its village and sit with those at home there
  visit: {
    name: 'Visit',
    who: (st: State, a, p: Pawn) =>
      !atLeast(st, p, 'youth')
        ? 'it is too young to go visiting'
        : villageOf(st, p) === null
          ? 'it has no village'
          : null,
    partner: true,
    withWhy: (st: State, a, p: Pawn, id: number) => callWhy(st, p, id),
    weight: (st: State, a, p: Pawn, c, list) => {
      if (!list) throw new Error(`a visit is weighed with those it may call on, and none is listed`);
      if (!list.length) return 0;
      const f = farmOf(st, st.pawns[list[0]]);
      if (!f) throw new Error(`pawn ${list[0]} lives on no farm to visit`);
      return PASTIME.weights.visit * act(st, a.id, 'sociability', 'seek') * walkOf(st, a, f.house);
    },
    at(st: State, a, p: Pawn, id: number) {
      const g = farmOf(st, st.pawns[id]);
      if (!g) throw new Error(`pawn ${id} lives on no farm to visit`);
      return { ...spot(st, g.house, [12, 6]), farm: g.id, errand: true };
    },
    words: (st, a, r) => {
      if (r.with === null || r.farm === null) throw new Error(`a visit is spent with a pawn at a farm`);
      return `${a.path ? 'Walking to visit' : 'Visiting'} ${given(st, r.with)} at ${st.farmsteads[r.farm].name}`;
    },
  },
  // the green, where the village has one
  green: {
    name: 'Go to the green',
    who: (st: State, a, p: Pawn) =>
      !atLeast(st, p, 'youth') ? 'children play' : (villageOf(st, p) || {}).green ? null : 'its village has no green',
    weight: (st: State, a, p: Pawn) => {
      const v = villageOf(st, p);
      if (!v) throw new Error(`pawn ${p.id} has no village green`);
      return PASTIME.weights.green * walkOf(st, a, v.center);
    },
    at: (st: State, a, p: Pawn) => {
      const v = villageOf(st, p);
      if (!v) throw new Error(`pawn ${p.id} has no village green`);
      return spot(st, v.center, [26, 12]);
    },
    words: (st: State, a) => (a.path ? 'Strolling to the green' : 'On the green'),
  },
  // the fire: at home with its housemates; more in winter, and for the old and the weak. In winter, and for the old and the weak in
  // any season, it is indoors by the fire; else it is the bench by the door, out in the yard, where the yard's stroll was: a village
  // keeps its life out of doors in the light seasons
  fire: {
    name: 'Sit at home',
    who: (st: State, a, p: Pawn) => (farmOf(st, p) && a.away === undefined ? null : 'it is not at home here'),
    weight: (st: State, a, p: Pawn, c) =>
      PASTIME.weights.fire *
      (c.season === WINTER ? PASTIME.winter : 1) *
      (atLeast(st, p, 'old') ? PASTIME.old : 1) *
      (p.health < PASTIME.weakUnder ? PASTIME.weak : 1),
    at: (st: State, a, p: Pawn) => {
      if (cal(st.t).season === WINTER || atLeast(st, p, 'old') || p.health < PASTIME.weakUnder) return { home: true };
      const f = farmOf(st, p);
      if (!f) throw new Error(`pawn ${p.id} lives on no farm to sit at`);
      return { ...spot(st, f.house, [26, 12]), farm: f.id };
    },
    words: (st: State, a, r) =>
      r.farm === null
        ? a.inside && !a.path
          ? 'By the fire'
          : 'Going home to the fire'
        : a.path
          ? 'Strolling home'
          : 'Sitting in the yard',
  },
  // play: children of 7 to 13 with the village's other children, on the green or, where there is none, in their yard
  play: {
    name: 'Go and play',
    who: (st: State, a, p: Pawn) => {
      return stage(st, p) === 'child' && farmOf(st, p) ? null : 'it is not of an age to play';
    },
    weight: () => PASTIME.weights.play,
    at(st: State, a, p: Pawn) {
      const v = villageOf(st, p);
      if (v && v.green) return spot(st, v.center, [26, 12]);
      const f = farmOf(st, p);
      if (!f) throw new Error(`pawn ${p.id} lives on no farm to play at`);
      return { ...spot(st, f.house, [26, 12]), farm: f.id };
    },
    words: (st: State, a, r) =>
      a.path ? 'Running off to play' : r.farm === null ? 'Playing on the green' : 'Playing in the yard',
  },
  // practise: at home, at the craft the pawn is best at (Kim, 14 Dec: a member through its day's list early may practise a craft); not
  // drawn among the others: a member through its list chooses it (sim/day getAhead), its diligence weighing
  practise: {
    name: 'Practise a craft',
    who: (st: State, a, p: Pawn) =>
      !atLeast(st, p, 'youth')
        ? 'children play'
        : !farmOf(st, p)
          ? 'it has no home to practise at'
          : bestCraft(st, p.id)
            ? null
            : 'it has no craft',
    at: () => ({ home: true }),
    words: (st: State, a) => {
      const k = bestCraft(st, a.id);
      return a.path ? 'Going home to practise' : k ? `Practising ${k}` : 'At home';
    },
  },
};
// The craft pawn id is best at (sim/skills level), or null where it has practised none.
function bestCraft(st: State, id: number) {
  let best: string | null = null,
    at = 0;
  for (const k of Skills.SKILLS.crafts) {
    const l = Skills.level(st, id, k);
    if (l > at) [best, at] = [k, l];
  }
  return best;
}
const DRAWN = Object.keys(PASTIMES).filter((k) => PASTIMES[k].weight);

// ---- the pawn's pastime ----
// @state agent.pastime: {kind (a key of PASTIMES), with (the pawn it is spent with, or null), farm (the farm it is spent at, or null),
//   at, until (game hours)} or absent: the latest pastime it chose. It is the pawn's pastime only while `of` says so: nothing clears
//   it, as nothing clears the latest talk. Written only by the verb `pastime`; plain data, saved.
// @state pawn.sat: absent, or the game day the pawn last went visiting or was visited (the pastime `visit`; VB-1555). Written only
//   by the verb `pastime`.
// The pastime pawn id is at now, or null: its wait still runs (the head's call and a talk's end move agent.idleUntil), it has no task
// in hand, it is at no occasion and on no road, and the day is the one it was chosen on (the night ends it); a shorter wait set since
// (sim/standing waitsTill) ends it.
function of(st: State, id: number) {
  const a = st.agents[id],
    r = a && a.pastime;
  if (!r || a.job || a.occasion !== null || travelling(a)) return null;
  // its own wait: a wait set since that ends sooner (a rest abed, a call) is not the pastime's (Kim, 14 Dec: a task begun ends the wait)
  if (!(waiting(st, a) && st.t < r.until && waitsTill(a, r.until)) || Math.floor(st.t / DAY) !== Math.floor(r.at / DAY))
    return null;
  if (!unbound(a) && !(goingHome(a) && r.kind === 'fire')) return null;
  return st.pawns[id].alive ? r : null;
}
// A caller sits with those indoors (VB-1559): one at the pastime `visit`, arrived (its walk over, within PASTIME.yard of the house it
// calls at), is present at the house encounter of the household it called on (sim/encounters). The cheap tests first: the talk hour's
// pass asks it of each pawn out of doors.
callerRule((st: State, a: Agent) => {
  const r = a.pastime;
  if (!r || r.kind !== 'visit' || a.path || r.with === null || of(st, a.id) !== r) return null;
  const q = st.pawns[r.with],
    hh = q.household === null ? null : st.households[q.household];
  if (!hh || hh.farmstead !== r.farm) return null;
  const h = st.farmsteads[r.farm].house;
  return Math.hypot(a.x - st.w.hx[h], a.y - st.w.hy[h]) <= PASTIME.yard ? hh.id : null;
});
// What the card says of a pawn at a pastime, and with whom ("Visiting Karin at Norrgård"), or null.
function line(st: State, id: number) {
  const r = of(st, id);
  return r ? PASTIMES[r.kind].words(st, st.agents[id], r) : null;
}
// Why pawn id may not spend its time at pastime `kind` now (args {with, until}), or null: what holds for any pawn, the planner's
// choice and the played pawn's alike. Free: living, on no road, away at no bed and at no occasion.
function why(st: State, id: number, kind: string, args?: VerbArgs['pastime'] | null) {
  const no = living(st, id);
  if (no) return no;
  const a = st.agents[id],
    p = st.pawns[id],
    P = Object.hasOwn(PASTIMES, kind) ? PASTIMES[kind] : null;
  if (!P) return `there is no pastime ${kind}`;
  if (travelling(a)) return `pawn ${id} is on the road`;
  if (a.occasion !== null) return `pawn ${id} is at an occasion`;
  if (args && args.until !== undefined && !(args.until >= st.t)) return `a pastime until ${args.until}, which is past`;
  const w = args && args.with !== undefined ? args.with : null;
  const who = P.who(st, a, p);
  if (who) return who;
  if (P.partner) {
    if (w === null) return `${kind} is spent with someone`;
    if (!P.withWhy) throw new Error(`pastime ${kind} is spent with a pawn but has no withWhy`);
    const withWhy = P.withWhy(st, a, p, w);
    if (withWhy) return withWhy;
  }
  const where = P.at(st, a, p, w);
  return typeof where === 'string' ? where : null;
}
// The wait, drawn on the stream `work` as the idle wait was (the choice, the one called on and the spot are drawn on `talk`):
// IDLE.wait times 4/3 to 2/3 by diligence (the design's 4 to 2 hours about its 3; TRAITS.acts.diligence.idleWait, VB-520)
const waitOf = (st: State, id: number) =>
  (IDLE.wait[0] + rnd(st.rng.work) * (IDLE.wait[1] - IDLE.wait[0])) * act(st, id, 'diligence', 'idleWait');
// The pastime begins: the walk there (none for one at home already, who sits by its fire), and the wait.
function begin(st: State, c: CommandOf<'pastime'>) {
  const a = st.agents[c.actor],
    p = st.pawns[c.actor],
    P = PASTIMES[c.target],
    w = c.args && c.args.with !== undefined ? c.args.with : null,
    to = P.at(st, a, p, w),
    until = c.args && c.args.until !== undefined ? c.args.until : st.t + waitOf(st, a.id);
  if (to.home === true) {
    if (!atHome(st, a)) issue(st, { actor: a.id, verb: 'goHome', source: c.source });
  } else
    issue(st, {
      actor: a.id,
      verb: 'walkTo',
      target: to.tile,
      args: {
        x: to.x + (rnd(st.rng.talk) - 0.5) * to.spread[0],
        y: to.y + (rnd(st.rng.talk) - 0.5) * to.spread[1],
        near: !to.errand,
      },
      source: c.source,
    });
  issue(st, { actor: a.id, verb: 'idle', args: { until }, source: c.source });
  // a visit made or received (VB-1555: a member asks leave when it has not visited near kin or a close friend for VOICE.days)
  if (c.target === 'visit') {
    if (w === null) throw new Error(`a visit is spent with a pawn, and none is given`);
    p.sat = st.pawns[w].sat = Math.floor(st.t / DAY);
  }
  // the practice counts its hours at once, to the wait's end or the working day's, whichever is first (a call to work cuts it short
  // seldom: the member is through its list)
  if (c.target === 'practise') {
    const k = bestCraft(st, a.id),
      end = Math.floor(st.t / DAY) * DAY + WORK[1];
    if (k) Skills.practise(st, a.id, k, Math.max(0, Math.min(until, end) - st.t));
  }
  a.pastime = {
    kind: c.target,
    with: P.partner ? w : null,
    farm: to.farm === undefined ? null : to.farm,
    at: st.t,
    until,
  };
  return { pastime: c.target, at: st.t };
}
// The arguments of this module's verbs (sim/commands), declared beside their handlers: rows of src/types.ts's VerbArgs.
declare module '../types.ts' {
  interface VerbArgs {
    pastime: { until?: number; with?: number };
  }
}
// pastime(kind, {with, until}): spend the wait at the pastime; pending while it is the pawn's pastime
register('pastime', {
  name: 'Pass the time',
  does: 'Spend free time at a pastime, alone or with another.',
  check: (st: State, c) => why(st, c.actor, c.target, c.args),
  run: begin,
  active: (st: State, c, ref) => {
    const r = of(st, c.actor);
    return !!r && r.kind === c.target && (!ref || r.at === ref.at);
  },
  frees: true,
});

// ---- the choice (it was sim/jobs' idleAbout): a pawn the planner found no task, or a levied member on its own hours that gave none of
// them (sim/day takeDay, VB-1762), has the wait to itself. One who holds a herd at the
// side stays by it; else it may join one it likes who is free (company, at its chance); else it draws among the pastimes open to it
// by their weights, and whom it calls on by its liking, on the stream `talk`. One with nothing open waits where it is. ----
const list: number[] = [],
  wts: number[] = [];
VB.counter(
  'idleStroll',
  'Pawns the planner found no work given their own time by ownTime: a pastime chosen, a route begun for its walk (VB-205, VB-1552)',
);
function ownTime(st: State, a: Agent) {
  VB.count.idleStroll++;
  const p = st.pawns[a.id];
  let kind = null,
    w = null;
  if (PASTIMES.herd.who(st, a, p) === null) kind = 'herd';
  else {
    const mate = st.cenv && PASTIMES.company.who(st, a, p) === null ? companyFor(st, a) : null;
    if (mate) [kind, w] = ['company', mate.id];
  }
  if (!kind) {
    const c = cal(st.t);
    let tot = 0;
    for (let k = 0; k < DRAWN.length; k++) {
      const P = PASTIMES[DRAWN[k]];
      if (P.who(st, a, p) !== null) wts[k] = 0;
      else if (!P.weight) throw new Error(`pastime ${DRAWN[k]} is drawn but has no weight`);
      else if (!P.partner) wts[k] = P.weight(st, a, p, c);
      else wts[k] = st.cenv ? P.weight(st, a, p, c, callers(st, p, list)) : 0;
      tot += wts[k];
    }
    if (tot > 0) {
      let x = rnd(st.rng.talk) * tot,
        k = 0;
      while (k < DRAWN.length - 1 && (x -= wts[k]) > 0) k++;
      kind = DRAWN[k];
    }
    if (kind === 'visit') {
      let sum = 0;
      for (let i = 0; i < list.length; i++) sum += wts[i] = 0.01 + liking(st, p, list[i]);
      let x = rnd(st.rng.talk) * sum,
        i = 0;
      while (i < list.length - 1 && (x -= wts[i]) > 0) i++;
      w = list[i];
    }
  }
  const args = w === null ? null : { with: w };
  if (kind && issue(st, { actor: a.id, verb: 'pastime', target: kind, args, source: 'planner' }) === true) return;
  issue(st, { actor: a.id, verb: 'idle', args: { until: st.t + waitOf(st, a.id) }, source: 'planner' });
}
// A pastime open to a pawn, as options gives it: the kind, the args a verb takes, the card's name and note, and why not (null: it may).
type PastimeOption = { kind: string; args: { with: number } | null; name: string; note: string; why: string | null };
// The pastimes open to pawn id now, for the played pawn's Actions: [{kind, args ({with}, or null), name, note, why (null: it may)}],
// a visit for each it might call on and company for those free out of doors it likes best. Reads only, and draws nothing.
function options(st: State, id: number) {
  const a = st.agents[id],
    p = st.pawns[id],
    out: PastimeOption[] = [];
  if (!a || !p.alive) return out;
  const v = settlementIdOf(st, p);
  for (const kind of Object.keys(PASTIMES)) {
    const P = PASTIMES[kind];
    if (P.who(st, a, p) !== null) continue;
    if (kind === 'visit')
      for (const q of callers(st, p, [])) {
        const f = farmOf(st, st.pawns[q]);
        if (!f) throw new Error(`pawn ${q} lives on no farm to visit`);
        out.push({
          kind,
          args: { with: q },
          name: `Visit ${given(st, q)} at ${f.name}`,
          note: 'You walk there and sit a while with those at home',
          why: why(st, id, kind, { with: q }),
        });
      }
    else if (kind === 'company') {
      const free = [];
      if (v !== null && st.cenv) {
        if (!st.living) throw new Error(`pastimes weigh the living, and the state lists none`);
        for (const q of st.living)
          if (q !== id && idles(st, st.agents[q]) && settlementIdOf(st, st.pawns[q]) === v && liking(st, p, q) > 0)
            free.push(q);
      }
      free.sort((x, y) => liking(st, p, y) - liking(st, p, x) || x - y);
      for (const q of free.slice(0, 3))
        out.push({
          kind,
          args: { with: q },
          name: `Join ${fullName(st.pawns[q])}`,
          note: 'Free out of doors, as you are',
          why: why(st, id, kind, { with: q }),
        });
    } else
      out.push({
        kind,
        args: null,
        name: P.name,
        note:
          kind === 'fire'
            ? 'With your housemates: by the fire in winter, else in the yard'
            : kind === 'herd'
              ? 'Within call of it'
              : 'And see who is there',
        why: why(st, id, kind, null),
      });
  }
  return out;
}
// PAGE: what it gives the page through the Sim facade (src/sim.ts joins the lists, VB-1944)
const X_PAGE = [['pastimeOf', 'of']] as const;
export { IDLE, PASTIME, PASTIMES, ownTime, of, line, why, options, someoneToVisit, X_PAGE as PAGE };

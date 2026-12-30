// @sys sim/faith [social]: the faiths, and what each person and each parish holds of a faith's beliefs: how it is learned, drifts and is taught
import type { State, Pawn, Village } from '../types.ts';
import * as VB from '../vb.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import { on } from './events.ts';
import { drawer } from './rng.ts';
import { fullName, log, membersOf } from './records.ts';
import { AGES } from './ages.ts';
import { YEAR } from './rules.ts';
import { WEIGH } from './attitudes.ts';
import * as Traits from './traits.ts';
// ===== Religion (Kim, 27 and 28 Dec 2026): separate from culture and alike in its working. Everyone belongs to a faith of st.faiths; there is
// one, shared, from the start. A faith has beliefs (BELIEFS), and each person holds each more or less strictly, from 0 to 1: learned from
// its parents, bent by its own character, drawn towards the people it deals with and towards whoever leads its gatherings. The people who
// keep their rites together (a parish: sim/venues parishes) come to a teaching of their own, once a season. Never one of the culture's
// customs (sim/customs). Design: docs/design 10, Religion. =====

// A faith: its name, the faith it parted from, when it began (game hours)
export interface Faith {
  id: number;
  name: string;
  from: number | null;
  since: number;
  by?: number;
}
// What a preacher speaks for (Kim, 30 Dec 2026): a belief held wholly (1) or not at all (0), since a game hour
export interface Cause {
  belief: Belief;
  to: 0 | 1;
  since: number;
}
declare module '../types.ts' {
  interface State {
    faiths?: Faith[];
  }
  interface Pawn {
    faith?: number;
    creed?: number[];
    cause?: Cause;
    taught?: number[];
  }
  interface Village {
    teaching?: number[];
    seat?: number;
    faith?: number;
    apart?: number;
  }
}
// @state st.faiths: the faiths, by id; the shared one from the first season; `by`: the preacher who led its people out, where one did
// @state pawn.cause: what it preaches, or preached once: a person takes up one cause in its life (sim/preaching); absent before
// @state pawn.faith, pawn.creed, pawn.taught: the id of its faith; how strictly it holds each belief now, and as it learned them young (0 to 1, in
//   the order of BELIEFS); absent until its first season, when it holds what its character inclines it to (startOf)
// @state village.teaching, village.seat: what its parish teaches of each belief (as a pawn's creed), and the village where that parish keeps
//   its rites; absent before the first season and for a village without people
// @state village.faith, village.apart: the id of the faith most of its people belong to, absent for the shared one's before its first season;
//   and for how many seasons running its parish has stood far from the rest of its faith (part)
// @notstock st.faiths, pawn.faith, pawn.creed, pawn.cause, pawn.taught: identity, links and membership
// @notstock village.teaching, village.seat, village.faith, village.apart: identity, links and membership

// The beliefs, in the order of the arrays: a new one goes last. `bent`: the trait that inclines a person to hold it strictly. `words`: what a
// parish teaches when it holds it loosely, as all do from the start, and strictly.
const BELIEFS = [
  {
    key: 'alms',
    label: 'Alms',
    bent: 'generosity',
    about: 'The stricter it is held, the more grain a household gives when another asks for food.',
    words: ['Give of your plenty', 'Help those in need', 'Turn nobody in need away'],
  },
  {
    key: 'holydays',
    label: 'Holy days',
    bent: 'piety',
    about: 'The stricter it is held, the more days people leave their work to gather.',
    words: [
      'Work goes on, even at the rites',
      'Work rests for the rites',
      'Work rests for the rites and each week’s evening',
    ],
  },
] as const;
type Belief = (typeof BELIEFS)[number]['key'];
const N = BELIEFS.length,
  AT = Object.fromEntries(BELIEFS.map((b, k) => [b.key, k])) as Record<Belief, number>;
// @tunable FAITH: how beliefs move (all Proposed). `inclined`: how far a character from one end to the other sets what a person holds before anyone
// taught it; `company`, `upbringing`, `character`: the pulls a year towards the people one deals with, what one learned young and one's own
// character (the first two as a custom's: sim/attitudes P); `noise` a root year; `heard`: the share of the way to the leader's belief that
// one who hears it at a gathering moves, times (0.5 + its piety); `child`: the part of a newborn's belief that is its parish's teaching;
// `school`: the pull a year on a child's beliefs, from AGES.child until it is grown, towards the lesson of its parish; `sharpen`: how much
// further from the rest of its faith than its people stand a parish's lesson lies (Kim, 30 Dec 2026: differences grow with each generation).
// `part`: a parish that stands `far` from the rest (the distance over all beliefs) `years` running parts, with `least` grown people at least; `led` years
// are enough where someone preaches what sets it apart. `cause`: for how long a preacher preaches, and the share of the way to its cause that
// one who hears it at a gathering moves, times (0.5 + its piety).
// `strict`: the marks on the teaching between BELIEFS' words, passed by `margin` before the word changes.
const FAITH = {
  inclined: 0.6,
  company: 0.5,
  upbringing: 0.35,
  character: 0.12,
  noise: 0.06,
  heard: 0.02,
  child: 0.3,
  school: 0.25,
  sharpen: 3,
  part: { far: 0.2, years: 3, least: 10, led: 1 },
  cause: { years: 4, pull: 0.06 },
  strict: [0.4, 0.6],
  margin: 0.02,
};
M_sim_eventkinds.eventKinds('sim/faith', {
  teaching: { group: 'custom' }, // a parish has come to teach a belief more or less strictly
  parted: { keep: 'generation', group: 'custom' }, // a parish has parted from its faith, and keeps one of its own
});
const clamp = (x: number) => Math.min(1, Math.max(0, x));
// What pawn id's character alone inclines it to hold of belief k
const startOf = (st: State, id: number, k: number) =>
  clamp(0.5 + FAITH.inclined * (Traits.of(st, id, BELIEFS[k].bent) - 0.5));
// The id of pawn p's faith: the shared one until it is told another.
const faithOf = (p: Pawn) => p.faith ?? 0;
// The id of the faith village v keeps: most of its people's.
const faithAt = (st: State, v: number) => st.villages[v].faith ?? 0;
const creedOf = (st: State, p: Pawn, k: number) => p.creed?.[k] ?? startOf(st, p.id, k);
// How strictly pawn id acts on a belief: the more devout, the more by its parish's teaching and the less by its own mind
function holds(st: State, id: number, belief: Belief, village: number | null) {
  const k = AT[belief],
    own = creedOf(st, st.pawns[id], k),
    taught = village === null ? undefined : st.villages[village].teaching?.[k];
  return taught === undefined ? own : own + Traits.of(st, id, 'piety') * (taught - own);
}
function believe(st: State, p: Pawn) {
  p.faith ??= 0;
  p.creed ??= BELIEFS.map((_, k) => startOf(st, p.id, k));
  p.taught ??= [...p.creed];
  return p.creed;
}
// A child is born into its parents' faith: the more devout one's where they differ
function born(st: State, id: number, mother: number, father: number, village: number | null) {
  const p = st.pawns[id],
    [m, f] = [st.pawns[mother], st.pawns[father]],
    lead = Traits.of(st, father, 'piety') > Traits.of(st, mother, 'piety') ? f : m,
    teaching = village === null ? undefined : st.villages[village].teaching;
  p.faith = faithOf(lead);
  p.creed = BELIEFS.map((_, k) => {
    const home = (creedOf(st, m, k) + creedOf(st, f, k)) / 2;
    return teaching ? home + FAITH.child * (teaching[k] - home) : home;
  });
  p.taught = [...p.creed];
}
// ---- a preacher with a cause (Kim, 30 Dec 2026; who may take one up: sim/preaching) ----
// What pawn p preaches now, or null
const causeOf = (st: State, p: Pawn) =>
  p.alive && p.cause && st.t < p.cause.since + FAITH.cause.years * YEAR ? p.cause : null;
const hadCause = (p: Pawn) => p.cause !== undefined; // now or once
// Pawn id takes up a cause: it holds that belief so from now on
function takeUp(st: State, id: number, belief: Belief, to: 0 | 1) {
  const p = st.pawns[id],
    own = believe(st, p),
    taught = p.taught as number[];
  p.cause = { belief, to, since: st.t };
  own[AT[belief]] = taught[AT[belief]] = to;
}
// Where people have gathered, each preacher among them speaks for its cause to those of its faith
function preach(st: State, there: number[]) {
  for (const by of there) {
    const cause = causeOf(st, st.pawns[by]);
    if (!cause) continue;
    const k = AT[cause.belief];
    for (const id of there) {
      const p = st.pawns[id];
      if (id === by || !p.alive || faithOf(p) !== faithOf(st.pawns[by])) continue;
      const own = believe(st, p);
      own[k] += FAITH.cause.pull * (0.5 + Traits.of(st, id, 'piety')) * (cause.to - own[k]);
    }
  }
}
// Whoever leads a gathering is heard: each listener of its faith moves a little towards what it holds
on('spoke', 'sim/faith', (st: State, { by, heard }) => {
  const lead = st.pawns[by],
    creed = believe(st, lead);
  for (const id of heard) {
    const p = st.pawns[id];
    if (!p.alive || faithOf(p) !== lead.faith) continue;
    const own = believe(st, p),
      pull = FAITH.heard * (0.5 + Traits.of(st, id, 'piety'));
    for (let k = 0; k < N; k++) own[k] += pull * (creed[k] - own[k]);
  }
  preach(st, [by, ...heard]);
});
VB.counter('faithTies', "Ties read for the season's drift of beliefs (sim/faith season)");
// A season's drift of pawn p, from what everyone held as the season began (`was`, by pawn id)
function drift(st: State, p: Pawn, was: (number[] | undefined)[], dt: number, rand: () => number) {
  const own = believe(st, p),
    taught = p.taught as number[],
    young = WEIGH.age(p.age),
    sum = new Array(N).fill(0);
  let w = 0,
    n = 0;
  // @reads pawn.ties: whom it deals with, one look a season in a loop over everyone, as sim/attitudes' nightly one
  p.ties.forEach((w0, j) => {
    n++;
    const q = was[j];
    if (!q) return;
    const t = WEIGH.tie(w0, st.pawns[j]);
    w += t;
    for (let k = 0; k < N; k++) sum[k] += t * q[k];
  });
  VB.count.faithTies += n;
  for (let k = 0; k < N; k++) {
    const x = own[k],
      company = w > 0 ? FAITH.company * young * (sum[k] / w - x) : 0,
      noise = FAITH.noise * Math.sqrt(dt * 3) * (2 * rand() - 1); // even over its width, of the spread of a root year
    own[k] = clamp(
      x + dt * (company + FAITH.upbringing * (taught[k] - x) + FAITH.character * (startOf(st, p.id, k) - x)) + noise,
    );
  }
}
// ---- a parish that parts (Kim, 30 Dec 2026) ----
// The parishes as they were last settled, by seat: their villages, faith, teaching and grown people
interface Parish {
  seat: number;
  villages: Village[];
  faith: number;
  teaching: number[];
  n: number;
}
function settled(st: State) {
  const by = new Map<number, Parish>();
  for (const v of st.villages) {
    if (!v.teaching || v.seat === undefined) continue;
    const n = membersOf(st, v.id).filter((p) => p.alive && p.age >= AGES.youth).length,
      P = by.get(v.seat);
    if (P) {
      P.villages.push(v);
      P.n += n;
    } else by.set(v.seat, { seat: v.seat, villages: [v], faith: faithAt(st, v.seat), teaching: v.teaching, n });
  }
  return [...by.values()].filter((P) => P.n > 0);
}
// The rest of parish P's faith: what its other parishes teach, each by its people, and how many those are; null where there is no other
function restOf(all: Parish[], P: Parish, faith = P.faith) {
  const others = all.filter((Q) => Q !== P && Q.faith === faith),
    n = others.reduce((s, Q) => s + Q.n, 0);
  return n ? { n, teaching: BELIEFS.map((_, k) => others.reduce((s, Q) => s + Q.n * Q.teaching[k], 0) / n) } : null;
}
const distance = (a: number[], b: number[]) => Math.hypot(...a.map((x, k) => x - b[k]));
// What parish P teaches its young: its ways, sharpened by what sets them apart from the rest of its faith, or, where it alone keeps that
// faith, from the one it parted from.
function lessonOf(st: State, all: Parish[], P: Parish) {
  const from = st.faiths?.[P.faith].from ?? null,
    rest = restOf(all, P) ?? (from === null ? null : restOf(all, P, from));
  return rest ? P.teaching.map((x, k) => clamp(x + FAITH.sharpen * (x - rest.teaching[k]))) : P.teaching;
}
// A season of the young: each child from AGES.child until it is grown is drawn towards its parish's lesson. What it holds as it is grown is
// what it learned young.
function school(st: State, all: Parish[], dt: number) {
  const pull = 1 - Math.exp(-FAITH.school * dt);
  for (const P of all) {
    const lesson = lessonOf(st, all, P);
    for (const v of P.villages)
      for (const p of membersOf(st, v.id)) {
        if (!p.alive || p.age < AGES.child || p.age >= AGES.youth || faithOf(p) !== P.faith) continue;
        const own = believe(st, p);
        for (let k = 0; k < N; k++) own[k] += pull * (lesson[k] - own[k]);
        p.taught = [...own];
      }
  }
}
// Who lives among people of another faith takes theirs once what it holds is nearer to their teaching than to its own faith's
function convert(st: State, all: Parish[]) {
  for (const P of all)
    for (const v of P.villages)
      for (const p of membersOf(st, v.id)) {
        if (!p.alive || faithOf(p) === P.faith) continue;
        const old = restOf(all, P, faithOf(p));
        if (!old || !p.creed || distance(p.creed, P.teaching) < distance(p.creed, old.teaching)) p.faith = P.faith;
      }
}
VB.counter('faithParted', 'Parishes that parted from their faith (sim/faith part)');
// The grown people of parish P
const grownOf = (st: State, P: Parish) =>
  P.villages.flatMap((v) => membersOf(st, v.id).filter((p) => p.alive && p.age >= AGES.youth));
// Who of parish P preaches what sets it apart from the rest of its faith, or null
function leaderOf(st: State, P: Parish, rest: number[]) {
  return (
    grownOf(st, P).find((p) => {
      const c = causeOf(st, p);
      if (!c || faithOf(p) !== P.faith) return false;
      const k = AT[c.belief];
      return (c.to - 0.5) * (P.teaching[k] - rest[k]) > 0;
    }) ?? null
  );
}
// Each parish's standing against the rest of its faith, once a season: one that has stood far from it for FAITH.part.years (or `led`, by a
// preacher), and is the smaller part of it, keeps a faith of its own from then on, and everyone of its people with it.
function part(st: State, all: Parish[]) {
  for (const P of all) {
    const rest = restOf(all, P),
      seat = st.villages[P.seat],
      far =
        rest !== null &&
        P.n >= FAITH.part.least &&
        P.n <= rest.n &&
        distance(P.teaching, rest.teaching) >= FAITH.part.far,
      by = far ? leaderOf(st, P, rest.teaching) : null,
      n = far ? (seat.apart ?? 0) + 1 : 0,
      parts = n >= 4 * (by ? FAITH.part.led : FAITH.part.years);
    for (const v of P.villages) v.apart = parts ? 0 : n;
    if (parts) found(st, P, by);
  }
}
function found(st: State, P: Parish, by: Pawn | null) {
  const faiths = st.faiths as Faith[],
    from = faiths[P.faith],
    name = `The way of ${st.villages[P.seat].name}`,
    id = faiths.length;
  faiths.push({ id, name, from: from.id, since: st.t, ...(by ? { by: by.id } : {}) });
  VB.count.faithParted++;
  for (const v of P.villages) {
    v.faith = id;
    for (const p of membersOf(st, v.id)) if (p.alive && faithOf(p) === from.id) p.faith = id;
  }
  const led = by ? `, led by ${fullName(by)}` : '';
  const parted = `The parish of ${st.villages[P.seat].name} has parted from ${lower(from.name)}${led}.`;
  log(st, `${parted} It keeps a faith of its own: ${lower(name)}.`, {
    kind: 'parted',
    village: P.seat,
    ...(by ? { pawn: by.id } : {}),
  });
}
const lower = (name: string) => name[0].toLowerCase() + name.slice(1);
// Most of each village's people decide which faith it keeps; with as many of two, it stays as it was
function keep(st: State) {
  for (const v of st.villages) {
    const n = new Map<number, number>();
    for (const p of membersOf(st, v.id)) if (p.alive) n.set(faithOf(p), (n.get(faithOf(p)) ?? 0) + 1);
    let best = faithAt(st, v.id);
    for (const [f, k] of n) if (k > (n.get(best) ?? 0)) best = f;
    v.faith = best;
  }
}
const stepOf = (x: number) => FAITH.strict.filter((s) => x >= s).length;
// The word for a teaching x where `was` was taught before: changed only once a mark is passed by the margin
function wordAt(x: number, was: number | undefined) {
  const now = stepOf(x),
    old = was === undefined ? now : stepOf(was);
  return now === old || (stepOf(x - FAITH.margin) === now && stepOf(x + FAITH.margin) === now) ? now : old;
}
// As a season begins (sim/clock): every grown person's beliefs drift, and each parish settles what it teaches: the mean of its grown people's,
// each weighed by its piety. seats: by village id, the village where its people keep their rites, or null (sim/venues parishes).
function season(st: State, seats: (number | null)[]) {
  st.faiths ??= [{ id: 0, name: 'The common faith', from: null, since: st.t }];
  if (!st.living) throw new Error('sim/faith: st.living is not built');
  const was: (number[] | undefined)[] = [],
    grown: Pawn[] = [],
    rand = drawer(st.rng.faith);
  for (const id of st.living) {
    const p = st.pawns[id];
    if (p.age < AGES.youth) continue;
    was[id] = [...believe(st, p)];
    grown.push(p);
  }
  for (const p of grown) drift(st, p, was, 0.25, rand);
  school(st, settled(st), 0.25);
  keep(st);
  const by = new Map<number, Village[]>();
  for (const v of st.villages) {
    const seat = seats[v.id] ?? v.id;
    if (by.has(seat)) by.get(seat)?.push(v);
    else by.set(seat, [v]);
  }
  for (const [seat, villages] of by) settle(st, seat, villages);
  part(st, settled(st));
  convert(st, settled(st)); // read anew: a parish may just have parted
}
function settle(st: State, seat: number, villages: Village[]) {
  const sum = new Array(N).fill(0);
  let w = 0;
  for (const v of villages)
    for (const p of membersOf(st, v.id)) {
      if (!p.alive || p.age < AGES.youth || !p.creed) continue;
      const voice = Traits.of(st, p.id, 'piety');
      w += voice;
      for (let k = 0; k < N; k++) sum[k] += voice * p.creed[k];
    }
  if (!(w > 0)) return;
  const old = st.villages[seat].teaching,
    now = sum.map((x, k) => {
      const x1 = x / w,
        o = old?.[k];
      // short of the margin past a mark, it stays on its old side of it
      return o !== undefined && wordAt(x1, o) !== stepOf(x1) ? o : x1;
    });
  for (const v of villages) {
    v.teaching = [...now];
    v.seat = seat;
  }
  if (old)
    BELIEFS.forEach((b, k) => {
      const s = stepOf(now[k]);
      if (s !== stepOf(old[k]))
        log(st, `The parish of ${st.villages[seat].name} now teaches: ${b.words[s].toLowerCase()}.`, {
          kind: 'teaching',
          village: seat,
        });
    });
}
// What the parish of village v teaches, for the page: each belief, its word and how strictly it is held
const teachings = (st: State, v: number) =>
  (st.villages[v].teaching ?? []).map((x, k) => ({
    ...BELIEFS[k],
    x,
    step: stepOf(x),
    word: BELIEFS[k].words[stepOf(x)],
  }));
// How the parish of village v holds a belief, as the place of its word in BELIEFS: the middle one before it has settled any
const taughtAt = (st: State, v: number, belief: Belief) => {
  const x = st.villages[v].teaching?.[AT[belief]];
  return x === undefined ? 1 : stepOf(x);
};
export {
  settled,
  grownOf,
  causeOf,
  hadCause,
  takeUp,
  taughtAt,
  faithOf,
  faithAt,
  BELIEFS,
  FAITH,
  holds,
  born,
  season,
  teachings,
};

// @sys sim/faith [social]: the faiths, and what each person and each parish holds of a faith's beliefs: how it is learned, drifts and is taught
import type { State, Pawn, Village } from '../types.ts';
import * as VB from '../vb.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import { on } from './events.ts';
import { drawer } from './rng.ts';
import { log, membersOf } from './records.ts';
import { AGES } from './ages.ts';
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
}
declare module '../types.ts' {
  interface State {
    faiths?: Faith[];
  }
  interface Pawn {
    faith?: number;
    creed?: number[];
    taught?: number[];
  }
  interface Village {
    teaching?: number[];
    seat?: number;
  }
}
// @state st.faiths: the faiths, by id; the shared one from the first season
// @state pawn.faith, pawn.creed, pawn.taught: the id of its faith; how strictly it holds each belief now, and as it learned them young (0 to 1, in
//   the order of BELIEFS); absent until its first season, when it holds what its character inclines it to (startOf)
// @state village.teaching, village.seat: what its parish teaches of each belief (as a pawn's creed), and the village where that parish keeps
//   its rites; absent before the first season and for a village without people
// @notstock st.faiths, pawn.faith, pawn.creed, pawn.taught, village.teaching, village.seat: identity, links and membership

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
// `strict`: the marks on the teaching between BELIEFS' words, passed by `margin` before the word changes.
const FAITH = {
  inclined: 0.6,
  company: 0.5,
  upbringing: 0.35,
  character: 0.12,
  noise: 0.06,
  heard: 0.02,
  child: 0.3,
  strict: [0.4, 0.6],
  margin: 0.02,
};
M_sim_eventkinds.eventKinds('sim/faith', {
  teaching: { group: 'custom' }, // a parish has come to teach a belief more or less strictly
});
const clamp = (x: number) => Math.min(1, Math.max(0, x));
// What pawn id's character alone inclines it to hold of belief k
const startOf = (st: State, id: number, k: number) =>
  clamp(0.5 + FAITH.inclined * (Traits.of(st, id, BELIEFS[k].bent) - 0.5));
// The id of pawn p's faith: the shared one until it is told another.
const faithOf = (p: Pawn) => p.faith ?? 0;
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
  const by = new Map<number, Village[]>();
  for (const v of st.villages) {
    const seat = seats[v.id] ?? v.id;
    if (by.has(seat)) by.get(seat)?.push(v);
    else by.set(seat, [v]);
  }
  for (const [seat, villages] of by) settle(st, seat, villages);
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
export { taughtAt, faithOf, BELIEFS, FAITH, holds, born, season, teachings };

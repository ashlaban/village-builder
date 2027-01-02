// @sys sim/disease [social]: sicknesses that spread: influenza, dysentery and smallpox, caught in the house, from a neighbour and at gatherings
// Design: Kim, 2 January 2027 ("simple disease modelling, primary concern is that it should be cheap on the cpu"; the three built, switched
// off until turned on). It brings the sickness; the course in bed and the death are sim/deaths' illness. Off (st.disease absent), nothing
// here runs or draws. On, the work is for the sick alone: a game day looks at each one's house-mates and at most one neighbour, and a
// gathering's guests are read only while someone is sick.
import type { State, Pawn } from '../types.ts';
import { YEAR, YEAR_DAYS, DAY, cal } from './rules.ts';
import * as VB from '../vb.ts';
import { next as rnd } from './rng.ts';
import { on } from './events.ts';
import { register } from './commands.ts';
import { fallIll } from './deaths.ts';
import * as Water from './water.ts';

// A sickness: bed, game days in bed (each after a game day up and about, when it spreads too); home, the chance a game day that a sick person
// gives it to each house-mate; meet, to each guest of the same gathering; near, to one neighbour of its village; dies, the share of the sick
// who die, under each age; immune, game years it is not caught again; season, its strength from spring to winter; comes, how often a game
// year it is brought from away, were it in season all year; water, whether good water at the farm halves its spread in the house.
type Sickness = {
  bed: number;
  home: number;
  meet: number;
  near: number;
  dies: [number, number][];
  immune: number;
  season: number[];
  comes: number;
  water?: boolean;
};
// @tunable DISEASE (Proposed, Kim to tune): the chances to catch it and how often it comes are guesses set for outbreaks like those on
//   record (8 islands, 10 game years); smallpox's deaths are of Sweden 1776 to 1800, a tenth of the sick and mostly children
const DISEASE: Record<string, Sickness> = {
  influenza: {
    bed: 1,
    home: 0.35,
    meet: 0.05,
    near: 0.3,
    dies: [
      [1, 0.01],
      [60, 0.001],
      [Infinity, 0.02],
    ],
    immune: 1.5,
    season: [0.3, 0.1, 0.6, 1],
    comes: 1.2,
  },
  dysentery: {
    bed: 3,
    home: 0.2,
    meet: 0.015,
    near: 0.12,
    dies: [
      [5, 0.12],
      [15, 0.04],
      [60, 0.05],
      [Infinity, 0.2],
    ],
    immune: 4,
    season: [0.1, 1, 1, 0],
    comes: 0.15,
    water: true,
  },
  smallpox: {
    bed: 3,
    home: 0.35,
    meet: 0.04,
    near: 0.12,
    dies: [
      [1, 0.25],
      [5, 0.1],
      [15, 0.05],
      [60, 0.1],
      [Infinity, 0.25],
    ],
    immune: 1000,
    season: [1, 1, 1, 1],
    comes: 0.2,
  },
};
// @tunable SPREAD: early, the game days a sick person is up before bed; left, the least a sickness out of season still spreads; water, the share
//   of a water sickness's spread in the house that the best water spares; had, the years in which a person had, on the average, met smallpox
//   when the sicknesses are turned on
const SPREAD = { early: 1, left: 0.15, water: 0.5, had: 8 };
const KINDS = Object.keys(DISEASE);

type Case = { pawn: number; kind: string; bed: number; end: number; dies: boolean; laid: boolean };
declare module '../types.ts' {
  interface State {
    disease?: { cases: Case[] };
  }
  interface Pawn {
    immune?: Record<string, number>;
  }
  interface VerbArgs {
    sicknesses: { on: boolean };
  }
}
// @state st.disease: absent while the sicknesses are off; on, {cases: those who carry one now: pawn, kind (a key of DISEASE), bed and end
//   (the game hours it goes to bed and is over), dies, laid (it has gone to bed)}
// @state pawn.immune: by sickness, the game hour until which it is not caught again; absent before the first
VB.counter(
  'diseaseRead',
  'People looked at for the spread of a sickness, and gatherings’ guests while one is about (sim/disease)',
);

const open = (st: State, id: number, kind: string) => {
  VB.count.diseaseRead++;
  const p = st.pawns[id];
  return p.alive && !(p.immune !== undefined && p.immune[kind] > st.t);
};
function diesOf(st: State, p: Pawn, K: Sickness) {
  const a = (st.t - p.born) / YEAR;
  return (K.dies.find(([under]) => a < under) as [number, number])[1];
}
// Person id catches the sickness `kind`: a case, and immune from now on.
function caught(st: State, id: number, kind: string) {
  const K = DISEASE[kind],
    p = st.pawns[id],
    bed = st.t + SPREAD.early * DAY;
  if (!p.immune) p.immune = {};
  p.immune[kind] = st.t + K.immune * YEAR;
  st.disease!.cases.push({
    pawn: id,
    kind,
    bed,
    end: bed + K.bed * DAY,
    dies: rnd(st.rng.disease) < diesOf(st, p, K),
    laid: false,
  });
}
const pick = <T>(st: State, list: T[]) => list[Math.floor(rnd(st.rng.disease) * list.length)];
// A game day of the sicknesses (sim/clock): what comes from away, then each of the sick goes to bed, gives it on, or is over it.
function diseaseDay(st: State) {
  const season = cal(st.t).season,
    now = st.disease!.cases; // those caught today give nothing on before tomorrow
  st.disease!.cases = [];
  for (const kind of KINDS) {
    const K = DISEASE[kind];
    if (rnd(st.rng.disease) >= (K.comes * K.season[season]) / YEAR_DAYS || !st.living || !st.living.length) continue;
    const id = pick(st, st.living);
    if (open(st, id, kind)) caught(st, id, kind);
  }
  const still: Case[] = [];
  for (const c of now) {
    const p = st.pawns[c.pawn];
    if (!p.alive) continue;
    if (!c.laid && st.t >= c.bed) {
      c.laid = true;
      fallIll(st, p, c.kind, c.end, c.dies);
    }
    if (st.t >= c.end) continue;
    still.push(c);
    give(st, p, c.kind, Math.max(SPREAD.left, DISEASE[c.kind].season[season]));
  }
  st.disease!.cases = still.concat(st.disease!.cases);
}
// Person p, sick of `kind`, gives it on at home and to a neighbour: one drawn for the village, not one draw a neighbour.
function give(st: State, p: Pawn, kind: string, strength: number) {
  if (p.household === null) return;
  const K = DISEASE[kind],
    hh = st.households[p.household],
    clean = K.water ? 1 - (SPREAD.water * (1 - Water.illness(st, p))) / Water.WATER.ill : 1,
    home = K.home * (K.water ? strength * clean : 1);
  for (const id of hh.members)
    if (id !== p.id && open(st, id, kind) && rnd(st.rng.disease) < home) caught(st, id, kind);
  const village = st.farmsteads[hh.farmstead].village;
  if (village === null || rnd(st.rng.disease) >= K.near * strength) return;
  const at = st.farmsteads[pick(st, st.villages[village].farmsteads)].household;
  if (at === null || at === hh.id || !st.households[at].members.length) return;
  const id = pick(st, st.households[at].members);
  if (open(st, id, kind)) caught(st, id, kind);
}
// A gathering is over (sim/occasions): each well guest may have caught what the sick among them carry.
on('gathered', 'sim/disease', (st: State, { present }) => {
  if (st.disease === undefined || !st.disease.cases.length || present.length < 2) return;
  const here = new Set(present),
    sick: Record<string, number> = {};
  for (const c of st.disease.cases) if (here.has(c.pawn)) sick[c.kind] = (sick[c.kind] || 0) + 1;
  for (const kind in sick) {
    const q = 1 - Math.pow(1 - DISEASE[kind].meet, sick[kind]);
    for (const id of present) if (open(st, id, kind) && rnd(st.rng.disease) < q) caught(st, id, kind);
  }
});
// The sicknesses turned on: most grown people have had smallpox already. Turned off, those in bed still run their course.
function turn(st: State, yes: boolean) {
  if (!yes) st.disease = undefined;
  else if (st.disease === undefined) {
    st.disease = { cases: [] };
    for (const id of st.living || []) {
      const p = st.pawns[id];
      if (rnd(st.rng.disease) < 1 - Math.exp(-(st.t - p.born) / YEAR / SPREAD.had))
        p.immune = { ...p.immune, smallpox: st.t + DISEASE.smallpox.immune * YEAR };
    }
  }
}
register('sicknesses', {
  name: 'Sicknesses',
  does: 'Sicknesses that spread are turned on or off.',
  sources: ['debug'],
  check: () => null,
  run: (st: State, c) => turn(st, !!c.args.on),
});
const about = (st: State) => st.disease !== undefined;
export type { Case };
export { DISEASE, SPREAD, about, turn, diseaseDay };

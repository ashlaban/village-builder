// @sys sim/ard [material]: the household's ard, the wooden plough its team of oxen draws: built at home as a small construction, by its own
//   hands or a hired builder, and worn out with the years; the oxen plough only with one. Design: docs/design/08, Tilling power (Kim,
//   2 Jan 2027: spade and ard). Writes household.ard.
import type { JobKind } from './kinds.ts';
import type { State, Household, Farmstead, Job } from '../types.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import { YEAR, SEASON_DAYS, HERD } from './rules.ts';
import { wearOf } from './belongings.ts';
import { tileRand } from './names.ts';
import { log, atFarm } from './records.ts';
import * as Projects from './projects.ts';
import { declareMaking } from './makings.ts';
import { herdsOf, hasTeam, years as age } from './herds.ts';
import { kind, jobs } from './tasks.ts';
import { onTile } from '../world/grid.ts';
declare module '../types.ts' {
  interface Household {
    ard?: Ard;
  }
}
/** An ard: the game hour it was built */
export type Ard = { built: number };

M_sim_eventkinds.eventKinds('sim/ard', {
  ardBuilt: { keep: 'generation' }, // a household's new ard
});

// @tunable ARD (Proposed, 2 Jan 2027): hours, a hand's work on one (beam, sole, stilt and the fitting of them: some two real days);
//   timber, the loads it takes (a third of an ox cart's). How long it lasts is its row of sim/belongings.
const ARD = Object.freeze({ hours: 12, timber: 2 });

// @state household.ard: {built (game hour)}, absent until the household has one; it works whole until its years are out (sim/belongings
//   ard), then the head has another built. The ploughshare on it is the household's tool (sim/toolset). Written only here.
// @notstock household.ard: one thing in use, built or not
const years = () => 1 / wearOf('ard');
const ardEnds = (hh: Household) => (hh.ard ? hh.ard.built + years() * YEAR : -Infinity);
const hasArd = (st: State, hh: Household) => st.t < ardEnds(hh);
// The household ploughs with oxen: it has a team, and an ard for it to draw.
const ploughs = (st: State, hh: Household) => hasArd(st, hh) && hasTeam(st, hh);
// What is left of its years, 0 to 1
const ardLeft = (st: State, hh: Household) => Math.max(0, (ardEnds(hh) - st.t) / (years() * YEAR));
// Whether it keeps a team by the coming spring: its oxen, and its steers grown by then (sim/herds turns them in spring)
function teamBySpring(st: State, hh: Household) {
  const wait = (YEAR - (st.t % YEAR)) / YEAR;
  let n = 0;
  for (const hd of herdsOf(st, hh))
    if (hd.species === 'cattle')
      for (const h of hd.head) if (h.kind === 'ox' || (h.kind === 'steer' && age(st, h) + wait >= HERD.grown)) n++;
  return n >= HERD.team.oxen;
}

// The making: the head weighs it once a year from the winter's start, so that the ard stands ready for the spring, and wants one with a
// team to draw it and none that lasts the coming year out.
function ardWhy(st: State, hh: Household, f: Farmstead) {
  const v = st.villages[f.village];
  if (ardEnds(hh) > st.t + YEAR) return 'the household has an ard';
  if (Projects.underWay(st, hh.id, 'ard')) return 'the household has an ard under way';
  return v.wood.length ? null : `${v.name} has no wood to fell its timber in`;
}
declareMaking('ard', {
  small: true,
  why: ardWhy,
  begin: (st: State, hh: Household, f: Farmstead) => ({
    steps: [{ kind: 'ard', place: f.house, hours: ARD.hours, wood: 0, timber: ARD.timber }],
  }),
  look: {
    from: 3 * SEASON_DAYS,
    want: (st: State, hh: Household, f: Farmstead) => (teamBySpring(st, hh) && !ardWhy(st, hh, f) ? {} : null),
  },
});
function ardBuilt(st: State, j: Job, hh: Household) {
  const f = st.farmsteads[hh.farmstead];
  hh.ard = { built: st.t };
  log(st, `${f.name} has built an ard.`, { kind: 'ardBuilt', ...atFarm(f) });
}
// The ard goes with the team that draws it, to a household that has none (sim/droving passHerds).
function passArd(st: State, from: number, to: number) {
  const old = st.households[from],
    hh = st.households[to];
  if (ardEnds(old) > ardEnds(hh)) hh.ard = old.ard;
  old.ard = undefined;
}
// The ards a scenario's households start with: one where there is a team to draw it, of an age of its own (no draw of the random order).
function seedArds(st: State) {
  for (const id of st.liveHouseholds ?? []) {
    const hh = st.households[id];
    if (hasTeam(st, hh)) hh.ard = { built: st.t - Math.floor(tileRand(hh.id, 0xa7d)() * (years() - 2)) * YEAR };
  }
}
// The ard as the page's stores list shows it: {has, left (of its years), team (whether there are oxen to draw it),
// can (one may be begun now), underWay, and what one takes: timber, hours}
function ardView(st: State, hhId: number) {
  const hh = st.households[hhId];
  return {
    has: hasArd(st, hh),
    left: ardLeft(st, hh),
    team: hasTeam(st, hh),
    can: hh.farmstead !== null && ardWhy(st, hh, st.farmsteads[hh.farmstead]) === null,
    underWay: !!Projects.underWay(st, hh.id, 'ard'),
    timber: ARD.timber,
    hours: ARD.hours,
  };
}
const KINDS: Record<string, JobKind> = {
  ard: kind({
    words: {
      verb: 'Building an ard',
      go: 'Going to build the ard',
      name: 'Build an ard',
      label: 'Ard',
    },
    where: {
      at: ['farm'],
      needs: ['timber'],
      gives: ['ard'],
      anim: 'mallet',
      spot: onTile('ard'),
    },
    work: {
      hours: ARD.hours,
      hands: 1,
      type: 'wood',
      craft: 'building', // a builder's work, as a cart: its own hands, or the best builder in reach (sim/builders)
      project: true,
    },
    ends: {
      done: (st: State, j, hh: Household) => Projects.stepEnds(st, j, hh, ardBuilt),
    },
  }),
};
jobs('sim/ard', KINDS, { ard: 645 });
const X_PAGE = ['ardView'] as const;
export { X_PAGE as PAGE, KINDS, ARD, hasArd, ploughs, ardLeft, passArd, seedArds, ardView };

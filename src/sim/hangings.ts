// @sys sim/hangings [material]: embroidered coverlets and wall hangings (VB-2280): a ground woven at the loom and stitched in wool over some
// winters, by the household's own hands or to order; what each grade of workmanship shows, and how they wear.
// Design: design.md, Goods, production and animals (Embroidered hangings). Kim, 27 Dec 2026: fairly dear, worth it for the standing; the
// pieces differ by their quality; shared out among the children when the head dies.
import type { JobKind } from './kinds.ts';
import type { Household, State, Job, Farmstead } from '../types.ts';
import type { Cal } from './rules.ts';
import { YEAR, YEAR_DAYS, SEASON_DAYS } from './rules.ts';
import * as VB from '../vb.ts';
import { onTile } from '../world/grid.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import * as M_sim_methods from './methods.ts';
import * as Rules from './registry.ts';
import * as Goods from './goods.ts';
import * as Stores from './stores.ts';
import * as Targets from './targets.ts';
import * as Finery from './finery.ts';
import * as Norms from './norms.ts';
import * as Dress from './dress.ts';
import * as Textile from './textile.ts';
import * as Workmanship from './workmanship.ts';
import { next as rnd } from './rng.ts';
import { atFarm, log } from './records.ts';
import { kind, jobs } from './tasks.ts';

// @tunable HANGING (VB-2280; Proposed): a piece of some 3 square metres, of `ground` hanks woven at the loom and `thread` hanks stitched in
//   (four fleeces in all); stints, the sittings it takes, of `hours` each, the weaving of the ground (12 hours, as a length of cloth's) in
//   the first: 360 game hours, some 1,550 real ones (the Great Tapestry of Scotland: about 500 a square metre), and its spinning 96
//   beside; hands, those who stitch at once; life, game hours a sound one lasts on average, times its grade's
//   (sim/workmanship WORKMANSHIP.life); urgency, its weight in a bid, under the spinning's and the weaving's.
const HANGING = { ground: 8, thread: 8, stints: 36, hours: 10, hands: 2, life: 60 * YEAR, urgency: 0.4 };
const GOOD = 'hanging';
const HANKS = HANGING.ground + HANGING.thread;
// What a piece of each grade (sim/workmanship) shows: the finer the hand, the more it dares
const MOTIFS: readonly string[] = Object.freeze([
  'a crooked border',
  'a border of knots',
  'birds and trees',
  'riders and ships',
  'a whole saga',
]);
declare module '../types.ts' {
  interface Household {
    stitching?: { done: number; skill: number; order: boolean };
    hangingsDue?: { grade: number; to: number; made: number }[];
  }
}
// @state household.stitching: the hanging under way, {done (stints stitched), skill (the summed skill of those who stitched them), order
//   (begun for one that ordered it)}, absent while none is. Its yarn is in it. Written only here.
// @notstock household.stitching: work under way; the yarn left the store as it was stitched in
// @state household.hangingsDue: the pieces stitched to order, {grade, to (the household that ordered it), made (the hour of its order)}: each
//   waits for its buyer while that order is open, and is the household's own if it lapses; those no longer waiting are dropped as the next
//   is finished. Written only here.
// @notstock household.hangingsDue: which pieces wait, no quantity of a good
Goods.declareGood({
  id: GOOD,
  kind: GOOD,
  whole: true,
  class: 'wares',
  unit: 'hanging',
  quantum: 1,
  lump: 'roll',
  rations: 0,
  weight: 4,
  perish: null,
  keeping: false,
}); // kept by grade; no keeping good: it is not taken in passing at the fair, only by one that wants it
M_sim_eventkinds.eventKinds('sim/hangings', {
  hangingMade: {}, // a hanging finished
  hangingWorn: {}, // one gone to moths and age
});
VB.counter('hangingsMade', 'Hangings finished (sim/hangings, VB-2280)');
VB.counter('hangingsWorn', 'Hangings worn out, drawn once a season a household that holds some (sim/hangings)');
const heldOf = (hh: Household) => Stores.heldOf(hh, GOOD);
const price = () => Norms.norm('worth', GOOD);
const gradeWorth = (g: number) => Norms.norm('workmanship', g);
// @reads plan.placed: as sim/asks placedOf gives it, whose module is loaded after this one
const placed = (st: State, hh: Household): number => st.plans?.households.get(hh.id)?.placed?.goods[GOOD] || 0;
// The pieces stitched to order that wait for their buyers: held, and their orders still open
// @reads st.asks, agent.maker: the open orders and whom each is ordered from (sim/asks, loaded after this module)
const waiting = (st: State, hh: Household) =>
  (hh.hangingsDue || []).filter(
    (d) =>
      Stores.gradeHeld(hh, GOOD, d.grade) > 0 &&
      (st.asks?.open[GOOD] || []).some((a) => a.maker === hh.id && a.household === d.to && a.made === d.made),
  );
// The hangings of hh that are its own: not held for a buyer, nor waiting for one
const ownOf = (st: State, hh: Household) => {
  const n = heldOf(hh);
  return n && Math.max(0, n - Targets.heldFor(st, hh, GOOD) - waiting(st, hh).length);
};
// Those by grade
const ownGrades = (st: State, hh: Household) => {
  const by = Stores.gradesOf(hh, GOOD),
    due = by ? waiting(st, hh) : [];
  return [0, 1, 2, 3, 4].map((g) =>
    by ? Math.max(0, by[g] - Targets.heldFor(st, hh, GOOD, g) - due.filter((d) => d.grade === g).length) : 0,
  );
};
// What hh's own hangings are worth, in rations by custom: each by its grade
function ownWorth(st: State, hh: Household) {
  const by = Stores.gradesOf(hh, GOOD),
    n = by ? heldOf(hh) : 0;
  if (!by || !n) return 0;
  let worth = 0;
  for (let g = 0; g < by.length; g++) worth += by[g] * gradeWorth(g);
  return (worth * price() * ownOf(st, hh)) / n;
}
Finery.treasure({ id: GOOD, worth: ownWorth });
// Whether household hh has a hanging ordered
// @reads st.asks, agent.maker: as `waiting`
const ordered = (st: State, hh: Household) =>
  (st.asks?.open[GOOD] || []).some((a) => a.household === hh.id && a.maker !== null);
// Whether hh's head wants one more hanging of its own: with grain for years (sim/finery wellOff), none at home due new clothes, and worth
// its price to it. One ordered or under way is wanted on while the grain holds out.
function wantsMore(st: State, hh: Household) {
  if (hh.stitching) return !hh.stitching.order;
  if (placed(st, hh) > 0) return false; // it stitches for others first
  if (ordered(st, hh)) return Finery.wellOff(st, hh, true);
  if (!Finery.wellOff(st, hh)) return false;
  if (Finery.treasureWorth(st, hh, price()) <= price()) return false;
  return !hh.members.some((id) => st.pawns[id].alive && Dress.due(st, st.pawns[id], 0));
}
// The hanks hh's neighbours in the village lack for their dress: the wool they ask for that nobody has taken on
// @reads st.asks, agent.maker: as `ordered`
function neighboursLack(st: State, hh: Household) {
  const villageOf = (h: Household) => (h.farmstead === null ? null : st.farmsteads[h.farmstead].village),
    village = villageOf(hh);
  let fleeces = 0;
  for (const a of st.asks?.open.wool || [])
    if (a.maker === null && a.household !== hh.id && villageOf(st.households[a.household]) === village) fleeces += a.n;
  return fleeces * Textile.TEXTILE.hanks;
}
// ---- who makes one ----
// Whether household hh can take one on: one under way or waiting for its buyer, or its loom, a weaver, and wool beyond its own
// people's dress and what its neighbours lack
const makes = (st: State, hh: Household) =>
  !!hh.stitching || waiting(st, hh).length > 0 || Textile.hasYarnFor(st, hh, HANKS + neighboursLack(st, hh));
// The hangings it holds and means to hold: to begin one, fewer than its target, and none ordered for itself
const mayBegin = (st: State, hh: Household) =>
  !hh.stitching &&
  heldOf(hh) < Targets.target(st, hh, GOOD) &&
  (placed(st, hh) > 0 || !ordered(st, hh)) &&
  makes(st, hh);
// The hanks stint `done` takes: the ground's in the first, then the thread's, one at a time over the first stints
const every = Math.floor((HANGING.stints - 1) / HANGING.thread);
const hanksFor = (done: number) =>
  done === 0 ? HANGING.ground : done % every === 0 && done / every <= HANGING.thread ? 1 : 0;
function hanksLeft(done: number) {
  let n = 0;
  for (let i = done; i < HANGING.stints; i++) n += hanksFor(i);
  return n;
}
// The hanks it has still to take, kept from the loom and asked of the wool (sim/textile)
Textile.alsoTakes((st: State, hh: Household) =>
  hh.stitching ? hanksLeft(hh.stitching.done) : mayBegin(st, hh) ? HANKS : 0,
);
Targets.made({
  good: GOOD,
  unit: 'hanging',
  whole: true,
  need: (st: State, hh: Household) => ownOf(st, hh) + (wantsMore(st, hh) ? 1 : 0),
  most: (st: State, hh: Household, f: Farmstead | null) => (f && makes(st, hh) ? 1 : 0), // one at a time, over some winters
  held: (st: State, hh: Household) => heldOf(hh),
  skilled: Textile.weaverOf,
  gradeWorth,
  madeFor: (st: State, hh: Household, to: Household) => waiting(st, hh).find((d) => d.to === to.id)?.grade ?? null,
  anyDay: true,
  years: 4,
  wish: () => true, // a wall is a wall without
  spare: {
    kind: 'stitch', // the one under way; the spinning is the yarn's
    hours: (st: State, hh: Household, lack: number) =>
      lack > 0 && (hh.stitching || mayBegin(st, hh)) ? (HANGING.stints - (hh.stitching?.done || 0)) * HANGING.hours : 0,
  },
});
Rules.contribute({
  rule: 'need',
  source: 'sim/hangings',
  key: GOOD,
  label: 'A hanging, for standing',
  tunables: ['TREASURE.of', 'TREASURE.worth', 'TREASURE.keeps', 'FINERY.pride'],
  value: Targets.lackWorth(GOOD, heldOf, (st: State, hh: Household) => Finery.treasureWorth(st, hh, price())),
});
// ---- the work ----
// A stint done by pawn `by` of household hh: its yarn stitched in and, at the last, the hanging in the store, of the grade the mean skill
// of all who stitched it draws. Nothing where the yarn has gone meanwhile, or is wanted for its people's clothes.
function stitched(st: State, hh: Household, by: number | null) {
  const S = hh.stitching,
    takes = hanksFor(S ? S.done : 0);
  if ((takes && !Textile.canSpareYarn(st, hh, takes)) || (!S && !mayBegin(st, hh))) return 0;
  if (takes) Stores.take(st, hh, 'yarn', takes, 'stitch');
  const W = S || (hh.stitching = { done: 0, skill: 0, order: placed(st, hh) > 0 });
  W.done++;
  W.skill += by === null ? 0.5 : Workmanship.skillFor(st, by, 'weaving');
  if (W.done < HANGING.stints) return 1;
  const grade =
    by === null
      ? Workmanship.SOUND
      : Workmanship.draw(st, by, 'weaving', W.skill / W.done - Workmanship.skillFor(st, by, 'weaving'));
  hh.stitching = undefined;
  Stores.put(st, hh, GOOD, 1, { kind: 'stitch', grade });
  if (W.order) setApart(st, hh, grade);
  VB.count.hangingsMade++;
  if (hh.farmstead !== null) {
    const f = st.farmsteads[hh.farmstead];
    log(st, `A hanging was finished at ${f.name}: ${MOTIFS[grade]}.`, { kind: 'hangingMade', n: grade, ...atFarm(f) });
  }
  return 1;
}
// The piece of `grade` just finished is set apart for the oldest order made of hh that none waits for
function setApart(st: State, hh: Household, grade: number) {
  const due = waiting(st, hh);
  let next: { household: number; made: number } | null = null;
  for (const a of st.asks?.open[GOOD] || [])
    if (
      a.maker === hh.id &&
      (!next || a.made < next.made) &&
      !due.some((d) => d.to === a.household && d.made === a.made)
    )
      next = a;
  const all = next ? [...due, { grade, to: next.household, made: next.made }] : due;
  hh.hangingsDue = all.length ? all : undefined;
}
// A hanging under way at a household that dies out (sim/heirs) comes apart: the yarn in it goes back to the store, and on with the rest
function unpick(st: State, hh: Household) {
  if (!hh.stitching) return;
  const hanks = HANKS - hanksLeft(hh.stitching.done);
  hh.stitching = undefined;
  Stores.put(st, hh, 'yarn', hanks, 'stitch');
}
const KINDS: Record<string, JobKind> = {
  stitch: kind({
    words: {
      verb: 'Embroidering a hanging',
      go: 'Going home to embroider',
      name: 'Embroider a hanging',
      label: 'Embroidery',
    },
    where: {
      at: ['house'],
      needs: ['yarn', 'loom'],
      gives: [GOOD],
      anim: null,
      spot: onTile('spinning'),
    },
    work: {
      hours: HANGING.hours,
      hands: HANGING.hands,
      type: 'household',
      craft: 'weaving',
    },
    find: {
      // while one is under way or to be begun, and the yarn of its next stint is held beside what its people's clothes want
      available: (st: State, hh: Household, f: Farmstead, c: Cal, post) => {
        const takes = hanksFor(hh.stitching?.done || 0);
        if ((hh.stitching || mayBegin(st, hh)) && (!takes || Textile.canSpareYarn(st, hh, takes)))
          post(`stitch:h${hh.id}`, f.house, { farm: f });
      },
    },
    value: {
      rank: Textile.KINDS.weave.rank, // whoever weaves
      urgency: () => HANGING.urgency,
      orders: () => [GOOD],
    },
    ends: {
      done: (st: State, j: Job, hh: Household, c: Cal, by) => {
        stitched(st, hh, by ?? null);
      },
    },
  }),
};
M_sim_methods.labour(KINDS.stitch, { inside: true });
jobs('sim/hangings', KINDS, { stitch: [865, ['farmAfterPlans', 435]] });
// ---- wear ----
// The chance that a hanging of grade g is worn out within a season: one of a sound one's mean life, longer for a finer
const wearsOut = (g: number) =>
  1 - Math.exp(-((SEASON_DAYS / YEAR_DAYS) * YEAR) / (HANGING.life * Workmanship.WORKMANSHIP.life[g]));
VB.reviewStage({
  at: 31,
  owner: 'sim/hangings',
  on: ['season'],
  note: 'the hangings held: whether moths and age have taken one',
  run: (st: State, d) => {
    if (d.plan.holder.type !== 'household') return;
    const hh = st.households[d.plan.holder.id],
      by = hh.dissolved ? undefined : Stores.gradesOf(hh, GOOD);
    if (!by) return;
    by.slice().forEach((n, grade) => {
      for (let i = 0; i < n; i++) {
        if (rnd(st.rng.hangings) >= wearsOut(grade)) continue;
        Stores.take(st, hh, GOOD, 1, { kind: 'wornthrough', grade });
        VB.count.hangingsWorn++;
        if (hh.farmstead === null) continue;
        const f = st.farmsteads[hh.farmstead];
        log(st, `A hanging at ${f.name} was worn out: ${MOTIFS[grade]}.`, { kind: 'hangingWorn', ...atFarm(f) });
      }
    });
  },
});
// What the page shows of household hhId's hangings: those it holds by grade ({grade, name, motif, n, worth in rations}), the one under way
// (the share done, or null), and the standing the household's treasures give its couple. Plain data.
function hangingsView(st: State, hhId: number) {
  const hh = st.households[hhId],
    by = Stores.gradesOf(hh, GOOD) || [];
  return {
    held: by
      .map((n, grade) => ({
        grade,
        name: Workmanship.WORKMANSHIP.grades[grade],
        motif: MOTIFS[grade],
        n,
        worth: price() * gradeWorth(grade),
      }))
      .filter((x) => x.n > 0),
    under: hh.stitching ? hh.stitching.done / HANGING.stints : null,
    order: !!hh.stitching?.order,
    standing: Finery.treasures(st, hh),
  };
}
const X_PAGE = ['hangingsView'] as const;
export {
  X_PAGE as PAGE,
  HANGING,
  GOOD,
  MOTIFS,
  KINDS,
  wantsMore,
  makes,
  ownOf,
  ownGrades,
  ownWorth,
  stitched,
  unpick,
  hanksFor,
  wearsOut,
  hangingsView,
};

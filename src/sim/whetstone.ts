// @sys sim/whetstone [material]: the whetstone and the grindstone (VB-743): a household's whetstone in use, of slate or sandstone, that slows the
import type { JobKind } from './kinds.ts';
import type { NeedCtx } from './foodneed.ts';
import type { WorthCtx } from './goods.ts';
import type { Household, State, Job, Farmstead, Quern } from '../types.ts';
import { onTile } from '../world/grid.ts';
import { YEAR } from './rules.ts';
import * as M_sim_methods from './methods.ts';
import * as Rules from './registry.ts';
import * as Workmanship from './workmanship.ts';
import * as Goods from './goods.ts';
import * as Stores from './stores.ts';
import * as Targets from './targets.ts';
import { villageRock } from './quern.ts';
import { working } from './belongings.ts';
import { kind, jobs } from './tasks.ts';
// The household fields this module owns, declared beside their code (the shared record is src/types.ts's Household; TypeScript merges them).
declare module '../types.ts' {
  interface Household {
    whetstone: any;
    grindstone: any;
  }
}
// wear of its tools (sim/ironwork), and its spare ones, counted by kind and dealt at the fair; its grindstone of sandstone, that shortens the
// mending; both cut or hewn at home from a load of the rock on the heap
// Design: design.md, The metals and the stones (The whetstone, The grindstone: Decided, 16 Nov; the numbers Proposed); docs/plans/VB-702.md.
// The numbers are the registry's rows (sim/goods `rows`: a kind is a row, so a third kind is one more); a piece's grade of workmanship takes
// its working (the share of the wear it saves, of the mending hours) and its years its life (sim/workmanship, VB-761). Known limit: the
// grade is drawn once at a cutting and is the grade of the piece set in use then; the spares are counted by kind alone, and sound.

// @tunable WHET: the whetstone and the grindstone besides their rows (VB-743; Proposed, the plan of VB-702): renewYears, how long before its
// end a grindstone is to be replaced; urgency: a side craft's, as the quern's hewing.
const WHET = { renewYears: 2, urgency: 0.5 };
// Each kind's numbers (Proposed, Kim's shape of 16 Nov, the plan of VB-702): saves, the share of the wear (of the mending hours, for the
// grindstone) the piece saves, sound; years: how long it lasts, sound; hours: the work of cutting or hewing; pieces: made of a load.
Goods.declareGood({
  id: 'whetstone',
  kind: 'whetstone',
  class: 'wares',
  unit: 'whetstone',
  quantum: 1,
  lump: 'whetstone',
  rations: 0,
  weight: 1,
  perish: null,
  keeping: true,
  material: 'stone',
  kinds: ['slate', 'sandstone'], // the keener edge first
  rows: {
    slate: { saves: 0.25, years: 5, hours: 8, pieces: 8 },
    sandstone: { saves: 0.1, years: 3, hours: 8, pieces: 8 },
  },
  graded: { work: ['saves'] },
});
Goods.declareGood({
  id: 'grindstone',
  kind: 'grindstone',
  class: 'wares',
  unit: 'grindstone',
  quantum: 1,
  lump: 'grindstone',
  rations: 0,
  weight: 10,
  perish: null,
  keeping: true,
  material: 'stone',
  kinds: ['sandstone'],
  rows: { sandstone: { saves: 0.3, years: 20, hours: 12, pieces: 1 } },
  graded: { work: ['saves'] },
});
// A whetstone of a kind is a good of the fair (as iron is): its own id, 'whetstone/slate', whose ledger booking is the good's.
for (const k of Goods.kindsOf('whetstone'))
  Goods.declareGood({
    id: 'whetstone/' + k,
    kind: 'whetstone',
    class: 'wares',
    unit: 'whetstone',
    quantum: 1,
    lump: 'whetstone',
    rations: 0,
    weight: 1,
    perish: null,
    keeping: true,
    material: 'stone',
  });
const WH = 'whetstone',
  GR = 'grindstone';
// A whetstone or a grindstone in use: its kind, its grade and the game hour it was made (the shape of a quern).
type Piece = Pick<Quern, 'kind' | 'grade' | 'made'>;
function rowOf(good: string, q: Piece) {
  const row = Goods.kindRow(good, q.kind)?.grades?.[q.grade];
  if (!row) throw new Error(`whetstone: no row of ${good}/${q.kind} at grade ${q.grade}`);
  return row;
}
// The hour a piece wears out: its row's years times its grade's life after it was made.
function endOf(good: string, q: Piece) {
  const row = rowOf(good, q);
  if (typeof row.years !== 'number') throw new Error(`whetstone: no years in the row of ${good}/${q.kind}`);
  return q.made + row.years * row.life * YEAR;
}
// @state household.whetstone: {kind, grade (0 to 4), made (game hours)} or null: the whetstone in use; worn out rowOf.years times its
//   grade's life after `made`, read in closed form, and replaced from the spares when one is wanted. Written only here.
// @state household.grindstone: the same, the household's grindstone, or null; written only here
const live = (st: State, q: Piece | null, good: string) => (q && st.t < endOf(good, q) ? q : null);
// What a piece's wear leaves of its working at hour t (VB-2139: a worn whetstone saves less; sim/belongings working): its condition falls in
// a line from 1 when made to 0 at its end.
const workingOf = (st: State, good: string, q: Piece) => working((endOf(good, q) - st.t) / (endOf(good, q) - q.made));
// The whetstone in use now: the one set, or, when it is worn out and a spare is held, the spare set in its place (the first kind in the
// registry's order); null with none.
function inUse(st: State, hh: Household) {
  const q = live(st, hh.whetstone, WH);
  if (q || !hh.whetstones) return q;
  for (const kind of Goods.kindsOf(WH)) {
    if ((hh.whetstones[kind] || 0) < 1) continue;
    Stores.take(st, hh, WH + '/' + kind, 1, 'whet');
    hh.whetstone = { kind, grade: Workmanship.SOUND, made: st.t };
    return hh.whetstone;
  }
  return null;
}
// The factor on what an hour of work wears a household's tools: 1 less the share its whetstone saves, by what its wear leaves.
function wearFactor(st: State, hh: Household) {
  const q = hh.whetstone || hh.whetstones ? inUse(st, hh) : null;
  if (!q) return 1;
  const row = rowOf(WH, q);
  if (typeof row.saves !== 'number') throw new Error(`whetstone: no saves in the row of ${WH}/${q.kind}`);
  return 1 - row.saves * workingOf(st, WH, q);
}
// The factor on the hours of a mending: 1 less the share its grindstone saves, by what its wear leaves.
function mendFactor(st: State, hh: Household) {
  const q = live(st, hh.grindstone, GR);
  if (!q) return 1;
  const row = rowOf(GR, q);
  if (typeof row.saves !== 'number') throw new Error(`whetstone: no saves in the row of ${GR}/${q.kind}`);
  return 1 - row.saves * workingOf(st, GR, q);
}
const farmed = (hh: Household) => hh.farmstead !== null;
// The first kind of a good that the heap holds a load of (the registry's order), or null.
function loadOf(hh: Household, good: string) {
  for (const k of Goods.kindsOf(good)) if (Stores.heldOf(hh, 'stone/' + k) >= 1) return k;
  return null;
}
const cuttable = (rock: string) => Goods.kindRow(WH, rock) !== undefined;
const hewable = (rock: string) => Goods.kindRow(GR, rock) !== undefined;
const rockOf = (st: State, hh: Household) => villageRock(st, st.villages[st.farmsteads[hh.farmstead].village]);
// Whether the household has the rock: its heap holds a load, or its village's ground is of it.
const hasRock = (st: State, hh: Household, good: string) =>
  farmed(hh) && (loadOf(hh, good) !== null || Goods.kindRow(good, rockOf(st, hh)) !== undefined);
// ---- the targets (VB-698): whetstones one in use and one spare where the household has the rock, else the one (got by the fair);
// a grindstone one where it has the rock ----
const renewGr = (st: State, hh: Household) =>
  !hh.grindstone || st.t >= endOf(GR, hh.grindstone) - WHET.renewYears * YEAR;
const heldWh = (st: State, hh: Household) => (inUse(st, hh) ? 1 : 0) + Stores.heldOf(hh, WH);
const heldGr = (st: State, hh: Household) => (live(st, hh.grindstone, GR) && !renewGr(st, hh) ? 1 : 0);
Targets.made({
  good: WH,
  unit: 'whetstone',
  whole: true,
  need: (st: State, hh: Household) => (hasRock(st, hh, WH) ? 2 : 1),
  most: () => 0,
  held: heldWh,
});
Targets.made({
  good: GR,
  unit: 'grindstone',
  whole: true,
  need: (st: State, hh: Household) => (hasRock(st, hh, GR) ? 1 : 0),
  most: () => 0,
  held: heldGr,
});
const cutWanted = (st: State, hh: Household) => farmed(hh) && heldWh(st, hh) < Targets.target(st, hh, WH);
const hewWanted = (st: State, hh: Household) => farmed(hh) && heldGr(st, hh) < Targets.target(st, hh, GR);
// The heap lacks a load a wanted whetstone or grindstone can be cut of (sim/building's step fetches one).
const wantsCut = (st: State, hh: Household) => cutWanted(st, hh) && loadOf(hh, WH) === null && hasRock(st, hh, WH);
const wantsHew = (st: State, hh: Household) => hewWanted(st, hh) && loadOf(hh, GR) === null && hasRock(st, hh, GR);
// The need of the fair: what a whetstone lacks of the target is worth the kind's customary worth, as iron's (sim/ironwork).
const worthCtx: WorthCtx = { good: null };
const lack = (due: number, n: number) => (due > n ? due - n : 0);
Rules.contribute({
  rule: 'need',
  source: 'sim/whetstone',
  key: 'whetstone',
  label: 'A whetstone, to keep the tools',
  tunables: [],
  value: (st: State, c: NeedCtx) => {
    if (!c.good) throw new Error('need of a whetstone read without a good');
    if (!c.hh || c.good.kind !== 'whetstone' || c.good.id === WH) return 0;
    const due = Targets.target(st, c.hh, WH),
      n = heldWh(st, c.hh);
    worthCtx.good = c.good;
    return Rules.value(st, 'worth', worthCtx) * (lack(due, n) - lack(due, n + c.n));
  },
});
// ---- cutting and hewing ----
// A load cut into whetstones, by `by` (whose skill at stonework draws the grade): of the first kind on the heap; the first is set in use
// if none is, of that grade; the rest are spares of its kind.
function cut(st: State, hh: Household, by = null) {
  const kind = loadOf(hh, WH);
  if (kind === null || !cutWanted(st, hh)) return 0;
  const row = Goods.kindRow(WH, kind);
  if (!row || typeof row.pieces !== 'number') throw new Error(`whetstone: no pieces in the row of ${WH}/${kind}`);
  const grade = by === null ? Workmanship.SOUND : Workmanship.draw(st, by, 'stonework');
  const bare = !inUse(st, hh); // asked before the pieces are put with the spares: inUse sets a spare, a sound one
  Stores.take(st, hh, 'stone/' + kind, 1, 'whet');
  Stores.put(st, hh, WH + '/' + kind, row.pieces, 'whet');
  if (bare) {
    Stores.take(st, hh, WH + '/' + kind, 1, 'whet');
    hh.whetstone = { kind, grade, made: st.t };
  }
  return row.pieces;
}
function hewn(st: State, hh: Household, by = null) {
  const kind = loadOf(hh, GR);
  if (kind === null || !hewWanted(st, hh)) return false;
  Stores.take(st, hh, 'stone/' + kind, 1, 'grindstone');
  hh.grindstone = {
    kind,
    grade: by === null ? Workmanship.SOUND : Workmanship.draw(st, by, 'stonework'),
    made: st.t,
  };
  return true;
}
const slate = Goods.kindRow(WH, 'slate'),
  sandstone = Goods.kindRow(GR, 'sandstone');
if (typeof slate?.hours !== 'number' || typeof sandstone?.hours !== 'number')
  throw new Error('whetstone: no hours in the rows of slate and sandstone');
const KINDS: Record<string, JobKind> = {
  cutWhet: kind({
    words: {
      verb: 'Cutting whetstones',
      go: 'Going home to cut whetstones',
      name: 'Cut whetstones',
      label: 'Whetstones',
    },
    where: {
      at: ['house'],
      needs: ['stone'],
      gives: ['whetstone'],
      anim: 'mallet',
      spot: onTile('whetstones'),
    },
    work: {
      hours: slate.hours,
      hands: 1,
      type: 'upkeep',
      craft: 'stonework',
    },
    find: {
      // while a whetstone is wanted and the heap holds a load of a rock it is cut of: in winter, the slack (in other seasons it left the hay late)
      when: (st: State, hh: Household, c) => c.season === 3,
      available: (st: State, hh: Household, f: Farmstead, c, post) => {
        if (loadOf(hh, WH) !== null && cutWanted(st, hh)) post(`cutWhet:h${hh.id}`, f.house, { farm: f });
      },
    },
    value: {
      urgency: () => WHET.urgency,
    },
    ends: {
      done: (st: State, j: Job, hh: Household, c, by) => {
        cut(st, hh, by);
      },
    },
  }),
  hewGrind: kind({
    words: {
      verb: 'Hewing a grindstone',
      go: 'Going home to hew a grindstone',
      name: 'Hew a grindstone',
      label: 'Grindstone',
    },
    where: {
      at: ['house'],
      needs: ['stone'],
      gives: ['grindstone'],
      anim: 'mallet',
      spot: onTile('grindstone'),
    },
    work: {
      hours: sandstone.hours,
      hands: 1,
      type: 'upkeep',
      craft: 'stonework',
    },
    find: {
      when: (st: State, hh: Household, c) => c.season === 3,
      available: (st: State, hh: Household, f: Farmstead, c, post) => {
        if (loadOf(hh, GR) !== null && hewWanted(st, hh)) post(`hewGrind:h${hh.id}`, f.house, { farm: f });
      },
    },
    value: {
      urgency: () => WHET.urgency,
    },
    ends: {
      done: (st: State, j: Job, hh: Household, c, by) => {
        hewn(st, hh, by);
      },
    },
  }),
};
M_sim_methods.labour(KINDS.cutWhet, { inside: true });
M_sim_methods.labour(KINDS.hewGrind, { inside: true });
jobs('sim/whetstone', KINDS, { cutWhet: [550, ['farmAfterPlans', 250]], hewGrind: [560, ['farmAfterPlans', 260]] });
export { WHET, KINDS, inUse, wearFactor, mendFactor, cuttable, hewable, wantsCut, wantsHew, loadOf, cut, hewn };

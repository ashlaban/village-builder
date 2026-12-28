// @sys sim/charcoal [material]: charcoal (VB-2246): burnt under turf in the village's wood, for the smithy and the furnaces
import type { JobKind } from './kinds.ts';
import * as Hand from './hand.ts';
import type { Agent, Farmstead, Household, Job, State } from '../types.ts';
import * as M_sim_methods from './methods.ts';
import { onTile } from '../world/grid.ts';
import * as Rules from './registry.ts';
import * as Stores from './stores.ts';
import * as Targets from './targets.ts';
import { fellTree, woodTiles } from './forest.ts';
import { farmPick } from './woodpick.ts';
import { kind, jobs } from './tasks.ts';
// Design: design.md, Goods, production and animals (Charcoal; Kim, 24 Dec 2026: "charcoal should already be in the game?"). A household that
// smelts or keeps a smithy burns its own, or buys it. The wood is felled where it is burnt, so what lies on the woodpile for warmth is never
// burnt to charcoal. No pit is built or kept: a hollow and some turf, made anew each time.

// @tunable CHARCOAL (VB-2246; Proposed, for the tuning run): a burning fells `trees` trees of the village's wood and gives `sacks` sacks (a
// back load), what a bloom's smelting takes; its `hours` (felling, stacking, covering and watching, by up to `hands` hands) are those of
// felling and cutting the firewood a smelting took before (6 loads at 1.5 hours), so that a bloom costs what it did. Burnt on any day of
// the year. A sack stands for far more than one of the day: smelting took some 10 kg of charcoal for a kilo of bloom (the smelting trials
// read for VB-2246), and the burning is where the game's few trees are made to go further (Kim, 6 Dec 2026: "the charcoal burning
// process yields extra"; 25 Dec: an unnatural rate on purpose, "lest all the forest on the islands be used up
// quickly"). urgency: a side craft's, as tar's; waited, that of a burning a furnace waits for, its ore dug and its metal wanted (Kim, 25 Dec
// 2026: "let burning come sooner"; the number Proposed): above other work, as milking and foddering.
const CHARCOAL = { trees: 2, sacks: 3, hours: 9, hands: 2, urgency: 0.5, waited: 1.5 };
const GOOD = 'charcoal';
const held = (hh: Household) => Stores.heldOf(hh, GOOD);
// What takes it, registered at load by the crafts that burn it (sim/ironwork, sim/copper): each the sacks household hh means to hold for it
// and (`waits`, a furnace's) whether its work stands still for the want of it
type Use = (st: State, hh: Household) => number;
type Waits = (st: State, hh: Household) => boolean;
const USES: Use[] = [],
  WAITS: Waits[] = [];
function burntBy(use: Use, waits?: Waits) {
  Rules.atLoad();
  USES.push(use);
  if (waits) WAITS.push(waits);
}
// The sacks a household wants beyond its head's target, registered at load likewise: a goal's (sim/ironwork)
const BEYOND: Use[] = [];
function askedBeyond(use: Use) {
  Rules.atLoad();
  BEYOND.push(use);
}
const waited = (st: State, hh: Household) => WAITS.some((w) => w(st, hh));
const need = (st: State, hh: Household) => USES.reduce((n, use) => n + use(st, hh), 0);
// Whether the village of farm f has a tree to burn
const wooded = (st: State, f: Farmstead | null) => !!f && woodTiles(st, st.villages[f.village]).length > 0;
Targets.made({
  good: GOOD,
  unit: 'sack',
  whole: false,
  need,
  most: (st: State, hh: Household, f: Farmstead | null, spare: number) =>
    wooded(st, f) ? (spare * CHARCOAL.sacks) / CHARCOAL.hours : 0,
  held: (st: State, hh: Household) => held(hh),
});
Rules.contribute({
  rule: 'need',
  source: 'sim/charcoal',
  key: GOOD,
  label: 'Charcoal, for the smithy and the furnace',
  tunables: ['CHARCOAL.sacks'],
  value: Targets.lackWorth(GOOD, held),
});
const KINDS: Record<string, JobKind> = {
  burncharcoal: kind({
    words: {
      verb: 'Burning charcoal',
      go: 'Going to the woods to burn charcoal',
      name: 'Burn charcoal',
      label: 'Charcoal',
    },
    where: {
      at: ['woods'],
      needs: [],
      gives: ['charcoal'],
      anim: 'turf',
      spot: onTile('tarKiln'),
    },
    work: {
      hours: CHARCOAL.hours,
      hands: CHARCOAL.hands,
      type: 'wood',
    },
    find: {
      // on any day, while the household holds less than its head's target and its village's wood has a tree
      available: (st: State, hh: Household, f: Farmstead, c, post) => {
        const wanted = Math.max(Targets.target(st, hh, GOOD), ...BEYOND.map((use) => use(st, hh)));
        if (held(hh) >= wanted - 1e-9 || !wooded(st, f)) return;
        post(`burncharcoal:h${hh.id}`, st.villages[f.village].wood[0], { farm: f });
      },
    },
    value: {
      urgency: (st: State, j: Job) => (waited(st, st.households[j.owner.id]) ? CHARCOAL.waited : CHARCOAL.urgency),
      orders: () => [GOOD],
    },
    ends: {
      // a tile of the village's wood, chosen as a firewood trip's
      draw: (st: State, j: Job) => farmPick(st, j),
      // the stack burnt: the trees of the tile it took felled, and their part of the sacks in the hand
      make: (st: State, a: Agent, j: Job) => {
        const n = j.site < 0 ? 0 : Math.min(CHARCOAL.trees, st.w.trees[j.site]);
        for (let i = 0; i < n; i++) fellTree(st, j.site); // (a last part of a tree with it: fellTree leaves none under nothing)
        return (n * CHARCOAL.sacks) / CHARCOAL.trees;
      },
    },
  }),
};
M_sim_methods.trip(KINDS.burncharcoal, GOOD, {
  look: 'charcoal',
  words: 'Carrying charcoal home',
  deliver: (st: State, j: Job, hh: Household, f: Farmstead, a: Agent) => {
    if (Hand.held(a) > 0) Stores.put(st, hh, GOOD, Hand.held(a), 'charburn');
  },
});
jobs('sim/charcoal', KINDS, { burncharcoal: [745, ['farmAfterPlans', 355]] });
export { CHARCOAL, KINDS, burntBy, askedBeyond, held };

// @sys sim/pottery [material]: pots fired from clay in a pit at the farm (VB-366): the firing as a job kind, pots as a good, the grain store's
import type { JobKind } from './kinds.ts';
import type { Household, State, Job, Farmstead } from '../types.ts';
import type { Cal } from './rules.ts';
import { onTile } from '../world/grid.ts';
import * as Goods from './goods.ts';
import * as Stores from './stores.ts';
import { kind, jobs } from './tasks.ts';
// loss they halve in proportion to the store they cover, and the quarter of them that breaks a year
// Design: design.md, Goods, production and animals (The mill and the loom, the kiln and the quarry); backlog/VB-185.md (slice 6's plan, 11 Nov).
// Peasant ware is fired in a pit, so there is no facility; clay is dug (sim/dig). Pots are not graded yet (VB-761's grades wait for a
// graded count in the store: a follow-up); every pot is sound.

// @tunable POTS: pots (VB-366; Proposed, slice 6's plan of 11 Nov, for the tuning run). load: pots a firing gives, from a load of clay and
// one of wood; hours: a firing's work by one hand; want: pots a household fires up to; per: rations of grain in store a pot covers;
// save: the part of the store's yearly loss a covering pot saves; breakage: the share of pots that break a year; urgency: a side craft's.
const POTS = { load: 4, hours: 4, want: 8, per: 60, save: 0.5, breakage: 0.25, urgency: 0.5 };
const held = (hh: Household) => Stores.heldOf(hh, 'pot');
const freeWood = (st: State, hh: Household) => (hh.wood || 0) - Stores.reserved(st, hh, 'wood');
const wants = (hh: Household) => held(hh) < POTS.want;
const canFire = (st: State, hh: Household) => Stores.heldOf(hh, 'clay') >= 1 && freeWood(st, hh) >= 1;
// The part of household hh's grain loss the pots save: POTS.save by the share of its store they cover (POTS.per rations a pot), 0 to POTS.save.
function saved(st: State, hh: Household) {
  const n = held(hh);
  if (n <= 0) return 0;
  const grain = Stores.grainOf(hh);
  return grain > 0 ? POTS.save * Math.min(1, (n * POTS.per) / grain) : POTS.save;
}
// A firing done: a load of clay and one of wood taken, POTS.load pots put in the store; none if either was used meanwhile.
function fired(st: State, hh: Household) {
  if (!canFire(st, hh)) return 0;
  Stores.take(st, hh, 'clay', 1, 'fire');
  Stores.take(st, hh, 'wood', 1, 'fire');
  return Stores.put(st, hh, 'pot', POTS.load, 'fire');
}
// The year's breakage, every live household: POTS.breakage of its pots, rounded up (a lone pot breaks in the end).
function breakAll(st: State) {
  if (st.liveHouseholds === undefined) throw new Error('breakAll: st.liveHouseholds is not set');
  for (const id of st.liveHouseholds) {
    const hh = st.households[id],
      n = held(hh);
    if (!hh.dissolved && n > 0)
      Stores.take(st, hh, 'pot', Math.min(n, Math.ceil(n * POTS.breakage - 1e-9)), 'breakpots');
  }
}
// Pots as a good of the fair (a keeping ware; custom's worth in sim/norms: 3 rations). Not eaten.
Goods.declareGood({
  id: 'pot',
  kind: 'pot',
  store: 'goods',
  whole: true,
  class: 'wares',
  unit: 'pot',
  quantum: 1,
  lump: 'pot',
  rations: 0,
  weight: 1,
  perish: null,
  keeping: true,
});
const KINDS: Record<string, JobKind> = {
  fire: kind({
    words: {
      verb: 'Firing pots',
      go: 'Going to the firing pit',
      name: 'Fire pots',
      label: 'Pots',
    },
    where: {
      at: ['farm'],
      needs: ['clay', 'firewood'],
      gives: ['pots'],
      anim: 'mallet',
      spot: onTile('kiln'),
    },
    work: {
      hours: POTS.hours,
      hands: 1,
      type: 'upkeep',
      craft: 'pottery',
    },
    find: {
      // while the household holds a load of clay and one of wood and fewer than POTS.want pots
      available: (st: State, hh: Household, f: Farmstead, c: Cal, post) => {
        if (wants(hh) && canFire(st, hh)) post(`fire:h${hh.id}`, f.house, { farm: f });
      },
    },
    value: {
      urgency: () => POTS.urgency,
    },
    ends: {
      done: (st: State, j: Job, hh: Household) => {
        fired(st, hh);
      },
    },
  }),
};
jobs('sim/pottery', KINDS, { fire: [740, ['farmAfterPlans', 340]] });
export { POTS, KINDS, saved, fired, breakAll, wants };

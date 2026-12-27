// @sys sim/tender [agency]: what is paid with beside grain: a good that keeps, taken at its customary worth by one who has no need of it
// (Kim, 27 Dec 2026: rent, wages and purchases may be paid in butter). Reads only; the payments are sim/credit's and sim/paying's.
import type { Household, State } from '../types.ts';
import * as VB from '../vb.ts';
import * as Goods from './goods.ts';
import * as Norms from './norms.ts';
import * as Stores from './stores.ts';
import * as Targets from './targets.ts';
import { KEEPING } from './deal.ts';
import { margin } from './spare.ts';

// @tunable TENDER: goods, what a household pays with before its grain, in whole rations (Kim, 27 Dec 2026: butter, as in Norway and
//   western Sweden; the others that keep may follow).
const TENDER: { goods: string[] } = { goods: ['butter'] };
VB.counter('tenderWeighed', 'Amounts of a good weighed as payment by the two sides (sim/tender)');
VB.counter('tenderPaid', 'Goods paid with in place of grain, in rations of worth (sim/tender, sim/credit, sim/paying)');
export type Tendered = { good: string; n: number; worth: number };

// The customary worth of one unit of a good, in rations of grain
const each = (good: string) => Norms.norm('worth', good) / Goods.goodOf(good).quantum;
// How many units of a good payer can spare: all, as long as its floor holds with them counted as the food they are (sim/spare `pay`: its
// seed and HELP.floorDays of food; what is no food is spared whole)
const spared = (st: State, payer: Household, good: string, held: number) => {
  const food = Goods.goodOf(good).rations || 0;
  return food > 0 ? Math.min(held, held + margin(st, payer, 'pay') / food) : held;
};
// The keeping goods household hh holds beyond its own need of them, in customary worth: what it has to pass on (sim/deal KEEPING). A good
// with no reckoned need (a hide, a sheep) is its stock, not counted.
VB.counter('keepingCounted', 'Keeping goods of a household paid counted against what it keeps to pass on (sim/tender)');
function toPassOn(st: State, hh: Household) {
  let worth = 0;
  for (const g of Goods.GOODS.values()) {
    if (!g.keeping || !Targets.isMade(g.id)) continue;
    VB.count.keepingCounted++;
    const held = Targets.madeOf(g.id).held(st, hh);
    if (held > 0) worth += Math.max(0, held - Targets.need(st, hh, g.id)) * each(g.id);
  }
  return worth;
}
// How many units payee takes for their worth in grain: none while it lacks food to the next harvest (grain is more meals for the same
// worth), else what it lacks of it, and more to pass on up to KEEPING.cap's worth of all it keeps so
const taken = (st: State, payee: Household, good: string) =>
  margin(st, payee, 'lend') < 0
    ? 0
    : Math.max(0, Targets.need(st, payee, good) - Stores.heldOf(payee, good)) +
      Math.max(0, KEEPING.cap - toPassOn(st, payee)) / each(good);
// What payer pays payee with beside grain toward `due` rations, at most `room` rations of weight: the goods in whole units, each at its
// customary worth; empty when it holds none to spare, or the payee would rather have the grain.
function tender(st: State, payer: Household, payee: Household, due: number, room = Infinity): Tendered[] {
  const out: Tendered[] = [];
  if (payer.id === payee.id) return out;
  let left = due,
    load = room;
  for (const good of TENDER.goods) {
    const worth = each(good),
      held = Stores.heldOf(payer, good),
      most = Math.min(held, left / worth, load / Goods.weightOf(good));
    if (most < 1 - 1e-9) continue; // most households hold none: nothing more is reckoned
    VB.count.tenderWeighed++;
    const n = Math.floor(Math.min(most, spared(st, payer, good, held), taken(st, payee, good)) + 1e-9);
    if (n < 1) continue;
    out.push({ good, n, worth: n * worth });
    left -= n * worth;
    load -= n * Goods.weightOf(good);
  }
  return out;
}
export { TENDER, tender, each };

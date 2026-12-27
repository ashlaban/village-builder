// @sys sim/fodder [material]: what feeds the animals through the winter: the household's hay, and grain it can spare where the hay is
// short (Kim, 27 Dec 2026). From history, grain was a supplement in small measure, oats most of all and to the working oxen, the milking
// ewes and the horses first; straw and chaff fed the rest (no straw in the game yet). An animal that chews the cud must have roughage, so
// grain stands for a part of the hay, never for all of it.
import type { Household, State } from '../types.ts';
import * as VB from '../vb.ts';
import * as Stores from './stores.ts';
import { hasMore } from './cowgoal.ts';
import { ewesOf, hayHeld, herdsOf, winterNeed } from './herds.ts';
import { HERD } from './rules.ts';
import { spare } from './spare.ts';

// @tunable FODDER (Proposed, 27 Dec 2026): perHay, the rations of grain that feed as a unit of hay does (a cow's stall day, ~48 kg of hay;
//   a kilo of oats or barley feeds as about two of hay, so ~24 kg, four rations); share, the most of a winter's fodder that grain may
//   stand for (half: the rest must be roughage).
const FODDER = { perHay: 4, share: 0.5 };
VB.counter('grainFed', 'Rations of spare grain fed to the animals for want of hay (sim/fodder)');

// The grain household hh can spare for its animals, as the hay it feeds for: what it holds beyond its need to the
// harvest after next (sim/spare `feed`)
const grainAsHay = (st: State, hh: Household) => spare(st, hh, 'feed') / FODDER.perHay;
// The most need of hay that `hay` units of it and hh's spare grain meet together: the hay and the grain, or, with grain to spare, as much
// as leaves the hay its share of the whole
const meets = (st: State, hh: Household, hay: number) =>
  hay > 0 ? Math.min(hay / (1 - FODDER.share), hay + grainAsHay(st, hh)) : 0;
// The need the fodder in household hh's barn meets now, and what it meets with the hay still lying mown (sim/herds hayHeld), in hay units
const barnFodder = (st: State, hh: Household) => meets(st, hh, Stores.heldOf(hh, 'hay'));
const fodderHeld = (st: State, hh: Household) => meets(st, hh, hayHeld(st, hh));
// A stall day's fodder, `need` hay units with `days` of the stall still to feed, today among them: hay, and where the hay will not last
// the days, grain mixed in from today so that it does. Returns whether the animals were fed in full.
function feed(st: State, hh: Household, need: number, days: number) {
  const hay = Stores.heldOf(hh, 'hay'),
    short = need > 0 ? Math.min(FODDER.share, 1 - hay / (need * days)) * need : 0,
    most = short > 1e-9 ? Math.min(short, grainAsHay(st, hh)) : 0,
    grain = hay + most >= need - 1e-9 ? most : 0; // none is wasted on a day they go hungry anyway
  if (grain > 1e-9) {
    const taken = Stores.takeSpare(st, hh, grain * FODDER.perHay, 'fodder');
    VB.count.grainFed += taken;
  }
  const eaten = Math.min(hay, need - grain);
  if (eaten > 0) Stores.take(st, hh, 'hay', eaten, 'fodder');
  return eaten + grain >= need - 1e-9;
}
// Beasts a household keeps back for one of its own (a wife's morning gift: sim/terms), by kind. Code, never saved.
const KEPT: Array<(st: State, hh: Household, kind: string) => number> = [];
function keepBack(count: (typeof KEPT)[number]) {
  KEPT.push(count);
}
const kept = (st: State, hh: Household, kind: string) => KEPT.reduce((n, count) => n + count(st, hh, kind), 0);
// Whether household hh may part with a beast of `kind` (given, sold, led away): a cow is never its last, and the hay held, with the grain
// it can spare (sim/fodder), still feeds the beasts that stay through the winter (one rule for sim/droving's gift and sim/exchange's
// offer); a household with no cow may still part with a ewe or a young beast (Kim, 8 Dec 2026). A cow or heifer beyond the number it aims
// for (sim/cowgoal) it parts with whatever its hay: the fewer it keeps, the further its hay goes, and the count would slaughter her.
function canSpare(st: State, hh: Household, kind: string) {
  const own = kept(st, hh, kind);
  if (kind === 'cow' || own > 0) {
    let n = kind === 'ewe' ? ewesOf(st, hh) : 0;
    for (const hd of herdsOf(st, hh)) if (hd.species === 'cattle') for (const h of hd.head) if (h.kind === kind) n++;
    if (n < Math.max(kind === 'cow' ? 2 : 1, own + 1)) return false;
  }
  if ((kind === 'cow' || kind === 'heifer') && hasMore(st, hh)) return true;
  return fodderHeld(st, hh) >= winterNeed(st, hh) - HERD.hay[kind] * HERD.stallDays;
}
export { canSpare, keepBack, kept, FODDER, barnFodder, fodderHeld, feed };

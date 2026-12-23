// @sys sim/finery [material]: the finer goods that give a household a little standing (VB-2221): good clothes and tools, clay crockery, a copper kettle
import type { Household, State, Pawn } from '../types.ts';
import * as Rules from './registry.ts';
import * as Stores from './stores.ts';
import { rationOf } from './ages.ts';
import { YEAR_DAYS } from './rules.ts';
// Each finer good is declared by the system that keeps it (`fine`), with the standing it gives its holder and the spouse while it is in
// use: so it fades by itself, as the piece wears out. Their sum is capped (FINERY.cap). What that standing is worth to a head is its
// pride, reckoned against its neighbours (Kim, 22 Dec 2026: standing has a price), and a head well provided with grain buys for it.
// Design: design.md, Goods, production and animals (Finer local goods: Decided, Kim 21 and 23 Dec 2026; the numbers Proposed).

// @tunable FINERY (VB-2221; Proposed): grade, the least grade of workmanship that shows (2: good); standing, what one finer good gives;
//   cap, what all of them give at most (the well-kept house's term); years, the years' need of grain a head holds before it buys for show;
//   stands, those under which it calls off what it ordered; pride, the rations the head of the best-off house in its village reckons
//   `standing` worth, less for a house as fewer of its neighbours hold less grain.
const FINERY = Object.freeze({ grade: 2, standing: 0.05, cap: 0.15, years: 2, stands: 1, pride: 120 });
type Fine = {
  id: string;
  label: string; // its line in a pawn's standing
  // the standing pawn p, the holder of hh or the spouse, has of it now; a read with no change
  of: (st: State, hh: Household, p: Pawn) => number;
};
const FINE = new Map<string, Fine>();
Rules.afterLoad('sim/finery', 0, () => Rules.byName(FINE)); // in the order of the names, never the load order
function fine(spec: Fine) {
  Rules.atLoad();
  if (FINE.has(spec.id)) throw new Error('sim/finery: declared twice ' + spec.id);
  FINE.set(spec.id, Object.freeze({ ...spec }));
}
// The lines of p's standing from the finer goods of household hh, [label, value], within the cap (sim/society standingParts).
function parts(st: State, hh: Household, p: Pawn) {
  const out: [string, number][] = [];
  let left = FINERY.cap;
  for (const F of FINE.values()) {
    const v = Math.min(left, F.of(st, hh, p));
    if (v <= 1e-9) continue;
    out.push([F.label, v]);
    left -= v;
  }
  return out;
}
// What FINERY.standing is worth to household hh's head, in rations: FINERY.pride times the share of the other households of its village that
// hold less grain than it, so a well-off house reckons it near the whole and a poor one near none (a sign of wealth is worth what it shows
// against the neighbours).
function prideOf(st: State, hh: Household) {
  const f = hh.farmstead === null ? null : st.farmsteads[hh.farmstead],
    v = f ? st.villages[f.village] : null;
  if (!v) return 0;
  const mine = Stores.grainOf(hh);
  let n = 0,
    less = 0;
  for (const fid of v.farmsteads) {
    const g = st.farmsteads[fid],
      o = g && g.household !== null ? st.households[g.household] : null;
    if (!o || o === hh || o.dissolved) continue;
    n++;
    if (Stores.grainOf(o) < mine) less++;
  }
  return n > 0 ? (FINERY.pride * less) / n : 0;
}
// The rations household hh eats a day (as sim/hunger dailyNeed, which is loaded after the systems that declare their goods here)
const eats = (st: State, hh: Household) =>
  hh.members.reduce((s, id) => (st.pawns[id].died === null ? s + rationOf(st, st.pawns[id]) : s), 0);
// Whether household hh is well enough provided to buy for show: FINERY.years years' need of grain in its store; FINERY.stands for one that
// has ordered already
const wellOff = (st: State, hh: Household, ordered = false) =>
  hh.holder !== null && Stores.grainOf(hh) >= (ordered ? FINERY.stands : FINERY.years) * YEAR_DAYS * eats(st, hh);
// What finer good `id` would add for pawn p of household hh, in rations by its head's reckoning: the pride of the standing the cap leaves
// it; 0 for a head short of FINERY.stands years' grain; whether it buys is its own question (wellOff).
function worthTo(st: State, hh: Household, p: Pawn, id: string) {
  if (!wellOff(st, hh, true)) return 0;
  let others = 0;
  for (const F of FINE.values()) if (F.id !== id) others += F.of(st, hh, p);
  const room = Math.min(FINERY.standing, FINERY.cap - others);
  return room > 1e-9 ? (prideOf(st, hh) * room) / FINERY.standing : 0;
}
export { FINERY, FINE, fine, parts, prideOf, wellOff, worthTo };

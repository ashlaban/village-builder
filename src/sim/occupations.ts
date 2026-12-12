// @sys sim/occupations [material]: what a pawn is called by the hours it works (VB-365): the craft with most of the last 3 years' work hours,
import type { State, Pawn, Craft } from '../types.ts';
import { YEAR } from './rules.ts';
import { SKILLS } from './skills.ts';
import type { PawnHours } from '../types.ts';
// The pawn fields this module owns, declared beside their code (the shared record is src/types.ts's Pawn; TypeScript merges them).
declare module '../types.ts' {
  interface Pawn {
    hours?: PawnHours;
  }
}
// over a third of them (a smith, a weaver, a miller), with hysteresis. A view: nothing in the simulation reads it. Design: design.md,
// Goods, production and animals (The mill and the loom); backlog/VB-185.md.

// @tunable OCC (VB-365; slice 6's plan, VB-185): a pawn is called by the craft that has the most of its work hours of the last 3 years
//   (calendar years, the current one with the 2 before) when it holds over `share` of them, and loses the name when it falls under
//   `drop` (hysteresis); `names`: what each craft's worker is called. A view: nothing in the simulation reads it.
const OCC = Object.freeze({
  share: 1 / 3,
  drop: 1 / 5,
  names: Object.freeze({
    spinning: 'spinner',
    weaving: 'weaver',
    smelting: 'smelter',
    smithing: 'smith',
    pottery: 'potter',
    building: 'builder',
    milling: 'miller',
    stonework: 'mason',
    casting: 'founder',
  }),
});
const CRAFT = Object.freeze(Object.fromEntries(SKILLS.crafts.map((k) => [k, true])));
// ---- occupations: what a pawn is called by the hours it works (VB-365) ----
// @state pawn.hours (VB-365): absent until the pawn first works at full attention, then {y: [3 years], w: [3 hours], c: {[craft]: [3
//   hours]}, occ}: a ring of 3 calendar years (slot = year mod 3, y the year each slot holds), the work hours of each, and those at each
//   craft (a ring of 3 a craft, capped by SKILLS.crafts); occ the craft it was last called by or absent. Written only here (worked).
const yearOf = (st: State) => Math.floor(st.t / YEAR);
// Work hours of the last 3 years: {all, by: {[craft]: hours}}.
function window(st: State, p: Pawn) {
  const h = p.hours,
    now = yearOf(st),
    by: Record<string, number> = {};
  let all = 0;
  if (!h) return { all, by };
  for (let i = 0; i < 3; i++) {
    if (!(h.y[i] > now - 3)) continue;
    all += h.w[i];
    for (const c in h.c) if (h.c[c][i]) by[c] = (by[c] || 0) + h.c[c][i];
  }
  return { all, by };
}
// The craft the pawn is called by, or null: the craft with the most hours, over OCC.share of its work hours; one it was already called by
// holds while over OCC.drop and still the most (a read: it writes nothing).
function occupation(st: State, p: Pawn) {
  const { all, by } = window(st, p);
  if (!(all > 0)) return null;
  let best: Craft | null = null;
  for (const c of SKILLS.crafts) if (by[c] > 0 && (best === null || by[c] > by[best])) best = c;
  if (best === null) return null;
  const prior = p.hours?.occ;
  if (prior && by[prior] > 0 && by[prior] / all >= OCC.drop && (best === prior || by[best] / all <= OCC.share))
    return prior;
  return by[best] / all > OCC.share ? best : null;
}
const occupationName = (st: State, p: Pawn) => {
  const o = occupation(st, p);
  return o ? OCC.names[o] : '';
};
// Hours of work at full attention (sim/work, as a task is reckoned), at a craft or at none.
function worked(st: State, id: number, hours: number, craft: string | undefined) {
  if (!(hours > 0)) return;
  const p = st.pawns[id],
    now = yearOf(st),
    i = now % 3,
    h = p.hours || (p.hours = { y: [-9, -9, -9], w: [0, 0, 0], c: {} });
  const rolled = h.y[i] !== now;
  if (rolled) {
    h.y[i] = now;
    h.w[i] = 0;
    for (const c in h.c) h.c[c][i] = 0;
  }
  h.w[i] += hours;
  if (craft && CRAFT[craft]) (h.c[craft] || (h.c[craft] = [0, 0, 0]))[i] += hours;
  if (!craft && !rolled) return; // a name changes by a craft's hours or the year's turn: other hours only move it at the next of these
  const o = occupation(st, p);
  if (o) h.occ = o;
  else delete h.occ;
}
export { OCC, occupation, occupationName, worked };

// @sys sim/allotment [social]: who gets a plot (VB-032, VB-142, VB-646): the village's pick by its custom `newLand`, a household's heir's, the
import type { State, Village, ProjectPlan } from '../types.ts';
import { askOf } from './offers.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import { YEAR } from './rules.ts';
import { on, emit } from './events.ts';
import { log, fullName, spouseOf, settlementIdOf, personEvent, practice } from './records.ts';
import { landed, mayHoldFarm, contribute } from './holding.ts';
import { ofAge } from './ages.ts';
import { villageOf, COTTAGE } from './cottageplan.ts';
import {
  livePlots,
  activePlots,
  building,
  cottageAt,
  findSite,
  startPlot,
  handToVillage,
  releasePlot,
  MAX_PLOTS,
} from './expansion.ts';
// allotment told, a cleared plot allotted afresh at each moving round and given up when nobody comes; and the moving round's plots, each who
// waits asking for one (startPlots); it hears sim/expansion's plots cleared and handed to the village (VB-1475)

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/allotment', {
  plot: { group: 'land' },
});

const VACANT_YEARS = 2; // moving rounds a cleared plot waits for someone to have it before the village gives it up (VB-646)
// A plot already waits for the pawn, or for their spouse, until a cottage stands on it (VB-032): no second plot is begun for either.
const hasPlot = (st: State, id: number) => plotWaits(st, id, spouseOf(st, id));
// A plot waits for the pawn: cleared, one it or its spouse is to have; still being cleared, one meant for it or for pawn `clearedFor`.
function plotWaits(st: State, id: number, clearedFor: number | null) {
  const sp = spouseOf(st, id);
  const mine = (p: ProjectPlan) =>
    p.open < 1
      ? p.intended === id || (clearedFor !== null && p.intended === clearedFor)
      : p.to === id || (sp !== null && p.to === sp);
  const built = (p: { holder: number }) => p.holder === id || (sp !== null && p.holder === sp);
  return st.villages.some((v) => v.plots.some(built) || livePlots(st, v).some(mine));
}
// At the moving round: the caller filters out farm claimants; two plots are cleared at a time per village. Each who waits, in turn,
// asks for a plot at the site the village would clear next (`ask`: the round's, the basis `land` of sim/farmclaims, due at once;
// VB-692; by default the plot is begun); none found, the village stops. One who holds an open offer about its future takes part only in that offer's step.
function startPlots(
  st: State,
  mayStart: (id: number) => boolean = () => true,
  ask = (v: Village, id: number, site: NonNullable<ReturnType<typeof findSite>>) => startPlot(st, v, id, null, site),
) {
  for (const v of st.villages) {
    reallot(st, v);
    const waiting = st.demand.filter(
      (id) =>
        st.pawns[id].alive &&
        settlementIdOf(st, st.pawns[id]) === v.id &&
        mayStart(id) &&
        !hasPlot(st, id) &&
        askOf(st, id) === null,
    );
    for (const id of waiting) {
      if (activePlots(st, v).filter((p: ProjectPlan) => p.holder.type === 'village').length >= MAX_PLOTS) break;
      if (hasPlot(st, id)) continue;
      const site = findSite(st, v);
      if (!site) break;
      ask(v, id, site);
    }
  }
}
// A village's plot cleared (or roofed) with nobody to have it waits for the one the round finds then (VB-646): at each moving round it is
// allotted afresh, to one then waiting; the first round that finds it unclaimed stamps `vacant`, and once VACANT_YEARS rounds have passed
// unclaimed the village gives the ground back (releasePlot). The wait is the rounds in which someone might come for it.
function reallot(st: State, v: Village) {
  for (const plot of [...livePlots(st, v)]) {
    if (plot.open < 1 || plot.to !== null || plot.by !== undefined) continue;
    const pick = plot.split ? heirOpen(st, plot) : allot(st, v, plot); // a house by an heir's fields is its alone (VB-034)
    if (pick !== null) {
      plot.to = pick;
      delete plot.vacant;
      allotted(st, v, plot);
      if (cottageAt(plot) === COTTAGE.length) emit(st, 'plotRoofed', { plan: plot }); // it moves in by its Decision (sim/moving)
    } else if (plot.vacant === undefined) plot.vacant = st.t;
    else if (st.t - plot.vacant >= VACANT_YEARS * YEAR) releasePlot(st, v, plot);
  }
}
// The pawn, or their spouse, is already to have a cleared plot whose cottage is not yet built.
function awaitsCottage(st: State, id: number) {
  const sp = spouseOf(st, id);
  return st.villages.some((u) =>
    livePlots(st, u).some((p: ProjectPlan) => building(p) && (p.to === id || (sp !== null && p.to === sp))),
  );
}
// The village's pick among those still waiting, by `village` rule: married couples first, then by age, single adults once no couple waits.
// A pawn with a farm already (landed), who holds a cleared plot, or is meant to have another still being cleared, is not allotted a second
// (VB-142): the way `plot` of sim/holding's table, whose bar `plot` this module gives. One still being cleared for the spouse bars none:
// a couple may be allotted the plot cleared first, and the other then goes to another who waits.
contribute('plot', (st: State, id: number) => plotWaits(st, id, null)); // a cottage awaited is a plot it finds
const open = (st: State, id: number) => mayHoldFarm(st, id, 'plot');
function byVillage(st: State, v: Village, ids: number[]) {
  const live = ids.filter((id: number) => st.pawns[id].alive && open(st, id));
  const couple = (id: number) => {
    const sp = spouseOf(st, id);
    return sp !== null && st.pawns[sp].alive ? 0 : 1;
  };
  live.sort((a: number, b: number) => couple(a) - couple(b) || st.pawns[a].born - st.pawns[b].born || a - b);
  return live.length ? live[0] : null;
}
// A household's plot for its heir (VB-255) goes to the heir it was cleared for while that pawn is alive and still without a farm; else
// to nobody (the cottage stands empty), since the household built it for its own.
const heirOpen = (st: State, plot: ProjectPlan) => {
  if (plot.intended === undefined) throw new Error('sim/allotment: a plot has no intended pawn (its heir)');
  return st.pawns[plot.intended].alive && open(st, plot.intended) ? plot.intended : null;
};
function allot(st: State, v: Village, plot: ProjectPlan) {
  const waiting = st.demand.filter((id) => settlementIdOf(st, st.pawns[id]) === v.id);
  const rule = practice(st, v.id).newLand,
    worked = Object.keys(plot.hours)
      .map(Number)
      .filter((id) => st.pawns[id].alive && ofAge(st, st.pawns[id]) && open(st, id)); // a youth clears too, but holds no farm
  let pick = null;
  if (rule === 'intended' && plot.intended !== undefined && st.pawns[plot.intended].alive && open(st, plot.intended))
    pick = plot.intended;
  else if (rule === 'labour' && worked.length) {
    worked.sort((a, b) => plot.hours[b] - plot.hours[a] || st.pawns[a].born - st.pawns[b].born || a - b);
    pick = worked[0];
  }
  if (pick === null) {
    if (plot.intended === undefined) throw new Error('sim/allotment: a plot has no intended pawn to allot it to');
    pick = byVillage(st, v, [plot.intended, ...waiting]);
  }
  return pick;
}
// A plot's tiles are cleared (sim/expansion): a household's goes to the heir it was cleared for, or passes to the village; the village's
// as it allots.
on('plotCleared', 'sim/allotment', (st: State, { plot }) => {
  if (plot.siteNo !== undefined) return; // a settlers' plot is its party's from the stake (sim/sites)
  const v = st.villages[villageOf(plot)];
  if (plot.split)
    plot.to = heirOpen(st, plot); // a house by an heir's fields (VB-034): its, or nobody's
  else if (plot.by !== undefined) {
    plot.to = heirOpen(st, plot);
    if (plot.to === null) return handToVillage(st, plot, 'the heir it was cleared for cannot take it');
  } else plot.to = allot(st, v, plot);
  allotted(st, v, plot);
});
// A settlers' plot is its party's next leader's (sim/sites follow).
on('plotFor', 'sim/allotment', (st: State, { plot, to }) => {
  plot.intended = to;
  plot.to = to;
});
// A household's plot passed to its village (sim/expansion, handToVillage): cleared, it goes to the pawn it was to go to while that one can
// still take it, else as the village allots its plots.
on('plotPassed', 'sim/allotment', (st: State, { plot }) => {
  const v = st.villages[villageOf(plot)];
  if (plot.open >= 1 && !(plot.to !== null && st.pawns[plot.to].alive && !landed(st, plot.to))) {
    plot.to = null;
    plot.to = allot(st, v, plot);
    allotted(st, v, plot);
  }
});
// A cleared plot's allotment told: to nobody, or to plot.to.
function allotted(st: State, v: Village, plot: ProjectPlan) {
  if (plot.to === null) {
    log(st, `${v.name} has cleared a new plot; nobody is left to claim it.`, { kind: 'plot', village: v.id });
    return;
  }
  if (plot.to === undefined) throw new Error(`sim/allotment: a cleared plot of ${v.name} has no pawn to have it`);
  personEvent(st, plot.to, 'plot', `Was allotted a cleared plot in ${v.name}`, false); // recorded below
  log(st, `${v.name} has cleared a new plot, and ${fullName(st.pawns[plot.to])} is to have it.`, {
    kind: 'plot',
    pawn: plot.to,
    village: v.id,
  });
}
export { hasPlot, awaitsCottage, startPlots };

// @sys sim/cottageplan [material]: the cottage as stages of a plan (foundation, walls, hearth, roof), a plot's after its clearing (sim/expansion; a
import type { State, Farmstead, ProjectPlan, OwnerRef, PlanStep, SiteStage } from '../types.ts';
import type { FarmSite } from './sites.ts';
import { BUILD } from './rules.ts';
import { emit } from './events.ts';
import { issue } from './commands.ts';
import * as Projects from './projects.ts';
// The data of the events this module emits (sim/events), declared beside their emits (a field's type is the subscribers' contract).
declare module './events.ts' {
  interface EventData {
    plotRoofed: { plan: ProjectPlan };
    torpRoofed: { plan: ProjectPlan };
    settlersRoofed: { plan: ProjectPlan };
  }
}
// farm's own cottage is its site's, sim/sites, VB-1937): the stages' steps, the walls' timber (VB-328), and a stage finished

// the stages at the house in order, and their hours, from the cottage's row of BUILD.house (VB-2164: one table)
const COTTAGE = ['foundation', 'walls', 'hearth', 'roof'],
  COTTAGE_HOURS: Record<string, number> = Object.fromEntries(
    COTTAGE.map((k) => [k, BUILD.house.cottage[k as 'walls']]),
  );
// The village a plot lies in (sim/expansion: `village` on every plot made since VB-255; a village's plot without it, its holder's).
const villageOf = (p: ProjectPlan) => (p.village !== undefined ? p.village : p.holder.id);
// A plan's walls step, by its kind (a plot's clearing, then COTTAGE's stages, each a step of that kind):
// where the plan's wood lies (VB-328), and the cottage's site (its place); a plan without walls throws (its readers crashed on it before).
const wallsOf = (p: ProjectPlan): PlanStep => {
  const s = Projects.stepOf(p, 'walls');
  if (!s) throw new Error(`plan ${p.id} has no walls step`);
  return s;
};
// The loads of timber a cottage's site needs at its stage i (as COTTAGE's index): its walls' BUILD.timber until they stand, then none.
const timberNeed = (i: number) => (i <= COTTAGE.indexOf('walls') ? BUILD.timber : 0);
// A site's walls wait until BUILD.timber loads of wood lie there (VB-328; site: a plot's walls step, or a site's, sim/sites).
const waitsForTimber = (site: { wood?: number }, i: number) =>
  COTTAGE[i] === 'walls' && Projects.lacks(site, timberNeed(i)) > 0;
// A cottage's stages at `house` as steps of a plan (a plot's after its clearing; a site's, sim/sites): each its hours
// and its `done`, the walls the `wood` brought to the site (VB-328).
const cottageSteps = (house: number) =>
  COTTAGE.map((kind) => ({
    kind,
    place: house,
    hours: COTTAGE_HOURS[kind],
    done: 0,
    ...(kind === 'walls' ? { wood: 0 } : {}),
  }));
// Cottage stage k is built, a plot's or a settlers' site's (sim/sites): one rule for both. The walls take their timber (VB-328); its
// house is drawn anew.
function stageBuilt(st: State, k: { kind: string; place?: number; wood?: number }) {
  if (k.kind === 'walls') k.wood = (k.wood ?? 0) - BUILD.timber;
  if (k.place !== undefined) st.biomeDirty.add(k.place);
}
// A cottage stage of plot `plan` is done: the walls take their timber; the last stage hands the plot to sim/cottage, which makes the
// farmstead and household.
function finishCottageStage(st: State, plan: ProjectPlan) {
  const k = plan.steps[plan.open];
  stageBuilt(st, k);
  // a plot's stages are drawn with its village (page/settlement, VB-442)
  st.villageDirty.add(villageOf(plan));
  if (plan.open < plan.steps.length - 1) {
    emit(st, 'stepDone', { type: plan.holder.type, id: plan.holder.id, plan }); // the next stage, or the plan finished (sim/plans)
    return;
  }
  k.done = k.hours; // the roof is on: the household moves in, and the plan is finished (sim/cottage)
  if (plan.siteNo !== undefined) {
    emit(st, 'settlersRoofed', { plan }); // a settlers' party moves by its leader's Decision (sim/sites tryMove)
    return;
  }
  if (plan.by !== undefined && !plan.split) {
    emit(st, 'torpRoofed', { plan }); // a household's torp for its child waits for its head's grant (sim/torpgrant)
    return;
  }
  if (plan.to !== null && plan.to !== undefined) {
    emit(st, 'plotRoofed', { plan }); // the one to have it moves in by the Decision "Move to …" (sim/moving; Kim, 8 Dec 2026)
    return;
  }
  issue(st, {
    actor: null,
    verb: 'finishCottage',
    target: plan.plot,
    args: { village: villageOf(plan) },
    source: 'construction',
  });
}
// ---- a farm's own cottage under way, its site (sim/sites farmSite, VB-1937), read where sim/sites is above the reader ----
// The site of farm fid's own cottage, or null: st.sites, a few under way.
const homeSite = (st: State, fid: number): FarmSite | null =>
  st.sites && st.sites.length ? st.sites.find((s) => s.farm === fid) || null : null;
// A site's walls stage, where its wood lies (VB-328).
// A walls stage carries its wood (cottageSteps gives it); a stage without it is a broken save, and the readers' sums would be NaN.
const hasWood = (w: SiteStage): w is SiteStage & { wood: number } => w.wood !== undefined;
const siteWalls = (s: Pick<FarmSite, 'plot'>) => {
  const w = s.plot.steps[COTTAGE.indexOf('walls')];
  if (!hasWood(w)) throw new Error("a site's walls stage has no wood");
  return w;
};
// The timber farm f's own site still lacks for its walls, as a plot's timber site (sim/building fetchTimber; from the start, as the
// cottage plan's was), or null.
function farmTimber(st: State, f: Farmstead) {
  const s = homeSite(st, f.id);
  if (!s || f.household === null) return null;
  const owner: OwnerRef = { type: 'household', id: f.household };
  return { key: `timber:s${s.id}`, site: siteWalls(s), need: timberNeed(s.plot.open), dest: f.house, owner };
}
export {
  stageBuilt,
  homeSite,
  siteWalls,
  farmTimber,
  COTTAGE,
  COTTAGE_HOURS,
  villageOf,
  wallsOf,
  timberNeed,
  waitsForTimber,
  cottageSteps,
  finishCottageStage,
};

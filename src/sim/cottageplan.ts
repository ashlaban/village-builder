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
// Plan step s as a cottage's stage, with its tile, its hours and the hours done; a step of another kind is an error here
const isStage = (s: PlanStep): s is SiteStage => s.place !== undefined && s.hours !== undefined && s.done !== undefined;
function stageOf(s: PlanStep): SiteStage {
  if (!isStage(s)) throw new Error(`a step of ${s.kind} is no cottage's stage`);
  return s;
}
// The loads of timber a site whose walls are `walls` needs at its stage i (as COTTAGE's index): its walls' until they stand, then none.
const wallsTake = (walls: { takes?: number }) => walls.takes ?? BUILD.timber;
const timberNeed = (i: number, walls: { takes?: number } = {}) =>
  i <= COTTAGE.indexOf('walls') ? wallsTake(walls) : 0;
// A site's walls wait until the timber they take lies there (VB-328; site: a plot's walls step, or a site's, sim/sites).
const waitsForTimber = (site: { wood?: number; takes?: number }, i: number) =>
  COTTAGE[i] === 'walls' && Projects.lacks(site, timberNeed(i, site)) > 0;
// A cottage's stages at `house` as steps of a plan (a plot's after its clearing; a site's, sim/sites): each its hours
// and its `done`, the walls the `wood` brought to the site (VB-328). A new farm that starts as a farmhouse (rung 'timber'; Kim, 28 Dec
// 2026) goes through the same stages: its foundation and hearth a cottage's, its walls and roof the frame and roof a cottage is built up
// with, in their hours and timber (BUILD.timberHouse, sim/timberhouse), so it takes less than a cottage built and then built up.
const FARMHOUSE_HOURS: Record<string, number> = {
  ...COTTAGE_HOURS,
  walls: BUILD.timberHouse.hours[0],
  roof: BUILD.timberHouse.hours[1],
};
const cottageSteps = (house: number, rung?: 'timber') =>
  COTTAGE.map((kind) => ({
    kind,
    place: house,
    hours: (rung ? FARMHOUSE_HOURS : COTTAGE_HOURS)[kind],
    done: 0,
    ...(kind === 'walls' ? { wood: 0, ...(rung ? { takes: BUILD.timberHouse.timber } : {}) } : {}),
  }));
// Cottage stage k is built, a plot's or a settlers' site's (sim/sites): one rule for both. The walls take their timber (VB-328); its
// house is drawn anew.
function stageBuilt(st: State, k: { kind: string; place?: number; wood?: number; takes?: number }) {
  if (k.kind === 'walls') k.wood = (k.wood ?? 0) - wallsTake(k);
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
  st.sites && st.sites.length ? st.sites.find((s): s is FarmSite => s.farm === fid) || null : null;
// The plan of site `siteNo` (sim/sites: a settlers' plot among the households' plots; a farm's own cottage among its household's plans,
// `hid` looked at first), or null: the households' plots, then every holder's plans (a farm's own whose household ended keeps its plan).
function sitePlan(st: State, siteNo: number, hid: number | null = null): ProjectPlan | null {
  const P = st.plans.projects;
  for (const p of P.heirPlots) if (p.siteNo === siteNo) return p;
  if (hid !== null) for (const p of Projects.projectsOf(st, 'household', hid)) if (p.siteNo === siteNo) return p;
  for (const type of ['household', 'village'] as const)
    for (const list of P[type].values()) for (const p of list) if (p.siteNo === siteNo) return p;
  return null;
}
// The plan of farm fid's own cottage under way (its site's), or null.
function homePlan(st: State, fid: number): ProjectPlan | null {
  const s = homeSite(st, fid);
  return s ? sitePlan(st, s.id, st.farmsteads[fid].household) : null;
}
// A site plan's walls stage, where its wood lies (VB-328): a walls stage carries its wood (cottageSteps gives it); a stage without it is
// a broken save, and the readers' sums would be NaN.
const siteWalls = (plan: ProjectPlan): SiteStage & { wood: number } => {
  const w = wallsOf(plan);
  if (w.wood === undefined) throw new Error("a site's walls stage has no wood");
  return w as SiteStage & { wood: number };
};
// The timber farm f's own site still lacks for its walls, as a plot's timber site (sim/building fetchTimber; from the start, as the
// cottage plan's was), or null.
function farmTimber(st: State, f: Farmstead) {
  const s = homeSite(st, f.id),
    plan = s && f.household !== null ? sitePlan(st, s.id, f.household) : null;
  if (!s || !plan || f.household === null) return null;
  const owner: OwnerRef = { type: 'household', id: f.household };
  return { key: `timber:s${s.id}`, site: siteWalls(plan), need: timberNeed(plan.open - 1), dest: f.house, owner };
}
export {
  stageBuilt,
  homeSite,
  homePlan,
  sitePlan,
  siteWalls,
  farmTimber,
  COTTAGE,
  COTTAGE_HOURS,
  FARMHOUSE_HOURS,
  villageOf,
  wallsOf,
  stageOf,
  timberNeed,
  waitsForTimber,
  cottageSteps,
  finishCottageStage,
};

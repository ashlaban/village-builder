// @sys sim/projectplans [material]: the project plans' one writer (VB-123; design.md section 7): a project plan made with what its steps spend
import type { State, Pawn, ProjectPlan, PlanStep } from '../types.ts';
// The data of the events this module emits (sim/events), declared beside their emits (a field's type is the subscribers' contract).
declare module './events.ts' {
  interface EventData {
    projectDropped: { plan: any; text?: string; at?: any };
  }
}
// What a project plan is made from: what it makes, its steps, the stock it keeps back for after it, and its own fields.
export type ProjectSpec = {
  what: string;
  steps: PlanStep[];
  hold?: Record<string, number> | null;
  [own: string]: unknown;
};
import * as M_sim_eventkinds from './eventkinds.ts';
import { TRAVEL } from './rules.ts';
import { on, emit } from './events.ts';
import * as Steps from './steps.ts';
import { issue } from './commands.ts';
import { log, fullName } from './records.ts';
import { makingOf } from './makings.ts';
import { FACILITY, facilityName } from './facilityrecords.ts';
import * as Projects from './projects.ts';
import * as Lying from './lying.ts';
import * as Stores from './stores.ts';
import * as Goods from './goods.ts';
import { wordOf } from './goods.ts';
import type { PartyKind } from './party.ts';
// reserved, its open step advanced as done, reviewed when a store or a right of its holder changes, handed on, and dropped (its timber
// left where it was carried); their record and reads are sim/projects'
// @state st.plans.projectSeq: the next project plan's id (see st.plans.projects, sim/projects)

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/projectplans', {
  projectDropped: {},
});

const { projectsOf, holderOf } = Projects;

// The plan at the end of its holder's list
function add(st: State, plan: ProjectPlan) {
  const map = st.plans.projects[plan.holder.type],
    list = map.get(plan.holder.id);
  if (list) list.push(plan);
  else map.set(plan.holder.id, [plan]);
}
// The plan out of its holder's list, and its year step out of the holder's plan record (sim/steps unlink).
function remove(st: State, plan: ProjectPlan) {
  Steps.unlink(st, plan);
  const map = st.plans.projects[plan.holder.type],
    list = map.get(plan.holder.id) || [],
    i = list.indexOf(plan);
  if (i >= 0) list.splice(i, 1);
  if (!list.length) map.delete(plan.holder.id);
  const k = st.plans.projects.heirPlots.indexOf(plan);
  if (k >= 0) st.plans.projects.heirPlots.splice(k, 1);
}
// Whether household id's plan of `what` with `steps` would open a step of a kind another of its plans posted by sim/projects'
// landProject (not a plot's nor a cottage's) has: then it is marked `side` and its jobs are keyed apart by its id (VB-1651, VB-1668).
// A household with one such plan at a time, or plans of kinds of their own, keeps its keys. A few plans of a few steps.
const posted = (what: string) => what !== 'plot' && what !== 'cottage';
function besideKind(st: State, id: number, what: string, steps: PlanStep[]) {
  if (!posted(what)) return false;
  for (const p of projectsOf(st, 'household', id))
    if (posted(p.what) && p.steps.some((x: PlanStep) => steps.some((s) => s.kind === x.kind))) return true;
  return false;
}
// A project plan for holder {type, id}, from {what, steps, hold, ...its own fields} (sim/fields' fieldProject, sim/meadows', a plot): what
// its steps spend is reserved from the holder's free stock (null, and no plan, when another plan holds it), `hold` kept back for after it.
// What a workshop of a household's takes is carried to its site at once (layOut).
function makeProject(st: State, type: PartyKind, id: number, { what, steps, hold = null, ...own }: ProjectSpec) {
  const holder = holderOf(st, { type, id }),
    P = st.plans.projects,
    spend: Record<string, number> = {},
    side = type === 'household' && !own.side && besideKind(st, id, what, steps);
  const plan: ProjectPlan = {
    id: ++st.plans.projectSeq,
    holder: { type, id },
    kind: 'project',
    what,
    ...own,
    ...(side ? { side: true } : {}),
    steps,
    open: 0,
    reserved: {},
    reasons: {},
  };
  add(st, plan);
  Steps.link(st, plan); // a year step of its holder's plan, its steps under it (VB-1752)
  if (type === 'household' && what === 'plot') P.heirPlots.push(plan);
  for (const s of steps) if (s.spends) for (const good in s.spends) spend[good] = (spend[good] || 0) + s.spends[good];
  for (const good in spend)
    if (!Stores.reserve(st, holder, plan, good, spend[good], 'build')) {
      dropProject(st, plan);
      return null;
    }
  if (type === 'household' && FACILITY[what]?.laid && Object.keys(spend).length) layOut(st, id, plan, spend);
  if (hold) for (const good in hold) Stores.reserve(st, holder, plan, good, hold[good], 'field');
  return plan;
}
// The loads of a household's workshop laid at its site as it is begun (VB-2415; Kim, 28 Dec 2026): out of the store and off its
// reservation, so that no mending, pot or foundation uses them and the work begun stands. Each by its kind, as the store takes them (the
// common stone first), kept on the plan (plan.laid) until a step builds them in; what is left goes back to the store (takeUp).
function layOut(st: State, id: number, plan: ProjectPlan, spend: Record<string, number>) {
  const hh = st.households[id];
  plan.laid = {};
  for (const good in spend) {
    Stores.release(st, hh, plan, good, 'build');
    let left = spend[good];
    for (const kind of good === 'stone' ? Goods.goodOf('stone').cheapest.map((k: string) => `stone/${k}`) : [good]) {
      const got = left > 1e-9 ? Stores.take(st, hh, kind, Math.min(left, Stores.heldOf(hh, kind)), 'build') : 0;
      if (got > 0) plan.laid[kind] = got;
      left -= got;
    }
  }
}
// n of a good built in, of what is laid there
function buildIn(plan: ProjectPlan, good: string, n: number) {
  const laid = plan.laid!;
  for (const kind of Object.keys(laid)) {
    if (kind !== good && !kind.startsWith(`${good}/`)) continue;
    const x = Math.min(n, laid[kind]);
    n -= x;
    if (laid[kind] - x > 1e-9) plan.laid![kind] -= x;
    else delete plan.laid![kind];
  }
}
// What still lies at the site of a plan that ends goes back into its household's store: the building is done, or given up
function takeUp(st: State, plan: ProjectPlan) {
  if (plan.laid && plan.holder.type === 'household')
    for (const kind in plan.laid) Stores.put(st, st.households[plan.holder.id], kind, plan.laid[kind], 'build');
  delete plan.laid;
}
// The open step done: what it spends taken from the store with its reservation, the next step open; after the last, the plan finished.
function advance(st: State, plan: ProjectPlan) {
  const s = plan.steps[plan.open],
    holder = holderOf(st, plan.holder);
  if (s.spends)
    for (const good in s.spends) {
      if (plan.laid) {
        buildIn(plan, good, s.spends[good]);
        continue;
      }
      const left = plan.reserved[good] - s.spends[good];
      if (left > 1e-9) Stores.reserve(st, holder, plan, good, left, 'build');
      else Stores.release(st, holder, plan, good, 'build');
      Stores.take(st, holder, good, s.spends[good], 'build');
    }
  if (++plan.open < plan.steps.length)
    Steps.advanced(st, plan, s); // its step done, the next open (VB-1752)
  else {
    takeUp(st, plan);
    Stores.releaseAll(plan);
    remove(st, plan);
  }
}
// The plan is given up: its reservations released, the plan removed, and `text` told as a notable event when given.
function dropProject(st: State, plan: ProjectPlan, text: string | null = null, at: Record<string, number> = {}) {
  takeUp(st, plan);
  Stores.releaseAll(plan);
  remove(st, plan);
  leftWood(st, plan);
  if (text) log(st, text, { kind: 'projectDropped', ...at });
  emit(st, 'projectDropped', { plan }); // a head's aim on it ends at once (sim/projectmenu, VB-1224), not at its next review
}
// Timber carried to a step at its household's house and not yet built in (a barn's walls, a cart's: VB-255) goes onto that farm's
// woodpile as the plan is dropped: the farmstead is one place, so nothing is carried, and nothing vanishes. Only the dropped plan's own
// steps are read: the wood of a plan beside it (a cart beside a barn, VB-1414) stays at its own step.
function leftWood(st: State, plan: ProjectPlan) {
  if (plan.holder.type !== 'household') return;
  const hh = st.households[plan.holder.id],
    f = hh.farmstead === null ? null : st.farmsteads[hh.farmstead];
  for (let i = plan.open; i < plan.steps.length && f; i++) {
    const s = plan.steps[i],
      wood = s.wood ?? 0;
    if (s.place === f.house && wood > 0) Stores.put(st, hh, 'wood', wood, 'timber');
    // timber carried to a boat's shore (VB-300) lies there, for its household to fetch home or for the frost (sim/lying; VB-645)
    else if (wood > 0) {
      if (s.place === undefined)
        throw new Error(`projectplans: a step carrying timber names no place (plan ${plan.id})`);
      Lying.leave(st, 'leftTimber', (wood / st.ECON.woodPerTrip) * TRAVEL.load, s.place, plan.holder);
    }
  }
}
// Why the plan's open step is no longer possible, or null: its holder is gone; the claim it works under is lost (contested away, lapsed;
// st.claims read as sim/claims keeps it); the holder's stock no longer covers what its steps will spend (the reserved good lost).
function impossible(st: State, plan: ProjectPlan) {
  const h = holderOf(st, plan.holder),
    s = plan.steps[plan.open],
    by = plan.holder;
  if (!h || ('dissolved' in h && h.dissolved) || (by.type === 'pawn' && !('alive' in h && h.alive)))
    return 'its holder is gone';
  const c =
    s.stake &&
    s.place !== undefined &&
    (st.claims.get(s.place) || []).find((x) => x.by.type === by.type && x.by.id === by.id);
  if (s.stake && (!c || c.why !== s.stake)) return 'its claim on the land is lost';
  for (const good in plan.reasons)
    if (plan.reasons[good] === 'build' && plan.reserved[good] > Stores.heldOf(h, good) + 1e-9)
      return `its ${wordOf(good)} is gone`;
  return null;
}
// What a plan makes that is no making and no facility (sim/makings, sim/facilityrecords name theirs), where its key does not read as a word.
const NAMES: Record<string, string> = { meadow: 'hay meadow', commons: 'common field' };
// What a plan is for, in words after "its": a new barn, the mending of a barn.
function workOf(st: State, plan: ProjectPlan) {
  if (plan.what === 'restore') return 'restoring of the farm'; // a claimant's (sim/farmclaims)
  const name = facilityName(st, plan) ?? makingOf(plan.what)?.name ?? NAMES[plan.what] ?? plan.what;
  return plan.what === 'upkeep' ? `mending of the ${name}` : `new ${name}`;
}
// How a plan dropped for `why` is told: [text, the event's place].
function dropWords(st: State, plan: ProjectPlan, why: string): [string, Record<string, number>] {
  const h = holderOf(st, plan.holder),
    what = workOf(st, plan);
  if (plan.holder.type === 'household') {
    const f = 'farmstead' in h ? st.farmsteads[h.farmstead] : undefined;
    if (!f) throw new Error(`projectplans: household plan ${plan.id} names no farmstead`);
    return [`${f.name} gives up its ${what}: ${why}.`, { household: h.id, farm: f.id, village: f.village }];
  }
  return [
    `${'name' in h ? h.name : fullName(h as Pawn)} gives up its ${what}: ${why}.`,
    { [plan.holder.type]: plan.holder.id },
  ];
}
// The plan reviewed at once when a store or a right of its holder changed: while its step is possible it stands; else it is dropped and
// told, in its own words (dropWords), in `text` and `at` given by the change, or not at all when `told`. True when it stands.
function review(
  st: State,
  plan: ProjectPlan,
  told = false,
  text: string | null = null,
  at: Record<string, number> | null = null,
) {
  const why = impossible(st, plan);
  if (!why) return true;
  if (!told && !text) [text, at] = dropWords(st, plan, why);
  dropProject(st, plan, told ? null : text, at || {});
  return false;
}
// Every plan of a holder that ends (a household dissolved), without a word: the end of its holder is told.
// A household's plot for its heir is not dropped but passes to its village (the verb plotToVillage; VB-255), its tiles and work with it;
// a farm's own cottage is its site's (sim/sites, VB-1937), kept with the farm for the household that comes.
const dropAll = (st: State, type: PartyKind, id: number) => {
  for (const plan of [...projectsOf(st, type, id)])
    if (plan.siteNo !== undefined)
      continue; // a settlers' plot goes with its leader to its next household (sim/sites siteWork hands it on)
    else if (plan.what === 'plot' && type === 'household')
      issue(st, {
        actor: null,
        verb: 'plotToVillage',
        target: id,
        args: { plan: plan.id, why: 'the household is no more' },
        source: 'construction',
      });
    else dropProject(st, plan);
};
// A claim lost on a tile (sim/stakes; -1: all; `told`, or `text` and `at`); a store short (sim/stores); a step done (sim/fields,
// sim/meadows, sim/expansion, sim/cottage: `plan` names it when the holder has several); a plot begun (sim/expansion).
on('rightLost', 'sim/projectplans', (st: State, d) => {
  for (const plan of [...projectsOf(st, d.type, d.id)]) {
    if (d.tile < 0 || plan.steps.some((s: PlanStep) => s.place === d.tile))
      review(st, plan, !!d.told, d.text || null, d.at || null);
  }
});
on('storeShort', 'sim/projectplans', (st: State, d) => {
  for (const plan of [...projectsOf(st, d.type, d.id)]) if (plan.reasons[d.good] === 'build') review(st, plan);
});
// first of the subscribers (rank -1): the others read the plan as advanced (sim/projectmenu: the head's project finished)
on(
  'stepDone',
  'sim/projectplans',
  (st: State, d) => {
    if (d.plan) advance(st, d.plan); // every emitter names its plan
  },
  -1,
);
on('projectBegun', 'sim/projectplans', (st: State, d) => {
  makeProject(st, d.type, d.id, d.project);
});
// A plan passes to another holder (sim/expansion: a household's plot for its heir, to its village; VB-255), its steps and work with it.
on('projectHanded', 'sim/projectplans', (st: State, d) => {
  const plan = d.plan;
  remove(st, plan);
  plan.holder = { type: d.type, id: d.id };
  add(st, plan);
  if (d.type === 'household' && plan.what === 'plot') st.plans.projects.heirPlots.push(plan); // a settlers' plot to its leader's next household
  Steps.link(st, plan);
});
// A village gives up a cleared plot nobody came for (sim/expansion, VB-646): the plan goes, its reservations released.
on('plotReleased', 'sim/projectplans', (st: State, d) => dropProject(st, d.plan));
// A plan given up by its holder's own verb or rule (sim/building: a booth staked and not raised, VB-1172), `text` told when given.
on('projectGivenUp', 'sim/projectplans', (st: State, d) => {
  if (!d.plan) throw new Error('projectplans: a plan given up names no plan');
  dropProject(st, d.plan, d.text || null, d.at || {});
});
export { makeProject, advance, dropProject as drop, remove, review, dropAll, impossible, dropWords };

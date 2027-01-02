// @sys sim/jobs [agency]: the job board: a task posted and taken down; each review hour the due-queue's and the reviews' asks of the kinds' rules
import { on } from './events.ts';
import type { OwnerRef, State, Job, Household, Farmstead, RecordStep } from '../types.ts';
import type { PartyKind } from './party.ts';
import type { Cal } from './rules.ts';
import * as VB from '../vb.ts';
import { countAll } from './board.ts';
import { WORK, TICKS, DAY, cal } from './rules.ts';
import {
  stepFor,
  byHand,
  taskStep,
  adoptTask,
  dropProposed,
  keepProposed,
  drawnAt,
  onStanding,
  villageProposed,
  goalTaskOf,
} from './steps.ts';
import { trustOf, heldFarms } from './ownership.ts';
import { onProject, projectsOf } from './projects.ts';
import { builtTiles } from './fieldplans.ts';
import { KINDS, ASK, GOALS, rule as ruleOf, goalSteps, carriesAny } from './kinds.ts';
import { handsOf } from './parts.ts';
import { afterLoad } from './registry.ts';
import type { AskRule } from './kinds.ts';
import { ownerKey } from './work.ts';
import { freeHands, dropJob, release } from './agents.ts';
import { routineAsks } from './routines.ts';
import { reviewWhy, WINDOWED, dueNow, again, MORNING, morningStep } from './plandays.ts';
import { planOf, reviewed, landStep, edited } from './plans.ts';
import { slotArrived, slotOut, slotIn, morningAsks } from './day.ts';
import { finish } from './rests.ts';
import type { Rests } from './rests.ts';
// (sim/kinds), and the asks of a member without a task; a task posted is slotted into its holder's days as they stand, which are allotted
// anew at the morning and where a slot finds nobody (sim/day; VB-1758; Kim, 3 Dec: not at 14:00)

// Sources (fields, households, village fences) post jobs; each job names an owner. A pawn may take a job
// owned by its own household, or by its village if it lives there. Servants count as household members.
// During the review or the look under way: `changed`, the holders whose days are allotted anew at its end (their keys: every household's
// at the morning, one the due-queue's slot found no hand for); `arrived`, the tasks posted, slotted into their holders'
// days as they stand at its end (sim/day slotArrived; VB-1758). Null between calls: nothing is kept here from one step to the next.
// `rewoke`, the households reviewed, whose tasks the review made more urgent are slotted again (sim/day reweigh; VB-1854).
let changed: Set<string> | null = null,
  arrived: Job[] | null = null,
  rewoke: number[] | null = null;
// The review or the look is over: what it posted is slotted in, what it made more urgent slotted again, and the days of the holders it
// noted are allotted anew (sim/day).
function* allotNoted(st: State, c: Cal): Rests {
  const noted = changed,
    came = arrived,
    again = rewoke || [];
  changed = arrived = rewoke = null;
  if (!noted || !came) throw new Error('allotNoted: no review or look is under way (sim/jobs)');
  yield* slotArrived(st, came, noted, c, again);
}
const changedFor = (owner: OwnerRef | null) => {
  if (changed && owner) changed.add(ownerKey(owner));
};

// ---- planning by hand (VB-2090; design.md section 15, Planning by hand): a household whose played head has automatic behaviour off
// posts the work of its fields, meadows and wood (the kinds the goal kinds plant, harvest, hay, fell and firewood carry) only for a
// task of its members' plans; its daily chores and the kinds no task carries yet are posted as before (VB-2091: standing orders) ----
const BY_HAND = ['plant', 'harvest', 'hay', 'wood', 'firewood'];
let CARRIED: Set<string> | null = null;
const carried = (k: string) => (CARRIED || (CARRIED = new Set(BY_HAND.flatMap((g) => GOALS[g].kinds)))).has(k);
const carries = (g: string, k: string) => BY_HAND.includes(g) && GOALS[g].kinds.includes(k);
// Whether a rule may post job `key` of kind k at `site` for `owner`: true where planning by hand does not reach; else the task step
// that carries it, or null (held back).
function planned(
  st: State,
  owner: OwnerRef | null,
  key: string,
  k: string,
  site: number,
  project?: unknown,
): true | RecordStep | typeof SUGGEST | null {
  if (owner && owner.type === 'village') return adoptVillage(st, owner.id, key, k, site);
  if (!owner || owner.type !== 'household') return true;
  if (byHand(st, owner.id)) return byHandStep(st, owner.id, key, k, site, project);
  if (!carried(k)) return adoptByKey(st, owner.id, key, k, site);
  // an automatic head adopts what its rule proposes as a task of the household's plan (pawn controller step 3; Kim, 3 Dec)
  const hh = st.households[owner.id];
  if (hh.holder === null) return true;
  let s = taskStep(st, owner.id, key, k, site, carries);
  if (!s) {
    const g = BY_HAND.find((x) => carries(x, k));
    if (!g) return true;
    // a kind whose job draws its own site as it is posted (felling, firewood: sim/wood's draw) is adopted as a task by its job's key,
    // at the drawn tile (handed, below), and leaves with its job; the others as a goal at the rule's tile
    s = adoptTask(st, owner.id, KINDS[k].draw ? { key, kind: k, site } : { kind: g, site });
  }
  if (proposing) proposing.add(s);
  if (hourly) hourly.add(s);
  return s;
}
// A household planned by hand does only what its plan holds (Kim, 10 Dec: "only what you plan"): a job its rule posts is the work of a
// task of its members' plans (a goal kind's at its tile, any other by the job's key), or of a project of its under way; any other is posted as a suggestion
// (SUGGEST): shown, open to nobody (job.named []) until a task of the plan takes it up (the verb plan's op add by its key). A goal kind's
// work not planned is held back, as before.
const SUGGEST = 'suggest';
// A task of household hid's members' or own plans whose goal kind is no field's (the farmstead, a rung, a foundation, an outbuilding,
// a gift) and carries kind k wherever its job stands (the timber at the wood for the booth at the house), or null.
const wholeGoal = (st: State, hid: number, k: string): RecordStep | null =>
  goalTaskOf(
    st,
    hid,
    (g) => g.key === undefined && !BY_HAND.includes(g.kind) && carriesAny(g.kind, k) && !GOALS[g.kind].keyed,
  );
// A goal task of household hid's plans whose steps list job `key`, posted or by its keys (a cart or goods left at a felling, fetched by
// key; a fishing trip), or null.
const stepOfGoal = (st: State, hid: number, key: string): RecordStep | null =>
  goalTaskOf(st, hid, (g) => {
    if (g.key !== undefined || !GOALS[g.kind]) return false;
    const S = goalSteps(st, hid, g.kind, g.site, g);
    return !!S && S.steps.some((y) => (!!y.job && y.job.key === key) || (!!y.keys && y.keys.includes(key)));
  });
// Whether job `key` is of a farm household hid clears for a child (a project plan `plot` of its own: sim/torp, sim/expansion plotJobs and
// plotTimber): its head's project, whose felling, grubbing and clearing are no field's, and whose cottage's timber no separate task's.
const plotOf = (st: State, hid: number, key: string) =>
  projectsOf(st, 'household', hid).some(
    (p) =>
      p.what === 'plot' &&
      (key.startsWith(`plot:v${p.village}.${p.plot}.`) || key === `timber:v${p.village}.${p.plot}`),
  );
function byHandStep(
  st: State,
  hid: number,
  key: string,
  k: string,
  site: number,
  project?: unknown,
): true | RecordStep | typeof SUGGEST | null {
  if (KINDS[k].away || plotOf(st, hid, key)) return true;
  if (carried(k)) return taskStep(st, hid, key, k, site, carries, false);
  const s = taskStep(st, hid, key, k, site, carriesAny, false) || wholeGoal(st, hid, k) || stepOfGoal(st, hid, key);
  if (s) return s;
  for (const p of projectsOf(st, 'household', hid)) {
    const y = p.steps[p.open];
    // the plan the job names, where it names one: an upkeep only offered stays a suggestion beside one the player ordered
    if (y && y.kind === k && (project === undefined || p.id === project)) return p.offered ? SUGGEST : true;
  }
  return SUGGEST;
}
// AI step B1 (Kim, 10 Dec): an automatic head adopts every kind its rules propose for the household as a task of its plan, by the job's
// key, not only the goal kinds' (BY_HAND); a hand-planned household's other kinds post as before (Kim's call pending).
function adoptByKey(st: State, hid: number, key: string, k: string, site: number): true | RecordStep {
  const hh = st.households[hid];
  if (hh.holder === null) return true;
  const s =
    taskStep(st, hid, key, k, site, carries) ||
    (GOALS[k] ? stepOfGoal(st, hid, key) : null) || // a goal of the job's own name the player planned (a memorial stone)
    adoptTask(st, hid, { key, kind: k, site });
  if (proposing) proposing.add(s);
  if (hourly) hourly.add(s);
  return s;
}
// A village's task by its job's key (AI step B1): its alderman adopts what the village's rules propose into the village's plan, as a
// head does; it leaves at the village's review when its rules no longer propose it and no work of it stands.
function adoptVillage(st: State, vid: number, key: string, k: string, site: number): RecordStep {
  const s = villageProposed(st, vid, key) || adoptTask(st, vid, { key, kind: k, site }, 'village');
  if (proposing) proposing.add(s);
  return s;
}
// The village's proposed tasks that carry a job of the village's still standing, kept beside those proposed at its review.
function villageKept(st: State, vid: number, kept: Set<RecordStep>) {
  const mine = st.jobsBy.get(`village:${vid}`);
  if (mine)
    for (const j of mine) {
      const x = villageProposed(st, vid, j.key);
      if (x) kept.add(x);
    }
  return kept;
}
// Village vid's review is over: its tasks not posted again are taken down, and the tasks its alderman adopted that its rules no longer
// propose and no work of which stands leave its plan. Null: no review is under way.
function villageDone(st: State, vid: number, kept: Set<RecordStep> | null) {
  takeDown(st, 'village', vid);
  dropProposed(st, vid, villageKept(st, vid, kept || new Set()), 'village');
  return null;
}
// Every live household's day is to be allotted anew (the morning's review), or, given `step`, that of each whose step it is.
function noteAll(st: State, noted: Set<string>, step: number | null) {
  if (!st.liveHouseholds) throw new Error('st.liveHouseholds is not set (sim/jobs)');
  for (const id of st.liveHouseholds) if (step === null || morningStep(id) === step) noted.add(`household:${id}`);
}
// During a household's review: the steps its rules proposed, whose proposed tasks stay (sim/steps dropProposed). It starts with those
// the due-queue proposed this hour (`hourly`), asked before the reviews (each review is at 5:00, as is the due-queue's first ask).
let proposing: Set<RecordStep> | null = null,
  hourly: Set<RecordStep> | null = null;
// @state job.named (VB-2090; Kim, 2 Dec: several): absent, or the members a task of its household's plan names for it (the step's `who`);
//   no other pawn may take it (sim/eligibility). Written as a rule posts it for its task; another who has it in hand then leaves it, its
//   progress kept.
// @state job.suggested: absent, or true for a job a household planned by hand was suggested and has not planned (open to nobody,
//   named []: SUGGEST above); written here as its rule posts it.
function handed(st: State, j: Job, s: true | RecordStep | typeof SUGGEST): Job {
  if (s === SUGGEST) {
    j.suggested = true;
    j.named = [];
    for (const id of [...j.claims]) if (st.agents[id] && st.agents[id].job === j) release(st, st.agents[id]);
    return j;
  }
  delete j.suggested;
  if (s === true) {
    delete j.named; // a suggestion planned, or the task that named its hands removed
    return j;
  }
  drawnAt(s, j.key, j.site); // an adopted task by key: at its job's drawn tile
  const who = j.owner?.type === 'household' ? handsOf(st, j.owner.id, j.kind, s) : s.who; // a field cut into parts: theirs
  if (!who.length) {
    delete j.named;
    return j;
  }
  const hs = (j.named = [...who]);
  for (const id of [...j.claims])
    if (!hs.includes(id) && st.agents[id] && st.agents[id].job === j) release(st, st.agents[id]);
  return j;
}
// A part of a field is done (sim/work) or its work cut anew (sim/laying): its job is for the hands of the parts still open
on('partsNew', 'sim/jobs', (st: State, j) => {
  const s = j.owner?.type === 'household' ? taskStep(st, j.owner.id, j.key, j.kind, j.site, carriesAny, false) : null;
  if (s && st.jobs.get(j.key) === j) handed(st, j, s);
});
// A suggestion the household's head planned by its key (sim/controller's op add, the event keyPlanned) is open to its hands at once; the
// review the edit asks for names its hands (handed above).
on('keyPlanned', 'sim/jobs', (st: State, { household, key }) => {
  const j = st.jobs.get(key);
  if (!j || !j.suggested || !j.owner || j.owner.type !== 'household' || j.owner.id !== household) return;
  delete j.suggested;
  if (j.named && !j.named.length) delete j.named;
});
// `extra`: fields the job carries beyond the common ones (a task's own data), optional
function post(st: State, key: string, kind: string, owner: OwnerRef | null, site: number, extra?: Record<string, any>) {
  if (!Number.isInteger(site)) throw new Error(`a task ${key} posted on no tile (${site})`); // fails where it is made (VB-255)
  let j = st.jobs.get(key);
  if (!j) {
    // the owner copied: a job shares no object with another record (VB-247)
    j = {
      id: ++st.jobSeq,
      key,
      kind,
      owner: owner && { ...owner },
      site,
      done: 0,
      claims: [],
      posted: st.t,
      step: stepFor(st, owner, kind, site), // the plan's step that opens it (VB-1752; sim/steps)
      ...extra,
    };
    st.jobs.set(key, j);
    if (KINDS[kind].draw) {
      const t = KINDS[kind].draw(st, j);
      if (t >= 0) j.site = t;
    }
    if (!owner) throw new Error(`task ${key} posted with no owner`); // the old code failed here too, reading the owner's type
    const ok = ownerKey(owner);
    let set = st.jobsBy.get(ok);
    if (!set) st.jobsBy.set(ok, (set = new Set()));
    set.add(j);
    if (arrived && owner) arrived.push(j);
  } else if (
    owner &&
    j.owner &&
    j.owner.type === 'pawn' &&
    !st.pawns[j.owner.id]?.alive &&
    ownerKey(owner) !== ownerKey(j.owner)
  ) {
    // a pawn's job asked again under another owner once its pawn has died (a booth's water, whose maker died while others sleep
    // there: heirs seed 42, Extended checks 19 Dec 2026): it passes to the new owner, as a job shares no object with another record
    st.jobsBy.get(ownerKey(j.owner))?.delete(j);
    j.owner = { ...owner };
    const ok = ownerKey(owner);
    let set = st.jobsBy.get(ok);
    if (!set) st.jobsBy.set(ok, (set = new Set()));
    set.add(j);
  }
  j.live = true;
  return j;
}
// A plot's steps and an empty farm's restoration are asked for the whole island, every review hour, whoever owns them.
// a staked booth's raising (VB-1172), a booth's water (VB-1601), a site's steps (VB-787, a plot's; but a farm's own site's, j.home,
// asked at its farm: sim/sites farmWork, VB-1937), a building's timber trips (`isle`: sim/building timberWork), which are their household's: its
// own review does not take them down, so that a tree half felled is gone on with and the morning's plan holds them (Kim, 28 Dec 2026)
const islandJob = (j: Job) => (!!j.plot && !j.home) || j.kind === 'restore' || j.kind === 'booth' || !!j.isle;
// The due-queue's ask of each time-bound kind: its own rule (a shared rule, as the byre's, posts only that kind there).
const DUE_RULES: AskRule[][] = [];
afterLoad('sim/jobs', 35, () => DUE_RULES.push(...WINDOWED.map((k) => [ruleOf(k)]))); // once sim/plandays has its WINDOWED
// A job no longer posted goes once nobody works it; a land project's at once, its hands freed (its project ended, sim/stakes).
function sweep(st: State, j: Job) {
  if (j.live || (j.claims.length && !KINDS[j.kind].project)) return;
  if (j.claims.length) freeHands(st, j, -1);
  slotOut(st, j); // its hours back to the members it was given to (sim/day)
  dropJob(st, j);
}
// The island's jobs not posted again are taken down, and a land project's job that has ended (sim/stakes) at once (see refreshJobs).
function sweepIsland(st: State) {
  for (const j of st.jobs.values()) {
    if (islandJob(j)) sweep(st, j);
    else if (KINDS[j.kind].project && j.farm && !onProject(st, j)) {
      j.live = false;
      sweep(st, j);
    }
  }
}
VB.counter(
  'oppAsk',
  "Calls of a kind's `available` rule: by the reviews of the plans, the due-queue and members looking for work (sim/jobs; VB-258, VB-249)",
);
// A holder's review is over: its tasks not posted again are taken down.
function takeDown(st: State, type: string, id: number) {
  const mine = st.jobsBy.get(`${type}:${id}`);
  if (mine) for (const j of mine) if (!islandJob(j)) sweep(st, j);
}
// Household hid's review is over: the tasks its head adopted that its rules no longer propose leave its plan; planned by hand, the head
// adopts nothing and keeps what it adopted before as its own (sim/steps keepProposed). Null: no review is under way.
function dropUnproposed(st: State, hid: number, kept: Set<RecordStep> | null) {
  if (byHand(st, hid)) keepProposed(st, hid);
  else dropProposed(st, hid, carrying(st, hid, kept || new Set()));
  return null;
}
// Whether adopted step s of household hid carries a job of the household's still standing (sim/controller tidy keeps it then).
function standing(st: State, hid: number, s: RecordStep) {
  const mine = st.jobsBy.get(`household:${hid}`);
  if (mine) for (const j of mine) if (taskStep(st, hid, j.key, j.kind, j.site, carries) === s) return true;
  return false;
}
// `kept` with the steps that carry a job of household hid still standing (one in hand, its rule no longer posting it): an adopted task
// stays while its rule proposes it or its work stands.
function carrying(st: State, hid: number, kept: Set<RecordStep>) {
  const mine = st.jobsBy.get(`household:${hid}`);
  if (mine)
    for (const j of mine) {
      const s = taskStep(st, hid, j.key, j.kind, j.site, carries);
      if (s) kept.add(s);
    }
  return kept;
}
// A review hour's records begun empty: the households changed, the tasks arrived, the households reviewed, the steps proposed.
function begin() {
  arrived = [];
  rewoke = [];
  hourly = new Set();
  return (changed = new Set<string>());
}
// Whether household hid's farm is looked at in this review: the only one asked for, or those whose step of the morning it is. A farm held
// in trust posts nothing of its own: its trustee works its fields as its own (VB-309).
const looksNow = (st: State, hid: number, only: number | null, step: number | null) =>
  (only === null || hid === only) && (step === null || morningStep(hid) === step) && !trustOf(st, hid);
// Each review hour (VB-249; design.md section 7, Planning days): the due-queue opens the time-bound kinds that fall due (sim/plans); each
// holder whose plan is due a review (its planning day, a window closing, a store crossing a target) has it reviewed: each kind says where
// it is available for the holder (sim/kinds, `available`), asked in the order of ASK, which is the jobs' ids; what it reports is posted
// and the holder's tasks it no longer reports are taken down. Between reviews the tasks stand. `everyone` reviews every holder now (tests).
// `only`: the household whose plan the player has just edited, reviewed at once and alone (editedNow), the due-queue, the villages and
// the island left to the hour's review. `step`: the step of the night, whose share of the day's planning is done
// (sim/plandays MORNING); null: the whole review in one.
function refreshJobs(st: State, c: Cal, everyone = false, onlyHh: number | null = null, step: number | null = null) {
  finish(refreshSteps(st, c, everyone, onlyHh, step));
}
// The same, a rest after each household and village (sim/rests).
function* refreshSteps(st: State, c: Cal, everyone: boolean, onlyHh: number | null, step: number | null): Rests {
  const hour = c.day * DAY + c.hour,
    noted = begin();
  // a rule calls put for each job it would post: of the kind asked, owned by the farm's household, unless it names them; `only` keeps
  // the due-queue's ask to its kind
  let kind: string | null = null,
    own: OwnerRef | null = null,
    only: string | null = null,
    gave = false,
    opened: Job[] | null = null;
  const put = (key: string, site: number, extra?: Record<string, unknown>, k = kind, owner = own) => {
    if (only && k !== only) return;
    gave = true; // held back for the plan, the due-queue asks again the next hour: a task added in the window is posted then
    if (k === null) throw new Error(`a task ${key} posted with no kind (sim/jobs)`);
    const s = planned(st, owner, key, k, site, extra?.project);
    if (!s) return;
    if (opened && !st.jobs.has(key)) opened.push(handed(st, post(st, key, k, owner, site, extra), s));
    else handed(st, post(st, key, k, owner, site, extra), s);
  };
  const ask = (rules: AskRule[], holder: Household | null, at: unknown, f?: Farmstead) => {
    VB.count.oppAsk += rules.length;
    for (let i = 0; i < rules.length; i++) {
      kind = rules[i][0];
      rules[i][1](st, holder, at, c, put, f);
    }
  };
  // ---- the due-queue: each entry asks its kind for its household, and takes down that kind's tasks it no longer reports. A task it
  // opens is slotted into the household's day as it stands (sim/day slotIn; VB-1558), but at the hours every day is allotted anew ----
  const due = onlyHh === null && step !== 0 ? dueNow(st, hour, step) : [],
    gaveAt: boolean[] = [],
    whole = everyone || c.hour === WORK[0] - 1;
  for (const [, id, k] of due) {
    const hh = st.households[id],
      K = WINDOWED[k],
      f = hh.farmstead === null ? null : st.farmsteads[hh.farmstead];
    gave = false;
    if (f && f.household === id && !trustOf(st, id)) {
      const mine = st.jobsBy.get(`household:${id}`);
      if (mine) for (const j of mine) if (j.kind === K) j.live = false;
      only = K;
      own = { type: 'household', id };
      const rule = DUE_RULES[k],
        came: Job[] | null = arrived;
      // what is opened is slotted here, not at the review's end
      arrived = null;
      opened = [];
      const S = ASK.stages[K];
      if (S) {
        for (const fd of f.fields) if (S.includes(fd.stage)) ask(rule, hh, fd, f);
        // the fields of a farm it holds in trust, as its own (VB-309)
        for (const g of heldFarms(st, id)) for (const fd of g.fields) if (S.includes(fd.stage)) ask(rule, hh, fd, g);
      } else ask(rule, hh, f, f);
      const fresh = opened;
      arrived = came;
      opened = null;
      only = null;
      const now = st.jobsBy.get(`household:${id}`);
      if (now) for (const j of now) if (j.kind === K && !j.claims.length) sweep(st, j);
      for (const j of fresh)
        if (whole || !j.live || j.owner.type !== 'household' || j.owner.id !== id || !slotIn(st, hh, j, c, true))
          changedFor(j.owner);
    }
    gaveAt.push(gave);
    yield;
  }
  if (due.length) again(st, due, gaveAt, hour);
  // ---- the reviews ----
  // The houses and greens no field or meadow is made next to, once an hour for the farms' looks for land, when one looks: no house is
  // built during the review (VB-227: each farm built the set anew, farms times farms a day).
  let built: Set<number> | null = null;
  const review = (type: PartyKind, id: number) => {
    const plan = planOf(st, type, id),
      why = plan && (everyone ? 'day' : reviewWhy(st, plan, hour, c) || (edited(plan) ? 'edit' : null));
    if (!why) return null;
    const mine = st.jobsBy.get(`${type}:${id}`),
      byPlayer = edited(plan); // its head edited its tasks: its day is allotted anew once they are posted (sim/plans replan)
    if (mine) for (const j of mine) if (!islandJob(j)) j.live = false;
    reviewed(st, plan, c, why);
    if (byPlayer) changedFor({ type: type as OwnerRef['type'], id });
    // what the review posts is slotted into the day as it stands, and what its stores or windows made more urgent is slotted again
    // (VB-1854); the day is weighed whole at the morning (VB-1758: it was allotted whole at each review; Kim, 3 Dec: not at 14:00)
    if (type === 'household') {
      if (!rewoke) throw new Error('a household reviewed with no review under way (sim/jobs)');
      rewoke.push(id);
    }
    return plan;
  };
  for (const f of st.farmsteads) {
    if (f.household === null || !looksNow(st, f.household, onlyHh, step)) continue;
    const hh = st.households[f.household],
      plan = review('household', hh.id);
    if (!plan) continue;
    own = { type: 'household', id: hh.id };
    proposing = new Set(hourly);
    for (const g of [f, ...heldFarms(st, hh.id)])
      for (const fd of g.fields) {
        const rules = ASK.fieldAt[fd.stage];
        if (rules) ask(rules, hh, fd, g);
      }
    ask(ASK.farm, hh, f, f);
    // A choice, not an availability: the plan's land step, a new field, or a meadow once the fields are enough, at the review (balance
    // review: households in every scenario look, and those short of land searched in vain every hour; sim/plans).
    if (st.makeFields) landStep(st, plan, f, hh, built || (built = builtTiles(st)));
    ask(ASK.farmAfterPlans, hh, f, f);
    takeDown(st, 'household', hh.id);
    proposing = dropUnproposed(st, hh.id, proposing);
    yield;
  }
  own = null;
  if (onlyHh !== null || step) return yield* endReview(st, c, noted, step !== null, step);
  // a village's review asks only the kinds of the routines its meeting chose this year (VB-257); the others post nothing
  for (const v of st.villages) {
    const plan = review('village', v.id);
    if (!plan || !('routinesBy' in plan)) continue;
    proposing = new Set();
    VB.count.oppAsk += ASK.village.length;
    for (let i = 0; i < ASK.village.length; i++) {
      kind = ASK.village[i][0];
      if (kind === null || routineAsks(plan, kind)) ASK.village[i][1](st, v, v, c, put, undefined);
    }
    proposing = villageDone(st, v.id, proposing);
    // A task it posts is slotted into its households' days (post), one taken down leaves them (sweep); its review alone changes
    // nobody's day (VB-1554).
    yield;
  }
  // ---- the island: plots, and empty farms being restored, every review hour; and a farm's land project that has ended (given up,
  // or contested away, sim/stakes) takes its task down at once, its hands freed, whatever the holder's planning day ----
  for (const j of st.jobs.values()) if (islandJob(j)) j.live = false;
  ask(ASK.island, null, null);
  sweepIsland(st);
  if (step === 0) arrived = []; // every day is allotted after it, on its household's step
  yield* endReview(st, c, noted, step === null && whole, null);
}
// A review's end: each morning every household's day is allotted, over the whole working day (Kim, 3 Dec: no longer again at 14:00,
// VB-1546; `whole`; given `step`, those whose step it is); in the day, what was posted is slotted in (VB-1758).
function* endReview(st: State, c: Cal, noted: Set<string>, whole: boolean, step: number | null): Rests {
  if (whole) noteAll(st, noted, step);
  yield* allotNoted(st, c);
  hourly = null;
  if (whole && step === null && c.hour === MORNING.hour) yield* morningAsks(st, c);
}
// A step of the night (sim/clock): its share of the day's planning, or on the last the asks between households. On the first each household
// counts what it can spare, for its neighbours to plan by (sim/board).
function* morningReview(st: State, now: Cal, step: number): Rests {
  const c = cal(now.day * DAY + MORNING.hour); // planned as of the first review hour
  if (step === 0) countAll(st);
  yield;
  if (step === MORNING.last) yield* morningAsks(st, c);
  else yield* refreshSteps(st, c, false, null, step);
}
onStanding(standing);
// The player edited its household's plan (sim/plans replan; Kim, 17 Dec: a task added to the plan is estimated rightly at once, and its
// hands may take it up at once): the household is reviewed now, alone, so that what the edit asks is posted and given to its hands then,
// not at the next review hour. Not inside a review under way (one of its own rules issuing the plan): that review takes the edit.
// editsWait: a test of the plan's ops on the work that stands before a review has the edits wait for the review hour, as before.
let editsWait = false;
const waitEdits = (on: boolean) => (editsWait = on);
on('planEdited', 'sim/jobs', (st: State, { household }) => {
  const hh = st.households[household];
  if (editsWait || hourly !== null || !hh || hh.dissolved || hh.farmstead === null) return;
  refreshJobs(st, cal(st.t), false, household);
});
// The jobs household hid was suggested and has not planned (job.suggested), in the order posted
const suggestedTo = (st: State, hid: number) =>
  [...(st.jobsBy.get(`household:${hid}`) || [])].filter((j) => j.suggested).sort((a, b) => a.id - b.id);
export { post, refreshJobs, refreshSteps, morningReview, waitEdits, suggestedTo };

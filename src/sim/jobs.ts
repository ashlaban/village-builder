// @sys sim/jobs [agency]: the job board: a task posted and taken down; each review hour the due-queue's and the reviews' asks of the kinds' rules
import type { OwnerRef, State, Job, Household, Farmstead, Agent, RecordStep } from '../types.ts';
import type { Cal } from './rules.ts';
import * as VB from '../vb.ts';
import { WORK, TICKS } from './rules.ts';
import { CHILD, MATCH } from './roles.ts';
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
  plannersIn,
} from './steps.ts';
import { trustOf, heldFarms } from './ownership.ts';
import { age } from './records.ts';
import { onProject, projectsOf } from './projects.ts';
import { builtTiles } from './fieldplans.ts';
import { KINDS, ASK, GOALS, rule as ruleOf } from './kinds.ts';
import type { AskRule } from './kinds.ts';
import { ownerKey } from './work.ts';
import { freeHands, dropJob, release } from './agents.ts';
import { routineAsks } from './routines.ts';
import { reviewWhy, mayLook, WINDOWED, dueNow, again } from './plandays.ts';
import { planOf, reviewed, landStep } from './plans.ts';
import * as Levies from './levies.ts';
import { slotArrived, slotOut, slotIn, recurHolds } from './day.ts';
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
const allotNoted = (st: State, c: Cal) => {
  const noted = changed,
    came = arrived,
    again = rewoke || [];
  changed = arrived = rewoke = null;
  if (!noted || !came) throw new Error('allotNoted: no review or look is under way (sim/jobs)');
  slotArrived(st, came, noted, c, again);
};
const changedFor = (owner: OwnerRef | null) => {
  if (changed && owner) changed.add(ownerKey(owner));
};

// ---- planning by hand (VB-2090; design.md section 15, Planning by hand): a household whose played head has automatic behaviour off
// posts the work of its fields, meadows and wood (the kinds the goal kinds plant, harvest, hay, fell and firewood carry) only for a
// task of its members' plans; its daily chores and the kinds no task carries yet are posted as before (VB-2091: standing orders) ----
const BY_HAND = ['plant', 'harvest', 'hay', 'fell', 'firewood'];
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
): true | RecordStep | typeof SUGGEST | null {
  if (owner && owner.type === 'household' && !recurHolds(st, owner.id, k)) return null; // a chore dropped from a plan by hand
  if (owner && owner.type === 'village') return adoptVillage(st, owner.id, key, k, site);
  if (!owner || owner.type !== 'household') return true;
  if (byHand(st, owner.id)) return byHandStep(st, owner.id, key, k, site);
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
// task of its members' plans (a goal kind's at its tile, any other by the job's key), of a recurring chore of its plan (sim/day
// recurHolds), or of a project of its under way; any other is posted as a suggestion (SUGGEST): shown, open to nobody (job.named [])
// until a task of the plan takes it up (the verb plan's op add by its key). A goal kind's work not planned is held back, as before.
const SUGGEST = 'suggest';
// A task of household hid's members' or own plans whose goal kind is no field's (the farmstead, a rung, a foundation, an outbuilding,
// a gift) and carries kind k wherever its job stands (the timber at the wood for the booth at the house), or null.
function wholeGoal(st: State, hid: number, k: string): RecordStep | null {
  const hp = planOf(st, 'household', hid),
    lists = [hp ? hp.ahead : [], ...plannersIn(st, hid).map((id) => st.plans.pawns.get(id)?.ahead ?? [])];
  for (const list of lists)
    for (const x of list) {
      const g = x.what.goal;
      if (g && g.key === undefined && !BY_HAND.includes(g.kind) && carriesAny(g.kind, k)) return x;
    }
  return null;
}
// Whether a task of goal kind g carries a job of kind k (any goal kind: the farmstead's booth, a rung's building, a gift's carrying).
const carriesAny = (g: string, k: string) => !!GOALS[g] && GOALS[g].kinds.includes(k);
function byHandStep(
  st: State,
  hid: number,
  key: string,
  k: string,
  site: number,
): true | RecordStep | typeof SUGGEST | null {
  if (carried(k)) return taskStep(st, hid, key, k, site, carries, false);
  const s = taskStep(st, hid, key, k, site, carriesAny, false) || wholeGoal(st, hid, k);
  if (s) return s;
  const plan = planOf(st, 'household', hid);
  if (plan && plan.ahead.some((x) => x.what.recur === k)) return true;
  for (const p of projectsOf(st, 'household', hid)) {
    const y = p.steps[p.open];
    if (y && y.kind === k) return true;
  }
  return SUGGEST;
}
// AI step B1 (Kim, 10 Dec): an automatic head adopts every kind its rules propose for the household as a task of its plan, by the job's
// key, not only the goal kinds' (BY_HAND); a hand-planned household's other kinds post as before (Kim's call pending).
function adoptByKey(st: State, hid: number, key: string, k: string, site: number): true | RecordStep {
  const hh = st.households[hid];
  if (hh.holder === null) return true;
  const s = taskStep(st, hid, key, k, site, carries) || adoptTask(st, hid, { key, kind: k, site });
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
// Every live household's day is to be allotted anew (the morning's review).
function noteAll(st: State, noted: Set<string>) {
  if (!st.liveHouseholds) throw new Error('st.liveHouseholds is not set (sim/jobs)');
  for (const id of st.liveHouseholds) noted.add(`household:${id}`);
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
    if (j.named && !j.named.length) delete j.named; // a suggestion planned
    return j;
  }
  drawnAt(s, j.key, j.site); // an adopted task by key: at its job's drawn tile
  if (!s.who.length) {
    delete j.named;
    return j;
  }
  const hs = (j.named = [...s.who]);
  for (const id of [...j.claims])
    if (!hs.includes(id) && st.agents[id] && st.agents[id].job === j) release(st, st.agents[id]);
  return j;
}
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
  }
  j.live = true;
  return j;
}
// A plot's steps and an empty farm's restoration are asked for the whole island, every review hour, whoever owns them.
// a staked booth's raising (VB-1172), a booth's water (VB-1601), a site's steps (VB-787; but a farm's own site's, j.home, asked at its
// farm: sim/sites farmWork, VB-1937)
const islandJob = (j: Job) =>
  !!j.plot ||
  (j.siteId !== undefined && !j.home) ||
  j.kind === 'restore' ||
  j.kind === 'booth' ||
  j.kind === 'boothwater';
// The due-queue's ask of each time-bound kind: its own rule (a shared rule, as the byre's, posts only that kind there).
const DUE_RULES = WINDOWED.map((k) => [ruleOf(k)]);
// What a member without a task asks: the household's kinds but those the due-queue opens.
const unwindowed = (rules: AskRule[]) => rules.filter((e) => e[0] === null || !WINDOWED.includes(e[0]));
const LOOK: { farm: AskRule[]; farmAfterPlans: AskRule[]; fieldAt: Record<string, AskRule[]> } = {
  farm: unwindowed(ASK.farm),
  farmAfterPlans: unwindowed(ASK.farmAfterPlans),
  fieldAt: {},
};
for (const [g, rules] of Object.entries(ASK.fieldAt)) {
  const kept = unwindowed(rules);
  if (kept.length) LOOK.fieldAt[g] = kept;
}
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
// Each review hour (VB-249; design.md section 7, Planning days): the due-queue opens the time-bound kinds that fall due (sim/plans); each
// holder whose plan is due a review (its planning day, a window closing, a store crossing a target) has it reviewed: each kind says where
// it is available for the holder (sim/kinds, `available`), asked in the order of ASK, which is the jobs' ids; what it reports is posted
// and the holder's tasks it no longer reports are taken down. Between reviews the tasks stand. `everyone` reviews every holder now (tests).
function refreshJobs(st: State, c: Cal, everyone = false) {
  const hour = Math.floor(st.tick / TICKS),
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
    const s = planned(st, owner, key, k, site);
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
  const due = dueNow(st, hour),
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
      // a task with a deadline today that waits unmanned, opened before: slotted anew, so that its hand is called (slotIn)
      if (gave && KINDS[K].late && now && !whole)
        for (const j of [...now])
          if (j.kind === K && !j.claims.length && !fresh.includes(j) && !slotIn(st, hh, j, c)) changedFor(j.owner);
    }
    gaveAt.push(gave);
  }
  again(st, due, gaveAt, hour);
  // ---- the reviews ----
  // The houses and greens no field or meadow is made next to, once an hour for the farms' looks for land, when one looks: no house is
  // built during the review (VB-227: each farm built the set anew, farms times farms a day).
  let built: Set<number> | null = null;
  const review = (type: string, id: number) => {
    const plan = planOf(st, type, id),
      why = plan && (everyone ? 'day' : reviewWhy(st, plan, hour, c));
    if (!why) return null;
    const mine = st.jobsBy.get(`${type}:${id}`);
    if (mine) for (const j of mine) if (!islandJob(j)) j.live = false;
    reviewed(st, plan, c, why);
    // what the review posts is slotted into the day as it stands, and what its stores or windows made more urgent is slotted again
    // (VB-1854); the day is weighed whole at the morning (VB-1758: it was allotted whole at each review; Kim, 3 Dec: not at 14:00)
    if (type === 'household') {
      if (!rewoke) throw new Error('a household reviewed with no review under way (sim/jobs)');
      rewoke.push(id);
    }
    return plan;
  };
  for (const f of st.farmsteads) {
    // a farm held in trust posts nothing of its own: its trustee works its fields as its own (VB-309)
    if (f.household === null || trustOf(st, f.household)) continue;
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
  }
  own = null;
  // a village's review asks only the kinds of the routines its meeting chose this year (VB-257); the others post nothing
  for (const v of st.villages) {
    const plan = review('village', v.id);
    if (!plan || !('routines' in plan)) continue;
    proposing = new Set();
    VB.count.oppAsk += ASK.village.length;
    for (let i = 0; i < ASK.village.length; i++) {
      kind = ASK.village[i][0];
      if (kind === null || routineAsks(plan, kind)) ASK.village[i][1](st, v, v, c, put, undefined);
    }
    proposing = villageDone(st, v.id, proposing);
    // A task it posts is slotted into its households' days (post), one taken down leaves them (sweep); its review alone changes
    // nobody's day (VB-1554).
  }
  // ---- the island: plots, and empty farms being restored, every review hour; and a farm's land project that has ended (given up,
  // or contested away, sim/stakes) takes its task down at once, its hands freed, whatever the holder's planning day ----
  for (const j of st.jobs.values()) if (islandJob(j)) j.live = false;
  ask(ASK.island, null, null);
  sweepIsland(st);
  // each morning every household's day is allotted, over the whole working day (Kim, 3 Dec: no longer again at 14:00, VB-1546); in the
  // day, what was posted is slotted in (VB-1758)
  if (c.hour === WORK[0] - 1 || everyone) noteAll(st, noted);
  allotNoted(st, c);
  hourly = null;
}
// A member without a task acts on the household's opportunities (design.md section 7, Acting without the plan; VB-249): when matching
// gave it none of the plan's tasks, the kinds of its household's fields and farm are asked as a review asks them, at most once a
// household a day (sim/plans, mayLook), and what they report is posted for it to take; nothing is taken down. The pawns whose household
// looked, to be matched again. A levied member past its levy today does not look (VB-1762: no rule fills its own hours).
function lookForWork(st: State, idle: Agent[], c: Cal) {
  const out: Agent[] = [],
    looked = new Set<number>();
  let kind: string | null = null,
    own: OwnerRef | null = null;
  changed = new Set();
  arrived = [];
  const put = (key: string, site: number, extra?: Record<string, unknown>, k = kind, owner = own) => {
    if (k === null) throw new Error(`a task ${key} posted with no kind (sim/jobs)`);
    const s = planned(st, owner, key, k, site);
    if (s) handed(st, post(st, key, k, owner, site, extra), s);
  };
  const ask = (rules: AskRule[], holder: Household, at: unknown, f: Farmstead) => {
    VB.count.oppAsk += rules.length;
    for (let i = 0; i < rules.length; i++) {
      kind = rules[i][0];
      rules[i][1](st, holder, at, c, put, f);
    }
  };
  for (const a of idle) {
    const p = st.pawns[a.id],
      hh = p.household === null ? null : st.households[p.household];
    if (!hh || hh.dissolved || hh.farmstead === null || age(st, p) < CHILD.from) continue;
    // a levied member with no levy left today is on its own hours: nothing is looked up to fill them (VB-1762)
    if (Levies.levied(st, hh, p) && !(Levies.capacity(st, hh, p, c) > 1e-9)) continue;
    const f = st.farmsteads[hh.farmstead],
      plan = planOf(st, 'household', hh.id);
    if (f.household !== hh.id || !plan) continue;
    if (looked.has(hh.id)) {
      out.push(a);
      continue;
    }
    if (!mayLook(plan, c.day)) continue;
    looked.add(hh.id);
    own = { type: 'household', id: hh.id };
    for (const g of [f, ...heldFarms(st, hh.id)])
      for (const fd of g.fields) {
        const rules = LOOK.fieldAt[fd.stage];
        if (rules) ask(rules, hh, fd, g);
      }
    ask(LOOK.farm, hh, f, f);
    ask(LOOK.farmAfterPlans, hh, f, f);
    out.push(a);
  }
  allotNoted(st, c);
  return out;
}
onStanding(standing);
export { post, refreshJobs, lookForWork };

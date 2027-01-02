// @sys sim/fit [agency]: a posted job weighed for a pawn: the job's urgency, the pawn's priority for it by role, plot, claim or custom, its score
import type { CommandOf, State, Household, Pawn, Agent, Job, Source } from '../types.ts';
import { WORK, cal, type Cal } from './rules.ts';
import { ROLES, CHILD, MATCH, absentMask } from './roles.ts';
import * as Rules from './registry.ts';
import { hexSteps } from './hex.ts';
import * as Value from './value.ts';
import { villageOf, age, landless } from './records.ts';
import { claimPrio } from './farmclaims.ts';
import { commonPrio } from './commons.ts';
import { KINDS, isOpen, carriedOn } from './kinds.ts';
import * as Days from './days.ts';
import * as Hands from './hands.ts';
import { eligible } from './eligibility.ts';
import { bed } from './pose.ts';
import { planOf } from './plans.ts';
import * as Grants from './grants.ts';
import * as Levies from './levies.ts';
import { goingHome } from './standing.ts';
import { atLeast } from './ages.ts';
import { dayOff } from './worn.ts';
import { orderHour } from './asks.ts';
// less the walk, the bars to taking it, the bid; why an idle pawn has no work. Read-only, drawing nothing: read by the head's day and the
// pawn on duty (sim/day) and by the Actions list (sim/opportunities), which choose by it and take with the one command (workCommand)

// @tunable PLOT_PRIO: who clears a new plot, by role
// Who clears a new plot for the village (see sim/expansion): by role; those waiting for the plot take 9 whatever their role.
const PLOT_PRIO: Record<string, number> = { waiting: 9, farmhand: 7, maid: 7, son: 5, daughter: 5, farmer: 3 };
// A job's weight in a bid, as its kind says (sim/kinds).
// `memo`, a Map the caller makes for one allotment or one round of help, holds the urgencies worked out in it (VB-453): a job's urgency
// takes no pawn, so each is worked out once and read for every bid; the caller drops it with the call.
const urgency = (st: State, j: Job, c: Cal, memo?: Map<Job, number>) => {
  if (!memo) return urgencyOf(st, j, c);
  let u = memo.get(j);
  if (u === undefined) memo.set(j, (u = urgencyOf(st, j, c)));
  return u;
};
// A kind's weight in a bid: its own urgency rule where it has one (a worth with floors, the frost, a need), else its worth read as an
// urgency (sim/value urgencyOf: one value, the days of survival an hour of it adds), else the weight of other work.
const urgencyOf = (st: State, j: Job, c: Cal) => {
  const kind = KINDS[j.kind];
  const own = kind.urgency
    ? kind.urgency(st, j, c, MATCH.urgency)
    : kind.worth
      ? Value.urgencyOf(kind.worth(st, j, c))
      : MATCH.urgency.other;
  return kind.orders && j.owner.type === 'household' ? Math.max(own, ordersUrgency(st, j, kind.orders(j))) : own;
};
// What work on goods neighbours ordered weighs: as other work does, no longer a craft for the slack (Kim, 22 Dec 2026: work for orders is
// ordinary work; VB-2224), and more where the food an hour of it pays (sim/asks orderHour) is worth more, weighed as a crop's is, by the
// stores it comes to when it is handed over, a season on (ORDER_WAIT, Proposed); 0 where none of the goods is ordered of the household.
const ORDER_WAIT = 1;
function ordersUrgency(st: State, j: Job, goods: readonly string[]) {
  const hh = st.households[j.owner.id],
    pays = orderHour(st, hh, goods);
  if (!(pays > 0)) return 0;
  return Math.max(MATCH.urgency.other, Value.urgencyOf(Value.worth(Value.foodDays(st, hh, pays, ORDER_WAIT), 1)));
}
// A pawn's fit for a job: its role's priority for the kind times the job's urgency, less the walk; a job of a kind the household lives
// by (`vital`, sim/kinds carriedOn) is weighed with no walk taken off, since it must be done wherever it lies (VB-1582; design.md,
// Water by the site, How it is ranked). The head allots by it (allot); a
// pawn on duty or lent bids it for the tasks of the household it works for, where a job that k pawns already work gets join^k of the
// bid (VB-102).
// The holder's priority for a field job (VB-318): its role's, less what others' work on its land and their payments leave it (the
// contributions to `fieldPrio`, a product: sim/class), read for a holder only, whose household is the rule's context. Allocates nothing.
export type FieldCtx = { pr: number; hh: Household | null };
const FIELD_CTX: FieldCtx = { pr: 0, hh: null };
Rules.declare({
  id: 'fieldPrio',
  owner: 'sim/fit',
  combine: 'product',
  base: (st: State, c: FieldCtx) => c.pr,
  clamp: [0, 10],
});
function holderField(st: State, p: Pawn, j: Job, pr: number) {
  if (!j.field || !(pr > 0) || p.household === null) return pr;
  const hh = st.households[p.household];
  if (hh.holder !== p.id || !hh.livelihood) return pr; // none until it first takes in or pays something that counts
  FIELD_CTX.pr = pr;
  FIELD_CTX.hh = hh;
  return Rules.value(st, 'fieldPrio', FIELD_CTX);
}
// A site's job (VB-787; sim/sites, j.party its party): its members of 14 and over, but a mother who nurses, at the first of PLOT_PRIO;
// nobody else.
const sitePrio = (st: State, p: Pawn, j: Job) => {
  const party = j.party;
  if (!party) throw new Error(`fit: site job ${j.key} has no party`);
  return party.includes(p.id) && atLeast(st, p, 'youth') && !((p.nursingUntil ?? 0) > st.t) ? PLOT_PRIO.waiting : 0;
};
const plotPrio = (st: State, p: Pawn) => (landless(st).includes(p.id) ? PLOT_PRIO.waiting : PLOT_PRIO[p.role] || 0);
// The holder's rank of job j with the absent roles' ranks (`stand`): the ranks sim/kinds makes at load; none before that.
const roleRank = (p: Pawn, j: Job, stand: number) => {
  const ranks = ROLES[p.role].ranks;
  if (!ranks) throw new Error(`fit: role ${p.role} has no ranks (sim/kinds makes them at load)`);
  return ranks[stand][j.kind] || 0;
};
// Role priority for a job: by plot, by claim on an empty farm (sim/farmclaims), by the village's custom on a common field (sim/commons,
// VB-100), by the kind's own `rank` where it declares one (VB-362: spinning and weaving, by a practice and the pawn's sex), else by
// role and kind, the holder's with the ranks of the roles its household lacks (`stand`, the mask of sim/roles absentMask its caller
// made for the holder, else 0; VB-1545).
const prioOf = (st: State, p: Pawn, j: Job, stand = 0) => {
  const kind = KINDS[j.kind];
  return j.party
    ? sitePrio(st, p, j)
    : j.plot && !j.home // a farm's own cottage (j.home) is its household's work, ranked by role (sim/sites farmWork)
      ? plotPrio(st, p)
      : j.claim
        ? claimPrio(st, p, j)
        : j.common
          ? commonPrio(st, p, j)
          : kind.rank
            ? kind.rank(st, p, j, stand)
            : holderField(st, p, j, roleRank(p, j, stand));
};
// Whether the head allots member id the day: not a child under 7, one away from home (VB-287, VB-783), the player's pawn while it is
// commanded, or one on a day owed elsewhere (sim/days) or lent as a hand.
// Whether pawn p's day is its own, outside its household's: a command by hand in its queue, or its own plan as its household's head (the
// head on its own plan plans the household; Kim, 4 Dec: a member on its own plan takes its household's day first, so it is allotted)
const ownDay = (st: State, p: Pawn) => {
  const c = p.control;
  if (!c) return false;
  if (c.queue.some((q) => !q.plan)) return true;
  if (c.auto) return c.queue.length > 0;
  const hh = p.household === null ? null : st.households[p.household],
    own = st.plans && st.plans.pawns.get(p.id);
  // a member fed by nothing (no plan of its own yet: sim/steps planners) stays idle, outside its household's day (Kim, 3 Dec)
  // nor a member of a household with no living head to lay out its day
  return (
    !hh || hh.holder === null || hh.holder === p.id || !st.pawns[hh.holder].alive || !own || own.lastTask === undefined
  );
};
// Whether pawn p is kept from work today: away, or ill (VB-1758: an illness keeps its pawn from work).
const laidUp = (st: State, p: Pawn) => st.agents[p.id].away !== undefined || p.ill !== undefined;
const allotted = (st: State, p: Pawn) =>
  atLeast(st, p, 'child') &&
  !laidUp(st, p) &&
  !ownDay(st, p) &&
  Days.on(st, p.id) === null &&
  Hands.on(st, p.id) === null &&
  !dayOff(st, p.id) && // its own wedding (Kim, 28 Dec 2026), or a rest planned for it (Kim, 2 Jan 2027)
  !Grants.on(st, p.id); // on leave (VB-1555; its head's dated grant, VB-1763)
// The stand mask of pawn p (VB-1545): the roles its household lacks today when p is the holder at work, else 0. A pass over the
// household's members, for a reader outside an allotment (fit); allot makes it once from its own list.
function standOf(st: State, p: Pawn) {
  const hh = p.household === null ? null : st.households[p.household];
  if (!hh || hh.holder !== p.id || !allotted(st, p)) return 0;
  return absentMask(
    p.id,
    hh.members.map((id) => st.pawns[id]).filter((q) => q.died === null && allotted(st, q)),
  );
}
// The join factor for n hands already at job j: MATCH.join ** n, or 1 for a kind worked all together (VB-120: a work day).
const joined = (j: Job, n: number) => (KINDS[j.kind].together ? 1 : MATCH.join ** n);
const floored = (pr: number, v: number) => (pr > MATCH.poorFit ? Math.max(v, MATCH.floor) : v);
// A pawn's score for a job, before the join factor; null when the pawn will not take it: a child under 7, younger than the kind's
// minAge (VB-136: herding from 8), or not its work.
const tooYoung = (st: State, p: Pawn, j: Job) => {
  const minAge = KINDS[j.kind].minAge;
  return (p.role === 'child' && !atLeast(st, p, 'child')) || (minAge && age(st, p) < minAge);
};
// Whether job j is work pawn p does at all, wherever it is: of an age for it, and of its rank
const does = (st: State, p: Pawn, j: Job) => rank(st, p, j) !== null;
// Pawn p's rank for job j, nothing of the job's urgency or the walk in it, or null where it is not its work
const rank = (st: State, p: Pawn, j: Job, stand = 0) => {
  const pr = tooYoung(st, p, j) ? 0 : prioOf(st, p, j, stand);
  return pr > 0 ? pr : null;
};
function score(st: State, p: Pawn, j: Job, c: Cal, memo?: Map<Job, number>, stand = 0) {
  if (tooYoung(st, p, j)) return null;
  const pr = prioOf(st, p, j, stand);
  if (pr <= 0) return null;
  // the walk from where its day starts (VB-783); a hand hired by the day (sim/daywork) starts it at the hirer's farm, its walk there paid for
  const at = Hands.workOf(st, p.id) === 'daily' ? st.households[Hands.on(st, p.id)!].farmstead : null,
    here = at === null ? bed(st, st.agents[p.id]) : st.farmsteads[at].house;
  const walk =
    KINDS[j.kind].rhythm?.vital && carriedOn(st, j) ? 0 : hexSteps(st.w, here, j.site) * MATCH.distanceWeight;
  return floored(pr, pr * urgency(st, j, c, memo) - walk);
}
// ---- a posted job weighed for a pawn (VB-1405): one evaluation, read-only and drawing nothing, for the matcher and the Actions list
// (sim/opportunities); each adds its own policy of choosing: the matcher ranks and takes, the player chooses ----
// A bar: why a pawn may not take a posted job now, or null.
type Bar = (st: State, a: Agent, j: Job) => string | null;
// Why pawn a may not take posted job j now, or null: it has no room, or it is not the pawn's to take (sim/eligibility).
const takeBar = (st: State, a: Agent, j: Job) =>
  !isOpen(st, j) ? 'taken' : !eligible(st, j, st.pawns[a.id]) ? 'not theirs to take' : null;
// The matcher's bar: takeBar's.
const matchBar: Bar = takeBar;
// Pawn a's appraisal of posted job j: its bid, a number above 0 (its score, by the hands already at the job), or why it would not
// bid, a string: the bar's (takeBar by default), 'not their work' or 'not worth the walk'. `stand`: the holder's mask where its caller
// has it (VB-1545), else 0.
function appraise(st: State, a: Agent, j: Job, c: Cal, memo?: Map<Job, number>, bar: Bar = takeBar, stand = 0) {
  const why = bar(st, a, j);
  if (why) return why;
  const s = score(st, st.pawns[a.id], j, c, memo, stand);
  if (s === null) return 'not their work';
  return s > 0 ? s * joined(j, j.claims.length) : 'not worth the walk';
}
// The matcher's bid of pawn a for job j: its appraisal, or -1 when it would not bid.
function bid(st: State, a: Agent, j: Job, c: Cal, memo?: Map<Job, number>) {
  const r = appraise(st, a, j, c, memo, matchBar);
  return typeof r === 'number' ? r : -1;
}
// The command that sets pawn id to work at the job with key `key`, the same whoever chooses it.
const workCommand = (id: number, key: string, source: Source): CommandOf<'work'> => ({
  actor: id,
  verb: 'work',
  target: key,
  source,
});
// The jobs a pawn may bid for: its household's and its village's, in increasing id.
const none: ReadonlySet<Job> = new Set();
// When one of the two is empty, the other as it stands (VB-227: most villages post nothing of their own); callers only read it.
function jobsFor(st: State, p: Pawn) {
  const x = st.jobsBy.get(`household:${p.household}`) || none,
    y = st.jobsBy.get(`village:${villageOf(st, p)}`) || none;
  return y.size === 0 ? x : x.size === 0 ? y : mergeById(x, y);
}
// Two sets of jobs, each in increasing id, as one list in increasing id: the order st.jobs iterates in.
function mergeById(x: ReadonlySet<Job>, y: ReadonlySet<Job>) {
  const a = [...x],
    b = [...y],
    out: Job[] = [];
  let i = 0,
    k = 0;
  while (i < a.length || k < b.length) out.push(k >= b.length || (i < a.length && a[i].id < b[k].id) ? a[i++] : b[k++]);
  return out;
}
// Pawn p's fit for a job it may take, its appraisal as a row: {bid (null when it would not bid), reason (why not, or null)}; `stand`,
// the holder's mask (standOf).
function fit(st: State, p: Pawn, j: Job, c: Cal, stand = 0) {
  const r = appraise(st, st.agents[p.id], j, c, undefined, takeBar, stand);
  return typeof r === 'number' ? { bid: r, reason: null } : { bid: null, reason: r };
}
// Why a pawn gets no job: every open job it may take with its bid, or the reason it gets none. Best first. A levied member with no
// levy left today, or at a job its list holds past its levy, is on its own hours (VB-1762): a job it would bid for and that its
// judgement gives nothing to says so, the choice its own (sim/levies gives). Draws no random numbers and writes nothing to st.
const KEPT = 'its own hours: it gives none';
// The keys of levied member p's list the allotment gave no hours (fit < 0): past its levy even with levy left, as sim/day takeDay
// reads them (review of VB-1762, F1).
function pastLevy(st: State, hh: Household | null, p: Pawn, levied: boolean) {
  if (levied && !hh) throw new Error(`fit: levied pawn ${p.id} has no household`);
  const out = new Set<string>(),
    plan = levied && hh ? planOf(st, 'household', hh.id) : null,
    day = plan && plan.day,
    list = day && day.lists[p.id],
    fits = day && day.fits && day.fits[p.id];
  if (list && fits) for (let i = 0; i < list.length; i++) if ((fits[i] ?? 0) < 0) out.add(list[i]);
  return out;
}
function explainIdle(st: State, id: number) {
  const p = st.pawns[id],
    c = cal(st.t),
    out = [],
    stand = standOf(st, p),
    hh = p.household === null ? null : st.households[p.household],
    levied = !!hh && !hh.dissolved && atLeast(st, p, 'child') && Levies.levied(st, hh, p),
    own = levied && !(Levies.capacity(st, hh, p, c) > 1e-9),
    past = pastLevy(st, hh, p, levied);
  for (const j of st.jobs.values())
    if (eligible(st, j, p)) {
      const r = fit(st, p, j, c, stand),
        mine = own || past.has(j.key);
      out.push({
        job: j.key,
        kind: j.kind,
        ...(hh !== null && mine && r.bid !== null && !Levies.gives(st, hh, p, j, true)
          ? { bid: null, reason: KEPT }
          : r),
      });
    }
  return out.sort((x, y) => (y.bid ?? -Infinity) - (x.bid ?? -Infinity));
}
// One line for the pawn panel: the best reason an idle adult has no work; null when it has a job or it is not working time.
function idleLine(st: State, id: number) {
  const a = st.agents[id],
    p = st.pawns[id],
    c = cal(st.t);
  if (!p.alive || a.job || goingHome(a) || c.hour < WORK[0] || c.hour >= WORK[1] || !atLeast(st, p, 'child'))
    return null;
  const rows = explainIdle(st, id).filter((r) => r.reason !== 'taken' && r.reason !== 'not their work');
  if (!rows.length) {
    if (p.household === null) throw new Error(`fit: pawn ${id} has no household`);
    return `No work for ${ROLES[p.role].title.toLowerCase()} at ${st.farmsteads[st.households[p.household].farmstead].name}`;
  }
  const r = rows.find((x) => x.reason);
  if (!r) return null;
  return `${KINDS[r.kind].label}: ${r.reason}`;
}
// PAGE: what it gives the page through the Sim facade (src/sim.ts joins the lists, VB-1944)
const X_PAGE = ['explainIdle', 'idleLine'] as const;
export {
  score,
  rank,
  urgency,
  bid,
  does,
  appraise,
  matchBar,
  joined,
  allotted,
  laidUp,
  standOf,
  explainIdle,
  idleLine,
  workCommand,
  jobsFor,
  X_PAGE as PAGE,
};

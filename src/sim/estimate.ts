// @sys sim/estimate [agency]: the head's estimate of a task (VB-476; design.md section 7, The estimate; docs/review-blocks.md, section 2): its hours by
import type { Household, Job, State, HouseholdPlan, PawnTask, RecordStep, Task } from '../types.ts';
import type { Cal } from './rules.ts';
import * as VB from '../vb.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import { HUNGER, HEALTH, HERD, FIELDS, DAY, TRAVEL, cal } from './rules.ts';
import { crow, routeHours } from './routes.ts';
import { bestCart } from './carts.ts';
import { says } from './methods.ts';
import { CROPS } from './crops.ts';
import { workRate } from './roles.ts';
import { on } from './events.ts';
import type { EventData } from './events.ts';
import * as Water from './water.ts';
import { age, fullName, log, atFarm } from './records.ts';
import * as Traits from './traits.ts';
import * as Skills from './skills.ts';
import { hasTeam, winterNeed, hayHeld } from './herds.ts';
import * as Targets from './targets.ts';
import * as Tilery from './tilery.ts';
import * as Toolset from './toolset.ts';
import { CHARCOAL } from './charcoal.ts';
import { forgeHoursOf } from './ironwork.ts';
import { fieldKey } from './fieldwork.ts';
import { dayHours } from './byre.ts';
import { KINDS, goalSteps } from './kinds.ts';
import { fuelFree } from './stores.ts';
import { atWork } from './pose.ts';
import { doneOf, teamKind } from './work.ts';
import { headSkill } from './seasonal.ts';
import { isHand } from './ages.ts';
//   the causes the estimating pawn's judgement reckons with, the others at their norm, leaned by the head's lean, with an honest range; read
//   by the head's day (sim/day allot) and told on the record when a window is missed and the truth lay outside the range
// Principle (principle "The future is someone's estimate"): what is shown of the future is some pawn's estimate. Nothing is stored here: the estimate is
// worked out when read, from the task, its hands and the head; the one thing drawn is the lean, plan.head.bias.hours (sim/seasonal).

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/estimate', {
  misjudged: { keep: 'generation', notice: 'farm', skip: 'farm' },
});

// @tunable ESTIMATE (VB-476; design.md section 7, The estimate; Kim, 15 Nov: the worker's skill moves the time taken, the head's the
//   estimate; a poor head's range is honest and wide):
//   reckons: the causes a judgement reckons with, in the order skill as head brings them in, each from the skill named: hunger and health
//   (a hand's rate), then the crop's size (a reaping's or a threshing's hours), then each hand's skill at the type of work. Every judgement
//   reckons with the walk, the hands' role and age, their crafts, the ox team and the norm.
//   unseen: what a cause not reckoned with may make of the task's hours, [the share less, the share more]: a crop between a half and one and
//   a half of a normal one (sim/fieldwork SIZE), a hand slowed by hunger and poor health (HUNGER.slow, HEALTH.slow; only slower), and skill's
//   reach on the rate (sim/skills SKILL.rate).
//   claims: the share of tasks the range claims to hold, for a poor head as for a good one; z, the half-width of that share in spreads.
//   The range's spread either way is the root of the sum of each part's square over 3 (each part read as uniform within its reach): the
//   mishaps no judgement foresees, the lean's reach (Traits.HEAD.bias × (1 - skill): the head does not know its own lean), and the
//   parts of the causes not reckoned with.
//   miss (Kim, 14 Dec): the spread of a head's miss on a task of 2 hours, normal, growing with the root of the hours: at2h hours for a
//   middling head (75% of tasks within half an hour), twice that for the poorest, half for the best (times 2^(1 - 2 skill)). The work's
//   own luck (mishaps, hunger, a hand's pace) already makes `floor` (measured 14 Dec: founders, 4 seeds, about 70% within half an hour),
//   so a head's own error adds only what its spread lacks above the floor: none for a middling head or a better one (docs/tuning.md).
const ESTIMATE = Object.freeze({
  reckons: Object.freeze([
    Object.freeze(['health', 0.25] as const),
    Object.freeze(['size', 0.5] as const),
    Object.freeze(['skill', 0.75] as const),
  ]),
  unseen: Object.freeze({
    health: Object.freeze([0, 0.15]),
    size: Object.freeze([0.3, 0.3]),
    skill: Object.freeze([0.1, 0.1]),
  }),
  claims: 0.8,
  z: 1.28,
  miss: Object.freeze({ at2h: 26 / 60, floor: 26 / 60 }),
});
// The words a cause is told by, when it was not reckoned with (the record's line).
const WORDS = Object.freeze({
  health: 'the hands’ hunger and health',
  size: 'the crop’s size',
  skill: 'the hands’ skill',
  lean: 'its own leaning',
  mishap: 'mishaps',
});
// What the mishaps no judgement foresees make of a task's hours, at a hand of middling skill: [less, more] (sim/skills).
const MISHAP = (() => {
  const most = Skills.SKILL.mishap[0] + (Skills.SKILL.mishap[1] - Skills.SKILL.mishap[0]) * 0.5;
  return Object.freeze([1 - Skills.NORM, Skills.NORM / (1 - most) - 1]);
})();
// ---- whose judgement ----
// The judgement of pawn id: its skill as head of the household it heads (sim/seasonal's headSkill, with its years as head), else its own
// skill as it stands (Traits.skill, no years); the middle for no pawn (a household with no head). Its lean: the head's drawn bias on hours,
// 1 for one that is not head.
function judgement(st: State, id: number | null | undefined) {
  if (id === null || id === undefined) return { skill: 0.5, lean: 1 };
  const p = st.pawns[id],
    plan = p.household === null ? null : st.plans.households.get(p.household);
  if (plan && plan.head && plan.head.pawn === id)
    return { skill: headSkill(st, p.household), lean: plan.head.bias.hours ?? 1 };
  return { skill: Traits.skill(st, id, st.t), lean: 1 };
}
// The causes a judgement of skill s reckons with: {health, size, skill}, each true or false.
function reckoned(s: number) {
  const out: Record<string, boolean> = {};
  for (const [k, from] of ESTIMATE.reckons) out[k] = s >= from;
  return out;
}
// The pace pawn id works a type of work at, as pawn `head` judges it (VB-1556): its practice, which all see, and its gift where the head's
// judgement reckons with skill, else the middle's, the same for every hand.
function paceSeen(st: State, head: number, id: number, type: string) {
  return reckoned(judgement(st, head).skill).skill
    ? Skills.paceFor(st, id, type)
    : Skills.learntRate(st, id, type, undefined);
}
// ---- the parts ----
const hoursOf = (j: Task) => j.hours ?? KINDS[j.kind].hours ?? 0;
// A task's hours for a normal crop: its kind's `norm` (sim/fieldwork: a reaping and a threshing go by the crop's size), else its hours.
const normOf = (st: State, j: Task) => {
  const K = KINDS[j.kind];
  return K.norm ? K.norm(st, j) : hoursOf(j);
};
// The task's work left as the judgement r of lean l sees it, in hours of a hand at the norm, and the share of it seen done: its hours as
// reckoned (the crop's size, or a normal crop's), times the lean, the centre moving to the truth as the work goes on in proportion to
// the share done (progress so far is seen, and exact).
// A job that goes on load after load (its kind's `loads`) wants as many loads again after the one under way (Kim, 14 Dec: the plan
// counts every step).
function workLeft(st: State, j: Task, r: Record<string, boolean>, l: number, who: number | null = null, s = 0.5) {
  // a load-after-load job with none left to work (every tree felled, its timber on the way home): no work left, only its carrying
  const K = KINDS[j.kind];
  if (
    K.loads &&
    K.carried &&
    j.key !== undefined &&
    st.jobs.get(j.key) === j &&
    !(K.loads(st, j as Job) > 0) &&
    K.carried(st, j as Job) > 0
  )
    return { work: 0, f: 1, miss: 1 };
  const done = doneOf(st, j),
    once = (r.size ? hoursOf(j) : normOf(st, j)) * l,
    miss = missOf(st, who, s, j, once * loadsOf(st, j)),
    believed = once * miss,
    f = believed > 0 ? Math.min(1, done / believed) : 1,
    total = believed * (1 - f) + hoursOf(j) * f;
  return { work: Math.max(0, total - done) + (loadsOf(st, j) - 1) * believed, f, miss };
}
// ---- the head's own miss (Kim, 14 Dec) ----
// The share of its spread a head of skill s adds to the work's own luck (ESTIMATE.miss), in hours on a task of 2 hours: the root of what
// its spread lacks above the floor.
const addedMiss = (s: number) => {
  const M = ESTIMATE.miss,
    spread = M.at2h * 2 ** (1 - 2 * s);
  return Math.sqrt(Math.max(0, spread * spread - M.floor * M.floor));
};
// A whole number from a string (FNV-1a), for the miss below: the same task, looker and game day give the same number.
function hashOf(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}
// The factor pawn `who` of skill s misjudges task j's `hours` of work by: 1 + a normal draw times its added spread (addedMiss) at the
// root of the hours over 2, over the hours; at least a quarter. Drawn from the task's key, the looker and the game day, not from a stream
// (principle "The future is someone's estimate": a view writes nothing), so the head's day and its timetable read the same miss all day.
function missOf(st: State, who: number | null, s: number, j: Task, hours: number) {
  const add = addedMiss(s);
  if (!(add > 0) || who === null || !(hours > 0) || j.key === undefined) return 1;
  const h = hashOf(`${j.key}|${who}|${Math.floor(st.t / DAY)}`),
    u1 = ((h & 0xffff) + 0.5) / 65536,
    u2 = ((h >>> 16) + 0.5) / 65536,
    z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  return Math.max(0.25, 1 + (z * add * Math.sqrt(hours / 2)) / hours);
}
// The loads job j still wants, the one under way counted (its kind's `loads`; one where the kind does not say, or for a task not posted);
// a kind that says only what it carries works a load a trip (tripsOf).
function loadsOf(st: State, j: Task) {
  const K = KINDS[j.kind];
  if (j.key === undefined || st.jobs.get(j.key) !== j) return 1;
  if (K.loads) return Math.max(1, K.loads(st, j as Job));
  return K.carried ? tripsOf(st, j as Job).trips : 1;
}
// The trips job j still takes home and their pace laden, as its head reckons them (Kim, 14 Dec): what its kind says it carries over the
// household's best cart's load (an ox cart's TRAVEL.cart, else a hand cart's TRAVEL.hand; no more than the kind's tripMost), else a back
// load (TRAVEL.load), at the cart's pace or a laden walker's (TRAVEL.pace); a kind that does not say what it carries, a trip a load.
function tripsOf(st: State, j: Job) {
  const K = KINDS[j.kind],
    hh = j.owner && j.owner.type === 'household' ? st.households[j.owner.id] : null,
    { load: cart, pace } = hh ? bestCart(hh) : { load: 0, pace: TRAVEL.pace.back };
  if (!K.carried) return { trips: K.loads ? Math.max(1, K.loads(st, j)) : 1, pace };
  const cap = Math.max(TRAVEL.load, Math.min(cart || TRAVEL.load, K.tripMost ?? Infinity));
  return { trips: Math.max(1, Math.ceil(K.carried(st, j) / cap - 1e-9)), pace };
}
// The rate a judgement r believes hand id works task j at, an hour: its role and age; its hunger and health, if reckoned; its skill at
// the kind's type, if reckoned; and what every judgement knows (known).
function rateBelieved(st: State, r: Record<string, boolean>, id: number, j: Task, first: boolean) {
  const watched = KINDS[j.kind].rate; // a kind watched by the clock (sim/work manning): every hand alike
  if (watched !== undefined) return watched;
  const p = st.pawns[id];
  let rate = workRate(p.role, age(st, p));
  if (r.health) rate *= (1 - HUNGER.slow * p.hunger) * (1 - (HEALTH.slow * (100 - p.health)) / 100);
  if (r.skill) {
    const R = Skills.SKILL.rate;
    rate *= R[0] + (R[1] - R[0]) * Skills.skillOf(st, id, KINDS[j.kind].type);
  }
  return rate * known(st, id, j, first);
}
// What every judgement reckons with besides role and age: the hand's practice at the kind's craft or type (its word is on an absolute scale, seen by
// all; VB-360) and the ox team for the task's first hand at a team's work in a household with a team.
function known(st: State, id: number, j: Task, first: boolean) {
  const K = KINDS[j.kind];
  let k = Skills.learntRate(st, id, K.type, K.craft);
  if (first && teamKind(j) && hasTeam(st, st.households[j.owner.id])) k *= HERD.team.rate;
  return k * Toolset.rate(st, j); // the household knows its tools (VB-701)
}
// The truth the same way, at the mean mishap: the hand's rate (sim/work rateOf), its skill's mean pace, what is known.
function rateTrue(st: State, id: number, j: Task, first: boolean) {
  const watched = KINDS[j.kind].rate;
  if (watched !== undefined) return watched;
  const p = st.pawns[id];
  let rate =
    workRate(p.role, age(st, p)) *
    (1 - HUNGER.slow * p.hunger) *
    (1 - (HEALTH.slow * (100 - p.health)) / 100) *
    Skills.paceOf(Skills.skillOf(st, id, KINDS[j.kind].type), 0.5); // the mean draw is the middle of the uniform one
  return rate * known(st, id, j, first);
}
// The range's reach either way, as shares of the centre, for judgement skill s and the causes r it reckons with, shrunk by the share seen f.
function reach(s: number, r: Record<string, boolean>, f: number) {
  const lean = Traits.HEAD.bias * (1 - s);
  let dn = MISHAP[0] ** 2 + lean ** 2,
    up = MISHAP[1] ** 2 + lean ** 2;
  for (const [k, v] of Object.entries(ESTIMATE.unseen))
    if (!r[k]) {
      dn += v[0] ** 2;
      up += v[1] ** 2;
    }
  return [Math.min(0.95, ESTIMATE.z * Math.sqrt(dn / 3) * (1 - f)), ESTIMATE.z * Math.sqrt(up / 3) * (1 - f)];
}
const unseenOf = (r: Record<string, boolean>) => ESTIMATE.reckons.filter(([k]) => !r[k]).map(([k]) => k);
// ---- read ----
// Pawn id's estimate of task j (principle "The future is someone's estimate": whose estimate it is): the hours its work left takes with `hands`
// (pawn ids; by default its hands at work, else id alone), {lo, mid, hi, unseen (the causes not reckoned with, in the order of
// ESTIMATE.reckons), work (the work left, in hours of a hand at the norm), miss (the factor its own miss puts on the work: missOf)}.
// Nothing written.
function estimate(st: State, id: number | null | undefined, j: Task, hands?: number[]) {
  const J = judgement(st, id),
    r = reckoned(J.skill),
    { work, f, miss } = workLeft(st, j, r, J.lean, id ?? null, J.skill);
  if (!hands) {
    hands = (j.claims || []).filter((h: number) => st.agents[h].job === j && atWork(st.agents[h]));
    if (!hands.length && id !== null && id !== undefined) hands = [id];
  }
  let rate = 0;
  hands.forEach((h: number, i: number) => (rate += rateBelieved(st, r, h, j, i === 0)));
  const mid = rate > 0 ? work / rate : Infinity,
    [dn, up] = reach(J.skill, r, f);
  return { lo: mid * (1 - dn), mid, hi: mid * (1 + up), unseen: unseenOf(r), work, miss };
}
// The hands task j is reckoned with for pawn id's view of it (VB-1764; the review of 25 Nov: one reckoning, the timetable's and the
// agenda's alike): the members of id's household whose list in its day holds j with hours given it (a fit null or above 0), id
// among them (its own hands with theirs: VB-1764 review F6); else its hands at work, else id alone. Over one household's lists, a few
// tens of keys; nothing written.
function handsFor(st: State, j: Pick<Job, 'key' | 'claims'>, id: number | null | undefined) {
  const p = id === null || id === undefined ? null : st.pawns[id],
    plan = p && p.household !== null && st.plans ? st.plans.households.get(p.household) : null,
    day = plan && plan.day,
    out = [];
  if (day && day.lists)
    for (const m of Object.keys(day.lists)) {
      const i = day.lists[m].indexOf(j.key);
      if (i >= 0 && (!day.fits || !day.fits[m] || day.fits[m][i] === null || day.fits[m][i] > 0)) out.push(Number(m));
    }
  if (out.length) {
    // the pawn asked for, its own hands with them: it is the one that would take it up
    if (p && id !== null && id !== undefined && !out.includes(id)) out.push(id);
    return out;
  }
  const at = (j.claims || []).filter((h) => st.agents[h] && st.agents[h].job === j && atWork(st.agents[h]));
  return at.length ? at : p && id !== null && id !== undefined ? [id] : [];
}
// Pawn `who`'s estimate of one step x of household hid's task at `tile` (sim/kinds goalSteps), with the hands given it: its work, by the
// job posted or else as the step would stand once posted (its kind's hours, on its field `on`), and its walks home laden and out again
// between its loads (homeLeg, by the route: Kim, 3 Dec: a task's steps are the walk, the work and the carry home); n times over, but
// for a posted job of a kind that goes on load after load, which counts the loads it still wants already (loadsOf). The one reckoning of
// a step: the menu's work, the plan laid ahead (sim/ahead) and the head's choices read it alike (17 Dec: the plan strip had counted a
// felling's loads twice and its walks by the crow).
function stepEstimate(
  st: State,
  who: number | null,
  hid: number | null,
  tile: number,
  x: { kind: string; hours: number; n: number; job: Job | null },
  on: Record<string, unknown> | null,
  hands: number[],
) {
  const j = (x.job || {
      key: `${x.kind}:goal`,
      kind: x.kind,
      hours: x.hours,
      done: 0,
      claims: [],
      owner: { type: 'household', id: hid },
      site: tile,
      ...on,
    }) as Job,
    w = estimate(st, who, j, hands),
    back = legsHours(homeLeg(st, j, routeHours)),
    k = x.n === 1 || (x.job && KINDS[x.kind].loads) ? 1 : x.n;
  return { ...w, lo: (w.lo + back) * k, mid: (w.mid + back) * k, hi: (w.hi + back) * k };
}
// Pawn id's estimate of a task at a tile tk ({kind, site, ...}, a goal's: sim/kinds GOALS) of household hid: the sum of its steps left
// (goalSteps), each by stepEstimate, a trip of the move by its walks; {lo, mid, hi}, or null where nothing of the household's stands
// there; `from`, the hour the last of its steps not posted may begin (-Infinity: none). Nothing written.
function goalEstimate(st: State, id: number | null, hid: number, tk: PawnTask, hands?: number[]) {
  const s = goalSteps(st, hid, tk.kind, tk.site, tk);
  if (!s) return null;
  const on = s.where.fd ? { field: s.where.fd, farm: s.where.f } : null,
    out = { lo: 0, mid: 0, hi: 0, from: -Infinity };
  for (const x of s.steps) {
    if (!x.job && Number.isFinite(x.from)) out.from = Math.max(out.from, x.from);
    let e;
    if (x.trip) {
      const one = (x.trip.go + x.trip.lift + x.trip.back) * x.n;
      e = { lo: one, mid: one, hi: one };
    } else {
      if (!hands && id === null) throw new Error(`goalEstimate: no pawn to reckon the work of household ${hid} by`);
      e = stepEstimate(st, id, hid, tk.site, x, on, hands || (id === null ? [] : [id]));
    }
    out.lo += e.lo;
    out.mid += e.mid;
    out.hi += e.hi;
  }
  return out;
}
// ---- the legs beside the work: the walk home laden ----
// The walks of task j beside its work, a load at a time (Kim, 3 Dec: a task's steps are the walk, the work, and the carry home when there
// is a load; Kim, 14 Dec: the plan counts every step): {back (each load's walk home laden), out (the walk out again for the next), n (the
// loads it still wants, its kind's `loads`), home (the tile its hand ends at, the owner's house), or null where it ends at the site}. A
// kind whose method hauls a load home (sim/methods, a `haul` step) walks home laden, its trips and pace by the household's carts
// (tripsOf); a kind whose own `trip`
// counts its walks (the water: out and home laden) gives the part of it past the walk out from the house, which the caller counts as
// any walk. `way`: the caller's measure of a walk's hours between two tiles (the head's day: the crow's; the timetable: the route's), the
// same it counts the walk out by. Every judgement reckons with the walk. Nothing written.
function homeLeg(st: State, j: Job, way: (st: State, a: number, b: number) => number = crow) {
  const K = KINDS[j.kind],
    none = { back: 0, out: 0, n: 1, home: null as number | null };
  if (!j.owner || j.owner.type !== 'household' || j.site === null || j.site === undefined || j.site < 0) return none;
  const hh = st.households[j.owner.id],
    f = hh && hh.farmstead !== null && hh.farmstead !== undefined ? st.farmsteads[hh.farmstead] : null;
  if (!f || f.house === j.site) return none;
  const trip = says(K, 'trip');
  if (trip) return { back: Math.max(0, trip(st, j) - way(st, f.house, j.site)), out: 0, n: 1, home: f.house };
  if (!K.methods || !K.methods.some((m) => m.steps.some((s) => s.prim === 'haul'))) return none;
  const T = st.jobs.get(j.key) === j ? tripsOf(st, j) : { trips: 1, pace: TRAVEL.pace.back };
  return { back: way(st, j.site, f.house) / T.pace, out: way(st, f.house, j.site), n: T.trips, home: f.house };
}
// The hours of all the walks beside task j's work, its loads home and out again between them (homeLeg).
const legsHours = (L: ReturnType<typeof homeLeg>) => L.n * L.back + (L.n - 1) * L.out;
// For the head's day (sim/day allot): the head's judgement of its household, once an allotment; the work it sees left of task j; the
// hours of work it believes member id does in an hour at j (first: its first hand).
const headOf = (st: State, hh: Household) => {
  const plan = st.plans.households.get(hh.id),
    id = plan && plan.head ? plan.head.pawn : null,
    J = judgement(st, id);
  return { id, lean: J.lean, r: reckoned(J.skill), skill: J.skill };
};
const workFor = (st: State, H: ReturnType<typeof headOf>, j: Task) => workLeft(st, j, H.r, H.lean, H.id, H.skill).work;
const rateFor = (st: State, H: ReturnType<typeof headOf>, id: number, j: Task, first: boolean) =>
  rateBelieved(st, H.r, id, j, first);
// For the honesty measure (tools/estimates.js): whether a task is one the measure reads (not carted), pawn id's work
// left of it now, and the range it gives on the person-hours the hands of `hours` (a Map of pawn id to hours worked) take for that work.
const attended = (j: Job) => !says(KINDS[j.kind], 'carted');
const workOf = (st: State, id: number, j: Job) => {
  const J = judgement(st, id);
  return workLeft(st, j, reckoned(J.skill), J.lean, id, J.skill).work;
};
function span(st: State, id: number, j: Task, work: number, hours: Map<number, number>) {
  const J = judgement(st, id),
    r = reckoned(J.skill);
  let h = 0,
    hr = 0,
    i = 0;
  for (const [p, n] of hours) {
    h += n;
    hr += n * rateBelieved(st, r, p, j, i++ === 0);
  }
  const mid = hr > 0 ? (work * h) / hr : Infinity,
    [dn, up] = reach(J.skill, r, 0);
  return { lo: mid * (1 - dn), mid, hi: mid * (1 + up) };
}
// ---- afterwards: a window missed (sim/fields emits windowMissed: a ripe crop lost, a field left unsown at its window's close) ----
// When the head's estimate of the task with the hands its day gave it lay outside its range of the truth, the record says which cause it
// did not reckon with: of those, the one that moved the truth most; a head that reckoned with all of them, its lean or the mishaps.
function missed(st: State, d: EventData['windowMissed']) {
  const j = st.jobs.get(`${d.kind}:${fieldKey(d.farm, d.field)}`);
  if (!j || !j.owner || j.owner.type !== 'household') return;
  const hh = st.households[j.owner.id],
    plan = st.plans.households.get(hh.id);
  if (!plan || !plan.head || hh.dissolved) return;
  const id = plan.head.pawn,
    lists = plan.day ? plan.day.lists : {};
  let hands = hh.members.filter((m) => st.pawns[m].alive && (lists[m] || []).includes(j.key));
  if (!hands.length) hands = hh.members.filter((m) => isHand(st, st.pawns[m]));
  if (!hands.length) return;
  const e = estimate(st, id, j, hands);
  let rate = 0;
  hands.forEach((h, i) => (rate += rateTrue(st, h, j, i === 0)));
  const truth = rate > 0 ? Math.max(0, hoursOf(j) - doneOf(st, j)) / rate : Infinity;
  if (truth >= e.lo && truth <= e.hi) return;
  // what each cause not reckoned with made of the truth, as a factor on the hours: the crop's size, the hands' health, their skill
  const J = judgement(st, id),
    r = reckoned(J.skill);
  const by: Record<string, number> = { size: hoursOf(j) / Math.max(1e-9, normOf(st, j)) };
  let hp = 0,
    sk = 0;
  for (const h of hands) {
    const p = st.pawns[h],
      R = Skills.SKILL.rate;
    hp += (1 - HUNGER.slow * p.hunger) * (1 - (HEALTH.slow * (100 - p.health)) / 100);
    sk += R[0] + (R[1] - R[0]) * Skills.skillOf(st, h, KINDS[j.kind].type);
  }
  by.health = hands.length / hp;
  by.skill = hands.length / sk;
  let cause: keyof typeof WORDS = Math.abs(Math.log(J.lean)) > 0.05 ? 'lean' : 'mishap',
    most = 0;
  for (const k of unseenOf(r)) {
    const m = Math.abs(Math.log(by[k]));
    if (m > most + 1e-9) {
      most = m;
      cause = k;
    }
  }
  const f = st.farmsteads[hh.farmstead],
    task = KINDS[j.kind].label.toLowerCase(),
    long = truth > e.hi ? 'longer' : 'shorter',
    handWords = hands.length === 1 ? 'one hand' : `${hands.length} hands`;
  log(
    st,
    `${fullName(st.pawns[id])} of ${f.name} reckoned the ${task} at ${Math.round(e.mid)} hours for ${handWords}, ` +
      `and it would have taken ${long}: ` +
      `${d.why}; the head had not reckoned with ${WORDS[cause]}.`,
    { kind: 'misjudged', pawn: id, reason: cause, ...atFarm(f) },
  );
}
// The hours each season step still wants by the head's estimate (VB-1826: its rates and its lean), `left` {lo, mid, hi}: a
// target's from its store's shortfall against its level (wood: the loads it lacks, fell and cut; hay: the mowing and carrying its
// shortfall wants; fields: a clearing and a breaking each field it lacks;
// seed: a sowing a field's seed it lacks; a made good: its maker's hours a unit it lacks), a routine's:
// the head's estimate of the open tasks it opened (VB-1868), and a daily routine's its work on the days left (VB-1906). One estimate a target step with work
// left; it feeds no rule yet (VB-1778 sets it against the labour budget).
// The hours a unit of each made good takes, by its maker's kind (VB-1867); a spare-time craft's its maker says (sim/targets `spare`).
const PER: Record<string, (st: State) => { kind: string; hours: number }> = {
  ale: () => ({ kind: 'brew', hours: KINDS.brew.hours }),
  clay: () => ({ kind: 'dig', hours: KINDS.dig.hours }),
  'ore/bog': () => ({ kind: 'dig', hours: KINDS.dig.hours }),
  'ore/iron': () => ({ kind: 'dig', hours: KINDS.dig.hours }), // at the surface (sim/dig MINE.hours)
  peat: (st: State) => ({ kind: 'dig', hours: KINDS.dig.hours / st.ECON.woodPerTrip }),
  charcoal: () => ({ kind: 'burncharcoal', hours: KINDS.burncharcoal.hours / CHARCOAL.sacks }),
  salt: () => ({ kind: 'boilsalt', hours: KINDS.boilsalt.hours / 10 }),
  'metal/iron': () => ({ kind: 'smelt', hours: KINDS.smelt.hours }),
  'ore/copper': () => ({ kind: 'dig', hours: KINDS.dig.hours }), // at the surface (sim/dig MINE.hours)
  'metal/copper': () => ({ kind: 'smeltcopper', hours: KINDS.smeltcopper.hours }),
  kettle: () => ({ kind: 'kettle', hours: KINDS.kettle.hours }),
  'cookpot/iron': () => ({ kind: 'ironpot', hours: KINDS.ironpot.hours }),
  ...Object.fromEntries(Toolset.KIT.map((t) => [Toolset.goodOf(t), () => ({ kind: 'forge', hours: forgeHoursOf(t) })])),
  quern: () => ({ kind: 'hewQuern', hours: KINDS.hewQuern.hours }),
  whetstone: () => ({ kind: 'cutWhet', hours: KINDS.cutWhet.hours / 8 }),
  grindstone: () => ({ kind: 'hewGrind', hours: KINDS.hewGrind.hours }),
  'crockery/clay': () => ({ kind: 'fireware', hours: KINDS.fireware.hours }),
  rooftile: () => ({ kind: 'tilefire', hours: Tilery.hoursOf(2) / 2 }), // a back load at a time
  butter: () => ({ kind: 'milk', hours: KINDS.milk.hours }),
  // a ration: its part of a cow's slaughter, and its salting
  'salt meat': () => ({ kind: 'slaughter', hours: KINDS.slaughter.hours / HERD.meat.cow + 1 / HERD.saltPerHour }),
  'dried fish': () => ({ kind: 'rackfish', hours: KINDS.rackfish.hours / 4 + KINDS.dry.hours / 10 }),
  tar: () => ({ kind: 'burntar', hours: KINDS.burntar.hours }),
};
// The rations a field of crop yields in a year by a head's reckoning: FIELDS.expect of the crop's yield. The one reckoning of a field's
// worth (VB-1778, review F1): read by the head's demand (sim/day atRisk, a field step's yield at risk) and by the labour budget's fit
// (sim/levies, a field target's yield an hour), so that the bar for lowering a field and the weighing of a demand for it agree.
const fieldYield = (crop: string) => FIELDS.expect * (CROPS[crop].yield ?? NaN); // a fallow has no yield: NaN, as it always was
// The work target step T still wants: {kind, lack (what its store lacks of its level, in the store's units), hours}, or null; read by
// setLeft and by the labour budget's fit (sim/levies, VB-1778: a target lowered by the lack its hours buy).
function workOfTarget(st: State, hh: Household, c: Cal, T: RecordStep) {
  const k = T.what.target;
  if (k.store === 'wood') {
    const lack = k.seasons[c.season] - fuelFree(st, hh); // the fuel the household may burn: peat counts, a project's wood does not
    if (!(lack > 0)) return null;
    return { kind: 'wood', lack, hours: Math.ceil(lack / st.ECON.woodPerTrip) * (KINDS.wood.hours || 3) };
  }
  if (k.store === 'hay' && hh.farmstead !== null) {
    const need = Math.max(0, winterNeed(st, hh));
    const held = hayHeld(st, hh);
    const lack = k.level * need - held;
    if (!(lack > 0)) return null;
    return { kind: 'mow', lack, hours: (lack / 30) * (KINDS.mow.hours + KINDS.hay.hours) };
  }
  if (k.store === 'fields' && hh.farmstead !== null) {
    const lack = k.level - st.farmsteads[hh.farmstead].fields.length;
    if (!(lack > 0)) return null;
    return { kind: 'clear', lack, hours: lack * (KINDS.clear.hours + KINDS.break.hours) };
  }
  if (k.store === 'seed') {
    const lack = k.level - (hh.grain ? hh.grain.barley || 0 : 0);
    if (!(lack > 0)) return null;
    return { kind: 'sow', lack, hours: (lack / CROPS.barley.seed) * KINDS.sow.hours };
  }
  const M = k.good ? Targets.MADE.get(k.good) : null;
  if (k.good && (PER[k.good] || M?.spare)) {
    const lack = k.level - (M ? M.held(st, hh) : 0);
    if (!(lack > 0) || !Number.isFinite(lack)) return null;
    if (M?.spare) {
      const hours = M.spare.hours(st, hh, lack);
      return hours > 0 ? { kind: M.spare.kind, lack, hours } : null;
    }
    const P = PER[k.good](st);
    return { kind: P.kind, lack, hours: lack * P.hours };
  }
  return null;
}
// The hours a daily routine step s (sim/kinds `daily`: the meal, the water, the milking, the fodder) still wants on the days of the
// season left by head id's estimate (VB-1906), {lo, mid, hi}, or null for none: the days after today, and today where its work is
// neither done (the household's day marker) nor standing as an open task of the step (`open`, whose estimate setLeft counts already: a
// first review before the day's meal is posted counts the day's meal). The water, the day's fetch the head weighs (sim/water waterOf):
// its drawing by the estimate, its walks at the norm every judgement reckons with; the byre's, each day's job as it would be posted
// then (sim/byre dayHours: the fodder while the herds are stalled, the milking while animals are in milk); another lived by every day
// (`vital` true), its hours a day.
const DONE_DAY: Record<string, 'cookDay' | 'waterDay' | 'milkDay' | 'fodderDay'> = {
  cook: 'cookDay',
  water: 'waterDay',
  milk: 'milkDay',
  fodder: 'fodderDay',
};
VB.counter(
  'dailyDay',
  "Days of a season left read for a household's daily byre work by its head's estimate at a plan review (sim/estimate dailyLeft, VB-1906)",
);
function dailyLeft(st: State, hh: Household, c: Cal, s: RecordStep, id: number | null, open: boolean) {
  const k = s.what.routine,
    K = KINDS[k];
  if (!K || K.rhythm?.every !== 1) return null;
  if (s.by === undefined) return null; // no day's end given: no days left (as NaN, below)
  const from = !open && !(DONE_DAY[k] && hh[DONE_DAY[k]] === c.day) ? 0 : 1, // today counted here, or not
    days = s.by - c.day + 1 - from;
  if (!(days > 0)) return null;
  let H = 0,
    walk = 0;
  if (k === 'water') {
    const f = hh.farmstead === null ? null : st.farmsteads[hh.farmstead],
      W = f && f.water ? Water.waterOf(st, f) : null;
    if (!W || !('hand' in W)) return null; // no source in reach (W.none) has no hand, cart or hours
    H = (W.hand + W.cart) * Water.WATER.draw * days; // the drawing, the work the head estimates
    walk = Math.max(0, W.hours * days - H);
  } else if (k === 'fodder' || k === 'milk')
    for (let d = from; d < from + days; d++) {
      VB.count.dailyDay++;
      H += dayHours(st, hh, k, cal(st.t + d * DAY));
    }
  else if (K.rhythm?.vital === true) H = (K.hours || 0) * days;
  if (!(H > 0)) return null;
  const e =
    id === null
      ? null
      : estimate(st, id, {
          kind: k,
          hours: H,
          done: 0,
          rate: 0,
          owner: { type: 'household', id: hh.id },
          claims: [],
        });
  const E = e && Number.isFinite(e.mid) ? e : { lo: H, mid: H, hi: H };
  return { lo: E.lo + walk, mid: E.mid + walk, hi: E.hi + walk };
}
function setLeft(st: State, plan: HouseholdPlan, hh: Household, c: Cal) {
  const id = plan.head ? plan.head.pawn : null,
    mine = st.jobsBy.get(`household:${hh.id}`);
  if (!plan.season) throw new Error(`household ${hh.id}'s plan has no season's steps to set the hours left of`);
  for (const s of plan.season) {
    if (!s.what.target) {
      // a routine: the head's estimate of the open tasks it opened (j.step), among the household's own (VB-1868)
      const sum = { lo: 0, mid: 0, hi: 0 };
      let open = false;
      if (mine && id !== null)
        for (const j of mine) {
          if (j.step !== s.id) continue;
          open = true;
          const e = estimate(st, id, j);
          const f = Number.isFinite(e.mid);
          sum.lo += f ? e.lo : e.work;
          sum.mid += f ? e.mid : e.work;
          sum.hi += f ? e.hi : e.work;
        }
      // a daily routine: and its work on each day of the season left (VB-1906), so the budget is set against all the season's work
      const D = dailyLeft(st, hh, c, s, id, open);
      if (D) {
        sum.lo += D.lo;
        sum.mid += D.mid;
        sum.hi += D.hi;
      }
      s.left = sum; // lint-allow: owner as below
      continue;
    }
    const w = s.what.target ? workOfTarget(st, hh, c, s) : null;
    if (!w) {
      s.left = { lo: 0, mid: 0, hi: 0 }; // lint-allow: owner the estimate is the head's, sim/estimate (sim/seasonal sits before it)
      continue;
    }
    const e =
      id === null
        ? null
        : estimate(st, id, {
            kind: w.kind,
            hours: w.hours,
            done: 0,
            rate: 0,
            owner: { type: 'household', id: hh.id },
            claims: [],
          });
    s.left = // lint-allow: owner as above
      e && Number.isFinite(e.mid) ? { lo: e.lo, mid: e.mid, hi: e.hi } : { lo: w.hours, mid: w.hours, hi: w.hours };
  }
}
VB.reviewStage({
  at: 170,
  owner: 'sim/estimate',
  note: "the plan's steps' hours left, by the head's estimate",
  run: (st: State, d) => {
    if (d.plan.holder.type === 'household') setLeft(st, d.plan, st.households[d.plan.holder.id], d.c);
  },
});
on('windowMissed', 'sim/estimate', missed);
export {
  homeLeg,
  legsHours,
  ESTIMATE,
  judgement,
  reckoned,
  paceSeen,
  estimate,
  handsFor,
  goalEstimate,
  stepEstimate,
  headOf,
  workFor,
  rateFor,
  attended,
  workOf,
  span,
  workOfTarget,
  fieldYield,
};

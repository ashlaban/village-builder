// @sys sim/levies [agency]: the household's levy on its members (VB-1760; design.md section 7, The levy and own hours): the hours a day by season
import type {
  Household,
  Job,
  Pawn,
  State,
  Village,
  Offer,
  Agent,
  DaysObligation,
  DayBook,
  DaysToday,
  LevyTally,
  Fit,
  HouseholdPlan,
  VillagePlan,
  PartyRef,
  RecordStep,
  Verb,
  VerbArgs,
  Command,
} from '../types.ts';
import type { Cal } from './rules.ts';
import * as Hand from './hand.ts';
import * as VB from '../vb.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import * as Customs from './customs.ts';
import * as Norms from './norms.ts';
import { cal, DAY, WORK, TICKS, SEASON_DAYS, YEAR_DAYS, GOODWILL, ASK } from './rules.ts';
import { VALUE, foodDays } from './value.ts';
import { CROPS, landRate } from './crops.ts';
import { HANDS } from './hands.ts';
import { CHILD, MATCH } from './roles.ts';
import { on, emit } from './events.ts';
import * as Steps from './steps.ts';
import { register, issue } from './commands.ts';
import { age, spouseOf, villageOf, fullName, log, atFarm, unplanned } from './records.ts';
import { of as traitOf } from './traits.ts';
import { opinionOf, balance, book as bookGoodwill, remember } from './relations.ts';
import { SOCIAL } from './ties.ts';
import { goodOf } from './goods.ts';
import * as Stores from './stores.ts';
import * as Obligations from './obligations.ts';
import { MADE } from './targets.ts';
import { floorOf } from './hunger.ts';
import { margin } from './spare.ts';
import * as M_sim_offers from './offers.ts';
import { KINDS, isOpen } from './kinds.ts';
import * as Days from './days.ts';
import * as Holy from './holytime.ts';
import { windowEnd } from './windows.ts';
import { workedToday } from './work.ts';
import { restDays, restsToday, setRest } from './worn.ts';
import { setAside } from './gifts.ts';
import * as Enforcement from './enforcement.ts';
import * as Routines from './routines.ts';
import { VILLAGE_ROUTINES } from './routinekinds.ts';
import { planOf } from './plans.ts';
import * as Projects from './projects.ts';
import { workOfTarget, fieldYield, estimate } from './estimate.ts';
import { VOICE, grantsOf, inForce, seasonKey, handsOf } from './grants.ts';
import { atLeast, stage } from './ages.ts';
import { toRef, party } from './party.ts';
// The data of the events this module emits (sim/events), declared beside their emits (a field's type is the subscribers' contract).
declare module './events.ts' {
  interface EventData {
    dayGiven: { pawn: number };
    debtUnworked: { levy: DaysObligation; heard: boolean };
    seasonJudged: { hh: Household; c: Cal };
    targetsLowered: { plan: any; c: Cal };
  }
}
// The agent fields this module owns, declared beside their code (the shared record is src/types.ts's Agent; TypeScript merges them).
declare module '../types.ts' {
  interface Agent {
    book?: DayBook;
  }
}
// each member owes its household by custom (sim/customs LEVY) or contract, times its hands, compiled on the household's plan; and the
// levy left today, the head's day's capacity for a member (sim/day allot). Owns plan.levies; and
// the booking of a pawn's working hours into the six parts at each leg's end (VB-1761; Own hours, booked; Whose an hour is), the six
// days behind (agent.book) and the household's season's tally (plan.tally)

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/levies', {
  days: { keep: 'generation' }, // days of work owed lapsed (sim/obligations, VB-462; the alderman's keep, VB-463)
  levyBreached: { keep: 'short' }, // a household's levied day not worked, booked as goodwill its head owes (VB-1768)
  seasonShort: { keep: 'short' }, // a head reckoned its season's work past its household's labour budget, and how it answered (VB-1778)
});

const { levyNorm } = Customs;

// @state plan.levies (a household's plan's; sim/plans holds the plan): absent until first read, then {at (the season compiled: year × 4
//   + season), of: {pawn id: [hours (the row's hours a day, by the clock; null for one not levied: the head pair, a child under 7), hands
//   (age and health, as compiled), role (the pawn's role then)]}}: each member's levy in force this season, compiled at the season's
//   turn and when a member is new to it or its role has changed (membership; a grant, VB-1763), and read as one lookup. Plain data,
//   saved with the plan; a member gone is passed over and dropped at the next season's compile. Written only here.
// The row of the custom's (or the contract's) table pawn p owes household hh by, or null when it is not levied: the head pair (the
// household's plan is theirs), a child under 7 (not levied and not allotted). An elder under a retirement contract owes the contract's
// row (none names hours); a servant the row of its contract (the adult row); a child of 7 to 13 the child row; any other member, whatever
// its position, the adult row. A lodger (neither kin nor under contract) has no way in yet (VB-1803), so none is classed one.
function rowOf(st: State, hh: Household, p: Pawn) {
  if (p.id === hh.holder || (hh.holder !== null && spouseOf(st, hh.holder) === p.id)) return null;
  const s = stage(st, p);
  if (s === 'small') return null;
  if (p.retired) return 'elder';
  if (s === 'child') return 'child';
  return p.servant ? 'servant' : 'adult';
}
VB.counter(
  'levyCompile',
  "Members' levies compiled on their household's plan: at the season's turn, a member new to it or of a changed role (sim/levies, VB-1760)",
);
// Pawn p's levy entry as compiled now: [hours a day by the clock (null: not levied), hands, role].
function compile(st: State, hh: Household, p: Pawn, season: number) {
  VB.count.levyCompile++;
  const row = rowOf(st, hh, p),
    at = villageOf(st, p);
  return [row === null ? null : levyNorm(st, row, season, at), handsOf(st, p), p.role];
}
// Pawn p's compiled entry for this season on household hh's plan, compiled where the season has turned, the pawn is new to it or its
// role has changed; one lookup otherwise. Null where the household has no plan.
function entry(st: State, hh: Household, p: Pawn, c = cal(st.t)) {
  const plan = planOf(st, 'household', hh.id);
  if (!plan) return null;
  const key = seasonKey(c);
  let L = plan.levies;
  if (!L || L.at !== key) L = plan.levies = { at: key, of: {} };
  let e = L.of[p.id];
  if (!e || e[2] !== p.role) e = L.of[p.id] = compile(st, hh, p, c.season);
  return e;
}
// The same, read only (for a view that weighs a day: sim/points): the compiled entry where it stands, else worked out and not written.
function entryRead(st: State, hh: Household, p: Pawn, c = cal(st.t)) {
  const plan = planOf(st, 'household', hh.id);
  if (!plan) return null;
  const L = plan.levies,
    e = L && L.at === seasonKey(c) ? L.of[p.id] : null;
  return e && e[2] === p.role ? e : compileRead(st, hh, p, c.season);
}
// levyOf(st, pawn, day): the hours a day pawn `pawn` (an id) owes its household on game day `day` (default today), its levy in force
// (its row less its head's grants) times its hands; null when it is not levied or in no household. This season's from the compiled
// entry; another season's worked out, not written.
function levyOf(st: State, pawn: number, day: number = Math.floor(st.t / DAY)) {
  const p = st.pawns[pawn],
    hh = p && p.died === null && p.household !== null ? st.households[p.household] : null;
  if (!hh || hh.dissolved) return null;
  const c = cal(day * DAY + WORK[0]),
    now = cal(st.t);
  const e = seasonKey(c) === seasonKey(now) ? entry(st, hh, p, now) : compileRead(st, hh, p, c.season);
  return !e || e[0] === null ? null : inForce(grantsOf(st, hh), p.id, day, e[0]) * e[1];
}
function compileRead(st: State, hh: Household, p: Pawn, season: number) {
  const row = rowOf(st, hh, p);
  return [row === null ? null : levyNorm(st, row, season, villageOf(st, p)), handsOf(st, p), p.role];
}
// Whether member p of household hh is levied this season (not the head pair, not a child under 7); `view`: nothing written (entryRead).
function levied(st: State, hh: Household, p: Pawn, view = false) {
  const e = (view ? entryRead : entry)(st, hh, p);
  return !!e && e[0] !== null;
}
// The hours of an outer levy pawn id has worked today: a day owed (sim/days) or lent (sim/hands), by the clock.
function owedToday(st: State, id: number, day: number) {
  const d = st.daysToday,
    e = d && d.day === day ? d.by[id] : null,
    h = st.handsToday,
    f = h && h.day === day ? h.by[id] : null;
  return (e ? e[1] : 0) + (f ? f.worked : 0);
}
// The hours of its levy pawn id has taken today (a breach, VB-1779), by the clock: its booking's, the hours times hands over its hands.
function takenToday(st: State, id: number, day: number) {
  const a = st.agents[id],
    r = a && a.book;
  return r && r.day === day && r.hands > 0 && r.p ? r.p[5] / r.hands : 0;
}
// The head's day's capacity for member p of household hh at calendar c, in hours of its working day by the clock (sim/day allot): its
// levy left that day, the levy in force less the hours of the household's work and of outer levies it has done today and those it has
// taken (VB-1779), at most the
// working day left; for the head pair, not levied, the working hours of the allotment's horizon (MATCH.day.horizon), at most the
// working day left (Kim, 3 Dec: the day is never over-scheduled).
// A clock hour of a member is its hands' worth of the levy, so the levy left in clock hours is the row's hours less the hours done.
// The hours its faith claims of it today (sim/holytime) come out of both, those still ahead of the working day left.
// `view`: nothing written (entryRead).
function capacity(st: State, hh: Household, p: Pawn, c: Cal, view = false) {
  const e = (view ? entryRead : entry)(st, hh, p, c),
    [holyAhead, holy] = Holy.today(st, p.id, c.day),
    dayLeft = WORK[1] - Math.min(WORK[1], Math.max(WORK[0], c.hour)) - holyAhead;
  if (!e || e[0] === null) return Math.min(MATCH.day.horizon * (WORK[1] - WORK[0]), dayLeft); // never past the day's end (Kim, 3 Dec)
  const day = c.day, // the hours done are that day's: none yet of a day to come
    left =
      inForce(grantsOf(st, hh), p.id, day, e[0]) -
      workedToday(st, p.id, day) -
      owedToday(st, p.id, day) -
      takenToday(st, p.id, day) -
      holy;
  return Math.max(0, Math.min(left, dayLeft));
}
// ---- the member's judgement and the head's demand (VB-1779; design.md section 7, The levy and own hours: The member's judgement, The
// head's demand, Demand and take, What a breach costs) ----
// @tunable GIVE: the member's judgement J = base + diligence × (2d − 1) + need × n + opinion × o + goodwill × g − want × w (The member's
// judgement); open: n for a task merely open; court: w while it courts; press: a demand is complied with when J + press > 0; hold: a
// levied leg's hours are taken when J < −hold. Starting values, Proposed (VB-1759).
const GIVE = {
  base: 0,
  diligence: 0.6,
  need: 0.6,
  opinion: 0.3,
  goodwill: 0.3,
  want: 0.6,
  open: 0.3,
  court: 0.8,
  press: 0.4,
  hold: 0.8,
};
// @tunable DEMAND: weight, the head demands h hours when the work at risk R > weight × h × V + G (The head's demand): the goodwill booked
// and as much again for the giving it will lose.
const DEMAND = { weight: 2 };
const unit = (x: number) => Math.max(-1, Math.min(1, x));
const DAYWORK = GOODWILL.hour * 8; // a day's work in rations (the worth table's: 3)
// The need member p of household hh sees in task j (n): 1 when j has a window closing within
// VOICE.closing days, or a member of its household went hungry yesterday; GIVE.open when j is merely open; 0 for no task.
function needOf(st: State, hh: Household, j: Job | undefined, c = cal(st.t)) {
  if (!j) return 0;
  const end = windowEnd(st, j, c);
  if (end !== null && end - (c.season * SEASON_DAYS + c.sday) < VOICE.closing) return 1;
  for (const id of hh.members) {
    const q = st.pawns[id],
      log = q.died === null && q.hungerLog;
    if (log && log.length && log[log.length - 1] > 0.01) return 1;
  }
  return GIVE.open;
}
// What member p wants its hours for (w), the strongest of: rest, the hours it has worked today over its working day's 12; a visit owed,
// the days since it sat with near kin or a close friend (pawn.sat) over VOICE.days, at most 1; courting, GIVE.court; an aim's step, 0
// until built.
function wantOf(st: State, p: Pawn) {
  const day = Math.floor(st.t / DAY),
    rest = (workedToday(st, p.id, day) + owedToday(st, p.id, day)) / (WORK[1] - WORK[0]),
    visit = typeof p.sat === 'number' && Number.isInteger(p.sat) ? Math.min(1, (day - p.sat) / VOICE.days) : 0;
  return Math.max(rest, visit, Number.isInteger(p.courting) ? GIVE.court : 0);
}
VB.counter(
  'giveJudged',
  "A member's judgement read: a demand answered, a levied leg's start weighed for a take, its own hours weighed for giving " +
    '(sim/levies judgement, VB-1779, VB-1762)',
);
// judgement(st, hh, p, n): member p's judgement J of household hh's head, by what it knows now, for a task of need n (needOf); null for
// one with no head to judge. No draw.
function judgement(st: State, hh: Household, p: Pawn, n: number) {
  const h = hh.holder;
  if (h === null || h === p.id || !st.pawns[h] || st.pawns[h].died !== null) return null;
  VB.count.giveJudged++;
  return (
    GIVE.base +
    GIVE.diligence * (2 * traitOf(st, p.id, 'diligence') - 1) +
    GIVE.need * n +
    GIVE.opinion * unit(opinionOf(st, p.id, h)) +
    GIVE.goodwill * unit(balance(st, h, p.id) / DAYWORK) -
    GIVE.want * wantOf(st, p)
  );
}
VB.counter(
  'giveLeg',
  "Legs of a member's own hours given to its household's or village's work by its judgement (sim/levies gives, VB-1762)",
);
// Does member p give one leg of task j, the first of its list past the levy with room, of its own hours (J > 0: What own hours are for;
// VB-1762): read when it comes to its own hours, and again at each given leg's end; `view` (sim/fit explainIdle) reads it and counts no
// leg. One with no head to judge gives nothing.
function gives(st: State, hh: Household, p: Pawn, j: Job, view = false) {
  if (!((judgement(st, hh, p, needOf(st, hh, j)) ?? 0) > 0)) return false;
  if (!view) {
    VB.count.giveLeg++;
  }
  return true;
}
// Does member p comply with a demand of task j (J + GIVE.press > 0); and would it take a levied leg of task j (J < −GIVE.hold).
const complies = (st: State, hh: Household, p: Pawn, j: Job | undefined) =>
  (judgement(st, hh, p, needOf(st, hh, j)) ?? 0) + GIVE.press > 0;
const takes = (st: State, hh: Household, p: Pawn, j: Job) =>
  (judgement(st, hh, p, needOf(st, hh, j)) ?? 0) < -GIVE.hold;
// Whether the head of household hh demands h hours of member p for work at risk worth R rations (The head's demand): R > weight × h ×
// V + G, V an hour's worth (GOODWILL.hour), G the goodwill it already owes the member, in rations.
const demands = (st: State, hh: Household, p: Pawn, h: number, R: number) =>
  R > DEMAND.weight * h * GOODWILL.hour + (hh.holder === null ? 0 : balance(st, p.id, hh.holder));
// ---- own hours, booked (VB-1761; design.md section 7, The levy and own hours: Own hours, booked; Whose an hour is; Sovereignty) ----
// The six parts, in this order: owed (an outer levy, hands lent), levied (the household's work within the levy left), demanded (its
// work past it, at the head's call), given (the same of the pawn's own accord, and the head pair's), kept (its own: a pastime, a visit,
// rest, leave, a walk or a wait with no task, a task of its own, any working hour in no leg) and taken (levy hours
// kept by a breach, VB-1779).
const PARTS = ['owed', 'levied', 'demanded', 'given', 'kept', 'taken'];
const BEHIND = 6; // the strip's six days behind (Sim.hours)
const TD = DAY * TICKS;
// @state agent.book (VB-1761): absent until the pawn's first leg ends, then {day (the game day booked), at (the tick booked to), hands
//   (its hands at the day's first booking: the day's H is 12 times them), levy (its levy that day in hours times hands; null for the head
//   pair, who are not levied, and one in no household), p: [owed, levied, demanded, given, kept, taken] (hours times hands so far
//   today), past: up to six [day, hands, levy, ...the six parts] of the days before, the latest first; gw, gwTo (VB-1779): absent, or
//   the goodwill in rations gathered toward its head gwTo and not yet booked, under a ration; vgw, vgwTo: absent, or the gift of its own
//   hours to its village vgwTo, in rations, gathered and not yet booked to the village's heads (giveGift, at the day's turn)}. Everything from `at` on is
//   unbooked; each working hour (06:00 to 18:00) of a day is booked once, at a leg's end, so a day closed sums to 12 times its hands;
//   the night is unbooked. Of the parts nothing older than the six days behind is kept: they are what Sim.hours shows of the past (the
//   strip's days behind), and the season's count is the tally's. Written only here; plain data, saved.
// @state plan.tally (VB-1761; a household's plan's): absent until a member's first hour demanded or given, then {at (the season: year
//   × 4 + season), of: {pawn id: [demanded, taken, given]} (this season's, hours times hands), year: {at (the year of the seasons
//   folded), of: {pawn id: [demanded, taken, given]}}}: the season's tally by member (the head pair have none), folded into the year's
//   count by the first booking of a later season (a later year's begins the count afresh). Written only here; plain data, saved.
const isHead = (st: State, hh: Household, p: Pawn) =>
  p.id === hh.holder || (hh.holder !== null && spouseOf(st, hh.holder) === p.id);
// Pawn p's levy on game day `day`, in hours of the clock (the row's), never written: this season's compiled entry where there is one,
// else worked out (so the booking compiles nothing the allotment would compile later, with other hands); null for the head pair or one
// in no household, 0 for one not levied (a child under 7). The booking takes it times the day's hands, the same hands its booked
// hours are counted in, so its levy line falls where the allotment's capacity does: the row's clock hours (One quantity, one reckoning).
function levyOn(st: State, p: Pawn, day: number) {
  const hh = p.household === null ? null : st.households[p.household];
  if (!hh || hh.dissolved || isHead(st, hh, p)) return null;
  const c = cal(day * DAY + WORK[0]),
    plan = planOf(st, 'household', hh.id),
    L = plan && plan.levies,
    f = L && L.at === seasonKey(c) ? L.of[p.id] : null,
    e = f && f[2] === p.role ? f : compileRead(st, hh, p, c.season);
  return e[0] === null ? 0 : inForce(plan && plan.grants, p.id, day, e[0]);
}
const byHands = (row: number | null, hands: number) => (row === null ? null : row * hands);
const handsNow = (st: State, p: Pawn) => Math.max(0, handsOf(st, p));
// Pawn p's levy left today in clock hours, read only (compiling nothing, for a view: sim/points), as capacity reckons it: 0 for one
// not levied, null for the head pair or one in no household.
function leftToday(st: State, p: Pawn) {
  const row = levyOn(st, p, Math.floor(st.t / DAY));
  if (row === null) return null;
  const day = Math.floor(st.t / DAY);
  const spent = workedToday(st, p.id, day) + owedToday(st, p.id, day) + takenToday(st, p.id, day);
  return Math.max(0, row - spent - Holy.today(st, p.id, day)[1]);
}
// The day `day`'s record begins: the one before goes into the days behind (the oldest's array reused).
function roll(st: State, p: Pawn, r: DayBook, day: number, tallied = true) {
  if (tallied && p.alive) giveGift(st, p, r); // a view's copy (hours) books nothing
  if (r.day !== null) {
    const old = (r.past.length >= BEHIND ? r.past.pop() : undefined) ?? [];
    old.length = 0;
    old.push(r.day, r.hands, r.levy, ...(r.p || []));
    r.past.unshift(old);
  }
  r.day = day;
  r.hands = handsNow(st, p);
  r.levy = byHands(levyOn(st, p, day), r.hands);
  r.p = [0, 0, 0, 0, 0, 0];
}
// The season's tally of household hh: member p's `k` (0 demanded, 1 taken, 2 given) grows by h, on game day `day`.
function tally(st: State, hh: Household, p: Pawn, k: number, h: number, day: number) {
  const plan = planOf(st, 'household', hh.id);
  if (!plan) return;
  const key = seasonKey(cal(day * DAY + WORK[0]));
  let T = plan.tally;
  if (!T) T = plan.tally = { at: key, of: {}, year: { at: Math.floor(key / 4), of: {} } };
  if (T.at < key) fold(T, key);
  const e = T.of[p.id] || (T.of[p.id] = [0, 0, 0]);
  e[k] += h;
}
// The season's tally folded into the year's count, and the season `key` begun.
function fold(T: LevyTally, key: number) {
  const y = Math.floor(T.at / 4);
  if (T.year.at !== y) T.year = { at: y, of: {} };
  for (const [id, e] of Object.entries(T.of)) {
    const sum = T.year.of[id] || (T.year.of[id] = [0, 0, 0]);
    for (let i = 0; i < 3; i++) sum[i] += e[i];
  }
  T.last = { at: T.at, of: T.of };
  T.at = key;
  T.of = {};
}
// h hours times hands of a leg opened by `by` ('owed', 'head', 'pawn', 'taken' (a breach's: VB-1779), or none: the pawn's own) booked
// into record r of pawn p: up to the levy left today (the levy less the hours booked owed, levied and taken) owed, levied or taken, the
// rest demanded (owed or the head's), given (the pawn's) or kept (taken past the levy); the head pair's household work given, their
// outer days owed; one in no household keeps its hours. Two parts at most. Hours demanded and taken are goodwill between the member and
// its head (What a breach costs): `tallied` (a booking, not Sim.hours' copy) books them.
function put(st: State, p: Pawn, r: DayBook, h: number, by: string | undefined, tallied: boolean) {
  const P = r.p,
    day = r.day,
    hh = p.household === null ? null : st.households[p.household];
  if (P === null || day === null) return; // never: span begins the day's record first
  if (by === 'gift') {
    // its own hours given to its village's work (Kim, 14 Dec 2026): given, past the levy and never of it; the gift gathered toward
    // the village, owed back by its heads at the day's turn (giftBooked)
    P[3] += h;
    if (tallied) gift(st, p, r, h);
    return;
  }
  if (!by || !hh || hh.dissolved) {
    P[4] += h;
    return;
  }
  if (r.levy === null) {
    P[by === 'owed' ? 0 : by === 'taken' ? 4 : 3] += h;
    return;
  }
  const left = Math.max(0, r.levy - P[0] - P[1] - P[5]),
    within = Math.min(h, left),
    past = h - within;
  if (by === 'taken') {
    P[5] += within;
    P[4] += past;
    if (tallied && within > 0) {
      tally(st, hh, p, 1, within, day);
      owe(st, hh, p, r, -within);
    }
    return;
  }
  P[by === 'owed' ? 0 : 1] += within;
  if (past <= 0) return;
  const k = by === 'pawn' ? 3 : 2;
  P[k] += past;
  if (tallied) tally(st, hh, p, k === 2 ? 0 : 2, past, day);
  if (tallied && k === 2 && by !== 'owed') owe(st, hh, p, r, past);
}
VB.counter(
  'breachBooked',
  'Goodwill booked between a member and its head for hours demanded or taken, a ration at a time (sim/levies, VB-1779)',
);
// Goodwill between member p and its head for h hours times hands (> 0 demanded: the head owes; < 0 taken: the member owes), in a day's
// work's units (The gift: GOODWILL.hour rations an hour), gathered on the record (r.gw) and booked once it comes to a whole ration
// (GOODWILL.forget: less would be forgotten as it is booked).
function owe(st: State, hh: Household, p: Pawn, r: DayBook, h: number) {
  const head = hh.holder;
  if (head === null || head === p.id || !st.pawns[head] || !st.pawns[head].alive) return;
  if (r.gwTo !== head) [r.gw, r.gwTo] = [0, head];
  const gw = (r.gw = (r.gw ?? 0) + h * GOODWILL.hour);
  if (Math.abs(gw) < GOODWILL.forget) return;
  VB.count.breachBooked++;
  if (gw > 0) bookGoodwill(st, p.id, head, gw);
  else bookGoodwill(st, head, p.id, -gw);
  r.gw = 0;
}
VB.counter(
  'giftBooked',
  "A volunteer's gift to its village booked to the village's heads, at a day's turn (sim/levies)",
);
// h hours times hands of pawn p's own given to its village's work, gathered on its record (r.vgw, in rations: GOODWILL.hour an hour,
// as the household's help) toward its village (r.vgwTo); a move to another village forgets what was gathered toward the old.
function gift(st: State, p: Pawn, r: DayBook, h: number) {
  const v = villageOf(st, p);
  if (v === null || v === undefined) return;
  if (r.vgwTo !== v) [r.vgw, r.vgwTo] = [0, v];
  r.vgw = (r.vgw ?? 0) + h * GOODWILL.hour;
}
// At the turn of pawn p's day (roll), the gift gathered toward its village is booked: split evenly among the heads of the village's
// households other than p, once each share comes to a ration (GOODWILL.forget: less would be forgotten as it is booked); kept
// gathering till then.
function giveGift(st: State, p: Pawn, r: DayBook) {
  if (!(r.vgw && r.vgw > 0) || r.vgwTo === undefined) return;
  const v = st.villages[r.vgwTo];
  if (!v) return;
  const heads: number[] = [];
  for (const fid of v.farmsteads) {
    const hid = st.farmsteads[fid].household,
      hh = hid === null ? null : st.households[hid];
    const head = hh && !hh.dissolved ? hh.holder : null;
    if (head !== null && head !== p.id && st.pawns[head].alive) heads.push(head);
  }
  if (!heads.length) return;
  const share = r.vgw / heads.length;
  if (share < GOODWILL.forget) return;
  VB.count.giftBooked++;
  for (const head of heads) bookGoodwill(st, p.id, head, share);
  r.vgw = 0;
}
// The ticks [from, to) booked to `by` in record r: each day's working hours in it, a day's record begun as the span passes into it.
function span(st: State, p: Pawn, r: DayBook, from: number, to: number, by: string | undefined, tallied = true) {
  while (from < to) {
    const d = Math.floor(from / TD);
    if (r.day === null || d > r.day) roll(st, p, r, d, tallied);
    const e = Math.min(to, (d + 1) * TD),
      lo = Math.max(from, d * TD + WORK[0] * TICKS),
      hi = Math.min(e, d * TD + WORK[1] * TICKS);
    if (hi > lo) put(st, p, r, ((hi - lo) / TICKS) * r.hands, by, tallied);
    from = e;
  }
  r.at = Math.max(r.at, to);
}
VB.counter(
  'hoursBook',
  "Legs' ends whose working hours were booked into the six parts of a pawn's day (sim/levies book, VB-1761)",
);
// A leg of pawn a has ended (sim/legs emits 'legOver' with a.leg the leg): the hours from the last booking to the leg's start are the
// pawn's own (in no leg), the leg's own by who opened it (leg.by), up to now. One booking a leg's end (hoursBook).
function book(st: State, a: Agent) {
  const l = a.leg,
    p = st.pawns[a.id];
  if (!l || !p || !p.alive) return;
  VB.count.hoursBook++;
  let r = a.book;
  if (!r) {
    const d = Math.floor(Math.min(l.t, st.tick) / TD);
    r = a.book = { day: null, at: d * TD, hands: 0, levy: null, p: null, past: [] };
  }
  const from = Math.min(Math.max(r.at, l.t), st.tick),
    // the hours of a breach (agent.taking, VB-1779) are taken while it lasts, in a leg of the pawn's own or in none
    tk = Number.isFinite(a.taking) ? Math.min(a.taking, st.tick) : -Infinity;
  if (from > r.at) spanHoly(st, p, r, r.at, from, tk);
  if (l.by) spanTaking(st, p, r, from, st.tick, l.by, tk);
  else spanHoly(st, p, r, from, st.tick, tk);
  if (Number.isFinite(a.taking) && a.taking <= st.tick) a.taking = undefined;
}
// The ticks [from, to) in no one's work: those the pawn's faith claimed of it, there or on the way, owed (sim/holytime); the rest its own.
function spanHoly(st: State, p: Pawn, r: DayBook, from: number, to: number, tk: number) {
  const c = Holy.claimOf(st, p.id),
    lo = c && c.went ? Math.min(to, Math.max(from, Math.round(c.from * TICKS))) : to,
    hi = c && c.went ? Math.max(lo, Math.min(to, Math.round(c.to * TICKS))) : to;
  if (lo > from) spanTaking(st, p, r, from, lo, undefined, tk);
  if (hi > lo) span(st, p, r, lo, hi, 'owed');
  if (to > hi) spanTaking(st, p, r, hi, to, undefined, tk);
}
function spanTaking(st: State, p: Pawn, r: DayBook, from: number, to: number, by: string | undefined, tk: number) {
  if (by || tk <= from) return span(st, p, r, from, to, by);
  span(st, p, r, from, Math.min(to, tk), 'taken');
  if (tk < to) span(st, p, r, tk, to, by);
}
on('legOver', 'sim/levies', book);
// A day's six parts as Sim.hours shows them, and its sovereignty: by right 1 less the levy over H, as lived the hours demanded, given
// and kept over H, beside those taken (Sovereignty). A measure read, never a switch: no rule reads it.
function dayOf(day: number, hands: number, levy: number | null, P: number[] | null, state: string) {
  const H = 12 * hands,
    o: { day: number; state: string; H: number; levy: number; right: number; lived?: number; [part: string]: any } = {
      day,
      state,
      H,
      levy: levy === null ? 0 : levy,
      right: H > 0 ? Math.min(1, Math.max(0, 1 - (levy || 0) / H)) : 1,
    };
  if (P) {
    PARTS.forEach((k, i) => (o[k] = P[i]));
    o.lived = H > 0 ? (P[2] + P[3] + P[4]) / H : 1;
  }
  return o;
}
// hours(st, pawn, from, until): pawn `pawn`'s days from game day `from` to `until`, each {day, state ('past': exact; 'today': booked so
// far; 'ahead': only the levy in force), H, levy, right, and for a past day or today the six parts and lived}; a past day older than the
// six behind is left out. Read only: a day not yet closed (no leg has ended since) is closed in a copy, the leg in progress booked by
// who opened it and the hours in no leg kept, as its end will book them.
function hours(st: State, pawn: number, from: number, until: number) {
  const p = st.pawns[pawn],
    a = st.agents[pawn],
    today = Math.floor(st.t / DAY),
    out: ReturnType<typeof dayOf>[] = [];
  if (!p) return out;
  const b = a && a.book,
    r = b
      ? {
          day: b.day,
          at: b.at,
          hands: b.hands,
          levy: b.levy,
          p: b.p && b.p.slice(),
          past: b.past.map((e) => e.slice()),
        }
      : null;
  if (r && p.alive && r.day !== null && r.day < today) {
    // closed in the copy as the leg in progress will close it: its hours by who opened it, the rest in no leg, kept
    const end = (today * DAY + WORK[0]) * TICKS,
      l = a.leg,
      from = l ? Math.min(Math.max(r.at, l.t), end) : end;
    if (from > r.at) span(st, p, r, r.at, from, undefined, false);
    span(st, p, r, from, end, l ? l.by : undefined, false);
  }
  const held = new Map<number, ReturnType<typeof dayOf>>();
  if (r && r.day !== null) {
    for (const e of r.past)
      held.set(e[0] as number, dayOf(e[0] as number, e[1] as number, e[2], e.slice(3) as number[], 'past'));
    held.set(r.day, dayOf(r.day, r.hands, r.levy, r.p, r.day < today ? 'past' : 'today'));
  }
  for (let d = from; d <= until; d++) {
    const h = held.get(d);
    if (h) out.push(h);
    else if (d >= today && p.alive)
      out.push(
        dayOf(d, handsNow(st, p), byHands(levyOn(st, p, d), handsNow(st, p)), null, d === today ? 'today' : 'ahead'),
      );
  }
  return out;
}
// The season's tally of household hh by member, and the year's count: {season, of, year, yearOf}, read only; this season's empty where
// nothing has been booked in it yet (a tally of an earlier season, not yet folded, is counted in the year's).
function tallyOf(st: State, hh: Household, c = cal(st.t)) {
  const plan = planOf(st, 'household', hh.id),
    T = plan && plan.tally,
    key = seasonKey(c);
  if (!T) return { season: key, of: {}, year: c.year, yearOf: {}, before: {} };
  const before = T.at === key - 1 ? T.of : T.at === key && T.last && T.last.at === key - 1 ? T.last.of : {};
  if (T.at >= key) return { season: key, of: T.of, year: T.year.at, yearOf: T.year.of, before };
  const U = { at: T.at, of: T.of, year: { at: T.year.at, of: copyOf(T.year.of) } };
  fold(U, key);
  return { season: key, of: U.of, year: U.year.at, yearOf: U.year.of, before };
}
const copyOf = (o: Record<string, number[]>) => Object.fromEntries(Object.entries(o).map(([k, e]) => [k, e.slice()]));
// ---- the labour budget (VB-1778; design.md section 7, The levy and own hours: The labour budget, A season that does not fit) ----
// @state plan.budget (a household's plan's): absent until its first review, then {at (the season: year × 4 + season), from (the day
//   of the season, 0 to SEASON_DAYS - 1, it was reckoned from), sig (the members, their roles and the outer days it was reckoned on),
//   weeks: [the levy hours of each of the season's three game weeks from `from` on, hours times hands, less the outer levies' days in
//   it, at least 0], total (their sum), outer (the adult-days of outer levies counted out)}: reckoned at the season's first review and
//   again at a review that finds the members, a role or the outer days changed. Plain data, saved with the plan. Written only here.
// @state plan.fit (a household's plan's): absent until its first review, then {at (the season), short (the hours its steps' hours left,
//   by the head's estimate's mid, exceed the budget by, at the worst game week counted from the season's start: 0 when the season fits),
//   week (that game week, 0 to 2), servant (the game year of the moving round at which it would take a servant, or absent), and where
//   short: help [[step id, kind, from day, until day (game days), hours]] (the help it plans to ask in each short step's window),
//   lowered {store: what it gave up, in the store's units}, demand (the hours left to demand day by day)}: judged once, at the season's
//   first review. Plain data, saved with the plan. Written only here; sim/seasonal lowerTarget applies `lowered` (told by the event
//   targetsLowered), plannedHelp below reads `help` for the morning's ask, sim/service reads `servant` (a lower layer, so not through
//   servantYear); a standing grant (VB-1763) is not renewed while `short`.
// The hours of help household hh plans to ask today, its season not fitting its labour budget (sim/levies fit, VB-1778: plan.fit's
// help): of each short step whose window is open today, its hours spread over the window's days, but never more a day than the
// step's hours left (its `left`, by the head's estimate at the latest review) spread over the window's days left: a step done asks no
// more help. 0 where its season fits. Read by the morning's ask (sim/day allot) beside what the day's estimate finds short (sim/hands
// shortOf). Here beside fit, which writes plan.fit, so that its fields are read by their owner (VB-1907; sim/hands loads before this).
function plannedHelp(st: State, hh: Household, c: Cal) {
  const plan = st.plans && st.plans.households.get(hh.id),
    F = plan && plan.fit;
  if (!F || F.at !== c.year * 4 + c.season || !F.help || !F.help.length || !plan.season) return 0;
  let h = 0;
  for (const [id, , from, until, hours] of F.help) {
    if (c.day < from || c.day > until) continue;
    const s = plan.season.find((x) => x.id === id),
      left = s && s.left ? s.left.mid : 0;
    if (left > 0) h += Math.min(hours / (until - from + 1), left / (until - c.day + 1));
  }
  return h;
}
// The game year of the moving round at which household hh would take a servant, its season not fitting its labour budget (plan.fit's
// servant), or null: read by sim/service' wantsServant (VB-1907: plan.fit's fields through their owner).
function servantYear(st: State, hh: Household) {
  const plan = st.plans && st.plans.households.get(hh.id);
  return plan && plan.fit && plan.fit.servant !== undefined ? plan.fit.servant : null;
}
// Whether household hh's hands fall short of its season's work, as its head judged it (plan.fit)
const pressed = (st: State, hh: Household) => (st.plans.households.get(hh.id)?.fit?.short ?? 0) > 0;
// What an hour is worth to household hh, in rations (VB-2219): the food an hour of its land work brings in a season its hands fall short
// of (plan.fit), the customary wage when they do not (what an idle hand could earn): the two ends sim/hands' project wage settles between.
function hourWorth(st: State, hh: Household) {
  const wage = HANDS.wage / HANDS.day;
  return pressed(st, hh) ? Math.max(landRate(), wage) : wage;
}
const WEEK = SEASON_DAYS / 3;
// The levy hours a day member p brings its household's season plan, times its hands: its levy (levyOf); for the head pair, not levied
// (the plan is theirs), the adult row's hours times their hands, the hours of their own they give the household's work by custom.
function budgetHours(st: State, hh: Household, p: Pawn, c: Cal, day: number) {
  const head = isHead(st, hh, p);
  if (!head && rowOf(st, hh, p) === null) return 0; // a child under 7, compiled only where it is allotted
  const e = entry(st, hh, p, c);
  if (!e) return 0;
  if (e[0] !== null) return inForce(grantsOf(st, hh), p.id, day, e[0]) * e[1];
  return head && !p.retired ? levyNorm(st, 'adult', c.season, villageOf(st, p)) * e[1] : 0;
}
// The outer levies' days of household hh this season from day `from` on, by game week, each in its window (VB-1767): each day
// named in its week, and the days asked and not yet named in the first week they could be named for (their notice ahead, within the
// window); [days a week, total]. Days not yet asked are not charged to any season until their levier asks them.
function outerDays(st: State, hh: Household, c: Cal, from: number): [number[], number] {
  const first = c.day - c.sday,
    w = [0, 0, 0];
  let n = 0;
  for (const o of Obligations.due(st, { type: 'household', id: hh.id }, 'debtor', 'days')) {
    if (!o.window) continue;
    for (const e of o.named) {
      const d = e.day - first;
      if (d < from || d >= SEASON_DAYS) continue;
      w[Math.floor(d / WEEK)]++;
      n++;
    }
    const u = Math.max(0, Math.ceil(Math.min(o.asked, Obligations.left(o)) - 1e-9) - o.named.length),
      d = Math.max(c.sday + o.terms.notice, o.window[0] - first);
    if (u > 0 && d < SEASON_DAYS && o.window[1] - first >= from) {
      w[Math.floor(Math.min(d, o.window[1] - first, SEASON_DAYS - 1) / WEEK)] += u;
      n += u;
    }
  }
  return [w, n];
}
// The days household hh's people owe outside in each of the three game weeks of the season of c, from its day on (outerDays): a day a
// hand, named or asked; of a day owed today, the share of the working day still to come. For the hands of a game week on the page
// (sim/projectview weeksOf). Reads only.
function owedByWeek(st: State, hh: Household, c = cal(st.t)) {
  const all = outerDays(st, hh, c, c.sday)[0],
    later = outerDays(st, hh, c, c.sday + 1)[0],
    w = Math.floor(c.sday / WEEK),
    gone = Math.min(1, Math.max(0, (st.t - c.day * DAY - WORK[0]) / (WORK[1] - WORK[0])));
  all[w] -= (all[w] - later[w]) * gone;
  return all;
}
// What household hh's budget was reckoned on: its members, their roles, and the outer days owed (called or not).
function sigOf(st: State, hh: Household) {
  let s = '';
  for (const id of hh.members) if (st.pawns[id].died === null) s += id + st.pawns[id].role[0] + ',';
  const G = grantsOf(st, hh);
  if (G) {
    // the grants themselves, not their count: a grant pruned and another written in one call change the budget
    for (const g of G.dated) s += `d${g[0]}.${g[1]}.${g[2]}.${g[3]}`;
    for (const id of Object.keys(G.season)) s += `s${id}.${G.season[id][0]}.${G.season[id][1]}`;
  }
  for (const o of Obligations.due(st, { type: 'household', id: hh.id }, 'debtor', 'days'))
    if (Obligations.isLive(o))
      s += `o${o.id}.${Math.round(Obligations.left(o) * 100)}.${Math.round(o.asked * 100)}.${o.named.length}`;
  return s;
}
VB.counter(
  'budgetReckoned',
  "Households' labour budgets reckoned: at the season's first review and when the members or the outer days change (sim/levies budget, VB-1778)",
);
// budget(st, hh, c): household hh's labour budget for the season of c (plan.budget), reckoned where it is a new season or what it
// was reckoned on has changed; null where it has no plan. A standing grant comes out of its member's hours a day, and each dated grant
// its hours of the levy out of its day's game week (Leave, and a stay away: the labour budget counts them out of its season).
function budget(st: State, hh: Household, c = cal(st.t)) {
  const plan = planOf(st, 'household', hh.id);
  if (!plan) return null;
  const key = seasonKey(c),
    sig = sigOf(st, hh),
    B = plan.budget;
  if (B && B.at === key && B.sig === sig) return B;
  VB.count.budgetReckoned++;
  const from = c.sday,
    [weeks, outer] = weeksOf(st, hh, c);
  return (plan.budget = { at: key, from, sig, weeks, total: weeks[0] + weeks[1] + weeks[2], outer });
}
VB.counter(
  'budgetDay',
  "Members' days of a season read for their levy in force by a household's labour budget reckoned (sim/levies budget, VB-1763)",
);
// The levy hours of household hh's members in each game week of the season of c, from its day on, less the outer levies' days and the
// hours its faith is reckoned to claim (sim/holytime): [weeks, the outer days owed].
function weeksOf(st: State, hh: Household, c: Cal): [number[], number] {
  const from = c.sday,
    first = c.day - c.sday,
    weeks = [0, 0, 0];
  for (let d = from; d < SEASON_DAYS; d++)
    for (const id of hh.members) {
      VB.count.budgetDay++;
      const p = st.pawns[id];
      if (p.died === null) weeks[Math.floor(d / WEEK)] += budgetHours(st, hh, p, c, first + d);
    }
  const [w, outer] = outerDays(st, hh, c, from);
  const holy = Holy.byWeek(st, hh, seasonKey(c), first, c.day, (p) => handsNow(st, p));
  for (let k = 0; k < 3; k++) weeks[k] = Math.max(0, weeks[k] - w[k] * OUTER.hours - holy[k]);
  return [weeks, outer];
}
VB.counter('fitRow', 'Season steps with hours left set against the labour budget at a fit (sim/levies fit, VB-1778)');
// The hours of plan's season due by each game week against `weeks` (levy hours a week), by the cumulative weekly comparison of fit:
// {short (the largest shortfall), week (where it falls), rows ([week, step]), ends}. The work of a spare-time craft (sim/targets `spare`:
// spinning, weaving, pot firing) is left out of both: it waits for idle hours, so it calls for no hands and lowers no target (Kim, 25 Dec
// 2026).
function shortOf(st: State, plan: HouseholdPlan, hh: Household, c: Cal, weeks: number[]) {
  const ends = new Map<number, number>();
  for (const j of st.jobsBy.get(`household:${hh.id}`) || []) {
    if (j.step === undefined || j.step === null) continue;
    const e = windowEnd(st, j, c);
    if (e !== null && !((ends.get(j.step) ?? Infinity) <= e)) ends.set(j.step, e);
  }
  const need = [0, 0, 0],
    rows: [number, SeasonStep][] = [];
  for (const s of (plan.season || []) as SeasonStep[]) {
    if (!s.left || !(s.left.mid > 0) || MADE.get(s.what?.target?.good)?.spare) continue;
    VB.count.fitRow++;
    const k = weekOf(s, c, ends),
      R = s.what && s.what.routine;
    if (R && KINDS[R] && KINDS[R].rhythm?.every === 1) {
      // a daily routine's hours are due day by day (VB-1906): spread evenly over the days from today to its last, by game week
      const last = Math.min(SEASON_DAYS - 1, s.by - (c.day - c.sday)),
        n = Math.max(1, last - c.sday + 1);
      for (let d = c.sday; d <= Math.max(c.sday, last); d++) need[Math.floor(d / WEEK)] += s.left.mid / n;
    } else need[k] += s.left.mid;
    rows.push([k, s]);
  }
  let short = 0,
    week = 2,
    n = 0,
    b = 0;
  for (let k = 0; k < 3; k++) {
    n += need[k];
    b += weeks[k];
    if (n - b > short + 1e-9) [short, week] = [n - b, k];
  }
  return { short, week, rows, ends };
}
// fitsLess(st, hh, id, hours, c): would household hh's season, from today, still fit by fit's weekly comparison were member id's levy
// `hours` a day by the clock lower for the rest of it (hours times hands, at most its levy in force each day). Reckoned afresh: the
// budget from today against the hours left now. False where it has no plan, or is short already.
function fitsLess(st: State, hh: Household, id: number, hours: number, c = cal(st.t)) {
  const plan = planOf(st, 'household', hh.id);
  if (!plan || !plan.season) return false;
  const [weeks] = weeksOf(st, hh, c),
    first = c.day - c.sday,
    hands = Math.max(0, handsOf(st, st.pawns[id]));
  for (let d = c.sday; d < SEASON_DAYS; d++) {
    const k = Math.floor(d / WEEK);
    weeks[k] = Math.max(0, weeks[k] - Math.min(levyOf(st, id, first + d) || 0, hours * hands));
  }
  return !(shortOf(st, plan, hh, c, weeks).short > 1e-9);
}
// The game week (0 to 2) of the season of c by which step s is due: a routine's, the earliest window its open tasks close in (sim/windows
// windowEnd: the sowing, the frost before the harvest is in; `ends`, a day of the year by step id), else the step's last day; never
// a week already past.
function weekOf(s: SeasonStep, c: Cal, ends: Map<number, number>) {
  const first = c.day - c.sday;
  let d = Math.min(SEASON_DAYS - 1, s.by - first);
  const e = ends.get(s.id);
  if (e !== undefined) d = Math.min(d, e - c.season * SEASON_DAYS);
  return Math.max(Math.floor(c.sday / WEEK), Math.floor(Math.max(0, d) / WEEK));
}
// What the hours of target step s buy, in rations an hour, by the head's reckoning, and what its store lacks: {perHour, lack}, or null
// for one it would not lower: the seed, which every head holds back first (Reservations); the woodpile and the hay, which custom puts
// no worth on (a winter's fire and fodder, not priced against an hour); a target the head chose. A field: its crop less its seed in a
// year (sim/estimate fieldYield of barley, the one reckoning the head's demand weighs a field step's yield by); a made good: custom's
// worth a unit.
function yieldOf(st: State, plan: HouseholdPlan, hh: Household, c: Cal, s: SeasonStep) {
  const T = s.what.target,
    C = plan.chosen;
  let worth = null;
  if (T.store === 'fields' && !(C && C.fields !== null)) worth = fieldYield('barley');
  else if (T.good && !(C && C.goods && C.goods[T.good] != null)) {
    const q = Norms.customWorth(T.good);
    if (q !== undefined) worth = q / goodOf(T.good).quantum;
  }
  if (worth === null) return null;
  const w = workOfTarget(st, hh, c, s);
  return w && w.lack > 0 && s.left.mid > 0 ? { perHour: (worth * w.lack) / s.left.mid, lack: w.lack } : null;
}
const r1 = (x: number) => Math.round(x);
VB.counter(
  'fitJudged',
  "Households' seasons judged against their labour budget, once a season at its first review (sim/levies fit, VB-1778)",
);
// The head of household hh judges its season against its budget, at the season's first review (after its estimate of each step's
// hours left, sim/estimate setLeft): by each game week, the hours due by its end against the budget's to its end, so a short game week
// is seen as the season's total is. Where it does not fit, its default author answers in design.md's order, each by its estimate: help
// asked in each short step's window that help takes (MATCH.help.kinds; sim/day asks it, plannedHelp) and a servant at the
// moving round (sim/service), counted on until given by neither; then a target lowered, the one whose hours buy least first, while an hour of it
// buys less than a demanded hour costs (DEMAND.weight × GOODWILL.hour); then the rest demanded day by day (sim/day, VB-1779). The
// answer is said in a line of the record. A head on its own commands (unplanned) is told the shortfall, and answers it itself.
function fit(st: State, plan: HouseholdPlan, hh: Household, c: Cal) {
  const key = seasonKey(c);
  VB.count.fitJudged++;
  const B = budget(st, hh, c),
    { short, week, rows, ends } = shortOf(st, plan, hh, c, B ? B.weeks : [0, 0, 0]); // B: the plan is the household's
  const was = plan.fit,
    F: Fit = (plan.fit = { at: key, short, week });
  if (was && was.servant !== undefined && was.servant >= c.year) F.servant = was.servant; // a year, when set
  if (!(short > 1e-9)) return F;
  F.help = [];
  F.lowered = {};
  F.demand = short;
  const head = hh.holder,
    by = rows.filter((r) => r[0] <= week).map((r) => r[1]);
  if (head !== null && unplanned(st, head)) {
    // the head on its own commands is told the shortfall only: how to answer it is its own decision (Every act is a pawn's)
    delete F.servant;
    F.demand = 0;
    say(st, hh, head, F);
    return F;
  }
  // (1) hands asked: in the window of each step due by the short week that help takes, the earliest due first, until the help planned
  // covers the shortfall (never more than it); and a servant at the next moving round (autumn's, ASK.day)
  const first = c.day - c.sday;
  let ask = Math.max(0, short - owedHours(st, hh, c)); // (0) the days owed the household called first (ask, at seasonJudged)
  for (const [, s] of rows.filter((r) => r[0] <= week).sort((x, y) => x[0] - y[0] || x[1].id - y[1].id)) {
    const k = s.what.routine;
    if (!(ask > 1e-9)) break;
    if (!k || !MATCH.help.kinds.includes(k)) continue;
    const until = Math.min(s.by, first + (ends.get(s.id) ?? Infinity) - c.season * SEASON_DAYS),
      h = Math.min(s.left.mid, ask);
    F.help.push([s.id, k, c.day, Math.max(c.day, until), h]);
    ask -= h;
  }
  F.servant = c.season < 2 || (c.season === 2 && c.sday < ASK.day) ? c.year : c.year + 1;
  // (2) a target lowered, the cheapest first, while an hour of it buys less than a demanded hour would cost
  const bar = DEMAND.weight * GOODWILL.hour,
    cand: [number, SeasonStep, number][] = [];
  for (const s of by) {
    if (!s.what.target) continue;
    const y = yieldOf(st, plan, hh, c, s);
    if (y && y.perHour < bar) cand.push([y.perHour, s, y.lack]);
  }
  cand.sort((x, y) => x[0] - y[0] || x[1].id - y[1].id);
  let rest = Math.max(0, short - owedHours(st, hh, c));
  for (const [, s, lack] of cand) {
    if (!(rest > 1e-9)) break;
    const store = s.what.target.store,
      M = store === 'fields' ? null : MADE.get(store),
      per = s.left.mid / lack; // the hours a unit of the store's lack costs
    let n = (lack * Math.min(rest, s.left.mid)) / s.left.mid;
    // a store counted whole (a field, a whole good) is lowered by whole units, one where the cut reaches most of one; the rest is demanded
    if (store === 'fields' || (M && M.whole)) n = Math.min(lack, Math.round(n));
    if (!(n > 1e-9)) continue;
    F.lowered[store] = n;
    rest -= n * per;
  }
  if (Object.keys(F.lowered).length) emit(st, 'targetsLowered', { plan, c }); // sim/seasonal lowerTarget
  // (3) the rest, demanded day by day
  F.demand = Math.max(0, rest);
  say(st, hh, head, F);
  return F;
}
// The line of the record that says how the head answered a season that did not fit.
function say(st: State, hh: Household, head: number | null, F: Fit) {
  if (hh.farmstead === null) return;
  const f = st.farmsteads[hh.farmstead],
    who = head === null ? `The household of ${f.name}` : `${fullName(st.pawns[head])} of ${f.name}`,
    parts = [],
    { help = [], lowered = {}, demand = 0 } = F; // each set by fit before it says
  if (help.length)
    parts.push(`will ask for help with the ${help.map((h) => KINDS[h[1]].label.toLowerCase()).join(', ')}`);
  if (F.servant !== undefined) parts.push('will take a servant at the autumn moving day if one is to be had');
  const L = Object.keys(lowered);
  if (L.length) parts.push(`lowered its target of ${L.join(', ')}`);
  if (demand > 1e-9) parts.push(`will ask ${r1(demand)} hours more of the household`);
  log(
    st,
    `${who} has ${r1(F.short)} hours more work this season than the household's hands can give by the end of the ` +
      `${['first', 'second', 'third'][F.week]} game week${parts.length ? `, and ${parts.join('; ')}` : ''}.`,
    { kind: 'seasonShort', pawn: head ?? undefined, ...atFarm(f) },
  );
}
// At every review of a household's plan, after its steps' hours left (sim/estimate, whose listener comes first): its budget, reckoned
// where something has changed, and at the season's first review its fit judged.
VB.reviewStage({
  at: 180,
  owner: 'sim/levies',
  note: "the household's labour budget (after the hours left)",
  run: (st: State, d) => {
    if (d.plan.holder.type !== 'household') return;
    const hh = st.households[d.plan.holder.id];
    if (hh.dissolved || !d.plan.season) return;
    budget(st, hh, d.c);
    if (!d.plan.fit || d.plan.fit.at !== seasonKey(d.c)) {
      fit(st, d.plan, hh, d.c);
      emit(st, 'seasonJudged', { hh, c: d.c }); // the season's turn: the members' asks of a lighter levy (sim/voice, VB-1763)
    }
  },
});
// ---- outer levies (VB-1767; design.md, Outer levies): laid with their terms, asked by season, named by the levied, worked ----
const today = (st: State) => Math.floor(st.t / DAY);
const { OUTER } = Days;
// Levy id's record where a check has found it: st.obligations is absent only until the first obligation is made.
const levyAt = (st: State, id: number) => (st.obligations || [])[id] as DaysObligation;
// A step of a household's season (sim/seasonal): its days and hours left are always set.
type SeasonStep = RecordStep & { from: number; by: number; left: { lo: number; mid: number; hi: number } };
// The terms of each source of an outer levy, read by a source's name.
const TERMS: Record<string, (typeof Days.TERMS)[keyof typeof Days.TERMS]> = Days.TERMS;
// A day named of a levy; the adults on duty today by pawn id (st.daysToday.by: [levy id, hours worked]), or none.
type Named = DaysObligation['named'][number];
type OnDuty = DaysToday['by'] | null | undefined;
// The verb breach's args on an outer levy's day: the levy, the day, and the head's reckoning K of keeping it.
type BreachArgs = VerbArgs['breach'];
// The sources whose levier asks their days season by season (design.md's table); a routine's and a due's are laid with their window.
const ASKED = new Set(['keep', 'debt', 'patron', 'torp']);
const hhRef = (id: number) => toRef('household', id);
// The pawn who acts for body party (sim/party): a household's holder, a village's alderman, a pawn itself; null for none living.
const agentOf = (st: State, ref: PartyRef) => party(st, ref).actor;
// The days of levy o still to be named: those asked (whole days, a day part worked counted whole) less those named and those on
// duty today.
function unnamed(st: State, o: DaysObligation) {
  const d = st.daysToday;
  let n = o.named.length;
  if (d && d.day === today(st)) for (const k in d.by) if (d.by[k][0] === o.id && d.by[k][1] < OUTER.hours - 1e-9) n++;
  return Math.max(0, Math.ceil(Math.min(o.asked, Obligations.left(o)) - 1e-9) - n);
}
// An adult of household hh who may be sent: alive, a member, not retired, of the age help takes.
const able = (st: State, hh: Household, id: number) => {
  const p = st.pawns[id];
  return !!p && p.alive && p.household === hh.id && !p.retired && atLeast(st, p, 'youth');
};
// ---- the verb levy: a levier's agent lays a levy with its terms ----
// args: {debtor (a party: a household, or a village whose lots are its households'), creditor (default: the actor's household), source
// (a key of TERMS), days, window ([first, last] game day; a keep's, a debt's and a patron's are asked by season instead), due (the hour
// its term ends; default its window's end, else its kind's), terms (any of TERMS' fields, over the source's), debt (a debt's: the loan
// its days work off, VB-315)}.
function creditorOf(st: State, actor: number, a: VerbArgs['levy']): PartyRef | null {
  if (a.creditor) return a.creditor;
  const p = st.pawns[actor];
  return p && p.household !== null ? hhRef(p.household) : null;
}
function levyWhy(st: State, actor: number, a: VerbArgs['levy']) {
  if (!a || !TERMS[a.source]) return 'a levy names its source';
  if (!(a.days > 0)) return 'a levy is of a day of work or more';
  const cr = creditorOf(st, actor, a);
  if (!cr || agentOf(st, cr) !== actor) return 'only the one who acts for the body owed lays its levy';
  const db = a.debtor,
    body = db && (db.type === 'household' ? st.households[db.id] : db.type === 'village' ? st.villages[db.id] : null);
  if (!body || body.dissolved) return 'there is no such household or village to levy';
  if (db.type === cr.type && db.id === cr.id) return 'a body does not levy itself';
  if (a.window && !(a.window[0] <= a.window[1] && a.window[1] >= today(st))) return 'its window is past';
  return null;
}
// A village's levy of D days split into its households' lots (design.md, Lots) by `rule`, the village's custom of lots: 'fields' (the
// default: in proportion to the fields each holds, so one with none owes none), 'adults' (to its members of youth and over (sim/ages), not
// retired) or 'equal'. Whole days by the largest remainder, ties in turn by the household's id against the year; `room(id)`, where
// given, the most a household may take more (OUTER.lotMax less its lots this season): the days past it go to the others in the same
// way, and what none can take is left. [lots ([[household id, days]], by id), rest (days left unplaced)].
VB.counter(
  'routineLots',
  "A routine's levy split into its households' lots, a household weighed a round (sim/levies split, VB-1768)",
);
function split(
  st: State,
  vid: number,
  D: number,
  rule = 'fields',
  room: ((id: number) => number) | null = null,
): [[number, number][], number] {
  const hs: { id: number; w: number; r: number; n: number }[] = [];
  for (const fid of st.villages[vid].farmsteads) {
    const f = st.farmsteads[fid],
      hh = f.household === null ? null : st.households[f.household];
    if (!hh || hh.dissolved) continue;
    let w = 1;
    if (rule === 'fields') w = f.fields.length;
    else if (rule === 'adults')
      w = hh.members.filter((id: number) => able(st, hh, id) && atLeast(st, st.pawns[id], 'youth')).length;
    const r = room ? Math.max(0, room(hh.id)) : Infinity;
    if (w > 0 && r > 0) hs.push({ id: hh.id, w, r, n: 0 });
  }
  const y = cal(st.t).year,
    N = hs.length;
  let rest = D,
    open = hs;
  while (rest > 0 && open.length) {
    VB.count.routineLots += open.length;
    const F = open.reduce((s, h) => s + h.w, 0),
      share = open.map((h): [(typeof hs)[number], number, number] => [
        h,
        Math.floor((rest * h.w) / F),
        (rest * h.w) / F - Math.floor((rest * h.w) / F),
      ]);
    let up = rest - share.reduce((s, x) => s + x[1], 0);
    const order = share
      .slice()
      .sort((a, b) => b[2] - a[2] || ((a[0].id + y) % N) - ((b[0].id + y) % N) || a[0].id - b[0].id);
    for (const x of order) if (up-- > 0) x[1]++;
    let over = 0;
    for (const [h, n] of share) {
      const k = Math.min(n, h.r - h.n);
      h.n += k;
      over += n - k;
    }
    rest = over;
    open = open.filter((h) => h.n < h.r);
  }
  return [hs.filter((h) => h.n > 0).map((h): [number, number] => [h.id, h.n]), rest];
}
// By fields, nothing held back: the levy verb's lots of a levy laid on a village.
const lotsOf = (st: State, vid: number, D: number) => split(st, vid, D)[0];
VB.counter('leviesLaid', 'Outer levies laid through the verb levy, a record a household (sim/levies, VB-1767)');
// The arguments of this module's verbs (sim/commands), declared beside their handlers: rows of src/types.ts's VerbArgs.
declare module '../types.ts' {
  interface VerbArgs {
    commute: { day?: any };
    forgive: { day?: any };
    levy: {
      creditor?: any;
      days?: any;
      debt?: any;
      debtor?: any;
      due?: any;
      source?: any;
      terms?: any;
      why?: any;
      window?: any;
    };
    name: { day?: any; from?: any; pawn?: any };
    release: { day?: any; days?: any };
    substitute: { day?: any; pawn?: any };
    transfer: { day?: any; to?: any };
  }
}
register('levy', {
  name: 'Levy',
  does: 'Lay a levy of days or goods on a household.',
  check: (st: State, c) => levyWhy(st, c.actor, c.args),
  run: (st: State, c) => {
    const a = c.args,
      creditor = creditorOf(st, c.actor, a);
    if (!creditor) throw new Error('a levy is laid by the body owed'); // levyWhy checked it
    const due = a.due ?? (a.window ? (a.window[1] + 1) * DAY : undefined),
      draft = (debtor: PartyRef, days: number) => ({
        kind: 'days',
        debtor,
        creditor,
        owes: { days },
        due,
        source: a.source,
        terms: { ...TERMS[a.source], ...(a.terms || {}) },
        window: a.window,
        why: a.why || null,
        ...(a.debt !== undefined ? { debt: a.debt } : {}), // a debt's days work off its loan (VB-315, sim/enforcement)
        // a village's routine is enforced by the village (design.md, Lots; VB-1768)
        ...(a.source === 'routine' ? { enforcer: creditor } : {}),
      });
    // on a village, on top of the levies already laid on its households (design.md, An estate's levy): each lot its own record
    const parts: [PartyRef, number][] =
      a.debtor.type === 'village'
        ? lotsOf(st, a.debtor.id, a.days).map(([id, n]): [PartyRef, number] => [hhRef(id), n])
        : [[a.debtor, a.days]];
    for (const [debtor, n] of parts) {
      const id = Obligations.create(st, draft(debtor, n)),
        o = levyAt(st, id),
        w = o.window;
      // one date for all (a routine's work done together, VB-1768): a lot of n days is n adults on the window's one day
      if (o.terms.names === 'together' && w)
        Obligations.setLevy(st, id, { named: Array.from({ length: n }, () => ({ day: w[0], pawn: null })) });
      VB.count.leviesLaid++;
    }
  },
});
VB.counter(
  'leviesAsked',
  "Outer levies asked by their levier's default author at its season's turn (sim/levies ask, VB-1767)",
);
// ---- the ask: the levier's default author, at its season's turn ----
// A keep's or a patron's: the days its household's season plan falls short of its labour budget (plan.fit.short over OUTER.hours,
// rounded up), a day at a time from the levy with most days left; a debt's a quarter of its days; at summer's turn, the year's last
// season, whatever is still owed. The window: from today to the season's last day, within the levy's term.
// The most days of levy o its levier calls at summer's turn (its terms' summer: a torp's, its own harvest; else no cap).
const summerCap = (o: DaysObligation) => (o.terms.summer ?? Infinity) as number;
// The hours the outer levies owed household hh (the sources asked by season, ASKED, a debt's days among them: Kim, 12 Dec 2026, the
// creditor calls them in) can still bring its season of c: their whole days not yet called, a day OUTER.hours, a summer's capped
// (summerCap). Called first where its season does not fit, before help is asked or a servant taken (ask, below; fit counts them).
function owedHours(st: State, hh: Household, c: Cal) {
  let h = 0;
  for (const o of Obligations.due(st, hhRef(hh.id), 'creditor', 'days') as DaysObligation[]) {
    if (!ASKED.has(o.source)) continue;
    const free = Math.ceil(Obligations.left(o) - 1e-9) - Math.min(o.asked || 0, Obligations.left(o));
    h += Math.max(0, Math.min(free, c.season === 1 ? summerCap(o) : free)) * OUTER.hours;
  }
  return h;
}
// The levies household hh's head asks at its season's turn: those owed the household, and, as its village's alderman, the days a debt
// owes the village's store (its loans: the alderman acts for the village, as he presses them; else they were never asked, named or
// worked, and were laid again each year)
function askedBy(st: State, hh: Household) {
  const L = Obligations.due(st, hhRef(hh.id), 'creditor', 'days').filter((o: DaysObligation) => ASKED.has(o.source));
  const v = hh.farmstead === null ? null : st.farmsteads[hh.farmstead].village;
  if (v !== null && hh.holder !== null && st.villages[v].alderman === hh.holder)
    for (const o of Obligations.due(st, { type: 'village', id: v }, 'creditor', 'days'))
      if (o.source === 'debt') L.push(o);
  return L;
}
function ask(st: State, hh: Household, c: Cal) {
  const L = askedBy(st, hh);
  if (!L.length) return;
  const last = c.day - c.sday + SEASON_DAYS - 1,
    summer = c.season === 1,
    busy = Projects.ownOf(st, hh.id) !== null,
    plan = planOf(st, 'household', hh.id),
    whole = (o: DaysObligation) => Math.ceil(Obligations.left(o) - 1e-9),
    n = new Map<number, number>(L.map((o: DaysObligation) => [o.id, 0])),
    got = (o: DaysObligation) => n.get(o.id) ?? 0;
  let short = plan && plan.fit && plan.fit.short > 0 ? Math.ceil(plan.fit.short / OUTER.hours - 1e-9) : 0;
  for (const o of L) {
    VB.count.leviesAsked++;
    if (summer || (o.source === 'torp' && busy))
      n.set(o.id, Math.min(whole(o), summer ? summerCap(o) : Infinity)); // a torp's: a project under way (Kim, 5 Dec), a harvest capped (7 Dec)
    else if (o.source === 'debt') n.set(o.id, Math.min(whole(o), Math.ceil(o.owes.days / 4 - 1e-9)));
  }
  // the days owed the household itself, a debt's too, called a day at a time while its season is short (a village store's debts, which
  // the alderman asks for the village, are not his household's to call); a debt's quarter already called counts against the shortfall
  const shared = L.filter((o: DaysObligation) => o.creditor.type === 'household' && o.creditor.id === hh.id);
  if (!summer) for (const o of shared) if (o.source === 'debt') short -= got(o);
  while (!summer && short > 0) {
    let best = null;
    for (const o of shared) if (got(o) < whole(o) && (!best || whole(o) - got(o) > whole(best) - got(best))) best = o;
    if (!best) break;
    n.set(best.id, got(best) + 1);
    short--;
  }
  for (const o of L) {
    const end = Math.min(last, Math.floor((o.due - 1) / DAY));
    if (end < c.day) continue; // overdue (its due before today): no window is opened for it, it waits to be pressed (VB-2088)
    Obligations.setLevy(st, o.id, {
      window: [c.day, end],
      // the days named still to come stay asked; a torp's called before and not worked stay called (sim/torp: they carry)
      asked: Math.max(got(o), o.named.length, o.source === 'torp' ? Math.min(o.asked, Obligations.left(o)) : 0),
    });
  }
}
on('seasonJudged', 'sim/levies', (st: State, d) => ask(st, d.hh, d.c));
// The morning's work left undone at home (sim/day undone; Kim, 7 Dec: the hands owed are part of the head's planning): the head of
// household hh calls one more day of each torp or debt levy owed it, where every day it called is named and days are left uncalled (a
// summer's capped). A torp's where a day of that work is worth more to it, in days of survival (the task's urgency over VALUE.scale,
// its hours up to a day's), than keeping the day would cost the torp, the day after the notice (costOf, as days of its food); a debt's
// whatever the day costs the debtor, as owed (Kim, 12 Dec 2026: work at risk, the creditor calls them in). Named at the notice.
on('dayUndone', 'sim/levies', (st: State, d) => {
  const c = d.c,
    last = c.day - c.sday + SEASON_DAYS - 1,
    gain = (d.urgency / VALUE.scale) * Math.min(d.hours, OUTER.hours);
  for (const o of Obligations.due(st, hhRef(d.hh.id), 'creditor', 'days') as DaysObligation[]) {
    if ((o.source !== 'torp' && o.source !== 'debt') || (o.asked || 0) > o.named.length) continue;
    const whole = Math.ceil(Obligations.left(o) - 1e-9),
      n = Math.min(whole, c.season === 1 ? summerCap(o) : whole),
      end = Math.min(last, Math.floor((o.due - 1) / DAY));
    if ((o.asked || 0) >= n || end < c.day + OUTER.notice) continue;
    const them = st.households[o.debtor.id];
    if (o.source === 'torp' && !(gain > foodDays(st, them, costOf(st, them, c.day + OUTER.notice)))) continue;
    if (o.source === 'torp') {
      VB.count.torpCalled++;
    } else {
      VB.count.debtCalled++;
    }
    Obligations.setLevy(st, o.id, { window: [c.day, end], asked: (o.asked || 0) + 1 });
  }
});
VB.counter(
  'torpCalled',
  "Torp days called one at a time by the home farm's morning, for work its hands leave undone (sim/levies)",
);
VB.counter(
  'debtCalled',
  "Debt days called one at a time by the creditor's morning, for work its hands leave undone (sim/levies; Kim, 12 Dec 2026)",
);
// A head's project taken (sim/projectmenu, Kim 6 Dec): its household's torp days still uncalled are called at once, to the season's end.
on('headTookProject', 'sim/levies', (st: State, d) => {
  const c = cal(st.t),
    cap = (o: DaysObligation) => (c.season === 1 ? summerCap(o) : Infinity),
    last = c.day - c.sday + SEASON_DAYS - 1;
  for (const o of Obligations.due(st, hhRef(d.hh.id), 'creditor', 'days') as DaysObligation[]) {
    if (o.source !== 'torp') continue;
    const end = Math.min(last, Math.floor((o.due - 1) / DAY));
    if (end < c.day) continue;
    Obligations.setLevy(st, o.id, {
      window: [c.day, end],
      asked: Math.min(cap(o), Math.ceil(Obligations.left(o) - 1e-9)),
    });
  }
});
VB.counter(
  'leviesWeighed',
  'Tasks of a household weighed for the windowed work a day named would displace (sim/levies, VB-1767)',
);
// ---- naming: the levied head's rule, or the verb name ----
// What naming day d displaces of household hh's windowed work, by its head's reckoning: for each open task whose window (sim/windows
// windowEnd) is still open on d, the hours of it left past what the household's hands can do from d to the window's end less the day's.
function displaced(
  st: State,
  hh: Household,
  c: Cal,
  d: number,
  cap: number,
  by?: (kind: string, hours: number) => void,
) {
  const dy = c.season * SEASON_DAYS + c.sday + (d - c.day);
  let n = 0;
  for (const j of st.jobsBy.get(`household:${hh.id}`) || []) {
    VB.count.leviesWeighed++;
    const e = windowEnd(st, j, c);
    if (e === null || e < dy || !isOpen(st, j)) continue;
    const left = Math.max(0, (j.hours ?? KINDS[j.kind].hours ?? 0) - (j.done || 0));
    const x = Math.min(OUTER.hours, Math.max(0, left - (cap * (e - dy + 1) - OUTER.hours)));
    if (by && x > 0) by(j.kind, x); // the harness's tally (tools/q10.js), by the kind of task displaced
    n += x;
  }
  return n;
}
// The hours a day of hh's adults: each one's levy in force (the head pair the working day).
const capOf = (st: State, hh: Household, D: number) =>
  hh.members.reduce((s, id: number) => s + (able(st, hh, id) ? (levyOf(st, id, D) ?? WORK[1] - WORK[0]) : 0), 0);
// The adult of hh to send on day d: the one whose levy leaves least undone, the lowest levy that day (the head pair's the working day).
function adultFor(st: State, hh: Household, d: number | undefined) {
  let best = null,
    bh = Infinity;
  for (const id of hh.members) {
    if (!able(st, hh, id) || (d !== undefined && restDays(st, id).includes(d))) continue;
    const h = levyOf(st, id, d) ?? WORK[1] - WORK[0];
    if (h < bh) [best, bh] = [id, h];
  }
  return best;
}
// The days of levy o's window still to name, by the default author of whoever names them: the levied's, each the day that displaces
// least of its windowed work and of the hours its faith claims (the earliest of equals), never a day another adult of its household is
// named for; the levier's, the earliest days at the notice, the one sent picked on the day. SWITCH.calendar (tools/q10.js only, off by
// default): the levied's days are put on the calendar's days instead, the first days of the window after the notice, nobody's choice (no
// pawn named: the one sent is picked on the day).
const SWITCH = { calendar: false };
function nameDays(st: State, o: DaysObligation, D: number) {
  const hh = st.households[o.debtor.id];
  if (!hh || hh.dissolved || o.terms.names === 'together' || !o.window) return; // one date for all: the alderman's (VB-1768)
  const byLevier = o.terms.names === 'levier',
    actor = byLevier ? agentOf(st, o.creditor) : hh.holder,
    from = Math.max(D + o.terms.notice, o.window[0]),
    to = o.window[1];
  if (actor === null || actor === undefined || from > to) return;
  const taken = new Set();
  for (const x of Obligations.due(st, hhRef(hh.id), 'debtor', 'days')) for (const e of x.named) taken.add(e.day);
  const c = cal(st.t),
    onCalendar = SWITCH.calendar && !byLevier,
    cap = byLevier || onCalendar ? 0 : capOf(st, hh, D),
    holy = new Map(byLevier ? [] : Holy.claims(st, hh, seasonKey(c), D, (p) => handsNow(st, p)));
  for (let k = unnamed(st, o); k > 0; k--) {
    let day = null,
      least = Infinity;
    for (let d = from; d <= to; d++) {
      if (taken.has(d)) continue;
      const x = byLevier || onCalendar ? 0 : displaced(st, hh, c, d, cap) + (holy.get(d) ?? 0);
      if (x < least - 1e-9) [day, least] = [d, x];
      if (byLevier || onCalendar || least <= 0) break;
    }
    if (day === null) return;
    const pawn = byLevier || onCalendar ? null : adultFor(st, hh, day);
    if (issue(st, { actor, verb: 'name', target: o.id, args: { day, pawn }, source: 'planner' }) !== true) return;
    taken.add(day);
  }
}
// Why `actor` cannot name day args.day of levy id (for args.pawn, or null: picked on the day), or null; with args.from, a day named
// moved to another (the ladder's second rung, VB-1769).
function nameWhy(st: State, actor: number, id: number, a: VerbArgs['name']) {
  const o = st.obligations && (st.obligations[id] as DaysObligation);
  if (!o || o.kind !== 'days' || !Obligations.isLive(o)) return `there are no days owed under ${id}`;
  if (!o.window) return 'no day of it is asked yet';
  const hh = st.households[o.debtor.id];
  if (o.terms.names === 'together') return 'its day is the one date for all';
  const who = o.terms.names === 'levier' ? agentOf(st, o.creditor) : hh ? hh.holder : null;
  if (who === null || who !== actor)
    return `its days are named by the ${o.terms.names === 'levier' ? 'levier' : 'levied head'}`;
  const day = a && a.day;
  if (!Number.isInteger(day)) return 'a day is named by its game day';
  if (day < today(st) + o.terms.notice) return `a day is named at least ${o.terms.notice} days ahead`;
  if (day < o.window[0] || day > o.window[1]) return "the day is outside the levy's window";
  const from = a.from;
  if (from !== undefined && !o.named.some((e) => e.day === from)) return 'no adult is named for the day it moves from';
  if (from === undefined && !(unnamed(st, o) > 0)) return 'every day asked is named already';
  if (o.named.some((e) => e.day === day)) return 'an adult is named for that day of this levy already';
  if (a.pawn !== null && a.pawn !== undefined && !able(st, hh, a.pawn)) return 'no adult of that household can come';
  return null;
}
VB.counter(
  'daysNamed',
  "Days of an outer levy named, by the levied head's rule, the verb name or the levier (sim/levies, VB-1767)",
);
register('name', {
  name: 'Name a day',
  does: 'Name the day a levy is worked.',
  check: (st: State, c) => nameWhy(st, c.actor, c.target, c.args),
  run: (st: State, c) => {
    const o = levyAt(st, c.target),
      day = c.args.day,
      rest = o.named.filter((e) => e.day !== c.args.from);
    Obligations.setLevy(st, o.id, {
      named: [
        ...rest.filter((e) => e.day < day),
        { day, pawn: c.args.pawn ?? null },
        ...rest.filter((e) => e.day > day),
      ],
    });
    VB.count.daysNamed++;
  },
});
// Whether the levied head of levy o names its own days now: its default author does, unless the head is on its own commands, whose
// days are named by the default author only once the window has no more days left than the days unnamed and the notice.
function namesNow(st: State, o: DaysObligation, D: number) {
  if (o.terms.names !== 'levied' || SWITCH.calendar) return true;
  if (!o.window) return false; // never: only a levy asked has days to name
  const hh = st.households[o.debtor.id],
    head = hh ? hh.holder : null;
  return head === null || !unplanned(st, head) || o.window[1] - D + 1 <= unnamed(st, o) + o.terms.notice;
}
// The pawn of household hh sent on day named e of levy o, once its head's ladder has answered (keepDay), or null: the one named, or
// where it cannot come and the terms allow (or none was named), another adult; none where nobody can (the day stays owed).
function sentOf(st: State, o: DaysObligation, e: Named, by: OnDuty) {
  const hh = st.households[o.debtor.id];
  if (!hh || hh.dissolved) return null;
  const ok = (id: number) => comes(st, hh, id, by);
  if (e.pawn !== null && ok(e.pawn)) return e.pawn;
  if (e.pawn !== null && !o.terms.substitute) return null;
  // one that rests today only where no other can: a day owed goes before a rest, which is then called off (step)
  return hh.members.find((id) => ok(id) && !restsToday(st, id)) ?? hh.members.find(ok) ?? null;
}
// ---- the ladder before a breach (VB-1769; design.md, Outer levies, The terms, the ladder and the breach) ----
// An adult of hh who can come today: able, not ill, at home (not away), not on another levy's duty today.
const comes = (st: State, hh: Household, id: number, by: OnDuty) =>
  able(st, hh, id) && !st.pawns[id].ill && !!st.agents[id] && st.agents[id].away === undefined && !(by && by[id]);
VB.counter(
  'outerCost',
  "A levied head's reckoning of what keeping a day of an outer levy costs, K (sim/levies costOf, VB-1769)",
);
// K: what keeping day d of an outer levy costs household hh with adult id sent (null: any adult, a whole day), in rations, by its
// head's reckoning, as its demand reckons work at risk (sim/day atRisk): for each open task whose window (sim/windows windowEnd) is still
// open on d, the hours the day takes from it past what the household's levied hours to the window's end less the day's cover, times
// its yield over its hours left (a field's crop, sim/estimate fieldYield; a task due today, a ration a member); weighed by
// OUTER.hunger below its floor. The hours the day takes: the day's, at most the adult's own levy that day.
function costOf(st: State, hh: Household, d: number, id: number | null = null) {
  VB.count.outerCost++;
  const c = cal(st.t),
    dy = c.season * SEASON_DAYS + c.sday + (d - c.day),
    own = id === null ? null : (levyOf(st, id, d) ?? WORK[1] - WORK[0]),
    taken = own === null ? OUTER.hours : Math.min(OUTER.hours, own),
    cap = capOf(st, hh, d);
  let K = 0;
  for (const j of st.jobsBy.get(`household:${hh.id}`) || []) {
    VB.count.leviesWeighed++;
    const e = windowEnd(st, j, c);
    if (e === null || e < dy || !isOpen(st, j)) continue;
    const left = Math.max(0, (j.hours ?? KINDS[j.kind].hours ?? 0) - (j.done || 0)),
      x = Math.min(taken, Math.max(0, left - (cap * (e - dy + 1) - taken)));
    if (!(x > 0) || !(left > 0)) continue;
    const R = j.field && CROPS[j.field.crop] ? fieldYield(j.field.crop) : 0;
    K += (R * x) / left;
  }
  return Stores.grainOf(hh) < floorOf(st, hh) ? K * OUTER.hunger : K;
}
// B: what levy o does to those who breach it, in rations: the day's worth booked as goodwill to its levier's agent, weighed by
// OUTER.breach (the goodwill, and the opinion that follows); a debt's day also stays owed, its worth again.
// No other kind of breach is built (sim/days TERMS onBreach, which nothing reads yet).
// n: the adults named for the day, a together lot's all, each a day owed (Kim, 26 Dec 2026: as dear as not coming, missedDay).
const breachCost = (o: DaysObligation, n = 1) =>
  n * (OUTER.worth * OUTER.breach + (o.source === 'debt' ? OUTER.worth : 0));
// K where nobody can be sent: the day cannot be kept at any cost short of the levier's own answer.
const CANNOT = 1e6;
// W: the day's worth to the levier of o on day d, by its agent's reckoning: the keep's, the work at risk a day's hands would save his
// household's own plan (costOf, on his household); a routine's, a debt's, a patron's, a due's, the day's worth (a routine's lots
// weighed against its work left wait for VB-1768).
function worthTo(st: State, o: DaysObligation, d: number) {
  if (o.source === 'keep' && o.creditor.type === 'household') {
    const cr = st.households[o.creditor.id];
    return cr && !cr.dissolved ? costOf(st, cr, d) : 0;
  }
  return OUTER.worth;
}
// The agent of levy o's levier grants an ask for a day (a release, or its transfer) by need and opinion: when K × (1 + its opinion of
// the asker's head) > W + the goodwill that head already owes it; the same rule lets a breach be forgiven (the agent's planning day).
function grants(st: State, o: DaysObligation, agent: number | null | undefined, head: number, K: number, d: number) {
  if (agent === null || agent === undefined || !st.pawns[agent] || !st.pawns[agent].alive) return false;
  const G = Math.max(0, balance(st, agent, head));
  return K * (1 + opinionOf(st, agent, head)) > worthTo(st, o, d) + G;
}
VB.counter(
  'outerDayJudged',
  'Days of an outer levy come, judged by the levied head before it sends its adult (sim/levies keepDay, VB-1769)',
);
VB.counter(
  'ladderTried',
  'Days of an outer levy whose keeping cost passed its worth, the ladder tried (sim/levies keepDay, VB-1769)',
);
VB.counter(
  'releaseAsked',
  "Asks for the release of an outer levy's day made by the levied head's rule (sim/levies, VB-1769)",
);
// The levied head's default author, on the day's first step, for the day named e of levy o: where the one named can come and keeping
// the day costs no more than its worth, it is kept; else the ladder, each rung by the verbs and their checks: (1) substitute the adult
// whose K is least, where it is below the day's worth; (2) name another day of the window whose K is below it; (3) ask the levier's
// agent for a release; (4) commute, where the terms give a rate, K passes it and the household holds it above its floor; (5) breach,
// when K > B; else the day is kept as named. A head on its own commands had the decision point `keep` before the day.
function keepDay(st: State, o: DaysObligation, e: Named, by: OnDuty) {
  const hh = st.households[o.debtor.id];
  if (!hh || hh.dissolved) return;
  const D = e.day,
    head = hh.holder,
    W = OUTER.worth,
    first = e.pawn !== null ? e.pawn : hh.members.find((id: number) => comes(st, hh, id, by));
  VB.count.outerDayJudged++;
  let K = first !== undefined && first !== null && comes(st, hh, first, by) ? costOf(st, hh, D, first) : CANNOT;
  if (K <= W || head === null || !st.pawns[head] || !st.pawns[head].alive) return;
  VB.count.ladderTried++;
  const act = <V extends Verb>(verb: V, args: VerbArgs[V], target = o.id) =>
    issue(st, { actor: head, verb, target, args: { day: D, ...args }, source: 'planner' } as Command) === true;
  const still = () => o.named.some((x) => x.day === D);
  // (1) another adult
  if (o.terms.substitute) {
    let best = null,
      bk = Infinity;
    for (const id of hh.members) {
      if (id === first || !comes(st, hh, id, by)) continue;
      const k = costOf(st, hh, D, id);
      if (k < bk) [best, bk] = [id, k];
    }
    if (best !== null && bk < W && act('substitute', { pawn: best })) return;
    if (best !== null && K === CANNOT) K = bk; // what keeping it costs is then what sending the next adult costs
  }
  // (2) another day, where the levied names and the notice allows: the first whose K is below the day's worth
  if (o.terms.names === 'levied' && o.window) {
    const taken = new Set();
    for (const x of Obligations.due(st, hhRef(hh.id), 'debtor', 'days')) for (const y of x.named) taken.add(y.day);
    for (let d = Math.max(D + o.terms.notice, o.window[0]); d <= o.window[1]; d++) {
      if (taken.has(d)) continue;
      const id = adultFor(st, hh, d);
      if (id === null) break;
      if (costOf(st, hh, d, id) < W) {
        if (act('name', { day: d, pawn: id, from: D })) return;
        break;
      }
    }
  }
  // (3) a release asked of the levier's agent, its reckoning carried with the ask
  const agent = agentOf(st, o.creditor);
  if (agent !== null && agent !== undefined && agent !== head && st.pawns[agent] && st.pawns[agent].alive) {
    VB.count.releaseAsked++;
    act('ask', { basis: 'release', wants: { levy: o.id, day: D, K } }, agent);
    if (!still()) return;
  }
  // (4) commuted at the terms' rate, from the store above its floor
  if (paysRate(st, hh, o, K) && act('commute', {})) return;
  // (5) breached, when keeping it costs more than what the levier does
  const all = dayCost(st, hh, o, D, K);
  if (all > breachCost(o, adultsOn(o, D))) act('breach', { levy: o.id, K: all });
}
// Whether household hh buys off a day of levy o whose keeping costs K: the terms' rate is less, and held above its floor.
function paysRate(st: State, hh: Household, o: DaysObligation, K: number) {
  const rate = o.terms.commute ?? null;
  return rate !== null && K > rate && margin(st, hh, 'pay') >= rate;
}
// The day named `day` of levy o, or null; the days named without it.
const namedOn = (o: DaysObligation, day: number) => o.named.find((e) => e.day === day) || null;
const without = (o: DaysObligation, day: number) => o.named.filter((e) => e.day !== day);
// The adults named for that day: a together lot's, all on its one date (VB-1768); else one.
const adultsOn = (o: DaysObligation, day: number) => o.named.filter((e) => e.day === day).length;
// Why `actor` may not act on day a.day of levy id on the levied side (substitute, commute, breach), or null: only its levied head.
function leviedWhy(st: State, actor: number, id: number, a: { day?: number } | undefined) {
  const o = st.obligations && (st.obligations[id] as DaysObligation);
  if (!o || o.kind !== 'days' || !Obligations.isLive(o)) return `there are no days owed under ${id}`;
  const hh = o.debtor.type === 'household' ? st.households[o.debtor.id] : null;
  if (!hh || hh.dissolved || hh.holder !== actor) return 'only the levied head acts on its days';
  if (!a || typeof a.day !== 'number' || !Number.isInteger(a.day) || !namedOn(o, a.day))
    return 'no adult is named for that day';
  return null;
}
VB.counter(
  'daySubstituted',
  'Days of an outer levy sent another adult through the verb substitute (sim/levies, VB-1769)',
);
// substitute({day, pawn}): another adult sent on a day named, where the terms allow.
register('substitute', {
  name: 'Send another',
  does: 'Send another adult on a day named, where the terms allow.',
  check: (st: State, c) => {
    const why = leviedWhy(st, c.actor, c.target, c.args);
    if (why) return why;
    const o = levyAt(st, c.target),
      hh = st.households[o.debtor.id];
    if (!o.terms.substitute) return 'its terms send the one named, and no other';
    return able(st, hh, c.args.pawn) ? null : 'no adult of that household can come';
  },
  run: (st: State, c) => {
    const o = levyAt(st, c.target);
    Obligations.setLevy(st, o.id, {
      named: o.named.map((e) => (e.day === c.args.day ? { day: e.day, pawn: c.args.pawn } : e)),
    });
    VB.count.daySubstituted++;
  },
});
VB.counter(
  'dayCommuted',
  "Days of an outer levy paid in grain at the terms' rate through the verb commute (sim/levies, VB-1769)",
);
// commute({day}): the day named paid for in goods at the terms' rate, from the household's store to the levier's (a debt's against it).
register('commute', {
  name: 'Pay instead',
  does: "Pay for a day named in goods at the terms' rate.",
  check: (st: State, c) => {
    const why = leviedWhy(st, c.actor, c.target, c.args);
    if (why) return why;
    const o = levyAt(st, c.target),
      rate = o.terms.commute;
    if (rate === null || rate === undefined) return 'its terms take the day, not goods for it';
    const cr = o.creditor.type === 'household' ? st.households[o.creditor.id] : null;
    if (!cr || cr.dissolved) return 'there is no store of the levier to pay into';
    return Stores.grainOf(st.households[o.debtor.id]) >= rate ? null : `the household does not hold ${rate} rations`;
  },
  run: (st: State, c) => {
    const o = levyAt(st, c.target),
      hh = st.households[o.debtor.id],
      n = Math.min(1, Obligations.left(o));
    Obligations.setLevy(st, o.id, { named: without(o, c.args.day) });
    // the rate's rations are the levier's where they lie, set aside at the levied's house and fetched by one of the levier's (sim/gifts
    // setAside, as a loan's repayment is: nothing teleports); the day is booked as paid (not worked) against the levy at once
    setAside(st, hh, st.households[o.creditor.id], o.terms.commute);
    Obligations.fulfil(st, o.id, n, 'commute');
    VB.count.dayCommuted++;
  },
});
// What keeping day `day` of levy o costs household hh with every adult named for it, K being what one costs.
const dayCost = (st: State, hh: Household, o: DaysObligation, day: number, K: number) =>
  K >= CANNOT || adultsOn(o, day) < 2
    ? K
    : o.named.reduce((sum, e) => (e.day === day ? sum + costOf(st, hh, day, e.pawn ?? undefined) : sum), 0);
// The breach of the day named a.day of levy a.levy by its levied head (the verb breach with {levy, day, K}; sim/day's breach of a member's
// own levy is the other): the breach booked at once, the worth of each day it strikes owed by the head to the levier's agent, opinion
// following; a debt's day stays owed (named again), any other's is struck. Told in the record with K and B; the agent answers at its next
// planning day.
function breachWhy(st: State, actor: number, a: BreachArgs) {
  return (
    leviedWhy(st, actor, a.levy, a) || (a.K !== undefined && !(a.K >= 0) ? 'a breach carries its reckoning' : null)
  );
}
// A village's levy breached by household hid's head (Kim, 4 Dec): each other holder of the village thinks less of it, more faintly than
// the alderman (OUTER.others of the memory's weight; the work day's own, sim/workdays stayedAway, is told there).
function thinkLess(st: State, vid: number, hid: number, head: number, agent: number | null | undefined) {
  const v = st.villages[vid];
  if (!v) return;
  for (const fid of v.farmsteads) {
    const g = st.households[st.farmsteads[fid].household ?? -1],
      h = g && !g.dissolved && g.id !== hid ? g.holder : null;
    if (h !== null && h !== agent && st.pawns[h] && st.pawns[h].alive)
      remember(st, h, head, 'keptBack', OUTER.others * SOCIAL.memories.keptBack.v);
  }
}
VB.counter('dayBreached', 'Days of an outer levy breached by the levied head (sim/levies breach, VB-1769)');
function breach(st: State, actor: number, a: BreachArgs) {
  const o = levyAt(st, a.levy),
    hh = st.households[o.debtor.id],
    agent = agentOf(st, o.creditor),
    n = adultsOn(o, a.day),
    K = Math.min(CANNOT, a.K ?? dayCost(st, hh, o, a.day, costOf(st, hh, a.day))),
    B = breachCost(o, n);
  Obligations.setLevy(st, o.id, { named: without(o, a.day) });
  VB.count.dayBreached++;
  if (o.source !== 'debt') Obligations.lapse(st, o.id, 'breached', Math.min(n, Obligations.left(o)));
  const live =
    Obligations.isLive(o) && agent !== null && agent !== undefined && agent !== actor && st.pawns[agent].alive;
  if (agent !== null && agent !== undefined && agent !== actor && st.pawns[agent].alive) {
    bookGoodwill(st, agent, actor, OUTER.worth * n);
    remember(st, agent, actor, 'keptBack'); // its agent thinks less of the head (Kim, 4 Dec), felt by honour
  }
  if (o.creditor.type === 'village') thinkLess(st, o.creditor.id, hh.id, actor, agent);
  if (live)
    Obligations.setLevy(st, o.id, {
      breaches: [...o.breaches, { day: a.day, K, by: actor, ...(n > 1 ? { n } : null) }],
    });
  if (hh.farmstead !== null) {
    const f = st.farmsteads[hh.farmstead],
      to = agent !== null && agent !== undefined && agent !== actor ? ` to ${fullName(st.pawns[agent])}` : '';
    log(
      st,
      `${fullName(st.pawns[actor])} of ${f.name} kept back the day of ${o.source} owed${to}: keeping it would have cost ` +
        `${r1(K)} rations, the breach ${B}${o.source === 'debt' ? '; the day is still owed' : ''}.`,
      { kind: 'levyBreached', pawn: actor, ...atFarm(f) },
    );
  }
}
// Why `actor` may not act for the levier of levy id (release, transfer, forgive), or null: only its agent.
function levierWhy(st: State, actor: number, id: number) {
  const o = st.obligations && (st.obligations[id] as DaysObligation);
  if (!o || o.kind !== 'days' || !Obligations.isLive(o)) return `there are no days owed under ${id}`;
  return agentOf(st, o.creditor) === actor ? null : 'only the one who acts for the levier answers for its days';
}
VB.counter(
  'dayReleased',
  "Days of an outer levy struck by its levier's agent through the verb release (sim/levies, VB-1769)",
);
// release({day} or {days}): the levier's agent strikes a day named, or n days of what is left (a levy about to lapse, let go).
register('release', {
  name: 'Release',
  does: "The levier's agent strikes a day named, or days left.",
  check: (st: State, c) => {
    const why = levierWhy(st, c.actor, c.target);
    if (why) return why;
    const o = levyAt(st, c.target),
      a = c.args || {};
    if (Number.isInteger(a.day)) return namedOn(o, a.day) ? null : 'no adult is named for that day';
    return a.days > 0 && a.days <= Obligations.left(o) + 1e-9 ? null : 'a release names a day or the days let go';
  },
  run: (st: State, c) => {
    const o = levyAt(st, c.target),
      a = c.args;
    const n = Number.isInteger(a.day) ? Math.min(adultsOn(o, a.day), Obligations.left(o)) : a.days;
    if (Number.isInteger(a.day)) Obligations.setLevy(st, o.id, { named: without(o, a.day) });
    Obligations.forgive(st, o.id, c.actor, n);
    VB.count.dayReleased++;
  },
});
VB.counter(
  'dayTransferred',
  "Days of an outer levy lent by its levier's agent to another household (sim/levies transfer, VB-1769)",
);
// transfer({day, to}): the levier's agent lends the day named to household `to` of the levied's village: the day worked there on the
// basis `owed`, a levy of its own of one day (the alderman lends a day of his keep to a household in need), or of a day an adult named.
register('transfer', {
  name: 'Lend a day',
  does: "The levier's agent lends a day named to another household of the village.",
  check: (st: State, c) => {
    const why = levierWhy(st, c.actor, c.target);
    if (why) return why;
    const o = levyAt(st, c.target),
      a = c.args || {},
      to = Number.isInteger(a.to) ? st.households[a.to] : null,
      from = st.households[o.debtor.id];
    if (!Number.isInteger(a.day) || !namedOn(o, a.day)) return 'no adult is named for that day';
    if (
      !to ||
      to.dissolved ||
      !from ||
      to.id === from.id ||
      (o.creditor.type === 'household' && to.id === o.creditor.id)
    )
      return 'a day is lent to another household';
    return from.farmstead !== null &&
      to.farmstead !== null &&
      st.farmsteads[from.farmstead].village === st.farmsteads[to.farmstead].village
      ? null
      : 'a day is lent within the village';
  },
  run: (st: State, c) => {
    const o = levyAt(st, c.target),
      day: number = c.args.day,
      lent = o.named.filter((e) => e.day === day);
    Obligations.setLevy(st, o.id, { named: without(o, day) });
    Obligations.forgive(st, o.id, c.actor, Math.min(lent.length, Obligations.left(o)));
    const id = Obligations.create(st, {
      kind: 'days',
      debtor: o.debtor,
      creditor: hhRef(c.args.to),
      owes: { days: lent.length },
      due: (day + 1) * DAY,
      source: o.source,
      terms: { ...o.terms, carry: false, lent: true },
      window: [day, day],
    });
    const d = st.daysToday;
    if (day === today(st) && d && d.day === day) {
      const hh = st.households[o.debtor.id];
      for (const e of lent) {
        const p =
          e.pawn !== null && comes(st, hh, e.pawn, d.by) ? e.pawn : hh.members.find((x) => comes(st, hh, x, d.by));
        if (p !== undefined && p !== null) Days.seat(st, p, id);
      }
    } else Obligations.setLevy(st, id, { named: lent });
    VB.count.dayTransferred++;
  },
});
VB.counter('breachForgiven', "Breaches forgiven by the levier's agent through the verb forgive (sim/levies, VB-1769)");
// forgive({day}): the levier's agent forgives a breach still to answer: the goodwill it booked is struck (design.md also books the
// day's worth to the agent's credit as a gift, which would undo the striking; VB-1769 strikes it only, a note to design). The day a
// debt still owes stays owed. On a loan defaulted, its creditor's agent forgives the debt (VB-315, sim/enforcement's rule).

register('forgive', {
  name: 'Forgive',
  does: "The levier's agent forgives a day owed, or a creditor a debt.",
  check: (st: State, c) => {
    if (Enforcement.isDebt(st, c.target)) return Enforcement.forgiveWhy(st, c);
    const why = levierWhy(st, c.actor, c.target);
    if (why) return why;
    const o = levyAt(st, c.target);
    return o.breaches.some((b) => b.day === (c.args && c.args.day)) ? null : 'there is no breach of that day to answer';
  },
  run: (st: State, c) => {
    if (Enforcement.isDebt(st, c.target)) return Enforcement.forgiveDebt(st, c);
    const o = levyAt(st, c.target),
      b = o.breaches.find((x) => x.day === c.args.day);
    if (!b) return; // never: the check found the breach
    Obligations.setLevy(st, o.id, { breaches: o.breaches.filter((x) => x !== b) });
    if (st.pawns[b.by].alive && st.pawns[c.actor].alive) bookGoodwill(st, b.by, c.actor, OUTER.worth * (b.n ?? 1));
    VB.count.breachForgiven++;
  },
});
VB.counter('breachAnswered', "Breaches answered by the levier's agent at its planning day (sim/levies, VB-1769)");
// At the levier's agent's planning day (a review of the levier's plan): each breach still to answer forgiven where its release would
// have been granted (grants), else let stand.
VB.reviewStage({
  at: 190,
  owner: 'sim/levies',
  note: "breaches of the levy answered (a village's never: villages do not reach this list)",
  run: (st: State, d) => {
    const H = d.plan.holder;
    if (H.type !== 'household' && H.type !== 'village') return;
    for (const o of Obligations.due(st, toRef(H.type, H.id), 'creditor', 'days')) {
      if (!o.breaches.length) continue;
      const agent = agentOf(st, o.creditor);
      for (const b of o.breaches.slice()) {
        VB.count.breachAnswered++;
        if (
          agent !== null &&
          agent !== undefined &&
          st.pawns[b.by].alive &&
          grants(st, o, agent, b.by, b.K / (b.n ?? 1), b.day)
        )
          issue(st, { actor: agent, verb: 'forgive', target: o.id, args: { day: b.day }, source: 'planner' });
      }
      if (o.breaches.length) Obligations.setLevy(st, o.id, { breaches: [] }); // the rest let stand
    }
  },
});
// ---- the asks of the levied: the bases `release` and `transfer` (sim/offers), answered by the levier's agent ----
// wants {levy, day, K (the asker's reckoning of the day), to (transfer: the household the day is to be worked for)}.
function askCheck(st: State, o: Offer) {
  const w = o.wants,
    L = w && st.obligations && st.obligations[w.levy];
  if (!L || L.kind !== 'days' || !Obligations.isLive(L)) return 'an ask for a day names a levy';
  const hh = L.debtor.type === 'household' ? st.households[L.debtor.id] : null;
  if (!hh || hh.holder !== o.from) return 'only the levied head asks for its days';
  if (agentOf(st, L.creditor) !== o.to) return "the day is asked of its levier's agent";
  if (!Number.isInteger(w.day) || !namedOn(L, w.day)) return 'no adult is named for that day';
  if (!(w.K >= 0)) return 'an ask for a day carries its reckoning';
  if (o.basis === 'transfer' && (!Number.isInteger(w.to) || !st.households[w.to]))
    return 'a transfer names the household';
  return {};
}
VB.counter('releaseGranted', "Asks for an outer levy's day granted, by release or transfer (sim/levies, VB-1769)");
// A grant: by transfer where the basis asks it, or where the agent holds an ask for hands from another household of the village
// (sim/hands); else a release; either booked as the agent's goodwill.
function askSettle(st: State, o: Offer) {
  const L = levyAt(st, o.wants.levy);
  if (!Obligations.isLive(L) || !namedOn(L, o.wants.day)) return 'the day is answered already';
  let to = o.basis === 'transfer' ? o.wants.to : null;
  if (to === null)
    for (const x of st.offers)
      if (x.basis === 'help' && x.household !== L.debtor.id && x.answers.some((a) => a.by === o.to && a.yes === null)) {
        to = x.household;
        break;
      }
  const by = <V extends Verb>(verb: V, args: VerbArgs[V]) =>
    issue(st, {
      actor: M_sim_offers.pawnSide(o.to, 'release'),
      verb,
      target: L.id,
      args,
      source: 'planner',
    } as Command);
  const r =
    to !== null && by('transfer', { day: o.wants.day, to }) === true ? true : by('release', { day: o.wants.day });
  if (r !== true) return r;
  const from = o.from,
    head = M_sim_offers.pawnSide(o.to, 'release');
  if (st.pawns[from].alive && st.pawns[head].alive) bookGoodwill(st, head, from, OUTER.worth);
  VB.count.releaseGranted++;
  return true;
}
const askWords = (st: State, o: Offer) => {
  const L = levyAt(st, o.wants.levy);
  return `an ask by ${fullName(st.pawns[o.from])} to be let off a day of ${L ? L.source : 'days'} owed`;
};
for (const name of ['release', 'transfer'])
  M_sim_offers.basis(name, {
    asked: name, // by the verb ask (sim/offers)
    books: 'nothing',
    wait: () => 1,
    check: askCheck,
    answers: (st: State, o: Offer) => [{ key: 'agent', by: M_sim_offers.pawnSide(o.to, 'release'), yes: null }],
    weigh: (st: State, o: Offer) =>
      grants(st, levyAt(st, o.wants.levy), M_sim_offers.pawnSide(o.to, 'release'), o.from, o.wants.K, o.wants.day),
    settle: askSettle,
    what: askWords,
  });
VB.counter('debtRelaid', "A debt's days left at its year's end laid again as a new year's levy (sim/levies, VB-1769)");
// ---- a debt's days unworked (design.md, A debt's days unworked; Remedies) ----
// On the last day of a debt's year (its due before the next day's first step; the morning after, where a day of it was named for that
// day), its days left are not struck by a breach: what remains is laid as a new year's `debt` levy by the creditor's agent, unless,
// under "labour, then land", the debt left is half a field's worth: then its case is heard at the next meeting, where a field passes
// (sim/enforcement, VB-316).
function relay(st: State, o: DaysObligation) {
  const n = Obligations.left(o),
    agent = agentOf(st, o.creditor),
    debtor = o.debtor.type === 'household' ? st.households[o.debtor.id] : null;
  if (!Obligations.isLive(o) || !(n > 1e-9) || agent === null || agent === undefined || !debtor || debtor.dissolved)
    return;
  // under "labour, then land" a debt left of half a field's worth goes to the next meeting instead (sim/enforcement, VB-316)
  const d = { levy: o, heard: false };
  emit(st, 'debtUnworked', d);
  if (d.heard) {
    Obligations.lapse(st, o.id, 'what was left goes to the meeting, where land is taken');
    return;
  }
  const again: { debtor: any; creditor: any; days: number; due: number; source?: string; debt?: number } = {
    debtor: o.debtor,
    creditor: o.creditor,
    days: n,
    due: o.due + YEAR_DAYS * DAY,
    ...(o.debt !== undefined ? { debt: o.debt } : {}), // still the same debt's days: worked, they pay it down (sim/enforcement)
  };
  again.source = 'debt';
  const laid =
    issue(st, {
      actor: agent,
      verb: 'levy',
      args: again,
      source: 'planner',
    }) === true;
  if (!laid) return;
  VB.count.debtRelaid++;
  Obligations.lapse(st, o.id, 'what was left is laid again as a new year of days owed');
}
// A household that did not work a day named of a routine (VB-1768; design.md, What a levier does) breaches it: the day's worth booked as
// goodwill its head owes the levier's agent, opinion following, the day struck and told in the record with its reason (`why`). The
// rule's own missing (sim/workdays judge, the day past below), beside the head's judgement before the day (keepDay, breach).
function missedDay(st: State, o: DaysObligation, day: number, why: string, n = 1) {
  const hh = st.households[o.debtor.id],
    head = hh ? hh.holder : null,
    agent = agentOf(st, o.creditor);
  if (!Obligations.isLive(o) || !hh || head === null || !st.pawns[head].alive) return false;
  VB.count.dayBreached++;
  Obligations.lapse(st, o.id, 'breached', Math.min(n, Obligations.left(o)));
  const by = agent !== null && agent !== undefined && agent !== head && st.pawns[agent].alive ? agent : null;
  if (by !== null) bookGoodwill(st, by, head, OUTER.worth * n);
  if (hh.farmstead !== null) {
    const f = st.farmsteads[hh.farmstead];
    log(
      st,
      `${fullName(st.pawns[head])} of ${f.name} owes ${by !== null ? fullName(st.pawns[by]) : 'the village'} for ` +
        `${n === 1 ? 'a day' : `${n} days`} of the village's work not done: ${why}.`,
      { kind: 'levyBreached', pawn: head, ...atFarm(f) },
    );
  }
  return true;
}
VB.counter(
  'routineMissed',
  "Days of a routine's levy on duty weighed at the day's turn for work not done (sim/levies step, VB-1768)",
);
// The routine's days on duty of the day past d (a work day's are judged at its end, sim/workdays): one on duty that worked none of
// its hours while the village's tasks stood breached it; where the village had none to give, its day is released by the alderman.
function dayPast(st: State, d: DaysToday) {
  for (const [id, e] of Object.entries(d.by)) {
    const o = levyAt(st, e[0]);
    VB.count.routineMissed++;
    if (o.source !== 'routine' || e[1] > 1e-9 || !Obligations.isLive(o) || o.terms.names === 'together') continue;
    let work = false;
    for (const j of st.jobsBy.get(`village:${o.creditor.id}`) || []) if (isOpen(st, j)) work = true;
    const agent = agentOf(st, o.creditor);
    if (work) missedDay(st, o, d.day, `${fullName(st.pawns[+id])} was named and did not come`);
    else if (agent !== null && agent !== undefined && st.pawns[agent] && st.pawns[agent].alive)
      issue(st, {
        actor: agent,
        verb: 'release',
        target: o.id,
        args: { days: Math.min(1, Obligations.left(o)) },
        source: 'planner',
      });
  }
}
VB.counter(
  'leviesLooked',
  "Outer levies read at a day's first step, through the obligations' due-queue (sim/levies step, VB-1767)",
);
// A day's first step, through the due-queue's outer levies (Rules for cost, 4): the days named for today come on duty (those of
// days past are over: what was not worked stays owed and is named again); the days still unnamed are named. Then those who have
// given their hours are told so (`dayGiven`): their working day is over, and sim/agents' rule for it (a load in hand carried to the
// levier's store first, then home) is theirs; nobody is sent home here (VB-1749).
function step(st: State) {
  const D = today(st);
  let d = st.daysToday;
  if (!d || d.day !== D) {
    const ended = (d && d.ends) || [];
    if (d) dayPast(st, d);
    for (const id of ended) relay(st, levyAt(st, id)); // its last day worked or not, what is left
    d = Days.begin(st, D);
    for (const id of (st.obligationsDue || []).slice()) {
      const o = (st.obligations || [])[id]; // a due id names a record
      if (o.kind !== 'days') continue;
      VB.count.leviesLooked++;
      // a debt's last day: relaid unless it is a day lent (transfer), or, where a day of it is named for today, tomorrow morning (its
      // hours are booked as they are worked)
      if (o.source === 'debt' && !o.terms.lent && o.due <= (D + 1) * DAY) {
        if (o.named.some((e) => e.day === D)) Days.endsToday(st, o.id);
        else relay(st, o);
        if (!Obligations.isLive(o)) continue;
      }
      if (o.named.length && o.named[0].day === D) keepDay(st, o, o.named[0], d.by);
      while (o.named.length && o.named[0].day <= D) {
        const e = o.named[0];
        Obligations.setLevy(st, o.id, { named: o.named.slice(1) });
        const pawn = e.day === D ? sentOf(st, o, e, d.by) : null;
        if (pawn === null) continue;
        if (restsToday(st, pawn)) setRest(st, pawn, D, false);
        Days.seat(st, pawn, o.id);
      }
      if (o.window && D <= o.window[1] && unnamed(st, o) > 0 && namesNow(st, o, D)) nameDays(st, o, D);
    }
  }
  for (const [id, e] of Object.entries(d.by))
    if (e[1] >= OUTER.hours - 1e-9 && !e[2]) {
      // a load on the road is brought in first, by the rule for a load in hand: the day is given once it is in (VB-1548)
      const ag = st.agents[+id];
      if (ag && Hand.held(ag) > 0 && ag.job) continue;
      Days.markGiven(st, +id);
      emit(st, 'dayGiven', { pawn: +id });
    }
}
// ---- the routines' levies (VB-1768; design.md section 9, Outer levies: Lots) ----
// @state plan.lotsAt (a village's): the season (year * 4 + season) its routines' lots were last laid, absent before; plan.lotsHad:
//   {season: {household id: days}}, the routine lots of each season laid so far (this one and the next: a work day called ahead);
//   plan.lotsOf: the routines given lots this season; plan.routineLeft: {by (plan.routinesBy and routinesYear: the routines' setting it
//   counts since), days: {routine: days}}, the work they left undone at their windows' ends, which the next meeting hears and weighs
//   (sim/meetings, sim/routines chooseRoutines). Written only here.
// The hours left of routine k's tasks in village v, by the estimate of its alderman `a` (sim/estimate, his skill) or, with none,
// their hours as posted.
const estOf = (e: { mid: number; work: number }) => (Number.isFinite(e.mid) ? e.mid : e.work);
VB.counter(
  'routineWeighed',
  "Village tasks weighed for a routine's hours left, at its lots and at its work done (sim/routines, VB-1768)",
);
function hoursLeft(st: State, v: Village, k: string | number, a: number | null) {
  const R = VILLAGE_ROUTINES[k];
  if (R.left) return R.left(st, v);
  let h = 0;
  for (const j of st.jobsBy.get(`village:${v.id}`) || []) {
    VB.count.routineWeighed++;
    if (Routines.owns(R, j))
      h += a === null ? Math.max(0, (j.hours || 0) - (j.done || 0)) : estOf(estimate(st, a, j, [a]));
  }
  return h;
}
// The routine lots of season `at` laid so far, by household.
function hadIn(plan: VillagePlan, at: number) {
  if (!plan.lotsHad) plan.lotsHad = {};
  return (plan.lotsHad[at] = plan.lotsHad[at] || {});
}
// The alderman `a` lays routine k's D days on village v's households, by its custom of lots, at most OUTER.lotMax a household in the
// season of the window ([first, last] game day); `together`: one date for all, the window's one day. Each lot is a levy (the verb
// levy) whose `why` is the routine's year step. Returns the days no household could take.
function layLots(st: State, v: Village, a: number, k: string, D: number, window: [number, number], together: boolean) {
  const plan = st.plans.villages.get(v.id),
    at = Math.floor(window[0] / SEASON_DAYS),
    had = plan ? hadIn(plan, at) : {},
    s = st.cenv && st.cenv.settlements[v.id],
    rule = Customs.lotsRule(st, v.id), // the village's custom: its meeting's choice, else its culture's (VB-1770)
    [lots, rest] = split(st, v.id, D, rule, (id: number) => OUTER.lotMax - (had[id] || 0)),
    step = Routines.stepOf(plan, k),
    why = step ? { step: step.id, of: `village:${v.id}` } : null;
  for (const [id, n] of lots) {
    const args = {
      debtor: { type: 'household', id },
      creditor: { type: 'village', id: v.id },
      source: 'routine',
      days: n,
      window,
      why,
      ...(together ? { terms: { names: 'together' } } : {}),
    };
    if (issue(st, { actor: a, verb: 'levy', args, source: 'planner' }) === true) had[id] = (had[id] || 0) + n;
  }
  return rest;
}
// A village's first review in a season, its alderman `a` at home: the work its routines left undone at last season's end is kept for
// the meeting, and each routine not done together is sized and laid in lots for the season: the hours left of its tasks over
// OUTER.hours, rounded up (design.md, Lots). A routine whose tasks are not yet posted at the season's turn (they are posted at the same
// review, after this) is sized at the first review of the season that finds them, its window from that day.
function seasonLots(st: State, plan: VillagePlan, v: Village, a: number) {
  const c = cal(st.t),
    at = Math.floor(c.day / SEASON_DAYS);
  if (plan.lotsAt !== at) turnLots(st, plan, v, a, at);
  const window: [number, number] = [c.day, c.day - c.sday + SEASON_DAYS - 1],
    given = plan.lotsOf ?? (plan.lotsOf = []); // begun by turnLots
  for (const k of Steps.routinesOf(plan)) {
    if (VILLAGE_ROUTINES[k].together || given.includes(k)) continue;
    const D = Math.ceil(hoursLeft(st, v, k, a) / OUTER.hours - 1e-9);
    if (D > 0) {
      given.push(k);
      layLots(st, v, a, k, D, window, false);
    }
  }
}
// The season's turn of a village's lots: the work left by last season's routines kept for the meeting, the season's record begun.
function turnLots(st: State, plan: VillagePlan, v: Village, a: number, at: number) {
  if (plan.lotsAt !== null) {
    const by = plan.routinesBy + plan.routinesYear;
    if (!plan.routineLeft || plan.routineLeft.by !== by) plan.routineLeft = { by, days: {} };
    for (const k of plan.lotsOf || []) {
      const n = Steps.holdsRoutine(plan, k) ? Math.ceil(hoursLeft(st, v, k, a) / OUTER.hours - 1e-9) : 0;
      if (n > 0) plan.routineLeft.days[k] = (plan.routineLeft.days[k] || 0) + n;
    }
  }
  plan.lotsAt = at;
  plan.lotsOf = [];
  const had = plan.lotsHad;
  if (had) for (const s in had) if (+s < at) delete had[s];
}
// At a village's review: a routine whose work is done (no hours of its tasks left) has its lots' days left released by the alderman,
// and those of its households on duty today go home (design.md, Lots).
function releaseDone(st: State, plan: VillagePlan, v: Village, a: number) {
  const L = Obligations.due(st, { type: 'village', id: v.id }, 'creditor', 'days');
  if (!L.length) return;
  const done = new Map();
  for (const o of L) {
    if (o.source !== 'routine' || !o.why || o.terms.names === 'together') continue;
    const s = Steps.find(st, plan, o.why.step),
      k = s && 'what' in s && s.what.routine;
    // a routine no longer set (its step gone) has nothing left to work
    if (k && !done.has(k)) done.set(k, !Steps.holdsRoutine(plan, k) || hoursLeft(st, v, k, a) <= 0);
    if (k && !done.get(k)) continue;
    letGo(st, o, a);
  }
}
// What is left of lot o released by the alderman `a`, and those of its household on duty for it today go home.
function letGo(st: State, o: DaysObligation, a: number) {
  const d = st.daysToday;
  if (d) for (const id in d.by) if (d.by[id][0] === o.id) Days.release(st, +id);
  const n = Obligations.left(o);
  if (n > 1e-9) issue(st, { actor: a, verb: 'release', target: o.id, args: { days: n }, source: 'planner' });
}
// A village's review (VB.reviewStage, body village), its alderman acting: the season's lots of its routines, and those done released.
VB.reviewStage({
  at: 1010,
  owner: 'sim/levies',
  body: ['village'],
  note: "the season's lots of the village's routines laid, and those done released",
  run: (st, { plan, actor }) => {
    if (actor === null || actor === undefined) return;
    const v = st.villages[plan.holder.id];
    seasonLots(st, plan, v, actor);
    releaseDone(st, plan, v, actor);
  },
});
// A work day called (sim/workdays callWorkday): its D days laid in lots on its one date, terms `together`.
on('workdayCalled', 'sim/levies', (st: State, { v, actor, days, day }) =>
  layLots(st, v, actor, 'workdays', days, [day, day], true),
);
// A work day called off (sim/routines editRoutine): its lots, the only ones done together, released.
on('workdayCalledOff', 'sim/levies', (st: State, { v, actor }) => {
  for (const o of Obligations.due(st, { type: 'village', id: v.id }, 'creditor', 'days'))
    if (o.source === 'routine' && o.terms.names === 'together') letGo(st, o, actor);
});
// A household levied for a work day that stayed away (sim/workdays judge): its breach.
on('workdayMissed', 'sim/levies', (st: State, { o, day, why, n }) => missedDay(st, o, day, why, n));
// The levies body party lays and bears (VB-1767), read through the actor view: {lays, bears}, each a copy with its terms.
function leviesOf(st: State, party: PartyRef) {
  const copy = (o: DaysObligation) => ({
    id: o.id,
    source: o.source,
    debtor: { ...o.debtor },
    creditor: { ...o.creditor },
    days: o.owes.days,
    left: Obligations.left(o),
    status: o.status,
    due: o.due,
    window: o.window && o.window.slice(),
    asked: o.asked,
    terms: { ...o.terms },
    named: o.named.map((e) => ({ ...e })),
    worked: o.worked,
  });
  return {
    lays: Obligations.due(st, party, 'creditor', 'days').map(copy),
    bears: Obligations.due(st, party, 'debtor', 'days').map(copy),
  };
}
const X_PAGE = ['levyOf', 'hours'] as const;
export {
  pressed,
  thinkLess,
  X_PAGE as PAGE,
  step,
  SWITCH,
  displaced,
  capOf,
  OUTER,
  TERMS,
  leviesOf,
  lotsOf,
  split,
  costOf,
  keepDay,
  unnamed,
  breachCost,
  breach,
  breachWhy,
  comes,
  rowOf,
  levyOf,
  levied,
  budget,
  owedByWeek,
  capacity,
  fitsLess,
  PARTS,
  hours,
  tallyOf,
  leftToday,
  GIVE,
  DEMAND,
  gives,
  complies,
  takes,
  demands,
  plannedHelp,
  servantYear,
  hourWorth,
};

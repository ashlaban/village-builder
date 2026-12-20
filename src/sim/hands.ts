// @sys sim/hands [agency]: help asked for (VB-470; design.md section 7, Help between households): a head whose estimate says its field work will
import type { Household, Job, State, Offer, OfferSide, Answer, Farmstead } from '../types.ts';
import type { Cal } from './rules.ts';
import * as VB from '../vb.ts';
import { DAY, WORK, SEASON_DAYS, TICKS, MARRIAGE, FIELDS } from './rules.ts';
import { CROPS } from './crops.ts';
import * as Projects from './projects.ts';
import * as Traits from './traits.ts';
import { MATCH, ROLES } from './roles.ts';
import { emit } from './events.ts';
import { issue } from './commands.ts';
import { kinNear, villageOf, age, fullName, unplanned, log, atHousehold, spouseOf } from './records.ts';
import { windowEnd } from './windows.ts';
import { opinionOf, remember } from './relations.ts';
import * as Stores from './stores.ts';
import * as Obligations from './obligations.ts';
import { floorOf } from './hunger.ts';
import { yearlyRations } from './fieldplans.ts';
import * as Offers from './offers.ts';
import { isOpen } from './kinds.ts';
import * as Days from './days.ts';
import { goingHome, onJourney, waiting } from './standing.ts';
import { atLeast } from './ages.ts';
// The data of the events this module emits (sim/events), declared beside their emits (a field's type is the subscribers' contract).
declare module './events.ts' {
  interface EventData {
    helped: { helpers: number[]; household: number; farm: Farmstead | null; hours: number };
  }
}
//   not be done in its window with its own hands asks the heads of its village, nearest kin and best friends first, for hands and hours
//   today: an offer on the basis `help` (VB-690), "two hands for six hours". The head asked answers by kinship, its opinion of the asker
//   and its own day (the hours its allotment gave its members no task; sim/day plan.day.free), and may give fewer hours than asked. A
//   hand lent works the asker's field work on the basis `helper` (sim/eligibility) for its hours, walking there and home, and its tie with
//   each adult helped grows by the hours it gave (VB-106: a gift, nothing owed), and the hours' worth is booked as goodwill to its own
//   credit (sim/relations helped, VB-704).
// @state st.handsToday: absent until the first hand is lent or asked, then {day (game day), asked: [household ids whose head asked
//   today], by: {pawn id: [household helped, hours given, hours worked, 1 once its hours are given or it is sent home, 1 if hired (VB-319),
//   1 if hired for the household's project (paid in grain at the project wage; Kim, 13 Dec 2026)]}}: today's lent
//   hands; a new day's first step closes yesterday's. Written only here.

// The hands lent today (sim/hands, @state st.handsToday): {day (game day), asked: household ids whose head asked today, by: {pawn id:
// [household helped, hours given, hours worked, 1 once its hours are given or it is sent home, 1 if hired (VB-319)]}}.
export interface HandsToday {
  day: number;
  asked: number[];
  by: Record<number, [number, number, number, number, number?, number?]>;
}

const HELP = MATCH.help;
// A pawn's entry of st.handsToday (HandsToday.by), and a help offer as check makes it: its day and the household it asks
type Lent = HandsToday['by'][number];
type HelpOffer = Offer & { day: number; household: number };

// @tunable HANDS: help asked for (VB-470)
// A head short of hands asks at most `asks` households a morning, for at most `most` hands, each for at least `least` hours of the
// working day left; the played head asked answers within `wait` days (else its pawn's judgement answers for it).
// Hired hands (VB-319): a head still short after its asks hires landless adults of its village at most `hires` a morning, for a wage of
// `wage` rations for a day of `day` work hours (less for part of a day, in whole rations, rounded up), paid at the day's end.
const HANDS = { asks: 3, most: 3, least: 2, wait: 0.125, hires: 2, wage: 3, day: 8 };
const today = (st: State) => Math.floor(st.t / DAY);
// The working hours left today, by the clock
const hoursLeft = (st: State) => Math.max(0, WORK[1] - Math.max(WORK[0], st.t - today(st) * DAY));
// A member's working hours of the head's horizon (sim/day dayHours)
const horizon = () => MATCH.day.horizon * (WORK[1] - WORK[0]);
const loans = (st: State): HandsToday | null => {
  const d = st.handsToday;
  return d && d.day === today(st) ? d : null;
};
function todays(st: State): HandsToday {
  let d = loans(st);
  if (!d) {
    if (st.handsToday) close(st);
    d = st.handsToday = { day: today(st), asked: [], by: {} };
  }
  return d;
}
// Whether pawn id is hired today for the project of the household it is lent to (its entry's sixth place)
function forProject(st: State, id: number) {
  const d = loans(st),
    e = d && d.by[id];
  return !!(e && !e[3] && e[5]);
}
// The household pawn id is lent to now, or null: one lookup, for the check of every task.
function on(st: State, id: number) {
  const d = loans(st),
    e = d && d.by[id];
  return e && !e[3] ? e[0] : null;
}
// Whether the pawn id lent today is a hired hand (its entry's fifth place), not a gift
function hired(st: State, id: number) {
  const d = loans(st),
    e = d && d.by[id];
  return !!(e && !e[3] && e[4]);
}
const holderOf = (st: State, id: number | OfferSide) => {
  const p = typeof id === 'number' && Number.isInteger(id) ? st.pawns[id] : null,
    hh = p && p.alive && p.household !== null ? st.households[p.household] : null;
  return hh && !hh.dissolved && hh.holder === id && hh.farmstead !== null ? hh : null;
};
// ---- the asker's window (sim/windows windowEnd) ----
// The working hours from now to the end of day `end` of the year
const hoursTo = (st: State, c: Cal, end: number) =>
  (end - (c.season * SEASON_DAYS + c.sday)) * (WORK[1] - WORK[0]) + hoursLeft(st);
// The hours of help household hh lacks, as its head estimates (VB-476): its windowed tasks, in the order their windows close, against
// the work the hands it has given them in this allotment do in a horizon, kept up to each window's end; the most it falls short by.
// `tasks` is [[job, work left as the head sees it, work given in the horizon]], from the allotment (sim/day allot).
function shortOf(st: State, tasks: [Job, number, number][], c: Cal) {
  const rows = [];
  let supply = 0;
  for (const [j, left, given] of tasks) {
    if (!HELP.kinds.includes(j.kind)) continue;
    const end = windowEnd(st, j, c);
    if (end === null) continue;
    rows.push([end, left]);
    supply += given;
  }
  rows.sort((x, y) => x[0] - y[0]);
  let need = 0,
    short = 0;
  for (const [end, left] of rows) {
    need += left;
    short = Math.max(short, need - (supply * hoursTo(st, c, end)) / horizon());
  }
  return short;
}
// ---- the asked head's day ----
// The members of household hh its head could lend now, with the hours each could give, most first: an adult not retired, at home,
// not played, not on duty or lent today, of a role that does field work; its share of the allotted day given no task (plan.day.free,
// of the horizon) of the working hours left today, in whole hours, at least HANDS.least.
function spareOf(st: State, hh: Household) {
  const plan = st.plans && st.plans.households.get(hh.id), // read as sim/plans planOf, which loads later
    day = plan && plan.day,
    d = loans(st),
    out: [number, number][] = [];
  if (!day || !day.free || Math.floor(day.made / DAY) !== today(st)) return out;
  const left = hoursLeft(st);
  for (const id of hh.members) {
    const f = day.free[id],
      p = st.pawns[id];
    if (!(f > 0) || !p.alive || p.retired || !atLeast(st, p, 'youth') || unplanned(st, id)) continue;
    const prio = ROLES[p.role].prio;
    if (!prio) throw new Error(`role ${p.role} has no priorities (sim/kinds)`);
    if (!HELP.kinds.some((k) => (prio[k] || 0) > 0)) continue; // not one for field work
    if (Days.on(st, id) !== null || (d && d.by[id]) || st.agents[id].away !== undefined) continue;
    const h = Math.floor((Math.min(f, horizon()) / horizon()) * left);
    if (h >= HANDS.least) out.push([id, h]);
  }
  return out.sort((x, y) => y[1] - x[1] || x[0] - y[0]);
}
// Is the head `by` willing to help pawn `asker`: as the round of help weighed it (VB-106), HELP.factor, + HELP.kin for near kin, + its
// opinion of the asker, above nothing
const willing = (st: State, by: number, asker: number) =>
  HELP.factor + (kinNear(st, by).includes(asker) ? HELP.kin : 0) + Offers.answerOpinion(st, by, asker) > 0;
// ---- the basis `help` ----
const askWords = (st: State, o: Offer) => {
  const w = o.wants,
    n = w.hands === 1 ? 'a hand' : `${w.hands} hands`;
  return `an ask of ${n} for ${w.hours} hours by ${fullName(st.pawns[Offers.pawnSide(o.from, 'help')])}`;
};
// Why the ask o may not be made, or its own fields: the asker and the asked are heads of two households of one village; the ask
// wants 1 to HANDS.most hands for HANDS.least hours or more, today, within the working day; the asker's household has field work
// open that help takes (MATCH.help.kinds).
function check(st: State, o: Offer) {
  const A = holderOf(st, o.from),
    B = holderOf(st, o.to);
  if (!A) return 'only the head of a household with a farm asks for hands';
  if (!B || B === A) return 'hands are asked of the head of another household';
  if (
    villageOf(st, st.pawns[Offers.pawnSide(o.from, 'help')]) !== villageOf(st, st.pawns[Offers.pawnSide(o.to, 'help')])
  )
    return 'hands are asked within the village';
  const w = o.wants;
  if (!w || !Number.isInteger(w.hands) || w.hands < 1 || w.hands > HANDS.most)
    return `one asks for 1 to ${HANDS.most} hands`;
  if (!(Number.isFinite(w.hours) && w.hours >= HANDS.least)) return `one asks for ${HANDS.least} hours or more`;
  if (hoursLeft(st) < HANDS.least) return "the day's work is nearly over";
  if (o.due > st.t) return 'hands are asked for today';
  let open = false;
  for (const j of st.jobsBy.get(`household:${A.id}`) || [])
    if (HELP.kinds.includes(j.kind) && isOpen(st, j)) {
      open = true;
      break;
    }
  return open ? { day: today(st), household: A.id } : 'there is no field work to help with';
}
VB.counter('handsLent', 'Hands lent by a head asked for help, a pawn a day (sim/hands, VB-470)');
// A yes: the asked head lends the members it can spare, the most free first, each for the hours asked or what it can give
function settle(st: State, o: HelpOffer) {
  if (o.day !== today(st) || hoursLeft(st) < HANDS.least) return 'the day is over';
  const A = st.households[o.household],
    B = holderOf(st, o.to);
  if (A.dissolved || A.holder !== o.from || !B) return 'a head has changed';
  const spare = spareOf(st, B).slice(0, o.wants.hands);
  if (!spare.length) return `no one at ${st.farmsteads[B.farmstead].name} is free`;
  const d = todays(st);
  for (const [id, h] of spare) {
    d.by[id] = [A.id, Math.min(o.wants.hours, h, hoursLeft(st)), 0, 0];
    VB.count.handsLent++;
    emit(st, 'leftDay', { pawn: id }); // its tasks at home to the others (sim/day; VB-1758)
    // told at once (the ask's news, the hard rule's exemption): one idling stops, and looks for the work at the next step
    const g = st.agents[id];
    if (!g.job && !goingHome(g) && !onJourney(g) && waiting(st, g))
      issue(st, { actor: id, verb: 'idle', args: { until: st.t }, source: 'planner' });
  }
  return true;
}
// A no: one asked who would not is remembered by both (VB-690); one who had no one to spare is not; told only where the player is one
// of the two (an ask refused is everyday work, and the record is history's cost: docs/cost.md)
function refused(st: State, o: HelpOffer, no: Answer) {
  const hid = st.pawns[no.by].household;
  if (hid === null) throw new Error(`pawn ${no.by} refuses an ask but has no household`);
  if (spareOf(st, st.households[hid]).length) {
    if (debt(st, o, no.by))
      Offers.breakFaith(st, o, no.by, (o.wants.hands * o.wants.hours * Days.OUTER.worth) / Days.OUTER.hours);
    const from = Offers.pawnSide(o.from, 'help');
    remember(st, from, no.by, 'refusedUs');
    remember(st, no.by, from, 'refusedThem');
  }
  const me = st.player ? st.player.pawn : null;
  if (me !== null && (me === o.from || me === no.by))
    log(st, `${fullName(st.pawns[no.by])} refused ${askWords(st, o)}.`, {
      kind: 'offerRefused',
      pawn: no.by,
      other: o.from,
      ...atHousehold(st, st.households[o.household]),
    });
}
// Would the head `id`'s no to the ask o of hands break faith (VB-707): it owes the asker the hours' worth (the levy's day rate) and has
// the hands to spare
function debt(st: State, o: Offer, id: number) {
  const w = o.wants,
    B = st.pawns[id] && st.pawns[id].household !== null ? st.households[st.pawns[id].household] : null;
  if (!B || o.to !== id) return false;
  const worth = (w.hands * w.hours * Days.OUTER.worth) / Days.OUTER.hours;
  return Offers.breaks(st, o, id, worth, spareOf(st, B).length > 0);
}
Offers.basis('help', {
  asked: 'hands', // by the verb ask (sim/offers): ask {basis: 'hands', wants: {hands, hours}}
  books: 'nothing',
  wait: () => HANDS.wait,
  check,
  answers: (st: State, o) => [{ key: 'head', by: Offers.pawnSide(o.to, 'help'), yes: null }],
  weigh: (st: State, o) => {
    const to = Offers.pawnSide(o.to, 'help'),
      hid = st.pawns[to].household;
    if (hid === null) throw new Error(`hands are asked of pawn ${to}, who has no household`);
    return (
      spareOf(st, st.households[hid]).length > 0 &&
      (willing(st, to, Offers.pawnSide(o.from, 'help')) || (debt(st, o, to) && Offers.keepsFaith(st, to)))
    );
  },
  breach: (st: State, o, id: number) => debt(st, o, id),
  settle,
  refused,
  what: askWords,
});
// The hours lent to household id today
const lentTo = (d: HandsToday, id: number) => Object.values(d.by).reduce((s, e) => s + (e[0] === id ? e[1] : 0), 0);
VB.counter(
  'handsAsked',
  'Asks for hands made by a head short of hands, at the morning allotment (sim/hands askFor, VB-470)',
);
VB.counter(
  'handsWeighed',
  'Farms of the village read by a head short of hands, to choose whom to ask (sim/hands askFor, VB-470)',
);
// The head of household hh, short of `short` hours of help today (sim/day, at the morning's allotment), asks its village's heads,
// its near kin first, then by its opinion of them, at most HANDS.asks of them, until the hours lent cover it; once a day. The played
// head asks for itself, by the same verb, ask with the basis `hands` (VB-1756). A played head on automatic with nothing queued is
// passed over no more than an unplayed one (VB-1743); with its automatic behaviour off (or a command queued) it asks only by the
// `ask` its controller gives it, never here.
function askFor(st: State, hh: Household, short: number, c: Cal) {
  const h = hh.holder;
  if (h === null || unplanned(st, h) || hoursLeft(st) < HANDS.least) return;
  const d = todays(st);
  if (d.asked.includes(hh.id)) return;
  d.asked.push(hh.id);
  const v = st.villages[st.farmsteads[hh.farmstead].village],
    kin = kinNear(st, h),
    heads = [];
  for (const fid of v.farmsteads) {
    VB.count.handsWeighed++;
    const hid = st.farmsteads[fid].household,
      o = hid === null ? null : st.households[hid];
    if (!o || o === hh || o.dissolved || o.holder === null || !st.pawns[o.holder].alive) continue;
    heads.push([kin.includes(o.holder) ? 1 : 0, opinionOf(st, h, o.holder), o.holder]);
  }
  heads.sort((x, y) => y[0] - x[0] || y[1] - x[1] || x[2] - y[2]);
  const left = hoursLeft(st);
  let rest = short;
  for (let i = 0; i < heads.length && i < HANDS.asks && rest >= HANDS.least; i++) {
    const hands = Math.min(HANDS.most, Math.ceil(rest / left)),
      hours = Math.max(HANDS.least, Math.min(Math.floor(left), Math.ceil(rest / hands))),
      was = lentTo(d, hh.id);
    VB.count.handsAsked++;
    issue(st, {
      actor: h,
      verb: 'ask',
      target: heads[i][2],
      args: { basis: 'hands', wants: { hands, hours } },
      source: 'pawn',
    });
    rest -= lentTo(d, hh.id) - was;
  }
  if (rest >= HANDS.least) hire(st, hh, rest, d);
}
// The wage for h hours worked: HANDS.wage rations a day of HANDS.day hours, whole rations rounded up
const wageFor = (h: number) => (h > 1e-9 ? Math.ceil((h * HANDS.wage) / HANDS.day - 1e-9) : 0);
// ---- hands hired for a project, paid in grain (Kim, 13 Dec 2026: grain buys hours; design 09, Buying food against working the land) ----
// @tunable HIRE (Proposed, 13 Dec 2026): a head whose grain is beyond its floor and `means` years of its household's need (the means to
// marry's measure, as a project's surplus) hires hands for the open step of its own project each morning, at most `most`, from the same
// pool as for field work (the landless and the poor), for the working day left. The wage settles between the two sides' worth of an hour:
// the worker's the customary wage (HANDS.wage for HANDS.day hours: what a hand gives up, the opening ask), the hirer's the food an hour
// of its own land work brings (a barley field's net yield over its hours, as expected); `share` of the way from the first to the second.
const HIRE = Object.freeze({ most: 2, means: MARRIAGE.means, share: 0.5, saveYears: 1, saveAges: [18, 40] });
// A saver (Kim, 13 Dec 2026: who takes the work is above all the unmarried short of the means to marry, the wage into its own store): an
// unmarried adult of HIRE.saveAges, not its household's holder, whose stake is under HIRE.saveYears of food for two adults (a start for a
// household of its own: provisions for new land, a portion to bring to a home).
function saver(st: State, id: number) {
  const p = st.pawns[id];
  if (!p.alive || p.household === null || p.age < HIRE.saveAges[0] || p.age > HIRE.saveAges[1]) return false;
  if (st.households[p.household].holder === id || spouseOf(st, id) !== null) return false;
  return Stores.stakeOf(p) < HIRE.saveYears * 2 * st.ECON.ration.adult * SEASON_DAYS * 4;
}
// The food an hour of land work brings, in rations: a barley field's expected net yield over its hours (plowing, sowing, reaping, threshing)
const landRate = () => {
  const C = CROPS.barley,
    hours = Object.values(C.hours as Record<string, number>).reduce((a, b) => a + b, 0);
  return (FIELDS.expect * C.yield - C.seed) / hours;
};
// The project wage household hh pays for h hours worked, in whole rations rounded up: `share` of the way from the customary wage to the
// food an hour of land work brings, the share its head's ambition (Kim, 13 Dec 2026: an ambitious farmer pays well so that its projects
// get done; 0.5, the middle of the trait, is HIRE.share)
const projectWageFor = (st: State, hh: Household, h: number) => {
  const lo = HANDS.wage / HANDS.day,
    share = hh.holder === null ? HIRE.share : Traits.of(st, hh.holder, 'ambition') * 2 * HIRE.share,
    rate = lo + Math.min(1, share) * Math.max(0, landRate() - lo);
  return h > 1e-9 ? Math.ceil(h * rate - 1e-9) : 0;
};
// The grain household hh holds beyond its floor and HIRE.means years of its need: what it may spend on hands
const spareForHire = (st: State, hh: Household) =>
  Stores.grainOf(hh) - floorOf(st, hh) - HIRE.means * yearlyRations(st, hh);
// Whether household hh has grain to hire hands for a project: beyond its floor and HIRE.means years of need, a season of HIRE.most hands'
// working days at its project wage (sim/projectmenu reads it to begin the heir's farm without idle hands of its own)
const canHire = (st: State, hh: Household) =>
  hh.holder !== null && spareForHire(st, hh) >= projectWageFor(st, hh, WORK[1] - WORK[0]) * HIRE.most * SEASON_DAYS;
VB.counter(
  'handsHiredProject',
  'Hands hired for a household project, paid in grain, a pawn a day (sim/hands hireForProject)',
);
// The head of household hh, at the morning's allotment, hires hands for the open step of its own project (Projects.ownOf) while it has
// grain to spare for their wages (Kim, 13 Dec 2026: grain buys hours), more the more ambitious its head. Not the played head's: it hires
// by its own act (none yet).
function hireForProject(st: State, hh: Household) {
  const h = hh.holder;
  if (h === null || unplanned(st, h) || hh.farmstead === null || hoursLeft(st) < HANDS.least) return;
  const plan = Projects.ownOf(st, hh.id),
    step = plan ? plan.steps[plan.open] : null;
  if (!step) return;
  const d = todays(st),
    left = Math.floor(hoursLeft(st));
  let spare = spareForHire(st, hh);
  if (spare < projectWageFor(st, hh, left)) return;
  const v = st.farmsteads[hh.farmstead].village,
    demand = new Set(st.demand || []),
    pool: [number, number][] = [];
  for (const fid of st.villages[v].farmsteads) {
    const hid = st.farmsteads[fid].household,
      o = hid === null ? null : st.households[hid];
    if (!o || o === hh || o.dissolved) continue;
    const poor = o.farmstead !== null && Stores.grainOf(o) < yearlyRations(st, o);
    for (const [id, hrs] of spareOf(st, o))
      if ((poor || (demand.has(id) && o.holder !== id) || saver(st, id)) && !d.by[id]) pool.push([id, hrs]);
  }
  pool.sort((x, y) => y[1] - x[1] || x[0] - y[0]);
  for (let i = 0, n = 0; i < pool.length && n < HIRE.most; i++) {
    const [id, hrs] = pool[i],
      hours = Math.min(hrs, left);
    if (hours < HANDS.least || spare < projectWageFor(st, hh, hours)) continue;
    d.by[id] = [hh.id, hours, 0, 0, 1, 1];
    spare -= projectWageFor(st, hh, hours);
    n++;
    VB.count.handsHiredProject++;
    emit(st, 'leftDay', { pawn: id });
    const g = st.agents[id];
    if (!g.job && !goingHome(g) && !onJourney(g) && waiting(st, g))
      issue(st, { actor: id, verb: 'idle', args: { until: st.t }, source: 'planner' });
  }
}
VB.counter('handsHired', 'Hands hired by a head still short after its asks, a pawn a day (sim/hands, VB-319)');
// The landless adults (st.demand: grown, with no farm in prospect) of household o's village that its head could hire now, and the adults
// of its poor households (grain below a year's need; Kim, 8 Dec: they work for richer farms for grain), with the hours each can give
// (spareOf: its own day's free hours, after its own work), most first.
function hire(st: State, hh: Household, rest: number, d: HandsToday) {
  // a household below its floor does not hire; nor one that could not pay the wages it asks
  if (Stores.grainOf(hh) < floorOf(st, hh) + wageFor(rest)) return;
  const demand = new Set(st.demand || []),
    v = st.farmsteads[hh.farmstead].village,
    left = hoursLeft(st),
    pool = [];
  for (const fid of st.villages[v].farmsteads) {
    const hid = st.farmsteads[fid].household,
      o = hid === null ? null : st.households[hid];
    if (!o || o === hh || o.dissolved) continue;
    VB.count.handsWeighed++;
    // a poor household (less grain than its year's need) works for others for grain too (Kim, 8 Dec), from its own free hours
    const poor = o.farmstead !== null && Stores.grainOf(o) < yearlyRations(st, o);
    for (const [id, h] of spareOf(st, o)) if (poor || (demand.has(id) && o.holder !== id)) pool.push([id, h]);
  }
  pool.sort((x, y) => y[1] - x[1] || x[0] - y[0]);
  for (let i = 0; i < pool.length && i < HANDS.hires && rest >= HANDS.least; i++) {
    const [id, h] = pool[i],
      hours = Math.min(h, Math.ceil(rest), Math.floor(left));
    if (hours < HANDS.least) continue;
    d.by[id] = [hh.id, hours, 0, 0, 1];
    VB.count.handsHired++;
    rest -= hours;
    emit(st, 'leftDay', { pawn: id });
    const g = st.agents[id];
    if (!g.job && !goingHome(g) && !onJourney(g) && waiting(st, g))
      issue(st, { actor: id, verb: 'idle', args: { until: st.t }, source: 'planner' });
  }
}
VB.counter('wagesHired', 'Rations of wage owed hired hands at the end of a day (sim/hands, VB-319)');
VB.counter('wagesPaidHired', 'Rations of wage paid hired hands at the end of a day (sim/hands, VB-319)');
// The wage of hired pawn id for the h hours it worked for household hh, an obligation of the kind `wage` due at the day's end, paid from
// the household's grain above nothing it cannot spare (what is short stays owed, overdue like a loan), to the pawn's household if it has
// a farm, else to the pawn
function pay(st: State, id: number, hh: Household, h: number, project = false) {
  const n = project ? projectWageFor(st, hh, h) : wageFor(h);
  if (!n) return;
  const p = st.pawns[id],
    oid = Obligations.create(st, {
      kind: 'wage',
      debtor: { type: 'household', id: hh.id },
      creditor: { type: 'pawn', id },
      owes: { rations: n },
      due: st.t,
      every: null,
      enforcer: { type: 'village', id: st.farmsteads[hh.farmstead].village },
    });
  VB.count.wagesHired += n;
  const home = p.household !== null && !st.households[p.household].dissolved ? st.households[p.household] : null,
    give = Math.min(n, Math.max(0, Math.floor(Stores.grainOf(hh))));
  if (give > 0)
    Obligations.fulfil(
      st,
      oid,
      give,
      { kind: 'wage', pawn: id },
      { from: hh, to: home && home.farmstead !== null && !(project && ownWage(st, id)) ? home : p, good: 'grain' },
    );
  VB.count.wagesPaidHired += give;
}
// A project wage goes into the worker's own store (Kim, 13 Dec 2026) unless it is its household's holder or the holder's spouse
const ownWage = (st: State, id: number) => {
  const p = st.pawns[id],
    hh = p.household === null ? null : st.households[p.household];
  return !hh || (hh.holder !== id && (hh.holder === null || spouseOf(st, hh.holder) !== id));
};
// ---- the hands' day ----
// Lent pawn id worked dt hours on a task of the household it helps (sim/work)
function worked(st: State, id: number, dt: number) {
  const d = loans(st),
    e = d && d.by[id];
  if (e && !e[3]) e[2] += dt;
}
// The help of pawn id, entry e, ends: its tie with the adults helped grows by the hours it worked (sim/relations, VB-106)
function ended(st: State, id: number, e: Lent) {
  e[3] = 1;
  if (e[4] && e[2] > 0 && st.pawns[id].alive && !st.households[e[0]].dissolved)
    pay(st, id, st.households[e[0]], e[2], !!e[5]);
  if (!e[4] && e[2] > 0 && st.pawns[id].alive && !st.households[e[0]].dissolved)
    emit(st, 'helped', { helpers: [id], household: e[0], farm: null, hours: e[2] });
}
// Lent pawn id has nothing of the household's it can take (sim/day dutyRound): it goes back to its own day
function release(st: State, id: number) {
  const d = loans(st),
    e = d && d.by[id];
  if (e && !e[3]) ended(st, id, e);
}
// Yesterday's help closes
function close(st: State) {
  const d = st.handsToday;
  if (!d) throw new Error('no hands lent today to close (st.handsToday)');
  for (const [id, e] of Object.entries(d.by)) if (!e[3]) ended(st, +id, e);
  delete st.handsToday;
}
// Each step: a day's help closes with the day; one who has given its hours, or whose working day is over, goes home.
function step(st: State) {
  const d = loans(st);
  if (!d) {
    close(st);
    return;
  }
  const over = hoursLeft(st) <= 0;
  for (const [id, e] of Object.entries(d.by)) {
    // one who has joined the household it was lent to (married in, taken in) is no longer lent: its hours there are its own
    // (Extended checks 19 Dec 2026: populous tiny seed 42, a pawn lent to the household it moved into)
    if (st.pawns[+id].household === e[0]) {
      delete d.by[+id];
      continue;
    }
    if (e[3]) continue;
    // the hours worked so far: those booked, and those of the block under way not yet reckoned (sim/work settles a block lazily)
    const a = st.agents[+id],
      j = a.job,
      now = j && a.leg && a.leg.kind === 'work' && j.owner.id === e[0] && j.rate > 0 ? (st.tick - j.at) / TICKS : 0;
    if (!over && e[2] + now < e[1] - 1e-9) continue;
    if ((a.load ?? 0) > 0) continue; // a load on the road is brought in first, as at the day's end (sim/clock)
    e[2] += now; // booked here: the reckoning its going home makes is not booked again (worked: once ended, no more)
    ended(st, +id, e);
    if (st.pawns[+id].alive) issue(st, { actor: +id, verb: 'goHome', source: 'planner' });
  }
}
export {
  HANDS,
  HIRE,
  landRate,
  canHire,
  on,
  hired,
  forProject,
  worked,
  release,
  step,
  askFor,
  hireForProject,
  shortOf,
  spareOf,
};

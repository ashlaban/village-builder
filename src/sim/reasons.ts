// @sys sim/reasons [derived]: why a pawn does what it does (VB-1551; design.md section 7, Reasons shown): who chose its present act (the head's day
import type { State, Job, Pawn, Agent, RecordStep } from '../types.ts';
import type { Cal } from './rules.ts';
import { WORK, cal } from './rules.ts';
import { ROLES, CHILD } from './roles.ts';
import { targetOf, chain, stepOfKey } from './steps.ts';
import { age, fullName, commanded, unplanned } from './records.ts';
import { shiftOf } from './climate.ts';
import { MADE, target } from './targets.ts';
import { fuelFree, goalNow } from './wood.ts';
import { KINDS } from './kinds.ts';
import * as Days from './days.ts';
import * as Hands from './hands.ts';
import { WINDOWS, windowEnd, doyOf, lostOf } from './windows.ts';
import { travelling, stayOf } from './pose.ts';
import * as M_sim_pastimes from './pastimes.ts';
import { carriesTo } from './doing.ts';
import { idleLine } from './fit.ts';
import { goingHome, callOf } from './standing.ts';
import { atLeast } from './ages.ts';
// and its place in the member's list, the head's call, a day lent or owed, the village's work, the player's order, its own choosing, or
// none) and one line of why, from the day's lists, the task's basis and what its kind declares; what presses is the head's estimate.
// A view computed when a card asks: it writes nothing, draws nothing, and no simulation module reads it (tests/reasons.js)

// The view's wording: a field's window is said to close when it ends within `closing` days (the design's "within three days"); the
// occasions the village holds, whose attending is the village's (the others, a call, an ale evening, a rite, are the pawn's own).
const REASONS = Object.freeze({ closing: 3, village: Object.freeze(['meeting', 'gathering']) });
const BY = Object.freeze(['day', 'call', 'duty', 'lent', 'owed', 'village', 'player', 'self', 'none'] as const);
// The step a card's reason tells of, as reasonWith gives it: taken back from a member's plan (tookBack), or at risk (atRisk).
type StepSays = {
  tookBack?: RecordStep['tookBack'];
  by?: number;
  atRisk?: boolean;
  short?: number;
  why?: string;
  kept?: boolean;
};
// One pawn's reason as reasonOf gives it: who chose (by, one of BY), the head whose day or call it is, the task's place in the member's
// list, and why (null when nothing does); reasonWith adds the step it is about.
type Reason = {
  by: (typeof BY)[number];
  head?: number | null;
  place?: { at: number; of: number };
  why: string | null;
  step?: StepSays;
};
const ORD = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];
const NUM = ['none', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const ord = (i: number) => ORD[i] || `${i + 1}th`,
  num = (n: number) => NUM[n] || String(n),
  days = (n: number) => (n <= 0 ? 'today' : n === 1 ? 'within a day' : `within ${num(n)} days`);
const planOf = (st: State, hid: number | null) =>
  hid === null || hid === undefined ? null : st.plans.households.get(hid) || null;
// The days left in field task j's window as its head sees it, or null for a task with none: counted from the last day sim/windows
// windowEnd gives, the one the pawns work to (the sowing window of its field's crop, the expected frost), so the reason said agrees.
function windowLeft(st: State, j: Job, c: Cal) {
  const end = windowEnd(st, j, c);
  return end === null ? null : end - doyOf(c);
}
// What presses at task j, in a few words, or null: a deadline today (`late`), a field window closing, a store under the head's target,
// a kind that falls due each day (its rhythm's `every`; the herding, each grazing day). Read from the kind's record and the head's own figures.
function cause(st: State, j: Job, c: Cal) {
  const K = KINDS[j.kind];
  if (K.rhythm?.late) return 'to be done before the day is out';
  const left = windowLeft(st, j, c);
  if (left !== null && left <= REASONS.closing) {
    const W = WINDOWS[j.kind],
      crop = j.field && j.field.crop,
      frost = W.by === 'frost',
      what =
        W.by === 'hay'
          ? 'the animal'
          : W.by === 'haymaking'
            ? 'the meadow'
            : frost
              ? crop
                ? `the ${crop}`
                : 'the sheaves'
              : `the field for ${crop}`,
      lost = frost && crop && lostOf(crop),
      before = lost
        ? ', before it is lost'
        : frost
          ? ', before the frost'
          : W.by === 'haymaking'
            ? ', before the haymaking ends'
            : W.by === 'hay'
              ? ', before the hay runs out'
              : '';
    return `${what} is ${W.due} ${days(left)}${before}`;
  }
  const hh = j.owner && j.owner.type === 'household' ? st.households[j.owner.id] : null;
  if (hh && !hh.dissolved) {
    const plan = planOf(st, hh.id);
    // a kind that brings timber to its owner's store fills the woodpile (VB-1820: read from its method, not a field `to`)
    if (carriesTo(j.kind) === 'store' && (K.gives || []).includes('timber') && targetOf(plan, 'wood')) {
      const goal = goalNow(st, hh, c.season), // with the firewood promised to buyers, as the work is posted
        held = fuelFree(st, hh);
      if (held < goal) return `the woodpile holds ${Math.round(held)} of the ${Math.round(goal)} the head wants`;
    }
    for (const g of K.gives || []) {
      const M = MADE.get(g);
      if (!M) continue;
      const held = M.held(st, hh),
        want = target(st, hh, g);
      if (Number.isFinite(want) && held < want)
        return `${Math.round(held)} ${M.unit}${Math.round(held) === 1 ? '' : 's'} of ${g} held, the head wants ${Math.round(want)}`;
    }
  }
  if (K.window && (K.rhythm?.every === 1 || j.kind === 'herd')) return 'due every day';
  return null;
}
// The job pawn id has in hand.
const actOf = (a: Agent) => a.job;
const farmName = (st: State, hid: number) => {
  const hh = st.households[hid];
  return hh && hh.farmstead !== null ? st.farmsteads[hh.farmstead].name : 'another farm';
};
// Who chose pawn id's present act and why: {by (one of BY), head (the head whose day or call it is), place ({at, of}: the task's place
// in the member's list), why (what presses, in a few words; null on the head's day or the village's work when nothing does: who chose
// and the place in the list are then the reason)}; null for a pawn not living. Writes nothing, draws nothing.
function reasonWith(st: State, id: number): Reason | null {
  const r = reasonOf(st, id);
  if (!r) return r;
  const a = st.agents[id],
    j = actOf(a),
    f = j ? stepOfKey(st, st.pawns[id].household, j.key) : null;
  if (!f || !(f.s.tookBack || f.s.state === 'at-risk')) return r;
  const step = f.s.tookBack
    ? { tookBack: { ...f.s.tookBack }, by: f.s.by }
    : { atRisk: true, by: f.s.by, short: f.s.risk?.short, why: f.s.risk?.why, kept: !!f.s.kept, pawn: f.pawn };
  return { ...r, step };
}
// The words of a task's step at risk or taken back (VB-1755; design.md section 7, A step at risk, and the take-back): the card says so.
function stepWords(st: State, id: number, x: StepSays): string {
  const whose = (q: number) => (q === id ? 'its own' : `${fullName(st.pawns[q])}'s`);
  if (x.tookBack)
    return x.tookBack.why
      ? `taken back from ${whose(x.tookBack.from)} plan by the household's day: its holder ${x.tookBack.why}`
      : `taken back from ${whose(x.tookBack.from)} plan by the household's day: it would not be done by day ${x.tookBack.by}`;
  if (x.why) return `${x.kept ? 'kept to its plan, at risk' : 'at risk'}: its holder ${x.why}`;
  return `${x.kept ? 'kept to its plan, at risk' : 'at risk'}: ${x.short} hours short of done by day ${x.by}`;
}
// An hour of the day as the clock shows it, 'hh:mm'.
function clockOf(hour: number) {
  const m = Math.round(hour * 60) % (24 * 60);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}
// Who chose pawn id's present act, and why (before its step's warning, reasonWith).
function reasonOf(st: State, id: number): Reason | null {
  const p = st.pawns[id],
    a = st.agents[id];
  if (!p || p.died !== null || !a) return null;
  const c = cal(st.t),
    plan = planOf(st, p.household),
    head = plan && plan.head ? plan.head.pawn : null,
    j = actOf(a);
  // a controller's order or switch is the player's only on the played pawn; any other pawn's is its own (VB-1745)
  const played = !!st.player && st.player.pawn === id;
  if (commanded(st, id))
    return played ? { by: 'player', why: 'you gave the order' } : { by: 'self', why: 'an order of its own' };
  const call = callOf(a);
  if (call && a.job) {
    // called, not urgently, with a load in hand (VB-1926; design.md, A load in hand): the load first, then the task called
    const to = st.jobs.get(call.key),
      by = clockOf(cal(call.by).hour);
    return {
      by: 'call',
      head,
      why: `brings its load in first, then ${to ? KINDS[to.kind].label.toLowerCase() : 'the task called'}, aiming to be there by ${by}`,
    };
  }
  if (j) {
    const K = KINDS[j.kind],
      why = cause(st, j, c),
      owner = j.owner || {};
    const owed = Days.on(st, id),
      lent = Hands.on(st, id);
    if (owner.type === 'household' && owner.id !== p.household) {
      const by =
        owed === owner.id && Days.kindOn(st, id) === 'household' ? 'owed' : lent === owner.id ? 'lent' : 'self';
      return { by, why: why || `at ${farmName(st, owner.id)}` };
    }
    const list = plan && plan.day && plan.day.lists[id],
      i = list ? list.indexOf(j.key) : -1,
      place = list && i >= 0 ? { at: i, of: list.length } : undefined;
    if (owner.type === 'village')
      return { by: 'village', ...(head !== null && place ? { head, place } : {}), why: why || null };
    if (!place) return { by: played && unplanned(st, id) ? 'player' : 'self', why: why || 'taken without the plan' };
    // a task with a deadline today put first in its hand's list is the head's call (sim/jobs allot)
    if (K.rhythm?.late && i === 0) return { by: 'call', head, place, why: why || 'due today' };
    return { by: 'day', head, place, why: why || planned(st, j) };
  }
  if (a.occasion !== null && a.occasion !== undefined) {
    const o = st.occasions.find((x) => x.id === a.occasion);
    return {
      by: o && REASONS.village.includes(o.kind) ? 'village' : 'self',
      why: o ? `the ${o.kind === 'ale' ? 'ale evening' : o.kind}` : 'an occasion',
    };
  }
  if (travelling(a)) {
    const s = stayOf(st, id);
    if (s && s.gift) return { by: 'call', head, why: 'sent to fetch grain' };
    if (s && s.why === 'visit') return { by: 'self', why: 'a visit of its own' };
    return { by: 'self', why: 'on the road home' };
  }
  if (unplanned(st, id))
    return played ? { by: 'player', why: 'you plan its work by hand' } : { by: 'self', why: 'its own plans are off' };
  const owed = Days.on(st, id),
    lent = Hands.on(st, id);
  if (owed !== null)
    return {
      by: 'owed',
      why: `nothing to take at ${Days.kindOn(st, id) === 'village' ? st.villages[owed].name : farmName(st, owed)} yet`,
    };
  if (lent !== null) return { by: 'lent', why: `nothing to take at ${farmName(st, lent)} yet` };
  // at a pastime (sim/pastimes, VB-1552), the choice is its own: the line under it says why it has no work
  return { by: M_sim_pastimes.of(st, id) ? 'self' : 'none', why: noWork(st, id, p, a, c) };
}
// The plan's step behind task j, in a few words, when nothing presses (VB-1752; design.md, Reasons shown: the chain of steps): the
// project it is a step of, or its season's routine; null for a task no step opened.
function planned(st: State, j: Job) {
  const C = chain(st, j),
    top = C.length ? C[C.length - 1] : null;
  if (!top) return null;
  if (top.what.project !== undefined) return `a step of the new ${top.why && top.why.custom ? top.why.custom : 'work'}`;
  if (top.what.target) return `in the season's plan, for its ${top.what.target.store}`;
  return top.what.routine ? "in the season's plan" : null;
}
// What household hid's tasks are blocked on, [{kind, why, site}] (VB-1809): a step that could not be taken says why, to the card (noWork)
// and to the head's view (the household's list). Reads only.
function blockedOf(st: State, hid: number | null) {
  const hh = hid === null || hid === undefined ? null : st.households[hid];
  return hh && hh.blocked ? Object.values(hh.blocked).map((b) => ({ kind: b.kind, why: b.why, site: b.site })) : [];
}
// Why a pawn with no work has none: too young, the working day over, else the idle line (sim/jobs idleLine).
function noWork(st: State, id: number, p: Pawn, a: Agent, c: Cal) {
  if (!atLeast(st, p, 'child')) return 'too young to work';
  if (c.hour < WORK[0] || c.hour >= WORK[1]) return 'the working day is over';
  if (goingHome(a)) return 'going home';
  const stuck = blockedOf(st, p.household)[0];
  if (stuck) return `${KINDS[stuck.kind].label.toLowerCase()} is blocked: ${stuck.why}`;
  const line = idleLine(st, id);
  if (line) return line;
  return p.household === null
    ? `no household gives ${ROLES[p.role].title.toLowerCase()} work`
    : 'it takes the next task it may at its next look';
}
// The reason as the card's one line, under what the pawn is doing: who chose, with the place in the list, then why. Null when none.
function reasonLine(st: State, id: number) {
  const r = reasonWith(st, id);
  if (!r) return null;
  const name = (h: number | null | undefined, low?: boolean) => {
    if (h === null || h === undefined) throw new Error(`pawn ${id}'s reason names a head it has not`);
    return h === id ? (low ? 'its own' : 'Its own') : `${fullName(st.pawns[h])}'s`;
  };
  const at = !r.place ? '' : r.place.of === 1 ? ', its one task' : `, ${ord(r.place.at)} of ${num(r.place.of)}`;
  const who = {
    day: () => `${name(r.head)} day${at}`,
    call: () => (r.head === null || r.head === undefined ? "The head's call" : `${name(r.head)} call`),
    duty: () => 'A duty kept',
    lent: () => 'A day lent',
    owed: () => 'A day owed',
    village: () => `The village's work${r.head !== undefined ? ` in ${name(r.head, true)} day${at}` : ''}`,
    player: () => 'Your order',
    self: () => 'Its own choosing',
    none: () => null, // the idle line says it whole
  }[r.by]();
  const step = 'step' in r && r.step ? ` (${stepWords(st, id, r.step)})` : '';
  if (!who) {
    if (r.why === null) throw new Error(`pawn ${id}'s reason has neither a who nor a why`);
    return r.why.charAt(0).toUpperCase() + r.why.slice(1) + step;
  }
  return (r.why ? `${who}: ${r.why}` : who) + step;
}
// PAGE: what it gives the page through the Sim facade (src/sim.ts joins the lists, VB-1944)
const X_PAGE = ['reasonOf', 'reasonLine'] as const;
export { REASONS, BY, reasonWith as reasonOf, reasonLine, windowLeft, cause, planned, blockedOf, X_PAGE as PAGE };

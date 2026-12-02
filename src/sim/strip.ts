// @sys sim/strip [derived]: the strip (VB-1764; design.md section 7, Plans at four scales: The page; The timetable): every body's plan, at every
import type {
  Household,
  State,
  Job,
  Agent,
  Obligation,
  PartyRef,
  HouseholdDay,
  PlanBase,
  RecordStep,
  OfferSide,
} from '../types.ts';
import * as VB from '../vb.ts';
import { SPEED, DAY, SEASON_DAYS, YEAR_DAYS, cal } from './rules.ts';
import { targetOf, planFor } from './steps.ts';
import { agentOf } from './decisions.ts';
import { findRoute, routeCost } from './routes.ts';
import { fullName } from './records.ts';
import { winterNeed } from './herds.ts';
import * as Obligations from './obligations.ts';
import { KINDS } from './kinds.ts';
import { atWork, placeOf, tileAt } from './pose.ts';
import { attentionOf, doneOf } from './work.ts';
import { planOf } from './plans.ts';
import * as Estimate from './estimate.ts';
import * as Levies from './levies.ts';
import { pawnSide } from './offers.ts';
import * as Ahead from './ahead.ts';
//   horizon, read through one function, Sim.strip(st, body, zoom, looker): a pawn, a household's members or a village's households, a row
//   each, their hours by part (sim/levies: owed with its levier, levied, demanded, given, kept, taken); past days exact (Sim.hours); today's
//   list as ranges by the looker's estimate (each member's list laid end to end with its walks, VB-477's timetable; a pawn's own queue and
//   plan, sim/ahead); the days ahead with duties, named days and dated steps; the season's targets with hours left against the labour
//   budget; the year's routines, levies and each member's levy by season. Worked out when asked, for the body looked at only, and never in a
//   step; with it the cost of calling a member off, named before the call, and the stops of a run until the inhabited pawn's task ends.
//   Writes nothing
// Principle (principle "The future is someone's estimate"): what is shown of the future is some pawn's estimate (sim/estimate).
// Principle (principle "Like is shown alike"): one view of every plan; Sim.timetable and Sim.agenda are thin facades over it (VB-1765
// removes them with the page's drawings).

const { PARTS } = Levies;
// A range of hours as a looker reckons it (sim/estimate).
type Range = { lo: number; mid: number; hi: number };
// A day of a pawn's hours as sim/levies hours reads it.
type DayHours = ReturnType<typeof Levies.hours>[number];
// An entry of a member's list laid out today (listOf).
type Entry = {
  key: string;
  kind: string;
  label: string;
  site: number;
  done: number;
  part: boolean;
  walk: number;
  lo: number;
  mid: number;
  hi: number;
  side: boolean;
  unseen: unknown[];
  start: Range;
  end: Range;
};
// A row of a strip: a pawn's (pawnRow) or a household's (householdRow); each zoom fills its own fields.
type Row = {
  kind: string;
  id: number;
  hours?: DayHours | Record<string, number> | null;
  owed?: ReturnType<typeof owedNow>;
  list?: ReturnType<typeof listOf> | null;
  agenda?: ReturnType<typeof Ahead.agenda>;
  behind?: unknown[];
  ahead?: unknown[];
  named?: ReturnType<typeof namedIn>;
  duties?: unknown[];
  steps?: ReturnType<typeof stepView>[];
  levy?: number | number[];
  tally?: { demanded: number; taken: number; given: number };
  seasons?: Tally[];
  season?: Tally;
};
// A household's outer levies of a season, by the days levied, named, worked, lapsed and breached (householdRow).
type Tally = { levied: number; named: number; worked: number; lapsed: number; breached: number };
// A strip (stripOf): its body, zoom, looker and reckoner, today, its rows, and what each zoom adds.
type Strip = {
  body: PartyRef;
  zoom: string;
  looker: number | null;
  reckoner: number | null;
  day: number;
  rows: Row[];
  levies?: unknown;
  routines?: unknown[];
  made?: number | null;
  edited?: { t: number; by: number | null; who: string } | null;
  steps?: ReturnType<typeof stepView>[];
  [more: string]: unknown;
};

// The walking hours between two tiles by the route a pawn would take; every judgement reckons with the walk.
// A view writes nothing (VB-477 review, F1): a route the cache holds, either way, is read; else one is searched and not kept, so that
// looking at the page never changes the saved cache, nor what its bound would evict. None found: the walk's own fallback.
function walkHours(st: State, from: number, to: number) {
  if (from === to || from < 0 || to < 0) return 0;
  const N = st.w.N,
    back = st.pathCache.get(to * N + from),
    p = st.pathCache.get(from * N + to) ||
      (back && back[0] === to ? back.slice().reverse() : null) ||
      findRoute(st.w, from, to) || [to]; // none found: as the walk's own fallback
  return routeCost(st.w, p) / SPEED;
}
// The tile pawn id stands on, or works at.
function tileOf(st: State, id: number) {
  const a = st.agents[id];
  if (a.job && atWork(a)) return a.job.site;
  const [x, y] = placeOf(st, a);
  return tileAt(st, x, y);
}
// The exact share done of task j, 0 to 1 (progress so far is seen, and exact).
const shareDone = (st: State, j: Job) => {
  const h = j.hours ?? KINDS[j.kind].hours ?? 0;
  return h > 0 ? Math.min(1, doneOf(st, j) / h) : 0;
};
// Who made change `ed` of household hh's day, in words: 'the head' (its holder, or the household's own rule with none), else the member
// that reordered its own list (VB-1756)
const editor = (st: State, hh: Household, ed: { by: number | null }) =>
  ed.by === null || ed.by === hh.holder || !st.pawns[ed.by] ? 'the head' : fullName(st.pawns[ed.by]);
VB.counter(
  'timetableEntry',
  "Entries of a member's list laid out in a strip's today, a view asked by the page (sim/strip, VB-477)",
);
// ---- today's list (VB-477's timetable) ----
// Member id's list in household day `day`, as pawn `who` reckons it (head: the head's pawn, whose share of hours a part is given by):
// {now (the key of the task in hand, or null), entries, rest (the keys of its list it was given no hours of: taken when the others are
// done or closed), free (its hours of the horizon given no task)}. An entry: {key, kind, label, site, walk (hours from the last place),
// lo, mid, hi (its hours, the looker's range, with the hands the day gives it: sim/estimate handsFor), start and end ({lo, mid, hi},
// hours from now, laid end to end), part (the member is given a part of it: its range is the share of the head's hours), side (a task
// held beside its work: no hours of its own), done (the share done, exact), unseen (the causes the looker's judgement does not reckon
// with)}.
function listOf(st: State, day: HouseholdDay, head: number | null, who: number | null, id: number) {
  const a = st.agents[id],
    list = day.lists[id],
    entries: Entry[] = [],
    rest: string[] = [],
    t = { lo: 0, mid: 0, hi: 0 };
  let at = tileOf(st, id);
  for (let i = 0; i < list.length; i++) {
    VB.count.timetableEntry++;
    const key = list[i],
      j = st.jobs.get(key);
    if (!j) continue; // its task is gone
    const fit = day.fits ? day.fits[id][i] : null;
    if (fit !== null && fit < 0) {
      rest.push(key);
      continue;
    }
    const head0 = { key, kind: j.kind, label: KINDS[j.kind].label, site: j.site, done: shareDone(st, j), part: false };
    let e: Omit<Entry, 'start' | 'end'>;
    if (attentionOf(j) !== 'full') {
      e = { ...head0, walk: 0, lo: 0, mid: 0, hi: 0, side: true, unseen: [] };
    } else {
      const hands = Estimate.handsFor(st, j, id),
        r = Estimate.estimate(st, who, j, hands),
        given = day.hours ? day.hours[id][i] : 0;
      let f = 1;
      // a member given fewer hours than the task takes is given its part: the looker's range at the head's share
      if (given > 0) {
        const h = who === head ? r : Estimate.estimate(st, head, j, hands);
        if (Number.isFinite(h.mid) && given < h.mid - 1e-9) f = given / h.mid;
      }
      e = {
        ...head0,
        walk: walkHours(st, at, j.site),
        lo: r.lo * f,
        mid: r.mid * f,
        hi: r.hi * f,
        part: f < 1,
        side: false,
        unseen: r.unseen,
      };
      at = j.site;
    }
    const start = { lo: t.lo + e.walk, mid: t.mid + e.walk, hi: t.hi + e.walk };
    t.lo = start.lo + e.lo;
    t.mid = start.mid + e.mid;
    t.hi = start.hi + e.hi;
    entries.push({ ...e, start, end: { lo: t.lo, mid: t.mid, hi: t.hi } });
  }
  return { now: a.job ? a.job.key : null, entries, rest, free: day.free && id in day.free ? day.free[id] : null };
}
// ---- the strip (VB-1764) ----
const ZOOMS = Object.freeze(['today', 'ahead', 'season', 'year']);
const SPAN = 6; // the days ahead shown, and the days behind beside them (Sim.hours keeps six)
VB.counter('stripRow', 'Rows of a strip worked out, a view the page asks of one body (sim/strip, VB-1764)');
const alive = (st: State, id: number) => !!st.pawns[id] && st.pawns[id].died === null;
const villageOfHh = (st: State, hh: Household) => (hh.farmstead === null ? null : st.farmsteads[hh.farmstead].village);
const hhOf = (st: State, id: number) =>
  st.pawns[id].household === null ? null : st.households[st.pawns[id].household];
const copy = (x: unknown) => (x === undefined || x === null ? null : JSON.parse(JSON.stringify(x)));
// Whether party `of` bears an outer levy body {kind, id} lays.
const bearsFrom = (st: State, of: PartyRef, body: PartyRef) =>
  Obligations.due(st, of, 'debtor', 'days').some(
    (o: Obligation) => o.creditor.kind === body.kind && o.creditor.id === body.id,
  );
// May pawn `looker` read the strip of body {kind, id} (the actor view)? Any pawn its own; the body that levies it: its household, its
// village, an outer levier its household or itself bears a levy of; the agent of a body its body's (the head its members', the alderman
// its village's). Null looks as the world does (a tool, the page with no pawn played).
function mayRead(st: State, looker: number | null | undefined, body: PartyRef) {
  if (looker === null || looker === undefined) return true;
  if (!alive(st, looker)) return false;
  const hh = hhOf(st, looker);
  if (body.kind === 'pawn') return body.id === looker || (!!hh && hh.holder === looker && hh.members.includes(body.id));
  if (body.kind === 'household' && hh && hh.id === body.id) return true;
  if (body.kind === 'village' && ((hh && villageOfHh(st, hh) === body.id) || agentOf(st, body.id) === looker))
    return true;
  return (
    (!!hh && bearsFrom(st, { kind: 'household', id: hh.id }, body)) || bearsFrom(st, { kind: 'pawn', id: looker }, body)
  );
}
// Who reckons the strip of body when no pawn looks: a pawn itself, a household's head, a village's alderman.
function agentFor(st: State, body: PartyRef) {
  if (body.kind === 'pawn') return body.id;
  if (body.kind === 'household') {
    const plan = planOf(st, 'household', body.id);
    return plan && plan.head ? plan.head.pawn : null;
  }
  return agentOf(st, body.id);
}
// The outer levy pawn id works today, with whom it is owed to: [{basis ('right': an outer levy's day, sim/days; 'agreement': a hand
// lent or hired, sim/hands), to (the levier, a party), obligation (its id, by right), hire (by agreement), hours (worked so far)}].
function owedNow(st: State, id: number, day: number) {
  const out: { basis: string; to: PartyRef | null; obligation?: number; hire?: boolean; hours: number }[] = [],
    D = st.daysToday,
    e = D && D.day === day ? D.by[id] : null,
    H = st.handsToday,
    f = H && H.day === day ? H.by[id] : null;
  if (e) {
    const o = st.obligations ? st.obligations[e[0]] : undefined;
    out.push({ basis: 'right', to: o ? { ...o.creditor } : null, obligation: e[0], hours: e[1] });
  }
  if (f) out.push({ basis: 'agreement', to: { kind: 'household', id: f[0] }, hire: f[4] === 1, hours: f[2] });
  return out;
}
// The days of outer levies household hh (or pawn id) bears named in [from, to] for pawn id (or any member, id null): [{day, pawn,
// to (the levier), obligation}], by day.
function namedIn(st: State, hh: Household | null, id: number | null, from: number, to: number) {
  const out: { day: number; pawn: number | null; to: PartyRef; obligation: number }[] = [],
    parties: PartyRef[] = [];
  if (hh) parties.push({ kind: 'household', id: hh.id });
  if (id !== null) parties.push({ kind: 'pawn', id });
  for (const P of parties)
    for (const o of Obligations.due(st, P, 'debtor', 'days'))
      for (const e of o.named)
        if (e.day >= from && e.day <= to && (id === null || e.pawn === id || e.pawn === null))
          out.push({ day: e.day, pawn: e.pawn, to: { ...o.creditor }, obligation: o.id });
  return out.sort((a, b) => a.day - b.day || a.obligation - b.obligation);
}
const whoHas = (s: RecordStep, id: number) =>
  (s.who || []).some(
    (w: number | PartyRef | null) => w === id || (typeof w === 'object' && !!w && w.kind === 'pawn' && w.id === id),
  );
const stepView = (s: RecordStep) => ({
  id: s.id,
  what: copy(s.what),
  from: s.from ?? null,
  by: s.by ?? null,
  author: s.author,
  state: s.state,
  kept: !!s.kept,
});
// Of a plan's days-ahead steps, those of pawn id (any given to it; id null: those given to nobody in particular): its duties (their
// types) and its dated steps lying in [from, to], from their from to their by.
function aheadOf(
  plan: Pick<PlanBase, 'ahead' | 'body'> | null | undefined,
  id: number | null,
  from: number,
  to: number,
) {
  const duties: unknown[] = [],
    steps: ReturnType<typeof stepView>[] = [];
  if (!plan) return { duties, steps };
  for (const s of plan.ahead || []) {
    const mine = id === null ? !(s.who || []).length : whoHas(s, id) || (plan.body && plan.body.kind === 'pawn');
    if (!mine) continue;
    if (s.what.duty !== undefined) duties.push(s.what.duty);
    else if ((s.from ?? null) !== null || (s.by ?? null) !== null)
      if ((s.from ?? -Infinity) <= to && (s.by ?? Infinity) >= from) steps.push(stepView(s));
  }
  return { duties, steps };
}
// The six parts and the line of days, summed: a household's members' on one day, for the village's row.
function summed(days: (DayHours | undefined)[]) {
  const o: Record<string, number> = { H: 0, levy: 0 };
  for (const k of PARTS) o[k] = 0;
  for (const d of days)
    if (d) {
      o.H += d.H;
      o.levy += d.levy;
      for (const k of PARTS) o[k] += d[k] || 0;
    }
  return o;
}
// Member id's levy a day (hours times hands) in each season of the year of game day d0: this season's from its booking's reading
// (Sim.hours, compiling nothing), another's worked out (sim/levies levyOf, which writes for this season only).
function levyBySeason(st: State, id: number, d0: number) {
  const c = cal(d0 * DAY),
    y0 = d0 - (c.season * SEASON_DAYS + c.sday);
  return [0, 1, 2, 3].map((s) => {
    if (s === c.season) {
      const h = Levies.hours(st, id, d0, d0)[0];
      return h ? h.levy : 0;
    }
    return Levies.levyOf(st, id, y0 + s * SEASON_DAYS) ?? 0;
  });
}
// Pawn id's row at `zoom`, as pawn `who` reckons it (`own`: the pawn is the body looked at, so its own queue and plan are laid too).
function pawnRow(st: State, id: number, zoom: string, who: number | null, d0: number, own: boolean) {
  VB.count.stripRow++;
  const hh = hhOf(st, id),
    hplan = hh ? planOf(st, 'household', hh.id) : null,
    row: Row = { kind: 'pawn', id };
  if (zoom === 'today') {
    row.hours = Levies.hours(st, id, d0, d0)[0] || null;
    row.owed = owedNow(st, id, d0);
    const day = hplan && hplan.day;
    row.list = day && day.lists[id] ? listOf(st, day, hplan.head ? hplan.head.pawn : null, who, id) : null;
    if (own) row.agenda = Ahead.agenda(st, id, who);
  } else if (zoom === 'ahead') {
    const from = d0 + 1,
      to = d0 + SPAN,
      H = aheadOf(hplan, id, from, to),
      P = aheadOf(planFor(st, 'pawn', id), id, from, to);
    Object.assign(row, {
      behind: Levies.hours(st, id, d0 - SPAN, d0 - 1),
      ahead: Levies.hours(st, id, from, to),
      named: namedIn(st, hh, id, from, to),
      duties: H.duties,
      steps: [...H.steps, ...P.steps],
    });
  } else if (zoom === 'season') {
    const h = Levies.hours(st, id, d0, d0)[0],
      T = hh ? Levies.tallyOf(st, hh) : null,
      t = T && T.of[id];
    Object.assign(row, {
      levy: h ? h.levy : 0,
      tally: t ? { demanded: t[0], taken: t[1], given: t[2] } : { demanded: 0, taken: 0, given: 0 },
    });
  } else {
    const T = hh ? Levies.tallyOf(st, hh) : null,
      t = T && T.yearOf[id],
      P = planFor(st, 'pawn', id);
    Object.assign(row, {
      levy: levyBySeason(st, id, d0),
      tally: t ? { demanded: t[0], taken: t[1], given: t[2] } : { demanded: 0, taken: 0, given: 0 },
      steps: own && P && P.year ? P.year.map(stepView) : [],
    });
  }
  return row;
}
// Household hh's row in its village's strip at `zoom`: its members' hours summed (the alderman is not shown the households' loads, only
// their days); and the outer levies it bears of the village, by the days named, worked and breached.
function householdRow(st: State, hh: Household, vid: number, zoom: string, d0: number) {
  VB.count.stripRow++;
  const ids = hh.members.filter((id) => alive(st, id)),
    row: Row = { kind: 'household', id: hh.id },
    hours = (from: number, to: number) =>
      Array.from({ length: to - from + 1 }, (_, i) =>
        summed(ids.map((id) => Levies.hours(st, id, from + i, from + i)[0])),
      );
  if (zoom === 'today') row.hours = hours(d0, d0)[0];
  else if (zoom === 'ahead')
    Object.assign(row, {
      behind: hours(d0 - SPAN, d0 - 1),
      ahead: hours(d0 + 1, d0 + SPAN),
      named: namedIn(st, hh, null, d0 + 1, d0 + SPAN),
    });
  else {
    const c = cal(d0 * DAY),
      y0 = d0 - (c.season * SEASON_DAYS + c.sday),
      seasons: Tally[] = [0, 1, 2, 3].map(() => ({ levied: 0, named: 0, worked: 0, lapsed: 0, breached: 0 })),
      at = (d: number) => Math.floor((d - y0) / SEASON_DAYS);
    for (const o of Obligations.due(st, { kind: 'household', id: hh.id }, 'debtor', 'days')) {
      if (o.creditor.kind !== 'village' || o.creditor.id !== vid) continue;
      // a levy's days by the season of its window (the record keeps no date of a day worked): levied, worked, lapsed; named and
      // breached by their own days
      const s = at(o.window ? o.window[0] : Math.floor(o.due / DAY));
      if (s >= 0 && s < 4) {
        seasons[s].levied += o.owes.days;
        seasons[s].worked += o.worked;
        if (o.status === 'lapsed') seasons[s].lapsed += Obligations.left(o);
      }
      for (const e of o.named) if (at(e.day) >= 0 && at(e.day) < 4) seasons[at(e.day)].named++;
      for (const b of o.breaches || []) if (at(b.day) >= 0 && at(b.day) < 4) seasons[at(b.day)].breached++;
    }
    row.levy = ids.reduce((n, id) => n + (Levies.hours(st, id, d0, d0)[0]?.levy || 0), 0);
    if (zoom === 'year') row.seasons = seasons;
    else row.season = seasons[c.season];
  }
  return row;
}
// strip(st, body, zoom, looker): the strip of body {kind: 'pawn' | 'household' | 'village', id} at `zoom` (ZOOMS: 'today', 'ahead',
// 'season', 'year'), as pawn `looker` reckons it (null: as the world does, the body's agent reckoning), or null where the body is gone or
// the looker may not read it (mayRead). {body, zoom, looker, reckoner (whose estimate the future is), day (today), rows: a row the pawn,
// the household's living members or the village's households, each as pawnRow and householdRow say; and by zoom: today, a household's
// day {made, edited}; ahead, the steps given to nobody in particular; season, a household's targets (each with its hours left, the
// head's estimate: sim/estimate setLeft) and their sum against its labour budget (plan.budget, as last reckoned), its fit, and the
// outer levies it bears and lays; year, a village's routines and the levies it lays, a household's year steps and levies}. Read only.
const strip = (st: State, body: PartyRef | null, zoom = 'today', looker: number | null = null) =>
  !body || mayRead(st, looker, body) ? stripOf(st, body, zoom, looker) : null;
// The strip with no actor view: for the facades, which read what the page read before the strip (VB-1765 draws the strip in their place).
function stripOf(st: State, body: PartyRef | null, zoom: string, looker: number | null | undefined): Strip | null {
  if (!body || !ZOOMS.includes(zoom)) return null;
  const d0 = Math.floor(st.t / DAY),
    { kind, id } = body;
  if (
    kind === 'pawn'
      ? !alive(st, id)
      : kind === 'household'
        ? !st.households[id] || st.households[id].dissolved
        : !st.villages[id]
  )
    return null;
  const who = looker === null || looker === undefined ? agentFor(st, body) : looker,
    out: Strip = { body: { kind, id }, zoom, looker: looker ?? null, reckoner: who, day: d0, rows: [] };
  if (kind === 'pawn') {
    out.rows.push(pawnRow(st, id, zoom, who, d0, true));
    return out;
  }
  if (kind === 'village') {
    for (const h of st.liveHouseholds || []) {
      const hh = st.households[h];
      if (villageOfHh(st, hh) === id) out.rows.push(householdRow(st, hh, id, zoom, d0));
    }
    const V = planOf(st, 'village', id),
      L = Levies.leviesOf(st, { kind: 'village', id });
    if (zoom === 'season' || zoom === 'year') out.levies = L.lays;
    if (zoom === 'year') out.routines = V && V.routines ? V.routines.slice() : [];
    return out;
  }
  const hh = st.households[id],
    plan = planOf(st, 'household', id);
  for (const m of hh.members) if (alive(st, m)) out.rows.push(pawnRow(st, m, zoom, who, d0, false));
  if (zoom === 'today') {
    const day = plan && plan.day;
    out.made = day ? day.made : null;
    out.edited = day && day.edited ? { ...day.edited, who: editor(st, hh, day.edited) } : null;
  } else if (zoom === 'ahead') out.steps = aheadOf(plan, null, d0 + 1, d0 + SPAN).steps;
  else if (zoom === 'season') {
    const targets = ((plan && plan.season) || [])
        .filter((s: RecordStep) => s.what.target)
        .map((s: RecordStep) => ({ ...stepView(s), store: s.what.target.store, left: copy(s.left) })),
      left: Range = { lo: 0, mid: 0, hi: 0 };
    for (const t of targets) if (t.left) for (const k of ['lo', 'mid', 'hi'] as const) left[k] += t.left[k] || 0;
    Object.assign(out, {
      targets,
      left,
      leftBy: plan && plan.head ? plan.head.pawn : null, // whose estimate the hours left are: the head's, at its last review
      budget: copy(plan && plan.budget),
      fit: copy(plan && plan.fit),
      levies: Levies.leviesOf(st, { kind: 'household', id }),
    });
  } else
    Object.assign(out, {
      steps: ((plan && plan.year) || []).map(stepView),
      levies: Levies.leviesOf(st, { kind: 'household', id }),
    });
  return out;
}
// ---- the facades the page reads until VB-1765 draws the strip ----
// Sim.timetable(st, hh, viewer): household hh's strip of today as VB-477's timetable gave it, or null with no day (or one the viewer
// may not read): {household, viewer, made, edited (the last change by the verbs on the day, standing until the day is next allotted, or
// null: {t, by, who, the words for who made it}), members: [{id, now, entries, rest, free}] (listOf)}.
function timetable(st: State, hh: Household, viewer: number | null = null) {
  const S = stripOf(st, { kind: 'household', id: hh.id }, 'today', viewer);
  if (!S || S.made === null) return null;
  const members = S.rows.filter((r) => r.list).map((r) => ({ id: r.id, ...r.list }));
  return { household: hh.id, viewer: S.reckoner, made: S.made, edited: S.edited, members };
}
// Sim.agenda(st, pawn): pawn id's own strip of today, its queue, open work and plan laid in days (sim/ahead agenda), by its own estimate.
function agenda(st: State, id: number) {
  if (!Number.isInteger(id)) return null;
  const S = strip(st, { kind: 'pawn', id }, 'today', id);
  return S ? S.rows[0].agenda : null;
}
// What calling member id off costs, as pawn `viewer` reckons it (the household's head when null), named before the call (the verb
// call, sim/day): walk, the hours of its walk home from where it stands; load, what it carries home now and would put down where it
// stands (0 when none); task, the key of its task in hand (or null) and left, the viewer's range of that task's hours left with its hands
// ({lo, mid, hi}, or null). With `key`, the call is to that task (VB-1926): to, its key; come, the hours until the member is at it, not
// urgent (the load brought in first, then the walk out from home) and urgent (straight from where it stands): {calm, now}, or null for
// a task gone.
function callCost(st: State, id: number, viewer: number | null = null, key: string | null = null) {
  const p = st.pawns[id],
    a = st.agents[id],
    hh = p.household === null ? null : st.households[p.household];
  if (!hh || hh.farmstead === null) return null;
  const plan = planOf(st, 'household', hh.id),
    who = viewer === null || viewer === undefined ? (plan && plan.head ? plan.head.pawn : null) : viewer,
    house = st.farmsteads[hh.farmstead].house,
    j = a.job,
    left = j && attentionOf(j) === 'full' ? Estimate.estimate(st, who, j, Estimate.handsFor(st, j, id)) : null;
  const at = tileOf(st, id),
    walk = a.inside ? 0 : walkHours(st, at, house),
    load = a.load !== undefined && a.load > 0 ? a.load : 0,
    to = key === null || key === undefined ? null : st.jobs.get(key),
    now = to ? walkHours(st, at, to.site) : 0,
    come = to && { calm: load > 0 ? walk + walkHours(st, house, to.site) : now, now };
  return {
    ...(key === null || key === undefined ? {} : { to: key, come: come || null }),
    walk,
    load,
    // a call that is not urgent brings the load in first: about when the hand is in (hours; the walk to the store is the walk home,
    // by the head's estimate); an urgent one sets it down where it stands and the walk out and back to fetch it is the cost (VB-1893)
    bring: load > 0 ? walk : 0,
    fetch: load > 0 ? 2 * walk : 0,
    task: j ? j.key : null,
    left: left && { lo: left.lo, mid: left.mid, hi: left.hi },
  };
}
// Pawn id's task in hand as pawn `viewer` reckons it (the pawn itself when null): {key, label, done (the share done, exact), left
// ({lo, mid, hi}, the hours its work left takes, or null for a task held beside its work)}, or null with none. For the pawn's card.
function taskLeft(st: State, id: number, viewer: number | null = null) {
  const j = st.agents[id].job;
  if (!j) return null;
  const who = viewer === null || viewer === undefined ? id : viewer,
    r = attentionOf(j) === 'full' ? Estimate.estimate(st, who, j, Estimate.handsFor(st, j, id)) : null;
  return {
    key: j.key,
    label: KINDS[j.kind].label,
    done: shareDone(st, j),
    left: r && Number.isFinite(r.mid) ? { lo: r.lo, mid: r.mid, hi: r.hi } : null,
  };
}
// ---- until my task ends (Kim, 15 Nov; VB-477): the stops of a run ahead that the page's skip adds to its own (sim/skip skipStop,
// which already stops at a death, a wedding or funeral ale, the first help received, an offer waiting for the pawn) when the player asks
// to run until the inhabited pawn's task ends. Not a verb: the cursor is the page's plain data, and nothing here writes to st, so the
// run is the same with or without it. ----
// A leg as the cursor keeps it: its kind and the step it began (a walk or work; a wait is no leg of a task), or null.
const legOf = (a: Agent) => (a.leg && a.leg.kind !== 'wait' ? { kind: a.leg.kind, t: a.leg.t } : null);
// Is household hh above its targets of hay (winters of the herds' need) and firewood (this season's loads): [hay, wood], or null.
function aboveTargets(st: State, hh: Household) {
  const plan = planOf(st, 'household', hh.id);
  const W = targetOf(plan, 'wood');
  if (!W) return null;
  const need = winterNeed(st, hh),
    wood = W.seasons[cal(st.t).season];
  return [need > 0 ? hh.hay / need >= targetOf(plan, 'hay').level : null, wood === null ? null : hh.wood >= wood];
}
// Where a run until the inhabited pawn's task ends begins: {pawn, key (its task in hand, or null: the next it takes is adopted), leg,
// hid, edited (the hour of the head's last change of the day), offer (the next offer's id), above (aboveTargets)}; null when no pawn is
// played or it is dead.
function taskFrom(st: State) {
  const pl = st.player;
  if (!pl || st.pawns[pl.pawn].died !== null) return null;
  const a = st.agents[pl.pawn],
    hid = st.pawns[pl.pawn].household,
    hh = hid === null ? null : st.households[hid],
    plan = hid === null ? null : planOf(st, 'household', hid);
  return {
    pawn: pl.pawn,
    key: a.job ? a.job.key : null,
    leg: legOf(a),
    hid,
    edited: plan && plan.day && plan.day.edited ? plan.day.edited.t : null,
    offer: st.offerSeq,
    above: hh ? aboveTargets(st, hh) : null,
  };
}
// A run's cursor (taskFrom), moved on by taskStop.
type TaskCursor = NonNullable<ReturnType<typeof taskFrom>>;
// Has a run begun at `from` (taskFrom) reached a stop of its own: null, or {why, text}. Asked after each step; it moves the cursor on
// (the task and leg adopted, the offers looked at) and writes nothing to st. The stops: the pawn's task ended or cut; the walk or work it
// was in ended or cut; another changed its household's day (a call); a request for help made or asked of its household; one of the
// household's stores crossing its target.
function taskStop(st: State, from: TaskCursor) {
  const pl = st.player;
  if (!pl || pl.pawn !== from.pawn || st.pawns[from.pawn].died !== null)
    return { why: 'none', text: 'The pawn you played is gone.' };
  const p = st.pawns[from.pawn],
    a = st.agents[from.pawn],
    key = a.job ? a.job.key : null,
    leg = legOf(a),
    name = fullName(p);
  if (from.key !== null && key !== from.key)
    return { why: 'task', text: key === null ? `${name}'s task has ended.` : `${name} has turned to another task.` };
  if (from.leg && (!leg || leg.kind !== from.leg.kind || leg.t !== from.leg.t))
    return {
      why: 'leg',
      text: from.leg.kind === 'walk' ? `${name} has come to the end of its walk.` : `${name} has stopped working.`,
    };
  from.key = key; // a task, or a leg, taken since: the next stop is its end
  from.leg = leg;
  const hid = p.household,
    hh = hid === null ? null : st.households[hid];
  if (hid !== from.hid) {
    from.hid = hid;
    from.above = hh ? aboveTargets(st, hh) : null;
    return { why: 'household', text: `${name} has a new household.` };
  }
  if (!hh) return null;
  const plan = hid === null ? null : planOf(st, 'household', hid),
    ed = plan && plan.day && plan.day.edited ? plan.day.edited : null;
  if (ed && ed.t !== from.edited) {
    from.edited = ed.t;
    if (ed.by !== from.pawn) {
      const by = editor(st, hh, ed);
      return {
        why: 'day',
        text:
          by === 'the head'
            ? 'The head has changed the household’s day: a call, or a task given.'
            : `${by} has changed the order of its own tasks in the household’s day.`,
      };
    }
  }
  for (const o of st.offers) {
    if (!(o.id >= from.offer)) continue;
    from.offer = o.id + 1;
    const ours = (r: number | OfferSide) => typeof r === 'number' && Number.isInteger(r) && hh.members.includes(r);
    if (o.basis === 'ask' && (ours(o.from) || ours(o.to)))
      return {
        why: 'help',
        text: ours(o.from)
          ? `${fullName(st.pawns[pawnSide(o.from, 'ask')])} has asked for help.`
          : `${fullName(st.pawns[pawnSide(o.to, 'ask')])} is asked for help.`,
      };
  }
  const now = aboveTargets(st, hh),
    was = from.above;
  from.above = now;
  if (now && was)
    for (let i = 0; i < 2; i++)
      if (now[i] !== null && was[i] !== null && now[i] !== was[i])
        return {
          why: 'store',
          text: `The ${i ? 'firewood' : 'hay'} is now ${now[i] ? 'above' : 'below'} the household’s target.`,
        };
  return null;
}
// PAGE: what it gives the page through the Sim facade (src/sim.ts joins the lists, VB-1944)
const X_PAGE = ['strip', 'timetable', 'agenda', 'callCost', 'taskLeft', 'taskFrom', 'taskStop'];
export { ZOOMS, strip, mayRead, timetable, agenda, callCost, taskLeft, taskFrom, taskStop, X_PAGE as PAGE };

// @sys page/ui2ahead: the new interface's Ahead lane: the game days to the season's end, the plan's tasks against their deadlines
// ---- the Ahead lane (design.md section 1, The core loop: the days ahead are the main planning surface) ----
// Read from Sim.agenda (each task's starts, ends, hours {lo, mid, hi}, deadline, verdict), Sim.planGaps (windows that press with nothing
// planned) and the pawn's plan steps (sim/steps pawnPlan: state 'at-risk', risk.short). All read-only views. A game day or a game week
// at full width; a task's bar from its start to its end at the middle of its range (the top of it
// is told by its card: its stripes on the bar were not understood, Kim, 30 Dec 2026); behind it its deadline, a mark. Icons first; every
// piece opens the task's card (page/ui2plan planCard), where the words are.
// Kim (2 Dec): a lane a person, by the role acted in (page/
// ui2bmode bRole): a pawn its own lane; the household's head a lane for each member; the alderman a lane for each household of the village
// full: the game days ahead within which a task tight with its deadline is marked at risk; row: a lane's height in px (src/ui2.css .u2-lrow)
const LANE = { full: 6, row: 38 };
// The span the strip shows, chosen by a small button in its corner: a game day, or a game week (4 game days, the default). Kim, 18 Dec:
// the plan strip is for tasks, a day and a week; broader planning over the season against the harvest windows belongs to a plan mode
// of its own (projects, to come). Page state only: ui.laneSpan.
const LANE_SPANS = [
  { k: 'day', days: 1, label: '1d', say: 'Showing a day' },
  { k: 'week', days: 4, label: '1w', say: 'Showing a week' },
];
const laneSpan = () => LANE_SPANS.find((x) => x.k === ui.laneSpan) || LANE_SPANS[1];
// Half a working day, the morning or the afternoon: what a week's span plans by (laneTimeAt), as the Projects panel does (page/ui2projdrag).
const LANE_HALF = (Sim.WORK[1] - Sim.WORK[0]) / 2;
// A game hour as the calendar's words: "autumn day 9".
const laneDate = (t) => {
  const c = Sim.cal(t);
  return `${Sim.SEASONS[c.season]} day ${c.sday + 1}`;
};
// The icon of a deadline, by what it is: the frost, a sowing's end, the end of haymaking.
const laneDeadIcon = (d) =>
  /frost/.test(d.what)
    ? goodIcon('cold')
    : /sowing/.test(d.what)
      ? actIcon('sow')
      : /hay/.test(d.what)
        ? actIcon('hay')
        : actIcon('target');
// The task's name as the subject of a sentence ("The harvest becomes late for the frost").
const LANE_NOUN = {
  melting: 'The melting',
  plant: 'The ploughing and sowing',
  hay: 'The haymaking',
  harvest: 'The harvest',
  farmstead: 'The farmstead',
  wood: 'The felling',
  give: 'The gift',
  sell: 'The selling trip',
  visit: 'The visit',
  smith: 'The way to the smithy',
  salttrip: 'The salt trip',
  errand: 'The errand',
  party: 'The trading party',
  firewood: 'The firewood',
  upgrade: 'The building',
  stonebase: 'The foundation',
  tileroof: 'The tile roof',
  stonewalls: 'The stone walls',
  outbuilding: 'The outbuilding',
};
const laneNoun = (t) =>
  (t.kind === 'upgrade' || t.kind === 'outbuilding') && t.what && LADDER[t.what]
    ? `The ${LADDER[t.what].name.toLowerCase()}`
    : giftNoun(t) || forgeNoun(t) || LANE_NOUN[t.kind] || `“${kindName(t.kind)}”`;
// The deadline an entry is judged against: the whole chain's (a field broken now, sown in time?), else its own.
const laneDeadline = (e) => (e && e.then && e.then.deadline) || (e && e.deadline) || null;
// The plan's task steps, by the tasks' index (at risk: state 'at-risk', risk.short in hours).
const laneSteps = () => {
  const pp = VB['sim/steps'].taskPlan(st, st.player.pawn); // a head's tasks are its household's
  return pp ? pp.steps : [];
};
// The end at the top of an entry's range: its end at the middle, and the hours between the middle and the top laid on past it.
const laneHi = (e, P) =>
  e && e.hours && Number.isFinite(e.ends)
    ? VB['sim/ahead'].past(e.ends, Math.max(0, e.hours.hi - e.hours.mid), P && P.sleep)
    : null;
// The lane's scale: {n (game days shown), day0, w (each day's width, %), x(t) (% from the left: a day's working hours fill its column)}.
function laneScale() {
  const D = Sim.DAY,
    day0 = Math.floor(st.t / D),
    n = laneSpan().days,
    w = Array.from({ length: n }, () => 100 / n),
    at = w.reduce((a, x, i) => (a.push(a[i] + x), a), [0]),
    // the hours a day's column holds: the whole day, its night too, on a day's span (Kim, 2 Dec: "the today view should show night
    // hours as well"); the working hours on a week's, where nights would take most of the width
    [h0, h1] = n === 1 ? [0, D] : Sim.WORK;
  const x = (t) => {
    const d = Math.floor(t / D) - day0;
    if (d < 0) return 0;
    if (d >= n) return 100;
    const h = t - (day0 + d) * D,
      f = Math.min(1, Math.max(0, (h - h0) / (h1 - h0)));
    return at[d] + w[d] * f;
  };
  return { n, day0, w, at, x, h0, h1, end: (day0 + n) * D };
}
// The game hour at v (% from the left) on scale S, the inverse of S.x, rounded to what the span plans by (Kim, 17 Dec: a task dropped on
// the strip starts where it is let go): a quarter of an hour on a day's span; on a week's, half a working day, the morning or the
// afternoon (Kim, 29 Dec 2026: the work is planned by the season and tuned by the week, in days of hands; a game hour of work is half a
// real working day, so an hour is finer than a week's plan holds). The end of an afternoon is the next morning, while that day is shown.
// Never before now.
function laneTimeAt(S, v) {
  const D = Sim.DAY,
    [w0, w1] = Sim.WORK;
  let d = S.at.findIndex((a, i) => i < S.n && v < S.at[i + 1]);
  if (d < 0) d = S.n - 1;
  const f = Math.min(1, Math.max(0, (v - S.at[d]) / S.w[d])),
    h = S.h0 + f * (S.h1 - S.h0);
  let hr = S.n === 1 ? Math.round(h / 0.25) * 0.25 : w0 + Math.round((h - w0) / LANE_HALF) * LANE_HALF;
  if (S.n > 1 && hr >= w1) d + 1 < S.n ? ((d += 1), (hr = w0)) : (hr = w1 - LANE_HALF);
  return Math.max(st.t, (S.day0 + d) * D + hr);
}
// The game hour a task let go at v (% from the left) on lane m (a member's id; the rows that are no person's hold no hours) begins at.
// On a day's span, the hour itself (laneTimeAt). On a week's, the half working day it is let go on keeps what the lane already holds
// there: the task stands behind it, at the first hour from the half's start that lane m has free of other bars that day (`but`: the
// dragged task's own, by its place in the plan). A day with less than a quarter of an hour left from there takes the task at the
// half's start, and the overlap shows as any does. No other task is moved.
function laneStartAt(S, v, m, but) {
  const t = laneTimeAt(S, v),
    iv = S.n > 1 && ui.laneIv && Number.isFinite(m) ? ui.laneIv.get(m) : null,
    h = t - Math.floor(t / Sim.DAY) * Sim.DAY;
  if (!iv || h < Sim.WORK[0] || h >= Sim.WORK[1]) return t;
  const held = iv.filter((q) => q.i !== but);
  let at = t;
  for (let n = 0; n <= held.length; n++) {
    const q = held.find((x) => x.a <= at + 1e-6 && x.b > at + 1e-6);
    if (!q) break;
    at = q.b;
  }
  return at <= t - h + Sim.WORK[1] - 0.25 + 1e-6 ? at : t;
}
const lanePct = (v) => `${v.toFixed(2)}%`;
// The lane's ticks and grid lines (Kim, 2 Dec: major and minor lines, gray, the minor weaker): major at each day's turn (on a day's span,
// every three hours, named by the hour); minor at each hour on a day's span, at noon on a week's: the two halves a task is dropped on
// (laneTimeAt).
// {major [{x}], minor [x], hours [{x, h}], night [{a, b}] (a day's span: the hours outside work)}
function laneTicks(S) {
  const { h0, h1 } = S,
    at = (d, h) => S.at[d] + (S.w[d] * (h - h0)) / (h1 - h0),
    major = S.at.slice(1, -1).map((x) => ({ x })),
    minor = [],
    hours = [],
    night = [];
  for (let d = 0; d < S.n; d++)
    for (let h = h0 + 1; h < h1; h++) {
      const x = at(d, h);
      if (S.n === 1 && h % 3 === 0) (major.push({ x }), hours.push({ x, h }));
      else if (S.n === 1 || h === Sim.WORK[0] + LANE_HALF) minor.push(x);
    }
  if (S.n === 1) night.push({ a: at(0, h0), b: at(0, Sim.WORK[0]) }, { a: at(0, Sim.WORK[1]), b: at(0, h1) });
  return { major, minor, hours, night };
}
// A lane's row: the person's portrait at its left, in the gutter (a tap opens their panel), and its bars (a household's lane: its head's, named by its farm).
const laneOf = (id, bars, name = '') =>
  `<div class="u2-lrow u2-lane" data-m="${id}"><i class="u2-lwho" role="button" data-hud="faceof" data-pawn="${id}" ` +
  `title="${esc(name || st.pawns[id].given)}">` +
  `${faceImg(id, 'face')}</i>${bars}</div>`;
// The other lanes the role shows: the household's head, its other members; the alderman, the head of each other household of the
// village. [{id, name, hid}]
function laneOthers() {
  const role = typeof bRole === 'function' ? bRole() : 'pawn',
    { id, hh, f } = playedHouse(),
    alive = (m) => st.pawns[m] && st.pawns[m].died === null;
  if (role === 'household' && hh)
    return hh.members.filter((m) => m !== id && alive(m)).map((m) => ({ id: m, name: '', hid: hh.id }));
  if (role === 'village' && f) {
    const v = st.villages[f.village];
    return v.farmsteads
      .map((fid) => st.farmsteads[fid])
      .filter((g) => g.household !== null && g.household !== hh.id)
      .map((g) => ({ id: st.households[g.household].holder, name: g.name, hid: g.household }))
      .filter((L) => L.id !== null && alive(L.id));
  }
  return [];
}
// A lane's bar maker for person L: bar(kind, t0, t1, tag) draws one bar from t0 to t1 game hours, pinned as the plan's own bars are, by
// its kind and its count among them (tag apart), its hours pushed to the lane's overlaps (iv; null: none); cls its look ('other', or
// 'other ext': set by its household, Kim 4 Dec).
function laneBarOf(L, S, pins, iv, cls = 'other') {
  const n = { i: 0 },
    seen = {};
  return (kind, t0, t1, tag = '', say = '') => {
    const c = `${tag}${kind}`,
      p = pins ? lanePin(pins, `o:${L.id}:${c}:${(seen[c] = (seen[c] || 0) + 1)}`, Math.max(st.t, t0), t1, NaN) : null,
      u0 = p ? p.t0 : Math.max(st.t, t0),
      u1 = p ? p.t1 : t1,
      a = S.x(u0),
      b = Math.max(a + 0.5, S.x(u1)),
      key = `o:${L.id}:${tag}${n.i++}`,
      on = ui.lpop === key;
    if (iv) iv.push({ a: u0, b: u1, name: kindName(kind) });
    LANE_POPS[key] = { icon: actIcon(KIND_ICON[kind] || 'hoe'), name: kindName(kind), t0: u0, t1: u1, say };
    return (
      `<button type="button" class="u2-lbar ${cls}${on ? ' sel' : ''}" data-lp="${key}" ` +
      `style="left:min(${lanePct(a)}, 100% - 22px);width:${lanePct(b - a)}" aria-expanded="${on}" ` +
      `aria-label="${esc(`${st.pawns[L.id].given}: ${kindName(kind)}`)}" title="${esc(kindName(kind))}">` +
      `${actIcon(KIND_ICON[kind] || 'hoe')}</button>`
    );
  };
}
// The concrete plan of a member who plans for itself, as pawn `who` reckons it (sim/ahead agenda's days: its household's tasks at their
// hours, 'day'; its own tasks in the gaps, 'task'), from now: [{what, kind, from, to}]; null for a pawn that does not plan for itself.
function laneLaid(id, who) {
  if (Sim.controlOf(st, id).auto) return null;
  const A = id === who && id === played() ? agendaNow() : VB['sim/ahead'].agenda(st, id, who, false),
    segs = A && A.days ? A.days.flat().filter((g) => g.kind && g.to > st.t) : [];
  return segs.some((g) => g.what === 'day' || g.what === 'task') ? segs : null;
}
// The name of the head of pawn id's household, as a task's panel names who set it ('the household' with none).
const laneHeadName = (id) => {
  const hid = st.pawns[id].household,
    h = hid === null ? null : st.households[hid].holder;
  return h === null || h === undefined || !st.pawns[h] ? 'the household' : st.pawns[h].given;
};
// Hours as the panels say them: one decimal, "h".
const laneH = (x) => `${Math.round(x * 10) / 10} h`;
// A game hour as a clock: "13:30".
const laneClock = (t) => {
  const m = Math.round((((t % 24) + 24) % 24) * 60);
  return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};
// The household's tasks in the played member's own lane (Kim, 4 Dec: the plan view shows the pawn's concrete plan; a task set by another
// has a gold border): its 'day' pieces (segs: laneLaid's), over its own tasks' bars, their hours in the lane's overlaps (iv).
function laneDayBars(S, pins, iv, segs) {
  const id = played(),
    due = (st.agents[id] && st.agents[id].due) || [],
    bar = laneBarOf({ id }, S, pins, iv, 'other ext'),
    late = laneBarOf({ id }, S, pins, iv, 'other ext late'),
    // laid past its window's end (sim/obliged): red, it will cost opinion and goodwill (Kim, 4 Dec)
    win = (key) => due.find((x) => !x.judged && x.key === key),
    past = (g) => !!win(g.key) && g.to > win(g.key).end + 1e-6,
    head = laneHeadName(id),
    // what a household task's panel says (Kim, 4 Dec: the problems unfolded on a tap): who set it, by when, and what is wrong
    says = (key, laidEnd) => {
      const x = win(key);
      if (!x) return `Set by ${head}.`;
      const by = laneClock(x.end),
        done = `${laneH(x.worked)} of ${laneH(x.given)} done`;
      const set = `Set by ${head}, due by ${by}; ${done}.`,
        cost = `${head} will think less of you, and you will owe the hours.`;
      if (laidEnd === null) return `${set} Not planned in time: if it is not done by ${by}, ${cost}`;
      if (laidEnd > x.end + 1e-6) return `${set} Planned to end at ${laneClock(laidEnd)}, after it is due: ${cost}`;
      return set;
    },
    laid = (segs || []).filter((g) => g.what === 'day'),
    // a window its plan no longer lays (the household gave the work to another while it went its own way) and that it has
    // spent time away from: red to the window's end, still owed
    owed = due.filter(
      (x) => !x.judged && x.away > 0.15 && x.end > st.t && !laid.some((g) => g.key === x.key) && st.jobs.has(x.key),
    );
  return (
    laid
      .map((g) =>
        (past(g) ? late : bar)(
          g.kind,
          g.from,
          g.to,
          'd',
          g.kind === 'wedding' || g.kind === 'hired' ? '' : says(g.key, g.to),
        ),
      )
      .join('') +
    owed.map((x) => late(st.jobs.get(x.key).kind, Math.max(st.t, x.from), x.end, 'w', says(x.key, null))).join('')
  );
}
// Another person's bars: a member who plans for itself, its concrete plan (its household's tasks and its own between them, laneLaid);
// else what its household's day gives it, laid end to end from now (Sim.strip's today, VB-477's timetable, as the played pawn reckons
// it), its working hours carried past the nights; else its own agenda.
function laneBars(L, S, pins = null, iv = [], mine = new Set()) {
  const T = Sim.strip(st, { type: 'household', id: L.hid }, 'today', played()),
    row = T && T.rows.find((r) => r.id === L.id),
    sleep = (planNow() || {}).sleep || null,
    at = (h) => VB['sim/ahead'].past(st.t, h, sleep),
    bar = laneBarOf(L, S, pins, iv),
    laid = laneLaid(L.id, played()),
    // the hours its faith claims today, its work laid round them (sim/holytime)
    holy = VB['sim/holytime'].claimOf(st, L.id),
    rite =
      (holy && holy.to > st.t ? bar(holy.kind, holy.from, holy.to, 'h', 'Work rests while the parish gathers.') : '') +
      // the days it is hired to other farms with its head's yes (sim/hireahead)
      VB['sim/ahead']
        .hiredDays(st, L.id)
        .map((g) => bar(g.kind, g.from, g.to, 'a', `Hired for the day. ${st.pawns[L.id].given}’s own work waits.`))
        .join('');
  if (laid)
    return laid
      .filter((g) => (g.what === 'day' || g.what === 'task') && !mine.has(g.key))
      .map((g) => bar(g.kind, g.from, g.to, g.what === 'day' ? '' : 't'))
      .join('');
  if (row && row.list && row.list.entries.length)
    return row.list.entries
      .filter((e) => e.end.mid > e.start.mid && !mine.has(e.key)) // the plan's own tasks: drawn as its bars
      .flatMap((e) => VB['sim/holytime'].around(st, L.id, at(e.start.mid), at(e.end.mid)).map((x) => bar(e.kind, ...x)))
      .concat(rite)
      .join('');
  const A = Sim.agenda(st, L.id);
  return A
    ? [...(A.queue || []), ...(A.plan || [])]
        .filter(
          (e) => e.kind && Number.isFinite(e.starts) && Number.isFinite(e.ends) && e.ends > st.t && !mine.has(e.key),
        )
        .map((e) => bar(e.kind, e.starts, e.ends))
        .concat(rite)
        .join('')
    : rite;
}
// Who works the job of `key` though nobody is named for it, in words; '' with none.
function laneAtIt(key) {
  const j = key ? st.jobs.get(key) : null,
    names = j ? j.claims.map((m) => st.pawns[m].given) : [];
  return names.length ? `${names.join(' and ')} ${names.length > 1 ? 'are' : 'is'} free and at it now.` : '';
}
// The hours [from, to] the household's day gives the task of `key` on the lane of a member who does it, from now, or null.
function laneDayAt(key) {
  const { hh } = playedHouse(),
    T = hh && Sim.strip(st, { type: 'household', id: hh.id }, 'today', played()),
    sleep = (planNow() || {}).sleep || null;
  for (const r of (T && T.rows) || [])
    for (const e of (r.list && r.list.entries) || [])
      if (e.key === key && e.end.mid > e.start.mid)
        return [e.start.mid, e.end.mid].map((h) => VB['sim/ahead'].past(st.t, h, sleep));
  return null;
}
// The other lanes' bars, kept: a lane is worked out again when what lays it has changed (its person's job, own plan or orders, its household's
// plan or day, the played pawn's tasks), when the player acts or the strip's days turn, and at most LANE_KEEP_MS of the player's time after
// it was, for the ends that run late. Most lanes stand as they were from one drawing to the next.
const LANE_KEEP_MS = 1000;
const lanesKept = new Map(); // by pawn: {st, by (what laid it, as a string), map (the pins it is laid on), at, bars, iv, pins}
function laneKept(L, S, pins, iv, mine) {
  const plan = st.plans.households.get(L.hid),
    own = VB['sim/steps'].planFor(st, 'pawn', L.id),
    day = plan && plan.day,
    a = st.agents[L.id],
    by = [
      `${played()}|${u2Epoch}|${ui.lpop}|${S.day0}|${S.n}|${a.job ? a.job.key : ''}|${Sim.controlOf(st, L.id).queue.length}`,
      plan ? plan.last : '',
      day ? `${day.made}|${day.edited ? day.edited.t : ''}|${day.lists[L.id]}|${day.hours ? day.hours[L.id] : ''}` : '',
      own ? `${own.last}|${own.ahead.map((s) => s.id)}` : '',
      VB['sim/ahead'].hiredDays(st, L.id).length,
      [...mine],
    ].join(';'),
    now = performance.now();
  let K = lanesKept.get(L.id);
  if (!K || K.st !== st || K.by !== by || K.map !== pins.map || now - K.at >= LANE_KEEP_MS) {
    const over = [],
      drawn = new Set();
    K = { st, by, map: pins.map, at: now, bars: laneBars(L, S, { ...pins, drawn }, over, mine), iv: over, pins: drawn };
    lanesKept.set(L.id, K);
  }
  iv.push(...K.iv);
  for (const id of K.pins) pins.drawn.add(id);
  return K.bars;
}
// The bar of a task of the plan (X: the scale S, the task t, its entry e, its place i, its verdict v, its name, its kept mark, its share
// done in words, `inside` what a crop's bar shows beside its icon, page/ui2crop) from its pin's start to its end; `cls` its look beside.
// {html, c (its right edge, %)}
function laneTaskBar({ S, t, i, is, v, name, keep, doneWord, inside }, pin, cls = '') {
  const a = S.x(pin.t0),
    c = Math.max(a + 0.5, S.x(pin.t1));
  const html =
    `<button type="button" class="u2-lbar mine${cls} v${VERDICT_TONE[v] || 0}${v ? '' : ' none'}${pin.t1 >= S.end ? ' more' : ''}` +
    `%SEL%" data-lp="%LP%" data-i="${i}" data-is="${is.join(' ')}" ` +
    `style="left:min(${lanePct(a)}, 100% - 22px);width:${lanePct(c - a)};--done:${(pin.frac * 100).toFixed(1)}%${laneRoom(S, pin)}" ` +
    `aria-label="${esc(`${name}: ${laneDate(pin.t0)} to ${laneDate(pin.t1)}${v ? `, ${v}` : ''}${doneWord}`)}" title="${esc(name)}">` +
    `${taskIcon(t)}${keep}${inside ? inside(a, c) : ''}</button>`;
  return { html, c };
}
// The bar of a task not laid in the days ahead: a dashed square at the lane's start.
const laneUnlaidBar = ({ t, i, is, name, keep }) =>
  `<button type="button" class="u2-lbar mine unlaid%SEL%" data-lp="%LP%" data-i="${i}" data-is="${is.join(' ')}" style="left:0;width:22px" ` +
  `aria-label="${esc(`${name}: not laid in the days ahead`)}" title="${esc(name)}">${taskIcon(t)}${keep}</button>`;
// A task done when there is time (sim/ahead spareWork), on the row of its own: a chip, no hour told for it.
const laneSpareBar = ({ t, i, is, name, keep }) =>
  `<button type="button" class="u2-lbar mine spare%SEL%" data-lp="%LP%" data-i="${i}" data-is="${is.join(' ')}" ` +
  `aria-label="${esc(`${name}: when there is time`)}" title="${esc(name)}">${taskIcon(t)}${keep}</button>`;
// What a row that is no person's holds, told by a tap on the mark in its gutter (Kim, 28 Dec 2026: "Why are they there?").
const LANE_SAY = {
  unset: 'Planned work given to nobody by name: whoever is free takes it. Drag it onto a person to give it to them.',
  spare:
    'Clay and stone nobody is waiting for: dug when there is time, on no day. Drag it onto a person to give it to them.',
};
// A row's mark in the gutter, a button to its panel: `key` the row's, its icon, name and sentence.
function laneMark(key, icon, name, say) {
  const lp = `why:${key}`;
  LANE_POPS[lp] = { icon: actIcon(icon), name, say };
  return (
    `<i class="u2-lwho none" role="button" data-lp="${lp}" title="${name}" aria-label="${name}: what this row is" ` +
    `aria-expanded="${ui.lpop === lp}">${actIcon(icon)}</i>`
  );
}
// A task of the plan as the strip shows it: the task t, its place i, its entry e, its verdict v, its deadline d and whether it is at risk,
// its pin, its bars where the household has a timetable (`table`), the lanes it is drawn on (`on`), and what its panel shows (pop). Where
// it stands for several fields of a crop, page/ui2crop makes one of them all: `is` their places, `keys` their jobs.
function laneTask({ A, P, S, pins, table }, t, s, i, on) {
  const e = taskEntry(A, t),
    v = e ? entryVerdict(e) : null,
    d = laneDeadline(e),
    // the lane's own word: a task whose end falls past its window, or tight with its deadline in the days at full width, is marked
    // though the plan's step is not at risk (a harvest is laid on the ripening, which may fall a day before the frost)
    late = v === 'late',
    near = v === 'tight' && d && d.t < (S.day0 + LANE.full) * Sim.DAY,
    frost = frostRisk(e, P), // ends after the earliest frost (page/ui2alerts)
    short = !!s && s.state === 'at-risk',
    pc = `t:${i}`,
    // its bars in the table: one a stretch, on each lane it is worked on (none: its work is gone, or stands for another task's)
    bars = table
      ? [...table].flatMap(([m, row]) => row.filter((b) => b.i === i).map((b) => Object.assign(b, { m })))
      : null,
    laid = e && Number.isFinite(e.ends) && Number.isFinite(e.starts),
    // the work left, the chain's steps to sowing counted in: the task's own hours, not those its hands would take, which change with who
    // is given it and not with what is done (Kim, 30 Dec 2026: "how can there be progress on the unassigned field?")
    left = e && e.hours ? e.toil + (e.then ? e.then.toil : 0) : NaN,
    // done by another member: its hours in the household's day, as that member's lane lays them
    dayAt = !bars && !laid && t.key ? laneDayAt(t.key) : null,
    given = laid && !bars && laneGiven(pins, lanePinId(t), on.join()), // to others than when its pin was laid
    // laid now, its pin laid or extended; not laid now (under way, or waiting), its pin as it stands: the plan set holds
    // a task the player dropped at an hour stands there (step.start, Kim, 17 Dec), for the hours the estimate gives it
    pin = bars
      ? (bars.find((b) => b.first) || {}).pin || null
      : laid
        ? lanePin(
            pins,
            lanePinId(t),
            Math.max(st.t, e.starts),
            e.ends,
            left,
            t.key ?? null,
            s ? s.start : undefined,
            e.key,
          )
        : dayAt
          ? lanePin(pins, lanePinId(t), ...dayAt, left, t.key, s ? s.start : undefined)
          : pins.map.get(lanePinId(t)) || null;
  if (pin && bars) lanePinDone(pin, left);
  if (pin && !laid && !bars && st.t > pin.t1) pin.t1 = st.t; // still in the plan past its end: it takes longer
  if (given)
    ((pin.long = 0), (pin.t1 = pin.t0 > st.t ? laneShift(Math.max(st.t, e.starts), e.ends, pin.t0, P.sleep) : e.ends));
  if (pin && !bars) ((pin.lanes = on), (pin.by = on.join()));
  for (const b of bars || []) {
    b.pin.lanes = [b.m];
  }
  const pop = {
    icon: taskIcon(t),
    name: laneShort(t),
    i,
    hands: s && s.who && s.who.length ? [...s.who] : (bars && e && e.who) || [],
    hours: e && e.hours ? e.hours.mid : undefined,
    most: e && e.hours ? e.hours.hi : undefined, // if it goes slowly
    spare: !!(e && e.spare),
    patches: A.lanes ? VB['sim/ahead'].patchDays(st, A.lanes, e ? e.key : t.key) : null, // a field's, by the day (page/ui2lpop)
    t0: pin ? pin.t0 : undefined,
    t1: pin ? pin.t1 : e ? e.ends : undefined,
    frac: pin ? pin.frac : 0, // its share done: the green ring round its icon, as its pin's on the map
    say: s && s.who && s.who.length ? '' : laneAtIt(e ? e.key : t.key),
    steps: laneTaskSteps(t, e, lanePinId(t)), // its steps in order, done ones too (page/ui2lpop)
  };
  LANE_POPS[pc] = pop;
  return {
    S,
    t,
    s,
    e,
    i,
    is: [i],
    keys: e ? [e.key] : [],
    v,
    d,
    late,
    risk: short || late || near || !!frost,
    riskWord: frost && !late && !near && !short ? 'Frost may come first' : 'At risk',
    name: `${i + 1}. ${jobName(t.kind, t.key)}`,
    pc,
    deadPc: pc,
    riskPc: pc,
    keep: s && s.kept ? `<i class="u2-lkeep" aria-label="Kept">${actIcon('pin')}</i>` : '',
    doneWord: pin && pin.frac >= 0.01 ? `, ${Math.round(pin.frac * 100)}% done` : '',
    bars,
    pin,
    lanes: on,
    pop,
  };
}
// The panel's key of a task's bar on lane m: the played pawn's and the rows that are no person's are keyed by the task alone.
const laneKey = (pc, m) => (m === played() || m === 'u' || m === 'w' ? pc : `${pc}@${m}`);
// The lane's HTML: the days' heads, a lane a person, a row a window with nothing planned.
function laneHTML(A, P) {
  const S = laneScale(),
    steps = laneSteps(),
    gaps = planGapsShown(),
    lying = laneLying(),
    pins = Object.assign(lanePinsFor(P), { drawn: new Set() }),
    ivs = new Map(), // each lane's bars as game hours {a, b, i (a task of the plan's place in it)}: where they overlap, and what a half day holds (laneStartAt)
    ivOf = (m) => (ivs.has(m) ? ivs.get(m) : (ivs.set(m, []), ivs.get(m))),
    // the plan's own tasks by key: a task by key's, and a task at a tile's step under way (its agenda entry's key, sim/ahead)
    mine = new Set(
      [...P.tasks.map((t) => t.key), ...((A && A.plan) || []).map((e) => e.key)].filter(
        (k) => k !== undefined && k !== null,
      ),
    ),
    table = laneTable(A, P), // an automatic household's timetable, its members' bars (page/ui2pins)
    others = laneOthers().map((L) => ({
      ...L,
      bars: table && table.has(L.id) ? '' : laneKept(L, S, pins, ivOf(L.id), mine), // the table's own: laid below
    })); // the other lanes' bars: the strip shows for them alone too
  if (table) (laneSettle(pins, table), laneTrimDone(pins, table));
  // shown even with nothing on it: its button beside the mode selector puts it away (Kim, 2 Dec), and its lanes show who there is
  const D = Sim.DAY,
    now = S.x(st.t);
  let head = '';
  for (let i = 0; i < S.n; i++) {
    const c = Sim.cal((S.day0 + i) * D),
      first = i === 0 || c.sday === 0,
      word = i === 0 ? 'Today' : first ? `${Sim.SEASONS[c.season]} ${c.sday + 1}` : String(c.sday + 1);
    head +=
      `<span class="${c.sday === 0 && i ? 'turn' : ''}" style="left:${lanePct(S.at[i])};width:${lanePct(S.w[i])}"` +
      ` title="${esc(laneDate((S.day0 + i) * D))}">${S.w[i] >= 5 || first ? esc(word) : ''}</span>`;
  }
  // the columns behind the rows: the full days and the compressed rest; the ticks under the heads (Kim, 2 Dec: a tick on the day span
  // too, and minor ticks on all three)
  const T = laneTicks(S),
    grid =
      T.night.map((g) => `<i class="night" style="left:${lanePct(g.a)};width:${lanePct(g.b - g.a)}"></i>`).join('') +
      T.minor.map((x) => `<i class="minor" style="left:${lanePct(x)}"></i>`).join('') +
      T.major.map((m) => `<i style="left:${lanePct(m.x)}"></i>`).join('');
  head += T.major.map((m) => `<b class="u2-ltick" style="left:${lanePct(m.x)}"></b>`).join('');
  head += T.minor.map((x) => `<b class="u2-ltick minor" style="left:${lanePct(x)}"></b>`).join('');
  head += T.hours
    .filter((m) => m.x > 14) // clear of "Today"
    .map((m) => `<em class="u2-lhour" style="left:${lanePct(m.x)}">${m.h}</em>`)
    .join('');
  // a deadline's mark: an icon on a line at its hour, past the lane's end at the end with an arrow
  const dead = (d, pc, late, name) => {
    const out = d.t >= S.end,
      x = out ? 100 : S.x(d.t);
    return (
      `<button type="button" class="u2-ldead${late ? ' late' : ''}${out ? ' out' : ''}" data-pc="${esc(pc)}" style="left:${lanePct(x)}"` +
      ` aria-label="${esc(`${name}: deadline, ${d.what}, ${laneDate(d.t)}`)}" title="${esc(`${d.what}, ${laneDate(d.t)}`)}">${laneDeadIcon(d)}</button>`
    );
  };
  // the lanes a task of the plan is drawn on: the members it is given to by name (the plan's step), else the row of work given to no one,
  // 'u', also while whoever is free works it (Kim, 3 Dec: "a task should only be shown in the lane it is assigned to; if it is defined,
  // but currently unassigned, it should sit in an unassigned row"; 28 Dec: a task dragged there stays there). A member given it whose
  // lane the role does not show gets a lane of its own.
  const shown = new Set([played(), ...others.map((L) => L.id)]),
    own = VB['sim/steps'].headOf(st, played()) === null, // the plan is the played pawn's own, not its household's: its lane
    laneFor = (t, s) => (s && s.who && s.who.length ? s.who : own ? [played()] : ['u']),
    free = []; // the unassigned row's lines, each by the end (%) of its last bar: bars at the same hours stand under one another
  let rows = '';
  const laidMe = VB['sim/steps'].headOf(st, played()) === null ? laneLaid(played(), played()) : null, // its concrete plan
    lanes = new Map(); // a lane's bars of the plan's tasks, by pawn: the played pawn's tasks one after another, as it follows them
  const tasks = laneCrops(
    A,
    P.tasks.map((t, i) => laneTask({ A, P, S, pins, table }, t, steps[i], i, laneFor(t, steps[i]))),
    table,
    P.sleep,
  ); // the fields of a crop put together, one bar for them (page/ui2crop)
  if (ui.lseek !== null) laneFound(tasks);
  // bar `html` of task or crop x on lane m, its panel keyed by the lane
  const put = (x, m, bar) => {
    let html = bar;
    if (m === 'u') {
      const a = x.pin ? Math.min(S.x(x.pin.t0), 93) : 0, // one that starts past the days shown stands at their end
        k = free.findIndex((end) => end <= a + 0.01),
        line = k < 0 ? free.length : k;
      free[line] = Math.max(a + 7, x.pin ? S.x(x.pin.t1) : 0); // 7: a bar's least width, its icon's, on a phone
      html = `<span class="u2-lsub" style="top:${line * LANE.row}px">${bar}</span>`;
    }
    const key = laneKey(x.pc, m);
    LANE_POPS[key] = x.pop;
    lanes.set(
      m,
      (lanes.get(m) || '') +
        html
          .replaceAll('%LP%', key)
          .replaceAll('%SEL%', x.is.some((i) => ui.pc === `t:${i}`) || ui.lpop === key ? ' sel' : ''),
    );
  };
  for (const x of tasks) {
    const { t, e, d, pin, risk } = x,
      mark = d ? dead(d, x.deadPc, x.v === 'late', x.name) : '',
      riskMark = (left) =>
        `<button type="button" class="u2-lrisk" data-pc="${x.riskPc}" style="left:${left}" ` +
        `aria-label="${esc(`${x.name}: ${x.late ? 'too late' : x.riskWord.toLowerCase()}`)}" title="${x.late ? 'Too late' : x.riskWord}">!</button>`;
    if (x.bars) {
      // an automatic household's: a bar a stretch, on the lane it is worked on, those within the days shown; the mark of its deadline and
      // of its risk with the first
      const shownBars = x.bars.filter((b) => b.pin.t0 < S.end);
      shownBars.forEach((b, k) => {
        ivOf(b.m).push({ a: b.pin.t0, b: b.pin.t1, name: kindName(t.kind), i: x.i });
        const { html, c } = laneTaskBar(x, b.pin, b.first ? '' : ' ghost');
        put(x, b.m, (k ? '' : mark) + html + (risk && !k ? riskMark(`min(${lanePct(c)}, 100% - 9px)`) : ''));
      });
      if (e && e.spare) put(x, 'w', laneSpareBar(x));
      else if (!x.bars.length && e && e.stands && e.hours && !e.who.length) put(x, 'u', mark + laneUnlaidBar(x));
      continue;
    }
    const late = new Map(); // the bar on the lane of one who comes to it later than the first
    let r = '',
      bar = ''; // the bar alone: a ghost of it on the other participants' lanes
    if (pin) {
      // a member's own task laid round its household's (laneLaid): the hours it is laid in, piece by piece, count to the overlaps
      const parts = laidMe ? laidMe.filter((g) => g.what === 'task' && x.keys.includes(g.key)) : [],
        holds = laneHolds(x, P.sleep);
      for (const m of x.lanes)
        if (m === played() && parts.length)
          for (const g of parts) ivOf(m).push({ a: g.from, b: g.to, name: kindName(t.kind), i: x.i });
        else if (m !== 'u') {
          // round the hours its faith claims today, as its day's other work (laneBars): the rite is no overlap
          const hers = holds.flatMap((h) => VB['sim/holytime'].around(st, m, ...h)),
            helps = m === x.lanes[0] ? hers : laneHelps(hers, ivOf(m));
          if (helps[0][0] > pin.t0) late.set(m, laneTaskBar(x, { ...pin, t0: helps[0][0], frac: 0 }, ' ghost').html);
          for (const [a, b] of helps) ivOf(m).push({ a, b, name: kindName(t.kind), i: x.i });
        }
      const B = laneTaskBar(x, pin);
      bar = B.html;
      r += bar;
      if (risk) r += riskMark(`min(${lanePct(B.c)}, 100% - 9px)`);
    } else {
      bar = laneUnlaidBar(x);
      r += bar + (risk ? riskMark('24px') : '');
    }
    r = mark + r;
    // its lane: the played pawn's, or each member's the plan gives it to (Kim, 2 Dec); a bar a lane, its panel keyed by the lane. Worked by
    // several, it is an ordinary task on the first's lane and a ghost (dashed, paler) on the others' (Kim, 15 Dec)
    x.lanes.forEach((m, k) =>
      put(x, m, k ? late.get(m) || bar.replace('class="u2-lbar mine', 'class="u2-lbar mine ghost') : r),
    );
  }
  // a round with ordered goods under way (page/ui2sell)
  const sale = sellBar(S);
  if (sale) lanes.set(sale.who, (lanes.get(sale.who) || '') + sale.html);
  // the other lanes' bars no longer in their day's timetable: done, their pins let go (a later one of the same kind is pinned anew)
  for (const id of [...pins.map.keys()]) if (id.startsWith('o:') && !pins.drawn.has(id)) pins.map.delete(id);
  // the plan's tasks finished today: shrunk to their finish, all done, to the day's end
  for (const p of pins.map.values())
    if (p.gone !== null) {
      const a = S.x(p.t0),
        b = Math.max(a + 0.5, S.x(p.t1)),
        g =
          `<i class="u2-lbar mine finished" ` +
          `style="left:min(${lanePct(a)}, 100% - 22px);width:${lanePct(b - a)}${table ? ';min-width:0' : ''}" title="Done"></i>`;
      for (const m of p.lanes || ['u']) lanes.set(m, g + (lanes.get(m) || '')); // on the lanes it was drawn on
    }
  const tableBars = (m) => (table && table.has(m) ? laneTableOthers(S, m, table.get(m), ivOf(m)) : '');
  rows += laneOf(
    played(),
    (lanes.get(played()) || '') +
      tableBars(played()) +
      laneDayBars(S, pins, ivOf(played()), laidMe) +
      laneOverHTML(S, ivOf(played()), played()),
  );
  rows += others
    .map((L) =>
      laneOf(L.id, L.bars + tableBars(L.id) + (lanes.get(L.id) || '') + laneOverHTML(S, ivOf(L.id), L.id), L.name),
    )
    .join('');
  for (const [m, bars] of lanes)
    if (m !== 'u' && m !== 'w' && !shown.has(m)) rows += laneOf(m, bars + laneOverHTML(S, ivOf(m), m));
  // the clay and stone dug when there is time (Kim, 28 Dec): chips side by side, on no day; a row only while there are any
  if (lanes.has('w'))
    rows +=
      `<div class="u2-lrow u2-lane spare" data-m="w">` +
      `${laneMark('w', 'wait', 'When there is time', LANE_SAY.spare)}<span class="u2-lspare" style="left:${lanePct(now)}">${lanes.get('w')}</span></div>`;
  // the row of the plan's work no one is given yet: shown always, empty too
  rows +=
    `<div class="u2-lrow u2-lane unset" data-m="u" style="height:${Math.max(1, free.length) * LANE.row}px">` +
    `${laneMark('u', 'queue', 'Not assigned', LANE_SAY.unset)}${lanes.get('u') || ''}</div>`;
  for (const g of gaps) {
    const pc = `g:${g.tile}`,
      name = TILE_CHAINS[g.goal].name,
      b = g.deadline.t >= S.end ? 100 : S.x(g.deadline.t),
      span = `left:${lanePct(now)};width:${lanePct(Math.max(3, b - now))}`;
    rows +=
      `<div class="u2-lrow">${dead(g.deadline, pc, false, name)}` +
      `<button type="button" class="u2-lgap${ui.pc === pc ? ' sel' : ''}" data-pc="${pc}" style="${span}" ` +
      `aria-label="${esc(`${name}: nothing planned, ${fmtDays(g.days)} left before ${g.deadline.what}`)}" title="${esc(`${name}: nothing planned`)}">` +
      `${TILE_CHAINS[g.goal].icon()}</button></div>`;
  }
  for (const x of lying) {
    const pc = `l:${x.tile}/${x.kind}`,
      name = LYING_NAME[x.kind] || 'Goods',
      b = x.deadline.t >= S.end ? 100 : S.x(x.deadline.t);
    rows +=
      `<div class="u2-lrow">${dead(x.deadline, pc, true, name)}` +
      `<button type="button" class="u2-lgap lie${ui.pc === pc ? ' sel' : ''}" data-pc="${pc}" ` +
      `style="left:${lanePct(now)};width:${lanePct(Math.max(3, b - now))}" ` +
      `aria-label="${esc(`${name} left out: lost at the frost, ${laneDate(x.deadline.t)}, unless fetched`)}" title="${esc(`${name} left out`)}">` +
      `${goodIcon(LYING_ICON[x.kind] || 'tile')}</button>` +
      (x.deadline.t < (S.day0 + LANE.full) * D // the "!" once the frost is within the days at full width
        ? `<button type="button" class="u2-lrisk" data-pc="${pc}" style="left:min(${lanePct(b)}, 100% - 9px)" ` +
          `aria-label="${esc(`${name}: at risk`)}" title="At risk">!</button>`
        : '') +
      '</div>';
  }
  const span = laneSpan();
  // the strip made much larger, or back (Kim, 15 Dec): a button beside the span's
  head +=
    `<button type="button" class="u2-lbig" data-hud="lanebig" aria-pressed="${!!ui.laneBig}" ` +
    `aria-label="${ui.laneBig ? 'Make the plan smaller' : 'Make the plan larger'}" title="${ui.laneBig ? 'Smaller' : 'Larger'}">` +
    `${actIcon(ui.laneBig ? 'reduce' : 'enlarge')}</button>`;
  head +=
    `<button type="button" class="u2-lspan" data-hud="lanespan" aria-label="${esc(`${span.say}: tap for another span`)}" ` +
    `title="${esc(span.say)}">${span.label}</button>`;
  // the role the lanes are for, cycled through those the played pawn holds (Kim, 2 Dec)
  if (typeof bRoles === 'function' && bRoles().length > 1) {
    const R = BROLES.find((r) => r.k === bRole());
    head +=
      `<button type="button" class="u2-lrole" data-hud="lanerole" aria-label="${esc(`${R.name}: tap for another role`)}" ` +
      `title="${esc(R.name)}">${R.icon()}</button>`;
  }
  ui.laneS = S; // the scale the now-marker is placed on, each frame (laneNow)
  ui.laneIv = ivs; // the hours each lane holds, as drawn: a task dropped on a week's span stands behind them (laneStartAt)
  return `<div class="u2-lhead">${head}</div><div class="u2-lbody">${grid}<u class="u2-lnow" style="left:${lanePct(now)}"></u>${rows}</div>`;
}
// The plan strip is shown or put away by its button beside the mode selector (Kim, 2 Dec; ui.planOff, page state); shown, it is drawn
// whether the plan is followed or the household plans for the pawn (automatic behaviour on).
function renderAhead(A, P) {
  const on = !ui.planOff && !ui.planAside && !ui.proj.on;
  patchHTML(u2.planbtn, actIcon('queue')); // the lanes of work ahead, apart from the Plan mode's own icon
  u2.planbtn.setAttribute('aria-pressed', String(on));
  u2.planbtn.setAttribute('aria-label', on ? 'The plan: tap to put it away' : 'The plan: tap to show it');
  u2.planbtn.title = 'Plan';
  const html = on && P && A ? laneHTML(A, P) : '';
  u2.ahead.hidden = !html;
  u2.ahead.classList.toggle('big', !!ui.laneBig);
  // what stays is left standing, so the strip keeps its scroll: reading it back here had the browser lay the page out in the draw
  if (html && html !== ui.aheadHTML) patchHTML(u2.ahead, (ui.aheadHTML = html));
  placeLanePop();
}
// The now-marker, placed at every frame from the game's hour as it is, between the strip's redraws (Kim, 2 Dec: its movement should
// be smooth; redrawn with the strip only, it stepped a quarter of a game hour at a time): on the scale of the strip's last draw.
function laneNow() {
  const S = ui.laneS,
    u = !u2.ahead.hidden && S ? u2.ahead.querySelector('.u2-lnow') : null;
  if (u) u.style.left = lanePct(S.x(st.t));
}
// ---- the task's card: icons and numbers first, the words behind its "i" (Kim: "informational text should be used sparingly, and
// only after at least one click") ----
// A fact of the card: {k, icon (HTML), n (a number or '' beside it), cls, label (its name to a screen reader), why (its sentence, shown on
// a tap of the chip or of "i"), chip (false: a sentence behind "i" with no chip of its own)}. Every chip has its why: missing information
// on expansion is a bug.
// A task's short name, a label: "Harvest", "Cottage".
const LANE_SHORT = {
  melting: 'Melt down',
  plant: 'Plough and sow', // one job, each patch of the field sown as it is ploughed (sim/fieldwork)
  hay: 'Hay',
  harvest: 'Harvest',
  farmstead: 'Farmstead',
  wood: 'Felling',
  give: 'Gift',
  firewood: 'Firewood',
  upgrade: 'Build',
  stonebase: 'Foundation',
  tileroof: 'Tile roof',
  stonewalls: 'Stone walls',
  outbuilding: 'Outbuilding',
  publicwork: 'Gift',
};
const laneShort = (t) =>
  (t.kind === 'upgrade' || t.kind === 'outbuilding') && t.what && LADDER[t.what]
    ? LADDER[t.what].name
    : giftName(t) || (forgeWare(t) && forgeName(forgeWare(t))) || LANE_SHORT[t.kind] || jobName(t.kind, t.key);
// The day of the season a game hour falls on: the chip's number for a date.
const laneDayN = (t) => String(Sim.cal(t).sday + 1);
// A second date after a first: its day alone in the same season ("10"), else in full.
const laneDayOf = (a, b) => (Sim.cal(a).season === Sim.cal(b).season ? laneDayN(b) : laneDate(b));
// Whole game days from today to game hour t (0: today).
const laneIn = (t) => Math.floor(t / Sim.DAY) - Math.floor(st.t / Sim.DAY);
const laneInWords = (t) => {
  const n = laneIn(t);
  return n <= 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${fmtDays(n)}`;
};
const LANE_VERDICT_ICON = { 'in time': 'vok', tight: 'vtight', late: 'vlate' };
const laneVerdictIcon = (v) => actIcon(LANE_VERDICT_ICON[v] || 'vok');
// A deadline as a fact: its icon and its day.
const laneDeadFact = (d, cls = '') => ({
  k: 'dead',
  icon: laneDeadIcon(d),
  n: laneDayN(d.t),
  cls,
  label: `Deadline: ${d.what}, ${laneDate(d.t)}`,
  why: `Deadline: ${d.what}, ${laneDate(d.t)} (${laneInWords(d.t)}). On the lane, the mark behind the bar.`,
});
// What a task waits for, as a fact: the hourglass, and beside it what it waits for and when.
function laneWaitFact(x) {
  const why = waitsWords(x),
    f = { k: 'wait', icon: actIcon('wait'), n: '', label: why, why };
  if (x.why === 'opens') {
    const n = laneIn(x.t);
    f.n = n <= 0 ? clockHour(Math.floor(x.t % Sim.DAY)) : String(n);
  } else if (x.why === 'before') ((f.icon += actIcon('queue')), (f.n = String(x.i + 1)));
  else if (x.why === 'routine' || x.why === 'vital') f.icon += actIcon(KIND_ICON[x.kind] || 'hoe');
  else if (x.why === 'sleep') ((f.icon += actIcon('idle')), (f.n = clockHour(x.until)));
  else if (x.why === 'hand') f.icon += actIcon('walk');
  return f;
}
// An agenda entry's verdict as a fact: the coloured ring (green in time, gold tight, red late), or null.
function laneVerdictFact(e) {
  const v = entryVerdict(e),
    d = laneDeadline(e);
  if (!v) return null;
  const word = v === 'late' ? 'Too late' : v === 'tight' ? 'Tight' : 'In time';
  return {
    k: 'verdict',
    icon: laneVerdictIcon(v),
    n: '',
    cls: `v${VERDICT_TONE[v]}`,
    label: v,
    why:
      `${word} for ${d ? d.what : 'its deadline'}` +
      (e.then ? `, ${e.then.crop} sown` : '') +
      ', by the settler’s estimate. Green in time, gold tight, red late.',
  };
}
// An agenda entry's work as a fact: the stopwatch and its span, the chain's steps to sowing counted in.
function laneWorkFact(e) {
  const more = e.then ? e.then.steps.reduce((n, x) => n + x.hours.mid, 0) : 0,
    steps = e.steps && e.steps.length ? e.steps.map((x) => kindName(x.kind).toLowerCase()).join(', ') : '';
  return {
    k: 'work',
    icon: actIcon('clock'),
    n: fmtWork(e.hours.mid + more, 'short'),
    label: `${fmtWork(e.hours.mid + more)} of work`,
    why:
      `Work: about ${fmtWork(e.hours.mid)}` +
      (e.hours.hi > e.hours.mid ? `, ${fmtWork(e.hours.hi)} if it goes slowly` : '') +
      (steps ? ` (${steps})` : '') +
      (e.rough ? ', roughly' : '') +
      (more ? `, then ${fmtWork(more)} more until ${e.then.crop} is sown` : '') +
      '.',
  };
}
// The facts of the plan's task i: what it waits for, its verdict, its work, its deadline, at risk; then the lane's and the pin's words.
function laneTaskFacts(t, e, i) {
  const out = [],
    v = e ? entryVerdict(e) : null,
    d = laneDeadline(e);
  if (TILE_CHAINS[t.kind] && t.step) {
    const nx = kindName(t.step).toLowerCase();
    out.push({
      k: 'step',
      icon: actIcon('next') + actIcon(KIND_ICON[t.step] || 'hoe'),
      n: '',
      label: `Next: ${nx}`,
      why: `Next step: ${nx}.`,
    });
  }
  const rf = recipeFact(t.kind, 'recipe');
  if (rf) out.push(rf);
  const sf = t.kind === 'raiseStone' ? stoneFact() : null;
  if (sf) out.push(sf);
  if (t.waits) out.push(laneWaitFact(t.waits));
  if (v) out.push(laneVerdictFact(e));
  if (e && e.hours) out.push(laneWorkFact(e));
  if (d) out.push(laneDeadFact(d, v === 'late' ? 'v2' : ''));
  const fr = e ? frostRisk(e, planNow()) : null;
  if (fr)
    out.push({
      k: 'frostrisk',
      icon: goodIcon('cold') + '<s>!</s>',
      n: '',
      cls: 'v1',
      label: 'Frost may come first',
      why:
        `The frost may come before it is done: as early as ${laneDate(fr.at)}, though most often later. ` +
        'Planned for the likeliest day; done before the earliest, it is safe.',
    });
  const s = laneSteps()[i];
  if (s && s.state === 'at-risk') {
    const h = s.risk ? Math.max(1, Math.round(s.risk.short)) : null;
    out.push({
      k: 'risk',
      icon: '<s>!</s>',
      n: h ? `${h}h` : '',
      cls: 'risk',
      label: 'At risk',
      why:
        `At risk: ${h ? `${plural(h, 'hour')} short` : 'short'} of being done` +
        (Number.isFinite(s.by) ? ` by ${laneDate(s.by * Sim.DAY)}` : '') +
        (loneHand()
          ? '.' // no other hand in the household to take it back (the playtest of 11 Dec: a lone settler was told the household would)
          : s.kept
            ? '. Kept: the household will not take it back, so it stays yours to finish or to leave undone.'
            : '. It may leave your plan once that day is past, and the household sees to it instead.') +
        ' On the lane, the red mark.',
    });
  }
  if (!e && !t.waits)
    out.push({ k: 'shut', icon: actIcon('wait'), n: '', label: 'Not open now', why: 'Its work is not open now.' });
  // behind "i" only: when it is laid on the lane, and how its pin reads on the land
  if (e && Number.isFinite(e.starts) && Number.isFinite(e.ends)) {
    const hi = laneHi(e, planNow()),
      same = hi === null || Math.floor(hi / Sim.DAY) === Math.floor(e.ends / Sim.DAY);
    out.push({
      k: 'lane',
      chip: false,
      icon: taskIcon(t),
      why:
        `On the lane: ${laneDate(Math.max(st.t, e.starts))} to ${laneDayOf(e.starts, e.ends)}` +
        (same ? '' : `, ${laneDayOf(e.ends, hi)} if slow`) +
        '.',
    });
  } else if (e) out.push({ k: 'lane', chip: false, icon: taskIcon(t), why: 'Not laid in the days ahead.' });
  if (e && e.why) out.push({ k: 'site', chip: false, icon: goodIcon('tile'), why: `${cap(plainWords(e.why))}.` });
  out.push({
    k: 'place',
    chip: false,
    icon: `<s class="sq">${i + 1}</s>`,
    why:
      `Number ${i + 1} in the plan: its pin's square on the land` +
      (e && Number.isFinite(e.ends) ? `; the round number, the days until it is done (${daysTo(e.ends)})` : '') +
      '.',
  });
  return out;
}
// ---- goods left lying before the frost (the playtests of 27 Nov: the ox cart lost to the frost, unwarned) ----
// The played household's loads left lying (st.lying: a cart left standing, timber, grain, hay put down on the road), each lost at the
// autumn frost unless fetched, but a cart kept at the landing (`of.kept`), which the frost does not take; with the frost the head expects
// (sim/weather frostExpected, an estimate, as every deadline on the lane) and the job that fetches it (posted at the household's review,
// sim/lying bringWork), or none. None after the frost, nor with a task of the plan fetching it. [{tile, kind, n, deadline, key}].
const LYING_ICON = { leftCart: 'cart', leftTimber: 'timber', leftGrain: 'grain', hay: 'hay' };
const LYING_NAME = { leftCart: 'The cart', leftTimber: 'Timber', leftGrain: 'Grain', hay: 'Hay' };
function laneLying() {
  const { hh } = playedHouse();
  if (!hh || !st.lying) return [];
  const c = Sim.cal(st.t),
    d = VB['sim/weather'].frostExpected(st),
    t = Math.floor(st.t / Sim.YEAR) * Sim.YEAR + (2 * Sim.SEASON_DAYS + d) * Sim.DAY;
  if (c.season > 2 || t <= st.t) return [];
  const P = planNow(),
    BRING = VB['sim/lying'].BRING,
    out = [];
  for (const l of st.lying) {
    if (!l.owner || l.owner.type !== 'household' || l.owner.id !== hh.id || (l.of && l.of.kept)) continue;
    if (out.some((x) => x.tile === l.tile && x.kind === l.kind)) continue;
    const key = BRING[l.kind] ? `${BRING[l.kind]}:h${hh.id}` : null;
    if (key && P && P.tasks.some((q) => q.key === key)) continue;
    out.push({
      tile: l.tile,
      kind: l.kind,
      n: l.n,
      deadline: { t, what: 'the frost' },
      key: key && st.jobs.has(key) ? key : null,
    });
  }
  return out;
}
// The card of goods left lying: what and where, the frost, the days left, and the fetching added to the plan where it is posted.
function laneLyingCard(arg) {
  const [tile, kind] = String(arg).split('/'),
    x = laneLying().find((q) => q.tile === +tile && q.kind === kind);
  if (!x) return null;
  const icon = `<span class="gap">${goodIcon(LYING_ICON[x.kind] || 'tile')}</span>`,
    name = LYING_NAME[x.kind] || 'Goods',
    days = Math.max(0, Math.floor(x.deadline.t / Sim.DAY) - Math.floor(st.t / Sim.DAY));
  return {
    title: `${name} left out`,
    icon,
    facts: [
      {
        k: 'lying',
        chip: false,
        icon,
        why: `${name} lies out here, and the frost takes what is still out when it comes. Fetch it home before then.`,
      },
      laneDeadFact(x.deadline, 'v2'),
      {
        k: 'left',
        icon: actIcon('wait'),
        n: String(days),
        label: `${fmtDays(days)} left`,
        why: `${fmtDays(days)} left before the frost.`,
      },
      x.key
        ? null
        : {
            k: 'posted',
            chip: false,
            icon: actIcon('wait'),
            why: 'Its fetching is posted at the household’s next planning day; then it can be added to the plan.',
          },
    ].filter(Boolean),
    acts:
      (x.key
        ? `<button type="button" class="u2-chip go" data-hud="planadd" data-target="${esc(x.key)}">` +
          `${actIcon('plus')}${goodIcon(LYING_ICON[x.kind] || 'tile')}${esc(MOVE_STEPS[VB['sim/lying'].BRING[x.kind]] || 'Fetch')}</button>`
        : '') +
      `<button type="button" class="u2-chip" data-hud="fly" data-tile="${x.tile}">${actIcon('target')}Show</button>`,
  };
}
// The card of a window with nothing planned: its icon, its deadline and the days left, and the act that plans it, the callout's own.
function laneGapCard(tile) {
  const g = planGapsShown().find((x) => x.tile === tile);
  if (!g) return null;
  const C = TILE_CHAINS[g.goal],
    icon = `<span class="gap">${C.icon()}</span>`;
  return {
    title: LANE_SHORT[g.goal] || C.name,
    icon,
    facts: [
      { k: 'gap', chip: false, icon, why: 'Nothing in the plan sees to it: an empty window on the lane, dashed.' },
      laneDeadFact(g.deadline),
      {
        k: 'left',
        icon: actIcon('wait'),
        n: String(Math.max(0, g.days)),
        label: `${fmtDays(g.days)} left`,
        why: `${fmtDays(Math.max(0, g.days))} left before ${g.deadline.what}.`,
      },
    ],
    acts:
      `<button type="button" class="u2-chip go" data-hud="chain" data-chain="${esc(g.goal)}" data-tile="${g.tile}" ` +
      `aria-label="${esc(C.offer)}" title="${esc(C.offer)}">${actIcon('plus')}${C.icon()}Plan</button>` +
      `<button type="button" class="u2-chip" data-hud="fly" data-tile="${g.tile}">${actIcon('target')}Show</button>`,
  };
}
// ---- a reorder's knock-on, before it lands ----
// The tasks whose verdict an act on the plan (its op and args: move, or lay) makes worse: made on a copy of the state (Sim views write
// nothing; the copy is let go), the agenda read again. [{noun, from, to, deadline}].
function laneKnock(op, args) {
  const id = st.player.pawn,
    P = planNow(),
    A = Sim.agenda(st, id);
  let c;
  try {
    c = structuredClone(st);
  } catch (e) {
    return [];
  }
  if (Sim.plan(c, id, op, args) !== true) return [];
  const P2 = Sim.planView(c, id),
    A2 = Sim.agenda(c, id),
    same = (a, b) =>
      a.kind === b.kind && a.site === b.site && a.part === b.part && (a.key === b.key || !!TILE_CHAINS[a.kind]),
    out = [];
  P.tasks.forEach((t) => {
    const j = P2.tasks.findIndex((u) => same(t, u)),
      e = taskEntry(A, t),
      e2 = j >= 0 ? taskEntry(A2, P2.tasks[j]) : null,
      v = e ? entryVerdict(e) : null,
      v2 = e2 ? entryVerdict(e2) : null,
      d = laneDeadline(e2) || laneDeadline(e);
    if (v2 && d && (VERDICT_TONE[v2] || 0) > (VERDICT_TONE[v] || 0))
      out.push({ noun: laneNoun(t), icon: taskIcon(t), from: v, to: v2, deadline: d });
  });
  return out;
}
const laneKnockWords = (k) =>
  `${k.noun} becomes ${k.to === 'late' ? 'late' : 'tight'} for ${k.deadline.what} (${laneDate(k.deadline.t)}).`;

// Whether the played pawn is its household's only living member: no one else could take a task back from its plan.
const loneHand = () => {
  const { id, hh } = playedHouse();
  return !!hh && hh.members.every((m) => m === id || st.pawns[m].died !== null);
};
UI_CLICKS.planstrip = () => {
  if (ui.crops) return ((ui.planOff = false), cropsMode(false)); // the crop planning mode stood in its place
  if (ui.who) return ((ui.planOff = false), whoMode(false)); // so did who goes where
  if (ui.herd) return ((ui.planOff = false), herdMode(false)); // or the animals'
  if (ui.proj.on) return planOver(); // the Projects panel stood in its place (page/ui2proj)
  if (ui.planAside) return planAside(false); // asked for again while it stood aside
  ui.planOff = !ui.planOff;
  ui.aheadHTML = null;
};
// The strip stands aside while a tall panel needs its room (page/ui2sell sellFit), apart from the player's own switch.
function planAside(on) {
  ui.planAside = on;
  ui.aheadHTML = null;
  redraw('plan');
}
// The role the strip's lanes are for, the next of those the played pawn holds (page/ui2bmode bRoles: its own, its household's head,
// its village's alderman; Kim, 2 Dec), the build mode's role with it.
UI_CLICKS.lanerole = () => {
  const roles = bRoles(),
    k = roles.findIndex((r) => r.k === bRole());
  ui.brole = roles[(k + 1) % roles.length].k;
  ui.aheadHTML = null;
};
// The strip much larger, or back to its own size (Kim, 15 Dec).
UI_CLICKS.lanebig = () => {
  ui.laneBig = !ui.laneBig;
  ui.aheadHTML = null;
};
// The strip's span, the other of a day and a week.
UI_CLICKS.lanespan = () => {
  const k = LANE_SPANS.indexOf(laneSpan());
  ui.laneSpan = LANE_SPANS[(k + 1) % LANE_SPANS.length].k;
  ui.aheadHTML = null;
};

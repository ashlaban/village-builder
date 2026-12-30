// @sys page/ui2pins: the plan strip's plan set: each bar's start pinned, its end only extended, its share done, its overlaps (Kim, 2 Dec)
// The plan set (Kim, 2 Dec: "once the plan is set it should seldom be updated. Tasks
// should not move around. The start should be fixed. The end could be extended if it takes longer").
// The agenda is reckoned from now at every draw, so its starts slid along with the clock and its ends with each new estimate. The strip
// pins each bar the first time it lays it: {t0 (its start, fixed), t1 (its end: extended when the estimate runs later, never drawn in),
// total (the task's own hours of work when pinned, done included: sim/ahead toil), frac (the share done), key (its job's), gone
// (finished: the game hour it left the plan)}. The pins are laid again only when the plan is set again
// (Kim, 2 Dec): the household's head plans (a new planning day of its plan, plan.last), or the tasks are put in another order; a task added gets its
// own pin, one dropped loses its own. A task finished
// before its pinned end shrinks to its finish and stays on the lane, all done, to the day's end (Kim: "shrink"). Page state only
// (ui.lanePins), laid again from the estimate after a reload (Kim, 2 Dec).
// A bar's id: its kind, tile and job; a task at a tile (a goal kind's) by its kind and tile alone, as its job is posted after it is planned
// and its steps' jobs follow one another (its bar was laid afresh the moment its first job was posted). A part of a field (sim/parts) by its number too.
const lanePinId = (t) =>
  VB['sim/kinds'].GOALS[t.kind] ? `${t.kind}:${t.site}:${t.part ?? ''}` : `${t.kind}:${t.site}:${t.key ?? ''}`;
function lanePinsFor(P) {
  const { hh } = playedHouse(),
    plan = hh ? st.plans.households.get(hh.id) : null,
    // an automatic household's day is given out anew each morning, and its plan with it, though its head looks at the whole once a week
    auto = Sim.controlOf(st, st.player.pawn).auto,
    epoch = `${st.player.pawn}|${plan ? plan.last : ''}|${auto && plan && plan.day ? plan.day.made : ''}`,
    ids = P.tasks.map(lanePinId),
    old = ui.lanePins;
  if (!old || old.epoch !== epoch) return (ui.lanePins = { epoch, ids, map: new Map(), prev: old ? old.map : null });
  const now = new Set(ids),
    was = new Set(old.ids),
    kept = ids.filter((x) => was.has(x)),
    before = old.ids.filter((x) => now.has(x));
  // put in another order: laid again, each bar's share done carried over
  if (kept.join('|') !== before.join('|')) return (ui.lanePins = { epoch, ids, map: new Map(), prev: old.map });
  // planned anew after it was finished (the same wood felled again): a task of its own, the finished one's bar beside it
  for (const x of ids) {
    const p = old.map.get(x);
    if (p && p.gone !== null) (old.map.delete(x), old.map.set(`${x}#${p.gone}`, p));
  }
  for (const x of old.ids)
    if (!now.has(x)) {
      const p = old.map.get(x);
      // finished: its job is gone (a task dropped by hand or taken back leaves its job posted); a pin of the plan's tasks alone
      if (p && p.key && !st.jobs.has(p.key) && p.gone === null)
        ((p.gone = st.t), (p.t1 = Math.min(p.t1, st.t)), (p.frac = 1));
      else if (p && p.gone === null) old.map.delete(x);
    }
  for (const [x, p] of old.map)
    if (p.gone !== null && Math.floor(p.gone / Sim.DAY) < Math.floor(st.t / Sim.DAY)) old.map.delete(x);
  old.ids = ids;
  return old;
}
// After an act of the player on the plan: a task it took out is not finished, though its job is withdrawn with it, and leaves no bar
function laneForget() {
  const P = ui.lanePins && VB['sim/steps'].taskPlan(st, st.player.pawn);
  if (!P) return;
  const now = new Set(P.tasks.map(lanePinId));
  for (const x of ui.lanePins.ids) if (!now.has(x)) ui.lanePins.map.delete(x);
}
// The end of the work laid from t0 to t1 when it is begun at hour `at` instead: as many hours of work, the evenings and nights where they
// then fall (Kim, 30 Dec 2026: "depending on where I put the ploughing job the length of the bar changes": it kept its hours awake, of
// which the week's columns show the working day's alone).
const laneShift = (t0, t1, at, s) => VB['sim/ahead'].past(at, VB['sim/ahead'].worked(t0, t1, s), s);
// The pin of bar `id`, laid now from the estimate (start t0, end t1, `left` hours of work left) if it has none, its end extended if it
// takes longer, its share done read from the work left against its whole. A task not begun yet (laid to start later than now) takes
// longer only by its own hours, from its pinned start: the work before it running late shows as an overlap, and does not stretch every
// bar after it to the estimate's end (Kim, 2 Dec: "don't move the second task, extend the first").
// `start`: the hour the player set it to begin at (step.start): its pin laid there afresh when it stands elsewhere.
// One whose hour has passed unbegun, and that does not begin now, is laid again where it will begin, as an automatic household's is
// (laneSettle; `job`: the key of the work it stands for now): it stood from its old hour to its new end, the wait and all (Kim, 30 Dec
// 2026: "What is the striped bar?").
function lanePin(pins, id, t0, t1, left, key = null, start = undefined, job = key) {
  let p = pins.map.get(id),
    moved = null;
  if (start !== undefined && p && p.late !== start && Math.abs(p.t0 - start) > 1e-6)
    ((moved = p), pins.map.delete(id), (p = undefined));
  const { sleep } = planNow() || {};
  if (start !== undefined && !p) ((t1 = laneShift(t0, t1, start, sleep)), (t0 = start));
  if (!p) {
    const prev = moved || (pins.prev && pins.prev.get(id)),
      was = prev && prev.gone === null ? prev : null,
      frac = was ? was.frac : 0;
    p = { t0, t1, total: Number.isFinite(left) ? left / Math.max(0.05, 1 - frac) : NaN, frac, key, gone: null };
    // the whole it was laid with stands, so that what was done while the strip was not drawn counts too
    if (was && was.total > p.total) p.total = was.total;
    pins.map.set(id, p);
  }
  if (pins.drawn) pins.drawn.add(id);
  const waits = t0 > st.t + 1e-6;
  if (waits && p.t0 < st.t + 1e-6 && !laneBegun(p, job)) Object.assign(p, { t0, t1, long: 0, late: start });
  const end = waits && p.t0 > st.t ? laneShift(t0, t1, p.t0, sleep) : t1;
  if (end > p.t1) p.t1 = end;
  lanePinDone(p, left);
  return p;
}
// Whether work has been done on pin p's task: on job `key`, which it stands for now, or on one before it
function laneBegun(p, key) {
  const j = key ? st.jobs.get(key) : null;
  return p.frac > 0.05 || (!!j && (j.claims.length > 0 || j.done > 0));
}
// Whether the task of pin `id` has been given to others (`by`) than when it was laid: it then takes the hours they need, not those the hands
// it had did. Its share done is of the work, whoever does it, and stays what it was.
function laneGiven(pins, id, by) {
  const p = pins.map.get(id);
  return !!p && p.by !== undefined && p.by !== by;
}
// ---- an automatic household's bars (Kim, 28 Dec: no task without a hand, no pawn at two at once) ----
// Its plan is one timetable (sim/ahead layHousehold: A.lanes, a member's stretches of work, none at the same hours). Its bars, by lane:
// Map member -> [{id (its pin's), i (its task in the plan, null for other work of its day), first (the task's own bar, whose pin the map
// reads), key, kind, from, to}], in order, stretches of one piece of work that only a night parts joined. Null for a plan followed by hand.
function laneTable(A, P) {
  if (!A || !A.lanes) return null;
  const between = VB['sim/ahead'].workBetween,
    // the hours its head leaves open at the end of each day part no work (sim/inmind slackOf)
    open = VB['sim/inmind'].slackOf(st, playedHouse().hh?.id ?? null) * (Sim.WORK[1] - Sim.WORK[0]) + 0.02,
    seen = new Set(),
    out = new Map();
  for (const m of Object.keys(A.lanes).map(Number)) {
    const row = [],
      n = {};
    for (const x of [...A.lanes[m]].sort((a, b) => a.from - b.from || a.to - b.to)) {
      const was = row.at(-1),
        same = was && was.i === x.i && (x.i !== null || was.key === x.key);
      if (same && between(was.to, x.from) < open) was.to = Math.max(was.to, x.to);
      else row.push({ i: x.i, key: x.key, kind: x.kind, from: x.from, to: x.to });
    }
    for (const b of row) {
      const t = b.i === null ? null : P.tasks[b.i],
        id = t ? lanePinId(t) : b.key;
      b.first = !!t && A.plan[b.i].who[0] === m && !seen.has(id);
      if (b.first) seen.add(id);
      b.id = b.first ? id : `o:${m}:${id}:${(n[id] = (n[id] || 0) + 1)}`;
    }
    out.set(m, row);
  }
  return out;
}
// The table's pins: each bar's start holds as the head set it (Kim, 2 Dec: a steady plan) while its member keeps to it. The work in hand
// runs from when it was begun to its end as now reckoned; a bar whose hour has passed unbegun, or a lane on which the work in hand has
// run into the next bar, is laid again as the timetable has it now, the later work after it. `next`: where the lane's next bar starts.
function laneSettle(pins, table) {
  for (const [m, row] of table) {
    const job = st.agents[m].job,
      hand = job ? row.find((b) => b.key === job.key && b.from <= st.t + 0.02) : null,
      lay = (b) => Object.assign(b.pin, { t0: Math.max(st.t, b.from), t1: b.to });
    for (const b of row) {
      const p = pins.map.get(b.id);
      b.pin = p || lanePin(pins, b.id, Math.max(st.t, b.from), b.to, NaN, b.first ? b.key : null);
      pins.drawn.add(b.id);
      if (b.first) b.pin.key = b.key;
      if (b !== hand) {
        b.pin.begun = false;
        if (b.pin.t0 < st.t) lay(b);
      } else {
        if (!b.pin.begun) ((b.pin.begun = true), (b.pin.t0 = st.t));
        b.pin.t1 = Math.max(st.t, b.to);
      }
    }
    const inOrder = () => [...row].sort((a, b) => a.pin.t0 - b.pin.t0 || a.pin.t1 - b.pin.t1),
      clash = (xs) => xs.some((b, k) => k > 0 && b.pin.t0 < xs[k - 1].pin.t1 - 0.02);
    if (clash(inOrder())) for (const b of row) if (b !== hand) lay(b);
    inOrder().forEach((b, k, xs) => (b.pin.next = xs[k + 1] ? xs[k + 1].pin.t0 : Infinity));
  }
}
// The table's finished tasks: one after another on their lanes, and clear of the work in hand, as their member did them.
function laneTrimDone(pins, table) {
  const till = new Map(),
    done = [...pins.map.values()].filter((p) => p.gone !== null && p.lanes);
  for (const p of done.sort((a, b) => a.t1 - b.t1)) {
    const m = p.lanes[0],
      hand = (table.get(m) || []).find((b) => b.pin.begun);
    if (hand && hand.pin.t0 > p.t0) p.t1 = Math.min(p.t1, hand.pin.t0);
    p.t0 = Math.min(p.t1, Math.max(p.t0, till.get(m) ?? -Infinity));
    till.set(m, p.t1);
  }
}
// The share done of the pin of a task's bar, from the hours of it left against its whole.
function lanePinDone(p, left) {
  if (!Number.isFinite(left)) return;
  if (!(p.total > 0)) p.total = left / Math.max(0.05, 1 - p.frac);
  p.frac = Math.min(1, Math.max(p.frac, 1 - left / p.total));
}
// The style that keeps a bar's least width clear of the bar after it on its lane (its icon clipped where the hours are few).
const laneRoom = (S, p) =>
  p.next !== undefined && Number.isFinite(p.next)
    ? `;min-width:min(22px, ${lanePct(Math.max(0.6, S.x(p.next) - S.x(p.t0)))})`
    : '';
// Other work of member m's day than the plan's tasks (its village's), as the table has it: bars that unfold what they are.
function laneTableOthers(S, m, row, iv) {
  return row
    .filter((b) => b.i === null && b.pin.t0 < S.end)
    .map((b) => {
      const { t0, t1 } = b.pin,
        a = S.x(t0),
        key = `o:${m}:${b.key}`,
        on = ui.lpop === key;
      iv.push({ a: t0, b: t1, name: kindName(b.kind) });
      LANE_POPS[key] = { icon: actIcon(KIND_ICON[b.kind] || 'hoe'), name: kindName(b.kind), t0, t1, say: '' };
      return (
        `<button type="button" class="u2-lbar other${on ? ' sel' : ''}" data-lp="${esc(key)}" ` +
        `style="left:min(${lanePct(a)}, 100% - 22px);width:${lanePct(Math.max(0.5, S.x(t1) - a))}${laneRoom(S, b.pin)}" ` +
        `aria-expanded="${on}" aria-label="${esc(`${st.pawns[m].given}: ${kindName(b.kind)}`)}" title="${esc(kindName(b.kind))}">` +
        `${actIcon(KIND_ICON[b.kind] || 'hoe')}</button>`
      );
    })
    .join('');
}
// The hours a task's bar from t0 to t1 stands for work in, by its entry e's steps left (sim/ahead stepOfPart): the whole of it but the
// waits between them, a harvest's while its sheaves dry and a hay's while it does. Its people have other work then: the next field, begun
// meanwhile, is no overlap (Kim, 30 Dec 2026, a week of red: "This is just confusing"). [[from, to]], in order.
function laneWorks(e, t0, t1, sleep) {
  const out = [[t0, t0]];
  let u = Math.max(t0, st.t);
  for (const s of (e && e.steps) || []) {
    const at = VB['sim/ahead'].opensAfter(s, u);
    if (at > u + 0.5) out.push([at, (u = at)]);
    out.at(-1)[1] = u = VB['sim/ahead'].past(u, s.hours.mid, sleep);
  }
  out.at(-1)[1] = Math.max(out.at(-1)[1], t1); // the bar's end only extends
  const held = out.filter(([a, b]) => b > a && a < t1).map(([a, b]) => [a, Math.min(b, t1)]);
  return held.length ? held : [[t0, t1]]; // put where its work cannot begin yet
}
// The hours a task's bar holds its people, field by field for a crop's (page/ui2crop)
const laneHolds = (x, sleep) =>
  (x.pop.fields || [{ x, t0: x.pin.t0, t1: x.pin.t1 }]).flatMap((f) => laneWorks(f.x.e, f.t0, f.t1, sleep));
// The hours of a shared task (holds) that member m, who helps at it, has free of the lane's earlier bars (iv): it comes when it can and
// leaves when its own work wants it, while the others go on. All of them when none are free, and the lane shows the overlap.
function laneHelps(holds, iv) {
  let out = holds;
  for (const q of iv)
    out = out.flatMap(([a, b]) =>
      q.b <= a || q.a >= b
        ? [[a, b]]
        : [
            [a, Math.min(b, q.a)],
            [Math.max(a, q.b), b],
          ].filter(([x, y]) => y - x > 0.25),
    );
  return out.length ? out : holds;
}
// Where the bars of one lane overlap, a later task pinned to start before an earlier one ends (Kim, 2 Dec: "show the overlap coloured
// red; don't move the second task, extend the first"): a red band over the hours both hold. [{a, b, names: [the earlier's, the
// later's]}] in game hours; an interval's name is its task's (iv's `name`, '' when none was given).
function laneOverlaps(iv) {
  const out = [],
    xs = [...iv].sort((p, q) => p.a - q.a);
  let end = -Infinity,
    by = '';
  for (const q of xs) {
    if (q.a < end) out.push({ a: q.a, b: Math.min(end, q.b), names: [by, q.name || ''] });
    if (q.b > end) ((end = q.b), (by = q.name || ''));
  }
  return out;
}
// The lane's overlaps: each a red band, and a "!" at its start that unfolds what clashes, when (Kim, 4 Dec: the problems explained
// the standard way, a tap on the mark).
const laneOverHTML = (S, iv, lane = 0) =>
  laneOverlaps(iv)
    .map((o) => ({ ...o, x: S.x(o.a), y: S.x(o.b) }))
    .filter((o) => o.y - o.x > 0.05)
    .map((o, i) => {
      const key = `ov:${lane}:${i}`,
        [p, q] = o.names,
        both = p && q ? `${p} and ${q} are` : 'Two tasks are';
      LANE_POPS[key] = {
        icon: '<b class="u2-lbang">!</b>',
        name: 'Overlap',
        t0: o.a,
        t1: o.b,
        say: `${both} planned for the same hours. Only one can be done at a time: move one, or the other runs late.`,
      };
      return (
        `<i class="u2-lover" style="left:${lanePct(o.x)};width:${lanePct(o.y - o.x)}"></i>` +
        `<button type="button" class="u2-lrisk${ui.lpop === key ? ' sel' : ''}" data-lp="${key}" style="left:${lanePct(o.x)}" ` +
        `aria-label="${esc(`Overlap: ${both.toLowerCase()} planned for the same hours`)}" title="Overlap">!</button>`
      );
    })
    .join('');

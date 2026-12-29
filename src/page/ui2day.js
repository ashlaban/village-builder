// @sys page/ui2day: what the plan makes of today, for a task's card: the hours a piece takes today, and a task taken up again
// Read from the agenda's layout (Sim.agenda(st, st.player.pawn).days, VB-1647: the plan laid as the settler will follow it, at its own estimate)
// and the plan's view (Sim.planView). A task broken off at nightfall and taken up again carries a small meter of its work done against its
// work left: a cut is ordinary, not a warning (design.md section 1, The core loop).
// The plan's task a segment of the layout is part of (a task at a tile by its tile, else by its job's key), or -1.
const dayTaskOf = (P, g) =>
  P.tasks.findIndex((t) => (g.key && t.key === g.key) || (TILE_CHAINS[t.kind] && t.site === g.site && g.site >= 0));
// A task's work carried over from an earlier day: {done, left} in working hours (its job posted before today and part done), or null.
function dayResumed(A, t) {
  const e = taskEntry(A, t),
    j = e && e.key ? st.jobs.get(e.key) : null;
  if (!j || !(j.posted < Math.floor(st.t / Sim.DAY) * Sim.DAY) || !e.hours) return null;
  const hours = j.hours ?? (Sim.KINDS[j.kind] && Sim.KINDS[j.kind].hours) ?? 0,
    done = VB['sim/progress'].doneOf(st, j, hours);
  return done > 0.5 ? { done, left: e.hours.mid } : null;
}
// A small meter of a resumed task: the share of its work done, a slice of a ring.
function dayMeter(r) {
  const f = Math.max(0.05, Math.min(0.95, r.done / Math.max(1e-9, r.done + r.left))),
    a = f * 2 * Math.PI,
    x = 6 + 5 * Math.sin(a),
    y = 6 - 5 * Math.cos(a);
  return (
    '<svg viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="5"/>' +
    `<path d="M6 6V1A5 5 0 ${f > 0.5 ? 1 : 0} 1 ${x.toFixed(2)} ${y.toFixed(2)}z"/></svg>`
  );
}
// The spans of hours piece `pc` takes today by the layout: [[from, to], ...] in hours of the day, empty when it has none today.
function daySpanToday(A, P, pc) {
  const from = Math.floor(st.t / Sim.DAY) * Sim.DAY,
    out = [];
  for (const g of (A && A.days && A.days[0]) || []) if (dayPc(P, g) === pc) out.push([g.from - from, g.to - from]);
  return out;
}
// The plan bar's chip a segment opens: 'sleep', 'r:<kind>', 't:<task>' or 'q:<command>'; '' for none.
function dayPc(P, g) {
  if (g.what === 'sleep') return 'sleep';
  if (g.what === 'routine') return `r:${g.kind}`;
  if (g.what === 'task') {
    const i = dayTaskOf(P, g);
    return i >= 0 ? `t:${i}` : '';
  }
  if (g.what === 'queue') {
    const i = Sim.controlOf(st, st.player.pawn).queue.findIndex((q) => !q.plan && q.target === g.key);
    return i >= 0 ? `q:${i}` : '';
  }
  return '';
}
// The facts the Today row adds to a card (page/ui2plan planCard): the hours piece `pc` takes today, and for a task taken up again, its
// work done against its work left.
function dayFacts(A, P, pc, t) {
  const out = [],
    sp = daySpanToday(A, P, pc),
    hr = (h, up) => clockHour(up ? Math.ceil(h) % 24 : Math.floor(h));
  if (sp.length) {
    const a = hr(sp[0][0]),
      b = hr(sp[sp.length - 1][1], true),
      words = sp.map(([x, y]) => `${hr(x)} to ${hr(y, true)}`).join(', ');
    out.push({
      k: 'today',
      icon: actIcon('clock'),
      n: `${a.slice(0, 2)}–${b.slice(0, 2)}`,
      label: `Today ${words}`,
      why: `Today: ${words}, by the settler’s own estimate. In the Today row, in its turn.`,
    });
  }
  const r = t ? dayResumed(A, t) : null;
  if (r)
    out.push({
      k: 'resume',
      icon: `<span class="u2-dres">${dayMeter(r)}</span>`,
      n: `${fmtWork(r.done, 'short')}/${fmtWork(r.left, 'short')}`,
      label: 'Taken up again',
      why: `Broken off at nightfall and taken up again: ${fmtWork(r.done)} done, ${fmtWork(r.left)} left. Nothing is lost by the night.`,
    });
  return out;
}

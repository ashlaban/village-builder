// @sys page/ui2pins: the plan strip's plan set: each bar's start pinned, its end only extended, its share done, its overlaps (Kim, 2 Dec)
// The plan set (Kim, 2 Dec: "once the plan is set it should seldom be updated. Tasks
// should not move around. The start should be fixed. The end could be extended if it takes longer").
// The agenda is reckoned from now at every draw, so its starts slid along with the clock and its ends with each new estimate. The strip
// pins each bar the first time it lays it: {t0 (its start, fixed), t1 (its end: extended when the estimate runs later, never drawn in),
// total (the hours of work it had when pinned, done included), frac (the share done), key (its job's), gone (finished: the game hour it
// left the plan)}. The pins are laid again only when the plan is set again (Kim, 2 Dec): the household's head plans (a new planning day of
// its plan, plan.last), or the tasks are put in another order; a task added gets its own pin, one dropped loses its own. A task finished
// before its pinned end shrinks to its finish and stays on the lane, all done, to the day's end (Kim: "shrink"). Page state only
// (ui.lanePins), laid again from the estimate after a reload (Kim, 2 Dec).
// A bar's id: its kind, tile and job; a task at a tile (a goal kind's) by its kind and tile alone, as its job is posted after it is planned
// and its steps' jobs follow one another (its bar was laid afresh the moment its first job was posted).
const lanePinId = (t) =>
  VB['sim/kinds'].GOALS[t.kind] ? `${t.kind}:${t.site}:` : `${t.kind}:${t.site}:${t.key ?? ''}`;
function lanePinsFor(P) {
  const { hh } = playedHouse(),
    plan = hh ? st.plans.households.get(hh.id) : null,
    epoch = `${st.player.pawn}|${plan ? plan.last : ''}`,
    ids = P.tasks.map(lanePinId),
    old = ui.lanePins;
  if (!old || old.epoch !== epoch) return (ui.lanePins = { epoch, ids, map: new Map(), prev: old ? old.map : null });
  const now = new Set(ids),
    was = new Set(old.ids),
    kept = ids.filter((x) => was.has(x)),
    before = old.ids.filter((x) => now.has(x));
  // put in another order: laid again, each bar's share done carried over
  if (kept.join('|') !== before.join('|')) return (ui.lanePins = { epoch, ids, map: new Map(), prev: old.map });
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
// The pin of bar `id`, laid now from the estimate (start t0, end t1, `left` hours of work left) if it has none, its end extended if it
// takes longer, its share done read from the work left against its whole. A task not begun yet (laid to start later than now) takes
// longer only by its own hours, from its pinned start: the work before it running late shows as an overlap, and does not stretch every
// bar after it to the estimate's end (Kim, 2 Dec: "don't move the second task, extend the first").
// `start`: the hour the player set it to begin at (step.start): its pin laid there afresh when it stands elsewhere.
function lanePin(pins, id, t0, t1, left, key = null, start = undefined) {
  let p = pins.map.get(id),
    moved = null;
  if (start !== undefined && p && Math.abs(p.t0 - start) > 1e-6) ((moved = p), pins.map.delete(id), (p = undefined));
  if (start !== undefined && !p) ((t1 = start + Math.max(0, t1 - t0)), (t0 = start));
  if (!p) {
    const was = moved || (pins.prev && pins.prev.get(id)),
      frac = was && was.gone === null ? was.frac : 0;
    p = { t0, t1, total: Number.isFinite(left) ? left / Math.max(0.05, 1 - frac) : NaN, frac, key, gone: null };
    pins.map.set(id, p);
  }
  if (pins.drawn) pins.drawn.add(id);
  const end = t0 > st.t + 1e-6 ? p.t0 + (t1 - t0) : t1;
  if (end > p.t1) p.t1 = end;
  if (Number.isFinite(left) && p.total > 0) p.frac = Math.min(1, Math.max(p.frac, 1 - left / p.total));
  return p;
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

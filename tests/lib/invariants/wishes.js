// State invariants owned by sim/wishes (VB-1949: tests/lib/invariants.js joins every owner's checks in its declared order). Each check
// pushes its violations, each naming the record, onto `bad`; `$` holds what the checks share (tests/lib/invariants.js checkState).
module.exports = function check(st, bad, $) {
  // the askings' queue (VB-823; sim/wishes): entries {t, pawn} in order of t, at most one a pawn, each a living pawn's on its asking day
  // (season day pawn mod SEASON_DAYS, at ASK.hour); none for the dead, the married who hold a place (holder or holder's spouse), and
  // none due before a child comes of age (its entry, written at its birth, falls due at the first asking day after its 18th birthday).
  if (st.asking !== undefined) {
    const R = globalThis.VB['sim/rules'],
      Rec = globalThis.VB['sim/records'],
      once = new Set();
    const SEASON = R.SEASON_DAYS * R.DAY,
      grown = (p) => p.born + 18 * R.YEAR;
    if (!Array.isArray(st.asking)) bad.push(`asking: ${typeof st.asking}`);
    else
      st.asking.forEach((e, n) => {
        const at = `asking[${n}] (pawn ${e.pawn})`,
          p = st.pawns[e.pawn];
        if (n > 0 && st.asking[n - 1].t > e.t) bad.push(`${at}: due ${e.t} before the one ahead of it`);
        if (!p || once.has(e.pawn)) {
          bad.push(`${at}: no pawn, or a second entry`);
          return;
        }
        once.add(e.pawn);
        if (!p.alive) bad.push(`${at}: the pawn is dead`);
        // on its own season day, or on another morning within the season (home from a visit, sim/wishes askBy)
        const day = (((e.t - R.ASK.hour) % SEASON) + SEASON) % SEASON;
        if (Math.abs(day - (e.pawn % R.SEASON_DAYS) * R.DAY) > 1e-6 && (day % R.DAY > 1e-6 || e.t > st.t + SEASON))
          bad.push(`${at}: due ${e.t}, not on its asking day`);
        if (grown(p) > st.t && e.t < grown(p)) bad.push(`${at}: due ${e.t}, before it comes of age (born ${p.born})`);
        const sp = Rec.spouseOf(st, p.id);
        if (sp !== null && (Rec.holdingOf(st, p.id) !== null || Rec.holdingOf(st, sp) !== null))
          bad.push(`${at}: married, and holds a place`);
      });
    // and every living unmarried pawn not retired has its entry: the queue is the index of those an asking may ask (sim/asking)
    if (Array.isArray(st.asking))
      for (const id of st.living || []) {
        const p = st.pawns[id];
        if (!once.has(id) && !p.retired && Rec.spouseOf(st, id) === null)
          bad.push(`pawn ${id}: unmarried, and no asking`);
      }
  }
  // the queue by village (VB-1169; sim/wishes): a cache of st.asking, each entry filed under the village its pawn lives in (none for a pawn
  // of no household), in the order the queue holds them, and nothing else
  if (st.asking !== undefined && Array.isArray(st.asking)) {
    const Rec = globalThis.VB['sim/records'],
      by = st.askingBy;
    if (!by || typeof by !== 'object') bad.push(`askingBy: ${typeof by}`);
    else {
      const want = {};
      for (const e of st.asking) {
        const v = Rec.settlementIdOf(st, st.pawns[e.pawn]);
        if (e.v !== v) bad.push(`asking: pawn ${e.pawn} filed under village ${e.v}, lives in ${v}`);
        if (v !== null) (want[v] = want[v] || []).push(e.pawn + '@' + e.t);
      }
      for (const v of new Set([...Object.keys(want), ...Object.keys(by)])) {
        // the order of those due at the same time may differ (a pawn refiled after a move goes behind its equals)
        const key = (a) =>
          a
            .slice()
            .sort((x, y) => x.split('@')[1] - y.split('@')[1] || x.split('@')[0] - y.split('@')[0])
            .join();
        const have = key((by[v] || []).map((e) => e.pawn + '@' + e.t)),
          wants = key(want[v] || []);
        if (have !== wants) bad.push(`askingBy[${v}]: ${have}, the queue gives ${wants}`);
      }
    }
  }
};

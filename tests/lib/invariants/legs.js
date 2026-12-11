// State invariants owned by sim/legs (VB-1949: tests/lib/invariants.js joins every owner's checks in its declared order). Each check
// pushes its violations, each naming the record, onto `bad`; `$` holds what the checks share (tests/lib/invariants.js checkState).
module.exports = function check(st, bad, $) {
  const { SYSTEMS, keys, streams } = $;
  if (st.legDue !== undefined) {
    const q = st.legDue,
      R = globalThis.VB['sim/rules'],
      living = new Set(st.living),
      inQ = new Set(Array.isArray(q) ? q : []);
    const tickOf = (u) => {
      let k = Math.ceil(u * R.TICKS);
      if ((k - 1) / R.TICKS >= u) k--;
      if (k / R.TICKS < u) k++;
      return k;
    };
    if (!Array.isArray(q) || inQ.size !== q.length) bad.push('legDue: not a list of distinct pawn ids');
    else
      q.forEach((id, n) => {
        const a = st.agents[id],
          l = a && a.leg,
          at = `legDue[${n}] (pawn ${id})`;
        if (!living.has(id)) bad.push(`${at}: not living`);
        if (!l || (l.kind !== 'walk' && l.kind !== 'wait')) {
          bad.push(`${at}: its leg is ${l && l.kind}`);
          return;
        }
        // after the step now (a step takes all that is due); in a state whose clock a test set forward by hand (tests/lib/clock.js), after its start
        if (
          !Number.isInteger(l.due) ||
          !(st.clockSet ? l.due > l.t || (l.kind === 'wait' && l.due === l.t) : l.due > st.tick)
        )
          bad.push(`${at}: due ${l.due}, begun ${l.t}, at tick ${st.tick}`);
        const p = n > 0 && st.agents[q[n - 1]].leg;
        if (p && (p.due > l.due || (p.due === l.due && q[n - 1] >= id))) bad.push(`${at}: out of order`);
      });
    for (const id of st.living) {
      const a = st.agents[id],
        l = a.leg || null,
        k = l && l.kind,
        at = `agents[${id}]`,
        free = !a.path && VB['sim/pose'].unbound(a);
      const want =
        a.journey === 'rest'
          ? ['wait']
          : a.path
            ? ['walk']
            : a.job
              ? ['work']
              : VB['sim/pose'].unbound(a)
                ? [null, 'wait']
                : [];
      if (!want.includes(k))
        bad.push(
          `${at}: ${a.job ? 'on task ' + a.job.key : 'no task'}${a.homeward ? ', homeward' : ''}${a.journey ? ', journey ' + a.journey : ''}, ${a.path ? 'walking' : 'standing'}, in a leg ${k}`,
        );
      if (a.errand !== undefined && a.errand !== true) bad.push(`${at}: errand ${a.errand}, neither absent nor true`); // VB-228
      if ((k === 'walk' || k === 'wait') !== inQ.has(id))
        bad.push(`${at}: a leg ${k}, ${inQ.has(id) ? '' : 'not '}in legDue`);
      if (k === 'walk' && a.path) {
        const n = a.path.length - l.seg - 1,
          last = n > 0 ? l.h[n - 1] : 0;
        if (!Array.isArray(l.h) || l.h.length !== n || l.h.some((x, i) => !(x >= (i ? l.h[i - 1] : 0))))
          bad.push(`${at}: a walk's hours ${l.h} to ${n} points`);
        if (l.end !== l.t + Math.max(1, Math.ceil(last * R.TICKS - 1e-9)) || !(l.due <= l.end) || !(l.pace > 0))
          bad.push(`${at}: a walk begun ${l.t}, end ${l.end}, due ${l.due}, pace ${l.pace}`);
        if (l.due < l.end && a.journey !== 'walk') bad.push(`${at}: a walk stops short of its end, not on a journey`);
      }
      if (k === null && free) {
        const next = Math.max(st.tick + 1, tickOf(a.idleUntil)),
          h = Math.floor(next / R.TICKS) % R.DAY;
        if (h >= R.WORK[0] && h < R.WORK[1])
          bad.push(`${at}: free, with no leg, and its next look in the working hours`);
      }
    }
    for (const a of st.agents)
      if (!living.has(a.id) && a.leg) bad.push(`agents[${a.id}]: dead, in a leg ${a.leg.kind}`);
  }
  if (keys !== [...SYSTEMS].sort().join()) bad.push(`rng: streams ${keys}, want ${[...SYSTEMS].sort().join()}`);
  if (new Set(streams).size !== streams.length) bad.push('rng: two systems share a stream');
  for (const [k, r] of Object.entries(st.rng || {})) {
    if (!Number.isInteger(r.s) || (r.s | 0) !== r.s) bad.push(`rng.${k}: state ${r.s} is not a 32-bit integer`);
    if (r.fix !== undefined) bad.push(`rng.${k}: fixed at ${r.fix}`);
  }
};

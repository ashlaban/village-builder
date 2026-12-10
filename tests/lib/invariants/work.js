// State invariants owned by sim/work (VB-1949: tests/lib/invariants.js joins every owner's checks in its declared order). Each check
// pushes its violations, each naming the record, onto `bad`; `$` holds what the checks share (tests/lib/invariants.js checkState).
module.exports = function check(st, bad, $) {
  const { TICKS } = $;
  // work as a block (VB-472): a task's done, at (the tick it was reckoned at) and rate (its hands' hours a game hour); a task with a hand
  // at work has a rate, and one with none none; done below its hours while worked; st.workDue holds each task of full attention under
  // work once, posted, sorted by due then id, each due after the step now (a step takes all that is due), as reckoned from done and rate
  {
    const KS = globalThis.VB['sim/kinds'].KINDS,
      { TICKS } = globalThis.VB['sim/rules'],
      A = globalThis.VB['sim/agents'];
    const q = st.workDue,
      inQ = new Set(q || []);
    if (q !== undefined && !Array.isArray(q)) bad.push(`workDue: ${typeof q}`);
    // VB-1585: the thirsty pawns held due (sim/drinking): in the order of their hour, each a pawn, one thirst entry a pawn at most
    if (st.thirstDue !== undefined) {
      const T = st.thirstDue,
        seen = new Set();
      if (!Array.isArray(T)) bad.push(`thirstDue: ${typeof T}`);
      else
        T.forEach((e, i) => {
          if (!st.pawns[e.pawn] || typeof e.at !== 'number' || (i > 0 && T[i - 1].at > e.at))
            bad.push(`thirstDue[${i}]: ${JSON.stringify(e)} out of place`);
          if (!e.home && seen.has(e.pawn)) bad.push(`thirstDue[${i}]: pawn ${e.pawn} held twice`);
          if (!e.home) seen.add(e.pawn);
        });
    } else if (q) {
      if (inQ.size !== q.length) bad.push('workDue: a task twice');
      q.forEach((j, n) => {
        const at = `workDue[${n}] (${j.key})`;
        if (st.jobs.get(j.key) !== j) bad.push(`${at}: not posted`);
        if (!(j.rate > 0) || !Number.isInteger(j.due) || !(st.clockSet ? j.due > j.at : j.due > st.tick))
          bad.push(`${at}: rate ${j.rate}, due ${j.due} at tick ${st.tick}`);
        if (n > 0 && (q[n - 1].due > j.due || (q[n - 1].due === j.due && q[n - 1].id >= j.id)))
          bad.push(`${at}: out of order`);
        const h = j.hours ?? KS[j.kind].hours,
          want = j.at + Math.max(1, Math.ceil(((h - j.done) / j.rate) * TICKS - 1e-7));
        if (j.due !== want) bad.push(`${at}: due ${j.due}, its done and rate give ${want}`);
      });
    }
    for (const j of st.jobs.values()) {
      const at = `jobs[${j.key}]`,
        full = !KS[j.kind].mind;
      if (j.at === undefined) {
        if (j.rate !== undefined) bad.push(`${at}: a rate ${j.rate} never reckoned`);
        continue;
      }
      if (!Number.isInteger(j.at) || j.at > st.tick || !(j.rate >= 0) || !Number.isFinite(j.rate) || !(j.done >= 0))
        bad.push(`${at}: at ${j.at}, rate ${j.rate}, done ${j.done}`);
      if (full) {
        const hands = j.claims.filter(
          (id) => st.agents[id].job === j && st.agents[id].leg && st.agents[id].leg.kind === 'work',
        );
        if (hands.length === 0 && j.rate > 0) bad.push(`${at}: a rate of ${j.rate} with no hand at work`);
        if (hands.some((id) => globalThis.VB['sim/work'].rateOf(st, st.pawns[id]) > 0) && !(j.rate > 0))
          bad.push(`${at}: hands at work (${hands}) and no rate`);
        if (j.rate > 0 && !inQ.has(j)) bad.push(`${at}: under work, not in workDue`);
        if (j.rate > 0 && !(j.done < (j.hours ?? KS[j.kind].hours)))
          bad.push(`${at}: done ${j.done} of ${j.hours ?? KS[j.kind].hours} while worked`);
        if (globalThis.VB['sim/work'].doneOf(st, j) < j.done - 1e-9)
          bad.push(`${at}: progress now ${globalThis.VB['sim/work'].doneOf(st, j)} below its last reckoning ${j.done}`);
      } else if (j.rate > 0 && !inQ.has(j)) bad.push(`${at}: minded at the side, not in workDue`); // a background task (VB-473)
    }
    for (const a of st.agents) if ('work' in a) bad.push(`agents[${a.id}]: rows (a.work) in the state`);
  }
};

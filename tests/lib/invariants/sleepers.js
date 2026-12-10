// State invariants owned by sim/sleepers (VB-1949: tests/lib/invariants.js joins every owner's checks in its declared order). Each check
// pushes its violations, each naming the record, onto `bad`; `$` holds what the checks share (tests/lib/invariants.js checkState).
module.exports = function check(st, bad, $) {
  // sleep owed (VB-1645, sim/sleepers): a living pawn's absent until first reckoned, else {owed within 0 and SLEEP.cap, asleep, at a step
  // not ahead of the clock, until null or a time}
  {
    const CAP = globalThis.VB['sim/sleep'].SLEEP.cap;
    for (const id of st.living || []) {
      const sl = st.pawns[id].sleep;
      if (
        sl !== undefined &&
        !(
          sl &&
          sl.owed >= 0 &&
          sl.owed <= CAP &&
          typeof sl.asleep === 'boolean' &&
          Number.isInteger(sl.at) &&
          sl.at <= st.tick &&
          (sl.until === null || Number.isFinite(sl.until))
        )
      )
        bad.push(`pawns[${id}]: sleep ${JSON.stringify(sl)}`);
    }
  }
};

// State invariants owned by sim/decisions (VB-1949: tests/lib/invariants.js joins every owner's checks in its declared order). Each check
// pushes its violations, each naming the record, onto `bad`; `$` holds what the checks share (tests/lib/invariants.js checkState).
module.exports = function check(st, bad, $) {
  // VB-313: the ballots kept, the last LOG of them, each a choice among its options
  if (
    st.decisionLog &&
    (st.decisionLog.length > globalThis.VB['sim/decisions'].LOG ||
      st.decisionLog.some(
        (e) => e.chosen !== null && !(e.chosen >= 0 && (!e.support.length || e.chosen < e.support.length)),
      ))
  )
    bad.push('decisionLog: over its bound, or a choice outside its options');
};

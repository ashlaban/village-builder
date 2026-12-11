// State invariants owned by sim/herds (VB-1949: tests/lib/invariants.js joins every owner's checks in its declared order). Each check
// pushes its violations, each naming the record, onto `bad`; `$` holds what the checks share (tests/lib/invariants.js checkState).
module.exports = function check(st, bad, $) {
  const { checkHerds } = $;
  if (st.herds) checkHerds(st, bad);
};

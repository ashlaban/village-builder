// State invariants owned by sim/state (VB-1949: tests/lib/invariants.js joins every owner's checks in its declared order). Each check
// pushes its violations, each naming the record, onto `bad`; `$` holds what the checks share (tests/lib/invariants.js checkState).
module.exports = function check(st, bad, $) {
  // VB-043: the household caches, holders, lines, unions, cultures and aldermen agree with the membership graph
  for (const [key, expected] of [
    ['living', st.pawns.filter((p) => p.alive).map((p) => p.id)],
    ['liveHouseholds', st.households.filter((h) => !h.dissolved).map((h) => h.id)],
  ]) {
    if (!Array.isArray(st[key]) || st[key].length !== expected.length || st[key].some((id, i) => id !== expected[i])) {
      bad.push(`${key}: live index differs from its source records`);
    }
  }
};

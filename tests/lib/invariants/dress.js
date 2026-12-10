// State invariants owned by sim/dress (VB-1949: tests/lib/invariants.js joins every owner's checks in its declared order). Each check
// pushes its violations, each naming the record, onto `bad`; `$` holds what the checks share (tests/lib/invariants.js checkState).
module.exports = function check(st, bad, $) {
  // dress (VB-363; sim/dress): a pawn's dress is {worth 0 to 1, at not after now, grade 0 to 4, span absent or above 1}
  for (const p of st.pawns) {
    const d = p.dress;
    if (
      !d ||
      !(d.worth >= 0 && d.worth <= 1) ||
      !(d.at <= st.t + 1e-9) ||
      !(Number.isInteger(d.grade) && d.grade >= 0 && d.grade < 5) ||
      (d.span !== undefined && !(d.span >= 1))
    )
      bad.push(`pawn ${p.id}: dress ${JSON.stringify(d)}`);
  }
};

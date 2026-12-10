// State invariants owned by sim/advice (VB-1949: tests/lib/invariants.js joins every owner's checks in its declared order). Each check
// pushes its violations, each naming the record, onto `bad`; `$` holds what the checks share (tests/lib/invariants.js checkState).
module.exports = function check(st, bad, $) {
  // the retired's spring advice (VB-1316; sim/advice): pawn.advisedIn absent, or a year not after this one, on a pawn who was retired then
  for (const p of st.pawns) {
    if (p.advisedIn === undefined) continue;
    if (
      !Number.isInteger(p.advisedIn) ||
      p.advisedIn < 0 ||
      p.advisedIn > Math.floor(st.t / globalThis.VB['sim/rules'].YEAR)
    )
      bad.push(`pawn ${p.id}: advisedIn ${p.advisedIn} is no year yet`);
    else if (!p.retired) bad.push(`pawn ${p.id}: advised its head in ${p.advisedIn}, not being retired`);
  }
};

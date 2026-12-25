// State invariants owned by sim/fosterlings and sim/fostering (VB-2258; tests/lib/invariants.js joins every owner's checks in its declared
// order). Each check pushes its violations, each naming the record, onto `bad`.
module.exports = function check(st, bad) {
  // a child away lives in the house it was sent to, one entry a child, not of age, the child of the one who sent it; its teacher and its
  // craft go together
  const seen = new Set();
  for (const e of st.fosters || []) {
    const p = st.pawns[e.child];
    if (seen.has(e.child)) bad.push(`fosters: child ${e.child} twice`);
    seen.add(e.child);
    if (!p || !p.alive || p.household !== e.house)
      bad.push(`fosters: child ${e.child} lives not at household ${e.house}`);
    if (p && ![p.father, p.mother].includes(e.by)) bad.push(`fosters: child ${e.child} is no child of ${e.by}`);
    if (p && st.t - p.born > 18 * globalThis.VB['sim/rules'].YEAR + 48) bad.push(`fosters: ${e.child} is of age`);
    if ((e.craft === null) !== (e.teacher === null))
      bad.push(`fosters: child ${e.child} learns ${e.craft} of ${e.teacher}`);
    if (e.house === e.home || e.paid < e.since || e.paid > st.t)
      bad.push(`fosters: child ${e.child}'s record is amiss`);
  }
};

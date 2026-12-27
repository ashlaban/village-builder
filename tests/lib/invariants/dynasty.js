// State invariants owned by sim/dynasty (VB-2271; tests/lib/invariants.js joins every owner's checks in its declared
// order). Each check pushes its violations, each naming the record, onto `bad`.
module.exports = function check(st, bad) {
  // a dynasty's id is its place in the list; its head is a living member, and it has one while any member lives; a branch is of an older one
  const D = st.dynasties || [],
    living = new Set();
  for (const p of st.pawns) {
    if (p.dynasty === undefined) continue;
    if (!D[p.dynasty]) bad.push(`pawns[${p.id}]: of dynasty ${p.dynasty}, which there is none of`);
    else if (p.alive) living.add(p.dynasty);
  }
  D.forEach((d, i) => {
    if (d.id !== i || !(d.legacy >= 0) || !Number.isFinite(d.legacy) || !(d.since <= st.t))
      bad.push(`dynasties[${i}]: ${JSON.stringify(d)}`);
    if (d.from !== null && !(d.from < i)) bad.push(`dynasties[${i}]: a branch of ${d.from}, no older`);
    if (living.has(i) !== (d.head !== null)) bad.push(`dynasties[${i}]: head ${d.head}, living kin ${living.has(i)}`);
    if (d.head !== null && st.pawns[d.head].dynasty !== i)
      bad.push(`dynasties[${i}]: its head ${d.head} is of another`);
  });
};

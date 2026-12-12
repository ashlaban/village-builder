// State invariants owned by sim/ironwork (VB-1949: tests/lib/invariants.js joins every owner's checks in its declared order). Each check
// pushes its violations, each naming the record, onto `bad`; `$` holds what the checks share (tests/lib/invariants.js checkState).
module.exports = function check(st, bad, $) {
  const { RUNGS } = $;
  // a fence pole carried to a stretch (VB-121, sim/ironwork): absent, or one in hand
  for (const a of st.agents) if (a.pole !== undefined && a.pole !== 1) bad.push(`agent ${a.id}: pole ${a.pole}`);
  // the set's grade (VB-762): absent, or a grade of sim/workmanship; the year forged absent or a whole year
  for (const hh of st.households) {
    if (hh.toolGrade !== undefined && !(Number.isInteger(hh.toolGrade) && hh.toolGrade >= 0 && hh.toolGrade <= 4))
      bad.push(`household ${hh.id}: toolGrade ${hh.toolGrade}`);
    if (hh.forged !== undefined && !Number.isInteger(hh.forged)) bad.push(`household ${hh.id}: forged ${hh.forged}`);
  }
  for (const p of st.pawns) {
    const w = p.wish;
    if (w === undefined || w === null) continue;
    if (
      !Array.isArray(w.rank) ||
      w.rank.length !== RUNGS.length ||
      RUNGS.some((r) => !w.rank.includes(r)) ||
      !(w.farm === null || (Number.isInteger(w.farm) && !!st.farmsteads[w.farm])) ||
      !(
        w.partner === null ||
        (Number.isInteger(w.partner) && !!st.pawns[w.partner] && st.pawns[w.partner].sex !== p.sex)
      ) ||
      !(w.by === undefined || w.by === 'pawn') ||
      (p.alive && w.by === undefined && w.farm === null && w.partner === null && w.rank.every((r, i) => r === RUNGS[i]))
    )
      bad.push(`pawn ${p.id}: wish ${JSON.stringify(w)}`);
  }
};

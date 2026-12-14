// State invariants owned by sim/courting (VB-1949: tests/lib/invariants.js joins every owner's checks in its declared order). Each check
// pushes its violations, each naming the record, onto `bad`; `$` holds what the checks share (tests/lib/invariants.js checkState).
module.exports = function check(st, bad, $) {
  // courting (VB-036; sim/courting): pawn.courting is absent, null or the id of the one it courts, the same on both sides; the two are
  // living, unmarried, of opposite sex, of COURT.minAge or more and never of a degree that may not marry (2 or less; the custom's limit
  // is read where a courtship starts and where their offer is made, and may change under them); courtingSince is a time not after now,
  // and courtRefused is held only while courting, of a pawn; st.courtships holds the man of each couple once, and no other
  {
    const C = globalThis.VB['sim/courting'].COURT,
      Rec = globalThis.VB['sim/records'],
      men = [];
    for (const p of st.pawns) {
      const c = p.courting,
        at = `pawn ${p.id}: courting ${c}`;
      if (c === undefined || c === null) {
        if (p.courtingSince !== undefined && p.courtingSince !== null)
          bad.push(`pawn ${p.id}: courts nobody since ${p.courtingSince}`);
        if (p.courtRefused !== undefined && p.courtRefused !== null)
          bad.push(`pawn ${p.id}: refused, and courts nobody`);
        continue;
      }
      const q = st.pawns[c];
      if (!Number.isInteger(c) || !q) {
        bad.push(`${at}: no such pawn`);
        continue;
      }
      if (q.courting !== p.id) bad.push(`${at}, who courts ${q.courting}`);
      if (!p.alive || !q.alive) bad.push(`${at}: one of them is dead`);
      if (p.sex === q.sex) bad.push(`${at}: of one sex`);
      if (Rec.spouseOf(st, p.id) !== null) bad.push(`${at}, and is married`);
      if (Rec.age(st, p) < C.minAge) bad.push(`${at}, aged ${Rec.age(st, p)}`);
      if (Rec.kinDegree(st, p.id, c) <= 2) bad.push(`${at}: kin of degree ${Rec.kinDegree(st, p.id, c)}`);
      if (!(Number.isFinite(p.courtingSince) && p.courtingSince <= st.t && p.courtingSince === q.courtingSince))
        bad.push(`${at}: since ${p.courtingSince}`);
      const r = p.courtRefused;
      if (
        r !== undefined &&
        r !== null &&
        !(Number.isInteger(r.by) && st.pawns[r.by] && Number.isFinite(r.t) && r.t <= st.t)
      )
        bad.push(`${at}: refused ${JSON.stringify(r)}`);
      if (p.sex === 'm') men.push(p.id);
    }
    // the facilities' index (VB-361): by tile (but a farm's outbuildings, VB-1911) and by owner, as the records give it
    if (st.facilityIdx) {
      const want = { tile: new Map(), owner: new Map() };
      for (const fac of st.facilities || []) {
        if (fac.farm === undefined) want.tile.set(fac.tile, fac.id);
        const k = fac.farm !== undefined ? `farm:${fac.farm}` : `${fac.owner.type}:${fac.owner.id}`;
        if (!want.owner.has(k)) want.owner.set(k, []);
        want.owner.get(k).push(fac.id);
      }
      const flat = (m) => JSON.stringify([...m.entries()].sort((a, b) => String(a[0]).localeCompare(String(b[0]))));
      if (flat(want.tile) !== flat(st.facilityIdx.tile) || flat(want.owner) !== flat(st.facilityIdx.owner))
        bad.push('facilities: the index differs from the records');
    }
    // the piles by owner (VB-1775): st.lying's entries of each owner, in their order
    if (st.lyingBy) {
      const want = new Map();
      for (const l of st.lying || []) {
        const k = `${l.owner.type}:${l.owner.id}`;
        if (!want.has(k)) want.set(k, []);
        want.get(k).push(l.id);
      }
      const flat = (m) => JSON.stringify([...m.entries()].sort((a, b) => String(a[0]).localeCompare(String(b[0]))));
      if (flat(want) !== flat(new Map([...st.lyingBy].map(([k, v]) => [k, v.map((l) => l.id)]))))
        bad.push('lying: the index by owner differs from the list');
    }
    if (st.courtships !== undefined) {
      if (!Array.isArray(st.courtships) || [...st.courtships].sort((a, b) => a - b).join() !== men.join())
        bad.push(`courtships ${JSON.stringify(st.courtships)}: the courting men are ${men.join()}`);
    }
  }
};

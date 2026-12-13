// State invariants owned by sim/ownership (VB-1949: tests/lib/invariants.js joins every owner's checks in its declared order). Each check
// pushes its violations, each naming the record, onto `bad`; `$` holds what the checks share (tests/lib/invariants.js checkState).
module.exports = function check(st, bad, $) {
  const { STAGES, farmFields, grainBad } = $;
  // VB-311: titles: each names a holding that exists (a farm by its house, a field or meadow of its farm by its tile); its owner and user
  // live households or villages (the owner a living pawn on the basis `inherited`, VB-034); its since, rent and kind sound
  if (st.titles) {
    const liveParty = (p) =>
      !!p &&
      Number.isInteger(p.id) &&
      (p.type === 'village'
        ? !!st.villages[p.id]
        : p.type === 'household' && !!st.households[p.id] && !st.households[p.id].dissolved);
    if (!(st.titles instanceof Map)) bad.push('titles: not a Map');
    else
      for (const [key, t] of st.titles) {
        const f = st.farmsteads[t.farm];
        const holds =
          f &&
          (t.kind === 'farm'
            ? f.house === key
            : t.kind === 'field'
              ? f.fields.some((fd) => fd.tile === key)
              : t.kind === 'meadow' && (f.meadows || []).some((m) => m.tile === key));
        if (!holds) bad.push(`titles[${key}]: no ${t.kind} of farmstead ${t.farm} there`);
        const heirOwns =
          t.owner &&
          t.owner.type === 'pawn' &&
          st.pawns[t.owner.id] &&
          st.pawns[t.owner.id].alive &&
          t.basis === 'inherited'; // VB-034
        if (!liveParty(t.owner) && !heirOwns)
          bad.push(
            `titles[${key}]: owner ${JSON.stringify(t.owner)} is not a live household, a village or a living heir`,
          );
        if (!liveParty(t.user))
          bad.push(`titles[${key}]: user ${JSON.stringify(t.user)} is not a live household or a village`);
        if (!Number.isFinite(t.since) || t.since > st.t || !(t.rent >= 0 && Number.isFinite(t.rent)))
          // rent: its avrad in rations a year (sim/soil AVRAD)
          bad.push(`titles[${key}]: since ${t.since} or rent ${t.rent} out of bounds`);
      }
  }
  for (const v of st.villages) {
    if (v.commonFields === undefined) continue;
    if (!Array.isArray(v.commonFields)) {
      bad.push(`villages[${v.id}]: commonFields is not a list`);
      continue;
    }
    v.commonFields.forEach((fd, i) => {
      if (
        fd.id !== i ||
        !STAGES.includes(fd.stage) ||
        st.owner[fd.tile] !== -v.id - 1 ||
        !st.used.has(fd.tile) ||
        farmFields.has(fd.tile)
      )
        bad.push(
          `villages[${v.id}]: common field ${i} ${JSON.stringify({ tile: fd.tile, stage: fd.stage, owner: st.owner[fd.tile] })}`,
        );
    });
  }
  for (const v of st.villages)
    if (v.commonSow !== undefined && !(Number.isInteger(v.commonSow.year) && typeof v.commonSow.sow === 'boolean'))
      bad.push(`villages[${v.id}]: commonSow ${JSON.stringify(v.commonSow)}`);
  for (const v of st.villages) {
    if (grainBad(v.grain)) bad.push(`villages[${v.id}]: grain is ${JSON.stringify(v.grain)}`);
    // the reach test to fishing water (sim/drying, VB-300): tested for no more farms than the village has
    if (
      v.fishing !== undefined &&
      !(
        v.fishing &&
        Number.isInteger(v.fishing.farms) &&
        v.fishing.farms <= v.farmsteads.length &&
        typeof v.fishing.near === 'boolean'
      )
    )
      bad.push(`villages[${v.id}]: fishing ${JSON.stringify(v.fishing)}`);
    // every village has the Culture settlement of the same id (sim/society, addSettlement); moving to new land (sim/settle)
    const s = st.cenv.settlements[v.id];
    if (!s || s.id !== v.id) bad.push(`villages[${v.id}]: no Culture settlement with its id`);
    if (!(Number.isInteger(v.crowded) && v.crowded >= 0)) bad.push(`villages[${v.id}]: crowded is ${v.crowded}`);
    const fd = v.founded;
    if (
      fd !== null &&
      !(Number.isInteger(fd.from) && fd.from >= 0 && fd.from < v.id && st.pawns[fd.by] && Number.isFinite(fd.t))
    ) {
      bad.push(`villages[${v.id}]: founded is ${JSON.stringify(fd)}`);
    }
  }
};

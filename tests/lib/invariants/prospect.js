// State invariants owned by sim/prospect (VB-1949: tests/lib/invariants.js joins every owner's checks in its declared order). Each check
// pushes its violations, each naming the record, onto `bad`; `$` holds what the checks share (tests/lib/invariants.js checkState).
module.exports = function check(st, bad, $) {
  const { onRiver, projectSteps } = $;
  // what the villages have found (VB-358): a live village id, and each vein once, a hidden one of this world
  (st.finds || new Map()).forEach((found, v) => {
    const hiddenKind = (id) =>
      st.w.veinKind && id >= 1 && id < st.w.veinKind.length && [3, 4, 5, 6, 7].includes(st.w.veinKind[id]);
    if (!st.villages[v] || new Set(found).size !== found.length || !found.every(hiddenKind))
      bad.push(`finds[${v}]: ${JSON.stringify(found)}`);
  });
  for (const f of st.farmsteads) {
    if (onRiver(f.house)) bad.push(`farmsteads[${f.id}]: house on river tile ${f.house}`);
    for (const fd of f.fields)
      if (onRiver(fd.tile)) bad.push(`farmsteads[${f.id}]: field ${fd.id} on river tile ${fd.tile}`);
    for (const pj of f.household === null ? [] : projectSteps(f.household))
      if (onRiver(pj.place)) bad.push(`farmsteads[${f.id}]: new field on river tile ${pj.place}`);
    for (const m of f.meadows || [])
      if (onRiver(m.tile) || st.w.water[m.tile])
        bad.push(`farmsteads[${f.id}]: meadow ${m.id} on river or water tile ${m.tile}`);
  }
};

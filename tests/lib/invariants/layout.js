// State invariants owned by sim/layout (VB-1949: tests/lib/invariants.js joins every owner's checks in its declared order). Each check
// pushes its violations, each naming the record, onto `bad`; `$` holds what the checks share (tests/lib/invariants.js checkState).
module.exports = function check(st, bad, $) {
  const { onRiver, projectSteps } = $;
  // VB-1667: a lone farm's village follows its house: a village of one farm and no green has its centre on that farm's house (sim/layout
  // seeds it so, sim/green moves it when the house moves)
  for (const v of st.villages)
    if (!v.green && v.farmsteads.length === 1 && v.center !== st.farmsteads[v.farmsteads[0]].house)
      bad.push(
        `village ${v.id}: one farm and no green, its centre ${v.center} not the house ${st.farmsteads[v.farmsteads[0]].house}`,
      );
  // no house, field, new field or meadow on a river tile (a meadow on no water at all)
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

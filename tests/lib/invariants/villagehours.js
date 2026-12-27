// State invariants owned by sim/villagehours (VB-1949: tests/lib/invariants.js joins every owner's checks in its declared order). Each check
// pushes its violations, each naming the record, onto `bad`; `$` holds what the checks share (tests/lib/invariants.js checkState).
module.exports = function check(st, bad, $) {
  // the walking hours between villages (VB-286): a row a village, each as long as the villages are many; 0 on the diagonal, symmetric, and
  // every other entry null or a number in (0, ROUTE.reach / SPEED]
  {
    const T = st.villageHours,
      n = st.villages.length,
      top = globalThis.VB['sim/routes'].ROUTE.reach / globalThis.VB['sim/rules'].SPEED;
    if (!Array.isArray(T) || T.length !== n)
      bad.push(`villageHours: ${Array.isArray(T) ? T.length : T} rows for ${n} villages`);
    else
      for (let v = 0; v < n; v++) {
        if (!Array.isArray(T[v]) || T[v].length !== n) {
          bad.push(`villageHours[${v}]: not a row of ${n}`);
          continue;
        }
        for (let u = 0; u < n; u++) {
          const h = T[v][u];
          if (u === v ? h !== 0 : !(h === null || (typeof h === 'number' && h > 0 && h <= top + 1e-9)))
            bad.push(`villageHours[${v}][${u}]: ${h}`);
          else if (
            u > v &&
            Array.isArray(T[u]) &&
            ((h === null) !== (T[u][v] === null) || (h !== null && Math.abs(h - T[u][v]) > 1e-9))
          )
            bad.push(`villageHours[${v}][${u}]: not symmetric`);
        }
      }
  }
  // the winter table (VB-808): none, or a row a village as the land table's, 0 on the diagonal, symmetric, every other entry null or a number
  // in (0, WINTER_HOURS]
  if (st.winterHours !== null && st.winterHours !== undefined) {
    const T = st.winterHours,
      n = st.villages.length,
      top = globalThis.VB['sim/villagehours'].WINTER_HOURS;
    if (!Array.isArray(T) || T.length !== n)
      bad.push(`winterHours: ${Array.isArray(T) ? T.length : T} rows for ${n} villages`);
    else
      for (let v = 0; v < n; v++) {
        if (!Array.isArray(T[v]) || T[v].length !== n) {
          bad.push(`winterHours[${v}]: not a row of ${n}`);
          continue;
        }
        for (let u = 0; u < n; u++) {
          const h = T[v][u];
          if (u === v ? h !== 0 : !(h === null || (typeof h === 'number' && h > 0 && h <= top + 1e-9)))
            bad.push(`winterHours[${v}][${u}]: ${h}`);
          else if (u > v && Array.isArray(T[u]) && (h === null ? T[u][v] !== null : !(Math.abs(h - T[u][v]) <= 1e-9)))
            bad.push(`winterHours[${v}][${u}]: not symmetric`);
        }
      }
  }
  // the household charged with a village's tar pit (VB-673): none, or a household that is or was of the world
  // the village mill (VB-093): its millstones of a quern's kind and a grade; the loads laid by for it within MILL's, none negative
  for (const v of st.villages) {
    const s = v.millstones;
    if (
      s !== undefined &&
      !(s && ['sandstone', 'granite'].includes(s.kind) && Number.isInteger(s.grade) && s.grade >= 0 && s.grade < 5)
    )
      bad.push(`mill: village ${v.id} has millstones ${JSON.stringify(s)}`);
    const m = v.mill;
    if (m === undefined) continue;
    const M = globalThis.VB['sim/mill'].MILL;
    for (const [g, cap] of [
      ['stone', M.stone],
      ['timber', M.timber],
      ['metal/iron', M.iron],
    ])
      if (!(m && m.held && (m.held[g] || 0) >= 0 && (m.held[g] || 0) <= cap + 1e-6))
        bad.push(`mill: village ${v.id} holds ${JSON.stringify(m && m.held)} for its mill`);
    const W = globalThis.VB['sim/stonewalls'].MILLWALLS.stone;
    if (m.walls !== undefined && !(m.walls >= 0 && m.walls <= W + 1e-6))
      bad.push(`mill: village ${v.id} holds ${m.walls} loads for its mill's walls`);
  }
  for (const v of st.villages)
    if (v.tarBy !== undefined && v.tarBy !== null && !(Number.isInteger(v.tarBy) && st.households[v.tarBy]))
      bad.push(`tar: village ${v.id} charged household ${JSON.stringify(v.tarBy)}`);
  // a village's own rite days (VB-775): three, one in each season's window of RITE.spread days after the season's day
  {
    const R = globalThis.VB['sim/rules'].RITE;
    for (const v of st.villages) {
      if (v.riteDays === undefined) continue;
      if (
        !Array.isArray(v.riteDays) ||
        v.riteDays.length !== R.days.length ||
        v.riteDays.some((d, i) => !Number.isInteger(d) || d < R.days[i][1] || d > R.days[i][1] + R.spread)
      )
        bad.push(`rite days: village ${v.id} has ${JSON.stringify(v.riteDays)}`);
    }
  }
};

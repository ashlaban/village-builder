// State invariants owned by sim/grazing (VB-1949: tests/lib/invariants.js joins every owner's checks in its declared order). Each check
// pushes its violations, each naming the record, onto `bad`; `$` holds what the checks share (tests/lib/invariants.js checkState).
module.exports = function check(st, bad, $) {
  const { N, gens } = $;
  // the village's way out (sim/grazing, VB-446): absent, or chosen in a season not to come; none (to -1, no tiles), or a walk of neighbouring
  // tiles from the green to `to`
  for (const v of st.villages) {
    const dw = v.droveway;
    if (dw === undefined) continue;
    const T = dw && dw.tiles,
      nb = st.w.nb;
    const ok =
      dw &&
      Number.isInteger(dw.season) &&
      dw.season <= Math.floor(st.t / 24 / globalThis.VB['sim/rules'].SEASON_DAYS) &&
      Array.isArray(T) &&
      (dw.to === -1
        ? T.length === 0
        : T.length > 1 &&
          T[0] === v.center &&
          T[T.length - 1] === dw.to &&
          T.every((t, i) => i === 0 || nb.slice(T[i - 1] * 6, T[i - 1] * 6 + 6).includes(t)));
    if (!ok) bad.push(`villages[${v.id}]: droveway ${JSON.stringify(dw)}`);
  }
  if (st.cenv.settlements.length !== st.villages.length)
    bad.push(`${st.cenv.settlements.length} settlements for ${st.villages.length} villages`);
  for (const c of st.cenv.cultures) {
    const f = c.namePrefs && c.namePrefs.farm;
    if (!Array.isArray(f) || !f.length || new Set(f).size !== f.length || !f.every((g) => gens.includes(g)))
      bad.push(`cultures[${c.id}]: namePrefs ${JSON.stringify(c.namePrefs)}`);
    // VB-257: the culture's practices that are not customs, each one of its options
    const P = globalThis.VB['sim/customs'].PRACTICES;
    for (const k of Object.keys(P))
      if (!c.practices || !P[k].opts.some((o) => o[0] === c.practices[k]))
        bad.push(`cultures[${c.id}]: practice ${k} is ${c.practices && c.practices[k]}`);
  }
  // grazing pressure (sim/grazing, VB-136): one finite value, not negative, a tile
  if (st.w.graze) {
    let off = 0;
    for (let i = 0; i < N; i++) if (!(st.w.graze[i] >= 0 && st.w.graze[i] < Infinity)) off++;
    if (st.w.graze.length !== N || off)
      bad.push(`w.graze: ${off} tiles with a pressure out of place, of ${st.w.graze.length}`);
  }
};

// State invariants owned by sim/climate (VB-1949: tests/lib/invariants.js joins every owner's checks in its declared order). Each check
// pushes its violations, each naming the record, onto `bad`; `$` holds what the checks share (tests/lib/invariants.js checkState).
module.exports = function check(st, bad, $) {
  // VB-807, each tile's winter (19 Dec 2026): the winter's year, warmth (-1 to 1), the last day fallen (-1 to 47) and the dates told (a
  // bit a date); each tile's dates in the order of DATES, none on a tile whose curve stays above the snow's line all winter (judged in a
  // mild winter: warmth 1); and the compiled ground's season of each tile its state's (sim/climate groundOf)
  if (st.climate) {
    const Cl = globalThis.VB['sim/climate'],
      { DATES, CLIMATE } = Cl,
      cl = st.climate,
      w = st.w;
    if (
      !Number.isInteger(cl.year) ||
      !(cl.warmth >= -1 && cl.warmth <= 1) ||
      !Number.isInteger(cl.day) ||
      cl.day < -1 ||
      cl.day > 47 ||
      !Number.isInteger(cl.told) ||
      cl.told < 0 ||
      cl.told >= 1 << DATES.length
    )
      bad.push(`climate: ${JSON.stringify(cl)}`);
    else {
      const td = Cl.tileDates(w, cl.warmth);
      let order = -1,
        warm = -1;
      for (let i = 0; i < w.N; i++) {
        const ds = DATES.map((_, d) => td.dates[6 * i + d]).filter((x) => x !== 255);
        if (order < 0 && ds.some((x, k) => k && x < ds[k - 1])) order = i;
        if (warm < 0 && ds.length && w.tJan[i] - CLIMATE.swing >= CLIMATE.snow + 0.5) warm = i;
      }
      if (order >= 0) bad.push(`climate: tile ${order}'s dates out of order`);
      if (warm >= 0) bad.push(`climate: tile ${warm} has dates, though its winter never falls to snow`);
      if (w.ground) {
        let off = -1;
        for (let i = 0; i < w.N && off < 0; i++) if (w.ground.season[i] !== Cl.groundOf(st, i)) off = i;
        if (off >= 0) bad.push(`climate: tile ${off}'s ground is not its state's (${Cl.tileState(st, off)})`);
      }
    }
  }
};

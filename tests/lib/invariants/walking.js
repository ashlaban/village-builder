// State invariants owned by sim/walking (VB-1949: tests/lib/invariants.js joins every owner's checks in its declared order). Each check
// pushes its violations, each naming the record, onto `bad`; `$` holds what the checks share (tests/lib/invariants.js checkState).
module.exports = function check(st, bad, $) {
  const { N } = $;
  // the ground compiled (VB-808, sim/walking w.ground): each tile's cost and ice equal the rule computed afresh on its tile's season, so
  // no change of a tile's cost has gone by sim/routes costChanged unseen
  if (st.w.ground) {
    const Wk = globalThis.VB['sim/walking'],
      g = st.w.ground;
    let off = 0,
      first = -1;
    for (let i = 0; i < N; i++) {
      const c = Wk.ruleCost(st.w, i);
      if (!(g.cost[i] === c || (Number.isNaN(c) && Number.isNaN(g.cost[i])))) {
        off++;
        if (first < 0) first = i;
      }
    }
    if (off || g.cost.length !== N || g.season.length !== N)
      bad.push(
        `w.ground: ${off} tiles costed out of step with the rule (first ${first}: ${first >= 0 ? `${g.cost[first]} against ${Wk.ruleCost(st.w, first)}` : '-'})`,
      );
  }
  // the generated climate (VB-342): the wind a unit vector, rain from 0 to 3000 mm a year and only on land
  if (st.w.rain) {
    let off = 0;
    for (let i = 0; i < N; i++)
      if (!(st.w.rain[i] >= 0 && st.w.rain[i] <= 3000) || (st.w.water[i] && st.w.rain[i] !== 0)) off++;
    if (off || !st.w.wind || Math.abs(Math.hypot(st.w.wind[0], st.w.wind[1]) - 1) > 1e-9)
      bad.push(`w.rain, w.wind: ${off} tiles out of range, or no unit wind`);
  }
  // the kept lists of walking reach (VB-452; sim/walking reachTiles): for each farm with a household and each reach the ground searches ask
  // (fishing, gathering, hunting), the kept list is what a new search from the house finds now, tile for tile in its order
  {
    const V = globalThis.VB,
      Walking = V['sim/walking'],
      Ru = V['sim/rules'],
      walk = Walking.walkable(st.w);
    let off = 0,
      first = null;
    for (const f of st.farmsteads) {
      if (f.household === null) continue;
      for (const steps of new Set([Ru.FISH.reach, V['sim/forage'].FORAGE.reach, Ru.DEER.hunt.reach])) {
        const kept = Walking.reachTiles(st.w, f.house, steps),
          now = [...V['sim/hex'].bfs(st.w, f.house, steps, walk).dist.keys()];
        if (kept.length !== now.length || now.some((t, i) => kept[i] !== t)) {
          off++;
          first ??= `house ${f.house}, ${steps} steps`;
        }
      }
    }
    if (off) bad.push(`reachTiles: ${off} kept lists differ from a new search (${first})`);
  }
};

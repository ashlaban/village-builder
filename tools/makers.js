// The makers report (VB-839), for tools/sim.js --report makers [--json]: for each village its maker households, and for the island the
// fullest village's share of them, the villages with three or more, and the same share five years earlier; beside it the three mocks'
// band without boats (10 to 22% at the fullest village; docs/cities/mock-town-emergence.md, findings 15 and 27) and the plan's
// expectation with them (a quarter to a third at the leading landing; design.md, A town before the ship), and which the run is inside, as
// a description with no target. A maker household: one whose leading occupation of the last three years is a craft, by VB-365's view
// (sim/occupations) applied to the hours of all its living members: the craft with most of their work hours, over OCC.share of them.
// The share at the leading landing waits for the boat-load counts (docs/plans/VB-1924.md, section 8), which do not exist yet: the
// report says so. It reads the run once a year and writes nothing to it; it costs nothing in a step.
require('./help.js')(__filename);
module.exports = (VB, st) => {
  const { OCC } = VB['sim/occupations'],
    { SKILLS } = VB['sim/skills'],
    YEAR = VB['sim/rules'].YEAR;
  const BAND = [0.1, 0.22],
    LANDING = [0.25, 1 / 3];
  const years = [];
  // household hh's leading craft over the last 3 calendar years, or null (the members' hours rings, sim/occupations @state pawn.hours)
  function craftOf(hh, now) {
    let all = 0;
    const by = {};
    for (const id of hh.members) {
      const h = st.pawns[id].hours;
      if (!st.pawns[id].alive || !h) continue;
      for (let i = 0; i < 3; i++) {
        if (!(h.y[i] > now - 3)) continue;
        all += h.w[i];
        for (const c in h.c) if (h.c[c][i]) by[c] = (by[c] || 0) + h.c[c][i];
      }
    }
    let best = null;
    for (const c of SKILLS.crafts) if (by[c] > 0 && (best === null || by[c] > by[best])) best = c;
    const share = best !== null && all > 0 ? by[best] / all : 0;
    if (share > top.share) Object.assign(top, { share, craft: best });
    return share > OCC.share ? best : null;
  }
  let top = { share: 0, craft: null };
  function year(y) {
    top = { share: 0, craft: null };
    const now = Math.floor(st.t / YEAR),
      byVillage = new Map();
    for (const h of st.liveHouseholds) {
      const hh = st.households[h];
      if (hh.farmstead === null) continue;
      const v = st.farmsteads[hh.farmstead].village,
        row = byVillage.get(v) || { households: 0, makers: 0, crafts: {} };
      row.households++;
      const c = craftOf(hh, now);
      if (c) {
        row.makers++;
        row.crafts[c] = (row.crafts[c] || 0) + 1;
      }
      byVillage.set(v, row);
    }
    const all = [...byVillage.values()].reduce((s, r) => s + r.makers, 0);
    let fullest = null;
    for (const [v, r] of byVillage) if (fullest === null || r.makers > byVillage.get(fullest).makers) fullest = v;
    years.push({
      year: y,
      makers: all,
      households: [...byVillage.values()].reduce((s, r) => s + r.households, 0),
      fullest: fullest === null ? null : st.villages[fullest].name,
      share: all > 0 ? byVillage.get(fullest).makers / all : null,
      threeOrMore: [...byVillage.values()].filter((r) => r.makers >= 3).length,
      called: st.pawns.filter((p) => p.alive && VB['sim/occupations'].occupation(st, p)).length,
      top: { ...top },
      villages: [...byVillage].map(([v, r]) => ({ village: st.villages[v].name, ...r })),
    });
  }
  const pct = (x) => (x === null ? 'none' : `${(100 * x).toFixed(1)}%`);
  function inside(x) {
    if (x === null) return 'no maker households: neither band can be read';
    if (x < BAND[0]) return "below the mocks' band without boats";
    if (x <= BAND[1]) return "inside the mocks' band without boats";
    if (x < LANDING[0]) return "above the mocks' band, below the plan's landing share";
    if (x <= LANDING[1]) return "inside the plan's share at a landing (with boats)";
    return "above the plan's share at a landing";
  }
  return {
    year,
    result() {
      const last = years[years.length - 1],
        before = years.length > 5 ? years[years.length - 6] : null;
      if (!last) return { years: 0 };
      return {
        year: last.year,
        makers: last.makers,
        households: last.households,
        fullest: last.fullest,
        fullestShare: pct(last.share),
        fiveYearsEarlier: before
          ? `${pct(before.share)} (year ${before.year}, ${before.fullest})`
          : 'the run is shorter than six years',
        villagesWithThreeOrMore: last.threeOrMore,
        pawnsCalledByACraft: last.called,
        highestCraftShare: last.top.craft
          ? `${pct(last.top.share)} of a household's work hours (${last.top.craft}); a maker needs over ${pct(OCC.share)}`
          : 'no craft hours',
        bandWithoutBoats: `${pct(BAND[0])} to ${pct(BAND[1])} at the fullest village (the mocks)`,
        withBoats: `${pct(LANDING[0])} to ${pct(LANDING[1])} at the leading landing (the plan)`,
        leadingLanding: 'not counted: the boat-load counts (docs/plans/VB-1924.md, section 8) do not exist yet',
        reading: inside(last.share),
        villages: last.villages
          .filter((r) => r.makers > 0)
          .sort((a, b) => b.makers - a.makers)
          .map(
            (r) =>
              `${r.village}: ${r.makers} of ${r.households} (${Object.entries(r.crafts)
                .map(([c, n]) => `${n} ${c}`)
                .join(', ')})`,
          ),
      };
    },
  };
};

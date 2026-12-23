// The estates report (VB-2222), for tools/sim.js --report estates [--json]: whether the island grows an elite, judged by its estates
// (design.md, Balance loops and targets, The elite judged by estates). It counts, as heads and per 1,000 living, the households that land
// they own frees from subsistence farming (landed: sim/class), and apart from them the elite that are not landed: those the alderman's
// office keeps (in office now, or given its keep in the last year reckoned), named, and the rest (lenders). Then the rent paid in the last
// year each village's meeting reckoned: its sum, how many receive any, the largest receivers' shares, and how far the nearest household
// is from an estate (its income from land in shares of its need; landed takes CLASS.eliteIn, CLASS.years years running), with the fields
// it owns and works, its people and its holder's age (an old couple needs little, so a small rent frees it). Rents of a year not yet reckoned are not in it. An alderman's fields worked by the days owed
// to the office count as land that frees it (sim/class), so the landed in office are counted beside the landed. A read of the run at its
// end; it writes nothing to it.
require('./help.js')(__filename);
const round = (x, d = 0) => +x.toFixed(d);
module.exports = (VB, st) => {
  const { classOf, CLASS } = VB['sim/class'];
  const living = st.pawns.filter((p) => p.alive).length,
    aldermen = new Set(st.villages.map((v) => v.alderman).filter((id) => id !== null && id !== undefined));
  const rows = st.households
    .filter((h) => !h.dissolved && h.farmstead !== null)
    .map((h) => {
      const c = classOf(st, h),
        P = c.parts || { rent: 0, keep: 0, interest: 0, hours: 0, wages: 0, need: 0 };
      return {
        id: h.id,
        farm: st.farmsteads[h.farmstead].name,
        people: h.members.filter((id) => st.pawns[id].alive).length,
        elite: c.elite,
        landed: c.landed,
        holderAge: h.holder === null ? null : Math.floor(st.pawns[h.holder].age),
        office: aldermen.has(h.holder) || P.keep > 0,
        others: c.m,
        land: c.ml,
        rent: P.rent,
        keep: P.keep,
        interest: P.interest,
        hands: P.hours - P.wages,
        owned: c.owned,
        worked: c.worked,
      };
    })
    .filter((r) => r.people > 0); // a farm whose heir has not come yet is nobody's living
  const group = (l) => {
    const people = l.reduce((s, r) => s + r.people, 0);
    return { households: l.length, people, per1000: living ? round((1000 * people) / living, 1) : 0 };
  };
  const landed = rows.filter((r) => r.landed),
    unlanded = rows.filter((r) => r.elite && !r.landed),
    byRent = rows.filter((r) => r.rent > 0).sort((a, b) => b.rent - a.rent || a.id - b.id),
    total = byRent.reduce((s, r) => s + r.rent, 0),
    share = (n) => (total > 0 ? round((100 * byRent.slice(0, n).reduce((s, r) => s + r.rent, 0)) / total, 1) : 0);
  const median = (l) => (l.length ? l.sort((a, b) => a - b)[l.length >> 1] : null);
  const line = (r) => ({
    household: r.id,
    farm: r.farm,
    alderman: r.office,
    people: r.people,
    holderAge: r.holderAge,
    rent: round(r.rent),
    othersHands: round(r.hands),
    fromLand: round(r.land, 2),
    fromOthers: round(r.others, 2),
    owned: r.owned,
    worked: r.worked,
  });
  return {
    living,
    households: rows.length,
    landed: group(landed),
    landedHolderAge: median(landed.map((r) => r.holderAge)),
    landedFieldsOwned: median(landed.map((r) => r.owned)),
    landedInOffice: landed.filter((r) => r.office).length,
    eliteByOffice: {
      ...group(unlanded.filter((r) => r.office)),
      farms: unlanded.filter((r) => r.office).map((r) => r.farm),
    },
    eliteOtherwise: group(unlanded.filter((r) => !r.office)),
    rent: {
      paid: round(total),
      receivers: byRent.length,
      largestPct: share(1),
      fiveLargestPct: share(5),
      toOfficePct:
        total > 0 ? round((100 * byRent.filter((r) => r.office).reduce((s, r) => s + r.rent, 0)) / total, 1) : 0,
    },
    landedTakes: `${CLASS.eliteIn} of the year's need from land, ${CLASS.years} years running`,
    nearest: rows
      .slice()
      .sort((a, b) => b.land - a.land || a.id - b.id)
      .slice(0, 5)
      .map(line),
    largestReceivers: byRent.slice(0, 5).map(line),
  };
};

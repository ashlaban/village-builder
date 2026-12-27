// State invariants owned by sim/villagename (tests/lib/invariants.js joins every owner's checks in its declared order). Each check pushes its
// violations, each naming the record, onto `bad`.
module.exports = function check(st, bad) {
  // a village's standing and renown come together, the renown never under 0; the food it gave away is a sum above 0 and an hour gone by
  for (const v of st.villages) {
    if ((v.standing === undefined) !== (v.renown === undefined)) bad.push(`villages[${v.id}]: standing without renown`);
    if (v.standing !== undefined && !(Number.isFinite(v.standing) && v.renown >= 0 && Number.isFinite(v.renown)))
      bad.push(`villages[${v.id}]: standing ${v.standing}, renown ${v.renown}`);
    if (v.hosted !== undefined && !(v.hosted.guests >= 0 && v.hosted.ale >= 0 && v.hosted.t <= st.t))
      bad.push(`villages[${v.id}]: hosted ${JSON.stringify(v.hosted)}`);
    if (v.aid !== undefined && !(v.aid[0] > 0 && Number.isFinite(v.aid[0]) && v.aid[1] <= st.t))
      bad.push(`villages[${v.id}]: aid ${v.aid}`);
  }
};

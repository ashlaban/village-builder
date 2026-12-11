// The food balance of a group of household-years (tools/balance.js, VB-1711): food made over food needed as a ratio of sums, the group's
// total made over its total need, so a household of no need (an empty one) adds nothing to either and cannot skew it as a mean of each
// household's own ratio did (its made over a need floored at 1). rows: [{total, need}], rations a year.
function madeOverNeed(rows) {
  let made = 0,
    need = 0;
  for (const r of rows) {
    made += r.total;
    need += r.need;
  }
  return need > 0 ? made / need : NaN;
}
module.exports = { madeOverNeed };

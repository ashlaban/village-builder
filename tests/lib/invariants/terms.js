// State invariants owned by sim/terms (VB-1949: tests/lib/invariants.js joins every owner's checks in its declared order). Each check
// pushes its violations, each naming the record, onto `bad`; `$` holds what the checks share (tests/lib/invariants.js checkState).
module.exports = function check(st, bad, $) {
  // a marriage's terms (VB-276; sim/terms): pawn.advance absent or {household (a household id), n > 0}; pawn.morningGift and pawn.dower
  // absent or a positive number, the morning gift on a woman; a match offer's terms {dowry, gift} whole and not negative
  for (const p of st.pawns) {
    const a = p.advance;
    if (a !== undefined && !(a && Number.isInteger(a.household) && st.households[a.household] && a.n > 0))
      bad.push(`pawn ${p.id}: advance ${JSON.stringify(a)}`);
    if (
      p.morningGift !== undefined &&
      !(Number.isFinite(p.morningGift) && p.morningGift > 0 && p.sex === 'f' && p.alive)
    )
      bad.push(`pawn ${p.id}: morningGift ${p.morningGift}`);
    const d = p.dower; // a living widow's, owed by a household that stands
    if (
      d !== undefined &&
      !(d && p.alive && p.sex === 'f' && d.n > 0 && st.households[d.household] && !st.households[d.household].dissolved)
    )
      bad.push(`pawn ${p.id}: dower ${JSON.stringify(d)}`);
    const g = p.giftGoods; // the goods set aside of one or the other, whole and more than none
    if (
      g !== undefined &&
      !(
        (p.morningGift || p.dower) &&
        p.alive &&
        Object.values(g).length &&
        Object.values(g).every((n) => Number.isInteger(n) && n > 0)
      )
    )
      bad.push(`pawn ${p.id}: giftGoods ${JSON.stringify(g)}`);
    const pr = p.proposal; // a spokesman's match for a member (sim/player, VB-276)
    if (pr !== undefined && !(pr && st.pawns[pr.for] && st.pawns[pr.partner] && pr.for !== p.id))
      bad.push(`pawn ${p.id}: proposal ${JSON.stringify(pr)}`);
  }
};

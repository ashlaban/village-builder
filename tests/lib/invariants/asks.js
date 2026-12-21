// State invariants owned by sim/asks (VB-1949: tests/lib/invariants.js joins every owner's checks in its declared order). Each check
// pushes its violations, each naming the record, onto `bad`; `$` holds what the checks share (tests/lib/invariants.js checkState).
module.exports = function check(st, bad, $) {
  // the asks for goods (VB-699): each open ask under a made good its household asks for, made by now and n > 0, on the basis swap or
  // gift, ordered from no maker or another household; at most ASKS.cap a household and one a good; the tally's counts whole and none negative, met and lapsed within those asked.
  if (st.asks !== undefined) {
    const { ASKS } = globalThis.VB['sim/asks'],
      Tg = globalThis.VB['sim/targets'],
      per = new Map();
    for (const [good, L] of Object.entries(st.asks.open || {})) {
      if (!Tg.isMade(good) || !Array.isArray(L)) {
        bad.push(`asks: ${good} is not a made good with a list`);
        continue;
      }
      const once = new Set();
      for (const a of L) {
        if (
          !(
            Number.isInteger(a.household) &&
            st.households[a.household] &&
            a.n > 0 &&
            a.made <= st.t &&
            (a.basis === 'swap' || a.basis === 'gift') &&
            (a.maker === null || (st.households[a.maker] && a.maker !== a.household))
          ) ||
          once.has(a.household)
        )
          bad.push(`asks.open.${good}: ${JSON.stringify(a)}`);
        once.add(a.household);
        per.set(a.household, (per.get(a.household) || 0) + 1);
      }
    }
    for (const [h, n] of per) if (n > ASKS.cap) bad.push(`asks: household ${h} holds ${n} asks, over ${ASKS.cap}`);
    for (const [good, c] of Object.entries(st.asks.tally || {}))
      if (![c.asked, c.met, c.lapsed].every((x) => Number.isInteger(x) && x >= 0) || c.met + c.lapsed > c.asked)
        bad.push(`asks.tally.${good}: ${JSON.stringify(c)}`);
  }
};

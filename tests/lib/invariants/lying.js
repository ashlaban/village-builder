// State invariants owned by sim/lying (VB-1949: tests/lib/invariants.js joins every owner's checks in its declared order). Each check
// pushes its violations, each naming the record, onto `bad`; `$` holds what the checks share (tests/lib/invariants.js checkState).
module.exports = function check(st, bad, $) {
  // loads lying where their carrier fell (VB-611, sim/lying): absent or a non-empty list in the order put down, ids distinct, rising and
  // within st.lyingSeq; each of a kind that carries a load (one with a fetch kind), a load above 0, on a tile of the map, put down in the
  // past (Kim, 20 Dec 2026: timber, stone and carts keep, and food spoils by the weather, so no age bounds a pile), owned by a household or village that exists
  if (st.lying !== undefined) {
    const KS = globalThis.VB['sim/kinds'].KINDS;
    if (!Array.isArray(st.lying) || !st.lying.length)
      bad.push(`lying: ${Array.isArray(st.lying) ? 'empty' : typeof st.lying}`);
    else
      st.lying.forEach((l, n) => {
        const at = `lying[${n}] (${l.id})`,
          prev = st.lying[n - 1],
          o = l.owner;
        if (!Number.isInteger(l.id) || !(l.id <= st.lyingSeq) || (prev && !(prev.id < l.id && prev.t <= l.t)))
          bad.push(`${at}: id ${l.id} out of order, or past lyingSeq ${st.lyingSeq}`);
        if (
          l.kind !== 'estate' && // a dead-out household's goods: no one fetches them, they pass with the farm (VB-1697, sim/heirs)
          !(KS[l.kind] && KS[l.kind].methods) &&
          !Object.keys(KS).some((k) => globalThis.VB['sim/doing'].planOf(k).uses.includes(l.kind))
        )
          bad.push(`${at}: kind ${l.kind} has no fetching`); // a kind with methods: its stray method (VB-1775)
        if (!(l.n > 0) || !Number.isFinite(l.n)) bad.push(`${at}: a load of ${l.n}`);
        if (!Number.isInteger(l.tile) || l.tile < 0 || l.tile >= st.w.COLS * st.w.ROWS)
          bad.push(`${at}: on tile ${l.tile}`);
        if (!(l.t <= st.t)) bad.push(`${at}: put down at ${l.t}, after now`);
        if (!o || !((o.type === 'household' && st.households[o.id]) || (o.type === 'village' && st.villages[o.id])))
          bad.push(`${at}: owner ${JSON.stringify(o)}`);
        if (!l.of || !Number.isInteger(l.of.src)) bad.push(`${at}: no task tile`);
        // an estate (VB-1697): the goods of a household that died out, its own, at its house; its load the sum of their units
        if (
          l.kind === 'estate' &&
          !(
            o.type === 'household' &&
            st.households[o.id] &&
            st.households[o.id].dissolved &&
            l.of.goods &&
            Math.abs(globalThis.VB['sim/lying'].estateSize(l.of.goods) - l.n) <= 1e-6 * Math.max(1, l.n)
          )
        )
          bad.push(`${at}: an estate not of a dissolved household, or not the sum of its goods`);
        if (
          l.kind === 'leftCart' &&
          !(
            o &&
            o.type === 'household' &&
            st.households[o.id] &&
            st.households[o.id].carts.some((c) => c.at && c.kind === l.of.cart.kind && c.built === l.of.cart.built)
          )
        )
          bad.push(`${at}: a cart left standing that its household does not have out`);
      });
  }
};

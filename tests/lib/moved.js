// What moved in a holder's stores for one reason (a kind of sim/stores MOVEMENTS), whether kept as entries or as yearly totals: the sum of
// the movements of a good (of any good with none named), a stake's left out. A test reads the ledger itself only for what an entry alone tells.
const moved = (holder, kind, good) =>
  [...holder.ledger, ...holder.totals]
    .filter((x) => x.kind === kind && !x.stake && (good === undefined || x.good === good))
    .reduce((n, x) => n + x.n, 0);
module.exports = { moved };

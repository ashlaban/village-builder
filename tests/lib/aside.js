// Grain set aside for a household and not yet fetched home (sim/gifts setAside; VB-1960, VB-1175): the stops of its members' fetches
// booked as `as` (a rent, a share), and the grain left lying for it when none could go. And the carry the moving round passes to
// sim/heirland payRent and sim/cottage payOwed, for tests that call those directly.
const VB = require('../../src/load.js');
function aside(st, hh, as) {
  let n = 0;
  for (const j of st.away)
    if (j.why === 'fetch' && j.gift && j.gift.to === hh.id) for (const s of j.gift.stops) if (s.as === as) n += s.left;
  for (const l of st.lying || [])
    if (l.kind === 'leftGrain' && l.owner.type === 'household' && l.owner.id === hh.id) n += l.n;
  return n;
}
const carryOf = (st, as) => (from, to, n) => VB['sim/gifts'].setAside(st, from, to, n, as);
module.exports = { aside, carryOf };

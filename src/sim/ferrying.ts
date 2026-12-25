// @sys sim/ferrying [agency]: one who marries over the sea is rowed to the new home by one of a household with a boat, who comes home again
import type { State, Betrothal, Household } from '../types.ts';
import { passage } from './boating.ts';
import type { Passage } from './boating.ts';
import { byLand } from './villagehours.ts';
import { carrierOf } from './exchange.ts';
import { setsOut } from './rules.ts';
import { ferry } from './journeys.ts';

// How the one of a betrothed pair who moves comes over: `along`, rowed by one of the household it leaves, whose boat it is; or `fetched` by
// one of the new home's, who rows there first. to: the farmstead rowed to.
type Crossing = { way: 'along' | 'fetched'; mover: number; rower: number; to: number; over: Passage };
const away = (st: State, id: number) => st.agents[id].away !== undefined;
// The one of betrothed pair b who has to cross the sea to household `home`, or null when none has
function crosser(st: State, b: Betrothal, home: Household) {
  const v = (hh: Household) => st.farmsteads[hh.farmstead].village;
  for (const id of [b.man, b.woman]) {
    const h = st.pawns[id].household;
    if (h !== null && h !== home.id && !byLand(st, v(st.households[h]), v(home))) return id;
  }
  return null;
}
// The crossing for `mover` of pair b to household `home` now, or null: within a day's walking (sim/rules setsOut), the mover at
// home, a boat with a way (sim/boating) and one to row.
function crossingOf(st: State, b: Betrothal, home: Household, mover: number): Crossing | null {
  const from = st.households[st.pawns[mover].household as number],
    pair = [b.man, b.woman];
  if (!setsOut(st.t) || away(st, mover)) return null;
  const along = passage(st, from, home.farmstead),
    a = along ? carrierOf(st, from, pair) : -1;
  if (along && a >= 0) return { way: 'along', mover, rower: a, to: home.farmstead, over: along };
  const over = passage(st, home, from.farmstead),
    other = pair[0] === mover ? pair[1] : pair[0], // the bridegroom himself, or the bride, if free to go
    r = !over ? -1 : home.members.includes(other) && !away(st, other) ? other : carrierOf(st, home, pair);
  return over && r >= 0 ? { way: 'fetched', mover, rower: r, to: from.farmstead, over } : null;
}
// The rower of crossing c sets out
const row = (st: State, c: Crossing) =>
  ferry(st, st.agents[c.rower], c.to, c.over, c.way === 'fetched' ? c.mover : undefined);
export { crosser, crossingOf, row };

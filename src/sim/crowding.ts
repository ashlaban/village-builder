// @sys sim/crowding [kernel]: a household's crowding (VB-766), the people within CROWD.steps of its house, and how much it spreads sickness, kept as arrays
import type { Household, State, Pawn } from '../types.ts';
import * as VB from '../vb.ts';
import { hexSteps } from './hex.ts';
import type { Kit } from './scenarios.ts';

// @tunable CROWD: crowding (VB-766; design.md, Balance loops and targets: Deaths; Kim, 16 Nov): living close costs lives, wherever it happens: it
// gives a sickness to neighbours oftener (sim/disease; Kim, 2 Jan 2027: that replaced the plain factor on deaths).
// A household's crowding is the people living in houses within `steps` hex steps of its house, its own
// among them; a sick member meets a neighbour 1 + `per` times as often for each beyond `free`, at most `max`. First values
// (Proposed): `steps` 2, hexes round a house that count as living close; `free` 36, the people within them that cost nothing (about the
// 99th percentile of a village house, 31 to 41); `per` 0.035, added for each person beyond; `max` 2.5, the factor's ceiling.
const CROWD = { steps: 2, free: 36, per: 0.035, max: 2.5 };
// @state st.crowdN @cache: people (members of undissolved households) living within CROWD.steps hex steps of each household's house, its own
//   among them, by household id; a cache owned here, rebuilt at seed and load, never read by a rule.
// @state st.crowd @cache: the factor of each household by id, 1 + CROWD.per * max(0, n - CROWD.free), at most CROWD.max; a cache
//   owned here (the same writer), read by sim/disease; a house stands where it was founded, so only a household's members and its
//   founding or ending change it, and they change it at once, never by a daily pass.
const factorOf = (n: number) => Math.min(CROWD.max, 1 + CROWD.per * Math.max(0, n - CROWD.free));
VB.counter('crowdScan', 'Passes over the farms to find the households near a house, at a membership change (VB-766)');
// The households of farms near the tile of house `house`: a pass over the farms, at a membership change (not a pair pass).
function each(st: State, house: number, fn: (id: number) => void) {
  VB.count.crowdScan++;
  for (const f of st.farmsteads) {
    if (f.household !== null && hexSteps(st.w, house, f.house) <= CROWD.steps) fn(f.household);
  }
}
// The two caches, which exist once rebuild has built them (at seed and load); a read or write before that is the crash it always was.
const countTable = (st: State): number[] => {
  if (!st.crowdN) throw new Error('crowding: st.crowdN is not built (rebuild has not run)');
  return st.crowdN;
};
const factorTable = (st: State): number[] => {
  if (!st.crowd) throw new Error('crowding: st.crowd is not built (rebuild has not run)');
  return st.crowd;
};
const set = (st: State, id: number, n: number) => {
  countTable(st)[id] = n;
  factorTable(st)[id] = factorOf(n);
};
function rebuild(st: State) {
  pend = null;
  st.crowdN = [];
  st.crowd = [];
  for (const hh of st.households) set(st, hh.id, 0);
  for (const hh of st.households) {
    if (hh.dissolved || !hh.members.length) continue;
    each(st, st.farmsteads[hh.farmstead].house, (id: number) => set(st, id, countTable(st)[id] + hh.members.length));
  }
}
const apply = (st: State, hh: Household, n: number) =>
  each(st, st.farmsteads[hh.farmstead].house, (id: number) => set(st, id, countTable(st)[id] + n));
// A batch (VB-1380, rules 4 and 5): inside one, changes of membership are summed by household and applied once at its end, one scan for
// each household whose count changed on the whole, not one for each pawn who came or went. It lives within one synchronous call.
let pend: Map<number, number> | null = null,
  depth = 0;
function flush(st: State) {
  if (!pend) return;
  const p = pend;
  pend = null;
  for (const [id, n] of p) if (n !== 0) apply(st, st.households[id], n);
}
function batch<T>(st: State, fn: () => T): T {
  depth++;
  try {
    return fn();
  } finally {
    if (--depth === 0) flush(st);
  }
}
// Members came (n > 0) or went (n < 0) at household hh.
function moved(st: State | Kit, hh: Household, n: number) {
  if (!st.crowdN || n === 0) return;
  if (depth > 0) {
    (pend || (pend = new Map<number, number>())).set(hh.id, (pend.get(hh.id) || 0) + n);
    return;
  }
  apply(st, hh, n);
}
// A household just founded on farm f (f.household is set), with its members listed: its own count, and its members added to the near ones.
function founded(st: State | Kit, hh: Household) {
  if (!st.crowdN) return;
  flush(st);
  set(st, hh.id, 0);
  const house = st.farmsteads[hh.farmstead].house;
  let n = 0;
  each(st, house, (id: number) => {
    if (id !== hh.id) n += st.households[id].members.length;
  });
  set(st, hh.id, n + hh.members.length);
  if (hh.members.length)
    each(st, house, (id: number) => id !== hh.id && set(st, id, countTable(st)[id] + hh.members.length));
}
// A household dissolved: it counts no one, and no one counts it.
function ended(st: State, hh: Household) {
  if (!st.crowdN) return;
  flush(st);
  set(st, hh.id, 0);
}
// The factor sim/disease reads for a pawn: no household, none.
const factor = (st: State, p: Pawn) =>
  p.household === null || p.household === undefined ? 1 : factorTable(st)[p.household];
const note = (st: State, p: Pawn) =>
  `crowded: ${p.household === null ? 0 : countTable(st)[p.household]} people within ${CROWD.steps} steps`;
// A fresh count, for the invariant: the households of live farms, by their members.
function fresh(st: State, id: number) {
  const hh = st.households[id],
    house = st.farmsteads[hh.farmstead].house;
  let n = 0;
  for (const g of st.households) {
    if (g.dissolved) continue;
    if (hexSteps(st.w, house, st.farmsteads[g.farmstead].house) <= CROWD.steps) n += g.members.length;
  }
  return n;
}
export { CROWD, rebuild, batch, moved, founded, ended, factor, note, factorOf, fresh };

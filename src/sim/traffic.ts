// @sys sim/traffic [material]: the goods that passed from one village's households to another's, this year and the last (VB-2238)
import type { Household, State } from '../types.ts';
import { YEAR } from './rules.ts';
// What a household hands over for good to one of another village books here, whatever it was for: a swap at a gathering, an order handed
// over there, a maker's round, goods fetched at a door or by a trading party, a smith's work, a gift, a rent, a beast led home, and the
// grain that pays for them. What is lent and paid back does not: it is owed, and sim/obligations has it (Kim, 23 Dec 2026: the villages'
// map shows the two apart). Within one village nothing is booked. An account for that map (sim/villagemap): no rule reads it.

/** What passed from one village to another, by good, in the good's own units. */
export type Passed = Record<string, number>;
/** A calendar year's traffic: by `from>to`, village ids. */
export type TrafficYear = Record<string, Passed>;
export interface Traffic {
  year: number;
  now: TrafficYear;
  last: TrafficYear;
}
declare module '../types.ts' {
  interface State {
    traffic?: Traffic;
  }
}
// @state st.traffic: absent until goods first pass between villages, else {year (calendar), now, last}: the goods passed that year and the
//   year before, by `from>to` (village ids) and good, in the good's units. Written only here.
// @notstock st.traffic: an account of goods handed over, none of them held

const yearOf = (st: State) => Math.floor(st.t / YEAR) + 1;
// st.traffic brought to this year: a year that has ended becomes the last, an older one is dropped
function turned(st: State): Traffic {
  const year = yearOf(st),
    T = st.traffic;
  if (T && T.year === year) return T;
  return (st.traffic = { year, now: {}, last: T && T.year === year - 1 ? T.now : {} });
}
const villageOf = (st: State, hh: Household) =>
  hh.farmstead === null || hh.farmstead === undefined ? null : st.farmsteads[hh.farmstead].village;
// n of `good` passed from household `from` to household `to`
function passed(st: State, from: Household, to: Household, good: string, n: number) {
  if (!(n > 0)) return;
  const a = villageOf(st, from),
    b = villageOf(st, to);
  if (a === null || b === null || a === b) return;
  const T = turned(st).now,
    way = T[`${a}>${b}`] || (T[`${a}>${b}`] = {});
  way[good] = (way[good] || 0) + n;
}
// What passed this year and the last, summed: [from, to, by good]. Reads only.
function trafficOf(st: State): [number, number, Passed][] {
  const T = st.traffic,
    late = T ? yearOf(st) - T.year : 0,
    by = new Map<string, Passed>();
  if (!T) return [];
  for (const y of late === 0 ? [T.now, T.last] : late === 1 ? [T.now] : [])
    for (const k in y) {
      const sum = by.get(k) || {};
      for (const good in y[k]) sum[good] = (sum[good] || 0) + y[k][good];
      by.set(k, sum);
    }
  return [...by].map(([k, goods]) => {
    const [a, b] = k.split('>');
    return [+a, +b, goods];
  });
}
export { passed, trafficOf };

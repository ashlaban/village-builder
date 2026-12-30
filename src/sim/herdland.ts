// @sys sim/herdland [agency]: a household's pastures year by year, as its head has drawn them or the rule lays them out (Kim, 30 Dec 2026)
import type { State } from '../types.ts';
import { cal, HERD, SHOWN_DOY } from './rules.ts';
import { herdLook } from './herdlook.ts';
import { isCattle } from './herdpicks.ts';
import { grazingYears } from './grazing.ts';
import { doyOf } from './windows.ts';

// Cows are standard cows (Kim, 30 Dec 2026: "how many standard cows it can feed"): a head of cattle is one, a sheep HERD.herding.sheep of
// one. A tile that several farms graze feeds each its even part.
type PastureYear = {
  tiles: number[];
  drawn: boolean; // by its head; else as the rule would lay them out
  feeds: number;
  shared: number[]; // of its tiles, those other farms graze too
  herd: number; // the cows its herd of that summer eats as
  rows: { k: string; n: number; cows: number }[];
};
const cowsOf = (row: { k: any; n: number }) => row.n * (isCattle(row.k) ? 1 : HERD.herding.sheep);
// The pastures of household hid by the years its head plans: {over (this year's grazing is past), look: PastureYear[], cows (tile -> the cows it
// feeds alone, of all free ground in reach), others: [{id, tiles, feeds}] (the other farms' pastures near it), by (tile -> their ids)}; null
// for a household with no farm.
function pastureLook(st: State, hid: number) {
  const L = herdLook(st, hid);
  if (!L) return null;
  const doy = doyOf(cal(st.t)),
    herds = L.look.map((q) => q.rows.reduce((s, r) => s + cowsOf(r), 0)),
    G = grazingYears(
      st,
      st.households[hid],
      L.look.map((q, y) => ({ want: herds[y], drawn: q.land })),
    );
  return {
    ...G,
    years: L.years,
    from: L.from,
    over: doy >= HERD.stall[0] && doy < SHOWN_DOY,
    look: G.look.map((g, y): PastureYear => ({
      ...g,
      drawn: !!L.look[y].land,
      herd: herds[y],
      rows: L.look[y].rows.map((r) => ({ k: r.k, n: r.n, cows: cowsOf(r) })),
    })),
  };
}
const X_PAGE = ['pastureLook'] as const;
export { X_PAGE as PAGE, pastureLook };
export type { PastureYear };

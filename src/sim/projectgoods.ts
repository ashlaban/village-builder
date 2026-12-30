// @sys sim/projectgoods [derived]: the timber and the firewood at home over the year the Projects panel shows (sim/projectview), as its
// plan brings them home and takes them. A view computed when the page asks; it writes nothing.
// Kim, 28 Dec 2026 (thread "Make the plan panel intuitive on mobile"): the player should be able to reason about the amount of firewood and by
// when it is wanted (its deadline is the store running out), and about who takes the timber: the store as rows on the projects' timeline,
// the order of the bars deciding who gets the goods.
// The rules are the game's: felled timber comes home as it is felled; a building takes what is home as it begins (sim/building drawHome)
// and its people fell the rest themselves, in its own hours; the cutting takes its amount, which no building draws on (Kim, 30 Dec 2026),
// or with none all the timber that no building under way holds back,
// and goes on while a planned felling still brings some (sim/wood, the goal firewood).
import type { State, Household } from '../types.ts';
import { DAY, SEASON_DAYS, cal } from './rules.ts';
import { heldOf } from './stores.ts';
import { fuelFree, timberKept } from './wood.ts';
import { burnBySeason } from './house.ts';
import { onOrder } from './woodsale.ts';

// step: the hours between two readings of a level; winter: the season the firewood must last to the end of
const GOODS = { step: DAY / 4, winter: 3 };
// Work of the plan that brings or takes timber: a felling brings its `n` as it is done; a building takes up to `n` as it begins (held:
// it is under way, and what it still wants is kept for it); the cutting makes firewood of its `n`, reserved for it, or with n 0 (no amount)
// of what is left, done at `end`
type Work = { id: string; does: 'fell' | 'build' | 'cut'; start: number; end: number; n: number; held?: boolean };
// A building's timber: what it needs, what is home for it as it begins
type Take = { need: number; home: number };
// The timber: its level at each reading, what each building takes by its step's id, the firewood the cutting makes, and what is left at the
// end of the year
type Timber = { levels: number[]; takes: Record<string, Take>; cut: number; left: number };

// kept: the timber held for building begun that is not in the plan, which the cutting leaves
function keptBeside(st: State, hh: Household, works: Work[]) {
  return Math.max(0, timberKept(st, hh) - works.reduce((n, x) => n + (x.held ? x.n : 0), 0));
}
// The amount the cutting of `works` makes and what each building gets, the works in the order of their hours
function timberAhead(home: number, kept: number, works: Work[], times: number[]): Timber {
  const held = new Map(works.filter((x) => x.does === 'build' && x.held).map((x) => [x.id, x.n])),
    at = (x: Work) => (x.does === 'build' ? x.start : x.end),
    rank = { fell: 0, build: 1, cut: 2 },
    list = [...works].sort((a, b) => at(a) - at(b) || rank[a.does] - rank[b.does]),
    takes: Timber['takes'] = {},
    levels: number[] = [];
  let n = home,
    cut = 0,
    owed = works.reduce((a, x) => a + (x.does === 'cut' ? x.n : 0), 0), // reserved for the cutting
    k = 0;
  const step = (x: Work) => {
    if (x.does === 'fell') n += x.n;
    else if (x.does === 'build') {
      const got = Math.max(0, Math.min(n - owed, x.n));
      takes[x.id] = { need: x.n, home: got };
      held.delete(x.id);
      n -= got;
    } else {
      const free = x.n ? Math.min(n, x.n) : Math.max(0, n - [...held.values()].reduce((a, b) => a + b, kept));
      owed = 0;
      cut += free;
      n -= free;
    }
  };
  for (const t of times) {
    while (k < list.length && at(list[k]) <= t + 1e-6) step(list[k++]);
    levels.push(n);
  }
  while (k < list.length) step(list[k++]);
  return { levels, takes, cut, left: n };
}
type Fuel = {
  levels: number[]; // at each reading; an empty store stays at none
  out: number | null; // the hour it is first empty, null while it lasts the year shown
  uncut: number | null; // the same with no cutting: the deadline of the cutting
  short: boolean; // empty before the coming winter is over
};
// The firewood burnt by season from what is free now, with the cutting's `gain` home at hour `when`
function fuelLevels(st: State, hh: Household, times: number[], gain: number, when: number) {
  const use = burnBySeason(st, hh),
    levels: number[] = [];
  let n = Math.max(0, fuelFree(st, hh)) + onOrder(st, hh, 'wood'),
    out: number | null = null,
    due = gain,
    t = times[0];
  for (const to of times) {
    const rate = use[cal(t).season] / DAY,
      burnt = rate * (to - t);
    if (out === null && n < burnt - 1e-9) out = t + n / rate;
    n = Math.max(0, n - burnt);
    if (due > 0 && when <= to + 1e-6) ((n += due), (due = 0));
    levels.push(n);
    t = to;
  }
  return { levels, out };
}
type Goods = { from: number; step: number; timber: Timber; fuel: Fuel; winter: number };
// The two goods of household hh from now to hour `to`, with the plan's `works`. winter: the hour the coming winter is over
function goodsAhead(st: State, hh: Household, works: Work[], to: number): Goods {
  const times: number[] = [];
  for (let t = st.t; t < to; t += GOODS.step) times.push(t);
  const timber = timberAhead(heldOf(hh, 'timber'), keptBeside(st, hh, works), works, times),
    cutting = works.find((x) => x.does === 'cut'),
    c = cal(st.t),
    winter = (Math.floor(st.t / DAY) - c.sday + (((GOODS.winter - c.season + 4) % 4) + 1) * SEASON_DAYS) * DAY,
    { levels, out } = fuelLevels(st, hh, times, timber.cut, cutting ? cutting.end : Infinity);
  return {
    from: st.t,
    step: GOODS.step,
    timber,
    fuel: {
      levels,
      out,
      uncut: cutting ? fuelLevels(st, hh, times, 0, Infinity).out : out,
      short: out !== null && out < winter,
    },
    winter,
  };
}
export type { Goods, Work };
export { goodsAhead };

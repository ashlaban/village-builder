// @sys sim/market [agency]: what the farms round a gathering want and have to spare (VB-2224; Kim, 22 Dec 2026: "a summary on the gathering
//   icon that summarises the potential for buying and selling in the catchment"). A read, nothing kept: for household hh, over the other
//   farms of the villages that meet at the gathering (sim/gathering district), good by good, the open orders by whom they are made of
//   (sim/asks), what is lacked and not ordered since its household makes its own, what lies to spare, and what the farms could pay in
//   grain. Everyone knows it all (Kim, 21 Dec: information is the only thing that can teleport).
import type { Household, State } from '../types.ts';
import * as VB from '../vb.ts';
import * as Goods from './goods.ts';
import * as Norms from './norms.ts';
import * as Targets from './targets.ts';
import { agreed, openOf } from './asks.ts';
import { payable } from './credit.ts';
import { FAIR, spare } from './fair.ts';
import { district, whenHeld } from './gathering.ts';
import { walkHours } from './journeys.ts';
import { cal } from './rules.ts';
import { hoursBetween } from './villagehours.ts';

/** A good wanted: whole pieces (quanta) ordered of the asking household, of others and of nobody yet, those lacked by farms that make
 *  their own, the price a piece in rations (the mean agreed), and who ordered it. */
export interface MarketWant {
  good: string;
  you: number;
  others: number;
  none: number;
  own: number;
  price: number;
  buyers: { household: number; village: number }[];
}
/** A good to spare: the pieces the farms have over, its price a piece in rations, and the pieces the asking household lacks. */
export interface MarketSpare {
  good: string;
  n: number;
  price: number;
  lack: number;
}
VB.counter('marketFarm', "A farm's goods read for the market round a gathering, a panel's view (sim/market, VB-2224)");
const TOLERANCE = 1e-9;
const finite = (n: number) => (Number.isFinite(n) && n > 0 ? n : 0);
// The pieces of a good a household lacks (over 0) or has over (under 0), where it is a good households make
const lackOf = (st: State, hh: Household, good: string) =>
  (Targets.need(st, hh, good) - Targets.MADE.get(good).held(st, hh)) / Goods.goodOf(good).quantum;
// The market round the gathering held at village `host`, as household hh sees it
function marketRound(st: State, hh: Household, host: number) {
  const villages = district(st, host),
    farms: { h: Household; village: number }[] = [];
  for (const v of villages)
    for (const id of st.villages[v].farmsteads) {
      const f = st.farmsteads[id],
        h = f.household === null ? null : st.households[f.household];
      if (h && h !== hh && !h.dissolved && h.holder !== null) farms.push({ h, village: v });
    }
  VB.count.marketFarm += farms.length;
  const wants: MarketWant[] = [],
    spares: MarketSpare[] = [];
  for (const good of FAIR.goods) {
    const q = Goods.goodOf(good).quantum,
      worth = Norms.norm('worth', good),
      made = Targets.isMade(good),
      asks = openOf(st, good),
      W: MarketWant = { good, you: 0, others: 0, none: 0, own: 0, price: worth, buyers: [] };
    let over = 0,
      paid = 0;
    for (const { h, village } of farms) {
      const ask = asks.find((a) => a.household === h.id);
      if (ask) {
        const n = ask.n / q;
        W[ask.maker === hh.id ? 'you' : ask.maker === null ? 'none' : 'others'] += n;
        paid += n * agreed(good, ask);
        W.buyers.push({ household: h.id, village });
      } else if (made) W.own += finite(lackOf(st, h, good));
      over += Math.floor(finite(made ? -lackOf(st, h, good) : spare(st, h, good) / q) + TOLERANCE);
    }
    const asked = W.you + W.others + W.none;
    if (asked > TOLERANCE) wants.push({ ...W, price: paid / asked });
    const lack = made ? finite(lackOf(st, hh, good)) : 0;
    if (over || lack) spares.push({ good, n: over, price: worth, lack });
  }
  // the most worth first
  wants.sort((a, b) => (b.you + b.others + b.none) * b.price - (a.you + a.others + a.none) * a.price);
  spares.sort((a, b) => b.n * b.price - a.n * a.price);
  return { villages, farms: farms.length, pay: farms.reduce((s, x) => s + payable(st, x.h), 0), wants, spares };
}
// The hours household hh walks to the gathering at village `host`, one way: from its house to its own village's green, else between the
// villages over the winter's ground, as its going is planned (sim/gathering). Infinity where no way leads there.
function marketWalk(st: State, hh: Household, host: number) {
  const f = st.farmsteads[hh.farmstead!];
  return f.village === host
    ? walkHours(st, f.house, st.villages[host].center)
    : hoursBetween(st, f.village, host, 'winter');
}
// When the next gathering at village `host` is, or the one that is on: {start, end} in game hours
function marketWhen(st: State, host: number) {
  const { year } = cal(st.t),
    [start, end] = whenHeld(st, host, year);
  if (st.t < end) return { start, end };
  const next = whenHeld(st, host, year + 1);
  return { start: next[0], end: next[1] };
}
// PAGE: what it gives the page through the Sim facade (src/sim.ts joins the lists, VB-1944)
const X_PAGE = ['marketRound', 'marketWhen', 'marketWalk'] as const;
export { X_PAGE as PAGE, marketRound, marketWhen, marketWalk };

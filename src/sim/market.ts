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
import type { AskOpen } from './asks.ts';
import { agreed, canMake, openOf } from './asks.ts';
import { payable } from './credit.ts';
import { needValue } from './deal.ts';
import { FAIR, spare } from './fair.ts';
import { district, whenHeld } from './gathering.ts';
import { walkHours } from './journeys.ts';
import { forgeOf, ownSmithy, wornTools } from './ironwork.ts';
import { cal } from './rules.ts';
import { KIT, condition, goodOf } from './toolset.ts';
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
/** What a household wants of a good, anywhere on the map: n whole pieces (ordered, else lacked), how badly (level: 0 goes without, 1
 *  running low, 2 would like it and would buy it, 3 has ordered it but would not buy it now), and who makes it: the household it is
 *  ordered of, null where it has none; own: not ordered, and the household can make its own. */
export interface VillageWant {
  household: number;
  village: number;
  n: number;
  level: 0 | 1 | 2 | 3;
  maker: number | null;
  own: boolean;
}
/** A client of a smith's, as its want is unfolded: the tools of its the want is of, each with its condition (0 to 1), and the grain it
 *  could pay, in rations. */
export interface SmithClient {
  tools: { tool: string; at: number }[];
  pay: number;
}
// The mending of tools as an entry of the map of wants beside the goods (VB-2245; Kim, 24 Dec 2026: an overview of a smith's possible
// clients): no good, nothing is ordered or held of it; a household wants a piece for each tool worn enough for a smith.
const MENDING = 'mending';
// @tunable WORN (VB-2245; Proposed: the map's colours only, no head reads it): the hours of its work a year a household loses to its worn
//   tools from which its mending is wanted badly, and from which it is running low; under them it would do its tools good.
const WORN = { badly: 8, low: 4 };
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
      const ask = asks.find((a) => a.household === h.id),
        x = wantOf(st, h, village, good, ask);
      if (x && x.own) W.own += x.n;
      else if (x) {
        W[x.maker === hh.id ? 'you' : x.maker === null ? 'none' : 'others'] += x.n;
        paid += x.n * (ask ? agreed(good, ask) : worth);
        W.buyers.push({ household: h.id, village });
      }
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
// How badly household hh wants a good (Kim, 22 Dec 2026: the alerts' three levels): 0 it goes without, 1 it is running low, 2 it would
// like it, having something else that does its work (another food, a wooden bowl: sim/targets `wish`)
function wantLevel(st: State, hh: Household, good: string): 0 | 1 | 2 {
  const M = Targets.MADE.get(good);
  if (Goods.goodOf(good).rations > 0 || M.wish?.(st, hh)) return 2;
  return M.held(st, hh) > TOLERANCE ? 1 : 0;
}
// Whether household hh would buy a piece of a good it would like ("only if they would actually buy", Kim, 22 Dec 2026): it is worth more
// to it than its price, and it has the grain to pay
function wouldBuy(st: State, hh: Household, good: string) {
  const price = Norms.norm('worth', good);
  return payable(st, hh) >= price && needValue(st, hh, good, 1) > price + TOLERANCE;
}
VB.counter(
  'wantRead',
  "A farm's want of one good read for the map of wants, a view of the page's (sim/market, VB-2224)",
);
// What household hh wants of a good, given its open ask, or null: the one reckoning of the map and of a gathering's market. An order
// counts whatever its buyer can pay, so that a maker's orders are the same here as on its farm; one it would not buy now is level 3.
function wantOf(st: State, hh: Household, village: number, good: string, ask?: AskOpen): VillageWant | null {
  if (!Targets.isMade(good)) return null;
  const n = ask ? ask.n / Goods.goodOf(good).quantum : finite(lackOf(st, hh, good));
  if (n <= TOLERANCE) return null;
  const like = wantLevel(st, hh, good),
    buys = like < 2 || wouldBuy(st, hh, good);
  if (!ask && !buys) return null;
  return {
    household: hh.id,
    village,
    n,
    level: buys ? like : 3,
    maker: ask ? ask.maker : null,
    own: !ask && canMake(st, hh, good),
  };
}
// What household hh wants of a smith's mending, or null: its worn tools (sim/ironwork wornTools), how badly by the hours they cost its work
// a year; its maker the household whose forge it goes to, none where no smithy is in its reach, its own at a smithy of its own
function mendingOf(st: State, hh: Household, village: number): VillageWant | null {
  const worn = wornTools(st, hh);
  if (!worn.length) return null;
  const lost = worn.reduce((n, x) => n + x.lost, 0),
    own = ownSmithy(st, hh);
  return {
    household: hh.id,
    village,
    n: worn.length,
    level: lost >= WORN.badly ? 0 : lost >= WORN.low ? 1 : 2,
    maker: own ? null : (forgeOf(st, hh)?.household ?? null),
    own,
  };
}
// Household hh as a client of a smith's, for the want of `good` (a tool, or the mending of tools); null for any other good
function smithClient(st: State, hh: Household, good: string): SmithClient | null {
  const tools =
    good === MENDING
      ? wornTools(st, hh)
      : KIT.filter((t) => goodOf(t) === good).map((tool) => ({ tool, at: condition(hh, tool) }));
  return tools.length ? { tools: tools.map(({ tool, at }) => ({ tool, at })), pay: payable(st, hh) } : null;
}
// Who wants a good, or the mending of tools, on the whole map, a household each
function villageWants(st: State, good: string) {
  const out: VillageWant[] = [],
    mending = good === MENDING,
    asks = new Map(mending ? [] : openOf(st, good).map((a) => [a.household, a]));
  if (!mending && !Targets.isMade(good)) return out;
  for (const f of st.farmsteads) {
    const hh = f.household === null ? null : st.households[f.household];
    if (!hh || hh.dissolved || hh.holder === null) continue;
    VB.count.wantRead++;
    const x = mending ? mendingOf(st, hh, f.village) : wantOf(st, hh, f.village, good, asks.get(hh.id));
    if (x) out.push(x);
  }
  return out;
}
// The goods of the fair anyone on the map wants, in the fair's order, the mending of tools after them, foods last
function wantedGoods(st: State) {
  const goods = FAIR.goods.filter((good) => Targets.isMade(good) && villageWants(st, good).length > 0),
    food = (good: string) => Goods.goodOf(good).rations > 0;
  const mending = villageWants(st, MENDING).length > 0 ? [MENDING] : [];
  return [...goods.filter((g) => !food(g)), ...mending, ...goods.filter(food)];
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
const X_PAGE = ['marketRound', 'marketWhen', 'marketWalk', 'villageWants', 'wantedGoods', 'smithClient'] as const;
export { X_PAGE as PAGE, marketRound, marketWhen, marketWalk, villageWants, wantedGoods, smithClient };

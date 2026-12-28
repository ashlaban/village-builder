// @sys sim/ironwork [material]: iron tools, a first version (VB-701): a household's tools and their condition, worn by field work and felling and
import * as VB from '../vb.ts';
import * as Hand from './hand.ts';
import type { JobKind } from './kinds.ts';
import type { Household, State, Job, Agent, Farmstead } from '../types.ts';
import type { Cal } from './rules.ts';
import { onTile } from '../world/grid.ts';
import * as M_sim_methods from './methods.ts';
import * as Rules from './registry.ts';
import { emit } from './events.ts';
import * as M_sim_forest from './forest.ts';
import { farmPick } from './woodpick.ts';
import * as Goods from './goods.ts';
import * as Stores from './stores.ts';
import * as Charcoal from './charcoal.ts';
import * as Targets from './targets.ts';
import * as Finery from './finery.ts';
import * as Records from './facilityrecords.ts';
import * as Whet from './whetstone.ts';
import { KIT, TOOLSET, WEAR, condition, gradeOf, forgedOn, goodOf, setCondition, takeUp } from './toolset.ts';
import { awayWith, bringHome, lotOf, workLot } from './toolset.ts';
import { shareOf, wearOf, toolYear, kitWorked, type Tool, type ToolsAway } from './toolset.ts';
import * as Workmanship from './workmanship.ts';
import * as Norms from './norms.ts';
import { YEAR, DAY, SPEED } from './rules.ts';
import { hoursApart, neighbours, stepsApart } from './farmways.ts';
import { kind, jobs } from './tasks.ts';
import { keptDone } from './progress.ts';
import { goalGot } from './steps.ts';
import { landRate } from './crops.ts';
import { DIG, waitedBy } from './dig.ts';
import * as Projects from './projects.ts';
import { WORKSHOP, declareWorkshop, smelting, keeps, goalLacks, promised, bestAt, spareHours } from './workshops.ts';
// The agent fields this module owns, declared beside their code (the shared record is src/types.ts's Agent; TypeScript merges them).
declare module '../types.ts' {
  interface Agent {
    pole?: number;
  }
}
declare module './events.ts' {
  interface EventData {
    /** work done by household `maker` for household `client`, which owes it `price` rations */
    workDone: { maker: Household; client: Household; price: number };
  }
}
// The household fields this module owns, declared beside their code (the shared record is src/types.ts's Household; TypeScript merges them).
declare module '../types.ts' {
  interface Household {}
  interface Job {
    client?: number;
    /** a tool forged to order (sim/asks), the smith's own work */
    ordered?: boolean;
    tool?: Tool; // the tool a mending or a forging is of (VB-2243)
  }
}
// slowing it, never barring it; bog ore smelted with firewood into a bloom at its farm's bloomery (VB-364: an outbuilding at the
// house); a mending with iron
// Design: design.md, Goods, production and animals (Goods of place; Skill and tools); AGENTS.md, Deciding without Kim (7, 9, 16). Kim, 16
// Nov: the wear is the recurring sink, and the place is the bog. A farm's five tools keep each its own condition
// (sim/toolset, VB-2243; VB-762 adds the grade of a tool's
// ironwork: the wear and the tools' share of the rate each take its multiplier here, wearOf and shareOf). VB-364 the bloomery as a
// facility (smelting skill is rate only, Kim 16 Nov: the bloom is a material, so the yield stays one); VB-121 the winter crafts (the
// mending's ceiling without iron); VB-743 the whetstone's multiplier on the wear. The winter crafts (VB-121): mending is
// craft work (type crafts) up to a wooden ceiling without iron and to whole with it, on any day (VB-2241); fence poles
// cut in the village's wood in winter, used by the mending of a fence.

// @tunable TOOLS: the smith's work on a household's tools (VB-701; Proposed, the numbers of VB-121's plan, no source but the reckoning
// here, for the tuning run). The numbers are the five tools' together, a tool taking its part of each (sim/toolset TOOLSET, VB-2243:
// mended and forged one at a time). mend: the condition a mending restores; mendHours: its hours, by one hand; mendIron: the blooms it
// takes above the wooden ceiling (half a bloom mends the five from there to whole); forgeHours, forgeIron: a forging of the ironwork anew
// (VB-762; Proposed): a smith's hours and the blooms it takes; scrap: the blooms the old ironwork gives back to the store when a tool still
// above the wooden ceiling is forged anew.
const TOOLS = {
  mend: 0.2,
  mendHours: 8,
  mendIron: 0.2,
  forgeHours: 12,
  forgeIron: 0.5,
  scrap: 0.1,
};
// @tunable POLES: fence poles (VB-121; Proposed, the task's numbers, for the tuning run): hours, one hand's work cutting them in the
// village's wood and carrying them home; n, the poles a trip brings (and a tree felled); keep, the household's stock below which a trip
// is posted in `seasons` (winter); patch: the condition a stretch is mended to without a pole (wattle of brush cut at the fence), a pole
// mending it whole (WORKDAY.fenceBelow's 0.9: a work day's stretch patched is closed, sim/workdays).
const POLES = { hours: 4, n: 4, keep: 8, seasons: [3], patch: 0.9 };
// @tunable IRON: smelting iron ore in a pit at the farm (VB-701; Proposed, VB-364's numbers for the pit, which its bloomery betters): the
// loads of ore a bloom takes are its kind's (sim/goods ORE richness: bog ore 4, rock iron ore 3, VB-736; oreLoads); charcoal, the sacks
// burnt (a burning's, sim/charcoal; VB-2246); hours, the work by all hands at it; hands, how many may work it, any day of
// the year (Kim, 22 Dec 2026); urgency: a side craft's (MATCH.urgency's scale), as digging's, tar's and
// salt's; reserve, the blooms a household that smelts keeps beyond its own need and its orders, for whoever comes to buy (at its door, a
// trading party; Kim, 23 Dec 2026: "make sure there is a reserve"; 5, Kim, 23 Dec 2026).
const IRON = { charcoal: 3, hours: 10, hands: 2, urgency: 0.5, reserve: 5 };
// The iron ores a farm smelts, the richer first, and the loads of each a bloom takes: one over its richness (sim/goods ORE).
const IRON_ORES = ['iron', 'bog'] as const;
type IronOre = (typeof IRON_ORES)[number];
function oreLoads(kind: IronOre) {
  const r = Goods.kindRow('ore', kind)?.richness;
  if (typeof r !== 'number' || !(r > 0)) throw new Error('sim/ironwork: no richness for ore/' + kind);
  return Math.round(1 / r);
}
// The kind of iron ore household hh would smelt now: the richest it holds a bloom's loads of, or null.
const smeltOre = (hh: Household): IronOre | null =>
  IRON_ORES.find((k) => Stores.heldOf(hh, 'ore/' + k) >= oreLoads(k)) ?? null;
// Whether household hh has iron ore of its own: held, or in its digging ground as last searched (sim/dig).
const ownOre = (hh: Household) =>
  (hh.digAt !== undefined && (hh.digAt['ore/bog'] >= 0 || hh.digAt['ore/iron'] >= 0)) ||
  Stores.heldOf(hh, 'ore/iron') > 0 ||
  Stores.heldOf(hh, 'ore/bog') > 0;
// @tunable BLOOM: the bloomery (VB-364; Proposed, slice 6's plan, VB-185): a small furnace of stone lined with clay, raised at the
// household's house (within the plan's 3 steps: at the farmstead, so the ore, the wood and the bloom never leave its stores' place) in one
// stage of `hours` taking `stone` and `clay` loads; its wear and upkeep: sim/belongings.
const BLOOM = { hours: 20, stone: 4, clay: 2 };
// ---- the bloomery (VB-364): a farm's workshop (sim/workshops), where its household smelts ----
// What a year of smelting brings household hh: its own iron, the year's wear of its tools where iron pays it and what it lacks now, at
// custom's worth of a bloom (what buying it costs), and the blooms neighbours ask that no maker has taken on; less the wood burnt, the
// hours its digging's and its smelting's.
declareWorkshop({
  what: 'furnace/bloomery',
  name: 'bloomery',
  hours: BLOOM.hours,
  takes: { stone: BLOOM.stone, clay: BLOOM.clay },
  can: ['smelt'],
  ready: (st: State, hh: Household) => smeltOre(hh) !== null,
  brings: (st: State, hh: Household) =>
    smelting(st, hh, {
      good: 'metal/iron',
      yearly: ironPays(st, hh) ? yearBlooms(st, hh) : 0,
      charcoal: IRON.charcoal,
      hours: IRON.hours + oreLoads(smeltOre(hh)!) * DIG.hours,
    }),
});
// ---- the smithy (Kim, 21 Dec 2026: the smithy is an investment; farms keep capped home patching; any head with the means may build
// one) ----
// @tunable SMITHY (Proposed, 21 Dec 2026, no source but the reckoning in docs/mocks/farmer-trader/iron.md: for the tuning run): a forge
// hearth of stone under a roof at the house (Kim, 22 Dec 2026: no clay, which places far from it cannot get; VB-2231), raised in one
//   stage of `hours` taking `stone` loads and `iron`
// blooms (the anvil, the tongs and the hammers: what makes it an investment, and places it where iron is at hand); its
// wear and upkeep: sim/belongings; patch: the condition a household mends its tools to at its own hearth, with iron but no forge; waste:
// the factor on the iron such patching takes (a cold mend wastes iron); reach: the walking steps within which a household takes its tools
// to another's forge (sim/woodsale BUY.reach: a day's walk, read as SMITHY.reach / SPEED hours over land) and within which no second
// smithy is begun; fee: the customary rations of grain for a visit's work at another's forge (its charcoal and its anvil), the opening
// ask; visit: the hours of that work, one morning's mending;
// share: how far the price of a mending settles from the fee's worth of an hour toward the food an hour of land work brings (design 09,
// Made goods and mending by the hour: between the two worths of an hour; halfway as a hired hand's project wage, VB-2220, Proposed);
// ahead: the most blooms a smith holds for the mendings of clients with no iron (VB-2244, Proposed: some ten tools' mending); fuel: the sacks of
// charcoal an hour's work at a forge burns, the smith's, in the price of its hour as the fee's words say (VB-2246, Proposed: a busy smith's
// year of 200 hours takes some 10 sacks, three or four burnings); stock: the sacks a household with a smithy means to hold;
// waited: the urgency of mending the tools that lie at the forge, their household at work without them (VB-2247, Proposed: as a burning a
// furnace waits for, sim/charcoal; at a side craft's 0.5 most lay a season and went home as they came).
const SMITHY = {
  hours: 40,
  stone: 4,
  iron: 1,
  patch: 0.7,
  waste: 1.5,
  reach: 27,
  fee: 2,
  visit: 4,
  share: 0.5,
  ahead: 1,
  fuel: 0.05,
  stock: 2,
  waited: 1.5,
};
declareWorkshop({
  what: 'smithy',
  name: 'smithy',
  hours: SMITHY.hours,
  takes: { stone: SMITHY.stone, 'metal/iron': SMITHY.iron },
  can: ['forge'],
  craft: 'smithing',
  // of those that go to the same forge, or to none: a neighbour served elsewhere wants no smithy where one is lacking
  rival: (st: State, o: Household, hh: Household) => forgeOf(st, o) === forgeOf(st, hh),
  // the anvil's iron is beyond what the household's own mending takes
  kept: (st: State, hh: Household, good: string) => (good === 'metal/iron' ? mendingNeed(st, hh) : 0),
  brings: smithyBrings,
});
// The price of an hour's work at another's forge, in rations: SMITHY.share of the way from the fee's rate (the opening ask, its rations
// over a visit's hours) to the food an hour of land work brings (design 09: between the two worths of an hour; VB-2220).
function smithRate() {
  const lo = SMITHY.fee / SMITHY.visit;
  return lo + SMITHY.share * Math.max(0, landRate() - lo);
}
// The hours of a mending and of a forging of a tool: its part of the five tools' (VB-2243)
const mendHoursOf = (tool: Tool) => TOOLS.mendHours * TOOLSET[tool].part;
const forgeHoursOf = (tool: Tool) => TOOLS.forgeHours * TOOLSET[tool].part;
// The price of a mending and of a forging of a tool at another's forge, in rations: its hours at the smith's rate (VB-2220: both paid; the
// client brings the iron).
const mendPrice = (tool: Tool) => mendHoursOf(tool) * smithRate();
const forgePrice = (tool: Tool) => forgeHoursOf(tool) * smithRate();
// The blooms a forging of a tool takes: its part of the five tools'
const takesOf = (tool: Tool) => TOOLS.forgeIron * TOOLSET[tool].part;
// The price of a smith's finished ware (VB-2244): the hours of the work at the smith's rate (between the two sides' worths of an hour,
// smithRate), and the metal at custom's worth, what it would bring the smith at its door, and no more than it is worth to a buyer whom
// the ware pays. A client that brings the metal pays that much less, told as it orders (sim/asks).
const quote = (hours: number, metal: string, n: number) => ({
  hours,
  work: hours * smithRate(),
  metal: { good: metal, n, each: Norms.norm('worth', metal) },
});
// Household hh owes the smith's household of forge g n rations for its work, always paid in full (Kim, 24 Dec 2026; VB-2240): in grain, on
// credit and with goodwill (sim/credit, a subscriber: paying is a layer above the forge).
function paySmith(st: State, hh: Household, g: Farmstead, n: number) {
  if (g.household === null || g.household === hh.id) return;
  emit(st, 'workDone', { maker: st.households[g.household], client: hh, price: n });
}
// What a visit's work (SMITHY.visit hours) at forge g costs household hh of farm f, in rations a sound smith's work: the price and the walk there and back at
// land work's rate, over what the forge's smith's work is worth against a sound one (sim/workmanship expectedWorth: a better smith's
// work lasts longer); Infinity at a forge with no smith. Its own forge costs nothing.
function forgeCost(st: State, f: Farmstead, g: Farmstead, walk: number) {
  if (g === f) return 0;
  const smith = g.household === null ? null : smithOf(st, st.households[g.household]);
  if (smith === null) return Infinity;
  return (SMITHY.visit * smithRate() + 2 * walk * landRate()) / Workmanship.expectedWorth(st, smith, 'smithing');
}
// The farm whose forge household hh works its tools at: its own farm's smithy, else of the smithies within SMITHY.reach / SPEED hours'
// walk over land of its house, the one whose mending costs it least by the smith's work, the price and the walk (forgeCost; VB-2220:
// chosen by value, not as the nearest), the nearest of equals; null for none (it patches at its own hearth). Worked out at every call,
// over all the island's smithies (sim/facilityrecords).
function forgeOf(st: State, hh: Household): Farmstead | null {
  if (hh.dissolved || hh.farmstead === null) return null;
  const f = st.farmsteads[hh.farmstead];
  if (Records.standing(st, f, 'smithy')) return f;
  let best: Farmstead | null = null,
    bestC = Infinity,
    bestW = Infinity;
  for (const fac of Records.ofKind(st, 'smithy')) {
    if (fac.built === null || fac.farm === undefined) continue;
    const g = st.farmsteads[fac.farm],
      w = hoursApart(st, f, g);
    if (w > SMITHY.reach / SPEED + 1e-9) continue;
    const c = forgeCost(st, f, g, w);
    if (c < bestC - 1e-9 || (c < bestC + 1e-9 && w < bestW)) ((best = g), (bestC = c), (bestW = w));
  }
  return best;
}
// The households whose tools the smith's household hh works at the smithy of its farm f: those within SMITHY.reach whose forge it is
// (forgeOf), itself not among them; none where no smithy stands on f. Walks the island's households, only for a farm with a smithy.
function clientsOf(st: State, hh: Household, f: Farmstead): Household[] {
  if (f.household !== hh.id || !Records.standing(st, f, 'smithy')) return [];
  const out: Household[] = [];
  for (const [o] of neighbours(st, f, SMITHY.reach)) if (forgeOf(st, o) === f) out.push(o);
  return out.sort((a, b) => a.id - b.id);
}
// The household whose tools job j works: its client's (a smith's work for another household), else its own; null for a client gone.
const clientOf = (st: State, j: Job, hh: Household) => {
  if (!j || j.client === undefined) return hh;
  const o = st.households[j.client];
  return o && !o.dissolved ? o : null;
};
// Who does job j at a forge: for a client, the smith its head chose the forge for (smithOf; Kim, 23 Dec 2026: the best smith does the
// clients' work), and for a tool ordered; null, any of the household, for its own.
const smithAt = (st: State, j: Partial<Job>) =>
  (j.client === undefined && !j.ordered) || !j.owner ? null : smithOf(st, st.households[j.owner.id]);
// ---- what a smithy brings (sim/workshops: the one rule by which a head builds a workshop) ----
// The visits to a forge a year's mending of household hh's tools takes
const visitsOf = (st: State, hh: Household) => ((yearBlooms(st, hh) / TOOLS.mendIron) * TOOLS.mendHours) / SMITHY.visit;
// What else a household would have a smith make (sim/copper: a kettle, sim/ironpot: an iron pot), registered at load: each (st, o) => the
// hours of what household o lacks and what it pays, both 0 for nothing
type SmithOrders = (st: State, o: Household) => { hours: number; pay: number };
const ORDERS: SmithOrders[] = [];
function smithOrders(fn: SmithOrders) {
  Rules.atLoad();
  ORDERS.push(fn);
}
// What a year without a forge costs household hh that mends at its hearth: the iron wasted, and the edge its tools lack above the patch.
const hearthYear = (st: State, hh: Household) =>
  yearBlooms(st, hh) * (SMITHY.waste - 1) * Norms.norm('worth', 'metal/iron') +
  KIT.reduce((n, t) => n + toolYear(st, hh, t) * shareOf(hh, t), 0) * (1 - SMITHY.patch) * landRate();
// The hours a year household hh's tools take of a smith; none where iron does not pay it
const mendYear = (st: State, hh: Household) => (ironPays(st, hh) ? visitsOf(st, hh) * SMITHY.visit : 0);
// The part of its smithing that the smith of forge g covers (Kim, 24 Dec 2026: demand less what other smiths cover): all while its own and
// its clients' tools take no more hours than its household has beside the fields (sim/workshops spareHours), else that part of them.
function covered(st: State, g: Farmstead) {
  const smith = st.households[g.household!];
  let asked = mendYear(st, smith);
  for (const o of clientsOf(st, smith, g)) asked += mendYear(st, o);
  return asked > 0 ? Math.min(1, spareHours(st, smith) / asked) : 1;
}
// What a smithy at farm f would bring its household hh: its own mendings no longer paid at another's forge, or no longer patched at the
// hearth; and of the households in reach what no other smith covers: all of one with no forge, unless one is being built in its reach, and
// of one that goes to a smith the part beyond his hours (covered). Its tools' mending each year, and once what else it lacks a smith for.
function smithyBrings(st: State, hh: Household, f: Farmstead) {
  const out = { saves: 0, paid: 0, hours: 0, once: 0 };
  if (smithOf(st, hh) === null) return out;
  const own = forgeOf(st, hh),
    live = (st.liveHouseholds || []).map((id) => st.households[id]).filter((o) => !o.dissolved && o.farmstead !== null),
    farm = (o: Household) => st.farmsteads[o.farmstead!],
    near = (a: Farmstead, b: Farmstead) =>
      stepsApart(st, a, b) <= SMITHY.reach && hoursApart(st, a, b) <= SMITHY.reach / SPEED + 1e-9,
    coming = live.filter((o) => o !== hh && Projects.underWay(st, o.id, 'smithy')).map(farm),
    share = new Map<Farmstead, number>(); // of each forge, what its smith leaves
  if (ironPays(st, hh))
    out.saves = own ? visitsOf(st, hh) * forgeCost(st, f, own, hoursApart(st, f, own)) : hearthYear(st, hh);
  for (const o of live) {
    if (o !== hh && !near(farm(o), f)) continue;
    const g = forgeOf(st, o);
    if (g && !share.has(g)) share.set(g, 1 - covered(st, g));
    const left = g ? (g === farm(o) ? 0 : share.get(g)!) : coming.some((e) => near(farm(o), e)) ? 0 : 1;
    if (!(left > 0)) continue;
    if (o !== hh) {
      const hours = left * mendYear(st, o);
      out.paid += hours * smithRate();
      out.hours += hours;
    }
    for (const fn of ORDERS) {
      const x = fn(st, o);
      out.once += left * x.pay;
      out.hours += (left * x.hours) / WORKSHOP.repay;
    }
  }
  return out;
}
// ---- the head's estimate of what sound tools are worth (Kim, 21 Dec 2026: a household head must be able to estimate how valuable tools
// are to the household, by mechanic or by custom; the mechanic, with custom's worth as the opening ask) ----
// The blooms the year's wear of household hh's tools takes, by the hours of each one's work its head expects (sim/toolset toolYear).
const yearBlooms = (st: State, hh: Household) =>
  KIT.reduce((n, t) => n + toolYear(st, hh, t) * wearOf(st, hh, t) * TOOLSET[t].part, 0) *
  (TOOLS.mendIron / TOOLS.mend);
// What iron saves household hh a year of tool t's work, in hours: kept between whole and what the year's work wears off, no lower than a
// mending below whole, since it is mended as it wears (VB-2241), instead of at the wooden ceiling; by the tool's share of the rate.
const savedHours = (st: State, hh: Household, t: Tool, wear = wearOf(st, hh, t)) => {
  const H = toolYear(st, hh, t),
    worn = Math.min(H * wear, TOOLS.mend);
  return H * shareOf(hh, t) * Math.max(0, 1 - worn / 2 - WEAR.wooden);
};
// What a bloom is worth to household hh, in rations, by its head's reckoning: the hours iron saves it of its year of tooled work
// (savedHours), at the food an hour of land work brings (sim/crops landRate: tooled work is the land's and the wood's), over the blooms
// the year's wear takes. A household with no year of tooled work to reckon by yet goes by custom: the bloom's customary worth.
function bloomWorth(st: State, hh: Household) {
  if (!kitWorked(st, hh)) return Norms.norm('worth', 'metal/iron');
  let saved = 0,
    worn = 0; // the kit's wear of the year, by the iron in each (yearBlooms)
  for (const t of KIT) {
    const wear = wearOf(st, hh, t);
    saved += savedHours(st, hh, t, wear);
    worn += toolYear(st, hh, t) * wear * TOOLSET[t].part;
  }
  return (saved * landRate()) / (worn * (TOOLS.mendIron / TOOLS.mend));
}
// Whether iron pays household hh: a bloom is worth more to it than it costs, the hours of a smelting where it has ore of its own to
// dig (held, or in its digging ground as last searched), else custom's worth of a bloom, the opening ask at a door and at the fair.
function ironPays(st: State, hh: Household) {
  const cost = ownOre(hh) ? IRON.hours * landRate() : Norms.norm('worth', 'metal/iron');
  return bloomWorth(st, hh) >= cost;
}
// ---- iron ----
const ironOf = (hh: Household) => Stores.heldOf(hh, 'metal/iron');
// What household hh may use of its iron: what it holds less what it holds for buyers (sim/targets holds: a sale agreed and not yet taken
// up is the buyer's; Kim, 23 Dec 2026)
const freeIron = (st: State, hh: Household) => Math.max(0, ironOf(hh) - Targets.heldFor(st, hh, 'metal/iron'));
// The blooms the household's mending wants: what would mend its tools from their condition now, or from the wooden ceiling if below
// it, as far as its mending goes (whole at a forge; SMITHY.patch at its own hearth, wasting iron); the mending up to the ceiling
// takes none (the head's target by default, VB-698).
const mendingNeed = (st: State, hh: Household) => {
  const forge = forgeOf(st, hh) !== null;
  return KIT.reduce((n, t) => n + mendIronOf(hh, t, forge), 0);
};
// The blooms tool t takes of it: `forge`, whether a forge is in reach
const mendIronOf = (hh: Household, t: Tool, forge: boolean) =>
  (TOOLSET[t].part *
    Math.max(0, (forge ? 1 : SMITHY.patch) - Math.max(condition(hh, t), WEAR.wooden)) *
    TOOLS.mendIron *
    (forge ? 1 : SMITHY.waste)) /
  TOOLS.mend;
// The blooms the head means to hold: the mending's, where iron pays the household (ironPays); none where its tools earn less than a
// bloom costs.
// A head that means to build a smithy keeps a bloom for its anvil besides (22 Dec 2026: 99% of the heads that might begin one held no
// bloom beyond their mending), smelted where it smelts, else asked for (sim/workshops keeps).
// Then what other iron goods take (alsoTakes: sim/ironpot's cooking pot, VB-2229), after the tools and the anvil.
type IronUse = { blooms: (st: State, hh: Household) => number; worth: (st: State, hh: Household) => number };
const USES: IronUse[] = [];
function alsoTakes(use: IronUse) {
  Rules.atLoad();
  USES.push(use);
}
const mendingKept = (st: State, hh: Household) => (ironPays(st, hh) ? mendingNeed(st, hh) : 0);
const toolIron = (st: State, hh: Household) => mendingKept(st, hh) + keeps(hh, 'metal/iron');
const ironNeed = (st: State, hh: Household) => USES.reduce((n, u) => n + u.blooms(st, hh), toolIron(st, hh));
// What the next bloom is worth to household hh: its tools' (bloomWorth) while they lack iron, then the best of the other uses that want it
const nextWorth = (st: State, hh: Household) =>
  USES.reduce(
    (w, u) => (ironOf(hh) >= toolIron(st, hh) && u.blooms(st, hh) > 0 ? Math.max(w, u.worth(st, hh)) : w),
    bloomWorth(st, hh),
  );
// What is set beside the head's targets, which it lowers in a season that asks too much of its hands (sim/levies fit): the blooms its goal
// lacks, or those of an order it has taken and not made (28 Dec 2026: makers with ore at home burnt no charcoal, and the order lapsed)
const setBeside = (st: State, hh: Household) =>
  Math.max(goalLacks(st, hh, 'metal/iron'), promised(hh, 'metal/iron') - ironOf(hh));
const wants = (st: State, hh: Household) =>
  ironOf(hh) < Targets.target(st, hh, 'metal/iron') || setBeside(st, hh) > 1e-9;
// Iron as a made good (VB-698): its need the mending's; beyond it what the household's spare hours smelt, where its digging ground has bog
// ore (as last searched, sim/dig: the view reads no new search; a ground not yet searched is taken to have it) and its farm a bloomery
// standing (21 Dec 2026: iron was ordered of households with ore and no bloomery, which never smelted it).
// Whether household hh smelts: a bloomery standing at farm f and bog or rock ore in its digging ground (as last searched, sim/dig)
const smelts = (st: State, hh: Household, f: Farmstead | null) =>
  !!f &&
  Records.standing(st, f, 'furnace/bloomery') &&
  (!hh.digAt || hh.digAt.house !== f.house || hh.digAt['ore/bog'] >= 0 || hh.digAt['ore/iron'] >= 0);
const reserveOf = (st: State, hh: Household) =>
  smelts(st, hh, hh.farmstead === null ? null : st.farmsteads[hh.farmstead]) ? IRON.reserve : 0;
Targets.made({
  good: 'metal/iron',
  unit: 'bloom',
  whole: false,
  need: (st: State, hh: Household) => ironNeed(st, hh),
  reserve: (st: State, hh: Household) => reserveOf(st, hh),
  most: (st: State, hh: Household, f: Farmstead, spare: number) =>
    smelts(st, hh, f) ? Math.floor(spare / IRON.hours) : 0,
  held: (st: State, hh: Household) => ironOf(hh),
  // a household that smelts keeps IRON.reserve beyond its need for buyers (the need is still its own: the reserve is spare, sold at a door,
  // to a party, and smelted again)
  // what a neighbour has ordered of it (sim/commission) is made whole, held already or not
  level: (st: State, hh: Household) =>
    ironNeed(st, hh) + reserveOf(st, hh) + Math.max(promised(hh, 'metal/iron'), Targets.heldFor(st, hh, 'metal/iron')),
});
// Iron's need term (the rule sim/foodneed declares): what a household lacks of its target (by default its mending need) is worth what
// its head reckons a bloom saves it (bloomWorth: above custom's worth where its tools work many hours, so a village with no bog takes
// iron at the fair, at a door and as a gift); beyond the target it is a keeping good.
Rules.contribute({
  rule: 'need',
  source: 'sim/ironwork',
  key: 'metal/iron',
  label: 'Iron, for the tools and the pot',
  tunables: ['TOOLS.mendIron', 'TOOLS.mend', 'WEAR.share', 'WEAR.hour', 'TOOLSET'],
  // the reserve kept for buyers is no lack of the household's own: what is short of it is worth nothing by need
  value: Targets.lackWorth('metal/iron', ironOf, nextWorth, reserveOf),
});
// ---- the forge's fire (VB-2246) ----
// Whether the smith's household hh has the charcoal for `hours` of work at its forge
const fired = (hh: Household, hours: number) => Charcoal.held(hh) >= hours * SMITHY.fuel - 1e-9;
// That charcoal, as one of the stuffs of a thing made there (sim/targets lacks)
const fuelFor = (hh: Household, hours: number) => ({
  good: 'charcoal',
  need: hours * SMITHY.fuel,
  have: Charcoal.held(hh),
});
// `hours` of work at the forge of household hh done: their charcoal burnt
function fire(st: State, hh: Household, hours: number, why: string) {
  Stores.take(st, hh, 'charcoal', Math.min(Charcoal.held(hh), hours * SMITHY.fuel), why);
}
// The forge that household hh's tool t is mended at: the one it was taken to, else forgeOf; null, its own hearth, with none in reach or
// while that one has no charcoal
function litForge(st: State, hh: Household, t: Tool) {
  const away = awayWith(hh, t),
    forge = away ? st.farmsteads[away.forge] : forgeOf(st, hh);
  return forge && (forge.household === null || fired(st.households[forge.household], mendHoursOf(t))) ? forge : null;
}
// What a household means to hold: for the smithing of a smithy of its own; and, where it smelts, for the blooms it lacks, two at most (burnt
// while the ore is dug)
// (the burning is waited for while a client's tools lie at the cold forge)
Charcoal.burntBy(
  (st: State, hh: Household) => (ownSmithy(st, hh) ? SMITHY.stock : 0),
  (st: State, hh: Household) =>
    ownSmithy(st, hh) &&
    !fired(hh, mendHoursOf('ploughshare')) &&
    broughtTo(st, hh, st.farmsteads[hh.farmstead]).length > 0,
);
Charcoal.burntBy(
  (st: State, hh: Household) => {
    if (hh.farmstead === null || !smelts(st, hh, st.farmsteads[hh.farmstead])) return 0;
    return (
      IRON.charcoal * Math.min(2, Math.max(0, Math.ceil(Targets.target(st, hh, 'metal/iron') - ironOf(hh) - 1e-9)))
    );
  },
  (st: State, hh: Household) =>
    smeltOre(hh) !== null &&
    Charcoal.held(hh) < IRON.charcoal - 1e-9 &&
    hh.farmstead !== null &&
    Records.standing(st, st.farmsteads[hh.farmstead], 'furnace/bloomery') !== null &&
    wants(st, hh),
);
// For a goal or an order that takes iron (setBeside) the charcoal of the blooms it lacks is burnt whatever the year's target, two blooms' at
// most at a time, also before a bloomery stands to smelt them in
Charcoal.askedBeyond(
  (st: State, hh: Household) => IRON.charcoal * Math.min(2, Math.max(0, Math.ceil(setBeside(st, hh) - 1e-9))),
);
// Its digging goes before other work while the furnace stands without ore and iron is wanted (sim/dig DIG.waited)
waitedBy(
  (st: State, hh: Household, good: string) =>
    (good === 'ore/bog' || good === 'ore/iron') &&
    smeltOre(hh) === null &&
    hh.farmstead !== null &&
    Records.standing(st, st.farmsteads[hh.farmstead], 'furnace/bloomery') !== null &&
    wants(st, hh),
);
// Ore and charcoal enough for a smelting.
const canSmelt = (st: State, hh: Household) => smeltOre(hh) !== null && Charcoal.held(hh) >= IRON.charcoal - 1e-9;
// A smelting finished: the ore and the charcoal are taken and a bloom put in the store; none if either was used meanwhile.
function smelted(st: State, hh: Household) {
  const ore = smeltOre(hh);
  if (ore === null || !canSmelt(st, hh)) return 0;
  Stores.take(st, hh, 'ore/' + ore, oreLoads(ore), 'smelt');
  Stores.take(st, hh, 'charcoal', IRON.charcoal, 'smelt');
  return Stores.put(st, hh, 'metal/iron', 1, 'smelt');
}
// The smith's own iron that serves household hh at another's forge, where it brings none (VB-2244; smithIron); 0 at its own or none
const forgeIron = (st: State, hh: Household, forge: Farmstead) =>
  forge.household !== null && forge.household !== hh.id ? smithIron(st, st.households[forge.household]) : 0;
// Household hh's own iron for its tool t: at home its free iron; of one away (VB-2247), what was brought with it and the smith still holds
function ownIron(st: State, hh: Household, t: Tool) {
  const away = awayWith(hh, t);
  if (!away) return freeIron(st, hh);
  const smith = st.farmsteads[away.forge].household;
  return smith === null ? 0 : Math.min(away.iron, freeIron(st, st.households[smith]));
}
// The condition a mending of tool t reaches: with iron for it, whole at a forge (litForge) and SMITHY.patch at the household's own hearth;
// else the wooden ceiling (VB-121).
function ceiling(st: State, hh: Household, t: Tool) {
  const forge = litForge(st, hh, t),
    iron = ownIron(st, hh, t) + (forge ? forgeIron(st, hh, forge) : 0);
  return iron < TOOLS.mendIron * TOOLSET[t].part - 1e-9 ? WEAR.wooden : forge ? 1 : SMITHY.patch;
}
// A mending of tool t finished: it is TOOLS.mend sounder, up to whole; what is mended above the wooden ceiling takes iron, the tool's part
// of TOOLS.mendIron for the whole of it, and goes only as far as the iron held. 1 if it mended anything, else 0.
// At a forge (litForge) the mending goes to whole; at the household's own hearth to SMITHY.patch, taking SMITHY.waste times the iron. A
// mending above the wooden ceiling at another household's forge costs the price (mendPrice), and the worth of what iron the smith put to
// it, of its own (VB-2244): owed on the lot the tool was brought with, paid by the one who comes for it (sim/mending; VB-2247), or at
// once on one farmstead (paySmith). A tool still at home that goes to another's forge is mended there in wood alone, up to the ceiling; one
// lying at a cold forge waits.
function mended(st: State, hh: Household, t: Tool) {
  const c = condition(hh, t),
    away = awayWith(hh, t),
    forge = litForge(st, hh, t),
    wood = !away && forge !== null && forge.id !== hh.farmstead;
  if (away && (!forge || !worksOn(away))) return 0;
  const top = forge ? 1 : SMITHY.patch,
    waste = forge ? 1 : SMITHY.waste,
    free = Math.max(0, Math.min(TOOLS.mend, WEAR.wooden - c));
  let above = wood ? 0 : Math.max(0, Math.min(TOOLS.mend - free, top - c - free)),
    metal = 0;
  const iron = (above * TOOLS.mendIron * TOOLSET[t].part * waste) / TOOLS.mend;
  if (iron > 1e-12) {
    const smith = forge && forge.household !== null ? st.households[forge.household] : null,
      own = Math.min(ownIron(st, hh, t), iron);
    if (own > 1e-12) Stores.take(st, away ? smith! : hh, 'metal/iron', own, 'mendtools');
    if (away) workLot(hh, own, 0);
    const lent = forge ? Math.min(forgeIron(st, hh, forge), iron - own) : 0;
    if (lent > 1e-12) Stores.take(st, smith!, 'metal/iron', lent, 'mendtools');
    above *= (own + lent) / iron;
    metal = lent * Norms.norm('worth', 'metal/iron');
  } else above = 0;
  if (free + above <= 1e-12) return 0;
  setCondition(hh, t, c + free + above);
  if (above > 1e-12 && forge) {
    if (forge.household !== null) fire(st, st.households[forge.household], mendHoursOf(t), 'mendtools');
    if (away) workLot(hh, 0, mendPrice(t) + metal);
    else paySmith(st, hh, forge, mendPrice(t) + metal);
  }
  return 1;
}
// Whether the smith works at a lot of tools: it lies at the forge, and nobody is on the way to take it home
const worksOn = (away: ToolsAway) => away.lies !== null && !away.called;
// The households whose tools the smith's household hh has to work at the forge of its farm f now: those whose worn tools lie there
// (VB-2247), and any other of the same farmstead
function broughtTo(st: State, hh: Household, f: Farmstead): Household[] {
  if (f.household !== hh.id || !Records.standing(st, f, 'smithy')) return [];
  const out: Household[] = [];
  for (const id of st.liveHouseholds || []) {
    const o = st.households[id],
      lot = lotOf(o);
    if (o !== hh && (lot ? lot.forge === f.id && worksOn(lot) : o.farmstead === f.id)) out.push(o);
  }
  return out;
}
// The household's tools in the order the smith's work on them is worth most to it (VB-2243): the hours a year that the condition the work
// gives (up to `gives`, no further than whole) saves the head, by the tool's part of the smith's hours, the most first (the order of
// TOOLSET for equals, as before a first year is worked).
const byWorth = (st: State, hh: Household, gives: number) => {
  const w = (t: Tool) =>
    (toolYear(st, hh, t) * shareOf(hh, t) * Math.min(gives, 1 - condition(hh, t))) / TOOLSET[t].part;
  return kitWorked(st, hh) ? [...KIT].sort((a, b) => w(b) - w(a)) : KIT;
};
// The one tool to be worked on now, of those `wanted` says are: the one whose job (`key` of a tool) is already begun, so that no work is
// left half done, else the first by worth; null for none.
function oneOf(st: State, hh: Household, gives: number, key: (t: Tool) => string, wanted: (t: Tool) => boolean) {
  const all = byWorth(st, hh, gives).filter(wanted);
  return all.find((t) => keptDone(st, key(t), Infinity, 0) > 0) ?? all[0] ?? null;
}
// ---- forging a tool anew (VB-762) ----
// The household's best smith, of its members who may work: its most skilled at smithing (sim/workmanship maker), or null.
const smithOf = (st: State, hh: Household) => bestAt(st, hh, 'smithing');
const today = (st: State) => Math.floor(st.t / DAY);
// Whether household hh works at a smithy of its own farm's
const ownSmithy = (st: State, hh: Household) => {
  const f = forgeOf(st, hh);
  return f !== null && f.household === hh.id;
};
// The iron household hh, a smith's, may use for others: its own free iron, beyond what its own tools' mending takes (never what it holds
// for a buyer: freeIron)
const smithIron = (st: State, hh: Household) => Math.max(0, freeIron(st, hh) - mendingNeed(st, hh));
// Whether household hh wants tool t new (on any day, at most one in a year's days, VB-2241): the one in use is worn to a wooden one's
// condition and iron pays it (ironPays), or its head's estimate (principle "The future is someone's estimate") that its smith's work is
// worth more than the one it has (sim/workmanship expectedWorth against custom's worth of its grade) with iron of its own to spare beyond
// the mending, or worth it for show. It holds no iron for it: the finished tool is ordered of a smith (sim/asks; VB-2244; Kim, 24 Dec
// 2026: "the client should order the finished product"), unless its own smith forges it.
function wantsNew(st: State, hh: Household, t: Tool) {
  if (awayWith(hh, t)) return false; // it is being mended
  const last = forgedOn(hh, t);
  if (last !== undefined && today(st) - last < YEAR / DAY) return false;
  if (condition(hh, t) <= WEAR.wooden + 1e-9) return ironPays(st, hh);
  const smith = smithFor(st, hh);
  return (
    smith !== null &&
    ((smithIron(st, hh) >= takesOf(t) - 1e-9 &&
      Workmanship.expectedWorth(st, smith, 'smithing') > Norms.norm('workmanship', gradeOf(hh, t))) ||
      forShow(st, hh, t))
  );
}
// ---- good tools, for a little standing (VB-2221) ----
// The smith whose forging household hh would get, or null
function smithFor(st: State, hh: Household) {
  const forge = forgeOf(st, hh);
  return forge && forge.household !== null ? smithOf(st, st.households[forge.household]) : null;
}
// What tool t forged anew is worth to a well-off head for show, in rations: its part of the standing of good tools (sim/finery), by the
// chance that its smith's work turns out good; 0 with a good one already
function showWorth(st: State, hh: Household, t: Tool) {
  if (gradeOf(hh, t) >= Finery.FINERY.grade || hh.holder === null || !Finery.wellOff(st, hh)) return 0;
  const smith = smithFor(st, hh);
  if (smith === null) return 0;
  const good = Workmanship.meanAt(Workmanship.skillFor(st, smith, 'smithing'), (g) =>
    g >= Finery.FINERY.grade ? 1 : 0,
  );
  return good * TOOLSET[t].part * Finery.worthTo(st, hh, st.pawns[hh.holder], 'tools');
}
const forShow = (st: State, hh: Household, t: Tool) =>
  showWorth(st, hh, t) > takesOf(t) * Norms.norm('worth', 'metal/iron') + forgePrice(t);
// The five good tools together give the standing of one finer good, each its part of it (VB-2243)
Finery.fine({
  id: 'tools',
  label: 'Good tools',
  of: (st, hh) =>
    Finery.FINERY.standing *
    KIT.reduce(
      (n, t) => (gradeOf(hh, t) >= Finery.FINERY.grade && condition(hh, t) > WEAR.wooden ? n + TOOLSET[t].part : n),
      0,
    ),
});
// ---- the finished tool, ordered of a smith (VB-2244) ----
// What a new tool t is worth to household hh, in rations: the hours of land work a year of it saves (savedHours), custom's worth at least
const toolWorth = (st: State, hh: Household, t: Tool) =>
  Math.max(Norms.norm('worth', goodOf(t)), savedHours(st, hh, t) * landRate());
// The spare tools of kind t household hh holds, but those held for a buyer on its way (sim/targets heldFor)
const spares = (st: State, hh: Household, t: Tool) =>
  Math.max(0, Stores.heldOf(hh, goodOf(t)) - Targets.heldFor(st, hh, goodOf(t)));
for (const t of KIT) {
  Targets.made({
    good: goodOf(t),
    unit: 'tool',
    whole: true,
    need: (st: State, hh: Household) => (wantsNew(st, hh, t) ? 1 : 0),
    most: (st: State, hh: Household, f: Farmstead | null, spare: number) =>
      f && ownSmithy(st, hh) && smithOf(st, hh) !== null ? Math.floor(spare / forgeHoursOf(t)) : 0,
    held: (st: State, hh: Household) => Stores.heldOf(hh, goodOf(t)),
    skilled: (st: State, hh: Household) => {
      const smith = ownSmithy(st, hh) ? smithOf(st, hh) : null;
      return smith === null ? 0 : Workmanship.meanAt(Workmanship.skillFor(st, smith, 'smithing'), lifeWorth);
    },
    gradeWorth: lifeWorth,
    near: forgeOf,
    quote: () => quote(forgeHoursOf(t), 'metal/iron', takesOf(t)),
    lacks: (st: State, hh: Household) =>
      Targets.short([
        { good: 'metal/iron', need: takesOf(t), have: freeIron(st, hh) },
        fuelFor(hh, forgeHoursOf('ploughshare')), // (as the forging asks: the most any one tool burns)
      ]),
    frees: (st: State, hh: Household) => mendIronOf(hh, t, forgeOf(st, hh) !== null),
    anyDay: true,
    stands: true,
    wish: (st: State, hh: Household) => condition(hh, t) > WEAR.wooden + 1e-9, // the one in use still has its iron: a finer one is a wish
  });
  Rules.contribute({
    rule: 'need',
    source: 'sim/ironwork',
    key: goodOf(t),
    label: 'A new tool, for one worn out',
    tunables: ['TOOLS.forgeIron', 'TOOLS.forgeHours', 'WEAR.share'],
    value: Targets.lackWorth(
      goodOf(t),
      (hh: Household) => Stores.heldOf(hh, goodOf(t)),
      (st: State, hh: Household) => toolWorth(st, hh, t),
    ),
  });
}
// A tool lasts by its grade
function lifeWorth(g: number) {
  return Workmanship.WORKMANSHIP.life[g];
}
// The tools of kind t household hh has still to forge: short of its target (its own want, and the orders its head placed: sim/asks)
const toForge = (st: State, hh: Household, t: Tool) =>
  Math.max(
    0,
    Math.max(Targets.target(st, hh, goodOf(t)), Targets.need(st, hh, goodOf(t))) - Stores.heldOf(hh, goodOf(t)),
  );
// The blooms the smith's household lacks for the mendings its clients wait for with no iron of their own: all of those that lie at its
// forge, and one tool of each whose tools are still at home; up to SMITHY.ahead
function clientsLack(st: State, hh: Household) {
  let n = 0;
  const f = st.farmsteads[hh.farmstead];
  for (const o of clientsOf(st, hh, f)) {
    const lot = lotOf(o);
    if (lot) {
      if (lot.forge !== f.id || !worksOn(lot)) continue;
      const takes = lot.tools.reduce((k, t) => k + mendIronOf(o, t, true), 0);
      n += Math.max(0, takes - lot.iron);
      continue;
    }
    const t = byWorth(st, o, TOOLS.mend).find((x) => condition(o, x) < 1 - TOOLS.mend / 2 && !wantsNew(st, o, x));
    if (t) n += Math.max(0, TOOLS.mendIron * TOOLSET[t].part - ownIron(st, o, t));
  }
  return Math.min(n, SMITHY.ahead);
}
alsoTakes({
  blooms: (st: State, hh: Household) =>
    ownSmithy(st, hh)
      ? KIT.reduce(
          // (a tool it wants new for itself is not mended first)
          (n, t) =>
            n +
            toForge(st, hh, t) * takesOf(t) -
            (wantsNew(st, hh, t) ? Math.min(mendIronOf(hh, t, true), takesOf(t)) : 0),
          clientsLack(st, hh),
        )
      : 0,
  worth: () => Norms.norm('worth', 'metal/iron'),
});
// A forging of tool t by pawn `by` of the smith's household hh finished: its own iron taken and the tool in its store, its grade drawn by
// the smith's skill (sim/workmanship draw), and put to use where the household wants it. 1 if forged, else 0 (the iron used meanwhile).
function forged(st: State, hh: Household, by: number, t: Tool) {
  if (freeIron(st, hh) < takesOf(t) - 1e-9 || !fired(hh, forgeHoursOf(t))) return 0;
  fire(st, hh, forgeHoursOf(t), 'forge');
  Stores.take(st, hh, 'metal/iron', takesOf(t), 'forge');
  Stores.put(st, hh, goodOf(t), 1, { kind: 'forge', grade: Workmanship.draw(st, by, 'smithing') });
  putToUse(st, hh);
  return 1;
}
// The job of a piece of `what` the player has put in the plan (sim/forging: a tool, the iron pot or the kettle) for household hid; and such
// a piece made by its job j, counted on its task
const forgingKey = (hid: number, what: string) => `forging:h${hid}:${what}`;
function pieceMade(st: State, hh: Household, j: Job, what: string) {
  if (j.key === forgingKey(hh.id, what)) goalGot(st, hh.id, 'forging', j.site, 1, what);
}
// Each new tool household hh holds, held for no one, and wants (wantsNew) goes into use, in place of one worn to a wooden one's condition
// or of one less well made; the old one's ironwork, where any is left above the wooden ceiling, back in the store as scrap.
function putToUse(st: State, hh: Household) {
  for (const t of KIT) {
    const good = goodOf(t);
    if (!(Stores.heldOf(hh, good) >= 1 - 1e-9) || !(spares(st, hh, t) >= 1 - 1e-9) || !wantsNew(st, hh, t)) continue;
    const worn = condition(hh, t) <= WEAR.wooden + 1e-9;
    if (!worn && Stores.bestGrade(hh, good) <= gradeOf(hh, t)) continue;
    if (!worn) Stores.put(st, hh, 'metal/iron', TOOLS.scrap * TOOLSET[t].part, 'forge');
    takeUp(st, hh, t, today(st));
  }
}
VB.reviewStage({
  at: 155,
  owner: 'sim/ironwork',
  note: 'new tools held put to use in place of worn ones',
  run: (st: State, d) => {
    if (d.plan.holder.type !== 'household') return;
    const hh = st.households[d.plan.holder.id];
    if (!hh.dissolved) putToUse(st, hh);
  },
});
// The tools in use of a household that dies out, into its store for its estate (sim/heirs takeEstate; design.md, Nothing is left to no
// one): one a smith would call sound (needsMending) as a tool of its grade; one worn more, with ironwork left above the wooden ceiling,
// as its scrap; a wooden one is worth nothing to hand on.
function layDown(st: State, hh: Household) {
  for (const t of KIT) {
    const at = condition(hh, t);
    if (at >= 1 - TOOLS.mend / 2) Stores.put(st, hh, goodOf(t), 1, { kind: 'handingOn', grade: gradeOf(hh, t) });
    else if (at > WEAR.wooden) Stores.put(st, hh, 'metal/iron', TOOLS.scrap * TOOLSET[t].part, 'handingOn');
  }
  bringHome(hh); // (those lying at a smithy go with the rest, and the smith's work on them is not asked for: Proposed)
}
// Worn by more than half a mending below its ceiling, on any day of the year (Kim, 24 Dec 2026: a farmer mends in winter since the
// fields leave no other time, by the work's ordinary value and no rule; VB-2241).
const needsMending = (st: State, hh: Household, t: Tool) => condition(hh, t) < ceiling(st, hh, t) - TOOLS.mend / 2;
// Whether a smith would mend tool t of household o with iron: not one worn to a wooden one's condition, nor one it wants new, which are
// ordered finished
const mendable = (st: State, o: Household, t: Tool) => condition(o, t) >= WEAR.wooden - 1e-9 && !wantsNew(st, o, t);
// The tools of household hh worn enough for a smith's mending, whatever iron is at hand, in the order of TOOLSET (the map of wants,
// sim/market; VB-2245): the condition of each, and the hours of its own work the wear costs in a year, as its head reckons a year.
const wornTools = (st: State, hh: Household) =>
  KIT.filter((t) => condition(hh, t) < 1 - TOOLS.mend / 2 && mendable(st, hh, t)).map((tool) => ({
    tool,
    at: condition(hh, tool),
    lost: toolYear(st, hh, tool) * shareOf(hh, tool) * (1 - condition(hh, tool)),
  }));
// ---- fence poles (VB-121) ----
// The household's fence poles (household.goods.poles, sim/stores): put by a poles trip, carried out by a mender of the fence (takePole).
const polesOf = (hh: Household) => Stores.heldOf(hh, 'poles');
// @state agent.pole: 1 while the pawn carries a fence pole out of its household's store to a stretch it mends (VB-121), else absent;
//   taken as it sets out from its house, used by the mending, put back in its household's store when it is next home (sim/agents)
// A mender setting out (sim/methods labour's setOut): from inside its house, a pole of its own household's taken into its hand; none
// where it sets out from elsewhere or the household holds none. Returns 0: nothing set out with but the pole.
function takePole(st: State, a: Agent) {
  if (a.pole || !a.inside) return 0;
  const hid = st.pawns[a.id].household;
  const hh = hid === null ? null : st.households[hid];
  if (hh && !hh.dissolved && polesOf(hh) >= 1 && Stores.take(st, hh, 'poles', 1, 'mend') > 0) a.pole = 1;
  return 0;
}
// A pole in hand brought home (sim/agents placeAtHome): into its household's store.
function homePole(st: State, a: Agent) {
  if (!a.pole) return;
  const hid = st.pawns[a.id].household;
  const hh = hid === null ? null : st.households[hid];
  if (hh && !hh.dissolved) Stores.put(st, hh, 'poles', a.pole, 'mend');
  a.pole = undefined;
}
// The condition a stretch at `cond` is mended to by pawn `a` (its owner writes it): whole with the pole it carried, used here, else
// POLES.patch (or what it had).
function mendTo(st: State, a: Agent, cond: number) {
  if (a && a.pole) {
    a.pole = undefined;
    return 1;
  }
  return Math.max(cond, POLES.patch);
}
// The job kinds (sim/kinds registers them; their fields are described there).
const KINDS: Record<string, JobKind> = {
  smelt: kind({
    words: {
      verb: 'Smelting bog ore',
      go: 'Going to the bloomery',
      name: 'Smelt bog ore',
      label: 'Smelting',
    },
    where: {
      at: ['farm'],
      needs: ['ore', 'charcoal', 'bloomery'],
      gives: ['iron'],
      anim: 'stoke',
      spot: onTile('smelter'),
    },
    work: {
      hours: IRON.hours,
      hands: IRON.hands,
      type: 'upkeep',
      craft: 'smelting',
    },
    find: {
      // any day of the year (Kim, 22 Dec 2026), while its farm's bloomery stands (VB-364) and the household wants iron and holds the ore
      // and the charcoal for a bloom
      available: (st: State, hh: Household, f: Farmstead, c: Cal, post) => {
        if (wants(st, hh) && canSmelt(st, hh) && Records.standing(st, f, 'furnace/bloomery'))
          post(`smelt:h${hh.id}`, f.house, { farm: f });
      },
    },
    value: {
      urgency: () => IRON.urgency,
      orders: () => ['metal/iron'],
    },
    ends: {
      done: (st: State, j: Job, hh: Household) => {
        smelted(st, hh);
      },
    },
  }),
  mendtools: kind({
    words: {
      verb: 'Mending the tools',
      go: 'Going home to mend the tools',
      name: 'Mend the tools',
      label: 'Mending',
    },
    where: {
      at: ['house'],
      needs: [],
      gives: ['tools'],
      anim: 'mallet',
      spot: onTile('house'),
    },
    work: {
      hours: TOOLS.mendHours / KIT.length, // a tool's, the five's mean; each job carries its own
      hands: 1,
      type: 'crafts',
      craft: 'smithing',
      who: smithAt,
    },
    find: {
      // while a tool is worn by more than half a mending below its ceiling (whole with iron, else wooden), the most needed first
      available: (st: State, hh: Household, f: Farmstead, c: Cal, post) => {
        // its own: at its own hearth (the forge it goes to cold, too) or its own forge, and in wood up to the ceiling; a mending with
        // iron at another's forge is the smith's work (Kim, 21 Dec 2026: the smith does the work), posted by the smith's household below
        const own = (t: Tool) => (litForge(st, hh, t)?.household ?? hh.id) === hh.id,
          key = (t: Tool) => `mendtools:h${hh.id}:${t}`,
          tool = oneOf(st, hh, TOOLS.mend, key, (t) =>
            awayWith(hh, t)
              ? false
              : own(t)
                ? needsMending(st, hh, t)
                : condition(hh, t) < WEAR.wooden - TOOLS.mend / 2,
          );
        // (a grindstone shortens the mending: VB-743)
        if (tool) post(key(tool), f.house, { farm: f, tool, hours: mendHoursOf(tool) * Whet.mendFactor(st, hh) });
        // the smith's household: the mendings of the tools that lie at its forge (VB-2247), all of them, for
        // their household waits
        for (const o of broughtTo(st, hh, f)) {
          // (one worn to a wooden one's condition is not mended with iron but ordered new)
          for (const t of KIT)
            if (
              (!lotOf(o) || awayWith(o, t) !== undefined) &&
              litForge(st, o, t) === f &&
              needsMending(st, o, t) &&
              mendable(st, o, t)
            )
              post(`mendtools:h${hh.id}:for${o.id}:${t}`, f.house, {
                farm: f,
                client: o.id,
                tool: t,
                hours: mendHoursOf(t),
              });
        }
      },
    },
    value: {
      // tools brought to the smith and lying at his forge are waited for (VB-2247)
      urgency: (st: State, j: Job) => (j.client === undefined ? IRON.urgency : SMITHY.waited),
    },
    ends: {
      done: (st: State, j: Job, hh: Household) => {
        const who = clientOf(st, j, hh);
        // (a client's tool taken home meanwhile is no longer the smith's to mend)
        if (who && j.tool && (who === hh || awayWith(who, j.tool) || who.farmstead === hh.farmstead))
          mended(st, who, j.tool);
      },
    },
  }),
  // VB-762: a tool's ironwork forged anew by the household's smith (the grade drawn by its skill)
  forge: kind({
    words: {
      verb: 'Forging the tools',
      go: 'Going home to forge the tools',
      name: 'Forge the tools',
      label: 'Forging',
    },
    where: {
      at: ['house'],
      needs: ['iron'],
      gives: ['tools'],
      anim: 'mallet',
      spot: onTile('house'),
    },
    work: {
      hours: TOOLS.forgeHours / KIT.length, // a tool's, the five's mean; each job carries its own
      hands: 1,
      type: 'crafts',
      craft: 'smithing',
      who: smithAt,
    },
    find: {
      // at a smithy of its own, of its own iron: the tools its household wants new, one at a time, the one its work misses most first; and
      // those ordered of it (sim/asks), a piece each, as its iron goes
      available: (st: State, hh: Household, f: Farmstead, c: Cal, post) => {
        if (!ownSmithy(st, hh) || !fired(hh, forgeHoursOf('ploughshare'))) return; // (the most any one tool burns)
        const key = (t: Tool) => `forge:h${hh.id}:${t}`,
          mine = (t: Tool) => toForge(st, hh, t) >= 1 - 1e-9 && wantsNew(st, hh, t);
        let iron = freeIron(st, hh) + 1e-9;
        const forge = (t: Tool, k: string, ordered: boolean) => {
          iron -= takesOf(t);
          post(k, f.house, { farm: f, tool: t, ordered, hours: forgeHoursOf(t) });
        };
        const tool = oneOf(st, hh, 1, key, (t) => iron >= takesOf(t) && mine(t));
        if (tool) forge(tool, key(tool), false);
        const due = new Map(KIT.map((t) => [t, toForge(st, hh, t) - (mine(t) ? 1 : 0)]));
        for (const t of [...KIT].sort((a, b) => due.get(b)! - due.get(a)!))
          // the most waited for first
          for (let n = due.get(t)!; n >= 1 - 1e-9 && iron >= takesOf(t); n--)
            forge(t, `${key(t)}:${Math.round(n)}`, true);
      },
    },
    value: {
      urgency: () => IRON.urgency,
      orders: (j: Job) => (j.ordered && j.tool ? [goodOf(j.tool)] : []),
    },
    ends: {
      done: (st: State, j: Job, hh: Household, c: Cal, by: number) => {
        if (j.tool && forged(st, hh, by, j.tool)) pieceMade(st, hh, j, j.tool);
      },
    },
  }),
  poles: kind({
    words: {
      verb: 'Cutting fence poles',
      go: 'Going to the woods for fence poles',
      name: 'Cut fence poles',
      label: 'Poles',
    },
    where: {
      at: ['woods'],
      needs: [],
      gives: ['poles'],
      anim: 'chop',
      spot: onTile('felling'),
    },
    work: {
      hours: POLES.hours,
      hands: 1,
      type: 'wood',
    },
    find: {
      // in winter, while the household holds fewer than POLES.keep poles and its village has a wood
      when: (st: State, hh: Household, c: Cal) => POLES.seasons.includes(c.season) && polesOf(hh) < POLES.keep,
      available: (st: State, hh: Household, f: Farmstead, c: Cal, post) => {
        const wood = st.villages[f.village].wood;
        if (wood.length) post(`poles:h${hh.id}`, wood[0], { farm: f });
      },
    },
    value: {
      urgency: () => IRON.urgency,
    },
    ends: {
      // a tile drawn from the village's wood, as a firewood trip's
      draw: (st: State, j: Job) => farmPick(st, j),
      // the poles cut as the work ends: a tree of the tile felled, POLES.n poles in the hand; none where the tile has no tree left
      make: (st: State, a: Agent, j: Job) => {
        const t = j.site;
        if (!(t >= 0 && st.w.trees[t] > 0)) return 0;
        M_sim_forest.fellTree(st, t);
        return POLES.n;
      },
    },
  }),
};
// carried home from the wood (sim/methods trip): the poles into the store
M_sim_methods.trip(KINDS.poles, 'poles', {
  look: 'logs',
  words: 'Carrying fence poles home',
  deliver: (st: State, j: Job, hh: Household, f: Farmstead, a: Agent) => {
    const load = Hand.held(a);
    if (load > 0) Stores.put(st, hh, 'poles', load, 'poles');
  },
});
// worked indoors (VB-1820: the work step says it, sim/methods labour; no field of the kind)
M_sim_methods.labour(KINDS.mendtools, { inside: true });
M_sim_methods.labour(KINDS.forge, { inside: true });
jobs('sim/ironwork', KINDS, {
  smelt: [750, ['farmAfterPlans', 360]],
  mendtools: [760, ['farmAfterPlans', 370]],
  forge: [770, ['farmAfterPlans', 380]],
  poles: [780, ['farmAfterPlans', 390]],
});
export {
  TOOLS,
  IRON,
  IRON_ORES,
  oreLoads,
  smeltOre,
  BLOOM,
  SMITHY,
  forgeOf,
  mendPrice,
  forgePrice,
  forgeCost,
  clientsOf,
  clientOf,
  smithOrders,
  smithyBrings,
  alsoTakes,
  paySmith,
  smithRate,
  smithOf,
  POLES,
  ceiling,
  mendHoursOf,
  forgeHoursOf,
  forged,
  forgingKey,
  pieceMade,
  putToUse,
  wantsNew,
  wornTools,
  needsMending,
  mendable,
  mendIronOf,
  litForge,
  freeIron,
  takesOf,
  ownSmithy,
  smithIron,
  quote,
  fired,
  fuelFor,
  fire,
  layDown,
  wants,
  mendingNeed,
  mendingKept,
  bloomWorth,
  yearBlooms,
  ironPays,
  smelted,
  mended,
  takePole,
  homePole,
  mendTo,
};

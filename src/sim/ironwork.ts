// @sys sim/ironwork [material]: iron tools, a first version (VB-701): a household's tools and their condition, worn by field work and felling and
import type { JobKind } from './kinds.ts';
import * as VB from '../vb.ts';
import type { Household, State, Job, Agent, Farmstead, Task } from '../types.ts';
import type { Cal } from './rules.ts';
import { onTile } from '../world/grid.ts';
import * as M_sim_methods from './methods.ts';
import * as Rules from './registry.ts';
import { issue } from './commands.ts';
import { emit } from './events.ts';
import * as Projects from './projects.ts';
import { declareMaking } from './makings.ts';
import * as M_sim_forest from './forest.ts';
import { farmPick } from './woodpick.ts';
import * as Goods from './goods.ts';
import * as Stores from './stores.ts';
import * as Targets from './targets.ts';
import * as Finery from './finery.ts';
import * as Records from './facilityrecords.ts';
import * as Whet from './whetstone.ts';
import * as Workmanship from './workmanship.ts';
import * as Norms from './norms.ts';
import { YEAR, DAY, SPEED } from './rules.ts';
import { hoursBetween } from './villagehours.ts';
import { kind, jobs } from './tasks.ts';
import { atLeast } from './ages.ts';
import { landRate } from './crops.ts';
import { distantClay } from './dig.ts';
import { hexSteps } from './hex.ts';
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
  interface Household {
    tools?: number;
    toolGrade?: number;
    forged?: number;
    toolHours?: [number, number, number];
    smithyWant?: string;
  }
  interface Job {
    client?: number;
  }
}
// slowing it, never barring it; bog ore smelted with firewood into a bloom at its farm's bloomery (VB-364: an outbuilding at the
// house); a mending with iron
// Design: design.md, Goods, production and animals (Goods of place; Skill and tools); AGENTS.md, Deciding without Kim (7, 9, 16). Kim, 16
// Nov: the wear is the recurring sink, and the place is the bog. A farm's tools keep one condition (VB-762 adds the grade of the set's
// ironwork: the wear and the tools' share of the rate each take its multiplier here, wearOf and shareOf). VB-364 the bloomery as a
// facility (smelting skill is rate only, Kim 16 Nov: the bloom is a material, so the yield stays one); VB-121 the winter crafts (the
// mending's ceiling without iron); VB-743 the whetstone's multiplier on the wear. The winter crafts (VB-121): mending is
// craft work (type crafts) up to a wooden ceiling without iron and to whole with it, on any day (VB-2241); fence poles
// cut in the village's wood in winter, used by the mending of a fence.

// @tunable TOOLS: a household's tools (VB-701; Proposed, the numbers of VB-121's plan, no source but the reckoning here, for the tuning
// run). kinds: the job kinds the tools wear at and speed (ploughing and breaking ground, reaping, felling for a plot, firewood and timber:
// the plough's share, the spade, the sickle and the axe; VB-121 adds the scythe's mowing, the harvest work done with an iron
// edge: sowing and hauling are done by hand and basket, and wear nothing); wear: the condition an
// hour of that work takes (a tenth in 100 hours, about a farm's year of it: docs/tuning.md); share: the part of a hand's rate at that
// work its tools give, by their condition (at 0 the work
// goes at 1 - share: a wooden spade still digs); mend: the condition a mending restores; mendHours: its hours, by one hand in the house;
// mendIron: the blooms a mending takes for its part above `wooden` (half a bloom mends the set from the wooden ceiling to whole);
// wooden: the ceiling without iron (VB-121; Kim, 11 Nov: wooden spades and ards, mended from the household's own wood);
// forgeHours, forgeIron: a forging of the set's ironwork anew (VB-762; Proposed): a smith's hours at home and the blooms it takes;
// scrap: the blooms of iron the old ironwork gives back to the store when a set still above the wooden ceiling is forged anew.
const TOOLS = {
  kinds: ['plow', 'break', 'reap', 'fell', 'wood', 'timber', 'mow'],
  wear: 0.001,
  share: 0.15,
  mend: 0.1,
  mendHours: 4,
  mendIron: 0.1,
  wooden: 0.5,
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
// loads of ore a bloom takes are its kind's (sim/goods ORE richness: bog ore 4, rock iron ore 3, VB-736; oreLoads); wood, the loads of
// firewood burnt (charcoal and the pit's fire); hours, the work by all hands at it; hands, how many may work it, any day of
// the year (Kim, 22 Dec 2026); urgency: a side craft's (MATCH.urgency's scale), as digging's, tar's and
// salt's; reserve, the blooms a household that smelts keeps beyond its own need and its orders, for whoever comes to buy (at its door, a
// trading party; Kim, 23 Dec 2026: "make sure there is a reserve"; 5, Kim, 23 Dec 2026).
const IRON = { wood: 6, hours: 10, hands: 2, urgency: 0.5, reserve: 5 };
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
  IRON_ORES.some((k) => Stores.heldOf(hh, 'ore/' + k) > 0) ||
  (hh.digAt !== undefined && (hh.digAt['ore/bog'] >= 0 || hh.digAt['ore/iron'] >= 0));
// @tunable BLOOM: the bloomery (VB-364; Proposed, slice 6's plan, VB-185): a small furnace of stone lined with clay, raised at the
// household's house (within the plan's 3 steps: at the farmstead, so the ore, the wood and the bloom never leave its stores' place) in one
// stage of `hours` taking `stone` and `clay` loads; wear: the condition it loses a year (a furnace relined every few years), upkeep: the
// hours to mend it from nothing (both Proposed, no source: for the tuning run).
// gather (Proposed, 12 Dec 2026, thread "Investigate how future ideas work together"): whether a household that holds a bloom's ore,
// wants iron and lacks only the stone of a bloomery gathers it (its building step stays open for the load, as for a quern's; sim/building
// bloomStone); without it, ore sits beside a farm whose heap holds no stone (a house already on stone gathers none).
const BLOOM = { hours: 20, stone: 4, clay: 2, wear: 0.1, upkeep: 10, gather: true };
// ---- the bloomery (VB-364): a farm's facility (sim/facilityrecords, `farm`), where its household smelts ----
// A farm's own, as its barn and byre are (VB-1911): it goes with the farm to whoever holds it next, and one a farm.
Records.declareFacility('furnace/bloomery', {
  name: 'bloomery',
  farm: true,
  may: () => null,
  stages: [{ hours: BLOOM.hours, loads: { stone: BLOOM.stone, clay: BLOOM.clay }, name: 'building the bloomery' }],
  can: ['smelt'],
  wear: BLOOM.wear,
  upkeep: BLOOM.upkeep,
});
const freeOf = (st: State, hh: Household, good: string) => Stores.heldOf(hh, good) - Stores.reserved(st, hh, good);
// Why household hh, holding farm f, may not begin its bloomery now, or null: the farm has none standing, the household none under way,
// and its stores hold the stone and the clay free (a half-built one is taken up again for what its stage still takes, the same loads).
function bloomWhy(st: State, hh: Household, f: Farmstead) {
  if (Records.standing(st, f, 'furnace/bloomery')) return `${f.name} has a bloomery`;
  if (Projects.underWay(st, hh.id, 'furnace/bloomery')) return 'the household has a bloomery under way';
  return bloomLacks(st, hh);
}
// What household hh's free stores lack of the makings of a workshop, in words ("3 more loads of stone and 1 more bloom of iron"), or null for nothing:
// `takes` each good's words and the units needed free. A part of a unit short counts as one.
function lacking(st: State, hh: Household, takes: [good: string, one: string, many: string, n: number][]) {
  const short = takes
    .map(([good, one, many, n]) => {
      const k = Math.ceil(n - freeOf(st, hh, good) - 1e-9);
      return k > 0 ? `${k} more ${k === 1 ? one : many}` : '';
    })
    .filter(Boolean);
  return short.length ? short.join(' and ') : null;
}
const bloomLacks = (st: State, hh: Household) => {
  const short = lacking(st, hh, [
    ['stone', 'load of stone', 'loads of stone', BLOOM.stone],
    ['clay', 'load of clay', 'loads of clay', BLOOM.clay],
  ]);
  return short && `a bloomery needs ${short}`;
};
// The bloomery, a making begun through the verb project (sim/makings): a small construction at the house, beside any other project.
declareMaking('furnace/bloomery', {
  small: true,
  why: bloomWhy,
  begin: (st: State, hh: Household, f: Farmstead) => Records.stepsOn(st, 'furnace/bloomery', f),
  made: (st: State, hh: Household, f: Farmstead, plan) => Records.foundOn(st, 'furnace/bloomery', f, plan),
});
// ---- the smithy (Kim, 21 Dec 2026: the smithy is an investment; farms keep capped home patching; any head with the means may build
// one) ----
// @tunable SMITHY (Proposed, 21 Dec 2026, no source but the reckoning in docs/mocks/farmer-trader/iron.md: for the tuning run): a forge
// hearth of stone under a roof at the house (Kim, 22 Dec 2026: no clay, which places far from it cannot get; VB-2231), raised in one
//   stage of `hours` taking `stone` loads and `iron`
// blooms (the anvil, the tongs and the hammers: what makes it an investment, and places it where iron is at hand); wear, upkeep: as a
// bloomery's, slower; patch: the condition a household mends its tools to at its own hearth, with iron but no forge; waste: the factor
// on the iron such patching takes (a cold mend wastes iron); reach: the walking steps within which a household takes its tools to
// another's forge (sim/woodsale BUY.reach: a day's walk, read as SMITHY.reach / SPEED hours over land) and within which no second
// smithy is begun; fee: the customary rations of grain for a mending at another's forge (its charcoal and its anvil), the opening ask;
// share: how far the price of a mending settles from the fee's worth of an hour toward the food an hour of land work brings (design 09,
// Made goods and mending by the hour: between the two worths of an hour; halfway as a hired hand's project wage, VB-2220, Proposed);
// full: the hours a year a smith spares for others' mending, beyond which a second smithy may be begun in its reach (VB-2220,
// Proposed: the craft-market model's 600, some 75 households); rivals: how many heads of the neighbours going to the same forge (or to
// none) may want a smithy at once, the best smiths first (22 Dec 2026, Proposed: one alone rarely had the bloom, each kept tools short).
const SMITHY = {
  hours: 40,
  stone: 4,
  iron: 1,
  wear: 0.05,
  upkeep: 20,
  patch: 0.7,
  waste: 1.5,
  reach: 27,
  fee: 2,
  share: 0.5,
  full: 600,
  rivals: 3,
};
// A farm's own, as its bloomery is: it goes with the farm to whoever holds it next, and one a farm.
Records.declareFacility('smithy', {
  name: 'smithy',
  farm: true,
  may: () => null,
  stages: [
    {
      hours: SMITHY.hours,
      loads: { stone: SMITHY.stone, 'metal/iron': SMITHY.iron },
      name: 'building the smithy',
    },
  ],
  can: ['forge'],
  wear: SMITHY.wear,
  upkeep: SMITHY.upkeep,
});
// The walking hours over land between farms f and g (sim/villagehours, between their villages; Infinity with no land route), at
// least the walk between the houses as the crow flies (21 Dec 2026: a reach by hex steps sent parties over water).
function walkHours(st: State, f: Farmstead, g: Farmstead) {
  const h =
    Number.isInteger(f.village) && Number.isInteger(g.village)
      ? hoursBetween(st, f.village, g.village, 'land')
      : Infinity;
  return Math.max(h, hexSteps(st.w, f.house, g.house) / SPEED);
}
// The price of a mending at another's forge, in rations: its hours at a rate between the fee's (the opening ask) and the food an hour of
// land work brings, SMITHY.share of the way (design 09: between the two worths of an hour; VB-2220).
function mendPrice() {
  return TOOLS.mendHours * smithRate();
}
// A smith's rate an hour for another's work: SMITHY.share of the way from the fee's rate (its rations over a mending's hours) to the food
// an hour of land work brings.
function smithRate() {
  const lo = SMITHY.fee / TOOLS.mendHours;
  return lo + SMITHY.share * Math.max(0, landRate() - lo);
}
// The price of a forging of the set anew at another's forge, in rations: its hours (TOOLS.forgeHours) at the smith's rate, as a mending's
// (VB-2220: mending and forging both paid; the client brings the iron).
const forgePrice = () => TOOLS.forgeHours * smithRate();
// Household hh owes the smith's household of forge g n rations for its work, always paid in full (Kim, 24 Dec 2026; VB-2240): in grain, on
// credit and with goodwill (sim/credit, a subscriber: paying is a layer above the forge).
function paySmith(st: State, hh: Household, g: Farmstead, n: number) {
  if (g.household === null || g.household === hh.id) return;
  emit(st, 'workDone', { maker: st.households[g.household], client: hh, price: n });
}
// What a mending at forge g costs household hh of farm f, in rations a sound mending's worth: the price and the walk there and back at
// land work's rate, over what the forge's smith's work is worth against a sound one (sim/workmanship expectedWorth: a better smith's
// work lasts longer); Infinity at a forge with no smith. Its own forge costs nothing.
function forgeCost(st: State, f: Farmstead, g: Farmstead, walk: number) {
  if (g === f) return 0;
  const smith = g.household === null ? null : smithOf(st, st.households[g.household]);
  if (smith === null) return Infinity;
  return (mendPrice() + 2 * walk * landRate()) / Workmanship.expectedWorth(st, smith, 'smithing');
}
// The farm whose forge household hh works its tools at: its own farm's smithy, else of the smithies within SMITHY.reach / SPEED hours'
// walk over land of its house, the one whose mending costs it least by the smith's work, the price and the walk (forgeCost; VB-2220:
// chosen by value, not as the nearest), the nearest of equals; null for none (it patches at its own hearth). Kept for the game day: read
// at a mending and each morning's posting (sim/facilityrecords: the farms walked here are the island's few smithies).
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
      w = walkHours(st, f, g);
    if (w > SMITHY.reach / SPEED + 1e-9) continue;
    const c = forgeCost(st, f, g, w);
    if (c < bestC - 1e-9 || (c < bestC + 1e-9 && w < bestW))
      ((best = c < Infinity ? g : best), (bestC = c), (bestW = w));
  }
  return best;
}
// The households whose tools the smith's household hh works at the smithy of its farm f: those within SMITHY.reach whose forge it is
// (forgeOf), itself not among them; none where no smithy stands on f. Walks the island's households, only for a farm with a smithy.
function clientsOf(st: State, hh: Household, f: Farmstead): Household[] {
  if (f.household !== hh.id || !Records.standing(st, f, 'smithy')) return [];
  const out: Household[] = [];
  for (const id of st.liveHouseholds || []) {
    const o = st.households[id];
    if (o === hh || o.dissolved || o.farmstead === null) continue;
    if (hexSteps(st.w, f.house, st.farmsteads[o.farmstead].house) <= SMITHY.reach && forgeOf(st, o) === f) out.push(o);
  }
  return out;
}
// The household whose tools job j works: its client's (a smith's work for another household), else its own; null for a client gone.
const clientOf = (st: State, j: Job, hh: Household) => {
  if (!j || j.client === undefined) return hh;
  const o = st.households[j.client];
  return o && !o.dissolved ? o : null;
};
// Who does job j at a forge: for a client, the smith its head chose the forge for (smithOf; Kim, 23 Dec 2026: the best smith does the
// clients' work); null, any of the household, for its own.
const smithAt = (st: State, j: Partial<Job>) =>
  j.client === undefined || !j.owner ? null : smithOf(st, st.households[j.owner.id]);
// Why household hh, holding farm f, may not begin a smithy now, or null: none standing on its farm, none under way, and the stone
// and the iron free in its stores (the iron beyond its own mending's). Whether it wants one is smithyWanted's.
function smithyWhy(st: State, hh: Household, f: Farmstead) {
  if (Records.standing(st, f, 'smithy')) return `${f.name} has a smithy`;
  if (Projects.underWay(st, hh.id, 'smithy')) return 'the household has a smithy under way';
  return smithyLacks(st, hh);
}
// (the anvil's iron beyond what the household's own mending takes)
const smithyLacks = (st: State, hh: Household) => {
  const short = lacking(st, hh, [
    ['stone', 'load of stone', 'loads of stone', SMITHY.stone],
    ['metal/iron', 'bloom of iron', 'blooms of iron', SMITHY.iron + mendingNeed(st, hh)],
  ]);
  return short && `a smithy needs ${short}`;
};
// The workshops of the smith's craft as the page reads them (page/ui2smith; VB-2242): for household hhId's farm, each making it has
// neither standing nor under way, with what it takes (good and number), its hours, and what is lacking to begin it now (null: nothing).
function workshopsView(st: State, hhId: number) {
  const hh = st.households[hhId],
    f = hh && !hh.dissolved && hh.farmstead !== null ? st.farmsteads[hh.farmstead] : null;
  if (!f || f.household !== hhId) return [];
  const none = (what: string) => !Records.standing(st, f, what) && !Projects.underWay(st, hhId, what);
  return [
    {
      what: 'smithy',
      hours: SMITHY.hours,
      takes: { stone: SMITHY.stone, 'metal/iron': SMITHY.iron } as Record<string, number>,
      lacks: smithyLacks(st, hh),
    },
    {
      what: 'furnace/bloomery',
      hours: BLOOM.hours,
      takes: { stone: BLOOM.stone, clay: BLOOM.clay } as Record<string, number>,
      lacks: bloomLacks(st, hh),
    },
  ].filter((x) => none(x.what));
}
// The hours a year the smith's household of farm f works for others: the mending its clients' year of wear takes (yearBlooms, a mending
// of TOOLS.mendHours a TOOLS.mendIron of iron). Kept for the game day with forgeOf's choices.
function forgeHours(st: State, f: Farmstead) {
  let h = 0;
  if (f.household !== null)
    for (const o of clientsOf(st, st.households[f.household], f))
      h += (yearBlooms(st, o) / TOOLS.mendIron) * TOOLS.mendHours;
  return h;
}
// What a year of mending costs household hh at forge g, in rations: its year's mendings at forgeCost; against its own smithy's year,
// its upkeep and its building spread over its life (1 / SMITHY.wear years), the hours at land work's rate and the bloom at custom's worth.
const mendingsOf = (st: State, hh: Household) => yearBlooms(st, hh) / TOOLS.mendIron;
const ownYear = () =>
  SMITHY.upkeep * landRate() +
  (SMITHY.hours * landRate() + SMITHY.iron * Norms.norm('worth', 'metal/iron')) * SMITHY.wear;
// Other reasons a head may want a smithy on its farm, beside its own tools (sim/copper: kettles asked that no smith serves), registered
// at load: each (st, hh, f) => whether it holds.
const WANTS: ((st: State, hh: Household, f: Farmstead) => boolean)[] = [];
function wantSmithy(fn: (st: State, hh: Household, f: Farmstead) => boolean) {
  Rules.atLoad();
  WANTS.push(fn);
}
// Whether household hh's smith is the one its neighbours would go to: of the households within SMITHY.reach steps of farm f that go to
// the same forge g (or to none) and have no smithy under way, its best hand at smithing is among the SMITHY.rivals most skilled (the
// lower id first of equals), so that a few heads, not each, keep a bloom for an anvil.
function firstSmith(st: State, hh: Household, f: Farmstead, g: Farmstead | null) {
  const skill = (o: Household) => {
    const id = smithOf(st, o);
    return id === null ? -1 : Workmanship.skillFor(st, id, 'smithing');
  };
  const mine = skill(hh);
  if (mine < 0) return false;
  let ahead = 0;
  for (const id of st.liveHouseholds || []) {
    const o = st.households[id];
    if (o === hh || o.dissolved || o.farmstead === null || o.holder === null) continue;
    if (hexSteps(st.w, f.house, st.farmsteads[o.farmstead].house) > SMITHY.reach || forgeOf(st, o) !== g) continue;
    if (Projects.underWay(st, o.id, 'smithy')) return false;
    const s = skill(o);
    if ((s > mine + 1e-9 || (Math.abs(s - mine) <= 1e-9 && o.id < hh.id)) && ++ahead >= SMITHY.rivals) return false;
  }
  return true;
}
// Why the head of household hh wants a smithy on its farm, or null (VB-2220): the head of its own farm with none standing or under way,
// and its own tools (iron pays it) with no forge in reach (its smith the first of its neighbours', firstSmith), its forge full
// (forgeHours beyond SMITHY.full) or dearer a year than a smithy of its own; or a reason another module registered (wantSmithy).
function smithyWantedNow(st: State, hh: Household): string | null {
  if (hh.dissolved || hh.farmstead === null || hh.holder === null) return null;
  const f = st.farmsteads[hh.farmstead];
  if (f.household !== hh.id || Records.standing(st, f, 'smithy') || Projects.underWay(st, hh.id, 'smithy')) return null;
  let why: string | null = null;
  const g = forgeOf(st, hh);
  if (ironPays(st, hh)) {
    if (!g) why = 'no forge within reach';
    else if (forgeHours(st, g) > SMITHY.full) why = `the smith at ${g.name} is full`;
    else if (mendingsOf(st, hh) * forgeCost(st, f, g, walkHours(st, f, g)) > ownYear())
      why = `the smith at ${g.name} is too dear`;
  }
  if (!why && WANTS.some((fn) => fn(st, hh, f))) why = 'others want what a smith makes';
  // one head of the neighbours that go to the same forge (or to none), not each (22 Dec 2026: every household with no forge kept a
  // bloom for an anvil, and their tools fell)
  return why && firstSmith(st, hh, f, g) ? why : null;
}
// @state household.smithyWant: why its head wants a smithy (smithyWantedNow), as reckoned at its planning day's review (stage 41), or
//   absent for none; written only here
// @notstock household.smithyWant: a reason's words, no quantity
// Why the head of household hh wants a smithy, as it reckoned at its last planning day (read by the iron's need, sim/copper, the page).
function smithyWanted(st: State, hh: Household): string | null {
  return hh.smithyWant ?? null;
}
// Whether household hh gathers stone for the smithy its head wants (sim/building wantsStone, as for a bloomery; VB-2230): once it holds the
// anvil's iron beyond its tools' mending, so that the tools come first, with less stone free than a smithy takes.
const smithyStone = (st: State, hh: Household) =>
  smithyWanted(st, hh) !== null &&
  freeIron(st, hh) >= SMITHY.iron + mendingNeed(st, hh) - 1e-9 &&
  freeOf(st, hh, 'stone') < SMITHY.stone;
declareMaking('smithy', {
  small: true,
  why: smithyWhy,
  begin: (st: State, hh: Household, f: Farmstead) => Records.stepsOn(st, 'smithy', f),
  made: (st: State, hh: Household, f: Farmstead, plan) => Records.foundOn(st, 'smithy', f, plan),
});
// The household's planning day: its head reckons whether it wants a smithy (smithyWantedNow, kept as household.smithyWant), and with the
// means free (smithyWhy) begins one (any head with the means: Kim, 21 Dec 2026).
VB.reviewStage({
  at: 41,
  owner: 'sim/ironwork',
  on: ['day'],
  note: 'a smithy begun where its head wants one and has the means',
  run: (st: State, d) => {
    if (d.plan.holder.type !== 'household') return;
    const hh = st.households[d.plan.holder.id];
    if (hh.dissolved || hh.farmstead === null || hh.holder === null) return;
    const f = st.farmsteads[hh.farmstead],
      why = smithyWantedNow(st, hh);
    if (why) hh.smithyWant = why;
    else hh.smithyWant = undefined;
    if (!why || freeIron(st, hh) < SMITHY.iron || !Projects.mayBegin(st, hh, 'smithy') || smithyWhy(st, hh, f)) return;
    issue(st, { actor: hh.holder, verb: 'project', target: hh.id, args: { what: 'smithy' }, source: 'pawn' });
  },
});
// The household's planning day (sim/plans' planReviewed, why 'day'): a household on a farm of its own with no bloomery, holding the ore
// of a bloom and wanting iron (its tools worn by half a mending, as the mending's own test, or a target above their need: the side
// craft's, VB-698), and the stone and the clay free, has its head begin one (the verb project).
const ironWanted = (st: State, hh: Household) =>
  wants(st, hh) &&
  (condition(hh) < 1 - TOOLS.mend / 2 || Targets.target(st, hh, 'metal/iron') > mendingNeed(st, hh) + 1e-9);
VB.reviewStage({
  at: 40,
  owner: 'sim/ironwork',
  on: ['day'],
  note: 'a bloomery begun where ore is held and iron wanted',
  run: (st: State, d) => {
    if (d.plan.holder.type !== 'household') return;
    const hh = st.households[d.plan.holder.id];
    if (hh.dissolved || hh.farmstead === null || hh.holder === null || smeltOre(hh) === null) return;
    const f = st.farmsteads[hh.farmstead];
    if (
      f.household !== hh.id ||
      !ironWanted(st, hh) ||
      !Projects.mayBegin(st, hh, 'furnace/bloomery') ||
      bloomWhy(st, hh, f)
    )
      return;
    issue(st, { actor: hh.holder, verb: 'project', target: hh.id, args: { what: 'furnace/bloomery' }, source: 'pawn' });
  },
});
// Whether household hh is to have a bloomery it has no means for yet: on a farm of its own with none standing or under way, holding the ore
// of a bloom and wanting iron (as its head's own test to begin one). It gathers the stone (BLOOM.gather, Proposed; sim/building
// wantsStone), and with no clay in its digging ground fetches the clay from up to a day's walk (sim/dig distantClay, VB-2233).
function bloomeryWanted(st: State, hh: Household) {
  if (!BLOOM.gather || hh.dissolved || hh.farmstead === null || smeltOre(hh) === null) return false;
  const f = st.farmsteads[hh.farmstead];
  return (
    f.household === hh.id &&
    !Records.standing(st, f, 'furnace/bloomery') &&
    !Projects.underWay(st, hh.id, 'furnace/bloomery') &&
    ironWanted(st, hh)
  );
}
const bloomStone = (st: State, hh: Household) => bloomeryWanted(st, hh) && freeOf(st, hh, 'stone') < BLOOM.stone;
distantClay((st: State, hh: Household) => (bloomeryWanted(st, hh) ? BLOOM.clay : 0));
const TOOLED = Object.freeze(Object.fromEntries(TOOLS.kinds.map((k) => [k, true])));
// @state household.tools: the condition of the household's tools, 0 (worn out: wood and stone) to 1 (sound), undefined for sound (a new
//   household's first set is its own, made of what its members brought); written only here
const condition = (hh: Household) => (hh.tools === undefined ? 1 : hh.tools);
// @state household.toolGrade (VB-762): the grade of the set's ironwork, an index into WORKMANSHIP.grades, drawn when a smith forges it;
//   absent for sound (a first set, wooden tools, an old save's); household.forged: the game day the set was last forged or a forging was
//   posted (at most one in a year's days); written only here
const gradeOf = (hh: Household) => (hh.toolGrade === undefined ? Workmanship.SOUND : hh.toolGrade);
// What an hour wears and the tools' share of the rate (Kim: a shoddy set "will break more easily, and can have a worse edge"): the
// hours that wear a tenth are times WORKMANSHIP.life of the set's grade, the share times WORKMANSHIP.work; the whetstone's factor on
// the wear (VB-743).
const wearOf = (st: State, hh: Household) =>
  (TOOLS.wear * Whet.wearFactor(st, hh)) / Workmanship.WORKMANSHIP.life[gradeOf(hh)];
const shareOf = (st: State, hh: Household) => TOOLS.share * Workmanship.WORKMANSHIP.work[gradeOf(hh)];
// The household a job's tools are of: its owner's, where a household owns it; null for a village's work (its common fields: the tools
// its households bring are not reckoned) and for any kind the tools do not touch.
const toolsOf = (st: State, j: Task) =>
  TOOLED[j.kind] && j.owner && j.owner.type === 'household' ? st.households[j.owner.id] : null;
// The factor on a hand's rate at job j (sim/work manning, sim/estimate): 1 - share + share × condition at a tooled kind, 1 otherwise.
// Allocates nothing.
function rate(st: State, j: Task) {
  const hh = toolsOf(st, j);
  if (!hh) return 1;
  const s = shareOf(st, hh);
  return 1 - s + s * condition(hh);
}
// `hours` of work done at job j (as sim/work reckons it: the hours of progress) wear its household's tools.
function wear(st: State, j: Job, hours: number) {
  const hh = toolsOf(st, j);
  if (!hh || !(hours > 0)) return;
  hh.tools = Math.max(0, condition(hh) - hours * wearOf(st, hh));
  const y = Math.floor(st.t / YEAR),
    T = hh.toolHours;
  if (!T) hh.toolHours = [y, hours, 0];
  else if (T[0] === y) T[1] += hours;
  else hh.toolHours = [y, hours, T[0] === y - 1 ? T[1] : 0];
}
// ---- the head's estimate of what sound tools are worth (Kim, 21 Dec 2026: a household head must be able to estimate how valuable tools
// are to the household, by mechanic or by custom; the mechanic, with custom's worth as the opening ask) ----
// @state household.toolHours: [game year, the hours of tooled work done in it so far, the hours of the year before]: what the head
//   reckons its coming year of tool work by; written only here
// @notstock household.toolHours: hours of work done, a tally the head reckons by, no quantity of a good
// The hours of tooled work the head expects of a year: last year's, or this year's so far where that is more (a new farm's first year).
const toolYear = (hh: Household) => (hh.toolHours ? Math.max(hh.toolHours[1], hh.toolHours[2]) : 0);
// The blooms the year's wear of household hh's tools takes, by the hours of tooled work its head expects (toolYear).
const yearBlooms = (st: State, hh: Household) => (toolYear(hh) * wearOf(st, hh) * TOOLS.mendIron) / TOOLS.mend;
// What a bloom is worth to household hh, in rations, by its head's reckoning: iron keeps the tools between whole and what the
// year's work wears off, no lower than a mending below whole, since they are mended as they wear (VB-2241), instead of at the wooden
// ceiling; the hours that saves of its year of tooled work (the tools' share of the rate, by the set's grade), at the food an hour
// of land work brings (sim/crops landRate: tooled work is the land's and the wood's), over the blooms the year's wear takes. A
// household with no year of tooled work to reckon by yet goes by custom: the bloom's customary worth.
function bloomWorth(st: State, hh: Household) {
  const H = toolYear(hh);
  if (!(H > 0)) return Norms.norm('worth', 'metal/iron');
  const worn = Math.min(H * wearOf(st, hh), TOOLS.mend),
    gain = Math.max(0, 1 - worn / 2 - TOOLS.wooden),
    blooms = (H * wearOf(st, hh) * TOOLS.mendIron) / TOOLS.mend;
  return (H * shareOf(st, hh) * gain * landRate()) / blooms;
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
  const forge = forgeOf(st, hh);
  return (
    (Math.max(0, (forge ? 1 : SMITHY.patch) - Math.max(condition(hh), TOOLS.wooden)) *
      TOOLS.mendIron *
      (forge ? 1 : SMITHY.waste)) /
    TOOLS.mend
  );
};
// The blooms the head means to hold: the mending's, where iron pays the household (ironPays); none where its tools earn less than a
// bloom costs.
// A head that wants a smithy keeps a bloom for its anvil besides (22 Dec 2026: 99% of the heads that might begin one held no bloom
// beyond their mending), smelted where it smelts, else asked for.
// Then what other iron goods take (alsoTakes: sim/ironpot's cooking pot, VB-2229), after the tools and the anvil.
type IronUse = { blooms: (st: State, hh: Household) => number; worth: (st: State, hh: Household) => number };
const USES: IronUse[] = [];
function alsoTakes(use: IronUse) {
  Rules.atLoad();
  USES.push(use);
}
const toolIron = (st: State, hh: Household) =>
  (ironPays(st, hh) ? mendingNeed(st, hh) : 0) + (smithyWanted(st, hh) ? SMITHY.iron : 0);
const ironNeed = (st: State, hh: Household) => USES.reduce((n, u) => n + u.blooms(st, hh), toolIron(st, hh));
// What the next bloom is worth to household hh: its tools' (bloomWorth) while they lack iron, then the best of the other uses that want it
const nextWorth = (st: State, hh: Household) =>
  USES.reduce(
    (w, u) => (ironOf(hh) >= toolIron(st, hh) && u.blooms(st, hh) > 0 ? Math.max(w, u.worth(st, hh)) : w),
    bloomWorth(st, hh),
  );
const wants = (st: State, hh: Household) => ironOf(hh) < Targets.target(st, hh, 'metal/iron');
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
  most: (st: State, hh: Household, f: Farmstead, spare: number) =>
    smelts(st, hh, f) ? Math.floor(spare / IRON.hours) : 0,
  held: (st: State, hh: Household) => ironOf(hh),
  // a household that smelts keeps IRON.reserve beyond its need for buyers (the need is still its own: the reserve is spare, sold at a door,
  // to a party, and smelted again)
  level: (st: State, hh: Household) => ironNeed(st, hh) + reserveOf(st, hh) + Targets.heldFor(st, hh, 'metal/iron'),
});
// Iron's need term (the rule sim/foodneed declares): what a household lacks of its target (by default its mending need) is worth what
// its head reckons a bloom saves it (bloomWorth: above custom's worth where its tools work many hours, so a village with no bog takes
// iron at the fair, at a door and as a gift); beyond the target it is a keeping good.
Rules.contribute({
  rule: 'need',
  source: 'sim/ironwork',
  key: 'metal/iron',
  label: 'Iron, for the tools and the pot',
  tunables: ['TOOLS.mendIron', 'TOOLS.mend', 'TOOLS.share', 'TOOLS.wear'],
  // the reserve kept for buyers is no lack of the household's own: what is short of it is worth nothing by need
  value: Targets.lackWorth('metal/iron', ironOf, nextWorth, reserveOf),
});
// Ore and free firewood (the pile less what a project holds back, sim/stores freeOf) enough for a smelting.
const canSmelt = (st: State, hh: Household) => smeltOre(hh) !== null && Stores.freeOf(st, hh, 'wood') >= IRON.wood;
// A smelting finished: the ore and the wood are taken and a bloom put in the store; none if either was used meanwhile.
function smelted(st: State, hh: Household) {
  const ore = smeltOre(hh);
  if (ore === null || !canSmelt(st, hh)) return 0;
  Stores.take(st, hh, 'ore/' + ore, oreLoads(ore), 'smelt');
  Stores.take(st, hh, 'wood', IRON.wood, 'smelt');
  return Stores.put(st, hh, 'metal/iron', 1, 'smelt');
}
// The condition the household's mending reaches: with iron for a mending, whole at a forge (forgeOf) and SMITHY.patch at its own hearth;
// else the wooden ceiling (VB-121).
const ceiling = (st: State, hh: Household) =>
  freeIron(st, hh) >= TOOLS.mendIron - 1e-9 ? (forgeOf(st, hh) ? 1 : SMITHY.patch) : TOOLS.wooden;
// A mending finished: the tools a tenth sounder, up to whole; what it mends above the wooden ceiling takes iron, a tenth of a bloom for
// a tenth, and goes only as far as the iron held. 1 if it mended anything, else 0.
// At a forge (forgeOf) the mending goes to whole; at the household's own hearth to SMITHY.patch, taking SMITHY.waste times the iron. A
// mending above the wooden ceiling at another farm's forge pays its household the price (mendPrice; paySmith).
function mended(st: State, hh: Household) {
  const c = condition(hh),
    forge = forgeOf(st, hh),
    top = forge ? 1 : SMITHY.patch,
    waste = forge ? 1 : SMITHY.waste,
    free = Math.max(0, Math.min(TOOLS.mend, TOOLS.wooden - c));
  let above = Math.max(0, Math.min(TOOLS.mend - free, top - c - free));
  const iron = (above * TOOLS.mendIron * waste) / TOOLS.mend;
  if (iron > 1e-12) {
    const got = Stores.take(st, hh, 'metal/iron', Math.min(freeIron(st, hh), iron), 'mendtools');
    above *= got / iron;
  } else above = 0;
  if (free + above <= 1e-12) return 0;
  hh.tools = Math.min(1, c + free + above);
  if (above > 1e-12 && forge) paySmith(st, hh, forge, mendPrice());
  return 1;
}
// ---- forging the set anew (VB-762) ----
// The household's best smith, of its members who may work: its most skilled at smithing (sim/workmanship maker), or null.
function smithOf(st: State, hh: Household) {
  const ids = hh.members.filter(
    (id) => st.pawns[id].alive && !st.pawns[id].retired && atLeast(st, st.pawns[id], 'youth'),
  );
  return ids.length ? Workmanship.maker(st, ids, 'smithing') : null;
}
const today = (st: State) => Math.floor(st.t / DAY);
// Whether household hh forges its set anew (on any day, at most once in a year's days, VB-2241; the iron held for it): its ironwork gone
// (worn below the wooden ceiling), or its head's estimate (principle "The future is someone's estimate") that its best smith's work is
// worth more than the set it has (sim/workmanship expectedWorth against custom's worth of the set's grade) with iron to spare beyond the
// mending.
function forgeWanted(st: State, hh: Household) {
  if (hh.forged !== undefined && today(st) - hh.forged < YEAR / DAY) return false;
  if (!forgeOf(st, hh)) return false; // a set is forged at a forge, never at the hearth (Kim, 21 Dec 2026)
  const iron = freeIron(st, hh);
  if (iron < TOOLS.forgeIron - 1e-9) return false;
  if (condition(hh) < TOOLS.wooden) return true;
  const smith = smithFor(st, hh);
  return (
    smith !== null &&
    iron >= TOOLS.forgeIron + mendingNeed(st, hh) - 1e-9 &&
    (Workmanship.expectedWorth(st, smith, 'smithing') > Norms.norm('workmanship', gradeOf(hh)) || forShow(st, hh))
  );
}
// ---- good tools, for a little standing (VB-2221) ----
// The smith whose forging household hh would get, or null
function smithFor(st: State, hh: Household) {
  const forge = forgeOf(st, hh);
  return forge && forge.household !== null ? smithOf(st, st.households[forge.household]) : null;
}
// What a set forged anew is worth to a well-off head for show, in rations: the standing of good tools (sim/finery), by the chance that its
// smith's work turns out good; 0 with good tools already
function showWorth(st: State, hh: Household) {
  if (gradeOf(hh) >= Finery.FINERY.grade || hh.holder === null || !Finery.wellOff(st, hh)) return 0;
  const smith = smithFor(st, hh);
  if (smith === null) return 0;
  const good = Workmanship.meanAt(Workmanship.skillFor(st, smith, 'smithing'), (g) =>
    g >= Finery.FINERY.grade ? 1 : 0,
  );
  return good * Finery.worthTo(st, hh, st.pawns[hh.holder], 'tools');
}
const forShow = (st: State, hh: Household) =>
  showWorth(st, hh) > TOOLS.forgeIron * Norms.norm('worth', 'metal/iron')! + forgePrice();
Finery.fine({
  id: 'tools',
  label: 'Good tools',
  of: (st, hh) => (gradeOf(hh) >= Finery.FINERY.grade && condition(hh) > TOOLS.wooden ? Finery.FINERY.standing : 0),
});
alsoTakes({
  blooms: (st: State, hh: Household) => (forShow(st, hh) ? TOOLS.forgeIron : 0),
  worth: (st: State, hh: Household) => showWorth(st, hh) / TOOLS.forgeIron,
});
// A forging finished by pawn `by`: the iron taken, the set whole, its grade drawn by the smith's skill (sim/workmanship draw); the old
// ironwork, where any is left above the wooden ceiling, back in the store as scrap. 1 if forged, else 0 (the iron used meanwhile).
function forged(st: State, hh: Household, by: number) {
  if (freeIron(st, hh) < TOOLS.forgeIron - 1e-9) return 0;
  const old = condition(hh) > TOOLS.wooden;
  Stores.take(st, hh, 'metal/iron', TOOLS.forgeIron, 'forge');
  if (old) Stores.put(st, hh, 'metal/iron', TOOLS.scrap, 'forge');
  hh.tools = 1;
  hh.toolGrade = Workmanship.draw(st, by, 'smithing');
  hh.forged = today(st);
  const forge = forgeOf(st, hh);
  if (forge) paySmith(st, hh, forge, forgePrice()); // at another's forge, the price of the work (VB-2220)
  return 1;
}
// Worn by more than half a mending below its ceiling, on any day of the year (Kim, 24 Dec 2026: a farmer mends in winter since the
// fields leave no other time, by the work's ordinary value and no rule; VB-2241).
const needsMending = (st: State, hh: Household) => condition(hh) < ceiling(st, hh) - TOOLS.mend / 2;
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
      needs: ['ore', 'firewood', 'bloomery'],
      gives: ['iron'],
      anim: 'mallet',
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
      // and the wood for a bloom
      available: (st: State, hh: Household, f: Farmstead, c: Cal, post) => {
        if (wants(st, hh) && canSmelt(st, hh) && Records.standing(st, f, 'furnace/bloomery'))
          post(`smelt:h${hh.id}`, f.house, { farm: f });
      },
    },
    value: {
      urgency: () => IRON.urgency,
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
      hours: TOOLS.mendHours,
      hands: 1,
      type: 'crafts',
      craft: 'smithing',
      who: smithAt,
    },
    find: {
      // while the tools are worn by more than half a mending below their ceiling (whole with iron, else wooden)
      available: (st: State, hh: Household, f: Farmstead, c: Cal, post) => {
        // its own: at its own hearth or its own forge, and in wood up to the ceiling; a mending with iron at another's forge is the
        // smith's work (Kim, 21 Dec 2026: the smith does the work), posted by the smith's household below
        if (needsMending(st, hh)) {
          const forge = condition(hh) >= TOOLS.wooden - 1e-9 ? forgeOf(st, hh) : null;
          if (!forge || forge.household === hh.id) {
            const k = Whet.mendFactor(st, hh); // a grindstone shortens the mending (VB-743)
            post(`mendtools:h${hh.id}`, f.house, k === 1 ? { farm: f } : { farm: f, hours: TOOLS.mendHours * k });
          }
        }
        // the smith's household: the mendings of the households that bring their tools to its forge
        for (const o of clientsOf(st, hh, f))
          if (needsMending(st, o) && condition(o) >= TOOLS.wooden - 1e-9)
            post(`mendtools:h${hh.id}:for${o.id}`, f.house, { farm: f, client: o.id });
      },
    },
    value: {
      urgency: () => IRON.urgency,
    },
    ends: {
      done: (st: State, j: Job, hh: Household) => {
        const who = clientOf(st, j, hh);
        if (who) mended(st, who);
      },
    },
  }),
  // VB-762: the set's ironwork forged anew by the household's smith (the grade drawn by its skill)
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
      hours: TOOLS.forgeHours,
      hands: 1,
      type: 'crafts',
      craft: 'smithing',
      who: smithAt,
    },
    find: {
      // at most once a year (forgeWanted: the day the set was forged)
      available: (st: State, hh: Household, f: Farmstead, c: Cal, post) => {
        const forge = forgeOf(st, hh);
        if (forge && forge.household === hh.id && forgeWanted(st, hh)) post(`forge:h${hh.id}`, f.house, { farm: f });
        // the smith's household forges the sets of the households that bring their iron to its forge
        for (const o of clientsOf(st, hh, f))
          if (forgeWanted(st, o)) post(`forge:h${hh.id}:for${o.id}`, f.house, { farm: f, client: o.id });
      },
    },
    value: {
      urgency: () => IRON.urgency,
    },
    ends: {
      done: (st: State, j: Job, hh: Household, c: Cal, by: number) => {
        const who = clientOf(st, j, hh);
        if (who) forged(st, who, by);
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
        a.load = t >= 0 && st.w.trees[t] > 0 ? POLES.n : 0;
        if (a.load) M_sim_forest.fellTree(st, t);
      },
    },
  }),
};
// carried home from the wood (sim/methods trip): the poles into the store
M_sim_methods.trip(KINDS.poles, 'poles', {
  look: 'logs',
  words: 'Carrying fence poles home',
  deliver: (st: State, j: Job, hh: Household, f: Farmstead, a: Agent) => {
    const load = a.load || 0;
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
const X_PAGE = ['workshopsView'] as const;
export {
  X_PAGE as PAGE,
  workshopsView,
  TOOLS,
  IRON,
  oreLoads,
  smeltOre,
  BLOOM,
  SMITHY,
  forgeOf,
  mendPrice,
  forgePrice,
  forgeCost,
  walkHours,
  clientsOf,
  clientOf,
  smithyWhy,
  smithyWanted,
  smithyStone,
  bloomeryWanted,
  bloomStone,
  smithyWantedNow,
  wantSmithy,
  alsoTakes,
  paySmith,
  smithRate,
  smithOf,
  forgeHours,
  POLES,
  condition,
  wearOf,
  ceiling,
  rate,
  wear,
  wants,
  mendingNeed,
  bloomWorth,
  yearBlooms,
  ironPays,
  toolYear,
  smelted,
  mended,
  takePole,
  homePole,
  mendTo,
};

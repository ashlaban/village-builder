// @sys sim/hunger [material]: feeding households, the daily hearth and the effects of food and shelter on pawns' health
import type { Field, Household, State, Job, Pawn, Store, Village } from '../types.ts';
import type { DealCtx } from './exchange.ts';
import { cal, HUNGER, HEALTH, ILLNESS, HERD, HELP, DAY, YEAR, YEAR_DAYS, PEAT, BUILD, GATHERING } from './rules.ts';
import { CROPS, coursesOf, farmCourses } from './crops.ts';
import { fireOf, hearthTile, burnInSeason } from './house.ts';
import { fireToday, fireSeason, fireUse } from './climate.ts';
import * as Rules from './registry.ts';
import { emit } from './events.ts';
import { targetOf } from './steps.ts';
import { age, farmPractice, frailOf, hungerLoss, keeps, untendedLoss } from './records.ts';
import { hungryDay, act } from './traits.ts';
import { owedBy, tiredHealth } from './sleep.ts';
import { takeFood } from './larder.ts';
import { need as needOf, isMade } from './targets.ts';
import { stalled } from './herds.ts';
import * as Stores from './stores.ts';
import * as Pot from './pot.ts';
import * as Water from './water.ts';
import { FRESH } from '../world/water.ts';
import * as Dress from './dress.ts';
import * as Pottery from './pottery.ts';
import * as Crockery from './crockery.ts';
import * as Storehouse from './storehouse.ts';
import * as Living from './living.ts';
import { isOpen, shareSown } from './landyear.ts';
import { atLeast, rationOf } from './ages.ts';
// The data of the events this module emits (sim/events), declared beside their emits (a field's type is the subscribers' contract).
declare module './events.ts' {
  interface EventData {
    health: {
      pawn: number;
      before: number;
      after: number;
      hungerLevel: number;
      hunger: number;
      cold: number;
      untended: number;
      damp: number;
      ill: number;
      tired: number;
      lives: number;
      rest: number;
    };
    keepShort: { pawn: number; household: number };
  }
}
// The pawn fields this module owns, declared beside their code (the shared record is src/types.ts's Pawn; TypeScript merges them).
declare module '../types.ts' {
  interface Pawn {
    hunger: number;
    hungerLog: number[];
    health: number;
    soaked?: number;
  }
}
// The household fields this module owns, declared beside their code (the shared record is src/types.ts's Household; TypeScript merges them).
declare module '../types.ts' {
  interface Household {
    hungryDays: number;
    hunger: number;
    cold: number;
    coldLog: number[];
  }
}
// @state household.cold, coldLog: written here

// The seed kept for a field: the standing plan's target (from its culture's template, sim/plans; VB-252), the crop's seed (barley's) before it has one.
function seedPer(st: State, hh: Household) {
  const plan = st.plans && st.plans.households.get(hh.id);
  const S = targetOf(plan, 'seed');
  return S ? S.level : CROPS.barley.seed;
}
// The seed the household's fields not yet sown this year need: the standing plan's reservation of grain (sim/plans reserves it at each
// review; sim/stores counts it with this rule when it is read, so a field sown since counts at once); a land project holds back its new
// field's seed itself (sim/projects, VB-123). Only the day's meal reaches below the seed, and only when the day would otherwise fall short
// (feedHousehold; Kim, 10 November: the hungry household eats its seed). By crop (VB-347, VB-350): the fields its rotation sows with it
// next (sownNext: a fallow field's next sown course); without one, every field to be sown. A field's seed is the plan's for barley
// (seedPer), the crop's own for another. And a crop of the farm's rotation that no field bears or sows next (between its harvest and
// its field's turn: two fields in three courses) keeps a field's seed, so that it is lost only by hunger (design.md, Seed, What is
// eaten first). A village's (VB-100): its common fields', a crop's seed each.
function seedNeed(st: State, hh: Store, crop: string | undefined) {
  const village = !('farmstead' in hh),
    fields = village ? hh.commonFields || [] : st.farmsteads[hh.farmstead].fields;
  let barley = 0,
    other = 0;
  for (const fd of fields) {
    if (!isOpen(fd)) continue;
    const k = sownNext(fd);
    if (k === null || (crop !== undefined && k !== crop)) continue;
    const left = 1 - shareSown(fd); // of a field being sown, the patches still to sow
    if (k === 'barley') barley += left;
    else other += (CROPS[k].seed ?? 0) * left;
  }
  const R = !village && fields.length ? farmCourses(fields) : null;
  if (R && R.length > 1)
    for (let i = 0; i < R.length; i++) {
      const k = R[i];
      if (!((CROPS[k].seed ?? 0) > 0) || (crop !== undefined && k !== crop) || R.indexOf(k) !== i || kept(fields, k))
        continue;
      if (k === 'barley') barley++;
      else other += CROPS[k].seed ?? 0;
    }
  const keeps = village ? null : st.farmsteads[hh.farmstead].keeps; // crops the farm holds a field's seed of, not sown (VB-353)
  if (keeps)
    for (const k of keeps)
      if ((crop === undefined || k === crop) && !(R && R.includes(k)) && !kept(fields, k)) other += CROPS[k].seed ?? 0;
  return (barley ? barley * (village ? CROPS.barley.seed : seedPer(st, hh)) : 0) + other;
}
// Does a field bear crop k now, or sow it next?
function kept(fields: Field[], k: string) {
  for (const fd of fields) {
    if (isOpen(fd) ? sownNext(fd) === k : fd.crop === k) return true;
  }
  return false;
}
// The crop a field is sown with next (VB-350): its course's, or after a fallow course the next sown course of its rotation; null for none.
function sownNext(fd: Field) {
  if ((CROPS[fd.crop].seed ?? 0) > 0) return fd.crop;
  const R = fd.rotation === undefined ? null : coursesOf(fd);
  if (!R) return null;
  for (let i = 1; i <= R.length; i++) {
    const k = R[(fd.step + i) % R.length];
    if ((CROPS[k].seed ?? 0) > 0) return k;
  }
  return null;
}
Stores.follow('seed', seedNeed);
const { reserved, grainOf } = Stores;
// The grain held back as seed, as the Sim API has read it (the page); the simulation reads reserved(st, hh, 'grain').
const seedReserve = (st: State, hh: Household) => reserved(st, hh, 'grain');
// The seed lent for the sowing (household.seedLent, sim/loans; VB-1973) the meal keeps of `held`, the seed household hh holds now:
// what was lent and not sown, until its window closes
const seedKept = (st: State, hh: Household, held: number) =>
  hh.seedLent && st.t < hh.seedLent.until ? Math.max(0, Math.min(hh.seedLent.lent - hh.seedLent.sown, held)) : 0;
// A seed loan is lent in whole sacks, so it may pass the seed the fields need: what it passes by is held back too (Stores.holdBack), so
// the meal does not eat it as grain above the reserve (found 20 Dec 2026, a household whose seed need was its whole short).
Stores.holdBack((st, hh) => {
  const kept = seedKept(st, hh, Infinity);
  return kept > 0 ? Math.max(0, kept - seedNeed(st, hh, undefined)) : 0;
});
// What the household's living members eat in a day, in rations.
function dailyNeed(st: State, hh: Household) {
  let s = 0; // a loop, not map, filter and reduce: the job review asks it every hour from 14:00 for every household (VB-227)
  for (const id of hh.members) {
    const p = st.pawns[id];
    if (p.died === null) s += rationOf(st, p);
  }
  return s;
}
// The floor (VB-182): the seed reserve and HELP.floorDays of the household's need; no deal takes a household below it.
const floorOf = (st: State, hh: Household) => reserved(st, hh, 'grain') + HELP.floorDays * dailyNeed(st, hh);
// Grain in the household's store that is one member's own (a wife's morning gift: sim/terms): the household may eat it, and is no poorer
// for it, but gives, sells and pays nothing with it. Code, never saved.
const OWN: Array<(st: State, hh: Household) => number> = [];
function setApart(count: (typeof OWN)[number]) {
  OWN.push(count);
}
const apart = (st: State, hh: Household) => OWN.reduce((n, count) => n + count(st, hh), 0);
// The grain household hh parts with to nobody: its floor, and what is a member's own
const keptOf = (st: State, hh: Household) => floorOf(st, hh) + apart(st, hh);
// death.hazard's hunger and frailty terms (the rule is declared in sim/deaths, which loads later)
Rules.contribute({
  rule: 'death.hazard',
  source: 'sim/hunger',
  key: 'hunger',
  label: 'Hunger',
  cause: 'hunger',
  range: [1, 2.5],
  tunables: ['HUNGER.k'],
  value: (st: State, p: Pawn) => 1 + HUNGER.k(Math.floor((st.t - p.born) / YEAR)) * p.hunger,
});
Rules.contribute({
  rule: 'death.hazard',
  source: 'sim/hunger',
  key: 'frailty',
  label: 'Poor health',
  cause: 'hunger',
  range: [1, 3],
  tunables: ['HEALTH.riskBelow', 'HEALTH.riskSlope'],
  value: (st: State, p: Pawn) =>
    p.health < HEALTH.riskBelow ? 1 + (HEALTH.riskBelow - p.health) / HEALTH.riskSlope : 1,
});
// the level a pawn's health heals to (sim/living), by the house's cold
Living.lacks('cold', 'A cold house', ['cold'], (_st, { hh }) => Living.LIVING.cold * hh.cold);
// allowance's first term: the giving household's grain above its floor (sim/relations, VB-216)
Rules.contribute({
  rule: 'allowance',
  source: 'sim/hunger',
  key: 'slack',
  label: 'Grain above the floor',
  tunables: ['HELP.floorDays'],
  value: (st: State, c: DealCtx) => {
    if (c.from === null) throw new Error('allowance without a giving household');
    return Math.max(0, grainOf(c.from) - keptOf(st, c.from));
  },
});
// The groups a short meal is served in, one after the other, by the household's feedOrder: its children or its workers first and then
// the rest, or everyone together. mem: its living members, as pawns.
// Who is served with the first at a short meal besides the feed order's first: a retired member for whom the rule `meal.first` is above
// 0, its terms contributed by the modules whose rules they are (sim/enforcement: a keep a hearing ordered given, VB-1315)
Rules.declare({ id: 'meal.first', owner: 'sim/hunger', combine: 'sum', base: () => 0 });
function feedGroups(st: State, hh: Household, mem: Pawn[]) {
  const order = st.cenv ? farmPractice(st, st.farmsteads[hh.farmstead]).feedOrder : 'equal';
  const worker = (p: Pawn) => {
    const a = age(st, p);
    return a >= 14 && a < 60 && !p.retired;
  };
  const by = order === 'children' ? (p: Pawn) => !atLeast(st, p, 'youth') : order === 'workers' ? worker : null,
    // a retired member whose keep a hearing ordered given is served with the first (VB-1315, contributed by sim/enforcement)
    first = by && ((p: Pawn) => by(p) || (p.retired && Rules.value(st, 'meal.first', p) > 0));
  return first ? [mem.filter(first), mem.filter((p: Pawn) => !first(p))] : [mem];
}
// The members a short meal reaches last, as pawn ids: the feed order's last group with anyone in it. Reads only.
function servedLast(st: State, hh: Household) {
  const groups = feedGroups(
    st,
    hh,
    hh.members.map((id) => st.pawns[id]).filter((p) => p.died === null),
  ).filter((g) => g.length);
  return groups.length ? groups[groups.length - 1].map((p: Pawn) => p.id) : [];
}
// Feeds a household for the day: larder food about to spoil first, then meals (VB-119: people eat meals), and with no meals fresh food
// eaten uncooked (FOODS raw), then flour (VB-009) and grain above the seed reserve eaten uncooked (a ration of either feeds
// ECON.uncooked, VB-327), then the
// rest of the larder, then, as the last step and for what the day lacks, the seed below the reserve (VB-282; the fields it cannot sow go
// unsown), uncooked too; when that is not enough, what there is goes by the household's feedOrder, in groups served one after the other.
// Amounts below are in rations of need; grain is taken at 1 / uncooked a ration. Given the day's season, the day's fire burns first
// (warmHouse), and its cold reaches each member's health; without it (a meal alone, as tests feed one) the day is warm.
// A pawn away from home (VB-287, VB-783: on the road or lodging; sim/journeys's agent.away) eats what it carries, not its household's meal.
// A pawn who ate at a feast in the last day (VB-458; sim/occasions writes pawn.feast) has had the day's meal: it is not fed again.
const feasted = (st: State, p: Pawn) => p.feast !== undefined && st.t - p.feast.t < DAY;
// The winter eats the stores put by for it (Kim, 14 Dec 2026): while the herds are in the byre, what household hh holds of each above
// the need still to come (sim/byre winterNeedOf, falling to nothing at the turn-out; the smoked meat has none, and goes first) is eaten
// first, up to the day's `total`; returns it.
const WINTER = ['smoked meat', 'salt meat', 'butter'];
function winterStores(st: State, hh: Household, total: number) {
  if (!stalled(cal(st.t))) return 0;
  let got = 0;
  for (const good of WINTER) {
    const held = Stores.heldOf(hh, good);
    if (!(held > 0) || got >= total) continue;
    const n = Math.min(total - got, held - (isMade(good) ? needOf(st, hh, good) : 0));
    if (n > 0) got += Stores.take(st, hh, good, n, 'meal');
  }
  return got;
}
// The meal takes up to `want` rations from household hh's larder: its lots within `soon` hours of spoiling, the soonest first (sim/larder
// takeFood), booked in the ledger by food (VB-683); with no limit (soon Infinity), then its counted foods (salted butter, sim/stores).
function larderMeal(st: State, hh: Household, want: number, soon: number) {
  let got = 0;
  if (hh.larder.length) {
    const by: Record<string, number> = {};
    got = takeFood(st, hh, want, soon, undefined, by);
    for (const k in by) Stores.record(st, hh, k, -by[k], 'meal');
  }
  if (soon === Infinity && got < want) got += Stores.takeCounted(st, hh, want - got, 'meal');
  return got;
}
// The seed household hh's meal takes, in rations, for what the day still lacks after all else (`spare`: its grain above the reserve): only
// near starving (Kim, 8 Dec), and never the seed lent for the sowing (VB-1973)
function seedDip(st: State, hh: Household, spare: number, lack: number, R: number) {
  const seed = (grainOf(hh) - spare - seedKept(st, hh, grainOf(hh) - spare)) / R;
  return lack > 1e-9 && seed > 0 && Pot.seedLast(st, hh) ? Math.min(lack, seed) : 0;
}
// The day's meal cooked, `rest` rations of it (Kim, 26 Dec 2026: cooking is no task): its pot and its crockery settled, a broken one's
// spare put to use. With no wood in the pile, or nobody at home who keeps, the food is eaten uncooked. Returns how many foods made it
// varied: none with no pot and clay crockery to cook and eat it in.
function cookDay(st: State, hh: Household, rest: number) {
  let goes = 1;
  const k = Pot.cookMeal(st, hh, rest, () => (goes = Crockery.mealsGo(st, hh, Pottery.cooking(st, hh))));
  return goes === 0 ? k : 0;
}
// Whether household hh's water is poor: its farm draws at a marsh, or has no source in reach and drinks what stands about. It costs each
// at home HEALTH.marsh a day (VB-1582); what good water gives is sim/water's (goodness).
function poorWater(st: State, hh: Household) {
  const s = hh.farmstead === null ? null : Water.sourceOf(st, st.farmsteads[hh.farmstead]);
  return !!s && (s.tile < 0 || s.cls === FRESH.MARSH);
}
// A short day's `left` rations shared out among the members at home, a group after another (feedGroups), into `eaten`
function shareShort(
  st: State,
  hh: Household,
  mem: Pawn[],
  need: Map<Pawn, number>,
  eaten: Map<Pawn, number>,
  left: number,
) {
  for (const group of feedGroups(st, hh, mem)) {
    const gneed = group.reduce((s, p: Pawn) => s + need.get(p)!, 0),
      give = Math.min(left, gneed);
    for (const p of group) eaten.set(p, gneed > 0 ? (need.get(p)! * give) / gneed : 0);
    left -= give;
  }
}
// `roof` 'none': the household sleeps under the open sky tonight (VB-1544, sim/building roofless, which the clock asks).
function feedHousehold(st: State, hh: Household, season: number | undefined, roof: string | undefined) {
  const E = st.ECON;
  let mem = hh.members.map((id) => st.pawns[id]).filter((p) => p.died === null && st.agents[p.id].away === undefined);
  const fed = mem.some((p) => feasted(st, p)) ? mem.filter((p) => feasted(st, p)) : null;
  if (fed) mem = mem.filter((p) => !feasted(st, p));
  // the meal is cooked on the day's fire, by whoever keeps at home (cookDay): asked before the fire burns the pile
  const tended = mem.some((p) => keeps(st, p)) || (!!fed && fed.some((p) => keeps(st, p))),
    lit = season !== undefined && roof !== 'none' && tended && Stores.heldOf(hh, 'wood') > 0;
  const cold = season === undefined ? 0 : warmHouse(st, hh, season, roof),
    untended = season !== undefined && !tended,
    poor = season !== undefined && poorWater(st, hh);
  const need = new Map(mem.map((p) => [p, rationOf(st, p)])),
    total = [...need.values()].reduce((s, n) => s + n, 0);
  const eaten = new Map(mem.map((p) => [p, need.get(p)]));
  if (hh.fresh.length) Pot.settle(st, hh);
  const wintered = winterStores(st, hh, total),
    early = wintered + larderMeal(st, hh, total - wintered, HERD.eatSoonDays * DAY),
    rest = total - early;
  const foods = lit && rest > 0 ? cookDay(st, hh, rest) : 0;
  let uncookedDay = 0; // the rations eaten as they are
  const R = 1 / E.uncooked,
    wild = hh.fresh.length ? Pot.freshHeld(st, hh, null, true) : 0;
  const spare = Stores.aboveSeed(st, hh),
    flour = Stores.heldOf(hh, 'flour'),
    avail = Stores.heldOf(hh, 'meals') + wild + (flour + spare) / R; // meals, then uncooked food
  const late = avail < rest ? larderMeal(st, hh, rest - avail, Infinity) : 0;
  const lack = rest - late - avail,
    dip = seedDip(st, hh, spare, lack, R);
  let had = Infinity; // what the store held for the day's meal, when it was short
  if (lack - dip <= 1e-9 /* a rounding error is no lack */) {
    // the larder's pieces may sum past what was asked by a rounding error, so what is left to eat is never below 0 (populous 3, year 15)
    const left = Math.max(0, rest - late),
      cooked = Math.min(Stores.heldOf(hh, 'meals'), left),
      uncooked = Math.min(wild, left - cooked);
    const raw = Math.max(0, left - cooked - uncooked) * R,
      fl = Math.min(raw, flour),
      grain = raw - fl;
    uncookedDay = uncooked + raw / R;
    Stores.take(st, hh, 'meals', cooked, 'meal');
    if (uncooked > 0) Pot.takeFresh(st, hh, uncooked, 'meal', null, true);
    if (fl > 0) Stores.take(st, hh, 'flour', fl, 'raw');
    if (grain > 0) Stores.takeSpare(st, hh, Math.min(grain, spare), 'raw'); // Math.min: the same amount as ever when no seed is eaten
    if (dip > 0) eatSeed(st, hh, grain - Math.min(grain, spare));
  } else {
    const left = avail + early + late + dip;
    had = left;
    uncookedDay = left - early - late - Stores.heldOf(hh, 'meals');
    shareShort(st, hh, mem, need, eaten, left);
    Stores.take(st, hh, 'meals', Stores.heldOf(hh, 'meals'), 'meal');
    if (wild > 0) Pot.takeFresh(st, hh, wild, 'meal', null, true);
    if (flour > 0) Stores.take(st, hh, 'flour', flour, 'raw');
    if (spare > 0) Stores.takeSpare(st, hh, spare, 'raw');
    if (dip > 0) eatSeed(st, hh, dip * R); // less seed than the day lacks: all of it
    hh.hungryDays++;
  }
  // what stood in the larder is a food beside the pot's (Kim, 4 Dec 2026: uncooked below cooked below varied cooked)
  Living.eats(hh, Math.min(had, total) - uncookedDay, uncookedDay, foods > 0 && foods + (early + late > 0 ? 1 : 0) > 1);
  let sum = 0;
  for (const p of mem) {
    ate(st, p, eaten.get(p), need.get(p), cold, untended, poor, hh);
    hungryDay(p); // a child's hungry days, for its traits at youth (sim/traits, VB-519)
    sum += p.hunger;
    // a retired member gone short while the store held its ration, and served less of it than the household's share (the rest ate
    // first): a day its keep fell short (VB-1315, sim/enforcement). Shared out evenly, a short day is nobody's keep kept short.
    if (
      p.retired &&
      had !== Infinity &&
      had >= need.get(p) - 1e-9 &&
      eaten.get(p) < need.get(p) * Math.min(1, had / total) - 1e-9
    )
      emit(st, 'keepShort', { pawn: p.id, household: hh.id });
  }
  if (fed)
    for (const p of fed) {
      const n = rationOf(st, p);
      ate(st, p, n, n, cold, untended, poor, hh); // fed at the feast; the night's cold still reaches it at home
      hungryDay(p);
      sum += p.hunger;
    }
  const n = mem.length + (fed ? fed.length : 0);
  hh.hunger = n ? sum / n : 0;
}
// A day's cold, 0 to 1: the wood a fire lacked (or would burn) over a normal winter day's use at its tile, at most a whole winter day's
// (a day colder than the normal winter's mean is no colder: the house's cold is 0..1).
const chill = (lack: number, winter: number) => (winter > 0 ? Math.min(1, lack / winter) : 0);
// The day's fire (VB-327; design.md, Fuel): the hearth burns the season's use at its tile this year (sim/house burnInSeason), or what the pile
// holds. A household whose pile does not cover it is cold that day by the part it lacked over a normal winter day's use at its tile: a
// summer day without wood barely counts. hh.cold is the mean of the last HUNGER.days days' cold (hh.coldLog), as a pawn's hunger is of
// its hungerLog. Returns the day's cold. One comparison a live household a day, in the pass that burns the wood.
// A household with no roof yet (`roof` 'none'; sim/building roofless, VB-1544: a lone settler before its booth stands) lights no hearth:
// its day is the open sky's cold (nightCost's), and it burns nothing; that cold is not the hearth's, and goes into no log (hh.cold
// ranks the wood).
// A timber house's hearth burns ROOM.timberFire of a cottage's (sim/house fireOf, VB-1664); its cold is still the wood lacked over
// a cottage's winter use.
function warmHouse(st: State, hh: Household, season: number, roof: string | undefined) {
  if (roof === 'none') return nightCost(st, hearthTile(st, hh), season, 'none');
  const want = burnInSeason(st, hh, season),
    burnt = Stores.take(st, hh, 'wood', want, 'burn'); // the day's fire, what the pile holds of it (VB-328: through the stores)
  let lack = want - burnt;
  if (lack > 1e-9 && Stores.heldOf(hh, 'peat') > 0) {
    // then dry peat (VB-367): a unit burns as PEAT.worth of wood
    const dry = Stores.peatDry(st, hh);
    if (dry > 0) lack -= Stores.take(st, hh, 'peat', Math.min(dry, lack / PEAT.worth), 'burn') * PEAT.worth;
  }
  const day = lack > 1e-9 ? chill(lack, fireUse(st.w, hearthTile(st, hh))[3]) : 0;
  if (day > 0 || hh.cold > 0) {
    hh.coldLog.push(day);
    if (hh.coldLog.length > HUNGER.days) hh.coldLog.shift();
    hh.cold = hh.coldLog.reduce((s, x) => s + x, 0) / HUNGER.days;
    if (!hh.coldLog.some((x) => x > 0)) {
      hh.coldLog.length = 0; // warm for HUNGER.days days: the log empties, and a warm house's day is the one comparison
      hh.cold = 0;
    }
  }
  return day;
}
// The day's cold of a night away (VB-785), by the house's rule read for the stay's roof: none, as a house with no wood and no
// roof; a booth, as a heated house when its wood covers the day's fire (`fire`, the booth's, burnt once a day for all in it), else an
// unheated one; a guest's, its host's today (the last of the host's logs, which its meal wrote before); a barn's, dry and GATHERING.barnCold
// of the open sky's cold.
function nightCost(
  st: State,
  tile: number,
  season: number,
  roof: string,
  host?: Household | null | undefined,
  fire = 0,
) {
  const today = fireSeason(st, tile, season),
    winter = fireUse(st.w, tile)[3];
  if (roof === 'house' && host && !host.dissolved) {
    return host.coldLog.length ? host.coldLog[host.coldLog.length - 1] : 0;
  }
  if (roof === 'booth') return chill(Math.max(0, today - fire), winter);
  if (roof === 'barn') return chill(GATHERING.barnCold * today, winter); // a guest in a barn (VB-295): the beasts' warmth

  return chill(today, winter);
}
// @state pawn.soaked: absent, or the chill (0 to 1: this season's fire over a normal winter's at its hearth, sim/climate fireSeason and
//   fireUse, so a winter wade soaks to the bone whichever day of it; a mild winter's a little less) of a
//   pawn that waded home through water no ice bore (sim/agents goHome; Kim, 12 Dec 2026: "if you swim home in winter you are cold and need
//   warmth lest you die from cold"). Each day's reckoning it costs HEALTH.cold times HEALTH.soak times it, until a day in a warm house (no
//   cold) clears it. Written here only.
function soak(st: State, p: Pawn) {
  const hid = p.household,
    tile = hid === null ? -1 : hearthTile(st, st.households[hid]),
    c = chill(fireSeason(st, tile, cal(st.t).season), fireUse(st.w, tile)[3]);
  if (c > 0) p.soaked = Math.max(p.soaked ?? 0, c);
}
// The day's meal of pawn p: `eaten` of its `need` rations, into its hunger log, its hunger and its health; `at` the household it ate
// with at home, by whose house and food its level goes (sim/living), none on a journey.
function ate(
  st: State,
  p: Pawn,
  eaten: number,
  need: number,
  cold = 0,
  untended = false,
  poor = false,
  at: Household | null = null,
) {
  p.hungerLog.push(1 - eaten / need);
  if (p.hungerLog.length > HUNGER.days) p.hungerLog.shift();
  p.hunger = p.hungerLog.reduce((s, x) => s + x, 0) / HUNGER.days;
  if (at && at.farmstead !== null) Living.settle(st, p, at);
  updateHealth(st, p, eaten >= need, cold, untended, poor);
}
// A pawn's day's need in rations.
// The seed a meal eats (VB-282): taken through the stores with its own reason, and the fields it leaves unsown told once a season at most
// (sim/pot, which the cook's seed tells too, VB-388).
function eatSeed(st: State, hh: Household, n: number) {
  Stores.take(st, hh, 'grain', n, 'seedMeal', undefined, 'seedLast'); // the crop with most seed first, each crop's last field last (VB-352)
  Pot.seedTold(st, hh);
}
// Health after the meal: hunger drains it, and the day's cold in the house (VB-327), both faster for the very young and the old; a full meal
// restores some on a warm day, nothing on a cold one; a day left with no keeper at home costs a dependant HEALTH.untended and restores nothing (VB-1693);
// a day of poor water costs HEALTH.marsh (VB-1582). An illness running its course (pawn.ill, sim/deaths; VB-1118) takes ILLNESS.fall
// over its days (ILLNESS.passing of it for one that passes, VB-1246), and nothing is restored while it runs.
// It mends to the level its life gives and no further, and comes down with that level (sim/living; Kim, 2 Jan 2027: health follows how
// people live). The played pawn's day is told to sim/player (event 'health': what moved it); its sleep owed, a whole night or more,
// costs health too (VB-1643).
function updateHealth(st: State, p: Pawn, fed: boolean, cold = 0, untended = false, poor = false) {
  const frail = frailOf(st, p),
    before = p.health;
  const hungry = hungerLoss(st, p),
    wet = p.soaked !== undefined && cold > 0 ? HEALTH.soak * p.soaked : 0, // waded home in the cold, not warmed yet
    chill = cold > 0 || wet > 0 ? HEALTH.cold * (cold + wet) * frail * (Dress.rags(st, p) ? Dress.DRESS.cold : 1) : 0, // rags (VB-363)
    alone = untended ? untendedLoss(st, p) : 0,
    damp = poor ? HEALTH.marsh * frail : 0, // poor water: the meal is cooked and restores (VB-1582)
    ill =
      p.ill === undefined
        ? 0
        : ((p.ill.passes ? ILLNESS.passing : 1) * ILLNESS.fall * DAY) / (p.ill.until - p.ill.from),
    tired = tiredHealth(owedBy(st, p.id)), // the pawn's sleep owed, a whole night or more (sim/sleep, VB-1643, VB-1645)
    rest = cold <= 0 && !untended && fed && !ill ? HEALTH.recover * act(st, p.id, 'body', 'recover') : 0; // 2.5 to 3.5 by body (VB-520)
  const left = p.health - hungry - chill - alone - damp - ill - tired,
    level = Living.levelOf(p);
  p.health = Math.max(0, Math.min(level, left + rest));
  if (p.soaked !== undefined && cold <= 0) p.soaked = undefined; // a day in a warm house dries and warms it
  if (st.player && st.player.pawn === p.id)
    emit(st, 'health', {
      pawn: p.id,
      before,
      after: p.health,
      hungerLevel: p.hunger,
      hunger: hungry,
      cold: chill,
      untended: alone,
      damp,
      ill,
      tired,
      lives: Math.max(0, left - level), // what its level, come down, took with it
      rest,
    });
}
// Grain in the store spoils a little each day, so a good farm's store levels off at a year or two of need instead of growing for ever:
// by grain's keeping (a share a year of all held), a storehouse halving it (sim/storehouse's grainLoss and storeLoss, VB-1898;
// the barn kept the grain before, VB-255). hh.spoilt counts the rations lost.
function spoilGrain(st: State, hh: Household) {
  const lost = Storehouse.grainLoss(st, hh);
  if (lost > 0) Stores.spoil(st, hh, lost * Storehouse.storeLoss(st, hh) * (1 - Pottery.saved(st, hh)));
}
// The grain the village store lacks of its target (VB-457; HELP.storeTarget years of its members' need), 0 at or above it.
function storeRoom(st: State, v: Village) {
  let need = 0;
  for (const id of v.farmsteads) {
    const f = st.farmsteads[id];
    if (f.household !== null) need += dailyNeed(st, st.households[f.household]);
  }
  return Math.max(0, HELP.storeTarget * need * YEAR_DAYS - Stores.grainOf(v));
}
// The household's spare food in days of its need: grain above the seed reserve, cooked meals and fresh food (sim/pot, VB-119).
const spareDays = (st: State, hh: Household) => {
  const need = dailyNeed(st, hh);
  return need > 0 ? Pot.spareFood(st, hh) / need : Infinity;
};
// The urgency of the work that brings food in (gathering, hunting): spareCalm while spare food covers spareCalmDays of need or
// more, rising in a line to spareLean at none; and under needDays, the household's need, rising in a line to `need` at none (VB-1549),
// whichever is higher. A line in the days of food, so no threshold to hold with hysteresis.
const spareUrgency = (st: State, j: Job, U: Record<string, number>) => {
  const d = spareDays(st, st.households[j.farm.household]),
    lean = d >= U.spareCalmDays ? U.spareCalm : U.spareLean - ((U.spareLean - U.spareCalm) * d) / U.spareCalmDays;
  return d >= U.needDays ? lean : Math.max(lean, U.need * (1 - d / U.needDays));
};
// The days of the window on which someone of the household ate short: the last `window` entries of each member's hunger log (a day's
// meal each, the newest last), a day counted once whoever went short.
function hungryDaysOf(st: State, hh: Household) {
  const W = HUNGER.days,
    day = new Uint8Array(W);
  for (const id of hh.members) {
    const L = st.pawns[id].alive ? st.pawns[id].hungerLog : null;
    if (L) for (let k = 0; k < W && k < L.length; k++) if (L[L.length - 1 - k] > 1e-9) day[k] = 1;
  }
  let n = 0;
  for (let k = 0; k < W; k++) n += day[k];
  return n;
}
const X_PAGE = ['seedReserve'] as const;
export {
  X_PAGE as PAGE,
  hungryDaysOf,
  spareDays,
  spareUrgency,
  storeRoom,
  feedHousehold,
  ate,
  nightCost,
  feedGroups,
  servedLast,
  dailyNeed,
  seedNeed,
  sownNext,
  seedPer,
  seedReserve,
  floorOf,
  setApart,
  apart,
  keptOf,
  updateHealth,
  spoilGrain,
  soak,
};

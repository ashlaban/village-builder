// @sys sim/meadows [material]: hay meadows as built land, and the hay goal (VB-1777): a tile's worth as meadow, choosing one, the meadow project (a project
import type { Goal } from './methods.ts';
import * as Hand from './hand.ts';
import type { JobKind, Post, GoalKind, GoalStep } from './kinds.ts';
import type { Field, Household, State, World, Job, Agent, Farmstead, Meadow, PawnTask, ProjectPlan } from '../types.ts';
import type { Cal } from './rules.ts';
import { onTile } from '../world/grid.ts';
import { BONUS, LANDMARK, kindAt } from '../world/landmarks.ts';
import * as VB from '../vb.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import { SEASON_DAYS, TRAVEL, HERD, BUILD, WORK, DAY, SPEED, cal } from './rules.ts';
import { gateSteps } from './entrances.ts';
import * as Value from './value.ts';
import * as M_sim_methods from './methods.ts';
import { wetBank } from './crops.ts';
import { HAY_FOOD, mow, grassOf, grassCap, setGrass, groundGrass, meadowGround } from './grazing.ts';
import type { Sown } from './crops.ts';
import { emit, on } from './events.ts';
import { targetOf } from './steps.ts';
import { next as rnd } from './rng.ts';
import { bfs, hexSteps, spread } from './hex.ts';
import { walkable } from './walking.ts';
import { nextTo, farmedLand } from './layout.ts';
import { setOwner, ownerOf, end as endTitle } from './ownership.ts';
import { log, atFarm, atHousehold, age, notLivingWhy } from './records.ts';
import { register, VERBS } from './commands.ts';
import { factor, frostSeen } from './weather.ts';
import { HAYING, doyOf, haying, hayOver, hoursOf } from './windows.ts';
import * as Projects from './projects.ts';
import { workStake } from './claims.ts';
import { freeFor } from './territory.ts';
import { stake, realiseStake, contestable, contest } from './stakes.ts';
import { scrubHours, clearScrub } from './spread.ts';
import { winterNeed } from './herds.ts';
import { mowPicked, herdPlanOf } from './herdpicks.ts';
import { cowWinter, laysInMore, wantsMore } from './cowgoal.ts';
import { lossOver, keepToday } from './lying.ts';
import { dayLoss } from './goods.ts';
import * as Stores from './stores.ts';
import * as M_sim_facilityrecords from './facilityrecords.ts';
import { seedPer } from './hunger.ts';
import { builtTiles, mownByOthers } from './fieldplans.ts';
import { onField, farmsOf } from './fieldwork.ts';
import { setStones } from './ground.ts';
import { kind, jobs, sharedRule, goals } from './tasks.ts';
import * as Land from './land.ts';
// The farmstead fields this module owns, declared beside their code (the shared record is src/types.ts's Farmstead; TypeScript merges them).
declare module '../types.ts' {
  interface Farmstead {
    meadows: Meadow[];
    wild?: Meadow[];
  }
}
//   plan of
// sim/plans), and the meadows of generated farms

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/meadows', {
  meadow: { group: 'land' },
  hayRotted: {},
  hay: { keep: 'generation' },
});

const { onProject, landProject } = Projects;

// A meadow tile yields HAY × its site value a year in an ordinary year, mown with its grass full grown (VB-132; Kim, 2 Dec: the grass
// of sim/grazing, grassCap): open meadow 1, marsh 0.8, heath 0.6, HERD.herding.wet times that on wet ground by a river or open water, and
// HERD.herding.cleared times that, being cleared. A household with animals wants meadows for WANT × its winter's need, at most MAX; it looks for them
// within REACH walking steps, and with nothing free there within FAR (Kim, 27 Dec 2026: up to twice as far).
// Clearing takes CLEAR_HOURS and up to STONE_HOURS for the stones, down to KEEP_STONES of 255.
const HAY = HERD.herding.grassFull,
  WANT = 1.2,
  MAX = 6,
  START_MAX = 4,
  REACH = 6,
  FAR = 12,
  CLEAR_HOURS = 4,
  STONE_HOURS = 10,
  KEEP_STONES = 80,
  STONES_PER_LOAD = 25;
// A tile's site value as it lies (chooseMeadow weighs it), and as a meadow once cleared: its grass (sim/grazing groundGrass) on meadow
// ground (open grass, marsh or heath: meadowGround), more on a wet bank.
const siteValue = (w: World, i: number) =>
  (meadowGround(w, i) ? groundGrass(w, i) : 0) * (wetBank(w, i) ? HERD.herding.wet : 1);
const meadowFert = (w: World, i: number) => siteValue(w, i) * HERD.herding.cleared;
// The flower meadow on `tile` ploughed up (sim/newground): the farms' meadows it made richer are reckoned again.
on('flowersLost', 'sim/meadows', (st: State, d) => {
  for (const f of st.farmsteads)
    for (const m of f.meadows)
      if (hexSteps(st.w, m.tile, d.tile) <= BONUS.hayRing) m.inherent = meadowFert(st.w, m.tile);
});
// Hay a farm's meadows give in an ordinary year, before the weather.
const expectedHay = (f: Farmstead) => f.meadows.reduce((s, m) => s + HAY * m.inherent, 0);
// A hay meadow's ground: open meadow, marsh or heath, not water (sim/land bar asks it first, then the common checks). chooseMeadow's
// checks and the head's verb's alike (VB-253: meadowWhy).
Land.use('meadow', {
  ground: (st, t) =>
    !meadowGround(st.w, t)
      ? 'only open meadow, marsh or heath makes a hay meadow'
      : st.w.river[t] || st.w.water[t]
        ? 'the tile is water'
        : null,
});
// @tunable MEADOW_SITE (Kim, 13 Dec 2026: a site scored in days of survival per hour, by heads and the generator alike; values Proposed): the
// meadow's hay a year (cleared, HAY × meadowFert) in the food it brings, `food` rations a unit of hay (a cow-day: the herds' milk and meat
// over the hay they eat, measured on populous small seed 7, year 4: 742 rations from 2,970 hay), against its hours a year: the mowing
// (the kind mow), its making spread over `years` (as a field's SITE.years), and the walk out and back `trips` times a year (the mowing and
// the hay's loads home); a tile touching the farm's meadows counts `together` times (they are mown as one), one touching its fields
// `byFields` times (room kept for the field block, VB-109).
const MEADOW_SITE = { years: 5, trips: 6, food: HAY_FOOD, together: 1.25, byFields: 0.8 };
// The hours of making a meadow on tile t: its clearing, its stones down to KEEP_STONES, and the forest's scrub on it (VB-091).
const makingHours = (st: State, t: number) =>
  CLEAR_HOURS + (STONE_HOURS * Math.max(0, st.w.stones[t] - KEEP_STONES)) / (255 - KEEP_STONES) + scrubHours(st, t);
// The worth of tile t as a meadow, d steps out by the house's gate: days of survival an hour, `perRation` the household's days a ration of
// food (sim/value foodDays). Allocates nothing.
const meadowScore = (st: State, t: number, d: number, perRation: number) =>
  (perRation * HAY * meadowFert(st.w, t) * MEADOW_SITE.food) /
  (KINDS.mow.hours + makingHours(st, t) / MEADOW_SITE.years + (2 * MEADOW_SITE.trips * d) / SPEED);
// The best free tile for a hay meadow within REACH of the house's gate, else the best within FAR, or -1: open meadow, marsh or heath, not
// a river or water tile,
// its village's outland or wilderness (sim/territory) and unused, where farmed land may lie (sim/layout, farmedLand), that its makers
// reach by land all year (sim/land byLand); by meadowScore. `free`: whether the household may take a tile in (as for chooseTile,
// sim/fieldplans). The search of a head's land step and of the generator's first meadows alike (Kim: one logic).
function chooseMeadow(
  st: State,
  f: Farmstead,
  free = (t: number) => freeFor(st, t, f.village),
  built = builtTiles(st),
) {
  const w = st.w,
    own = new Set(f.meadows.map((m) => m.tile)),
    mown = mownByOthers(st, f),
    fields = new Set(f.fields.map((fd: Field) => fd.tile));
  const may = farmedLand(w, st.villages, st.villages[f.village], f.house, st);
  const hh = f.household === null || f.household === undefined ? null : st.households[f.household],
    one = HAY * MEADOW_SITE.food,
    perRation = (hh && Value.foodDays(st, hh, one) / one) || 1; // with nobody to feed yet, a ration a ration: the order is the same
  const search = (from: number, to: number) => {
    const scored: [number, number][] = [];
    for (const [t, d] of gateSteps(w, f.house, to)) {
      if (d < 1 || d <= from || mown.has(t) || Land.bar(st, t, 'meadow', free, built, may) !== null) continue;
      const k = (nextTo(w, t, own) ? MEADOW_SITE.together : 1) * (nextTo(w, t, fields) ? MEADOW_SITE.byFields : 1);
      scored.push([t, meadowScore(st, t, d, perRation) * k]);
    }
    scored.sort((a, b) => b[1] - a[1]); // stable: of equal scores the first found
    for (const [t] of scored) if (Land.byLand(st, f.village, t)) return t;
    return -1;
  };
  const near = search(0, REACH);
  return near >= 0 ? near : search(REACH, FAR);
}
// The hay meadows farm f has and could make (sim/carry; Kim, 14 Dec 2026: what a place carries): its own, and the free tiles chooseMeadow
// would take, up to MAX in all, each {tile, own, rations, hours}: the food a year its hay brings (HAY x meadowFert x MEADOW_SITE.food)
// and the hours it takes (the mowing, the walks, its making spread over MEADOW_SITE.years if not made yet).
// `house`: a site's house before a farm stands there (f null): the free tiles only. `built`: builtTiles(st), when the caller has it.
function meadowOptions(
  st: State,
  f: Farmstead | null,
  house = f ? f.house : -1,
  free = (t: number) => !st.used.has(t),
  built = builtTiles(st),
) {
  const w = st.w,
    own = new Set(f ? f.meadows.map((m) => m.tile) : []),
    out: { tile: number; own: boolean; rations: number; hours: number }[] = [];
  const may = f ? farmedLand(w, st.villages, st.villages[f.village], house, st) : () => true;
  // a site with no gate yet, as the House sites overlay asks of 15,000, is searched with no Map made
  const gated = w.gate && w.gate[house] >= 0 ? gateSteps(w, house, FAR) : null,
    found = gated ? null : spread(w, house, FAR, walkable(w));
  for (const t of gated ? gated.keys() : found!.tiles) {
    const d = gated ? gated.get(t)! : found!.depth[t]; // nothing below searches: the steps stand
    if (d < 1) continue;
    const mine = own.has(t);
    if (!mine && Land.bar(st, t, 'meadow', free, built, may) !== null) continue;
    const hay = HAY * meadowFert(w, t);
    out.push({
      tile: t,
      own: mine,
      rations: hay * MEADOW_SITE.food,
      hours:
        KINDS.mow.hours + (mine ? 0 : makingHours(st, t) / MEADOW_SITE.years) + (2 * MEADOW_SITE.trips * d) / SPEED,
    });
  }
  return out;
}
const mayTake = (st: State, f: Farmstead, hh: Household) => (t: number) =>
  freeFor(st, t, f.village) || contestable(st, t, f.village, hh.id) !== null;
// Why tile t cannot be the next hay meadow of household hh, whose farm is f, or null: chooseMeadow's checks, within FAR steps' walk of
// the house, and fewer than MAX meadows. The check of the head's verb (sim/commands, VB-253).
const meadowWhy = (st: State, f: Farmstead, hh: Household, t: number, built = builtTiles(st)) =>
  meadowWhys(st, f, hh, built)(t);
// The same check for many tiles of one state: the walk from the house and the farm's land are worked out once, at the first tile asked
function meadowWhys(st: State, f: Farmstead, hh: Household, built = builtTiles(st)) {
  const ask = () => ({
    steps: gateSteps(st.w, f.house, FAR), // out by the house's gate (VB-1951), as a field's
    mown: mownByOthers(st, f),
    free: mayTake(st, f, hh),
    may: farmedLand(st.w, st.villages, st.villages[f.village], f.house, st),
  });
  let k: ReturnType<typeof ask> | null = null;
  return (t: number) => {
    if (!(Number.isInteger(t) && t >= 0 && t < st.w.N)) return `there is no tile ${t}`;
    if (f.meadows.length >= MAX) return `the farm has ${MAX} meadows, the most it keeps`;
    k ??= ask();
    const d = k.steps.get(t);
    if (d === undefined) return `the tile is not within ${FAR} steps' walk of the house`;
    if (d < 1) return 'the house stands there';
    if (k.mown.has(t)) return 'another farm mows the grass there this year';
    const no = Land.bar(st, t, 'meadow', k.free, built, k.may);
    return no || (Land.byLand(st, f.village, t) ? null : 'there is no way there by land');
  };
}
// The holder's own choice of its next meadow's tile: the best free tile, or with none, the best stake it may contest; -1 for none.
function pickMeadow(st: State, f: Farmstead, hh: Household, built = builtTiles(st)) {
  const tile = chooseMeadow(st, f, undefined, built);
  return tile >= 0 ? tile : chooseMeadow(st, f, (t) => contestable(st, t, f.village, hh.id) !== null, built);
}
const wantsMeadow = (st: State, f: Farmstead, hh: Household) =>
  hh.herds.length > 0 && f.meadows.length < MAX && expectedHay(f) < WANT * winterNeed(st, hh);
// A meadow for the next cow (VB-428; Kim, 27 Dec 2026): a household with fewer cows than it aims for (sim/cowgoal) makes one at its land step
// while its meadows would not feed its animals and one cow more: the first cow's before it has any. Not at generation.
const wantsCowMeadow = (st: State, f: Farmstead, hh: Household) =>
  f.meadows.length < MAX && !feedsOneMore(st, f, hh) && wantsMore(st, hh);
// Whether the head makes another meadow: only for the hay of its animals, or of the next cow (Kim, 30 Dec 2026), never for a surplus.
const needsMeadow = (st: State, f: Farmstead, hh: Household) => wantsMeadow(st, f, hh) || wantsCowMeadow(st, f, hh);
// Whether the hay of f's meadows in an ordinary year feeds the household's animals through the winter and one cow more
const feedsOneMore = (st: State, f: Farmstead, hh: Household) =>
  expectedHay(f) >= WANT * (winterNeed(st, hh) + cowWinter());
// The tile becomes the household's meadow: owned, in use, developed (no path wears on it, the settlement layer draws it).
function addMeadow(st: State, f: Farmstead, hh: Household, tile: number) {
  setOwner(st, tile, { type: 'household', id: hh.id });
  f.meadows.push({
    id: f.meadows.reduce((n, m) => Math.max(n, m.id + 1), 0), // one given up (leaveMeadow) leaves its id unused
    tile,
    stage: 'grass',
    inherent: meadowFert(st.w, tile),
    mown: null,
    held: 0,
  });
  Land.take(st, tile); // a wood tile made a meadow leaves its village's wood (VB-326)
  // developed ground walks as open ground (sim/routes, tileCost), also from a given-up site's house (VB-2088)
  Land.ground(st, tile, Land.GROUND.worked);
  st.biomeDirty.add(tile);
}
// Why farm f cannot give up its meadow m now, or null: another owns it, hay lies on it, or a task of the household's stands there.
function meadowIdleWhy(st: State, f: Farmstead, m: Meadow) {
  const o = ownerOf(st, m.tile);
  if (!(o && o.type === 'household' && o.id === f.household)) return 'the meadow is not its own';
  if (m.stage === 'mown' || m.held > 0) return 'hay lies on the meadow';
  for (const j of st.jobsBy.get(`household:${f.household}`) ?? [])
    if (j.site === m.tile) return 'a task stands on the meadow';
  return null;
}
// Farm f gives up its meadow m (meadowIdleWhy null): its tile is its village's, in nobody's use, as it lay.
function leaveMeadow(st: State, f: Farmstead, m: Meadow, why: string) {
  f.meadows.splice(f.meadows.indexOf(m), 1);
  Land.release(st, m.tile);
  endTitle(st, m.tile, why);
  setOwner(st, m.tile, { type: 'village', id: f.village });
  st.farmDirty.add(f.id);
  st.biomeDirty.add(m.tile);
}
// A household with animals and no land project, short of meadow for its herds' winter, stakes a tile and starts clearing it (sim/stakes);
// with no free tile within reach, it may contest a stake another household of its village left unworked.
// The land step of its standing plan (sim/plans, VB-248), after the field's: `given` a tile the plan names in place of chooseMeadow's (-1: none).
// The project plan of a new meadow on `tile`, as sim/plans makes it (makeProject; VB-123): one step of clearing, under the household's
// stake. It holds back a field's seed, as the seed reserve counted any land project before project plans (kept so the run is the same;
// VB-123's notes).
function meadowProject(st: State, hh: Household, tile: number) {
  const hours = makingHours(st, tile);
  return {
    what: 'meadow',
    steps: [{ kind: 'meadow', place: tile, hours, stake: 'meadow' }],
    hold: { [Stores.grainGood('barley')]: seedPer(st, hh) },
  };
}
// The new meadow begun on `tile` (sim/plans' beginLand, the head's verb): a stake of another household contested first, nothing begun when
// the contest is lost; else the tile staked. The project plan for sim/plans to make (meadowProject), or null.
function beginMeadow(st: State, f: Farmstead, hh: Household, tile: number) {
  if (!freeFor(st, tile, f.village) && !contest(st, f, hh, tile, 'meadow')) return null;
  stake(st, hh, tile, 'meadow');
  return meadowProject(st, hh, tile);
}
// Cleared: the worst stones go to the household's store, and the stake is its own land, a meadow from now on; the project is finished.
// `plan` is the household's meadow plan whose step the job was (sim/projects' onProject).
function finishMeadow(st: State, f: Farmstead, hh: Household, plan: ProjectPlan) {
  const w = st.w,
    place = plan.steps[plan.open].place;
  if (place === undefined) throw new Error(`the meadow plan of household ${hh.id} has no place`);
  const tile = place,
    gone = Math.max(0, w.stones[tile] - KEEP_STONES);
  realiseStake(st, hh, tile);
  const loads = Math.round(gone / STONES_PER_LOAD);
  if (loads > 0) Stores.put(st, hh, 'stone/granite', loads, 'clear'); // VB-332: through the stores; cleared stone is granite (VB-733)
  setStones(w, tile, w.stones[tile] - gone);
  clearScrub(st, tile); // its scrub cleared too, and it is tended (VB-091)
  emit(st, 'stepDone', { type: 'household', id: f.household, plan }); // the project is finished (sim/plans)
  addMeadow(st, f, hh, tile);
  st.farmDirty.add(f.id);
  log(st, `${f.name} has made a new hay meadow.`, { kind: 'meadow', ...atFarm(f) });
}
// A hay meadow on this very tile, placed by hand (the archipelago editor) on a run just seeded: of the farm whose house is `of` (-1: of
// the live household whose house is nearest), however far and however many meadows it has. False on water, on a tile that holds a thing
// already, or with no such farm lived in (Kim, 20 Dec 2026: the other rules only warn, sim/scenarios).
function meadowAt(st: State, tile: number, of = -1) {
  const w = st.w,
    mark = kindAt(w, tile);
  if (mark && mark !== LANDMARK.MEADOW) return false; // a landmark is a thing on its tile
  if (w.river[tile] || w.water[tile] || st.used.has(tile) || builtTiles(st).has(tile)) return false;
  let f: Farmstead | null = null;
  if (of >= 0) f = st.farmsteads.find((x) => x.house === of) || null;
  else {
    const live = st.liveHouseholds;
    if (!live) throw new Error('meadowAt: the state has no live households list');
    let fd = Infinity;
    for (const id of live) {
      const g = st.farmsteads[st.households[id].farmstead],
        d = hexSteps(w, g.house, tile);
      if (d < fd) {
        fd = d;
        f = g;
      }
    }
  }
  if (!f || f.household === null) return false;
  addMeadow(st, f, st.households[f.household], tile);
  return true;
}
// Generated farms (populous, heirs) have stood a while: each with animals has its meadows already, at most START_MAX.
function placeMeadows(st: State) {
  const live = st.liveHouseholds;
  if (!live) throw new Error('placeMeadows: the state has no live households list');
  for (const liveId of live) {
    const hh = st.households[liveId];
    if (hh.dissolved) continue;
    const f = st.farmsteads[hh.farmstead];
    while (f.meadows.length < START_MAX && wantsMeadow(st, f, hh)) {
      const tile = chooseMeadow(st, f);
      if (tile < 0) break;
      addMeadow(st, f, hh, tile);
    }
  }
}
// ---- haymaking (VB-133): mow from summer day 1 to autumn day 3, dry a day, carry to the barn (no spring raking: Kim, 30 Nov) ----
// (the window: sim/windows HAYING)
const DRY_DAYS = 1;
// Days into the haymaking window, or -1 outside it.
const hayDay = (c: Cal) => (haying(c) ? doyOf(c) - HAYING[0] : -1);
// Hay is wanted while the barn and the hay lying mown hold less than the standing plan's target of winters' need (targets.hayWinters,
// sim/plans) of the household's animals now, with what the stack loses before the winter (VB-1561: a target met early in the window was
// fed and spoilt under it by the winter's first day): the stall days still to come before it (sim/byre, HERD.stall) and its spoilage until
// then, as a stack at the target would spoil (sim/goods dayLoss; a barn's BUILD.barn.loss). A household with no animals mows nothing
// (balance review: a farm whose herds were gone mowed 3,893 hay that nothing would eat).
// `scythe`: hay counted as held besides (the grass of meadows whose mowing is begun, underScythe), when a meadow not yet begun is asked of.
function hayWanted(st: State, f: Farmstead, hh: Household, scythe = 0) {
  return hayShort(st, f, hh, scythe) > 1e-6; // a part mown to the want leaves only rounding short
}
// How much hay the household still wants (hayWanted's reckoning; 0 or less: none), with `scythe` counted as held.
function hayShort(st: State, f: Farmstead, hh: Household, scythe = 0) {
  const need = winterNeed(st, hh);
  if (!(need > 0)) return 0;
  let target = targetOf(st.plans.households.get(hh.id), 'hay').level * need;
  // a farm that means to have another cow lays in the hay for it too, from meadows that bear it (sim/cowgoal), unless its head has set
  // the hay itself
  const next = HERD.margins.hay * (need + cowWinter());
  if (target < next && feedsOneMore(st, f, hh) && laysInMore(st, hh)) target = next;
  return (
    target +
    hayLostToWinter(st, f, target, need) -
    scythe -
    Stores.heldOf(hh, 'hay') -
    f.meadows.reduce((s, m) => s + (m.stage === 'mown' ? m.held : 0), 0) -
    (f.wild ?? []).reduce((s, m) => s + (m.stage === 'mown' ? m.held : 0), 0)
  );
}
// What a stack of `target` hay loses from today to the winter's first day: the stall days before it, fed at the herds' daily hay (a
// winter's need over its stall days), and its days of spoilage. In the winter itself nothing is reckoned.
function hayLostToWinter(st: State, f: Farmstead, target: number, need: number) {
  const doy = cal(st.t).doy,
    winter = 3 * SEASON_DAYS;
  if (doy >= winter) return 0;
  const stall = Math.max(0, HERD.stall[1] - doy) + Math.max(0, winter - Math.max(doy, HERD.stall[0]));
  const spoil = dayLoss(st, 'hay', target) * (M_sim_facilityrecords.standing(st, f, 'barn') ? BUILD.barn.loss : 1);
  return (stall * need) / HERD.stallDays + (winter - doy) * spoil;
}
// The jobs a meadow posts now: [key, kind, extra]; refreshJobs posts them for the meadow's household. Raking and mowing only while hay is
// wanted (`want`: a boolean, or a function asked only when a mowing could be posted, VB-227); hay already mown is always carried in.
function meadowJobs(f: Farmstead, m: Meadow, c: Cal, want: boolean | (() => boolean) = true, of = 'm') {
  const out: string[][] = [],
    mow = m.stage === 'grass' && hayDay(c) >= 0;
  const hay = m.stage === 'mown' && c.day >= (m.mown ?? 0) + DRY_DAYS;
  if (!mow && !hay) return out;
  const k = `f${f.id}.${of}${m.id}`,
    wanted = mow && (typeof want === 'function' ? want() : want);
  if (wanted && mow) out.push(['mow:' + k, 'mow']);
  if (hay) out.push(['hay:' + k, 'hay']);
  return out;
}
// Hay's reading of the seasons (VB-354; design.md, Crops and the weather), terms as a crop's row's (CROPS weather): a wet spring helps
// it, a wet summer hurts it on the swathes.
const HAY_WEATHER: Sown['weather'] = [
  [0, 'r', 0.15],
  [1, 'wet', 0.15],
];
// Mown: the meadow holds the grass that stood on it (sim/grazing mow; Kim, 2 Dec), by its reading of the seasons.
// A mowing cuts what is still short when it ends (Kim, 12 Dec), with the other posted mowings' grass counted as held (the grass grew
// since they were posted, and a part was posted for the last: mowPart), at least PART_LEAST of what stands and at most all; the rest
// stands on, for the herds or a later mowing.
function mowDone(st: State, j: Job, hh: Household, c: Cal) {
  const m: Meadow = j.meadow,
    f: Farmstead = j.farm,
    k = factor(st, HAY_WEATHER) * (0.9 + rnd(st.rng.fields) * 0.2);
  m.stage = 'mown';
  m.mown = c.day;
  let cut: number;
  if (hh) {
    const all = grassOf(st, m.tile),
      short = mowPicked(st, hh, m.tile) ? all : hayShort(st, f, hh, underScythe(st, f)) / k;
    cut = Math.min(all, Math.max(PART_LEAST * all, short));
    setGrass(st, m.tile, all - cut);
  } else cut = mow(st, m.tile);
  m.held = Math.round(cut * k);
}
// Carried home: the hay goes into the household's barn; once the farm's hay is in, the log says how it stands for the winter.
// Hay is carried by the load (sim/carts): what a pawn takes of the meadow's lying hay, as a load in rations (TRAVEL.hay units of hay a
// ration: `cap` is the back's or a cart's); the meadow is aftermath once its last hay is taken.
function hayLoad(m: Meadow, cap: number) {
  const take = Math.min(m.held, cap * TRAVEL.hay, TRAVEL.hayCart);
  m.held -= take;
  if (m.held <= 1e-9) {
    m.held = 0;
    m.stage = 'aftermath';
  }
  return take / TRAVEL.hay;
}
// A load of hay set down by a carrier released on the road (VB-581) lies in the mown meadow for the next hand.
function hayLaid(m: Meadow, n: number) {
  m.held += n * TRAVEL.hay;
  m.stage = 'mown';
}
// A load of hay is in the barn; with the farm's last one, the log tells how the hay stands against the winter.
function hayIn(st: State, m: Meadow, hh: Household, f: Farmstead, a: Agent) {
  Stores.put(st, hh, 'hay', Hand.held(a) * TRAVEL.hay, 'mow');
  // the hay is in when no meadow's hay lies mown and none in grass is still to be mown this year: a meadow left in grass once the
  // household has the hay it wants (hayWanted) is not waited for (VB-2128: with no raking's 80%, the target is met before every meadow)
  const c = cal(st.t),
    toMow = (q: Meadow) => q.stage === 'grass' && !hayOver(c) && hayWanted(st, f, hh);
  if (
    f.meadows.some((q) => q.stage === 'mown' || toMow(q)) ||
    (f.wild ?? []).some((q) => q.stage === 'mown') ||
    hh.members.some((id) => id !== a.id && Hand.inHand(st.agents[id])?.good === 'hay')
  )
    return;
  const need = winterNeed(st, hh),
    short = need > Stores.heldOf(hh, 'hay');
  log(
    st,
    `${f.name} has its hay in: ${Math.round(Stores.heldOf(hh, 'hay'))} for a winter's need of ${Math.round(need)}${short ? '; it is short' : ''}.`,
    {
      kind: 'hay',
      n: Math.round(Stores.heldOf(hh, 'hay')),
      ...atHousehold(st, hh),
    },
  );
}
// At the year's start (sim/clock, CALENDAR: meadowsSpring): the meadows are grass again.
function meadowsSpring(st: State) {
  for (const f of st.farmsteads) {
    for (const m of f.meadows) {
      m.stage = 'grass';
      m.mown = null;
      m.held = 0;
    }
    if (f.wild) f.wild = [];
  }
}
// Mown hay spoils (VB-2001; design.md, Goods and the farming year, Risk; Kim, 27 Nov; Kim 20 Dec 2026: by wet and warmth, not the
// frost): each game day (sim/clock), the hay lying on a mown meadow loses the day's share on its tile (sim/lying keepToday), by
// sim/lying's lossOver as a load lying out does (in its loads, TRAVEL.hay units a load), booked to the farm's household as that
// load's loss is (the event lyingSpoilt); worn under
// LYING.quantum, what is left rots and the meadow is aftermath. `days` over one: so many days at once (a test).
function hayDecay(st: State, days = 1) {
  for (const f of st.farmsteads)
    for (const m of f.wild ? [...f.meadows, ...f.wild] : f.meadows) {
      VB.count.outDecay++;
      if (m.stage !== 'mown' || !(m.held > 0)) continue;
      const n = lossOver(m.held / TRAVEL.hay, keepToday(st, m.tile, days)) * TRAVEL.hay;
      if (!(n > 0)) continue;
      if (f.household !== null)
        emit(st, 'lyingSpoilt', { owner: { type: 'household', id: f.household }, good: 'hay', n });
      if (n < m.held - 1e-9) {
        m.held -= n;
        continue;
      }
      m.stage = 'aftermath';
      m.held = 0;
      if (f.household !== null) log(st, `Hay left lying at ${f.name} has rotted.`, { kind: 'hayRotted', ...atFarm(f) });
    }
}
// A meadow is mown in the haymaking window while the household wants hay; its hay is carried in once dry
// (sim/meadows). Asked at the farm: whether hay is wanted is the household's, once for all its meadows.
// The mowing job of meadow m (one of the farm's own, `of` 'm', or a place of the year, 'w'), once posted.
const mowJob = (st: State, f: Farmstead, m: Meadow, of = 'm') => st.jobs.get(`mow:f${f.id}.${of}${m.id}`);
// The hay under the scythe (Kim, 12 Dec): the grass standing on the farm's meadows whose mowing is posted, each its part (mowPart), counted
// as held when a further meadow is asked of, so that none is begun for hay the posted ones will bring.
const underScythe = (st: State, f: Farmstead) => {
  let n = 0;
  for (const [ms, of] of [
    [f.meadows, 'm'],
    [f.wild ?? [], 'w'],
  ] as const)
    for (const m of ms) {
      const j = m.stage === 'grass' ? mowJob(st, f, m, of) : undefined;
      if (j) n += grassOf(st, m.tile) * (j.part ?? 1);
    }
  return n;
};
// The share of meadow m's grass a mowing posted now is for (Kim, 12 Dec: the last meadow is mown only so far as its hay is wanted): the
// hay still short, with `scythe` counted as held, over what stands, from PART_LEAST to all; posted with the job as its hours and `part`
// (mowDone).
const PART_LEAST = 0.25;
function mowPart(st: State, hh: Household, f: Farmstead, m: Meadow, scythe: number) {
  const g = grassOf(st, m.tile),
    share = g > 0 ? Math.max(PART_LEAST, Math.min(1, hayShort(st, f, hh, scythe) / g)) : 1;
  return share < 1 ? { hours: KINDS.mow.hours * share, part: share } : {};
}
function meadowWork(st: State, hh: Household, f: Farmstead, c: Cal, post: Post) {
  // whether hay is wanted, asked once, and only when a meadow could be mown now (VB-227): for a meadow whose mowing is posted, by the
  // hay held; for one not yet posted, with the hay under the scythe counted as held, the meadows posted now included
  let hayW: boolean | null = null,
    scythe = -1;
  const begunWant = () => (hayW === null ? (hayW = hayWanted(st, f, hh)) : hayW);
  const scytheNow = () => (scythe < 0 ? (scythe = underScythe(st, f)) : scythe);
  const want = () => hayWanted(st, f, hh, scytheNow());
  const planned = !!herdPlanOf(hh); // its head has said which meadows are mown, once each, and no other grass (sim/herdplan)
  // a second mowing (Kim, 2 Dec): a meadow mown and carried whose grass has grown again to RECUT of its cap is closed to the herds and
  // mown again, while hay is wanted (m.mown keeps the day of the mowing before, until the next)
  if (haying(c) && !planned)
    for (const m of f.meadows)
      if (m.stage === 'aftermath' && grassOf(st, m.tile) >= RECUT * grassCap(st.w, m.tile) && want()) {
        m.stage = 'grass'; // m.mown keeps the first mowing's day
      }
  const work = (m: Meadow, of: string) => {
    const posted = !!mowJob(st, f, m, of),
      picked = mowPicked(st, hh, m.tile);
    for (const [key, kind] of meadowJobs(f, m, c, picked ?? (posted ? begunWant : want), of)) {
      const part = kind === 'mow' && !posted && !picked ? mowPart(st, hh, f, m, scytheNow()) : {};
      post(key, m.tile, { meadow: m, farm: f, ...part }, kind);
      if (kind === 'mow' && !posted) scythe = scytheNow() + grassOf(st, m.tile) * (part.part ?? 1);
    }
  };
  for (const m of f.meadows) work(m, 'm');
  if (
    haying(c) &&
    !planned &&
    !f.meadows.some((m) => m.stage === 'grass') &&
    !(f.wild ?? []).some((m) => m.stage === 'grass') &&
    want()
  )
    wildHay(st, f, hh);
  for (const m of f.wild ?? []) work(m, 'w');
}
// ---- hay off the farm's own land (Kim, 2 Dec): a household still wanting hay with its own meadows mown mows the best tile of grass within
// REACH steps' walk of the house that it may take in (sim/territory freeFor: unclaimed land, or its village's outland), first come first
// served: a tile another farm is mowing, or whose hay lies on it, is not taken; mown and carried, it may be mown again once its grass has
// grown (Kim, 2 Dec). Open meadow, marsh or heath (SITE), none in use, not a house or the green, with WILD_MIN of grass standing at least.
// The farm's places of the year (f.wild), cleared at the year's start (meadowsSpring). ----
const WILD_MIN = TRAVEL.load * TRAVEL.hay,
  RECUT = 0.5;
// The tiles another farm is mowing this year, or whose hay lies on them (first come, first served).
function wildTaken(st: State) {
  const taken = new Set<number>();
  for (const g of st.farmsteads) for (const m of g.wild ?? []) if (m.stage !== 'aftermath') taken.add(m.tile);
  return taken;
}
// Why farm f may not mow tile t as a place of the year, or null (the rules above; `player`: the player's plan, which takes any tile of
// grass the Yield overlay shows, groundGrass, and does not ask the grass standing before the haymaking: it grows until then).
function wildWhy(st: State, f: Farmstead, t: number, taken = wildTaken(st), built = builtTiles(st), player = false) {
  const w = st.w;
  if (t === f.house || w.river[t] || w.water[t] || !(player ? groundGrass(w, t) : meadowGround(w, t)))
    return `there is no grass to mow at ${t}`;
  if (st.used.has(t) || built.has(t)) return `the land at ${t} is in use`;
  if (taken.has(t)) return `another farm mows the grass at ${t}`;
  if (!freeFor(st, t, f.village)) return `the grass at ${t} is not the household's to mow`;
  if ((!player || haying(cal(st.t))) && grassOf(st, t) < WILD_MIN) return `too little grass stands at ${t}`;
  return null;
}
// A place of the year at tile t for farm f (f.wild).
function addWild(st: State, f: Farmstead, t: number) {
  const list = (f.wild ??= []);
  list.push({ id: list.length, tile: t, stage: 'grass', inherent: grassCap(st.w, t) / HAY, mown: null, held: 0 });
}
function wildHay(st: State, f: Farmstead, hh: Household) {
  const w = st.w,
    taken = wildTaken(st);
  const built = builtTiles(st);
  let best = -1,
    bs = -Infinity;
  for (const [t, d] of bfs(w, f.house, REACH, walkable(w)).dist) {
    if (d < 1 || wildWhy(st, f, t, taken, built) !== null) continue;
    const s = grassOf(st, t) / HAY - 0.06 * d;
    if (s > bs) {
      bs = s;
      best = t;
    }
  }
  if (best < 0) return;
  addWild(st, f, best);
}
// The arguments of this module's verbs (sim/commands), declared beside their handlers: rows of src/types.ts's VerbArgs.
declare module '../types.ts' {
  interface VerbArgs {
    mowWild: Record<string, any>;
  }
}
// Make hay on any grass tile (Kim, 2 Dec): the player's task of hay at a tile of grass that is no meadow of the farm's mows it as a place
// of the year (f.wild), as the head's own search above would; the verb lays the place out once the haymaking has opened.
register('mowWild', {
  name: 'Mow wild grass',
  does: "Make hay on a tile of grass that is not one of the farm's meadows.",
  check: (st: State, c) => {
    const dead = notLivingWhy(st, c.actor as number);
    if (dead) return dead;
    const hid = st.pawns[c.actor as number].household,
      f = hid === null ? null : (farmsOf(st, hid)[0] ?? null);
    if (!f) return 'the pawn has no farm';
    if (!haying(cal(st.t))) return 'it is not the haymaking';
    return wildWhy(st, f, c.target, undefined, undefined, true);
  },
  run: (st: State, c) => {
    const hid = st.pawns[c.actor as number].household as number;
    addWild(st, farmsOf(st, hid)[0], c.target);
  },
});
// The job kinds (sim/kinds joins them into KINDS; a kind's fields are described there).
const KINDS: Record<string, JobKind> = {
  meadow: kind({
    words: {
      verb: 'Clearing a hay meadow',
      go: 'Going to clear a meadow',
      name: 'Clear a hay meadow',
      label: 'Meadow',
    },
    where: {
      at: ['land'],
      needs: [],
      gives: ['meadow', 'stone'],
      anim: 'hoe',
      field: true,
      spot: onField,
    },
    work: {
      hours: 4,
      hands: Infinity,
      type: 'tilling',
      project: true,
    },
    find: {
      available: landProject,
    },
    ends: {
      worked: workStake,
      done: (st: State, j: Job, hh: Household) => {
        const plan = onProject(st, j);
        if (plan) finishMeadow(st, j.farm, hh, plan);
      },
    },
  }),
  mow: kind({
    words: {
      verb: 'Mowing hay',
      go: 'Going to mow a meadow',
      name: 'Mow a meadow',
      label: 'Mowing',
    },
    where: {
      at: ['meadow'],
      needs: [],
      gives: ['hay'],
      anim: 'mow',
      field: true,
      spot: onField,
    },
    work: {
      hours: 16,
      hands: Infinity,
      type: 'harvest',
    },
    find: {
      available: meadowWork,
    },
    value: {
      urgency: (st: State, j: Job, c: Cal, U) => U.mow + Math.max(0, hayDay(c)) / U.mowPerDay,
    },
    ends: {
      done: (st: State, j: Job, hh: Household, c: Cal) => mowDone(st, j, hh, c),
    },
  }),
  hay: kind({
    words: {
      verb: 'Gathering the hay',
      go: 'Going for the hay',
      name: 'Bring in hay',
      label: 'Hauling hay',
    },
    where: {
      at: ['meadow'],
      needs: ['hay'],
      gives: ['hay'],
      anim: 'gather',
      spot: onTile('field'),
    },
    work: {
      hours: 1.5,
      hands: Infinity,
      type: 'harvest',
    },
    find: {
      available: meadowWork,
    },
    value: {
      urgency: (st: State, j: Job, c: Cal, U) => U.haul,
    },
  }),
  // The hay left lying (a carrier fallen on the road, a moving house's left at its landing, sim/camp; VB-1814): a goal of the household's
  // while any lies (sim/lying BRING), its piles the stray method's (the hay's goal takes them up too while its meadow is mown), brought
  // to the barn on a cart where one is free and the pile is more than a back load; delivered as every load of hay (the hay's `deliver`).
  leftHay: kind({
    words: {
      verb: 'Taking up hay',
      go: 'Going for hay left lying',
      name: 'Fetch hay left lying',
      label: 'Hay',
    },
    where: {
      at: ['road'],
      needs: [],
      gives: ['hay'],
      anim: 'gather',
    },
    work: {
      hours: 0.5,
      hands: 1,
      type: 'harvest',
    },
    value: {
      urgency: (st: State, j: Job, c: Cal, U) => U.haul,
    },
  }),
};
M_sim_methods.bring(KINDS.leftHay, 'hay', {
  cart: true,
  back: TRAVEL.load,
  look: 'hay',
  words: 'Carrying hay to the barn',
});
// The hay as a goal (VB-1812; design.md section 7, The task as a plan): the cocks raked onto the cart (fetched first while they are more
// than a back load) or the back, by the rule of every load of hay (hayLoad), carried to the barn, and back for more while the meadow
// holds hay; the stooks' rule (sim/fieldwork) for a load cut.
const cocks = (g: Goal) => (g.job.meadow.stage === 'mown' ? g.job.meadow.held : 0);
M_sim_methods.carry(KINDS.hay, 'hay', {
  look: 'hay',
  words: 'Carrying hay to the barn',
  deliver: (st: State, j: Job, hh: Household, f: Farmstead, a: Agent) => hayIn(st, j.meadow, hh, f, a),
  name: 'from the cocks',
  op: 'rake',
  source: true,
  why: 'no hay in the meadow',
  cart: true,
  reload: TRAVEL.hayReload,
  setDown: (st: State, j: Job, a: Agent) => {
    hayLaid(j.meadow, Hand.held(a)); // a load cut at the meadow goes back with the cocks
  },
  run: (st: State, j: Job, g, at: number, a: Agent, cap: number) => hayLoad(j.meadow, cap),
  met: (st: State, g: Goal) => g.job.meadow.stage !== 'mown',
});
// the hay the cocks still standing hold, in loads (TRAVEL.hay of hay a unit), no more than TRAVEL.hayCart a trip: the plan's reckoning
// of its trips (sim/estimate tripsOf)
KINDS.hay.carried = (st: State, j: Job) => (j.meadow.stage === 'mown' ? j.meadow.held / TRAVEL.hay : 0);
KINDS.hay.tripMost = TRAVEL.hayCart / TRAVEL.hay;
KINDS.hay.can = {
  source: (st: State, g) => cocks(g) > 1e-9,
  cartPays: (st: State, g) => cocks(g) > TRAVEL.load * TRAVEL.hay,
};
// ---- the goal (VB-1777): one meadow's hay from its mowing (after the meadow's clearing, a project's) until it is home (VB-1650), a
// task at a tile carried by these kinds' methods (sim/kinds GOALS joins it; a meadow project's tile, a marked or free one, is the
// registry's reading: `mark`, `project`) ----
// The haymaking window (sim/windows HAYING): its opening and its end, this year's or next year's once this year's is over (`next`).
const hayWindow = (st: State) => hoursOf(st, HAYING);
// The loads of a carrying of `amount` of hay at a back's load (TRAVEL.load rations; hay TRAVEL.hay a ration).
const loads = (amount: number, per: number) => Math.max(1, Math.ceil(amount / per - 1e-9));
// The mowings this year of tile `tile` as a place of the year of household hid's farms (f.wild), in their order.
const wildOn = (st: State, hid: number | null, tile: number) =>
  farmsOf(st, hid).flatMap((f) => (f.wild ?? []).filter((m) => m.tile === tile).map((m) => ({ f, m })));
// Any other tile of grass the farm may mow (Kim, 2 Dec), or null: a place of the year once the haymaking opens (mowWild)
// (not a tile the head has marked for its next meadow, nor one a meadow project is clearing: those are the meadow's to make).
function freshAt(st: State, hid: number | null, tile: number) {
  const f = farmsOf(st, hid)[0],
    plan = st.plans.households.get(hid as number);
  if (!f || (plan && plan.tiles && plan.tiles.meadow === tile)) return null;
  if (Projects.projectsOf(st, 'household', hid as number).some((p: ProjectPlan) => p.steps[p.open]?.place === tile))
    return null;
  if (wildWhy(st, f, tile, undefined, undefined, true) !== null) return null;
  // a tile the head's verb would begin a hay meadow on stays the meadow's (VB-1651: cleared, then mown): the grass elsewhere is mown as it stands
  const holder = st.households[hid as number].holder,
    cmd = { actor: holder, verb: 'project', target: hid, args: { what: 'meadow', tile }, source: 'player' };
  return holder === null || VERBS.project.check(st, cmd as any) === null ? null : { f, m: null, tile, wild: true };
}
// The work of a year's hay on ground of fertility `fert`: its mowing, then its carrying home by its loads
const hayWork = (fert: number) => [
  { kind: 'mow', hours: KINDS.mow.hours, n: 1 },
  { kind: 'hay', hours: KINDS.hay.hours, n: loads(HAY * fert, TRAVEL.load * TRAVEL.hay) },
];
const hay: GoalKind = {
  noun: 'meadow',
  // its act on the tile ring and in the plan (page/ui2land, page/ui2plan; sim/kinds TileAct)
  tileAct: {
    name: 'Make hay',
    short: 'Make hay',
    icon: 'good:hay',
    offer: 'Make hay here',
    fresh: 'Make a hay meadow here',
    done: 'the meadow is mown and its hay brought home',
    recipe: { at: ['meadow'], needs: [], gives: ['hay'] },
  },
  mark: 'meadow',
  project: meadowProject,
  kinds: ['meadow', 'mow', 'hay'],
  which: ['home', 'closed', 'rotted', 'gone'],
  // a tile mown already as a place of the year and planned again: `mown`, the mowings done there then, so that the task is for the next
  args: (g, st: State, id: number) => {
    const n = wildOn(st, st.pawns[id].household, g.hay).filter(({ m }) => m.stage === 'aftermath').length;
    return n ? { mown: n } : {};
  },
  // the farm's meadow there; the mowing under way there; the last one done, for a task it ends; else grass to mow, for the first time or again
  at: (st: State, hid: number | null, tile: number, task?: PawnTask | null) => {
    for (const f of farmsOf(st, hid)) for (const m of f.meadows) if (m.tile === tile) return { f, m };
    const wild = wildOn(st, hid, tile),
      done = wild[wild.length - 1];
    for (const x of wild) if (x.m.stage !== 'aftermath') return x;
    if (done && task && wild.length > (task.mown ?? 0)) return done;
    return freshAt(st, hid, tile) ?? (task ? null : (done ?? null));
  },
  none: (tile: number) => `there is no meadow of the household's nor a meadow project at ${tile}`,
  why: (st: State, { m }, tile: number) =>
    !m
      ? hayOver(cal(st.t))
        ? 'the haymaking is over for this year'
        : null
      : m.stage === 'aftermath'
        ? `the hay of the meadow at ${tile} is in`
        : m.stage === 'grass' && hayOver(cal(st.t))
          ? 'the haymaking is over for this year'
          : null,
  // the mowing from the window's opening, the carrying once the hay has dried (DRY_DAYS), by its loads
  steps: (st: State, hid, where) => {
    const m = where.m,
      win = hayWindow(st),
      per = TRAVEL.load * TRAVEL.hay,
      out: GoalStep[] = [];
    if (m && m.stage === 'aftermath') return out;
    if (m && m.stage === 'mown')
      return [
        {
          kind: 'hay',
          hours: KINDS.hay.hours,
          n: loads(m.held, per),
          from: (m.mown + DRY_DAYS) * DAY + WORK[0],
          what: 'the hay dry',
        },
      ];
    const fert = m
      ? m.inherent
      : where.wild
        ? grassCap(st.w, where.tile) / HAY
        : meadowFert(st.w, where.plan ? where.plan.steps[where.plan.open].place : where.tile);
    const [mow, carry] = hayWork(fert);
    out.push({ ...mow, from: win.opens, what: 'the haymaking' });
    out.push({ ...carry, from: win.opens + DRY_DAYS * DAY, dries: DRY_DAYS, what: 'the hay dry' });
    return out;
  },
  gone: (st: State, { m }) => {
    if (!m) return hayOver(cal(st.t)) ? 'closed' : null; // a tile of grass not yet laid out
    if (m.stage === 'aftermath') return frostSeen(st) !== null ? 'rotted' : 'home';
    return m.stage === 'grass' && hayOver(cal(st.t)) ? 'closed' : null;
  },
  deadline: (st: State) => {
    const win = hayWindow(st);
    return { t: win.close, what: `the end of haymaking${win.later ? ' next year' : ''}` };
  },
  // a tile of grass the farm does not mow yet: laid out as a place of the year once the haymaking opens (mowWild)
  act: (st: State, id: number, where) =>
    where.wild && haying(cal(st.t))
      ? { actor: id, verb: 'mowWild', target: where.tile, args: null, source: 'player' }
      : null,
  // the household's rule that holds the mowing back: no hay wanted
  hold: (st: State, hid, where, y) =>
    where.m &&
    y.kind === 'mow' &&
    !mowPicked(st, st.households[hid], where.m.tile) &&
    !hayWanted(
      st,
      where.f,
      st.households[hid],
      mowJob(st, where.f, where.m, where.f.meadows.includes(where.m) ? 'm' : 'w') ? 0 : underScythe(st, where.f),
    )
      ? ['hay']
      : null,
};
jobs('sim/meadows', KINDS, { meadow: 120, mow: 150, hay: 160, leftHay: 800 });
goals('sim/meadows', { hay });
sharedRule('sim/meadows', 'farm', 10, meadowWork);
export {
  meadowIdleWhy,
  leaveMeadow,
  KINDS,
  DRY_DAYS,
  meadowWork,
  HAY,
  hayWanted,
  hayShort,
  hayLostToWinter,
  hayLoad,
  hayLaid,
  meadowsSpring,
  hayDecay,
  meadowFert,
  expectedHay,
  chooseMeadow,
  meadowOptions,
  hayWork,
  MAX as MEADOW_MAX,
  FAR as MEADOW_FAR,
  meadowWhy,
  meadowWhys,
  pickMeadow,
  beginMeadow,
  needsMeadow,
  feedsOneMore,
  addMeadow,
  meadowProject,
  placeMeadows,
  meadowAt,
};

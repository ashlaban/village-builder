// @sys sim/scenarios: the founders (and solo, hamlets), heirs and populous scenarios and the initial simulation state
import { burnBySeason, agedHouse } from './house.ts';
import type { State, World, Pawn, Union, Farmstead, Household, LaidVillage, Village, FieldStage } from '../types.ts';
import { B } from '../world/biomes.ts';
import { sizeAsked } from '../world/grid.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import { YEAR, DAY, TICKS, ECON, TESTBED, SEASON_DAYS, YEAR_DAYS, SHOWN_DOY, cal } from './rules.ts';
import { CROPS, ROTATIONS, openGround as farmable, clearable } from './crops.ts';
import { meadowGround } from './grazing.ts';
import { seal } from './registry.ts';
import { issue } from './commands.ts';
import { fromState, drawer, seeding, splitStreams } from './rng.ts';
import { bfs, hexSteps, landComponents } from './hex.ts';
import { walkable } from './walking.ts';
import * as M_sim_water from './water.ts';
import { layWay } from './paths.ts';
import { settlementGenerator, findSite } from './layout.ts';
import * as ByHand from './byhand.ts';
import { seedOwners } from './ownership.ts';
import * as M_sim_records from './records.ts';
import type { PersonIn } from './records.ts';
import {
  newAgent,
  rebuildLiving,
  person,
  marry,
  nameKit,
  makeHousehold,
  joinHousehold,
  log,
  age,
  record,
  atHousehold,
} from './records.ts';
import * as M_sim_climate from './climate.ts';
import { buildHours } from './villagehours.ts';
import * as M_sim_weather from './weather.ts';
import { seedTraits } from './traits.ts';
import * as M_sim_skills from './skills.ts';
import { seedAsking } from './wishes.ts';
import { seedOutland } from './territory.ts';
import { stake } from './stakes.ts';
import { initFront } from './spread.ts';
import { seedBroken } from './fieldrec.ts';
import * as Toolset from './toolset.ts';
import { foundersHerds, hamletsHerds, populousHerds, heirsHerds } from './herds.ts';
import { seedStorehouses, noStorehouse } from './storehouse.ts';
import { dailyNeed, seedNeed } from './hunger.ts';
import { startQuern } from './quern.ts';
import { yearlyRations, fieldsWanted, fieldProject, pickField } from './fieldplans.ts';
import { restagger } from './courses.ts';
import { placeMeadows, meadowAt, MEADOW_FAR } from './meadows.ts';
import * as M_sim_passage from './passage.ts';
import { initDeer } from './deer.ts';
import * as M_sim_textile from './textile.ts';
import { birthright } from './farmclaims.ts';
import * as M_sim_building from './building.ts';
import { seedBarns, noBarn } from './building.ts';
import { seedByres, noByre } from './byrehouse.ts';
import { seedAldermen } from './meetings.ts';
import { seedWells } from './wells.ts';
import { seedVillageWells } from './green.ts';
import { makeCamp } from './camp.ts';
import * as M_sim_carts from './carts.ts';
import { makeProject } from './projectplans.ts';
import * as M_sim_sites from './sites.ts';
import { placeAtHome } from './agents.ts';
import { startHeads } from './seasonal.ts';
import { seedPlans, emptyPlans } from './plans.ts';
import { refreshRoles, countDemand } from './heirs.ts';
import * as M_sim_courting from './courting.ts';
import { initCulture } from './society.ts';
import * as M_sim_settle from './settle.ts';
import { foundersHouseholds, soloHousehold, FOUNDERS, drawSize, populousHouseholds, handHouseholds } from './people.ts';
import type { HandPerson } from './people.ts';
import { seedFences, STRUCTURE } from './belongings.ts';
import { tileRand } from './names.ts';
import { formed } from './forms.ts';
// The village fields this module owns, declared beside their code (the shared record is src/types.ts's Village; TypeScript merges them).
declare module '../types.ts' {
  interface Village {
    founded: any;
  }
}

// What a kit lacks that a State has: the live indexes and caches built after its people. Typed false, so that a test of one narrows a State | Kit to State.
type Bare = {
  t?: number;
  living?: false;
  liveHouseholds?: false;
  edges?: false;
  crowdN?: false;
  agents?: false;
  peopleCheck?: false;
  idx?: false;
};
// A scenario's kit while its people are made (sim/records person, marry, makeHousehold): the stream, the names drawn, the pawns and unions.
export type Kit = ReturnType<typeof nameKit> & { pawns: Pawn[]; unions: Union[] } & Bare;
const kitOf = (rand: () => number): Kit => ({ pawns: [], unions: [], ...nameKit(rand) });
// A farm of the heirs' scenario left empty before play: the farm, years empty, its line, its fields' stage and its state.
type Gone = [Farmstead, number, number, FieldStage, boolean];
function leftEmpty([f, years, line, stage, ruin]: Gone) {
  f.household = null;
  f.ruin = ruin;
  f.emptySince = -years * YEAR;
  f.line = line;
  f.condition = Math.max(0.08, 1 - years * 0.075);
  for (const fd of f.fields) fd.stage = stage;
}
type Gen = ReturnType<typeof settlementGenerator>;
type Comp = ReturnType<typeof landComponents>;
type Stream = ReturnType<typeof fromState>;
// What was placed by hand for the 'manual' scenario (seedManual).
type Place = {
  village?: number;
  farms?: number;
  fields?: boolean; // a village's farms with the fields the generator finds them
  farm?: number;
  fill?: string;
  green?: number;
  field?: number;
  meadow?: number;
  pawn?: number;
  sex?: string;
  age?: number;
  servant?: boolean;
  people?: HandPerson[]; // a farm's household set out person by person (sim/people listedHousehold)
  of?: number; // a field's or meadow's farm, by its house: painted for it in the editor, however far
  way?: number[];
  stage?: number;
};
// seed()'s options: a spring start, rye for every village, the solo settler's site and whether it plans by hand.
type SeedOpts = { spring?: boolean; week?: number; rye?: boolean; site?: number; hand?: boolean };
// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/scenarios', {
  holds: { group: 'land' },
  settled: { group: 'land' },
});

// The end of seeding: a stream for each system, then the living's traits and each household's head (VB-254), and their skills
// (VB-475), from the stream `traits`.
// Also for a state made outside the scenarios (tests/lib/tiny.js).
function startStreams(st: State, seedNum: number) {
  splitStreams(st, seedNum);
  M_sim_passage.unshut(st); // a world seeded again holds no closed field of the run before
  M_sim_weather.seedWeather(st, cal(st.t)); // last year's seasons and this spring's (VB-354), from the weather's own stream
  const c = cal(st.t),
    W = M_sim_weather;
  M_sim_climate.seedClimate(st, c, c.season >= 2 ? W.winterAhead(st) : W.season(st, 3, 1)[0]); // the winter in course (VB-807)
  seedTraits(st);
  startHeads(st);
  seedAsking(st); // each who seeks, or will, on its asking day (VB-823)
  M_sim_courting.seedCourtships(st); // nobody courts at the start (VB-036)
  M_sim_skills.seedSkills(st); // each pawn's skill at each type of work (VB-475), after the heads' draws
}

// The rotation a founders' village is given (every village is given one).
function rotationIn(rotations: Map<number, string>, vid: number) {
  const r = rotations.get(vid);
  if (r === undefined) throw new Error(`village ${vid} has no rotation`);
  return r;
}
const VILLAGE_SPACING = 10; // steps between village centres
// Hamlets (Kim, 2 Jan 2027: the first real scenario; design.md, Starting scenarios): the founders with a meagre start. `farms` households
// over `villages` villages as evenly as they go, each green within `reach` walking steps of the first's (3 hours) and `apart` steps from
// any other (the second number where land is short); `food` of a year's rations each
// where the founders bring a year's, so that it lasts until the first harvest is home (Kim, 2 Jan 2027: "they should start with
// stores", not with cleared land); barley for one field each, and on one farm of a village a field's seed of its other crop. Its few
// animals: sim/herds hamletsHerds. Starting values: the villages, the farms and what is left out are Kim's, `reach` and `food` are not.
// @tunable HAMLETS: how many farms and villages the scenario has, how far apart, and the food each household brings
const HAMLETS = {
  farms: 10,
  villages: 4,
  min: 2,
  reach: 24,
  apart: [VILLAGE_SPACING, 7],
  food: 0.67,
};
// Founders; or `solo`, one settler alone on a village of one farm, landed with what a founders household of the village brings; or `hamlets`.
// hand (solo; VB-1651): the settler is planned by hand, and lands with no field or meadow under way.
function seedFounders(
  w: World,
  seedNum: number,
  scenario: 'founders' | 'solo' | 'hamlets' = 'founders',
  site = -1,
  hand = false,
) {
  const solo = scenario === 'solo',
    poor = scenario === 'hamlets';
  const S = fromState((seedNum * 2654435761) ^ 0x51ed),
    rand = drawer(S);
  const comp = landComponents(w),
    minLand = Math.round((1500 * sizeAsked(w)) / (280 * 200)); // the required land mass scales with the map
  // site: the tile the player chose for the settler's farm (solo; sim/landing reads it), in place of the search's
  const center = site >= 0 ? site : findSite(w, rand, comp, (i: number) => comp.size[comp.id[i]] >= minLand);
  if (center < 0) throw new Error('No village site found');
  let gen;
  if (solo) {
    gen = settlementGenerator(w, rand, true);
    gen.addVillage(center, 1, site >= 0 ? site : -1); // a landing chosen: the house on that very tile (Kim, 1 Dec)
  } else if (poor) gen = hamlets(w, rand, comp, center, minLand);
  else {
    const n = () => FOUNDERS.farmsMin + ((rand() * FOUNDERS.farmsSpan) | 0);
    gen = villagesNear(w, rand, comp, center, minLand, [n(), n()], FOUNDERS.farmsMin, NEAR.reach).gen;
  }
  const { used, farmsteads, villages } = gen.finish();
  const village = villages[0],
    second = villages[1] || null;
  const R = kitOf(rand);
  const households = solo ? soloHousehold(R, farmsteads) : foundersHouseholds(R, farmsteads);
  const st = makeState(w, S, R, households, farmsteads, villages, used, scenario);
  initCulture(st, null, { kinLimit: 'close' });
  countDemand(st);
  st.makeFields = true;
  if (poor) hamletsStores(st, villages);
  else foundersStores(st, villages, solo);
  if (poor) hamletsHerds(st);
  else foundersHerds(st, solo); // solo: its one farm keeps the first household's herd, though it stands alone
  seedOutland(st, false); // newcomers claim their outland on arrival; it is theirs at the first meeting
  const n = R.pawns.length,
    who = n === 1 ? 'A settler lands and founds' : `${n} settlers land and found`;
  log(st, `${who} ${listed(villages.map((v) => v.name))}.`, {
    kind: 'settled',
    n,
    village: village.id,
  });
  M_sim_carts.seedCarts(st, false);
  startStreams(st, seedNum);
  if (solo) landAlone(st, hand); // no cottage stands: a shelter first, then the cottage (VB-1544, VB-1666)
  return st;
}
// What the founders (and the lone settler) bring: grain for a full year of rations, and seed for the fields the household wants.
// The crops (VB-353; VB-2093): the first village's farms bring barley and rye in three courses, the second's barley and peas by
// turns; where the map had no room for the second, the first's third farm grows the peas. One farm of the first village, the backup,
// carries a field's seed of peas that it does not sow (farm.keeps), so one bad year at the second does not lose the island its peas.
function foundersStores(st: State, villages: LaidVillage[], solo: boolean) {
  const [village, second] = villages,
    farms = farmsOf(st, village),
    rotationOf = turns(st, villages);
  for (const f of farms) if (!second && !solo && f === farms[2]) f.firstRotation = 'peas';
  const keyOf = (f: Farmstead) => f.firstRotation || rotationOf(f.village);
  const backup = second ? farms.at(-1) : farms[1];
  if (backup) st.farmsteads[backup.id].keeps = ['peas'];
  for (const hh of st.households) {
    const f = st.farmsteads[hh.farmstead],
      R = ROTATIONS[keyOf(f)].courses;
    hh.grain = { barley: yearlyRations(st, hh) };
    for (const k of R) if (k !== 'barley' && !CROPS[k].fallow) hh.grain[k] = CROPS[k].seed; // enough to hold the rotation (rotationOf)
    if (f.keeps) hh.grain.peas = CROPS.peas.seed;
    f.firstRotation = keyOf(f);
    const n = Math.ceil(fieldsWanted(st, hh) / R.length); // fields at each course
    hh.grain.barley += n * CROPS.barley.seed;
    for (const k of R) if (k !== 'barley' && !CROPS[k].fallow) hh.grain[k] = n * CROPS[k].seed;
    if (f.keeps && !R.includes('peas')) hh.grain.peas = CROPS.peas.seed;
  }
}
const farmsOf = (st: State, v: LaidVillage) => st.farmsteads.filter((f) => f.village === v.id);
// The villages take their rotation by turns, three courses with rye and barley with peas; gives a village's.
function turns(st: State, villages: LaidVillage[]) {
  const rotations = new Map<number, string>(villages.map((v, k) => [v.id, k % 2 ? 'peas' : 'three']));
  for (const v of st.villages) v.rotation = rotationIn(rotations, v.id);
  return (vid: number) => rotationIn(rotations, vid);
}
// "A", "A and B", "A, B and C"
const listed = (names: string[]) =>
  names.length < 2 ? names.join() : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
// HAMLETS.farms shared out evenly over n villages, those over (10 in 4: two) to villages drawn by lot.
function hamletSizes(rand: () => number, n: number) {
  const least = Math.floor(HAMLETS.farms / n),
    sizes = Array.from({ length: n }, () => least);
  for (let k = HAMLETS.farms % n; k > 0; k--) {
    const left = sizes.flatMap((x, v) => (x === least ? [v] : []));
    sizes[left[(rand() * left.length) | 0]]++;
  }
  return sizes;
}
// The hamlets laid; where the land has no room for so many villages so far apart, nearer each other, then its ten farms in one
// fewer, and so on (the fullest layout is kept).
function hamlets(w: World, rand: () => number, comp: Comp, center: number, minLand: number) {
  let best = null;
  lay: for (let n = HAMLETS.villages; n > 0; n--)
    for (const apart of HAMLETS.apart) {
      const laid = villagesNear(
          w,
          rand,
          comp,
          center,
          minLand,
          hamletSizes(rand, n),
          HAMLETS.min,
          HAMLETS.reach,
          apart,
        ),
        score = laid.gen.farmsteads.length + (laid.fits ? HAMLETS.farms : 0);
      if (!best || score > best.score) best = { gen: laid.gen, score, gate: w.gate, yard: w.yard };
      if (score >= 2 * HAMLETS.farms) break lay;
    }
  if (!best) throw new Error('No village site found');
  w.gate = best.gate;
  w.yard = best.yard;
  return best.gen;
}
// What the households of a hamlet bring (HAMLETS): food for part of a year and the seed of one field of barley; its first farm also a
// field's seed of each other crop of the village's rotation. The rest farm barley alone until they come by the seed (sim/rotations rotationOf).
function hamletsStores(st: State, villages: LaidVillage[]) {
  const rotationOf = turns(st, villages);
  for (const v of villages)
    farmsOf(st, v).forEach((f, k) => {
      if (f.household === null) return;
      const hh = st.households[f.household];
      Toolset.setCondition(hh, 'ploughshare', Toolset.WEAR.wooden); // no iron share (Kim: "no ox plow"): a wooden tool, no team to draw it
      hh.grain = { barley: Math.round(HAMLETS.food * yearlyRations(st, hh)) + (CROPS.barley.seed ?? 0) };
      for (const c of k ? [] : ROTATIONS[rotationOf(v.id)].courses)
        if (c !== 'barley' && !CROPS[c].fallow) hh.grain[c] = CROPS[c].seed ?? 0;
    });
}
// The villages of Founders (VB-2093; design.md, Starting scenarios, Kim 28 Nov) and of Hamlets: one of each of `sizes` farms, each green
// after the first on the same land within `reach` walking steps of it and at least `apart` steps off them all. A site
// that held fewer than `min` farms is set aside and the next tried, up to `tries` times; the best layout found is kept, so a map with too
// little room starts with smaller villages (or fewer) rather than none. Before its finish() a generator
// writes to the world only its houses' gates (w.gate, afresh for each): the best layout's are put back.
const NEAR = { reach: 40, tries: 12 };
function villagesNear(
  w: World,
  rand: () => number,
  comp: Comp,
  center: number,
  minLand: number,
  sizes: number[],
  min: number,
  reach: number,
  apart = VILLAGE_SPACING,
) {
  const skipFirst = new Set<number>(),
    skip = new Set<number>();
  let a = center,
    best: { gen: Gen; score: number; fits: boolean; gate: World['gate']; yard: World['yard'] } | null = null;
  for (let k = 0; k < NEAR.tries && a >= 0; k++) {
    const gen = settlementGenerator(w, rand, true),
      near = bfs(w, a, reach, walkable(w)).dist,
      centres: number[] = [],
      got = sizes.map(() => 0);
    for (let v = 0, c = a; v < sizes.length && c >= 0; v++) {
      got[v] = gen.addVillage(c, sizes[v]).farmsteads.length;
      centres.push(c);
      if (v + 1 === sizes.length) break;
      c = findSite(
        w,
        rand,
        comp,
        (i: number) =>
          near.has(i) && !skip.has(i) && !gen.used.has(i) && centres.every((x) => hexSteps(w, x, i) >= apart),
      );
    }
    const fits = got.every((n) => n >= min),
      score = Math.min(...got) * 100 + got.reduce((x, y) => x + y, 0);
    if (got[0] && (!best || score > best.score)) best = { gen, score, fits, gate: w.gate, yard: w.yard };
    if (fits) break;
    if (got[0] < min || centres.length < sizes.length) {
      skipFirst.add(a);
      a = findSite(w, rand, comp, (i: number) => !skipFirst.has(i) && comp.size[comp.id[i]] >= minLand);
    } else centres.forEach((c, v) => got[v] < min && skip.add(c));
  }
  if (!best) throw new Error('No village site found');
  w.gate = best.gate;
  w.yard = best.yard;
  return best;
}
// The lone settler lands (VB-1544; the solo start): no cottage stands on its farm, which is at the rung of its shelter (f.rung
// 'shelter'), and its shelter is begun on the house tile (VB-1666; sim/building stakeShelter), raised by the settler's own work; it
// sleeps under the open sky until the shelter stands (sim/building roofless), and the cottage follows on the same tile as its farm's own
// site (sim/sites farmSite, VB-1937). Its first field is staked at the landing, as a settler household's is at its move (settleFarm), on
// the tile its head would pick (sim/fieldplans pickField). With `hand` (a
// player who plans by hand; Kim, 24 Nov 2026: "begin with nothing under way") nothing is: no field, no shelter, no cottage; the farm is
// a camp (sim/camp, VB-1655) until its head places the farmstead by its plan.
function landAlone(st: State, hand = false) {
  const hh = st.households[0],
    f = st.farmsteads[hh.farmstead],
    field = hand ? -1 : pickField(st, f, hh);
  f.rung = 'shelter';
  if (hand) {
    makeCamp(st, f); // VB-1655: a camp, nothing under way; the head places the farmstead by its plan
    noByre(st, f); // VB-1665: nor a byre
    noStorehouse(st, f); // VB-1898: nor a storehouse, nor a barn
    noBarn(st, f);
    return;
  }
  if (field >= 0) {
    stake(st, hh, field, 'field');
    makeProject(st, 'household', hh.id, fieldProject(st, hh, field));
  }
  M_sim_sites.farmSite(st, f); // its cottage, its farm's own site (VB-1937)
  M_sim_building.stakeShelter(st, f);
}
// Populous Villages: only villages, of three size bands, until the map holds the target population (POPULATION's first number a
// map size: 800 on a Medium or Large map) or has no site left, in which case it starts with fewer; on a Medium or Large map
// the first two villages are a large and a medium one, which take the best sites.
const POPULATION = { tiny: [130, 170], small: [320, 380], big: [800, 950] };
const BANDS = [
  [0.6, 2, 5],
  [0.3, 6, 10],
  [0.1, 12, 16],
]; // share of villages, farms from, farms to
const NOT_TOWN = ' (the market town, a test bed known to decay: not evidence that a town emerges)';
function seedPopulous(w: World, seedNum: number, testbed = false) {
  const S = fromState((seedNum * 2654435761) ^ 0x9091),
    rand = drawer(S);
  const [lo, hi] = POPULATION[sizeAsked(w) < 15000 ? 'tiny' : sizeAsked(w) < 40000 ? 'small' : 'big'],
    comp = landComponents(w);
  const gen = settlementGenerator(w, rand),
    centres: number[] = [],
    sizes: number[] = [],
    scores = new Float32Array(w.N).fill(NaN);
  let pop = 0;
  while (pop < lo) {
    let u = rand(),
      band = BANDS[BANDS.length - 1];
    for (const b of BANDS) {
      if (u < b[0]) {
        band = b;
        break;
      }
      u -= b[0];
    }
    if (lo >= POPULATION.big[0] && centres.length < 2) band = BANDS[2 - centres.length]; // a big map has a large and a medium village
    const farms = Math.min(band[1] + ((rand() * (band[2] - band[1] + 1)) | 0), Math.floor((hi - pop) / 9));
    const free = (i: number) =>
      comp.size[comp.id[i]] >= 60 && !gen.used.has(i) && centres.every((x) => hexSteps(w, x, i) >= VILLAGE_SPACING);
    const c = findSite(w, rand, comp, free, scores);
    if (c < 0) break;
    const laid = gen.addVillage(c, farms).farmsteads;
    if (laid.length) centres.push(c);
    for (const fid of laid) {
      sizes[fid] = drawSize(rand);
      pop += sizes[fid];
      if (sizes[fid] >= 7) gen.addField(fid); // a big household works a fourth field
    }
  }
  // The population is a target (Kim, 15 Nov): a map with too few sites is seeded with the villages it holds. Only a map that
  // holds no village at all is refused, since a run needs someone.
  if (!centres.length)
    throw new Error('Populous Villages: no village fits on this map; try a larger map or another seed');
  // the market town, a test bed known to decay and no evidence that a town emerges (VB-778): plot households packed at one village
  if (testbed) for (const f of ByHand.packPlots(w, gen, TESTBED, sizes)) sizes[f.id] = drawSize(rand);
  return standing(w, S, rand, gen, sizes, testbed ? 'market' : 'populous', seedNum);
}
// Placed by hand (the archipelago editor): `places`, each {village: tile, farms, fields}, a village laid by the generator about that
// tile, its farms bare or, with `fields`, each with the fields the generator finds it;
// {farm: tile, fill}, a house on that very tile (sim/byhand, farmAt) with a family as in Populous Villages, or by `fill` a 'couple',
// or no one, an 'empty' farm or a 'ruin', or with `people`, its household set out person by person; {green: tile}, a green and well
// for a village without (greenAt); {pawn: tile, sex, age, servant}, one more of the house on that tile (sim/people, handHouseholds);
// {field: tile} and {meadow: tile}, of the farm nearest, or of the farm whose house is `of` (fieldAt; sim/meadows, meadowAt); or
// {way: tiles, stage}, a worn way (sim/paths, layWay). Villages and farms are laid first, in their order, then the greens, the
// fields, the people, the meadows and the ways. Where a place finds no room the error's `place` is its index.
// Each place of `list` that names `key`, given to fn with its value: one fn refuses (no room) is no(its index).
function eachPlace<K extends keyof Place>(
  list: Place[],
  key: K,
  fn: (v: NonNullable<Place[K]>, p: Place, k: number) => unknown,
  no: (k: number) => never,
) {
  list.forEach((p, k: number) => {
    const v = p[key];
    if (v !== undefined && !fn(v, p, k)) no(k);
  });
}
const EMPTY: Record<string, [number, boolean, FieldStage]> = {
  empty: [3, false, 'fallow'],
  ruin: [15, true, 'scrub'],
}; // years empty, whether its house is a ruin, its fields' stage
// A farm laid by hand without the fields the generator found it (Kim, 20 Dec 2026): only what is placed is laid; the room for its fields
// was the test that a house may stand there, not a gift.
function bareFarm(gen: Gen, f: Farmstead) {
  const { used, fieldsAt } = gen;
  for (const fd of f.fields) {
    used.delete(fd.tile);
    fieldsAt.delete(fd.tile);
  }
  f.fields = [];
}
// The households placed by hand as newcomers (Kim, 20 Dec 2026): each its family and a year's grain with seed for the fields it holds
// and wants; no herds, fields, meadows, carts or looms beyond what was placed (meadows: laid by `meadows`), its outland claimed on arrival.
function handNewcomers(st: State, R: Kit, seedNum: number, meadows: () => void) {
  initCulture(st, null);
  countDemand(st);
  for (const hh of st.households) {
    const fields = Math.max(st.farmsteads[hh.farmstead].fields.length, Math.ceil(fieldsWanted(st, hh)));
    hh.grain = { barley: yearlyRations(st, hh) + fields * CROPS.barley.seed };
  }
  meadows();
  seedOutland(st, false);
  const n = R.pawns.length;
  log(st, `${n} ${n === 1 ? 'settler lands' : 'settlers land'}.`, { kind: 'settled', n });
  M_sim_carts.seedCarts(st, false);
  startStreams(st, seedNum);
}
// The farms (their ids) of a village or a farm placed at tile `at`; none where it finds no room. Only what is placed is laid: the
// generator's fields for them are not, but for a village asked for with its fields (the editor's cluster; Kim, 21 Dec 2026).
function layHomes(w: World, gen: Gen, p: Place, at: number, greens: number[]) {
  if (w.water[at]) return [];
  let made: number[] = [];
  if (p.farm !== undefined) {
    const f = ByHand.farmAt(w, gen, at, greens, true);
    if (f) made = [f.id];
  } else if (!gen.used.has(at)) made = gen.addVillage(at, p.farms ?? 0).farmsteads; // none asked: none laid
  if (!p.fields) for (const fid of made) bareFarm(gen, gen.farmsteads[fid]);
  return made;
}
function seedManual(w: World, seedNum: number, places: Place[] | null) {
  const S = fromState((seedNum * 2654435761) ^ 0x3d17),
    rand = drawer(S),
    gen = settlementGenerator(w, rand),
    sizes: number[] = [],
    fill: string[] = [],
    listed: HandPerson[][] = [];
  const list = places || [],
    no = (k: number): never => {
      throw Object.assign(new Error('No room for what was placed there'), { place: k });
    };
  const each = <K extends keyof Place>(key: K, fn: (v: NonNullable<Place[K]>, p: Place, k: number) => unknown) =>
    eachPlace(list, key, fn, no);
  const greens = list.flatMap((p) => (p.green === undefined ? [] : [p.green]));
  list.forEach((p, k: number) => {
    // villages and farms in the one order, as each takes its room from those after it
    if (p.village === undefined && p.farm === undefined) return;
    const at = p.farm !== undefined ? p.farm : p.village;
    if (at === undefined) return; // one of the two, as above
    const made = layHomes(w, gen, p, at, greens),
      f = p.farm !== undefined && made.length ? gen.farmsteads[made[0]] : null;
    if (!made.length) no(k);
    if (f && p.people) {
      fill[f.id] = 'listed'; // its people as set out, in place of a drawn family
      listed[f.id] = p.people;
      return;
    }
    if (f && p.fill && p.fill !== 'full') {
      fill[f.id] = p.fill;
      return;
    }
    for (const fid of made) sizes[fid] = drawSize(rand); // a family's size; its fields are only those placed (Kim, 20 Dec 2026)
  });
  if (!gen.farmsteads.length) throw new Error('Nothing is placed to live in');
  each('green', (t) => ByHand.greenAt(w, gen, t));
  each('field', (t, p) => ByHand.fieldAt(w, gen, t, p.of ?? -1));
  const pawns = list
    .map((p, k: number) =>
      p.pawn === undefined
        ? null
        : {
            k,
            sex: p.sex,
            age: (p.age ?? 0) | 0,
            servant: p.servant,
            farm: gen.farmsteads.findIndex((f) => f.house === p.pawn),
          },
    )
    .filter((x) => x !== null);
  const people = (R: Kit, farmsteads: Farmstead[]) => {
    const made = handHouseholds(R, farmsteads, sizes, fill, pawns, listed);
    if (made.refused >= 0) no(pawns[made.refused].k);
    for (const f of farmsteads) {
      // a farm left with no one stands empty, as one of the old farms does (seedHeirs)
      if (f.household !== null) continue;
      const [years, ruin, stage] = EMPTY[fill[f.id]] || EMPTY.empty;
      f.ruin = ruin;
      f.emptySince = -years * YEAR;
      f.line = null;
      f.condition = Math.max(0.08, 1 - years * 0.075);
      for (const fd of f.fields) fd.stage = stage;
    }
    return made.households;
  };
  // Only what is placed (Kim, 20 Dec 2026): newcomers, as the founders are (handNewcomers)
  const { used, farmsteads, villages } = gen.finish();
  const R = kitOf(rand);
  const st = makeState(w, S, R, people(R, farmsteads), farmsteads, villages, used, 'manual');
  handNewcomers(st, R, seedNum, () => each('meadow', (m, p) => meadowAt(st, m, p.of ?? -1)));
  each('way', (way, p) => layWay(w, way, p.stage || 3) > 0);
  return st;
}
// The world with nobody on it, as a run the rules can read (the House sites overlay in the archipelago editor before anything is laid,
// page/sitescore): no farm, no village, nothing used. Not a run to play.
function bareState(w: World) {
  const S = fromState(0x5eed),
    gen = settlementGenerator(w, drawer(S)),
    { used, farmsteads, villages } = gen.finish();
  return makeState(w, S, kitOf(drawer(S)), [], farmsteads, villages, used, 'manual');
}
// Villages that have stood a while, as the generator laid them: their households of the sizes drawn, a year's grain, herds and meadows.
// byHand(st), if given: what is placed on the run before its farms take the meadows they still want. people(R, farmsteads), if given,
// makes the households in place of a family on every farm.
function standing(
  w: World,
  S: Stream,
  rand: () => number,
  gen: Gen,
  sizes: number[],
  scenario: string,
  seedNum: number,
  byHand: ((st: State) => void) | null = null,
  people: ((R: Kit, farmsteads: Farmstead[]) => Household[]) | null = null,
) {
  const { used, farmsteads, villages } = gen.finish();
  const R = kitOf(rand);
  const households = people ? people(R, farmsteads) : populousHouseholds(R, farmsteads, sizes);
  const st = makeState(w, S, R, households, farmsteads, villages, used, scenario);
  initCulture(st, null);
  countDemand(st);
  // grain for a full year of rations and seed for every field the farm has, as for the founders
  for (const hh of st.households)
    hh.grain = { barley: yearlyRations(st, hh) + st.farmsteads[hh.farmstead].fields.length * CROPS.barley.seed };
  // each village its crops, drawn from its ground (VB-353)
  if (scenario === 'populous' || scenario === 'market') {
    const key = new Map(st.villages.map((v) => [v.id, drawRotation(w, rand, v.center, v.farmsteads.length)]));
    giveCrops(st, (f) => key.get(f.village), true);
  }
  populousHerds(st);
  if (byHand) byHand(st);
  placeMeadows(st);
  seedOutland(st, true); // villages that have stood a while hold their outland
  log(st, `${R.pawns.length} people in ${villages.length} villages${scenario === 'market' ? NOT_TOWN : ''}.`, {
    kind: 'settled',
    n: R.pawns.length,
  });
  M_sim_carts.seedCarts(st, true);
  M_sim_textile.seedLooms(st); // a farm that has stood for years has its loom (VB-362)
  M_sim_textile.seedFleeces(st); // and the fleeces of its sheep (VB-363)
  startStreams(st, seedNum);
  return st;
}
// Debug scenario: two villages, three generations on record, adult children, an empty farm and a ruin.
function seedHeirs(w: World, seedNum: number) {
  const S = fromState((seedNum * 2654435761) ^ 0x2a11),
    rand = drawer(S);
  const comp = landComponents(w),
    minLand = Math.round((1500 * sizeAsked(w)) / (280 * 200)); // on a small map, the requirement scaled to it
  // On the forested island (VB-780) meadow lies in small patches, and the first site found may hold too few farms: a site that held too
  // few, or left none for the second village, is set aside, up to `tries` times; each generator writes only gates before its finish().
  const tries = 12,
    skipA = new Set<number>(),
    skipB = new Set<number>();
  let a: number, b: number, gen: Gen, vA: LaidVillage, vB: LaidVillage, A: Farmstead[], Bf: Farmstead[];
  for (let k = 0; ; k++) {
    a = findSite(w, rand, comp, (i: number) => !skipA.has(i) && comp.size[comp.id[i]] >= 1500);
    if (a < 0) a = findSite(w, rand, comp, (i: number) => !skipA.has(i) && comp.size[comp.id[i]] >= minLand);
    if (a < 0) throw new Error('No village site found');
    // village B as remote as possible: another island if there is a decent one, otherwise far along the same land
    const { dist: far } = bfs(w, a, 200, walkable(w)),
      okB = (i: number) => !skipB.has(i) && i !== a;
    b = findSite(
      w,
      rand,
      comp,
      (i: number) => okB(i) && comp.id[i] !== comp.id[a] && comp.size[comp.id[i]] >= 350 && hexSteps(w, a, i) >= 30,
    );
    if (b < 0) b = findSite(w, rand, comp, (i: number) => okB(i) && (far.get(i) || 0) >= 45);
    if (b < 0) b = findSite(w, rand, comp, (i: number) => okB(i) && hexSteps(w, a, i) >= 20);
    gen = settlementGenerator(w, rand);
    vA = gen.addVillage(a, 4);
    vB = gen.addVillage(b, 3);
    A = gen.farmsteads.filter((f) => f.village === 0);
    Bf = gen.farmsteads.filter((f) => f.village === 1);
    if (A.length >= 4 && Bf.length >= 3) break;
    if (k + 1 >= tries) throw new Error('Not enough room for the debug villages');
    if (A.length < 4 || b < 0) skipA.add(a);
    else skipB.add(b);
  }
  const { used, farmsteads, villages } = gen.finish();
  const [A1, A2, A3, A4] = A,
    [B1, B2, B3] = Bf;
  const R = kitOf(rand);
  const P = (o: PersonIn) => person(R, o),
    dead = (sex: Pawn['sex'], age: number, yearsAgo: number, o = {}) => P({ sex, age, diedYearsAgo: yearsAgo, ...o });
  // --- village B's old line at B3: three children, who went three ways ---
  const g1m = dead('m', 74, 10),
    g1f = dead('f', 70, 8);
  marry(R, g1m, g1f, 62, 10);
  const kerstin = P({ given: 'Kerstin', sex: 'f', age: 58, father: g1m, mother: g1f });
  const erik = P({ given: 'Erik', sex: 'm', age: 52, father: g1m, mother: g1f });
  const olof = P({ given: 'Olof', sex: 'm', age: 47, father: g1m, mother: g1f }); // the bachelor who held on to B3
  // --- B1: the heiress Ingrid married Erik, who moved in with her ---
  const g2m = dead('m', 66, 12),
    g2f = dead('f', 72, 5);
  marry(R, g2m, g2f, 55, 12);
  dead('m', 2, 46, { father: g2m, mother: g2f });
  const ingrid = P({ given: 'Ingrid', sex: 'f', age: 49, father: g2m, mother: g2f });
  marry(R, erik, ingrid, 29);
  const sigrid = P({ given: 'Sigrid', sex: 'f', age: 27, father: erik, mother: ingrid }),
    nils = P({ given: 'Nils', sex: 'm', age: 24, father: erik, mother: ingrid });
  const per = P({ given: 'Per', sex: 'm', age: 20, father: erik, mother: ingrid }),
    elin = P({ given: 'Elin', sex: 'f', age: 16, father: erik, mother: ingrid });
  // --- B2: a family that died out fifteen years ago ---
  const b2m = dead('m', 58, 15),
    b2f = dead('f', 55, 16);
  marry(R, b2m, b2f, 40, 16);
  dead('m', 20, 18, { father: b2m, mother: b2f });
  // --- village A: A1 old couple; Kerstin came from B3 ---
  const g3m = dead('m', 65, 20),
    g3f = dead('f', 70, 14);
  marry(R, g3m, g3f, 45, 20);
  const lars = P({ given: 'Lars', sex: 'm', age: 61, father: g3m, mother: g3f });
  marry(R, lars, kerstin, 31);
  const jon = P({ given: 'Jon', sex: 'm', age: 29, father: lars, mother: kerstin }),
    brita = P({ given: 'Brita', sex: 'f', age: 25, father: lars, mother: kerstin }),
    gunnar = P({ given: 'Gunnar', sex: 'm', age: 20, father: lars, mother: kerstin });
  // --- A2 and A4 share a line: two brothers; the elder married into A4, the younger kept A2 ---
  const g4m = dead('m', 60, 25),
    g4f = dead('f', 66, 18);
  marry(R, g4m, g4f, 64, 25);
  const anders = dead('m', 60, 4, { given: 'Anders', father: g4m, mother: g4f }),
    nils2 = dead('m', 55, 3, { given: 'Nils', father: g4m, mother: g4f });
  const marta = P({ given: 'Marta', sex: 'f', age: 54 });
  marry(R, nils2, marta, 24, 3);
  const karin = P({ given: 'Karin', sex: 'f', age: 22, father: nils2, mother: marta });
  const g5m = dead('m', 62, 30),
    g5f = dead('f', 64, 26);
  marry(R, g5m, g5f, 50, 30);
  const ragnhild = dead('f', 58, 2, { given: 'Ragnhild', father: g5m, mother: g5f });
  marry(R, anders, ragnhild, 36, 4);
  const hakan = P({ given: 'Håkan', sex: 'm', age: 33, father: anders, mother: ragnhild }),
    signe = P({ given: 'Signe', sex: 'f', age: 30 });
  marry(R, hakan, signe, 10);
  const margit = P({ given: 'Margit', sex: 'f', age: 8, father: hakan, mother: signe }),
    smaOlof = P({ given: 'Olof', sex: 'm', age: 5, father: hakan, mother: signe });
  // --- A3: died out six years ago, a couple and their baby ---
  const g6m = dead('m', 65, 30),
    g6f = dead('f', 63, 22);
  marry(R, g6m, g6f, 48, 30);
  const ivar = dead('m', 36, 6, { given: 'Ivar', father: g6m, mother: g6f }),
    gertrud = dead('f', 34, 6, { given: 'Gertrud' });
  marry(R, ivar, gertrud, 9, 6);
  dead('m', 1, 6, { father: ivar, mother: gertrud });

  const households = [];
  households.push(makeHousehold(R, 0, A1, [lars, kerstin, jon, brita, gunnar], lars));
  A1.line = lars;
  households.push(makeHousehold(R, 1, A2, [marta, karin], marta));
  A2.line = nils2; // a widow holding for life
  households.push(makeHousehold(R, 2, A4, [hakan, signe, margit, smaOlof], hakan));
  households.push(makeHousehold(R, 3, B1, [erik, ingrid, sigrid, nils, per, elin], erik));
  B1.line = ingrid;
  households.push(makeHousehold(R, 4, B3, [olof], olof));
  const gone: Gone[] = [
    [A3, 6, ivar, 'fallow', false],
    [B2, 15, b2m, 'scrub', true],
  ];
  for (const g of gone) leftEmpty(g);
  const st = makeState(w, S, R, households, farmsteads, villages, used, 'heirs');
  // village B grew up apart and leans its own way on some customs
  initCulture(st, {
    1: { heirSex: { any: 0.35 }, handover: { death: 0.3 }, claims: { anyone: 0.25 }, voice: { heads: 0.2 } },
  });
  countDemand(st);
  giveCrops(st, (f) => (f.village === 0 ? 'three' : 'peas'), false); // village A barley and rye in three courses, village B barley and peas (VB-353)
  // herds by household: [household, cows, heifers, bull and oxen, ewes (and a ram with the bull)]
  heirsHerds(st, [
    [0, 3, 0, true, 6],
    [1, 1, 0, false, 3],
    [2, 2, 1, false, 0],
    [3, 3, 0, true, 6],
    [4, 1, 0, false, 0],
  ]);
  placeMeadows(st);
  seedOutland(st, true);
  for (const f of [A3, B2]) birthright(st, f, f.line, f.emptySince ?? undefined); // the old families' birthright, from when the farms emptied (VB-033)
  log(st, `Debug scenario: ${vA.name} and ${vB.name}, with heirs, younger siblings and two empty farms.`, {
    kind: 'settled',
    n: R.pawns.length,
  });
  M_sim_carts.seedCarts(st, true);
  M_sim_textile.seedLooms(st); // VB-362
  M_sim_textile.seedFleeces(st); // VB-363
  startStreams(st, seedNum);
  return st;
}
// The start (VB-2120; Kim, 29 Nov: option a): every scenario starts at winter II, 6:00, 8 game days before the spring of year 2 on the
// sim's own clock, whose year still turns in spring (the 8 days are year 1's winter stub; the calendar's year 1 begins there, page/ui2cal).
// A start in spring (year 1, day 1, 6:00) is kept for the tests of a mechanism: seed(..., { spring: true }).
// The start week (Kim, 16 Dec 2026: the archipelago editor's Start date): seed(..., { week }) starts at 6:00 on the first day of game week
// `week` of the year (0 spring I to 11 winter III; 10 is winter II, START), in the calendar's year 1, which runs from winter II of the
// sim's year 1 to winter I of its year 2 (sim/rules SHOWN_DOY).
const START_DAYS = 8,
  START = YEAR - START_DAYS * DAY + 6,
  SPRING = 6;
const startOfWeek = (week: number) => {
  const doy = week * 4;
  return (doy >= SHOWN_DOY ? 0 : YEAR) + doy * DAY + 6;
};
let startAt = START; // set by seed() for one seeding: makeState reads it
// The times before the start were drawn as before a start at SPRING: moved by `by` hours, so each pawn's age, each union's years and
// each empty farm's years stand at the start as they did.
function moveBefore(R: Kit, farmsteads: Farmstead[], by: number) {
  if (!by) return;
  for (const p of R.pawns) {
    p.born += by;
    if (p.died !== null) p.died += by;
    if (p.servedSince !== null) p.servedSince += by;
    p.dress.at += by;
  }
  for (const u of R.unions) {
    u.start += by;
    if (u.end !== null) u.end += by;
  }
  for (const f of farmsteads) if (f.emptySince !== undefined && f.emptySince !== null) f.emptySince += by;
}
// The record's history before the start: births, deaths and marriages of the people on record, in time order.
function recordBefore(st: State) {
  const before: [number, Parameters<typeof record>[1]][] = [];
  for (const p of st.pawns) {
    const hh = p.household !== null && p.household !== undefined ? atHousehold(st, st.households[p.household]) : {};
    before.push([p.born, { kind: 'born', pawn: p.id, other: p.mother, ...(p.died === null ? hh : {}) }]);
    if (p.died !== null) before.push([p.died, { kind: 'died', pawn: p.id, text: 'before the record' }]);
  }
  for (const u of st.unions) before.push([u.start, { kind: 'married', pawn: u.a, other: u.b }]);
  // and who holds each farm at the start, so a farm's history names every holder it has had (VB-099)
  for (const hh of st.households)
    if (hh.holder !== null && !hh.dissolved)
      before.push([st.t, { kind: 'holds', pawn: hh.holder, ...atHousehold(st, hh) }]);
  before
    .map(([t, ev], i): [number, Parameters<typeof record>[1], number] => [t, ev, i])
    .sort((a, b) => a[0] - b[0] || a[2] - b[2])
    .forEach(([t, ev]) => record(st, ev, t));
}
// What lies on the land at the start, read from the farms as laid out.
function seedLand(st: State) {
  initDeer(st); // roe deer in every region with forest edges, at their capacity (VB-139)
  seedBroken(st); // the ground of the fields laid out is no fresh land (sim/fieldrec)
  initFront(st); // the open land beside the forest, where it may spread (VB-091)
}
// t0: the start hour, START unless seed() was asked for a spring start (or a test's own state, tests/lib/tiny.js, passes SPRING)
function makeState(
  w: World,
  S: Stream,
  R: Kit,
  households: Household[],
  farmsteads: Farmstead[],
  laid: LaidVillage[],
  used: Set<number>,
  scenario: string,
  t0 = startAt,
): State {
  seal();
  // the villages as the state keeps them: no plot, no crowding, none founded yet
  const villages: Village[] = laid.map((v) => Object.assign(v, { plots: [], crowded: 0, founded: null }));
  moveBefore(R, farmsteads, t0 - SPRING);
  M_sim_water.layWalk(w); // VB-1581: the walk to fresh water, from the land as generated
  // VB-1582: the wells the run starts with, as sources on the map (design.md, Water by the site, At the start)
  M_sim_water.startWells(w, villages, farmsteads, !['founders', 'solo', 'hamlets'].includes(scenario));
  const rand = drawer(S); // the scenario's one seeding stream
  for (const p of R.pawns) p.events = p.events || [];
  // @state st.t: number; game time in hours since the start of year 1 (negative before it): st.tick / TICKS (sim/clock)
  // @state st.rng: {work, fields, weather, fences, births, deaths, culture, people, society, talk, herds, settle}: one random stream per
  //   system, each {s} as plain data (sim/rng); every call site names its system's. While seeding they are all one stream, also `seed`.
  // @state st.w: the world (see w.*). st.ECON: the economy table
  // @state st.scenario: string; 'founders', 'solo' (one settler), 'hamlets', 'heirs', 'populous', 'market' (a test bed, VB-778), or 'manual' (placed by hand)
  // (st.weather: the seasons' weather, sim/weather)
  // (pawn.events: the positions of its events in st.record, in the order they were written; sim/records, VB-199)
  // @state st.pawns[]: {id, given, sex, born, died, father, mother, patronym, household, role, servant, retired, look, events[], alive, age,
  //   pregnantUntil, pregnantBy, nursingUntil (game hours or null; sim/births), nursling (the child she nurses, or null; sim/births),
  //   hunger (0..1), hungerLog[] (last 12 daily shortfalls; sim/hunger),
  //   health (0..100, float; drained by hunger, 0 is death by starvation; sim/hunger),
  //   kinPush ({to: kinLimit option key, w} or null; the marriage limit pull of the last moving round; sim/lifecycle),
  //   visited ({village, year} or null: its last suitor's visit; sim/visits, VB-289), gathered ({host, year} or null: the last gathering
  //   it was at; sim/gathering, VB-298),
  //   landWait (moving rounds waited for land in a crowded village, 0 otherwise; unset before the first round; sim/settle), ...}
  //   id = index; born and died in game hours (died null while living); father, mother, household are ids or null; culture fields att, anc,
  //   ties, tieT, homeHours (sim/ties); rel (sim/relations)
  // @state st.unions[]: {id, a, b, start, end, kind}; pawn ids a and b, game hours (end null while it lasts), kind 'marriage'
  // @state st.households[]: {id, farmstead, members[], holder, grain ({crop: rations}),
  //   guardian (pawn id or null; set while a minor heir has not come of age;
  //   sim/heirs) and ward (the minor's id),
  //   (its counted goods, meals, wood and hay among them: household.goods, and its stone by rock: household.stone, both sim/stores)
  //   boat (null or the household's fishing boat; sim/drying; VB-300),
  //   ledger[] ({t, kind, n, good, pawn?, stake?}; sim/stores; signed movements by good, of the kinds the game reads one by one
  //   only (sim/stores MOVEMENTS: 'harvest', 'gift', 'sale' ...), each kept its kind's years and all emptied when the household dissolves),
  //   totals[] ({year, kind, good, n, count}; sim/stores; the other kinds (Stores.ROUTINE) summed per calendar year, kind, good and sign of n; three years),
  //   hungryDays, seedSeason (the season the seed was last eaten in and told; sim/hunger), hunger (mean of members'),
  //   cold (0..1, the mean of coldLog over HUNGER.days) and coldLog[] (the last days' cold, each the wood the fire lacked over winter's use;
  //   empty when warm that long; sim/hunger, VB-327),
  //   dissolved,
  //   herds[] (ids into st.herds), haySpoilt (hay lost in store since the start; sim/byre),
  //   larder[] ({kind 'meat'|'salt meat'|'smoked meat'|'milk'|'butter'|'dried fish'|'salt herring' (sim/goods FOODS), n (rations), until}: stored food lots;
  //   sim/hunger), fresh[] ({food 'fish'|'gathered' (sim/goods FOODS held 'fresh'), day, qty (units)}: fresh food in batches by day; sim/pot, VB-119),
  //   manure (loads on the heap by the byre; VB-137),
  //   spoilt (rations of grain lost in store since the start; sim/hunger)}
  // @notstock household.id, household.farmstead, household.members, household.holder, household.guardian, household.ward: identity, links and membership
  // @notstock household.herds, household.dissolved: identity, links and membership
  // @notstock household.ledger, household.totals, household.spoilt, household.hungryDays: ledgers and statistics of what moved (sim/stores, sim/hunger)
  // @notstock household.hunger, household.cold, household.coldLog: ledgers and statistics of what moved (sim/stores, sim/hunger)
  // @notstock household.seedSeason: ledgers and statistics of what moved (sim/stores, sim/hunger)
  // @notstock household.boat: land, buildings and their records (fields, meadows, a site's timber)
  // @state st.farmsteads[]: {id, house, fields[], village, household, name, rowAngle, fence, line, ruin, condition, condAt, grade,
  //   tarredUntil, emptySince}
  //   house is a tile index (the field or meadow in the making is its household's project plan, st.plans.projects, and an empty farm's
  //   restoration its claimant's; VB-123); meadows[] {id, tile, stage 'grass'|'mown'|'aftermath',
  //   inherent (fertility), mown (day), held} (hay meadows; sim/meadows);
  //   fields[] {id, tile, crop (key of CROPS), stage, sown, reaped, held, inherent (fertility), nutrients (0.75..1.4: worn by harvests,
  //   raised by manure to 1.15; a field broken on ground never farmed starts at 1.4; VB-137, VB-149)};
  //   ruin: the house of an empty farm worn to nothing (sim/clock); condition 0..1 at condAt (hours; sim/house houseCondition);
  //   tarredUntil (hours, VB-301); grade 'ground' or 'stone' (the house raised onto a stone foundation; sim/building, VB-332);
  //   (its rung, sim/timberhouse: 'shelter' while settlers live in a booth until their cottage, the farm's own site of sim/sites, has its roof; VB-1937)
  // @notstock farmstead.id, farmstead.house, farmstead.village, farmstead.household, farmstead.name, farmstead.line: identity, links and membership
  // @notstock farmstead.rowAngle: identity, links and membership
  // @notstock farmstead.fields, farmstead.meadows, farmstead.ruin: land, buildings and their records (fields, meadows, a site's timber)
  // @notstock farmstead.grade, farmstead.emptySince: land, buildings and their records (fields, meadows, a site's timber)
  // @state st.villages[]: {id, name, center, farmsteads[], fence, wood[], grain, ledger[], totals[] (as a household's), green, well};
  //   center is a tile index, farmsteads are ids; wood: the tiles the village cuts its firewood on (sim/territory, VB-326);
  //   grain: the village store, {crop: rations} (sim/help); green: a boolean; well: the tile of its well, on its green, or null
  //   (VB-1584); a one-farm village has neither
  //   plots[] (sim/expansion): {id, village, intended (pawn id), hours {pawn id: hours worked}, done (cleared), holder (pawn id or null),
  //   started, cottage {i (stages done of foundation, walls, roof), done (hours on the open stage)} once cleared, built (the roof is on;
  //   farmstead is then its id; sim/cottage), wood (loads: its felled trees and the timber carried to it, less the walls'; VB-328),
  //   tiles[] {tile, kind 'house'|'field', steps[] of 'fell'|'grub'|'clear'|'break', i (steps done), fresh (a field broken on ground never
  //   farmed; VB-149)}}; a plot is cleared for those who want out
  //   crowded: adults of the village waiting for land with no room for a plot, at the last moving round (0 when not crowded; sim/settle);
  //   founded {t, from (village id), by (pawn id)} for a village founded in play by settlers, else null (sim/settle)
  // @notstock village.id, village.name, village.center, village.farmsteads, village.wood, village.plots: identity, links and membership
  // @notstock village.ledger, village.totals: ledgers and statistics of what moved (sim/stores, sim/hunger)
  // @notstock village.green, village.well, village.crowded, village.founded: land, buildings and their records (fields, meadows, a site's timber)
  // @state st.owner: Int32Array of tile owners (see sim/ownership). st.claims, st.claimSeq, st.landDirty: see sim/claims
  // @state st.cairns: Map of tile to {a (village that won it), b (village that lost it), t (game hours),
  //   also (the others that lost it, if any)}: the marks of settled borders (sim/territory)
  // @state st.makeFields: boolean; households start projects for new fields and meadows (every scenario since the balance review, 1 Nov 2026;
  //   tests may turn it off; see sim/fields, sim/meadows)
  // @state st.used: Set of tile indexes taken by houses and fields
  // @state st.jobs: Map of job key to open job; st.jobSeq: number; counter for job ids. A job: {id, key, kind, owner, site, done (work hours),
  //   claims[] (ids of the pawns working it, at most KINDS[kind].hands; VB-102), posted, live, step (the id of the plan's step that
  //   opened it, or null: sim/steps stepFor, VB-1752), and its source's fields (field, farm, plot, ...)}
  //   A goal with methods (VB-1775) adds amount (the store it was posted to reach) and op (the work leg its `done` hours are of).
  // @state st.jobsBy: Map of owner ('household:<id>' or 'village:<id>') to the Set of its open jobs (by id);
  //   kept with st.jobs by post and dropJob; derived, not saved (`sim/saves` DERIVED)
  // @state st.meetingLog[]: {year, text, close?: true where a custom came close to changing and did not (VB-082)}; newest first.
  //   (The village log is a view of st.record: sim/notable, villageLog.)
  // @state st.record[]: {t, kind, pawn, other, household, farm, village, n, text, self, tile, reason (of a `joined` event: why it
  //   moved, VB-822)}; every event, append-only (sim/records, VB-075);
  //   seeding writes the history before the start (births, deaths, marriages), in time order, and who holds each farm at the start.
  //   A routine event's slot becomes, once folded, the index of its count in st.recordYears (VB-199); slots are never removed.
  // @state st.pathCache: Map of route key ((class * w.N + from) * w.N + to; the load class only while discomfort weighs, VB-448)
  //   to path (tiles, both ends; sim/routes), oldest first, emptied each day a tile
  //   changed cost (the routes untouched kept aside in st.routeKept), at most ROUTE.cacheMax.
  // @state st.routeFallbacks: number; routes not found within ROUTE.reach, walked straight
  // @state st.routeDirty: Set of tile indexes whose walking cost changed today; a nonempty set invalidates the route cache at day’s end
  // @state st.routeKept: {routes: Map of route key to [path, choice cost, epoch], log, epoch}: set aside (sim/routes, VB-1563); derived
  // @state st.routeCosts: Map of route key to the choice cost of a st.pathCache route its search found (sim/routes); derived
  // @state st.talks: number; talks since the start (sim/relations)
  // @state st.driftMul: number; multiplier on attitude drift, set by the page. st.naturalDeaths: boolean; set by the page
  // @state st.player: null, or the frame of the pawn the player inhabits (see sim/player; its controller, sim/controller)
  // @state st.offers, st.offerSeq: the open offers and the next offer's id (see sim/offers)
  // @state st.occasions, st.occasionSeq: the occasions called and not over, and the next one's id (see sim/occasions)
  // @state st.away, st.awaySeq: the open stays away from home, journeys among them, and the next one's id (see sim/journeys, VB-783)
  // @state st.booths, st.boothSeq: the booths raised or being raised, and the next one's id (see sim/building, VB-784)
  // @state st.given: the house tiles of sites given up with hours of work done, for the search to count (see sim/sites, VB-789)
  // @state st.sites, st.siteSeq: the sites of new farms under way, and the next one's id (see sim/sites, VB-787)
  // @state st.demand: array of pawn ids who want to move out. recomputed by countDemand(st) (sim/heirs)
  // @state st.agents[]: {id, x, y, path, seg, journey, homeward, job, inside, carry, face, stride, ox, oy, idleUntil, talk (sim/relations)};
  //   one per pawn, map units
  // @state st.visualDirty: boolean; set when the whole settlement layer must be redrawn. st.rigDirty: Set of pawn ids whose rigs the page remakes
  // @state st.farmDirty,villageDirty: Sets of farm and village ids whose drawings the page rebuilds alone, and clears (VB-442)
  // @state st.regrow: Set of tile indexes with not all their trees (none: a clearing given up), which grow back daily (see sim/forest)
  // @state st.pathDirty: Set of tile indexes whose worn-path stage (w.worn) changed; the page repaints them and clears it
  // @state st.treeDirty,biomeDirty: Set of tile indexes whose tree density stage changed, or that turned to meadow; the page repaints them
  // @state st.cenv: {t, cultures[], settlements[], people[], driftMul, ...}; the Culture environment (see culture.js), plain data;
  //   its lookups are hooks(st) (sim/society)
  // @state culture.namePrefs: {farm: [generator names of sim/names, preferred first]}; a culture's preference among farm names: weights, the first heaviest
  // @state culture.practices: {noDecision: 'nothing' | 'asLastYear'}; the culture's practices that are not customs (culture.js PRACTICES; VB-257)
  // @state culture.values: {generosity, piety, ambition, honour}; the means of its living adults' values (VB-519), each to a thousandth,
  //   reckoned at its yearly reckoning and at a split (culture.js, through sim/traits' addValues); an archetype's at the start
  rand(); // the yearly weather factor's draw (VB-354 left it to sim/weather), kept so that seeding draws as before
  const st: State = formed('state', {
    t: t0,
    tick: t0 * TICKS,
    rng: seeding(S),
    w,
    ECON,
    pawns: R.pawns,
    unions: R.unions,
    households,
    farmsteads,
    villages,
    used,
    scenario,
    makeFields: true,
    jobs: new Map(),
    jobsBy: new Map(),
    idx: null, // sim/records index, built at its first use
    stepAt: null, // sim/agents, at the first step
    jobSeq: 0,
    weather: [], // drawn by startStreams (sim/weather seedWeather)
    record: [],
    recordYears: [],
    recordFold: { shortAt: 0, longAt: 0, pass: null },
    pathCache: new Map(),
    routeFallbacks: 0,
    routeDirty: new Set(),
    routeKept: null,
    routeCosts: null,
    talks: 0,
    driftMul: 1,
    naturalDeaths: true,
    player: null,
    demand: [],
    meetingLog: [],
    herds: [],
    headSeq: 0,
    agents: R.pawns.map((p: Pawn) => newAgent(p.id, rand)),
    visualDirty: false,
    rigDirty: new Set(),
    farmDirty: new Set(),
    villageDirty: new Set(),
    regrow: new Set(),
    treeDirty: new Set(),
    biomeDirty: new Set(),
    pathDirty: new Set(),
    claims: new Map(),
    claimSeq: 0,
    landDirty: new Set(),
    cairns: new Map(),
    offers: [],
    offerSeq: 0,
    saidNo: [],
    occasions: [],
    occasionSeq: 0,
    away: [],
    awaySeq: 0,
    consignments: [], // the trips for goods agreed and not yet set out (sim/journeys)
    booths: [],
    boothSeq: 0,
    sites: [], // the sites of new farms under way (sim/sites, VB-787)
    siteSeq: 0,
    given: [], // sites given up with work done on them: [{house, hours}] (sim/sites, VB-789)
    facilities: [], // built things on sites (sim/facilities, VB-361)
    deer: null,
    plans: emptyPlans(), // its holders' plans made below (seedPlans)
  });
  rebuildLiving(st);
  seedLand(st);
  seedPlans(st);
  seedOwners(st);
  refreshRoles(st);
  buildHours(st); // VB-286: the walking hours between the villages' greens
  for (const hh of st.households) hh.goods.meals = 2 * dailyNeed(st, hh); // two days of meals to start with
  for (const hh of st.households) startQuern(st, hh); // each with its hand quern (VB-009)
  for (const a of st.agents) if (!st.pawns[a.id].died) placeAtHome(st, a);
  recordBefore(st);
  // a living pawn's events begin with its birth (VB-199: positions in the record)
  st.record.forEach((e, i) => {
    if (e.kind === 'born' && st.pawns[e.pawn].died === null) st.pawns[e.pawn].events.unshift(i);
  });
  M_sim_records.nameAll(st); // VB-1693: every dependant in the charge of a named minder
  seedBuilt(st);
  return st;
}
// What stands at seeding: every farm's byre (VB-1665), storehouse and barn (VB-1898); the fences wear from the start (VB-2137); each
// house of an age of its own, its structure between STRUCTURE.seed's bounds by its tile (no draw: the streams stay as they were), so
// the houses of a village do not all come to their end in one year (VB-2137 part 2).
function seedBuilt(st: State) {
  const [f0, f1] = STRUCTURE.seed;
  for (const f of st.farmsteads) agedHouse(f, f0 + (f1 - f0) * tileRand(f.house, 0x2137)());
  seedByres(st);
  seedStorehouses(st);
  seedBarns(st);
  seedFences(st);
  seedWells(st);
  seedVillageWells(st);
}

// The scenarios' crops (VB-353; design.md, Crops and rotations, The scenarios' crops): each village is given the rotation its preset names,
// its farms' fields staggered (sim/fields, restagger) and its households' seed for them, placed at the start, not carried. A field at the
// rye course was sown last autumn (day 3) and stands; each other crop's seed is what its household's fields sow with it next
// (sim/hunger, seedNeed), and a crop of the rotation no field sows keeps a field's seed. `keyFor(farm)`: its rotation, or null to leave
// the farm as it is. `trim`: barley is a year's food and the seed its own fields sow, no more (a populous farm's fields are all barley's before).
// The seed a farm is given of a crop besides barley is its fields' need and SEED_SPARE over, for what the store loses before the sowing:
// given exactly, wheat's 96 was 95 by spring and every wheat farm fell back on a rotation without it, and its village's usual followed.
const SEED_SPARE = 0.1;
function giveCrops(st: State, keyFor: (f: Farmstead) => string | null | undefined, trim = false) {
  const c = cal(st.t),
    sownDoy = 2 * SEASON_DAYS + 2, // autumn day 3, the last before the start (this year's at a winter start, VB-2120)
    sown = c.day - c.doy + sownDoy - (c.doy >= sownDoy ? 0 : 4 * SEASON_DAYS);
  for (const f of st.farmsteads) {
    const key = f.household === null ? null : keyFor(f);
    if (!key || f.household === null) continue;
    const hh = st.households[f.household];
    if (f.fields.length) {
      restagger(f, key);
      for (const fd of f.fields) if (fd.crop === 'rye') Object.assign(fd, { stage: 'growing', sown });
    } else f.firstRotation = key; // a farm yet to break its fields takes it for the first (sim/fields, rotationOf)
    const grain = { ...hh.grain };
    for (const k of ROTATIONS[key].courses) {
      if (k === 'barley' || CROPS[k].fallow) continue;
      grain[k] = Math.ceil((f.fields.length ? seedNeed(st, hh, k) : CROPS[k].seed) * (1 + SEED_SPARE));
    }
    if (trim && f.fields.length) grain.barley = yearlyRations(st, hh) + seedNeed(st, hh, 'barley');
    for (const k in grain) if (!grain[k]) delete grain[k];
    hh.grain = grain;
  }
  for (const v of st.villages) {
    const keys = v.farmsteads
      .map((id) => st.farmsteads[id].fields[0]?.rotation || st.farmsteads[id].firstRotation)
      .filter((k): k is string => !!k);
    if (keys.length) v.rotation = keys[0];
  }
}
// The rotation a village of the Populous preset is drawn from its ground (design.md, The scenarios' crops): within CROP_DRAW.reach steps of
// its green, rye where forest is `forest` of the land or more (fresh land to break), peas where meadow is `meadow` of it, both
// (peas, rye, barley) from `both` farms, barley alone on heath and high ground; and barley alone for `alone` of the villages whatever
// the ground. One draw a village, on the scenario's stream (the shares are tunables, to tune).
// Tried for `forest` on small and medium at seeds 3, 11 and 42, 92 villages: 0.5 gave rye to none, 0.35 to 3, 0.25 to 14 (the disc takes in
// shore and heath, so forest is seldom half of it).
const CROP_DRAW = { reach: 8, forest: 0.25, meadow: 0.3, both: 12, alone: 0.33 };
function drawRotation(w: World, rand: () => number, centre: number, farms: number) {
  const u = rand(),
    { dist } = bfs(w, centre, CROP_DRAW.reach, (i: number) => !w.water[i]);
  let land = 0,
    forest = 0,
    meadow = 0;
  for (const i of dist.keys()) {
    land++;
    if (w.biome[i] === B.FOREST || w.biome[i] === B.PINE) forest++;
    else if (w.biome[i] === B.MEADOW) meadow++;
  }
  if (farms >= CROP_DRAW.both) return 'peasRye';
  if (u < CROP_DRAW.alone || !land) return 'every';
  if (forest / land >= CROP_DRAW.forest) return 'three';
  if (meadow / land >= CROP_DRAW.meadow) return u > 0.65 ? 'wheat' : 'peas';
  return u > 0.65 ? 'oats' : 'every';
}
// The test switch (VB-350; tools/sim.js and tools/balance.js --rye): every village is given rye and farms in three courses.
const giveRye = (st: State) => giveCrops(st, () => 'three');
// places: what was placed by hand, for the 'manual' scenario (seedManual). opts: {rye} (giveRye), {site} (solo: the tile chosen), {hand}
// (solo: no field begun at the landing, VB-1651).
function seed(
  w: World,
  seedNum: number,
  scenario = 'founders',
  places: Place[] | null = null,
  opts: SeedOpts | null = null,
) {
  startAt =
    opts && opts.spring ? SPRING : opts && opts.week !== undefined && opts.week >= 0 ? startOfWeek(opts.week) : START;
  try {
    const st = scenario === 'manual' ? seedManual(w, seedNum, places) : seedAt(w, seedNum, scenario, opts);
    // @state st.start: number; the hour the run started (startAt: START, or the start week asked for): what "before the landing" is
    st.start = st.t;
    if (scenario !== 'manual') return st;
    startStores(st);
    return seedAldermen(st);
  } finally {
    startAt = START;
  }
}
function seedAt(w: World, seedNum: number, scenario: string, opts: SeedOpts | null) {
  const st =
    scenario === 'heirs'
      ? seedHeirs(w, seedNum)
      : scenario === 'populous' || scenario === 'market'
        ? seedPopulous(w, seedNum, scenario === 'market')
        : seedFounders(
            w,
            seedNum,
            scenario === 'solo' || scenario === 'hamlets' ? scenario : 'founders',
            scenario === 'solo' && opts && opts.site !== undefined && opts.site >= 0 ? opts.site : -1,
            scenario === 'solo' && !!(opts && opts.hand),
          );
  if (opts && opts.rye) giveRye(st);
  if (startAt !== SPRING) startStores(st);
  seedAldermen(st); // each village's alderman from the first day (Kim, 8 Dec 2026)
  return st;
}
// The stores of a start after spring (VB-2120; Kim, 16 Dec 2026: "bonus resources to last the settlers in winter, and even more for an
// autumn start"): each household's grain as its spring start gave it, and the barley it eats over the game days left to the spring
// besides, so that what it carries to the next harvest stands as at a spring start (a start in summer or autumn has missed the year's
// sowing). Its woodpile holds the fire of those days, by the season's normal use at its hearth (sim/house burnBySeason) times
// START_WOOD_MARGIN, where its start's pile (ECON.startWood) holds less: a winter II start's 32 loads already cover its 8 days (measured
// 29 Nov, seed 7), an autumn start is given the whole winter's. Its hay has the stall days left already (sim/herds startHay). A start in
// spring is given nothing more.
const START_WOOD_MARGIN = 1.25;
function startStores(st: State) {
  const doy = Math.floor(st.t / DAY) % YEAR_DAYS,
    left = doy >= SEASON_DAYS ? YEAR_DAYS - doy : 0;
  if (!left) return;
  for (const id of st.liveHouseholds || []) {
    const hh = st.households[id],
      use = burnBySeason(st, hh);
    let fire = 0;
    for (let d = doy; d < YEAR_DAYS; d++) fire += use[Math.floor(d / SEASON_DAYS)];
    if (hh.grain) hh.grain.barley = (hh.grain.barley || 0) + left * dailyNeed(st, hh);
    const want = Math.round(fire * START_WOOD_MARGIN);
    if (hh.goods.wood < want) hh.goods.wood = want;
  }
}
// The sites a played solo settler is offered (VB-1613; design.md, Settling in steps, The played pawn): the first is the one a settler not
// played takes (the search's, as `seed(w, n, 'solo')` lands it), then the best SETTLE.shown of sim/settle's search from it, each with its
// water (siteWater: the walk, how good it is, the well's band). [{house, field, hours, score, water}]; the player's choice is
// `seed(w, n, 'solo', null, { site: house })`, the verb the start screen issues for the played settler; the village's own
// placing sets its house within a few steps of the tile chosen.
function soloSites(w: World, seedNum: number) {
  const st = seedFounders(w, seedNum, 'solo', -1, true),
    S = M_sim_settle,
    v = st.villages[0],
    use = S.landInUse(st),
    first = st.farmsteads[0].house;
  const rest = S.sites(st, v, use, S.candidates(st, v, use, S.reachOf(st, v)));
  const own = { house: first, field: -1, hours: 0, score: 0, water: M_sim_water.siteWater(st, first, null) };
  return [own, ...rest.filter((s) => s.house !== first)];
}
// PAGE: what it gives the page through the Sim facade (src/sim.ts joins the lists, VB-1944)
const X_PAGE = ['seed', 'soloSites', 'START'] as const;
// The rules a hand placement bent (the editor's warnings; Kim, 20 Dec 2026: the hard rules only "not on water" and "one thing per tile",
// the rest warnings): by tile, the keys of what is amiss there. ground: a house on ground no farm takes (sand, bare rock, the tundra);
// barren: a field where nothing grows; far: a field more than ByHand.HAND_REACH steps from its house, or a
// meadow more than MEADOW_FAR, the farthest a farm makes one itself; grass: a meadow on ground with little or no hay (a wood, sand, rock); alone: a
// green with no farm in its village. A house beside a green is no warning: the generator's houses stand there too (the ring kept open
// round a green is its fields'). Generated villages are warned of nothing (tests/manual).
// @reads village.green: whether a village has its green, for a green with no farm
function handWarnings(st: State) {
  const w = st.w,
    out = new Map<number, string[]>(),
    add = (t: number, k: string) => (out.get(t) || out.set(t, []).get(t)!).push(k);
  for (const f of st.farmsteads) {
    if (!clearable(w, f.house)) add(f.house, 'ground');
    for (const fd of f.fields) {
      if (!clearable(w, fd.tile)) add(fd.tile, 'barren');
      if (hexSteps(w, f.house, fd.tile) > ByHand.HAND_REACH) add(fd.tile, 'far');
    }
    for (const m of f.meadows) {
      if (!meadowGround(w, m.tile)) add(m.tile, 'grass');
      if (hexSteps(w, f.house, m.tile) > MEADOW_FAR) add(m.tile, 'far');
    }
  }
  for (const v of st.villages) if (v.green && !v.farmsteads.length) add(v.center, 'alone');
  return out;
}
export {
  handWarnings,
  bareState,
  seedFounders,
  seedHeirs,
  seedPopulous,
  makeState,
  startStreams,
  START,
  SPRING,
  seed,
  soloSites,
  HAMLETS,
  X_PAGE as PAGE,
};

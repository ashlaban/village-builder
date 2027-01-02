// @sys sim/crops [kernel]: the crops, their rotations and the soil (VB-419, from sim/rules): each crop's row, the rotations a field keeps,
import type { World } from '../types.ts';
import { anyNeighbour } from '../world/grid.ts';
import { B } from '../world/biomes.ts';
import { SOIL as SOIL_KIND, VEG } from '../world/terrain.ts';
import { SEASON_DAYS, FIELDS, WORK, HERD } from './rules.ts';
import { curve, growDegrees } from '../world/climate.ts';
import { LANDMARK } from '../world/landmarks.ts';
// how a harvest wears the soil and dung restores it, and which land can be farmed and how fertile it is

// A crop's row: sown for a yield, with its seed, ripening and wear. Fallow's row is a course, not a crop: tilled, never sown.
type Weather = [season: number, kind: 'w' | 'r' | 'dry' | 'wet' | 'bare', k: number];
export type Sown = {
  yield: number;
  seed: number;
  sow: [season: number, from: number, to: number];
  ripe: number;
  wear: number;
  weather: Weather[];
  winter?: boolean;
  lost?: [season: number, day: number];
  gain?: number;
  inherent: number;
  wet: number;
  dung: number;
  fallow?: undefined;
  mend?: undefined;
  hours: { plow: number; sow: number; reap: number };
};
export type Fallow = {
  fallow: true;
  sow: [season: number, from: number, to: number];
  mend: number;
  hours: { plow: number; sow?: undefined; reap?: undefined };
} & {
  [
    k in 'yield' | 'seed' | 'ripe' | 'wear' | 'weather' | 'winter' | 'lost' | 'gain' | 'inherent' | 'wet' | 'dung'
  ]?: undefined;
};
export type Crop = Sown | Fallow;
// A rotation: the courses a field keeps, a crop key each (fallow among them), turn by turn, and its name in words.
export type Rotation = { courses: string[]; label: string };
type CropTable = { barley: Sown; rye: Sown; peas: Sown; wheat: Sown; oats: Sown; fallow: Fallow; [crop: string]: Crop };
// @tunable CROPS: crops (VB-346; design.md, Crops and rotations): one row each, and a field holds the key of its crop (`fd.crop`). A plain table here,
// not the registry's: nothing yet changes a row at run time, so it is no rule with contributions; it never enters saved state. Days are game days.
// yield: rations a field gives at fertility and soil 1; seed: rations sown on a field; sow: the window
// [season, first day, last day]; ripe: game days from sowing to ripe on the usual field sown on its usual day (sim/weather GROW: the
// degree-days they give there are the crop's need; a colder tile ripens it later, a warmer sooner, and so does the year's warmth);
// wear: the soil a harvest takes (the frost's day is the
// year's, sim/weather frostDay; it takes every crop but a winter one). hours: the work of each stage; KINDS plow, sow and reap (sim/kinds)
// read them from here.
// weather (VB-354; design.md, Crops and the weather): the crop's reading of its seasons, terms [season, kind, k] summed by sim/weather
// (reading): the season 0 to 3 of the year it is reaped in, -1 the winter before it; kind 'w' adds k x warmth, 'r' k x wetness, 'dry'
// takes k at the driest, 'wet' k at the wettest, 'bare' k when the season is both coldest and driest (the bare frost). ----
// Spring cereal calibration: net rations per field = yield * realized harvest fraction - seed. At FIELDS.expect (0.75), barley gives
// 100, wheat 105 and oats 89 (oats lead below a fraction of 8/18). Wheat is barley's equal on middling land with an unfed soil; its
// lead or loss is the land's (inherent, wet) and the dung's (dung), and the weather can shift the crossings. These are household
// budgets; rotationChoice uses its own score.
// Ripening (game days, a game day a real week), grounded in the North's own reports (docs/research/crops-history.md): six-row barley
// was the quickest grain, about 13 to 14 weeks from sowing; oats wanted two or three weeks more, and spring wheat as long or longer;
// field peas about as long as barley. Each scaled with barley's 15 (Kim, 8 Dec: barley ripens in about 14 to 16 game days).
const CROPS: CropTable = {
  // The spring staple: as much grain as wheat for a little more seed, less wear, and it asks less of the land and the dung.
  barley: {
    yield: 200,
    seed: 50,
    sow: [0, 0, 9],
    ripe: 15, // about 15 real weeks, real spring barley's ~100 days (Kim, 8 Dec; was 26, half a real year, ripe at the frost)
    wear: 0.08,
    weather: [
      [1, 'w', 0.1],
      [1, 'dry', 0.15],
      [2, 'wet', 0.15],
    ],
    // the measure of the others' response to the land: rich land (inherent) and wet ground (wet) as the yield and WET reckon them
    inherent: 1,
    wet: 1,
    dung: 1,
    hours: { plow: 120, sow: 4, reap: 60 },
  },
  // winter rye (VB-348): sown in autumn days 1 to 6, it stands the winter and the frost (winter), and is ripe in summer days 4 to 9; a
  // ripe field still standing on `lost` [season, day] is lost
  // Autumn sowing spreads fieldwork across seasons and brings grain in before the spring cereals. Bare winter frost risks that harvest.
  rye: {
    yield: 200,
    seed: 50,
    sow: [2, 0, 5],
    ripe: 39, // sown autumn 1 to 6, ripe summer 4 to 9: rye was reaped late July to mid August (docs/research/crops-history.md); at 42 a
    // field sown late in its window was ripe a day or two before it was lost on autumn's first day
    wear: 0.08,
    winter: true,
    lost: [2, 0],
    weather: [
      [-1, 'bare', 0.3],
      [1, 'wet', 0.15],
    ],
    // rye gives on poor sandy land near what it gives on good (the poor man's grain), but winter-kills and rots on wet ground
    inherent: 0.6,
    wet: 1.3,
    dung: 1,
    hours: { plow: 120, sow: 4, reap: 60 },
  },
  // peas (VB-349): a spring crop, the soil mended `gain` a crop (to SOIL.start; a field manured above it keeps its soil) and no wear; hoed
  // (plow) and pulled (reap) in fewer hours; lost to the frost as barley is; cooked in the pot as the food `pulses`, a source of its own
  // A worn field can feed the family while recovering. The early harvest and short pulling suit a short-handed farm.
  peas: {
    yield: 120,
    seed: 40,
    sow: [0, 0, 9],
    ripe: 14, // about barley's; was 18 when barley took 26
    wear: 0,
    gain: 0.04,
    weather: [
      [0, 'r', 0.05],
      [1, 'dry', 0.25],
    ],
    // peas need a dry, warm, limed seedbed: wet ground drowns them, while their nodules make them no hungrier than barley
    inherent: 1,
    wet: 1.5,
    dung: 1,
    hours: { plow: 120, sow: 4, reap: 35 },
  },
  // As much grain as barley for a little less seed, but more soil wear: best on rich, dunged land, worst on poor or worn.
  wheat: {
    yield: 200, // as barley's (Kim, 11 Dec): barley gave more grain than wheat by area; wheat's edge is its worth, not its bulk
    seed: 45, // medieval wheat was sown thinner than barley, about half by volume (docs/research/crops-history.md)
    sow: [0, 0, 9],
    ripe: 18, // three weeks after barley; was 29, ripe at or past the frost when sown after spring day 4
    wear: 0.1,
    weather: [
      [1, 'w', 0.15],
      [1, 'dry', 0.18],
      [2, 'wet', 0.2],
    ],
    // wheat wants the best, heavy land (a farm's in-field, manured) and falls off on poor; heavy clay that lies wet hurts it
    inherent: 1.4,
    wet: 1.2,
    // wheat's need of nitrogen (a quarter more than barley's) made it the crop of the dunged in-field: it answers to the field's soil
    // (manure and rest, SOIL) as soil ** dung, more on a field fed above the start and less on one worn below it (Kim, 11 Dec)
    dung: 2,
    hours: { plow: 120, sow: 4, reap: 60 },
  },
  // A thin granary: little seed tied up and light wear, ripening later than barley. The smaller crop buys fewer meals on productive land.
  oats: {
    yield: 164,
    seed: 34,
    sow: [0, 0, 9],
    ripe: 17, // two weeks after barley (oats ripened after barley, not before)
    wear: 0.04,
    weather: [
      [0, 'r', 0.12],
      [1, 'dry', 0.22],
    ],
    // oats are the crop of poor, wet and sour land: they give near their best where barley and wheat fail (crops-history.md)
    inherent: 0.5,
    wet: 0.3,
    dung: 1,
    hours: { plow: 120, sow: 4, reap: 60 },
  },
  // A farm with food in reserve can give up this harvest to restore soil without spending seed.
  // fallow (VB-348), a course and not a crop: never sown, no seed and no grain (sim/stores holds only the rows with seed); tilled once in
  // `sow`, the summer; at the year's end a field that stood fallow through the summer gains `mend` of soil if tilled, half if not, to
  // at most SOIL.start
  fallow: { fallow: true, sow: [1, 0, SEASON_DAYS - 1], mend: 0.08, hours: { plow: 60 } },
};
// @tunable ROTATIONS: rotations (VB-350; design.md, Crops and rotations, The rotation): a field holds one (`fd.rotation`, a key) and the step it is at
// (`fd.step`); its crop is the step's course (a key of CROPS, fallow among them). A plain table, as CROPS. Barley every year is today's
// farming; in three courses a field is fallow a year, then rye sown that autumn, then barley the spring after its rye is in. ----
const ROTATIONS: Record<string, Rotation> = {
  every: { courses: ['barley'], label: 'barley every year' },
  two: { courses: ['barley', 'fallow'], label: 'two courses' },
  three: { courses: ['fallow', 'rye', 'barley'], label: 'three courses' },
  peas: { courses: ['barley', 'peas'], label: 'barley and peas by turns' },
  wheat: { courses: ['barley', 'wheat'], label: 'barley and wheat by turns' },
  oats: { courses: ['barley', 'oats'], label: 'barley and oats by turns' },
  peasRye: { courses: ['peas', 'rye', 'barley'], label: 'peas, rye, barley' },
};
// @asks farmstead.fields[].courses, farmstead.fields[].rotation: a field's courses, which sim/courses writes and loads after its readers
// The courses a field goes through, a year each: its own by its head's hand (`courses`, sim/courses), else its rotation's.
const coursesOf = (one: { rotation: string; courses?: string[] }) => one.courses ?? ROTATIONS[one.rotation].courses;
// The courses one of `fields` has of its own, or undefined: they have a rotation's
const ownCourses = (fields: { courses?: string[] }[]) => fields.find((fd) => fd.courses)?.courses;
// Whether field fd's course now is to go without dung, by its head's hand (sim/courses layCrops).
// @asks farmstead.fields[].bare, farmstead.fields[].step: as its courses
const isBare = (fd: { step: number; bare?: boolean[] }) => !!fd.bare?.[fd.step];
// The courses of a farm's fields together: its rotation's, the same on each; where each field has its own, all of theirs, a course as
// often as it comes, so that a mean over them is the farm's.
const farmCourses = (fields: { rotation: string; courses?: string[] }[]) =>
  ownCourses(fields) ? fields.flatMap(coursesOf) : coursesOf(fields[0]);
// Whether a farm's fields go through more than one course
const manyCourses = (fields: { rotation: string; courses?: string[] }[]) => farmCourses(fields).length > 1;
// Whether courses R sow two crops or more: only then is there another crop to turn to
const manyCrops = (R: string[]) => new Set(R.filter((k) => !CROPS[k].fallow)).size > 1;
// @tunable SOIL: soil (VB-137): a field's soil multiplies its yield; each reaped crop wears it by `wear` to `floor`; a load of manure, carted to a field
// as a step of its ploughing (sim/soil dungTime), raises it by perLoad to `cap`. Fodder collects loads a stall day: a head of cattle, a sheep.
// The heap loses `rot` of what lies on it in a year (balance review). perLoad 0.02 would make about 3 head of cattle, not 1.5, hold 3 fields, but
// cost a quarter more hungry days over 8 seeds, so it stays at 0.04 until Kim chooses (QUESTIONS.md). A field broken on ground never farmed
// (w.dev 0) starts at `fresh`, above the cap: virgin and burnt-over land gave far more its first crops (VB-149, docs/review-expansion.md) ----
const SOIL = {
  start: 1,
  fresh: 1.4,
  floor: 0.75,
  perLoad: 0.04,
  cap: 1.15,
  cattle: 0.2,
  sheep: 0.04,
  rot: 0.5,
  again: 0.15, // a crop sown on its own stubble (fd.bore) yields this much less: weeds and root disease carried over (take-all in barley)
};
type Ground = {
  soil: Record<number, { inherent: number; clear: number }>;
  veg: Record<number, number>;
  wood: Record<number, number>;
};
// @tunable GROUND: what a farmable ground is worth as a field, by its layers (world/terrain; Kim, 17 Dec 2026: fertility reads the soil
// and the vegetation, the biome is only their name). soil: a farmable soil's inherent fertility and the hours its clearing adds (VB-1522;
// estimates: the stones of stony hill ground 8 h); sand and rock have no row and are not farmed. Till 1; stony 0.7 (thin hill soil);
// leached 0.65 (the heath's podzol, poor still once the heather is gone); peat 0.8 (Kim, 11 Dec; was 0.5: its wetness takes its own share
// by the tile's moisture, WET, and each crop's answer to it, CROPS wet, so the soil does not count the wet twice). veg: the hours the
// vegetation's clearing adds (the heather's roots 3 h). wood: a wood broken to a field (VB-1525; Kim, 23 Nov), felled and grubbed before
// its clearing (sim/fieldplans' fieldProject), its trees carted home, its soil's fertility times its forest type's: broadleaf 0.9, pine
// 0.6 (estimates: leaf mould against the needles' sour ground). The generator's farms and a plot's field keep to open ground (openGround).
const GROUND: Ground = {
  soil: {
    [SOIL_KIND.TILL]: { inherent: 1, clear: 0 },
    [SOIL_KIND.STONY]: { inherent: 0.7, clear: 8 },
    [SOIL_KIND.LEACHED]: { inherent: 0.65, clear: 0 },
    [SOIL_KIND.PEAT]: { inherent: 0.8, clear: 0 },
  },
  veg: { [VEG.SHRUB]: 3 },
  wood: { [B.FOREST]: 0.9, [B.PINE]: 0.6 },
};
// The biomes a field's ground may be named by (sim/fieldrec's key): those of a farmable soil, a wood among them.
const FIELD_BIOMES: readonly number[] = [B.MEADOW, B.HEATH, B.HILLS, B.MARSH, B.FOREST, B.PINE];
// @tunable RIVER: rivers (src/gen/rivers.ts): no house or field on a river tile; a field next to one is watered from it
// irrigation: extra fertility of a field next to a river tile; site: added to a village site's score by steps to the nearest river tile (0..3).
const RIVER = { irrigation: 0.2, site: [0, 10, 10, 5] };
// A farmable tile: land, no river, no landmark (world/landmarks: a giant oak or a boulder is never under a field or a house; taking one
// away is a project of its own, Kim 19 Dec 2026; but a flower meadow may be ploughed up, 23 Dec), a farmable soil, and not tundra (its
// cold, not its soil, bars the field). Allocates nothing.
// @reads w.soil, w.veg: per tile, as a field's ground
// @reads w.landmark: per tile, a landmark keeps it from being farmed
const farmable = (w: World, i: number) =>
  i >= 0 &&
  !w.water[i] &&
  !w.river[i] &&
  (!w.landmark || !w.landmark[i] || w.landmark[i] === LANDMARK.MEADOW) &&
  GROUND.soil[w.soil[i]] !== undefined &&
  w.biome[i] !== B.TUNDRA;
// Farmable and not a wood: where a field is made without felling (the generator's farms, a plot's field, a farm's room),
// nor losing a flower meadow, which only a head's own field may take. Allocates nothing.
const openGround = (w: World, i: number) => farmable(w, i) && w.veg[i] !== VEG.WOOD && !(w.landmark && w.landmark[i]);
// The hours a farmable tile's clearing adds by its layers: its soil's (stones) and its vegetation's (the heather's roots).
const groundClear = (w: World, i: number) => (GROUND.soil[w.soil[i]]?.clear ?? 0) + (GROUND.veg[w.veg[i]] ?? 0);
const byRiver = (w: World, i: number) => anyNeighbour(w, i, (j) => !!w.river[j]);
// Fertility of a farmable tile as a field: its soil's, times its forest type's where it was a wood (`b` the biome its ground had, a wood
// felled and grubbed to meadow keeping its own, VB-1525), and more when a river waters it. NaN off a farmable soil.
// Wet ground (VB-132): by a river or beside open water; a meadow's grass grows more there (sim/grazing grassCap).
const wetBank = (w: World, i: number) => byRiver(w, i) || anyNeighbour(w, i, (j) => !!w.water[j]);
const fertility = (w: World, i: number, b = w.biome[i]) =>
  (GROUND.soil[w.soil[i]]?.inherent ?? NaN) * (GROUND.wood[b] ?? 1) * (byRiver(w, i) ? 1 + RIVER.irrigation : 1);
// @tunable WET: the wetness of a place (VB-721; slice 10's plan, VB-190, 5.1): a tile's moisture w.hm (0 to 1, VB-342), nothing new stored.
// A field is wet above `from`, set where about a tenth of the fields lie above it (measured, VB-721: 11% at year 15 of populous seeds 7
// and 42 and founders seed 7, small map; at the start of populous none do, its fields lying on the dry meadow), and loses fertility in
// proportion beyond it, `most` at moisture 1 (an estimate with no source: docs/review-yields.md, 2.5; docs/tuning.md). A ditch takes
// away a share of the loss (sim/soil's DITCH). Peat keeps its own fertility (GROUND) besides. ----
const WET = { from: 0.45, most: 0.4 };
// The share of a field's fertility tile i's wetness takes, 0 on ground no wetter than WET.from. Allocates nothing.
const wetLoss = (w: World, i: number) => (w.hm[i] > WET.from ? (WET.most * (w.hm[i] - WET.from)) / (1 - WET.from) : 0);
// A crop's response to the land (Kim, 11 Dec): of a field's inherent fertility `fd.inherent` (GROUND, by a river more) it takes that ** the crop's inherent
// (1 on middling meadow for every crop; above it on rich land, below on poor, the more the higher its `inherent`), and of the wetness's
// loss `loss` (wetLoss, less a ditch's share) it takes loss * wet. A fallow course and an unknown crop answer as barley. Allocates nothing.
// A crop's answer to the warmth of tile i's summers (Kim, 19 Dec 2026: proportional): the tile's growing degree-days (world/climate
// w.gdd: its latitude, height and the open sea) over those of the middle world's normal at sea level inland, on which CROPS' yields
// stand. 1 on a world made without them. The year's own warmth is the weather's (cropFactor's 'w' terms), not this.
const GROW_REF = (() => {
  const { mean, amp } = curve(59); // sim/climate CLIMATE.worlds.middle
  return growDegrees(mean - amp, mean + amp);
})();
// @reads w.gdd: per tile, the warmth of its summers
const warmthOf = (w: World, i: number) => (w.gdd ? w.gdd[i] / GROW_REF : 1);
function landFactor(crop: string, fert: number, loss: number) {
  const C = CROPS[crop],
    inh = C && !C.fallow ? C.inherent : 1,
    wet = C && !C.fallow ? C.wet : 1;
  return fert ** inh * Math.max(0, 1 - loss * wet);
}
// A crop's answer to a field's soil `soil` (SOIL: worn by crops, fed by manure and fallow): soil ** dung, as barley soil itself.
function soilFactor(crop: string, soil: number) {
  const C = CROPS[crop];
  return soil ** (C && !C.fallow ? C.dung : 1);
}

// The share of the ploughing and sowing of crop k that is the ploughing, done with the spade or the ox team's ard;
// the rest is sown by hand. All of it for a fallow.
const tillShare = (k = 'barley') => {
  const H = CROPS[k].hours;
  return H.plow / (H.plow + (H.sow ?? 0));
};
// The fields a working hand can till, by hours (Kim, 8 Dec: what a household's hands can work is the work hours they have in the sowing
// window over a field's hours there): FIELDS.sowDays working days of WORK hours over barley's ploughing and sowing,
// whole fields or not (what is sown of a field left unfinished grows); a team of oxen counts as many hands more as its driver tills over a
// hand with a spade. Written into FIELDS.perHand and oxenHands, which their readers read.
// The harvest is not the bound: barley ripe in 15 days stands in the summer, long before the frost.
FIELDS.perHand =
  (FIELDS.sowDays * (WORK[1] - WORK[0])) / ((CROPS.barley.hours.plow ?? 0) + (CROPS.barley.hours.sow ?? 0));
FIELDS.oxenHands = 1 / (tillShare() / HERD.team.rate + 1 - tillShare()) - 1;
// A tile a settler may farm once it is cleared (VB-786): farmable, a wood among them since a household may break one (VB-1525), but no landmark's tile; its
// fertility as a field then is its ground's (a wood's own, not the meadow it is grubbed to).
const clearable = (w: World, i: number) => farmable(w, i) && !(w.landmark && w.landmark[i]),
  clearedFertility = fertility;
const X_PAGE = ['RIVER', 'byRiver', 'SOIL'] as const;
// The food an hour of land work brings, in rations: a barley field's expected net yield over its hours (plowing, sowing, reaping)
const LAND_RATE =
  (FIELDS.expect * CROPS.barley.yield - CROPS.barley.seed) /
  Object.values(CROPS.barley.hours as Record<string, number>).reduce((a, b) => a + b, 0);
const landRate = () => LAND_RATE;
// The hours a whole field of crop k takes to plough and sow, patch by patch (Kim, 27 Dec 2026): a row with none of its own takes barley's.
const plantHours = (k: string) => (CROPS[k].hours.plow ?? CROPS.barley.hours.plow) + (CROPS[k].hours.sow ?? 0);
export {
  plantHours,
  tillShare,
  landRate,
  X_PAGE as PAGE,
  CROPS,
  ROTATIONS,
  coursesOf,
  isBare,
  ownCourses,
  farmCourses,
  manyCourses,
  manyCrops,
  SOIL,
  GROUND,
  FIELD_BIOMES,
  groundClear,
  RIVER,
  WET,
  wetLoss,
  landFactor,
  warmthOf,
  GROW_REF,
  soilFactor,
  farmable,
  openGround,
  byRiver,
  wetBank,
  fertility,
  clearable,
  clearedFertility,
};

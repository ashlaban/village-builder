// @sys sim/belongings [kernel]: the belongings' table (VB-2136; design.md, Goods, production and animals: Belongings): every kind of
import type { State } from '../types.ts';
import * as VB from '../vb.ts';
import { YEAR } from './rules.ts';
// thing a pawn or a body owns, apart from food, materials, land and animals, as one row: its group, its owner's tier, whether it is fixed
// (goes with the land) or movable (goes with the people), where the state keeps it, and how it wears and is mended; and the one wear
// model's linear closed form (VB-2137; Kim, 1 Dec: deterministic, linear, no daily pass). The house, the facilities and the field's ditch
// read their wear here; the other rows mirror the tunables named in `from` until their kinds move onto the model.
//
// A row's fields:
//   group   building (stands on a tile, built in stages), way (lies along tiles), vehicle (built, moves, carries), implement (one of each
//           a household keeps, used in making), ware (counted made goods in the stores), worth (never wears; leaves play by a way out)
//   owner   'body' (a household, village, town or estate: its speaker controls it) or 'pawn' (owned and controlled by one person)
//   fixed   true: goes with the land, owned by whoever holds it (or stands by leave on it); false: movable (lösöre), goes with the people
//   at      where the state keeps it: an entity's field ('household.quern'), a facility kind ('facility'), or a list ('st.booths')
//   years   real years (one game year each) from whole to nothing, unmended, of the sound grade; null: it does not wear by age today
//   lasts   a building's or vehicle's structure: real years from whole to nothing while kept whole (STRUCTURE.neglect times faster
//           unkept); absent: none
//   uses    uses from whole to nothing, in `use` units; null: it does not wear by use today
//   mend    the condition below which its upkeep is offered; null: a facility's FACILITIES.mend, else none today
//   hours   the work hours that mend it from nothing to whole (a share of them for a share worn); absent: mended by a rule of its own
//   graded  a made good with a grade of workmanship (its life times the grade's); built things are not graded (Kim, 16 Nov)
//   from    the tunables the numbers mirror, and what the row's model does that the one wear model will change
export type BelongingGroup = 'building' | 'way' | 'vehicle' | 'implement' | 'ware' | 'worth';
export type Belonging = {
  group: BelongingGroup;
  owner: 'body' | 'pawn';
  fixed: boolean;
  at: readonly string[];
  years: number | Readonly<Record<string, number>> | null;
  lasts?: number | Readonly<Record<string, number>>;
  uses: number | null;
  use?: string;
  mend: number | null;
  hours?: number;
  graded: boolean;
  from: string;
};
const row = (r: Belonging): Readonly<Belonging> => Object.freeze({ ...r, at: Object.freeze([...r.at]) });
const BELONGINGS: Readonly<Record<string, Readonly<Belonging>>> = Object.freeze({
  // ---- buildings ----
  house: row({
    group: 'building',
    owner: 'body',
    fixed: true,
    at: [
      'farmstead.condition',
      'farmstead.condAt',
      'farmstead.tarredUntil',
      'farmstead.grade',
      'farmstead.roof',
      'farmstead.walls',
      'farmstead.oldWalls',
      'farmstead.rung',
    ],
    years: { ground: 10, tarred: 15, stone: 12.5 },
    lasts: { ground: 30, tarred: 30, stone: 100, walls: 200, hall: 200, hallwalls: 400 },
    uses: null,
    mend: 0.8,
    graded: false,
    from: 'sim/house HOUSE (mendBelow, the tar and stone terms); an empty house wears as a lived-in one (Kim, 1 Dec)',
  }),
  roof: row({
    group: 'building',
    owner: 'body',
    fixed: true,
    at: ['farmstead.roof', 'farmstead.roofLife'],
    years: null,
    lasts: { turf: 40, shingle: 60, tile: 100 },
    uses: null,
    mend: null,
    graded: false,
    from:
      "sim/house roofNow: a house's roof wears as its structure does, the faster the worse the house is kept, and is laid anew at its end " +
      '(sim/roof newroof); an outbuilding falls in before its thatch or shingles are worn out, so its roof is part of it',
  }),
  shelter: row({
    group: 'building',
    owner: 'body',
    fixed: true,
    at: ['farmstead.shelter'],
    years: 3,
    uses: null,
    mend: null,
    graded: false,
    from: 'sim/rules BOOTH.wear (a shelter wears as a booth)',
  }),
  booth: row({
    group: 'building',
    owner: 'pawn',
    fixed: true,
    at: ['st.booths'],
    years: 3,
    uses: null,
    mend: null,
    graded: false,
    from: 'sim/rules BOOTH.wear; staked by a pawn, it stands by leave (VB-2145)',
  }),
  barn: row({
    ...facility(),
    from: 'read by sim/facilityrecords',
  }),
  byre: row({
    ...facility(),
    from: 'read by sim/facilityrecords',
  }),
  storehouse: row({
    ...facility(),
    from: 'read by sim/facilityrecords',
  }),
  'furnace/bloomery': row({
    ...facility(),
    hours: 10,
    from: 'read by sim/facilityrecords (sim/ironwork); Proposed, no source: for the tuning run',
  }),
  'furnace/copper': row({
    ...facility(),
    hours: 10,
    from: 'read by sim/facilityrecords (sim/copper); as the bloomery',
  }),
  smithy: row({
    ...facility(),
    years: 20,
    hours: 20,
    from: 'read by sim/facilityrecords (sim/ironwork); as the bloomery, slower; Proposed, for the tuning run',
  }),
  pottery: row({
    ...facility(),
    hours: 8,
    from: 'read by sim/facilityrecords (sim/pottery); as the bloomery, lighter; Proposed',
  }),
  tilekiln: row({
    ...facility(),
    hours: 8,
    from: 'read by sim/facilityrecords (sim/tilery); as the pottery; Proposed',
  }),
  mill: row({
    ...facility(),
    lasts: 55,
    from: 'read by sim/facilityrecords',
  }),
  'mill/given': row({
    ...facility(),
    lasts: 55,
    from: 'read by sim/facilityrecords; the same mill while a farm raises it (sim/millgift)',
  }),
  windmill: row({
    ...facility(),
    lasts: 55,
    from: 'read by sim/facilityrecords',
  }),
  'windmill/given': row({
    ...facility(),
    lasts: 55,
    from: 'read by sim/facilityrecords; the same mill while a farm raises it (sim/millgift)',
  }),
  bridge: row({
    ...facility(),
    years: 20,
    lasts: 40,
    hours: 40,
    from: 'read by sim/facilityrecords (sim/works); 5% a year (Kim, 12 Nov)',
  }),
  'bridge/wide': row({
    ...facility(),
    years: 20,
    lasts: 40,
    hours: 80,
    from: 'read by sim/facilityrecords (sim/works); 5% a year (Kim, 12 Nov)',
  }),
  chapel: row({
    ...facility(),
    years: 20,
    lasts: 150,
    hours: 75,
    from: 'read by sim/facilityrecords (sim/works); Proposed, as the big church: tarred and shingled anew in 20 years, its frame for 150',
  }),
  'church/small': row({
    ...facility(),
    years: 20,
    lasts: 150,
    hours: 150,
    from: 'read by sim/facilityrecords (sim/works); Proposed, as the big church: tarred and shingled anew in 20 years, its frame for 150',
  }),
  church: row({
    ...facility(),
    years: 20,
    lasts: 150,
    hours: 300,
    from: 'read by sim/facilityrecords (sim/works); Proposed: tarred and shingled anew in 20 years, its frame for 150',
  }),
  well: row({
    ...facility(),
    years: 5,
    hours: 10,
    mend: 0.5,
    from:
      "sim/wells: a farm's well, a facility of its farm once dug (VB-2137 part 5; Kim, 2 and 14 Dec): its condition is how far it has " +
      'silted (drawn the slower, WELL_KEEP.slow), maintained (cleaned out, its lining laid again) as its upkeep, offered half silted; ' +
      "silted up at the end of its structure, rebuilt at WELL_KEEP.rebuild of the digging's hours with its own stone; the village's well is villagewell's",
  }),
  villagewell: row({
    ...facility(),
    years: 5,
    hours: 10,
    mend: 0.5,
    from:
      "sim/green: the village's well, a well as a household's, dug on its green by the alderman's order after the green is cleared " +
      "(Kim, 2 and 14 Dec): silting, maintained and rebuilt as a farm's well (sim/wells WELL_KEEP)",
  }),
  tarpit: row({
    group: 'building',
    owner: 'body',
    fixed: true,
    at: ['household.tarPit'],
    years: null,
    uses: null,
    mend: null,
    graded: false,
    from: "sim/tar: no wear; the household's today, the village commons' by Kim's rule of 1 Dec (VB-2142)",
  }),
  // ---- ways ----
  fence: row({
    group: 'way',
    owner: 'body',
    fixed: true,
    at: ['farmstead.fence', 'village.fence'],
    years: 1.25,
    uses: null,
    mend: 0.65,
    graded: false,
    from: "read by fenceCondition here: a stretch's cond at condAt, worn in a line (the old daily random loss's mean); sim/rules fenceMendBelow",
  }),
  drain: row({
    group: 'way',
    owner: 'body',
    fixed: true,
    at: ['making:drain', 'farmstead.fields[].ditch', 'farmstead.fields[].ditchAt'],
    years: 12.5,
    uses: null,
    mend: null,
    graded: false,
    from: 'read by sim/soil DITCH: silts in a line, 12.5 years from dug to full (dug again after some five, as under the old curve)',
  }),
  droveway: row({
    group: 'way',
    owner: 'body',
    fixed: true,
    at: ['village.droveway'],
    years: null,
    uses: null,
    mend: null,
    graded: false,
    from: 'sim/droving: laid each season, no wear',
  }),
  // ---- vehicles ----
  cart: row({
    group: 'vehicle',
    owner: 'body',
    fixed: false,
    at: ['household.carts'],
    years: null,
    lasts: 15,
    uses: 50,
    use: 'trip',
    mend: 0.5,
    graded: false,
    from: 'sim/carts CART.wear (a trip), CART.mendAt; its structure 15 years kept whole (a starting value), sim/carts cartStructure',
  }),
  boat: row({
    group: 'vehicle',
    owner: 'body',
    fixed: false,
    at: ['household.boat'],
    years: 4,
    lasts: 30,
    uses: null,
    mend: 0.5,
    graded: false,
    from:
      'sim/drying BOAT (tarYears 2: leaky after, lostYears 4: lost); tarred as its upkeep; its structure 30 years kept tarred ' +
      '(sim/drying boatStructure); left behind when its household moves',
  }),
  // ---- implements ----
  tools: row({
    group: 'implement',
    owner: 'body',
    fixed: false,
    at: ['household.tools', 'household.spareTools'],
    years: null,
    uses: 222,
    use: "hour of the tool's own work",
    mend: null,
    graded: true,
    from: 'sim/toolset WEAR.hour (an hour of its own work, by grade, less with a whetstone): five tools (VB-2243), mended and forged by the smith',
  }),
  harness: row({
    group: 'implement',
    owner: 'body',
    fixed: false,
    at: ['household.harness'],
    years: 5,
    uses: null,
    mend: null,
    graded: false,
    from: 'sim/leather LEATHER.harnessYears (worn only while a team is kept), harnessMend',
  }),
  whetstone: row({
    group: 'implement',
    owner: 'body',
    fixed: false,
    at: ['household.whetstone', 'household.whetstones'],
    years: { slate: 5, sandstone: 3 },
    uses: null,
    mend: null,
    graded: true,
    from: 'sim/whetstone rows (years): works by its condition (WORN, VB-2139) until its life ends, then a spare is set',
  }),
  grindstone: row({
    group: 'implement',
    owner: 'body',
    fixed: false,
    at: ['household.grindstone'],
    years: 20,
    uses: null,
    mend: null,
    graded: true,
    from: 'sim/whetstone rows (years): works by its condition (WORN, VB-2139) until its life ends',
  }),
  quern: row({
    group: 'implement',
    owner: 'body',
    fixed: false,
    at: ['household.quern'],
    years: 20,
    uses: null,
    mend: null,
    graded: true,
    from: 'sim/quern QUERN.years: grinds by its condition (WORN, VB-2139) until its life ends, then is replaced',
  }),
  loom: row({
    group: 'implement',
    owner: 'body',
    fixed: false,
    at: ['household.loom'],
    years: 30,
    uses: null,
    mend: null,
    graded: false,
    from: 'sim/textile TEXTILE.loomYears (Kim, 1 Dec: 30, no source): works whole until its life ends, then is built anew',
  }),
  ard: row({
    group: 'implement',
    owner: 'body',
    fixed: false,
    at: ['household.ard'],
    years: 12,
    uses: null,
    mend: null,
    graded: false,
    from: 'sim/ard (Proposed, no source): works whole until its life ends, then is built anew; its iron is the ploughshare (sim/toolset)',
  }),
  millstones: row({
    group: 'implement',
    owner: 'body',
    fixed: false,
    at: ['village.millstones'],
    years: 1,
    uses: null,
    mend: 0.6,
    hours: 20,
    graded: true,
    from: 'sim/mill MILL.dull, dressHours (Kim, 2 Dec: blunt over a year, up to half as slow; dressed below 0.6; starting values)',
  }),
  cookpot: row({
    group: 'implement',
    owner: 'body',
    fixed: false,
    at: ['household.cookpot', 'household.cookpots'],
    years: 1,
    uses: null,
    mend: null,
    graded: true,
    from: "sim/pottery COOKPOT (VB-2216): one in use breaks at an age drawn when put to use (gamma about its grade's life); spares in the store",
  }),
  crockery: row({
    group: 'implement',
    owner: 'body',
    fixed: false,
    at: ['household.crockery', 'household.claysets'],
    years: 1,
    uses: null,
    mend: null,
    graded: true,
    from: 'sim/crockery CROCKERY.life (VB-2226): a clay set a year, a wooden one half, at an age drawn when put to use; spare clay sets in the store',
  }),
  kettle: row({
    group: 'implement',
    owner: 'body',
    fixed: false,
    at: ['household.kettle', 'household.kettles'],
    years: 30,
    uses: null,
    mend: null,
    graded: true,
    from: 'sim/copper KETTLE.life (VB-739; Kim, 22 Dec 2026: wears through after about 30 years, handed down): the one in use in closed form, by grade',
  }),
  hanging: row({
    group: 'implement',
    owner: 'body',
    fixed: false,
    at: ['household.hangings'],
    years: 60,
    uses: null,
    mend: null,
    graded: true,
    from: 'sim/hangings HANGING.life (VB-2280; Proposed): a chance a season, about 60 years for a sound one, by grade',
  }),
  ironset: row({
    group: 'implement',
    owner: 'body',
    fixed: false,
    at: ['household.ironset'],
    years: 10,
    uses: null,
    mend: null,
    graded: false,
    from: 'sim/homeset HOMESET.years (Kim, 28 Dec 2026; Proposed): the lot in use at home, in closed form',
  }),
  ironpot: row({
    group: 'implement',
    owner: 'body',
    fixed: false,
    at: ['household.ironpot', 'household.ironpots'],
    years: 20,
    uses: null,
    mend: null,
    graded: true,
    from: 'sim/ironpot IRONPOT.life (VB-2229; Kim, 21 Dec 2026: about 20 years): the one in use in closed form, by grade',
  }),
  // ---- wares ----
  pots: row({
    group: 'ware',
    owner: 'body',
    fixed: false,
    at: ['household.goods'],
    years: 4,
    uses: null,
    mend: null,
    graded: false,
    from: 'sim/pottery POTS.breakage (a quarter break a year)',
  }),
  shoes: row({
    group: 'ware',
    owner: 'body',
    fixed: false,
    at: ['household.goods'],
    years: null,
    uses: 32,
    use: 'game day walked',
    mend: null,
    graded: false,
    from: 'sim/leather LEATHER.shoeDays (a pair)',
  }),
  cloth: row({
    group: 'ware',
    owner: 'body',
    fixed: false,
    at: ['household.cloth'],
    years: null,
    uses: null,
    mend: null,
    graded: true,
    from: 'sim/stores: lengths by grade, no wear in store',
  }),
  dress: row({
    group: 'ware',
    owner: 'pawn',
    fixed: false,
    at: ['pawn.dress'],
    years: 3,
    uses: null,
    mend: null,
    graded: true,
    from: 'sim/dress DRESS.years (its worth falls to 0)',
  }),
  // ---- worth ----
  memorial: row({
    group: 'worth',
    owner: 'body',
    fixed: true,
    at: ['farmstead.memorials'],
    years: null,
    uses: null,
    mend: null,
    graded: true,
    from: 'sim/memorial: set on the farm, never changed',
  }),
});
// A farm's or village's facility: a building on a tile, built in stages, its upkeep offered below sim/facilities FACILITIES.mend; timber,
// it wears as a house on the ground does (Kim, 1 Dec: everything wears; a starting value).
function facility(): Belonging {
  return {
    group: 'building',
    owner: 'body',
    fixed: true,
    at: ['facility'],
    years: 10,
    lasts: 30,
    uses: null,
    mend: null,
    hours: 40,
    graded: false,
    from: '',
  };
}
// The one wear model's closed form (VB-2137): a condition `cond` set at game hour `at`, worn in a line from whole to nothing over `years`,
// read at game hour `now`; never below 0. Allocates nothing.
const worn = (cond: number, at: number, now: number, years: number) => Math.max(0, cond - (now - at) / (years * YEAR));
// A kind's condition lost a year (its variant's, for a row with lives by variant): 1 / its years; 0 for a kind that does not wear by age.
function wearOf(kind: string, variant?: string) {
  const B = belongingOf(kind);
  const y = !B || B.years === null ? null : typeof B.years === 'number' ? B.years : B.years[variant ?? ''];
  return y ? 1 / y : 0;
}
// A kind's structure lost a year while kept whole (its variant's): 1 / its lasts; 0 for a kind with no structure.
function lastsOf(kind: string, variant?: string) {
  const B = belongingOf(kind);
  const y = !B || B.lasts === undefined ? null : typeof B.lasts === 'number' ? B.lasts : B.lasts[variant ?? ''];
  return y ? 1 / y : 0;
}
// @tunable WORN: how a worn implement works (VB-2139; Kim, 1 Dec: its working falls gradually with its condition, a worn quern grinds
// slower, a worn whetstone saves less): `least`, the share of its working left at nothing, rising in a line to the whole at whole (the
// millstones' MILL.dull, 0.5, the first such share). A starting value.
const WORN = { least: 0.5 };
// The share of its working an implement keeps at condition `cond` (0 to 1): `least` at nothing, the whole at whole. Allocates nothing.
const working = (cond: number, least = WORN.least) => least + (1 - least) * Math.min(1, Math.max(0, cond));
// @tunable STRUCTURE: a building's structure, its long life (VB-2137 part 2; Kim, 1 Dec: a well-kept house wears slower). It wears at its
// kind's rate times 1 + neglect * (1 - upkeep): whole upkeep, its row's `lasts`; none, (1 + neglect) times as fast. `seed`: the bounds of
// a seeded building's structure (houses of every age). Starting values.
const STRUCTURE = { neglect: 2, seed: [0.4, 1] };
// The area under an upkeep condition worn in a line over `hours`: from `cond`, losing `rate` an hour, never below 0 (condition-hours).
function upkeepArea(cond: number, rate: number, hours: number) {
  if (hours <= 0 || cond <= 0) return 0;
  if (rate <= 0) return cond * hours;
  const zero = cond / rate;
  return hours <= zero ? cond * hours - (rate * hours * hours) / 2 : (cond * cond) / (2 * rate);
}
// A structure `s` set `hours` ago, worn since at `lasts` (a year's loss, kept whole) times 1 + neglect (1 - upkeep), where `area` is the
// upkeep's area over those hours (upkeepArea): closed form, never below 0.
const structureWorn = (s: number, hours: number, area: number, lasts: number) =>
  Math.max(0, s - (lasts * ((1 + STRUCTURE.neglect) * hours - STRUCTURE.neglect * area)) / YEAR);
// The row of belonging `kind`, or null.
const belongingOf = (kind: string) => (Object.hasOwn(BELONGINGS, kind) ? BELONGINGS[kind] : null);

// A fence stretch's condition now (VB-2137, part 1b: the one wear model; no daily pass): its `cond` at game hour `condAt`, worn in a line
// over the fence row's years. Its mender writes both (keepFence).
const fenceCondition = (st: State, s: { cond: number; condAt: number }) =>
  worn(s.cond, s.condAt, st.t, 1 / wearOf('fence'));
// A stretch's condition set to `cond` now: by its mender (sim/building, sim/workdays) or its layer (sim/layout).
function keepFence(st: State, s: { cond: number; condAt: number }, cond: number) {
  s.cond = cond;
  s.condAt = st.t;
}
// At seeding: each stretch keeps the condition it was laid with (sim/layout, before there was a clock), from the start on.
function seedFences(st: State) {
  for (const v of st.villages) for (const s of v.fence) s.condAt = st.t;
  for (const f of st.farmsteads) for (const s of f.fence || []) s.condAt = st.t;
}
// A save from before VB-2137 part 1b: each stretch's condition as saved, from the load on.
VB.migration(145, (st: State) => {
  for (const v of st.villages) for (const s of v.fence) if (s.condAt === undefined) s.condAt = st.t;
  for (const f of st.farmsteads) for (const s of f.fence || []) if (s.condAt === undefined) s.condAt = st.t;
});

// @tunable FITTED (VB-2417): what ironware built in (sim/ironware) leaves of a building's loss of condition a year, a house's (sim/house) and
//   a facility's (sim/facilityrecords). Proposed (Kim agreed in outline, 28 Dec 2026).
const FITTED = 0.75;
export {
  FITTED,
  BELONGINGS,
  STRUCTURE,
  WORN,
  working,
  belongingOf,
  worn,
  wearOf,
  lastsOf,
  upkeepArea,
  structureWorn,
  fenceCondition,
  keepFence,
  seedFences,
};

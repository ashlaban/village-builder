// @sys sim/belongings [material]: the belongings' table (VB-2136; design.md, Goods, production and animals: Belongings): every kind of
// thing a pawn or a body owns, apart from food, materials, land and animals, as one row: its group, its owner's tier, whether it is fixed
// (goes with the land) or movable (goes with the people), where the state keeps it, and how it wears and is mended today. Data only: no
// module reads it yet. The numbers mirror the tunables named in `from`, which the modules still read; the one wear model (VB-2137) moves
// them here, with the two conditions and the agreed lifespans.
//
// A row's fields:
//   group   building (stands on a tile, built in stages), way (lies along tiles), vehicle (built, moves, carries), implement (one of each
//           a household keeps, used in making), ware (counted made goods in the stores), worth (never wears; leaves play by a way out)
//   owner   'body' (a household, village, town or estate: its speaker controls it) or 'pawn' (owned and controlled by one person)
//   fixed   true: goes with the land, owned by whoever holds it (or stands by leave on it); false: movable (lösöre), goes with the people
//   at      where the state keeps it: an entity's field ('household.quern'), a facility kind ('facility'), or a list ('st.booths')
//   years   real years (one game year each) from whole to nothing, unmended, of the sound grade; null: it does not wear by age today
//   uses    uses from whole to nothing, in `use` units; null: it does not wear by use today
//   mend    the condition below which its upkeep is offered; null: none today
//   graded  a made good with a grade of workmanship (its life times the grade's); built things are not graded (Kim, 16 Nov)
//   from    the tunables the numbers mirror, and what the row's model does that the one wear model will change
export type BelongingGroup = 'building' | 'way' | 'vehicle' | 'implement' | 'ware' | 'worth';
export type Belonging = {
  group: BelongingGroup;
  owner: 'body' | 'pawn';
  fixed: boolean;
  at: readonly string[];
  years: number | Readonly<Record<string, number>> | null;
  uses: number | null;
  use?: string;
  mend: number | null;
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
    at: ['farmstead.condition', 'farmstead.condAt', 'farmstead.tarredUntil', 'farmstead.grade', 'farmstead.rung'],
    years: { ground: 10, tarred: 15, stone: 12.5, empty: 12.5 },
    uses: null,
    mend: 0.8,
    graded: false,
    from: 'sim/house HOUSE (wear, wearTarred, wearStone, mendBelow); an empty house by the daily pass of sim/clock, 0.08 a year',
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
  barn: row({ ...facility(), from: 'sim/facilityrecords FACILITY.barn (wear 0), sim/facilities FACILITIES.mend' }),
  byre: row({ ...facility(), from: 'sim/facilityrecords FACILITY.byre (wear 0), sim/facilities FACILITIES.mend' }),
  storehouse: row({
    ...facility(),
    from: 'sim/facilityrecords FACILITY.storehouse (wear 0), sim/facilities FACILITIES.mend',
  }),
  bloomery: row({ ...facility(), years: 10, from: 'sim/ironwork BLOOM.wear, sim/facilities FACILITIES.mend' }),
  mill: row({ ...facility(), from: 'sim/mill FACILITY.mill (wear 0), sim/facilities FACILITIES.mend' }),
  windmill: row({ ...facility(), from: 'sim/mill FACILITY.windmill (wear 0), sim/facilities FACILITIES.mend' }),
  well: row({
    group: 'building',
    owner: 'body',
    fixed: true,
    at: ['making:well'],
    years: null,
    uses: null,
    mend: null,
    graded: false,
    from: 'sim/wells: a dug tile, no wear',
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
    years: null,
    uses: null,
    mend: 0.65,
    graded: false,
    from: 'sim/clock decayFence (a random daily loss, faster in winter), sim/rules fenceMendBelow',
  }),
  drain: row({
    group: 'way',
    owner: 'body',
    fixed: true,
    at: ['making:drain', 'farmstead.fields[].ditch', 'farmstead.fields[].ditchAt'],
    years: 10,
    uses: null,
    mend: null,
    graded: false,
    from: 'sim/soil DITCH.years (silts as e^-(t/years), a curve, not a line)',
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
    uses: 50,
    use: 'trip',
    mend: 0.5,
    graded: false,
    from: 'sim/carts CART.wear (a trip), CART.mendAt',
  }),
  boat: row({
    group: 'vehicle',
    owner: 'body',
    fixed: false,
    at: ['household.boat'],
    years: 4,
    uses: null,
    mend: 0.5,
    graded: false,
    from: 'sim/drying BOAT (tarYears 2: leaky after, lostYears 4: lost); tarred as its upkeep; left behind when its household moves',
  }),
  // ---- implements ----
  tools: row({
    group: 'implement',
    owner: 'body',
    fixed: false,
    at: ['household.tools'],
    years: null,
    uses: 1000,
    use: 'hour of field work',
    mend: null,
    graded: false,
    from: 'sim/ironwork TOOLS.wear (an hour, less with a whetstone), mended as winter craft; graded later (VB-762)',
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
    from: 'sim/whetstone rows (years): works whole until its life ends, then a spare is set',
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
    from: 'sim/whetstone rows (years): works whole until its life ends',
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
    from: 'sim/quern QUERN.years: works whole until its life ends, then is replaced',
  }),
  loom: row({
    group: 'implement',
    owner: 'body',
    fixed: false,
    at: ['household.loom'],
    years: null,
    uses: null,
    mend: null,
    graded: false,
    from: 'sim/textile: built once, no wear',
  }),
  millstones: row({
    group: 'implement',
    owner: 'body',
    fixed: false,
    at: ['village.millstones'],
    years: null,
    uses: null,
    mend: null,
    graded: true,
    from: 'sim/mill: hewn for the mill, no wear',
  }),
  // ---- wares ----
  pots: row({
    group: 'ware',
    owner: 'body',
    fixed: false,
    at: ['household.pots'],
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
    at: ['household.shoes'],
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
// A farm's or village's facility: a building on a tile, built in stages, its upkeep offered below FACILITIES.mend; no wear unless its kind
// has one.
function facility(): Belonging {
  return {
    group: 'building',
    owner: 'body',
    fixed: true,
    at: ['facility'],
    years: null,
    uses: null,
    mend: 0.6,
    graded: false,
    from: '',
  };
}
// The row of belonging `kind`, or null.
const belongingOf = (kind: string) => (Object.hasOwn(BELONGINGS, kind) ? BELONGINGS[kind] : null);

export { BELONGINGS, belongingOf };

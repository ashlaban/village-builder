// The shapes of the state (VB-382): `st` (State), its world `w` (World), and the records it holds. Types only: no module imports this
// file at run time, and src/load.js does not import it. Drafted on 30 Nov 2026 from seeded runs (founders and heirs, seeds 7 and 11, 300
// game days each) and from the `@state` lines; each field names the module that has its line (grep
// `@state st.NAME` there); a field typed `any` is still to be written out. A field that was absent in some of the runs is optional (`?`).
// tests/state-types.js checks that every key a seeded state has is declared here.
// The exported functions take them at their signatures (VB-382 part 3: `st: State`, `hh: Household`, `w: World`). The state's caches,
// built after sim/scenarios' makeState (st.living, st.graph and the like), are optional: makeState's fresh state has none.

import type { SKILLS } from './sim/skills.ts';
// Types that one module alone uses are declared in that module, beside its code, and joined here (Kim, 10 Dec 2026).
import type { Cause, LastCause } from './culture.ts';
export type { Cause, LastCause } from './culture.ts';
import type { CourtDue } from './sim/asking.ts';
export type { CourtDue } from './sim/asking.ts';
import type { AskOpen } from './sim/asks.ts';
export type { AskOpen } from './sim/asks.ts';
import type { BorderCase } from './sim/territory.ts';
import type { Site } from './sim/sites.ts';
import type { Cart } from './sim/carts.ts';
export type { Cart } from './sim/carts.ts';
import type { Livelihood } from './sim/class.ts';
export type { Livelihood } from './sim/class.ts';
import type { ClimateDate, ClimateState } from './sim/climate.ts';
export type { ClimateDate, ClimateState } from './sim/climate.ts';
import type { Actor } from './sim/questions.ts';
export type { Actor } from './sim/questions.ts';
import type { DigAt } from './sim/dig.ts';
export type { DigAt } from './sim/dig.ts';
import type { RecordEvent } from './sim/eventline.ts';
export type { RecordEvent } from './sim/eventline.ts';
import type { MemberEdge, MemberGraph } from './sim/graph.ts';
export type { MemberEdge, MemberGraph } from './sim/graph.ts';
import type { Droveway } from './sim/grazing.ts';
export type { Droveway } from './sim/grazing.ts';
import type { HandsToday } from './sim/hands.ts';
export type { HandsToday } from './sim/hands.ts';
import type { FenceStretch } from './sim/layout.ts';
export type { FenceStretch } from './sim/layout.ts';
import type { LyingOwner, EstateGoods, EstateLot } from './sim/lying.ts';
export type { LyingOwner, EstateGoods, EstateLot } from './sim/lying.ts';
import type { StoneKind, Memorial } from './sim/memorial.ts';
export type { StoneKind, Memorial } from './sim/memorial.ts';
import type { VillageMill } from './sim/mill.ts';
export type { VillageMill } from './sim/mill.ts';
import type { PawnMod } from './sim/mood.ts';
export type { PawnMod } from './sim/mood.ts';
import type { ObligationBase, ObligationsBy, ObligationDraft } from './sim/obligations.ts';
export type { ObligationBase, ObligationsBy, ObligationDraft } from './sim/obligations.ts';
import type { Due } from './sim/obliged.ts';
export type { Due } from './sim/obliged.ts';
import type { OccasionPlace, Asked } from './sim/occasions.ts';
export type { OccasionPlace, Asked } from './sim/occasions.ts';
import type { KeptOffer } from './sim/round.ts';
export type { KeptOffer } from './sim/round.ts';
import type { Story, KnownStory } from './sim/stories.ts';
export type { Story, KnownStory } from './sim/stories.ts';
import type { ActorOf } from './sim/tar.ts';
export type { ActorOf } from './sim/tar.ts';
import type { VisitPlan } from './sim/visits.ts';
export type { VisitPlan } from './sim/visits.ts';
import type { AskEntry } from './sim/wishes.ts';
export type { AskEntry } from './sim/wishes.ts';
import type { HouseholdYields } from './sim/yields.ts';
export type { HouseholdYields } from './sim/yields.ts';

/** A pawn's wish, kept when it is not the default (sim/wishes, @state pawn.wish): its rungs best first, its farm (or null), its partner (or null), by 'pawn' when its controller authored it, the bar to its match last told, and when a refused match is offered again. */
export interface Wish {
  rank: readonly string[];
  farm: number | null;
  partner: number | null;
  by?: string;
  told?: string;
  again?: number;
}

export interface State {
  /** @state src/sim/clock.ts */
  t: number;
  /** the hour the run started (sim/scenarios seed); absent in a state not seeded by seed() (tests' own) */
  start?: number;
  /** @state src/sim/clock.ts */
  tick: number;
  /** @state src/sim/scenarios.ts */
  rng: any;
  /** @state src/sim/scenarios.ts */
  w: World;
  /** @state src/sim/scenarios.ts */
  ECON: any;
  /** @state src/sim/scenarios.ts */
  pawns: Pawn[];
  /** @state src/sim/scenarios.ts */
  unions: Union[];
  /** @state src/sim/scenarios.ts */
  households: Household[];
  /** @state src/sim/scenarios.ts */
  farmsteads: Farmstead[];
  /** @state src/sim/scenarios.ts */
  villages: Village[];
  /** @state src/sim/scenarios.ts */
  used: Set<number>;
  /** @state src/sim/scenarios.ts */
  scenario: string;
  /** @state src/sim/scenarios.ts */
  makeFields: boolean;
  /** @state src/sim/scenarios.ts */
  jobs: Map<string, Job>;
  /** @state src/sim/scenarios.ts */
  jobsBy: Map<string, Set<Job>>;
  /** @state src/sim/records.ts */
  idx: any;
  /** @state src/sim/agents.ts */
  stepAt: any;
  /** @state src/sim/scenarios.ts */
  jobSeq: number;
  /** @state src/sim/weather.ts */
  weather: any[];
  /** @state src/sim/scenarios.ts */
  record: any[];
  /** @state src/sim/records.ts */
  recordYears: any[];
  /** @state src/sim/records.ts */
  recordFold: any;
  /** @state src/sim/routes.ts */
  pathCache: Map<any, any>;
  /** @state src/sim/routes.ts */
  routeFallbacks: number;
  /** @state src/sim/routes.ts */
  routeDirty: Set<any>;
  /** @state src/sim/routes.ts */
  routeKept: any;
  /** @state src/sim/routes.ts */
  routeCosts: Map<number, any> | null;
  /** @state src/sim/scenarios.ts */
  talks: number;
  /** @state src/sim/scenarios.ts */
  driftMul: number;
  /** @state src/sim/scenarios.ts */
  naturalDeaths: boolean;
  /** @state src/sim/player.ts */
  player: any;
  /** @state src/sim/scenarios.ts */
  demand: number[];
  /** @state src/sim/scenarios.ts */
  meetingLog: any[];
  /** @state src/sim/herds.ts */
  herds: Herd[];
  /** @state src/sim/herds.ts */
  headSeq: number;
  /** @state src/sim/scenarios.ts */
  agents: Agent[];
  /** @state src/sim/scenarios.ts */
  visualDirty: boolean;
  /** @state src/sim/scenarios.ts */
  rigDirty: Set<any>;
  /** @state src/sim/scenarios.ts */
  farmDirty: Set<any>;
  /** @state src/sim/scenarios.ts */
  villageDirty: Set<any>;
  /** @state src/sim/scenarios.ts */
  regrow: Set<any>;
  /** @state src/sim/scenarios.ts */
  treeDirty: Set<any>;
  /** @state src/sim/scenarios.ts */
  biomeDirty: Set<any>;
  /** @state src/sim/scenarios.ts */
  pathDirty: Set<any>;
  /** @state src/sim/claims.ts */
  claims: Map<number, Claim[]>;
  /** @state src/sim/claims.ts */
  claimSeq: number;
  /** @state src/sim/claims.ts */
  landDirty: Set<number>;
  /** @state src/sim/scenarios.ts */
  cairns: Map<number, { a: number; b: number; t: number; also?: number[] }>;
  /** @state src/sim/offers.ts */
  offers: KeptOffer[];
  /** @state src/sim/marriage.ts */
  betrothals?: Betrothal[];
  places?: PlacePromise[];
  /** @state src/sim/offers.ts */
  offerSeq: number;
  /** the proposals a played pawn turned down, not made again for a while (sim/offers) */
  saidNo?: { key: string; until: number }[];
  /** @state src/sim/occasions.ts */
  occasions: Occasion[];
  /** @state src/sim/occasions.ts */
  occasionSeq: number;
  /** @state src/sim/journeys.ts */
  away: Stay[];
  /** @state src/sim/journeys.ts */
  awaySeq: number;
  /** @state src/sim/journeys.ts */
  consignments: Consignment[];
  /** @state src/sim/building.ts */
  /** @state src/sim/building.ts */
  booths: Booth[];
  /** @state src/sim/building.ts */
  boothSeq: number;
  /** @state src/sim/scenarios.ts */
  sites: Site[];
  /** @state src/sim/scenarios.ts */
  siteSeq: number;
  /** @state src/sim/scenarios.ts */
  given: any[];
  /** @state src/sim/facilityrecords.ts */
  facilities: Facility[];
  /** @state src/sim/deer.ts */
  deer: any;
  /** @state src/sim/records.ts */
  living?: number[];
  /** @state src/sim/records.ts */
  liveHouseholds?: number[];
  /** @state src/sim/crowding.ts */
  crowdN?: number[];
  /** @state src/sim/crowding.ts */
  crowd?: number[];
  /** @state src/sim/graph.ts */
  edges?: MemberEdge[];
  /** @state src/sim/graph.ts */
  graph?: MemberGraph | null;
  /** @state src/sim/records.ts */
  peopleCheck?: number[];
  /** @state src/sim/spread.ts */
  front?: Set<number>;
  /** @state src/sim/spread.ts */
  lapsed?: Set<any>;
  /** @state src/sim/plans.ts */
  plans: Plans;
  /** @state src/sim/ownership.ts */
  owner?: Int32Array;
  /** @state src/sim/villagehours.ts */
  villageHours?: (number | null)[][];
  /** @state src/sim/facilityrecords.ts */
  facilityIdx?: any;
  /** @state src/sim/scenarios.ts */
  cenv?: CultureEnv;
  /** @state src/sim/followers.ts */
  followers?: Map<number, Set<number>>;
  /** @state src/sim/climate.ts */
  climate?: ClimateState | null;
  /** @state src/sim/wishes.ts */
  asking?: AskEntry[];
  /** @state src/sim/wishes.ts */
  askingBy?: Record<number, { t: number; pawn: number }[]>;
  /** @state src/sim/courting.ts */
  courtships?: number[];
  /** @state src/sim/legs.ts */
  legDue?: number[];
  /** @state src/sim/work.ts */
  workDue?: any[];
  /** @state src/sim/work.ts */
  workToday?: any;
  /** @state src/sim/asks.ts */
  asks?: AsksState;
  /** @state src/sim/lying.ts */
  lyingSeq?: number;
  /** @state src/sim/lying.ts */
  lyingBy?: Map<string, LyingLoad[]>;
  /** @state src/sim/lying.ts */
  lying?: LyingLoad[];
  /** @state src/sim/stories.ts */
  stories?: Map<number, Story>;
  /** @state src/sim/stories.ts */
  storySeq?: number;
  /** @state src/sim/obligations.ts */
  obligations?: Record<number, Obligation>;
  /** @state src/sim/obligations.ts */
  obligationSeq?: number;
  /** @state src/sim/obligations.ts */
  obligationsDue?: number[];
  /** @state src/sim/obligations.ts */
  obligationsBy?: ObligationsBy;
  /** @state src/sim/days.ts */
  daysToday?: DaysToday;
  /** @state src/sim/questions.ts */
  decisionLog?: any[];
  lastMeeting?: number;
  /** @state src/sim/hands.ts */
  handsToday?: HandsToday;
  /** @state src/sim/villagehours.ts */
  winterHours?: (number | null)[][] | null;
  /** @state src/sim/enforcement.ts */
  cases?: any[];
  /** @state src/sim/trust.ts */
  trusts?: Trust[];
  /** @state src/sim/trust.ts */
  liveTrusts?: number[];
  /** @state src/sim/droving.ts */
  herdsAway?: number[];
  // documented by an @state line, not seen in the probe runs
  /** @state src/sim/questions.ts */
  answers?: any;
  /** @state src/sim/asking.ts */
  courtDue?: CourtDue[];
  /** @state src/sim/fair.ts */
  fair?: FairRecord;
  /** timber and firewood sold at a woodpile since the start, by good (sim/woodsale) */
  woodSales?: Record<string, { sales: number; units: number; rations: number }>;
  /** @state src/sim/ownership.ts */
  titles?: Map<number, Title>;
  /** @state src/sim/tenancy.ts */
  tenancyEnds?: any;
  /** @state src/sim/territory.ts */
  borderCases?: BorderCase[];
  /** @state src/sim/controller.ts */
  queued?: number[];
  /** @state src/sim/controller.ts */
  controlled?: number[];
  /** @state src/sim/controller.ts */
  commanded?: any;
}

export interface World {
  /** @state src/gen.ts */
  seed: number;
  /** @state src/gen.ts */
  lat: number;
  /** @state src/gen.ts */
  tJan: Float32Array;
  /** @state src/gen.ts */
  tJul: Float32Array;
  /** @state src/gen.ts */
  gdd: Float32Array;
  /** @state src/gen.ts */
  name: string;
  /** @state src/gen.ts */
  shape: 'rect' | 'hex';
  /** the options an editor's or a planned land was made with (gen.ts GenOptions), set by page/loader and kept in its saves; none on another world */
  made?: Record<string, unknown>;
  /** the tiles of the map asked for, where its islands were planned (gen.ts generate; world/grid sizeAsked) */
  asked?: number;
  /** @state src/gen.ts */
  R: number;
  /** @state src/gen.ts */
  COLS: number;
  /** @state src/gen.ts */
  ROWS: number;
  /** @state src/gen.ts */
  RR: number;
  /** @state src/gen.ts */
  W: number;
  /** @state src/gen.ts */
  H: number;
  /** @state src/gen.ts */
  HW: number;
  /** @state src/gen.ts */
  AP: number;
  /** @state src/gen.ts */
  N: number;
  /** @state src/gen.ts */
  STEP: number;
  /** @state src/gen.ts */
  CW: number;
  /** @state src/gen.ts */
  CH: number;
  /** @state src/gen.ts */
  KS: number;
  /** @state src/gen.ts */
  elev: Float32Array;
  /** @state src/gen.ts */
  macro: Float32Array;
  /** @state src/gen.ts */
  hx: Float32Array;
  /** @state src/gen.ts */
  hy: Float32Array;
  /** @state src/gen.ts */
  he: Float32Array;
  /** @state src/gen.ts */
  hp: Float32Array;
  /** @state src/gen.ts */
  hm: Float32Array;
  /** @state src/gen.ts */
  wind: number[];
  /** @state src/gen.ts */
  rain: Float32Array;
  /** @state src/gen.ts */
  shelter: Float32Array;
  /** @state src/gen.ts */
  airLayer: number;
  /** @state src/gen.ts */
  airStability: number;
  /** @state src/gen.ts */
  flow: Float32Array;
  /** @state src/gen.ts */
  pressure: Float32Array;
  /** @state src/gen.ts */
  current: Float32Array;
  /** @state src/gen.ts */
  cliff: Uint8Array;
  /** @state src/gen.ts */
  brow: Uint8Array;
  /** @state src/gen.ts */
  heightModel: 'noise' | 'provinces';
  /** @state src/gen.ts */
  metres: number;
  /** @state src/gen.ts */
  biome: Uint8Array;
  /** @state src/world/terrain.ts */
  soil: Uint8Array;
  /** @state src/world/terrain.ts */
  veg: Uint8Array;
  /** @state src/gen.ts */
  water: Uint8Array;
  /** @state src/gen.ts */
  ocean: Uint8Array;
  /** @state src/gen.ts */
  level?: Float32Array;
  /** @state src/gen.ts */
  hrnd: Float32Array;
  /** @state src/gen.ts */
  nb: Int32Array;
  /** @state src/gen.ts */
  landDist: Int16Array;
  /** @state src/gen.ts */
  region: Int32Array;
  /** @state src/gen.ts */
  regions: any[];
  /** @state src/gen.ts */
  trees: Float32Array;
  /** @state src/gen.ts */
  treesMax: Uint8Array;
  /** @state src/gen.ts */
  stones: Uint8Array;
  /** @state src/gen/rivers.ts */
  river: Uint16Array;
  /** @state src/gen/rivers.ts */
  riverTo: Int32Array;
  /** @state src/gen/rivers.ts */
  outlet: Int32Array;
  /** @state src/gen/rivers.ts */
  gathers: Int32Array;
  /** @state src/gen/rivers.ts */
  crossing: Uint8Array;
  /** @state src/gen/geology.ts */
  rock: Uint8Array;
  /** @state src/gen/geology.ts */
  deposit: Uint8Array;
  /** @state src/world/landmarks.ts */
  landmark: Uint8Array;
  /** @state src/sim/dig.ts */
  depositLeft: Uint16Array;
  /** @state src/gen/geology.ts */
  vein: Uint16Array;
  /** @state src/gen/geology.ts */
  veinKind: number[];
  /** @state src/gen/water.ts */
  fresh: Uint8Array;
  /** @state src/gen/water.ts */
  waterDepth: Float32Array;
  /** @state src/sim/entrances.ts */
  gate: Int8Array;
  yard: Int8Array;
  /** the side open to the other half of a yard, on a farm's house and on its court, -1 none (sim/entrances) */
  court?: Int8Array;
  /** @state src/sim/land.ts */
  dev: Uint8Array;
  /** @state src/sim/walking.ts */
  ground: any;
  /** @state src/sim/paths.ts */
  wear: Float32Array;
  /** @state src/sim/paths.ts */
  worn: Uint8Array;
  /** By tile, the wear of its 49 small hexes: their crossings and stages (sim/foot); a tile nobody crosses has none. */
  foot: Map<number, { n: Float32Array; stage: Uint8Array }>;
  /** By small hex, the ways walked to it, for others to join (sim/footways). */
  footways: Map<number, { days: number; next: Map<number, number>; ground: Map<number, number> }>;
  /** @state src/sim/fish.ts */
  fish: Float32Array;
  /** @state src/sim/fish.ts */
  fishDay: Int32Array;
  /** @state src/sim/forage.ts */
  forage: Float32Array;
  /** @state src/sim/forage.ts */
  forageYear: Int16Array;
  /** @state src/sim/grazing.ts */
  graze: Float32Array;
  grass?: Float32Array;
  grassAt?: Float32Array;
  /** @state src/sim/water.ts */
  freshWalk: Float32Array;
  /** @state src/sim/spread.ts */
  tended: Int32Array;
  /** @state src/sim/fieldrec.ts */
  broken?: Uint8Array;
  /** @state src/sim/dig.ts */
  dugDay?: Int32Array;
  /** @state src/sim/dig.ts */
  depositFull?: Uint16Array;
  /** @state src/sim/passage.ts */
  shut?: Uint8Array;
  lakeSize?: Int32Array;
  saltSprings?: number[];
}

/** A craft a pawn can practise and be called by (SKILLS.crafts, sim/skills). */
export type Craft = (typeof SKILLS.crafts)[number];
/** A pawn's work hours of the last 3 years (sim/occupations, @state pawn.hours): the years y, the work hours w of each slot, the hours at each craft c, and the craft it is called by (occ). */
export interface PawnHours {
  y: number[];
  w: number[];
  c: Record<string, number[]>;
  occ?: Craft;
}

export interface Pawn {
  id: number;
  given: string;
  sex: 'f' | 'm';
  born: number;
  died: number | null;
  father: number | null;
  mother: number | null;
  fatherName: string;
  patronym: string;
  founder: boolean;
  look: number;
  kinPush: any;
  alive: boolean;
  age: number;
  standing: number;
  interest: Float32Array | null;
  /** @state src/culture.ts */
  advocate: Cause | null;
  /** @state src/culture.ts */
  causeSince: number | null;
  /** @state src/culture.ts */
  lastCause: LastCause | null;
  // documented by an @state line, not seen in the probe runs
  // read by the code, not seen in the probe runs (VB-382 part 3)
}

/** A household's cart (sim/carts, VB-327): a hand cart or an ox cart. */
export type CartKind = 'hand' | 'ox';

/** A household's pasture (@state household.pasture, sim/grazing todaysPasture): the tile its herds graze, the game day it was chosen, and
 * the village way's end it was chosen by (absent when it was not chosen at the end of a way); `fed`, the grass the herds ate on their
 * last day out (its game day and cow-days), absent before it. */
export interface Pasture {
  tile: number;
  since: number;
  to?: number;
  fed?: { day: number; n: number };
}
/** The region of land a household grazes its herds on (@state household.grazing, sim/grazing layGrazing): its tiles, sorted; the game day it
 * was last laid out; the house it was laid from; `drawn`, those its head has drawn instead (sim/herdplan), which hold while it is there; `milk`, the rations milked on the pasture and not fetched; `pail`, those on their way
 * home and who carries them. */
export interface GrazingLand {
  tiles: number[];
  laid: number;
  house: number;
  drawn?: number[];
  milk?: number;
  pail?: { by: number; n: number };
}
/** A household's hand quern (@state household.quern, sim/quern): the kind of its stone (a kind of the good 'quern'), its grade (0 to 4,
 * sim/workmanship) and the game hour it was made. A save from before VB-733 names the stone `rock` instead of `kind`; sim/quern's
 * quernsLoaded moves it over at load. */
export interface Quern {
  kind: string;
  grade: number;
  made: number;
  rock?: string;
}
// A module may declare the fields it owns beside its code (`declare module '../types.ts' { interface Household {...} }`; TypeScript
// merges the parts): sim/stores declares the stores (Kim, 12 Dec 2026). The fields below are shared, or their owner's part is not moved yet.
export interface Household {
  id: number;
  farmstead: number;
  holder: number;
  herds: number[];
  manure: number;
  /** @state src/sim/agents.ts */
  blocked?: Record<string, { kind: string; site: number; why: string; t: number }>;
  guardian?: number | null;
  // documented by an @state line, not seen in the probe runs
  /** @state src/sim/disputes.ts */
  grievance?: any;
}

/** A person as sim/records person makes one: the pawn without what the systems fill in once the state is built (sim/society, attitudes, traits, skills, ties, relations). */
export type PawnRecord = Omit<
  Pawn,
  | 'alive'
  | 'age'
  | 'att'
  | 'leans'
  | 'anc'
  | 'standing'
  | 'interest'
  | 'advocate'
  | 'causeSince'
  | 'lastCause'
  | 'ties'
  | 'tieT'
  | 'homeHours'
  | 'rel'
  | 'bands'
  | 'traits'
  | 'leanDays'
  | 'skill'
>;

/** A field's stage in its year (sim/fields; sim/landyear TASKS). */
export type FieldStage = 'stubble' | 'sown' | 'growing' | 'ripe' | 'stooks' | 'fallow' | 'scrub';

/** A field of a farm, or of a village's commons (@state farmstead.fields[], sim/fields; village.commonFields, sim/commons). */
export interface Field {
  id: number;
  tile: number;
  /** a key of CROPS (sim/crops): a crop, or the course fallow */
  crop: string;
  stage: FieldStage;
  /** game days sown and reaped, or null */
  sown: number | null;
  reaped: number | null;
  /** sheaves held on it */
  held: number;
  /** the biome key its tile had when its project began (sim/fieldrec) */
  ground: string;
  /** its course: a key of ROTATIONS, its place in it, and absent or true when sown out of turn (sim/rotations, sim/courses) */
  rotation: string;
  step: number;
  turn?: boolean;
  /** its own courses, a year each, by its head's hand in place of its rotation's (sim/courses) */
  courses?: string[];
  /** its soil (sim/soil) */
  nutrients: number;
  /** the crop last reaped on it, until a fallow year breaks the run (SOIL.again); absent: none */
  bore?: string;
  inherent: number;
  tilth: number;
  tilthAt: number;
  ditch?: number;
  ditchAt?: number;
  surplus?: number;
  surplusYear?: number;
  /** the game day of its last use (VB-1527) */
  used?: number;
  /** a fallow field's rest this year (VB-348) */
  rest?: number;
  /** the year's work hours by its own household and by others (VB-462) */
  hoursOwn?: number;
  hoursOther?: number;
  /** whether a load of its latest harvest is home: absent before the first, false when it rotted in the stooks (sim/fields) */
  home?: boolean;
  /** times cattle or deer got into the standing crop since it was sown (VB-136) */
  trampled?: number;
  browsed?: number;
  part?: number; // the share of the field hoed and sown, absent for the whole (partial sowing, Kim, 7 Dec)
  patches?: number; // while it is being sown, how many of its 49 patches are (sim/fields PATCHES); absent: none
  cut?: number; // while it is being reaped, how many of its patches are (sim/fields patchesReaped); absent: none
}

/** A meadow of a farm (@state farmstead.meadows[], sim/meadows). */
export interface Meadow {
  id: number;
  tile: number;
  stage: 'grass' | 'mown' | 'aftermath';
  /** the game day it was mown, or null */
  mown: number | null;
  /** hay held on it */
  held: number;
  inherent: number;
}

/** A farm held in trust by kin (sim/trust, @state st.trusts): the record of each one, written only there; see its @state line for each field. */
export interface Trust {
  id: number;
  household: number;
  trustee: number;
  ward: number | null;
  people: number[];
  told: string[];
  start: number;
  end: number | null;
  why: string | null;
}
/** A party that owns or works land (sim/ownership): a household, a village, or a pawn that holds land only under a title (VB-034). */
export type Party = PartyRef;
/** A title over a holding (sim/ownership, @state st.titles): its kind and farm, who owns and who uses it, since which hour, its basis (null for a farm's own), its rent and why. */
export interface Title {
  kind: 'farm' | 'field' | 'meadow';
  farm: number;
  owner: Party;
  user: Party;
  since: number;
  basis: string | null;
  rent: number;
  why: string;
  /** a farm let anew or its lease renewed: the fields its rent counts, by tile; one cleared since adds its own once it has borne a crop
   *  (sim/ownership countField; Kim, 25 Dec 2026) */
  counted?: number[];
}
export interface Farmstead {
  id: number;
  village: number;
  household: number | null;
  name: string;
  rowAngle: number;
  fence: any;
  /** this year's hay places off its own land (sim/meadows wildHay; Kim, 2 Dec): unclaimed land and its village's outland, mown first come */
  line?: number | null;
  ruin?: boolean; // an empty farm's house worn to nothing (sim/clock); who holds it is `household`
  condition?: number;
  structure?: number; // the house's long life at condAt (sim/house houseStructure, VB-2137)
  emptySince?: number | null;
  // documented by an @state line, not seen in the probe runs
  // read by the code, not seen in the probe runs (VB-382 part 3)
  // an old save's, moved to st.facilities on load (sim/facilityrecords)
}

// A village as the settlement generator lays it (sim/layout): the scenario adds its plots, crowding and founding after.
export type LaidVillage = Pick<
  Village,
  | 'id'
  | 'name'
  | 'center'
  | 'farmsteads'
  | 'rotation'
  | 'fence'
  | 'wood'
  | 'grain'
  | 'ledger'
  | 'totals'
  | 'green'
  | 'well'
>;
export interface Village {
  id: number;
  farmsteads: number[];
  fence: FenceStretch[];
  green: boolean;
  well: number | null;
  /** @state src/sim/expansion.ts */
  plots: any[];
  crowded: number;
  // read by sim/mill and sim/levies, never set: no village is dissolved today (VB-383)
  dissolved?: boolean;
}

/** The pair of millstones hewn for a village's mill (sim/mill): the rock's kind and the grade it was hewn at (VB-761). */
export interface VillageMillstones {
  kind: string;
  grade: number;
  /** Sharpness when last dressed (VB-2137), worn over the millstones row's years; with condAt. Absent in an old save: whole. */
  cond?: number;
  condAt?: number;
}

export interface Agent {
  id: number;
  ox: number;
  oy: number;
  basis?: string | null;
  // documented by an @state line, not seen in the probe runs
  /** @state src/sim/day.ts */
  taking?: any;
  /** @state src/sim/journeys.ts */
  moving?: any;
  // read by the code, not seen in the probe runs (VB-382 part 3)
}

// A head of cattle (sim/herds, @state herd.head[]): its kind 'calf' | 'heifer' | 'cow' | 'bull' | 'steer' | 'ox'; calved, the game year a
// cow last calved (absent before her first calf).
export interface Beast {
  id: number;
  name: string;
  sex: 'f' | 'm';
  born: number;
  kind: string;
  calved?: number;
}
// An entry of a herd's cull (sim/byre): a head of cattle by id, or a lot of sheep of a kind; lean, a slaughter forced by short hay.
export interface CattleCull {
  id: number;
  head: number;
  lean: boolean;
}
export interface SheepCull {
  id: number;
  sheep: Sheep;
  lot: number;
  lean: boolean;
}
export type Sheep = 'ewe' | 'ram' | 'lamb';
// What every herd has (sim/herds, @state st.herds[]); cattle and sheep add their own below.
export interface HerdBase {
  id: number;
  household: number | null;
  home: number;
  /** standing away, to be led home before the stall begins (sim/droving leadAway) */
  before?: boolean;
  cullSeq: number;
  lean: number;
  unfed: number;
  herder: number | null;
  herded: number;
  /** out on its household's pasture by day and night (sim/grazing); absent by the farm */
  afield?: boolean;
  milked?: number;
  /** @state src/sim/droving.ts */
  at?: number;
  // documented by an @state line, not seen in the probe runs
  /** @state src/sim/droving.ts */
  tile?: any;
}
export interface CattleHerd extends HerdBase {
  species: 'cattle';
  head: Beast[];
  cull: CattleCull[];
}
export interface SheepHerd extends HerdBase {
  species: 'sheep';
  cull: SheepCull[];
  ewes: number;
  rams: number;
  lambs: number;
  lambed?: number;
  fleece?: number;
}
export type Herd = CattleHerd | SheepHerd;

export interface Union {
  id: number;
  a: number;
  b: number;
  start: number;
  end: number | null;
  kind: string;
}

export interface Facility {
  id: number;
  kind: string;
  tile: number;
  owner: PartyRef | null; // null for a farm's outbuilding: it goes with the farm, kept by who holds it (sim/facilities keeper)
  farm?: number; // a farm's outbuilding: the farm it stands at (VB-1911)
  stage: number;
  done: number;
  condition?: number;
  condAt?: number;
  structure?: number; // its long life at condAt (sim/facilityrecords structureOf, VB-2137)
  built?: number | null;
  walls?: 'stone'; // its walls laid in stone (sim/facilityrecords wallIn), absent for timber
  ironware?: true; // ironware built in as it was raised (sim/facilityrecords fit)
  fell?: number; // the game hour it fell in, until work on it begins again (sim/facilityrecords fallIn)
}

/** A site's step at one of its tiles (sim/sites plot.places): its kind, its steps, the step it is at, the hours kept on its open step. */
export interface SitePlace {
  tile: number;
  kind: string;
  steps: string[];
  i: number;
  fresh?: boolean;
  done?: number;
}
/** A cottage's stage at a site (sim/sites plot.steps, sim/cottageplan): its hours, the hours done, the walls' wood. */
export interface SiteStage {
  kind: string;
  place: number;
  hours: number;
  done: number;
  wood?: number;
}
export interface Job {
  id: number;
  key: string;
  kind: string;
  /** a save's before VB-1750, deleted at load (sim/agents) */
  cast?: unknown;
  owner: any;
  site: number;
  /** @state src/sim/work.ts */
  done: number;
  claims: number[];
  posted: number;
  step: number | null;
  farm?: any;
  amount?: number;
  live?: boolean;
  /** @state src/sim/work.ts */
  at?: number;
  /** @state src/sim/work.ts */
  rate?: number;
  /** @state src/sim/work.ts */
  due?: number | null;
  op?: string;
  hours?: number;
  good?: string;
  fuel?: number;
  water?: number;
  boat?: boolean;
  leaky?: boolean;
  village?: number;
  timberFor?: any;
  dest?: number;
  meadow?: any;
  stretch?: any;
  field?: any;
  plot?: any;
  /** a site's job: the pawns of its party (sim/sites, its `party.all`) */
  party?: number[];
  // of a field's ploughing and sowing, how many of its patches are sown once it is done (sim/fieldwork plowJob); of its reaping, how many were
  // still to reap when it was posted (reapJob)
  patches?: number;
  part?: number; // a hoeing of part of its field (partial sowing, Kim, 7 Dec); a mowing of part of its meadow (sim/meadows mowPart)
  drawn?: number; // sim/work: the part of its rate that is the ox team's
  parted?: number[]; // sim/work: the hands whose part of the field is done
  /** a restoration job: its claimant and when the claim was made (sim/farmclaims) */
  claim?: { by: number; since: number };
  cottage?: boolean;
  /** a booth's job: the pawn whose staked booth it raises, and the booth's id (sim/building) */
  boothOf?: number;
  boothId?: number;
  /** a roofless household's job, before other work (VB-1544) */
  shelter?: boolean;
  /** asked for the whole island, whoever owns it (sim/building timberWork; sim/jobs islandJob) */
  isle?: boolean;
  /** timber fetched to a site of felling (sim/building) */
  onSite?: boolean;
  /** a building's timber at the farm, set down on its household's timber pile (sim/building drawHome) */
  toPile?: boolean;
  /** a farm's own site's job, asked at its farm, not the island (sim/sites; sim/jobs islandJob) */
  home?: boolean;
  /** what was left at a landing when a house moved, and the grain's kinds by share (VB-1667) */
  moving?: boolean;
  parts?: Record<string, number>;
  /** the day the harvest a lying load came from was reaped (sim/lying lay, VB-1814) */
  reaped?: number;
  /** @state src/sim/methods.ts */
  made?: number;
  from?: number;
  use?: string;
  n?: number;
  pawn?: number;
  spare?: boolean;
  crop?: string;
  herd?: any;
  entry?: any;
  common?: boolean;
  cart?: CartKind;
  // documented by an @state line, not seen in the probe runs
  /** @state src/sim/lying.ts */
  left?: any;
  /** @state src/sim/jobs.ts */
  named?: number[];
  /** @state src/sim/jobs.ts (job.suggested): a hand-planned household's job not in its plan */
  suggested?: boolean;
  // an expansion job's (sim/expansion), not seen in the probe runs (VB-382 part 3)
  tr?: any;
  /** the mill's facility id, for a grinding job (sim/mill) */
  mill?: number;
  /** a wood trip sent to a tile of the plan's choosing (sim/wood) */
  chosen?: boolean;
  /** the project plan whose open step the job is, by its id (sim/projects planAt); absent on a save's before it */
  project?: number;
  /** a blaze job's trail: the pawn whose trail it cuts (sim/trails) */
  trailOf?: number;
}

// A task as the estimate and the work's reckoning read it: a job, or a virtual one a step makes for itself (sim/estimate), which has no
// id, key, site, posted or step.
export type Task = Partial<Job> & Pick<Job, 'kind' | 'done' | 'claims' | 'owner'>;
/** The holder of a plan: a household, a village or a pawn (sim/plans). */
// A claim on a tile (sim/claims): who holds it, realised or not, why, when made and last renewed (game hours), its order made, and a
// realised claim's end (game hours) or null.
export interface Claim {
  by: HolderRef;
  state: string;
  why: string;
  since: number;
  renewed: number;
  seq: number;
  until: number | null;
}
/** Who holds a plan (sim/plans): a party. */
export type HolderRef = PartyRef;
/** A step of a project plan (sim/steps, sim/projects). */
export interface PlanStep {
  // given by sim/steps link (VB-1752): a project plan's steps have none until linked into their holder's plan
  id?: number;
  kind: string;
  /** its tile and hours; none for the ground of a plot, worked at its `places` */
  place?: number;
  hours?: number;
  stake?: string;
  why?: any;
  who?: number[];
  author?: string;
  state?: string;
  wood?: number;
  timber?: number;
  /** the loads of timber the walls of a new farm take where it starts as a farmhouse; absent, a cottage's (sim/cottageplan) */
  takes?: number;
  spends?: Record<string, number>;
  places?: SitePlace[];
  done?: number;
  /** a green's well step: the loads its lining takes, and those carried to the green (sim/green, VB-1584) */
  stone?: number;
  brought?: number;
  /** where the stone a step waits for is broken (sim/churchstone) */
  rock?: number;
}
// The last task that left a pawn's own plan (sim/steps, @state plan.lastTask): by key {key, kind, t}, or a goal at a tile {kind, site,
// t, which}.
export type LastTask = { kind: string; t: number; key?: string; site?: number; which?: any };
// A place where a fetched gift lies (sim/gifts, sim/journeys; VB-461): its tile, the household it lies at (or null) and the store's
// village (or null), the place's name, the grain still lying there by crop; a loan's, a keep's or a start in life's.
export interface GiftStop {
  at: number;
  from: number | null;
  village: number | null;
  name: string;
  left: number;
  parts: Record<string, number>;
  loan?: boolean;
  keep?: boolean;
  start?: boolean;
  as?: 'rent' | 'share' | 'wage' | 'sale'; // what the load is booked as when fetched in (VB-1960, VB-1175; a sale: sim/tradeparty)
  stake?: number; // a pawn's stake fetched to its home: the pawn (VB-1696)
  farm?: number; // with stake: the farmstead it lay at
  good?: string; // the good that lies there, absent for grain (sim/deal: every deal's goods are handed over alike)
  grade?: number; // its workmanship, a graded good's (sim/asks: a pot ordered keeps its potter's)
  // what the fetcher carries out to pay for it, to household `to`: grain (sim/tradeparty), or goods, and the days of work promised with
  // them (sim/foodbuy)
  pay?: {
    to: number;
    n: number;
    parts: Record<string, number>;
    lots?: { good: string; n: number; grade?: number }[];
    days?: number;
    ware?: { good: string; n: number }[]; // goods paid with (sim/tender), and the metal a client brings its smith, for that much less (sim/asks, VB-2244)
  };
  party?: number; // the trading party it is fetched for, shared out by stake on its return (sim/tradeparty)
  hold?: boolean; // still in its seller's store, held for the buyer until taken up there (bought; sim/targets holds)
}
// A gift carried to household `to` (sim/gifts; VB-291): n grain by crop.
export interface CarriedGift {
  to: number;
  n: number;
  parts: Record<string, number>;
  good?: string; // absent for grain
}
// A gift fetched for household `to`, or hauled from it to village `village`'s store (sim/gifts; VB-461, VB-849): the grain on the
// bearer's back (held) by crop, the places still to fetch from, and what the load in hand was (from, keep, start, loan).
export interface FetchedGift {
  to: number;
  held: number;
  parts: Record<string, number>;
  stops: GiftStop[];
  village?: number;
  haul?: boolean;
  from?: string;
  keep?: boolean;
  start?: boolean;
  loan?: boolean;
  as?: 'rent' | 'share' | 'wage' | 'sale';
  stake?: number; // a load of a pawn's stake (VB-1696)
  good?: string; // the good of the load in hand, absent for grain
  grade?: number; // its workmanship, a graded good's
  party?: number; // the trading party the load in hand is fetched for (sim/tradeparty)
}
export type Gift = CarriedGift | FetchedGift;
// How a buyer pays a maker on its round (sim/selling): its spare grain (the rest as a debt), a debt, or goodwill for a gift.
export type SalePay = 'grain' | 'debt' | 'gift';
// Pieces of one good for a buyer, of one grade where the good has grades, at the price agreed (rations a quantum of a sound piece)
export interface SaleLot {
  good: string;
  n: number;
  price: number;
  grade?: number;
}
// A buyer on a maker's round: what is for it, and how it is to pay
export interface SaleStop {
  household: number;
  pay: SalePay;
  lots: SaleLot[];
}
// What a buyer took and gave, in rations: the grain in the seller's hands, the debt promised (before what custom adds), the goodwill
export interface SaleDone {
  household: number;
  lots: SaleLot[];
  grain: number;
  ware?: { good: string; n: number }[]; // the goods paid beside the grain (sim/tender)
  debt: number;
  gift: number;
}
// A maker's round under way: the selling household, the buyers still to see, what is done, the grain in hand by crop, and what comes
// home unsold.
export interface SaleRound {
  seller: number;
  out: number; // the game hour it left
  hours: number; // the walking hours reckoned for it
  stops: SaleStop[];
  done: SaleDone[];
  grain: number;
  parts: Record<string, number>;
  unsold: SaleLot[];
  got?: { good: string; n: number }[]; // the metal buyers gave for a smith's wares, brought home (sim/selling, VB-2244)
}
// A way to the smithy at farm `forge` for a household's tools (sim/mending; household.mending says which): `fetch`, to bring them home; the
// blooms carried there for them; and the grain, by crop, that pays household `to` for the work
export interface SmithTrip {
  household: number;
  forge: number;
  fetch: boolean;
  iron: number;
  to: number | null;
  grain: number;
  parts: Record<string, number>;
  ware?: { good: string; n: number }[]; // the goods paid beside the grain (sim/tender)
  laid?: true; // the worn tools are laid down at the smithy: its bearer walks home without them
}
// A pawn's stay away from home (sim/journeys, @state st.away[]): a journey or a lodging; the fields sim/journeys describes.
// A cooking pot packed for the road (sim/journeys, sim/pottery): its good (a clay cooking pot or an iron one) and its grade
export interface PackedPot {
  good: string;
  grade: number;
}
export interface Stay {
  id: number;
  pawn: number;
  why: string;
  bed: number | null;
  roof: string;
  food: number;
  parts?: Record<string, number>;
  from: number | null;
  to: number;
  back?: boolean;
  gift?: Gift | null;
  village?: number;
  stay?: number;
  guest?: boolean;
  host?: number;
  jobs?: string[];
  walk?: number;
  until?: number;
  carry?: Record<string, number>;
  boat?: { hh: number; home: number; far: number }; // the boat it goes by to another island (sim/boating)
  ferry?: { home: number; far: number }; // the shores of the boat another rows it over in, to its new home (sim/ferrying)
  brings?: number; // the pawn one who rows is to bring back, until it is there (sim/ferrying)
  lasts?: number; // the hour of the day its legs go on until, past the end of work (an outing to a rite over the sea)
  sell?: SaleRound; // a maker's round with ordered goods (sim/selling)
  smith?: SmithTrip; // on the way to a smithy with worn tools, or for the mended ones (sim/mending)
  pot?: PackedPot; // a spare cooking pot in its pack, cooked in on the road (sim/journeys packPot, sim/pottery)
  /** a save's before VB-473, deleted at load (sim/agents) */
  due?: unknown;
}
// A trip for goods agreed and not yet set out (sim/journeys, @state st.consignments[]).
export interface Consignment {
  id: number;
  pawn: number;
  why: string;
  from: number;
  to: number;
  dest: { village: number; farm: number | null } | null;
  hours: number;
  sea: boolean;
  gift: Gift;
}
// A pawn's plan record (sim/steps, st.plans.pawns; VB-1752, VB-1754): its body, its steps by horizon, and its last task once it plans
// for itself (absent before).
export interface PawnPlanRecord {
  reviewed: number | null;
  body: PartyRef;
  year: RecordStep[];
  ahead: RecordStep[];
  season?: RecordStep[] | null;
  lastTask?: LastTask | null;
}
// A plan record of any body (sim/steps planFor).
export type PlanRecord = HouseholdPlan | VillagePlan | PawnPlanRecord;
// A task of a pawn's own plan (sim/steps pawnPlan): by key {key (a job's key), kind, site (its tile or -1)}, or at a tile {kind (a goal
// kind), site, and a fell task's n and got, an upgrade's or outbuilding's what}; from, by: game days, a dated task's.
export interface PawnTask {
  key?: string;
  kind: string;
  site: number;
  n?: number;
  got?: number;
  part?: number; // a part of its field's work, one of several there: which (sim/parts: @state goal.part)
  all?: boolean; // a cutting of firewood that takes, beyond the `n` it reserves, whatever timber is to spare (sim/cutting)
  due?: number; // of a head's own cutting's `n`, what its fellings have still to bring home (sim/cutting)
  what?: string;
  from?: number;
  by?: number;
  sowBy?: number; // a plant task planned after its year's sowing shut: the end of the next sowing it waits for (game hours; sim/fieldwork)
  inTime?: boolean; // a plant task laid by the crop plan: its field is sown in its crop's window, not as soon as the ground is open (sim/fieldwork)
  on?: number; // an upgrade task to a great house: the tile its head chose for it (sim/court)
  mown?: number; // a hay task at a tile of wild grass mown before this year: the mowings done there when it was planned (sim/meadows)
}
export interface RecordStep {
  id: number;
  what: any;
  who: any;
  why: any;
  author: string;
  state: string;
  left?: any;
  from?: number;
  by?: number;
  risk?: { short: number; since: number; why?: string }; // sim/steps atRisk: @state step.risk, step.kept, step.tookBack
  kept?: boolean;
  tookBack?: { from: number; t: number; by?: number; why?: string };
  byAuto?: boolean; // sim/steps autoBy: @state step.byAuto
  begun?: number;
  start?: number; // sim/steps startTask: @state step.start
  cut?: boolean; // sim/steps layPieces: @state step.cut
}
// What every standing plan has: its holder, its review hours and days, its stores' flag, reservations and their reasons, and its
// record of steps (sim/steps: body, year, ahead; a household's season too).
export interface PlanBase {
  /** its last weekly and seasonal looks (sim/surprise, @state plan.looked) */
  looked: { week: number; season: number } | null;
  holder: HolderRef;
  kind: string;
  nextReview: number;
  last: number | null;
  woke: number | null;
  replan: boolean;
  dirty: boolean;
  reserved: Record<string, number>;
  reasons: Record<string, string>;
  reviewed: number | null;
  body: PartyRef;
  year: RecordStep[];
  ahead: RecordStep[];
}
// What sim/outlook reckons (@state plan.outlook): its intakes summed by what and frame season, and what a plan by hand leaves out.
export type IntakeRow = { what: string; season: number; n: number };
export type LeftOut = { good: string; what: string; tile?: number; crop?: string; n: number };
// A supply as plan.outlook holds it (sim/outlook, @state plan.outlook).
export type Supply = {
  own: number;
  with: number;
  lo?: number;
  mid?: number;
  hi?: number;
  state: string;
  season: number | null;
  seasons: number[];
  parts: {
    store: number;
    need: number[];
    intakes: IntakeRow[];
    spoilt: number;
    needNext?: number; // hay: the stall's need in the spring after the frame (sim/outlook hay)
    ends?: { own: number; with: number }; // what each walk ends with, less the need not met (page/ui2anchor's sums)
    share?: number;
    target?: number;
    lying?: { n: number; lost: number };
    left?: LeftOut[];
  };
};
export type Outlook = { year: number; season: number; day: number; food: Supply; fuel: Supply; hay: Supply };
export interface HouseholdDay {
  made: number;
  lists: Record<string, string[]>;
  fits: Record<string, (number | null)[]>;
  hours: Record<string, number[]>;
  free: Record<string, number>;
  slack?: Record<string, number>;
  edited?: { t: number; by: number | null };
  off?: number[];
  risk?: [string, number][];
  noway?: string[];
}
// A household's standing plan: each field below is described where it is written (@state plan.<field>); null until first written,
// but the head, undefined until it is first drawn (sim/seasonal newHead: null while the household has no holder).
/** A dated grant of a household's plan (sim/voice, sim/grants): [pawn id, first game day, days, from (the game hour), with (the pawn visited, or null), begun (the last game day begun, or -1)]. */
export type DatedGrant = [number, number, number, number, number | null, number];
/** The head's grants on a household's plan (sim/grants): standing ones by pawn id, [season key, hours a day], and dated ones. */
export interface HouseholdGrants {
  season: Record<string, [number, number]>;
  dated: DatedGrant[];
}
export interface HouseholdPlan extends PlanBase {
  season: RecordStep[] | null;
  tiles: Record<string, number>;
  counted: number | null;
  head?: { pawn: number; since: number; bias: Record<string, number> } | null;
  levies: { at: number; of: Record<number, any[]> } | null;
  tally: LevyTally | null;
  day: HouseholdDay | null;
  build: { tile: number; kind: string | null } | null;
  budget: Budget | null;
  fit: Fit | null;
  outlook: Outlook | null;
  /** the head's last thought of the year, held until surprised (sim/surprise, @state plan.thought) */
  thought: { at: number; day: number; t: number; head: number | null; balance: number[]; promised: number[] } | null;
  weighed: Record<string, number> | null;
  grants: HouseholdGrants | null;
  placed: any;
  /** the goods its head buys though it could make them, weighed once a season (sim/asks, @state plan.bought) */
  bought: { at: number; goods: string[] } | null;
  want: CowWant | null;
  /** timber or firewood the household means to buy (sim/woodsale) */
  buy: import('./sim/woodsale.ts').WoodBuy | null;
  /** firewood promised to buyers, felled and cut beyond the household's own goal until fetched (sim/woodsale) */
  sold: number;
  aim: any;
  chosen: any;
  /** what the head's own rule would do with the farm's fields while the household is planned by hand (sim/plans, @state plan.idea) */
  idea: { verb: 'rotation' | 'courses' | 'sowOutOfTurn'; args: Record<string, any> } | null;
}
// The pawns on duty today (sim/days, @state st.daysToday): {day, by: {pawn id: [obligation id, hours worked today, 1 once its day
// is given]}}.
export interface DaysToday {
  day: number;
  by: Record<number, [number, number, number]>;
  /** debt levies whose last day it is, a day of them named for it: what is left is settled the next morning (sim/levies) */
  ends?: number[];
}
// A pawn's book of its working hours (sim/levies, @state agent.book; VB-1761): the day open (null before the first), the tick booked
// to, its hands and levy that day, its six parts (PARTS) and the days behind ([day, hands, levy, ...six parts], newest first); the
// goodwill gathered toward its head (gw, gwTo: VB-1779).
export interface DayBook {
  day: number | null;
  at: number;
  hands: number;
  levy: number | null;
  p: number[] | null;
  past: (number | null)[][];
  gw?: number;
  gwTo?: number;
  vgw?: number;
  vgwTo?: number;
}
// A household's season's tally of hours by member ([demanded, taken, given]), the year's count and the season before (sim/levies,
// @state plan.tally).
export interface LevyTally {
  at: number;
  of: Record<string, number[]>;
  year: { at: number; of: Record<string, number[]> };
  last?: { at: number; of: Record<string, number[]> };
}
// A household's labour budget for a season (sim/levies, @state plan.budget; VB-1778).
export interface Budget {
  at: number;
  from: number;
  sig: string;
  weeks: number[];
  total: number;
  outer: number;
}
// How a household's season fits its labour budget (sim/levies, @state plan.fit; VB-1778): help [[step id, routine, from, until,
// hours]], lowered {store: units}, demand (hours) where it is short.
export interface Fit {
  at: number;
  short: number;
  week: number;
  servant?: number;
  help?: [number, string, number, number, number][];
  lowered?: Record<string, number>;
  demand?: number;
}
// A village's standing plan: its routines this year (sim/routines) and their lots (sim/levies), the proposals before its meeting.
/** A holder's proposal on a village's agenda (sim/meetings, @state plan.proposed): by the holder's pawn, in the year, a routine or the custom of lots, and its value (the routine's key, or the lots' rule). */
export interface Proposal {
  by: number;
  year: number;
  what: 'routine' | 'lots' | 'churchgoing';
  value: string;
}
export interface VillagePlan extends PlanBase {
  /** none until one is planned (sim/steps record) */
  season?: RecordStep[] | null;
  routinesBy: string;
  routinesYear: number;
  proposed: Proposal[] | null;
  lotsAt: number | null;
  lotsOf: string[] | null;
  lotsHad: Record<number, Record<string, number>> | null;
  routineLeft: { by: any; days: Record<string, number> } | null;
  lotsRule: string | null;
  /** whether going to the rite is a duty, once the meeting has voted on it (sim/customs churchRule) */
  churchRule: string | null;
}
// st.plans (sim/plans): the standing plans by holder, the pawns' plan records (sim/steps), the due-queue (sim/plandays), the project
// plans (sim/projects) and the counters of their ids.
export interface Plans {
  households: Map<number, HouseholdPlan>;
  villages: Map<number, VillagePlan>;
  pawns: Map<number, PawnPlanRecord>;
  due: [number, number, number][];
  short: [number, number][];
  projects: ProjectLists;
  projectSeq: number;
  stepSeq: number;
}
// A farm's shelter on its house tile (sim/building, @state farmstead.shelter): loads brought, hours of its raising, the hour it was
// raised (null while it is being raised), its condition at condAt.
export interface Shelter {
  /** its ground cleared (BOOTH.clear), the first step of its raising (sim/building clearsite) */
  cleared: boolean;
  wood: number;
  done: number;
  built: number | null;
  cond: number;
  condAt: number;
}
// A booth that stands (sim/building, @state st.booths[]); its water once asked for (@state booth.water).
export interface Booth {
  id: number;
  tile: number;
  by: number | null;
  maker: number;
  guests: number[];
  built: number;
  wood?: number; // its timber step's loads
  cond: number;
  condAt: number;
}
/** The project plans under way (sim/projects, @state st.plans.projects): each holder's, by its kind and id, and the plots for heirs among them. */
export interface ProjectLists extends Record<HolderRef['type'], Map<number, ProjectPlan[]>> {
  heirPlots: ProjectPlan[];
}
/** A project plan (sim/projects, VB-123): what a holder is making, and its steps. */
export interface ProjectPlan {
  id: number;
  holder: HolderRef;
  kind: string;
  what: string;
  ground?: string;
  started?: number;
  steps: PlanStep[];
  open: number;
  /** the facility a facility plan builds or mends (sim/facilities, sim/facilityrecords) */
  facility?: number;
  /** the stone, clay and metal laid at the site of the workshop it raises, by good and kind, and not yet built in (sim/projectplans) */
  laid?: Record<string, number>;
  /** the lots of ironware built into what it raises (sim/ironware) */
  ironware?: number;
  reserved: Record<string, any>;
  reasons: Record<string, string>;
  water?: number;
  small?: boolean;
  cart?: string;
  field?: number;
  village?: number;
  plot?: number;
  /** a plot's fields split off to its holder at a handover, its house built by them (sim/expansion, VB-034) */
  split?: number[];
  /** a plot for a head's heir: the household building it (sim/expansion, VB-255) */
  by?: number;
  /** a head's torp on new land: the village it was begun from; a new village is founded at the move-in (sim/torp) */
  newLand?: number;
  /** a head's torp that starts as a farmhouse: the rung its farm is raised at; absent, a cottage (sim/expansion) */
  rung?: 'timber';
  /** a settlers' plot: the id of its site, whose party builds it and moves in (sim/sites, VB-787) */
  siteNo?: number;
  /** a cleared plot nobody has: the game hour it was first found unclaimed (sim/allotment) */
  vacant?: number;
  /** a plot for a head's heir paused while the household's surplus is gone: the game hour it was paused at (sim/projectmenu) */
  paused?: number;
  granted?: number;
  /** a torp granted to one not a child of its head's (sim/torpgrant): no advance on a share, no animals led away */
  crofter?: boolean;
  intended?: number;
  to?: number | null;
  hours?: any;
  booth?: number; // a staked booth's (sim/building): the id it will stand under, its tile, whom its maker lets in
  tile?: number;
  /** a restoring pawn's project: the farm it restores (sim/farmclaims, sim/projects onFarm) */
  farm?: number | null;
  /** a restoring pawn's project: the game hour it was begun (sim/farmclaims) */
  since?: number;
  guests?: number[];
  /** an upkeep nobody asked for, of a household planned by hand: its job is a suggestion until its plan takes it up (sim/facilities) */
  offered?: true;
  /** true when begun beside a plan (sim/projectplans) */
  side?: boolean;
  /** a gate's plan: the side of the house it turns to, 0 to 5 (sim/gateturn) */
  gateSide?: number;
  /** a great house's plan: the tile its head named for it, taken as the plan is made (sim/court) */
  site?: number;
}
/** A culture (culture.ts makeCulture; @state st.cenv). */
export interface Culture {
  id: number;
  name: string;
  customs: Int8Array;
  centres: number[];
  parent: number | null;
  founded: number;
  history: { t: number; cause: string; from: number }[];
  namePrefs: { farm: string[] };
  practices: Record<string, string>;
  values: Record<string, number> | null;
  lastAgg?: Float32Array;
  size?: number;
}
/** Who made a village's choice of gathering: its meeting, or its culture's practice when the meeting did not decide (sim/gathering). */
export type GatheringBy = 'meeting' | 'asLastYear' | 'nothing';
/** A village's choice of gathering and the gathering it goes to (sim/gathering, @state village.gathering). */
export interface VillageGathering {
  chosen: number;
  by: GatheringBy;
  hosting: boolean;
  prefs: number[];
  year: number | null;
  host: number | null;
  ale: number;
  cases?: number;
  matches?: number;
}
/** A household's plan of who goes to the gathering (sim/gathering, @state household.gathering); a bed is [pawn, host household, in the barn]. */
export interface HouseholdGathering {
  year: number;
  planned: boolean;
  packed: boolean;
  go: number[];
  beds: [number, number, boolean][];
}
/** The last gathering a pawn was at (sim/gathering, @state pawn.gathered). */
export interface Gathered {
  host: number;
  year: number;
}
/** A culture's settlement, one a village with the same id (sim/society addSettlement). */
export interface Settlement {
  id: number;
  name: string;
  culture: number;
  kind: string;
  tie: number;
  practice: Int8Array;
  fissionYears: number;
  divergence: number;
  lastSupport?: Float32Array;
  lastVoices?: number;
  /** the walking hours to its culture's centre, and the living near kin its people have there (sim/society updateTie) */
  distance?: number;
  kinLinks?: number;
}
/** The Culture environment (@state st.cenv): plain data; its lookups are hooks (sim/society hooks). */
export interface CultureEnv {
  t: number;
  cultures: Culture[];
  settlements: Settlement[];
  driftMul: number;
  people?: Pawn[];
}
/** A side of a goods offer (sim/offers refOf): a household, or a village's store. */
/** A side of an offer that is no pawn: a household or a village (sim/party). */
export type OfferSide = PartyRef & { type: 'household' | 'village' };
/** A household's want of a cow (sim/exchange, VB-390): the household that gives it, the animal and how, each null while none is found. */
export interface CowWant {
  what: 'cow';
  from: number | null;
  kind: 'heifer' | 'cow' | null;
  by: 'kin' | 'deal' | null;
}
/** A party to an obligation: a household, a village or a pawn; declared by sim/party, which answers what it stands for. */
import type { PartyRef } from './sim/party.ts';
export type { PartyRef };
/** An outer levy, kind `days` (sim/levies; VB-462, VB-1767). */
export interface DaysObligation extends ObligationBase {
  kind: 'days';
  owes: ObligationBase['owes'] & { days: number };
  source: string;
  terms: any;
  window: [number, number] | null;
  asked: number;
  named: { day: number; pawn: number | null }[];
  worked: number;
  breaches: { day: number; K: number; by: number; n?: number }[];
  why?: { step: any; of: any };
  debt?: number;
}
/** The retired's keep, kind `keep` (VB-1315, sim/keep). */
export interface KeepObligation extends ObligationBase {
  kind: 'keep';
  short: { year: number; days: number };
  pressed: number;
  pressedIn: number | null;
  ordered: number | null;
  held: boolean;
  saved: number;
  giftIn: number | null;
}
/** A loan, kind `loan` (VB-312, sim/loans). */
export interface LoanObligation extends ObligationBase {
  kind: 'loan';
  missed: number;
  lent: number;
}
/** A sibling's share, a wage or a rent: the common fields only. */
export interface PlainObligation extends ObligationBase {
  kind: 'share' | 'wage' | 'rent' | 'order' | 'placed';
}
// A lot in a dealer's load at the fair (sim/fair, @state pawn.load): units of a good; grain's rations by crop; a larder good's spoiling
// hour; an animal's record (the lot one head); got: taken in a swap, to be passed on.
export interface Lot {
  good: string;
  n: number;
  parts?: Record<string, number>;
  until?: number;
  head?: Beast;
  grade?: number;
  got?: boolean;
}
// Quanta of a good, as a swap names each side (sim/fair): whole quanta, or fractional to weigh an exact ratio.
export interface Quanta {
  good: string;
  n: number;
}
// One side of a swap: quanta of one good, or of several
export type SwapSide = Quanta | { lots: Quanta[] };
// What a dealer carries to the fair (sim/fair, @state pawn.load).
export interface Load {
  household: number;
  until: number;
  lots: Lot[];
  cap: number;
}
// A fair held this year at a village's gathering (sim/fair, @state st.fair).
export interface FairDay {
  host: number;
  year: number;
  dealers: number;
  proposals: number;
  deals: number;
  worth: Record<string, number>;
  noChange: number;
  hard: number;
  told: boolean;
}
export interface FairTally {
  packed: number;
  home: number;
  laid: number;
  lost: number;
}
// The fair's record (sim/fair, @state st.fair).
export interface FairRecord {
  loads: number[];
  fairs: FairDay[];
  goods: Record<string, FairTally>;
}
export type Obligation = DaysObligation | KeepObligation | LoanObligation | PlainObligation;
/** Which side of an obligation a party is on. */
export type ObligationSide = 'debtor' | 'creditor';

/** The kinds of occasion (sim/occasions OCCASIONS). */
export type OccasionKind =
  'meeting' | 'wedding' | 'funeral' | 'harvest' | 'ale' | 'call' | 'rite' | 'evening' | 'gathering';
/** An occasion called and not yet over (sim/occasions, @state st.occasions[]). */
export interface Occasion extends OccasionPlace {
  id: number;
  kind: OccasionKind;
  for: number[];
  start: number;
  end: number;
  overrides: boolean;
  asked: Asked[];
  come: number[];
  due: number;
  fresh?: Record<number, number>;
  /** the households whose village has made it a duty to come (sim/venues) */
  bound?: number[];
  /** at a rite, the pairs who spoke there and had not known each other (sim/occasions) */
  met?: [number, number][];
}
/** An answer an offer waits for (sim/offers): its key, the pawn who gives it, and yes, no or not yet (null). */
export interface Answer {
  key: string;
  by: number;
  yes: boolean | null;
}
/** A good's tally of asks (sim/asks, @state st.asks.tally): asked, met and lapsed. */
export interface AskTally {
  asked: number;
  met: number;
  lapsed: number;
}
/** The asks of the goods (sim/asks, @state st.asks): the open ones and the tally, each by good. */
export interface AsksState {
  open: Record<string, AskOpen[]>;
  tally: Record<string, AskTally>;
}
export interface Offer {
  /** the pawn who makes it; a village gives through its alderman */
  from: number;
  /** a pawn id, or the village whose store a gift goes to */
  to: number | OfferSide;
  basis: string;
  gives: any;
  wants: any;
  made: number;
  due: number;
  round?: boolean;
  /** a proposal's that stands longer for a played pawn: when the others answer it (sim/offers) */
  judged?: number;
  village?: number;
  fancy?: number;
  terms?: any;
  /** a match's defaults where the asking side set its own terms (sim/terms termsFor) */
  norms?: { dowry: number; gift: number };
  answers: Answer[];
  /** set when the offer is kept (st.offers); one answered at once never takes one */
  id?: number;
  servant?: number;
  home?: number;
  asker?: string;
  // a match offer's (sim/marriage), not seen in the probe runs (VB-382 part 3)
  courted?: any;
  // a help offer's household (sim/help), read by sim/levies
  household?: number;
  /** a gift's or a loan's parties, {from, to} as refs (sim/exchange, sim/loans: their basis's check) */
  parties?: { from: OfferSide; to: OfferSide };
  /** a place's (sim/service): one who leaves whatever the hands at home; one for help */
  anyHands?: boolean;
  help?: boolean;
}

// A holder of stores (sim/stores; VB-237, VB-383): a pawn, a household or a village. sim/stores tells them apart by a field only
// that kind has (`farmstead`, `center`, `given`), and TypeScript narrows on the same test (`'farmstead' in holder`).
export type Holder = Pawn | Household | Village;

// A store of grain, with a ledger and yearly totals (sim/stores): a household's or a village's (VB-383).
export type Store = Household | Village;

// The verbs and their arguments (VB-383): one row a verb registered with sim/commands, its args' keys as the verbs read them and the
// callers give them (drafted 30 Nov 2026 from the code; each `any`, all optional, until written out). A misspelt verb, source or
// argument in a command literal fails tsc; tests/state-types.js checks that the rows are the registered verbs.
// A verb's row stands beside its handler, in the module that registers it (`declare module '../types.ts' { interface VerbArgs {...} }`:
// TypeScript merges the rows, Kim, 10 Dec 2026); the rows left here are of verbs registered in a loop, or in a module at its line limit.
export interface VerbArgs {
  extend: Record<string, any>;
  order: { n?: any; op?: any; steps?: any; store?: any; tile?: any; what?: any };
  press: Record<string, any>;
  project: { tile?: any; what?: any };
  target: { n?: any; op?: any; steps?: any; store?: any; tile?: any; what?: any };
  tile: { n?: any; op?: any; steps?: any; store?: any; tile?: any; what?: any };
}
export type Verb = keyof VerbArgs;
// who chooses an act (sim/commands SOURCES)
// A betrothed pair (sim/marriage settleMatch; Kim, 5 Dec 2026): they marry by the Decision "Marry and move" (sim/betrothal).
// promise: the pawn a torp is promised to (Kim, 8 Dec 2026): the pair marries into its farm once it holds one.
export type PlacePromise = { servant: number; household: number; since: number; anyHands?: boolean; wage?: number };
export type Betrothal = {
  man: number;
  woman: number;
  home: number;
  terms: any;
  courted: boolean;
  since: number;
  promise?: number;
  wed?: number; // the game day named for the wedding (sim/betrothal)
  read?: number[]; // read out at a rite or a yearly meeting: the pawns who heard it (sim/betrothal)
};
export type Source =
  | 'planner'
  | 'player'
  | 'pawn'
  | 'round'
  | 'meeting'
  | 'occasion'
  | 'talk'
  | 'help'
  | 'offer'
  | 'asking'
  | 'courting'
  | 'handover'
  | 'succession'
  | 'death'
  | 'trust'
  | 'found'
  | 'restoration'
  | 'construction'
  | 'debug';
// A command (sim/commands): plain data, its args checked against its verb's row.
/** The verb issued as the settlement, `{settlement}`: rally, from the page's debug drawer only. A meeting's acts (gathering, routines,
 * decide) are its alderman's, with the village in their args (VB-2130; Kim, 4 Dec 2026: a village acts through its head). */
export type SettlementVerb = 'rally';
/** The verbs issued with no args at some site (sim/journeys, sim/clock, sim/byre, sim/pastimes, ...): their handlers must not assume args. */
export type BareVerb = 'goHome' | 'work' | 'raiseBooth' | 'cull' | 'pastime';
// A command. Every verb with a row of args is issued with them, so its handlers may read c.args; a verb with no args, or a BareVerb,
// may come without.
export type Command = {
  [V in Verb]: { actor: ActorOf<V>; verb: V; target?: any; source: Source } & (V extends BareVerb
    ? { args?: VerbArgs[V] | null } // a bare verb's args may be null (sim/controller's work commands)
    : {} extends Required<VerbArgs[V]>
      ? { args?: VerbArgs[V] }
      : { args: VerbArgs[V] });
}[Verb];
// The mark of a command a pawn's own plan fed (sim/controller nextOf): what fed it, its kind and job key, and a task at a tile's goal
// kind, tile and `what` (absent when the task has none).
export type PlanMark = {
  from: 'routine' | 'vital' | 'task' | 'sleep' | 'day';
  kind: string | null;
  key: string | null;
  goal?: string;
  site?: number;
  what?: string;
};
// A command in a pawn's queue (sim/controller, @state pawn.control): begun (null, or the game time), ref (the act's reference, or null),
// and plan, its plan's mark when the plan fed it.
export type QueuedCommand = Command & { begun: number | null; ref: any; plan?: PlanMark }; // ref: its verb's own (sim/commands perform)
// A pawn's controller (sim/controller, @state pawn.control).
export interface Control {
  auto: boolean;
  queue: QueuedCommand[];
  refused: { verb: string; why: string; t: number } | null;
}
// One verb's command, e.g. CommandOf<'work'>.
export type CommandOf<V extends Verb> = Extract<Command, { verb: V }>;

// Who owns a job, a claim or a built thing: a reference by kind and id (sim/jobs post, sim/claims, sim/facilities).
/** Who owns a job, a claim or a facility: a party (buildings own nothing, Kim 13 Dec 2026). */
export type OwnerRef = PartyRef;
// A load lying where it was put down (sim/lying, @state st.lying): its kind, amount, place and what its delivery reads of its task.
export interface LyingLoad {
  id: number;
  kind: string;
  n: number;
  tile: number;
  x: number;
  y: number;
  t: number;
  owner: LyingOwner;
  of: LyingOf;
}
// What a lying load's delivery reads of its task (sim/lying): each key only where the task has it.
export interface LyingOf {
  src?: number;
  cart?: string | { kind: string; built: number };
  field?: { crop?: string; reaped?: number | null };
  meadow?: unknown;
  farm?: number;
  village?: number;
  common?: boolean;
  dest?: number;
  step?: number | null;
  from?: number;
  parts?: Record<string, number>;
  moving?: boolean;
  good?: string;
  grade?: number;
  kept?: boolean;
  walk?: number;
  crop?: string;
  reaped?: number;
  goods?: EstateGoods;
}

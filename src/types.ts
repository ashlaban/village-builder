// The shapes of the state (VB-382): `st` (State), its world `w` (World), and the records it holds. Types only: no module imports this
// file at run time, and it is not in src/manifest.json. Drafted on 30 Nov 2026 from seeded runs (founders and heirs, seeds 7 and 11, 300
// game days each) and from the `@state` lines, which each field points to; a field typed `any` is still to be written out. A field that
// was absent in some of the runs is optional (`?`). tests/state-types.js checks that every key a seeded state has is declared here.
// The exported functions take them at their signatures (VB-382 part 3: `st: State`, `hh: Household`, `w: World`). The state's caches,
// built after sim/scenarios' makeState (st.living, st.graph and the like), are optional: makeState's fresh state has none.

import type { SKILLS } from './sim/skills.ts';

/** A membership edge (sim/graph, @state st.edges): a role from one id to another (to: null when the role has none); until: null while live. */
export interface MemberEdge {
  id: number;
  from: number;
  to: number | null;
  role: string;
  since: number;
  until: number | null;
  left?: boolean;
}
/** The live index of the membership graph (sim/graph, @state st.graph): key (role, id) to the ids of the live edges, from and to. */
export interface MemberGraph {
  from: Map<number, number[]>;
  to: Map<number, number[]>;
}

/** A pawn's wish, kept when it is not the default (sim/wishes, @state pawn.wish): its rungs best first, its farm (or null), its partner (or null), and by 'pawn' when its controller authored it. */
export interface Wish {
  rank: readonly string[];
  farm: number | null;
  partner: number | null;
  by?: string;
}
/** An entry of the asking queue (sim/wishes, @state st.asking): its due time in game hours, the pawn, and the village it is filed under (null: none). */
export interface AskEntry {
  t: number;
  pawn: number;
  v: number | null;
}
/** A couple's child-on-the-way offer waiting in st.courtDue (sim/asking, VB-555): its woman and man (pawn ids), the game hour it is made, and the last time hunger may put it off. */
export interface CourtDue {
  woman: number;
  man: number;
  t: number;
  until: number;
}
/** A winter's date (sim/climate DATES): the first day of its kind; 'open' is the state before the first of them falls. */
export type ClimateDate = 'frost' | 'lakeBears' | 'soundShut' | 'soundBears' | 'thaw' | 'open';
/** The climate of a run (sim/climate, @state st.climate): the winter reckoned on autumn day 1 of `year`, each band's latitude, state and
 *  dates (each a game hour, or null), and the dates still due by hour then band. */
export interface ClimateState {
  year: number;
  bands: { lat: number; state: ClimateDate; dates: Record<ClimateDate, number | null> }[];
  due: { at: number; band: number; date: ClimateDate }[];
}

/** A visit planned and not yet set out (sim/visits): who goes, where, the game time he sets out, and the household he planned it from. */
export interface VisitPlan {
  pawn: number;
  village: number;
  due: number;
  household: number;
}

export interface State {
  /** @state src/sim/thirst.ts:27 */
  t: number;
  /** @state src/sim/clock.ts:722 */
  tick: number;
  /** @state src/sim/scenarios.ts:570 */
  rng: any;
  /** @state src/sim/scenarios.ts:572 */
  w: World;
  /** @state src/sim/scenarios.ts:572 */
  ECON: any;
  /** @state src/sim/scenarios.ts:576 */
  pawns: Pawn[];
  /** @state src/sim/scenarios.ts:586 */
  unions: Union[];
  /** @state src/sim/scenarios.ts:587 */
  households: Household[];
  /** @state src/sim/building.ts:116 */
  farmsteads: Farmstead[];
  /** @state src/sim/green.ts:28 */
  villages: Village[];
  /** @state src/sim/scenarios.ts:646 */
  used: Set<number>;
  /** @state src/sim/scenarios.ts:573 */
  scenario: string;
  /** @state src/sim/scenarios.ts:644 */
  makeFields: boolean;
  /** @state src/sim/attention.ts:12 */
  jobs: Map<string, Job>;
  /** @state src/sim/scenarios.ts:651 */
  jobsBy: Map<string, Set<Job>>;
  /** @state src/sim/records.ts:387 */
  idx: any;
  /** @state src/sim/agents.ts:549 */
  stepAt: any;
  /** @state src/sim/scenarios.ts:647 */
  jobSeq: number;
  /** @state src/sim/weather.ts:42 */
  weather: any[];
  /** @state src/sim/scenarios.ts:655 */
  record: any[];
  /** @state src/sim/records.ts:51 */
  recordYears: any[];
  /** @state src/sim/records.ts:54 */
  recordFold: any;
  /** @state src/sim/routes.ts:19 */
  pathCache: Map<any, any>;
  /** @state src/sim/routes.ts:20 */
  routeFallbacks: number;
  /** @state src/sim/routes.ts:20 */
  routeDirty: Set<any>;
  /** @state src/sim/routes.ts:19 */
  routeKept: any;
  /** @state src/sim/routes.ts:19 */
  routeCosts: Map<number, any> | null;
  /** @state src/sim/scenarios.ts:666 */
  talks: number;
  /** @state src/sim/scenarios.ts:667 */
  driftMul: number;
  /** @state src/sim/scenarios.ts:667 */
  naturalDeaths: boolean;
  /** @state src/sim/player.ts:23 */
  player: any;
  /** @state src/sim/scenarios.ts:675 */
  demand: number[];
  /** @state src/sim/scenarios.ts:653 */
  meetingLog: any[];
  /** @state src/sim/herds.ts:19 */
  herds: Herd[];
  /** @state src/sim/herds.ts:30 */
  headSeq: number;
  /** @state src/sim/legs.ts:17 */
  agents: Agent[];
  /** @state src/sim/scenarios.ts:678 */
  visualDirty: boolean;
  /** @state src/sim/scenarios.ts:678 */
  rigDirty: Set<any>;
  /** @state src/sim/scenarios.ts:679 */
  farmDirty: Set<any>;
  /** @state src/sim/scenarios.ts:679 */
  villageDirty: Set<any>;
  /** @state src/sim/scenarios.ts:680 */
  regrow: Set<any>;
  /** @state src/sim/scenarios.ts:682 */
  treeDirty: Set<any>;
  /** @state src/sim/scenarios.ts:682 */
  biomeDirty: Set<any>;
  /** @state src/sim/scenarios.ts:681 */
  pathDirty: Set<any>;
  /** @state src/sim/claims.ts:8 */
  claims: Map<number, Claim[]>;
  /** @state src/sim/claims.ts:11 */
  claimSeq: number;
  /** @state src/sim/claims.ts:12 */
  landDirty: Set<number>;
  /** @state src/sim/scenarios.ts:643 */
  cairns: Map<number, { a: number; b: number; t: number }>;
  /** @state src/sim/offers.ts:17 */
  offers: KeptOffer[];
  /** @state src/sim/marriage.ts */
  betrothals?: Betrothal[];
  places?: PlacePromise[];
  /** @state src/sim/offers.ts:26 */
  offerSeq: number;
  /** @state src/sim/occasions.ts:20 */
  occasions: Occasion[];
  /** @state src/sim/occasions.ts:28 */
  occasionSeq: number;
  /** @state src/sim/away.ts:30 */
  away: Stay[];
  /** @state src/sim/away.ts:47 */
  awaySeq: number;
  /** @state src/sim/visits.ts:46 */
  visits: VisitPlan[];
  /** @state src/sim/building.ts:117 */
  booths: Booth[];
  /** @state src/sim/building.ts:117 */
  boothSeq: number;
  /** @state src/sim/scenarios.ts:674 */
  sites: any[];
  /** @state src/sim/scenarios.ts:674 */
  siteSeq: number;
  /** @state src/sim/scenarios.ts:673 */
  given: any[];
  /** @state src/sim/facilityrecords.ts:37 */
  facilities: Facility[];
  /** @state src/sim/prospect.ts:42 */
  finds: Map<number, number[]>;
  /** @state src/sim/deer.ts:30 */
  deer: any;
  /** @state src/sim/records.ts:140 */
  living?: number[];
  /** @state src/sim/records.ts:141 */
  liveHouseholds?: number[];
  /** @state src/sim/crowding.ts:11 */
  crowdN?: number[];
  /** @state src/sim/crowding.ts:13 */
  crowd?: number[];
  /** @state src/sim/graph.ts:29 */
  edges?: MemberEdge[];
  /** @state src/sim/graph.ts:33 */
  graph?: MemberGraph | null;
  /** @state src/sim/records.ts:150 */
  peopleCheck?: number[];
  /** @state src/sim/spread.ts:51 */
  front?: Set<number>;
  /** @state src/sim/spread.ts:82 */
  lapsed?: Set<any>;
  /** @state src/sim/projects.ts:6 */
  plans: Plans;
  /** @state src/sim/ownership.ts:4 */
  owner?: Int32Array;
  /** @state src/sim/villagehours.ts:9 */
  villageHours?: (number | null)[][];
  /** @state src/sim/facilityrecords.ts:45 */
  facilityIdx?: any;
  /** @state src/sim/scenarios.ts:683 */
  cenv?: any;
  /** @state src/sim/followers.ts:62 */
  followers?: Map<number, Set<number>>;
  /** @state src/sim/climate.ts:129 */
  climate?: ClimateState | null;
  /** @state src/sim/wishes.ts:207 */
  asking?: AskEntry[];
  /** @state src/sim/wishes.ts:226 */
  askingBy?: Record<number, { t: number; pawn: number }[]>;
  /** @state src/sim/courting.ts:46 */
  courtships?: number[];
  /** @state src/sim/legs.ts:29 */
  legDue?: number[];
  /** @state src/sim/work.ts:62 */
  workDue?: any[];
  /** @state src/sim/work.ts:149 */
  workToday?: any;
  /** @state src/sim/asks.ts:18 */
  asks?: AsksState;
  /** @state src/sim/lying.ts:24 */
  lyingSeq?: number;
  /** @state src/sim/lying.ts:25 */
  lyingBy?: Map<string, LyingLoad[]>;
  /** @state src/sim/lying.ts:14 */
  lying?: LyingLoad[];
  /** @state src/sim/relations.ts:459 */
  idlers?: any;
  /** @state src/sim/stories.ts:96 */
  stories?: Map<number, Story>;
  /** @state src/sim/stories.ts:96 */
  storySeq?: number;
  /** @state src/sim/obligations.ts:10 */
  obligations?: Obligation[];
  /** @state src/sim/obligations.ts:30 */
  obligationsDue?: number[];
  /** @state src/sim/obligations.ts:32 */
  obligationsBy?: ObligationsBy;
  /** @state src/sim/days.ts:48 */
  daysToday?: DaysToday;
  /** @state src/sim/decisions.ts:4 */
  decisionLog?: any[];
  lastMeeting?: number;
  /** @state src/sim/drinking.ts:99 */
  thirstDue?: ThirstDue[];
  /** @state src/sim/hands.ts:23 */
  handsToday?: HandsToday;
  /** @state src/sim/villagehours.ts:48 */
  winterHours?: (number | null)[][] | null;
  /** @state src/sim/enforcement.ts:61 */
  cases?: any[];
  /** @state src/sim/trust.ts:34 */
  trusts?: Trust[];
  /** @state src/sim/trust.ts:38 */
  liveTrusts?: number[];
  /** @state src/sim/droving.ts:19 */
  herdsAway?: number[];
  // documented by an @state line, not seen in the probe runs
  /** @state src/sim/decisions.ts:91 */
  answers?: any;
  /** @state src/sim/asking.ts:211 */
  courtDue?: CourtDue[];
  /** @state src/sim/fair.ts:30 */
  fair?: FairRecord;
  /** @state src/sim/ownership.ts:74 */
  titles?: Map<number, Title>;
  /** @state src/sim/tenancy.ts:25 */
  tenancyEnds?: any;
  /** @state src/sim/territory.ts:216 */
  borderCases?: any;
  /** @state src/sim/controller.ts:22 */
  queued?: number[];
  /** @state src/sim/controller.ts:22 */
  controlled?: number[];
  /** @state src/sim/controller.ts:631 */
  commanded?: any;
}

export interface World {
  /** @state src/gen.ts:345 */
  seed: number;
  /** @state src/gen.ts:342 */
  lat: number;
  /** @state src/gen.ts:345 */
  name: string;
  /** @state src/gen.ts:347 */
  R: number;
  /** @state src/gen.ts:347 */
  COLS: number;
  /** @state src/gen.ts:347 */
  ROWS: number;
  /** @state src/gen.ts:347 */
  RR: number;
  /** @state src/gen.ts:349 */
  W: number;
  /** @state src/gen.ts:349 */
  H: number;
  /** @state src/gen.ts:349 */
  HW: number;
  /** @state src/gen.ts:349 */
  AP: number;
  /** @state src/sim/scenarios.ts:659 */
  N: number;
  /** @state src/gen.ts:351 */
  STEP: number;
  /** @state src/gen.ts:351 */
  CW: number;
  /** @state src/gen.ts:351 */
  CH: number;
  /** @state src/gen.ts:351 */
  KS: number;
  /** @state src/gen.ts:353 */
  elev: Float32Array;
  /** @state src/gen.ts:353 */
  macro: Float32Array;
  /** @state src/gen.ts:356 */
  hx: Float32Array;
  /** @state src/gen.ts:356 */
  hy: Float32Array;
  /** @state src/gen.ts:358 */
  he: Float32Array;
  /** @state src/gen.ts:358 */
  hp: Float32Array;
  /** @state src/gen.ts:358 */
  hm: Float32Array;
  /** @state src/gen.ts:360 */
  wind: number[];
  /** @state src/gen.ts:360 */
  rain: Float32Array;
  /** @state src/gen.ts:362 */
  biome: Uint8Array;
  /** @state src/gen.ts:364 */
  water: Uint8Array;
  /** @state src/gen.ts:364 */
  ocean: Uint8Array;
  /** @state src/gen.ts:366 */
  hrnd: Float32Array;
  /** @state src/sim/entrances.ts:13 */
  nb: Int32Array;
  /** @state src/gen.ts:368 */
  landDist: Int16Array;
  /** @state src/gen.ts:372 */
  region: Int32Array;
  /** @state src/sim/deer.ts:30 */
  regions: any[];
  /** @state src/gen.ts:376 */
  trees: Float32Array;
  /** @state src/gen.ts:376 */
  treesMax: Uint8Array;
  /** @state src/gen.ts:377 */
  stones: Uint8Array;
  /** @state src/gen/rivers.ts:202 */
  river: Uint16Array;
  /** @state src/gen/rivers.ts:204 */
  riverTo: Int32Array;
  /** @state src/gen/rivers.ts:206 */
  crossing: Uint8Array;
  /** @state src/gen/geology.ts:151 */
  rock: Uint8Array;
  /** @state src/gen/geology.ts:153 */
  deposit: Uint8Array;
  /** @state src/sim/dig.ts:28 */
  depositLeft: Uint16Array;
  /** @state src/sim/prospect.ts:42 */
  vein: Uint16Array;
  /** @state src/gen/geology.ts:158 */
  veinKind: number[];
  /** @state src/gen/geology.ts:160 */
  veinNear: Uint16Array;
  /** @state src/gen/water.ts:126 */
  fresh: Uint8Array;
  /** @state src/gen/water.ts:129 */
  waterDepth: Float32Array;
  /** @state src/sim/entrances.ts:13 */
  gate: Int8Array;
  /** @state src/sim/spread.ts:82 */
  dev: Uint8Array;
  /** @state src/sim/walking.ts:148 */
  ground: any;
  /** @state src/sim/paths.ts:19 */
  wear: Float32Array;
  /** @state src/sim/scenarios.ts:681 */
  worn: Uint8Array;
  /** @state src/sim/fish.ts:9 */
  fish: Float32Array;
  /** @state src/sim/fish.ts:9 */
  fishDay: Int32Array;
  /** @state src/sim/forage.ts:15 */
  forage: Float32Array;
  /** @state src/sim/forage.ts:15 */
  forageYear: Int16Array;
  /** @state src/sim/grazing.ts:19 */
  graze: Float32Array;
  grass?: Float32Array;
  grassAt?: Float32Array;
  /** @state src/sim/water.ts:80 */
  freshWalk: Float32Array;
  /** @state src/sim/spread.ts:55 */
  tended: Int32Array;
  /** @state src/sim/dig.ts:31 */
  dugDay?: Int32Array;
  /** @state src/sim/dig.ts:29 */
  depositFull?: Uint16Array;
  /** @state src/sim/passage.ts:17 */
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
/** An event modifier of a pawn's mood (pawn.mods, sim/mood): the event's key in MOOD, kept until the game hour `until`. */
export interface PawnMod {
  key: 'married' | 'child' | 'grieving';
  until: number;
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
  /** @state src/sim/records.ts:308 */
  household: number | null;
  /** @state src/sim/records.ts:50 */
  role: string;
  /** @state src/sim/records.ts:308 */
  servant: boolean;
  /** @state src/sim/records.ts:359 */
  servedSince: number | null;
  retired: boolean;
  look: number;
  /** @state src/sim/records.ts:50 */
  events: number[];
  pregnantUntil: number | null;
  pregnantBy: number | null;
  nursingUntil: number | null;
  nursling: number | null;
  hunger: number;
  hungerLog: number[];
  health: number;
  /** @state src/sim/thirst.ts:23 */
  drank: number;
  kinPush: any;
  /** @state src/sim/visits.ts:278 */
  visited: any;
  /** @state src/sim/gathering.ts:712 */
  gathered: Gathered | null;
  /** @state src/sim/dress.ts:15 */
  dress: any;
  alive: boolean;
  age: number;
  /** @state src/sim/attitudes.ts:60 */
  att: Float32Array;
  /** @state src/sim/attitudes.ts:61 */
  leans: Uint8Array;
  /** @state src/sim/attitudes.ts:60 */
  anc: Float32Array;
  standing: number;
  interest: Float32Array | null;
  /** @state src/culture.ts:68 */
  advocate: Cause | null;
  /** @state src/culture.ts:68 */
  causeSince: number | null;
  /** @state src/culture.ts:68 */
  lastCause: LastCause | null;
  /** @state src/sim/ties.ts:115 */
  ties: Map<any, any>;
  /** @state src/sim/ties.ts:115 */
  tieT: number;
  homeHours: number;
  /** @state src/sim/relations.ts:152 */
  rel: Map<any, any>;
  /** @state src/sim/relations.ts:154 */
  bands: Map<any, any>;
  /** @state src/sim/society.ts:199 */
  deeds?: any;
  /** @state src/sim/traits.ts:10 */
  traits: number[];
  /** @state src/sim/traits.ts:14 */
  leanDays: number | null;
  /** @state src/sim/skills.ts:9 */
  skill: number[];
  /** @state src/sim/sleepers.ts:13 */
  sleep?: any;
  /** @state src/sim/occupations.ts:27 */
  hours?: PawnHours;
  /** @state src/sim/skills.ts:106 */
  skills?: any;
  /** @state src/sim/stories.ts:102 */
  known?: KnownStory[];
  /** @state src/sim/relations.ts:512 */
  goodwill?: Map<any, any>;
  /** @state src/sim/followers.ts:61 */
  looksTo?: number | null;
  landWait?: number;
  /** @state src/sim/mood.ts:51 */
  mods?: PawnMod[];
  /** @state src/sim/wishes.ts:26 */
  wish?: Wish | null;
  /** @state src/sim/records.ts:613 */
  minder?: number | null;
  /** @state src/sim/deaths.ts:66 */
  ill?: any;
  /** @state src/sim/workdays.ts:50 */
  workdays?: any;
  /** @state src/sim/offers.ts:27 */
  ask?: number | null;
  /** @state src/sim/voice.ts:33 */
  voiced?: number;
  /** @state src/sim/pastimes.ts:237 */
  sat?: number;
  /** @state src/sim/thirst.ts:27 */
  marsh?: number;
  /** @state src/sim/terms.ts:15 */
  morningGift?: number;
  /** @state src/sim/feast.ts:94 */
  feast?: any;
  /** @state src/sim/rotations.ts:127 */
  cropBias?: any;
  /** @state src/sim/occasions.ts:20 */
  called?: number;
  /** @state src/sim/stores.ts:188 */
  stake?: number;
  /** @state src/sim/stores.ts (VB-1696): where the stake lies, {[farmstead]: n}, summing to stake */
  stakeAt?: Record<number, number>;
  /** @state src/sim/terms.ts:13 */
  advance?: any;
  /** @state src/sim/terms.ts: a child gone to new land who may still be given a portion */
  portion?: { household: number; t: number };
  /** @state src/sim/advice.ts:29 */
  advisedIn?: number;
  // documented by an @state line, not seen in the probe runs
  /** @state src/sim/memorial.ts:36 */
  inherited?: any;
  /** @state src/sim/voice.ts:444 */
  dutied?: any;
  /** @state src/sim/voice.ts:444 */
  dutyAsked?: any;
  /** @state src/sim/steps.ts:24 */
  control?: Control;
  /** @state src/sim/terms.ts:16 */
  dower?: any;
  /** @state src/sim/fair.ts:25 */
  load?: Load | null;
  /** @state src/sim/player.ts:34 */
  proposal?: any;
  /** @state src/sim/births.ts:58 */
  outside?: any;
  /** @state src/sim/births.ts:60 */
  pregnantCourting?: any;
  /** @state src/sim/courting.ts:41 */
  courting?: any;
  /** @state src/sim/courting.ts:43 */
  courtingSince?: any;
  /** @state src/sim/courting.ts:44 */
  courtRefused?: any;
  // read by the code, not seen in the probe runs (VB-382 part 3)
  diligence?: any;
  buffer?: any;
}

/** A household's digging ground (sim/dig search): the house and game year it was searched from, the nearest tile it may dig for each good (-1 with none), and whether its village's wood lies far (VB-367). */
export interface DigAt {
  house: number;
  year: number;
  clay: number;
  bogOre: number;
  peat: number;
  far: boolean;
}

/** A household's cart (sim/carts, VB-327): a hand cart or an ox cart. */
export type CartKind = 'hand' | 'ox';
export interface Cart {
  kind: CartKind;
  cond: number;
  /** its structure at game hour keptAt (sim/carts cartStructure, VB-2137) */
  structure?: number;
  keptAt?: number;
  built: number;
  /** the pawn that has it out with a load, or null */
  by: number | null;
  /** a cart left standing on the road where its carrier was released (VB-649) */
  at?: { tile: number; x: number; y: number; t: number; kept?: boolean };
  /** out at the fair with its dealer (VB-1478) */
  fair?: boolean;
}

/** A household's pasture (@state household.pasture, sim/grazing todaysPasture): the tile its herds graze, the game day it was chosen, and
 * the village way's end it was chosen by (absent when it was not chosen at the end of a way); `fed`, the grass the herds ate on their
 * last day out (its game day and cow-days), absent before it. */
export interface Pasture {
  tile: number;
  since: number;
  to?: number;
  fed?: { day: number; n: number };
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
/** A household's yield memory (@state household.yields, sim/yields): rations booked by source since the last close (tally), the years kept
 * of each (ring, the latest last) and the game year of the last close (closed). */
export interface HouseholdYields {
  tally: Record<string, number>;
  ring: Record<string, number[]>;
  closed: number;
}
export interface Household {
  id: number;
  farmstead: number;
  /** @state src/sim/records.ts:308 */
  members: any[];
  holder: number;
  /** @state src/sim/stores.ts:191 */
  grain: any;
  /** @state src/sim/stores.ts:188 */
  meals: number;
  /** @state src/sim/stores.ts:295 */
  flour: number;
  /** @state src/sim/whetstone.ts:73 */
  whetstone: any;
  /** @state src/sim/stores.ts:250 */
  whetstones: any;
  /** @state src/sim/whetstone.ts:75 */
  grindstone: any;
  /** @state src/sim/quern.ts:44 */
  quern: Quern | null;
  wood: number;
  /** @state src/sim/stores.ts:243 */
  stone: any;
  ledger: any[];
  totals: any[];
  unthreshed: number[];
  hungryDays: number;
  seedSeason: number;
  hunger: number;
  /** @state src/sim/hunger.ts:18 */
  cold: number;
  coldLog: number[];
  dry: number;
  dryLog: number[];
  waterDay: number;
  cookDay: number;
  dissolved: boolean;
  herds: number[];
  hay: number;
  /** @state src/sim/byre.ts:25 */
  haySpoilt: number;
  /** @state src/sim/stores.ts:642 */
  clay: number;
  /** @state src/sim/stores.ts:642 */
  bogOre: number;
  /** @state src/sim/stores.ts:648 */
  peat: number;
  /** @state src/sim/stores.ts:299 */
  rack: number;
  /** @state src/sim/drying.ts:78 */
  boat: any;
  /** @state src/sim/stores.ts:303 */
  tar: number;
  /** @state src/sim/stores.ts:307 */
  hides: number;
  /** @state src/sim/tar.ts:66 */
  tarPit: any;
  /** @state src/sim/carts.ts:42 */
  carts: Cart[];
  /** @state src/sim/carts.ts:44 */
  cartMiss: number;
  /** @state src/sim/larder.ts:5 */
  larder: any[];
  /** @state src/sim/pot.ts:24 */
  fresh: any[];
  fodderDay: number;
  /** @state src/sim/stores.ts:738 */
  ale: any[];
  /** @state src/sim/stores.ts:739 */
  poured: number[];
  milkDay: number;
  manure: number;
  /** @state src/sim/stores.ts:337 */
  wool: number;
  spoilt: number;
  /** @state src/sim/dig.ts:103 */
  digAt?: DigAt;
  /** @state src/sim/saltpan.ts:37 */
  saltAt?: any;
  /** @state src/sim/work.ts:164 */
  workHours?: number[];
  /** @state src/sim/ironwork.ts:104 */
  tools?: number;
  /** @state src/sim/leather.ts:35 */
  shoes?: number;
  /** @state src/sim/leather.ts:38 */
  harness?: number;
  /** @state src/sim/chores.ts:38 */
  waterFor?: number;
  /** @state src/sim/stores.ts:232 */
  timber?: number;
  /** @state src/sim/yields.ts:27 */
  yields?: HouseholdYields;
  /** @state src/sim/grazing.ts:216 */
  pasture?: Pasture;
  /** @state src/sim/loans.ts:357 */
  seedAskedIn?: number;
  /** @state src/sim/loans.ts:144 */
  seedLent?: any;
  /** @state src/sim/stores.ts:318 */
  salt?: number;
  /** @state src/sim/agents.ts:425 */
  blocked?: Record<string, { kind: string; site: number; why: string; t: number }>;
  /** @state src/sim/stores.ts:341 */
  yarn?: number;
  /** @state src/sim/class.ts:18 */
  livelihood?: Livelihood;
  /** @state src/sim/stores.ts:606 */
  threshed?: number;
  /** @state src/sim/loans.ts:283 */
  borrowedIn?: number;
  /** @state src/sim/help.ts:66 */
  askedIn?: number;
  /** @state src/sim/stores.ts:332 */
  poles?: number;
  marshDay?: number;
  /** @state src/sim/stores.ts:607 */
  sheafCrops?: string[];
  /** @state src/sim/help.ts:255 */
  giftedIn?: number;
  /** @state src/sim/textile.ts:41 */
  loom?: any;
  /** @state src/sim/occasions.ts:29 */
  harvestIn?: number;
  /** @state src/sim/stores.ts:345 */
  cloth?: number[];
  /** @state src/sim/stores.ts:327 */
  iron?: number;
  /** @state src/sim/followers.ts:271 */
  clientIn?: number;
  /** @state src/sim/stores.ts:323 */
  pots?: number;
  /** @state src/sim/help.ts:90 */
  fellShort?: number;
  /** @state src/sim/marriage.ts:111 */
  expected?: any;
  /** @state src/sim/stores.ts:649 */
  peatCut?: any;
  guardian?: number | null;
  ward?: number | null;
  // documented by an @state line, not seen in the probe runs
  /** @state src/sim/disputes.ts:8 */
  grievance?: any;
  /** @state src/sim/gathering.ts:36 */
  gathering?: HouseholdGathering;
}

/** A household's livelihood (sim/class, @state household.livelihood): the hysteresis counts of elite and landed, the year's parts so far, and the last year's reckoning (null before the first). */
export interface Livelihood {
  elite: number;
  landed: number;
  rent: number;
  keep: number;
  interest: number;
  hours: number;
  wages: number;
  last: {
    rent: number;
    keep: number;
    interest: number;
    hours: number;
    wages: number;
    need: number;
    m: number;
    ml: number;
  } | null;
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
export type FieldStage = 'stubble' | 'plowed' | 'sown' | 'growing' | 'ripe' | 'stooks' | 'fallow' | 'scrub';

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
  /** its soil (sim/soil) */
  soil: number;
  fert: number;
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
  /** the barn entry of its harvest (sim/fields) */
  bin?: number;
  /** times cattle or deer got into the standing crop since it was sown (VB-136) */
  trampled?: number;
  browsed?: number;
  part?: number; // the share of the field hoed and sown, absent for the whole (partial sowing, Kim, 7 Dec)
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
  fert: number;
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
export interface Party {
  type: 'household' | 'village' | 'pawn';
  id: number;
}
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
}
/** The kinds of stone a memorial is carved from: the kinds of the good 'memorial' (sim/memorial). */
export type StoneKind = 'granite' | 'sandstone' | 'limestone' | 'soapstone' | 'marble';
/** A memorial stone raised on a farm (sim/memorial): its kind, its grade (VB-761), the game hour it was made, the pawn who raised it and the dead pawn it remembers. */
export interface Memorial {
  kind: StoneKind;
  grade: number;
  made: number;
  heir: number;
  dead: number;
}
export interface Farmstead {
  id: number;
  house: number;
  /** @state src/sim/rotations.ts:12 */
  fields: Field[];
  village: number;
  household: number | null;
  name: string;
  rowAngle: number;
  fence: any;
  meadows: Meadow[];
  /** this year's hay places off its own land (sim/meadows wildHay; Kim, 2 Dec): unclaimed land and its village's outland, mown first come */
  wild?: Meadow[];
  /** @state src/sim/building.ts:116 */
  grade: string;
  line?: number | null;
  state?: string;
  /** @state src/sim/rotations.ts:22 */
  firstRotation?: string;
  /** @state src/sim/rotations.ts:25 */
  keeps?: string[];
  /** @state src/sim/water.ts:154 */
  water?: any;
  condition?: number;
  condAt?: number;
  structure?: number; // the house's long life at condAt (sim/house houseStructure, VB-2137)
  /** @state src/sim/courses.ts:101 */
  failed?: any;
  emptySince?: number | null;
  /** @state src/sim/fields.ts:170 */
  left?: any;
  /** @state src/sim/tar.ts:65 */
  tarredUntil?: number;
  /** @state src/sim/timberhouse.ts:10 */
  rung?: string | null;
  // documented by an @state line, not seen in the probe runs
  /** @state src/sim/wells.ts:85 */
  wellMeant?: any;
  /** @state src/sim/memorial.ts:33 */
  memorials?: Memorial[];
  /** @state src/sim/rotations.ts:19 */
  rotationBy?: any;
  /** @state src/sim/building.ts:118 */
  shelter?: Shelter | null;
  /** @state src/sim/camp.ts:28 */
  camp?: any;
  // read by the code, not seen in the probe runs (VB-382 part 3)
  booth?: any;
  // an old save's, moved to st.facilities on load (sim/facilityrecords)
  barn?: any;
  byre?: any;
  storehouse?: any;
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
/** A village's way out to the outland (@state village.droveway, sim/grazing wayOf): the season it was chosen in, its outland pasture's tile
 * (-1 for none) and the route from the green to it. */
export interface Droveway {
  season: number;
  to: number;
  tiles: number[];
}
/** A stretch of a village's fence (sim/layout makeFence): its hex edges by tile, its condition at condAt (sim/belongings fenceCondition). */
export interface FenceStretch {
  id: number;
  edges: { x1: number; y1: number; x2: number; y2: number; tile: number; ang: number }[];
  cond: number;
  condAt: number;
  owner: { type: string; id: number } | null;
  tile: number;
  mx: number;
  my: number;
}
export interface Village {
  id: number;
  name: string;
  /** @state src/sim/green.ts:28 */
  center: number;
  farmsteads: number[];
  /** @state src/sim/rotations.ts:14 */
  rotation: string;
  fence: FenceStretch[];
  /** @state src/sim/territory.ts:13 */
  wood: number[];
  /** @state src/sim/stores.ts:191 */
  grain: any;
  /** @state src/sim/stores.ts:188 */
  ledger: any[];
  totals: any[];
  green: boolean;
  well: number | null;
  /** @state src/sim/expansion.ts:58 */
  plots: any[];
  crowded: number;
  founded: any;
  /** @state src/sim/venues.ts:21 */
  riteDays?: number[];
  /** @state src/sim/drying.ts:52 */
  fishing?: any;
  /** @state src/sim/grazing.ts:94 */
  droveway?: Droveway;
  /** @state src/sim/gathering.ts:27 */
  gathering?: VillageGathering | null;
  /** @state src/sim/membership.ts:16 */
  alderman?: number | null;
  /** @state src/sim/membership.ts:16 */
  aldermanSince?: number | null;
  aldermanYear?: number | null;
  aldermanFarm?: number;
  /** @state src/sim/decisions.ts */
  acts?: { verb: 'gathering' | 'routines' | 'decide'; args: any }[];
  /** @state src/sim/keep.ts:17 */
  keepBy?: number | null;
  /** @state src/sim/keep.ts:14 */
  keep?: any;
  /** @state src/sim/tar.ts:100 */
  tarBy?: number;
  /** @state src/sim/mill.ts:96 */
  mill?: VillageMill;
  /** @state src/sim/commons.ts:40 */
  commonFields?: Field[];
  /** @state src/sim/mill.ts:93 */
  millstones?: VillageMillstones;
  /** @state src/sim/workdays.ts:45 */
  workday?: any;
  /** @state src/sim/commons.ts:40 */
  commonSow?: any;
  /** @state src/sim/meetings.ts:132: the alderman's leave to hunt this year, {year, hh: the households given it} (sim/deer). */
  huntRights?: { year: number; hh: number[] };
  /** @state src/sim/deer.ts:154: told once that it has no alderman to give leave to hunt. */
  huntNoLeave?: boolean;
  // read by sim/mill and sim/levies, never set: no village is dissolved today (VB-383)
  dissolved?: boolean;
}

/** A village's want of a mill (sim/mill, VB-093): what its last round found wanting, the site and kind, the loads held at the site, the rock
 *  laid at the green, the grist ground at the mill and the toll lying there. */
export interface VillageMill {
  wanted: number;
  lacks: string | null;
  site: number | null;
  kind: string | null;
  held: Record<string, number>;
  rock: Record<string, number>;
  grist?: Record<number, number>;
  toll?: number;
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
  /** @state src/sim/legs.ts:17 */
  x: number;
  /** @state src/sim/legs.ts:17 */
  y: number;
  /** @state src/sim/legs.ts:17 */
  path: any[] | null;
  seg: number;
  /** @state src/sim/agents.ts:62 */
  journey: string | null;
  job: any;
  inside: boolean;
  anim: string;
  carry: any;
  face: number;
  stride: number;
  ox: number;
  oy: number;
  idleUntil: number;
  /** @state src/sim/relations.ts:398 */
  talk: any;
  /** @state src/sim/occasions.ts:32 */
  occasion: number | null;
  /** @state src/sim/legs.ts:18 */
  leg?: any;
  /** @state src/sim/levies.ts:231 */
  book?: DayBook;
  /** @state src/sim/obliged.ts: the windows of the tasks its household's day gave it (Due) */
  due?: Due[];
  basis?: string | null;
  load?: number;
  /** @state src/sim/agents.ts:799 */
  opener?: string;
  /** @state src/sim/attention.ts:26 */
  assigned?: any;
  /** @state src/sim/work.ts:68 */
  pace?: number;
  /** @state src/sim/doing.ts:174 */
  loadOf?: any;
  /** @state src/sim/pastimes.ts:234 */
  pastime?: any;
  /** @state src/sim/ironwork.ts:213 */
  pole?: number;
  /** @state src/sim/away.ts:48 */
  away?: number;
  /** @state src/sim/attention.ts:12 */
  mind?: any[];
  /** @state src/sim/agents.ts:98 */
  errand?: boolean;
  /** @state src/sim/agents.ts:63 */
  homeward?: boolean;
  // documented by an @state line, not seen in the probe runs
  /** @state src/sim/day.ts:1167 */
  taking?: any;
  /** @state src/sim/away.ts:249 */
  packing?: any;
  /** @state src/sim/journeys.ts:130 */
  moving?: any;
  /** @state src/sim/journeys.ts:458 */
  fetching?: any;
  /** @state src/sim/journeys.ts:460 */
  awaits?: any;
  /** @state src/sim/agents.ts:793 */
  calledTo?: any;
  /** @state src/sim/agents.ts:856 */
  sentHome?: boolean;
  // read by the code, not seen in the probe runs (VB-382 part 3)
  side?: any;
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
  cullSeq: number;
  lean: number;
  unfed: number;
  herder: number | null;
  herded: number;
  /** @state src/sim/droving.ts:19 */
  at?: number;
  // documented by an @state line, not seen in the probe runs
  /** @state src/sim/droving.ts:24 */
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
  owner: any;
  stage: number;
  done: number;
  condition?: number;
  condAt?: number;
  structure?: number; // its long life at condAt (sim/facilityrecords structureOf, VB-2137)
  built?: number | null;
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
  /** @state src/sim/work.ts:55 */
  done: number;
  claims: number[];
  posted: number;
  step: number | null;
  farm?: any;
  amount?: number;
  live?: boolean;
  /** @state src/sim/work.ts:55 */
  at?: number;
  /** @state src/sim/work.ts:55 */
  rate?: number;
  /** @state src/sim/work.ts:61 */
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
  cover?: number;
  plot?: any;
  /** a site's job: the pawns of its party (sim/sites, its `party.all`) */
  party?: number[];
  part?: number; // a hoeing of part of its field (partial sowing, Kim, 7 Dec)
  /** a restoration job: its claimant and when the claim was made (sim/farmclaims) */
  claim?: { by: number; since: number };
  cottage?: boolean;
  poor?: boolean;
  /** a booth's job: the pawn whose staked booth it raises, and the booth's id (sim/building) */
  boothOf?: number;
  boothId?: number;
  /** a roofless household's job, before other work (VB-1544) */
  shelter?: boolean;
  /** timber fetched to a site of felling (sim/building) */
  onSite?: boolean;
  /** a site's job: the site it works (sim/sites), and the step's place there */
  siteId?: number;
  /** a farm's own site's job, asked at its farm, not the island (sim/sites; sim/jobs islandJob) */
  home?: boolean;
  /** what was left at a landing when a house moved, and the grain's kinds by share (VB-1667) */
  moving?: boolean;
  parts?: Record<string, number>;
  /** the barn entry of the harvest a lying load came from (sim/lying lay, VB-1814) */
  bin?: number;
  /** @state src/sim/methods.ts:354 */
  made?: number;
  from?: number;
  use?: string;
  n?: number;
  pawn?: number;
  cls?: number;
  spare?: boolean;
  crop?: string;
  herd?: any;
  entry?: any;
  common?: boolean;
  cart?: CartKind;
  /** the day a cook's meal is for (sim/chores, the cook job's own `day`) */
  day?: number;
  // documented by an @state line, not seen in the probe runs
  /** @state src/sim/lying.ts:13 */
  left?: any;
  /** @state src/sim/jobs.ts:56 */
  named?: number[];
  // an expansion job's (sim/expansion), not seen in the probe runs (VB-382 part 3)
  tr?: any;
  /** the mill's facility id, for a grinding job (sim/mill) */
  mill?: number;
  /** a wood trip sent to a tile of the plan's choosing (sim/wood) */
  chosen?: boolean;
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
export interface HolderRef {
  type: string;
  id: number;
}
/** A step of a project plan (sim/steps, sim/projects). */
export interface PlanStep {
  // given by sim/steps link (VB-1752): a project plan's steps have none until linked into their holder's plan
  id?: number;
  kind: string;
  place?: number;
  hours?: number;
  stake?: string;
  why?: any;
  who?: number[];
  author?: string;
  state?: string;
  wood?: number;
  timber?: number;
  spends?: Record<string, number>;
  places?: SitePlace[];
  done?: number;
  /** a green's well step: the loads its lining takes, and those carried to the green (sim/green, VB-1584) */
  stone?: number;
  brought?: number;
}
// ---- standing plans (sim/plans; Kim, 1 Dec 2026: every field present from the plan's making, empty until first written) ----
// A step of a plan record (sim/steps): its id, what it is, who does it, why, its author and state, and the season's or the year's
// timing fields of its kind. `what` and `why` differ by the step's kind: typed as their modules read them.
/** An event of the record as the views read it (sim/eventline, sim/skip, sim/notable): a folded slot of the record is a number, not one. */
export interface RecordEvent {
  t: number;
  kind: string;
  text?: string;
  reason?: string;
  pawn?: number;
  other?: number;
  household?: number | null;
  village?: number;
  farm?: number;
  fromFarm?: number;
  n?: number;
  cold?: boolean;
  self?: boolean;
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
  as?: 'rent' | 'share'; // what the grain is booked as when fetched in (VB-1960, VB-1175)
  stake?: number; // a pawn's stake fetched to its home: the pawn (VB-1696)
  farm?: number; // with stake: the farmstead it lay at
}
// A gift carried to household `to` (sim/gifts; VB-291): n grain by crop.
export interface CarriedGift {
  to: number;
  n: number;
  parts: Record<string, number>;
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
  as?: 'rent' | 'share';
  stake?: number; // a load of a pawn's stake (VB-1696)
}
export type Gift = CarriedGift | FetchedGift;
// A story (sim/stories, @state st.stories; VB-523, VB-554): its kind, subject and other party, when, its valence at the source, its
// first teller, how many hold it; a lie's flag, why and counter-story.
export interface Story {
  id: number;
  kind: string;
  subject: number;
  other: number | null;
  t: number;
  v: number;
  by: number | null;
  held: number;
  lie?: boolean;
  why?: string;
  counter?: number;
}
// A story as a pawn holds it (sim/stories, @state pawn.known): its valence as heard, the mouths it came through, strength at t, zeal
// [home, away], first-hand, and whom it last heard it from.
export interface KnownStory {
  story: number;
  v: number;
  hops: number;
  s: number;
  t: number;
  zeal: [number, number];
  first: boolean;
  from?: number | null;
}
// A pawn's stay away from home (sim/away, @state st.away[]): a journey (sim/journeys) or a lodging; the fields sim/away describes.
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
  noWater?: number;
  until?: number;
  carry?: Record<string, number>;
  /** a save's before VB-473, deleted at load (sim/agents) */
  due?: unknown;
}
// A pawn's plan record (sim/steps, st.plans.pawns; VB-1752, VB-1754): its body, its steps by horizon, and its last task once it plans
// for itself (absent before).
export interface PawnPlanRecord {
  reviewed: number | null;
  body: { kind: string; id: number };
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
  what?: string;
  from?: number;
  by?: number;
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
}
// What every standing plan has: its holder, its review hours and days, its stores' flag, reservations and their reasons, and its
// record of steps (sim/steps: body, year, ahead; a household's season too).
export interface PlanBase {
  holder: HolderRef;
  kind: string;
  nextReview: number;
  last: number | null;
  woke: number | null;
  looked: number | null;
  dirty: boolean;
  reserved: Record<string, number>;
  reasons: Record<string, string>;
  reviewed: number | null;
  body: { kind: string; id: number };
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
// A household's day (sim/day, @state plan.day): each member's list of task keys, with the fit and hours each entry was given, its free
// hours of the horizon; the head's last change (edited), the members called off (off), the tasks at risk (risk).
// Keyed by pawn id (a string key, as Object.keys gives it back).
/** A window of a task a household's day gave a member (sim/obliged): [job key, hours given (0 once judged), its end, hours worked on
 * it, its planned start and end (game hours), hours of the planned span spent on the member's own business]. */
export type Due = [string, number, number, number, number, number, number];
export interface HouseholdDay {
  made: number;
  lists: Record<string, string[]>;
  fits: Record<string, (number | null)[]>;
  hours: Record<string, number[]>;
  free: Record<string, number>;
  edited?: { t: number; by: number | null };
  off?: number[];
  risk?: [string, number][];
  noway?: string[];
  held?: Record<string, [string, number, number]>;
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
  weighed: Record<string, number> | null;
  grants: HouseholdGrants | null;
  placed: any;
  want: CowWant | null;
  aim: any;
  chosen: any;
}
// The pawns on duty today (sim/days, @state st.daysToday): {day, by: {pawn id: [obligation id, hours worked today, 1 once its day
// is given]}}.
export interface DaysToday {
  day: number;
  by: Record<number, [number, number, number]>;
}
// The hands lent today (sim/hands, @state st.handsToday): {day (game day), asked: household ids whose head asked today, by: {pawn id:
// [household helped, hours given, hours worked, 1 once its hours are given or it is sent home, 1 if hired (VB-319)]}}.
export interface HandsToday {
  day: number;
  asked: number[];
  by: Record<number, [number, number, number, number, number?]>;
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
  what: 'routine' | 'lots';
  value: string;
}
export interface VillagePlan extends PlanBase {
  /** none until one is planned (sim/steps record) */
  season?: RecordStep[] | null;
  routines: string[];
  routinesBy: string;
  routinesYear: number;
  proposed: Proposal[] | null;
  lotsAt: number | null;
  lotsOf: string[] | null;
  lotsHad: Record<number, Record<string, number>> | null;
  routineLeft: { by: any; days: Record<string, number> } | null;
  lotsRule: string | null;
}
// st.plans (sim/plans): the standing plans by holder, the pawns' plan records (sim/steps), the due-queue (sim/plandays), the project
// plans (sim/projects) and the counters of their ids.
export interface Plans {
  households: Map<number, HouseholdPlan>;
  villages: Map<number, VillagePlan>;
  pawns: Map<number, PawnPlanRecord>;
  due: [number, number, number][];
  projects: any;
  projectSeq: number;
  stepSeq: number;
}
// A farm's shelter on its house tile (sim/building, @state farmstead.shelter): loads brought, hours of its raising, the hour it was
// raised (null while it is being raised), its condition at condAt.
export interface Shelter {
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
  water?: { tile: number; cls: number; walk: number };
  waterDay?: number;
  marshDay?: number;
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
  /** a plot for a head's heir paused while the household's surplus is gone: the game hour it was paused at (sim/projectmenu) */
  paused?: number;
  granted?: number;
  intended?: number;
  to?: number | null;
  hours?: any;
  booth?: number; // a staked booth's (sim/building): the id it will stand under, its tile, whom its maker lets in
  tile?: number;
  /** a restoring pawn's project: the farm it restores (sim/farmclaims, sim/projects onFarm) */
  farm?: number | null;
  guests?: number[];
  /** true when begun beside a plan (sim/projectplans); a gate's plan: the side of the house it turns to (sim/gateturn) */
  side?: boolean | number;
}
/** A pawn's cause (culture.ts advocate): an option of a custom it argues for until a year; natural: one it took up itself; won: its
 * option became the practice. */
export interface Cause {
  dim: number;
  opt: number;
  until: number;
  natural?: boolean;
  won?: boolean;
}
/** A pawn's last cause that ended (culture.ts endCause): how, and the shares its village's last meeting gave it (null before one). */
export type LastCause = {
  dim: number;
  opt: number;
  since: number | null;
  end: number;
  how: string;
} & ({ sup: null; vs: null; vsOpt: null; need: null } | { sup: number; vs: number; vsOpt: number; need: number });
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
export type OfferSide = { household: number } | { village: number };
/** A household's want of a cow (sim/exchange, VB-390): the household that gives it, the animal and how, each null while none is found. */
export interface CowWant {
  what: 'cow';
  from: number | null;
  kind: 'heifer' | 'cow' | null;
  by: 'kin' | 'deal' | null;
}
/** A party to an obligation: a household, a village or a pawn (sim/obligations). */
export interface PartyRef {
  kind: string;
  id: number;
}
/** An obligation's common fields (sim/obligations, @state st.obligations); each kind adds its own below. */
export interface ObligationBase {
  id: number;
  kind: string;
  debtor: PartyRef;
  creditor: PartyRef;
  owes: { rations?: number; hours?: number; days?: number; wood?: number; milk?: number };
  due: number;
  every: number | null;
  enforcer: PartyRef | null;
  status: string;
  delivered: number;
  since: number;
  /** an outer levy's ('debt', 'keep', 'patron', 'torp', 'routine', 'due'); none on the other kinds */
  source?: string;
  /** dues missed, on a kind with dues (a loan, a rent: sim/obligations kind) */
  missed?: number;
  /** an outer levy's days named and breaches (DaysObligation), emptied as any obligation closes (sim/obligations close) */
  named?: { day: number; pawn: number | null }[];
  breaches?: { day: number; K: number; by: number }[];
}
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
  breaches: { day: number; K: number; by: number }[];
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
  kind: 'share' | 'wage' | 'rent';
}
// A lot in a dealer's load at the fair (sim/fair, @state pawn.load): units of a good; grain's rations by crop; a larder good's spoiling
// hour; an animal's record (the lot one head); got: taken in a swap, to be passed on.
export interface Lot {
  good: string;
  n: number;
  parts?: Record<string, number>;
  until?: number;
  head?: Beast;
  got?: boolean;
}
// Quanta of a good, as a swap names each side (sim/fair): whole quanta, or fractional to weigh an exact ratio.
export interface Quanta {
  good: string;
  n: number;
}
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
/** The parties' live obligations (sim/obligations, @state st.obligationsBy): a party's key ('household:3') to its sorted ids. */
export interface ObligationsBy {
  debtor: Record<string, number[]>;
  creditor: Record<string, number[]>;
}
/** What an obligation is made from (sim/obligations create): the common fields, and those of its kind. */
export interface ObligationDraft {
  kind: string;
  debtor: PartyRef;
  creditor: PartyRef;
  owes: ObligationBase['owes'];
  due?: number;
  every?: number | null;
  enforcer?: PartyRef | null;
  source?: string;
  lent?: number;
  held?: boolean;
  terms?: DaysObligation['terms'];
  window?: [number, number] | null;
  why?: { step: any; of: any } | null;
  debt?: number;
}

/** The kinds of occasion (sim/occasions OCCASIONS). */
export type OccasionKind = 'meeting' | 'wedding' | 'funeral' | 'harvest' | 'ale' | 'call' | 'rite' | 'gathering';
/** Where an occasion is held: its village, its farm (null on a green), its tile and spot (map units). */
export interface OccasionPlace {
  village: number;
  farm: number | null;
  tile: number;
  x: number;
  y: number;
}
/** One asked to an occasion: the game hour it sets out, and its walk there in hours. */
export interface Asked {
  id: number;
  leave: number;
  hours: number;
}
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
}
/** An answer an offer waits for (sim/offers): its key, the pawn who gives it, and yes, no or not yet (null). */
export interface Answer {
  key: string;
  by: number;
  yes: boolean | null;
}
/** An ask open for a good (sim/asks, @state st.asks.open): the household asking, its lack in units, the hour made, and the basis it is met on. */
export interface AskOpen {
  household: number;
  n: number;
  made: number;
  basis: string;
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
/** An offer kept in st.offers: it has its id. */
export type KeptOffer = Offer & { id: number };
export interface Offer {
  /** a pawn id, or the giving household itself for a gift given where no pawn acts (sim/keep, sim/help); a village gives through its alderman */
  from: number | { household: number };
  /** a pawn id, or the receiving household or village itself for a gift received where no pawn acts */
  to: number | OfferSide;
  basis: string;
  gives: any;
  wants: any;
  made: number;
  due: number;
  round?: boolean;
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
  /** a place's (sim/places): one who leaves whatever the hands at home; one for help */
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
export interface VerbArgs {
  answer: { yes?: any };
  argue: { dim?: any; option?: any };
  ask: { basis?: any; wants?: any; due?: number };
  assign: { demand?: any; duty?: any; from?: any; key?: any; to?: any };
  attend: Record<string, any>;
  auto: { on?: any };
  beginCottage: Record<string, any>;
  blaze: { from?: any; to?: any; village?: number };
  breach: { day?: any; hours?: any; K?: any; levy?: any };
  call: { demand?: any; key?: any; member?: any; urgent?: any };
  callAle: Record<string, any>;
  callAt: Record<string, any>;
  callWorkday: { day?: any; of?: any };
  chargeTar: { household?: any };
  choose: { key: string; args?: object };
  claim: Record<string, any>;
  comeHome: Record<string, any>;
  commute: { day?: any };
  courses: { a?: any; b?: any };
  cull: { animals?: any };
  dayOrder: Record<string, any>;
  decide: { dim?: any; option?: any; village: number };
  deliver: Record<string, any>;
  drink: Record<string, any>;
  dropBooth: Record<string, any>;
  dropCause: Record<string, any>;
  dropProject: { hold?: any; id?: any };
  extend: Record<string, any>;
  fetchChild: Record<string, any>;
  fillStore: Record<string, any>;
  finishCottage: { village?: any; grain?: any; piles?: any };
  forgive: { day?: any };
  found: { kind?: any; owner?: any };
  foundHousehold: { grain?: any; members?: any; piles?: any };
  gathering: { by: GatheringBy; hosting: boolean; prefs: number[]; village: number };
  give: { carrier?: any; fromKeep?: any; good?: any; keep?: any; n?: any };
  goBack: { why?: any };
  goGathering: Record<string, any>;
  goHome: { urgent?: any };
  goToKin: { trustee?: any; ward?: any; why?: any };
  grant: { day?: any; days?: any; from?: any; term?: any };
  grantHunt: { households?: any };
  haltForTalk: { until?: any };
  handOn: { household?: any; reason?: any };
  idle: { until?: any };
  kill: Record<string, any>;
  layOut: { what?: any; tile?: number };
  digWell: Record<string, never>;
  leave: Record<string, any>;
  letField: { field?: any };
  letIn: { pawn?: any };
  levy: {
    creditor?: any;
    days?: any;
    debt?: any;
    debtor?: any;
    due?: any;
    source?: any;
    terms?: any;
    why?: any;
    window?: any;
  };
  lodge: { barn?: any; days?: any; host?: any; jobs?: string[]; until?: any; walk?: any; why?: any };
  marry: { home?: any };
  match: { partner?: any; terms?: any };
  move: { reason?: any; text?: any; with?: any; event?: string; line?: string; other?: number };
  mowWild: Record<string, any>;
  name: { day?: any; from?: any; pawn?: any };
  offer: { basis?: any; due?: any; fancy?: any; given?: any; gives?: any; round?: any; wants?: any };
  order: { n?: any; op?: any; steps?: any; store?: any; tile?: any; what?: any };
  pastime: { until?: number; with?: number };
  placeFarmstead: Record<string, any>;
  plan: { n?: any; op?: any; steps?: any; store?: any; tile?: any; what?: any };
  plotToVillage: { plan?: any; why?: any };
  press: Record<string, any>;
  project: { tile?: any; what?: any };
  propose: Record<string, any>;
  queue: { cmd?: any };
  raiseBooth: { guests?: any };
  rally: { dim?: any; option?: any };
  release: { day?: any; days?: any };
  renounce: { from?: any };
  repay: { n?: any };
  retire: Record<string, any>;
  rotation: { rotation?: any; short?: any };
  routines: { by?: any; routines?: any; village: number };
  sendVisit: { village?: any };
  skip: { hours?: any };
  slander: { kind?: any };
  sleep: { hours?: any; until?: any };
  sowOutOfTurn: { crop?: any; tile?: any };
  stakeSite: { field?: any; from?: any; house?: any; party?: any; village?: number };
  stayHome: Record<string, any>;
  substitute: { day?: any; pawn?: any };
  swap: { gives?: Quanta; wants?: Quanta };
  takeUp: { from?: any };
  target: { n?: any; op?: any; steps?: any; store?: any; tile?: any; what?: any };
  tile: { n?: any; op?: any; steps?: any; store?: any; tile?: any; what?: any };
  transfer: { day?: any; to?: any };
  unqueue: { i?: any };
  upkeep: Record<string, any>;
  visit: Record<string, any>;
  walkTo: { near?: any; x?: any; y?: any };
  wish: { value?: any };
  work: { by?: any; call?: any; urgent?: any };
}
export type Verb = keyof VerbArgs;
// who chooses an act (sim/commands SOURCES)
// A betrothed pair (sim/marriage settleMatch; Kim, 5 Dec 2026): they marry by the Decision "Marry and move" (sim/betrothal).
// promise: the pawn a torp is promised to (Kim, 8 Dec 2026): the pair marries into its farm once it holds one.
export type PlacePromise = { servant: number; household: number; since: number; anyHands?: boolean };
export type Betrothal = {
  man: number;
  woman: number;
  home: number;
  terms: any;
  courted: boolean;
  since: number;
  promise?: number;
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
  | 'preview'
  | 'construction'
  | 'debug';
// Who acts: a pawn's id; the settlement itself ({settlement}) only for the debug drawer's rally. A household acts through its head and a
// village through its alderman (Kim, 4 Dec 2026, VB-2130).
export type Actor = number | { settlement: number };
// A command (sim/commands): plain data, its args checked against its verb's row.
/** The verb issued as the settlement, `{settlement}`: rally, from the page's debug drawer only. A meeting's acts (gathering, routines,
 * decide) are its alderman's, with the village in their args (VB-2130; Kim, 4 Dec 2026: a village acts through its head). */
export type SettlementVerb = 'rally';
/** Who issues a verb: a settlement for a meeting's verb, else a pawn id. */
export type ActorOf<V extends Verb> = V extends SettlementVerb
  ? { settlement: number }
  : V extends 'plotToVillage'
    ? number | null // the village's own rule passes a plot on with no actor (sim/projectplans dropAll, VB-255)
    : V extends 'finishCottage'
      ? number | null // construction finishes a cottage with no actor (sim/cottageplan, sim/allotment)
      : number;
/** The verbs issued with no args at some site (sim/away, sim/clock, sim/byre, sim/pastimes, ...): their handlers must not assume args. */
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
// kind and tile.
export type PlanMark = {
  from: 'routine' | 'vital' | 'task' | 'sleep' | 'day';
  kind: string | null;
  key: string | null;
  goal?: string;
  site?: number;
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
export type OwnerRef = { type: 'pawn' | 'household' | 'village' | 'booth' | 'farm'; id: number };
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
// The owner of a lying load: the household or village it was carried for (a pile's title).
export interface LyingOwner {
  type: string;
  id: number;
}
// What a lying load's delivery reads of its task (sim/lying): each key only where the task has it.
export interface LyingOf {
  src?: number;
  cart?: string | { kind: string; built: number };
  field?: { crop?: string; bin?: number };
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
  kept?: boolean;
  walk?: number;
  crop?: string;
  bin?: number;
  goods?: EstateGoods;
}
// An estate's goods (sim/lying, sim/heirs): a good's amount, the cloth's grades by grade, or a good's lots.
export type EstateGoods = Record<string, number | number[] | EstateLot[] | undefined>;
// A thirsty pawn held due (sim/drinking, @state st.thirstDue): due at `at`; `home` one that drank outside the working day and goes in.
export interface ThirstDue {
  pawn: number;
  at: number;
  home?: boolean;
}
export interface EstateLot {
  n: number;
  kind?: string;
  until?: number;
}

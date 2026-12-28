// @sys sim/mill [material]: the village mill (VB-093): a brook mill on a river tile within reach of the green (none without: the windmill
import type { Goal } from './methods.ts';
import * as Hand from './hand.ts';
import type { NearCtx } from './quern.ts';
import type { Household, State, Agent, Village, Farmstead, Facility, Job, OwnerRef } from '../types.ts';
import type { JobKind, Post } from './kinds.ts';
import { onTile, anyNeighbour } from '../world/grid.ts';
import * as VB from '../vb.ts';
import { B } from '../world/biomes.ts';
import { DAY, YEAR, YEAR_DAYS, cal, TRAVEL } from './rules.ts';
import type { Cal } from './rules.ts';
import * as M_sim_methods from './methods.ts';
import * as M_sim_registry from './registry.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import { issue } from './commands.ts';
import { agentOf, ask, defineKind } from './questions.ts';
import { bfs, hexSteps } from './hex.ts';
import { routineCovers } from './steps.ts';
import * as Workmanship from './workmanship.ts';
import { freeFor } from './territory.ts';
import * as Goods from './goods.ts';
import * as Stores from './stores.ts';
import * as Lying from './lying.ts';
import { on } from './events.ts';
import * as Records from './facilityrecords.ts';
import { dailyNeed } from './hunger.ts';
import { spare } from './spare.ts';
import { householdsIn, log } from './records.ts';
import * as Facilities from './facilities.ts';
import * as Finery from './finery.ts';
import * as Projects from './projects.ts';
import * as Works from './works.ts';
import { MILLWALLS } from './stonewalls.ts';
import { worn, wearOf, belongingOf, working } from './belongings.ts';
import type { VillageMillstones } from '../types.ts';
import { kind, jobs, sharedRule } from './tasks.ts';
// The village fields this module owns, declared beside their code (the shared record is src/types.ts's Village; TypeScript merges them).
declare module '../types.ts' {
  interface Village {
    mill?: VillageMill;
    millstones?: VillageMillstones;
  }
}
// comes with the big mill, design section 8, Two kinds of mill), turning in the spring flood and the autumn rains; decided at its
// meeting by a vote of a village of MILL.farms farms or more with none; its pair of millstones hewn first as a
// village job (hewMillstones) from loads of sandstone or granite carried off its households' heaps to the green; its stone, timber and
// iron carried load by load from its households' stores to the mill's tile (millstuff) until it holds them all; and grinding at the mill:
// a household carries its grain there (millgrain), grinds it there, about 4 times as fast as on the sandstone quern (grindAtMill), and carries the flour
// home, a household of another village leaving MILL.toll of the grain at the mill, the owning village's
// Design: design.md, Long work and processing (Milling at a mill; Windmill: Agreed, 30 Oct) and The mill and the loom, the kiln and the
// quarry (The mill: Decided, 11 Nov; granite millstones a fifth slower, 16 Nov). Wind and the river's flow are ignored at first. The mill
// is a facility (sim/facilities, VB-361) owned by the village, raised as its commons job.
// Cost (docs/cost.md): a village's meeting looks at its own facilities by the index and, wanting a mill, its tiles within MILL.reach once a
// year (millAsk); a household reads the island's mills (one a village at most) once a game day at most, cached by its house.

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
  walls?: number;
}

// @tunable MILL: the village mill (VB-093; Agreed, 30 Oct: the windmill's hours, the speed, the toll; Decided, 11 Nov: the water mill's
// hours, the stones and the iron; the rest Proposed). farms: the occupied farms a village has before it builds one; reach: steps from
// the green to the mill's tile; use: steps from a household's house to a mill it grinds at; water, wind: the hours of raising each;
// stone, timber, iron: the loads it takes (stone and timber loads, iron in blooms; none for a brook mill, Kim 6 Dec 2026: it needs hardly
// any, and there is no iron on the island yet), from the village's households' stores in turn;
// stones, hewHours: the loads of one rock a pair of millstones is hewn from, and the hewing's hours; speed: the most a mill
// may grind against the sound sandstone quern (10, Kim 5 Dec: a brook mill grinds near unattended), which a batch does not let it reach: at
// `batch` in grindHours it grinds about 4 times the quern (fastest, below); toll: the share of the grain a
// household of another village leaves to the owning village's store; years, loadHours: the game years of saved grinding a holder weighs
// against its share of the building at the meeting's vote (Kim, 5 Dec 2026: about 5; history's payback 5 to 10 years), and the game
// hours a load's carrying is reckoned at there (Proposed); batch: the grain one grinding takes at most on
// sharp sound sandstone, less on granite, blunt or poor stones and more on better ones (Kim, 25 Dec 2026: 33 sharp, about 26 when due for
// dressing; granite 26 and 21); one household grinds at a time,
// so a mill grinds at most batch * WORK hours / grindHours a game day (Kim, 7 Dec 2026: about 200; history about 100 kg in 24 real
// hours, some 700 kg a real week, a grain unit about 4.5 kg, an adult's ration of a game day; serving 5 to 10 households);
// turns: the spells a brook mill turns in (season, season day from and to),
// the quern grinding the rest of the year (Kim, 5 Dec 2026: the spring flood, April and May, and a shorter spell in the autumn rains,
// mid October to mid November; history 6 to 16 real weeks a year); grindHours:
// one grinding at the mill (its grain is the batch); perHour, flourDays: the sound sandstone quern's grain an hour and
// the days of flour a household keeps, as
// QUERN's (sim/quern; tests/mill.js holds them equal); low: the share of those days' flour below which a household goes to grind; urgency:
// the hewing a side craft's, the grinding the quern's.
const MILL = {
  farms: 3,
  reach: 6,
  use: 10,
  water: 100,
  wind: 140,
  stone: 10,
  timber: 20,
  iron: 0,
  stones: 2,
  hewHours: 30,
  speed: 10,
  toll: 1 / 16,
  years: 5,
  loadHours: 1,
  batch: 33,
  turns: [
    { season: 0, from: 4, to: 11 },
    { season: 2, from: 6, to: 9 },
  ],
  grindHours: 2,
  perHour: 4,
  flourDays: 10,
  low: 0.5,
  dull: 0.5,
  dressHours: 20,
  urgency: { hew: 0.5, grind: 1 },
};
const KIND_LIST = ['mill', 'windmill'];
const isMill = (fac: Facility) => fac.kind === 'mill' || fac.kind === 'windmill';
// Mill fac turns now: a brook mill in one of MILL.turns, the spring flood and the autumn rains (Kim, 5 Dec 2026: a brook mill is seasonal), a
// windmill the year round (wind is not modelled).
function turning(st: State, fac: Facility | null) {
  if (fac?.kind === 'windmill') return true;
  const c = cal(st.t);
  return MILL.turns.some((s) => c.season === s.season && c.sday >= s.from && c.sday <= s.to);
}
const LOADS = (): Record<string, number> => ({ stone: MILL.stone, timber: MILL.timber, 'metal/iron': MILL.iron });
VB.counter('millAsk', "Tiles and mills read for a village's mill and a household's mill in reach (sim/mill, VB-093)");
const free = (st: State, hh: Household, good: string) =>
  Math.max(0, Stores.heldOf(hh, good) - Stores.reserved(st, hh, good));
// What the village's households hold free of good, together.
const freeOf = (st: State, hhs: Household[], good: string) =>
  hhs.reduce((n: number, hh: Household) => n + free(st, hh, good), 0);
// The loads still wanting at the mill's site: MILL's less those carried there (village.mill.held).
const wanting = (m: VillageMill, g: string) => Math.max(0, LOADS()[g] - ((m.held && m.held[g]) || 0));
// The first load the mill's site still wants, or null.
const lackOf = (m: VillageMill) => Object.keys(LOADS()).find((g) => wanting(m, g) > 1e-9) || null;
// The household of hhs whose store holds the most of good free (one load at least), the first in the farms' order on a tie; or null.
function fullest(st: State, hhs: Household[], good: string): Household | null {
  let best: Household | null = null,
    n = 1 - 1e-9;
  for (const hh of hhs) if (free(st, hh, good) > n) ((n = free(st, hh, good)), (best = hh));
  return best;
}
// The rock a pair of millstones can be hewn of from the loads laid at the green (village.mill.rock) and the households' heaps together
// (the millstones' kinds, the best grit first), or null.
const laid = (m: VillageMill | undefined, rock: string) => (m && m.rock && m.rock[rock]) || 0;
function stonesRock(st: State, hhs: Household[], m?: VillageMill) {
  for (const rock of Goods.kindsOf('millstones'))
    if (laid(m, rock) + freeOf(st, hhs, 'stone/' + rock) + 1e-9 >= MILL.stones) return rock;
  return null;
}
// @state village.millstones: {kind (a kind of the good 'millstones': 'sandstone' | 'granite'), grade (0 to 4, VB-761),
//   cond, condAt (their sharpness when last dressed and its game hour, VB-2137)} or absent: the pair of
//   millstones hewn for the village's mill (VB-093), set in it when it is founded and kept as its stones. Written only here.
// @notstock village.millstones: land, buildings and their records (fields, meadows, a site's timber)
// @state village.mill: {wanted (the game year its meeting agreed to a mill), lacks (what its last meeting found
//   wanting: 'millstones', 'stone', 'timber', 'metal/iron', 'tile', or null once founded), site (the tile chosen for it once its millstones
//   are hewn, or null), kind ('mill' | 'windmill', the site's), held ({stone, timber, iron}: the loads carried to the site, up to MILL's;
//   spent as it is founded), rock ({[rock]: n}: the loads of sandstone or granite carried to the green for its millstones, spent as they
//   are hewn), grist ({[household id]: grain}: the grain a household carried to the standing mill, ground there by it), toll (the grain
//   other villages' households left at the mill, the owning village's, until it makes a sack: leaveToll), walls (the loads
//   of stone carried to the standing mill for its walls of stone, once its meeting agreed to them; absent before and once they are laid))}
//   or absent: the village's want of a mill (VB-093). Written only here.
const ownMill = (st: State, v: Village) => {
  for (const id of Records.ofOwner(st, { type: 'village', id: v.id }))
    if (isMill(st.facilities[id])) return st.facilities[id];
  return null;
};
// Village v wants a mill: it has none, or its own has fallen in at the end of its structure (VB-2137 part 4: built again where it stood,
// its loads gathered again as for a new one; its millstones kept, as they were).
const wantsMill = (st: State, v: Village) => {
  const fac = ownMill(st, v),
    state = fac && Facilities.stateOf(st, fac);
  return state === null || state === 'fallen' || state === 'left';
};
// The sharpness of village v's millstones now (VB-2137: the one wear model): dressed whole, blunted in a line over the millstones row's
// years (sim/belongings) while they turn in the village's standing mill, from the later of their dressing and its raising; as last dressed
// while they lie unset; 1 for stones never dressed in a save from before (no condAt) or none at all.
function stonesCond(st: State, v: Village) {
  const s = v.millstones;
  if (!s || s.condAt === undefined) return 1;
  const fac = ownMill(st, v);
  if (!fac || fac.built === null || fac.built === undefined) return s.cond ?? 1;
  return worn(s.cond ?? 1, Math.max(s.condAt, fac.built), st.t, 1 / wearOf('millstones'));
}
// The stones dressed whole by their dresser: sharp again from now.
function dressed(st: State, v: Village) {
  const s = v.millstones;
  if (!s) return false;
  s.cond = 1;
  s.condAt = st.t;
  return true;
}
// Village v's stones want dressing: its own mill standing and its stones blunted below the millstones row's mend.
function dressWanted(st: State, v: Village) {
  const fac = ownMill(st, v),
    mend = belongingOf('millstones')?.mend;
  return !!fac && fac.built !== null && fac.built !== undefined && typeof mend === 'number' && stonesCond(st, v) < mend;
}
// The speed of a mill on sharp sound sandstone against the quern of the same: MILL.speed, or less where a batch (MILL.batch) is ground in
// less than its MILL.grindHours.
const fastest = () => Math.min(MILL.speed, MILL.batch / (MILL.perHour * MILL.grindHours));
// The grit of a pair of millstones of a rock and a grade, against sound sandstone's.
function gritOf(kind: string, grade: number) {
  const q = Goods.kindRow('millstones', kind)?.grades?.[grade];
  if (q === undefined || typeof q.grit !== 'number')
    throw new Error(`mill: no grit in the row of millstones/${kind} at grade ${grade}`);
  return q.grit;
}
// The speed of a mill's grinding against the sound sandstone quern: `fastest` times its stones' grit at their grade, times their
// sharpness: blunt stones grind at MILL.dull of the speed, sharp ones at the whole (VB-2137; sim/belongings working).
function speedOf(st: State, fac: Facility) {
  const v = Records.villageOf(st, fac),
    s = v.millstones;
  return s ? fastest() * gritOf(s.kind, s.grade) * working(stonesCond(st, v), MILL.dull) : fastest();
}
// ---- where it may stand ----
// A tile a village may build on: its green's reach, not water, nobody's but its own outland or wilderness, not in use, not its green.
function mayStand(st: State, t: number, ref: OwnerRef) {
  if (ref.type !== 'village') return 'a mill is built by a village';
  const v = st.villages[ref.id],
    w = st.w;
  if (t === v.center || hexSteps(w, t, v.center) > MILL.reach)
    return `the mill stands within ${MILL.reach} steps of the green`;
  if (w.water[t] || st.used.has(t)) return 'the tile is in use or under water';
  if (!st.owner) throw new Error('mill: the state has no owner grid');
  const n = st.owner[t];
  if (n !== 0 && n !== -ref.id - 1) return 'the tile is not the village’s nor anybody’s';
  if (ownMill(st, v)) return `${v.name} has a mill`;
  return null;
}
const OPEN = new Set([B.MEADOW, B.HEATH, B.HILLS, B.BEACH, B.ROCKS]);
const mayWater = (st: State, t: number, ref: OwnerRef) =>
  mayStand(st, t, ref) || (st.w.river[t] ? null : 'a water mill stands on running water');
const mayWind = (st: State, t: number, ref: OwnerRef) =>
  mayStand(st, t, ref) ||
  (st.w.river[t] || !OPEN.has(st.w.biome[t]) || (st.w.trees && st.w.trees[t] > 0)
    ? 'a windmill stands on open land'
    : freeFor(st, t, ref.id)
      ? null
      : 'the tile is claimed');
const MAY = { mill: mayWater, windmill: mayWind };
Records.declareFacility('mill', {
  name: 'water mill',
  stages: [{ hours: MILL.water, name: 'raising the water mill' }],
  may: mayWater,
  can: ['grind'],
  fell: (st, fac) => Works.forget(st, fac.id),
});
Records.declareFacility('windmill', {
  name: 'windmill',
  stages: [{ hours: MILL.wind, name: 'raising the windmill' }],
  may: mayWind,
  can: ['grind'],
  fell: (st, fac) => Works.forget(st, fac.id),
});
// The tile and kind of village v's mill: the nearest river tile within MILL.reach where a brook mill may stand; null with none (Kim, 5 Dec
// 2026: the brook mill needs running water; the windmill comes with the big mill, design section 8, Two kinds of mill).
function siteFor(st: State, v: Village) {
  const w = st.w,
    ref: OwnerRef = { type: 'village', id: v.id },
    { dist } = bfs(w, v.center, MILL.reach, (j: number) => !w.water[j]);
  VB.count.millAsk += dist.size;
  for (const t of dist.keys())
    if (w.river[t] && !Facilities.foundWhy(st, 'mill', t, ref)) return { kind: 'mill', tile: t };
  return null;
}
// ---- the meeting (Kim, 5 Dec 2026): a village of MILL.farms farms or more with no mill puts the question of one to its meeting; with
// its millstones hewn and the loads held by its households, its alderman founds it (the verb found) and the loads are taken from their
// stores in turn ----
// The question (a vote, options 0 no and 1 yes, no as the practice; Kim, 5 Dec 2026, design section 8, Two kinds of mill): each holder's
// voice for yes where the grinding its household would save over MILL.years is more than its share of the mill's building, its house
// within MILL.use steps of the green and no other village's mill already in its reach; and no where the water mill's pond would flood
// one of its meadows (a meadow on the site or next to it).
M_sim_eventkinds.eventKinds('sim/mill', { millVote: {} }); // the meeting's vote on a mill or its stone walls, on the record (VB-1946)
defineKind('mill', {
  procedure: 'vote',
  evaluate: (st: State, q) => ({ support: q.support, need: [0, 0] }),
  fallback: (st: State, q) => q.current,
});
// The game hours of building a mill of kind `kind` all told: its raising, the hewing of its millstones (none where the village has its
// pair) and the carrying of its loads at MILL.loadHours each.
const buildHours = (v: Village, kind: string) =>
  (kind === 'mill' ? MILL.water : MILL.wind) +
  (v.millstones ? 0 : MILL.hewHours) +
  (MILL.stone + MILL.timber + MILL.iron) * MILL.loadHours;
// The game hours a year household hh would save grinding at a mill: the share of its year's need ground there (each spell's days and
// the flour it carries home out of it, MILL.flourDays) on the sound sandstone quern, less the same at the mill, on
// sharp stones of `grit` against sound sandstone's.
const turnShare = () => Math.min(1, MILL.turns.reduce((n, s) => n + s.to - s.from + 1 + MILL.flourDays, 0) / YEAR_DAYS);
const savedHours = (st: State, hh: Household, grit: number, share = turnShare()) =>
  ((dailyNeed(st, hh) * YEAR_DAYS) / MILL.perHour) * share * (1 - 1 / (fastest() * grit));
// The game hours a year the farms of village v near its green would save by a mill of `kind` of its own, on sound granite stones
function savedBy(st: State, v: Village, kind: string) {
  const grit = gritOf(v.millstones?.kind ?? 'granite', v.millstones?.grade ?? Workmanship.SOUND);
  let n = 0;
  for (const hh of householdsIn(st, v)) {
    const f = hh.farmstead === null ? null : st.farmsteads[hh.farmstead];
    if (f && hexSteps(st.w, f.house, v.center) <= MILL.use && !inReach(st, hh))
      n += savedHours(st, hh, grit, kind === 'windmill' ? 1 : turnShare());
  }
  return n;
}
// ---- a mill given by a farm (sim/millgift) ----
// Whether a farm of village v is raising a mill for it: the village then builds none of its own
const beingGiven = (st: State, v: Village) =>
  ['mill/given', 'windmill/given'].some((kind) =>
    Records.ofKind(st, kind).some(
      (fac) =>
        fac.from !== undefined &&
        st.farmsteads[fac.from].village === v.id &&
        fac.owner?.type === 'household' &&
        Projects.raises(st, fac.owner.id, fac.id),
    ),
  );
// Village v given the mill fac, raised as one of `kind`: its own from now, with a pair of sound granite millstones if it has none
function receive(st: State, v: Village, fac: Facility, kind: string) {
  Records.become(st, fac, kind, { type: 'village', id: v.id });
  v.millstones ||= { kind: 'granite', grade: Workmanship.SOUND, cond: 1, condAt: st.t };
  const m = v.mill || { wanted: Math.floor(st.t / YEAR), lacks: null, site: null, kind: null, held: {}, rock: {} };
  v.mill = Object.assign(m, { lacks: null, site: fac.tile, kind });
}
// Whether the water mill's pond at tile `site` would flood a meadow of farmstead f: one on the site or next to it.
const floods = (st: State, f: Farmstead, site: number) =>
  f.meadows.some((m) => m.tile === site || anyNeighbour(st.w, site, (j: number) => j === m.tile));
// The voices no and yes, were the question put now; null with no brook within reach of the green, where none is put
function voices(st: State, v: Village, hhs: Household[]): [number, number] | null {
  const site = siteFor(st, v);
  if (!site) return null;
  const S: [number, number] = [0, 0],
    share = buildHours(v, site.kind) / hhs.length,
    // the stones it has, else sound ones of the rock its households could hew them of now, else of the field stone, granite
    grit = v.millstones
      ? gritOf(v.millstones.kind, v.millstones.grade)
      : gritOf(stonesRock(st, hhs, v.mill) ?? 'granite', Workmanship.SOUND);
  for (const hh of hhs) {
    const f = hh.farmstead === null ? null : st.farmsteads[hh.farmstead];
    const yes =
      !!f &&
      hexSteps(st.w, f.house, v.center) <= MILL.use &&
      !inReach(st, hh) &&
      !(site.kind === 'mill' && floods(st, f, site.tile)) &&
      savedHours(st, hh, grit) * MILL.years > share;
    S[yes ? 1 : 0]++;
  }
  return S;
}
function voteMill(st: State, v: Village, hhs: Household[]) {
  const S = voices(st, v, hhs);
  if (!S) return false;
  const yes = ask(st, { kind: 'mill', body: v.id, current: 0, options: 2, support: S }) === 1;
  log(st, `The ${v.name} meeting ${yes ? 'agrees to build' : 'will not build'} a mill, ${S[1]} to ${S[0]}.`, {
    kind: 'millVote',
    village: v.id,
    n: S[1],
  });
  return yes;
}
// ---- the mill in stone (VB-2340; Kim, 27 Dec 2026: "All buildings should be available in stone and be more prestigious") ----
// Whether village v's standing mill still has timber walls
const inTimber = (fac: Facility | null) => fac !== null && fac.built !== null && fac.walls !== 'stone';
// The question of stone walls for the standing mill, put each year till they are agreed: a holder is for them who is well provided with
// grain, as one who buys for show is (sim/finery wellOff). Only a yes is told.
function voteWalls(st: State, v: Village) {
  if (wallsBeingGiven(st, v)) return;
  const S = [0, 0];
  for (const hh of householdsIn(st, v)) S[Finery.wellOff(st, hh) ? 1 : 0]++;
  if (ask(st, { kind: 'mill', body: v.id, current: 0, options: 2, support: S }) !== 1) return;
  v.mill!.walls = 0;
  log(st, `The ${v.name} meeting agrees to wall its mill in stone, ${S[1]} to ${S[0]}.`, {
    kind: 'millVote',
    village: v.id,
    n: S[1],
  });
}
// Whether a farm of village v is laying them as its gift (sim/millgift)
const wallsBeingGiven = (st: State, v: Village) =>
  householdsIn(st, v).some((hh) => Projects.underWay(st, hh.id, 'millwalls'));
// The loads of stone its village has carried to mill fac for its walls
const wallStone = (st: State, fac: Facility) =>
  fac.owner?.type === 'village' ? (st.villages[fac.owner.id].mill?.walls ?? 0) : 0;
// Mill fac walled in stone: whole from now, and the loads its village had carried there used
function wallUp(st: State, fac: Facility) {
  if (!inTimber(fac)) return false;
  const v = Records.villageOf(st, fac);
  if (v.mill) delete v.mill.walls;
  Records.wallIn(st, fac);
  st.visualDirty = true;
  return true;
}
// The walls laid by the village: the stone at the mill spent, the mill whole
function walled(st: State, v: Village) {
  const fac = ownMill(st, v),
    m = v.mill;
  if (!fac || !m || !inTimber(fac) || (m.walls ?? 0) < MILLWALLS.stone - 1e-9) return false;
  wallUp(st, fac);
  log(st, `The mill of ${v.name} has walls of stone.`, { kind: 'facilityBuilt', facility: fac.id, village: v.id });
  return true;
}
// Village vi's part at its meeting, after the year's reckoning (sim/reckoning): the question while it has no mill and has not agreed to
// one; then, agreed (village.mill), its site chosen and the mill founded once all is gathered.
function meeting(st: State, vi: number) {
  const v = st.villages[vi];
  if (!v || v.dissolved || beingGiven(st, v)) return;
  if (v.mill && v.mill.walls === undefined && inTimber(ownMill(st, v))) return voteWalls(st, v);
  if (!wantsMill(st, v)) return;
  const hhs = householdsIn(st, v);
  if (hhs.length < MILL.farms) return;
  if (!v.mill && !voteMill(st, v, hhs)) return;
  const m =
    v.mill || (v.mill = { wanted: Math.floor(st.t / YEAR), lacks: null, site: null, kind: null, held: {}, rock: {} });
  const fell = ownMill(st, v);
  if (fell && fell.tile !== m.site) Object.assign(m, { site: fell.tile, kind: fell.kind, held: {} }); // where it stood
  if (!v.millstones) return void (m.lacks = 'millstones');
  // the site chosen once its millstones are hewn, the loads carried to it from then on; kept while it may hold the mill (a site lost
  // with loads lying there waits, 'tile')
  const ref: OwnerRef = { type: 'village', id: v.id },
    chosen = m.site !== null && m.site !== undefined;
  if (!chosen || (!lackOf(m) && m.kind !== null && m.site !== null && Facilities.foundWhy(st, m.kind, m.site, ref))) {
    if (chosen && Object.values(m.held).some((n) => n > 0)) return void (m.lacks = 'tile');
    const site = siteFor(st, v);
    if (!site) return void (m.lacks = 'tile');
    Object.assign(m, { site: site.tile, kind: site.kind });
  }
  const lack = lackOf(m);
  if (lack) return void (m.lacks = lack);
  const a = agentOf(st, v.id);
  if (a === null) return;
  const r = issue(st, {
    actor: a,
    verb: 'found',
    target: m.site,
    args: { kind: m.kind, owner: ref },
    source: 'meeting',
  });
  if (r !== true) return;
  Object.assign(m, { lacks: null, held: {} });
}
// What village v's own mill waits for now, for one who would see it built (sim/millgoal): its farms; the voices its meeting would give (null:
// never asked), until it has agreed; then each of its loads, `have` with what its households could spare, and what the village does next
function wants(st: State, v: Village) {
  const hhs = householdsIn(st, v),
    m = v.mill,
    rocks = Goods.kindsOf('millstones').map((r: string) => laid(m, r) + freeOf(st, hhs, 'stone/' + r)),
    short = Object.entries(LOADS())
      .filter(([, need]) => need > 0)
      .map(([good, need]) => ({ good, need, have: need - (m ? wanting(m, good) : need) + freeOf(st, hhs, good) })),
    loads = v.millstones ? short : [{ good: 'millstones', need: MILL.stones, have: Math.max(...rocks) }, ...short];
  const next = !v.millstones
    ? 'the village hews the millstones'
    : !m || m.site === null
      ? 'the meeting in autumn chooses its place'
      : lackOf(m)
        ? 'the village carries the loads there'
        : 'the meeting in autumn has it raised';
  return { farms: hhs.length, agreed: !!m, voices: m ? null : voices(st, v, hhs), loads, next };
}
// ---- a household's mill in reach: one where its grain still lies, else its own village's where it is within MILL.use steps of the house,
// else the nearest other ----
// st -> Map of a household id to {house, day, id}: derived, rebuilt after a load
const CACHE = new WeakMap<State, Map<number, { house: number; day: number; id: number }>>();
function millFor(st: State, hh: Household, f: Farmstead) {
  if (!st.facilities || !st.facilities.length || !f) return null;
  let C = CACHE.get(st);
  if (!C) CACHE.set(st, (C = new Map()));
  const day = Math.floor(st.t / DAY),
    c = C.get(hh.id);
  if (c && c.house === f.house && c.day === day && (c.id < 0 || st.facilities[c.id].built !== null))
    return c.id < 0 ? null : st.facilities[c.id];
  let best: Facility | null = null,
    near = Infinity;
  for (const fac of st.facilities) {
    VB.count.millAsk++;
    if (!isMill(fac) || fac.built === null) continue;
    const d = hexSteps(st.w, f.house, fac.tile);
    if (d > MILL.use) continue;
    const v = Records.villageOf(st, fac),
      rank = (v.mill?.grist?.[hh.id] ?? 0) > 1e-9 ? -2 : v.id === f.village ? -1 : d;
    if (rank < near) ((near = rank), (best = fac));
  }
  // (not kept while its grain lies there: ground, the choice is made anew, as after a load)
  if (near >= -1) C.set(hh.id, { house: f.house, day, id: best ? best.id : -1 });
  return best;
}
function inReach(st: State, hh: Household, now = false) {
  const fac = hh.farmstead === null ? null : millFor(st, hh, st.farmsteads[hh.farmstead]);
  return fac !== null && (!now || turning(st, fac));
}
// sim/quern's rule: a household with a mill in reach, turning (MILL.turns) neither hews a quern nor turns one
M_sim_registry.contribute({
  rule: 'millNear',
  source: 'sim/mill',
  key: 'mill',
  label: 'A mill in reach',
  tunables: ['MILL.use'],
  value: (st: State, c: NearCtx) => (inReach(st, c.hh, true) ? 1 : 0),
});
// A pair of millstones is a good (Kim, 14 Dec 2026: "they are a tool, no? And thus a good?"): of the rock it was hewn from, grinding at
// its grit and grade as a quern does; held by the village as its mill's stones (village.millstones), never traded (no class), so far.
Goods.declareGood({
  id: 'millstones',
  kind: 'millstones',
  unit: 'pair',
  quantum: 1,
  lump: 'millstones',
  rations: 0,
  weight: 2 * TRAVEL.load,
  perish: null,
  keeping: true,
  material: 'stone',
  kinds: ['sandstone', 'granite'], // the best grit first, as the quern's
  reads: ['grit'],
  graded: { work: ['grit'] },
});
// ---- the jobs ----
// The millstones hewn (by pawn `by`, whose skill at stonework draws their grade) at the green: of MILL.stones loads of one rock carried
// there (village.mill.rock), the best grit first; none if they do not lie there or the village has its pair.
function hewn(st: State, v: Village, by: number | null | undefined) {
  const m = v.mill;
  if (!m || v.millstones) return false;
  const rock = Goods.kindsOf('millstones').find((r: string) => laid(m, r) + 1e-9 >= MILL.stones);
  if (rock === undefined) return false;
  m.rock[rock] -= MILL.stones;
  v.millstones = {
    kind: rock,
    grade: by === null || by === undefined ? Workmanship.SOUND : Workmanship.draw(st, by, 'stonework'),
    cond: 1,
    condAt: st.t,
  };
  return true;
}
// ---- the loads carried: one taken off a household's store at its house and laid at its place (the green for the millstones' rock,
// the mill's site for its stone, timber and iron; the mill itself for a household's grain) ----
// job: {village, from (the household), good ('stone/<rock>' for the millstones, 'stone', 'timber', 'metal/iron', 'grain'), dest, use ('hew',
// 'build', 'wall' or 'grind'), n (a load's amount: 1, or the grain the household grinds a trip)}.
function stillWanted(st: State, j: Job) {
  if (j.village === undefined) return false;
  const v = st.villages[j.village],
    m = v && v.mill;
  if (!v || !m || v.dissolved) return false;
  if (j.use === 'hew') {
    if (v.millstones) return false;
    if (j.good === undefined) throw new Error('mill: a hewing job names no rock');
    return laid(m, j.good.slice(6)) < MILL.stones;
  }
  if (j.use === 'build')
    return wantsMill(st, v) && m.site === j.dest && j.good !== undefined && wanting(m, j.good) >= 1 - 1e-9;
  if (j.use === 'wall') return inTimber(ownMill(st, v)) && m.walls !== undefined && m.walls <= MILLWALLS.stone - 1;
  const grist = j.from === undefined || !m.grist ? 0 : m.grist[j.from];
  return !!ownMill(st, v) && !(grist > 1e-9);
}
function loadFree(st: State, j: Job) {
  const hh = j.from === undefined ? undefined : st.households[j.from];
  if (!hh || hh.dissolved || !stillWanted(st, j)) return false;
  return j.use === 'grind' ? spare(st, hh, 'eat') > 1e-9 : j.good !== undefined && free(st, hh, j.good) >= 1 - 1e-9;
}
// The load taken up at the household's house: its amount, 0 with none free or none wanted.
function loadTaken(st: State, j: Job) {
  if (!loadFree(st, j) || j.from === undefined) return 0;
  const hh = st.households[j.from];
  if (j.use === 'grind') {
    if (j.n === undefined) throw new Error('mill: a grinding trip names no amount of grain');
    return Stores.takeSpare(st, hh, j.n, 'grind');
  }
  if (j.good === undefined) throw new Error('mill: a load names no good');
  return Stores.take(st, hh, j.good, 1, j.use === 'hew' ? 'mill' : 'build');
}
// The load laid at its place: the millstones' rock at the green, the mill's loads at its site (none beyond MILL's), the grain at the
// mill, less the toll a household of another village leaves there.
function loadLaid(st: State, j: Job, n: number) {
  if (j.village === undefined) throw new Error('mill: a load names no village');
  const v = st.villages[j.village],
    m = v.mill;
  if (!m) throw new Error(`mill: village ${v.id} has no mill to lay a load at`);
  if (j.use === 'hew') {
    if (j.good === undefined) throw new Error('mill: a hewing load names no rock');
    m.rock = m.rock || {};
    const rock = j.good.slice(6);
    m.rock[rock] = (m.rock[rock] || 0) + n;
  } else if (j.use === 'build') {
    if (j.good === undefined) throw new Error('mill: a load names no good');
    m.held[j.good] = Math.min(LOADS()[j.good], (m.held[j.good] || 0) + n);
  } else if (j.use === 'wall') {
    m.walls = Math.min(MILLWALLS.stone, (m.walls ?? 0) + n);
  } else {
    if (j.from === undefined) throw new Error('mill: a grist load names no household');
    const hh = st.households[j.from],
      f = hh && st.farmsteads[hh.farmstead],
      toll = f && f.village !== v.id ? n * MILL.toll : 0;
    leaveToll(st, v, toll);
    m.grist = m.grist || {};
    m.grist[j.from] = (m.grist[j.from] || 0) + n - toll;
  }
}
// The toll of a load, left at village v's mill: kept there until it makes a sack, which then lies for the village's hands to carry to its
// store (sim/building leftGrain; Kim, 26 Dec 2026), as grain of no crop (STAKE_CROP).
function leaveToll(st: State, v: Village, n: number) {
  const m = v.mill!,
    fac = ownMill(st, v),
    held = (m.toll || 0) + n;
  m.toll = held;
  if (!fac || held < Goods.goodOf('grain').quantum) return;
  m.toll = 0;
  const of = { parts: { [Stores.STAKE_CROP]: held } };
  Lying.leave(st, 'leftGrain', held, fac.tile, { type: 'village', id: v.id }, { of });
}
// The household whose turn it is to grind at mill fac (Kim, 7 Dec 2026: one at a time): of those whose grain lies there and who grind at
// it (one that moved out of its reach holds up nobody), the lowest id; or null.
function inTurn(st: State, fac: Facility) {
  const m = Records.villageOf(st, fac).mill;
  if (!m || !m.grist) return null;
  for (const id in m.grist) {
    const hh = st.households[id];
    if (
      m.grist[id] > 1e-9 &&
      !hh.dissolved &&
      hh.farmstead !== null &&
      millFor(st, hh, st.farmsteads[hh.farmstead]) === fac
    )
      return +id;
  }
  return null;
}
// A household that ends leaves the grain it had lying at a mill there for its village to fetch (grain of no crop: STAKE_CROP).
on('householdEnds', 'sim/mill', (st: State, { household: id }) => {
  const f = st.farmsteads[st.households[id].farmstead];
  for (const v of st.villages) {
    const n = v.mill?.grist?.[id] ?? 0,
      fac = n > 0 ? ownMill(st, v) : null;
    if (!v.mill?.grist || !fac) continue;
    delete v.mill.grist[id];
    Lying.leave(
      st,
      'leftGrain',
      n,
      fac.tile,
      { type: 'village', id: f.village },
      { of: { parts: { [Stores.STAKE_CROP]: n } } },
    );
  }
});
// The grain a household carries to the mill fac for a grinding: what MILL.grindHours grind at its speed (MILL.batch on sharp
// sound sandstone), at most what its flour stock lacks.
const batch = (st: State, hh: Household, fac: Facility) =>
  Math.min(
    MILL.perHour * MILL.grindHours * speedOf(st, fac),
    Math.max(0, MILL.flourDays * dailyNeed(st, hh) - Stores.heldOf(hh, 'flour')),
  );
// A grinding at the mill fac for household hh: the grain it carried there, ground. The flour.
function ground(st: State, hh: Household, fac: Facility) {
  const v = Records.villageOf(st, fac),
    n = (v.mill && v.mill.grist && v.mill.grist[hh.id]) || 0;
  if (v.mill && v.mill.grist && n > 0) delete v.mill.grist[hh.id];
  return n;
}
const flourLow = (st: State, hh: Household) =>
  Stores.heldOf(hh, 'flour') < MILL.low * MILL.flourDays * dailyNeed(st, hh);
const carried = (K: JobKind, key: string, words: string, look: string) =>
  M_sim_methods.carry(K, key, {
    look,
    words,
    deliver: (st: State, j: Job, hh: Household, f: Farmstead, a: Agent) => {
      loadLaid(st, j, Hand.held(a));
    },
    name: 'to the mill',
    op: 'take',
    source: true,
    why: 'nothing free to carry',
    to: 'dest',
    run: (st: State, j: Job) => loadTaken(st, j),
    met: (st: State, g: Goal) => (g.job.made || 0) > 0,
  });
const KINDS: Record<string, JobKind> = {
  hewMillstones: kind({
    words: {
      verb: 'Hewing millstones',
      go: 'Going to hew the millstones',
      name: 'Hew a pair of millstones',
      label: 'Millstones',
    },
    where: {
      at: ['site'],
      needs: ['stone'],
      gives: ['millstones'],
      anim: 'mallet',
      spot: onTile('millstones'),
    },
    work: {
      hours: MILL.hewHours,
      hands: 2,
      type: 'upkeep',
      craft: 'stonework',
    },
    value: {
      urgency: () => MILL.urgency.hew,
    },
    ends: {
      done: (st: State, j, hh: Household, c, by) => {
        if (j.village === undefined) throw new Error('mill: a millstones job names no village');
        hewn(st, st.villages[j.village], by);
      },
    },
  }),
  dressStones: kind({
    words: {
      verb: 'Dressing the millstones',
      go: 'Going to dress the millstones',
      name: 'Dress the millstones',
      label: 'Millstones',
    },
    where: {
      at: ['site'],
      needs: [],
      gives: [],
      anim: 'mallet',
      spot: onTile('millstones'),
    },
    work: {
      hours: MILL.dressHours,
      hands: 1,
      type: 'upkeep',
      craft: 'stonework',
    },
    value: {
      urgency: () => MILL.urgency.hew,
    },
    ends: {
      done: (st: State, j) => {
        if (j.village === undefined) throw new Error('mill: a dressing job names no village');
        dressed(st, st.villages[j.village]);
      },
    },
  }),
  wallMill: kind({
    words: {
      verb: 'Laying the stone walls of the mill',
      go: 'Going to lay the stone walls of the mill',
      name: 'Wall the mill in stone',
      label: 'Stone mill',
    },
    where: {
      at: ['site'],
      needs: ['stone'],
      gives: ['facility'],
      anim: 'heave',
      spot: onTile('foundation'),
    },
    work: {
      hours: MILLWALLS.hours,
      hands: 3,
      type: 'upkeep',
      craft: 'building',
    },
    value: {
      urgency: () => MILL.urgency.hew,
    },
    ends: {
      done: (st: State, j) => {
        if (j.village === undefined) throw new Error('mill: a walling job names no village');
        walled(st, st.villages[j.village]);
      },
    },
  }),
  millstuff: kind({
    words: {
      verb: 'Loading for the mill',
      go: 'Going for loads for the mill',
      name: 'Carry loads for the mill',
      label: 'Mill loads',
    },
    where: {
      at: ['site'],
      needs: ['stone', 'timber', 'iron'],
      gives: [],
      anim: 'gather',
    },
    work: {
      hours: 0.25,
      hands: 1,
      type: 'upkeep',
    },
    value: {
      urgency: () => MILL.urgency.hew,
    },
  }),
  millgrain: kind({
    words: {
      verb: 'Taking up grain for the mill',
      go: 'Going home for grain for the mill',
      name: 'Carry grain to the mill',
      label: 'Mill grain',
    },
    where: {
      at: ['site'],
      needs: ['grain', 'facility'],
      gives: [],
      anim: 'gather',
    },
    work: {
      hours: 0.25,
      hands: 1,
      type: 'household',
    },
    find: {
      // while the household has a mill in reach, grain above its seed reserve, none lying at the mill and flour for less than MILL.low
      // of the days it keeps (a trip to the mill grinds a batch, not the day's top-up of the quern at home)
      available: (st: State, hh: Household, f: Farmstead, c, post) => {
        const fac = millFor(st, hh, f);
        if (!fac || !turning(st, fac) || !flourLow(st, hh) || spare(st, hh, 'eat') <= 1e-9) return;
        const m = Records.villageOf(st, fac).mill;
        if (m && m.grist && m.grist[hh.id] > 1e-9) return;
        const n = batch(st, hh, fac);
        if (n > 1e-9)
          post(`millgrain:h${hh.id}`, f.house, {
            village: Records.villageOf(st, fac).id,
            from: hh.id,
            good: 'grain',
            dest: fac.tile,
            use: 'grind',
            n,
          });
      },
    },
    value: {
      urgency: () => MILL.urgency.grind,
    },
  }),
  grindAtMill: kind({
    words: {
      verb: 'Grinding grain at the mill',
      go: 'Going to grind at the mill',
      name: 'Grind grain at the mill',
      label: 'Mill',
    },
    where: {
      at: ['site'],
      needs: ['grain', 'facility'],
      gives: ['flour'],
      anim: null,
      spot: onTile('mill'),
    },
    work: {
      hours: MILL.grindHours,
      hands: 1,
      type: 'household',
      craft: 'milling',
    },
    find: {
      // while the household's grain lies at its mill and it is its turn (one household grinds at a time)
      available: (st: State, hh: Household, f: Farmstead, c, post) => {
        const fac = millFor(st, hh, f),
          m = fac && Records.villageOf(st, fac).mill;
        if (fac && m && m.grist && m.grist[hh.id] > 1e-9 && inTurn(st, fac) === hh.id)
          post(`grindAtMill:h${hh.id}`, fac.tile, { farm: f, mill: fac.id });
      },
    },
    value: {
      urgency: () => MILL.urgency.grind,
    },
    ends: {
      // the grain carried there ground: the flour in the hand, carried home
      make: (st: State, a: Agent, j, n, hh: Household) => {
        const fac = j.mill === undefined ? undefined : st.facilities[j.mill];
        return fac && hh ? ground(st, hh, fac) : 0;
      },
    },
  }),
};
// grinding at the mill is the routine `grind`'s, as at the quern (Kim, 11 Dec 2026: one standing chore, the place the household's)
routineCovers('grind', ['millgrain', 'grindAtMill']);
carried(KINDS.millstuff, 'millstuff', 'Carrying loads for the mill', 'basket');
carried(KINDS.millgrain, 'millgrain', 'Carrying grain to the mill', 'sack');
for (const K of [KINDS.millstuff, KINDS.millgrain])
  Object.assign(K, {
    places: { dest: (st: State, g: Goal) => g.job.dest },
    can: { source: (st: State, g: Goal) => loadFree(st, g.job) },
  });
M_sim_methods.trip(KINDS.grindAtMill, 'flour', {
  look: 'sack',
  words: 'Carrying the flour home',
  deliver: (st: State, j: Job, hh: Household, f: Farmstead, a: Agent) => {
    Stores.put(st, hh, 'flour', Hand.held(a), 'grind');
  },
});
// A village's work (asked at the village, sim/kinds ASK): its standing mill's stones dressed once blunted below their mend (VB-2137);
// its stone walls, once agreed: a load of stone carried there from the fullest heap till all lie there, then the laying;
// while it wants a mill and has none: before its millstones, a load of their
// rock carried to the green from the fullest heap, and the hewing there once both loads lie; after, a load the site still wants carried
// to it from the store that holds most of it.
function villageWork(st: State, v: Village, at: number, c: Cal, post: Post) {
  const m = v.mill;
  if (m && !v.dissolved && dressWanted(st, v)) {
    const fac = ownMill(st, v);
    if (fac) post(`dressStones:v${v.id}`, fac.tile, { village: v.id }, 'dressStones', { type: 'village', id: v.id });
  }
  if (!m || v.dissolved) return;
  const mill = m.walls === undefined || wallsBeingGiven(st, v) ? null : ownMill(st, v),
    walls = mill !== null && inTimber(mill);
  if (!walls && (!wantsMill(st, v) || beingGiven(st, v))) return;
  const hhs = householdsIn(st, v),
    own: OwnerRef = { type: 'village', id: v.id };
  let good: string, dest: number, use: string;
  if (walls) {
    if (m.walls! >= MILLWALLS.stone - 1e-9)
      return void post(`wallMill:v${v.id}`, mill.tile, { village: v.id }, 'wallMill', own);
    ((good = 'stone'), (dest = mill.tile), (use = 'wall'));
  } else if (!v.millstones) {
    const rock = stonesRock(st, hhs, m);
    if (rock === null) return;
    if (laid(m, rock) + 1e-9 >= MILL.stones)
      return void post(`hewMillstones:v${v.id}`, v.center, { village: v.id }, 'hewMillstones', own);
    ((good = 'stone/' + rock), (dest = v.center), (use = 'hew'));
  } else {
    const site = m.site;
    const g = site === null || site === undefined ? null : lackOf(m);
    if (g === null || site === null) return;
    ((good = g), (dest = site), (use = 'build'));
  }
  const hh = fullest(st, hhs, good);
  if (hh)
    post(
      `millstuff:v${v.id}`,
      st.farmsteads[hh.farmstead].house,
      { village: v.id, from: hh.id, good, dest, use, n: 1 },
      'millstuff',
      own,
    );
}
jobs('sim/mill', KINDS, {
  hewMillstones: 1010,
  dressStones: 1020,
  wallMill: 1025,
  millstuff: 1030,
  millgrain: [1040, ['farmAfterPlans', 270]],
  grindAtMill: [1050, ['farmAfterPlans', 280]],
});
sharedRule('sim/mill', 'village', 80, villageWork);
export {
  MILL,
  KIND_LIST,
  isMill,
  ownMill,
  fastest,
  speedOf,
  stonesCond,
  siteFor,
  wantsMill,
  wants,
  meeting,
  millFor,
  inReach,
  hewn,
  MAY,
  savedBy,
  beingGiven,
  receive,
  wallUp,
  wallStone,
  walled,
  ground,
  batch,
  loadTaken,
  loadLaid,
};

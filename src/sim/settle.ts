// @sys sim/settle [social]: moving to new land: crowded villages, who leaves and with whom, provisions, the site, and the new village with its booth
import type { State, Household, Pawn, World, Village, Offer, CommandOf } from '../types.ts';
import { B, wooded } from '../world/biomes.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import { DAY, SEASON_DAYS, YEAR_DAYS, SETTLE, ECON, FIELDS, WOOD, MARRIAGE, SPEED } from './rules.ts';
import { CROPS, SOIL, fertility, openGround as farmable, clearable, clearedFertility } from './crops.ts';
import { issue, register } from './commands.ts';
import { next as rnd, drawer } from './rng.ts';
import { bfs, hexSteps, cutsOff } from './hex.ts';
import * as names from './names.ts';
import { cutTests } from './walking.ts';
import { siteFetch, siteWater } from './water.ts';
import { costChanged, trailReach } from './routes.ts';
import { placeFields, siteScore, woodNear, makeFarmstead } from './layout.ts';
import { living, log, fullName, spouseOf, unionOf, siblingsOf, kinNear, settlementIdOf, atFarm } from './records.ts';
import { villageAdded, hoursBetween } from './villagehours.ts';
import { bufferOf, act } from './traits.ts';
import { wishOf, moveWhy } from './wishes.ts';
import { projectsOf } from './projects.ts';
import { keepsWard, mayHoldFarm, goesWith } from './holding.ts';
import { reckonWood, woodTaken } from './territory.ts';
import { stake } from './stakes.ts';
import * as Stores from './stores.ts';
import { reserved } from './stores.ts';
import * as Offers from './offers.ts';
import { builtTiles, fieldProject } from './fieldplans.ts';
import { findSite, activePlots, building, roomAt, livePlots, tilesOf } from './expansion.ts';
import { siteWell } from './wells.ts';
import { makeProject } from './projectplans.ts';
import * as M_sim_sites from './sites.ts';
import * as Sites from './sites.ts';
import { makePlan } from './plans.ts';
import { foundHousehold } from './membership.ts';
import { farmName } from './cottage.ts';
import { addSettlement } from './society.ts';
import { rationOf, ofAge } from './ages.ts';
import * as Land from './land.ts';
// The pawn fields this module owns, declared beside their code (the shared record is src/types.ts's Pawn; TypeScript merges them).
declare module '../types.ts' {
  interface Pawn {
    landWait?: number;
  }
}

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/settle', {
  left: { group: 'land', notice: 'farm', skip: 'farm', word: 'parties setting out for new land' },
  siteStaked: {}, // a site of a new farm staked at the round, its trail blazed, its cottage roofed (sim/sites, VB-787)
  noLand: {},
});

// The land in use for the site search (landInUse); a party (partyOf); its provisions (provisions); a candidate site [tile, hours,
// score] (candidates); a site found for a new village (bestSites); a site staked at the round (sim/sites).
type Use = { taken: Set<number>; near: Set<number> };
type Party = { all: number[]; followers: number[] };
type Provisions = { grain: number; gifts: [number, number][] };
type Candidate = [number, number, number];
type BestSite = { house: number; field: number; hours: number; score: number };
type Site = ReturnType<typeof Sites.byId>;
const MAX_PLOTS = 2; // plots and booths under way in a village, as sim/expansion's projects at a time
const listed = (xs: string[]) =>
  xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;

// ---- who waits, and which villages are crowded ----
// The adults of each village who want out (st.demand) and have no plot coming: village id -> pawn ids, in demand order.
function waitingByVillage(st: State) {
  const out = new Map<number | null, number[]>();
  for (const id of st.demand) {
    const p = st.pawns[id];
    if (!mayHoldFarm(st, id, 'waits')) continue;
    const v = settlementIdOf(st, p),
      l = out.get(v);
    if (l) l.push(id);
    else out.set(v, [id]);
  }
  return out;
}
// The same list for village v alone (waitingByVillage(st).get(v)), the village read before the bars: an asking day reads one village.
const waitingIn = (st: State, v: number) =>
  st.demand.filter((id) => settlementIdOf(st, st.pawns[id]) === v && mayHoldFarm(st, id, 'waits'));
// After plots are started: a village is crowded when adults of it wait for land and there is no room for a plot (findSite). v.crowded counts
// them; each counts the moving rounds waited in a crowded village (p.landWait), 0 for every other living pawn.
function markCrowded(st: State) {
  const waiting = waitingByVillage(st),
    crowded = new Set<number>();
  for (const v of st.villages) {
    const ids = waiting.get(v.id) || [];
    v.crowded = ids.length && findSite(st, v, false) === null ? ids.length : 0;
    if (v.crowded) for (const id of ids) crowded.add(id);
  }
  for (const id of st.living || []) {
    const p = st.pawns[id];
    p.landWait = crowded.has(p.id) ? (p.landWait || 0) + 1 : 0;
  }
  return waiting;
}
// ---- the party and its provisions ----
// Who goes with settler p: their spouse, waiting unmarried siblings who choose to follow (each with SETTLE.follow, at most SETTLE.maxFollow,
// in id order; one whose wish heads with new land follows without the draw, one who wishes never to settle stays: VB-392), and the
// children under 18 of any of them who live with them, unless the child holds a farm or is a ward.
function partyOf(st: State, p: Pawn, waiting: number[], taken: Set<number>): Party {
  const followers: number[] = [];
  for (const id of siblingsOf(st, p.id)) {
    if (followers.length >= SETTLE.maxFollow) break;
    if (!st.pawns[id].alive || taken.has(id) || !waiting.includes(id) || spouseOf(st, id) !== null || keepsWard(st, id))
      continue;
    const wish = wishOf(st, id, 'settle');
    if (wish === true || (wish === null && rnd(st.rng.settle) < SETTLE.follow)) followers.push(id);
  }
  const all = goesWith(st, p.id, followers); // the start in life every way to a farm shares (sim/holding)
  return { all, followers };
}
// A home that took in a spouse at this round gives none (Kim, 10 November, VB-330): a member whose union started on this day, since the
// villages' rounds marry on earlier steps of the day than settlement's (VB-277).
const wedThisRound = (st: State, hh: Household) =>
  hh.members.some((m) => {
    const u = unionOf(st, m);
    return u && Math.floor(u.start / DAY) === Math.floor(st.t / DAY);
  });
// Food until the next harvest (SETTLE.provisionDays of the party's rations) and seed for one field: the party's stakes, then their old
// households' grain, the settler's household first. An old household keeps its seed and the food of those who stay for its holder's buffer
// (HELP) or until the harvest, whichever is longer, as kin keep theirs before giving (sim/help). {grain, gifts: [[household, grain]]}, or
// null when it is not enough (and nothing is taken).

const rationsOf = (st: State, ids: number[]) => ids.reduce((s, id: number) => s + rationOf(st, st.pawns[id]), 0);
function provisions(st: State, all: number[]): Provisions | null {
  const need = Math.ceil(SETTLE.provisionDays * rationsOf(st, all)) + CROPS.barley.seed,
    gifts: [number, number][] = [];
  let have = all.reduce((s, id: number) => s + (st.pawns[id].stake || 0), 0);
  for (const h of new Set(all.map((id: number) => st.pawns[id].household))) {
    if (have >= need) break;
    if (h === null) throw new Error('sim/settle: a party member has no household to give provisions');
    const hh = st.households[h];
    if (wedThisRound(st, hh)) continue;
    const stay = hh.members.filter((m) => !all.includes(m));
    const keep =
      reserved(st, hh, 'grain') + Math.max(bufferOf(st, hh.holder), SETTLE.provisionDays) * rationsOf(st, stay);
    const give = Math.min(need - have, Math.max(0, Math.floor(Stores.grainOf(hh) - keep)));
    if (give > 0) {
      gifts.push([h, give]);
      have += give;
    }
  }
  return have >= need ? { grain: have, gifts } : null;
}
// ---- the site of a new village ----
// The land in use, for the site search: `taken`, tiles a new farm may not take (houses, greens, fields, field projects, plots, owned or claimed
// tiles: a new village is founded in wilderness only, sim/territory);
// `near`, every tile within SETTLE.apart - 1 steps of a house, green, field, field project or plot tile, where no new house or field goes.
function landInUse(st: State) {
  const w = st.w,
    use: Use = { taken: new Set(st.used), near: new Set() },
    marks = builtTiles(st);
  const owner = st.owner,
    claims = st.claims;
  for (let t = 0; t < w.N; t++) if ((owner?.[t] ?? 0) !== 0 || claims.has(t)) use.taken.add(t);
  for (const f of st.farmsteads) {
    for (const fd of f.fields) marks.add(fd.tile);
    if (f.household !== null)
      for (const p of projectsOf(st, 'household', f.household)) marks.add(p.steps[p.open].place); // its projects (sim/projects)
  }
  for (const v of st.villages)
    for (const p of [...v.plots, ...livePlots(st, v)]) for (const tr of tilesOf(p)) marks.add(tr.tile);
  for (const v of st.villages) for (const t of v.wood || []) use.near.add(t); // no house or field in a village's wood (VB-786)
  // A multi-source search computes the union of the same radius searches. Each tile is visited once,
  // even where hundreds of fields overlap; source order and BFS order cannot affect set membership.
  const queue = [...marks],
    depth = new Int8Array(w.N).fill(-1); // a tile's steps from the nearest mark, -1 not reached (scratch, typed: one per tile)
  for (const t of marks) {
    use.taken.add(t);
    depth[t] = 0;
  }
  for (let head = 0; head < queue.length; head++) {
    const t = queue[head],
      d = depth[t];
    use.near.add(t);
    if (d >= SETTLE.apart - 1) continue;
    for (let k = 0; k < 6; k++) {
      const j = w.nb[t * 6 + k];
      if (j < 0 || depth[j] >= 0) continue;
      depth[j] = d + 1;
      queue.push(j);
    }
  }
  return use;
}
function markUsed(w: World, use: Use, t: number) {
  use.taken.add(t);
  for (const [j] of bfs(w, t, SETTLE.apart - 1, () => true).dist) use.near.add(j);
}
const meanFertility = (st: State, v: Village) => {
  let n = 0,
    s = 0;
  for (const id of v.farmsteads)
    for (const fd of st.farmsteads[id].fields) {
      s += fd.inherent;
      n++;
    }
  return n ? s / n : 1;
};
// The walking cost from village v's green to every tile within SETTLE.hours along a trail (VB-786): one bounded search (sim/routes
// trailReach: a wooded tile with no path at a path's cost, the trail the party would blaze), a Map of tile to cost (hours × SPEED).
const reachOf = (st: State, v: Village) => trailReach(st.w, v.center, SETTLE.hours * SPEED);
// House sites within SETTLE.hours of village v's green along a trail (reach: reachOf(st, v)), on meadow or wood (read as the meadow it
// becomes when grubbed: sim/crops clearable) nobody uses, at least SETTLE.centreApart hex steps from every village centre (VB-154), by
// siteScore less SETTLE.perHour an hour and SETTLE.perFetch a daily hour of the site's fetch for the party's `people` (sim/water
// siteFetch: array reads; no site is refused for its water, VB-1583), best first: [tile, hours, score]; a third of the tiles are
// tried, as for the generated lone farm; a site given up with work done on it (st.given, VB-789) is always tried, and scores
// SETTLE.made for each 40 hours done.
function candidates(st: State, v: Village, use: Use, reach: Map<number, number>, people = 1) {
  const w = st.w,
    out: Candidate[] = [],
    done = new Map((st.given || []).map((g) => [g.house, g.hours])),
    centres = st.villages.map((u) => u.center);
  for (const [t, c] of reach) {
    if (((t * 31) % 3 && !done.has(t)) || !(w.biome[t] === B.MEADOW || wooded(w, t)) || !clearable(w, t)) continue;
    if (use.taken.has(t) || use.near.has(t)) continue;
    if (centres.some((x) => hexSteps(w, x, t) < SETTLE.centreApart)) continue;
    const h = c / SPEED;
    out.push([
      t,
      h,
      siteScore(w, t, true) -
        SETTLE.perHour * h -
        SETTLE.perFetch * siteFetch(w, t, people) +
        (SETTLE.made * (done.get(t) || 0)) / 40,
    ]);
  }
  return out.sort((a, b) => b[2] - a[2] || a[0] - b[0]);
}
// The best n sites for a new village from village v, best first: of the best SETTLE.candidates sites still free, those with a block of
// SETTLE.fields fields (placeFields, none near other farms) at least SETTLE.fertility times as fertile on average as v's fields, and a
// wood within reach; scored by the site's score plus SETTLE.fieldWeight times the block's fertility. Wooded land is read as the meadow it
// becomes when grubbed (VB-786). [{house, field, hours, score}], none where there is no land.
function bestSites(st: State, v: Village, use: Use, cands: Candidate[], n: number) {
  const w = st.w,
    minFert = SETTLE.fertility * meanFertility(st, v);
  const { shut, end: house } = cutTests(w); // a closed field counts as a house does (VB-816)
  const best: BestSite[] = [];
  let bs = -Infinity, // the score to beat: the last kept, once n are
    tried = 0;
  for (const [t, h, s0] of cands) {
    if (tried >= SETTLE.candidates) break;
    if (use.taken.has(t) || use.near.has(t) || cutsOff(w, t, shut, house)) continue; // a house may not close a way (VB-402)
    tried++;
    const block = placeFields(w, use.taken, t, SETTLE.fields, use.near, null, true);
    if (!block) continue;
    // room besides the block for meadow and pasture, away from other farms (VB-154)
    const taken = (j: number) => j === t || block.includes(j) || use.taken.has(j) || use.near.has(j);
    if (roomAt(st, t, taken, null, true) < FIELDS.room) continue;
    const fert = block.reduce((a, k) => a + clearedFertility(w, k), 0),
      s = s0 + SETTLE.fieldWeight * fert;
    if (fert / block.length < minFert || s <= bs) continue;
    if (woodNear(w, use.taken, t, WOOD.least).length < WOOD.least) continue; // a wood in reach (VB-326)
    let k = best.length;
    while (k > 0 && best[k - 1].score < s) k--;
    best.splice(k, 0, { house: t, field: block[0], hours: h, score: s });
    if (best.length > n) best.pop();
    if (best.length === n) bs = best[n - 1].score;
  }
  return best;
}
// The site a leader not played takes: the first, the one its judgement ranks best. {house, field, hours, score}, or null.
const newSite = (st: State, v: Village, use: Use, cands: Candidate[]) => bestSites(st, v, use, cands, 1)[0] || null;
// The sites a played leader chooses among (design.md, Settling in steps, The played pawn): the best SETTLE.shown, best first, each
// with its water as the leader's estimate for the party's `people` (sim/water siteWater: the source and the walk, the daily fetch
// and its share of a hand's day, the well's band with its hours; VB-1583).
const sites = (st: State, v: Village, use: Use, cands: Candidate[], people = 1) =>
  bestSites(st, v, use, cands, SETTLE.shown).map((s) => ({ ...s, water: siteWater(st, s.house, people, null) }));
// The name of a village founded on tile `site` by p of village `home` (sim/names: by its founder or its mother village, as the site
// has it), from a stream of the tile's own, so naming draws nothing from the simulation's streams.
const foundedName = (st: State, p: Pawn, home: Village, site: number) =>
  names.villageName(
    { w: st.w, site, founder: p, mother: home },
    new Set(st.villages.map((v) => v.name)),
    names.tileRand(site, names.VILLAGE.salt),
  );
// ---- a small village to join (VB-147) ----
// The small village settler p of village `home` joins before founding one: 1 to SETTLE.smallFarms farms, its green within SETTLE.join
// walking hours of home's by the villages' table (hoursBetween, VB-786), and not crowded: none of its own adults waits for land
// (waiting), fewer than MAX_PLOTS plots and booths are under way (plots not cleared or not built on, booths), and findSite finds room.
// Villages with living near kin of the settler first, then the nearest, then the lowest id.
// {village, house, field, hours}, or null.
function smallVillage(st: State, home: Village, p: Pawn, waiting: Map<number | null, number[]>) {
  const kin = new Set<number | null>();
  for (const q of kinNear(st, p.id))
    if (st.pawns[q].alive && st.pawns[q].household !== null) kin.add(settlementIdOf(st, st.pawns[q]));
  const near = st.villages.filter((u) => {
    const n = u.farmsteads.length;
    return (
      u.id !== home.id &&
      hoursBetween(st, home.id, u.id) <= SETTLE.join &&
      n >= 1 &&
      n <= SETTLE.smallFarms &&
      !(waiting.get(u.id) || []).length
    );
  });
  const rank = (u: Village) => (kin.has(u.id) ? 0 : 1);
  const hours = (u: Village) => hoursBetween(st, home.id, u.id);
  near.sort((a, b) => rank(a) - rank(b) || hours(a) - hours(b) || a.id - b.id);
  for (const u of near) {
    const under =
      activePlots(st, u).length +
      livePlots(st, u).filter(building).length +
      u.farmsteads.filter((id) => st.farmsteads[id].rung === 'shelter').length;
    if (under >= MAX_PLOTS) continue;
    const site = findSite(st, u);
    if (site) return { village: u, house: site.house, field: site.land, hours: hours(u) }; // its first field where the site was weighed by
  }
  return null;
}
// ---- settling: the move (step 4) ----
// The party of site `site` settles on its house in village v: a farmstead whose cottage stands (built at the site, sim/sites), a
// household with the provisions as its grain, and the first field its own where it was broken at the site, else its field project
// (staked, and cleared, broken and sown from the household: Kim, 27 Nov 2026); the walls' timber left over on its woodpile.
function settleFarm(
  st: State,
  v: Village,
  home: Village,
  party: Party,
  house: number,
  field: number,
  prov: Provisions,
  site: Site = null,
) {
  const w = st.w,
    settler = st.pawns[party.all[0]];
  const ftr = site ? M_sim_sites.plotOf(st, site).places.find((tr: { kind: string }) => tr.kind === 'field') : null,
    broken = !!ftr && ftr.i >= ftr.steps.length;
  if (!broken) Land.release(st, field); // the site's mark: the field is the household's project from now
  const f = makeFarmstead(w, st.farmsteads.length, house, broken ? [field] : [], v, st.used);
  if (broken && ftr.fresh) f.fields[0].nutrients = SOIL.fresh; // broken on ground never farmed (VB-149)
  f.condition = 1;
  f.condAt = st.t;
  f.emptySince = null;
  siteWell(st, f, v, party.all.length); // a site chosen for the well it means to dig (VB-1587)
  st.farmsteads.push(f);
  v.farmsteads.push(f.id);
  costChanged(st, house); // routes go round the house from now on
  // the farm of a village just founded bears the village's name (Erikstorp); one that joins a village is named as a new cottage is
  f.name = v.founded && v.farmsteads.length === 1 ? v.name : farmName(st, v, f, settler);
  const grain: Record<string, number> = {}, // by crop (VB-347), as the stakes and the gifts are taken
    piles: [number, number][] = []; // where each was taken: it lies there, and the party bears it to the new farm (VB-675)
  for (const id of party.all) piles.push(...Stores.takeStakes(st, st.pawns[id], grain)); // each part where it lies (VB-1696)
  for (const [h, n] of prov.gifts) {
    Stores.take(st, st.households[h], 'grain', n, 'provisions', grain, 'seedFirst');
    piles.push([h, n]);
  }
  const text = `Left ${home.name} to settle at ${f.name}, ${v.name}`;
  const wood = site ? Math.min(ECON.woodWinter, Math.max(0, M_sim_sites.wallsOf(st, site).wood || 0)) : 0; // the rest burnt where it lies, as a plot's
  if (site) M_sim_sites.end(st, site); // the site is the farm now: the leader's stake ends, the household's own begin
  const hh = foundHousehold(st, f, party.all, settler.id, {
    grain,
    piles,
    text,
    followers: party.followers,
    wood,
    carry: false,
  });
  woodTaken(st, house);
  reckonWood(st, v); // a farm founded: the village's wood is reckoned again (VB-326)
  if (!broken) {
    stake(st, hh, field, 'field'); // the first field is staked till broken (sim/stakes)
    makeProject(st, 'household', hh.id, fieldProject(st, hh, field)); // its project plan (sim/plans, VB-123)
  }
  return f;
}
// A new village of one farm on `site`, founded by settler p of village `home`: it keeps the mother village's culture and practice.
function found(
  st: State,
  home: Village,
  p: Pawn,
  party: Party,
  site: { house: number; field: number; site?: Site },
  prov: Provisions,
) {
  const v = newVillage(st, home, p, site.house);
  const f = settleFarm(st, v, home, party, site.house, site.field, prov, site.site || null);
  villageAdded(st); // VB-286: its row of the table of walking hours, at once
  return f;
}
// A new village on tile `center`, founded by pawn p of village `home`, with no farm yet: it keeps the mother village's culture and
// practice. A settler's (found) and a head's torp on new land (sim/torp) are founded so.
function newVillage(st: State, home: Village, p: Pawn, center: number): Village {
  const hs = st.cenv.settlements[home.id];
  const v = {
    id: st.villages.length,
    name: foundedName(st, p, home, center),
    center,
    farmsteads: [],
    rotation: home.rotation, // the mother village's usual rotation, as its practice (VB-350)
    fence: [],
    wood: [],
    grain: {},
    ledger: [],
    totals: [],
    green: false,
    well: null,
    plots: [],
    crowded: 0,
    founded: { t: st.t, from: home.id, by: p.id },
  };
  st.villages.push(v);
  makePlan(st, 'village', v.id);
  addSettlement(st, v, hs.culture, hs.practice, hs.tie);
  return v;
}
// ---- the basis `party` of sim/offers (VB-692; plan VB-682, sections 2 and 4.5): {from (the one who would leave), to (the first grown
// one of the party after it, else itself), gives {from (the village left), all (the party, the caller first), followers, house, field,
// village (a small village joined, or absent to found one)}}. The grown of the party answer, and say yes by today's rule, as the round
// drew them (partyOf); its minor children are not asked, and the caller leaves without leave (moveWhy). A yes is the leave verb. ----
function partyWhy(st: State, o: Offer) {
  const g = o.gives || {},
    p = typeof o.from === 'number' && Number.isInteger(o.from) ? st.pawns[o.from] : null;
  if (!p || !p.alive) return `pawn ${o.from} is not a living pawn`;
  if (!st.villages[g.from] || !Array.isArray(g.all) || g.all[0] !== p.id || !Array.isArray(g.followers))
    return 'a party is called by its first, from its village';
  const whose = moveWhy(st, p.id, null, 'settle');
  return typeof whose === 'string' ? whose : {};
}
const partyAnswers = (st: State, o: Offer) => [
  ...moveWhy(st, Offers.pawnSide(o.from, 'party'), null, 'settle')
    .filter((a) => a.by !== o.from)
    .map((a) => ({ key: a.key, by: a.by, yes: null })),
  ...o.gives.all
    .slice(1)
    .filter((id: number) => ofAge(st, st.pawns[id]))
    .map((id: number) => ({ key: `with${id}`, by: id, yes: null })),
];
Offers.basis('party', {
  books: 'nothing',
  memory: false,
  wait: () => MARRIAGE.offerDays,
  check: partyWhy,
  answers: partyAnswers,
  weigh: () => true,
  settle: (st: State, o: Offer) => {
    const g = o.gives,
      { from, all, followers, house, field, village } = g;
    return issue(st, {
      actor: Offers.pawnSide(o.from, 'party'),
      verb: 'stakeSite',
      args: { from, party: { all, followers }, house, field, ...(village !== undefined ? { village } : {}) },
      source: 'round',
    });
  },
  subject: (st: State, o: Offer) => o.from,
  where: (st: State, o: Offer) => o.gives.from,
  what: (st: State, o: Offer) => `the party of ${fullName(st.pawns[Offers.pawnSide(o.from, 'party')])} for new land`,
});
// The chance to leave after `felt` rounds of waiting: SETTLE.chance[k] at k + 1 rounds, the last from then on, in a line between them
// and from none at 0. The rounds felt are those waited over the pressure the pawn needs (TRAITS.acts.ambition.settle, 1 at ambition 0.5,
// where it is SETTLE.chance by rounds waited; VB-520).
function leaveChance(felt: number) {
  const C = SETTLE.chance;
  if (felt >= C.length) return C[C.length - 1];
  if (felt <= 1) return C[0] * Math.max(0, felt);
  const k = Math.floor(felt);
  return C[k - 1] + (C[k] - C[k - 1]) * (felt - k);
}
// What one crowded village's draws share: its waiting adults (longest waiting first, then oldest), those already of a party, and the
// land in use, the trail reach and the candidate sites, each read once when first wanted.
type SettleCtx = {
  v: Village;
  ids: number[];
  taken: Set<number>;
  use: Use | null;
  reach: Map<number, number> | null;
  cands: Candidate[] | null;
  candsFor: number;
  noLand: boolean;
};
function settleCtx(st: State, v: Village, waiting: number[]): SettleCtx {
  const ids = [...waiting],
    at = (id: number) => st.pawns[id];
  ids.sort((a, b) => (at(b).landWait ?? 0) - (at(a).landWait ?? 0) || at(a).born - at(b).born || a - b);
  // a site's party waits for its move, and stakes no other
  const taken = new Set(ids.filter((id) => Sites.siteOf(st, id)));
  return { v, ids, taken, use: null, reach: null, cands: null, candsFor: 0, noLand: false };
}
// Adult id of crowded village c.v may leave (leaveChance, by years waited and ambition, as `chance` makes it for one draw; its wish may
// pass the draw or refuse it, VB-392) with its party: to found a new farm where there is land. True if its party staked a site.
function settleOne(st: State, ctx: SettleCtx, id: number, chance: (felt: number) => number) {
  const p = st.pawns[id],
    v = ctx.v;
  if (
    ctx.taken.has(id) ||
    !p.alive ||
    !ofAge(st, p) ||
    p.age > SETTLE.ages[1] ||
    !mayHoldFarm(st, id, 'settle') ||
    Offers.askOf(st, id) !== null
  )
    return false;
  const wish = wishOf(st, id, 'settle');
  if (
    wish === false ||
    (wish === null && rnd(st.rng.settle) >= chance((p.landWait ?? 0) / act(st, id, 'ambition', 'settle')))
  )
    return false;
  const party = partyOf(st, p, ctx.ids, ctx.taken); // the provisions are reckoned at the move (step 4), not here
  // a small village is not joined unasked: a plot there is asked of its alderman on the asking day (sim/asking, VB-697)
  if (ctx.noLand) return false;
  const u = (ctx.use ||= landInUse(st)),
    r = (ctx.reach ||= reachOf(st, v));
  if (!ctx.cands || ctx.candsFor !== party.all.length)
    ctx.cands = candidates(st, v, u, r, (ctx.candsFor = party.all.length));
  const site = newSite(st, v, u, ctx.cands);
  if (!site) {
    ctx.noLand = true;
    const text = `No land worth clearing lies within ${SETTLE.hours} hours' walk of crowded ${v.name}, along a trail cut through the wood.`;
    log(st, text, { kind: 'noLand', village: v.id });
    return false;
  }
  return stakeFor(st, ctx, p, party, site);
}
// The party of p, of crowded village ctx.v, called to the site found (the basis `party`); its staking told. True if it staked.
function stakeFor(
  st: State,
  ctx: SettleCtx,
  p: Pawn,
  party: Party,
  site: { house: number; field: number; hours: number },
) {
  const v = ctx.v,
    u = ctx.use;
  if (!u) throw new Error('stakeFor: the land in use is not read');
  // the call to the party (the basis `party`, due at once: VB-692), whose yes is the stakeSite command; the site is the last one
  // staked, and its house and field are marked used for the draws that share this land in use
  const n = st.siteSeq;
  issue(st, {
    actor: p.id,
    verb: 'offer',
    target: party.all.slice(1).find((q) => ofAge(st, st.pawns[q])) ?? p.id,
    args: {
      basis: 'party',
      gives: { from: v.id, all: party.all, followers: party.followers, house: site.house, field: site.field },
    },
    source: 'round',
  });
  const f = Sites.byId(st, n);
  if (!f) return false;
  for (const t of [site.house, site.field]) markUsed(st.w, u, t);
  for (const q of party.all) ctx.taken.add(q);
  const others = party.all.slice(1),
    adults = others.filter((q) => ofAge(st, st.pawns[q])),
    kids = others.length - adults.length;
  const company = [
    ...adults.map((q) => fullName(st.pawns[q])),
    ...(kids ? [`${kids} ${kids > 1 ? 'children' : 'child'}`] : []),
  ];
  log(
    st,
    `${fullName(p)} of crowded ${v.name} stakes the site of a new farm${company.length ? ` for ${listed(company)} and itself` : ''}, ` +
      `${site.hours.toFixed(1)} hours' walk away along a trail.`,
    { kind: 'siteStaked', pawn: p.id, n: party.all.length, village: v.id, tile: f.house },
  );
  v.crowded = Math.max(0, v.crowded - party.all.filter((q) => ctx.ids.includes(q)).length);
  st.demand = st.demand.filter((q) => !party.all.includes(q) || party.followers.includes(q)); // the followers still want land
  return true;
}
// Once a year, after plots are started, the crowding is read (markCrowded): in each crowded village, its waiting adults draw in turn
// (settleOne, a year's chance each). The tests' and the drawer's whole year at once; in play each draws on its own asking day.
function settleRound(st: State) {
  const waiting = markCrowded(st);
  for (const v of [...st.villages]) {
    if (!v.crowded) continue;
    const ctx = settleCtx(st, v, waiting.get(v.id) || []);
    for (const id of ctx.ids) settleOne(st, ctx, id, leaveChance);
  }
}
// On adult id's asking day (when asked, not at the round: Kim, 10 Dec 2026): in a crowded village it draws once, at the chance that
// over the year's askings (one a season) comes to the year's leaveChance. True if its party staked a site.
function settleAsk(st: State, id: number) {
  const v = st.villages[settlementIdOf(st, st.pawns[id]) ?? -1];
  if (!v || !v.crowded) return false;
  const ctx = settleCtx(st, v, waitingIn(st, v.id));
  if (!ctx.ids.includes(id)) return false;
  return settleOne(st, ctx, id, (felt) => 1 - Math.pow(1 - leaveChance(felt), SEASON_DAYS / YEAR_DAYS));
}
// Why the party `party` of village `from` cannot stake a site at `house` with its first `field` (args as stakeSite's), or null.
function stakeWhy(st: State, c: CommandOf<'stakeSite'>) {
  const a = c.args || {};
  if (!st.villages[a.from]) return `there is no village ${a.from}`;
  if (!a.party || !Array.isArray(a.party.all) || a.party.all[0] !== c.actor)
    return 'the party must be led by the actor';
  for (const id of a.party.all) {
    const dead = living(st, id);
    if (dead) return dead;
    if (Sites.siteOf(st, id)) return `${fullName(st.pawns[id])} is of a party with a site already`;
  }
  if (![a.house, a.field].every((t) => Number.isInteger(t) && t >= 0 && t < st.w.N))
    return 'the house and field must be tiles';
  if (st.used.has(a.house) || st.used.has(a.field)) return 'the site is taken';
  if (a.village !== undefined && !st.villages[a.village]) return `there is no village ${a.village}`;
  return null;
}
// The arguments of this module's verbs (sim/commands), declared beside their handlers: rows of src/types.ts's VerbArgs.
declare module '../types.ts' {
  interface VerbArgs {
    leave: Record<string, any>;
    stakeSite: { field?: any; from?: any; house?: any; party?: any; village?: number };
  }
}
// stakeSite({from, party: {all, followers}, house, field, village}) (VB-787; design.md, Settling in steps, 1): the actor stakes the site
// of its party's new farm, in the small village `village` if given, else a new one: nobody moves, no grain is taken, no household or
// village is made (sim/sites: the site, its stake and its trail).
register('stakeSite', {
  name: 'Stake a site',
  does: "Stake the site of a party's new farm.",
  check: stakeWhy,
  run: (st: State, c) => {
    Sites.stakeSite(st, c.args);
  },
});
// Why the leader of site `sid` cannot move its party there, or null: its cottage has its roof, and the provisions are there.
function leaveWhy(st: State, c: CommandOf<'leave'>) {
  const s = Sites.byId(st, c.target);
  if (!s) return `there is no site ${c.target}`;
  if (s.leader !== c.actor) return 'the party must be led by the actor';
  if (!Sites.roofed(st, s)) return 'its cottage has no roof yet';
  for (const id of s.party.all) {
    const dead = living(st, id);
    if (dead) return dead;
  }
  return provisions(st, s.party.all) ? null : 'the family cannot spare the grain';
}
// leave(site) (VB-787; design.md, Settling in steps, 4): the leader moves its party to the site's finished cottage: the household is
// founded with it as head, and the village where the site is a new one; provisions to the harvest and seed, as the round reckoned them.
register('leave', {
  name: 'Leave for the site',
  does: 'The party moves to its finished cottage on the new site.',
  check: leaveWhy,
  run: (st: State, c) => {
    const s = Sites.byId(st, c.target),
      home = st.villages[s.from],
      party = { all: s.party.all, followers: s.party.followers },
      prov = provisions(st, party.all),
      p = st.pawns[c.actor],
      n = st.farmsteads.length;
    if (!prov) throw new Error(`sim/settle: the party of site ${c.target} has no provisions`);
    if (s.village !== null) settleFarm(st, st.villages[s.village], home, party, s.house, s.field, prov, s);
    else found(st, home, p, party, { house: s.house, field: s.field, site: s }, prov);
    const f = st.farmsteads[n],
      nv = st.villages[f.village];
    const others = party.all.length - 1 ? ` with ${party.all.length - 1} more` : '';
    log(st, `${fullName(p)} moves from ${home.name}${others} into the new cottage of ${f.name}, ${nv.name}.`, {
      kind: 'left',
      pawn: p.id,
      n: party.all.length,
      ...atFarm(f),
    });
  },
});
export {
  waitingByVillage,
  markCrowded,
  partyOf,
  provisions,
  landInUse,
  reachOf,
  candidates,
  newSite,
  sites,
  smallVillage,
  settleFarm,
  found,
  newVillage,
  leaveChance,
  settleRound,
  settleAsk,
};

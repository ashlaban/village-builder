// @sys sim/torp [social]: the torp, a daughter farm a head clears for a child on the village's outland (Kim, 4-5 Dec 2026; docs/plans/
//   move-chain.md): the site, the best farmland within TORP.hours' walk of the home farm, outside the village's fields; the village's
//   yes, its alderman's by custom (not the meeting); begun as the household's plot for its heir (VB-255, sim/expansion startPlot), its
//   clearing and cottage the household's work; held under the home farm, its household owing the home farm's TORP.days days of work a
//   year (an outer levy, source 'torp', laid at the year's reckoning). Later: counted against the child's inheritance.
import type { State, Household, Village, World } from '../types.ts';
import * as VB from '../vb.ts';
import { SPEED, FIELDS, YEAR, DAY, SEASON_DAYS, SETTLE, WOOD, GOODWILL } from './rules.ts';
import { issue } from './commands.ts';
import * as Customs from './customs.ts';
import * as Obligations from './obligations.ts';
import { clearable, clearedFertility } from './crops.ts';
import { spread, cutsOff, hexSteps } from './hex.ts';
import { cutTests, walkable } from './walking.ts';
import { trailReach } from './routes.ts';
import { freeFor } from './territory.ts';
import { opinionOf } from './relations.ts';
import { agentOf } from './questions.ts';
import { builtTiles } from './fieldplans.ts';
import { FIELD_REACH, woodNear } from './layout.ts';
import { newVillage } from './settle.ts';
import { villageAdded, byLand } from './villagehours.ts';
import { setOwner } from './ownership.ts';
import * as Projects from './projects.ts';
import { on } from './events.ts';
import { log, fullName } from './records.ts';
import { startPlot, roomAt, newHearthWhy } from './expansion.ts';

// @tunable TORP (Kim, 5 Dec 2026: hours, the walk from the home farm at most; the rest Proposed): hours, the most a torp's house lies
// from the home farm's house along a trail (sim/routes trailReach); perHour, the score a site loses an hour of that walk, small so that
// the best farmland comes first (Kim, 5 Dec: "take the available good farmland first"); opinion, the alderman's opinion of the head
// below which he refuses the village's yes; days, the days of work a year a torp's household owes its home farm (Kim, 4 Dec); keep,
// the share of the days called and not worked that still stands a year on (Kim, 5 Dec: they carry about ten years, 0.8^10 = 0.11).
// rent, the yearly rent in rations of a torp whose culture's practice is rent, and of a village's plot (PRACTICES torpOwes, plotOwes):
// the days' worth (4 x OUTER.worth 3); premium, what a day paid in grain in its stead costs over a day's worth where the practice lets
// it (Kim, 14 Dec 2026: "paying the days with goods at a premium"). Starting values.
const TORP = { hours: 6, perHour: 0.02, opinion: -0.25, days: 4, keep: 0.8, rent: 12, premium: 1.5 };
// The most fertile tile a farm with its house on h could break first, of those `free` allows within FIELD_REACH steps, or -1.
function bestField(w: World, h: number, free: (t: number) => boolean) {
  let f = -1,
    fs = -Infinity;
  for (const t of spread(w, h, FIELD_REACH, walkable(w)).tiles) {
    if (t === h || !free(t)) continue;
    const s = clearedFertility(w, t);
    if (s > fs) ((fs = s), (f = t));
  }
  return f;
}
// The walks from tile `home` along a trail, for many a search of whether there is a site: each tile within TORP.hours and its cost, those of the
// nearest ring (RINGS, shares of the hours) first, a ring searched only when the ones within it are read to their end, and kept for the next.
// The whole reach was searched for each village in turn, mostly for a site a few tiles away (Kim's report of 1 Jan 2027: 216 to 280 ms on
// a phone at each tap, for a household with children to settle).
type Walks = () => Iterable<[number, number]>;
const RINGS = [0.25, 0.5, 1];
function walksFrom(w: World, home: number): Walks {
  const rings: [number, number][][] = [];
  return function* () {
    for (let k = 0; k < RINGS.length; k++) {
      if (!rings[k]) {
        const out = k ? RINGS[k - 1] * TORP.hours * SPEED : -1;
        rings[k] = [...trailReach(w, home, RINGS[k] * TORP.hours * SPEED)].filter(([, c]) => c > out);
      }
      yield* rings[k];
    }
  };
}
// The best torp site for household hh's farm in village v: a house tile of v's outland (or wilderness) within TORP.hours of the home
// farm's house along a trail, open or wooded land that can be cleared, nobody's in use, not closing a way; its best field tile within
// FIELD_REACH of it, room for FIELDS.room more besides; scored by that field's fertility as it will be once cleared, less TORP.perHour an
// hour of the walk. {house, land, hours}, or null where there is none. Cost: one bounded search from the home farm (trailReach), and
// a walk of FIELD_REACH steps from each candidate house.
// wild (a torp on new land, founding a village: Kim, 13 Dec 2026): wilderness only, its house SETTLE.centreApart steps from every
// village's centre and a wood in reach (WOOD.least wooded tiles), as a settler's new village (sim/settle).
// walks (a caller that asks only whether there is a site): the walks from the home farm, ring by ring (walksFrom), and the first site found,
// not the best; null just where the best is null.
function torpSite(st: State, v: Village, home: number, wild = false, walks: Walks | null = null) {
  const w = st.w,
    built = builtTiles(st),
    { shut, end: house } = cutTests(w),
    vid = wild ? null : v.id,
    free = (t: number) => freeFor(st, t, vid) && !st.used.has(t) && !built.has(t) && !w.river[t] && clearable(w, t),
    apart = (h: number) =>
      !wild ||
      (st.villages.every((u) => hexSteps(w, h, u.center) >= SETTLE.centreApart) &&
        woodNear(w, st.used, h, WOOD.least).length >= WOOD.least);
  let best: { house: number; land: number; hours: number } | null = null,
    bs = -Infinity;
  for (const [h, c] of walks ? walks() : trailReach(w, home, TORP.hours * SPEED)) {
    if (h === home || !free(h) || !apart(h) || cutsOff(w, h, shut, house)) continue;
    const hours = c / SPEED,
      f = bestField(w, h, free);
    if (f < 0) continue;
    const s = clearedFertility(w, f) - TORP.perHour * hours;
    if (s <= bs) continue;
    if (roomAt(st, h, (t) => t === f || t === h || built.has(t), vid, true) < FIELDS.room) continue;
    bs = s;
    best = { house: h, land: f, hours };
    if (walks) break;
  }
  return best;
}
// Why village v's alderman would not give household hh leave to clear a torp now, or null (the village's yes, by custom: Kim, 4 Dec):
// the office vacant or its holder away, or his opinion of the head below TORP.opinion.
function leaveWhy(st: State, v: Village, hh: Household) {
  const a = agentOf(st, v.id);
  if (a === null) return `${v.name} has no alderman at home to give leave`;
  if (hh.holder !== a && opinionOf(st, a, hh.holder) < TORP.opinion)
    return `${fullName(st.pawns[a])} will not give ${fullName(st.pawns[hh.holder])} leave`;
  return null;
}
// Why household hh may not begin a torp for its heir now (beside sim/projectmenu's heirWhy), or null: wood in the village for another
// hearth (Kim, 11 Dec 2026), the village's leave, and a site.
function torpWhy(st: State, hh: Household) {
  if (hh.farmstead === null) return 'the household has no farm';
  const f = st.farmsteads[hh.farmstead],
    walks = walksFrom(st.w, f.house);
  return torpPlace(st, hh, walks) === null ? homeWhy(st, hh, st.villages[f.village], walks) : null;
}
// Why the home village v gives household hh no torp, or null.
const homeWhy = (st: State, hh: Household, v: Village, walks: Walks) =>
  newHearthWhy(st, v) ||
  leaveWhy(st, v, hh) ||
  (torpSite(st, v, st.farmsteads[hh.farmstead!].house, false, walks)
    ? null
    : `no land for a torp within ${TORP.hours} hours`);
// Where a torp for household hh's child is cleared, or null: {village, found}. Its own village while that has wood for another household,
// its alderman's leave and a site; else (Kim, 13 Dec 2026: "a head could construct a farm for their children some way off ... in a new
// village as well") the nearest other lived-in village, by its green from the home farm's house, that has all three, its own alderman
// giving leave; else new land within the walk (found: its own village is founded at the move-in), by the home alderman's leave.
function torpPlace(st: State, hh: Household, kept?: Walks): { village: Village; found: boolean } | null {
  if (hh.farmstead === null) return null;
  const f = st.farmsteads[hh.farmstead],
    home = st.villages[f.village],
    walks = kept || walksFrom(st.w, f.house);
  if (homeWhy(st, hh, home, walks) === null) return { village: home, found: false };
  const near = st.villages
    .filter((u) => u !== home && u.farmsteads.some((id) => st.farmsteads[id].household !== null))
    .map((u) => [u, hexSteps(st.w, f.house, u.center)] as const)
    // and a way by land to it, as every move asks (sim/heirs move; Extended checks 19 Dec 2026: populous tiny seed 42, a torp granted
    // in a village over the water, its holder's household founded and none could move in)
    .filter(([u, d]) => d <= TORP.hours * SPEED && byLand(st, home.id, u.id))
    .sort((a, b) => a[1] - b[1] || a[0].id - b[0].id);
  for (const [u] of near)
    if (!newHearthWhy(st, u) && !leaveWhy(st, u, hh) && torpSite(st, u, f.house, false, walks))
      return { village: u, found: false };
  if (!leaveWhy(st, home, hh) && torpSite(st, home, f.house, true, walks)) return { village: home, found: true };
  return null;
}
// ---- a place the head names (Kim, 27 Dec 2026: a new farm site chosen on the map) ----
// A torp's place: its house, its first field's tile, the hours' walk from the home farm; the village it lies in and, on new land (found),
// the home village it is begun from, its own being founded at the move-in.
type TorpPlace = { village: Village; found: boolean; house: number; land: number; hours: number };
// Whether tile h lies far enough from every village's centre for a farm there to found a village (SETTLE.centreApart, as a settler's).
const newLand = (st: State, h: number) =>
  st.villages.every((u) => u.dissolved || hexSteps(st.w, h, u.center) >= SETTLE.centreApart);
// Reads tiles as places for a torp of household hh, one search of the walks for all of them: tile h's place, or why it is none. A tile of
// a village's outland is that village's; wilderness is the nearest village's, or new land where it is far enough from every one. The
// village's wood and its alderman's leave are asked of the village it lies in, of the home village on new land.
function torpReader(st: State, hh: Household): (h: number) => TorpPlace | string {
  if (hh.farmstead === null) return () => 'the household has no farm';
  const w = st.w,
    farm = st.farmsteads[hh.farmstead],
    home = st.villages[farm.village],
    built = builtTiles(st),
    { shut, end: house } = cutTests(w),
    walks = trailReach(w, farm.house, TORP.hours * SPEED),
    lived = st.villages.filter((u) => !u.dissolved && u.farmsteads.some((id) => st.farmsteads[id].household !== null)),
    no = new Map<string, string | null>(), // each village's own refusal, asked once
    refusal = (v: Village, found: boolean) => {
      const k = `${v.id}|${found}`;
      if (!no.has(k)) no.set(k, (found ? null : newHearthWhy(st, v)) || leaveWhy(st, v, hh));
      return no.get(k)!;
    };
  return (h) => {
    const walk = walks.get(h);
    if (walk === undefined) return `it is more than ${TORP.hours} hours' walk from ${farm.name}`;
    if (st.used.has(h) || built.has(h)) return 'the land is in use';
    if (w.river[h] || !clearable(w, h)) return 'no house can stand on such ground';
    const own = st.owner![h],
      found = own === 0 && newLand(st, h),
      v =
        own < 0
          ? st.villages[-own - 1]
          : found
            ? home
            : lived.reduce((a, u) => (hexSteps(w, h, u.center) < hexSteps(w, h, a.center) ? u : a), home),
      vid = found ? null : v.id;
    if (own > 0 || !freeFor(st, h, vid)) return 'the land is held or claimed';
    const why = refusal(v, found);
    if (why) return why;
    if (cutsOff(w, h, shut, house)) return 'a house there would close a way';
    const free = (t: number) =>
        freeFor(st, t, vid) && !st.used.has(t) && !built.has(t) && !w.river[t] && clearable(w, t),
      land = bestField(w, h, free);
    if (land < 0 || roomAt(st, h, (t) => t === land || t === h || built.has(t), vid, true) < FIELDS.room)
      return 'there is too little free farmland round it';
    if (found && woodNear(w, st.used, h, WOOD.least).length < WOOD.least)
      return 'there is too little wood near for a new village';
    return { village: v, found, house: h, land, hours: walk / SPEED };
  };
}
// The place for a torp of household hh on tile h, or why it is none.
const torpAt = (st: State, hh: Household, h: number) => torpReader(st, hh)(h);
// A head's farm for its heir (VB-255; the verb heirFarm, sim/projectmenu, tells it by an event): the alderman's leave told, and the plot
// begun as the household's project at the torp's site.
on('heirFarm', 'sim/torp', (st: State, d) => {
  const hh = st.households[d.by],
    f = st.farmsteads[hh.farmstead!],
    v = st.villages[d.village],
    named = d.site === undefined ? null : torpAt(st, hh, d.site),
    site = named === null || typeof named === 'string' ? torpSite(st, v, f.house, d.found) : named,
    a = agentOf(st, v.id);
  if (!site || a === null) return;
  const where = d.found ? 'on new land' : `in ${v.name}`,
    whom = d.heir === undefined ? '' : ` for ${fullName(st.pawns[d.heir])}`;
  log(
    st,
    `${fullName(st.pawns[a])} gives ${f.name} leave to clear a torp ${where}${whom}, ${site.hours.toFixed(1)} hours out.`,
    { kind: 'plotStarted', pawn: d.heir ?? hh.holder, village: v.id },
  );
  if (!startPlot(st, v, d.heir, d.by, site, d.rung) || !d.found) return;
  const p = Projects.projectsOf(st, 'household', hh.id).find(
    (q) => q.what === 'plot' && q.steps[0].places![0].tile === site.house,
  );
  if (p) p.newLand = v.id;
});
// A torp on new land roofed and moved into (sim/cottage, the event founding): its village is founded at the house, from the village it
// was begun from, by the one who moves in; the house tile becomes its land, and the plot its first farm.
on('founding', 'sim/torp', (st: State, { plot }) => {
  if (plot.newLand === undefined || plot.to === null || plot.to === undefined) return;
  const house = (plot.steps[0].places || []).find((t) => t.kind === 'house');
  if (!house) return;
  const v = newVillage(st, st.villages[plot.newLand], st.pawns[plot.to], house.tile);
  villageAdded(st); // its row of the table of walking hours, at once (VB-286)
  setOwner(st, house.tile, { type: 'village', id: v.id });
  plot.village = v.id;
  delete plot.newLand;
});
VB.counter('torpDays', 'Torp households made to owe their home farm its days, once a year each (sim/torp)');
VB.counter(
  'farmRents',
  "Yearly rents laid on a torp or a village's plot at the reckoning (sim/torp, PRACTICES torpOwes/plotOwes)",
);
// @state village.plots[].home: a torp's home farm (a farmstead id, or null where the household that built it had none), absent until
//   the first reckoning after its roof is on, which reads it from the plot's `by`. village.plots[].carry: the days its household was
//   called to and did not work, still owed (fractional, shrinking to TORP.keep a year), or absent. Both written only here.
// What village v's culture holds a torp or a village's plot owes (sim/customs PRACTICES torpOwes, plotOwes).
function owes(st: State, v: Village, k: 'torpOwes' | 'plotOwes') {
  return Customs.practiceOf(Customs.cultureAt(st, v.id), k);
}
// Each torp of the villages with its household and its home farm's (both living, two households): [its index in its village's
// plots, own, home, village].
function* torps(st: State) {
  for (const v of st.villages)
    for (let i = 0; i < v.plots.length; i++) {
      const p = v.plots[i];
      if (p.home === undefined && (p.by === undefined || p.split)) continue;
      if (p.home === undefined) p.home = st.households[p.by].farmstead; // read once, from the household that built it
      if (p.home === null) continue;
      const own = st.farmsteads[p.farmstead].household,
        home = st.farmsteads[p.home].household;
      if (own === null || home === null || own === home) continue;
      const hh = st.households[home];
      if (hh.dissolved || hh.holder === null || st.households[own].dissolved) continue;
      yield [i, own, home, v] as [number, number, number, Village];
    }
}
// The rent day (the year's reckoning, sim/reckoning, beside the avrads, before any rent is paid): each torp whose culture holds rent
// owes its home farm's household TORP.rent rations, and each farm the village cleared (village.plots' common) whose culture holds rent
// owes the village's store as much: one rent obligation a year, paid and pressed as a tenancy's (sim/paying payDues).
function layFarmRents(st: State) {
  const rent = (debtor: number, creditor: { type: 'household' | 'village'; id: number }) => {
    Obligations.create(st, {
      kind: 'rent',
      debtor: { type: 'household', id: debtor },
      creditor,
      owes: { rations: TORP.rent },
    });
    VB.count.farmRents++;
  };
  for (const [, own, home, v] of torps(st))
    if (owes(st, v, 'torpOwes') === 'rent') rent(own, { type: 'household', id: home });
  for (const v of st.villages) {
    if (v.dissolved || owes(st, v, 'plotOwes') !== 'rent') continue;
    for (const p of v.plots) {
      const own = p.common ? st.farmsteads[p.farmstead].household : null;
      if (own !== null && !st.households[own].dissolved && st.farmsteads[p.farmstead].village === v.id)
        rent(own, { type: 'village', id: v.id });
    }
  }
}
// At the year's reckoning (sim/reckoning): each torp's household owes the household of the farm it stands under (village.plots' home)
// TORP.days days of work to the next autumn, laid by that household's holder through the verb levy (sim/levies: asked season by
// season as a patron's are), where its culture holds days (with leave to commute a day for OUTER.worth x TORP.premium where it holds
// grain); a rent instead is laid by layFarmRents. After a death the home farm's next holder is owed. None where either farm stands
// empty or one household holds both, nor while last year's days are still owed. The whole days of the torp's carry are owed with the
// year's and leave the carry; then what is left of it shrinks to TORP.keep.
const OUTER_DAY = 8, // a levy's day, in work hours (sim/days OUTER.hours), its worth GOODWILL.hour each
  AUTUMN = 2,
  nextAutumn = (t: number) => (Math.floor(t / YEAR) + 1) * YEAR + AUTUMN * SEASON_DAYS * DAY;
function oweTorpDays(st: State) {
  for (const [i, own, home, v] of torps(st)) {
    const p = st.villages[v.id].plots[i],
      form = owes(st, v, 'torpOwes');
    if (form === 'rent') continue;
    if (
      Obligations.due(st, { type: 'household', id: home }, 'creditor', 'days').some(
        (o) => o.source === 'torp' && o.debtor.id === own,
      )
    )
      continue;
    const back = Math.floor(p.carry || 0),
      done = issue(st, {
        actor: st.households[home].holder!,
        verb: 'levy',
        args: {
          debtor: { type: 'household', id: own },
          source: 'torp',
          days: TORP.days + back,
          due: nextAutumn(st.t),
          ...(form === 'grain' ? { terms: { commute: OUTER_DAY * GOODWILL.hour * TORP.premium } } : {}),
        },
        source: 'planner',
      });
    if (done !== true) continue;
    VB.count.torpDays++;
    if (p.carry !== undefined) p.carry = (p.carry - back) * TORP.keep;
  }
}
// A torp's levy ended with days called and not worked (Kim, 5 Dec 2026): they go to its carry, owed on; days never called expire.
Obligations.onLapsed('days', 'sim/torp', (st: State, o) => {
  if (o.source !== 'torp') return;
  const unworked = Math.min(o.asked || 0, Obligations.left(o));
  if (!(unworked > 1e-9)) return;
  for (const v of st.villages)
    for (const p of v.plots)
      if (p.home !== undefined && p.home !== null && st.farmsteads[p.farmstead].household === o.debtor.id) {
        p.carry = (p.carry || 0) + unworked;
        return;
      }
});
export { TORP, torpSite, torpWhy, torpPlace, torpAt, torpReader, newLand, oweTorpDays, layFarmRents };

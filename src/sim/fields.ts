// @sys sim/fields [material]: a field's crop year: sown, growing, ripe, reaped, carried, lost to the frost or left standing; fallow's rest
import type { Field, FieldStage, State, Farmstead, Village, World } from '../types.ts';
import type { Cal } from './rules.ts';
import * as VB from '../vb.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import { HERD, DEER, DAY, SEASON_DAYS, YEAR, YEAR_DAYS, cal } from './rules.ts';
import { CROPS, SOIL, landFactor, soilFactor, warmthOf, ownCourses } from './crops.ts';
import { emit } from './events.ts';
import { next as rnd } from './rng.ts';
import * as M_sim_ownership from './ownership.ts';
import { setOwner } from './ownership.ts';
import { log, atFarm } from './records.ts';
import { cropFactor, ripeBy, frostDayAt, sowSpanAt } from './weather.ts';
import * as Projects from './projects.ts';
import { clearScrub, lapse, wild, SPREAD, LAPSE } from './spread.ts';
import { lossOver, keepToday } from './lying.ts';
import { wearSoil, rested, tilthOf, wetNow } from './soil.ts';
import { troddenShare, clearFoot } from './foot.ts';
import * as M_sim_courses from './courses.ts';
import { nextStep, failed } from './courses.ts';
import { isOpen, TASKS, doneAt, PATCHES, shareSown, patchesUnder } from './landyear.ts';
import { byHand } from './steps.ts';
import * as Land from './land.ts';
// The data of the events this module emits (sim/events), declared beside their emits (a field's type is the subscribers' contract).
declare module './events.ts' {
  interface EventData {
    windowMissed: { farm: Farmstead; field: any; kind: string; why: string };
  }
}
// The farmstead fields this module owns, declared beside their code (the shared record is src/types.ts's Farmstead; TypeScript merges them).
declare module '../types.ts' {
  interface Farmstead {
    fields: Field[];
    left?: any;
  }
}

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/fields', {
  fieldLeft: {}, // a field a household let go, its tile back to the village (VB-768)
  frost: { keep: 'generation', notice: 'farm', skip: 'farm', alert: { level: 'problem', icon: 'cold' } }, // a standing crop lost
  // food or fodder left out spoilt away (stooks, sim/lying's loads; Kim, 20 Dec 2026: by the weather, not the frost)
  spoilt: { keep: 'generation', notice: 'farm', skip: 'farm', alert: { level: 'warning', icon: 'sheaves' } },
});

// A farm's window missed with the task that would have met it still on the board (sim/estimate, VB-476: the head's estimate read against
// the truth): told before the field moves on, while the task stands. A village's common field has no head to have misjudged it.
const missed = (st: State, f: FieldHolder, fd: Field, kind: string, why: string) => {
  if (!isVillage(f)) emit(st, 'windowMissed', { farm: f, field: fd, kind, why });
};
type FieldHolder = Farmstead | Village; // a field's holder: a farm, or a village for its common fields (VB-100)
const SEEDED = Object.keys(CROPS).filter((k) => (CROPS[k].seed ?? 0) > 0);
// The day of the year after crop k's sowing window closes on tile `tile` (the usual field's with none): its own there where the tile is
// colder and it stays open longer, never before the usual field's (a window the frost cuts short, or shuts from the start).
const closed = (k: string, w?: World, tile?: number) =>
  Math.max(CROPS[k].sow[0] * SEASON_DAYS + CROPS[k].sow[2], sowSpanAt(k, w, tile)?.[1] ?? 0) + 1;
// A crop's course whose sowing window closed with its field unsown is a year lost: the field goes on to its next step, so that the farm's
// fields stay staggered. Walked from the usual field's closing to its season's end only; a household planned by hand (the player's)
// keeps its field's crop until it sows it or chooses another, since it sows any day its ground is open (Kim, 19 Dec 2026).
function unsown(st: State, c: Cal) {
  const moved = new Set<Field>(); // gone on today: a next course whose window has closed already is lost with it
  for (const k of SEEDED) {
    const usual = closed(k);
    if (c.doy < usual || c.doy > (CROPS[k].sow[0] + 1) * SEASON_DAYS) continue;
    for (const f of st.farmsteads)
      if (f.household !== null)
        for (const fd of f.fields) {
          if (fd.crop !== k || !isOpen(fd)) continue;
          if (byHand(st, f.household)) {
            if (fd.patches && c.doy === (CROPS[k].sow[0] + 1) * SEASON_DAYS) sownIn(st, fd, c); // what the player has sown grows, the season out
            continue;
          }
          if (ownCourses([fd]) && !fd.patches) continue; // a crop its head laid out waits for its next sowing (sim/courses layCrops)
          const day = closed(k, st.w, fd.tile);
          if (day !== c.doy && !(moved.has(fd) && day < c.doy)) continue;
          if (fd.patches) {
            sownIn(st, fd, c); // the patches sown by the window's end are the crop (Kim, 27 Dec 2026)
            continue;
          }
          missed(st, f, fd, 'plow', `the window for sowing ${k} closed`);
          nextStep(fd);
          moved.add(fd);
          // its hoeing or sowing is taken down at a review today; on the usual day every holder has one (sim/plandays closing)
          if (c.doy !== usual) emit(st, 'planAsks', { household: f.household });
        }
    // a village's common field, sown in part: what is sown is its crop too
    if (c.doy === usual)
      for (const v of st.villages)
        for (const fd of v.commonFields || []) if (fd.crop === k && isOpen(fd) && fd.patches) sownIn(st, fd, c);
  }
}
// @state farmstead.fields[]: crop (a key of CROPS, sim/crops: a crop, or the course fallow, VB-348), stage, sown/reaped days, held sheaves;
// changed only here after seeding, but for its course (rotation, step, crop, turn: sim/courses) and its soil (soil, tilth, tilthAt,
// surplus, surplusYear: sim/soil), each part's owner in src/owners.json (VB-1479); made by sim/newground's broken.
//   trampled: absent, or the times cattle got into the standing crop since it was sown (VB-136; each takes HERD.stray.loss of its yield)
//   hoursOwn, hoursOther (VB-462): absent, or the year's work hours given by the user household's own members and by others
//   used: absent, or the game day of the field's last use (sown, reaped, a fallow course, reclaimed, broken; VB-1527): LAPSE.years
//   after it the field goes back to the land (lapseFields)
//   rest: absent, or a fallow field's rest this year (VB-348): 0.5 once it stood fallow at the summer's start, 1 once tilled; credited
//   to the soil at the year's end, whatever the field bears by then (rye is sown on it in autumn)
//   browsed: absent, or the times roe deer got into it since it was sown (VB-139; each takes DEER.crop.loss of its yield)
//   patches: absent, or while it lies in stubble the PATCHES of it ploughed and sown so far
//   cut: absent, or while it stands ripe how many of its patches are reaped so far, their sheaves in `held`
//   part: absent, or the share of it sown, when hours or seed were short of the whole (partial sowing, Kim, 7 Dec)
// A fallow field (the course, not the stage) is tilled and stays in stubble.
const tilled = (fd: Field) => {
  fd.rest = 1;
};
// A field is ploughed and sown patch by patch (Kim, 27 Dec 2026), a patch one of the PATCHES small hexes of its tile (world/nested): each is
// ploughed and sown together and stays so, whoever goes on with the rest and whenever. `n` more patches of field fd are sown.
const patchesSown = (fd: Field, n: number) => {
  fd.patches = Math.min(PATCHES, (fd.patches ?? 0) + n);
};
// Field fd's sowing is over, all of it or as many patches as there were hours and seed for: it bears in that part.
function sown(fd: Field, c: Cal) {
  if (fd.patches !== undefined && fd.patches < PATCHES) fd.part = shareSown(fd);
  delete fd.patches;
  fd.stage = TASKS.plow.leaves;
  fd.sown = c.day;
  fd.used = c.day;
  delete fd.trampled;
  delete fd.browsed;
}
// The same in the game: ploughed and sown, the field has no way left in it (sim/foot TRAMPLE).
function sownIn(st: Pick<State, 'w'>, fd: Field, c: Cal) {
  clearFoot(st.w, fd.tile);
  sown(fd, c);
}
// farmstead.fields[] also has hoursOwn (VB-462): the year's work hours given by its user household's own members, and
// hoursOther: those given by others (owed days, later the hired: VB-319); absent until the first; zeroed after the class is reckoned (VB-318).
//   Written only here, as work is reckoned (sim/agents).
// `own` null: the year is reckoned (sim/class, at its village's meeting: VB-318) and both hours are cleared.
const book = (fd: Field, own: boolean | null, dt: number) => {
  if (own === null) {
    delete fd.hoursOwn;
    delete fd.hoursOther;
    return;
  }
  const k = own ? 'hoursOwn' : 'hoursOther';
  fd[k] = (fd[k] || 0) + dt;
};
// Cattle got into the standing crop (sim/byre, VB-136), or roe deer (`deer`; sim/deer, VB-139).
const trample = (fd: Field, deer = false) => {
  if (deer) fd.browsed = (fd.browsed || 0) + 1;
  else fd.trampled = (fd.trampled || 0) + 1;
};
// What the crop on field fd stands at, factor by factor: [key, factor], each multiplying the crop's yield. The one list of them, summed up
// by standing and laid out by the field's panel (page/ui2place fieldReckoning), so that a factor added here reaches both.
// `weather` is the seasons as they have come so far, those not come yet as normal ones (sim/weather).
function yieldParts(st: State, fd: Field): [string, number][] {
  const C = fd.crop;
  return [
    ['fertility', landFactor(C, fd.inherent, 0)], // the crop's answer to rich land (sim/crops)
    ['wetness', landFactor(C, 1, wetNow(st, fd))], // and to wet ground
    ['warmth', warmthOf(st.w, fd.tile)], // and to the warmth of the tile's summers (Kim, 19 Dec 2026)
    ['soil', soilFactor(C, fd.nutrients)], // wheat answers more to the dung (sim/crops)
    ['again', fd.bore === C && fd.stage !== 'stooks' ? 1 - SOIL.again : 1], // the same crop again on its own stubble
    ['tilth', 1 + tilthOf(st, fd)],
    ['weather', cropFactor(st, C)],
    ['trampled', (1 - HERD.stray.loss) ** (fd.trampled || 0)],
    ['browsed', (1 - DEER.crop.loss) ** (fd.browsed || 0)],
    ['trodden', 1 - troddenShare(st.w, fd.tile)], // its small hexes walked bare (sim/foot TRAMPLE)
    ['part', fd.part ?? 1], // a field sown in part yields in part (Kim, 7 Dec)
  ];
}
// The crop as it stands on field fd, in rations (VB-475): what the field would give at reaping but for the reaping's own draw: its
// crop's yield by every factor of yieldParts. Read by the reaping's hours (sim/fieldwork), by the reaping and by the Yield overlay.
const standing = (st: State, fd: Field) => yieldParts(st, fd).reduce((n, [, x]) => n * x, CROPS[fd.crop].yield ?? NaN);
// A ripe field is reaped patch by patch (Kim, 27 Dec 2026), as it was sown: `n` more patches of field fd are cut, and what stood on them, as
// the crop stands now, is bound in sheaves there. Nothing that comes to the standing crop after (cattle, deer, the frost) takes from them.
function patchesReaped(st: State, fd: Field, n: number) {
  const all = patchesUnder(fd),
    more = Math.min(n, all - (fd.cut ?? 0));
  if (!(more > 0)) return;
  fd.held = (fd.cut ? fd.held : 0) + (standing(st, fd) * more) / all;
  fd.cut = (fd.cut ?? 0) + more;
}
// The reaping of field fd is over: what is cut lies in stooks (what is not is lost), its strays' and deer's marks gone.
function toStooks(st: State, fd: Field, c: Cal) {
  fd.held = Math.round(fd.held * (0.9 + rnd(st.rng.fields) * 0.2));
  fd.stage = TASKS.reap.leaves;
  fd.reaped = c.day;
  fd.used = c.day;
  delete fd.cut;
  delete fd.trampled;
  delete fd.browsed;
  delete fd.home;
  wearSoil(fd); // the crop takes from the soil (VB-137)
  fd.bore = fd.crop;
}
// A reaping ends on a field still ripe; one whose crop was lost meanwhile, to the frost or left standing (fieldsFrost, lostRipe: in
// stubble, gone on to its next course), is reaped of nothing (VB-356: a lost crop was reaped all the same, and a next course of fallow
// gave a NaN load).
function reaped(st: State, fd: Field, c: Cal) {
  if (!doneAt('reap', fd)) return;
  patchesReaped(st, fd, PATCHES);
  toStooks(st, fd, c);
}
// Partial reaping (Kim, 8 Dec): a field whose crop is lost (the frost, left standing) keeps the patches reaped: they lie in stooks, the rest
// lost. True when it did; false when nothing was reaped yet (the crop is lost whole). The reaping's hands finish its hours on a field no
// longer ripe, as with a crop lost.
function partReaped(st: State, f: FieldHolder, fd: Field, c: Cal) {
  if (fd.stage !== 'ripe' || !fd.cut) return false;
  toStooks(st, fd, c);
  log(st, `Part of the ${fd.crop} at ${placeName(f)} was reaped before it was lost.`, { kind: 'frost', ...placeOf(f) });
  return true;
}
// ---- a crop's end (the land year) ----
// The crop on field fd ends, carried in, lost (to the frost, left standing too long, rotted in stooks; its holder's failed crop, sim/courses
// failed, is booked before) or left with its farm (`next` false): the field lies in stubble with nothing on it, its strays' and deer's
// marks gone, and goes on to its next course unless left (VB-350).
function cropEnds(fd: Field, next = true) {
  fd.stage = 'stubble';
  delete fd.part;
  delete fd.patches;
  delete fd.cut;
  fd.sown = null;
  fd.held = 0;
  delete fd.trampled;
  delete fd.browsed;
  if (next) nextStep(fd);
}
// A load of at most `cap` rations is taken from the stooks (VB-335); the field is hauled when the last is gone.
function carried(fd: Field, cap: number) {
  const n = Math.min(cap, fd.held);
  fd.held -= n;
  if (fd.held <= 0) cropEnds(fd); // the crop is in
  return n;
}
// A load set down by a carrier released at the field (VB-581) lies with the stooks still there for the next hand.
function laidDown(fd: Field, n: number) {
  fd.held += n;
}
// A load of field fd's harvest is home (`home`), of the harvest reaped on day `reapedOn` (its last without one). True for the first of its
// latest harvest, whose seed is taken off the year's yield (sim/yields); a pile of an earlier harvest leaves the field as it is.
function cameHome(fd: Field, reapedOn: number | null | undefined = fd.reaped) {
  if (reapedOn !== fd.reaped || fd.home) return false;
  fd.home = true;
  return true;
}
function reclaimed(st: State, fd: Field) {
  clearScrub(st, fd.tile); // the forest's scrub on it is cleared with the grass (VB-091)
  fd.used = Math.floor(st.t / DAY);
  if (doneAt('reclaim', fd)) fd.stage = TASKS.reclaim.leaves; // its picture follows the stage (page/animate)
}
function abandoned(f: Farmstead) {
  for (const fd of f.fields) cropEnds(fd, false);
}
// @state farmstead.left (VB-768): absent, or {gone (fields the farm has let go, ever), year (the game year of the last), inYear (let go in
//   that year, at most FIELDS.letGo)}; a new field's id is the farm's fields made so far, fields.length + gone, so no id is used again
// @notstock farmstead.left: land, buildings and their records (fields, meadows, a site's timber)
// A field let go (the head's verb letField, sim/plans; VB-768): it leaves the farm's list and its tile passes back to the village, in
// stubble or fallow as it lay: developed ground, outland any household of the village may take in again (sim/territory's freeFor). Only
// an idle field is let go (the verb checks it: no crop, no sheaves, no job on it), so no work and no store is touched.
function letGo(st: State, f: Farmstead, fd: Field, c: Cal) {
  if (!leaveField(st, f, fd, c, 'let go')) return;
  lapse(st, fd.tile, fd.used); // developed ground until LAPSE.years years from its last use, then its terrain again (sim/spread, VB-1527)
  log(st, `${f.name} lets a field go: its household no longer needs its grain.`, { kind: 'fieldLeft', ...atFarm(f) });
}
// An idle field fd leaves farm f, its tile its village's and in nobody's use, as it lay: false when it is not the farm's.
function leaveField(st: State, f: Farmstead, fd: Field, c: Cal, why: string) {
  const i = f.fields.indexOf(fd);
  if (i < 0) return false;
  f.fields.splice(i, 1);
  M_sim_courses.fieldsGone(f);
  const L = f.left || (f.left = { gone: 0, year: c.year, inYear: 0 });
  if (L.year !== c.year) L.inYear = 0;
  L.gone++;
  L.year = c.year;
  L.inYear++;
  Land.release(st, fd.tile);
  M_sim_ownership.end(st, fd.tile, why); // a title over it (split off, let) ends with the field (VB-2118)
  setOwner(st, fd.tile, { type: 'village', id: f.village });
  st.farmDirty.add(f.id);
  st.biomeDirty.add(fd.tile);
  return true;
}
// Field fd of farm `from` becomes farm f's (VB-034: an heir's field, as its house stands; sim/heirland settle): it leaves the list of the
// farm it was split from, whose ids it does not give again (`left`, as a field let go), and is f's last, its id the next of f's; the
// loads of its harvest brought home were the old household's. Work on it was stopped by the caller.
function passField(st: State, fromId: number, fd: Field, toId: number, c: Cal) {
  const f = st.farmsteads[fromId],
    g = st.farmsteads[toId],
    i = f.fields.indexOf(fd);
  if (i < 0) return;
  f.fields.splice(i, 1);
  M_sim_courses.fieldsGone(f);
  const L = f.left || (f.left = { gone: 0, year: c.year, inYear: 0 });
  L.gone++;
  delete fd.home;
  fd.id = g.fields.length + ((g.left && g.left.gone) || 0);
  g.fields.push(fd);
  M_sim_courses.joinField(g, fd); // it takes the rotation of the farm it joins (VB-350)
  st.farmDirty.add(f.id);
  st.farmDirty.add(g.id);
}
VB.counter(
  'fieldLapse',
  "Fields weighed for their years unused on the year's last day (sim/fields' lapseFields; VB-1527)",
);
// A field unused goes back to the land, whatever farm it lies on (Kim, 23 Nov: reverting is a natural property of the ground, not tied
// to a pawn or a household; VB-1527): on the year's last day, a field of any farm, held or empty, whose last use (fd.used: sown, reaped,
// a fallow course, reclaimed, broken) is LAPSE.years back (2 years for all: Kim, 27 Dec 2026), that bears no crop and no sheaves and has
// no task on it, leaves the farm's
// list and is wild ground of its terrain at once (sim/spread's wild). A field with no use recorded (laid out, or an older save's) counts
// from the day its farm emptied, or from today. A farm under restoration keeps its fields (a claimant is reclaiming them).
function lapseFields(st: State, c: Cal) {
  const day = Math.floor(st.t / DAY);
  for (const f of st.farmsteads) {
    if (!f.fields.length || Projects.onFarm(st, f.id)) continue;
    const jobs = f.household === null ? null : st.jobsBy.get(`household:${f.household}`);
    let n = 0;
    for (const fd of [...f.fields]) {
      VB.count.fieldLapse++;
      if (fd.used === undefined)
        fd.used = f.household === null && typeof f.emptySince === 'number' ? Math.floor(f.emptySince / DAY) : day;
      if (day - fd.used < LAPSE.years * YEAR_DAYS || !LIES.has(fd.stage) || fd.held > 0) continue;
      if (jobs && [...jobs].some((j) => j.field === fd)) continue;
      f.fields.splice(f.fields.indexOf(fd), 1);
      M_sim_courses.fieldsGone(f);
      const L = f.left || (f.left = { gone: 0, year: c.year, inYear: 0 });
      L.gone++; // its id is not used again (VB-768)
      Land.release(st, fd.tile);
      M_sim_ownership.end(st, fd.tile, 'gone back to the land'); // its title ends with the field (VB-2118)
      setOwner(st, fd.tile, { type: 'village', id: f.village });
      wild(st, fd.tile);
      n++;
    }
    if (!n) continue;
    st.farmDirty.add(f.id);
    log(
      st,
      `${n === 1 ? 'A field' : `${n} fields`} of ${f.name}, unused ${LAPSE.years} years, ${n === 1 ? 'has' : 'have'} gone back to the land.`,
      {
        kind: 'fieldLeft',
        ...atFarm(f),
      },
    );
  }
}
const LIES = new Set(['stubble', 'fallow', 'scrub']);
// A ripe field still standing on its crop's `lost` day is lost (rye by the autumn's first day; VB-348).
function lostRipe(st: State, f: FieldHolder, fd: Field, c: Cal) {
  const L = CROPS[fd.crop].lost;
  if (!L || fd.stage !== 'ripe' || c.season !== L[0] || c.sday !== L[1]) return;
  if (partReaped(st, f, fd, c)) return;
  missed(st, f, fd, 'reap', `the ${fd.crop} was lost, left standing too long`);
  failed(st, f, fd);
  cropEnds(fd);
  log(st, `A crop at ${placeName(f)} was lost, left standing too long.`, { kind: 'frost', ...placeOf(f) });
}
// A field's holder as its log line names it: a farm, or a village for its common fields (VB-100).
const isVillage = (x: FieldHolder): x is Village => 'center' in x;
const placeName = (x: FieldHolder) => (isVillage(x) ? `the common field of ${x.name}` : x.name);
const placeOf = (x: FieldHolder) => (isVillage(x) ? { village: x.id } : atFarm(x));
// The fields being worked: each occupied farm's, then each village's common fields (VB-100), as fn(holder, field).
function eachWorked(st: State, fn: (holder: FieldHolder, fd: Field) => void) {
  for (const f of st.farmsteads) if (f.household !== null) for (const fd of f.fields) fn(f, fd);
  for (const v of st.villages) if (v.commonFields) for (const fd of v.commonFields) fn(v, fd);
}
// Fallow's rest (VB-348): marked on the summer's first day on each fallow field of an occupied farm (tilled since: 1), credited on the
// year's last day: CROPS.fallow.mend times the mark, to at most SOIL.start (a field manured above it keeps its soil).
// A fallow course whose field stood the summer (its rest marked) ends on the autumn's first day, and the field goes on to its next step:
// in three courses, rye sown that autumn (VB-350).
function rest(st: State, c: Cal) {
  const summer = c.season === 1 && c.sday === 0,
    autumn = c.season === 2 && c.sday === 0,
    end = c.season === 3 && c.sday === SEASON_DAYS - 1;
  if (!summer && !end && !autumn) return;
  for (const f of st.farmsteads)
    for (const fd of f.fields) {
      if (summer && f.household !== null && CROPS[fd.crop].fallow && fd.rest === undefined) {
        fd.rest = 0.5;
        fd.used = c.day; // a fallow course is the field's use that year
      }
      if (autumn && CROPS[fd.crop].fallow && fd.rest !== undefined) {
        // its tilling, if not done, ends with it: gone on with, it would sow the next course, barley in autumn (two courses)
        emit(st, 'fieldPassing', { field: fd });
        nextStep(fd);
      }
      if (end && fd.rest !== undefined) {
        rested(fd);
        delete fd.rest;
        delete fd.bore; // a fallow year breaks a run of one crop
      }
    }
}
// Daily crop rules, after routes and before buildings and fences decay. No random draws.
function fieldsDay(st: State, c: Cal) {
  const E = st.ECON;
  const day = Math.floor(st.t / DAY);
  eachWorked(st, (f: FieldHolder, fd: Field) => {
    if (fd.sown === null || fd.stage === 'stooks') return;
    const g = day - fd.sown;
    // ripe by the degree-days of its tile since its sowing (sim/weather GROW)
    if (ripeBy(st, fd, day)) fd.stage = 'ripe';
    else if (g >= 3 && fd.stage === 'sown') fd.stage = 'growing';
    lostRipe(st, f, fd, c);
  });
  rest(st, c);
  unsown(st, c);
  if (c.season === 3 && c.sday === SEASON_DAYS - 1) lapseFields(st, c);
  // Untended fields go to grass, unless a claimant is restoring the farm; a field the forest has grown into is scrub (sim/spread, VB-091).
  for (const f of st.farmsteads)
    if (f.household === null && !Projects.onFarm(st, f.id)) {
      const yrs = (st.t - Number(f.emptySince)) / YEAR;
      for (const fd of f.fields) {
        const w = st.w,
          scrub = w.treesMax[fd.tile] > 0 && w.trees[fd.tile] >= SPREAD.scrub * w.treesMax[fd.tile];
        const want = scrub ? 'scrub' : yrs > 1 || fd.stage === 'scrub' ? 'fallow' : fd.stage;
        fd.stage = want;
      }
    }
}
// The autumn frost, on each field's tile's frost day (sim/weather frostDayAt; sim/clock, CALENDAR: fieldsFrost, after fieldsDay): a crop still
// standing is lost; a winter crop (rye) standing green is not (VB-348). Stooks are not lost at once: they wear a share a day from
// today (stooksDecay, VB-2001).
function fieldsFrost(st: State, c?: Cal) {
  const lost = new Map(); // one line a holder, not one a field: holder -> {stage: count}
  eachWorked(st, (f: FieldHolder, fd: Field) => {
    // run by the clock each autumn day: a field on the day its own tile's frost falls (sim/weather frostDayAt); with no day, every field
    if (c && c.sday !== frostDayAt(st, fd.tile)) return;
    if (CROPS[fd.crop].winter && fd.stage === 'growing') return;
    if (fd.stage === 'ripe' && partReaped(st, f, fd, cal(st.t))) return;
    if (['ripe', 'growing'].includes(fd.stage)) {
      const k = fd.crop + ' ' + (STOOD[fd.stage] || fd.stage);
      if (fd.stage === 'ripe') missed(st, f, fd, 'reap', `frost took the ${fd.crop}`);
      if (!lost.has(f)) lost.set(f, new Map());
      lost.get(f).set(k, (lost.get(f).get(k) || 0) + 1);
      failed(st, f, fd);
      cropEnds(fd);
    }
  });
  for (const [f, m] of lost) {
    const what = [...m].map(([k]) => k.split(' ')),
      crops = [...new Set(what.map((w) => w[0]))],
      stood = [...new Set(what.map((w) => w.slice(1).join(' ')))];
    log(st, `Frost took the ${crops.join(' and ')} at ${placeName(f)}, ${stood.join(' and ')}.`, {
      kind: 'frost',
      ...placeOf(f),
    });
  }
}
const STOOD: Partial<Record<FieldStage, string>> = { ripe: 'ripe and not yet reaped', growing: 'still growing' };
VB.counter(
  'outDecay',
  'Worked fields and meadows read for stooks and mown hay lying out, each day (sim/fields ' +
    'stooksDecay, sim/meadows hayDecay; VB-2001)',
);
// Stooks spoil (VB-2001; design.md, Goods and the farming year, Risk; Kim, 27 Nov; Kim 20 Dec 2026: by wet and warmth, not the frost):
// each game day (sim/clock), the sheaves standing in a worked field's stooks lose the day's share on its tile (sim/lying keepToday), by
// sim/lying's lossOver as a load lying out does, booked to the field's holder as that load's loss is (the event lyingSpoilt, grain
// in rations); worn under LYING.quantum, what
// is left is lost, the field goes on to its next course, and it is told. `days` over one: so many days at once (a test).
function stooksDecay(st: State, days = 1) {
  const gone = new Map(); // holder -> [crop]
  eachWorked(st, (f: FieldHolder, fd: Field) => {
    VB.count.outDecay++;
    if (fd.stage !== 'stooks' || !(fd.held > 0)) return;
    const n = lossOver(fd.held, keepToday(st, fd.tile, days));
    if (!(n > 0)) return;
    const owner = isVillage(f) ? { type: 'village', id: f.id } : { type: 'household', id: f.household };
    emit(st, 'lyingSpoilt', { owner, good: 'grain', n });
    if (n < fd.held - 1e-9) {
      fd.held -= n;
      return;
    }
    if (!gone.has(f)) gone.set(f, new Set());
    gone.get(f).add(fd.crop);
    if (!fd.home) fd.home = false; // none of it came home
    failed(st, f, fd);
    cropEnds(fd);
  });
  for (const [f, crops] of gone)
    log(st, `The ${[...crops].join(' and ')} left in stooks at ${placeName(f)} has spoilt.`, {
      kind: 'spoilt',
      ...placeOf(f),
    });
}
export {
  patchesSown,
  passField,
  leaveField,
  book,
  tilled,
  sown,
  sownIn,
  trample,
  patchesReaped,
  reaped,
  yieldParts,
  standing,
  carried,
  laidDown,
  cameHome,
  reclaimed,
  abandoned,
  letGo,
  lapseFields,
  fieldsDay,
  fieldsFrost,
  stooksDecay,
};

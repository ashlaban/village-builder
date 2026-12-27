// @sys sim/fieldwork [material]: the job kinds of a farm's fields and their goals (plant, harvest; VB-1777): hoeing, sowing, reaping,
import type { Goal, MethodView } from './methods.ts';
import * as Hand from './hand.ts';
import * as Carts from './carts.ts';
import type { GoalKind, JobKind } from './kinds.ts';
import type { Farmstead, Field, Household, Job, State, Agent, Village, PawnTask } from '../types.ts';
import type { Post } from './kinds.ts';
import type { Cal } from './rules.ts';
import { onTile } from '../world/grid.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import { WORK, SEASON_DAYS, TRAVEL, DAY, YEAR, YEAR_DAYS, SHOWN_DOY, FIELDS, cal } from './rules.ts';
import * as M_sim_methods from './methods.ts';
import * as Methods from './methods.ts';
import { CROPS, ROTATIONS } from './crops.ts';
import { emit } from './events.ts';
import { taskAt, byHand } from './steps.ts';
import { heldFarms } from './ownership.ts';
import { log, atFarm } from './records.ts';
import { sowOpen, frostExpected, frostExpectedAt, ripeExpected, groundOpen } from './weather.ts';
import { onProject, landProject } from './projects.ts';
import { workStake } from './claims.ts';
import { scrubHours, SPREAD } from './spread.ts';
import * as M_sim_lying from './lying.ts';
import * as Stores from './stores.ts';
import * as M_sim_facilityrecords from './facilityrecords.ts';
import * as M_sim_hunger from './hunger.ts';
import * as M_sim_pot from './pot.ts';
import { courseFor } from './rotations.ts';
import { fieldsWorkable, fieldsSown, fieldProject } from './fieldplans.ts';
import { manureWanted, manureDone } from './soil.ts';
import { finishClear, finishBreak } from './newground.ts';
import {
  patchesSown,
  tilled,
  sown,
  patchesReaped,
  reaped,
  standing,
  carried,
  laidDown,
  binned,
  reclaimed,
} from './fields.ts';
import { isOpen, underCrop, TASKS, doneAt, PATCHES, shareSown, patchesUnder, shareUncut } from './landyear.ts';
import { sowSpan, hoursOf } from './windows.ts';
import { doneOf } from './progress.ts';
import * as Value from './value.ts';
import { kind, jobs, goals } from './tasks.ts';
// The data of the events this module emits (sim/events), declared beside their emits (a field's type is the subscribers' contract).
declare module './events.ts' {
  interface EventData {
    seedSown: { hh: Household; n: number }; // a household's own field (a village's common is never on loan)
    sheavesIn: { hh: Household; field: any; n: number };
  }
}
//   bringing in, threshing, carting manure, clearing
// an overgrown field, and the two steps that make a new one (clear, break); each ends in one of sim/fields' transitions (or sim/newground's, sim/soil's)
// VB-418: the fields' domain in two modules: sim/fields is the field's state and its year, this the work a household does on it. It writes
// no field itself. sim/kinds joins KINDS into the registry, where a kind's fields are described; for a common field sim/commons wraps
// the three kinds whose end is the village's (haul, clear, break).

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/fieldwork', {
  harvest: { keep: 'generation' },
});

const rowAngle = (j: Job) => (j.farm ? j.farm.rowAngle : 0);
// Several hands on one field start on different rows: the nth worker on row -12 + 6n, five rows across the tile.
const firstRow = (j: Job, a: Agent) => -12 + 6 * (Math.max(0, j.claims.indexOf(a.id)) % 5);
// The start of the pawn's first row on a field tile.
function onField(st: State, a: Agent, j: Job) {
  const w = st.w,
    th = rowAngle(j),
    row = firstRow(j, a);
  return [w.hx[j.site] - Math.cos(th) * 13 - Math.sin(th) * row, w.hy[j.site] - Math.sin(th) * 13 + Math.cos(th) * row];
}
const RECLAIM: Record<string, number> = { fallow: 10, scrub: 20 }; // hours to clear a field gone to grass or to scrub (Kim, 30 Oct)
// A field the forest has grown into at half cover or more is felled and grubbed besides (sim/spread, VB-091).
const reclaimHours = (st: State, fd: Field) => {
  const h = scrubHours(st, fd.tile);
  return RECLAIM[fd.stage] + (h > SPREAD.scrubHours ? h : 0);
};
// The sowing window of a field's crop, when it is hoed and sown (the row's `sow`: [season, first day, last day]), and in spring not
// before the year's thaw (sim/weather, VB-354).
// Whether field fd may be hoed and sown on c: in its crop's window on its tile; for a household planned by hand (the player's, sim/steps
// byHand), any day its ground is open (Kim, 19 Dec 2026: the player sows any day, warned when too late, not refused; the heads keep to
// the windows). A fallow's tilling keeps its window.
const sowing = (st: State, fd: Field, c: Cal, hh?: Household | null) =>
  hh && byHand(st, hh.id) && !CROPS[fd.crop].fallow ? groundOpen(st, fd.tile, c) : sowOpen(st, fd.crop, c, fd.tile);
// The hours of a stage are the crop's row (CROPS, sim/crops): the kinds hold barley's, and a field's job carries its crop's where they
// differ (fallow's tilling; VB-348), so a barley field's job is as it was.
const HOURS = CROPS.barley.hours;
const fieldKey = (f: Farmstead, fd: Field) => `f${f.id}.${fd.id}`;
const fieldJob = (f: Farmstead, fd: Field, k: keyof typeof HOURS) => {
  const h = CROPS[fd.crop].hours[k];
  return h === undefined || h === HOURS[k] ? { field: fd, farm: f } : { field: fd, farm: f, hours: h };
};
// ---- the crop's size (VB-475; Kim, 15 Nov: the time taken has causes the world can show) ----
// Reaping and threshing take the crop's hours (CROPS hours, else the kind's) times the crop over a normal crop, within SIZE.range: a
// normal crop is the crop's yield (CROPS yield) times SIZE.normal, what a field of middling fertility, soil and tilth gives in an
// ordinary year. The carrying goes by loads already (haul).
const SIZE = Object.freeze({ normal: 1, range: Object.freeze([0.5, 1.5]) });
const sized = (crop: string, k: keyof typeof HOURS, n: number) =>
  Math.round(
    (CROPS[crop].hours[k] ?? HOURS[k]) *
      Math.min(SIZE.range[1], Math.max(SIZE.range[0], n / ((CROPS[crop].yield ?? NaN) * SIZE.normal))) *
      1,
  ) / 1;
// The hours a whole field of crop k takes to plough and sow, patch by patch (Kim, 27 Dec 2026).
const plantHours = (k: string) => (CROPS[k].hours.plow ?? HOURS.plow) + (CROPS[k].hours.sow ?? 0);
// the ploughing and sowing of field fd's patches not yet sown, as many as the seed in sight covers (partial sowing, Kim, 7 Dec): `patches`,
// the count sown when this job is done
const plowJob = (st: State, hh: Household, f: Farmstead, fd: Field) => {
  if (CROPS[fd.crop].fallow) return fieldJob(f, fd, 'plow');
  const to = Math.round(PATCHES * Math.min(1, shareSown(fd) + seedInSight(st, hh, fd, homeOf(st, hh, f)))),
    n = to - (fd.patches ?? 0);
  return { field: fd, farm: f, patches: to, hours: Math.round((plantHours(fd.crop) * n * 10) / PATCHES) / 10 };
};
// the reaping of field fd's patches not yet reaped (`patches`), its hours by the crop standing on them
const reapJob = (st: State, f: Farmstead, fd: Field) => {
  const left = (fd.part ?? 1) * shareUncut(fd),
    hours = sized(fd.crop, 'reap', standing(st, fd) / (fd.part ?? 1)) * left;
  return { field: fd, farm: f, patches: patchesUnder(fd) - (fd.cut ?? 0), hours: Math.round(hours * 10) / 10 };
};
// The patches of its field reaped once job j, its reaping, is done to `share`: those reaped before it was posted, and its own.
function cutAt(j: Job, share: number) {
  const all = patchesUnder(j.field);
  return all - Math.ceil((j.patches ?? all) * (1 - Math.min(1, share)) - 1e-6);
}
// the threshing of the sheaves first in household hh's barn (one field's crop), its hours by what they hold
const threshJob = (hh: Household, f: Farmstead) => ({
  farm: f,
  hours: sized(hh.sheafCrops?.[0] || 'barley', 'thresh', hh.unthreshed[0] || 0),
});
// Why household hh cannot plough and sow field fd of farm f today (a common field's: its village both), or null (VB-348): the course is
// not sown, the window is shut (or the thaw not come, VB-354), the field is not in stubble, or too little seed of the crop is in sight.
function sowWhy(st: State, hh: Household, fd: Field, c: Cal, f: Farmstead) {
  const seed = CROPS[fd.crop].seed ?? 0;
  if (!(seed > 0)) return `a field in ${fd.crop} is not sown`;
  if (!sowing(st, fd, c, hh)) return `${fd.crop} is not sown in this season, or the ground is not thawed`;
  if (!doneAt('plow', fd)) return 'the field is not in stubble';
  if (seedInSight(st, hh, fd, homeOf(st, hh, f)) > 0) return null;
  const least = Math.ceil((PART.least * seed) / PART.sack) * PART.sack;
  return `no seed for the field: it takes at least ${least} rations of ${fd.crop} beside the seed of the fields before it`;
}
// The farm household hh works from: its own, or field fd's farm f where it has none of its own here.
const homeOf = (st: State, hh: Household, f: Farmstead) =>
  hh.farmstead === null || hh.farmstead === undefined ? f : st.farmsteads[hh.farmstead];
// Whether household hh's hands can take on field fd (VB-1186): a household hoes and sows no more fields than its hands can till, its plan's
// targets.workable (FIELDS.perHand a working adult and more for a team, sim/fields; at least one field, as fieldsWanted), so that what it
// sows it can reap before the frost, less those its other sources of food free (sim/fieldplans fieldsSown); the rest lie in stubble this
// year. Counted are its fields of the same harvest under a crop or begun, with those ahead of fd in its farms' order in stubble in the
// window: the first are worked, and a field begun is worked on. A winter crop sown in autumn is next year's harvest, so it counts only
// the winter crop's fields; a spring crop counts the winter crop growing since the autumn. A household's fields are few (its hands' share
// and the fallow), so the walk is short.
function underHands(st: State, hh: Household, fd: Field, c: Cal, home: Household | Farmstead) {
  if (home === hh) return true; // a common field, the village's own (sim/commons passes the village as both): it sows by its own rule
  if (!('fields' in home)) throw new Error(`underHands: home ${home.id} is a household, not a farm`);
  const cap = fieldsSown(st, hh),
    winter = !!CROPS[fd.crop].winter,
    begun = (x: Field) => x.stage === 'sown' || x.stage === 'growing' || !!x.patches;
  if (begun(fd)) return true;
  let n = 0,
    ahead = true;
  for (const g of [home, ...heldFarms(st, hh.id)])
    for (const x of g.fields) {
      if (x === fd) {
        ahead = false;
        continue;
      }
      const C = CROPS[x.crop];
      if (C.fallow || (winter && !C.winter)) continue;
      if (begun(x) || (ahead && x.stage === 'stubble' && sowing(st, x, c, hh))) n++;
      if (n >= cap) return false;
    }
  return true;
}
// The hands' cap is the head's estimate for the fields it chooses itself, no hard rule (Kim, 11 Dec 2026: the player and a head are free
// to overreach): a field a plan's task carries through (plant, by a member's plan) is hoed and sown whatever the cap. The playtest of
// 10 Dec: a second field cleared and broken by the player's Plant was held by "the household's hands till 1 field" and never sown.
const handsAllow = (st: State, hh: Household, fd: Field, c: Cal, f: Farmstead) =>
  underHands(st, hh, fd, c, homeOf(st, hh, f)) || taskAt(st, hh.id, 'plant', fd.tile) !== null;
// Whether household hh reckons the plant job of field fd, its hoeing and its sowing, done by the end of the crop's sowing window
// (VB-2121; Kim, 2 Dec: a job whose end lies outside its window is not begun): the job's hours (CROPS hours) over the household's
// hands (fieldsWorkable at one field a hand: its working adults, and a team's) against the work hours left in the window. Weighed in
// the window's last PLANT_DAYS days only; the norm's hours, not yet the head's estimate (sim/estimate, a layer above this one).
const PLANT_DAYS = 3;
function plantFits(st: State, hh: Household, fd: Field, home: Household | Farmstead) {
  if (home === hh) return true; // a common field, the village's own (sim/commons passes the village as both): its own rule
  if (fd.patches) return true; // begun: what is sown by the window's end is kept, and grows
  if (byHand(st, hh.id)) return true; // the player sows when it chooses (warned when too late)
  const win = sowWindow(st, fd.crop, fd.tile);
  if (!win || win.next || win.close - st.t > PLANT_DAYS * DAY) return true;
  let left = 0;
  for (let d = Math.floor(st.t / DAY) * DAY; d < win.close; d += DAY)
    left += Math.max(0, Math.min(d + WORK[1], win.close) - Math.max(d + WORK[0], st.t));
  const hands = Math.max(1, fieldsWorkable(st, hh, 1));
  return plantHours(fd.crop) / hands <= left;
}
// Whether household hh has the seed in sight for field fd (Kim, 7 Dec: a plant job is not begun whose sowing has no seed): it holds
// a field's seed of fd's crop for fd and for each of its fields of that crop being sown ahead of it. A seed loan lent is held as
// grain (sim/loans seedLent), so it counts; a loan asked and not yet fetched does not, and the field waits for it. A fallow course has no
// seed, and a common field sows by its village's rule.
// Partial sowing (Kim, 7 Dec: a field may be sown with part of its seed, yielding in proportion): the share of fd the seed in sight
// covers, in whole sacks (PART.sack) and at least PART.least of a field, else 0; 1 for a fallow course or a common field.
const PART = Object.freeze({ sack: 10, least: 0.2 });
function seedInSight(st: State, hh: Household, fd: Field, home: Household | Farmstead) {
  const seed = CROPS[fd.crop].seed ?? 0;
  if (home === hh || !(seed > 0) || !('fields' in home)) return 1;
  // less the seed of the fields ahead of fd in its farms' order whose hoeing is posted (so that fields hoed side by side do not count the
  // same seed twice; the first in order have it)
  let held = Stores.grainOf(hh, fd.crop),
    ahead = true;
  for (const g of [home, ...heldFarms(st, hh.id)])
    for (const x of g.fields) {
      if (x === fd) {
        ahead = false;
        continue;
      }
      if (x.crop !== fd.crop) continue;
      if (ahead && x.stage === 'stubble') {
        const j = st.jobs.get('plow:' + fieldKey(g, x));
        if (j && j.live) held -= (seed * Math.max(0, (j.patches ?? PATCHES) - (x.patches ?? 0))) / PATCHES;
      }
    }
  const done = shareSown(fd),
    part = Math.min(1 - done, (Math.floor(Math.max(0, held) / PART.sack + 1e-9) * PART.sack) / seed);
  return done + part >= PART.least - 1e-9 ? part : 0;
}
// The patches of its field sown once job j, its ploughing and sowing, is done to `share`: those sown before it was posted, and its own.
function patchesAt(j: Job, share: number) {
  const own = Math.max(1, Math.round(((j.hours ?? KINDS.plow.hours) * PATCHES) / plantHours(j.field.crop)));
  return (j.patches ?? PATCHES) - Math.ceil(own * (1 - Math.min(1, share)) - 1e-6);
}
// Job j, the ploughing and sowing of a field, is done to `share`: the patches worked since it was last reckoned are sown, each with its
// part of the field's seed from its holder's store (a common field's the village's, VB-100), as far as the store has it.
function sowPatches(st: State, j: Job, share: number) {
  const fd: Field = j.field,
    seed = (CROPS[fd.crop].seed ?? 0) / PATCHES;
  if (!doneAt('plow', fd) || !(seed > 0)) return; // gone on to its next course
  const from: Household | Village = j.common ? st.villages[j.village!] : st.households[j.owner.id],
    n = Math.min(patchesAt(j, share) - (fd.patches ?? 0), Math.floor(Stores.grainOf(from, fd.crop) / seed + 1e-9));
  if (!(n > 0)) return;
  Stores.take(st, from, Stores.grainGood(fd.crop), n * seed, 'seed');
  if (!j.common && (from as Household).seedLent) emit(st, 'seedSown', { hh: from as Household, n: n * seed }); // a seed loan's (sim/loans, VB-1973)
  patchesSown(fd, n);
}
// Hoeing and sowing grow more urgent as the sowing window runs out.
const inWindow = (st: State, j: Job, c: Cal, U: Record<string, number>) => U.field + c.sday / U.fieldPerDay;
// The worth of a household's hoeing or sowing of field j.field (sim/value, Kim 4 Dec): its crop's expected yield less its seed
// (FIELDS.expect of CROPS yield, as sim/estimate fieldYield), in days of food a season of growing on (the crop's ripe days) counted
// VALUE.delay, over the whole plant job's hours (hoeing and sowing, one job,
// which would set it far above the reaping, not valued yet). Null for a fallow's tilling or a common field.
function plantWorth(st: State, j: Job) {
  const C = CROPS[j.field.crop];
  if (C.fallow || j.common || j.owner?.type !== 'household') return null;
  const hh = st.households[j.owner.id],
    net = FIELDS.expect * C.yield - C.seed;
  return Value.worth(Value.foodDays(st, hh, net, C.ripe / SEASON_DAYS), C.hours.plow + C.hours.sow);
}
// Its urgency: its worth's, rising through the window as inWindow does (the deadline nears); the window's alone where it has no worth.
const plantUrgency = (st: State, j: Job, c: Cal, U: Record<string, number>) => {
  const w = plantWorth(st, j);
  return w ? (Value.urgencyOf(w) * inWindow(st, j, c, U)) / U.field : inWindow(st, j, c, U);
};
// Reaping and hauling the sheaves grow more urgent as the frost the head expects nears (sim/weather frostExpected, VB-354, VB-1175):
// in autumn, by the days gone of a season that ended at the frost (as by the autumn's day when the frost fell on its last). The frost
// expected on the job's field (frostExpectedAt: a colder tile's sooner), else the world's.
const frostOf = (st: State, j: Job) => (j.field ? frostExpectedAt(st.w, j.field.tile) : frostExpected(st));
const frostNear = (st: State, j: Job, c: Cal, U: Record<string, number>) =>
  c.season === 2 ? Math.max(0, SEASON_DAYS - 1 - (frostOf(st, j) - c.sday)) / U.reapFrostPerDay : 0;
// Reaping and hauling a household's own crop outrank the foraging its want of food raises (sim/hunger spareUrgency, VB-1549) once
// the frost is within reapFrostWindow days: the crop is the food it forages for (VB-2029).
const reapOverNeed = (st: State, j: Job, c: Cal, U: Record<string, number>) => {
  const base = frostNear(st, j, c, U),
    hh = j.farm && st.households[j.farm.household];
  if (!hh || c.season !== 2 || frostOf(st, j) - c.sday > U.reapFrostWindow) return base;
  return M_sim_hunger.spareDays(st, hh) < 1 ? base : Math.max(base, M_sim_hunger.spareUrgency(st, j, U));
};
// The worth of a household's clearing or breaking of new ground (sim/value): the plant job begun before its hoeing and sowing (Kim, 2
// Dec: break, hoe and sow are one job), so a barley crop's worth as plantWorth's, over the hours of the steps still to come (this
// one's, the breaking after a clearing, the hoeing and the sowing). Null for a common field's or one with no household.
function groundWorth(st: State, j: Job) {
  if (j.common || j.owner?.type !== 'household') return null;
  const C = CROPS.barley,
    hh = st.households[j.owner.id],
    hours =
      (j.hours ?? (j.kind === 'clear' ? KINDS.clear.hours : KINDS.break.hours)) +
      (j.kind === 'clear' ? KINDS.break.hours : 0) +
      C.hours.plow +
      C.hours.sow;
  return Value.worth(Value.foodDays(st, hh, FIELDS.expect * C.yield - C.seed, C.ripe / SEASON_DAYS), hours);
}
const groundUrgency = (st: State, j: Job, c: Cal, U: Record<string, number>) => {
  const w = groundWorth(st, j);
  return w ? Math.max(U.other, Value.urgencyOf(w)) : U.other;
};
// The worth of a household's reaping (or carrying in the sheaves) of field j.field (sim/value): its crop's expected yield (its seed is
// sown already), in days of food now, over the reaping's and threshing's hours. Null for a common field, one with no household, or a
// job with no field (a test's bare one). Its urgency is the higher of it and the frost's: a household short of food reaps its ripe
// crop before it forages (VB-1549, VB-2029).
function reapWorth(st: State, j: Job) {
  if (!j.field) return null;
  const C = CROPS[j.field.crop],
    hid = j.farm ? j.farm.household : null;
  if (C.fallow || j.common || hid === null || hid === undefined) return null;
  return Value.worth(Value.foodDays(st, st.households[hid], FIELDS.expect * C.yield), C.hours.reap + C.hours.thresh);
}
// The worth of a household's threshing (sim/value): the grain of the first field's sheaves in its barn, in days of food now, over the
// threshing's hours: a household short of food threshes before it reaps on. While its hay is still to make (a mowing or hay carrying of
// its own is posted: sim/meadows posts mowing only in the haymaking window while hay is wanted, VB-227) or a field to sow (its hoeing and
// sowing posted, only in the crop's window; Kim, 27 Dec 2026), the sheaves wait in the barn and only the grain its eating wants within
// THRESH_AHEAD game days beyond the food it has ready counts: the hay and the sowing do not wait, the sheaves keep
// (docs/research/crops-history.md), so they go first (VB-2189). Once they are done, the barn is threshed as before, and
// its grain is on hand to eat, sell, lend and give (gifts and loans read threshed grain: a barn left full all autumn starved the poor).
const THRESH_AHEAD = 12;
// the hours of each threshing task already turned into grain (its `worked`), so that the several hands' calls of one reckoning count once;
// not saved: a game loaded counts from the reckoning's own start
const threshedTo = new WeakMap<Job, number>();
function threshWaits(st: State, j: Job) {
  const mine = st.jobsBy.get(`household:${j.owner.id}`);
  if (mine)
    for (const o of mine)
      if (o.live && (o.kind === 'mow' || o.kind === 'hay' || (o.kind === 'plow' && !CROPS[o.field.crop].fallow)))
        return true;
  return false;
}
function threshWorth(st: State, j: Job) {
  const hh = st.households[j.owner.id],
    lot = hh.unthreshed[0] || 0,
    r = threshWaits(st, j)
      ? Math.min(lot, Math.max(0, M_sim_hunger.dailyNeed(st, hh) * THRESH_AHEAD - M_sim_pot.spareFood(st, hh)))
      : lot;
  return Value.worth(Value.foodDays(st, hh, r), j.hours ?? HOURS.thresh);
}
const harvestUrgency = (st: State, j: Job, U0: number) => {
  const w = reapWorth(st, j);
  return w ? Math.max(U0, Value.urgencyOf(w)) : U0;
};
// Whether a load of the household's sheaves cut from field fd lies on the road (sim/lying).
const lyingFor = (st: State, hh: Household, fd: Field) => {
  if (!st.lying || !hh) return false;
  const o = M_sim_lying.ownedPiles(st, { type: 'household', id: hh.id });
  return !!o && o.some((l) => l.kind === 'haul' && l.of.field === fd);
};
const KINDS: Record<'plow' | 'reap' | 'haul' | 'thresh' | 'clear' | 'break' | 'reclaim' | 'manure', JobKind> = {
  plow: kind({
    words: {
      verb: 'Hoeing and sowing a field',
      go: 'Going to hoe a field',
      name: 'Hoe and sow a field',
      label: 'Hoeing and sowing',
      of: (st: State, j: Job) =>
        CROPS[j.field.crop].fallow ? { verb: 'Hoeing a field', name: 'Hoe a field', label: 'Hoeing' } : {},
    },
    where: {
      at: ['field'],
      needs: ['seed'],
      gives: [],
      anim: 'hoe',
      field: true,
      spot: onField,
    },
    work: {
      hours: HOURS.plow + HOURS.sow,
      hands: Infinity,
      type: 'tilling',
    },
    find: {
      // a field in stubble, in the sowing window, while the household has seed for some of it (sowWhy; a
      // fallow field: in its tilling window, once a year; VB-348)
      available: (st: State, hh: Household, fd: Field, c: Cal, post: Post, f?: Farmstead) => {
        if (!f)
          throw new Error('a field kind is asked with its farm, or the village of a common field (sim/fieldwork)');
        if (
          CROPS[fd.crop].fallow
            ? sowing(st, fd, c, hh) && doneAt('plow', fd) && fd.rest !== 1
            : sowWhy(st, hh, fd, c, f) === null &&
              plantFits(st, hh, fd, homeOf(st, hh, f)) &&
              handsAllow(st, hh, fd, c, f)
        )
          post('plow:' + fieldKey(f, fd), fd.tile, plowJob(st, hh, f, fd));
      },
    },
    value: {
      worth: (st: State, j: Job) => plantWorth(st, j) ?? Value.worth(0, 0),
      urgency: plantUrgency,
    },
    ends: {
      // the patches are sown as the hours are worked, once for each reckoning however many hands
      // @reads job.done: the hours done as sim/work has just reckoned them (the kind's worked hook)
      worked: (st: State, j: Job) => {
        if (!CROPS[j.field.crop].fallow) sowPatches(st, j, j.done / (j.hours ?? KINDS.plow.hours));
      },
      done: (st: State, j: Job, hh: Household, c: Cal) => {
        const fd = j.field;
        if (CROPS[fd.crop].fallow) return tilled(fd);
        sowPatches(st, j, 1);
        // the field went on to its next course while it was worked, or its seed was eaten: nothing is sown
        if (doneAt('plow', fd) && fd.patches) sown(fd, c);
      },
    },
  }),
  reap: kind({
    words: {
      verb: 'Reaping',
      go: 'Going to reap',
      name: 'Reap a field',
      label: 'Reaping',
    },
    where: {
      at: ['field'],
      needs: [],
      gives: ['sheaves'],
      anim: 'reap',
      field: true,
      spot: onField,
    },
    work: {
      hours: HOURS.reap,
      hands: Infinity,
      type: 'harvest',
    },
    find: {
      // a ripe field
      available: (st: State, hh: Household, fd: Field, c: Cal, post: Post, f?: Farmstead) => {
        if (!f)
          throw new Error('a field kind is asked with its farm, or the village of a common field (sim/fieldwork)');
        if (doneAt('reap', fd)) post('reap:' + fieldKey(f, fd), fd.tile, reapJob(st, f, fd));
      },
    },
    value: {
      norm: (st: State, j: Job) => CROPS[j.field.crop].hours.reap ?? HOURS.reap, // a normal crop's hours (the head's estimate, VB-476)
      worth: (st: State, j: Job) => reapWorth(st, j) ?? Value.worth(0, 0),
      urgency: (st: State, j: Job, c: Cal, U: Record<string, number>) =>
        harvestUrgency(st, j, Math.max(U.reap + frostNear(st, j, c, U), reapOverNeed(st, j, c, U) + 0.01)),
    },
    ends: {
      // the patches are reaped as the hours are worked, once for each reckoning however many hands
      // @reads job.done: the hours done as sim/work has just reckoned them (the kind's worked hook)
      worked: (st: State, j: Job) => {
        const fd = j.field;
        if (doneAt('reap', fd)) patchesReaped(st, fd, cutAt(j, j.done / (j.hours ?? KINDS.reap.hours)) - (fd.cut ?? 0));
      },
      done: (st: State, j: Job, hh: Household, c: Cal) => reaped(st, j.field, c),
    },
  }),
  haul: kind({
    words: {
      verb: 'Bringing in the sheaves',
      go: 'Going for the sheaves',
      name: 'Bring in sheaves',
      label: 'Hauling sheaves',
    },
    where: {
      at: ['field'],
      needs: ['sheaves'],
      gives: ['sheaves'],
      anim: 'gather',
      spot: onTile('field'),
    },
    work: {
      hours: 0.7,
      hands: Infinity,
      type: 'harvest',
    },
    find: {
      window: { from: WORK[0] - 1 }, // dry by the morning
      available: (st: State, hh: Household, fd: Field, c: Cal, post: Post, f?: Farmstead) => {
        if (!f)
          throw new Error('a field kind is asked with its farm, or the village of a common field (sim/fieldwork)');
        if (fd.stage === 'stooks' && c.day >= fd.reaped + st.ECON.dryDays)
          post('haul:' + fieldKey(f, fd), fd.tile, { field: fd, farm: f, crop: fd.crop });
        // the last load cut on the road lies beside the stubble: the goal is posted again to carry it home before the frost (VB-1815)
        else if (fd.stage === 'stubble' && lyingFor(st, hh, fd))
          post('haul:' + fieldKey(f, fd), fd.tile, { field: fd, farm: f, crop: fd.crop });
      },
    },
    value: {
      urgency: (st: State, j: Job, c: Cal, U: Record<string, number>) =>
        harvestUrgency(st, j, Math.max(U.haul + frostNear(st, j, c, U), reapOverNeed(st, j, c, U) + 0.01)),
    },
  }),
  thresh: kind({
    words: {
      verb: 'Threshing in the barn',
      go: 'Going to the barn to thresh',
      name: 'Thresh the grain',
      // the grain threshed in the barn is carried to the storehouse that keeps it (VB-2027), or the house of a farm without one
      of: (st: State, j: Job) => ({
        verb: M_sim_facilityrecords.standing(st, j.farm, 'storehouse')
          ? 'Threshing in the barn, the grain for the storehouse'
          : 'Threshing in the barn, the grain for the house',
      }),
      label: 'Threshing',
    },
    where: {
      at: ['barn', 'storehouse'],
      needs: ['sheaves'],
      gives: ['grain'],
      anim: null,
    },
    work: {
      hours: HOURS.thresh,
      hands: Infinity,
      type: 'threshing',
      stock: true,
    },
    find: {
      window: { from: WORK[0] - 1 },
      // while the barn holds unthreshed sheaves, one field's crop at a time
      available: (st: State, hh: Household, f: Farmstead, c: Cal, post: Post) => {
        if (hh.unthreshed.length) post(`thresh:h${hh.id}`, f.house, threshJob(hh, f));
      },
    },
    value: {
      norm: (st: State, j: Job) =>
        CROPS[st.households[j.owner.id].sheafCrops?.[0] || 'barley'].hours.thresh ?? HOURS.thresh,
      worth: threshWorth,
      urgency: (st: State, j: Job, c: Cal, U: Record<string, number>) => {
        const w = threshWorth(st, j);
        if (!(w.days > 0)) return U.threshLater;
        // a household at the end of its ready food threshes first, as it reaps first (VB-1549): the need's line under needDays
        const d = M_sim_hunger.spareDays(st, st.households[j.owner.id]),
          need = d < U.needDays ? U.need * (1 - d / U.needDays) : 0;
        return Math.max(U.other, Value.urgencyOf(w), need);
      },
    },
    ends: {
      // the grain comes as the hours are worked (Kim, 12 Dec 2026): the sheaves left in the entry in step with the hours left, once for each
      // reckoning however many hands (each hand's call sees the same hours done); the task's end threshes what is left
      // @reads job.done: the hours done as sim/work has just reckoned them, beside the `from` it passes (the kind's worked hook)
      worked: (st: State, j: Job, dt: number, a: Agent | null, from: number) => {
        const base = Math.max(from, threshedTo.get(j) ?? from),
          hours = j.hours ?? HOURS.thresh;
        if (!(j.done > base) || !(hours > base)) return;
        threshedTo.set(j, j.done);
        const hh = st.households[j.owner.id];
        Stores.threshPart(st, hh, (hh.unthreshed[0] || 0) * Math.min(1, (j.done - base) / (hours - base)));
      },
      done: (st: State, j: Job, hh: Household) => {
        Stores.thresh(st, hh);
      },
    },
  }),
  clear: kind({
    words: {
      verb: 'Clearing scrub and stones',
      go: 'Going to clear land',
      name: 'Clear a new field',
      label: 'Clear',
    },
    where: {
      at: ['land'],
      needs: [],
      gives: ['stone'],
      anim: 'hoe',
      field: true,
      spot: onField,
    },
    work: {
      hours: 10,
      hands: Infinity,
      type: 'tilling',
      project: true,
    },
    find: {
      available: landProject, // also a plot's step (plotWork)
    },
    value: {
      worth: (st: State, j: Job) => groundWorth(st, j) ?? Value.worth(0, 0),
      urgency: groundUrgency,
    },
    ends: {
      worked: workStake,
      done: (st: State, j: Job, hh: Household) => {
        const plan = onProject(st, j); // a common field's: sim/commons' (common)
        if (plan) finishClear(st, j.farm, hh, plan);
      },
    },
  }),
  break: kind({
    words: {
      verb: 'Breaking new ground',
      go: 'Going to break new ground',
      name: 'Break new ground',
      label: 'Break',
    },
    where: {
      at: ['land'],
      needs: [],
      gives: ['field'],
      anim: 'hoe',
      field: true,
      spot: onField,
    },
    work: {
      hours: 30,
      hands: Infinity,
      type: 'tilling',
      project: true,
    },
    find: {
      available: landProject, // also a plot's step (plotWork)
    },
    value: {
      worth: (st: State, j: Job) => groundWorth(st, j) ?? Value.worth(0, 0),
      urgency: groundUrgency,
    },
    ends: {
      worked: workStake,
      done: (st: State, j: Job) => {
        const plan = onProject(st, j); // a common field's: sim/commons' (common)
        if (plan) finishBreak(st, j.farm, plan);
      },
    },
  }),
  reclaim: kind({
    words: {
      verb: 'Clearing an overgrown field',
      go: 'Going to clear an overgrown field',
      name: 'Clear an overgrown field',
      label: 'Reclaim',
    },
    where: {
      at: ['field'],
      needs: [],
      gives: ['field'],
      anim: 'hoe',
      field: true,
      spot: onField,
    },
    work: {
      hours: 10,
      hands: Infinity,
      type: 'tilling',
    },
    find: {
      // a field gone to grass or scrub while the farm stood empty is cleared again (VB-033)
      available: (st: State, hh: Household, fd: Field, c: Cal, post: Post, f?: Farmstead) => {
        if (!f)
          throw new Error('a field kind is asked with its farm, or the village of a common field (sim/fieldwork)');
        if (doneAt('reclaim', fd))
          post('reclaim:' + fieldKey(f, fd), fd.tile, { field: fd, farm: f, hours: reclaimHours(st, fd) });
      },
    },
    ends: {
      done: (st: State, j: Job) => reclaimed(st, j.field),
    },
  }),
  manure: kind({
    words: {
      verb: 'Spreading manure on the field',
      go: 'Carting manure to the field',
      name: 'Cart manure',
      label: 'Manure',
    },
    where: {
      at: ['field'],
      needs: ['manure'],
      gives: [],
      anim: 'gather',
      field: true,
      spot: onField,
    },
    work: {
      hours: 1,
      hands: Infinity,
      type: 'tilling',
    },
    find: {
      // in spring, while the heap holds a load: the farm's poorest field not yet sown, for the loads it takes (manureWanted, VB-137)
      available: (st: State, hh: Household, f: Farmstead, c: Cal, post: Post) => {
        const dung = manureWanted(st, f, hh, c);
        if (dung && dung[1] > 0)
          post(`manure:f${f.id}.${dung[0].id}`, dung[0].tile, {
            field: dung[0],
            farm: f,
            loads: dung[1],
            hours: dung[1] * KINDS.manure.hours,
            spare: dung[2],
          });
      },
    },
    value: {
      urgency: (st: State, j: Job, c: Cal, U: Record<string, number>) => (j.spare ? U.manureSurplus : U.manure),
    },
  }),
};
// worked indoors (VB-1820: the work step says it, sim/methods labour; no field of the kind)
M_sim_methods.labour(KINDS.thresh, { inside: true });
// The field stages each field kind is asked at (sim/kinds' ASK.fieldAt, sim/jobs' due rules, the guide): the asking order's, declared
// here beside the kinds' `available`, which reads the stage again (VB-1820: no field of the kind)
const STAGES = Object.fromEntries(Object.entries(TASKS).map(([k, t]) => [k, t.at])); // sim/landyear TASKS
// ---- the sheaves and the manure as goals (VB-1812; design.md section 7, The task as a plan): read from the world at each leg's end ----

// The sheaves: the stooks pitched on the cart (fetched first while they are more than a back load) or the back, carried to the barn (a
// common field's to the green, `j.dest`: VB-100), and back for more while stooks stand; a load cut at the field goes back with them,
// one cut elsewhere lies as the household's pile, which the stray method of its sheaves' goal fetches.
const stooks = (g: Goal) => (g.job.field.stage === 'stooks' ? g.job.field.held : 0);
Methods.carry(KINDS.haul, 'haul', {
  look: 'sheaf',
  words: 'Carrying sheaves to the barn',
  deliver: (st: State, j: Job, hh: Household, f: Farmstead, a: Agent) => {
    // the crop the task was posted for: the field goes on to its next course once its last load is taken up (VB-350); a load
    // left lying goes to the barn entry of its harvest, as the pile recorded it (`j.bin`, sim/lying lay), the field's own entry
    // untouched once it is sown anew (VB-1814: as the fetch kinds had it)
    const seq = Stores.sheaf(st, hh, Hand.held(a), j.bin ?? j.field.bin ?? -1, j.crop ?? j.field.crop);
    if (j.bin === undefined || j.bin === j.field.bin) binned(j.field, seq);
    emit(st, 'sheavesIn', { hh, field: j.field, n: Hand.held(a) }); // others' hours on it are income (sim/class)
    if (
      f.fields.every((q) => q.stage !== 'ripe' && q.stage !== 'stooks') &&
      !hh.members.some((id) => id !== a.id && Hand.held(st.agents[id]) > 0)
    )
      log(st, `${f.name} has brought in its harvest.`, { kind: 'harvest', ...atFarm(f) });
  },
  name: 'from the stooks',
  op: 'pitch',
  source: true,
  why: 'no stooks on the field',
  cart: true,
  to: 'barn',
  // a load cut at the field goes back with the stooks; the last one lies as a pile: its field has gone on to its next course (carried)
  setDown: (st: State, j: Job, a: Agent) => j.field.stage === 'stooks' && laidDown(j.field, Hand.held(a)),
  run: (st: State, j: Job, g, at: number, a: Agent, cap: number) => carried(j.field, cap),
  met: (st: State, g: Goal) =>
    g.job.field.stage !== 'stooks' && !lyingFor(st, st.households[g.job.owner.id], g.job.field),
});
// the sheaves the stooks still standing hold, in loads: the plan's reckoning of its trips (sim/estimate tripsOf)
KINDS.haul.carried = (st: State, j: Job) => (j.field.stage === 'stooks' ? j.field.held : 0);
Object.assign(KINDS.haul, {
  places: { barn: (st: State, g: Goal, v: MethodView) => (g.job.common ? g.job.dest : v.storeOf(st, g.owner)) },
  can: { source: (st: State, g: Goal) => stooks(g) > 0, cartPays: (st: State, g: Goal) => stooks(g) > TRAVEL.load },
});
// The manure: carted from the heap to the field (the cart fetched first where one is free) and spread there; no load in hand.
Methods.tend(KINDS.manure, {
  name: 'carted',
  op: 'spread',
  cart: true,
  carted: true, // faster with a cart (sim/carts)
  run: (st: State, j: Job, g) => manureDone(st, j.field, st.households[g.owner], Carts.loadsOf(j)),
});
Object.assign(KINDS.manure, { can: { cartPays: () => true } });
// ---- goals (VB-1777): a task at a tile carried through several steps by these kinds' methods (sim/kinds GOALS joins them) ----
// A field from its clearing to its sowing (plant, VB-1649) and its crop from its reaping until its sheaves are in (harvest, VB-1650),
// at a field of the household's farms, its own first and those it holds; a field project's tile, a marked one or a free one is the
// registry's reading (sim/kinds goalWhere: `mark`, `project`).
const SOWN = ['sown', 'growing', 'ripe', 'stooks'];
const yearOf = (st: State) => Math.floor(st.t / YEAR) * YEAR;
// The farms of household hid, its own first and those it holds (a household's farms are few), or [] for none.
function farmsOf(st: State, hid: number | null) {
  const hh = hid === null || hid === undefined ? null : st.households[hid];
  if (!hh || hh.dissolved) return [];
  const home = hh.farmstead === null ? null : st.farmsteads[hh.farmstead];
  return home ? [home, ...heldFarms(st, hid)] : heldFarms(st, hid);
}
// The field at `tile` of household hid's farms, as {f, fd}, or null.
function fieldAt(st: State, hid: number | null, tile: number) {
  for (const f of farmsOf(st, hid)) for (const fd of f.fields) if (fd.tile === tile) return { f, fd };
  return null;
}
// The crop the field at `where` is sown with: its own, or for a project's the course a new field beside the farm's would take.
function plantCrop(st: State, hid: number, where: { f?: Farmstead | null; fd?: Field }) {
  if (where.fd) return where.fd.crop;
  const { key, i } = courseFor(st, where.f ? where.f.fields : [], st.households[hid]);
  return ROTATIONS[key].courses[i];
}
const sowable = (k: string | number) => !CROPS[k].fallow && !!CROPS[k].sow && CROPS[k].seed > 0;
// Crop k's sowing window this year, or next year's once this year's has shut: {opens, close (game hours; its first day's start of work,
// the thaw not reckoned, and its last day's end of work), next (whether next year's)}; null for a crop not sown. On tile `tile`, its
// window there (sim/windows sowSpan).
function sowWindow(st: State, k: string, tile?: number | null) {
  if (!CROPS[k] || !sowable(k)) return null;
  const span = sowSpan(k, st.w, tile);
  if (!span) throw new Error(`crop ${k} is sown with no sowing window (sim/windows)`);
  return hoursOf(st, span);
}
// Whether this year's sowing window of crop k has shut: its last day is past (sim/windows sowSpan). The year is the one the
// page shows (from winter II, SHOWN_DOY): in the winter before the spring, the spring's sowing is still to come, not over (a field
// cleared in winter waits for it, its plant task kept).
const shut = (st: State, k: string, tile?: number | null) => {
  const c = cal(st.t),
    shown = (doy: number) => (doy - SHOWN_DOY + YEAR_DAYS) % YEAR_DAYS;
  const span = sowSpan(k, st.w, tile);
  if (!span) throw new Error(`crop ${k} is sown with no sowing window (sim/windows)`);
  return shown(c.doy) > shown(span[1]);
};
// The loads of a carrying: `amount` (rations of sheaves) at a back's load (TRAVEL.load rations).
const loads = (amount: number, per: number) => Math.max(1, Math.ceil(amount / per - 1e-9));
const plant: GoalKind = {
  noun: 'field',
  // its act on the tile ring and in the plan (page/ui2land, page/ui2plan; sim/kinds TileAct)
  tileAct: {
    name: 'Plant a field',
    short: 'Plant',
    icon: 'good:field',
    offer: 'Plant this field',
    fresh: 'Plant a field here',
    done: 'the field is carried through to its sowing',
    recipe: { at: ['land'], needs: ['seed'], gives: ['field'], says: 'a field broken and sown' },
  },
  mark: 'field',
  project: fieldProject,
  kinds: ['fell', 'grub', 'clear', 'break', 'plow'],
  which: ['sown', 'closed', 'fallow', 'gone'],
  // a task planned once this year's sowing has shut waits for the next (Kim, 14 Dec: Plant on stubble at any time): it keeps the end
  // of the sowing it aims at (sowBy, game hours), so that it leaves as `closed` only once that one has shut too
  args: (g, st: State, id: number) => {
    const hid = st.pawns[id].household;
    if (hid === null) return {};
    const where = fieldAt(st, hid, g.plant) || { f: farmsOf(st, hid)[0] || null },
      crop = plantCrop(st, hid, where),
      tile = 'fd' in where && where.fd ? where.fd.tile : g.plant;
    if (!sowable(crop) || !shut(st, crop, tile)) return {};
    const win = sowWindow(st, crop, tile);
    return win ? { sowBy: win.close } : {};
  },
  at: (st: State, hid: number, tile: number, task?: PawnTask) => {
    const where = fieldAt(st, hid, tile);
    return where && task && task.sowBy !== undefined ? { ...where, sowBy: task.sowBy } : where;
  },
  none: (tile: number) => `there is no field of the household's nor a field project at ${tile}`,
  // a field not yet sown this year; once this year's sowing has shut, the task waits for the next
  why: (st: State, { fd }, tile: number) => {
    if (!sowable(fd.crop)) return `the field at ${tile} lies ${fd.crop} this year`;
    if (!isOpen(fd))
      return SOWN.includes(fd.stage) ? `the field at ${tile} is sown` : `the field at ${tile} is ${fd.stage}`;
    return null;
  },
  // the hoeing and sowing of the crop, after a project the one the new field would take; of a field begun, its patches still to sow; laid
  // no earlier than the window's opening
  steps: (st: State, hid: number, where) => {
    const crop = plantCrop(st, hid, where),
      win = sowWindow(st, crop, where.fd ? where.fd.tile : where.tile),
      open = !where.fd;
    if (!sowable(crop) || !(open || isOpen(where.fd))) return [];
    if (!win) throw new Error(`the ${crop} is sown with no sowing window (sim/windows)`);
    // the player's field (planned by hand) from now while its ground is open, whatever the window (Kim, 19 Dec 2026)
    const now = !open && byHand(st, hid) && groundOpen(st, where.fd.tile, cal(st.t));
    const hours = plantHours(crop) * (open ? 1 : 1 - shareSown(where.fd));
    return [{ kind: 'plow', hours, n: 1, from: now ? st.t : win.opens, what: `the ${crop} sowing` }];
  },
  // sown; this year's window shut with it unsown; the field made lies fallow
  gone: (st: State, { f, fd, sowBy }) => {
    if (SOWN.includes(fd.stage)) return 'sown';
    if (!sowable(fd.crop)) return 'fallow';
    if (!isOpen(fd)) return 'gone';
    if (f && byHand(st, f.household)) return null; // the player's field waits for the player, window or no (Kim, 19 Dec 2026)
    return shut(st, fd.crop, fd.tile) && !(sowBy !== undefined && st.t <= sowBy) ? 'closed' : null;
  },
  deadline: (st: State, hid: number, where) => {
    const crop = plantCrop(st, hid, where),
      win = sowWindow(st, crop, where.fd ? where.fd.tile : where.tile);
    return win ? { t: win.close, what: `the end of the ${crop} sowing${win.later ? ' next year' : ''}` } : null;
  },
  // the household's rule that holds a field's hoeing or sowing back: the field beyond what its hands till (the plan's
  // targets.workable), or its sowing refused (the seed, the thaw)
  hold: (st: State, hid: number, where, y, tile: number) => {
    if (!where.fd || y.kind !== 'plow') return null;
    const hh = st.households[hid],
      fd = where.fd;
    if (fd.stage === 'stubble' && !CROPS[fd.crop].fallow && !plantFits(st, hh, fd, homeOf(st, hh, where.f)))
      return ['window', fd.crop];
    const why = fd.stage === 'stubble' ? sowWhy(st, hh, fd, cal(st.t), where.f) : null;
    return why ? ['sowing', why] : null;
  },
};
// The day a field's crop is expected ripe: its sowing and the degree-days of its tile's normal year (sim/weather ripeExpected; the
// year's weather, a draw, not reckoned).
const ripeDay = (st: State, fd: Field) => ripeExpected(st.w, fd);
const harvest: GoalKind = {
  noun: 'harvest',
  // its act on the tile ring and in the plan (page/ui2land, page/ui2plan; sim/kinds TileAct)
  tileAct: {
    name: 'Bring in the harvest',
    short: 'Harvest',
    icon: 'good:sheaves',
    offer: 'Bring in this field',
    done: 'the field is reaped when ripe and carried in',
    recipe: { at: ['field'], needs: [], gives: ['sheaves', 'grain'] },
  },
  mark: null,
  kinds: ['reap', 'haul'],
  which: ['in', 'lost', 'gone'],
  at: fieldAt,
  none: (tile: number) => `there is no field of the household's at ${tile}`,
  why: (st: State, { fd }, tile: number) => (SOWN.includes(fd.stage) ? null : `the field at ${tile} is not sown`),
  // the reaping once ripe (expected), then the carrying once the sheaves are dry, by its loads; in stooks, the carrying left
  steps: (st: State, hid: number | null, { fd }) => {
    const dry = st.ECON.dryDays,
      haul = KINDS.haul.hours;
    if (fd.stage === 'stooks')
      return [
        {
          kind: 'haul',
          hours: haul,
          n: loads(fd.held, TRAVEL.load),
          from: (fd.reaped + dry) * DAY + WORK[0] - 1,
          what: 'the sheaves dry',
        },
      ];
    if (!SOWN.includes(fd.stage)) return [];
    const ripe = fd.stage === 'ripe' ? st.t : ripeDay(st, fd) * DAY + WORK[0];
    return [
      {
        kind: 'reap',
        hours: (CROPS[fd.crop].hours.reap ?? KINDS.reap.hours) * shareUncut(fd),
        n: 1,
        from: ripe,
        what: `the ${fd.crop} ripe`,
      },
      {
        kind: 'haul',
        hours: haul,
        n: loads(standing(st, fd), TRAVEL.load),
        from: ripe + dry * DAY,
        what: 'the sheaves dry',
      },
    ];
  },
  // the sheaves in (the field reaped this year and back in stubble, whatever the day), or the crop lost: to the frost or left standing,
  // so not reaped this year, or rotted in its stooks with none of it home (`bin` -1, sim/fields stooksDecay)
  gone: (st: State, { fd }) => {
    if (SOWN.includes(fd.stage)) return null;
    const y = Math.floor(st.t / YEAR) * (YEAR / DAY);
    return fd.reaped !== null && fd.reaped !== undefined && fd.reaped >= y && fd.bin !== -1 ? 'in' : 'lost';
  },
  // the frost the head expects on the field's tile (frostExpectedAt, an autumn day), or the crop's day of loss left standing when that
  // comes first; next year's for a crop not ripe before this year's
  deadline: (st: State, hid: number | null, { fd }) => {
    if (!SOWN.includes(fd.stage)) return null;
    const frost = frostExpectedAt(st.w, fd.tile),
      L = CROPS[fd.crop].lost,
      at = (y: number) => {
        const f = y + (2 * SEASON_DAYS + frost) * DAY + WORK[1];
        if (!L) return { t: f, what: 'the frost' };
        const l = y + (L[0] * SEASON_DAYS + L[1] - 1) * DAY + WORK[1];
        return l < f ? { t: l, what: `the ${fd.crop} lost standing` } : { t: f, what: 'the frost' };
      },
      d = at(yearOf(st));
    return fd.stage === 'stooks' || ripeDay(st, fd) * DAY < d.t ? d : at(yearOf(st) + YEAR);
  },
};
goals('sim/fieldwork', { plant: [plant, 2010], harvest: [harvest, 2030] });
jobs('sim/fieldwork', KINDS, {
  plow: [10, ['field', 10]],
  reap: [30, ['field', 30]],
  haul: [40, ['field', 40]],
  thresh: [90, ['farmAfterPlans', 60]],
  clear: 100,
  break: 110,
  reclaim: [130, ['field', 50]],
  manure: [180, ['farm', 20]],
});
// How many of field fd's PATCHES are worked now, 0 to PATCHES: ploughed and sown while its sowing is under way, the hands' work since it was
// last reckoned counted in; under a crop, those sown. For the page to draw; reads only.
function workedPatches(st: State, f: Farmstead, fd: Field) {
  if (fd.stage !== 'stubble') return isOpen(fd) || !underCrop(fd) ? 0 : Math.round(PATCHES * (fd.part ?? 1));
  const j = st.jobs.get('plow:' + fieldKey(f, fd));
  if (!j || CROPS[fd.crop].fallow) return fd.patches ?? 0;
  return Math.max(
    fd.patches ?? 0,
    patchesAt(j, doneOf(st, j, j.hours ?? KINDS.plow.hours) / (j.hours ?? KINDS.plow.hours)),
  );
}
// And how many of those are reaped again while field fd's reaping is under way, the hands' work since it was last reckoned counted in.
function reapedPatches(st: State, f: Farmstead, fd: Field) {
  const j = fd.stage === 'ripe' && st.jobs.get('reap:' + fieldKey(f, fd));
  if (!j || !j.hours) return 0;
  return Math.floor(workedPatches(st, f, fd) * Math.min(1, doneOf(st, j, j.hours) / j.hours) + 1e-6);
}
export { workedPatches, reapedPatches, KINDS, STAGES, sowWhy, rowAngle, onField, fieldKey, farmsOf };

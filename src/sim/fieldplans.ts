// @sys sim/fieldplans [material]: field demand, site selection, clearing projects and the head's harvest estimate
import type { Field, Household, State, World, Farmstead, HouseholdPlan } from '../types.ts';
import type { Cal } from './rules.ts';
import { shareUncut } from './landyear.ts';
import * as Own from './ownership.ts';
import * as VB from '../vb.ts';
import { ECON, FIELDS, SPEED, cal, YEAR_DAYS } from './rules.ts';
import * as Land from './land.ts';
import { CROPS, groundClear, SOIL, farmable, fertility, wetLoss, landFactor, warmthOf } from './crops.ts';
import { targetOf } from './steps.ts';
import { bfs } from './hex.ts';
import { otherHalf } from '../world/yards.ts';
import { walkable } from './walking.ts';
import { gateSteps } from './entrances.ts';
import { groundKey, wasBroken } from './fieldrec.ts';
import { nextTo, farmedLand, useFieldScore } from './layout.ts';
import { age, unplanned } from './records.ts';
import * as M_sim_weather from './weather.ts';
import * as Projects from './projects.ts';
import { freeFor } from './territory.ts';
import { stake, contest, contestable } from './stakes.ts';
import { wooded, FELL_HOURS, GRUB_HOURS } from './forest.ts';
import { scrubHours } from './spread.ts';
import { team } from './herds.ts';
import { flowerHay } from './grazing.ts';
import { trusted } from './yields.ts';
import * as Stores from './stores.ts';
import { seedPer } from './hunger.ts';
import { householdCourses, courseFor } from './rotations.ts';
import { atLeast, rationOf } from './ages.ts';

const REACH = 4,
  SCRUB_HOURS = 10,
  STONE_HOURS = 20,
  BREAK_HOURS = 30;
// Rations a household eats in a full year of 48 days.
function yearlyRations(st: State, hh: Household) {
  let n = 0;
  for (const id of hh.members) {
    const p = st.pawns[id];
    if (p.died === null) n += rationOf(st, p);
  }
  return n * YEAR_DAYS;
}
// Fields its hands can till: perHand for each working adult (the plan's target, from its culture's template, sim/plans; FIELDS.perHand
// before the household has a plan), and more with a team of oxen; to the nearest whole field, since what is sown of one left unfinished as the
// window shuts still grows.
function handsOf(st: State, hh: Household) {
  let hands = 0;
  for (const id of hh.members) {
    const p = st.pawns[id],
      a = age(st, p);
    if (p.died === null && a >= 14 && a < 60 && !p.retired) hands++;
  }
  return hands;
}
// Spending beats rotting (Kim, 7 Dec): grain held loses a share a year in store (ECON.storeLoss, 0.15 with a storehouse), so a head
// who holds it counts the fields it could have tilled by hired hands paid from it: a field's year of work (its crop's hours, barley's)
// at HIRE.wage rations a HIRE.day hours (sim/hands HANDS.wage and day), at most HIRE.most fields. Hands are hired for them only as
// sim/hands hires (landless adults of the village, when the work runs short); the cap only lets the head plan them.
const HIRE = Object.freeze({ wage: 3, day: 8, most: 2 });
function hiredFields(st: State, hh: Household) {
  const H = CROPS.barley.hours,
    perField = ((H.plow + H.sow + H.reap) / HIRE.day) * HIRE.wage,
    rotting = Stores.grainOf(hh) - yearlyRations(st, hh);
  return rotting > 0 ? Math.min(HIRE.most, Math.floor(rotting / perField)) : 0;
}
function fieldsWorkable(st: State, hh: Household, perHand = FIELDS.perHand) {
  const hands = handsOf(st, hh);
  return (
    Math.round((hands + (team(st, hh) ? FIELDS.oxenHands : 0)) * perHand) +
    (perHand === FIELDS.perHand && hands > 0 ? hiredFields(st, hh) : 0)
  );
}
// Fields a household wants: sown fields enough for its food (FIELDS.want of its rations at FIELDS.expect of the full yield, net of the
// seed a field takes back, VB-389; its rotation's sown courses by their mean, VB-350), times the head's `bias` (sim/plans, VB-485), as
// many as its hands can till; and its rotation's fallow courses on top, in their share of its courses (VB-350; design.md, The rotation,
// Fallow and the hands: two courses, as many again; three, half as many again).
// The food the fields must grow is the year's rations less what the head trusts its other sources to bring (sim/yields' trusted, VB-768:
// its animals, nets, hunting and gathering, days of work and gifts, by its own memory and caution); none when they cover it, else at
// least 1 sown field. `others` false leaves them out (the fields it would want on its fields alone: the cap on letting fields go).
// `workable`: fieldsWorkable(st, hh), when the caller has it (the plan's review writes both, sim/plans).
function fieldsWanted(st: State, hh: Household, workable = fieldsWorkable(st, hh), bias = 1, others = true) {
  const R = householdCourses(st, hh);
  let net = 0,
    n = 0;
  for (const k of R)
    if (!CROPS[k].fallow) {
      net += FIELDS.expect * CROPS[k].yield - CROPS[k].seed;
      n++;
    }
  const need = FIELDS.want * yearlyRations(st, hh) - (others ? trusted(st, hh).total : 0),
    food = need > 0 ? Math.max(1, Math.ceil(need / (net / n))) : 0,
    sown = food ? Math.max(1, Math.min(workable, bias === 1 ? food : Math.round(food * bias))) : 0;
  return n < R.length ? Math.ceil((sown * R.length) / n) : sown;
}
// ---- fields let go (VB-768; design.md, Fields a household wants) ----
const IDLE = new Set(['stubble', 'fallow', 'scrub']);
VB.counter(
  'letGoJobs',
  "Jobs read to see whether a field a household might let go has a task on it, on its head's planning day after the harvest " +
    '(sim/fieldplans letGoWhy, VB-768)',
);
// Why field fd is not farm f's own to give up, whatever stands on it, or null.
function notOwnWhy(st: State, f: Farmstead, fd: Field) {
  if (!f.fields.includes(fd)) return `field ${fd.id} is not a field of ${f.name}`;
  const t = Own.titles(st).get(fd.tile) || Own.titles(st).get(f.house); // its own title, else its farm's
  return t && !(t.owner.type === 'household' && t.owner.id === f.household)
    ? 'the field is not its own: only its owner lets it go (VB-2118)'
    : null;
}
// Why field fd of farm f cannot be let go now, or null: the farm's household owns it, it bears no crop and no sheaves (stubble, fallow or
// scrub, nothing held), and no job of the household stands on it (VB.count.letGoJobs), so letting it go touches no work and no store.
function letGoWhy(st: State, f: Farmstead, fd: Field) {
  const why = notOwnWhy(st, f, fd);
  if (why) return why;
  if (!IDLE.has(fd.stage) || fd.held > 0)
    return `the field is ${fd.stage}: only a field with no crop and no sheaves is let go`;
  const mine = st.jobsBy.get(`household:${f.household}`);
  if (mine)
    for (const j of mine) {
      VB.count.letGoJobs++;
      if (j.field === fd) return 'a task stands on the field';
    }
  return null;
}
// The fields the household would want on its fields alone, by its head's bias (fieldsWanted with others false).
const alone = (st: State, plan: HouseholdPlan, hh: Household) =>
  fieldsWanted(st, hh, targetOf(plan, 'fields').workable, plan.head ? plan.head.bias.fields : 1, false);
// Whether the head counts on its other sources for a field's food or more (its target under the fields it would want on its fields
// alone): its ambition then breaks no field beyond the target (sim/projectmenu), which it would let go again.
const freesFields = (st: State, plan: HouseholdPlan, hh: Household) =>
  alone(st, plan, hh) > targetOf(plan, 'fields').level;
// The fields household hh hoes and sows in a year (sim/fieldwork underHands): as many as its hands can till, less those its other sources free,
// and never fewer than it wants (Proposed, 27 Dec 2026). So a household that comes to live partly by its craft, its animals or its days of
// work leaves a field in stubble at once, before it lets it go. A head its controller plans sows what it chooses.
function fieldsSown(st: State, hh: Household) {
  const plan = st.plans.households.get(hh.id),
    T = targetOf(plan, 'fields');
  if (!plan || !T) return Math.max(1, fieldsWorkable(st, hh));
  if (hh.farmstead === null || (hh.holder !== null && unplanned(st, hh.holder))) return Math.max(1, T.workable);
  // the fields it wants and holds count those lying fallow in their turn (fieldsWanted); here the sown ones of them
  const R = householdCourses(st, hh),
    share = R.filter((k) => !CROPS[k].fallow).length / R.length,
    sown = (n: number) => Math.floor(n * share + 1e-9);
  let held = 0;
  for (const g of [st.farmsteads[hh.farmstead], ...Own.heldFarms(st, hh.id)]) held += g.fields.length;
  const want = sown(T.level),
    freed = Math.max(0, sown(alone(st, plan, hh)) - want);
  return Math.max(
    1,
    Math.min(T.workable, Math.max(want, Math.min(T.workable, Math.ceil(held * share - 1e-9)) - freed)),
  );
}
// The field the head lets go this year, or null (at its planning day after the harvest, sim/plans): only the fields its other sources
// free, those it would want on its fields alone (fieldsWanted with others false; so a household shrunk by a death or a marriage keeps
// its fields, as before), over those it wants now; none while its head has chosen its fields (the head's own target governs, VB-253), and
// at most FIELDS.letGo a year. Of the idle fields, the poorest (fertility by soil), the last made first on a tie.
function fieldToLetGo(st: State, plan: HouseholdPlan, f: Farmstead, hh: Household, c: Cal) {
  const T = targetOf(plan, 'fields'),
    L = f.left;
  if (plan.chosen && plan.chosen.fields !== null && plan.chosen.fields !== undefined) return null;
  if (L && L.year === c.year && L.inYear >= FIELDS.letGo) return null;
  if (Math.min(f.fields.length, alone(st, plan, hh)) - T.level <= FIELDS.slack) return null;
  let best = null;
  for (const fd of f.fields)
    if (letGoWhy(st, f, fd) === null && (!best || fd.inherent * fd.nutrients <= best.inherent * best.nutrients))
      best = fd;
  return best;
}
// Hours of clearing a tile: brush, plus its ground (sim/crops groundClear), the stones in proportion and the scrub grown on it (sim/spread, VB-091).
// A wood's trees are no part of it: they are felled and grubbed as steps of their own, before the clearing (fieldProject, VB-1525).
const clearHours = (st: Pick<State, 'w'>, tile: number) =>
  SCRUB_HOURS +
  groundClear(st.w, tile) +
  (STONE_HOURS * st.w.stones[tile]) / 255 +
  (wooded(st.w, tile) ? 0 : scrubHours(st, tile));
// Hours of felling and grubbing a tile before its clearing, as a plot's are (sim/expansion's stepHours): a wood's, none elsewhere.
const woodHours = (w: World, tile: number) => (wooded(w, tile) ? FELL_HOURS + GRUB_HOURS : 0);
// Hours of breaking a tile: none on ground broken before (sim/fieldrec, w.broken), which is a field once it is cleared (Kim, 28 Dec 2026).
const breakHours = (w: World, tile: number) => (wasBroken(w, tile) ? 0 : BREAK_HOURS);
// The steps after a new field's clearing: the breaking, or none where its clearing is the last (sim/newground finishClear, sim/commons).
const breakSteps = (w: World, tile: number) =>
  wasBroken(w, tile) ? [] : [{ kind: 'break', place: tile, hours: BREAK_HOURS, stake: 'field' }];
// The wood a tile yields when it is felled, in the woodpile's units: its whole trees, ECON.woodPerTrip each (sim/forest's fellAll).
const woodOn = (w: World, tile: number) => (wooded(w, tile) ? Math.floor(w.trees[tile]) * ECON.woodPerTrip : 0);
// Houses and greens, standing or planned (a plot's house): no field is made next to one (VB-113).
function builtTiles(st: State) {
  const out = new Set(st.villages.map((v) => v.center));
  for (const f of st.farmsteads) {
    out.add(f.house);
    const court = otherHalf(st.w, f.house); // its yard's second hex (sim/court)
    if (court >= 0) out.add(court);
  }
  for (const v of st.villages) {
    // plots built, and under way (their village's project plans, VB-123)
    for (const p of v.plots || []) for (const tr of p.tiles) if (tr.kind === 'house') out.add(tr.tile);
    for (const p of Projects.projectsOf(st, 'village', v.id))
      if (p.what === 'plot') for (const tr of Projects.tilesOf(p)) if (tr.kind === 'house') out.add(tr.tile);
  }
  // and the plots households clear for their heirs (VB-255)
  if (st.plans && st.plans.projects)
    for (const p of st.plans.projects.heirPlots)
      for (const tr of Projects.tilesOf(p)) if (tr.kind === 'house') out.add(tr.tile);
  return out;
}
// A field's ground: farmable (sim/land bar asks it first, then the common checks: claimed, built on, in use, outside the farm's block).
// The one list of checks of chooseTile's search and of the head's verb (fieldWhy; VB-253).
Land.use('field', { ground: (st, t) => (farmable(st.w, t) ? null : 'the land there cannot be tilled') });
// @tunable SITE: how a head reckons a site for a new field (VB-1524; Kim, 23 Nov: no rule mandates the order of land use): the field's
// grain a year against the hours it costs a year, the making spread over `years`, the walk out and back `trips` times a year at
// SPEED; a tile touching the farm's fields counts `together` times, so the fields grow as one block (VB-109); `wood` the hours a unit of a
// felled wood's timber saves the household (VB-1525: a firewood trip cuts a tree, ECON.woodPerTrip units, in 3 hours, and carrying it home
// remains; an estimate), set against the making's hours and never beyond them: the wood pays for the conversion, not for the crop. ----
const SITE = { years: 5, trips: 10, together: 2, wood: 0.5 };
// The head's reckoning (principle "The future is someone's estimate") that a search shares: the reference crop's yield and hours a year, and its mean
// soil over SITE.years
// on ground farmed before (SOIL.start) and on ground never farmed (SOIL.fresh), each crop wearing it to SOIL.floor. Once a search.
function siteTerms() {
  const c = CROPS.barley,
    mean = (s0: number) => {
      let n = 0;
      for (let k = 0; k < SITE.years; k++) n += Math.max(SOIL.floor, s0 - k * c.wear);
      return n / SITE.years;
    };
  let work = 0;
  for (const [stage, h] of Object.entries(c.hours)) work += h;
  return { grain: c.yield, work, start: mean(SOIL.start), fresh: mean(SOIL.fresh) };
}
// A site's score, d walking steps from the house: its grain a year (fertility less its wetness, undrained: VB-721; the soil it would
// start at), less the hay lost with a flower meadow ploughed up there (sim/grazing flowerHay), for each hour a year it costs (the crop's
// work, the making over SITE.years, the walk). The making: a wood's felling and grubbing (woodHours), the clearing with its ground's term
// (clearHours, groundClear) and the breaking, less the worth of a wood's timber in hours (SITE.wood, VB-1525), at least nothing.
// Allocates nothing.
const makingHours = (st: Pick<State, 'w'>, t: number) =>
  Math.max(0, woodHours(st.w, t) + clearHours(st, t) + breakHours(st.w, t) - SITE.wood * woodOn(st.w, t));
// `crops`: the sown courses of the farm's rotation, whose answer to the land (sim/crops landFactor, Kim 11 Dec) the head weighs, by their
// mean: a farm in wheat seeks the rich land, one in oats takes the poor or wet. The generator places before the crops are drawn, by the
// reference crop (barley), as does a farm with none.
function siteScore(st: Pick<State, 'w'>, t: number, d: number, k = siteTerms(), crops: readonly string[] = REFERENCE) {
  const fert = fertility(st.w, t),
    loss = wetLoss(st.w, t);
  let land = 0;
  for (const c of crops) land += landFactor(c, fert, loss);
  land *= warmthOf(st.w, t) / crops.length; // and the warmth of its summers (Kim, 19 Dec 2026)
  return (
    (k.grain * land * (wasBroken(st.w, t) ? k.start : k.fresh) - flowerHay(st.w, t)) /
    (k.work + makingHours(st, t) / SITE.years + (2 * SITE.trips * d) / SPEED)
  );
}
const REFERENCE = Object.freeze(['barley']);
// The sown courses of the rotation household hh's farm f farms by (or would), for siteScore.
function sownCourses(st: State, f: Farmstead) {
  const hh = f.household === null || f.household === undefined ? null : st.households[f.household];
  if (!hh) return REFERENCE;
  const sown = householdCourses(st, hh).filter((c) => !CROPS[c].fallow);
  return sown.length ? sown : REFERENCE;
}
// The one rule for a field's site (Kim, 27 Nov: no difference between a farm head and the village generator): the generator, the
// editor and a new plot score a field as a head does, d steps from the house out by its gate (sim/layout FIELD_RULE, VB-1951). It reads
// the world alone (siteScore reads st.w), so a world being generated, with no run yet, is scored the same.
const TERMS = siteTerms();
useFieldScore((w: World, t: number, d: number) => siteScore({ w }, t, d, TERMS));
// The best farmable tile within reach of the house that the household may take in (its village's outland or wilderness, sim/territory),
// not on a river, and where farmed land may lie (sim/layout, farmedLand: beside a house, but off the ring round a green and no nearer
// the green than the house): the best score (siteScore), whatever its ground, and SITE.together times better when it touches one of the
// farm's fields. -1 when there is none. `free`: whether the household may take a tile in (a stake it may contest, for sim/stakes).
// `built`: builtTiles(st), when the caller has it (the review asks every farm in one hour, VB-227).
// The tiles another farm mows this year or has hay lying on (its places of the year, sim/meadows f.wild): no field is begun there, nor a
// hay meadow (sim/meadows; Kim, 26 Dec 2026).
function mownByOthers(st: State, f: Farmstead) {
  const taken = new Set<number>();
  for (const g of st.farmsteads)
    if (g !== f) for (const m of g.wild ?? []) if (m.stage !== 'aftermath') taken.add(m.tile);
  return taken;
}
function chooseTile(st: State, f: Farmstead, free = (t: number) => freeFor(st, t, f.village), built = builtTiles(st)) {
  const w = st.w,
    mown = mownByOthers(st, f),
    own = new Set(f.fields.map((fd: Field) => fd.tile)),
    may = farmedLand(w, st.villages, st.villages[f.village], f.house, st),
    k = siteTerms(),
    crops = sownCourses(st, f),
    scored = [];
  for (const [t, d] of gateSteps(w, f.house, REACH)) {
    if (d < 1 || mown.has(t) || Land.bar(st, t, 'field', free, built, may) !== null) continue;
    scored.push([t, siteScore(st, t, d, k, crops) * (nextTo(w, t, own) ? SITE.together : 1)]);
  }
  // the best that its makers can walk to by land all year (VB-329): asked best first, so one search is made as a rule
  scored.sort((a, b) => b[1] - a[1]); // stable: of equal scores the first found, as before
  for (const [t] of scored) if (Land.byLand(st, f.village, t)) return t;
  return -1;
}
// May household hh, whose farm is f, take tile t in: free, or a stake of its village left unworked that it may contest (sim/stakes).
const mayTake = (st: State, f: Farmstead, hh: Household) => (t: number) =>
  freeFor(st, t, f.village) || contestable(st, t, f.village, hh.id) !== null;
// Why tile t cannot be the next field of household hh, whose farm is f, or null: the checks of chooseTile (sim/land bar) and a way there
// by land. The check of the head's verb, the player's and the holder's alike (sim/commands, VB-253). How far from the house is the
// automatic head's choice (chooseTile's REACH), not a rule of the verb (Kim, 14 Dec): a far field costs its walk.
function fieldWhy(st: State, f: Farmstead, hh: Household, t: number, built = builtTiles(st)) {
  if (!(Number.isInteger(t) && t >= 0 && t < st.w.N)) return `there is no tile ${t}`;
  if (t === f.house) return 'the house stands there';
  if (mownByOthers(st, f).has(t)) return 'another farm mows the grass there this year';
  return (
    Land.bar(
      st,
      t,
      'field',
      mayTake(st, f, hh),
      built,
      farmedLand(st.w, st.villages, st.villages[f.village], f.house, st),
    ) || (Land.byLand(st, f.village, t) ? null : 'there is no way there by land')
  );
}
// The holder's own choice of its next field's tile (VB-248's land step): the best free tile, or with none, the best stake it may contest;
// -1 for none.
function pickField(st: State, f: Farmstead, hh: Household, built = builtTiles(st)) {
  const tile = chooseTile(st, f, undefined, built);
  return tile >= 0 ? tile : chooseTile(st, f, (t) => contestable(st, t, f.village, hh.id) !== null, built);
}
// The project plan of a new field on `tile`, as sim/plans makes it (makeProject; VB-123): on a wood, felling and grubbing first (VB-1525,
// as a plot's tile is felled and grubbed: sim/expansion), then clearing, then breaking (breakSteps), all under the household's stake; it holds back the
// seed the field will want (released when the field is made, when the standing plan's seed counts it).
const fellSteps = (st: State, tile: number, stake?: string) =>
  wooded(st.w, tile)
    ? [
        { kind: 'fell', place: tile, hours: FELL_HOURS, ...(stake ? { stake } : {}) },
        { kind: 'grub', place: tile, hours: GRUB_HOURS, ...(stake ? { stake } : {}) },
      ]
    : [];
const fieldProject = (st: State, hh: Household, tile: number) => ({
  what: 'field',
  ground: groundKey(st.w, tile), // the biome it has now, before the clearing (VB-1520)
  steps: [
    ...fellSteps(st, tile, 'field'),
    { kind: 'clear', place: tile, hours: clearHours(st, tile), stake: 'field' },
    ...breakSteps(st.w, tile),
  ],
  hold: newFieldSeed(st, hh),
});
// The seed a new field of hh's farm holds back: that of the course placeField would give it now (VB-999), read at the project's start; a
// field to lie fallow holds none. Barley's is the household's seed a field (seedPer), another crop's its rule's.
function newFieldSeed(st: State, hh: Household) {
  const f = hh.farmstead === null ? null : st.farmsteads[hh.farmstead],
    { crop } = courseFor(st, f ? f.fields : [], hh);
  if (CROPS[crop].fallow) return {};
  return { [Stores.grainGood(crop)]: crop === 'barley' ? seedPer(st, hh) : CROPS[crop].seed };
}
// The new field begun on `tile` (sim/plans' beginLand, the head's verb): a stake of another household is contested first (sim/stakes),
// and nothing is begun when the contest is lost; else the tile is staked. Returns the project plan for sim/plans to make (fieldProject),
// or null.
function beginField(st: State, f: Farmstead, hh: Household, tile: number) {
  if (!freeFor(st, tile, f.village) && !contest(st, f, hh, tile, 'field')) return null;
  stake(st, hh, tile, 'field');
  return fieldProject(st, hh, tile);
}
// The head's estimate (principle "The future is someone's estimate": the head's own reckoning, by the hands it counts, not the simulation's knowledge)
// of the harvest
// before the frost, for household hh in autumn: {fields (ripe, to reap), days (of work they ask of its hands, HARVEST_DAY hours a hand a
// day), left (days to the frost), late (the work asks more than the days left)}, or null out of autumn or with nothing ripe.
const HARVEST_DAY = 8;
function harvestEstimate(st: State, hh: Household) {
  const c = cal(st.t);
  if (c.season !== 2 || hh.farmstead === null || hh.farmstead === undefined) return null;
  let n = 0,
    hours = 0;
  for (const fd of st.farmsteads[hh.farmstead].fields)
    if (fd.stage === 'ripe') {
      n++;
      const row = CROPS[fd.crop];
      if (row.fallow)
        throw new Error(`ripe field ${fd.id} of farmstead ${hh.farmstead} holds the fallow course, not a crop`);
      hours += row.hours.reap * shareUncut(fd); // the patches reaped are done
    }
  if (!n) return null;
  const hands = handsOf(st, hh),
    days = hands ? Math.ceil(hours / (hands * HARVEST_DAY)) : Infinity,
    left = Math.max(0, M_sim_weather.frostExpected(st) - c.sday); // the frost the head expects (VB-1175)
  return { fields: n, days, left, late: days > left, hands };
}
const X_PAGE = ['harvestEstimate', 'fieldsWanted'] as const;
export {
  mownByOthers,
  X_PAGE as PAGE,
  yearlyRations,
  handsOf,
  fieldsWorkable,
  fieldsWanted,
  fieldsSown,
  clearHours,
  makingHours,
  SITE,
  BREAK_HOURS,
  breakSteps,
  builtTiles,
  fieldWhy,
  pickField,
  chooseTile,
  siteScore,
  siteTerms,
  beginField,
  fieldProject,
  fellSteps,
  newFieldSeed,
  harvestEstimate,
  letGoWhy,
  notOwnWhy,
  fieldToLetGo,
  freesFields,
};

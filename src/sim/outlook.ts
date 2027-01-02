// @sys sim/outlook [agency]: the supply outlook (VB-666): how long a household's food, fuel and hay last, on one scale (seasons of need) over the
import type {
  Field,
  Household,
  State,
  Farmstead,
  HouseholdPlan,
  Meadow,
  IntakeRow,
  LeftOut,
  Supply,
} from '../types.ts';
import * as VB from '../vb.ts';
import type { Cal } from './rules.ts';
import { SEASON_DAYS, YEAR_DAYS, FIELDS, HERD, BUILD, PEAT, HELP, TRAVEL, cal, stalled } from './rules.ts';
import { CROPS, ROTATIONS, coursesOf } from './crops.ts';
import { fireOf, burnBySeason } from './house.ts';
import { targetOf, plansIn } from './steps.ts';
import { frostSeen, frostExpected, ripeAfter, keepExpected } from './weather.ts';
import type { Outlook, World } from '../types.ts';
import { householdHay } from './herds.ts';
import { lyingOut, lossOver, ownedPiles } from './lying.ts';
import * as Goods from './goods.ts';
import * as Stores from './stores.ts';
import { hands } from './targets.ts';
import * as M_sim_facilityrecords from './facilityrecords.ts';
import { dailyNeed, seedPer } from './hunger.ts';
import { spare } from './spare.ts';
import { HAY } from './meadows.ts';
import { HAYING, sowSpan } from './windows.ts';
import { fuelFree, timberFree } from './wood.ts';
import { cutLeft } from './cutting.ts';
import { GOALS } from './kinds.ts';
import { coming } from './loans.ts';
import { ordinary } from './fields.ts';
import { onOrder } from './woodsale.ts';
import { controlOf } from './controller.ts';
import { headSkill } from './seasonal.ts';
import { isResting, underCrop } from './landyear.ts';
import { foodSum, FOOD, FOOD_ALL } from './foodneed.ts';
// four seasons from the start of the one we are in, by its head's reckoning at each review of its plan, with its doubt (VB-669); kept in
// plan.outlook, read by the page
// Design: docs/mocks/supply-scale.html and supply-doubt.html (the UI review with Kim, 16 Nov); principle "The future is someone's estimate" (the future
// is someone's estimate: this is the head's) and 15 (one scale for every supply). What is still to come is the plan's: the crop the head
// expects of its fields (FIELDS.expect of the full yield, as the plan reckons when it asks how many fields), the hay of its meadows in an
// ordinary year (sim/meadows' expectedHay), the woodpile's goal of each season (its wood target's seasons); no weather to come is read. Nothing
// reads the outlook to decide: it is a view the review keeps, so that the page never computes one.

// Proposed (VB-666): `little`, a first short season whose need is covered at least this share is short a little ('short'), else badly
// ('bad'); `woodTrips`, the firewood trips a working hand makes in a season towards the pile's goal (ECON.woodPerTrip units each), which
// bounds the wood the plan's goal brings in a season. Named tunables of the view; nothing in the simulation reads them.
const OUTLOOK = Object.freeze({ little: 0.5, woodTrips: 6 });
// @tunable DOUBT: the head's doubt on an outlook (VB-669; design.md section 7, The estimate: a centre and a range, honest and wide).
// The range is the centre times 1 ± (`sure` + `unseen` × (1 - the head's skill)): `sure`, the spread of the mishaps no head foresees
// (a wet harvest, a beast lost), 0.1, a tenth either way under the best head; `unseen`, what a head of no skill does not reckon with,
// 0.4, so the worst head's range is half the centre either way. `unseen` is at least the bias's reach (Traits.HEAD.bias, 0.3): the
// centre leans by the head's bias on the store's target, and a range that did not cover the lean would not be honest. First values:
// populous small seed 7, year 10, the run's outcomes fell within the range at the shares in VB-669's notes. Nothing reads them to decide.
const DOUBT = Object.freeze({ sure: 0.1, unseen: 0.4 });
// The head's bias on the target of each supply's store (plan.head.bias, sim/seasonal): food leans by the fields it wants, fuel by its
// woodpile, hay by its hay. A bias over 1 is a head that believes it needs more than it does, so reckons its store lasts less.
const LEAN = Object.freeze({ food: 'fields', fuel: 'wood', hay: 'hay' });
// The frame: four seasons from the start of the season we are in. A value of FRAME or more lasts the frame (safe).
const FRAME = 4;
const SUPPLIES = Object.freeze(['food', 'fuel', 'hay']);
// What a supply's state says: 'safe' (it lasts the frame), 'short' or 'bad' (its first short season, `season`, is covered at least
// OUTLOOK.little of its need, or less), 'none' (nothing needs it: no herds for hay, nobody to feed).
const STATES = Object.freeze(['safe', 'short', 'bad', 'none']);
// @state plan.outlook (a household's standing plan; VB-666): absent until its first review, then {year, season, day (of cal: when the
//   head made it), food, fuel, hay}, each supply {own, with (seasons from the start of the season it was made in that the store alone,
//   and the store with every intake the plan expects, last, spoilage taken off; 0 to FRAME), state (STATES), season (the first short
//   season of the frame, 0 to 3, or null), lo, mid, hi (VB-669: the head's doubt on `with`, on its scale: the worst it expects, its
//   likeliest (with, leaned by its bias on the store), the best; lo <= mid <= hi, 0 to FRAME; with no head, the middle skill and no
//   lean), seasons (the seasons of the year it is needed in: [0, 1, 2, 3], or [3] for hay), parts: {store
//   (what is held now, in the supply's units), need (by season of the frame, from the start of the one we are in), intakes ([{what, season
//   (of the frame), n}], summed by what and season), spoilt (what the reckoning with intakes lets spoil within the frame), for food
//   and hay lying ({n, lost}: what of the household's lies out, sim/lying, and what of it the head expects lost by the season's end,
//   VB-1910), and for a
//   household planned by hand (VB-1661) left ([{good, what, tile?, crop?, n}]: the intakes still to be worked that no task of the plan
//   covers, left out of `with`: fuel 'timber' (home, no firewood task to cut it), 'fell' (a fell task's loads, none to cut them),
//   'cutting' (the head's own felling to the season's goal); hay 'mown' and 'meadow' (lying, or to mow: no hay task there); food
//   'harvest' (a field's crop: no harvest task there, or not sown yet))}}. Made again at
//   every review (sim/plans' event planReviewed): on the planning day, out of turn when a store crosses a target (the harvest stacked
//   wakes it), and so at the first review of each season, which makes a stale one (made in an earlier season) anew. Plain data.
// An intake expected: [absolute day, what, n].
type Intake = [number, string, number];
// What walk walks: see walk.
type Walking = {
  from: number;
  to: number;
  F: number;
  keep: number;
  rot: number;
  need: (d: number) => number;
  inflow?: (d: number, held: number, k: number) => number;
  intoRot?: boolean;
  loss?: (x: number) => number;
};
// a head's doubt (headDoubt), when reckoned; a household's plan, none before its first review
type Doubt = ReturnType<typeof headDoubt> | null;
type PlanOf = HouseholdPlan | undefined;
type FarmOf = Farmstead | null; // farmOf's, below

const r2 = (x: number) => Math.round(x * 100) / 100,
  r1 = (x: number) => Math.round(x * 10) / 10;
// One supply walked a day at a time from `from` (the absolute day today) to `to` (exclusive), the frame starting on day F: `keep` is held
// and does not spoil, `rot` spoils by loss(rot) a day; need(d) is the day's need, inflow(d, held) what comes in on day d (into rot when
// `intoRot`). The day's need is taken from keep first. Returns {at (days from F when it first ran short, Infinity if never), met, need (by
// frame season, from today: what was eaten of the need and the need), spoilt, left (what is held at the end)}. Walks on after running
// short (the hay of a later winter).
function walk(o: Walking) {
  let keep = o.keep,
    rot = o.rot,
    spoilt = 0,
    at = Infinity;
  const met = [0, 0, 0, 0, 0, 0],
    need = [0, 0, 0, 0, 0, 0];
  for (let d = o.from; d < o.to; d++) {
    const k = Math.floor((d - o.F) / SEASON_DAYS);
    if (o.inflow) {
      const n = o.inflow(d, keep + rot, k);
      if (o.intoRot) rot += n;
      else keep += n;
    }
    const want = o.need(d);
    const fromKeep = Math.min(keep, want),
      fromRot = Math.min(rot, want - fromKeep),
      got = fromKeep + fromRot;
    keep -= fromKeep;
    rot -= fromRot;
    if (k < need.length) {
      need[k] += want;
      met[k] += got;
    }
    if (got < want - 1e-9 && at === Infinity) at = d - o.F + (want > 0 ? got / want : 0);
    if (o.loss && rot > 0) {
      const l = Math.min(rot, o.loss(rot));
      rot -= l;
      if (d - o.F < FRAME * SEASON_DAYS) spoilt += l;
    }
  }
  return { at, met, need, spoilt, left: keep + rot };
}
// How a supply stands, the one verdict for all that shows it (the stores, the farm's panel, the alerts, the bonde's rows; Kim, 2 Jan 2027: one
// colour rule): 'ok' when it lasts a year with what the plan brings, 'red' when it runs out before the coming winter is over, 'tight'
// when later. s: the supply; season: the one its frame begins in.
type Stand = 'ok' | 'tight' | 'red';
const standOf = (s: { with: number }, season: number): Stand =>
  s.with >= FRAME ? 'ok' : s.with >= ((3 - season + 4) % 4) + 1 ? 'tight' : 'red';
// A supply's value and state from a walk on the seasons scale: when it first ran short, capped at the frame, and how much of that season's
// need it covered.
function reading(w: ReturnType<typeof walk>) {
  const v = Math.min(FRAME, w.at / SEASON_DAYS);
  if (v >= FRAME) return { v: FRAME, state: 'safe', season: null };
  const k = Math.floor(v),
    share = w.need[k] > 0 ? w.met[k] / w.need[k] : 1;
  return { v, state: share >= OUTLOOK.little ? 'short' : 'bad', season: k };
}
// The head's doubt (VB-669): its bias on each store's target (null: none) and the range's reach either way of the centre, a share of
// it (DOUBT); a household with no head is reckoned at the middle skill (sim/seasonal's headSkill) and no lean.
const headDoubt = (st: State, hh: Household, plan: PlanOf) => ({
  bias: plan && plan.head ? plan.head.bias : null,
  sp: DOUBT.sure + DOUBT.unseen * (1 - headSkill(st, hh.id)),
});
// The range on a reckoning x (in the reading's units: seasons, or for hay the share of the stall covered): the centre x leaned by the
// head's bias b on the store, and that times 1 ± sp, each read onto the outlook's scale by `read`.
const range = (x: number, b: number, sp: number, read: (y: number) => number) => {
  const m = x / b;
  return { lo: read(m * (1 - sp)), mid: read(m), hi: read(m * (1 + sp)) };
};
const onFrame = (y: number) => r2(Math.min(FRAME, Math.max(0, y)));
// A supply of four seasons given its doubt: the walk with the intakes, w, read past the frame where it lasts it (what is left at the
// frame's end, at a season's need on average, perSeason); a supply not needed, or with no doubt reckoned (dz null), has none.
function doubted(s: Supply, w: ReturnType<typeof walk>, perSeason: number, dz: Doubt, key: keyof typeof LEAN) {
  if (s.state === 'none' || !dz) return Object.assign(s, { lo: s.with, mid: s.with, hi: s.with });
  const x = s.with < FRAME || !(perSeason > 0) ? s.with : FRAME + w.left / perSeason;
  return Object.assign(s, range(x, dz.bias ? dz.bias[LEAN[key]] : 1, dz.sp, onFrame));
}
// The intakes expected, summed by what and frame season, as plain rows.
function rows(list: Intake[], F: number) {
  const out: IntakeRow[] = [];
  for (const [day, what, n] of list) {
    const season = Math.floor((day - F) / SEASON_DAYS);
    if (season >= FRAME || !(n > 0)) continue;
    const row = out.find((x) => x.what === what && x.season === season);
    if (row) row.n += n;
    else out.push({ what, season, n });
  }
  for (const x of out) x.n = r1(x.n);
  return out;
}
// ---- what a plan by hand covers (VB-1661; Kim, 24 Nov 2026: "Stores count what is in the plan. There is no 'automatic plan'") ----
// A household planned by hand: one with a member whose automatic behaviour is off (VB-1753: any pawn's switch, read from the
// controllers' index; it was the played pawn's alone). Its outlook counts an intake still to be worked only when a task of the plan
// covers it; what is held, or needs no work, is counted as for any household.
const handOf = (st: State, hh: Household) => {
  if (st.controlled)
    for (const id of st.controlled) if (st.pawns[id].household === hh.id && !controlOf(st, id).auto) return true;
  return false;
};
// Whether a member of household hh has a controller (sim/controller; the played pawn's is one).
const controlledIn = (st: State, hh: Household) =>
  !!st.controlled && st.controlled.some((id: number) => st.pawns[id].household === hh.id);
// The tasks of the plans of household hh's members (sim/steps plansIn; VB-1746: the played pawn's plan before).
const tasksOf = (st: State, hh: Household) => plansIn(st, hh.id).flatMap((pp) => pp.tasks);
// Whether a task of household hh's plans covers goal kind `name` (sim/kinds GOALS) at `tile` (any, when undefined): a task at the tile, or a task
// by key of one of the goal kind's job kinds there.
const covered = (st: State, hh: Household, name: string, tile?: number) =>
  tasksOf(st, hh).some((t) =>
    t.key === undefined
      ? t.kind === name && (tile === undefined || t.site === tile)
      : GOALS[name].kinds.includes(t.kind) && (tile === undefined || t.site === tile),
  );
// A supply's reckoning with what it left out (`parts.left`) for a household planned by hand.
// What of the household's lies out (sim/lying) its head expects lost by the end of the season we are in, reckoned by the decay's own
// function (sim/lying lyingOut, VB-1910) at the normal weather on each load's tile over the game days left in the season (keepOver).
// {n, lost} in the supply's units, rounded.
function lyingLoss(st: State, hh: Household, good: string, c: Cal) {
  const L = lyingOut(st, { type: 'household', id: hh.id }, good, keepOver(st, c));
  return { n: r1(L.n), lost: r1(L.lost) };
}
// What the head expects left of food or fodder lying on a tile by the end of the season we are in (Kim, 20 Dec 2026: spoiling by wet
// and warmth, sim/weather keepExpected at the normal weather): the stooks in the field and the hay mown on the meadow are counted less
// what lossOver takes of them by this (VB-2001), as loads lying.
const keepOver = (st: State, c: Cal) => (tile: number) => keepExpected(st.w, tile, c.day, SEASON_DAYS - c.sday);
const withLeft = (s: Supply, hand: boolean, left: LeftOut[]): Supply =>
  hand ? { ...s, parts: { ...s.parts, left } } : s;
const farmOf = (st: State, hh: Household) => {
  const f = hh.farmstead === null || hh.farmstead === undefined ? null : st.farmsteads[hh.farmstead];
  return f && f.household === hh.id ? f : null;
};
// The crops a field brings in before day `end`, by the head's reckoning, each as fn(absolute day, crop, first): its rotation walked
// from its present course (VB-350). A crop standing is in at its sowing day and the crop's days to ripe; stooks are in today; a course to
// be sown is sown on the first day of its crop's next window from the day the course before it ends (today, inside it); a fallow course
// ends on the autumn's first day after a summer it stood (sim/fields). `first`: the present course's crop.
function cropDays(w: World, fd: Field, c: Cal, end: number, fn: (day: number, crop: string, first: boolean) => void) {
  if (isResting(fd)) return;
  const R = ROTATIONS[fd.rotation] ? coursesOf(fd) : [fd.crop],
    y0 = c.day - c.doy,
    yearOf = (d: number) => y0 + Math.floor((d - y0) / YEAR_DAYS) * YEAR_DAYS, // the first day of the year of day d
    next = (d: number, season: number, day: number) => {
      const x = yearOf(d) + season * SEASON_DAYS + day;
      return x >= d ? x : x + YEAR_DAYS;
    }; // the first day on or after d that is `day` of `season`
  let from = c.day,
    step = fd.step || 0;
  for (let n = 0; n <= R.length && from < end; n++) {
    const first = n === 0,
      k = first ? fd.crop : R[step],
      C = CROPS[k];
    step = (step + 1) % R.length;
    if (!C) return;
    if (C.fallow) {
      from = next(first && fd.rest !== undefined ? from : next(from, 1, 0), 2, 0);
      continue;
    }
    // its days to ripen from a sowing on day s, by its tile's normal degree-days (sim/weather ripeAfter); a year where it would not ripen
    const ripeIn = (s: number) => ripeAfter(w, fd.tile, k, s) ?? YEAR_DAYS;
    let day;
    if (first && (fd.stage === 'stooks' || fd.stage === 'ripe')) day = c.day;
    else if (first && fd.sown !== null && fd.sown !== undefined) day = Math.max(c.day, fd.sown + ripeIn(fd.sown));
    else {
      const S = sowSpan(k, w, fd.tile);
      if (!S) return;
      const open = yearOf(from) + S[0],
        last = yearOf(from) + S[1];
      const s = from <= last ? Math.max(from, open) : open + YEAR_DAYS;
      day = s + ripeIn(s);
    }
    if (day < end) fn(day, k, first);
    from = day;
  }
}
// Food: grain above the seed (it spoils), and the meals, flour, larder and fresh food (kept), over the household's daily need.
// Its intakes: each field's crop, FIELDS.expect of its full yield less the seed it takes back (stooks: what lies in them, less the seed).
function food(st: State, hh: Household, f: FarmOf, c: Cal, F: number, end: number, dz: Doubt) {
  const D = dailyNeed(st, hh),
    seed = hh.farmstead === null ? 0 : Stores.reserved(st, hh, 'grain'), // a household with no farm keeps no seed
    rot = Math.max(0, Stores.grainOf(hh) - seed),
    keep = foodSum(st, hh, FOOD_ALL & ~FOOD.grain);
  const ins: Intake[] = [],
    hand = handOf(st, hh),
    left: LeftOut[] = [];
  // what its head has agreed on and is not yet home counts as promised, apart from what the store holds (Kim, 26 Dec 2026)
  const promised = coming(st, hh);
  if (promised > 0) ins.push([c.day, 'promised', promised]);
  if (f) {
    const per = seedPer(st, hh),
      keep = keepOver(st, c),
      stooks = (fd: Field) => (fd.held || 0) - lossOver(fd.held || 0, keep(fd.tile)); // less what spoils of them (VB-2001)
    for (const fd of f.fields)
      cropDays(st.w, fd, c, end, (day, k, first) => {
        // by hand, the crop standing as the crop planning counts it (sim/croplook)
        const gross =
            first && fd.stage === 'stooks'
              ? stooks(fd)
              : hand && first && underCrop(fd)
                ? ordinary(st, fd)
                : FIELDS.expect * (CROPS[k].yield ?? 0),
          n = Math.max(0, gross - (k === 'barley' ? per : (CROPS[k].seed ?? 0)));
        // by hand, a crop standing is counted with a harvest task on its field; one not sown yet is in no task (VB-1661)
        if (hand && !(first && underCrop(fd) && covered(st, hh, 'harvest', fd.tile))) {
          if (n > 0) left.push({ good: 'food', what: 'harvest', tile: fd.tile, crop: k, n: r1(n) });
        } else ins.push([day, k, n]);
      });
  }
  ins.sort((a, b) => a[0] - b[0]);
  const barn = f && M_sim_facilityrecords.standing(st, f, 'storehouse') ? BUILD.storehouse.loss : 1, // the storehouse keeps the grain (VB-1898)
    q = Goods.dailyShare(st, 'grain') * barn, // a day's share of all held, by grain's keeping (sim/goods)
    loss = (g: number) => (g > 0 ? g * q : 0);
  const base = { from: c.day, to: end, F, keep, rot, need: () => D, loss, intoRot: true };
  let j = 0;
  const own = walk(base),
    w = walk({
      ...base,
      inflow: (d: number) => {
        let n = 0;
        while (j < ins.length && ins[j][0] <= d) n += ins[j++][2];
        return n;
      },
    });
  const out = doubted(supply(own, w, D > 0, [0, 1, 2, 3], keep + rot, rows(ins, F), D), w, D * SEASON_DAYS, dz, 'food');
  return withLeft({ ...out, parts: { ...out.parts, lying: lyingLoss(st, hh, 'grain', c) } }, hand, left);
}
// Fuel: firewood and peat as one supply (sim/wood' fuelFree: the pile less what a project holds back, peat at PEAT.worth), burnt at the
// season's normal use at its hearth's tile (sim/house burnBySeason, sim/climate fireUse) times the house's own fire (sim/house fireOf: a
// timber house's is smaller; VB-1669). Its intake is the plan's: at the start of each season (today, for this one) the household cuts
// towards the season's goal, its wood target of the season, at most hands × OUTLOOK.woodTrips × ECON.woodPerTrip a season (the share of it
// left, for the season we are in); none with no farm or no wood in its village's reach. Firewood does not spoil. Timber home, not yet
// cut and held back by no building counts as firewood (VB-1653): the head has it cut by its own rule (sim/wood); for the household of
// a pawn planned by hand (automatic behaviour off) only while a `firewood` task of the plan covers it (sim/steps, VB-1754). For a
// household planned by hand (VB-1661; Kim,
// 24 Nov: "Stores count what is in the plan"), the head's own cutting to the goal is left out, and a fell task's loads still to come home
// are counted, today, only with a `firewood` task to cut them. A farmless household's fuel: its wood and its peat at PEAT.worth, nothing
// held back.
// The firewood the fell tasks of a plan by hand still bring home, with a task to cut it (`cut`), else 0 and noted in `left`
function fellings(st: State, hh: Household, cut: boolean, left: LeftOut[]) {
  let planned = 0;
  for (const t of tasksOf(st, hh))
    if (t.key === undefined && t.kind === 'wood' && (t.got || 0) < (t.n || 1)) {
      const n = ((t.n || 1) - (t.got || 0)) * st.ECON.woodPerTrip;
      if (cut) planned += n;
      else left.push({ good: 'fuel', what: 'fell', tile: t.site, n: r1(n) });
    }
  return planned;
}
// The firewood in the timber household hh left lying (sim/lying's leftTimber), in the woodpile's loads.
function woodLying(st: State, hh: Household) {
  let n = 0;
  for (const l of ownedPiles(st, { type: 'household', id: hh.id }) ?? []) if (l.kind === 'leftTimber') n += l.n;
  return (n / TRAVEL.load) * st.ECON.woodPerTrip;
}
const fuelHeld = (hh: Household) => Stores.heldOf(hh, 'wood') + PEAT.worth * Stores.heldOf(hh, 'peat');
function fuel(st: State, hh: Household, f: FarmOf, plan: PlanOf, c: Cal, F: number, end: number, dz: Doubt = null) {
  const use = burnBySeason(st, hh),
    hand = handOf(st, hh),
    cut = !hand || covered(st, hh, 'firewood'),
    left: LeftOut[] = [],
    most = hand && cut ? cutLeft(st, hh) : Infinity, // a cutting of an amount cuts no more
    T = Math.min(timberFree(st, hh), most), // the timber that would be cut: none a building holds back (VB-1932)
    keep = Math.max(0, hh.farmstead === null ? fuelHeld(hh) : fuelFree(st, hh)) + (cut ? T : 0),
    goal = targetOf(plan, 'wood')?.seasons,
    wood = f && st.villages[f.village] && st.villages[f.village].wood,
    cap = hands(st, hh) * OUTLOOK.woodTrips * st.ECON.woodPerTrip,
    cuts = !!(goal && wood && wood.length && cap > 0);
  const need = (d: number) => use[Math.floor((((d % YEAR_DAYS) + YEAR_DAYS) % YEAR_DAYS) / SEASON_DAYS)];
  const ins: Intake[] = [],
    would: Intake[] = [];
  // the head's cutting to the season's goal, each cut noted in `into`
  const cutting = (into: Intake[]) => (d: number, held: number, k: number) => {
    const first = d === c.day || (d - F) % SEASON_DAYS === 0;
    if (!cuts || !first || k >= FRAME) return 0;
    const s = (c.season + k) % 4,
      part = k === 0 ? (SEASON_DAYS - c.sday) / SEASON_DAYS : 1,
      n = Math.max(0, Math.min(goal[s] - held, cap * part));
    if (n > 0) into.push([d, 'firewood', n]);
    return n;
  };
  let planned = 0;
  if (hand) {
    if (!cut && T > 0) left.push({ good: 'fuel', what: 'timber', n: r1(T) });
    planned = Math.min(fellings(st, hh, cut, left), most - T);
    if (planned > 0) ins.push([c.day, 'firewood', planned]);
  }
  // the firewood ordered and not yet home, promised as the grain is, and the household's timber left lying, as at a field it cleared, for
  // its hands to fetch (not by hand: no task of the plan says so); the head cuts so much less
  const promised = onOrder(st, hh, 'wood') + (hand ? 0 : woodLying(st, hh));
  if (promised > 0) ins.push([c.day, 'promised', promised]);
  const head = cutting(ins),
    got = (d: number) => (d === c.day ? planned + promised : 0), // counts toward the goal
    inflow = (d: number, held: number, k: number) => got(d) + (hand ? 0 : head(d, held + got(d), k));
  const own = walk({ from: c.day, to: end, F, keep, rot: 0, need }),
    w = walk({ from: c.day, to: end, F, keep, rot: 0, need, inflow });
  if (hand && cuts) {
    const mine = cutting(would);
    walk({
      from: c.day,
      to: end,
      F,
      keep,
      rot: 0,
      need,
      inflow: (d: number, held: number, k: number) => got(d) + mine(d, held + got(d), k),
    });
    const n = would.reduce((a, x) => a + x[2], 0);
    if (n > 0) left.push({ good: 'fuel', what: 'cutting', n: r1(n) });
  }
  const perSeason = ((use[0] + use[1] + use[2] + use[3]) / 4) * SEASON_DAYS,
    out = doubted(supply(own, w, true, [0, 1, 2, 3], keep, rows(ins, F), null, use, c), w, perSeason, dz, 'fuel');
  return withLeft(out, hand, left);
}
// Hay: needed on the stall days only, which are counted as the winter's (HERD.stall: from autumn's day 8 to spring's day 4), so its
// outlook is the share of the coming winter's stall covered, read as the winter's season of the frame plus that share (FRAME if all of
// it). Its intakes: hay lying mown in the meadows, and the meadows still to mow this year at HAY × their fertility (expectedHay), at
// the middle of the haymaking window (today, inside it), the mowing stopping at the plan's target (targets.hayWinters winters' need).
// Hay spoils by HERD.hayLoss.
function hay(st: State, hh: Household, f: FarmOf, plan: PlanOf, c: Cal, F: number, dz: Doubt = null): Supply {
  const H = householdHay(st, hh),
    W = H * HERD.stallDays,
    k = (3 - c.season + 4) % 4,
    winter = F + k * SEASON_DAYS,
    to = winter + SEASON_DAYS + HERD.stall[1],
    // a day in the byre whose hay is still to come: today's left the barn as the day began (sim/rules stallAhead)
    stall = (d: number) => d > c.day && stalled({ doy: ((d % YEAR_DAYS) + YEAR_DAYS) % YEAR_DAYS });
  const ins: Intake[] = [],
    hand = handOf(st, hh),
    left: LeftOut[] = [];
  if (f && H > 0) {
    const y0 = c.day - c.doy,
      mid = y0 + SEASON_DAYS + SEASON_DAYS / 2,
      last = y0 + HAYING[1]; // the haymaking's last day (sim/windows)
    let lying = 0,
      grass = 0;
    const keep = keepOver(st, c),
      mown = (m: Meadow) => (m.held || 0) - lossOver((m.held || 0) / TRAVEL.hay, keep(m.tile)) * TRAVEL.hay; // less what spoils (VB-2001)
    for (const m of f.meadows) {
      // by hand, a meadow's hay still to bring in is counted with a hay task on it (VB-1661)
      const by = !hand || covered(st, hh, 'hay', m.tile);
      if (m.stage === 'mown') {
        if (!by) {
          if (m.held > 0) left.push({ good: 'hay', what: 'mown', tile: m.tile, n: r1(m.held) });
          continue;
        }
        lying += mown(m);
        ins.push([Math.max(c.day, (m.mown || c.day) + 1), 'mown', mown(m)]);
      } else if (m.stage === 'grass' && c.day <= last) {
        if (by) grass += HAY * m.inherent;
        else left.push({ good: 'hay', what: 'meadow', tile: m.tile, n: r1(HAY * m.inherent) });
      }
    }
    const target = targetOf(plan, 'hay') ? targetOf(plan, 'hay').level * W : W,
      mow = Math.min(grass, Math.max(0, target - Stores.heldOf(hh, 'hay') - lying));
    if (mow > 0) ins.push([Math.max(c.day, Math.floor(mid)) + 1, 'meadows', mow]);
  }
  ins.sort((a, b) => a[0] - b[0]);
  const barn = f && M_sim_facilityrecords.standing(st, f, 'barn') ? BUILD.barn.loss : 1,
    q = Goods.dailyShare(st, 'hay') * barn,
    loss = (x: number) => (x > 0 ? x * q : 0),
    base = {
      from: c.day,
      to,
      F,
      keep: 0,
      rot: Math.max(0, Stores.heldOf(hh, 'hay') || 0),
      need: (d: number) => (stall(d) ? H : 0),
      loss,
      intoRot: true,
    };
  let j = 0;
  const own = walk(base),
    w = walk({
      ...base,
      inflow: (d: number) => {
        let n = 0;
        while (j < ins.length && ins[j][0] <= d) n += ins[j++][2];
        return n;
      },
    });
  // the share of the coming stall covered: its seasons are the autumn before the winter, the winter and the spring after
  const share = (x: ReturnType<typeof walk>) => {
    let m = 0,
      n = 0;
    for (let s = Math.max(0, k - 1); s <= k + 1; s++) {
      m += x.met[s];
      n += x.need[s];
    }
    return n > 0 ? m / n : 1;
  };
  const read = (x: ReturnType<typeof walk>) => {
    const s = share(x);
    return s >= 1 - 1e-9
      ? { v: FRAME, state: 'safe', season: null }
      : { v: k + s, state: s >= OUTLOOK.little ? 'short' : 'bad', season: k };
  };
  const a = read(own),
    b = read(w),
    none = !(H > 0);
  // the doubt on the share of the stall covered, read past a full one by what is left at the stall's end; a share of 1 or more reads
  // as FRAME, as `with` does
  const sw = share(w),
    x = sw >= 1 - 1e-9 && W > 0 ? 1 + w.left / W : sw,
    R =
      none || !dz
        ? null
        : range(x, dz.bias ? dz.bias[LEAN.hay] : 1, dz.sp, (y) => (y >= 1 - 1e-9 ? FRAME : r2(k + Math.max(0, y)))),
    wv = none ? FRAME : r2(b.v);
  return {
    own: none ? FRAME : r2(a.v),
    with: wv,
    lo: R ? R.lo : wv,
    mid: R ? R.mid : wv,
    hi: R ? R.hi : wv,
    state: none ? 'none' : b.state,
    season: none ? null : b.season,
    seasons: [3],
    parts: {
      store: r1(Math.max(0, Stores.heldOf(hh, 'hay') || 0)),
      ...stallNeed(own),
      intakes: rows(ins, F),
      spoilt: r1(w.spoilt),
      ends: endsOf(own, w),
      share: r2(share(w)),
      lying: lyingLoss(st, hh, 'hay', c),
      ...(hand ? { left } : {}),
    },
  };
}
// The stall's need season by season from the day reckoned, as the walk met it: none in spring (past its first days), summer and autumn
// (before its day 8) (Kim, 2 Dec); the spring after a winter at the frame's end lies past the frame (needNext).
const stallNeed = (own: ReturnType<typeof walk>) => {
  const need = own.need.slice(0, FRAME).map(r1),
    needNext = r1(own.need.slice(FRAME).reduce((t, n) => t + n, 0));
  return needNext > 0 ? { need, needNext } : { need };
};
// A supply's plain data from its two walks (the store alone, and with the intakes).
function supply(
  own: ReturnType<typeof walk>,
  w: ReturnType<typeof walk>,
  needed: boolean,
  seasons: number[],
  store: number,
  intakes: IntakeRow[],
  daily: number | null,
  use?: number[],
  c?: Cal,
): Supply {
  const a = reading(own),
    b = reading(w);
  // the need season by season as the walk met it, from the day reckoned (Kim, 2 Dec: the reckoning agrees with the estimate)
  const need = [0, 0, 0, 0];
  for (let k = 0; k < FRAME; k++) need[k] = r1(own.need[k]);
  return {
    own: needed ? r2(a.v) : FRAME,
    with: needed ? r2(b.v) : FRAME,
    state: needed ? b.state : 'none',
    season: needed ? b.season : null,
    seasons,
    parts: { store: r1(store), need, intakes, spoilt: r1(w.spoilt), ends: endsOf(own, w) },
  };
}
// What a supply's two walks end with (the store alone, and with the intakes): what is left less the need not met, so negative when it runs
// short; the reckoning's sums (page/ui2anchor) are these, so they agree with the estimate.
const endsOf = (own: ReturnType<typeof walk>, w: ReturnType<typeof walk>) => {
  const end = (x: ReturnType<typeof walk>) => r1(x.left - x.need.reduce((t, n, k) => t + n - x.met[k], 0));
  return { own: end(own), with: end(w) };
};
// The outlook of household hh by its plan now: plain data, as plan.outlook holds it. Reads the state only.
function reckon(st: State, hh: Household, plan: PlanOf, c = cal(st.t)) {
  const f = farmOf(st, hh),
    F = c.day - c.sday,
    end = F + FRAME * SEASON_DAYS,
    dz = headDoubt(st, hh, plan);
  return {
    year: c.year,
    season: c.season,
    day: c.day,
    food: food(st, hh, f, c, F, end, dz),
    fuel: fuel(st, hh, f, plan, c, F, end, dz),
    hay: hay(st, hh, f, plan, c, F, dz),
  };
}
// The outlook of household plan `plan` reckoned and held. A review reckons it once: where the head holds the plan it has, as it looks for a
// surprise, else after its decisions (both sim/surprise). Draws nothing.
const outlookNow = (st: State, plan: HouseholdPlan, c: Cal): Outlook =>
  (plan.outlook = reckon(st, st.households[plan.holder.id], plan, c));
// The outlook household id's head made at its last review, for the page (Sim.supplyOutlook): a copy, with `stale` true when it was made
// in an earlier season than now (it is made again at the first review of this one); null with no plan or before its first review.
function supplyOutlook(st: State, id: number | null) {
  if (id === null) return null;
  const plan = st.plans && st.plans.households.get(id),
    hh = st.households[id],
    c = cal(st.t),
    // a household with a controlled member's (the played pawn's, VB-1661; any controller's, VB-1753), reckoned when asked: by hand it
    // counts only what the plan's tasks cover, and they, and automatic behaviour, change between its reviews
    O = plan && hh && !hh.dissolved && controlledIn(st, hh) ? reckon(st, hh, plan, c) : plan && plan.outlook;
  if (!O) return null;
  return {
    ...JSON.parse(JSON.stringify(O)),
    stale: O.year !== c.year || O.season !== c.season,
    head: plan && plan.head ? plan.head.pawn : null, // whose estimate it is (principle "The future is someone's estimate")
  };
}
// A supply that is not reckoned, in the shape of one that is: state 'none', for `seasons`.
const emptySupply = (seasons: number[]) => ({
  own: FRAME,
  with: FRAME,
  lo: FRAME,
  mid: FRAME,
  hi: FRAME,
  state: 'none',
  season: null,
  seasons,
  parts: { store: 0, need: [0, 0, 0, 0], intakes: [], spoilt: 0 },
});
// The food outlook of household id as its head reckons it now, before any review too (whom to play: page/ui2anchor foodLine); the same
// shape as supplyOutlook, fuel and hay 'none'. Computed when asked, stored nowhere; null with no plan.
function giftOutlook(st: State, id: number) {
  const hh = st.households[id],
    plan = st.plans && st.plans.households.get(id);
  if (!hh || hh.dissolved || !plan) return null;
  const c = cal(st.t),
    F = c.day - c.sday;
  return {
    year: c.year,
    season: c.season,
    day: c.day,
    food: food(st, hh, farmOf(st, hh), c, F, F + FRAME * SEASON_DAYS, headDoubt(st, hh, plan)),
    fuel: emptySupply([3]),
    hay: emptySupply([3]),
    stale: false,
    head: plan.head ? plan.head.pawn : null,
  };
}
// The village store's outlook (VB-966), made when asked and kept nowhere: how long its grain lasts, on the household's scale, at the daily need
// of the village's households, the store losing grain's share a year (sim/goods); no intake is reckoned
// (what the households give in and what the common fields bring is not promised: VB-849's filling is hauled to the green), so own and
// with are the same. Its target
// (HELP.storeTarget years of need, VB-457) is in parts.target. Shaped as a household's outlook (food only; fuel and hay 'none'), with
// `head`, whose estimate it is: the viewer's (the played pawn), else the village's eldest holder, who speaks for it until it has an
// alderman (as sim/overview's warnings; a village never acts or estimates, a pawn does: principle "The future is someone's estimate"; principle "Every
// act is a pawn's").
// One pass over the village's farmsteads; stores nothing. No page reads it yet: it waits for the village view (VB-2191).
function villageOutlook(st: State, vid: number, head: number | null = null) {
  const v = st.villages[vid],
    c = cal(st.t),
    F = c.day - c.sday,
    end = F + FRAME * SEASON_DAYS;
  let D = 0;
  for (const id of v.farmsteads) {
    const f = st.farmsteads[id];
    if (f.household !== null && !st.households[f.household].dissolved) D += dailyNeed(st, st.households[f.household]);
  }
  const store = spare(st, v, 'eat'),
    share = Goods.dailyShare(st, 'grain'); // the day's share (grain's keeping)
  const w = walk({
    from: c.day,
    to: end,
    F,
    keep: 0,
    rot: store,
    need: () => D,
    loss: (x: number) => x * share,
    intoRot: true,
  });
  const food = doubted(supply(w, w, D > 0, [0, 1, 2, 3], store, [], D), w, D * SEASON_DAYS, null, 'food'); // no doubt reckoned
  food.parts.target = r1(HELP.storeTarget * D * YEAR_DAYS);
  return {
    year: c.year,
    season: c.season,
    day: c.day,
    stale: false,
    village: true, // the store's: reckoned when asked, not at a review
    head, // whose estimate it is: sim/overview chooses (viewerOf)
    food,
    fuel: emptySupply([0, 1, 2, 3]),
    hay: emptySupply([3]),
  };
}
// PAGE: what it gives the page through the Sim facade (src/sim.ts joins the lists, VB-1944)
const X_PAGE = ['supplyOutlook', 'giftOutlook', 'standOf'] as const;
export type { Stand };
export {
  standOf,
  OUTLOOK,
  DOUBT,
  FRAME,
  SUPPLIES,
  STATES,
  reckon,
  outlookNow,
  supplyOutlook,
  giftOutlook,
  villageOutlook,
  handOf,
  X_PAGE as PAGE,
};

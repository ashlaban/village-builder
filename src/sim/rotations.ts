// @sys sim/rotations [material]: crop courses, sowing choices and village rotation customs; the head's foresight on what to sow (VB-351)
import type { Field, Household, State, Village, Farmstead } from '../types.ts';
import type { Cal } from './rules.ts';
import * as VB from '../vb.ts';
import { FIELDS, SEASON_DAYS, cal, YEAR_DAYS } from './rules.ts';
import { CROPS, ROTATIONS, SOIL, coursesOf, ownCourses, farmCourses, manyCourses } from './crops.ts';
import { targetOf } from './steps.ts';
import { next as rnd } from './rng.ts';
import { log } from './records.ts';
import * as Stores from './stores.ts';
import { dailyNeed } from './hunger.ts';
import { margin } from './spare.ts';
import { isOpen, underCrop } from './landyear.ts';
import { sowSpan, doyOf } from './windows.ts';
import { ripensOn } from './weather.ts';
// The village fields this module owns, declared beside their code (the shared record is src/types.ts's Village; TypeScript merges them).
declare module '../types.ts' {
  interface Village {
    rotation: string;
  }
}
// The farmstead fields this module owns, declared beside their code (the shared record is src/types.ts's Farmstead; TypeScript merges them).
declare module '../types.ts' {
  interface Farmstead {
    firstRotation?: string;
    keeps?: string[];
  }
}
// The pawn fields this module owns, declared beside their code (the shared record is src/types.ts's Pawn; TypeScript merges them).
declare module '../types.ts' {
  interface Pawn {
    cropBias?: any;
  }
}

// ---- rotations (VB-350; design.md, Crops and rotations, The rotation) ----
// @state farmstead.fields[].rotation @of sim/courses: a key of ROTATIONS (sim/crops), the same on every field of a farm; step: the field's place in it,
//   whose course is the field's crop. A village's common fields (VB-100) hold barley every year.
// @state village.rotation: the village's usual rotation, a key of ROTATIONS: the one most of its farms hold, brought up to date at its
//   autumn meeting and at no other time (usualRotation; Kim, 11 Nov). Owned here, as a reading of its farms' fields (target-v2 4.3).
// @notstock village.rotation: land, buildings and their records (fields, meadows, a site's timber)
// @state farmstead.fields[].turn @of sim/courses: absent, or true: the field's crop was chosen out of turn for a year (the verb sowOutOfTurn, VB-355) and
//   is not its step's course; cleared when the field goes on to its next step, or its farm changes rotation.
// @state farmstead.rotationBy @of sim/courses: absent, or the id of the household whose head chose the farm's rotation to keep (the verb rotation with
//   hold, VB-355): while that household holds the farm, its rule (rotationChoice) leaves the rotation alone.
// @notstock farmstead.rotationBy: land, buildings and their records (fields, meadows, a site's timber)
// @state farmstead.firstRotation: absent, or a key of ROTATIONS: the rotation the farm's first fields take where its own differs from its
//   village's (the scenarios' crops, VB-353; rotationOf)
// @notstock farmstead.firstRotation: identity, links and membership
// @state farmstead.keeps: absent, or crops[] the farm holds a field's seed of and does not sow (the founders' backup farm; sim/hunger
//   seedNeed, sim/plans reserveSeed)
// @notstock farmstead.keeps: identity, links and membership
// The rotation a farm's household holds: its fields' (the same on each); with no field yet, its village's usual one where it has the
// seed, else barley every year.
function rotationOf(st: State, hh: Household) {
  const f = hh.farmstead === null || hh.farmstead === undefined ? null : st.farmsteads[hh.farmstead];
  if (!f) return 'every';
  if (f.fields.length) return f.fields[0].rotation;
  if (f.firstRotation && hasSeed(st, f, hh, f.firstRotation)) return f.firstRotation; // the farm's own (VB-353), else its village's
  const v = f.village === null ? null : st.villages[f.village];
  return v && v.rotation && hasSeed(st, f, hh, v.rotation) ? v.rotation : 'every';
}
// The courses household hh's fields go through, for the reckoning of its fields and their food: its farm's (sim/crops farmCourses), else
// those of the rotation it would hold; barley's where its head lets every field lie fallow, so that there is a harvest to reckon by.
function householdCourses(st: State, hh: Household) {
  const f = hh.farmstead === null || hh.farmstead === undefined ? null : st.farmsteads[hh.farmstead],
    R = f && f.fields.length ? farmCourses(f.fields) : ROTATIONS[rotationOf(st, hh)].courses;
  return R.some((k) => !CROPS[k].fallow) ? R : ['barley'];
}
// Has household hh crop k: a field's seed of it in store, or a field of its farm f bearing it now (its seed is in the ground).
const hasCrop = (st: State, f: Farmstead, hh: Household, k: string) =>
  Stores.grainOf(hh, k) >= (CROPS[k].seed ?? Infinity) || f.fields.some((fd: Field) => fd.crop === k && underCrop(fd));
// The first crop of rotation `key` that would not ripen on one of farm f's fields (sim/weather ripensOn; Kim, 19 Dec 2026: a head
// refuses a crop that will not ripen on its land), or undefined: a rotation the heads' own rules pass over. The verbs take it (the
// player is warned, not refused: Kim, 19 Dec 2026; fieldView's `cold`).
const unripe = (st: State, f: Farmstead, key: string) =>
  ROTATIONS[key].courses.find((k) => f.fields.some((fd: Field) => !ripensOn(st.w, fd.tile, k)));
// Has it every crop of rotation `key` (design.md, The rotation, Seed bounds them).
const hasSeed = (st: State, f: Farmstead, hh: Household, key: string) =>
  ROTATIONS[key].courses.every((k) => CROPS[k].fallow || hasCrop(st, f, hh, k));
// Whether crop k may be sown on tile `tile` on day c: its sowing window there is open (sim/windows sowSpan).
const inWindow = (st: State, k: string, c: Cal, tile: number) => {
  const span = CROPS[k].seed ? sowSpan(k, st.w, tile) : null;
  return !!span && doyOf(c) >= span[0] && doyOf(c) <= span[1];
};
// The crop of a field due for sowing, in its window, that the household holds less than a field's seed of; null for none.
function shortOf(st: State, f: Farmstead, hh: Household, c: Cal) {
  for (const fd of f.fields) {
    const C = CROPS[fd.crop];
    if (!((C.seed ?? 0) > 0) || fd.turn || !free(fd)) continue; // a field out of turn waits (VB-355)
    if (Stores.grainOf(hh, fd.crop) < (C.seed ?? 0) && inWindow(st, fd.crop, c, fd.tile)) return fd.crop;
  }
  return null;
}
// The rotation a holder short of crop `short` falls back on: of those without it that it has seed for, the one that keeps most of its
// sown crops, then one with a fallow course (the field it cannot sow lies fallow), then the first in ROTATIONS; null for none (it keeps
// what it holds, and the field waits unsown: barley is in every rotation).
function fallback(st: State, f: Farmstead, hh: Household, from: string, short: string) {
  const was = ROTATIONS[from].courses;
  let best = null,
    bs = -1;
  for (const key in ROTATIONS) {
    if (ROTATIONS[key].courses.includes(short) || !hasSeed(st, f, hh, key) || unripe(st, f, key)) continue;
    const R = ROTATIONS[key].courses;
    let s = R.some((k) => CROPS[k].fallow) ? 1 : 0;
    for (const k of R) if (!CROPS[k].fallow && was.includes(k)) s += 2;
    if (s > bs) {
      bs = s;
      best = key;
    }
  }
  return best;
}
// The rotation and course a new field beside `others` takes (placeField's rule): {key, i, crop}; where they have courses of their own by
// their head's hand, barley every year of as many, `courses`, until its head says otherwise.
function courseFor(
  st: State,
  others: Field[],
  hh: Household,
): { key: string; i: number; crop: string; courses?: string[] } {
  const own = ownCourses(others);
  if (own) return { key: others[0].rotation, i: 0, crop: 'barley', courses: own.map(() => 'barley') };
  const key = others.length ? others[0].rotation : hh ? rotationOf(st, hh) : 'every',
    R = ROTATIONS[key].courses,
    at = R.map((k, i) => others.filter((q) => q.step === i).length),
    least = Math.min(...at),
    c = cal(st.t),
    wait = (k: string) => {
      if (CROPS[k].fallow) return Infinity;
      const span = sowSpan(k);
      if (!span) throw new Error(`course ${k} has no sowing window`);
      const [first, last] = span;
      return c.doy >= first && c.doy <= last ? 0 : (first - c.doy + YEAR_DAYS) % YEAR_DAYS;
    }; // days until course k is sown
  let i = -1;
  for (let j = 0; j < R.length; j++) if (at[j] === least && (i < 0 || wait(R[j]) < wait(R[i]))) i = j;
  return { key, i, crop: R[i] };
}
// A head as the foresight reads it: its skill and its pawn's id (sim/plans' headSkill).
type Head = { skill: number; pawn: number };
// The holder's rule for its rotation, at each review of its plan (the simplest head, VB-350): it takes its village's usual rotation when
// it has the seed for it; short of a crop's seed at its sowing, it falls back on a rotation it has seed for, and the field at that course
// lies fallow. A change waits while a field stands under a crop the new rotation has not. {to, short} for the verb `rotation`, which
// carries it out (sim/plans issues it, source 'pawn'; VB-355), or null: no change, or its head chose the rotation to keep (rotationBy).
// By the head's foresight (VB-351; `head` {skill, pawn}, sim/plans' headSkill; null: an ordinary head): a poor head keeps the rotation it
// took over; an ordinary one takes the village's usual one; a good one holding seed of a crop besides barley chooses its own at the
// year's turn (bestRotation). Each falls back when short of a crop's seed at its sowing, or when a crop will not ripen on its land.
function rotationChoice(st: State, f: Farmstead, hh: Household, c: Cal, head: Head | null = null) {
  if (!f.fields.length || f.rotationBy === hh.id) return null;
  const from = f.fields[0].rotation,
    v = f.village === null ? null : st.villages[f.village],
    usual = (v && v.rotation) || 'every',
    tier = head ? tierOf(head.skill) : 'ordinary',
    own = tier === 'good' && mixed(st, f, hh);
  let to = null,
    short = null;
  if (own && head && c.season === TURN[0] && c.sday === TURN[1]) to = bestRotation(st, f, hh, head, from);
  else if (!own && tier !== 'poor' && usual !== from && hasSeed(st, f, hh, usual) && !unripe(st, f, usual)) to = usual;
  if (to === from) to = null;
  if (to === null && (short = shortOf(st, f, hh, c)) !== null) to = fallback(st, f, hh, from, short);
  // a rotation with a crop that will not ripen on the farm's land is left for one that does (Kim, 19 Dec 2026), whatever the foresight
  const cold = to === null ? unripe(st, f, from) : undefined;
  if (cold) to = fallback(st, f, hh, from, cold);
  return to === null || waitsFor(f, to) ? null : { to, short };
}
// ---- the head's foresight (VB-351; design.md, How the head chooses what to sow): what a poor, an ordinary and a good head choose. Skill
// acts on choices and timing only, never on a yield (Kim, 11 Nov). The numbers are rules: poor, good: the head's skill (sim/traits' skill)
// under which it is poor, from which it is good, the lowest and the highest fifth of the heads' skill (measured 22 Nov over 15 years:
// populous seed 7 on small, 1146 head-years, p20 0.48 and p80 0.70; heirs seed 42, 132, p20 0.43 and p80 0.65); worn: the soil under
// which an ordinary head rests a field first; margin: the soil a good head's crop field must lack against a resting one before it swaps
// them; ahead: the years over which a good head reckons a rotation's soil; gain: the share by which another rotation must serve better
// before a good head changes (hysteresis, AGENTS.md); bias: a head's bias on a crop's yield, within bias × (1 - skill) either way of 1
// (as sim/traits' HEAD.bias on the targets). ----
const SOWING = Object.freeze({ poor: 0.45, good: 0.67, worn: 0.85, margin: 0.02, ahead: 3, gain: 0.05, bias: 0.3 });
const TURN = [3, 0]; // the year's turn: the winter's first day, when every plan is reviewed (sim/plans' closing)
const tierOf = (s: number) => (s < SOWING.poor ? 'poor' : s >= SOWING.good ? 'good' : 'ordinary');
const SEEDED = Object.keys(CROPS).filter((k) => (CROPS[k].seed ?? 0) > 0);
// Does household hh hold a crop besides barley (its store or its fields): only then has its head crops to weigh against each other, so a
// village with barley alone farms as it did (design.md, Seed bounds them).
const mixed = (st: State, f: Farmstead, hh: Household) => SEEDED.some((k) => k !== 'barley' && hasCrop(st, f, hh, k));
// @state pawn.cropBias: absent, or {crop: multiplier} for each crop with seed: the head's bias on what a crop yields, drawn once from the
//   stream `traits` the first time it weighs crops against each other (a head of a household holding barley alone draws none, so its
//   runs are as they were). Written only here.
function cropBias(st: State, head: Head) {
  const p = st.pawns[head.pawn];
  if (!p.cropBias) {
    const b: Record<string, number> = {};
    for (const k of SEEDED)
      b[k] = Math.round((1 + SOWING.bias * (1 - head.skill) * (2 * rnd(st.rng.traits) - 1)) * 1000) / 1000;
    p.cropBias = b;
  }
  return p.cropBias;
}
// The soil a field of soil s keeps on the mean over SOWING.ahead years of rotation R's courses: each crop's wear, peas' gain, fallow's mend.
function soilAhead(R: string[], s: number) {
  let d = 0;
  for (const k of R) d += CROPS[k].fallow ? CROPS[k].mend : CROPS[k].gain || -CROPS[k].wear;
  const to = s + (d / R.length) * SOWING.ahead,
    end = d > 0 ? Math.min(Math.max(s, SOIL.start), to) : Math.max(SOIL.floor, to);
  return (s + end) / 2;
}
VB.counter(
  'rotationWalk',
  "Farms walked by a village's meeting for its usual rotation, a village a year (sim/fields, VB-350)",
);
// The good head's estimate of what rotation `key` gives its household a year: its fields under a crop (fallow ones do not count against
// its hands, FIELDS.perHand a hand), each the mean of its courses' yield by the head's bias and the soil it keeps, at FIELDS.expect; worth
// what serves the year's need, FIELDS.want times it, and a tenth of what is beyond.
function rotationWorth(
  st: State,
  f: Farmstead,
  hh: Household,
  key: string,
  bias: Record<string, number>,
  need: number,
) {
  const R = ROTATIONS[key].courses,
    crops = R.filter((k) => !CROPS[k].fallow),
    plan = st.plans.households.get(hh.id),
    hands = targetOf(plan, 'fields') ? targetOf(plan, 'fields').workable : f.fields.length;
  VB.count.rotationWalk += f.fields.length;
  let soil = 0;
  for (const fd of f.fields) soil += fd.nutrients;
  const s = soilAhead(R, soil / f.fields.length),
    sown = Math.min((f.fields.length * crops.length) / R.length, Math.max(1, hands));
  let per = 0;
  for (const k of crops) {
    const again = R[(R.indexOf(k) + R.length - 1) % R.length] === k ? 1 - SOIL.again : 1; // sown on its own stubble
    per += ((CROPS[k].yield ?? 0) * bias[k] * s * again * FIELDS.expect) / crops.length;
  }
  const food = sown * per;
  return Math.min(food, need) + 0.1 * Math.max(0, food - need);
}
// The rotation a good head takes at the year's turn: of those it has seed for, the one its estimate says serves the household best,
// unless the one it holds serves within SOWING.gain of it (at most five rotations, a walk of its fields each).
function bestRotation(st: State, f: Farmstead, hh: Household, head: Head, from: string) {
  const bias = cropBias(st, head),
    need = FIELDS.want * YEAR_DAYS * dailyNeed(st, hh),
    held = rotationWorth(st, f, hh, from, bias, need);
  let best = from,
    bw = held * (1 + SOWING.gain);
  for (const key in ROTATIONS) {
    if (key === from || !hasSeed(st, f, hh, key) || unripe(st, f, key)) continue;
    const w = rotationWorth(st, f, hh, key, bias, need);
    if (w > bw) {
      best = key;
      bw = w;
    }
  }
  return best;
}
const free = (fd: Field) => isOpen(fd) && !underCrop(fd) && !fd.turn;
const resting = (k: string) => !!CROPS[k].fallow || !!CROPS[k].gain; // fallow, or peas, which mend the soil
// Of fields x and y, the one on poorer soil and the other, [poorer, better], where the poorer rests and the better one is cropped; else null.
function worseRests(x: Field, y: Field) {
  const [poor, good] = x.nutrients < y.nutrients ? [x, y] : [y, x];
  return poor.nutrients < good.nutrients && resting(poor.crop) && !resting(good.crop) ? [poor, good] : null;
}
// The household's grain beyond its seed will not feed it to the year's end: a hungry year, as a poor head sees it.
const hungryYear = (st: State, hh: Household, c: Cal) =>
  margin(st, hh, 'eat') < (YEAR_DAYS - c.doy) * dailyNeed(st, hh);
// What the head does with its farm's fields at a review, by its foresight (design.md, How the head chooses what to sow, The fields): one
// act {verb, args} for sim/plans to issue through the head's verbs, or null. A poor head in a hungry year sows its fallow field with a
// crop whose window is open and whose seed it has; an ordinary head rests a free field due for a crop whose soil is under SOWING.worn in
// place of a free resting one (fallow or peas) with better soil, and a good head the poorest in place of the richest, so fresh land takes
// the crop (rye in autumn); after a crop failed last year, an ordinary or good head sows a field of another crop of its rotation out of
// turn. A farm with one course (barley every year) has none of these.
function fieldsChoice(st: State, f: Farmstead, hh: Household, c: Cal, head: Head | null) {
  // fields with courses of their own (sim/courses) bear what their head laid out for them, year by year
  if (!f.fields.length || ownCourses(f.fields) || !manyCourses(f.fields)) return null;
  const tier = head ? tierOf(head.skill) : 'ordinary';
  if (tier === 'poor') {
    if (!hungryYear(st, hh, c)) return null;
    const fd = f.fields.find((q) => free(q) && CROPS[q.crop].fallow && q.rest === undefined);
    const k =
      fd &&
      SEEDED.find(
        (x) =>
          inWindow(st, x, c, fd.tile) &&
          Stores.grainOf(hh, x) >= (CROPS[x].seed ?? Infinity) &&
          ripensOn(st.w, fd.tile, x),
      );
    return k ? { verb: 'sowOutOfTurn' as const, args: { tile: fd.tile, crop: k } } : null;
  }
  let crop: Field | null = null,
    rest: Field | null = null;
  for (const fd of f.fields) {
    if (!free(fd)) continue;
    if (inWindow(st, fd.crop, c, fd.tile) && !resting(fd.crop)) {
      if (!crop || fd.nutrients < crop.nutrients) crop = fd;
    } else if (resting(fd.crop) && fd.rest === undefined && (!rest || fd.nutrients > rest.nutrients)) rest = fd;
  }
  const swap =
    crop &&
    rest &&
    (tier === 'good'
      ? rest.nutrients - crop.nutrients > SOWING.margin
      : crop.nutrients < SOWING.worn && rest.nutrients > crop.nutrients);
  if (swap && crop && rest) return { verb: 'courses' as const, args: { a: crop.tile, b: rest.tile } };
  return failedChoice(st, f, hh, c);
}
// After a failed crop (farmstead.failed, sim/fields), the year after: a free field of the failed crop's course, else a fallow one, sown
// out of turn with another crop of the rotation whose window is open and whose seed the store holds, unless a field already stands out
// of turn with it.
function failedChoice(st: State, f: Farmstead, hh: Household, c: Cal) {
  const F = f.failed;
  if (!F || F.year !== c.year - 1) return null;
  const fd =
    f.fields.find((q) => free(q) && q.crop === F.crop) || f.fields.find((q) => free(q) && CROPS[q.crop].fallow);
  if (!fd) return null;
  const R = coursesOf(f.fields[0]),
    k = R.find(
      (x) =>
        x !== F.crop &&
        inWindow(st, x, c, fd.tile) &&
        Stores.grainOf(hh, x) >= (CROPS[x].seed ?? Infinity) &&
        f.fields.every((q: Field) => ripensOn(st.w, q.tile, x)),
    );
  if (!k || f.fields.some((q: Field) => q.turn && q.crop === k)) return null;
  return { verb: 'sowOutOfTurn' as const, args: { tile: fd.tile, crop: k } };
}
// Why the fields of farm f on tiles a and b cannot exchange their courses (the verb courses), or null: two of its fields, both free (in
// stubble, none begun or out of turn), at different steps, neither a fallow field tilled this year.
function swapWhy(f: Farmstead, a: number, b: number) {
  const x = fieldAt(f, a),
    y = fieldAt(f, b);
  if (!x || !y || x === y) return `${f.name} has no two fields on tiles ${a} and ${b}`;
  if (!free(x) || !free(y)) return 'a field is under a crop or out of turn: courses are exchanged between free fields';
  if (ownCourses([x, y])) return 'each field has courses of its own';
  if (x.step === y.step) return 'the two fields are at the same course';
  return x.rest !== undefined || y.rest !== undefined ? 'a fallow field tilled this year keeps its course' : null;
}
// The field of farm f under a crop that rotation `key` has not, for which a change to it waits; undefined for none.
const waitsFor = (f: Farmstead, key: string) =>
  f.fields.find((fd: Field) => underCrop(fd) && !ROTATIONS[key].courses.includes(fd.crop));
// ---- the head's choice (VB-355; design.md, How the head chooses what to sow, The player as head): the checks and the acts of the verbs
// `rotation` and `sowOutOfTurn` (sim/commands), which bind any holder alike: the seed, the window, a free field ----
const SEASONS = ['spring', 'summer', 'autumn', 'winter'];
// crop k's sowing window on tile `tile` in words; the usual field's where the crop would not ripen there (the view says so: `cold`)
const windowOf = (st: State, k: string, tile: number) => {
  const [first, last] = (ripensOn(st.w, tile, k) && sowSpan(k, st.w, tile)) || sowSpan(k)!;
  return `in ${SEASONS[CROPS[k].sow[0]]}, days ${(first % SEASON_DAYS) + 1} to ${(last % SEASON_DAYS) + 1}`;
};
const noSeed = (f: Farmstead, hh: Household, k: string) =>
  `${f.name} has no seed of ${k}: a field takes ${CROPS[k].seed} and its store holds ${Math.floor(Stores.grainOf(hh, k))}`;
// Why household hh cannot take rotation `key` on its farm f, or null. null as the key gives the choice back to its rule.
function rotationWhy(st: State, f: Farmstead, hh: Household, key: string) {
  if (key === null) return null;
  if (typeof key !== 'string' || !Object.prototype.hasOwnProperty.call(ROTATIONS, key))
    return `there is no rotation ${key}`;
  if (!f.fields.length) return `${f.name} has no field yet`;
  const lacks = ROTATIONS[key].courses.find((k) => !CROPS[k].fallow && !hasCrop(st, f, hh, k));
  if (lacks) return noSeed(f, hh, lacks);
  const fd = waitsFor(f, key);
  return fd
    ? `a field stands under ${fd.crop}, which ${ROTATIONS[key].label} has not: the change waits for its harvest`
    : null;
}
const fieldAt = (f: Farmstead, tile: number) => f.fields.find((fd: Field) => fd.tile === tile);
// Why the field of farm f on `tile` cannot bear `crop` (a crop of the table, or fallow: a year's rest) out of turn, or null: the field
// is free (in stubble, its sowing not begun). Its own course is a choice too, while it stands out of turn: back to its turn. The crop is chosen at
// any time and sown at its next sowing, with the seed held then (Kim, 15 Dec): a head's rule that wants it sown now asks the window and
// the seed itself (fieldsChoice, failedChoice, sim/projectmenu's trial).
function turnWhy(st: State, f: Farmstead, hh: Household, tile: number, crop: string, c: Cal) {
  const fd = fieldAt(f, tile);
  if (!fd) return `${f.name} has no field on tile ${tile}`;
  if (typeof crop !== 'string' || !Object.prototype.hasOwnProperty.call(CROPS, crop)) return `there is no crop ${crop}`;
  if (!isOpen(fd) || underCrop(fd))
    return underCrop(fd)
      ? `the field is under ${fd.crop}: it is free when its crop is in`
      : 'the field is untended: it is reclaimed first';
  if (fd.crop === crop) return `the field bears ${crop} next as it is`;
  return null;
}
// A farm's field as its tile's card shows it (the page; VB-355): its crop and whether it stands out of turn, its rotation and step, what
// is sown on it next and when, the seed its household holds of each crop, and, for its head, each rotation and each crop out of turn
// with why it cannot be chosen today (the verbs' own checks). Computed when asked, stored nowhere; null where no farm has a field.
function fieldView(st: State, tile: number) {
  const f = st.farmsteads.find((q) => fieldAt(q, tile));
  if (!f) return null;
  const fd = fieldAt(f, tile);
  if (!fd) throw new Error(`${f.name} has no field on tile ${tile}`);
  const hh = f.household === null ? null : st.households[f.household],
    R = coursesOf(fd),
    c = cal(st.t),
    free = isOpen(fd);
  let next = free && (CROPS[fd.crop].seed ?? 0) > 0 ? fd.crop : null;
  for (let i = 1; next === null && i <= R.length; i++) {
    const k = R[(fd.step + i) % R.length];
    if ((CROPS[k].seed ?? 0) > 0) next = k;
  }
  return {
    farm: f.id,
    household: f.household,
    crop: fd.crop,
    stage: fd.stage,
    turn: fd.turn === true,
    rotation: fd.rotation,
    label: ownCourses([fd]) ? 'its own crops' : ROTATIONS[fd.rotation].label,
    courses: [...R],
    step: fd.step,
    kept: hh !== null && f.rotationBy === hh.id,
    next: next === null ? null : { crop: next, when: windowOf(st, next, fd.tile) },
    seed: hh
      ? Object.keys(CROPS)
          .filter((k) => (CROPS[k].seed ?? 0) > 0)
          .map((k) => ({ crop: k, held: Stores.grainOf(hh, k), field: CROPS[k].seed }))
      : [],
    rotations: hh
      ? Object.keys(ROTATIONS).map((key) => ({
          key,
          label: ROTATIONS[key].label,
          courses: [...ROTATIONS[key].courses],
          why: rotationWhy(st, f, hh, key),
          cold: unripe(st, f, key) ?? null, // a crop of it that would not ripen here: the player is warned (Kim, 19 Dec 2026)
        }))
      : [],
    // each crop out of turn: why it cannot be chosen, and `cold`, whether it would not ripen on this field (a warning, Kim 19 Dec 2026)
    crops: hh
      ? Object.keys(CROPS).map((k) => ({
          crop: k,
          why: turnWhy(st, f, hh, tile, k, c),
          cold: !ripensOn(st.w, tile, k),
        }))
      : [],
  };
}
// The village's usual rotation, a step of its autumn meeting (sim/meetings): the one most of its occupied farms hold; a tie keeps the
// one it has, else the first in ROTATIONS.
function usualRotation(st: State, v: Village) {
  const n: Record<string, number> = {};
  VB.count.rotationWalk += v.farmsteads.length;
  for (const id of v.farmsteads) {
    const f = st.farmsteads[id];
    if (f.household !== null && f.fields.length && !ownCourses(f.fields))
      n[f.fields[0].rotation] = (n[f.fields[0].rotation] || 0) + 1;
  }
  let best = v.rotation,
    bn = n[v.rotation] || 0;
  for (const key in ROTATIONS)
    if ((n[key] || 0) > bn) {
      best = key;
      bn = n[key];
    }
  if (best === v.rotation) return;
  v.rotation = best;
  log(st, `${v.name} now farms ${ROTATIONS[best].label} as a rule.`, { kind: 'custom', village: v.id });
}
// On load (sim/saves, VB-1945): a head's bias drawn before wheat and oats had one is 1 on them
function biasLoaded(st: State) {
  for (const p of st.pawns)
    if (p.cropBias) {
      p.cropBias.wheat ??= 1;
      p.cropBias.oats ??= 1;
    }
}
VB.migration(130, biasLoaded);
const X_PAGE = ['fieldView'] as const;
export {
  X_PAGE as PAGE,
  SOWING,
  tierOf,
  fieldAt,
  rotationOf,
  householdCourses,
  courseFor,
  rotationChoice,
  fieldsChoice,
  worseRests,
  swapWhy,
  rotationWhy,
  turnWhy,
  inWindow,
  fieldView,
  usualRotation,
};

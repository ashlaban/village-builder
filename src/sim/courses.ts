// @sys sim/courses [material]: a field's course in its farm's rotation: the next step, a rotation taken and its fields staggered, a new field placed,
import type { Field, Household, State, Farmstead, Village, ProjectPlan } from '../types.ts';
import type { Cal } from './rules.ts';
import { cal, SEASON_DAYS, YEAR_DAYS, shownYearOf, DAY, YEAR, CLAIMS } from './rules.ts';
import { CROPS, ROTATIONS, coursesOf, farmCourses, manyCrops } from './crops.ts';
import { log, atFarm } from './records.ts';
import { fieldAt, courseFor, worseRests } from './rotations.ts';
import { projectsOf } from './projects.ts';
import { underCrop, isOpen } from './landyear.ts';
import { sowSpan, doyOf } from './windows.ts';
// The farmstead fields this module owns, declared beside their code (the shared record is src/types.ts's Farmstead; TypeScript merges them).
declare module '../types.ts' {
  interface Farmstead {
    failed?: any;
    rotationBy?: any;
  }
  interface ProjectPlan {
    /** a new field's own crops by its head's hand, one a year from `coursesFrom`, a year as the page counts it (layNew) */
    courses?: string[];
    coursesFrom?: number;
    bare?: boolean[];
    /** the game hour a new field's making waits for, the start of the season its head chose (layNew); absent: none */
    opens?: number;
  }
  interface Field {
    /** the courses that go without dung, by its head's hand: one for each of `courses` (sim/crops isBare); absent: none */
    bare?: boolean[];
  }
}
// two fields' steps swapped, a crop out of turn, and the crop last lost that the next year's choice remembers (VB-350, VB-351, VB-355)

const isVillage = (x: Farmstead | Village): x is Village => 'center' in x; // a village's common field (VB-100) remembers no lost crop
// Field fd takes the course `crop`: what was sown of a course given up is ploughed under.
function takes(fd: Field, crop: string) {
  if (crop !== fd.crop) delete fd.patches; // lint-allow: owner the patches sown of a course given up (sim/fields' record)
  fd.crop = crop;
}
// The field goes on to its next step: its crop is in, or lost, or its window passed with it unsown, or its fallow year is over.
function nextStep(fd: Field) {
  const R = coursesOf(fd);
  if (fd.turn)
    delete fd.turn; // its year out of turn is over (VB-355): back to the rotation, at the next step
  else if (R.length === 1) return; // barley every year: as it was
  fd.step = (fd.step + 1) % R.length;
  delete fd.patches; // lint-allow: owner as takes: the next course begins unsown
  takes(fd, R[fd.step]);
}
// How well a step's course suits a field when the farm changes rotation: its own crop first, then fallow.
const suits = (course: string, crop: string) => (course === crop ? 2 : CROPS[course].fallow ? 1 : 0);
// The farm's fields take rotation `key`, staggered: a field under a crop keeps it (the caller checks the rotation has it); each other
// field, in order, takes a step fewest of the fields are at, the one that suits it best, else the first. A field whose crop was chosen
// out of turn and is not sown yet keeps that crop until it is (Kim, 15 Dec: the head's pick is not undone by a change of rotation),
// placed at a step as the others and back to it when its year out of turn is over.
function restagger(f: Farmstead, key: string) {
  const R = ROTATIONS[key].courses,
    kept = new Set<Field>();
  for (const fd of f.fields) {
    if (fd.turn && !underCrop(fd)) kept.add(fd);
    else delete fd.turn;
    delete fd.courses;
    delete fd.bare;
    fd.rotation = key;
    fd.step = underCrop(fd) && !fd.turn ? R.indexOf(fd.crop) : -1; // -1: placed below
  }
  const at = (j: number) => f.fields.filter((q) => q.step === j).length;
  for (const fd of f.fields) {
    if (fd.step >= 0) continue;
    const n = R.map((k, j: number) => at(j)),
      least = Math.min(...n);
    let i = -1;
    for (let j = 0; j < R.length; j++)
      if (n[j] === least && (i < 0 || suits(R[j], fd.crop) > suits(R[i], fd.crop))) i = j;
    fd.step = i;
    if (kept.has(fd)) {
      if (R[i] === fd.crop) delete fd.turn; // its pick is its course now: in its turn
      continue;
    }
    takes(fd, R[i]);
  }
}
// A new field takes the farm's rotation (with no field yet, the household's: rotationOf) and the step fewest of the farm's fields are
// at; of those, the course sown soonest from today (fallow last), then the first.
function placeField(st: State, f: Farmstead, hh: Household, fd: Field, plan?: ProjectPlan) {
  const others = f.fields.filter((q) => q !== fd),
    { key, i, crop, courses } = courseFor(st, others, hh);
  fd.rotation = key;
  fd.step = i;
  fd.crop = crop;
  if (courses) fd.courses = courses;
  // its own crops, laid out while it was made (layNew), where the farm's other fields have theirs or there is none
  if (!plan?.courses || (others.length && !courses)) return;
  const c = cal(st.t),
    R = coursesNew(plan, courses ? courses.length : plan.courses.length, c);
  fd.courses = R;
  if (plan.bare) fd.bare = bareNew(plan, R.length, c);
  fd.step = firstYear(st, fd, R, c) % R.length;
  fd.crop = R[fd.step];
}
// Farm f takes rotation `key` (rotationWhy holds), its fields staggered anew when it changes. hold: its head keeps it against the
// village's usual one, until it chooses again; key null, or a choice without hold, gives the choosing back to the rule. short: the crop
// whose seed ran out, when the rule falls back (logged once, at the change).
function takeRotation(st: State, f: Farmstead, hh: Household, key: string, { hold = false, short = null } = {}) {
  const changed = key !== null && (f.fields[0].rotation !== key || !!f.fields[0].courses);
  if (changed) restagger(f, key);
  // a farm that now sows one crop has no other to turn to after a failure (failed's own rule): what it remembers of one goes
  if (changed && f.failed && !manyCrops(ROTATIONS[key].courses)) f.failed = undefined;
  if (hold && key !== null) f.rotationBy = hh.id;
  else if (f.rotationBy === hh.id) f.rotationBy = undefined;
  if (!changed || (short === null && !hold)) return;
  log(
    st,
    short !== null
      ? `${f.name} has no seed of ${short} to sow and falls back on ${ROTATIONS[key].label}.`
      : `${f.name} now farms ${ROTATIONS[key].label}, by its head's choice.`,
    { kind: 'field', ...atFarm(f) },
  );
}
// The fields of farm f on tiles a and b exchange their courses (swapWhy holds; the verb courses, VB-351): each takes the other's step and
// crop, so the farm's fields stay staggered and the worn one rests first. Told as a rest where
// the poorer field takes the resting course (fallow, or peas) and the better one does not, as the head's own rule has it.
function swapSteps(st: State, f: Farmstead, a: number, b: number) {
  const x = fieldAt(f, a),
    y = fieldAt(f, b);
  if (!x || !y) throw new Error(`${f.name} has no field on tiles ${a} and ${b}`);
  [x.step, y.step] = [y.step, x.step];
  const crop = x.crop;
  takes(x, y.crop);
  takes(y, crop);
  const rests = worseRests(x, y);
  let how = `exchanges the courses of two fields: ${x.crop} and ${y.crop}`;
  if (rests) {
    const [poor, good] = rests.map((fd) => fd.crop);
    how = `${CROPS[poor].fallow ? 'rests its poorer field and sows' : `sows ${poor} on its poorer field and`} ${good} on the better one`;
  }
  log(st, `${f.name} ${how}.`, { kind: 'field', ...atFarm(f) });
}
// @state farmstead.fields[].step, farmstead.fields[].crop: see farmstead.fields[].rotation (sim/rotations)
// @state farmstead.failed: absent, or {crop, year}: the crop last lost on a field of the farm, to the frost or left standing, and the year
//   of cal it was lost in (VB-351): the year after, an ordinary or good head sows more of another crop (sim/rotations' fieldsChoice).
//   Kept only on a farm whose rotation has two crops or more, so a farm of barley alone holds none.
// @notstock farmstead.failed: land, buildings and their records (fields, meadows, a site's timber)
function failed(st: State, f: Farmstead | Village, fd: Field) {
  if (isVillage(f) || !manyCrops(farmCourses(f.fields))) return;
  f.failed = { crop: fd.crop, year: cal(st.t).year };
}
// The field on `tile` bears `crop` this year, out of turn (turnWhy holds): its step stays, and when the crop is in, or lost, or its
// window closes, the field goes on to its next step as after any course. Nothing is sown here: the household's work does that.
function outOfTurn(st: State, f: Farmstead, tile: number, crop: string) {
  const fd = fieldAt(f, tile);
  if (!fd) throw new Error(`${f.name} has no field on tile ${tile}`);
  takes(fd, crop);
  if (coursesOf(fd)[fd.step] === crop) delete fd.turn;
  else fd.turn = true;
  log(
    st,
    fd.turn
      ? `${f.name} ${CROPS[crop].fallow ? 'rests a field' : `sows a field with ${crop}`} out of turn this year.`
      : `${f.name} puts a field back to its turn: ${crop}.`,
    { kind: 'field', ...atFarm(f) },
  );
}
// Field fd has joined farm f (an heir's field passed on, sim/fields passField) from a farm of another rotation: it takes f's (the same on
// every field of a farm, VB-350). A crop or sheaves standing keep it: at its course where f's rotation has it, else out of turn (VB-355);
// a field with none takes the step fewest of f's fields are at that suits it best, as restagger places one.
function joinField(f: Farmstead, fd: Field) {
  const others = f.fields.filter((q) => q !== fd);
  const own = others.length ? others[0].courses : undefined; // courses of their own: it bears barley every year of as many
  if (!others.length || (fd.rotation === others[0].rotation && !own && !fd.courses)) return;
  const key = others[0].rotation,
    R = own ? own.map(() => 'barley') : ROTATIONS[key].courses;
  fd.rotation = key;
  if (own) fd.courses = R;
  else delete fd.courses;
  delete fd.bare;
  delete fd.turn;
  if (underCrop(fd)) {
    const i = R.indexOf(fd.crop);
    fd.step = i >= 0 ? i : 0;
    if (i < 0) fd.turn = true;
    return;
  }
  const n = R.map((k, j: number) => others.filter((q) => q.step === j).length),
    least = Math.min(...n);
  let i = -1;
  for (let j = 0; j < R.length; j++)
    if (n[j] === least && (i < 0 || suits(R[j], fd.crop) > suits(R[i], fd.crop))) i = j;
  fd.step = i;
  takes(fd, R[i]);
}
// Farm f's last field has gone (let go, passed on, gone back to the land: sim/fields): it remembers no lost crop (failed's own rule)
function fieldsGone(f: Farmstead) {
  if (!f.fields.length) f.failed = undefined;
}
// ---- each field's own courses (Kim, 30 Dec 2026: each field may have its own crops year by year, over one to five years) ----
// @state farmstead.fields[].bare: absent (none), or for each of `courses` whether the field is ploughed for it without dung (sim/soil)
// @state farmstead.fields[].courses: absent (its rotation's courses), or the keys of CROPS the field goes through, a year each and then
//   again from the first: set by its head's hand (the verb cropPlan), on every field of the farm and as many on each; the field's step is
//   its place in them. They go when the farm takes a rotation.
const PLAN_YEARS = 5; // the most years a farm's crops are laid out over
// How many years from this one, as the page counts them (from winter II: sim/rules shownYearOf), the harvest of the sim's year `year` lies.
const yearsTo = (year: number, c: Cal) => shownYearOf(year, 0) - shownYearOf(c.year, c.doy);
// Whether the ground of field fd is taken for the year: a crop on it, or its sowing begun, or a fallow in its summer's rest.
const taken = (fd: Field, c: Cal) =>
  underCrop(fd) || (!!CROPS[fd.crop].fallow && fd.rest !== undefined && c.season === 1);
// How many years from this one the crop on field fd is harvested, or its fallow over: a crop sown in autumn, the year after.
function takenFor(fd: Field, c: Cal) {
  const day = fd.sown ?? c.day,
    autumn = !CROPS[fd.crop].fallow && day % YEAR_DAYS >= 2 * SEASON_DAYS;
  return Math.max(
    0,
    yearsTo(c.year + Math.floor(day / YEAR_DAYS) - Math.floor(c.day / YEAR_DAYS) + (autumn ? 1 : 0), c),
  );
}
// How many years from this one field fd, its ground free, can first bear course k: a crop whose sowing window has not shut, one sown in
// autumn for the year after; a fallow whose summer has not begun.
function soonest(st: State, fd: { tile: number }, k: string, c: Cal, at = c) {
  const span = CROPS[k].fallow ? null : (sowSpan(k, st.w, fd.tile) ?? sowSpan(k)),
    last = span ? span[1] : SEASON_DAYS - 1,
    after = span && span[0] >= 2 * SEASON_DAYS ? 1 : 0;
  return Math.max(0, yearsTo(at.year + after + (doyOf(at) > last ? 1 : 0), c));
}
// The first year from this one that field fd bears its course in, laid out as `R` from this year on.
function firstYear(st: State, fd: Field, R: string[], c: Cal) {
  if (taken(fd, c)) return takenFor(fd, c);
  let j = 0;
  while (j <= R.length && soonest(st, fd, R[j % R.length], c) > j) j++;
  return j;
}
// The fields household hid is making on its own farm: its projects of a new field, by tile. A plot's are another farm's (sim/expansion).
const fieldsNew = (st: State, hid: number) =>
  projectsOf(st, 'household', hid).filter((q) => q.what === 'field' && q.steps[0].place !== undefined);
// The crops of the new field of `plan` over n years from this one: those laid out for it, else barley every year, as courseFor.
function coursesNew(plan: ProjectPlan, n: number, c: Cal) {
  const R = plan.courses ?? ['barley'],
    past = shownYearOf(c.year, c.doy) - (plan.coursesFrom ?? 0);
  return Array.from({ length: n }, (_, j) => R[(((j + past) % R.length) + R.length) % R.length]);
}
// And which of those years it is to go without dung
const bareNew = (plan: ProjectPlan, n: number, c: Cal) => {
  const B = plan.bare ?? [false],
    past = shownYearOf(c.year, c.doy) - (plan.coursesFrom ?? 0);
  return Array.from({ length: n }, (_, j) => B[(((j + past) % B.length) + B.length) % B.length]);
};
// The new field of `plan` is to bear `courses`, one a year from this one, once it is made (placeField), those of `bare` without dung.
function layNew(st: State, plan: ProjectPlan, { courses, bare, clear }: Laid, c: Cal) {
  plan.courses = [...courses];
  if (bare?.some(Boolean)) plan.bare = [...bare];
  else delete plan.bare;
  plan.coursesFrom = shownYearOf(c.year, c.doy);
  if (clear === undefined) return;
  const opens = clear ? opensAt(clear, c) : 0;
  if (opens > st.t) plan.opens = opens;
  else delete plan.opens;
}
// The game hour season `season` (0 spring, 1 summer, 2 autumn; 3, the winter before its spring) of the year `year` years from this one
// begins, as the page counts the years
const opensAt = ({ year, season }: Clear, c: Cal) =>
  (c.year - 1 + year - yearsTo(c.year, c)) * YEAR + (season === 3 ? -1 : season) * SEASON_DAYS * DAY;
// When the new field of `plan` is to be cleared, as {year, season}, or null: at once
function clearOf(st: State, plan: ProjectPlan, c: Cal): Clear | null {
  if (plan.opens === undefined || plan.opens <= st.t) return null;
  const { year, season } = cal(plan.opens);
  return { year: yearsTo(year, c) + (season === 3 ? 1 : 0), season };
}
// The first year from this one that the new field of `plan` can bear its course in, laid out as `courses`: from its clearing on
function fromNew(st: State, plan: ProjectPlan, courses: string[], c: Cal) {
  const at = clearOf(st, plan, c) ? cal(plan.opens!) : c,
    n = courses.length;
  let y = 0;
  while (y <= 2 * n + 2 && soonest(st, { tile: plan.steps[0].place! }, courses[y % n], c, at) > y) y++;
  return y;
}
// The course the new field of `plan`, its crops laid out (layNew), bears first
function firstNew(st: State, plan: ProjectPlan) {
  const c = cal(st.t),
    R = coursesNew(plan, plan.courses!.length, c);
  return R[fromNew(st, plan, R, c) % R.length];
}
type Clear = { year: number; season: number };
type Laid = { tile: number; courses: string[]; bare?: boolean[]; clear?: Clear | null };
type CropPlan = {
  years: number;
  fields: (Omit<Laid, 'bare'> & { bare: boolean[]; from: number; taken: boolean; making?: true; begun?: boolean })[];
};
// The crops of farm f's fields year by year from this one, as the crop planning mode shows and changes them: {years, fields:
// [{tile, courses, bare, from, taken, making}]}; bare: the years it goes without dung; from: the first of those years that is still to
// come on that field (those before it are over), or under way where `taken`. A crop out of turn stands in its year. A field its household is still
// making comes last, `making`: `clear`, the season its clearing waits for (null: none), `begun` once it is cleared.
// null for a farm with neither. Computed when asked, stored nowhere.
function cropPlan(st: State, fid: number): CropPlan | null {
  const f = st.farmsteads[fid],
    c = cal(st.t),
    made = f && f.household !== null ? fieldsNew(st, f.household) : [];
  if (!f || !(f.fields.length + made.length)) return null;
  const years = f.fields.length ? coursesOf(f.fields[0]).length : (made[0].courses?.length ?? 1),
    fields: CropPlan['fields'] = f.fields.map((fd) => {
      const R = coursesOf(fd),
        from = taken(fd, c) ? takenFor(fd, c) : soonest(st, fd, fd.crop, c),
        at = (j: number) => (((fd.step + j - from) % years) + years) % years,
        due = (j: number) => R[at(j)];
      return {
        tile: fd.tile,
        courses: R.map((_, j) => (fd.turn && j === from ? fd.crop : due(j))),
        bare: R.map((_, j) => !!fd.bare?.[at(j)]),
        from,
        taken: taken(fd, c),
      };
    });
  const making = made.map((plan) => {
    const tile = plan.steps[0].place!,
      courses = coursesNew(plan, years, c),
      clear = clearOf(st, plan, c),
      from = fromNew(st, plan, courses, c),
      bare = bareNew(plan, years, c);
    return { tile, courses, bare, from, taken: false, making: true as const, clear, begun: plan.open > 0 };
  });
  return { years, fields: [...fields, ...making] };
}
// Why farm f's fields cannot take the courses `fields` [{tile, courses}], each from this year on, or null: every field of it once, and any
// it is making, one to
// PLAN_YEARS years, as many on each, of crops there are; and what stands on a field stays in its year. A crop not sown in
// time waits for its next sowing, and the field's years after it move with it (sim/fields unsown). Seed is not asked (as turnWhy): a
// crop is sown with the seed held at its sowing.
function cropPlanWhy(st: State, f: Farmstead, fields: Laid[], c: Cal) {
  const now = cropPlan(st, f.id);
  if (!now) return `${f.name} has no field yet`;
  if (
    !Array.isArray(fields) ||
    !fields.length ||
    f.fields.some((fd) => !fields.some((q) => q?.tile === fd.tile)) ||
    new Set(fields.map((q) => q?.tile)).size !== fields.length
  )
    return 'the crops of every field are named, once each';
  const n = Array.isArray(fields[0].courses) ? fields[0].courses.length : 0;
  if (n < 1 || n > PLAN_YEARS) return `crops are laid out over 1 to ${PLAN_YEARS} years`;
  for (const { tile, courses, bare, clear } of fields) {
    const fd = fieldAt(f, tile),
      was = now.fields.find((q) => q.tile === tile);
    if (!was) return `${f.name} has no field on tile ${tile}`;
    if (!Array.isArray(courses) || courses.length !== n) return 'every field has its crops over as many years';
    if (bare !== undefined && (!Array.isArray(bare) || bare.length !== n || bare.some((x) => typeof x !== 'boolean')))
      return 'a field goes with dung or without it, year by year';
    const no = clear ? clearWhy(st, was, clear, c) : null;
    if (no) return no;
    const odd = courses.find((k) => typeof k !== 'string' || !Object.prototype.hasOwnProperty.call(CROPS, k));
    if (odd !== undefined) return `there is no crop ${odd}`;
    if (fd && taken(fd, c) && courses[takenFor(fd, c) % n] !== fd.crop)
      return CROPS[fd.crop].fallow
        ? 'the field lies fallow this year'
        : `the field is under ${fd.crop} until its harvest`;
    // a crop sown in autumn is chosen before that autumn is over: too late for the first year still open, unless it stood there already
    const open = soonest(st, { tile }, 'fallow', c),
      k = courses[open % n],
      had = was.courses[open % now.years];
    if (
      !was.taken &&
      n > 1 &&
      k !== had &&
      !CROPS[k].fallow &&
      CROPS[k].sow[0] === 2 &&
      soonest(st, { tile }, k, c) > open
    )
      return `it is too late for ${k} ${open ? 'next' : 'this'} year: it is sown the autumn before`;
  }
  return null;
}
// Why the field `was` of a crop plan cannot wait to be cleared until `clear`, or null: it is one being made, not cleared yet; and its stake
// would lapse unworked in CLAIMS.years.
function clearWhy(st: State, was: CropPlan['fields'][number], clear: Clear, c: Cal) {
  if (!Number.isInteger(clear.year) || ![0, 1, 2, 3].includes(clear.season))
    return 'a field is cleared in one of the seasons';
  if (!was.making) return 'the field is made already';
  if (opensAt(clear, c) <= st.t) return null; // it has come: at once
  if (was.begun) return 'the field is cleared already';
  if (opensAt(clear, c) - st.t > (CLAIMS.years - 1) * YEAR)
    return `ground is claimed for its clearing ${CLAIMS.years - 1} years ahead at most`;
  return null;
}
// Farm f's fields take the courses `fields` (cropPlanWhy holds), by its head's hand, which keeps them against the village's usual
// rotation (rotationBy). Each field is at the course of the first year it can still bear one in.
function layCrops(st: State, f: Farmstead, hh: Household, fields: Laid[]) {
  const c = cal(st.t),
    before = f.fields.some((fd) => fd.courses);
  for (const { tile, courses, bare, clear } of fields) {
    const fd = fieldAt(f, tile);
    if (!fd) {
      const plan = fieldsNew(st, hh.id).find((q) => q.steps[0].place === tile);
      if (plan) layNew(st, plan, { tile, courses, bare, clear }, c);
      continue;
    }
    fd.courses = [...courses];
    if (bare?.some(Boolean)) fd.bare = [...bare];
    else delete fd.bare;
    delete fd.turn;
    fd.step = firstYear(st, fd, courses, c) % courses.length;
    takes(fd, courses[fd.step]);
  }
  f.rotationBy = hh.id;
  if (f.failed && !manyCrops(farmCourses(f.fields))) f.failed = undefined;
  if (!before && f.fields.length)
    log(st, `${f.name} now farms each field by its own crops, by its head's choice.`, { kind: 'field', ...atFarm(f) });
}
const X_PAGE = ['cropPlan', 'PLAN_YEARS'] as const;
export {
  X_PAGE as PAGE,
  nextStep,
  restagger,
  placeField,
  takeRotation,
  swapSteps,
  failed,
  fieldsGone,
  joinField,
  outOfTurn,
  firstNew,
  cropPlan,
  cropPlanWhy,
  layCrops,
  layNew,
  PLAN_YEARS,
};

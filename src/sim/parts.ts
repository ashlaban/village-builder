// @sys sim/parts [material]: a field's work cut into parts: several tasks of the plan at one field, each so many of its patches for its own people
import type { State, Job, PawnTask, RecordStep } from '../types.ts';
import { PATCHES, patchesUnder } from './landyear.ts';
import { plantHours } from './crops.ts';
import { doneOf, lately } from './progress.ts';
import { heldFarms } from './ownership.ts';
import { headOf, taskSteps, nextStep } from './steps.ts';

// Kim, 29 Dec 2026 (thread "Review abstraction levels with Opus"): a long ploughing is planned in pieces, each its person's and its amount;
// "I want to be able to easily split and merge pieces that belong together". A field is still one job; its tasks share it out.
// @state goal.part, goal.n, goal.got @of a plant or harvest task (sim/steps, step.what.goal): absent, or the task is a part of its field's
//   work: `part` the number that tells it from the field's others (its step's id when it was made), n of the field's patches to plough and
//   sow, or to reap, by its people, `got` of them done, counted as the job is reckoned (sim/work). Its people leave the field with their
//   part done. The sheaves are brought in by the people of all its parts. Set by the plan's ops `cut` (sim/laying) and `add`.

// The goal kind whose tasks may be parts of a job of kind k that is worked by the patch
const OF: Record<string, string> = { plow: 'plant', reap: 'harvest' };
const PARTED = ['plant', 'harvest'];
type Part = PawnTask & { part: number; n: number; got: number };
const isPart = (t: PawnTask | undefined): t is Part => !!t && t.part !== undefined;
const HAIR = 1e-6;
const leftOf = (t: Part) => Math.max(0, t.n - t.got);
const open = (s: RecordStep) => leftOf(s.what.goal) > HAIR;
// The parts of goal kind `kind` at `site` in household hid's plan, in its order
const partsAt = (st: State, hid: number, kind: string, site: number): RecordStep[] =>
  st.plans?.households.has(hid)
    ? taskSteps(st, hid).filter(({ what: { goal: t } }) => isPart(t) && t.kind === kind && t.site === site)
    : [];
// The parts job j is cut into, or none
const partsOf = (st: State, j: Job): RecordStep[] =>
  OF[j.kind] && !j.common && j.owner?.type === 'household' ? partsAt(st, j.owner.id, OF[j.kind], j.site) : [];
// The hours of work one patch of field job j takes
const hoursAPatch = (j: Job) =>
  j.kind === 'reap' ? j.hours! / (j.patches ?? patchesUnder(j.field)) : plantHours(j.field.crop) / PATCHES;

// The patches task t of household hid stands for, and how many of them are done: a part's own, else its field's; PATCHES of a field not made
// yet, and of a tile whose work is not counted by the patch. `counted`: of a field, as its parts count it: to when its job was last reckoned.
function sizeOf(st: State, hid: number, t: PawnTask, counted = false) {
  if (isPart(t)) return { n: t.n, got: t.got };
  const fd = PARTED.includes(t.kind) ? fieldOn(st, hid, t.site) : null;
  if (!fd) return { n: PATCHES, got: 0 };
  const j = jobAt(st, hid, t),
    since = j && counted ? lately(st, j, j.hours!) : 0,
    left = j ? (j.hours! - doneOf(st, j, j.hours!) + since) / hoursAPatch(j) : 0;
  if (t.kind === 'plant') return { n: PATCHES, got: j ? Math.max(0, j.patches! - left) : (fd.patches ?? 0) };
  const n = patchesUnder(fd);
  return { n, got: fd.stage === 'stooks' ? n : j ? Math.max(0, n - left) : (fd.cut ?? 0) };
}
const fieldOn = (st: State, hid: number, site: number) => {
  const home = st.households[hid].farmstead;
  for (const f of [...(home === null ? [] : [st.farmsteads[home]]), ...heldFarms(st, hid)])
    for (const fd of f.fields) if (fd.tile === site) return fd;
  return null;
};
const jobAt = (st: State, hid: number, t: PawnTask) => {
  for (const j of st.jobsBy.get(`household:${hid}`) ?? []) if (OF[j.kind] === t.kind && j.site === t.site) return j;
  return undefined;
};

// The patches still to do at field `site` that are in none of its parts in household hid's plan; whole ones
const freeAt = (st: State, hid: number, kind: string, site: number) => {
  const { n, got } = sizeOf(st, hid, { kind, site }, true);
  return partsAt(st, hid, kind, site).reduce((x, s) => x - leftOf(s.what.goal), n - got);
};
const restAt = (st: State, hid: number, kind: string, site: number) => Math.floor(freeAt(st, hid, kind, site) + HAIR);
type Asked = { n?: number; part?: number; got?: number } & Record<string, unknown>;
// A plant or harvest task added at a tile (the op add's args g, sim/kinds args) where some of the field's parts are planned, or that asks
// for so many of its patches (`got` of them done already: a part laid back by an act undone): a part of what is in none ({part, n, got});
// null: the whole field; or why not.
function partAdded(st: State, id: number, kind: string, g: Asked) {
  const hid = st.pawns[id].household,
    site = g[kind] as number;
  if (hid === null || headOf(st, id) === null) return null; // the parts are of a household's plan
  const parts = partsAt(st, hid, kind, site);
  if (g.n !== undefined && !(Number.isInteger(g.n) && g.n >= 1)) return `cannot plan ${g.n} of its patches`;
  if (!parts.length && g.n === undefined) return null;
  const all = sizeOf(st, hid, { kind, site }, true),
    // no more than is done there and in no other part
    did = parts.reduce((x, s) => x - s.what.goal.got!, all.got),
    got = g.n === undefined ? 0 : Math.max(0, Math.min(g.got ?? 0, g.n, did)),
    n = Math.floor(got + Math.min((g.n ?? Infinity) - got, freeAt(st, hid, kind, site)) + HAIR);
  if (n < 1) return `all of the field at ${site} is planned already`;
  return parts.length || n < all.n ? { part: g.part ?? nextStep(st), n, got: Math.min(got, n) } : null;
}
// The share of its field's work each of `goals` (a plan's tasks at one field) is, of what is left; and that of the work in none of them
function sharesOf(st: State, hid: number, goals: PawnTask[]) {
  if (!goals.every(isPart)) return { each: goals.map((_, i) => (i ? 0 : 1)), rest: 0 };
  const rest = Math.max(0, restAt(st, hid, goals[0].kind, goals[0].site)),
    left = goals.reduce((n, t) => n + leftOf(t), rest),
    all = goals.reduce((n, t) => n + t.n, 0);
  return { each: goals.map((t) => (left > HAIR ? leftOf(t) / left : t.n / all)), rest: left > HAIR ? rest / left : 0 };
}

// Of `parts` laid one after another ({n, got}), the one a cut at patch m of them all would fall in the done work of, or undefined
function doneAt<P extends { n: number; got: number }>(parts: P[], m: number) {
  let a = 0;
  return parts.find(({ n, got }) => {
    const x = m - a;
    a += n;
    return x > 0 && x < n && x < got + HAIR;
  });
}

// ---- whose they are ----
// Of `parts`, the one pawn id works at: the first still open that names it, else the first open that names nobody, else (a hired hand) the
// first open; undefined with none open
const stint = (parts: RecordStep[], id: number) =>
  parts.find((s) => open(s) && s.who.includes(id)) || parts.find((s) => open(s) && !s.who.length) || parts.find(open);
// The members work of kind k at a field cut into parts is for, `s` one of the tasks that carry it: those of its parts still open (the sheaves:
// of all of them); none: whoever is free, as a part is given to nobody. A task that is no part: its own.
function handsOf(st: State, hid: number, k: string, s: RecordStep): number[] {
  const t = s.what.goal;
  if (!isPart(t)) return s.who;
  const all = partsAt(st, hid, t.kind, t.site),
    left = OF[k] ? all.filter(open) : all,
    of = left.length ? left : all;
  return of.some((x) => !x.who.length) ? [] : [...new Set<number>(of.flatMap((x) => x.who))];
}
// Whether goal task t has no work of kind k left, its part of it done
const over = (t: PawnTask, k: string) => isPart(t) && !!OF[k] && !(leftOf(t) > HAIR);
// The hours of work member id has left at job j by its parts: of those that name it, else of those that name nobody; Infinity: it is not cut
function hoursFor(st: State, j: Job, id: number) {
  const parts = partsOf(st, j);
  if (!parts.length) return Infinity;
  const mine = parts.filter((s) => s.who.includes(id)),
    of = mine.some(open) ? mine : parts.filter((s) => !s.who.length);
  return of.reduce((n, s) => n + leftOf(s.what.goal), 0) * hoursAPatch(j);
}

// The places of a plan's tasks in the order a pawn takes them: the plan's, the parts given to nobody after all others
const turns = (steps: RecordStep[]) => {
  const loose = (s: RecordStep) => isPart(s.what.goal) && !s.who.length,
    all = steps.map((_, i) => i);
  return [...all.filter((i) => !loose(steps[i])), ...all.filter((i) => loose(steps[i]))];
};

// ---- worked ----
// Whether the work left of job j is more than its parts': some of it is in none
const outside = (st: State, j: Job) => restAt(st, j.owner!.id as number, OF[j.kind], j.site) >= 1;
// The hands of job j have worked, [[pawn id, hours of work done]]: each at its part. The hands that are to leave it: those with their part
// done, but for one whose next work in the plan is another part of the same field, and but for the last ones, who end the job
function worked(st: State, j: Job, hands: [number, number][]): number[] {
  const parts = partsOf(st, j);
  if (!parts.length) return [];
  const per = hoursAPatch(j),
    at = hands.map(([id, h]): [number, RecordStep | undefined, number] => [id, stint(parts, id), h]);
  for (const [, s, h] of at) {
    const t = s?.what.goal as Part | undefined;
    if (t) t.got = leftOf(t) - h / per > HAIR ? t.got + h / per : t.n;
  }
  if (!parts.some(open) && !outside(st, j)) return [];
  return at.flatMap(([id, s]) => ((s && open(s)) || goesOn(st, j, parts, id) ? [] : [id]));
}
// Whether the first task of the plan member id is named for and has work left in is one of `parts`, of job j's field
const goesOn = (st: State, j: Job, parts: RecordStep[], id: number) => {
  const [next] = taskSteps(st, j.owner!.id as number).filter(
    ({ who, what: { goal: t } }) => who.includes(id) && (!isPart(t) || leftOf(t) > HAIR),
  );
  return parts.includes(next);
};
// The game hours until the first of job j's parts is done by the hands at it, [[pawn id, hours of work it does an hour]]; Infinity for none
function until(st: State, j: Job, hands: [number, number][]) {
  const parts = partsOf(st, j),
    rate = new Map<RecordStep, number>();
  if (!parts.length || (parts.length < 2 && !outside(st, j))) return Infinity;
  for (const [id, r] of hands) {
    const s = stint(parts, id);
    if (s) rate.set(s, (rate.get(s) ?? 0) + r);
  }
  const per = hoursAPatch(j);
  return Math.min(Infinity, ...[...rate].map(([s, r]) => (leftOf(s.what.goal) * per) / r));
}
// The share of the work left of job j, or of the `left` patches of a field with no job posted, that is part t's; 1 for a whole task. What its hands
// have done since the job was last reckoned is counted in, evenly.
function shareOf(st: State, t: PawnTask | undefined, j: Job | undefined, left: number) {
  if (!isPart(t)) return 1;
  if (!j) return left > 0 ? Math.min(1, leftOf(t) / left) : 0;
  const per = hoursAPatch(j),
    rest = j.hours! - doneOf(st, j, j.hours!),
    parts = partsOf(st, j),
    on = j.claims.filter((id) => stint(parts, id)?.what.goal === t).length,
    since = on ? (lately(st, j, j.hours!) * on) / j.claims.length / per : 0;
  return rest > HAIR ? Math.min(1, Math.max(0, ((leftOf(t) - since) * per) / rest)) : 0;
}
export {
  over,
  turns,
  sizeOf,
  isPart,
  leftOf,
  partsAt,
  partsOf,
  partAdded,
  freeAt,
  sharesOf,
  doneAt,
  handsOf,
  hoursFor,
  worked,
  until,
  shareOf,
};

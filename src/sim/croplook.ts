// @sys sim/croplook [derived]: what a farm's crops laid out by year would bring (Kim, 30 Dec 2026: the crop planning mode): food, dung, soil and field work
import type { Farmstead, Field, Household, State } from '../types.ts';
import type { Cal } from './rules.ts';
import { WEATHER, frostExpected } from './weather.ts';
import { cal, FIELDS, WORK, SEASON_DAYS, YEAR_DAYS, HERD, stallAhead, shownYearOf } from './rules.ts';
import { CROPS, SOIL, landFactor, soilFactor, warmthOf, wetLoss, fertility, plantHours } from './crops.ts';
import { wetNow, tilthOf, soilNow, heapNow } from './soil.ts';
import { ordinary } from './fields.ts';
import { wasBroken } from './fieldrec.ts';
import { sowSpan, lostOf } from './windows.ts';
import { herdsOf, hasTeam } from './herds.ts';
import { dungOf } from './byre.ts';
import { handsOf, yearlyRations, fieldProject } from './fieldplans.ts';
import { cropPlan } from './courses.ts';
import { frozenAt, normalDates } from './climate.ts';
import { isOpen, shareSown } from './landyear.ts';
import { goalSteps } from './kinds.ts';
import { stepEstimate } from './estimate.ts';

// A head's own reckoning on paper, for an ordinary year (FIELDS.ordinary of the yield at the normal weather; the one count of a field's
// food, for the alerts, the Projects panel and the stores too: Kim, 2 Jan 2027) and by the rules as they stand; nothing
// here is stored or drawn, and no rule reads it.
// Every amount is in whole rations, so that the fields of a year add up to it and the years to the farm's.
type Laid = {
  tile: number;
  courses: string[];
  bare?: boolean[];
  from?: number;
  taken?: boolean;
  making?: boolean;
  clear?: { year: number; season: number } | null;
};
type Row = {
  crop: string;
  over: boolean; // in before now: nothing of it is still to come
  soil: number; // the soil it grows in, its dung among it
  dung: number; // loads
  rich: boolean; // the soil takes no more dung
  again: boolean; // the same crop on its own stubble
  got: number;
  seed: number;
  food: number; // got less seed
  to: number; // the soil it leaves
};
// A season's work on one field: hours of one hand, as its head reckons them; ox: those of them the household's ox team is at
type Work = { what: 'sow' | 'plough' | 'reap' | 'clear'; crop: string; hours: number; ox: number };
// The rations crop k gives on ground of tile i in soil `soil`, in an ordinary year (sim/fields yieldParts, its weather and its losses out).
const yieldOn = (st: State, i: number, k: string, inherent: number, wet: number, soil: number, more: number) =>
  FIELDS.ordinary *
  (CROPS[k].yield ?? 0) *
  landFactor(k, inherent, wet) *
  warmthOf(st.w, i) *
  soilFactor(k, soil) *
  more;
// The soil after a year of crop k, as sim/soil wearSoil and rested have it, the fallow ploughed.
function soilAfter(k: string, soil: number) {
  const C = CROPS[k],
    gain = C.fallow ? C.mend : C.gain;
  return gain ? Math.max(soil, Math.min(SOIL.start, soil + gain)) : Math.max(SOIL.floor, soil - (C.wear ?? 0));
}
// Whether crop k is sown the autumn before its year
const winterCrop = (k: string) => !CROPS[k].fallow && CROPS[k].sow[0] === 2;
// The soil a field newly broken on tile i has (sim/fieldrec breakGround)
const newSoil = (st: State, i: number) => (wasBroken(st.w, i) ? SOIL.start : SOIL.fresh);
// The work of steps `steps` at tile i, as household hh's head reckons it for one hand (sim/estimate stepEstimate: its skill, tools and ox team),
// so that the same work has the same hours here as in the plan, on the tile's ring and in Who goes where. `on`: the field it is done on.
type Steps = NonNullable<ReturnType<typeof goalSteps>>['steps'];
function workOn(
  st: State,
  hh: Household,
  i: number,
  steps: Steps,
  on: { field: Field; farm: Farmstead } | null = null,
) {
  const out = { hours: 0, ox: 0 },
    team = hasTeam(st, hh);
  for (const x of steps) {
    const h = stepEstimate(st, hh.holder, hh.id, i, x, on, [hh.holder]).mid;
    out.hours += h;
    if (team && HERD.team.kinds.includes(x.kind)) out.ox += h;
  }
  return out;
}
const stepOf = (kind: string, hours: number) => ({ kind, hours, n: 1, job: null }) as Steps[number];
// The work left to make household hh's new field on tile i, to its breaking: the steps of its plant task (sim/fieldwork) before the sowing;
// where its head has no plan for it to stand in, those of the field's project.
function makingLeft(st: State, hh: Household, i: number) {
  const steps =
    goalSteps(st, hh.id, 'plant', i)?.steps ?? fieldProject(st, hh, i).steps.map((x) => stepOf(x.kind, x.hours ?? 0));
  return workOn(
    st,
    hh,
    i,
    steps.filter((x) => x.kind !== 'plow' && x.kind !== 'manure'),
  );
}
// The work of crop k on field s: `hours` of a job of `kind` at the norm
const cropWorkOn = (st: State, hh: Household, s: Reckoned, k: string, kind: string, hours: number) =>
  workOn(st, hh, s.q.tile, [stepOf(kind, hours)], {
    field: { ...(s.fd ?? { tile: s.q.tile }), crop: k } as Field,
    farm: st.farmsteads[hh.farmstead!],
  });
// The ploughing and sowing of `share` of field s with crop k, its loads of dung spread first
function sowingOf(st: State, hh: Household, s: Reckoned, k: string, dung = 0, share = 1) {
  const a = cropWorkOn(st, hh, s, k, 'plow', plantHours(k) * share),
    b = dung > 0 ? cropWorkOn(st, hh, s, k, 'manure', dung) : { hours: 0, ox: 0 };
  return { hours: a.hours + b.hours, ox: a.ox + b.ox };
}
// The last days of the year dung is spread, with the spring's ploughing and the autumn's (sim/soil dungTime)
const DUNG_LAST = [sowSpan('barley')![1], sowSpan('rye')![1]];
// How many years from this one the first spring lies in which dung can still be spread
const dungFrom = (c: Cal) => shownYearOf(c.year + (c.doy > DUNG_LAST[0] ? 1 : 0), 0) - shownYearOf(c.year, c.doy);
// The loads on the heap of household hh in that spring: what lies there less its rot, and what its animals leave until then.
function heapAt(st: State, hh: Household, c: Cal) {
  const left = c.doy > DUNG_LAST[0] ? (YEAR_DAYS - c.doy) / YEAR_DAYS : 0;
  return heapNow(hh) * (1 - SOIL.rot) ** left + dungOf(herdsOf(st, hh)) * stallAhead(c);
}
// The fields `laid` of farm fid (tile, courses; default as they are laid out now) reckoned year by year from this one:
// {years, first (the first with anything to come), need (rations its people eat a year), hands, heap (loads at hand, by year),
// fields: [{tile, making, rows: Row[]}],
// food (by year), work: by year [spring, summer, autumn, the winter before] of {jobs, hours, need (the days its hands are at them), days (the
// days it leaves for them)},
// now (workNow)}; null for a farm with none.
function cropLook(st: State, fid: number, laid?: Laid[]) {
  const f = st.farmsteads[fid],
    now = cropPlan(st, fid);
  if (!f || f.household === null || !now) return null;
  const hh = st.households[f.household],
    c = cal(st.t),
    plan = (laid ?? now.fields).map((q) => ({ ...now.fields.find((x) => x.tile === q.tile), ...q })),
    years = plan[0].courses.length,
    first = firstOf(plan),
    all = Array.from({ length: first + years }, (_, y) => y); // every year of the round still to come
  const S = plan.map((q) => {
    const fd = f.fields.find((x) => x.tile === q.tile),
      wet = fd ? wetNow(st, fd) : wetLoss(st.w, q.tile);
    return {
      q,
      fd,
      wet,
      from: q.from ?? 0,
      soil: fd ? soilNow(fd) : newSoil(st, q.tile),
      bore: fd ? fd.bore : undefined,
      inherent: fd ? fd.inherent : fertility(st.w, q.tile),
      tilth: fd ? 1 + tilthOf(st, fd) : 1,
      rows: [] as Row[],
    };
  });
  const heap = rowsOf(st, hh, S, all, c);
  const at = (y: number, g: (r: Row) => number) => S.reduce((n, s) => n + g(s.rows[y]), 0);
  return {
    years,
    first,
    need: Math.round(yearlyRations(st, hh)),
    hands: handsOf(st, hh),
    heap,
    dung: all.map((y) => at(y, (r) => r.dung)),
    food: all.map((y) => at(y, (r) => r.food)),
    fields: S.map((s) => ({ tile: s.q.tile, making: !s.fd, rows: s.rows })),
    work: all.map((y) => workOf(st, hh, S, y, first, f.house)),
    now: workNow(st, hh, S, first),
  };
}
type Reckoned = {
  q: Laid;
  fd?: Field;
  wet: number;
  from: number;
  soil: number;
  bore?: string;
  inherent: number;
  tilth: number;
  rows: Row[];
};
// The soil field s has as its next year begins: what its last left, else today's
const soilIn = (s: Reckoned) => s.rows.at(-1)?.to ?? s.soil;
// The crop whose stubble it then lies in; none after a fallow
function stubbleIn(s: Reckoned) {
  const last = s.rows.at(-1);
  if (!last || last.over) return s.bore;
  return CROPS[last.crop].fallow ? undefined : last.crop;
}
// Fields S in every year of `all`, their rows with the dung each is ploughed with; the loads at hand, by year.
function rowsOf(st: State, hh: Household, S: Reckoned[], all: number[], c: Cal) {
  const loads = new Map<string, number>(),
    crop = (s: Reckoned, y: number) => s.q.courses[y % s.q.courses.length],
    first = dungFrom(c),
    yearly = dungOf(herdsOf(st, hh)) * HERD.stallDays;
  // the loads to the fields `list` ploughed for year y, out of `have`; what is left
  const spread = (list: Reckoned[], y: number, have: number) => {
    const out = sharedOut(list, y, have);
    for (const [tile, n] of out) loads.set(`${tile}.${y}`, n);
    return out.reduce((left, [, n]) => left - n, have);
  };
  const heap: number[] = [];
  // this year's autumn ploughing draws on what lies there now, where its spring is past
  let lies = first > 0 && c.doy <= DUNG_LAST[1] ? heapNow(hh) : 0;
  for (const y of all) {
    if (y === first) lies = heapAt(st, hh, c) - (y > 0 ? drawn(loads, y) : 0);
    let left = Math.floor(Math.max(0, lies));
    heap.push(left + drawn(loads, y));
    const spring = S.filter((s) => !CROPS[crop(s, y)].fallow && !winterCrop(crop(s, y))),
      autumn = S.filter((s) => winterCrop(crop(s, y + 1))); // for the year after
    if (y >= first) left = spread(spring, y, left);
    for (const s of S) s.rows.push(rowOf(st, s, y, loads.get(`${s.q.tile}.${y}`) ?? 0));
    left = spread(autumn, y + 1, left);
    lies = left * (1 - SOIL.rot) + yearly;
  }
  return heap;
}
// The heap's `have` loads shared out to the fields `list` ploughed for year y, the poorest soil first (sim/soil dungWanted): [tile, loads].
function sharedOut(list: Reckoned[], y: number, have: number) {
  const due = list
    .filter((s) => y >= s.from && !(s.q.taken && y === s.from) && !s.q.bare?.[y % s.q.courses.length])
    .sort((a, b) => soilIn(a) - soilIn(b));
  let left = have;
  return due.map((s): [number, number] => {
    const n = Math.max(0, Math.min(left, Math.ceil((SOIL.cap - soilIn(s)) / SOIL.perLoad - 1e-9)));
    left -= n;
    return [s.q.tile, n];
  });
}
// The loads spread for year y so far
const drawn = (loads: Map<string, number>, y: number) =>
  [...loads].reduce((n, [k, v]) => n + (k.endsWith(`.${y}`) ? v : 0), 0);
// Field s in year y, the year after its last row, `dung` loads spread on it.
function rowOf(st: State, s: Reckoned, y: number, dung: number): Row {
  const k = s.q.courses[y % s.q.courses.length],
    over = y < s.from,
    C = CROPS[k],
    was = soilIn(s),
    soil = Math.max(was, Math.min(SOIL.cap, was + dung * SOIL.perLoad)),
    again = !C.fallow && stubbleIn(s) === k,
    stands = !!s.q.taken && y === s.from,
    row: Row = {
      crop: k,
      over,
      soil,
      dung,
      rich: was >= SOIL.cap - 1e-9,
      again,
      got: 0,
      seed: 0,
      food: 0,
      to: was,
    };
  if (over) return row;
  if (!C.fallow) {
    const n =
      !stands || !s.fd
        ? yieldOn(st, s.q.tile, k, s.inherent, s.wet, soil, s.tilth * (again ? 1 - SOIL.again : 1))
        : s.fd.stage === 'stooks'
          ? s.fd.held
          : ordinary(st, s.fd);
    row.got = Math.round(n);
    row.seed = CROPS[k].seed ?? 0;
    row.food = row.got - row.seed;
  }
  // sheaves in stooks have worn the soil already (sim/fields toStooks)
  row.to = stands && s.fd?.stage === 'stooks' ? soil : soilAfter(k, soil);
  return row;
}
// The day of the year the field work of a season begins and ends: the sowing, from the thaw to its last day; the summer; the autumn to
// the frost the head expects.
function seasonDays(st: State, i: number) {
  const span = sowSpan('barley')!;
  if (i === 0) return span[1] + 1 - Math.max(span[0], WEATHER.thaw.reduce((n, _, d) => n + d, 0) / WEATHER.thaw.length);
  if (i === 1) return SEASON_DAYS;
  return Math.min(SEASON_DAYS, frostExpected(st));
}
// The first year of the crops `plan` with anything still to come: a crop, or a field to clear
const firstOf = (plan: Laid[]) => Math.min(...plan.flatMap((q) => [q.from ?? 0, ...(q.clear ? [q.clear.year] : [])]));
// The year and the season field s is cleared in (3: the winter before that year's spring), those its head chose; else at once, this season,
// or the spring where the ground is frozen; null in an autumn whose year is over on the page (`first`, the first year shown): it is reckoned
// with the work of now.
function clearedIn(st: State, { q }: Reckoned, first: number) {
  if (q.clear) return q.clear;
  const c = cal(st.t);
  if (c.season === 3) return { year: winterOf(c), season: frozenAt(st, q.tile) ? 0 : 3 };
  return first === 0 ? { year: 0, season: c.season } : null;
}
// How many years from this one the spring after the winter lies that it is, or that comes next
const winterOf = (c: Cal) => shownYearOf(c.year + 1, 0) - shownYearOf(c.year, c.doy);
// The clearing begun at once in an autumn not among the seasons shown (clearedIn): {jobs, hours, need, days (left of the season)}, or
// null where the season is among them.
function workNow(st: State, hh: Household, S: Reckoned[], first: number) {
  const c = cal(st.t);
  if (c.season === 3 || first === 0) return null;
  const jobs: Work[] = S.filter((s) => !s.fd && !s.q.clear).map((s) => ({
    what: 'clear',
    crop: s.rows.find((r) => !r.over)?.crop ?? s.q.courses[0],
    ...makingLeft(st, hh, s.q.tile),
  }));
  return { jobs, ...timeOf(st, hh, jobs), days: SEASON_DAYS - c.sday };
}
// The days of the winter before the spring of year y on which the ground of tile i can be dug, as a normal winter freezes it (never this
// one's draw); of the winter it is, those left, from today's ground.
function winterDays(st: State, i: number, y: number) {
  const c = cal(st.t),
    here = c.season === 3 && y === winterOf(c);
  if (y < winterOf(c)) return 0;
  const { frost, thaw } = normalDates(st.w, i),
    froze = here && frozenAt(st, i);
  let n = 0;
  for (let d = here ? c.sday : 0; d < SEASON_DAYS; d++) {
    const k = SEASON_DAYS + d, // days since autumn's first
      hard = frost !== null && thaw !== null && k >= frost && k < thaw;
    if (!hard && !(froze && (thaw === null || k < thaw))) n++;
  }
  return n;
}
// The hours of a season's jobs, and the days household hh is at them, its hands sharing them; the ox team is at one field at a time
function timeOf(st: State, hh: Household, jobs: Work[]) {
  const sum = (k: 'hours' | 'ox') => jobs.reduce((n, j) => n + j[k], 0),
    hours = sum('hours'),
    hands = handsOf(st, hh);
  return { hours, need: hands ? Math.max(hours / hands, sum('ox')) / (WORK[1] - WORK[0]) : 0 };
}
// The field work of year y: [spring, summer, autumn, and the winter before them], each {jobs, hours, need, days}. A crop sown in autumn is
// sown the autumn before its year;
// after the last year the first comes again.
// A sowing begun counts as standing (sim/courses taken), but the part of its field not yet ploughed and sown is still work to do.
function workOf(st: State, hh: Household, S: Reckoned[], y: number, first: number, house: number) {
  const jobs: [Work[], Work[], Work[], Work[]] = [[], [], [], []];
  for (const s of S) {
    const row = s.rows[y],
      k = row.crop,
      H = CROPS[k].hours,
      next = s.q.courses[(y + 1) % s.q.courses.length],
      stands = !!s.q.taken && y === s.from,
      begun = s.fd && s.q.taken && isOpen(s.fd) && s.fd.patches ? 1 - shareSown(s.fd) : 0; // the share left of a sowing under way
    if (begun && y === 0)
      jobs[winterCrop(s.fd!.crop) ? 2 : 0].push({
        what: 'sow',
        crop: s.fd!.crop,
        ...sowingOf(st, hh, s, s.fd!.crop, 0, begun),
      });
    const at = s.fd ? null : clearedIn(st, s, first);
    if (at && at.year === y)
      jobs[at.season].push({
        what: 'clear',
        crop: s.q.courses[Math.max(y, s.from) % s.q.courses.length],
        ...makingLeft(st, hh, s.q.tile),
      });
    if (!row.over && CROPS[k].fallow)
      jobs[1].push({ what: 'plough', crop: k, ...cropWorkOn(st, hh, s, k, 'plow', H.plow) });
    else if (!row.over) {
      if (!winterCrop(k) && !stands) jobs[0].push({ what: 'sow', crop: k, ...sowingOf(st, hh, s, k, row.dung) });
      if (!s.fd || s.fd.stage !== 'stooks' || !stands)
        jobs[lostOf(k) ? 1 : 2].push({ what: 'reap', crop: k, ...cropWorkOn(st, hh, s, k, 'reap', H.reap ?? 0) });
    }
    const sown = !!s.q.taken && y + 1 === s.from; // the autumn's sowing done already
    if (winterCrop(next) && !sown && y + 1 >= s.from)
      jobs[2].push({
        what: 'sow',
        crop: next,
        ...sowingOf(st, hh, s, next, s.rows[y + 1]?.dung ?? 0),
      });
  }
  return jobs.map((list, i) => ({
    jobs: list,
    ...timeOf(st, hh, list),
    days: i === 3 ? winterDays(st, house, y) : seasonDays(st, i),
  }));
}
// What a new field of farm fid on tile i would bring in its first year of crop k: rations, its seed taken off
const newFood = (st: State, i: number, k: string) =>
  Math.round(CROPS[k].fallow ? 0 : yieldOn(st, i, k, fertility(st.w, i), wetLoss(st.w, i), newSoil(st, i), 1)) -
  (CROPS[k].seed ?? 0);
// {food: newFood, hours (of one hand, to make it, plough it and sow it: the whole of its plant task)}
function newGround(st: State, fid: number, i: number, k: string) {
  const hh = st.households[st.farmsteads[fid].household!],
    sowing = CROPS[k].fallow ? 0 : workOn(st, hh, i, [stepOf('plow', plantHours(k))]).hours;
  return { food: newFood(st, i, k), hours: makingLeft(st, hh, i).hours + sowing };
}
const X_PAGE = ['cropLook', 'newGround', 'winterDays'] as const;
export { X_PAGE as PAGE, cropLook, newFood, newGround, winterDays };

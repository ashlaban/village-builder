// @sys sim/croplook [derived]: what a farm's crops laid out by year would bring (Kim, 30 Dec 2026: the crop planning mode): food, dung, soil and field work
import type { Field, Household, State } from '../types.ts';
import type { Cal } from './rules.ts';
import { WEATHER, frostExpected } from './weather.ts';
import { cal, WORK, SEASON_DAYS, YEAR_DAYS, HERD, stallAhead, shownYearOf } from './rules.ts';
import { CROPS, SOIL, landFactor, soilFactor, warmthOf, wetLoss, fertility, plantHours } from './crops.ts';
import { wetNow, tilthOf, soilNow, heapNow } from './soil.ts';
import { standing } from './fields.ts';
import { wasBroken } from './fieldrec.ts';
import { projectsOf } from './projects.ts';
import { sowSpan, lostOf } from './windows.ts';
import { herdsOf } from './herds.ts';
import { dungOf } from './byre.ts';
import { handsOf, yearlyRations, fieldProject } from './fieldplans.ts';
import { cropPlan } from './courses.ts';
import { frozenAt, normalDates } from './climate.ts';
import { isOpen, shareSown } from './landyear.ts';

// A head's own reckoning on paper, at the normal weather and the rules as they stand; nothing here is stored or drawn, and no rule reads it.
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
type Work = { what: 'sow' | 'plough' | 'reap' | 'clear'; crop: string; hours: number };
// The rations crop k gives on ground of tile i in soil `soil`, at the normal weather (sim/fields yieldParts, its weather and its losses out).
const yieldOn = (st: State, i: number, k: string, inherent: number, wet: number, soil: number, more: number) =>
  (CROPS[k].yield ?? 0) * landFactor(k, inherent, wet) * warmthOf(st.w, i) * soilFactor(k, soil) * more;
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
// The hours left to make household hh's new field on tile i: of its project's steps still to do, or of all of them where none is begun.
function makingLeft(st: State, hh: Household, i: number) {
  const plan = projectsOf(st, 'household', hh.id).find((q) => q.what === 'field' && q.steps[0].place === i),
    steps = plan ? plan.steps.slice(plan.open) : fieldProject(st, hh, i).steps;
  return steps.reduce((n, x) => n + (x.hours ?? 0), 0);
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
// food (by year), work: by year [spring, summer, autumn, the winter before] of {jobs, hours, days (the days it leaves for them)},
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
          : standing(st, s.fd);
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
// The clearing begun at once in an autumn not among the seasons shown (clearedIn): {jobs, hours, days (left of the season), dayHours}, or
// null where the season is among them.
function workNow(st: State, hh: Household, S: Reckoned[], first: number) {
  const c = cal(st.t);
  if (c.season === 3 || first === 0) return null;
  const jobs: Work[] = S.filter((s) => !s.fd && !s.q.clear).map((s) => ({
    what: 'clear',
    crop: s.rows.find((r) => !r.over)?.crop ?? s.q.courses[0],
    hours: makingLeft(st, hh, s.q.tile),
  }));
  return { jobs, hours: hoursOf(jobs), days: SEASON_DAYS - c.sday, dayHours: WORK[1] - WORK[0] };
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
const hoursOf = (jobs: Work[]) => jobs.reduce((n, j) => n + j.hours, 0);
// The field work of year y: [spring, summer, autumn, and the winter before them], each {jobs, hours, days}. A crop sown in autumn is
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
        hours: plantHours(s.fd!.crop) * begun,
      });
    const at = s.fd ? null : clearedIn(st, s, first);
    if (at && at.year === y)
      jobs[at.season].push({
        what: 'clear',
        crop: s.q.courses[Math.max(y, s.from) % s.q.courses.length],
        hours: makingLeft(st, hh, s.q.tile),
      });
    if (!row.over && CROPS[k].fallow) jobs[1].push({ what: 'plough', crop: k, hours: H.plow });
    else if (!row.over) {
      if (!winterCrop(k) && !stands) jobs[0].push({ what: 'sow', crop: k, hours: H.plow + (H.sow ?? 0) + row.dung });
      if (!s.fd || s.fd.stage !== 'stooks' || !stands)
        jobs[lostOf(k) ? 1 : 2].push({ what: 'reap', crop: k, hours: H.reap ?? 0 });
    }
    const sown = !!s.q.taken && y + 1 === s.from; // the autumn's sowing done already
    if (winterCrop(next) && !sown && y + 1 >= s.from)
      jobs[2].push({
        what: 'sow',
        crop: next,
        hours: CROPS[next].hours.plow + (CROPS[next].hours.sow ?? 0) + (s.rows[y + 1]?.dung ?? 0),
      });
  }
  return jobs.map((list, i) => ({
    jobs: list,
    hours: hoursOf(list),
    days: i === 3 ? winterDays(st, house, y) : seasonDays(st, i),
    dayHours: WORK[1] - WORK[0],
  }));
}
// What a new field of farm fid on tile i would bring in its first year of crop k: {food (rations, its seed taken off), hours (to make it)}.
function newGround(st: State, fid: number, i: number, k: string) {
  const f = st.farmsteads[fid],
    hh = st.households[f.household!],
    n = CROPS[k].fallow ? 0 : yieldOn(st, i, k, fertility(st.w, i), wetLoss(st.w, i), newSoil(st, i), 1);
  return { food: Math.round(n) - (CROPS[k].seed ?? 0), hours: makingLeft(st, hh, i) };
}
const X_PAGE = ['cropLook', 'newGround', 'winterDays'] as const;
export { X_PAGE as PAGE, cropLook, newGround, winterDays };

// @sys sim/livelihood [material]: what a household's place carries (sim/carry's rule, Kim, 14 Dec 2026): its own fields and the free
// farmable land within FIELD_REACH it may break, its hay meadows and the herd they feed (sim/meadows meadowOptions), and its fishing (from
// its boat where it has one), filled to its year's rations within what its hands can till and its people can work. Reads only: read by
// tools/carry.js beside what each year took, and by the household's panel.
import type { Household, State } from '../types.ts';
import { BUILD, WORK, YEAR_DAYS } from './rules.ts';
import { clearable } from './crops.ts';
import { siteFetch } from './water.ts';
import { workRate } from './roles.ts';
import { AGES } from './ages.ts';
import { age } from './records.ts';
import { stock } from './fish.ts';
import { FIELD_REACH, farmedLand } from './layout.ts';
import { freeFor } from './territory.ts';
import * as Land from './land.ts';
import { BOAT, fishingPlace } from './drying.ts';
import { yearlyRations, fieldsWorkable, makingHours, builtTiles, SITE } from './fieldplans.ts';
import { wooded, FELL_HOURS, GRUB_HOURS } from './forest.ts';
import { meadowOptions, MEADOW_MAX } from './meadows.ts';
import { fieldOptions, fishOptions, fill, siteCarry, type Carry, type CarryOption } from './carry.ts';

// The most a household's people can work a year (Kim, 14 Dec 2026): the working day (sim/rules WORK) every day of the year for each
// member of AGES.child and over, not retired, at its rate (sim/roles workRate: a hand 1, a child less), less the day's water for them
// all (sim/water siteFetch, the land's walk to fresh water from the house). Other chores (firewood, cooking) are not taken off yet.
function labourOf(st: State, hh: Household, house: number) {
  let hours = 0,
    n = 0;
  for (const id of hh.members) {
    const p = st.pawns[id];
    if (p.died !== null) continue;
    n++;
    const y = age(st, p);
    if (y >= AGES.child && !p.retired) hours += workRate(p.role, y) * (WORK[1] - WORK[0]) * YEAR_DAYS;
  }
  return Math.max(0, hours - YEAR_DAYS * siteFetch(st.w, house, n));
}
// The houses standing, as a test of a tile (what a water's fish are shared by).
function housesOf(st: State) {
  const at = new Set(st.farmsteads.map((f) => f.house));
  return (t: number) => at.has(t);
}
// The hay meadows of a farm (or of a site's house before a farm stands there): sim/meadows' options, as rations an hour.
function meadowsOf(st: State, hh: Household | null, house: number, built = builtTiles(st)): CarryOption[] {
  const f = hh && hh.farmstead !== null ? st.farmsteads[hh.farmstead] : null;
  const free = f ? (t: number) => freeFor(st, t, f.village) : undefined; // as sim/meadows chooseMeadow asks
  return meadowOptions(st, f, house, free, built).map((m) => ({
    kind: 'meadow',
    tile: m.tile,
    perHour: m.rations / m.hours,
    hours: m.hours,
    own: m.own,
  }));
}
// What household hh's place carries (sim/carry Carry), or null without a farm. The land it may break is that its head would choose from
// (sim/fieldplans chooseTile: no other's land or claim, no house or green there, inside its farm's block).
function carryOf(st: State, hh: Household): Carry | null {
  if (hh.farmstead === null) return null;
  const f = st.farmsteads[hh.farmstead],
    w = st.w,
    own = new Set(f.fields.map((fd) => fd.tile)),
    place = fishingPlace(st, hh, f),
    free = (t: number) => freeFor(st, t, f.village),
    built = builtTiles(st),
    may = farmedLand(w, st.villages, st.villages[f.village], f.house, st),
    boatWater = place && place.boat ? place.water : -1;
  const options = fieldOptions(
    w,
    f.house,
    FIELD_REACH,
    (t) => own.has(t) || (clearable(w, t) && Land.bar(st, t, 'field', free, built, may) === null), // a wood it may break as well (as siteCarry reads it)
    (t) => own.has(t),
  );
  options.push(
    ...meadowsOf(st, hh, f.house, built),
    ...fishOptions(
      w,
      f.house,
      (j) => stock(st, j),
      (j) => (j === boatWater ? BOAT.catch : 1),
      housesOf(st),
    ),
  );
  const people = hh.members.filter((id) => st.pawns[id].died === null).length;
  return fill(options, yearlyRations(st, hh), people, fieldsWorkable(st, hh), labourOf(st, hh, f.house), {
    meadow: MEADOW_MAX,
  });
}
// What a free site h carries in play (a plot's site, the House sites overlay): sim/carry siteCarry over the land `free` allows (by
// default: not in use), the fishing at its stocks now, shared with the `houses` standing (housesOf; it and `built`, sim/fieldplans
// builtTiles, are made once by a caller that asks of many tiles), and the meadows it could make; its water `fetch` hours a day.
// A wood is read as the ground it is once felled and grubbed (sim/crops clearable), as the generator's sites read it (sim/layout
// siteRank; Kim, 20 Dec).
function siteCarried(
  st: State,
  h: number,
  free = (t: number) => !st.used.has(t),
  fetch?: number,
  houses = housesOf(st),
  built?: Set<number>,
) {
  if (!clearable(st.w, h) || !free(h)) return null; // as siteCarry says, before the meadows are searched: most of a map is no site
  const most = { meadow: MEADOW_MAX };
  return siteCarry(st.w, h, FIELD_REACH, free, fetch, meadowsOf(st, null, h, built), (j) => stock(st, j), most, houses);
}

// The start-up cost of founding a farm on free site h whose reckoning is c (siteCarried; Kim, 20 Dec 2026): the hours of work before its
// first harvest, the cottage's (BUILD.house, its timber felled included; a wood under it felled and grubbed first) and the making of each
// field the reckoning took (sim/fieldplans makingHours: a wood felled and grubbed, the clearing, the breaking, less its timber's worth),
// as the head reckons a new field. Null where c carries nobody (no fields chosen to make).
function siteStartup(st: State, h: number, c: Carry | null) {
  if (!c || c.perPerson === null) return null;
  let hours = wooded(st.w, h) ? FELL_HOURS + GRUB_HOURS : 0;
  for (const v of Object.values(BUILD.house.cottage)) hours += v;
  for (const o of c.taken) if (o.kind === 'field' && !o.own) hours += makingHours(st, o.tile);
  return hours;
}
// What a site costs a person a year with its start-up (siteStartup) spread over the years the head spreads a field's making over
// (sim/fieldplans SITE.years), as the House sites overlay ranks sites (Kim, 20 Dec 2026: colour by the start-up too). Null where c
// carries nobody.
const siteYearly = (c: Carry | null, startup: number | null) =>
  !c || c.perPerson === null || startup === null ? null : c.perPerson + startup / (SITE.years * c.people);
// The meadows a free site h could make, as sim/carry options (a plot's site).
const siteMeadows = (st: State, h: number) => meadowsOf(st, null, h);

export { carryOf, labourOf, siteCarried, siteStartup, siteYearly, siteMeadows, housesOf };

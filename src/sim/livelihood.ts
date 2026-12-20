// @sys sim/livelihood [material]: what a household's place carries (sim/carry's rule, Kim, 14 Dec 2026): its own fields and the free
// farmable land within FIELD_REACH it may break, its hay meadows and the herd they feed (sim/meadows meadowOptions), and its fishing (from
// its boat where it has one), filled to its year's rations within what its hands can till and its people can work. Reads only: read by
// tools/carry.js beside what each year took, and by the household's panel.
import type { Household, State } from '../types.ts';
import { WORK, YEAR_DAYS } from './rules.ts';
import { openGround as farmable, clearable } from './crops.ts';
import { siteFetch } from './water.ts';
import { workRate } from './roles.ts';
import { AGES } from './ages.ts';
import { age } from './records.ts';
import { stock } from './fish.ts';
import { FIELD_REACH } from './layout.ts';
import { BOAT, fishingPlace } from './drying.ts';
import { yearlyRations, fieldsWorkable } from './fieldplans.ts';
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
function meadowsOf(st: State, hh: Household | null, house: number): CarryOption[] {
  const f = hh && hh.farmstead !== null ? st.farmsteads[hh.farmstead] : null;
  return meadowOptions(st, f, house).map((m) => ({
    kind: 'meadow',
    tile: m.tile,
    perHour: m.rations / m.hours,
    hours: m.hours,
    own: m.own,
  }));
}
// What household hh's place carries (sim/carry Carry), or null without a farm.
function carryOf(st: State, hh: Household): Carry | null {
  if (hh.farmstead === null) return null;
  const f = st.farmsteads[hh.farmstead],
    w = st.w,
    own = new Set(f.fields.map((fd) => fd.tile)),
    place = fishingPlace(st, hh, f),
    boatWater = place && place.boat ? place.water : -1;
  const options = fieldOptions(
    w,
    f.house,
    FIELD_REACH,
    (t) => own.has(t) || (farmable(w, t) && !st.used.has(t)),
    (t) => own.has(t),
  );
  options.push(
    ...meadowsOf(st, hh, f.house),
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
// default: not in use), the fishing at its stocks now and the meadows it could make; its water `fetch` hours a day. A wood is read as
// the ground it is once felled and grubbed (sim/crops clearable), as the generator's sites read it (sim/layout siteRank; Kim, 20 Dec).
function siteCarried(st: State, h: number, free = (t: number) => !st.used.has(t), fetch?: number) {
  return siteCarry(
    st.w,
    h,
    FIELD_REACH,
    free,
    fetch,
    meadowsOf(st, null, h),
    (j) => stock(st, j),
    { meadow: MEADOW_MAX },
    clearable,
  );
}

// The meadows a free site h could make, as sim/carry options (a plot's site).
const siteMeadows = (st: State, h: number) => meadowsOf(st, null, h);

export { carryOf, labourOf, siteCarried, siteMeadows, housesOf };

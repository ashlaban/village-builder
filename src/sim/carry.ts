// @sys sim/carry [material]: what a household's place can carry (Kim, 14 Dec 2026): the hours of work a person a year that feeding the
// household takes there. Its ways to food within reach are options, each giving so many rations an hour (walks counted) and taking at
// most so many hours a year; they are filled best first until the household's year of rations is met. The score is the hours they
// take over its people; a place whose options run out first, or whose hands cannot work them, does not carry the household (null).
// The ways so far: fields (its own, and free farmable land within FIELD_REACH it may break), hay meadows and the herd they feed
// (sim/meadows meadowOptions) and fishing (each water a bank within FISH.reach borders). Crafts, mining and trade come later as further
// options (Kim: skills may scale them).
// Reads only; nothing calls it in play yet: the household's estimate (tools/carry.js, beside what each year took) and, later, the
// house sites. Cost: the tiles within FIELD_REACH and FISH.reach of the house (about 60 and 130), a few hundred microseconds.
import type { Farmstead, Household, State } from '../types.ts';
import { FIELDS, FISH, SPEED, WORK, YEAR_DAYS } from './rules.ts';
import { siteFetch } from './water.ts';
import { workRate } from './roles.ts';
import { AGES } from './ages.ts';
import { age } from './records.ts';
import { CROPS, openGround as farmable, fertility, wetLoss, landFactor } from './crops.ts';
import { bfs } from './hex.ts';
import { passable } from './walking.ts';
import { FIELD_REACH } from './layout.ts';
import { isWater, runsDown, stock } from './fish.ts';
import { KINDS as FISH_KINDS, BOAT, fishingPlace } from './drying.ts';
import { yearlyRations, fieldsWorkable } from './fieldplans.ts';
import { meadowOptions, MEADOW_MAX } from './meadows.ts';

// @tunable CARRY (Proposed, 14 Dec 2026): `trips`, the walks out and back to a field a year (as sim/layout FARM_SITE); `people`, the
// household a free site is reckoned for (two adults and three children); `hands`, its working hands.
const CARRY = { trips: 10, people: { adults: 2, children: 3 }, hands: 2 };
const REF = CROPS.barley; // the reference crop: every field reckoned as barley every year
let fieldWork = 0;
for (const h of Object.values(REF.hours)) fieldWork += h;

export type CarryOption = {
  kind: 'field' | 'fish' | 'meadow';
  tile: number;
  perHour: number;
  hours: number;
  own: boolean;
};
export type Carry = {
  need: number; // rations a year
  people: number;
  options: CarryOption[]; // best first
  used: { kind: string; hours: number; rations: number }[]; // by kind, what filling took
  hours: number; // hours a year the need takes, or what the options give when they run out
  labour: number; // the most its people can work at it a year: their working hours, less the day's water
  rations: number; // what the options filled give (need, or less)
  perPerson: number | null; // hours a person a year; null: the place does not carry the household
  // why not: 'land' (options run out), 'fields' (more fields than its hands can till in the sowing), 'hands' (more hours than its labour)
  short: string | null;
};

// A field on tile t, d steps from the house: barley's net rations at FIELDS.expect of its yield, over its work and walks.
function fieldOption(st: State, t: number, d: number, own: boolean): CarryOption | null {
  const w = st.w,
    net = REF.yield * landFactor('barley', fertility(w, t), wetLoss(w, t)) * FIELDS.expect - REF.seed,
    hours = fieldWork + (2 * CARRY.trips * d) / SPEED;
  return net > 0 ? { kind: 'field', tile: t, perHour: net / hours, hours, own } : null;
}
// The fishing options of a house: each water tile beside a bank within FISH.reach steps, from its nearest bank; a trip's catch at its
// stock now (BOAT.catch from the household's boat on that water), over the trip and the walk. Its hours: a sea's or large lake's all the
// fishing season (bounded by hands, not water); water that runs down, the trips its recovery bears a year, shared by the houses
// whose reach borders it.
function fishOptions(st: State, house: number, boatWater = -1): CarryOption[] {
  const w = st.w,
    { dist } = bfs(w, house, FISH.reach, (j: number) => passable(w, j)),
    near = new Map<number, number>();
  for (const [t, d] of dist) {
    if (w.river[t] || isWater(w, t)) continue;
    for (let k = 0; k < 6; k++) {
      const j = w.nb[t * 6 + k];
      if (isWater(w, j) && !(near.get(j)! <= d)) near.set(j, d);
    }
  }
  const trip = FISH_KINDS.fish.hours ?? 3,
    season = (YEAR_DAYS * 3) / 4, // spring to autumn
    out: CarryOption[] = [];
  for (const [j, d] of near) {
    const s = stock(st, j);
    if (s < FISH.least) continue;
    const hours = trip + (2 * d) / SPEED,
      n = FISH.trip * s * (j === boatWater ? BOAT.catch : 1);
    let cap = season * 12;
    if (runsDown(w, j)) cap = ((FISH.recover * YEAR_DAYS) / FISH.take / sharers(st, j)) * hours;
    out.push({ kind: 'fish', tile: j, perHour: n / hours, hours: cap, own: false });
  }
  return out;
}
// The hay meadows of farm f (or of a site's house): sim/meadows' options, as rations an hour.
const meadowsOf = (st: State, f: Farmstead | null, house: number): CarryOption[] =>
  meadowOptions(st, f, house).map((m) => ({
    kind: 'meadow',
    tile: m.tile,
    perHour: m.rations / m.hours,
    hours: m.hours,
    own: m.own,
  }));
// The houses within FISH.reach steps of water tile j (at least 1): those that share what it bears.
function sharers(st: State, j: number) {
  const w = st.w;
  let n = 0;
  for (const t of bfs(w, j, FISH.reach + 1, (i: number) => passable(w, i) || i === j).dist.keys())
    if (w.dev[t] === 3) n++;
  return Math.max(1, n);
}
// Fill the options best first to `need` rations, with at most `fields` fields.
function fill(options: CarryOption[], need: number, people: number, fields: number, labour: number): Carry {
  options.sort((a, b) => b.perHour - a.perHour);
  const used = new Map<string, { kind: string; hours: number; rations: number }>();
  let left = need,
    hours = 0,
    tilled = 0,
    mown = 0,
    short: string | null = null;
  for (const o of options) {
    if (left <= 0) break;
    if (o.kind === 'field') {
      if (tilled >= fields) {
        short = 'fields';
        continue;
      }
      tilled++;
    }
    if (o.kind === 'meadow' && mown++ >= MEADOW_MAX) continue;
    const h = Math.min(o.hours, left / o.perHour),
      u = used.get(o.kind) ?? { kind: o.kind, hours: 0, rations: 0 };
    u.hours += h;
    u.rations += h * o.perHour;
    used.set(o.kind, u);
    hours += h;
    left -= h * o.perHour;
  }
  if (left <= 1e-9 && hours > labour) short = 'hands';
  else if (left > 1e-9) short = short ?? 'land';
  else short = null;
  const carried = short === null;
  return {
    need,
    people,
    options,
    used: [...used.values()],
    hours,
    labour,
    rations: need - Math.max(0, left),
    perPerson: carried && people > 0 ? hours / people : null,
    short,
  };
}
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
// What household hh's place carries: its own fields and the free farmable land within FIELD_REACH of its house, and its fishing; its
// year's rations (sim/fieldplans yearlyRations); as many fields as its hands can till (fieldsWorkable). Null without a farm.
function carryOf(st: State, hh: Household): Carry | null {
  if (hh.farmstead === null) return null;
  const f = st.farmsteads[hh.farmstead],
    own = new Set(f.fields.map((fd) => fd.tile)),
    options: CarryOption[] = [];
  for (const [t, d] of bfs(st.w, f.house, FIELD_REACH, () => true).dist) {
    if (d === 0 || !(own.has(t) || (farmable(st.w, t) && !st.used.has(t)))) continue;
    const o = fieldOption(st, t, d, own.has(t));
    if (o) options.push(o);
  }
  options.push(...meadowsOf(st, f, f.house));
  const place = fishingPlace(st, hh, f);
  options.push(...fishOptions(st, f.house, place && place.boat ? place.water : -1));
  const people = hh.members.filter((id) => st.pawns[id].died === null).length;
  return fill(options, yearlyRations(st, hh), people, fieldsWorkable(st, hh), labourOf(st, hh, f.house));
}
// What a free site h carries for a household of CARRY.people (CARRY.hands hands): the free farmable land within FIELD_REACH, and the
// fishing. Null where no house may stand.
function siteCarry(st: State, h: number): Carry | null {
  const w = st.w;
  if (!farmable(w, h) || st.used.has(h)) return null;
  const options: CarryOption[] = [];
  for (const [t, d] of bfs(w, h, FIELD_REACH, () => true).dist) {
    if (d === 0 || !farmable(w, t) || st.used.has(t)) continue;
    const o = fieldOption(st, t, d, false);
    if (o) options.push(o);
  }
  options.push(...meadowsOf(st, null, h), ...fishOptions(st, h));
  const { adults, children } = CARRY.people,
    need = YEAR_DAYS * (adults * st.ECON.ration.adult + children * st.ECON.ration.child);
  const labour = CARRY.hands * (WORK[1] - WORK[0]) * YEAR_DAYS - YEAR_DAYS * siteFetch(w, h, adults + children);
  return fill(options, need, adults + children, Math.floor(CARRY.hands * FIELDS.perHand), labour);
}

export { CARRY, carryOf, siteCarry };

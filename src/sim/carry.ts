// @sys sim/carry [kernel]: what a place carries (Kim, 14 Dec 2026): the hours of work a person a year that feeding a household takes there.
// Its ways to food within reach are options, each giving so many rations an hour (walks counted) and taking at most so many hours a
// year; they are filled best first until the household's year of rations is met. The score is the hours they take over its people; a
// place whose options run out first, whose fields are more than its hands can till in the sowing, or whose hours are more than its
// people can work, does not carry the household (perPerson null). Ways: fields (fieldOption), fishing (fishOptions), and whatever a
// caller adds (sim/livelihood adds the hay meadows and the herd they feed; crafts, mining and trade later, skills scaling them).
// One rule for a free site (siteCarry: the generator, a plot, the House sites overlay) and a household's place (sim/livelihood carryOf).
// Reads only. Cost: the tiles within the field reach and FISH.reach of the house (about 60 and 130), a few hundred microseconds.
import type { World } from '../types.ts';
import { ECON, FIELDS, FISH, SPEED, WORK, YEAR_DAYS } from './rules.ts';
import { CROPS, clearable, fertility, wetLoss, landFactor, warmthOf } from './crops.ts';
import { bfs, spread } from './hex.ts';
import { walkable, passable } from './walking.ts';
import { siteLack } from './water.ts';
import { isWater, runsDown } from './fish.ts';

// @tunable CARRY (Proposed, 14 Dec 2026): `trips`, the walks out and back to a field a year (as sim/layout FARM_SITE); `people`, the
// household a free site is reckoned for (two adults and three children; Kim: a default for a new site); `hands`, its working hands;
// `fishTrip`, a fishing trip's hours (sim/drying's kind fish); `season`, the share of the year fish are caught (spring to autumn).
const CARRY = { trips: 10, people: { adults: 2, children: 3 }, hands: 2, fishTrip: 3, season: 0.75 };
const REF = CROPS.barley; // the reference crop: every field reckoned as barley every year
let fieldWork = 0;
for (const h of Object.values(REF.hours)) fieldWork += h;

export type CarryOption = { kind: string; tile: number; perHour: number; hours: number; own: boolean };
export type Carry = {
  need: number; // rations a year
  people: number;
  options: CarryOption[]; // best first
  used: { kind: string; hours: number; rations: number }[]; // by kind, what filling took
  taken: CarryOption[]; // the options filling took, best first (a site's fields: what founding it makes, sim/livelihood siteStartup)
  hours: number; // hours a year the need takes, or what the options give when they run out
  labour: number; // the most its people can work a year: their working hours, less the day's water
  rations: number; // what the options filled give (need, or less)
  perPerson: number | null; // hours a person a year; null: the place does not carry the household
  // why not: 'land' (options run out), 'fields' (more fields than its hands can till in the sowing), 'hands' (more hours than its labour)
  short: string | null;
};

// A sown crop's net rations a year on a field whose land gives `land` of its full yield (1: middling meadow), at FIELDS.expect of it, its
// seed taken off; and the grown people it feeds the year round (below 0 on land that does not give the seed back).
const netOf = (land: number, crop = 'barley') => {
    const C = CROPS[crop] as typeof REF;
    return C.yield * land * FIELDS.expect - C.seed;
  },
  feeds = (land: number, crop = 'barley') => netOf(land, crop) / (YEAR_DAYS * ECON.ration.adult);
// The share of its full yield tile t's land gives a crop: by the crop's answer to its fertility and wetness, and its summers' warmth.
const landOf = (w: World, t: number, crop = 'barley') =>
  landFactor(crop, fertility(w, t), wetLoss(w, t)) * warmthOf(w, t);
// A field on tile t, d steps from the house: its net rations over its work and walks.
function fieldOption(w: World, t: number, d: number, own = false): CarryOption | null {
  const net = netOf(landOf(w, t)),
    hours = fieldWork + (2 * CARRY.trips * d) / SPEED;
  return net > 0 ? { kind: 'field', tile: t, perHour: net / hours, hours, own } : null;
}
// The fields round house h: every tile within `reach` steps but the house's that `ok` allows (farmable land the household holds or may
// break), as fieldOption.
const anywhere = () => true;
function fieldOptions(w: World, h: number, reach: number, ok: (t: number) => boolean, own = (t: number) => false) {
  const out: CarryOption[] = [];
  const { tiles, depth } = spread(w, h, reach, anywhere); // no `ok` searches: the steps stand
  for (const t of tiles) {
    const d = depth[t];
    if (d === 0 || !ok(t)) continue;
    const o = fieldOption(w, t, d, own(t));
    if (o) out.push(o);
  }
  return out;
}
// The fishing options of a house: each water tile beside a bank within FISH.reach steps, from its nearest bank; a trip's catch at its
// stock (`stockOf`: sim/fish stock in play; full by default, as a generated world's are) times `boat(j)` (sim/drying BOAT.catch from
// the household's boat), over the trip and the walk. Its hours: a sea's or large lake's all the fishing season (bounded by hands, not
// water); water that runs down, the trips its recovery bears a year, shared by this house and the other `houses` within FISH.reach of it
// (none known by default: the generator's world, whatever a run before it marked on it).
function fishOptions(
  w: World,
  house: number,
  stockOf = (j: number) => 1,
  boat = (j: number) => 1,
  houses?: (t: number) => boolean,
) {
  const { tiles, depth } = spread(w, house, FISH.reach, walkable(w)),
    near = new Map<number, number>();
  for (const t of tiles) {
    const d = depth[t];
    if (w.river[t] || isWater(w, t)) continue;
    for (let k = 0; k < 6; k++) {
      const j = w.nb[t * 6 + k];
      if (isWater(w, j) && !(near.get(j)! <= d)) near.set(j, d);
    }
  }
  const out: CarryOption[] = [];
  for (const [j, d] of near) {
    const s = stockOf(j);
    if (s < FISH.least) continue;
    const hours = CARRY.fishTrip + (2 * d) / SPEED,
      n = FISH.trip * s * boat(j);
    let cap = CARRY.season * YEAR_DAYS * (WORK[1] - WORK[0]);
    if (runsDown(w, j)) cap = ((FISH.recover * YEAR_DAYS) / FISH.take / sharers(w, j, house, houses)) * hours;
    out.push({ kind: 'fish', tile: j, perHour: n / hours, hours: cap, own: false });
  }
  return out;
}
// How many share what water tile j bears: the house asked for, standing or not yet (a site), and the other houses within FISH.reach
// steps of the water. Each water is searched once for a test `houses`, which a caller makes once for all the sites it compares (sim/livelihood
// housesOf): neighbouring sites ask of the same waters.
const BY_WATER = new WeakMap<(t: number) => boolean, Map<number, number[]>>(); // lint-allow: closure derived from the world and the test
function sharers(w: World, j: number, house: number, houses?: (t: number) => boolean) {
  if (!houses) return 1;
  let kept = BY_WATER.get(houses);
  if (!kept) BY_WATER.set(houses, (kept = new Map()));
  let near = kept.get(j);
  if (!near) {
    near = [...bfs(w, j, FISH.reach + 1, (i: number) => passable(w, i) || i === j).dist.keys()].filter(houses);
    kept.set(j, near);
  }
  return near.includes(house) ? near.length : near.length + 1;
}
// Fill the options best first to `need` rations, with at most `fields` fields, `most[kind]` of any other kind, and `labour` hours.
function fill(
  options: CarryOption[],
  need: number,
  people: number,
  fields: number,
  labour: number,
  most: Record<string, number> = {},
): Carry {
  options.sort((a, b) => b.perHour - a.perHour);
  const used = new Map<string, { kind: string; hours: number; rations: number }>(),
    taken = new Map<string, number>(),
    took: CarryOption[] = [];
  let left = need,
    hours = 0,
    short: string | null = null;
  for (const o of options) {
    if (left <= 0) break;
    const n = taken.get(o.kind) ?? 0;
    if (n >= (o.kind === 'field' ? fields : (most[o.kind] ?? Infinity))) {
      if (o.kind === 'field') short = 'fields';
      continue;
    }
    taken.set(o.kind, n + 1);
    took.push(o);
    const h = Math.min(o.hours, left / o.perHour),
      u = used.get(o.kind) ?? { kind: o.kind, hours: 0, rations: 0 };
    u.hours += h;
    u.rations += h * o.perHour;
    used.set(o.kind, u);
    hours += h;
    left -= h * o.perHour;
  }
  if (left > 1e-9) short = short ?? 'land';
  else short = hours > labour ? 'hands' : null;
  return {
    need,
    people,
    options,
    used: [...used.values()],
    taken: took,
    hours,
    labour,
    rations: need - Math.max(0, left),
    perPerson: short === null && people > 0 ? hours / people : null,
    short,
  };
}
// What a free site h carries for a household of CARRY.people (CARRY.hands hands, hands x FIELDS.perHand fields, to the nearest): the field options
// `fields` (fieldOption, by the caller's walk out), the fishing (at `stockOf`), and the caller's `more` options. `lack`: what its water
// lacks of good water at the door, in the hours a year a household gives for it (sim/water), taken off its hours.
function carryFrom(
  w: World,
  h: number,
  fields: CarryOption[],
  lack: number,
  more: CarryOption[] = [],
  stockOf?: (j: number) => number,
  most: Record<string, number> = {},
  houses?: (t: number) => boolean,
): Carry {
  const options = [...fields, ...fishOptions(w, h, stockOf, undefined, houses), ...more];
  const { adults, children } = CARRY.people,
    need = YEAR_DAYS * (adults * ECON.ration.adult + children * ECON.ration.child),
    labour = CARRY.hands * (WORK[1] - WORK[0]) * YEAR_DAYS - lack;
  return fill(options, need, adults + children, Math.round(CARRY.hands * FIELDS.perHand), labour, most);
}
// carryFrom over the farmable land within `reach` steps of h that `free` allows; its water by default sim/water siteLack (a caller
// that knows of a village's well gives the less). Null where no house may stand. A house or a field may lie on any farmable ground, a
// wood read as the ground it is once felled and grubbed (sim/crops clearable; Kim, 16 Dec). One rule for every caller (the generator,
// the House sites overlay): no caller chooses its own ground (Kim, 20 Dec: the overlay had kept an open-ground default and drifted).
function siteCarry(
  w: World,
  h: number,
  reach: number,
  free: (t: number) => boolean,
  lack = siteLack(w, h),
  more: CarryOption[] = [],
  stockOf?: (j: number) => number,
  most: Record<string, number> = {},
  houses?: (t: number) => boolean,
): Carry | null {
  if (!clearable(w, h) || !free(h)) return null;
  return carryFrom(
    w,
    h,
    fieldOptions(w, h, reach, (t) => clearable(w, t) && free(t)),
    lack,
    more,
    stockOf,
    most,
    houses,
  );
}
// A site's rank, higher better: fewer hours a person first; a site that does not carry its household after every one that does, by the
// share of the need it meets.
const carryRank = (c: Carry | null) =>
  !c ? -Infinity : c.perPerson !== null ? -c.perPerson : -1e6 * (1 + (c.need - c.rations) / Math.max(1, c.need));

export { CARRY, feeds, landOf, fieldOption, fieldOptions, fishOptions, fill, carryFrom, siteCarry, carryRank };

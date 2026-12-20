// @sys sim/people [kernel]: the household generators of the founders, solo and populous scenarios
import type { Farmstead, Household } from '../types.ts';
import type { Kit } from './scenarios.ts';
import { person, marry, makeHousehold, joinHousehold } from './records.ts';
import { AGES } from './ages.ts';

// @tunable FOUNDERS: the founders' ages and their villages' sizes
// The founders' ages (VB-635; design.md, Starting scenarios): each couple's man is manMin to manMin+manSpan-1 years old, his wife
// 1 to wifeYounger years younger and at least wifeMin; the two servants are servantMin to servantMin+servantSpan-1. Each of the two
// villages has farmsMin to farmsMin+farmsSpan-1 farms, a household on each (VB-2093; Kim, 28 Nov: 4 to 6).
const FOUNDERS = {
  manMin: 23,
  manSpan: 11,
  wifeYounger: 6,
  wifeMin: 19,
  servantMin: 16,
  servantSpan: 4,
  farmsMin: 4,
  farmsSpan: 3,
};
// @tunable SOLO: the lone settler's age
// The solo start: one settler, a man or a woman by even chance, ageMin to ageMin+ageSpan-1 years old (18 to 25).
const SOLO = { ageMin: 18, ageSpan: 8 };

// Founders: a young couple on every farm, none kin to another, and two servants who join two of the households.
function foundersHouseholds(R: Kit, farmsteads: Farmstead[]): Household[] {
  const rand = R.rand,
    households: Household[] = [];
  farmsteads.forEach((f: Farmstead) => {
    const hAge = FOUNDERS.manMin + ((rand() * FOUNDERS.manSpan) | 0),
      wAge = Math.max(FOUNDERS.wifeMin, hAge - 1 - ((rand() * FOUNDERS.wifeYounger) | 0));
    const man = person(R, { sex: 'm', age: hAge }),
      wife = person(R, { sex: 'f', age: wAge });
    households.push(makeHousehold(R, households.length, f, [man, wife], man));
    marry(R, man, wife, 1 + ((rand() * 4) | 0));
  });
  const order = households.map((h) => h.id).sort(() => rand() - 0.5);
  const hand = person(R, {
      sex: 'm',
      age: FOUNDERS.servantMin + ((rand() * FOUNDERS.servantSpan) | 0),
      servant: true,
    }),
    maid = person(R, { sex: 'f', age: FOUNDERS.servantMin + ((rand() * FOUNDERS.servantSpan) | 0), servant: true });
  joinHousehold(R, households[order[0]], hand);
  joinHousehold(R, households[order[1 % order.length]], maid);
  return households;
}

// Solo: one young adult on the one farm, unmarried, with no kin on record.
function soloHousehold(R: Kit, farmsteads: Farmstead[]): Household[] {
  const sex = R.rand() < 0.5 ? 'm' : 'f',
    settler = person(R, { sex, age: SOLO.ageMin + ((R.rand() * SOLO.ageSpan) | 0) });
  return [makeHousehold(R, 0, farmsteads[0], [settler], settler)];
}

// Household sizes 4 to 9, about 6 on average.
const SIZES = [
  [4, 0.15],
  [5, 0.2],
  [6, 0.25],
  [7, 0.2],
  [8, 0.12],
  [9, 0.08],
];
function drawSize(rand: () => number) {
  let u = rand();
  for (const [n, p] of SIZES) {
    if (u < p) return n;
    u -= p;
  }
  return 6;
}

// Populous: a couple, their children (two or three years apart) and sometimes a servant. Two generations only: the parents have no
// recorded parents, so there are no grandparents, living or on record. In a third of the households the eldest child is 18 to 26.
function populousHouseholds(R: Kit, farmsteads: Farmstead[], sizes: number[]): Household[] {
  const rand = R.rand,
    households: Household[] = [];
  for (const f of farmsteads) {
    const size = sizes[f.id],
      servant = size >= 6 && rand() < 0.25 ? 1 : 0,
      kids = size - 2 - servant;
    const ages = [0];
    for (let k = 1; k < kids; k++) ages.push(ages[k - 1] + 2 + ((rand() * 2) | 0));
    const span = ages[kids - 1],
      grown = rand() < 1 / 3;
    const youngest = grown ? Math.max(0, 18 + ((rand() * 9) | 0) - span) : (rand() * 3) | 0,
      eldest = youngest + span;
    const wAge = Math.max(25 + ((rand() * 14) | 0), eldest + 19),
      hAge = wAge + ((rand() * 6) | 0) - 1;
    const man = person(R, { sex: 'm', age: hAge }),
      wife = person(R, { sex: 'f', age: wAge });
    const members = [man, wife];
    marry(R, man, wife, eldest + 1 + ((rand() * 3) | 0));
    for (let k = 0; k < kids; k++)
      members.push(person(R, { sex: rand() < 0.5 ? 'm' : 'f', age: youngest + ages[k], father: man, mother: wife }));
    const hh = makeHousehold(R, households.length, f, members, man);
    if (servant)
      joinHousehold(R, hh, person(R, { sex: rand() < 0.5 ? 'm' : 'f', age: 15 + ((rand() * 6) | 0), servant: true }));
    households.push(hh);
  }
  return households;
}
// Placed by hand (the archipelago editor; sim/scenarios, seedManual). fill: by farm id, how its house is peopled: 'couple', a young couple
// as the founders are; 'empty' or 'ruin', no one; 'listed', the people of listed[id] exactly (listedHousehold); any other farm a
// family as in Populous, of sizes[id]. people: those placed one by one,
// in order, each {farm, sex, age, servant}: they join the farm's household, and on an empty farm the first of them, an adult, founds it
// and holds it. Returns the households, and `refused`, the index in `people` of the first who could not be placed (-1: none).
// A hand-placed person: the farm it joins (by its index in farmsteads), as seedManual gives it.
type HandPawn = { farm: number; sex?: string; age: number; servant?: boolean };
// A household set out person by person in the editor (Kim, 20 Dec 2026: the entire household editable): each of its people, in order,
// with the indices in the list of a spouse, a father and a mother; the first who is not a servant and is grown heads it.
export type HandPerson = {
  sex: string;
  age: number;
  given?: string;
  fatherName?: string; // the name the patronymic is made of, for one whose father is not listed
  servant?: boolean;
  spouse?: number;
  father?: number;
  mother?: number;
};
// The household of farm f made of `list` exactly, or none (the farm stands empty) when no grown person is in it.
function listedHousehold(R: Kit, households: Household[], f: Farmstead, list: HandPerson[]) {
  const head = list.findIndex((q) => !q.servant && q.age >= AGES.adult);
  if (head < 0) return; // no one made: a person with no household would live nowhere
  const ids: number[] = [];
  for (const q of list) {
    const parent = (k: number | undefined) => (k !== undefined && k < ids.length ? ids[k] : null);
    ids.push(
      person(R, {
        sex: q.sex === 'f' ? 'f' : 'm',
        age: Math.max(0, q.age | 0),
        given: q.given || undefined,
        fatherName: q.fatherName || undefined,
        servant: !!q.servant,
        father: parent(q.father),
        mother: parent(q.mother),
      }),
    );
  }
  list.forEach((q, k) => {
    const j = q.spouse;
    if (j === undefined || j <= k || j >= list.length || list[j].spouse !== k) return; // each couple once, both naming the other
    let eldest = -1; // wed a year before their eldest listed child was born
    list.forEach((c, m) => {
      if ((c.father === k || c.mother === k || c.father === j || c.mother === j) && m !== k && m !== j)
        eldest = Math.max(eldest, c.age | 0);
    });
    marry(R, ids[k], ids[j], eldest + 1 + ((R.rand() * 3) | 0));
  });
  const hh = makeHousehold(
    R,
    households.length,
    f,
    ids.filter((_, k) => !list[k].servant),
    ids[head],
  );
  ids.forEach((id, k) => list[k].servant && joinHousehold(R, hh, id));
  households.push(hh);
}
function handHouseholds(
  R: Kit,
  farmsteads: Farmstead[],
  sizes: number[],
  fill: string[],
  people: HandPawn[],
  listed: HandPerson[][] = [],
): { households: Household[]; refused: number } {
  const rand = R.rand,
    households = populousHouseholds(
      R,
      farmsteads.filter((f) => !fill[f.id]),
      sizes,
    );
  for (const f of farmsteads) {
    if (fill[f.id] !== 'couple') continue;
    const hAge = FOUNDERS.manMin + ((rand() * FOUNDERS.manSpan) | 0),
      wAge = Math.max(FOUNDERS.wifeMin, hAge - 1 - ((rand() * FOUNDERS.wifeYounger) | 0));
    const man = person(R, { sex: 'm', age: hAge }),
      wife = person(R, { sex: 'f', age: wAge });
    households.push(makeHousehold(R, households.length, f, [man, wife], man));
    marry(R, man, wife, 1 + ((rand() * 4) | 0));
  }
  for (const f of farmsteads) if (fill[f.id] === 'listed') listedHousehold(R, households, f, listed[f.id] || []);
  let refused = -1;
  people.forEach((p: HandPawn, k: number) => {
    const f = farmsteads[p.farm];
    if (refused >= 0 || !f || fill[f.id] === 'ruin' || (f.household === null && p.age < AGES.adult)) {
      if (refused < 0) refused = k;
      return;
    }
    const id = person(R, {
      sex: p.sex === 'f' ? 'f' : 'm',
      age: p.age,
      servant: !!p.servant && f.household !== null,
    });
    if (f.household === null) households.push(makeHousehold(R, households.length, f, [id], id));
    else joinHousehold(R, households[f.household], id);
  });
  return { households, refused };
}
export { foundersHouseholds, soloHousehold, drawSize, populousHouseholds, handHouseholds, SOLO, FOUNDERS };

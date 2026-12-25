// @sys sim/matching [social]: the rules of a marriage match: the pool within a day's walk or visited (VB-289), kin degree, a home and its means, the score;
import type { State, Pawn, Offer } from '../types.ts';
import * as VB from '../vb.ts';
import { MARRIAGE, DAY, YEAR, SEASON_DAYS, YEAR_DAYS, HUNGER, ASK, TRAVEL, cal } from './rules.ts';
import * as Rules from './registry.ts';
import { trustOfHolder } from './ownership.ts';
import { settlementIdOf, kinDegree, spousesOf, wasWidowed, practice, fullName, age } from './records.ts';
import { freeToWed, notFreeWhy } from './unwed.ts';
import { hoursBetween, byLand } from './villagehours.ts';
import { seaLink } from './boating.ts';
import { wishOf, authored, passedOver } from './wishes.ts';
import { reserved } from './stores.ts';
import { dailyNeed } from './hunger.ts';
import * as M_sim_offers from './offers.ts';
import { heldBy } from './offers.ts';
import { heirRanking, firstHeir } from './heirranking.ts';
import { heirFor } from './heirs.ts';
import * as M_sim_tenancy from './tenancy.ts';
import { foodSum, yearToHarvest, FOOD_LASTING } from './foodneed.ts';
import { roomOf } from './house.ts';
import { ofAge } from './ages.ts';
//   what
// the asking (sim/asking), the offer's answers (sim/marriage) and the player's wish for a match (VB-274) are both checked against

// Who asks in match offer o, and who is asked (VB-693): the man's side asks, unless the offer was made by the woman's (`asker`)
const askerOf = (o: Offer) => (o.asker === 'woman' ? o.wants.woman : o.gives.man);
const askedOf = (o: Offer) => (o.asker === 'woman' ? o.gives.man : o.wants.woman);
// The open matches pawn id is asked by: up to ASK.held may stand at once (VB-823); and whether it asks in one itself
const askedBy = (st: State, id: number) => st.offers.filter((o) => o.basis === 'match' && askedOf(o) === id).length;
const asksMatch = (st: State, id: number) => st.offers.some((o) => o.basis === 'match' && askerOf(o) === id);

const opinionOf = (st: State, a: number, b: number) => M_sim_offers.answerOpinion(st, a, b);

const NONE: number[] = [];

// ---- the means to marry (VB-153, VB-631; design.md, Marriage, nursing and growth: The setpoint) ----
// A rule of the registry, `marriage.means`: the years of food a home must hold above its seed for its members and one more. Base
// MARRIAGE.means as the harvest comes in, falling evenly to a year less just before the next (Kim, 25 Dec 2026: the food is counted to
// the next harvest, so that a couple may marry in any season); no contribution yet; a later one (a custom, a head's caution, a servant's
// portion: VB-637) joins with `Rules.contribute({ rule: 'marriage.means', ... })` from its own module, the context the home's household,
// and shows with its cause in the pawn panel's words through meansOf's `asked`. Its value is moved only in a tuning run.
Rules.declare({
  id: 'marriage.means',
  owner: 'sim/matching',
  combine: 'product',
  base: (st) => MARRIAGE.means - 1 + yearToHarvest(st.t),
});
// One formula for the gate (`affords`) and the words (the pawn panel, matchBar's reason): {held, asked, exempt} of household h. held:
// years of food above the seed for its members and one more (grain, grain in sheaf, meals, the larder, less what is reserved); asked: the
// rule's value; exempt: fewer than two adults, who need the spouse's hands. `ids`: the two who would marry there (VB-637), whose stakes
// (a servant's wages, shares paid out) come to the home with them and count as its food: the home holds 1.2 of 1.5 years, portions counted.
const fig = (n: number) => (Math.round(Math.max(0, n) * 10) / 10).toString();
function meansOf(st: State, h: number, ids = NONE) {
  const hh = st.households[h];
  let store = foodSum(st, hh, FOOD_LASTING),
    portion = 0;
  for (const id of ids) if (st.pawns[id].alive) portion += st.pawns[id].stake || 0;
  store += portion;
  let grown = 0;
  for (const id of hh.members) if (st.pawns[id].alive && ofAge(st, st.pawns[id])) grown++;
  return {
    held: (store - reserved(st, hh, 'grain')) / (YEAR_DAYS * (dailyNeed(st, hh) + st.ECON.ration.adult)),
    asked: Rules.value(st, 'marriage.means', hh),
    exempt: grown < 2,
    portion,
  };
}

// ---- the rules of a match (the moving round's marriages, and what the player's wish for a match is checked against, VB-274) ----
// The closest degree each kinLimit option allows; siblings, half-siblings and direct lines (degree 2 or less) never marry.
type Practice = ReturnType<typeof practice>;
const kinOk = (st: State, a: number, b: number, cu: Practice, opt = cu.kinLimit) => {
  const d = kinDegree(st, a, b);
  return d > 2 && d >= MARRIAGE.kinDegree[opt] && affinityOk(st, a, b, cu.affinity);
};
// Affinity (VB-1107): b is barred to a when b is blood kin of a spouse of a, within the option's civil degree (0 the direct line:
// a step-parent and stepchild, a parent-in-law and child-in-law), and the same the other way. A spouse's death does not end it. Reads
// the two pawns' spouses, each through kinDegree; no pass over pairs.
const affinityOk = (st: State, a: number, b: number, opt = 'line') => {
  const lim = MARRIAGE.affinityDegree[opt];
  if (lim < 0) return true;
  for (const [x, y] of [
    [a, b],
    [b, a],
  ])
    for (const s of spousesOf(st, x)) if (s !== y && kinDegree(st, s, y) <= lim) return false;
  return true;
};
// ---- a day's walk and the visit (VB-289; design.md, Between villages: The suitor's visit) ----
// The village pawn p visited within the last year (pawn.visited, sim/visits), or null.
const visitOf = (st: State, p: Pawn) => (p.visited && st.t - p.visited.t < YEAR ? p.visited.village : null);
// Whether man m of village vm and woman f of village vf may be matched across their villages: one village, or two within a day's walk
// (TRAVEL.dayWalk hours between their greens), or one of the two has visited the other's village within the last year.
// Whether pawns a and b were at one gathering within MARRIAGE.gatheredYears years (pawn.gathered, written by sim/gathering; VB-298).
const metAt = (st: State, a: Pawn, b: Pawn) => {
  const x = a.gathered,
    y = b.gathered;
  return !!x && !!y && x.host === y.host && cal(st.t).year - Math.min(x.year, y.year) <= MARRIAGE.gatheredYears;
};
// ... or the two were at one gathering within the last 3 years, which counts as the visit (VB-298; design.md, The gathering)
const courts = (st: State, m: Pawn, f: Pawn, vm: number, vf: number) =>
  vm === vf ||
  hoursBetween(st, vm, vf) <= TRAVEL.dayWalk ||
  visitOf(st, m) === vf ||
  visitOf(st, f) === vm ||
  metAt(st, m, f);
VB.counter(
  'guestWalk',
  "Entries of the asking queue read at a village's round for the women who visited it (sim/matching poolFor, VB-292)",
);
// ---- the pool and the villages' term (VB-288, VB-289; design.md, Between villages: Ease of mixing) ----
// The villages within a day's walk of village v (v itself first) and those its living have visited within the last year, and their
// living: the pool of v's round, built from those villages' households, not from the island's living filtered. A pawn of no household
// is in no village's pool. One table read a village, and a member read a pawn of the pool;
// and the asking queue read once for the women who came as guests (`guestWalk`).
// Whether village u goes to, or hosts, one of the gatherings of hosts `met` (its last choice: village.gathering.host; VB-298).
const gathers = (st: State, u: number, met: Set<number>) => {
  const host = st.villages[u].gathering?.host ?? null; // no gathering, or none held by a host: not in met
  return met.size > 0 && (met.has(u) || (host !== null && met.has(host)));
};
function poolFor(st: State, v: number) {
  const out = [],
    n = st.villages.length,
    seen = new Set<number>(),
    met = new Set<number>(), // hosts of the gatherings the village's living were at within the last years (VB-298)
    inPool = new Set<number>();
  for (let k = -1; k < n; k++) {
    const u = k < 0 ? v : k;
    if (
      k >= 0 &&
      (u === v ||
        !(hoursBetween(st, v, u) <= TRAVEL.dayWalk || seen.has(u) || (gathers(st, u, met) && byLand(st, v, u))))
    )
      continue;
    inPool.add(u);
    for (const fid of st.villages[u].farmsteads) {
      const h = st.farmsteads[fid].household,
        hh = h === null ? null : st.households[h];
      if (!hh || hh.dissolved) continue;
      for (const id of hh.members) {
        const p = st.pawns[id];
        if (!p.alive) continue;
        out.push(id);
        if (k < 0 && p.visited && visitOf(st, p) !== null) seen.add(p.visited.village);
        if (k < 0 && p.gathered && cal(st.t).year - p.gathered.year <= MARRIAGE.gatheredYears) met.add(p.gathered.host);
      }
    }
  }
  // A woman of a village outside these who has visited v within the last year is in its pool herself (VB-292): her visit
  // is read from her side, as a man's puts her village in his. Read from the asking queue, which holds the unmarried.
  if (!st.asking) throw new Error('sim/matching poolFor: the asking queue (st.asking) is not set');
  for (const e of st.asking) {
    VB.count.guestWalk++;
    const p = st.pawns[e.pawn];
    if (p.sex !== 'f' || !p.visited || !p.alive || p.household === null || visitOf(st, p) !== v) continue;
    const hh = st.households[p.household];
    if (!hh.dissolved && hh.farmstead !== null && !inPool.has(st.farmsteads[hh.farmstead].village)) out.push(p.id);
  }
  return out;
}
// Whether the household of m, of village vm, or of f, of vf, has a boat to go over the sea to the other's by (sim/ferrying)
const boatBetween = (st: State, m: Pawn, f: Pawn, vm: number, vf: number) =>
  (m.household !== null && seaLink(st, st.households[m.household], vf)) ||
  (f.household !== null && seaLink(st, st.households[f.household], vm));
// The villages' term of the score for two villages (ids): MARRIAGE.sameVillage within one, falling as exp(-hours / nearHours) with the
// walking hours between their greens (the tie's own scale), 0 beyond reach or over the sea; one table read.
const nearTerm = (st: State, a: number | null, b: number | null) =>
  a === null || b === null ? 0 : MARRIAGE.sameVillage * Math.exp(-hoursBetween(st, a, b) / MARRIAGE.nearHours);
// The score of man m and woman f (pawns) with `noise` in 0..1 of its amplitude: the ages' gap, the walking hours between their villages,
// the noise and the two's opinions of each other.
function matchScore(st: State, m: Pawn, f: Pawn, noise: number, widowed: boolean) {
  const gw = widowed ? MARRIAGE.widowedGapWeight : MARRIAGE.gapWeight;
  return (
    -Math.abs(m.age - f.age - MARRIAGE.ageGap) * gw +
    nearTerm(st, settlementIdOf(st, m), settlementIdOf(st, f)) +
    noise * MARRIAGE.noise +
    (metAt(st, m, f) ? MARRIAGE.gathered : 0) +
    (MARRIAGE.liking * (opinionOf(st, m.id, f.id) + opinionOf(st, f.id, m.id))) / 2
  ); // opinion (VB-275)
}
// The score of man m and woman f (pawns) as spokesman `by` reads it, who weighs the other side's spokesman `other` (VB-693; plan
// VB-682, 4.1): matchScore at the ages of now, and MARRIAGE.headsLiking a point of his opinion of the other (0 between strangers,
// and where one pawn speaks for both). `noise`: the fancy drawn at the asking for the side that asked, its mean for one who answers.
const sideScore = (st: State, m: Pawn, f: Pawn, noise: number, by: number, other: number) =>
  matchScore(
    st,
    { ...m, age: age(st, m) },
    { ...f, age: age(st, f) },
    noise,
    wasWidowed(st, m.id) || wasWidowed(st, f.id),
  ) + (by === other ? 0 : MARRIAGE.headsLiking * opinionOf(st, by, other));
// The fields on a household's farm: the tie-break of two holders' farms in matchRules' `both`.
const fieldsAt = (st: State, h: number) => st.farmsteads[st.households[h].farmstead].fields.length;
// Whether household h may be couple m and f's home: not the master's house a spouse serves in (VB-634), and with room for them (Kim, 11
// Dec 2026: a place to live): its members and whichever of the two come in no more than its main building sleeps (sim/house roomOf; a
// household with no farm has room).
function homeOk(st: State, h: number, m: Pawn, f: Pawn) {
  if ((m.servant && m.household === h) || (f.servant && f.household === h)) return false;
  const hh = st.households[h];
  if (hh.farmstead === null) return true;
  const coming = (m.household === h ? 0 : 1) + (f.household === h ? 0 : 1);
  return hh.members.length + coming <= roomOf(st.farmsteads[hh.farmstead]);
}
// A ranking read for household h by `read(deps)`, kept in `memo`, the pawns it read noted in `readers` (matchRules touched clears by them).
function kept<T>(readers: Map<number, Set<number>>, memo: Map<number, T>, h: number, read: (deps: Set<number>) => T) {
  if (!memo.has(h)) {
    const deps = new Set<number>();
    memo.set(h, read(deps));
    for (const id of deps) {
      const r = readers.get(id);
      if (r) r.add(h);
      else readers.set(id, new Set([h]));
    }
  }
  return memo.get(h) as T;
}
// Where each pawn would live if married (placeIfMarried), memoized with the heir rankings it reads (`rank(h)`, heirRanking ranked afresh,
// VB-277) until `clear()`, which a village's round calls after each marriage or handover it makes: ranking every farm's heirs for every
// pair of candidates made the round cost about a second at populous medium. `homeFor(m, f, cu)`: where a couple would
// live, or null. Under 'land' one of them needs a place (the farm they hold or are first heir to, or a vacant
// tenancy of their village they are first in line for, VB-317, living where they live until it is mended). When both have one (VB-153): a holder
// keeps their farm, and a spouse who is only first heir lives there and stays in that line only while its farm has more fields
// (heirRanking, VB-1141); of two holders, the couple lives where the other farm is
// best handed on (handOn: an adult heir, then a landless adult of its village, then a child or nobody), then on the farm with more
// fields, the man's on a tie. Under the other customs the spouse's home counts. `affords(h)`: the means to marry (VB-153): the home
// holds food above its seed for MARRIAGE.means years of its members and one more, counting grain still in sheaf and the larder, so that
// marriages fall after a bad harvest (the preventive check). A home with fewer than two adults needs no means: a lone holder, or a
// widow with small children, needs the spouse's hands. Memoized per household until clear().
function matchRules(st: State) {
  const ranks = new Map<number, number[]>(),
    firsts = new Map<number, number | undefined>(),
    places = new Map(),
    handed = new Map(),
    means = new Map();
  const readers = new Map<number, Set<number>>(); // pawn id -> the households whose cached ranking read that pawn
  // the pawns first in line for a vacant tenancy (sim/tenancy, VB-317): a home under 'land', where they live until it is mended
  let tenants: ReturnType<typeof M_sim_tenancy.firstTenants> | null = null;
  const tenant = (id: number) => (tenants || (tenants = M_sim_tenancy.firstTenants(st))).has(id);
  const rank = (h: number) =>
    kept(readers, ranks, h, (deps) => heirRanking(st, st.households[h], null, false, null, deps));
  // the first of rank(h) alone (firstHeir: the same one, cheaper), read where only the first counts (place, homeBy)
  const first = (h: number) =>
    ranks.has(h)
      ? (ranks.get(h) as number[])[0]
      : kept(readers, firsts, h, (deps) => firstHeir(st, st.households[h], deps));
  const clear = () => {
    for (const m of [ranks, firsts, places, handed, means, readers]) m.clear();
    tenants = null;
  };
  // After a marriage that moved only `pawns` (neither holds a farm) between households `homes`: the rankings of those homes and of every
  // household whose ranking read one of the pawns are cleared, and the places of the pawns and of the members of the cleared households.
  const touched = (pawns: number[], homes: number[]) => {
    const hs = new Set(homes);
    for (const id of pawns) for (const h of readers.get(id) || []) hs.add(h);
    for (const h of hs) {
      ranks.delete(h);
      firsts.delete(h);
    }
    for (const id of pawns) places.delete(id);
    for (const id of [...places.keys()]) {
      const q = st.pawns[id].household;
      if (q !== null && hs.has(q)) places.delete(id);
    }
    handed.clear();
    means.clear();
    tenants = null;
  };
  const place = (id: number) => {
    if (!places.has(id)) {
      const q = st.pawns[id].household,
        hh = q === null ? null : st.households[q],
        held = trustOfHolder(st, id); // a holder whose farm is held in trust lives there once married (VB-309)
      places.set(
        id,
        held
          ? held.household
          : hh && !hh.dissolved && (hh.holder === id || first(hh.id) === id || tenant(id))
            ? hh.id
            : null,
      );
    }
    return places.get(id);
  };
  const handsOnWell = (h: number) => {
    if (!handed.has(h)) {
      const hh = st.households[h],
        heir = heirFor(st, hh, rank(h), hh.holder),
        v = st.farmsteads[hh.farmstead].village;
      const grown =
        heir !== null &&
        (ofAge(st, st.pawns[heir]) || hh.members.some((id) => id !== hh.holder && ofAge(st, st.pawns[id])));
      handed.set(
        h,
        grown ? 2 : st.demand.some((id) => st.pawns[id].alive && settlementIdOf(st, st.pawns[id]) === v) ? 1 : 0,
      );
    }
    return handed.get(h);
  };
  const both = (m: Pawn, f: Pawn, pm: number, pf: number) => {
    const hm = st.households[pm].holder === m.id,
      hf = st.households[pf].holder === f.id;
    if (hm !== hf) return hm ? pm : pf;
    if (hm && hf && handsOnWell(pm) !== handsOnWell(pf)) return handsOnWell(pm) > handsOnWell(pf) ? pf : pm;
    return fieldsAt(st, pf) > fieldsAt(st, pm) ? pf : pm;
  };
  // A place that is only a vacant tenancy in prospect yields to the other's farm.
  const homeBy = (m: Pawn, f: Pawn, cu: Practice, pm: number | null = place(m.id), pf: number | null = place(f.id)) => {
    if (cu.residence === 'land' && pm !== null && pf !== null) {
      const lm = tenant(m.id) && st.households[pm].holder !== m.id && first(pm) !== m.id,
        lf = tenant(f.id) && st.households[pf].holder !== f.id && first(pf) !== f.id;
      if (lm !== lf) return lm ? pf : pm;
    }
    if (cu.residence === 'land') return pm !== null && pf !== null ? both(m, f, pm, pf) : pm !== null ? pm : pf;
    return cu.residence === 'husband' ? m.household : f.household;
  };
  // the home by the custom, where it may be one (homeOk)
  const homeFor = (m: Pawn, f: Pawn, cu: Practice, pm?: number | null, pf?: number | null) => {
    const h = homeBy(m, f, cu, pm, pf);
    return h !== null && homeOk(st, h, m, f) ? h : null;
  };
  // the home's own verdict is kept a home; where it falls short, the stakes of the two who would marry are counted (they only add)
  const affords = (h: number, ids: number[] = NONE) => {
    if (!means.has(h)) {
      const m = meansOf(st, h);
      means.set(h, m.exempt || m.held >= m.asked);
    }
    if (means.get(h) || !ids.some((id) => (st.pawns[id].stake ?? 0) > 0)) return means.get(h);
    const m = meansOf(st, h, ids);
    return m.held >= m.asked;
  };
  return { rank, place, homeFor, affords, clear, touched };
}
// Why the match of pawns a and b (ids, either sex) may not be made at the round now ({why}), or the match ({man, woman, home}: pawns and
// a household id). The round's rules: both free to marry (sim/unwed), fed, the man in no open offer and the woman asked by
// fewer than ASK.held (VB-823); the woman's village within a day's walk of the man's, or visited (VB-288, VB-289); the kin degree the man's village's
// custom allows; a home that affords it; and a score, with the noise at its mean, that reaches the lowest accepted score.
function matchBar(st: State, a: number, b: number, rules = matchRules(st), occasion = 'round') {
  const pa = st.pawns[a],
    pb = st.pawns[b];
  if (!pa || !pb) return { why: 'there is no such pawn' };
  if (pa.sex === pb.sex) return { why: 'two of one sex do not marry' };
  const m = pa.sex === 'm' ? pa : pb,
    f = m === pa ? pb : pa;
  for (const p of [m, f]) {
    const nm = fullName(p);
    const bar = notFreeWhy(st, p);
    if (bar) return { why: bar };
    if (Number.isInteger(p.courting) && p.courting !== (p === m ? f : m).id)
      return { why: `${nm} is courting another` };
    if (!(p.hunger < HUNGER.marryBelow)) return { why: `${nm} is too hungry to marry` };
    if (p === m ? heldBy(st, p.id, 'match') : asksMatch(st, p.id) || askedBy(st, p.id) >= ASK.held)
      return { why: `${nm} is in an open offer` };
    // Service is by the year (VB-634): an offer out of the round waits for the round, when a servant leaves service to marry.
    if (p.servant && occasion !== 'round') return { why: `${nm} is in service until the autumn moving day` };
  }
  const vm = settlementIdOf(st, m),
    vf = settlementIdOf(st, f);
  if (vm !== null && vf !== null && !byLand(st, vm, vf) && !boatBetween(st, m, f, vm, vf))
    return { why: `${fullName(f)} lives beyond walking reach of ${fullName(m)}'s village` };
  if (vm !== null && vf !== null && !courts(st, m, f, vm, vf))
    return {
      why: `${fullName(f)} lives beyond a day's walk of ${fullName(m)}'s village, and neither has visited the other's`,
    };
  const cu = practice(st, vm);
  if (!kinOk(st, m.id, f.id, cu)) return { why: 'too close kin for the custom of the village' };
  const home = rules.homeFor(m, f, cu);
  if (home === null)
    for (const p of [m, f])
      if (p.servant)
        return {
          why: `${fullName(p)} is in service: ${p.sex === 'm' ? 'his' : 'her'} master's house is no home for a couple`,
        };
  if (home === null) return { why: 'no home for them: neither has a farm to live on' };
  if (!rules.affords(home, [m.id, f.id])) {
    const n = meansOf(st, home, [m.id, f.id]);
    return {
      bar: 'means', // its figures change by the day
      why: `their home holds ${fig(n.held)} of the ${fig(n.asked)} years of food it needs${n.portion > 0 ? ', their portions counted' : ''}`,
    };
  }
  const widowed = wasWidowed(st, m.id) || wasWidowed(st, f.id);
  if (matchScore(st, { ...m, age: age(st, m) }, { ...f, age: age(st, f) }, 0.5, widowed) < MARRIAGE.minScore) {
    return { why: 'the two are ill matched: the gap of their ages, or their villages' };
  }
  return { man: m, woman: f, home };
}
// Whether pawn a may wish for a match with b, as the page offers it on b's portrait: null when never (one of them not free to marry, one
// sex, or too close kin), else {why}: what bars an offer for now, or null.
function wishView(st: State, a: number, b: number): { why: string | null } | null {
  const p = st.pawns[a],
    q = st.pawns[b];
  if (p.sex === q.sex || !freeToWed(st, p) || !freeToWed(st, q)) return null;
  if (!kinOk(st, a, b, practice(st, settlementIdOf(st, p.sex === 'm' ? p : q)))) return null;
  return { why: matchBar(st, a, b).why || null };
}
// The wished matches of village v's round (VB-274, VB-680): of `wishers` ([pawn, the partner it wishes]), those that pass matchBar, by
// the man's id ({man, woman, home, wisher}), when he is of v; a woman wished by a man of a village whose round comes later is held for
// him in `taken`. A wish its controller authored counts wherever its pawn lives, since it may name a woman of v's pool (VB-288):
// `wishers` are those of the pool, and every other pawn's partner is cleared by its own choosing at the round's start (sim/wishes).
// The controlled pawns are walked for it (st.controlled, VB-1776).
type Rules = ReturnType<typeof matchRules>;
function wishedMatches(st: State, wishers: [number, number][], v: number, rules: Rules, taken: Set<number>) {
  const out = new Map();
  for (const id of st.controlled || []) {
    if (!authored(st, id) || !st.pawns[id].alive) continue;
    const w = wishOf(st, id, 'match');
    if (typeof w === 'number' && !wishers.some(([x]) => x === id)) wishers = [...wishers, [id, w]];
  }
  for (const [w, partner] of wishers) {
    const wished = matchBar(st, w, partner, rules),
      wv = wished.man ? settlementIdOf(st, wished.man) : null;
    if (wished.man && wv === v) out.set(wished.man.id, { ...wished, wisher: w });
    else if (wished.why && authored(st, w)) {
      // an authored wish barred (VB-1113): told with the matches of the man's village, once a reason (passedOver); the wish stands and
      // is asked again the next day. The two's own open offer is the wish under way, no bar to tell
      const [man, woman] = st.pawns[w].sex === 'm' ? [w, partner] : [partner, w],
        offered = st.offers.some((o) => o.basis === 'match' && o.gives.man === man && o.wants.woman === woman);
      if (!offered && (settlementIdOf(st, st.pawns[man]) ?? 0) === v)
        passedOver(st, w, partner, wished.why, wished.bar);
    } else if (wished.woman && wv !== null && wv > v) taken.add(wished.woman.id);
  }
  return out;
}
// What stands between an unmarried pawn of age and a marriage, as the home holds today (counted, no forecast; VB-631), the first that
// holds: {kind: 'hungry'|'nohome'|'short'|'means'|'hands', held, asked}; null for a pawn not free to marry (sim/unwed). The home is
// the place the pawn would live on (the land custom), else its own household, the partner not being known.
function marryBar(st: State, id: number) {
  const p = st.pawns[id];
  if (!p || p.household === null || !freeToWed(st, p)) return null;
  if (!(p.hunger < HUNGER.marryBelow)) return { kind: 'hungry' };
  const cu = practice(st, settlementIdOf(st, p));
  const home = cu.residence === 'land' ? matchRules(st).place(id) : p.servant ? null : p.household;
  if (home === null) return { kind: 'nohome' };
  const m = meansOf(st, home, [id]); // its own stake counted: the partner's is not known
  return {
    kind: m.exempt ? 'hands' : m.held >= m.asked ? 'means' : 'short',
    held: m.held,
    asked: m.asked,
    portion: m.portion,
  };
}
const X_PAGE = ['meansOf', 'marryBar', 'wishView'] as const;
export {
  X_PAGE as PAGE,
  kinOk,
  poolFor,
  boatBetween,
  matchScore,
  sideScore,
  askerOf,
  askedOf,
  askedBy,
  asksMatch,
  matchRules,
  matchBar,
  wishView,
  wishedMatches,
  meansOf,
  marryBar,
  visitOf,
  courts,
  metAt,
};

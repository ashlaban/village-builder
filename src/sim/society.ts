// @sys sim/society [social]: Culture wiring: settlements, ties, standing and interests of pawns (a village's, at its meeting)
import type {
  Craft,
  State,
  Household,
  Pawn,
  Obligation,
  ObligationSide,
  Village,
  VerbArgs,
  Farmstead,
} from '../types.ts';
import * as VB from '../vb.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import * as Customs from './customs.ts';
import { inForceAt } from './customs.ts';
import * as Attitudes from './attitudes.ts';
import * as Culture from '../culture.ts';
import { YEAR, YEAR_DAYS, SEASON_DAYS, SPEED, OFFICE, cal, TRAITS, BUILD, HERD, DAY, GATHERING } from './rules.ts';
import { HOUSE, houseTerm, tiled, walled } from './house.ts';
import * as Stonewalls from './stonewalls.ts';
import * as Skills from './skills.ts';
import * as Rules from './registry.ts';
import { on, emit } from './events.ts';
import { issue, register } from './commands.ts';
import { ask, actFor, agentWhy } from './questions.ts';
import { next as rnd, drawer } from './rng.ts';
import { hexSteps } from './hex.ts';
import * as M_sim_graph from './graph.ts';
import {
  notLivingWhy,
  noSettlementWhy,
  personEvent,
  log,
  age,
  spouseOf,
  spousesOf,
  childrenOf,
  siblingsOf,
  kinNear,
  settlementIdOf,
  isHolder,
  holdingOf,
  membersOf,
  voiceOf,
} from './records.ts';
import { hoursBetween } from './villagehours.ts';
import { raiseTie, SOCIAL } from './ties.ts';
import { addValues, act } from './traits.ts';
import { initRelations, recordsOf } from './relations.ts';
import { herdsOf, hayWinters } from './herds.ts';
import { aleStanding } from './stores.ts';
import * as M_sim_obligations from './obligations.ts';
import * as Dress from './dress.ts';
import * as Finery from './finery.ts';
import * as Followers from './followers.ts';
import * as Memorial from './memorial.ts';
import * as Works from './works.ts';
import { WORKDAY } from './workdays.ts';
import { CLASS } from './class.ts';
import { helpLean } from './commons.ts';
import { heirRanking } from './heirranking.ts';
import { atLeast, rationOf, ofAge } from './ages.ts';
import { toRef } from './party.ts';
import { RENOWN, regard } from './regard.ts';
import { LEGACY, legacyOf } from './dynasty.ts';
import { finish } from './rests.ts';
import type { Rests } from './rests.ts';
// The pawn fields this module owns, declared beside their code (the shared record is src/types.ts's Pawn; TypeScript merges them).
declare module '../types.ts' {
  interface Pawn {
    deeds?: any;
    renown?: number;
  }
}

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/society', {
  split: { group: 'custom', notice: 'custom', skip: 'custom', word: 'partings of custom' },
  cause: { group: 'custom', personal: true, notice: 'cause', skip: 'cause', word: 'causes taken up' },
});

// @tunable TIE: a settlement's tie to its culture's centre, by the walking hours between
// The tie of a settlement to its culture's centre (sim/society, VB-290): exp(-h / hours) for h walking hours between the two greens (the
// table of VB-286), plus the kin term; over the sea or beyond walking reach, `sea` times the hex steps, in hours (/ SPEED).
const TIE = { hours: 8, sea: 1.6 };
// The lookups Culture's functions take (VB-073): built from st on each call, so nothing in st.cenv is a function.
function hooks(st: State): Culture.Hooks {
  return {
    living: st.living,
    byId: (id: number) => st.pawns[id],
    settlementOf: (p: Pawn) => {
      const s = settlementIdOf(st, p);
      return s === null ? null : Customs.cultureEnv(st).settlements[s];
    },
    voiceOf: (p: Pawn, s) => voiceOf(st, p, s),
    // a follower leans to its lord's side (VB-708; PATRON.lean): the lord's record and the share, or null
    leanOf: (p: Pawn) => {
      const l = p.looksTo;
      return l === null || l === undefined || !st.pawns[l].alive ? null : st.pawns[l];
    },
    lean: Followers.PATRON.lean,
    ask: (q) => ask(st, q), // a meeting's question, settled by the village's procedure (sim/questions, VB-313)
    decide: (s, dim, option) => actFor(st, s.id, { verb: 'decide', args: { dim, option } }) === true, // through its alderman (VB-2130)
    membersOf: (s) => membersOf(st, s.id),
    addValues, // a culture's values, the mean of its living adults' (sim/traits, VB-519)
    act: (p: Pawn, name: string, rule: string) => act(st, p.id, name, rule), // what a trait does to the drift (sim/traits, VB-520)
    nameCulture: (s) => `${s.name.replace(/(by|sta|vik|nes|inge|berga|tuna|säter)$/, '') || s.name}folk`,
    onSplit: (nc, from) => {
      const env = Customs.cultureEnv(st);
      for (const s of env.settlements) if (s.culture === nc.id) M_sim_graph.cultureOf(st, s.id, nc.id); // VB-043
      log(
        st,
        `${nc.name}: the people of ${env.settlements[nc.centres[0]].name} now keep their own customs, apart from ${from.name}.`,
        { kind: 'split', village: nc.centres[0] },
      );
    },
  };
}
function initCulture(
  st: State,
  leanBySettlement: Record<number, Record<string, Record<string, number>>> | null,
  overrides: Record<string, string> = {},
) {
  const env = (st.cenv = { t: st.t / YEAR, cultures: [], settlements: [], driftMul: 1 });
  const customs = Customs.fromArchetype('oldNordic');
  for (const [key, opt] of Object.entries(overrides)) customs[Customs.IDX[key]] = Customs.optIndex(key, opt);
  const c = Culture.makeCulture(env, 'Nordic', customs, 0, null, TRAITS.culture.oldNordic);
  for (const v of st.villages) addSettlement(st, v, c.id, customs, v.id === 0 ? 1 : 0.5);
  for (const p of st.pawns) {
    p.alive = p.died === null;
    p.age = age(st, p);
    const s = settlementIdOf(st, p),
      lean = leanBySettlement && s !== null ? leanBySettlement[s] : null;
    Culture.initPerson(p, Attitudes.seedAttitude(customs, drawer(st.rng.culture), 0.6, lean));
    initRelations(st, p);
  }
  // starting ties, on the pawns' tie scale (sim/relations): household members 1, near kin at least 0.5
  for (const hh of st.households)
    for (const i of hh.members) for (const j of hh.members) if (i !== j) raiseTie(st, i, j, 1);
  for (const p of st.pawns)
    if (p.alive)
      for (const q of kinNear(st, p.id))
        if (st.pawns[q].alive) {
          raiseTie(st, p.id, q, 0.5);
          raiseTie(st, q, p.id, 0.5);
        }
  updateTies(st);
  refreshStanding(st);
  refreshInterests(st);
}
// The Culture settlement of village v, with the same id: its culture, a copy of the practice it keeps and its tie to the centre.
// Seeding makes one per village; a village founded in play (sim/settle) gets one too, so the two lists keep the same ids.
function addSettlement(st: State, v: Village, culture: number, practice: ArrayLike<number>, tie: number) {
  const s = {
    id: v.id,
    name: v.name,
    culture,
    kind: 'village',
    tie,
    practice: Int8Array.from(practice),
    fissionYears: 0,
    divergence: 0,
  };
  const env = Customs.cultureEnv(st);
  env.settlements.push(s);
  M_sim_graph.cultureOf(st, v.id, culture);
  return s;
}
// tie of each settlement to its culture's centre: the walking hours between the greens plus living kin across the gap. s.distance: those
// hours (VB-290: it was unweighted steps), from the table of walking hours (sim/routes), or TIE.sea times the hex steps over SPEED over
// the sea or beyond walking reach (a sea crossing costs more). `updateTies(st)` sets every settlement's; `updateTie(st, sid, people)` one
// settlement's (by id), from its living people (a village's meeting, VB-278), counting the near kin of each who live in the centre.
function updateTie(st: State, sid: number, people: Pawn[]) {
  const env = Customs.cultureEnv(st),
    s = env.settlements[sid],
    c = Customs.cultureAt(st, sid);
  if (!c) throw new Error(`village ${sid} is of no culture`);
  const centre = c.centres[0];
  if (s.id === centre) {
    s.tie = 1;
    return;
  }
  const va = st.villages[s.id],
    vb = st.villages[centre];
  const walk = hoursBetween(st, s.id, centre);
  const d = walk < Infinity ? walk : (hexSteps(st.w, va.center, vb.center) * TIE.sea) / SPEED;
  let kin = 0;
  for (const p of people)
    for (const q of kinNear(st, p.id)) {
      const o = st.pawns[q];
      if (o.alive && settlementIdOf(st, o) === centre) kin++;
    }
  // VB-296: to one gathering with the centre this winter (the same host, the same year, read from the villages' choices)
  const gc = va.gathering,
    gk = vb.gathering,
    together = gc && gk && gc.host !== null && gc.host === gk.host && gc.year === gk.year ? GATHERING.tie : 0;
  s.tie = Math.min(1, Math.exp(-d / TIE.hours) + Math.min(0.3, kin * 0.04) + together);
  s.distance = d;
  s.kinLinks = kin;
}
// The ids of the living pawns, which rebuildLiving builds: the readers here need them, and the old code threw on a missing list.
function livingIds(st: State): number[] {
  if (!st.living) throw new Error('st.living is not built (rebuildLiving has not run)');
  return st.living;
}
function updateTies(st: State) {
  const by = new Map(); // the living pawns of each settlement, in id order
  for (const id of livingIds(st)) {
    const p = st.pawns[id],
      v = settlementIdOf(st, p),
      l = by.get(v);
    if (l) l.push(p);
    else by.set(v, [p]);
  }
  for (const s of Customs.cultureEnv(st).settlements) updateTie(st, s.id, by.get(s.id) || []);
}
// @tunable DEED: standing as the sum of a pawn's public deeds (VB-705), each a term that fades, read in closed form (rule 3)
// Every adult starts at `base` 1, the one weight a voice has at the meeting with no deeds behind it (no base by status: it was 1.6 a holder,
// 1.3 a holder's spouse). A farm held adds `held` while it is held, and after the holding ends (retirement, a handover) fades with a half-life
// of `heldHalf` years: an old holder is listened to for a while. An office (the alderman, OFFICE.standing) fades after it ends the same way.
// A gift of food given from one household's store to another's (a deed the village sees: the grain is carried across it) adds its worth,
// in rations, to a sum that halves in `giftHalf` years, as goodwill does (The gift: goodwill halves in 4 years); the term is
// `gift` x (1 - exp(-sum / giftScale)), so one large gift does not buy the first place: a gift of 50 rations gives 0.12, of 200 0.26.
// A term under `forget` is dropped. Named estimates (VB-705, 23 Nov), no source: `held` keeps a holder's term at the old 0.6 above a
// villager, the half-lives a working life's few years. Faith broken (VB-707: a debt refused that could have been met) adds its worth, in
// rations, to a sum that halves in `breachHalf` years; the term is -`breach` x (1 - exp(-sum / breachScale)).
const DEED = {
  base: 1,
  held: 0.6,
  heldHalf: 6,
  gift: 0.3,
  giftScale: 100,
  giftHalf: 4,
  forget: 0.005,
  breach: 0.3,
  breachScale: 20,
  breachHalf: 3,
};
// @tunable CRAFT_STANDING (Kim, 25 Dec: a little from just below competent, then rising a lot): what each named level of a craft (sim/skills
// SKILLS.words) adds, by the one craft of a pawn that gives it most. Measured, 4 populous small worlds at 20 years: 10% of the grown are aldermen;
// 83% reach able, 44% practised, 11% skilled, 0.7% expert, none master.
// CRAFT_WEIGHT (Kim, 25 Dec: each trade its own): what a craft's standing is multiplied by, 1 for one not named; spinning and milling are
// work of every home (110 of the 133 skilled hands were spinners).
// CRAFT_KEPT: the least that is remembered, fading in heldHalf years, once the level is lost.
type CraftWord = (typeof Skills.SKILLS.words)[number][1];
const CRAFT_STANDING: Readonly<Record<CraftWord, number>> = Object.freeze({
  untrained: 0,
  novice: 0,
  able: 0.02,
  practised: 0.1,
  skilled: 0.2,
  expert: 0.5,
  master: 0.8,
  'grand master': 1.2,
});
const CRAFT_WEIGHT: Readonly<Partial<Record<Craft, number>>> = Object.freeze({ spinning: 0.25, milling: 0.25 });
const CRAFT_KEPT = 0.1;
// @tunable RISE: renown, the long term of what standing is the short term of (Kim, 26 Dec 2026: two values a person, a little of standing turned into renown
// each season; status that builds up, "Both, person and family"; the numbers Proposed). As a season begins each adult's renown first fades, by half
// in `half` years, then gains `gain` of the standing it has earned (all but what is every member's: the base, a farm held, age; and the office's
// own, which gives him who sits no start in the vote), less where that is shame: it levels off by itself, with no cap. Standing is not spent.
// A child begins, at its first season as an adult, with `child` of the renown of its better known parent; a memorial stone raised to a parent
// or a spouse passes on `stone` of the dead's more.
const RISE = { gain: 0.0125, half: 25, child: 0.5, stone: 0.5 };
// @state pawn.renown: absent until its first season as an adult (or a stone it raised for its dead), then its renown, 0 or more, reckoned as
//   each season begins (reckonRenown); a dead pawn's stands as at its death and is read faded since (renownOf). Read by sim/regard.
// @state pawn.deeds: absent until a deed, then {[kind]: [v, t]} for kind held, craft (v the standing of its best
//   craft's level when last seen), office (v the term when the position was last seen held,
//   t that hour), gift (v the rations given) and breach (v the rations refused); read with its half-life by `deedNow`, never decayed by a pass.
const HALF = {
  held: DEED.heldHalf,
  office: DEED.heldHalf,
  gift: DEED.giftHalf,
  breach: DEED.breachHalf,
  craft: DEED.heldHalf,
};
type DeedKind = keyof typeof HALF;
function deedNow(st: State, p: Pawn, kind: DeedKind) {
  const d = p.deeds && p.deeds[kind];
  return d ? d[0] * Math.pow(0.5, (st.t - d[1]) / (HALF[kind] * YEAR)) : 0;
}
// A position held now (a farm, the office) is read at full; one held before as it fades from when it was last seen held. `stamp` (only
// in refreshStanding, at every death, retirement and moving round) records that hour, and drops a term faded under `forget`.
const holdsOffice = (st: State, p: Pawn, holder: boolean) => {
  if (!holder) return false;
  const sid = settlementIdOf(st, p);
  if (sid === null) throw new Error(`holdsOffice: pawn ${p.id} holds a farm in no settlement`);
  return st.villages[sid].alderman === p.id; // VB-314
};
function position(st: State, p: Pawn, kind: DeedKind, now: boolean, full: number) {
  if (now) return full;
  const v = deedNow(st, p, kind);
  return v >= DEED.forget ? v : 0;
}
// What pawn p's office, held now or before, adds to its standing: left out of the vote for the next alderman (sim/meetings).
const officeStanding = (st: State, p: Pawn) =>
  position(st, p, 'office', holdsOffice(st, p, isHolder(st, p.id)), OFFICE.standing);
function mark(st: State, p: Pawn, kind: DeedKind, now: boolean, full: number) {
  if (now) {
    if (!p.deeds) p.deeds = {};
    p.deeds[kind] = [full, st.t];
  } else if (p.deeds && p.deeds[kind] && deedNow(st, p, kind) < DEED.forget) delete p.deeds[kind];
}
// The craft that gives pawn p most standing, its level's name and what it gives, or null for none.
function craftName(st: State, p: Pawn): { craft: Craft; word: CraftWord; v: number } | null {
  let best = null;
  for (const craft of Skills.SKILLS.crafts) {
    const word = Skills.wordOf(Skills.level(st, p.id, craft)) as CraftWord,
      v = CRAFT_STANDING[word] * (CRAFT_WEIGHT[craft] ?? 1);
    if (v > (best ? best.v : 0)) best = { craft, word, v };
  }
  return best;
}
// What pawn p's best craft gives its standing now, 0 for none
const craftOf = (st: State, p: Pawn) => craftName(st, p)?.v ?? 0;
function stamp(st: State, p: Pawn) {
  const b = craftName(st, p),
    v = b ? b.v : 0;
  mark(st, p, 'craft', v >= CRAFT_KEPT && v >= deedNow(st, p, 'craft'), v); // one better than now, once reached, goes on fading
  const holder = isHolder(st, p.id);
  mark(st, p, 'held', holder, DEED.held);
  mark(st, p, 'office', holdsOffice(st, p, holder), OFFICE.standing);
  if (p.deeds && p.deeds.gift && deedNow(st, p, 'gift') < 1) delete p.deeds.gift;
  if (p.deeds && p.deeds.breach && deedNow(st, p, 'breach') < DEED.forget) delete p.deeds.breach;
}
// What a part of standing comes from: the rows the page adds the parts up into (statusOf)
const FROM = [
  'farm',
  'followers',
  'house',
  'stones',
  'works',
  'gifts',
  'office',
  'ale',
  'others',
  'fine',
  'treasures',
  'craft',
  'days',
  'shame',
] as const;
type StandingFrom = (typeof FROM)[number];
type StandingPart = [string, number, StandingFrom];
// What a well-kept house is called among the parts of its holder's standing: by its size, what it stands on and what it lies under
const houseName = (f: Farmstead) => {
  const on = [f.grade === 'stone' ? 'on stone' : '', tiled(f) ? 'under tiles' : ''].filter(Boolean).join(', ');
  const size = f.rung === 'timber' ? 'farmhouse' : 'house';
  return `A well-kept ${walled(f) ? 'stone ' : ''}${size}${on ? ' ' + on : ''}`;
};
// The part of its best craft (Kim, 25 Dec), or of a better name it once had, as that fades; or null for none.
function craftPart(st: State, p: Pawn): StandingPart | null {
  const b = craftName(st, p),
    skill = b ? b.v : 0,
    once = position(st, p, 'craft', false, 0);
  if (b && skill >= once)
    return [
      `${/^[aeiou]/.test(b.word) ? 'An' : 'A'} ${b.word}${/master|expert/.test(b.word) ? '' : ' hand'} at ${b.craft}`,
      skill,
      'craft',
    ];
  return once > 0 ? ['Once better known for its craft', once, 'craft'] : null;
}
// The parts of a pawn's standing, [label, value, what it comes from]: the base, a farm held (or held before), age from 55, an office, for a
// holder and a holder's spouse the term of the house's condition (VB-306), read from the farm's closed form (nothing is stored beside the
// condition), ale poured, the gifts given and the work days. It only reads (the page's Standing line calls it).
function standingParts(st: State, p: Pawn): StandingPart[] {
  const sp = spouseOf(st, p.id),
    holder = isHolder(st, p.id),
    spHolder = sp !== null && isHolder(st, sp);
  const parts: StandingPart[] = [['A member of the village', DEED.base, 'farm']];
  const held = position(st, p, 'held', holder, DEED.held);
  if (held > 0) parts.push([holder ? 'Holds a farm' : 'Held a farm', held, 'farm']);
  if (p.age >= 55) parts.push(['Age', 0.2, 'farm']);
  const inOffice = holdsOffice(st, p, holder),
    office = position(st, p, 'office', inOffice, OFFICE.standing);
  if (office > 0) parts.push([inOffice ? 'Alderman' : 'Was alderman', office, 'office']);
  const hh = (holder || spHolder) && p.household !== null ? st.households[p.household] : null,
    f = hh && !hh.dissolved && hh.farmstead !== null ? st.farmsteads[hh.farmstead] : null;
  const house = keptHouse(st, f, hh);
  if (house !== null && f) parts.push([houseName(f), house, 'house']);
  const yard = house !== null && f ? Stonewalls.yardTerm(st, f) : 0; // its outbuildings with walls of stone (VB-370)
  if (yard > 0) parts.push(['Outbuildings of stone', yard, 'house']);
  const mill = f ? Stonewalls.millTerm(st, st.villages[f.village]) : 0; // its village's mill with walls of stone (VB-2340)
  if (mill > 0) parts.push([`${st.villages[f!.village].name}'s stone mill`, mill, 'works']);
  // VB-2221: good clothes and tools, clay on the table, a copper kettle
  if (hh && !hh.dissolved) for (const [label, v] of Finery.parts(st, hh, p)) parts.push([label, v, 'fine']);
  // the embroidered hangings of the house (VB-2280)
  const shown = hh && !hh.dissolved ? Finery.treasures(st, hh) : 0;
  if (shown > 0) parts.push(['House treasures', shown, 'treasures']);
  // the stones raised for its dead (VB-745), by custom's worth, fading over MEMORIAL.fade years, under one cap with the house's term
  const stones = Memorial.capped(Memorial.termOf(st, p), house ?? 0);
  if (stones > 0) parts.push(['Stones raised for the dead', stones, 'stones']);
  const works = Works.nameTerm(st, p); // a bridge or a church it gave, or its forebears did, by how it is kept (sim/works)
  if (works > 0) parts.push(['Given to the village', works, 'works']);
  if (holder) {
    const farm = holdingOf(st, p.id);
    if (farm === null) throw new Error(`standingParts: pawn ${p.id} is a holder with no farm`);
    const ale = aleStanding(st, farm);
    if (ale > 0) parts.push(['Ale poured', ale, 'ale']);
  }
  const craft = craftPart(st, p);
  if (craft) parts.push(craft);
  if (Dress.rags(st, p)) parts.push(['In rags', -Dress.DRESS.shame, 'shame']); // VB-363
  const broke = deedNow(st, p, 'breach'); // faith broken (VB-707): a debt refused that it could have met, fading in breachHalf years
  if (broke >= DEED.forget)
    parts.push(['Broke faith', -DEED.breach * (1 - Math.exp(-broke / DEED.breachScale)), 'shame']);
  const led = Followers.followerTerm(st, p.id); // followers (VB-708): each by its bond's weight, their own at a discount
  if (led > 0) parts.push(['Followers', led, 'followers']);
  if (holder) {
    const lives = Rules.value(st, 'standing.livelihood', { hh }); // VB-318: income from others
    if (lives > 0) parts.push(['Lives on others', lives, 'others']);
  }
  const given = deedNow(st, p, 'gift');
  if (given >= 1) parts.push(['Gifts given', giftTerm(given), 'gifts']);
  // the village's work days this year (VB-120): turned out (staying away costs goodwill owed the alderman now, a breach of the
  // routine's levy, VB-1768; pawn.workdays.missed is its record)
  const wd = p.workdays;
  if (wd && wd.year === cal(st.t).year) {
    if (wd.came) parts.push(['Turned out for the work days', wd.came * WORKDAY.came, 'days']);
  }
  return parts;
}
// ---- renown (RISE) ----
// Pawn p's renown now: a living one's as last reckoned, a dead one's faded since it died; 0 for a child.
const renownOf = (st: State, p: Pawn) =>
  (p.renown ?? 0) * (p.died === null ? 1 : Math.pow(0.5, (st.t - p.died) / (RISE.half * YEAR)));
// The renown a child begins with: a share of its better known parent's, living or dead, and of its dynasty's legacy (sim/dynasty).
const renownOfBirth = (st: State, p: Pawn) =>
  RISE.child * Math.max(0, ...[p.father, p.mother].map((k) => (k === null ? 0 : renownOf(st, st.pawns[k])))) +
  LEGACY.start * legacyOf(st, p);
const UNEARNED: ReadonlySet<StandingFrom> = new Set(['farm', 'office']); // the standing renown does not grow from
const earned = (parts: StandingPart[]) => sumOf(parts.filter((x) => !UNEARNED.has(x[2])));
VB.counter('renownWalk', 'Adults whose renown is reckoned, once a season each (sim/society reckonRenown)');
// A season's turn of standing into renown, for every adult, as the season begins (sim/clock). One walk of the living.
function reckonRenown(st: State) {
  const kept = Math.pow(0.5, 1 / ((RISE.half * YEAR_DAYS) / SEASON_DAYS));
  for (const id of livingIds(st)) {
    const p = st.pawns[id];
    if (!ofAge(st, p)) continue;
    VB.count.renownWalk++;
    const had = p.renown === undefined ? renownOfBirth(st, p) : p.renown * kept;
    p.renown = Math.max(0, had + RISE.gain * earned(standingParts(st, p)));
  }
}
// The standing the condition of household hh's house on farm f gives (VB-306), or null with no house of its own.
const keptHouse = (st: State, f: State['farmsteads'][number] | null, hh: Household | null) =>
  f && hh && f.household === hh.id && f.rung !== 'shelter' ? houseTerm(st, f) : null;
// What a stone of term `term` (sim/memorial stoneView) would add now to the standing of pawn id, who raises it: what is left under the cap.
function stoneAdds(st: State, id: number, term: number) {
  const p = st.pawns[id],
    hh = p.household === null ? null : st.households[p.household],
    f = hh && !hh.dissolved && hh.farmstead !== null ? st.farmsteads[hh.farmstead] : null,
    house = (isHolder(st, id) && keptHouse(st, f, hh)) || 0,
    now = Memorial.termOf(st, p);
  return Memorial.capped(now + term, house) - Memorial.capped(now, house);
}
// What a stone raised to the dead `dead` by pawn id passes on of the dead's renown now: a parent's or a spouse's, else none.
function stoneRenown(st: State, id: number, dead: number) {
  const p = st.pawns[id];
  return p.father === dead || p.mother === dead || spousesOf(st, id).includes(dead)
    ? RISE.stone * renownOf(st, st.pawns[dead])
    : 0;
}
const sumOf = (parts: StandingPart[]) => parts.reduce((s, x) => s + x[1], 0);
// The standing a sum of gifts gives, and what a gift of `worth` rations more would add to pawn id's (the page's Give).
const giftTerm = (sum: number) => DEED.gift * (1 - Math.exp(-sum / DEED.giftScale));
function giftAdds(st: State, id: number, worth: number) {
  const given = deedNow(st, st.pawns[id], 'gift');
  return giftTerm(given + worth) - (given >= 1 ? giftTerm(given) : 0);
}
// The most a source can give, where it has a bound
const MOST: { readonly [k in StandingFrom]?: number } = {
  // (a great house's decoration a round at a time)
  house:
    Object.values(HOUSE.gain).reduce((a, b) => a + b, HOUSE.term) +
    HOUSE.gain.decor * (BUILD.greatHouse.decor.rounds - 1) -
    HOUSE.gain.walls + // a great house's walls instead
    Stonewalls.OUTER.reduce((a, k) => a + Stonewalls.ROWS[k].gain, 0),
  gifts: DEED.gift,
  office: OFFICE.standing,
  others: CLASS.standing,
  fine: Finery.FINERY.cap,
  craft: CRAFT_STANDING['grand master'],
};
// Pawn id's status as the player reads it: its standing now, by what it comes from, each with the most it can give (null: no bound), and
// for a holder its place among the holders of its village and of the whole map (by standing as last reckoned and
// renown): [place, of how many]. renown: its renown now, and what a season adds to it.
// It only reads.
function statusOf(st: State, id: number) {
  const p = st.pawns[id],
    parts = standingParts(st, p),
    total = sumOf(parts),
    mine = total + RENOWN.place * renownOf(st, p),
    of = (k: StandingFrom) => sumOf(parts.filter((x) => x[2] === k)),
    // the stones have what the house leaves of the cap they share (sim/memorial)
    from = FROM.map((k) => ({
      k,
      v: of(k),
      most: k === 'stones' ? Memorial.roomFor(of('house')) : (MOST[k] ?? null),
    })),
    home = settlementIdOf(st, p);
  let village: [number, number] | null = null,
    all: [number, number] | null = null;
  if (isHolder(st, id)) {
    village = [1, 0];
    all = [1, 0];
    for (const h of st.liveHouseholds || []) {
      VB.count.statusWalk++;
      const hh = st.households[h];
      if (hh.dissolved || hh.farmstead === null || hh.holder === null) continue;
      const above = hh.holder !== id && regard(st.pawns[hh.holder], 'place') > mine + 1e-9 ? 1 : 0;
      all[0] += above;
      all[1]++;
      if (st.farmsteads[hh.farmstead].village !== home) continue;
      village[0] += above;
      village[1]++;
    }
  }
  return { total, from, village, all, renown: { now: renownOf(st, p), gain: RISE.gain * earned(parts) } };
}
VB.counter(
  'statusWalk',
  "Live households read for a holder's place by standing, when its panel is drawn (sim/society statusOf)",
);
const refreshStanding = (st: State) => finish(standingSteps(st));
// The same, a rest after every few pawns (sim/rests): it is made at every death.
function* standingSteps(st: State): Rests {
  let n = 0;
  for (const id of livingIds(st)) {
    const p = st.pawns[id];
    stamp(st, p);
    p.standing = sumOf(standingParts(st, p));
    if (++n % 50 === 0) yield;
  }
}
// The standing of the holders of a village's households follows its meeting's reckoning of their livelihood (sim/class, VB-318).
export type LivelihoodCtx = { hh: Household };
Rules.declare({ id: 'standing.livelihood', owner: 'sim/society', combine: 'sum', base: () => 0 });
on('livelihood', 'sim/society', (st: State, e) => {
  for (const hh of e.households) {
    const p = hh.holder === null ? null : st.pawns[hh.holder];
    if (p && p.alive) p.standing = sumOf(standingParts(st, p));
  }
});
// A host poured ale (sim/occasions): its holder's standing gains at once, not at the year's round.
on('alePoured', 'sim/society', (st: State, e) => {
  const p = st.pawns[e.host];
  if (p.alive) p.standing = sumOf(standingParts(st, p));
});
// A stone raised for the dead (sim/memorial, VB-745): its heir's standing, at once.
on('memorial', 'sim/society', (st: State, e) => {
  const p = st.pawns[e.heir],
    stone = Memorial.memorialsOf(st.farmsteads[e.farm]).findLast((m) => m.heir === e.heir);
  if (!stone) throw new Error(`memorial: pawn ${e.heir} raised no stone on farm ${e.farm}`);
  const more = stoneRenown(st, p.id, stone.dead);
  if (p.alive && more > 0) p.renown = (p.renown ?? renownOfBirth(st, p)) + more;
  if (p.alive) p.standing = sumOf(standingParts(st, p));
});
// A tie of a follower begun or ended (sim/followers, VB-708): its lord's standing, at once.
// Its lords' lords too, whose terms count it at a discount (no cap on depth; a cycle is refused, so the walk ends).
on('follower', 'sim/society', (st: State, e) => {
  for (
    let id = e.lord, n = 0;
    id !== null && id !== undefined && n <= st.pawns.length;
    id = st.pawns[id].looksTo, n++
  ) {
    const p = st.pawns[id];
    if (p.alive) p.standing = sumOf(standingParts(st, p));
  }
});
// A gift of food went from one household to another (sim/exchange): the giver's sum of gifts grows by its worth, at once.
on('gift', 'sim/society', (st: State, e) => {
  const p = st.pawns[e.giver];
  if (!p.alive) return;
  const given = deedNow(st, p, 'gift') + e.worth;
  if (!p.deeds) p.deeds = {};
  p.deeds.gift = [given, st.t];
  p.standing = sumOf(standingParts(st, p));
});
// A debtor refused an ask it owed and could meet (sim/offers breakFaith, VB-707): its sum of breaches grows by the worth refused, at once.
on('faithBroken', 'sim/society', (st: State, e) => {
  const p = st.pawns[e.by];
  if (!p.alive) return;
  if (!p.deeds) p.deeds = {};
  p.deeds.breach = [deedNow(st, p, 'breach') + e.worth, st.t];
  p.standing = sumOf(standingParts(st, p));
});
// A village's work day ended (sim/workdays): the standing of those who turned out, and of the holders who stayed away, at once.
on('workday', 'sim/society', (st: State, e) => {
  for (const id of e.pawns) {
    const p = st.pawns[id];
    if (p.alive) p.standing = sumOf(standingParts(st, p));
  }
});
// What household id owes and is owed (VB-320), in rations: loans, rent and the days of a debt (3 rations a day's work, the worth table's),
// net (positive: owed to it); keep: what it pays the alderman's keep (negative; days owed, or its share of its surplus a year), or what its
// own alderman is paid (positive); need: its members' rations for a year, at least 1.
function debtOf(st: State, id: number) {
  const Ob = M_sim_obligations,
    hh = st.households[id],
    P = toRef('household', id),
    one = (o: Obligation) =>
      o.owes.days !== undefined ? 3 * Ob.left(o) : o.owes.hours !== undefined ? (3 / 8) * Ob.left(o) : Ob.left(o);
  let net = 0,
    keep = 0;
  const sides: [ObligationSide, number][] = [
    ['creditor', 1],
    ['debtor', -1],
  ];
  for (const [as, sign] of sides)
    for (const o of Ob.due(st, P, as)) {
      if (o.kind === 'loan' || o.kind === 'rent' || (o.kind === 'days' && o.source === 'debt')) net += sign * one(o);
      else if (o.kind === 'days' && o.source === 'keep') keep += sign * one(o);
    }
  let need = 0;
  for (const m of hh.members) if (st.pawns[m].alive) need += rationOf(st, st.pawns[m]);
  return { net, keep, need: Math.max(1, need * YEAR_DAYS) };
}
// Whether pawn id remembers a courting refused, not yet faded (it leans to the couple choosing for themselves).
function refusedOnce(st: State, id: number) {
  const recs = recordsOf(st, id);
  if (recs)
    for (const r of recs.values()) {
      const m = r.mem && r.mem.refusedCourting;
      if (m && st.t - m.t < SOCIAL.memories.refusedCourting.days * DAY) return true;
    }
  return false;
}
// Self-interest follows position: what would this option do for me, or for my children? For `people` (pawn records; all the living when
// left out): a village's meeting refreshes its own (VB-278). Each household's first heir is ranked once a call (a memo by household);
// the dead's interest is cleared at the death (sim/lifecycle, killPawn), so no walk of every pawn ever is made.
function refreshInterests(st: State, people: Pawn[] | null = null) {
  const I = Customs.IDX,
    O = Customs.OFF,
    first = new Map();
  const firstHeir = (hh: Household) => {
    if (!first.has(hh.id)) first.set(hh.id, heirRanking(st, hh)[0]);
    return first.get(hh.id);
  };
  for (const p of people || livingIds(st).map((id) => st.pawns[id])) {
    if (!p.alive || !atLeast(st, p, 'youth')) {
      p.interest = null;
      continue;
    }
    const it = Float32Array.from(p.att);
    const set = (dim: string, prefs: Record<string, number>) => {
      const k = I[dim],
        o = O[k];
      for (let j = 0; j < Customs.NOPT[k]; j++) it[o + j] = 0;
      for (const [opt, v] of Object.entries(prefs)) it[o + Customs.optIndex(dim, opt)] = v;
    };
    const holder = isHolder(st, p.id),
      sp = spouseOf(st, p.id),
      spHolder = sp !== null && isHolder(st, sp);
    const heirOfHome =
      p.household !== null && !st.households[p.household].dissolved && firstHeir(st.households[p.household]) === p.id;
    const landless = !holder && !spHolder && !heirOfHome && ofAge(st, p);
    const sibs = siblingsOf(st, p.id).filter((q) => st.pawns[q].alive),
      sisters = sibs.filter((q) => st.pawns[q].sex === 'f').length,
      brothers = sibs.length - sisters;
    if (landless) {
      set('claims', { anyone: 0.6, villagers: 0.4 });
      set('newLand', { intended: 0.5, labour: 0.5 });
      set('heirCount', { buyout: 0.6, split: 0.4 });
      set('voice', { adults: 1 });
    }
    if (landless) set('ownHeir', { behind: 1 });
    if (heirOfHome) set('ownHeir', { keeps: 1 });
    if (holder) {
      set('claims', { kin: 0.5, assembly: 0.5 });
      set('newLand', { village: 1 });
      set('voice', { landholders: 1 });
    }
    if (holder || heirOfHome) set('heirCount', { one: 1 });
    if (heirOfHome && ofAge(st, p)) set('handover', { marriage: 1 });
    if (holder && p.age >= 50) set('handover', { death: 1 });
    if (p.sex === 'f') set('daughterShare', { equal: 1 });
    else if (sisters) set('daughterShare', { half: 1 });
    if (p.sex === 'f' && sp !== null) set('widow', { life: 0.5, outright: 0.5 });
    if (p.sex === 'm' && heirOfHome) set('widow', { keep: 1 });
    if (p.sex === 'f' && brothers && !heirOfHome) set('heirSex', { any: 1 });
    if (p.sex === 'm' && sisters && heirOfHome) set('heirSex', { sonsFirst: 0.6, sons: 0.4 });
    if (spHolder && !holder) set('voice', { heads: 1 });
    if (sibs.length) {
      const older = sibs.filter((q) => st.pawns[q].born < p.born).length;
      if (older === 0) set('birthOrder', { eldest: 1 });
      else if (older === sibs.length) set('birthOrder', { youngest: 1 });
    }
    if (holder && childrenOf(st, p.id).length >= 2) set('birthOrder', { chosen: 1 });
    const young = childrenOf(st, p.id).filter(
      (c) => st.pawns[c].alive && !atLeast(st, st.pawns[c], 'youth') && st.pawns[c].household === p.household,
    );
    if (young.length) set('feedOrder', { children: 1 });
    if (p.kinPush) set('kinLimit', { [p.kinPush.to]: p.kinPush.w });
    // disputed claims (sim/claims): holders favour the claim already made, the landless the claim that is worked or has friends; a household
    // that lost a dispute leans for a while towards the rules that would have let it win
    if (landless) set('dispute', { strongest: 0.5, meeting: 0.5 });
    if (holder) set('dispute', { first: 0.6, kin: 0.4 });
    const gr = p.household !== null ? st.households[p.household].grievance : null;
    if (gr && st.t < gr.until && ofAge(st, p))
      set('dispute', Object.fromEntries(gr.rules.map((r: string) => [r, 1 / gr.rules.length])));
    // the commons (VB-100; Kim, 10 Nov): help its household was given leans a person towards the next higher option than its village's
    const hl = helpLean(st, p, settlementIdOf(st, p));
    if (hl) {
      const o = O[I.commons];
      for (let j = 0; j < Customs.NOPT[I.commons]; j++) it[o + j] = it[o + j] * (1 - hl.w) + (j === hl.to ? hl.w : 0);
    }
    // stocking for winter (VB-711): a head whose herd fills its byre, or whose barn holds over two winters' hay, leans to keeping the herd;
    // one whose herd had lean days this year (herd.lean, kept by sim/byre until the next count: no loss is recorded beyond it) to the hay
    if (holder && p.household !== null) {
      const hh = st.households[p.household],
        herds = herdsOf(st, hh);
      if (herds.length) {
        const full = herds.reduce((n, h) => n + (h.species === 'cattle' ? h.head.length : 0), 0) >= HERD.byre,
          stacked = hayWinters(st, hh) > 2,
          lean = herds.some((h) => h.lean > 0);
        if (lean) set('stocking', { hay: 1 });
        else if (full || stacked) set('stocking', { herd: 1 });
      }
    }
    // who makes a match (VB-826): the unmarried young lean to the couple, holders to the heads; one refused with its courting pair, while the
    // memory of it lasts (SOCIAL.memories.refusedCourting), to the couple
    if (holder) set('matchBy', { heads: 1 });
    else if (sp === null && atLeast(st, p, 'youth') && p.age < 30) set('matchBy', { couple: 1 });
    if (sp === null && refusedOnce(st, p.id)) set('matchBy', { couple: 1 });
    // children born outside marriage (VB-555; Kim, 30 Oct): one born outside, and the parent of one, lean to their inheriting as others
    if (p.outside === true || childrenOf(st, p.id).some((c) => st.pawns[c].outside === true))
      set('outside', { equal: 1 });
    // debtors' politics (VB-320; design.md, Debtors' politics): a household that owes leans to the practices that ease the debtor ("Debts
    // are paid with" labour, "Loans of grain are repaid" as lent), one that is owed to those that favour the creditor (land, a quarter more),
    // each by the net debt against its year's need. "Who judges a case" and "One's own cause": no pull, for no household gains by them in a
    // known direction (a debtor and a creditor each may stand a party). The office likewise: a household paying the alderman's keep leans
    // to the next lesser keep (share, then days, then nothing), his own to the next heavier. "How the alderman is chosen" is a practice no
    // pawn votes on, so it is no interest here (VB-2117).
    if (p.household !== null && ofAge(st, p)) {
      const dh = debtOf(st, p.household),
        vid = settlementIdOf(st, p),
        vil = st.villages && vid !== null && vid !== undefined ? st.villages[vid] : null;
      // under the share nothing is owed: a payer's is what it would set aside (its share of a year's
      // need, a proxy), the alderman's what his village was given
      if (vil && Customs.inForce(st, 'keep', vid) === 'share' && vil.alderman !== undefined && vil.alderman !== null) {
        const hhA = st.pawns[vil.alderman].household;
        if (hhA === p.household) dh.keep += vil.keep ? vil.keep.grain : 0;
        else dh.keep -= dh.need * OFFICE.keepShare; // a proxy: the surplus is help's, above this layer
      }
      const lean = (dim: string, opt: string, w: number) => {
        const k = I[dim],
          o = O[k],
          j = Customs.optIndex(dim, opt);
        for (let q = 0; q < Customs.NOPT[k]; q++) it[o + q] = it[o + q] * (1 - w) + (q === j ? w : 0);
      };
      if (dh.net !== 0) {
        const w = Math.min(1, Math.abs(dh.net) / dh.need);
        lean('debtsPaid', dh.net < 0 ? 'labour' : 'land', w);
        lean('loans', dh.net < 0 ? 'asLent' : 'quarter', w);
      }
      if (dh.keep !== 0) {
        const w = Math.min(1, Math.abs(dh.keep) / dh.need),
          order = ['share', 'days', 'nothing'], // the heavier first
          cur = order.indexOf(Customs.inForce(st, 'keep', settlementIdOf(st, p))),
          to = Math.max(0, Math.min(2, cur + (dh.keep < 0 ? 1 : -1)));
        lean('keep', order[to], w);
      }
    }
    p.interest = it;
  }
}
const option = (c: { args?: VerbArgs['rally'] }) =>
  !(c.args && Number.isInteger(c.args.dim) && c.args.dim >= 0 && c.args.dim < Customs.DIMS.length)
    ? `there is no custom ${c.args && c.args.dim}`
    : !(Number.isInteger(c.args.option) && c.args.option >= 0 && c.args.option < Customs.NOPT[c.args.dim])
      ? `custom ${c.args.dim} has no option ${c.args.option}`
      : null;
const causeWait = (st: State, p: Pawn) => {
  // why the pawn may not take up a new cause yet, or null
  const left = Culture.causeFree(p) - Customs.cultureEnv(st).t;
  return left > 0
    ? `took up a cause ${(Culture.P.causeEvery - left).toFixed(1)} years ago: ${left.toFixed(1)} more before a new one`
    : null;
};
// The data of the events this module emits (sim/events), declared beside their emits (a field's type is the subscribers' contract).
declare module './events.ts' {
  interface EventData {
    customWaited: { village: number; dim: number; from: number; to: number; voices: Pawn[] };
  }
}
// The arguments of this module's verbs (sim/commands), declared beside their handlers: rows of src/types.ts's VerbArgs.
declare module '../types.ts' {
  interface VerbArgs {
    argue: { dim?: any; option?: any };
    decide: { dim?: any; option?: any; village: number; waited?: boolean };
    dropCause: Record<string, any>;
    rally: { dim?: any; option?: any };
  }
}
// ---- a settlement's meeting (source 'meeting') ----
// decide({dim, option, village}): the village's practice of the custom becomes the option, carried out by its alderman (VB-2130)
register('decide', {
  name: 'Decide a custom',
  does: "The village meeting sets the village's practice of a custom.",
  check: (st: State, c) =>
    (Customs.cultureEnv(st).settlements[c.args.village]
      ? agentWhy(st, c.args.village, c.actor)
      : `there is no settlement ${c.args.village}`) ||
    option(c) ||
    (inForceAt(st, c.args.dim, c.args.village) === c.args.option ? 'the practice is that already' : null),
  run: (st: State, c) => {
    const { village, dim, option: to, waited } = c.args,
      from = inForceAt(st, dim, village),
      s = Customs.cultureEnv(st).settlements[village],
      voices = waited ? membersOf(st, village).filter((p) => voiceOf(st, p, s) > 0) : []; // before a change of who speaks
    Culture.setPractice(s, dim, to);
    // one that waited for the alderman is told now (sim/meetings); one carried out at once, by the meeting that decided it
    if (waited) emit(st, 'customWaited', { village, dim, from, to, voices });
  },
});
// argue({dim, option}): the pawn takes up the cause for Culture.P.causeEvery years (the debug's, and the player's for its pawn: VB-211); it
// replaces any cause held. A cause is a long agenda: no new one within those years of the last one taken up (the debug's is not held to that).
register('argue', {
  name: 'Argue a cause',
  does: 'Take up a cause: argue for a custom at talk and at meetings for some years.',
  check: (st: State, c) =>
    notLivingWhy(st, c.actor) || option(c) || (c.source === 'debug' ? null : causeWait(st, st.pawns[c.actor])),
  run: (st: State, c) => {
    const d = Customs.DIMS[c.args.dim],
      { t } = Customs.cultureEnv(st);
    Culture.advocate(st.pawns[c.actor], c.args.dim, c.args.option, t + Culture.P.causeEvery, t);
    personEvent(
      st,
      c.actor,
      'cause',
      `Took up the cause: ${d.label.toLowerCase()}, ${d.opts[c.args.option][1].toLowerCase()}`,
    );
  },
});
// dropCause: the pawn lays down the cause it argues
register('dropCause', {
  name: 'Drop the cause',
  does: 'Lay down the cause one argues.',
  check: (st: State, c) =>
    notLivingWhy(st, c.actor) || (st.pawns[c.actor].advocate ? null : 'the pawn argues no cause'),
  run: (st: State, c) => {
    const p = st.pawns[c.actor],
      a = p.advocate;
    if (!a) throw new Error(`dropCause: pawn ${p.id} argues no cause`); // its check
    const d = Customs.DIMS[a.dim];
    Culture.advocate(p, null, undefined, undefined, Customs.cultureEnv(st).t);
    personEvent(st, c.actor, 'cause', `Dropped the cause: ${d.label.toLowerCase()}`);
  },
});
// rally({dim, option}): a fifth of the settlement's voices, the most esteemed first, take up the cause
register('rally', {
  name: 'Rally',
  does: "A fifth of the village's voices, the most esteemed first, take up a cause.",
  check: (st: State, c) => noSettlementWhy(st, c) || option(c),
  run: (st: State, c) => {
    const { t, settlements } = Customs.cultureEnv(st),
      s = settlements[c.actor.settlement];
    const voiced = membersOf(st, s.id)
      .filter((q) => voiceOf(st, q, s) > 0)
      .sort((x, y) => regard(y, 'rally') - regard(x, 'rally'));
    const want = Math.max(1, Math.ceil(voiced.length * 0.2));
    for (const q of voiced.slice(0, want)) Culture.advocate(q, c.args.dim, c.args.option, t + Culture.P.causeEvery, t);
  },
});
const X_PAGE = [
  'standingParts',
  'statusOf',
  'giftAdds',
  'stoneAdds',
  'stoneRenown',
  'hooks',
  'refreshInterests',
  'updateTies',
] as const;
export {
  craftOf,
  officeStanding,
  CRAFT_STANDING,
  CRAFT_WEIGHT,
  X_PAGE as PAGE,
  TIE,
  standingParts,
  statusOf,
  giftAdds,
  stoneAdds,
  stoneRenown,
  DEED,
  hooks,
  initCulture,
  addSettlement,
  updateTies,
  updateTie,
  refreshStanding,
  standingSteps,
  reckonRenown,
  renownOf,
  RISE,
  refreshInterests,
};

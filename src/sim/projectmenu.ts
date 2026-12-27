// @sys sim/projectmenu [agency]: a head's projects (design.md section 7, How a holder chooses: projects; VB-255): layer 3 of how a holder chooses. Once a
import type { Household, State, Farmstead, HouseholdPlan, ProjectPlan } from '../types.ts';
import type { Cal } from './rules.ts';
import * as VB from '../vb.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import { HERD, DAY, SEASON_DAYS, YEAR_DAYS, WORK, BUILD, cal } from './rules.ts';
import { CROPS, ROTATIONS } from './crops.ts';
import { emit, on } from './events.ts';
import { targetOf } from './steps.ts';
import { issue, register } from './commands.ts';
import { next as rnd } from './rng.ts';
import { log, personEvent, fullName, atHousehold, isHolder, childrenOf, headedBy } from './records.ts';
import { declareDecision } from './decisions.ts';
import { spokenFor, farmsPromised } from './unwed.ts';
import * as Traits from './traits.ts';
import * as Projects from './projects.ts';
import { declareMaking, looks, makingOf } from './makings.ts';
import type { Making } from './makings.ts';
import * as M_sim_claims from './claims.ts';
import { hayWinters } from './herds.ts';
import * as Stores from './stores.ts';
import * as Hands from './hands.ts';
import * as Targets from './targets.ts';
import * as Facilities from './facilityrecords.ts';
import { outbuildingWhy } from './outbuildings.ts';
import { storehouseWhy, grainLoss } from './storehouse.ts';
import { tierOf, turnWhy, inWindow } from './rotations.ts';
import { pickField, freesFields } from './fieldplans.ts';
import { pickMeadow } from './meadows.ts';
import { hayLoss } from './byre.ts';
import * as Obligations from './obligations.ts';
import { OUTER } from './days.ts';
import { torpWhy, torpPlace, torpAt } from './torp.ts';
import { hasPlot, awaitsCottage } from './allotment.ts';
import { barnSteps } from './building.ts';
import * as M_sim_drying from './drying.ts';
import * as ProjectPlans from './projectplans.ts';
import * as Seasonal from './seasonal.ts';
import * as Plans from './plans.ts';
import * as M_sim_asks from './asks.ts';
import { heirRanking } from './heirranking.ts';
import { margin, spare } from './spare.ts';
import * as Works from './works.ts';
import { dailyNeed } from './hunger.ts';
import { hallWhy } from './greathouse.ts';
import { atLeast } from './ages.ts';
// The data of the events this module emits (sim/events), declared beside their emits (a field's type is the subscribers' contract).
declare module './events.ts' {
  interface EventData {
    headTookProject: { hh: Household };
    heirFarm: { village: number; found: boolean; heir: number; by: number; site?: number };
    plotToVillage: { household: any; plan: any; why: any };
  }
}
// season, at its first review and again after the autumn count, a head whose plan's targets are met, whose store holds food beyond the need
// and the seed and whose hands stood idle over a third of the last season has a surplus, and takes one project from a menu weighed by its
// values: a field beyond those it needs, a claim on land (a new hay meadow), a farm for its heir, a storehouse, a barn (not while an heir
// waits for a farm); dropped when the surplus is gone
// a whole season. And once a year the head weighs each small construction (a boat, a cart, a tar pit) by its making's own test (VB-678);
// all of them begun through the verb project, which the played head has as any head

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/projectmenu', {
  projectTaken: { group: 'land', keep: 'generation' }, // a head's project taken and finished (VB-255)
  projectDone: { group: 'land' },
  projectPaused: { group: 'land' }, // a torp paused while the surplus is gone, and taken up again
  projectResumed: { group: 'land' },
});

// The surplus (design.md section 7, How a holder chooses: projects; the first values of VB-255's criteria): food to spare for a
// project (sim/spare, to build), and its hands idle over
// `idle` of their work hours in the last season. The weights of the menu: `base` for each option, `heirs` for the heir's farm (it is
// for an heir past the first, who would be left without the home farm); each times the head's lean (choose). An outbuilding that keeps a
// store (VB-1898: the storehouse the grain, the barn the hay) weighs `base` times what it would save a year (rations, or units of hay)
// over `keep` times its hours of work, at most `outbuilding` (a cap of its own, so that no store's saving outweighs the rest of the menu
// by more); none while it would save nothing (Proposed; Kim, 27 Dec 2026, a barn worth more: a building whose savings of five years
// come to a ration or a unit of hay for each hour of its work weighs as any other option; it stands about 22 years. It was one year's).
const MENU = Object.freeze({
  keep: 0.2,
  outbuilding: 2,
  idle: 1 / 3,
  base: 1,
  heirs: 2,
});
const KIND = Object.freeze(['field', 'claim', 'heir', 'storehouse', 'barn', 'hall', 'trial', 'work', 'enlarge']);
// plan.aim as it is held (see the @state above; written only here): the fields of an aim, its trial and fair optional.
type Aim = {
  year: number | null;
  season: number | null;
  surplus: boolean;
  again: boolean;
  project: number | null;
  what: string | null;
  since: number | null;
  shortSince: number | null;
  trial?: string;
  fair?: number;
};
// One option of the menu (menu): its kind and weight, and the detail its kind needs (a tile, an heir, a crop, rations of fish).
type Option = {
  what: string;
  weight: number;
  tile?: number;
  heir?: number;
  crop?: string;
  n?: number;
  work?: string;
};
// An outbuilding as BUILD holds it (sim/rules): the share of its store's loss it saves, and its hours of work.
type KeepBuild = { loss: number; hours: readonly number[] };

// @state plan.aim (a household's standing plan; VB-255): absent until its first review, then {year (the year of cal of its last look
//   after an autumn count, or null), season (the season of its last look, year * 4 + season), surplus (what the last look found), again
//   (true when a project of the head's ended: it looks again at its next review), project (the id of the head's project plan under way,
//   or null), what (its kind of KIND, or null), since (game hours: when it was taken, or null), shortSince (game hours since the food
//   has stood under the surplus while it is under way, or null), trial (absent, or the crop of a trial taken: VB-351; it has no project
//   plan, and ends when a field is sown with the crop out of turn, or the seed is gone), fair (absent, or the rations of dried fish
//   beyond its household's year that the head took for the fair since its last look after an autumn count: VB-644, no project plan;
//   sim/seasonal's goodTargets adds it to the target)}.
//   Written only here.
// The share of the last season's work hours the household's hands stood idle (1 with none counted; 0 with no hands): read from the
// count sim/agents keeps as their work is reckoned (household.workHours), not from the record.
function idleShare(st: State, hh: Household, c: Cal) {
  const hands = Targets.hands(st, hh);
  if (!hands) return 0;
  const key = c.year * 4 + c.season,
    W = hh.workHours,
    last = !W ? 0 : W[0] === key ? W[2] : W[0] === key - 1 ? W[1] : 0;
  return Math.max(0, 1 - last / (hands * (WORK[1] - WORK[0]) * SEASON_DAYS));
}
// The days its torps owe household hh (sim/torp; Kim, 5 Dec 2026: the head plans with them, a way to enrich oneself), as a share of
// a season of its own hands' work, counted with the idle share.
function torpShare(st: State, hh: Household) {
  const hands = Targets.hands(st, hh);
  let days = 0;
  for (const o of Obligations.due(st, { type: 'household', id: hh.id }, 'creditor', 'days'))
    if (o.source === 'torp') days += Obligations.left(o);
  return hands ? (days * OUTER.hours) / (hands * (WORK[1] - WORK[0]) * SEASON_DAYS) : 0;
}
// Every target of the plan met now: the fields it wants, the woodpile's goal of the season, the hay for its herds' winters; the stores
// against the head's reserve (the template's targets times its bias), not what its horizon adds to lay in before the season's end
// (targets.ahead, VB-254): a far-seeing head lays that in from what it has, and a capable head reaches a surplus more often (design.md
// section 7, projects).
function targetsMet(st: State, plan: HouseholdPlan, hh: Household, f: Farmstead, c: Cal) {
  const W = targetOf(plan, 'wood'),
    H = targetOf(plan, 'hay'),
    A = W.ahead;
  if (
    f.fields.length < targetOf(plan, 'fields').level ||
    Stores.fuelFree(st, hh) < W.seasons[c.season] - (A.season === c.season ? A.wood : 0)
  )
    return false;
  // the hay it should hold by now: none asked in spring and summer, before the mowing; in winter less what the stall has eaten
  if (!hh.herds.length || c.season < 2) return true;
  return hayWinters(st, hh) >= H.level - H.ahead - Math.max(0, c.doy - HERD.stall[0]) / HERD.stallDays;
}
// The game days of food eaten since the autumn count: 0 in autumn itself. A household that held enough then has so much less now and is
// no poorer for it (Kim, 27 Dec 2026: a head looks at its projects each season).
const daysEaten = (c: Cal) => (c.season === 2 ? 0 : (c.doy - HERD.countDay + YEAR_DAYS) % YEAR_DAYS);
// Whether household hh holds the food to take up a project, or to go on with one: what is left by now of what it asks in autumn
// (sim/spare, to build).
const foodToBuild = (st: State, hh: Household, c: Cal) =>
  margin(st, hh, 'build') + daysEaten(c) * dailyNeed(st, hh) >= 0;
// Does the household have a surplus now ({met, food, idle}: each part, and all).
function surplusOf(st: State, plan: HouseholdPlan, hh: Household, f: Farmstead, c: Cal) {
  const met = targetsMet(st, plan, hh, f, c),
    food = foodToBuild(st, hh, c),
    idle = idleShare(st, hh, c) + torpShare(st, hh) > MENU.idle;
  return { met, food, idle, all: met && food && idle };
}
// The heir a farm would be built for: a youth or adult of the household at home (Kim, 13 Dec 2026: begun from 14, so that it stands
// ready when the child is grown), holding no farm nor to have a plot, among those the custom of
// inheritance ranks, past the first, who has the home farm (Kim, 8 Dec 2026: a torp is for the other grown children); null for none.
// Married (a living spouse) or betrothed: a head begins a torp for a child once it is promised in marriage (Kim, 14 Dec 2026: "try
// betrothal"), so that it does not stand empty for years. heirWhy does not ask it: a betrothal on the promise of a torp reads heirWhy.
function heirOf(st: State, hh: Household): number | null {
  const ranking = heirRanking(st, hh);
  for (let i = 1; i < ranking.length; i++) {
    const id = ranking[i],
      p = st.pawns[id];
    if (
      p.alive &&
      atLeast(st, p, 'youth') &&
      spokenFor(st, id) &&
      p.household === hh.id &&
      !isHolder(st, id) &&
      !hasPlot(st, id) &&
      !awaitsCottage(st, id)
    )
      return id;
  }
  return null;
}
// The weight of an outbuilding that keeps a store (VB-1898): what `day` (the store's loss today without it, by the doing's own
// reckoning: sim/storehouse grainLoss, sim/byre hayLoss) comes to a year, times the share it saves (1 − B.loss), against B's hours (MENU.keep).
const keepWeight = (day: number, B: KeepBuild) =>
  Math.min(
    MENU.outbuilding,
    (MENU.base * day * YEAR_DAYS * (1 - B.loss)) / (MENU.keep * B.hours.reduce((a: number, h: number) => a + h, 0)),
  );
VB.counter(
  'projectMenu',
  "A head's menu of projects computed (its options' tiles and sites), for a holder with a surplus and no project, at most once a " +
    'season and when a project ends (sim/projectmenu; VB-255)',
);
// The menu: the options open to the household now, each {what, weight, tile | heir}, computed for the holder (never stored). Only for a
// holder with a surplus and no project (VB.count.projectMenu).
function menu(st: State, plan: HouseholdPlan, hh: Household, f: Farmstead) {
  VB.count.projectMenu++;
  const head = hh.holder,
    ambition = 1 + Traits.of(st, head, 'ambition'),
    generosity = 1 + Traits.of(st, head, 'generosity'),
    T = targetOf(plan, 'fields'),
    out: Option[] = [];
  // a member betrothed on the promise of a torp comes first: its farm is the one project offered (Kim, 8 Dec 2026)
  const pledged = farmsPromised(st, hh).find((id) => heirWhy(st, hh, id) === null);
  if (pledged !== undefined) return [{ what: 'heir', weight: MENU.base, heir: pledged }];
  // a field beyond the target, unless the head counts on its other sources for a field's food already (VB-768): it would let it go again
  if (f.fields.length >= T.level && f.fields.length < T.workable && !freesFields(st, plan, hh)) {
    const tile = pickField(st, f, hh);
    if (tile >= 0) out.push({ what: 'field', weight: MENU.base * ambition, tile });
  }
  const meadow = pickMeadow(st, f, hh);
  if (meadow >= 0) out.push({ what: 'claim', weight: MENU.base * ambition, tile: meadow });
  const heir = heirOf(st, hh);
  if (heir !== null) {
    VB.count.projectMenu++; // a search for the torp's site (sim/torp torpSite), counted with the menus
    // weighed by the head's generosity and ambition, and by how many children will need a farm (Kim, 13 Dec 2026: ambition from the
    // head's trait and its situation)
    if (heirWhy(st, hh, heir) === null)
      out.push({
        what: 'heir',
        weight: MENU.heirs * generosity * ambition * Math.max(1, waitingChildren(st, hh)),
        heir,
      });
  }
  // the storehouse by the grain it would save, the barn by the hay (VB-1898): a farm that leans on crops builds the one first, a farm
  // that leans on animals the other; each under its own check; neither while a grown child waits for the farm it could be given (Kim,
  // 7 Dec 2026: heirs before storage)
  const heirWaits = out.some((x) => x.what === 'heir');
  if (!heirWaits && storehouseWhy(st, hh) === null) {
    const w = keepWeight(grainLoss(st, hh), BUILD.storehouse);
    if (w > 0) out.push({ what: 'storehouse', weight: w });
  }
  if (!heirWaits && barnWhy(st, hh) === null) {
    const w = keepWeight(hayLoss(st, hh), BUILD.barn);
    if (w > 0) out.push({ what: 'barn', weight: w });
  }
  if (!heirWaits) out.push(...gifts(st, hh, f, ambition, generosity));
  // a great house (sim/greathouse), from grain to spare, while no heir waits for a farm
  if (!heirWaits && hallPaid(st, hh) && hallWhy(st, hh) === null)
    out.push({ what: 'hall', weight: MENU.base * ambition });
  const crop = trialCrop(st, plan, hh, f);
  if (crop) out.push({ what: 'trial', weight: MENU.base * ambition, crop });
  // dried fish for the fair (VB-644): in a village by fishing water, rations beyond the household's year that its spare hands can fish and
  // hang and a back load carries; no project plan, a target (VB-698), weighed by the head's lean as the asks' reckoning is (VB-699)
  const n = fairDried(st, hh, f);
  if (n > 0) out.push({ what: 'fair', weight: MENU.base * (plan.head ? plan.head.bias.hours : 1), n });
  return out;
}
// The gifts to its village a rich head may choose (sim/works offers; Kim, 26 Dec 2026: gifts that keep a name), each by the head's ambition,
// for the name it leaves: one left half built first; a bridge by the head's generosity too, a church or its enlargement by its piety, by a
// head who has grain beyond two years' need (sim/spare, to sell).
function gifts(st: State, hh: Household, f: Farmstead, ambition: number, generosity: number): Option[] {
  const by = {
    begun: MENU.heirs,
    bridge: MENU.base * generosity,
    church: MENU.base * (1 + Traits.of(st, hh.holder, 'piety')),
  };
  return Works.offers(st, hh, f, spare(st, hh, 'sell') > 0).map(({ lean, worth, ...o }) => ({
    ...o,
    weight: by[lean] * ambition * worth,
  }));
}
// The rations of dried fish beyond its year that household hh can make for the fair: what its spare hands bring (sim/targets' bound), within
// a back load (sim/asks' carried); 0 where its village does not fish; from the sea, herring, what its salt salts (Kim, 6 Dec).
function fairDried(st: State, hh: Household, f: Farmstead) {
  if (!M_sim_drying.villageFishes(st, st.villages[f.village])) return 0;
  const M = Targets.madeOf('dried fish'),
    most = M.most(st, hh, f, Targets.hands(st, hh) * Targets.TARGET.spareHours),
    g = M_sim_drying.fishingPlace(st, hh, f),
    salted = g && st.w.ocean[g.water] === 1 ? M_sim_drying.herringSalt(hh) : Infinity;
  return Math.floor(Math.min(most, salted, M_sim_asks.carried('dried fish')));
}
// A trial (VB-351; design.md, How the head chooses what to sow: a trial is a project): a good head (sim/rotations' tierOf) whose store
// holds a field's seed of a crop its farm's rotation does not grow tries it on one field; the first such crop of CROPS, or null.
function trialCrop(st: State, plan: HouseholdPlan, hh: Household, f: Farmstead): string | null {
  if (!f.fields.length || tierOf(Seasonal.headSkill(st, hh.id)) !== 'good') return null;
  const R = ROTATIONS[f.fields[0].rotation].courses;
  for (const k in CROPS)
    if ((CROPS[k].seed ?? 0) > 0 && !R.includes(k) && Stores.grainOf(hh, k) >= (CROPS[k].seed ?? 0)) return k;
  return null;
}
// The trial carried out at a review in its crop's window: a free field, a fallow one first, sown with it out of turn (the verb
// sowOutOfTurn, its checks turnWhy); true once sown or given up (the seed eaten), and told.
function tryCrop(st: State, hh: Household, f: Farmstead, A: Aim, c: Cal) {
  const k = A.trial;
  if (k === undefined) throw new Error(`${f.name}'s trial has no crop`);
  if (Stores.grainOf(hh, k) < (CROPS[k].seed ?? 0)) {
    tell(st, hh, 'projectDropped', `${f.name} gives up its trial of ${k}: the seed is gone.`);
    return true;
  }
  const fields = [...f.fields].sort((x, y) => (CROPS[y.crop].fallow ? 1 : 0) - (CROPS[x.crop].fallow ? 1 : 0)),
    fd = fields.find((q) => !q.turn && inWindow(st, k, c, q.tile) && turnWhy(st, f, hh, q.tile, k, c) === null); // sown now: its window open
  if (!fd) return false;
  const done =
    issue(st, {
      actor: hh.holder,
      verb: 'sowOutOfTurn',
      target: hh.id,
      args: { tile: fd.tile, crop: k },
      source: 'pawn',
    }) === true;
  if (done) tell(st, hh, 'projectDone', `${f.name} tries ${k} on a field.`);
  return done;
}
// One option of the menu, by one draw from the stream `plans` over their weights; null for an empty menu.
function choose(st: State, options: Option[]): Option | null {
  if (!options.length) return null;
  let total = 0;
  for (const o of options) total += o.weight;
  let u = rnd(st.rng.plans) * total;
  for (const o of options) if ((u -= o.weight) < 0) return o;
  return options[options.length - 1];
}
// The option begun by the head through the verb project (the player's verb as the head's rule's: source 'pawn'; VB-678): true when a
// project began.
const ARGS: Record<string, (o: Option) => object> = {
  field: (o) => ({ what: 'field', tile: o.tile }),
  claim: (o) => ({ what: 'meadow', tile: o.tile }),
  heir: (o) => ({ what: 'heirFarm', heir: o.heir }),
  storehouse: () => ({ what: 'storehouse' }),
  barn: () => ({ what: 'barn' }),
  work: (o) => ({ what: 'work', kind: o.work, tile: o.tile }),
  enlarge: () => ({ what: 'enlarge' }),
  hall: () => ({ what: 'greathouse' }),
};
function begin(st: State, hh: Household, o: Option) {
  if (o.what === 'trial') return true; // no plan: carried out at its window (tryCrop)
  return (
    issue(st, { actor: hh.holder, verb: 'project', target: hh.id, args: ARGS[o.what](o), source: 'pawn' }) === true
  );
}
const TAKEN: Record<string, (st: State, p: ProjectPlan | null, o: Option) => string> = {
  field: () => 'break a new field',
  claim: () => 'take in a new hay meadow',
  heir: (st, p) => {
    if (p === null || p.intended === undefined) throw new Error('a farm for an heir with no heir named');
    return `build a farm for ${fullName(st.pawns[p.intended])}`;
  },
  storehouse: () => 'build a storehouse',
  barn: () => 'build a barn',
  work: (st, p, o) => `give ${Works.NAMES[o.work ?? '']} to the village`,
  enlarge: () => 'enlarge the church',
  hall: () => 'build a great house',
  trial: (st, p, o) => `try ${o.crop} on a field`,
};
const DONE: Record<string, string> = {
  field: 'a new field',
  claim: 'a new hay meadow',
  heir: 'a new farm for its heir',
  storehouse: 'a new storehouse',
  barn: 'a new barn',
  work: 'given its gift to the village',
  enlarge: 'a larger church',
  hall: 'a great house',
};
// A notable event of the head and its household: a project taken (told on as headTookProject) or finished.
function tell(st: State, hh: Household, kind: string, text: string) {
  personEvent(st, hh.holder, kind, text, false); // recorded below
  log(st, text, { kind, pawn: hh.holder, ...atHousehold(st, hh) });
  if (kind === 'projectTaken') emit(st, 'headTookProject', { hh }); // its torp days called at once (sim/levies)
}
function aimOf(plan: HouseholdPlan): Aim {
  if (!plan.aim)
    plan.aim = {
      year: null,
      season: null,
      surplus: false,
      again: false,
      project: null,
      what: null,
      since: null,
      shortSince: null,
    };
  return plan.aim;
}
// The head's project under way, by its id, or null.
const underWay = (st: State, hh: Household, A: Aim) =>
  Projects.projectsOf(st, 'household', hh.id).find((p: ProjectPlan) => p.id === A.project) || null;
// The project given up: its surplus gone a whole season. Its stakes go with it (sim/claims), as when a head gives one up (sim/plans).
// A plot for the heir is paused instead (pauseTorp), not given up.
function dropMenuProject(st: State, hh: Household, f: Farmstead, A: Aim, p: ProjectPlan) {
  if (A.what === null) throw new Error(`${f.name}'s project has no kind to give up`);
  if (p.what === 'plot') return pauseTorp(st, hh, f, A, p, true);
  const text = `${f.name} gives up building ${A.what === 'work' ? 'its gift to the village' : DONE[A.what]}: its surplus is gone.`;
  personEvent(st, hh.holder, 'projectDropped', text, false); // recorded below
  A.project = A.what = A.since = A.shortSince = null; // given up, not ended: planDropped below leaves `again` as it is
  for (const s of p.steps) if (s.stake && s.place !== undefined) M_sim_claims.dropClaim(st, s.place, p.holder);
  ProjectPlans.drop(st, p, text, { pawn: hh.holder, ...atHousehold(st, hh) });
  A.project = A.what = A.since = A.shortSince = null;
}
// @state plan.paused (a household's plot for its heir, VB-255): absent while it is worked; the game hour it was paused at while its
//   household's surplus is gone (Kim, 8 Dec 2026: paused, not given up, so its work is kept), its jobs not posted (sim/expansion
//   plotJobs, plotTimber). Written only here.
// A torp paused (on: true) when the household's surplus has been gone a whole season, or taken up again (on: false) once its food is
// spare again; the head's aim keeps it as its project meanwhile, so no other is begun. Told on the record.
function pauseTorp(st: State, hh: Household, f: Farmstead, A: Aim, p: ProjectPlan, on: boolean) {
  if (on) p.paused = st.t;
  else delete p.paused;
  A.shortSince = null;
  const who = p.intended === undefined ? 'its heir' : fullName(st.pawns[p.intended]);
  tell(
    st,
    hh,
    on ? 'projectPaused' : 'projectResumed',
    on
      ? `${f.name} stops work on the torp for ${who} until its surplus is back.`
      : `${f.name} takes up work on the torp for ${who} again.`,
  );
}
// The head's project under way watched for its surplus: given up (a torp paused) once the household's food has been short a whole season;
// a paused torp taken up again once its food is spare.
function watch(st: State, hh: Household, f: Farmstead, A: Aim, p: ProjectPlan, c: Cal) {
  if (p.what === 'greathouse') return; // it stands half built until there is grain for its hands again
  const spare = foodToBuild(st, hh, c);
  if (p.paused !== undefined) {
    if (spare) pauseTorp(st, hh, f, A, p, false);
  } else if (spare) A.shortSince = null;
  else if (A.shortSince === null) A.shortSince = st.t;
  else if (st.t - A.shortSince >= SEASON_DAYS * DAY) dropMenuProject(st, hh, f, A, p);
}
// The head of f told to set out to do `what`.
const setsOut = (st: State, hh: Household, f: Farmstead, what: string) =>
  tell(st, hh, 'projectTaken', `${fullName(st.pawns[hh.holder!])} of ${f.name} sets out to ${what}.`);
// At each review of a household's plan (sim/plans' event planReviewed): a project of the head's under way is watched for its surplus;
// at the first review of a season (Kim, 27 Dec 2026; it was one look a year), after the autumn count, or after a project ended, the head
// looks at its surplus and, with one, no project and no hold on projects (VB-253), takes one.
function reviewed(st: State, plan: HouseholdPlan, c: Cal) {
  const hh = st.households[plan.holder.id],
    f = hh.farmstead === null ? null : st.farmsteads[hh.farmstead];
  if (!f || f.household !== hh.id || hh.holder === null || hh.holder === undefined) return;
  weigh(st, plan, hh, f, c);
  const A = plan.aim;
  if (A && A.trial) {
    if (tryCrop(st, hh, f, A, c)) {
      delete A.trial;
      A.what = A.since = null;
      A.again = true;
    }
    return;
  }
  if (A && A.project !== null) {
    const p = underWay(st, hh, A);
    if (!p) {
      A.project = A.what = A.since = A.shortSince = null; // dropped as impossible, or given up by the head (told there)
      A.again = true;
      return;
    }
    watch(st, hh, f, A, p, c);
    return;
  }
  const yearly = c.doy >= HERD.countDay && (!A || A.year !== c.year);
  const turn = c.year * 4 + c.season;
  if (!yearly && !(A && A.again) && A?.season === turn) return;
  const B = aimOf(plan);
  if (yearly) B.year = c.year;
  B.season = turn;
  B.again = false;
  const S = surplusOf(st, plan, hh, f, c);
  B.surplus = S.all;
  if (yearly && B.fair) {
    delete B.fair; // each year's look takes the head's fair project again or lets it go
    Seasonal.goodTargets(st, plan, hh);
  }
  // the head's prudence, its own choice and not a refusal (VB-1668): its look begins a large project only with none under way
  const may = openTo(st, hh, S);
  if (!may || Projects.ownOf(st, hh.id) || Projects.heldOff(st, hh.id)) return;
  const o = choose(
    st,
    menu(st, plan, hh, f).filter((x) => may(x) && !(x.what === 'fair' && B.fair)),
  );
  if (o && o.what === 'fair') return takeFair(st, plan, hh, f, B, o.n ?? 0);
  if (!o || !begin(st, hh, o)) return;
  if (o.what === 'trial') {
    Object.assign(B, { trial: o.crop, what: 'trial', since: st.t });
    return setsOut(st, hh, f, TAKEN.trial(st, null, o));
  }
  const p = Projects.ownOf(st, hh.id);
  if (!p) return;
  B.project = p.id;
  B.what = o.what;
  B.since = st.t;
  B.shortSince = null;
  setsOut(st, hh, f, TAKEN[o.what](st, p, o));
}
VB.reviewStage({
  at: 230,
  owner: 'sim/projectmenu',
  note: "the head's projects and small makings",
  run: (st: State, d) => reviewed(st, d.plan, d.c),
});
// @state plan.weighed (VB-678): absent until the head's first yearly look at a making, then {[what]: the year of cal of its last look},
//   for the makings with a look (sim/makings: a boat, a cart, a tar pit). Written only here.
// The head's yearly look at the small constructions (VB-678; no project by the calendar): at its first review on or after each making's
// `from` in a year, a head that does not hold off projects and may begin one (none under way) asks the making's own `want`, and begins
// it through the verb project with the args it gives. Each a review: a comparison of the day a making.
function weigh(st: State, plan: HouseholdPlan, hh: Household, f: Farmstead, c: Cal) {
  if (Projects.heldOff(st, hh.id)) return;
  for (const M of looks()) {
    if (c.doy < M.look.from || (plan.weighed && plan.weighed[M.what] === c.year)) continue;
    (plan.weighed || (plan.weighed = {}))[M.what] = c.year;
    lookAt(st, hh, f, M, c);
  }
}
// The head's look at the making M now: when it may begin one, the making's want, and the verb with the args it gives; true when begun.
function lookAt(st: State, hh: Household, f: Farmstead, M: Making | null, c: Cal) {
  if (M === null || M.what === undefined) throw new Error('a look needs a making, with a name');
  if (!Projects.mayBegin(st, hh, M.what)) return false;
  if (!M.look) throw new Error(`the making ${M.what} has no look`);
  const args = M.look.want(st, hh, f, c);
  if (!args) return false;
  return (
    issue(st, {
      actor: hh.holder,
      verb: 'project',
      target: hh.id,
      args: { ...args, what: M.what },
      source: 'pawn',
    }) === true
  );
}
// The look at making `what` of household hh's head now, out of its yearly turn, or with hh omitted of every head holding its farm, in
// the order of the villages' farms (the tests' starter): the households that began one.
function lookNow(st: State, what: string, hh: Household) {
  const M = makingOf(what),
    c = cal(st.t),
    out = [];
  for (const v of hh ? [null] : st.villages)
    for (const id of hh ? [hh.farmstead] : v === null ? [] : v.farmsteads) {
      const f = st.farmsteads[id],
        h = hh || (f.household === null ? null : st.households[f.household]);
      if (h && !h.dissolved && h.holder !== null && h.holder !== undefined && f.household === h.id)
        if (lookAt(st, h, f, M, c)) out.push(h);
    }
  return out;
}

// A step of a household's project done (after sim/plans has advanced it): the head's project finished is told, and the head looks
// again at its next review.
on('stepDone', 'sim/projectmenu', (st: State, d) => {
  if (d.type !== 'household') return;
  const plan = d.id === null ? undefined : st.plans.households.get(d.id),
    A = plan && plan.aim;
  if (d.id === null || !A || A.project === null) return;
  const hh = st.households[d.id];
  if (underWay(st, hh, A)) return;
  if (A.what === null) throw new Error(`household ${hh.id}'s project has no kind`);
  const f = st.farmsteads[hh.farmstead];
  if (hh.holder !== null && hh.holder !== undefined) tell(st, hh, 'projectDone', `${f.name} has ${DONE[A.what]}.`);
  A.project = A.what = A.since = A.shortSince = null;
  A.again = true;
});
// The head's project dropped by another rule (a stake lapsed, its goods short: sim/plans' dropProject; VB-1224): the aim ends at once, as
// its next review would end it, so that a household that reviews no plan meanwhile (its farm held in trust) keeps no aim on a plan gone.
on('projectDropped', 'sim/projectmenu', (st: State, d) => {
  if (d.plan.holder.type !== 'household') return;
  const plan = st.plans.households.get(d.plan.holder.id),
    A = plan && plan.aim;
  if (!A || A.project !== d.plan.id) return;
  A.project = A.what = A.since = A.shortSince = null;
  A.again = true;
});
// A household's plot for its heir passed to its village (sim/expansion): the head's project is over, and it looks again.
on('projectHanded', 'sim/projectmenu', (st: State, d) => {
  const plan = d.plan.by !== undefined ? st.plans.households.get(d.plan.by) : null,
    A = plan && plan.aim;
  if (!A || A.project !== d.plan.id) return;
  A.project = A.what = A.since = A.shortSince = null;
  A.again = true;
});
// Why household hh may not begin a barn now, or null (the verb barn): a farm of its own with none, no booth, none under way, a village
// wood to fell its timber in; beside any other project (VB-1668).
const barnWhy = (st: State, hh: Household) => outbuildingWhy(st, hh, 'barn');
// Why household hh may not begin a farm for pawn `heir` now, or null (the verb heirFarm): one of the household, of any age (Kim, 27 Dec
// 2026), with no farm nor plot (one under way counts: hasPlot); beside any other project (VB-1668); the alderman's leave and a torp's site
// (sim/torp torpWhy), or tile `site`, where its head names the torp's place (Kim, 27 Dec 2026: torpAt). The menu offers the heir's farm
// by this same test.
function heirWhy(st: State, hh: Household, heir: number, site?: number) {
  const f = hh.farmstead === null ? null : st.farmsteads[hh.farmstead];
  if (!f || f.household !== hh.id) return `the household has no farm of its own`;
  const p = st.pawns[heir];
  if (!p || !p.alive || p.household !== hh.id) return `pawn ${heir} is not of the household`;
  if (isHolder(st, heir) || hasPlot(st, heir) || awaitsCottage(st, heir)) return `pawn ${heir} has a farm or a plot`;
  if (site === undefined) return torpWhy(st, hh); // the village's leave, and a torp's site (sim/torp)
  const at = torpAt(st, hh, site); // the place its head names
  return typeof at === 'string' ? at : null;
}
// The head's fair project taken: n rations of fish dried for the fair, its targets laid again
function takeFair(st: State, plan: HouseholdPlan, hh: Household, f: Farmstead, B: Aim, n: number) {
  B.fair = n;
  Seasonal.goodTargets(st, plan, hh);
  tell(
    st,
    hh,
    'projectTaken',
    `${fullName(st.pawns[hh.holder])} of ${f.name} sets out to dry ${n} rations of fish for the fair.`,
  );
}
// Which projects of the menu a head may take now, a test of an option, or null for none: with a surplus, any; with its targets met and
// food to spare but no idle hands of its own, those it can hire for: a farm for each child (Kim, 13 Dec 2026: an ambitious head hires to
// get it done) with grain enough for hands (sim/hands canHire), and a great house (hallPaid)
function openTo(st: State, hh: Household, S: { all: boolean; met: boolean; food: boolean }) {
  if (S.all) return () => true;
  if (!S.met || !S.food) return null;
  const heir = Hands.canHire(st, hh),
    hall = hallPaid(st, hh);
  return heir || hall ? (x: Option) => (x.what === 'heir' && heir) || (x.what === 'hall' && hall) : null;
}
// Whether household hh has the grain to begin a great house: BUILD.greatHouse.begin of its wages at the customary pay (sim/spare `show`)
const hallPaid = (st: State, hh: Household) =>
  spare(st, hh, 'show') >=
  BUILD.greatHouse.begin * Hands.CUSTOM * BUILD.greatHouse.hours.reduce((a: number, h: number) => a + h, 0);
// The children of the household's head who will need a farm of their own: alive, at home, 12 or older, past the first of the custom's
// ranking (who has the home farm), holding no farm nor plot
function waitingChildren(st: State, hh: Household) {
  const ranking = heirRanking(st, hh);
  let n = 0;
  for (let i = 1; i < ranking.length; i++) {
    const p = st.pawns[ranking[i]];
    if (p.alive && p.age >= 12 && p.household === hh.id && !isHolder(st, p.id) && !hasPlot(st, p.id)) n++;
  }
  return n;
}
// The barn (VB-255), a making begun through the verb project (VB-678; sim/projects' declare): a project at the house (sim/building's
// barnSteps: the facility founded at the house), under barnWhy; a large project, offered by the menu.
declareMaking('barn', {
  why: (st: State, hh: Household) => barnWhy(st, hh),
  begin: (st: State, hh: Household, f: Farmstead) => barnSteps(st, f),
  made: (st: State, hh: Household, f: Farmstead, plan) => Facilities.foundOn(st, 'barn', f, plan),
});
// The farm for the heir (VB-255), a making begun through the verb project with args.heir (VB-678): clearing a plot and building its
// cottage for pawn `heir`, one of the household with no farm, as the household's project (sim/expansion's plot, held by the
// household, which sim/torp begins on the event heirFarm), under heirWhy; a large project, offered by the menu.
declareMaking('heirFarm', {
  why: (st: State, hh: Household, f: Farmstead, args) => heirWhy(st, hh, args && args.heir, args && args.site),
  begin: (st: State, hh: Household, f: Farmstead, args) => {
    // the place its head names; else its own village, one some way off whose wood has room, or new land (Kim, 13 Dec 2026)
    const named = args.site === undefined ? null : torpAt(st, hh, args.site),
      at = named && typeof named !== 'string' ? named : torpPlace(st, hh);
    emit(st, 'heirFarm', {
      village: at ? at.village.id : f.village,
      found: !!at && at.found,
      heir: args.heir,
      by: hh.id,
      ...(args.site === undefined ? {} : { site: args.site }),
    });
    return null;
  },
});
// The arguments of this module's verbs (sim/commands), declared beside their handlers: rows of src/types.ts's VerbArgs.
declare module '../types.ts' {
  interface VerbArgs {
    plotToVillage: { plan?: any; why?: any };
  }
}
// plotToVillage({plan, why}): household target's plot for its heir (project plan `plan`) passes to its village, its tiles and work with
// it (VB-255; sim/expansion hears it by an event): its head gives it up, the household dissolves, the heir cannot take it
// The right (VB-681): the head of the household gives it up (Plans.heads), or the plot's own course passes it on (source 'construction':
// its heir cannot take it, its household is no more), with no actor.
register('plotToVillage', {
  name: 'Give up the plot',
  does: 'The head gives a plot back to the village.',
  check: (st: State, c) =>
    (c.source === 'construction' || c.source === 'debug'
      ? c.actor === null
        ? null
        : 'a plot passes to its village by its own course with no actor'
      : Plans.heads(st, c)) ||
    (Projects.projectsOf(st, 'household', c.target).some(
      (p: ProjectPlan) => p.what === 'plot' && p.id === (c.args && c.args.plan),
    )
      ? null
      : `the household has no plot ${c.args && c.args.plan} under way`),
  run: (st: State, c) =>
    emit(st, 'plotToVillage', { household: c.target, plan: c.args.plan, why: c.args.why || 'given up' }),
});
// A farm site for a child of the head at home, of any age, who holds no farm and has none under way (Kim, 27 Dec 2026: the Decisions hold
// what sets a child up, beside its match and the grant). Ready, so counted and told, once the child is a youth; before that it stands
// under Any time. Taken with `site`, the tile the head names; without, at the place the household would find itself (heirFarm). A head not
// played keeps to its menu, so the kind has no `weigh`.
const sitesFor = (st: State, hh: Household): number[] =>
  childrenOf(st, hh.holder!).filter((id) => {
    const p = st.pawns[id];
    return p.alive && p.household === hh.id && !isHolder(st, id) && !hasPlot(st, id) && !awaitsCottage(st, id);
  });
declareDecision('farmSite', {
  label: 'Choose a farm site',
  icon: 'torp',
  standing: (st, id, a: any) => Number.isInteger(a.to) && !atLeast(st, st.pawns[a.to], 'youth'),
  title: (st, id, a: any) =>
    Number.isInteger(a.to) ? `Choose a farm site for ${st.pawns[a.to].given}` : 'Choose a farm site',
  who: (st, id) => {
    const hh = headedBy(st, id);
    return !!hh && hh.farmstead !== null && sitesFor(st, hh).length > 0;
  },
  options: (st, id) => sitesFor(st, headedBy(st, id)!).map((to) => ({ to })),
  prereqs: (st, id, a: any) => {
    const hh = headedBy(st, id),
      free = !!hh && sitesFor(st, hh).includes(a.to),
      place = free && heirWhy(st, hh!, a.to, a.site) === null;
    return [
      { k: 'free to take it', sort: 'position', have: free ? 1 : 0, need: 1, unit: '', met: free },
      { k: 'leave and land for it', sort: 'place', have: place ? 1 : 0, need: 1, unit: '', met: place },
    ];
  },
  take: (st, id, a: any) => {
    const args: any = { what: 'heirFarm', heir: a.to, ...(a.site === undefined ? {} : { site: a.site }) },
      r = issue(st, {
        actor: id,
        verb: 'project',
        target: headedBy(st, id)!.id,
        args,
        source: 'player',
      });
    return r === true
      ? `Began a farm for ${fullName(st.pawns[a.to])}`
      : `could not begin a farm for ${fullName(st.pawns[a.to])}: ${r}`;
  },
});
export { MENU, KIND, lookNow, idleShare, surplusOf, menu, choose, heirOf, barnWhy, heirWhy, waitingChildren };

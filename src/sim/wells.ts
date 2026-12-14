// @sys sim/wells [material]: a household's well (VB-1584): the making `well`, dug at the house on the house's own tile in the hours its ground's depth
import type { Cal } from './rules.ts';
import type { Household, State, Job, Agent, Farmstead, Village, ProjectPlan, PlanStep, Facility } from '../types.ts';
import { FRESH, WELL, NO_WELL, BANDS, band, bandMid, bandStone, wellHours, wellStone } from '../world/water.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import { YEAR_DAYS, SEASON_DAYS } from './rules.ts';
import { targetOf } from './steps.ts';
import { issue } from './commands.ts';
import { WATER, dayFetch, waterOf, wellDug, siteWater, slowsDrawing } from './water.ts';
import { structureOf } from './facilities.ts';
import * as Records from './facilityrecords.ts';
import * as VB from '../vb.ts';
import { log, atFarm } from './records.ts';
import * as Projects from './projects.ts';
import { declareMaking } from './makings.ts';
import * as Stores from './stores.ts';
import { kind, jobs } from './tasks.ts';
// The farmstead fields this module owns, declared beside their code (the shared record is src/types.ts's Farmstead; TypeScript merges them).
declare module '../types.ts' {
  interface Farmstead {
    wellMeant?: any;
  }
}
// asks and lined with stone off the household's heap; the head's test of whether a well pays, on its planning day, and the stone it wants
// on its heap for one; the well a new site was chosen for, which its settlers dig with the booth and the clearing (VB-1587); the well
// finished is a source on the map (sim/water)
// Design: design.md, Goods and the farming year, Water by the site (Wells: A household's well). The well's cost is world/water's one rule
// (wellHours, wellStone), which the village's well reads too (sim/green). What a head knows before it digs is the ground's band, never
// the depth: it weighs the band's middle, sets aside the band's most stone, and meets the depth when water is struck.

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/wells', {
  wellDug: {}, // a household's well dug by its house (VB-1584)
  wellMaintained: {}, // a household's well maintained (Kim, 14 Dec)
});

// @tunable WELL_KEEP: a well kept (VB-2137 part 5; Kim, 2 Dec; gradual wear, Kim 14 Dec). A well silts as its structure wears (its
//   silt, 1 - structure: the belongings row's long life; no cleaning out of its own, which maintaining folds in), and its water seeps
//   in the slower: a trip's drawing takes 1 + `slow` times its silt as long (six minutes whole, about an hour nearly silted). It is
//   kept by one act of its own, maintaining (cleaned out and its lining's own stone laid again, no new stone), apart from any other
//   upkeep: `maintain`, the share of the digging's hours that maintaining a well silted through takes, its silt's share of them for one
//   silting; `may`, the silt from which a standing well may be maintained (the act); `at`, the silt at which a head's rule maintains it
//   (and the household is warned: half silted). Its life is its belongings row's (sim/belongings well, villagewell). Starting values.
const WELL_KEEP = { maintain: 0.5, slow: 9, may: 0.25, at: 0.5 };
// The silt of well facility fac (a farm's or the village's): 1 less its structure while it stands, 1 once it has silted up.
const siltOf = (st: State, fac: Facility) => (fac.built === null ? 1 : 1 - structureOf(st, fac));
// The hours of maintaining a well in ground `depth` metres to the water, silted `silt`: its silt's share of WELL_KEEP.maintain of the
// digging's hours (world/water wellHours).
const maintainHours = (depth: number, silt: number) => wellHours(depth) * WELL_KEEP.maintain * silt;
// The well a household of farm f draws at on `tile`: its own, on its house's tile, or its village's; null where `tile` holds none.
function wellAt(st: State, tile: number, f: Farmstead | null) {
  if (f && tile === f.house) return Records.ofFarm(st, f, 'well');
  const fac = Records.at(st, tile);
  return fac && fac.kind === 'villagewell' ? fac : null;
}
// How much longer the drawing takes at `tile` for farm f's household: 1 + WELL_KEEP.slow times the silt of a well there, else 1.
slowsDrawing((st: State, tile: number, f: Farmstead | null) => {
  const fac = wellAt(st, tile, f);
  return fac && fac.built !== null ? 1 + WELL_KEEP.slow * siltOf(st, fac) : 1;
});
// A farm's well, once dug, is a facility of its farm (sim/facilityrecords): it silts as it wears and is kept by maintaining alone (the
// making maintainwell; no upkeep of sim/facilities), and at the end of its structure silts up (fallIn): no source until it is maintained. Dug by
// its own work (housewell), never founded by stages (declared `farm`, so the verb found refuses it); drawn as the map's source, not as a building.
Records.declareFacility('well', {
  name: 'well',
  stages: [{ hours: bandMid(1), name: 'digging and lining the well' }],
  may: () => 'a well is dug by its household (sim/wells)',
  farm: true,
  unseen: true,
  fallsAs: 'has silted up; it gives no water until it is maintained',
  fell: (st: State, fac) => {
    wellDug(st, fac.tile, null, st.farmsteads[fac.owner.id], false);
    st.visualDirty = true;
  },
});
// Farm f's well, dug once (standing by its house, or silted up), to be maintained, or null: none was ever dug.
const dugOnce = (st: State, f: Farmstead) => {
  const fac = Records.ofFarm(st, f, 'well');
  return fac && (fac.built === null || hasWell(st, f)) ? fac : null;
};
// Farm f's well that may be maintained: dug once, and silted up or standing silted at least `from` (WELL_KEEP.may: the act); or null.
const maintainable = (st: State, f: Farmstead, from = WELL_KEEP.may) => {
  const fac = dugOnce(st, f);
  return fac && (fac.built === null || siltOf(st, fac) >= from) ? fac : null;
};
// The loads of stone on household hh's heap that no plan holds.
const free = (st: State, hh: Household) => Stores.heldOf(hh, 'stone') - Stores.reserved(st, hh, 'stone');
// Whether farm f has a well of its own, on its house's tile.
const hasWell = (st: State, f: Farmstead) => st.w.fresh[f.house] === FRESH.WELL;
// Why household hh, holding farm f, may not begin a well now, but for its stone; or null. The ground has none (mountain, snow, water
// deeper than WELL.deepest), the farm has one (a well silted up is maintained, not dug again), or one is being dug; beside any other
// project (VB-1668).
function ground(st: State, hh: Household, f: Farmstead) {
  if (!(st.w.waterDepth[f.house] < NO_WELL)) return `there is no well in the ground of ${f.name}`;
  if (hasWell(st, f)) return `${f.name} has a well`;
  if (dugOnce(st, f)) return `${f.name}'s well has silted up: it is maintained, not dug again`;
  return Projects.underWay(st, hh.id, 'well') ? `${f.name} has a well under way` : null;
}
// The stone a well on farm f's ground is begun with: the most its band may take, since the depth is not known before the digging.
const lining = (st: State, f: Farmstead) => bandStone(band(st.w.waterDepth[f.house]));
// The verb's one check, for every head (sim/makings): the ground's, and the lining's stone free on the heap.
function why(st: State, hh: Household, f: Farmstead) {
  const no = ground(st, hh, f);
  if (no) return no;
  const need = lining(st, f),
    have = Math.floor(free(st, hh) + 1e-9);
  return have >= need
    ? null
    : `a ${BANDS[band(st.w.waterDepth[f.house])].name} well may take ${need} loads of stone for its lining, and the heap holds ${have} free`;
}
// Whether a well of its own pays farm f's household (design.md, A household's well): the hours of fetching it saves in WELL.payYears,
// the household's day's fetch as it is made (VB-1604; sim/water waterOf: the trips its people at home make at its source as found,
// farmstead.water, with its cart where that is the cheaper) against the drawing at the door for each trip, are more than the well's
// hours at the head's estimate, the middle of the ground's band. A farm with no water in reach reckons the farthest fetch a farm
// makes. Numbers the farm's source already holds, and the household's members counted: nothing is searched.
function pays(st: State, f: Farmstead) {
  const d = st.w.waterDepth[f.house];
  if (!f.water || !(d < NO_WELL) || hasWell(st, f)) return false;
  const W = waterOf(st, f),
    fetch = W.none ? dayFetch(WATER.search, W.people, W.kind).hours : W.hours;
  return (fetch - dayFetch(0, W.people, W.kind).hours) * WELL.payYears * YEAR_DAYS > bandMid(band(d));
}
// A household makes its land first (as its building step does, sim/building): while it has fewer fields than its plan wants, or
// keeps animals with no meadow to mow for them, its head's rule begins no well (tests/meadows.js: a founder's first meadow is late
// as it is). Two comparisons; the played head digs when it likes.
function landFirst(st: State, hh: Household, f: Farmstead) {
  const plan = st.plans.households.get(hh.id);
  return (
    (!!targetOf(plan, 'fields') && f.fields.length < targetOf(plan, 'fields').level) ||
    (hh.herds.length > 0 && !f.meadows.length)
  );
}
// Whether the head of household hh, holding farm f, means to dig: a well pays, its ground and its plans allow one, its land is
// made, and it does not hold off projects (sim/projects mayBegin); and, its prudence (VB-1584's criterion: the well is long work; its
// own choice, not a refusal, VB-1668), no large project of the household's under way. Where the site was chosen for its well
// (farmstead.wellMeant) the leader weighed it before the house was placed: it is dug with the booth and the clearing, the land not
// waited for, the cottage's and the first field's work beside it.
const means = (st: State, hh: Household, f: Farmstead) =>
  f.household === hh.id &&
  Projects.mayBegin(st, hh, 'well') &&
  ground(st, hh, f) === null &&
  (f.wellMeant || (!Projects.ownOf(st, hh.id) && pays(st, f) && !landFirst(st, hh, f)));
// ---- the well a new site was chosen for (VB-1587; design.md, Water by the site, Wells, At a new site) ----
// The farm f just founded on its site in village v by `people` settlers: where the site's water, as its leader reckoned it before
// placing the house (sim/water siteWater: the site search's least), is the well it means to dig, the farm is marked so. Array reads,
// and one bounded search from the site where the village it joins has a well.
function siteWell(st: State, f: Farmstead, v: Village, people: number | undefined) {
  // @state farmstead.wellMeant: true while the farm's site, chosen for the well its settlers mean to dig (sim/settle settleFarm), has
  //   no well yet: its household gathers the lining's stone and digs with the booth and the clearing, whatever the season and its
  //   land; absent otherwise, and once water is struck (VB-1587)
  // @notstock farmstead.wellMeant: land, buildings and their records (fields, meadows, a site's timber)
  if (siteWater(st, f.house, people, v).by === 'well') f.wellMeant = true;
}
// A load of stone has come onto household hh's heap (sim/building stoneHome): at a site chosen for its well the digging is begun with
// the last load of its lining, by the head, through the verb every head has. A comparison a load.
function stoneIn(st: State, hh: Household) {
  const f = hh.farmstead === null ? null : st.farmsteads[hh.farmstead];
  if (!f || !f.wellMeant || hh.holder === null || hh.holder === undefined) return;
  if (means(st, hh, f) && why(st, hh, f) === null)
    issue(st, { actor: hh.holder, verb: 'project', target: hh.id, args: { what: 'well' }, source: 'pawn' });
}
// The loads of stone household hh's heap lacks for the well its head means to dig, 0 when it means none or has them: its building
// step gathers them (sim/building: picked or quarried, as the foundation's), since a heap holds little that no work asked for.
const stoneLacking = (st: State, hh: Household, f: Farmstead) =>
  means(st, hh, f) ? Math.max(0, lining(st, f) - Math.floor(free(st, hh) + 1e-9)) : 0;
declareMaking('well', {
  small: true,
  why,
  begin: (st: State, hh: Household, f: Farmstead) => ({
    steps: [
      {
        kind: 'housewell',
        place: f.house,
        hours: wellHours(st.w.waterDepth[f.house]),
        spends: { stone: lining(st, f) },
      },
    ],
  }),
});
// ---- maintaining a farm's well (Kim, 14 Dec): an act of its own, apart from any other upkeep ----
// Why household hh, holding farm f, may not maintain its well now, or null: it has none, one silted less than WELL_KEEP.may, or its
// maintaining is under way. No stone: its own lining's is laid again.
function maintainWhy(st: State, hh: Household, f: Farmstead) {
  if (!dugOnce(st, f)) return `${f.name} has no well to maintain`;
  if (Projects.underWay(st, hh.id, 'maintainwell')) return `${f.name}'s well is being maintained`;
  return maintainable(st, f) ? null : `${f.name}'s well is silted less than ${Math.round(WELL_KEEP.may * 100)}%`;
}
declareMaking('maintainwell', {
  small: true,
  why: maintainWhy,
  begin: (st: State, hh: Household, f: Farmstead) => {
    const fac = dugOnce(st, f);
    if (!fac) throw new Error(`maintainwell: ${f.name} has no well`);
    return {
      steps: [
        { kind: 'maintainwell', place: f.house, hours: maintainHours(st.w.waterDepth[f.house], siltOf(st, fac)) },
      ],
    };
  },
});
// The well maintained: whole again, a source on the map (the farm finds its source again where it had silted up).
function maintained(st: State, j: Job, hh: Household, plan: ProjectPlan, s: PlanStep) {
  const f = j.farm;
  if (s.place === undefined) throw new Error(`well plan ${plan.id}'s maintaining step has no place`);
  wellDug(st, s.place, null, f);
  Records.standsWhole(st, 'well', f.house, { type: 'farm', id: f.id });
  st.visualDirty = true;
  log(st, `${f.name} has maintained its well.`, { kind: 'wellMaintained', ...atFarm(f) });
}
// The slack of the year, when the head's rule begins the digging: the first half of summer, between the sowing and the haymaking,
// and winter, as a house is raised onto stone then (sim/building's slack); a well begun in the hay harvest cost a byre its hay
// (tests/byre.js). The played head digs when it likes.
const slack = (c: Cal) => (c.season === 1 && c.sday < SEASON_DAYS / 2) || c.season === 3;
// On the household's planning day in the slack its head weighs a well: begun, through the verb every head has, when it pays and the
// verb's check passes (the stone on its heap). A comparison of numbers a planning day; no search.
VB.reviewStage({
  at: 80,
  owner: 'sim/wells',
  on: ['day'],
  note: 'a well weighed in the slack',
  run: (st: State, d) => {
    if (d.plan.holder.type !== 'household') return;
    const hh = st.households[d.plan.holder.id],
      f = hh.farmstead === null ? null : st.farmsteads[hh.farmstead];
    if (!f || hh.holder === null || hh.holder === undefined) return;
    // its own well maintained: at once once silted up, in the slack once half silted (WELL_KEEP.at), before it runs dry (Kim, 14 Dec)
    const keep = f.household === hh.id ? maintainable(st, f, WELL_KEEP.at) : null;
    if (keep && (keep.built === null || slack(d.c))) {
      if (Projects.mayBegin(st, hh, 'maintainwell') && maintainWhy(st, hh, f) === null)
        issue(st, { actor: hh.holder, verb: 'project', target: hh.id, args: { what: 'maintainwell' }, source: 'pawn' });
      return;
    }
    if (!f.wellMeant && !slack(d.c)) return; // a site's well waits for no season
    if (!means(st, hh, f) || why(st, hh, f) !== null) return;
    issue(st, { actor: hh.holder, verb: 'project', target: hh.id, args: { what: 'well' }, source: 'pawn' });
  },
});
// Water is struck and the well lined: the lining takes the stone its depth asks, of what was set aside (the rest stays on the heap);
// the well is a source on the map, on the house's tile, and the farm finds its source again.
function struck(st: State, j: Job, hh: Household, plan: ProjectPlan, s: PlanStep) {
  const f = j.farm;
  if (s.place === undefined) throw new Error(`well plan ${plan.id}'s lining step has no place`);
  const depth = st.w.waterDepth[s.place];
  // the depth met: what the lining takes of the stone set aside, which sim/projectplans spends as the step ends
  const spends = plan.steps[plan.open].spends;
  if (!spends) throw new Error(`well plan ${plan.id}'s lining step spends nothing`);
  spends.stone = Math.min(spends.stone, wellStone(depth)); // lint-allow: owner the step's own module names its spend
  const site = !!f.wellMeant;
  delete f.wellMeant; // the well its site was chosen for is dug
  wellDug(st, s.place, null, f);
  Records.standsWhole(st, 'well', f.house, { type: 'farm', id: f.id }); // a facility of its farm from now: it wears and is kept (VB-2137 part 5)
  st.visualDirty = true;
  log(st, `${f.name} has struck water and lined a well by its house.`, {
    kind: 'wellDug',
    ...atFarm(f),
    ...(site ? { site: true, hours: s.hours } : {}),
  });
}
const byHouse = (st: State, a: Agent, j: Job) => [
  st.w.hx[j.farm.house] + 1 + a.ox * 0.3,
  st.w.hy[j.farm.house] + 19 + a.oy * 0.2,
];
// The job kind (sim/kinds registers it): the open step of the household's well, posted with its hours by sim/projects' landProject.
const KINDS = {
  housewell: kind({
    words: {
      verb: 'Digging and lining a well',
      go: 'Going to dig the well',
      name: 'Dig a well by the house',
      label: 'Well',
    },
    where: {
      at: ['farm'],
      needs: ['stone'],
      gives: ['well'],
      anim: 'hoe',
      spot: byHouse,
    },
    work: {
      hours: bandMid(1),
      hands: 2,
      type: 'wood', // as a cart's building and a tar pit's digging
      project: true,
    },
    ends: {
      done: (st: State, j: Job, hh: Household) => Projects.stepEnds(st, j, hh, struck),
    },
  }),
  maintainwell: kind({
    words: {
      verb: 'Maintaining the well',
      go: 'Going to maintain the well',
      name: 'Maintain the well',
      label: 'Well',
    },
    where: {
      at: ['farm'],
      needs: [],
      gives: ['well'],
      anim: 'hoe',
      spot: byHouse,
    },
    work: {
      hours: bandMid(1) * WELL_KEEP.maintain, // a job's are its step's, by the depth and the silt
      hands: 2,
      type: 'wood',
      project: true,
    },
    ends: {
      done: (st: State, j: Job, hh: Household) => Projects.stepEnds(st, j, hh, maintained),
    },
  }),
};
// The farms' wells standing at the start (sim/water startWells: a farm far from water has one on its house's tile), each a facility of
// its farm of an age of its own (sim/facilityrecords seedOn); also an older save's (VB-2137 part 5).
function seedWells(st: State) {
  for (const f of st.farmsteads)
    if (f.household !== null && st.w.fresh[f.house] === FRESH.WELL && !Records.ofFarm(st, f, 'well'))
      Records.seedOn(st, f, 'well');
}
VB.migration(146, seedWells); // an older save's farm wells: facilities of their farms (VB-2137 part 5)
jobs('sim/wells', KINDS, { housewell: 790, maintainwell: 791 });
export { KINDS, WELL_KEEP, siltOf, maintainHours, wellAt, pays, stoneLacking, siteWell, stoneIn, seedWells };

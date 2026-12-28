// @sys sim/ironware [material]: ironware (VB-2417): the nails, hinges and bands a smith makes a lot at a time, which a household builds
// into what it raises: the work goes quicker and the building wears slower.
// Design: design.md, Goods, production and animals (Ironware). Kim, 28 Dec 2026: one good for building and for the household, and no
// building needs it. A lot is also a set for the home (sim/homeset). Made as the iron pot is (sim/ironpot): at the smithy, of the
// household's own iron, for itself and to order. A lot has no grade: it is a material a house is built of, as tiles are.
import type { JobKind } from './kinds.ts';
import type { Agent, Household, State, Job, Farmstead, ProjectPlan, PlanStep } from '../types.ts';
import type { Cal } from './rules.ts';
import { SEASON_DAYS } from './rules.ts';
import { onTile } from '../world/grid.ts';
import * as VB from '../vb.ts';
import * as M_sim_methods from './methods.ts';
import * as Rules from './registry.ts';
import * as Goods from './goods.ts';
import * as Stores from './stores.ts';
import * as Targets from './targets.ts';
import * as Norms from './norms.ts';
import * as Iron from './ironwork.ts';
import * as Copper from './copper.ts';
import * as Projects from './projects.ts';
import * as Records from './facilityrecords.ts';
import { HOUSE, fitHouse } from './house.ts';
import { SHOPS } from './workshops.ts';
import * as Homeset from './homeset.ts';
import * as House from './house.ts';
import * as Wood from './wood.ts';
import * as Lying from './lying.ts';
import * as Hand from './hand.ts';
import * as Sites from './sites.ts';
import type { Goal } from './methods.ts';
import { belongingOf, FITTED } from './belongings.ts';
import { landRate } from './crops.ts';
import { headTasks } from './steps.ts';
import { unplanned, notLivingWhy } from './records.ts';
import { on } from './events.ts';
import { register } from './commands.ts';
import { kind, jobs } from './tasks.ts';

// @tunable IRONWARE (VB-2417; Proposed, agreed in outline by Kim, 28 Dec 2026): iron, the blooms a lot takes; hours, the smith's work on
//   it; quicker, the share of the hours it saves of each stage not begun when it is built in (how much slower the building wears is
//   sim/belongings FITTED's); per, the hours of raising a lot serves (a great house takes six); years, those over which a head counts
//   the mending it saves.
const IRONWARE = Object.freeze({ iron: 0.25, hours: 2, quicker: 0.2, per: 150, years: 10 });
const IRON = 'metal/iron';
const GOOD = 'ironware';
Goods.declareGood({
  id: GOOD,
  kind: GOOD,
  store: 'goods',
  whole: true,
  class: 'wares',
  unit: 'lot',
  quantum: 1,
  lump: 'lot',
  rations: 0,
  weight: 1,
  perish: null,
  keeping: false, // nobody takes it who builds nothing
});
const held = (hh: Household) => Stores.heldOf(hh, GOOD);

// ---- what it is built into ----
// The stages of a building it serves: a new farm's cottage or farmhouse once its ground is cleared, a house built up or rebuilt, a farm's
// outbuilding or workshop. Not a field, a boat, a mending or a carving; a village's own works take none yet.
const HOUSES = ['cottage', 'plot', 'timberhouse', 'greathouse', 'rebuild'];
const isBuilding = (plan: ProjectPlan) =>
  HOUSES.includes(plan.what) || ['barn', 'byre', 'storehouse'].includes(plan.what) || SHOPS.has(plan.what);
type Stage = PlanStep & { hours: number };
const isStage = (s: PlanStep): s is Stage => s.hours !== undefined && s.places === undefined;
// The lots a building takes, by the hours of its raising
const lotsOf = (plan: ProjectPlan) =>
  Math.max(1, Math.round(plan.steps.filter(isStage).reduce((n, s) => n + s.hours, 0) / IRONWARE.per));
// The jobs of household id posted for stage s of its plan
const jobsAt = (st: State, id: number, s: PlanStep) =>
  [...(st.jobsBy.get(`household:${id}`) || [])].filter((j) => j.kind === s.kind && j.site === s.place);
// The stages of a plan whose work is not begun: those it makes quicker
// @reads job.done: whether the stage's own job has been worked
const unbegun = (st: State, plan: ProjectPlan) =>
  plan.steps.filter(
    (s, i): s is Stage =>
      i >= plan.open &&
      isStage(s) &&
      !(
        i === plan.open &&
        ((s.done ?? 0) > 0 || jobsAt(st, plan.holder.id, s).some((j) => j.done > 0 || j.claims.length))
      ),
  );
// What ironware saves on building `plan`, in rations by its head's reckoning: the hours of raising, and the years' mending
function worthIn(st: State, plan: ProjectPlan) {
  const hours = unbegun(st, plan).reduce((n, s) => n + s.hours, 0) * IRONWARE.quicker,
    row = belongingOf(plan.what),
    mending = HOUSES.includes(plan.what)
      ? (HOUSE.wear / HOUSE.raise) * HOUSE.hours * (plan.what === 'greathouse' ? HOUSE.hallHours : 1)
      : typeof row?.years === 'number'
        ? (row.hours ?? 0) / row.years
        : 0;
  return (hours + mending * (1 - FITTED) * IRONWARE.years) * landRate();
}
// @state household.fitsIron: whether its head has said that ironware is built into what the household raises (the verb fitIronware);
//   absent until it says, and an unplayed head never does: it goes by what a lot saves. Written only here.
// @notstock household.fitsIron: a choice
declare module '../types.ts' {
  interface Household {
    fitsIron?: boolean;
  }
  interface VerbArgs {
    fitIronware: { on: boolean };
  }
}
const byController = (st: State, hh: Household) => hh.holder !== null && unplanned(st, hh.holder);
// What its head has said, which stands until it is said anew, else undefined: it weighs each building (a head planned by its controller
// that has said nothing builds without)
const said = (st: State, hh: Household): boolean | undefined =>
  hh.fitsIron ?? (byController(st, hh) ? false : undefined);
const cost = (plan: ProjectPlan) => lotsOf(plan) * Norms.norm('worth', GOOD);
// The buildings household hh has under way that its head would have ironware in, and that have none yet
const lacking = (st: State, hh: Household) =>
  Projects.projectsOf(st, 'household', hh.id).filter(
    (p: ProjectPlan) => isBuilding(p) && !p.ironware && !overSea(st, p) && (said(st, hh) ?? worthIn(st, p) > cost(p)),
  );
// ---- a building away from home: an heir's or a settlers' plot. Its lots are carried there by one of the household (the job ironload). ----
const placeOf = (plan: ProjectPlan) => plan.steps[plan.steps.length - 1].place;
// @reads plan.facility: whether it is one of the farm's own, which stand at its house
const atHome = (st: State, hh: Household, plan: ProjectPlan) =>
  plan.facility !== undefined || (hh.farmstead !== null && st.farmsteads[hh.farmstead].house === placeOf(plan));
// A settlers' site on another island: nobody walks there with a load, so it is built without
const overSea = (st: State, plan: ProjectPlan) =>
  plan.siteNo !== undefined && Sites.landingOf(st, plan.siteNo) !== undefined;
// The lots of household hh on their way to a building, in a hand or left lying
// @reads job.made: whether this module's own job has taken its load up
const LOAD = 'ironload';
function underWay(st: State, hh: Household) {
  let n = 0;
  for (const j of st.jobsBy.get(`household:${hh.id}`) || []) if (j.kind === LOAD && j.made) n += j.n ?? 0;
  for (const l of Lying.ownedPiles(st, { type: 'household', id: hh.id }) || [])
    if (l.kind === LOAD || (l.kind === 'leftGoods' && l.of.good === GOOD)) n += l.n;
  return n;
}
// The lots it wants: those of its buildings under way; a controller's head that builds in ironware has a lot at hand for one its plan holds
function wanted(st: State, hh: Household) {
  if (hh.holder === null) return 0;
  const all = lacking(st, hh).reduce((n, p) => n + lotsOf(p), 0),
    n = all > 0 ? Math.max(0, all - underWay(st, hh)) : 0;
  if (all > 0 || !hh.fitsIron || !byController(st, hh)) return n;
  return headTasks(st, hh.id).some((t) => t.key === undefined && (t.kind === 'outbuilding' || t.kind === 'upgrade'))
    ? 1
    : 0;
}
// ---- a set at home (sim/homeset) ----
// What a set saves a household over its life, in rations: the hours of felling and cutting the firewood it spares. The health is not
// reckoned: a head sees the woodpile.
const setWorth = (st: State, hh: Household) => {
  const saves = Homeset.HOMESET.wood / Homeset.fire(st, hh), // of today's fire, which a set in use has made less
    wood = House.burnBySeason(st, hh).reduce((a, x) => a + x, 0) * SEASON_DAYS;
  return (
    ((wood * saves) / st.ECON.woodPerTrip) *
    (Wood.WOOD_HOURS.fell + Wood.WOOD_HOURS.cut) *
    Homeset.HOMESET.years *
    landRate()
  );
};
// Whether household hh is to have a set: one is worth more to it than custom's price. In a house of its own, no camp or shelter.
const wantsSet = (st: State, hh: Household) => {
  const f = hh.farmstead === null ? null : st.farmsteads[hh.farmstead];
  return (
    !!f && Number.isFinite(House.roomOf(f)) && f.rung !== 'shelter' && setWorth(st, hh) > Norms.norm('worth', GOOD)
  );
};
// The lots household hh is to hold for its home: the one in use, or the one it wants
const setLots = (st: State, hh: Household) =>
  hh.holder !== null && (Homeset.inUse(st, hh) || wantsSet(st, hh)) ? 1 : 0;
// The lots free to build in: what it holds less the set in use and what it holds for buyers
const free = (st: State, hh: Household) => held(hh) - (Homeset.inUse(st, hh) ? 1 : 0) - Targets.heldFor(st, hh, GOOD);
// A free lot put to use at home where none is
function fitHome(st: State, hh: Household) {
  Homeset.settle(st, hh);
  if (free(st, hh) >= 1 - 1e-9 && wantsSet(st, hh)) Homeset.putToUse(st, hh);
}
VB.counter('ironwareBuiltIn', 'Lots of ironware built into a building under way (sim/ironware)');
// n lots built into `plan` of household hh: the stages not begun take less work, posted or not
function fitIn(st: State, hh: Household, plan: ProjectPlan, n: number) {
  for (const s of unbegun(st, plan)) {
    s.hours *= 1 - IRONWARE.quicker;
    for (const j of jobsAt(st, hh.id, s)) j.hours = s.hours;
  }
  plan.ironware = n;
  VB.count.ironwareBuiltIn += n;
}
// The ironware at home built into the buildings under way there
function buildIn(st: State, hh: Household) {
  if (hh.holder === null || !(free(st, hh) >= 1 - 1e-9)) return;
  for (const plan of lacking(st, hh)) {
    const n = lotsOf(plan);
    if (!atHome(st, hh, plan) || free(st, hh) < n - 1e-9) continue;
    Stores.take(st, hh, GOOD, n, 'build');
    fitIn(st, hh, plan, n);
  }
}
// A load let go on its way lies as goods of the household's, to be fetched home (sim/building leftGoods) and carried out again
function relabel(st: State, hh: Household) {
  const owner = { type: 'household', id: hh.id } as const;
  for (const l of [...(Lying.ownedPiles(st, owner) || [])])
    if (l.kind === LOAD)
      Lying.leaveGoods(st, { good: GOOD }, Lying.takeAt(st, l.tile, LOAD, owner, l.n), l.tile, owner);
}
VB.reviewStage({
  at: 157,
  owner: 'sim/ironware',
  on: ['day'],
  note: 'ironware put to use at home and built into what is raised',
  run: (st: State, d) => {
    if (d.plan.holder.type !== 'household') return;
    const hh = st.households[d.plan.holder.id];
    relabel(st, hh);
    // the home first, by what it saves; a head that has said it builds with ironware has its buildings first
    if (hh.fitsIron) buildIn(st, hh);
    fitHome(st, hh);
    buildIn(st, hh);
  },
});
// The building stands: it wears slower from now. The farm of a house is the one on its tile (a new farm's is just founded).
function stands(st: State, plan: ProjectPlan) {
  if (!plan.ironware) return;
  if (!Records.fit(st, plan)) {
    const tile = placeOf(plan),
      f = st.farmsteads.find((x: Farmstead) => x.house === tile);
    if (!f) return;
    fitHouse(st, f);
  }
  plan.ironware = undefined; // it is the building's
}
on('stepDone', 'sim/ironware', (st: State, d) => {
  if (d.plan && d.plan.open >= d.plan.steps.length) stands(st, d.plan);
});
// a farm's own cottage roofed (sim/sites), read after its house is made new
on(
  'settlersRoofed',
  'sim/ironware',
  (st: State, d) => {
    if (d.plan.what === 'cottage') stands(st, d.plan);
  },
  1,
);
// Given up, what was built in goes home: into the store where it is the farm's own, else it lies at the place for its household to fetch,
// or for the village where the household is no more or the plot is the village's.
function salvage(st: State, plan: ProjectPlan) {
  const n = plan.ironware,
    place = placeOf(plan);
  if (!n) return;
  plan.ironware = undefined;
  const hh = plan.holder.type === 'household' ? st.households[plan.holder.id] : null;
  if (hh && !hh.dissolved && atHome(st, hh, plan)) return void Stores.put(st, hh, GOOD, n, 'build');
  if (hh && !hh.dissolved && place !== undefined)
    return void Lying.leaveGoods(st, { good: GOOD }, n, place, { type: 'household', id: hh.id });
  const farm = hh && hh.farmstead !== null ? st.farmsteads[hh.farmstead] : null,
    id = plan.holder.type === 'village' ? plan.holder.id : (plan.village ?? farm?.village),
    at = place ?? farm?.house;
  if (id !== undefined && at !== undefined) Lying.leaveGoods(st, { good: GOOD }, n, at, { type: 'village', id });
}
on('projectDropped', 'sim/ironware', (st: State, d) => salvage(st, d.plan));
// A site given up: the farm that stands empty there keeps it, else it is left at the site
on('siteLeft', 'sim/ironware', (st: State, d) => (d.farm ? stands(st, d.plan) : salvage(st, d.plan)));
register('fitIronware', {
  name: 'Build with ironware',
  does: 'Say whether ironware is built into what the household raises.',
  check: (st: State, c) => {
    const why = notLivingWhy(st, c.actor);
    if (why) return why;
    const hh = st.households[c.target];
    if (!hh || hh.dissolved || hh.holder !== c.actor) return 'only the head of the household says what it builds with';
    return typeof c.args?.on === 'boolean' ? null : 'say whether to build with ironware (on)';
  },
  run: (st: State, c) => {
    const hh = st.households[c.target];
    hh.fitsIron = c.args.on;
    buildIn(st, hh);
  },
});

// ---- the smith's work ----
const makes = (st: State, hh: Household) => Iron.ownSmithy(st, hh);
Iron.alsoTakes({
  blooms: (st: State, hh: Household) =>
    makes(st, hh) ? Math.max(0, Targets.target(st, hh, GOOD) - held(hh)) * IRONWARE.iron : 0,
  worth: (st: State, hh: Household) => (Norms.norm('worth', GOOD) - IRONWARE.hours * Iron.smithRate()) / IRONWARE.iron,
});
Targets.made({
  good: GOOD,
  unit: 'lot',
  whole: true,
  need: (st: State, hh: Household) => wanted(st, hh) + setLots(st, hh),
  most: (st: State, hh: Household, f: Farmstead | null, spare: number) =>
    f && makes(st, hh) ? Math.floor(spare / IRONWARE.hours) : 0,
  held: (st: State, hh: Household) => held(hh),
  near: Iron.forgeOf,
  quote: () => Iron.quote(IRONWARE.hours, IRON, IRONWARE.iron),
  lacks: (st: State, hh: Household) =>
    Targets.short([
      { good: IRON, need: IRONWARE.iron + Iron.mendingKept(st, hh), have: freeIron(st, hh) },
      Iron.fuelFor(hh, IRONWARE.hours),
    ]),
  anyDay: true,
  wish: () => true, // wooden pegs hold it as well
});
Rules.contribute({
  rule: 'need',
  source: 'sim/ironware',
  key: GOOD,
  label: 'Ironware, for the home and what is being built',

  tunables: ['IRONWARE.quicker', 'HOMESET.wood'],
  value: Targets.lackWorth(GOOD, held),
});
const lacks = (st: State, o: Household) => Math.max(0, Targets.target(st, o, GOOD) - held(o));
Iron.smithOrders((st: State, o: Household) => {
  const hours = lacks(st, o) * IRONWARE.hours;
  return { hours, pay: hours * Iron.smithRate() };
});
const freeIron = (st: State, hh: Household) =>
  Stores.heldOf(hh, IRON) - Stores.reserved(st, hh, IRON) - Targets.heldFor(st, hh, IRON);
// Whether the smith's household has a lot to make now, for itself or to order: its tools' iron comes first
const wantsMade = (st: State, o: Household) =>
  lacks(st, o) >= 1 - 1e-9 &&
  Iron.fired(o, IRONWARE.hours) &&
  freeIron(st, o) >= IRONWARE.iron + Iron.mendingKept(st, o) - 1e-9;
function made(st: State, hh: Household) {
  if (freeIron(st, hh) < IRONWARE.iron - 1e-9 || !Iron.fired(hh, IRONWARE.hours)) return 0;
  Iron.fire(st, hh, IRONWARE.hours, 'ironware');
  Stores.take(st, hh, IRON, IRONWARE.iron, 'ironware');
  return Stores.put(st, hh, GOOD, 1, 'ironware');
}
const KINDS: Record<string, JobKind> = {
  ironware: kind({
    words: {
      verb: 'Forging nails and hinges',
      go: 'Going to the smithy to forge ironware',
      name: 'Forge ironware',
      label: 'Ironware',
    },
    where: {
      at: ['house'],
      needs: ['iron'],
      gives: ['ironware'],
      anim: 'mallet',
      spot: onTile('house'),
    },
    work: {
      hours: IRONWARE.hours,
      hands: 1,
      type: 'crafts',
      craft: 'smithing',
    },
    find: {
      available: (st: State, hh: Household, f: Farmstead, c: Cal, post) => {
        if (makes(st, hh) && wantsMade(st, hh)) post(`ironware:h${hh.id}`, f.house, { farm: f });
      },
    },
    value: {
      urgency: () => Copper.COPPER.urgency,
      orders: () => [GOOD],
    },
    ends: {
      done: (st: State, j: Job, hh: Household) => {
        if (made(st, hh)) Iron.pieceMade(st, hh, j, 'ironware');
      },
    },
  }),
  ironload: kind({
    words: {
      verb: 'Taking up ironware for the new farm',
      go: 'Going home for ironware for the new farm',
      name: 'Carry ironware to the new farm',
      label: 'Ironware',
    },
    where: {
      at: ['site'],
      needs: ['ironware'],
      gives: [],
      anim: 'gather',
    },
    work: {
      hours: 0.25,
      hands: 1,
      type: 'upkeep',
    },
    find: {
      available: (st: State, hh: Household, f: Farmstead, c: Cal, post) => {
        for (const p of lacking(st, hh)) {
          const n = lotsOf(p),
            dest = placeOf(p);
          if (!atHome(st, hh, p) && dest !== undefined && free(st, hh) >= n - 1e-9)
            post(`${LOAD}:h${hh.id}.${p.id}`, f.house, { good: GOOD, dest, n });
        }
      },
    },
    value: {
      urgency: (st: State, j: Job, c: Cal, U: Record<string, number>) => U.haul,
    },
  }),
};
M_sim_methods.labour(KINDS.ironware, { inside: true });
// The building away from home that a load is for, while it wants it
const loadFor = (st: State, hh: Household, j: Job) =>
  lacking(st, hh).find((p) => placeOf(p) === j.dest && !atHome(st, hh, p));
M_sim_methods.carry(KINDS.ironload, LOAD, {
  look: 'basket',
  words: 'Carrying ironware to the new farm',
  name: 'to the new farm',
  op: 'take',
  source: true,
  why: 'no ironware free to carry',
  to: 'dest',
  run: (st: State, j: Job, g: Goal) => Stores.take(st, st.households[g.owner], GOOD, j.n ?? 0, 'build'),
  // built in as it is set down; given up meanwhile, it lies there to be fetched home
  deliver: (st: State, j: Job, hh: Household, f: Farmstead, a: Agent) => {
    const n = Hand.held(a),
      plan = loadFor(st, hh, j);
    if (plan) fitIn(st, hh, plan, n);
    else if (j.dest !== undefined) Lying.leaveGoods(st, { good: GOOD }, n, j.dest, { type: 'household', id: hh.id });
  },
  met: (st: State, g: Goal) => (g.job.made || 0) > 0, // @reads job.made: as above
});
Object.assign(KINDS.ironload, {
  places: { dest: (st: State, g: Goal) => g.job.dest },
  can: {
    source: (st: State, g: Goal) => {
      const hh = st.households[g.owner];
      return !!loadFor(st, hh, g.job) && free(st, hh) >= (g.job.n ?? 0) - 1e-9;
    },
  },
});
jobs('sim/ironware', KINDS, { ironware: [786, ['farmAfterPlans', 393]], ironload: [783, ['farmAfterPlans', 391]] });
// What the page shows of it for household hhId: whether its head builds with it, the lots at home beside the set in use, those its
// buildings still want, the game hours that set still lasts (0 with none), and the buildings under way that have it, by what is made
function ironwareView(st: State, hhId: number) {
  const hh = st.households[hhId];
  return {
    on: said(st, hh) ?? true,
    held: held(hh) - (Homeset.inUse(st, hh) ? 1 : 0),
    wanted: wanted(st, hh),
    left: Homeset.left(st, hh),
    built: Projects.projectsOf(st, 'household', hhId)
      .filter((p: ProjectPlan) => p.ironware)
      .map((p: ProjectPlan) => p.what),
  };
}
const PAGE = ['ironwareView'] as const;
export {
  PAGE,
  IRONWARE,
  GOOD,
  KINDS,
  lotsOf,
  wanted,
  wantsSet,
  setWorth,
  fitHome,
  worthIn,
  buildIn,
  freeIron,
  wantsMade,
  made,
  ironwareView,
};

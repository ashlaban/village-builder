// @sys sim/wood [material]: the wood of the household (VB-2011, split from sim/chores): the job kinds and goals that fell timber in the woods and
import type { JobKind, Post, GoalKind, GoalStep } from './kinds.ts';
import * as Hand from './hand.ts';
import type { Household, State, Agent, Farmstead, Job, LyingLoad } from '../types.ts';
import type { Cal } from './rules.ts';
import { onTile } from '../world/grid.ts';
import { TRAVEL, cal } from './rules.ts';
import * as M_sim_methods from './methods.ts';
import { fireOf, burnToday } from './house.ts';
import { targetOf, plansIn, taskAt, byHead, goalGot } from './steps.ts';
import * as M_sim_projects from './projects.ts';
import { woodWhy } from './territory.ts';
import { fellTree } from './forest.ts';
import { farmPick, resite } from './woodpick.ts';
import { hasRoute } from './routes.ts';
import * as Lying from './lying.ts';
import * as Stores from './stores.ts';
import { fuelFree } from './stores.ts';
import * as M_sim_cottageplan from './cottageplan.ts';
import * as M_sim_expansion from './expansion.ts';
import * as Value from './value.ts';
import { roofless } from './building.ts';
import { kind, jobs, goals } from './tasks.ts';
//   carry it home (wood; the goal fell), cut it into firewood at the house (firewood) or where it lies (cutpile; the goal firewood, VB-1931),
//   with the woodpile's reads the other modules take (fuelFree, timberOf, pileOf, fireAmount) and the hours of a load (WOOD_HOURS)
// Like sim/chores, it takes from the world (sim/forest's trees, sim/lying's piles) and puts into the house (sim/stores' timber and wood), so
// it lives above both, in the material layer. sim/kinds joins its KINDS and GOALS into the registry.

const { reserved } = Stores;
const { cartOrNone, loadCart } = M_sim_methods;

// The woodpile's goal this season, and the level under which a second hand cuts: the household's standing plan's targets (sim/plans).
const woodTargets = (st: State, hh: Household) => targetOf(st.plans.households.get(hh.id), 'wood');
// The firewood household hh has promised buyers and not yet seen fetched (sim/woodsale, plan.sold): felled and cut beyond its own goal.
// @reads plan.sold: sim/woodsale loads after this module (it reads the pile's reads here), so it cannot be asked
const soldOf = (st: State, hh: Household) => st.plans.households.get(hh.id)?.sold ?? 0;
// The pile's goal this season: the plan's, and the firewood promised to buyers.
const goalNow = (st: State, hh: Household, season = cal(st.t).season) =>
  woodTargets(st, hh).seasons[season] + soldOf(st, hh);
// The timber the household holds, felled and home, not yet cut (VB-1653; absent: none), in the woodpile's loads.
const timberOf = (hh: Household) => {
  const n = Stores.heldOf(hh, 'timber');
  return n > 1e-9 ? n : 0; // none below a rounding's crumb
};
// ---- firewood cut wherever timber lies (VB-1931; Kim, 27 Nov 2026: "cut should be possible on any tile with timber that you or
// nobody owns") ----
// The timber lying as felled ('wood') or left ('leftTimber'); a building's timber on its way to its site is the building's, not cut.
const CUTTABLE = ['wood', 'leftTimber'];
// Whose a lying load is for household hid: its own, nobody's (its household gone), or another's (another household's, a village's).
const titleFor = (st: State, l: LyingLoad, hid: number) => {
  const o = l.owner;
  if (o.type !== 'household') return 'other';
  if (o.id === hid) return 'own';
  const hh = st.households[o.id];
  return !hh || hh.dissolved ? 'nobody' : 'other';
};
// The timber lying at `tile` that household hid may cut, its own first, then nobody's ({piles, n} in TRAVEL's loads), and the loads of
// another's there.
function cuttableAt(st: State, hid: number, tile: number) {
  const own: LyingLoad[] = [],
    nobody: LyingLoad[] = [];
  let n = 0,
    other = 0;
  for (const l of Lying.pilesAt(st, tile)) {
    if (!CUTTABLE.includes(l.kind)) continue;
    const who = titleFor(st, l, hid);
    if (who === 'other') other += l.n;
    else {
      (who === 'own' ? own : nobody).push(l);
      n += l.n;
    }
  }
  return { piles: [...own, ...nobody], n: n > 1e-9 ? n : 0, other };
}
// The loads a fell task at `tile` of a plan of household hid's members has still to bring home (0 when there is none; the fell goal).
const plannedLeft = (st: State, hid: number, tile: number) => {
  for (const pp of plansIn(st, hid)) {
    const t = pp.tasks.find((x) => x.key === undefined && x.kind === 'wood' && x.site === tile);
    if (t) return (t.n || 1) - (t.got || 0);
  }
  return 0;
};
// The house is cold, or its pile will not feed tonight's fire (VB-1547), the house's own (sim/house fireOf, VB-1669): the wood kinds'
// vital rule.
const fireShort = (st: State, hh: Household) => hh.cold > 0 || fuelFree(st, hh) < burnToday(st, hh);
// @tunable WOOD_HOURS (VB-1653): the hours of one load of firewood in its two steps, felling a tree and cutting its timber at home; they
//   sum to 1.5, half the firewood trip's 3 hours before the split (Kim, 9 Dec: twice the wood burnt, sim/climate FIRE, in the same hours a year;
//   design.md, Units and scales).
const WOOD_HOURS = Object.freeze({ fell: 1, cut: 0.5 });
// ---- the wood as methods (VB-1775; design.md section 7, The task as a plan): a goal read from the world at each leg's end ----
// The loads (of ECON.woodPerTrip timber, a tree) a wood task still wants: the played pawn's planned fell task's loads left, else the pile's
// shortfall of the season's goal, the timber home counted; a firewood task's, the pile's shortfall alone, and one while tonight's fire is short.
// A wood task's goal is the pile, with the timber home, it was posted to reach (job.amount): a trip's worth, the household's best cart
// full or a back load, no more than the season's goal wants; so one trip meets it, and a cut one goes on from what the world holds.
// the timber home a building step does not hold back (timberKept) counts: the walls' timber is no firewood to fell for (VB-2033)
const woodHave = (st: State, hh: Household) => fuelFree(st, hh) + timberFree(st, hh);
const woodAmount = (st: State, hh: Household) => {
  const P = st.ECON.woodPerTrip,
    short = Math.ceil((goalNow(st, hh) - woodHave(st, hh)) / P - 1e-9),
    trip = hh.carts.reduce((n, c) => Math.max(n, (c.kind === 'ox' ? TRAVEL.cart : TRAVEL.hand) / TRAVEL.load), 1);
  return woodHave(st, hh) + Math.max(0, Math.min(short, trip)) * P;
};
const woodNeed = (st: State, j: Job) => {
  if (j.chosen) return plannedLeft(st, j.owner.id, j.site);
  const hh = st.households[j.owner.id]; // a task of a save from before VB-1775 has no amount: a trip's worth now
  return Math.ceil(((j.amount ?? woodAmount(st, hh)) - woodHave(st, hh)) / st.ECON.woodPerTrip - 1e-9);
};
// A firewood task's goal is the pile it was posted to reach (job.amount: the timber home then, cut, up to the season's goal; a cold house
// one load at least), so it ends when that is cut, and goes to the woods for the rest only when the timber home is gone before.
// The timber home that a building step of the household counts on (VB-1808): what its open project step, its cottage's walls or its plot's
// walls still lack, the one read of sim/projects lacks; a firewood goal leaves it, where it would burn the walls' timber first.
const timberKept = (st: State, hh: Household) => {
  const sites = [];
  if (hh.farmstead !== null) {
    const f = st.farmsteads[hh.farmstead];
    sites.push(M_sim_cottageplan.farmTimber(st, f)); // its farm's own cottage (VB-1937)
    // every step still to come of its project plans that carries timber, not only the open one (the barn's walls wait on its foundation)
    for (const plan of M_sim_projects.projectsOf(st, 'household', hh.id))
      for (let i = plan.open; i < plan.steps.length; i++)
        if (plan.steps[i].timber) sites.push({ site: plan.steps[i], need: plan.steps[i].timber });
    for (const n of M_sim_expansion.plotTimber(st, st.villages[f.village]))
      if (n.owner.id === hh.id && n.owner.type === 'household') sites.push(n);
  }
  let kept = 0;
  for (const n of sites) if (n) kept += M_sim_projects.lacks(n.site, n.need);
  return kept;
};
// The timber its buildings count on is the household plan's reservation `timber:walls`, its count read here when asked (Kim, 17 Dec
// 2026: one reservation, no timber booked twice; sim/stores follow).
Stores.follow('walls', (st: State, hh: Household) => timberKept(st, hh));
// ---- a cutting of an amount (Kim, 30 Dec 2026: "if you cut 5 logs, then 5 should be reserved") ----
// The timber the cutting planned at household hh's house has still to cut: its amount less what it has cut; Infinity for one without an
// amount (a head's own: all the timber that no building holds back), 0 with none planned.
function cutLeft(st: State, hh: Household) {
  const f = hh.farmstead === null ? null : st.farmsteads[hh.farmstead],
    t = f && taskAt(st, hh.id, 'firewood', f.house);
  return !t ? 0 : t.n === undefined ? Infinity : Math.max(0, t.n - (t.got ?? 0));
}
// The timber home that a cutting of an amount has reserved: no building draws on it (sim/building fillFromHome) and no sale takes it.
const cutHeld = (st: State, hh: Household) => {
  const home = timberOf(hh),
    left = home > 0 ? cutLeft(st, hh) : 0;
  return left === Infinity ? 0 : Math.min(home, left);
};
// The timber home that may be cut, whatever the pile holds: what no building holds back (VB-1932; its reservation timber:walls), and
// never less than a cutting has reserved.
const timberFree = (st: State, hh: Household) =>
  timberOf(hh) > 0 ? Math.max(cutHeld(st, hh), timberOf(hh) - timberKept(st, hh)) : 0;
// The timber home that the planned cutting takes: its reservation timber:cut, following it.
const cutTakes = (st: State, hh: Household) => Math.min(timberFree(st, hh), cutLeft(st, hh));
Stores.follow('cut', cutTakes);
// The timber home that no plan holds back (sim/stores reserved): what may be sold.
const timberSpare = (st: State, hh: Household) =>
  timberOf(hh) > 0 ? Math.max(0, timberOf(hh) - Stores.reserved(st, hh, 'timber')) : 0;
const fireAmount = (st: State, hh: Household) => {
  const free = fuelFree(st, hh),
    want = Math.max(goalNow(st, hh) - free, hh.cold > 0 ? st.ECON.woodPerTrip : 0);
  return free + Math.min(timberFree(st, hh), want);
};
// Whether a plan of the household's members holds a firewood task at its house (VB-1932): its cutting then cuts the amount
// asked, or with none all the timber home that no building holds back, the pile's goal being the head's rule's alone (Kim, 27 Nov 2026:
// acts are on offer, goals the planner's).
const cutPlanned = (st: State, hh: Household) => {
  const f = hh.farmstead === null ? null : st.farmsteads[hh.farmstead];
  return (
    !!f &&
    plansIn(st, hh.id).some((pp) =>
      pp.tasks.some((t) => t.key === undefined && t.kind === 'firewood' && t.site === f.house),
    )
  );
};
const fireNeed = (st: State, j: Job) => {
  const hh = st.households[j.owner.id];
  if (cutPlanned(st, hh)) return Math.ceil(cutTakes(st, hh) / st.ECON.woodPerTrip - 1e-9);
  if (timberOf(hh) > 0 && !timberFree(st, hh)) return 0; // what is home is a building's: none of it is cut
  // a task of a save from before VB-1775 has no amount: the pile's now
  return Math.ceil(((j.amount ?? fireAmount(st, hh)) - fuelFree(st, hh)) / st.ECON.woodPerTrip - 1e-9);
};
const titled = (g: M_sim_methods.Goal) => ({ type: 'household', id: g.owner });
// The facts and steps the two kinds share: a cart fetched when one is free and the goal wants more than a back load; a walk out only for
// wood to be had there, standing or felled (else the pawn walks out to learn there is none; VB-1747); felled at the work leg, the
// timber lying at the tile a pile with title (sim/lying) until it is loaded; carried home and set down in the household's store.
const fromWoods = (wood: string) => {
  const at = wood === 'site' ? 'site' : wood,
    had = { any: [{ can: 'trees' }, { pile: 'timber', at }], why: 'no trees standing' };
  return [
    { ...loadCart, pre: [...loadCart.pre, had] },
    { prim: 'go', at, pre: [cartOrNone, had], eff: [{ at }] },
    {
      prim: 'work',
      op: 'fell',
      at,
      pre: [{ at }, { can: 'trees', why: 'no trees standing' }],
      eff: [{ any: [{ pile: 'timber', at, min: 'load' }, { carries: 'timber' }] }],
    },
    {
      prim: 'load',
      good: 'timber',
      at,
      pre: [
        { at },
        { carries: null },
        { pile: 'timber', at },
        { any: [{ pile: 'timber', at, min: 'load' }, { not: { can: 'trees' } }] },
      ],
      eff: [{ carries: 'timber' }],
    },
    {
      prim: 'haul',
      good: 'timber',
      at: 'store',
      look: 'logs', // the load drawn in a pawn's arms or on its cart
      words: 'Carrying timber home',
      pre: [{ carries: 'timber' }],
      eff: [{ at: 'store' }],
    },
    {
      prim: 'unload',
      good: 'timber',
      at: 'store',
      pre: [{ carries: 'timber' }, { at: 'store' }],
      eff: [{ not: { carries: 'timber' } }],
    },
  ];
};
const cut = {
  prim: 'work',
  op: 'cut',
  at: 'store',
  pre: [{ at: 'store' }, { carries: null }, { store: 'timber', min: 1e-6, why: 'no timber at home' }],
  eff: [{ met: true }],
};
// The work legs' effects (sim/agents runs one when its leg ends, at the tile `at` where it was done): a tree of the tile felled and its
// load of timber lying there, the household's; a load of the timber home that no building
// holds back cut and stacked on the woodpile.
const OPS = {
  fell: {
    hours: WOOD_HOURS.fell,
    run: (st: State, j: Job, g: M_sim_methods.Goal, at: number) => {
      fellTree(st, at);
      Lying.put(st, 'wood', TRAVEL.load, at, titled(g), {
        x: st.w.hx[at] - 4,
        y: st.w.hy[at] + 10,
        of: { src: at, farm: j.farm },
      });
    },
  },
  cut: {
    hours: WOOD_HOURS.cut,
    run: (st: State, j: Job, g: M_sim_methods.Goal) => {
      const hh = st.households[g.owner],
        most = cutPlanned(st, hh) ? cutTakes(st, hh) : timberFree(st, hh),
        n = Stores.take(st, hh, 'timber', Math.min(most, st.ECON.woodPerTrip), 'cutting');
      if (!(n > 0)) return;
      Stores.put(st, hh, 'wood', n, 'cutting');
      goalGot(st, hh.id, 'firewood', j.farm.house, n);
    },
  },
};
const forestOf = (st: State, j: Job) =>
  st.villages[j.farm.village].wood.length ? st.villages[j.farm.village].wood[0] : null;
const treesAt = (st: State, t: number | null) => t !== null && t >= 0 && st.w.trees[t] > 0;
// The worth of a felling trip to household hh (sim/value): a tree's timber (ECON.woodPerTrip units of firewood once cut) in days of
// warmth against its free fuel and the timber home, weighed against the pile its plan wants this season, over the felling and the
// cutting; the walk is not counted (the head's pick of the tile, sim/woodpick, is the pawn controller's). A cutting: a load's
// firewood against the free fuel, over the cutting. Neither is worth anything to a household under the open sky (sim/building
// roofless, VB-1544): no hearth burns without a roof, and its booth comes first.
const tripWorth = (st: State, hh: Household) =>
  roofless(st, hh)
    ? Value.worth(0, WOOD_HOURS.fell + WOOD_HOURS.cut)
    : Value.worth(
        Value.warmthDays(st, hh, st.ECON.woodPerTrip, fuelFree(st, hh) + timberFree(st, hh), seasonGoal(st, hh)),
        WOOD_HOURS.fell + WOOD_HOURS.cut,
      );
const cutWorth = (st: State, hh: Household) =>
  roofless(st, hh)
    ? Value.worth(0, WOOD_HOURS.cut)
    : Value.worth(Value.warmthDays(st, hh, st.ECON.woodPerTrip, fuelFree(st, hh), seasonGoal(st, hh)), WOOD_HOURS.cut);
// The pile household hh's plan wants this season (its wood target's), null with no target.
const seasonGoal = (st: State, hh: Household) => {
  const T = woodTargets(st, hh);
  return T ? T.seasons[cal(st.t).season] : null;
};
const KINDS: Record<string, JobKind> = {
  // Wood in two steps (VB-1653; Kim, 24 Nov 2026: "Fell timber at the forest tile, and then cut firewood in the home"): a tree felled
  // in the woods and its load carried home as timber (wood), and the timber cut into firewood at the house (firewood). The hours of a
  // load are the old trip's, WOOD_HOURS.fell + WOOD_HOURS.cut; the urgency and the vital rule of the old trip are the step's that mends
  // the fire: a cold house cuts the timber it holds first, else fells.
  wood: kind({
    words: {
      verb: 'Felling timber',
      go: 'Heading to the woods',
      name: 'Fell timber',
      label: 'Timber',
    },
    where: {
      at: ['woods'],
      needs: [],
      gives: ['timber'],
      per: { gives: { timber: (st: State) => st.ECON.woodPerTrip } }, // a tree's load (sim/doing: timber)
      anim: 'chop',
      spot: onTile('felling'),
    },
    work: {
      hours: WOOD_HOURS.fell,
      hands: 1,
      type: 'wood',
      met: (st: State, g) => woodNeed(st, g.job) <= 0,
      can: {
        // a trip the plan sent (`chosen`) fells only the trees its fell task still wants beyond its timber felled and lying there: the
        // last loads are a remnant taken home, not a tree more (playtest round 5: a remnant under a load was left for the frost)
        trees: (st: State, g) =>
          treesAt(st, g.at) &&
          (!g.job.chosen || plannedLeft(st, g.job.owner.id, g.at) - leftAtFell(st, g.job.owner.id, g.at).wood > 1e-6),
        cartPays: (st: State, g) => woodNeed(st, g.job) > 1,
      },
      ops: OPS,
      methods: [{ name: 'from the forest', steps: fromWoods('site') }],
    },
    find: {
      // while the village has a wood and the pile's free wood (VB-123) with the timber home is below the plan's goal for the season; a
      // second job below its woodSecond. For each pawn's plan in the household, a trip to the tile of each `fell` task of its plan with trips
      // left and trees standing (sim/steps' plansIn), whatever the pile.
      available: (st: State, hh: Household, f: Farmstead, c: Cal, post0) => {
        const wood = st.villages[f.village].wood;
        // a task that blocked for want of trees is not posted again until a tree stands in the wood (VB-1809)
        const post: Post = (key: string, ...rest) => {
          const b = hh.blocked && hh.blocked[key];
          if (b && b.why === 'no trees standing' && !wood.some((t) => st.w.trees[t] > 0)) return;
          if (b) delete hh.blocked?.[key];
          // a trip waiting on a tile no longer walkable from the house (a wood over the ice, the thaw come) is chosen afresh
          const j = st.jobs.get(key);
          if (j && !j.chosen && !j.claims.length && f.house >= 0 && !hasRoute(st, f.house, j.site)) {
            const t = farmPick(st, j);
            if (t >= 0) resite(st, j, t);
          }
          post0(key, ...rest);
        };
        const T = woodTargets(st, hh);
        const have = woodHave(st, hh);
        // a pile below its goal posts a trip only where no head plans the warmth (sim/ways: the head plans fellings as tasks, below)
        if (!byHead(st, hh.id) && wood.length && have < goalNow(st, hh, c.season)) {
          const amount = woodAmount(st, hh);
          // posted at a tile of the wood that can be walked to from the house (the trip's own tile is chosen as it is posted: farmPick)
          const at = wood.find((t) => hasRoute(st, f.house, t)) ?? wood[0];
          post(`wood:h${hh.id}`, at, { farm: f, amount });
          if (have < T.second) post(`wood:h${hh.id}b`, at, { farm: f, amount });
        }
        for (const pp of plansIn(st, hh.id))
          for (const t of pp.tasks)
            if (
              t.kind === 'wood' &&
              t.key === undefined &&
              (t.got || 0) < (t.n || 1) &&
              (st.w.trees[t.site] > 0 || leftAtFell(st, hh.id, t.site).wood > 0)
            )
              post(`wood:h${hh.id}:t${t.site}`, t.site, { farm: f, chosen: true });
      },
    },
    value: {
      // a goal (VB-1775): the tile's trees felled, their timber loaded on the cart or the back and carried home, and back for more while the
      // goal wants loads (woodNeed); a cut at any leg goes on from what lies at the tile or is in hand
      need: woodNeed,
      // the plan reckons the trees still to fell (sim/estimate): those wanted, less, for a fell task's trip, those felled already, lying at
      // the tile or on the way home in its hands (its estimate rose by a tree each time one fell: 17 Dec); their carrying by what is carried
      loads: (st: State, j) => woodNeed(st, j) - (j.chosen ? Math.floor(felledOf(st, j) + 1e-9) : 0),
      carried: (st: State, j) => woodNeed(st, j) * TRAVEL.load,
      // 3 in a cold house with no timber to cut (VB-327: above cooking's 2.2); 2.2 when the pile and the timber are nearly out; else
      // their shortfall of the goal, and more in autumn
      // its worth (sim/value, Kim 4 Dec): a tree's firewood against the pile and the timber home, over the felling and the cutting
      worth: (st: State, j) => tripWorth(st, st.households[j.farm.household]),
    },
    // lived by while the house is cold or the pile will not feed tonight's fire (VB-1547) and no timber is home to cut: a load felled is
    // carried home after work
    rhythm: {
      vital: (st: State, j) => {
        const hh = st.households[j.farm.household];
        return !timberFree(st, hh) && fireShort(st, hh);
      },
    },
    ends: {
      // a tile drawn from the village's wood, but for a trip the plan sent to a tile of its choosing (`chosen`)
      // the head's choice of the tile (pawn controller step 4c: sim/woodpick, the shortest walk as it reckons it), for a
      // household's trip; a village's drawn
      draw: (st: State, j) => (j.chosen ? -1 : farmPick(st, j)),
    },
  }),
  firewood: kind({
    words: {
      verb: 'Cutting firewood',
      go: 'Going home to cut firewood',
      name: 'Cut firewood',
      label: 'Firewood',
    },
    where: {
      at: ['farm'],
      needs: ['timber'],
      gives: ['firewood'],
      per: {
        needs: { timber: (st: State) => st.ECON.woodPerTrip },
        gives: { firewood: (st: State) => st.ECON.woodPerTrip },
      }, // a load cut (OPS.cut)
      anim: 'chop',
      spot: onTile('chopping'),
      places: { forest: (st: State, g) => forestOf(st, g.job) },
    },
    work: {
      hours: WOOD_HOURS.cut,
      hands: 1,
      type: 'wood',
      met: (st: State, g) => fireNeed(st, g.job) <= 0,
      can: {
        trees: (st: State, g) => treesAt(st, forestOf(st, g.job)),
        cartPays: (st: State, g) => fireNeed(st, g.job) > 1,
      },
      ops: OPS,
      methods: [
        {
          name: 'the timber at home', // cut what lies at home first, from wherever the pawn stands with empty hands
          when: [{ store: 'timber', min: 1e-6 }, { carries: null }],
          steps: [{ prim: 'go', at: 'store', pre: [], eff: [{ at: 'store' }] }, cut],
        },
        { name: 'from the forest', steps: [...fromWoods('forest'), cut] },
      ],
    },
    find: {
      // at the house: for a firewood task of a member's plan, while timber that no building holds back is home, whatever the pile
      // (VB-1932); else by the head's rule, while timber is home and the pile wants it (fireAmount: below the season's goal, or the house
      // cold); a second job below its woodSecond with more than a load home
      available: (st: State, hh: Household, f: Farmstead, c: Cal, post) => {
        cutAway(st, hh, f, post);
        const timber = timberOf(hh);
        if (!timber) return;
        const T = woodTargets(st, hh),
          free = fuelFree(st, hh);
        if (cutTakes(st, hh) > 0) {
          post(`firewood:h${hh.id}`, f.house, { farm: f, amount: free + cutTakes(st, hh) });
          return;
        }
        const amount = fireAmount(st, hh);
        if (!byHead(st, hh.id) && amount > free + 1e-9) {
          post(`firewood:h${hh.id}`, f.house, { farm: f, amount });
          if (free < T.second && timber > st.ECON.woodPerTrip)
            post(`firewood:h${hh.id}b`, f.house, { farm: f, amount });
        }
      },
    },
    value: {
      // a goal (VB-1775), the firewood table of docs/plans/four-scales/README.md 3.2: the timber at home cut while the pile wants loads
      // (fireNeed); with none home, felled in the village's wood, carried home and cut
      need: fireNeed,
      loads: fireNeed, // the plan reckons the loads still to cut (sim/estimate)
      // its worth (sim/value, Kim 4 Dec): a load's firewood against the pile, over the cutting
      worth: (st: State, j) => cutWorth(st, st.households[j.farm.household]),
    },
    // as the trip to the woods was before the split: lived by while the house is cold or the pile will not feed tonight's fire; and
    // then begun after work too, until MATCH.day.evening (sim/day eveningCall), as the load of the old trip came home with its wood
    rhythm: {
      every: 1,
      vital: (st: State, j) => fireShort(st, st.households[j.farm.household]),
      evening: (st: State, j) => fireShort(st, st.households[j.farm.household]),
    },
  }),
  // Firewood cut where timber lies (VB-1931): the timber of the household's, or of nobody's, cut into firewood at its tile a load a
  // cutting and carried home to the woodpile; posted only for a firewood task a pawn's plan holds off the house (cutAway).
  cutpile: kind({
    words: {
      verb: 'Cutting firewood',
      go: 'Going to cut firewood where timber lies',
      name: 'Cut firewood where timber lies',
      label: 'Firewood',
    },
    where: {
      at: ['road'],
      needs: ['timber'],
      gives: ['firewood'],
      anim: 'chop',
    },
    work: {
      hours: WOOD_HOURS.cut,
      hands: 1,
      type: 'wood',
    },
    value: {
      worth: (st: State, j) => cutWorth(st, st.households[j.owner.id]),
    },
  }),
};
// the cutting where timber lies: a load of it cut at the tile into the hand (its own first, then nobody's), carried home and stacked
// on the woodpile, while timber the household may cut lies there, whatever the pile holds (VB-1932)
M_sim_methods.carry(KINDS.cutpile, 'cutpile', {
  op: 'cut',
  hours: WOOD_HOURS.cut,
  look: 'logs',
  words: 'Carrying firewood home',
  run: (st: State, j: Job, g, at: number, a: Agent) => {
    let n = 0;
    for (const l of cuttableAt(st, g.owner, at).piles) {
      if (n >= TRAVEL.load - 1e-9) break;
      n += Lying.takeFrom(st, l, TRAVEL.load - n);
    }
    return n;
  },
  // met once nothing is left to cut there; never while firewood cut there lies (one set down on its way home: a goal of the owner's,
  // sim/lying BRING)
  met: (st: State, g) => {
    if (Lying.amountAt(st, g.at, 'cutpile', titled(g)) > 0) return false;
    return !cuttableAt(st, g.owner, g.at).n;
  },
  deliver: (st: State, j: Job, hh: Household, f: Farmstead, a: Agent) => {
    const n = (st.ECON.woodPerTrip * Hand.held(a)) / TRAVEL.load;
    Stores.put(st, hh, 'wood', n, 'cutting');
    return n;
  },
});
// ---- goals (VB-1777): a task at a tile carried through several steps by these kinds' methods (sim/kinds GOALS joins them) ----
// fell: n loads of timber felled on a forest tile and carried home (VB-1653; Kim, 24 Nov 2026), on any tile the household's village
// may fell on (sim/territory woodWhy: the tiles the rule of the village's wood may give it, whatever its size, within WOOD.far of its
// centre; a lone farm's village is its own, so the same rule); the household's farm takes the timber. Its trips home are counted on the
// task by sim/steps (the event timberHome).
const FELL_MAX = 20;
const homeOf = (st: State, hid: number) => {
  const hh = st.households[hid];
  return hh.farmstead === null ? null : st.farmsteads[hh.farmstead];
};
// What of the fell task's work household hid left at its tile (the playtest of 2 Dec: the felled timber and the cart were left in the woods
// when the pawn was called away, and fetching them was a task apart): its timber lying there ('wood', in loads), and whether its cart
// stands there (a lying leftCart, sim/agents standCart). The task carries both home as steps of its own (Kim, 2 Dec: one task, its steps).
function leftAtFell(st: State, hid: number, tile: number) {
  let wood = 0,
    cart = false;
  for (const l of Lying.pilesAt(st, tile)) {
    if (l.owner.type !== 'household' || l.owner.id !== hid) continue;
    if (l.kind === 'wood') wood += l.n / TRAVEL.load;
    else if (l.kind === 'leftCart') cart = true;
  }
  return { wood: wood > 1e-9 ? wood : 0, cart };
}
// The trees of wood job j felled and not yet home, in loads: its timber lying at its tile, and what its hands carry.
function felledOf(st: State, j: Job) {
  let n = j.owner && j.owner.type === 'household' ? leftAtFell(st, j.owner.id, j.site).wood : 0;
  for (const id of j.claims || []) {
    const a = st.agents[id];
    if (a && a.job === j && Hand.held(a)) n += Hand.held(a) / TRAVEL.load;
  }
  return n;
}
const fell: GoalKind = {
  noun: 'felling',
  // its act on the tile ring and in the plan (page/ui2land, page/ui2plan; sim/kinds TileAct)
  tileAct: {
    name: 'Fell timber',
    icon: 'act:chop',
    offer: 'Fell timber here',
    done: 'timber felled here and carried home',
    recipe: { at: ['woods'], needs: [], gives: ['timber'] },
  },
  mark: null,
  kinds: ['wood'],
  which: ['home', 'bare', 'gone'],
  args: (g) => {
    const n = g.n === undefined || g.n === null ? 1 : g.n;
    return Number.isInteger(n) && n >= 1 && n <= FELL_MAX
      ? { n, got: 0 }
      : `cannot plan ${g.n} loads to fell (1 to ${FELL_MAX})`;
  },
  at: (st: State, hid: number, tile: number) => {
    const f = homeOf(st, hid);
    if (!f || st.households[hid].dissolved || !st.villages[f.village]) return null;
    const t = taskAt(st, hid, 'wood', tile);
    return { f, tile, n: t ? t.n : 1, got: t ? t.got : 0 };
  },
  none: () => 'the household has no farm to carry timber home to',
  why: (st: State, { f }, tile: number) => woodWhy(st, st.villages[f.village], tile),
  // the cart left standing there fetched first (its own step: the household's leftCart goal, by key), then the trips left, each a tree
  // felled and its timber home, while trees stand there or its felled timber lies there
  steps: (st: State, hid: number, { tile, n, got }) => {
    const L = leftAtFell(st, hid, tile),
      out: GoalStep[] = [];
    if (L.cart) out.push({ kind: 'leftCart', n: 1, from: -Infinity, keys: [`leftCart:h${hid}`] });
    if ((st.w.trees[tile] > 0 || L.wood > 0) && got < n)
      // its own trip by key (sim/wood find posts it so): the household's own wood job, posted for the pile at whatever tile its trip picks,
      // is not this task's, though it may stand on the same tile (it was taken for it: 17 loads reckoned, and worked, for a task of 2)
      out.push({ kind: 'wood', hours: WOOD_HOURS.fell, n: n - got, from: -Infinity, keys: [`wood:h${hid}:t${tile}`] });
    return out;
  },
  // home once its loads are in and no cart of it stands there; bare once no tree stands and none of its timber lies there
  gone: (st: State, { f, tile, n, got }) => {
    const L = leftAtFell(st, f.household as number, tile);
    if (L.cart) return null;
    return got >= n ? 'home' : st.w.trees[tile] > 0 || L.wood > 0 ? null : 'bare';
  },
  deadline: () => null,
};
// firewood: timber home cut into firewood at the house: `n` units of it, reserved for the cutting (cutHeld), or with no amount all that
// no building holds back, until it is all cut (VB-1653; VB-1932: whatever the pile holds, its goal the head's to plan for).
// The pile's free wood against the season's goal (the head's plan's targets, sim/plans), and whether it is short.
const pileOf = (st: State, hh: Household) => {
  const plan = st.plans.households.get(hh.id),
    goal = targetOf(plan, 'wood') ? targetOf(plan, 'wood').seasons[cal(st.t).season] : 0,
    free = fuelFree(st, hh);
  return { free, goal, short: free < goal };
};
// Whether a plan of household hid's members holds a fell task with trips left (timber to come home).
const fellPlanned = (st: State, hid: number) =>
  plansIn(st, hid).some((pp) =>
    pp.tasks.some(
      (t) => t.key === undefined && t.kind === 'wood' && t.got !== undefined && t.n !== undefined && t.got < t.n,
    ),
  );
// The cuttings where timber lies (KINDS.cutpile): one for each firewood task off the house of a plan of the household's members, while
// timber it may cut lies there, whatever the pile holds (VB-1932); and one at the first pile of firewood cut so and set down on its way
// home (by the household's index of its piles), to bring it home.
function cutAway(st: State, hh: Household, f: Farmstead, post: Post) {
  const down = (Lying.ownedPiles(st, { type: 'household', id: hh.id }) || []).find((l) => l.kind === 'cutpile');
  if (down) post(`cutpile:h${hh.id}`, down.tile, { farm: f }, 'cutpile');
  for (const pp of plansIn(st, hh.id))
    for (const t of pp.tasks)
      if (t.kind === 'firewood' && t.key === undefined && t.site !== f.house && cuttableAt(st, hh.id, t.site).n > 0)
        post(`cutpile:h${hh.id}:t${t.site}`, t.site, { farm: f }, 'cutpile');
}
// the household's timber lying where a cutting of its is planned is kept for it: no goal of the household's takes it up as a stray
// (VB-1931 review: its felling's stray method fetched it home as timber, the cutting left with nothing to cut)
Lying.keep(
  (st: State, l) =>
    CUTTABLE.includes(l.kind) &&
    l.owner.type === 'household' &&
    plansIn(st, l.owner.id).some((pp) =>
      pp.tasks.some((t) => t.key === undefined && t.kind === 'firewood' && t.site === l.tile),
    ),
);
const firewood: GoalKind = {
  noun: 'firewood',
  // its act on the tile ring and in the plan (page/ui2land, page/ui2plan; sim/kinds TileAct)
  tileAct: {
    name: 'Cut firewood',
    icon: 'good:wood',
    offer: 'Cut firewood',
    done: 'the timber at home cut into firewood',
    recipe: { at: ['house'], needs: ['timber'], gives: ['firewood'] },
  },
  mark: null,
  kinds: ['firewood', 'cutpile'],
  args: (g) =>
    g.n === undefined || g.n === null
      ? {}
      : Number.isInteger(g.n) && g.n >= 1
        ? { n: g.n, got: 0 }
        : `cannot plan ${g.n} timber to cut`,
  which: ['cut', 'full', 'gone'], // 'full' only in a save from before VB-1932, when the task ended at the season's goal
  // at the house; or at a tile where timber lies (`away`, VB-1931) that the household may cut, its own or nobody's (`others`: only
  // another's lies there), and at a tile planned so while the plan holds the task
  at: (st: State, hid: number, tile: number, task) => {
    const f = homeOf(st, hid),
      hh = st.households[hid];
    if (!f || hh.dissolved) return null;
    if (f.house === tile) return { f, hh, tile };
    const c = cuttableAt(st, hid, tile);
    if (c.n > 0 || task) return { f, hh, tile, away: c.n };
    return c.other > 0 ? { f, hh, tile, away: 0, others: true } : null;
  },
  none: (tile: number) => `the household's house is not at ${tile}, and no timber of its own or of nobody's lies there`,
  // at the house, timber home that no building holds back, or a felling planned to bring it; off the house, timber of its own or of
  // nobody's lying there: another household's is not the household's to cut. Never the pile against the season's goal (VB-1932;
  // design.md, Principles for decisions: acts are on offer, goals are the planner's)
  why: (st: State, { hh, tile, away, others }) => {
    if (others) return `the timber at ${tile} is another's: only timber of the household's own or of nobody's is cut`;
    if (away === undefined && !timberFree(st, hh) && !fellPlanned(st, hh.id))
      return timberOf(hh) > 0
        ? "no timber is home to cut but what the household's building holds back: fell timber first"
        : 'no timber is home to cut: fell timber first';
    return null;
  },
  // the loads left to cut: the timber home that no building holds back (off the house, the timber lying there), ECON.woodPerTrip a load
  steps: (st: State, hid: number, { hh, away }) => {
    if (away !== undefined)
      return away > 0
        ? [{ kind: 'cutpile', hours: WOOD_HOURS.cut, n: Math.ceil(away / TRAVEL.load - 1e-9), from: -Infinity }]
        : [];
    const per = st.ECON.woodPerTrip,
      more = fellPlanned(st, hh.id),
      left = cutLeft(st, hh),
      // an amount waits for the planned fellings to bring the rest of it; as asked of one not yet planned, all that is home
      x = left > 0 ? (more && left < Infinity ? left : cutTakes(st, hh)) : timberFree(st, hh);
    return x > 0 || more
      ? [{ kind: 'firewood', hours: WOOD_HOURS.cut, n: Math.max(1, Math.ceil(x / per - 1e-9)), from: -Infinity }]
      : [];
  },
  gone: (st: State, { f, hh, away }) => {
    if (away !== undefined) return away > 0 ? null : 'cut';
    const t = taskAt(st, hh.id, 'firewood', f.house);
    if (t && t.n !== undefined && cutLeft(st, hh) < 1e-6) return 'cut';
    return !timberFree(st, hh) && !fellPlanned(st, hh.id) ? 'cut' : null;
  },
  deadline: () => null,
  // what holds the cutting back: at the house, no timber home that no building holds back (its job is posted whatever the pile)
  hold: (st: State, hid: number, where, y) => (y.kind === 'firewood' && !timberFree(st, where.hh) ? ['timber'] : null),
  // the plan asks its head at once for a cutting it would post but has not (timber to cut there; VB-1661: it waited for the household's
  // planning day, sim/plandays)
  ask: (st: State, hid: number, task) => {
    const hh = st.households[hid],
      f = homeOf(st, hid);
    if (task && f && task.site !== f.house)
      return !st.jobs.has(`cutpile:h${hid}:t${task.site}`) && cuttableAt(st, hid, task.site).n > 0;
    return timberFree(st, hh) > 0 && !st.jobs.has(`firewood:h${hid}`);
  },
};
jobs('sim/wood', KINDS, { wood: [50, ['farmAfterPlans', 40]], firewood: [880, ['farmAfterPlans', 50]], cutpile: 890 });
goals('sim/wood', { wood: fell, firewood });
export {
  KINDS,
  WOOD_HOURS,
  FELL_MAX,
  goalNow,
  fireAmount,
  fuelFree,
  timberOf,
  timberKept,
  cutLeft,
  cutHeld,
  cutTakes,
  timberFree,
  timberSpare,
  pileOf,
};

// @sys sim/tar [material]: tar (VB-301), the second good of place: a village's pine (its reach test), the tar pit one household builds and owns, the
import type { JobKind } from './kinds.ts';
import type { NeedCtx } from './foodneed.ts';
import type { WorthCtx } from './goods.ts';
import type {
  Agent,
  Household,
  State,
  Job,
  World,
  Farmstead,
  Village,
  PlanStep,
  ProjectPlan,
  SettlementVerb,
  Verb,
} from '../types.ts';
import * as M_sim_methods from './methods.ts';
import { onTile } from '../world/grid.ts';
import * as VB from '../vb.ts';
import { B } from '../world/biomes.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import { YEAR, SEASON_DAYS, YEAR_DAYS } from './rules.ts';
import { HOUSE, houseTarred, keepHouse } from './house.ts';
import * as Rules from './registry.ts';
import { register, issue } from './commands.ts';
import { agentWhy } from './questions.ts';
import { log, atFarm } from './records.ts';
import * as Projects from './projects.ts';
import { declareMaking } from './makings.ts';
import { fellTree } from './forest.ts';
import * as Stores from './stores.ts';
import * as Targets from './targets.ts';
import * as Drying from './drying.ts';
import type { Cal } from './rules.ts';
import { kind, jobs } from './tasks.ts';
// The village fields this module owns, declared beside their code (the shared record is src/types.ts's Village; TypeScript merges them).
declare module '../types.ts' {
  interface Village {
    tarBy?: number;
  }
}
// The farmstead fields this module owns, declared beside their code (the shared record is src/types.ts's Farmstead; TypeScript merges them).
declare module '../types.ts' {
  interface Farmstead {
    tarredUntil?: number;
  }
}
// The household fields this module owns, declared beside their code (the shared record is src/types.ts's Household; TypeScript merges them).
declare module '../types.ts' {
  interface Household {
    tarPit: any;
  }
}
// household its alderman charges with it (chargeTar, VB-673),
// burning tar in the slack of early summer, and a barrel spent on the house (f.tarredUntil) or on the fishing boat; tar's need term
// Design: design.md, Goods of place and side crafts (Goods of place, First goods, A well-kept house, The fishing boat; What each good is
// for: Agreed, 10 Nov). Tar is burnt from resinous pine wood in a funnel-shaped pit (tjärdal) dug on a slope of the pine forest, in the
// weeks between sowing and haymaking; a barrel is the farm's, held for its house and its boat (a keeping good, sim/stores). Tar gives no
// standing by itself, only through the well-kept house (HOUSE.termTarred, sim/house). Without the fair (VB-302) a barrel never leaves the
// household that burnt it: only the pit's own household tars its house and its boat.

/** Who issues a verb: a settlement for a meeting's verb, else a pawn id. */
export type ActorOf<V extends Verb> = V extends SettlementVerb
  ? { settlement: number }
  : V extends 'plotToVillage'
    ? number | null // the village's own rule passes a plot on with no actor (sim/projectplans dropAll, VB-255)
    : V extends 'finishCottage'
      ? number | null // construction finishes a cottage with no actor (sim/cottageplan, sim/allotment)
      : number;

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/tar', {
  tarPit: {}, // a household's tar pit dug (VB-301)
});

// Proposed (VB-301, the task's numbers; the pit's and the tarring's hours are this task's own, for Kim's review): a barrel takes `barrelHours`
// of work at the pit and one pine tree of the village's wood (a load of pine wood), burnt for `burnDays` game days from the year's
// day `burnFrom` (Proposed, 12 Dec 2026, thread "Investigate how future ideas work together": spring day 6 for 12 days, late spring into
// early summer, real May to July; it was summer days 0-5, which haymaking and reaping now fill, so pits stood idle: 8 islands over 15
// game years sold 4.3x the tar at the door, asks for tar met 7% -> 26%); a pit is dug in `pitHours` by `hands` hands; tarring a house or a boat takes
// `tarHours`, in spring, summer or autumn (tar is laid on dry wood); the boat is tarred from `lead` years before it leaks (BOAT.tarYears),
// so a barrel bought at a summer fair is in time. The pit's household keeps a barrel ready for its house, and one for its boat
// (`stock`, burnt ahead: a barrel keeps). `urgency`: a side craft's, as ale and digging (the household's slack).
const TAR = {
  barrelHours: 12,
  burnDays: SEASON_DAYS,
  burnFrom: SEASON_DAYS / 2, // the game day of the year the burning opens (spring day 6)
  pitHours: 12,
  hands: 2,
  tarHours: 4,
  lead: 0.5,
  urgency: 0.5,
};
const SUMMER = 1,
  WINTER = 3;
// ---- the reach test: pine in the village's wood (VB-326's allotment, within WOOD.reach of its centre and beyond to WOOD.far) ----
// Burning draws only among the pine tiles of the village's wood: the firewood trips do not tell pine from broadleaf, so a tar village
// burns its pine as firewood too (the task's note), and a village whose pine is felled has no tar until it grows back or the wood is
// reckoned again (sim/territory).
const pine = (w: World, t: number) => w.biome[t] === B.PINE && w.trees[t] > 0;
// The first pine tile of the village's wood with trees standing (the wood is held nearest the centre first), or -1. A walk of the
// allotment (at most WOOD.cap tiles), on the yearly round and on the job's posting and finishing, never daily.
function pineTile(st: State, v: Village) {
  const w = st.w,
    wood = v.wood || [];
  for (let i = 0; i < wood.length; i++) {
    VB.count.tarAsk++;
    if (pine(w, wood[i])) return wood[i];
  }
  return -1;
}
const villageTar = (st: State, v: Village) => pineTile(st, v) >= 0;
// ---- the pit: a facility one household builds and owns (design.md, Skill and tools) ----
// @state farmstead.tarredUntil: written here, and none on a house newly built (sim/house newHouse)
// @state household.tarPit: {tile, village, built} or null: the household's tar pit, dug on tile `tile` of village `village`'s wood at game
//   hour `built`; it burns only while the household's farm is in that village. Written only here.
// @notstock household.tarPit: land, buildings and their records (fields, meadows, a site's timber)
const pitOf = (st: State, hh: Household, f: Farmstead) =>
  hh.tarPit && f && hh.tarPit.village === f.village ? hh.tarPit : null;
// The household of village v that holds a pit there, or null; and whether one is being dug (a household's project plan).
function villagePit(st: State, v: Village) {
  for (const id of v.farmsteads) {
    const f = st.farmsteads[id],
      hh = f.household === null ? null : st.households[f.household];
    VB.count.tarAsk++;
    if (!hh || hh.dissolved) continue;
    if (pitOf(st, hh, f)) return hh;
    for (const plan of Projects.projectsOf(st, 'household', hh.id)) if (plan.what === 'tarpit') return hh;
  }
  return null;
}
// The household of village v with the most working hands (at least TAR.hands; the first farm among equals) among those with a head
// that may begin a pit (sim/projects' mayBegin: no hold on projects, none under way), or null.
function mostHands(st: State, v: Village) {
  let best = null,
    most = TAR.hands - 1;
  for (const id of v.farmsteads) {
    const f = st.farmsteads[id],
      hh = f.household === null ? null : st.households[f.household];
    VB.count.tarAsk++;
    if (!hh || hh.holder === null || hh.holder === undefined || !Projects.mayBegin(st, hh, 'tarpit')) continue;
    const n = Targets.hands(st, hh);
    if (n > most) {
      most = n;
      best = hh;
    }
  }
  return best;
}
// @state village.tarBy: the household id the village's alderman charged with digging its tar pit (VB-673; the verb chargeTar), or
//   absent/null before he has; written only here.
// @notstock village.tarBy: ledgers and statistics of what moved (sim/stores, sim/hunger)
// Whether village v wants a pit: pine in its wood, and no pit nor one being dug.
const wantsPit = (st: State, v: Village) => !!(v.wood && v.wood.length) && !villagePit(st, v) && pineTile(st, v) >= 0;
// Whether household hh stands charged with village v's pit: the one charged, a live household of the village whose head may begin one.
const charged = (st: State, v: Village, hh: Household) =>
  !!hh &&
  !hh.dissolved &&
  v.tarBy === hh.id &&
  hh.farmstead !== null &&
  st.farmsteads[hh.farmstead].village === v.id &&
  Projects.mayBegin(st, hh, 'tarpit');
// The arguments of this module's verbs (sim/commands), declared beside their handlers: rows of src/types.ts's VerbArgs.
declare module '../types.ts' {
  interface VerbArgs {
    chargeTar: { household?: any };
  }
}
// chargeTar(village, {household}) (VB-673): the alderman, at home, charges a household of his village with digging its tar pit; the
// household's head begins it at its yearly look (the verb project). Refused while the village has a pit, or one being dug, or no pine.
register('chargeTar', {
  name: 'Charge with tar',
  does: "The alderman charges a household with digging the village's tar pit.",
  check: (st: State, c) => {
    const v = st.villages[c.target],
      hh = c.args && Number.isInteger(c.args.household) ? st.households[c.args.household] : null;
    if (!v) return `there is no village ${c.target}`;
    const why = agentWhy(st, v.id, c.actor);
    if (why) return why;
    if (!wantsPit(st, v)) return `${v.name} has a tar pit, or one being dug, or no pine in its wood`;
    if (!hh || hh.dissolved || hh.farmstead === null || st.farmsteads[hh.farmstead].village !== v.id)
      return `household ${c.args && c.args.household} is not of ${v.name}`;
    return Projects.mayBegin(st, hh, 'tarpit') ? null : `the household may not begin a tar pit now`;
  },
  run: (st: State, c) => {
    st.villages[c.target].tarBy = c.args.household;
  },
});
// The alderman's rule at his village's review (a stage of it, below): while the village wants a pit and no household it can dig stands charged,
// he charges the one with the most working hands (mostHands); true when he did.
function chargeStep(st: State, v: Village, a: ActorOf<'chargeTar'>) {
  if (
    !wantsPit(st, v) ||
    (typeof v.tarBy === 'number' && Number.isInteger(v.tarBy) && charged(st, v, st.households[v.tarBy]))
  )
    return false;
  const hh = mostHands(st, v);
  return (
    !!hh &&
    issue(st, { actor: a, verb: 'chargeTar', target: v.id, args: { household: hh.id }, source: 'pawn' }) === true
  );
}
// The tar pit, a making the head begins through the verb project (VB-678; sim/projects' declare): possible in a village with pine in its
// wood and no pit, nor one being dug, on the wood's first pine tile. The head weighs it once a year from the start of summer, the
// burning ahead, and wants it when its alderman has charged its household with it (chargeTar, VB-673). A small construction, beside any
// other project and in a booth as in a house (VB-1414).
declareMaking('tarpit', {
  small: true,
  name: 'tar pit',
  why: (st: State, hh: Household, f: Farmstead) => {
    const v = st.villages[f.village];
    if (!v.wood || !v.wood.length || pineTile(st, v) < 0) return `${v.name} has no pine in its wood`;
    return villagePit(st, v) ? `${v.name} has a tar pit, or one being dug` : null;
  },
  begin: (st: State, hh: Household, f: Farmstead) => ({
    steps: [{ kind: 'tarpit', place: pineTile(st, st.villages[f.village]), hours: TAR.pitHours, wood: 0 }],
  }),
  look: {
    from: SUMMER * SEASON_DAYS,
    want: (st: State, hh: Household, f: Farmstead) => {
      const v = st.villages[f.village];
      return wantsPit(st, v) && v.tarBy === hh.id ? {} : null;
    },
  },
});
// The pit dug: the household's; the plan is finished (sim/plans).
function pitDug(st: State, j: Job, hh: Household, plan: ProjectPlan, s: PlanStep) {
  const f = st.farmsteads[hh.farmstead];
  hh.tarPit = { tile: s.place, village: f.village, built: st.t };
  st.farmDirty.add(f.id);
  log(st, `${f.name} has dug a tar pit in the pine wood of ${st.villages[f.village].name}.`, {
    kind: 'tarPit',
    ...atFarm(f),
  });
}
// ---- what tar is for: the house and the boat ----
// The house is due a barrel while it is not tarred; the boat from TAR.lead years before it leaks.
const houseDue = (st: State, f: Farmstead) => !!f && f.rung !== 'shelter' && !houseTarred(st, f);
function dueCount(st: State, hh: Household) {
  const f = hh.farmstead === null ? null : st.farmsteads[hh.farmstead];
  if (!f) return 0;
  return (houseDue(st, f) ? 1 : 0) + (Drying.boatDue(st, hh, f, TAR.lead) ? 1 : 0);
}
// The barrels the pit's household keeps ready: one for its house, and one for its boat if it has one. The default of its head's target
// on tar (VB-698): tar as a made good, its top bound beyond that the barrels its spare hours burn, at a pit in a wood with pine.
const stock = (st: State, hh: Household, f: Farmstead) => (f ? 1 + (hh.boat && hh.boat.house === f.house ? 1 : 0) : 0);
Targets.made({
  good: 'tar',
  unit: 'barrel',
  whole: true,
  need: stock,
  most: (st: State, hh: Household, f: Farmstead, spare: number) =>
    f && pitOf(st, hh, f) && villageTar(st, st.villages[f.village])
      ? Math.floor(spare / TAR.barrelHours) // (a barrel's hours are its hands' together)
      : 0,
  held: (st: State, hh: Household) => Stores.heldOf(hh, 'tar'),
});
// A barrel burnt: a pine tree of the village's wood felled into the pit (none left: nothing burnt). The barrel stands at the pit, and the
// burner carries it home to the store (the kind's trip, below; VB-1175, from VB-677).
function burnt(st: State, hh: Household) {
  const f = st.farmsteads[hh.farmstead],
    t = f && pitOf(st, hh, f) ? pineTile(st, st.villages[f.village]) : -1;
  if (t < 0) return false;
  fellTree(st, t);
  return true;
}
// A barrel laid on the house: its condition is read to now (the wear so far at the old rate), then tarred for HOUSE.tarYears.
function tarHouse(st: State, hh: Household) {
  const f = st.farmsteads[hh.farmstead];
  if (!houseDue(st, f) || Stores.take(st, hh, 'tar', 1, 'tarring') < 1) return false;
  keepHouse(st, f);
  f.tarredUntil = st.t + HOUSE.tarYears * YEAR;
  st.farmDirty.add(f.id);
  return true;
}
function tarBoat(st: State, hh: Household) {
  const f = st.farmsteads[hh.farmstead];
  if (!Drying.boatDue(st, hh, f, TAR.lead) || Stores.take(st, hh, 'tar', 1, 'tarring') < 1) return false;
  Drying.boatTarred(st, hh);
  return true;
}
// ---- tar's need term (sim/hunger declares the rule; VB-299 left it a stub): a barrel is worth its customary worth to a household
// whose house or boat is due and that holds too few to tar them, and nothing beyond (it is then only a keeping good, sim/exchange) ----
const worthCtx: WorthCtx = { good: null }; // reused: the term allocates nothing
const lack = (due: number, held: number) => (due > held ? due - held : 0);
Rules.contribute({
  rule: 'need',
  source: 'sim/tar',
  key: 'tar',
  label: 'Tar, for a boat or the house due',
  tunables: ['TAR.lead'],
  value: (st: State, c: NeedCtx) => {
    if (!c.good) throw new Error('need of tar read without a good');
    if (c.good.id !== 'tar' || !c.hh) return 0;
    const due = dueCount(st, c.hh),
      held = Stores.heldOf(c.hh, 'tar');
    worthCtx.good = c.good;
    return Rules.value(st, 'worth', worthCtx) * (lack(due, held) - lack(due, Math.max(0, held + c.n)));
  },
});
// ---- the job kinds (sim/kinds registers them; their fields are described there) ----
const warm = (c: Cal) => c.season !== WINTER;
// Whether day c is in the burning: burnDays game days from the year's day burnFrom.
const burning = (c: Cal) => (c.doy - TAR.burnFrom + YEAR_DAYS) % YEAR_DAYS < TAR.burnDays;
// What tarring the house takes from the store, a barrel of each (VB-1537): the kind's `needs` (the guide reads it), and its rule tests it.
const HOUSE_NEEDS = ['tar'];
const KINDS: Record<string, JobKind> = {
  tarpit: kind({
    words: {
      verb: 'Digging a tar pit',
      go: 'Going to dig the tar pit',
      name: 'Dig a tar pit',
      label: 'Tar pit',
    },
    where: {
      at: ['woods'],
      needs: [],
      gives: ['tar pit'],
      anim: 'hoe',
      spot: onTile('site'),
    },
    work: {
      hours: TAR.pitHours,
      hands: TAR.hands,
      type: 'wood',
      project: true,
    },
    ends: {
      done: (st: State, j: Job, hh: Household) => Projects.stepEnds(st, j, hh, pitDug),
    },
  }),
  burntar: kind({
    words: {
      verb: 'Burning tar',
      go: 'Going to the tar pit',
      name: 'Burn tar',
      label: 'Tar',
    },
    where: {
      at: ['woods'],
      needs: ['tar pit', 'firewood'],
      gives: ['tar'],
      anim: 'turf',
      spot: onTile('tarKiln'),
    },
    work: {
      hours: TAR.barrelHours,
      hands: TAR.hands,
      type: 'wood',
    },
    find: {
      // in early summer, at the household's pit, while it holds fewer barrels than its head's target (by default those it keeps, VB-698)
      // and its village's wood holds pine
      when: (st: State, hh: Household, c) => burning(c),
      available: (st: State, hh: Household, f: Farmstead, c, post) => {
        if (Stores.heldOf(hh, 'tar') >= Targets.target(st, hh, 'tar')) return;
        const pit = pitOf(st, hh, f);
        if (pit && villageTar(st, st.villages[f.village])) post(`burntar:h${hh.id}`, pit.tile, { farm: f });
      },
    },
    value: {
      urgency: () => TAR.urgency,
      orders: () => ['tar'],
    },
    ends: {
      // the barrel burnt, in the hand, carried home
      make: (st: State, a: Agent, j: Job, n: number, hh: Household) => {
        a.load = hh && burnt(st, hh) ? 1 : 0;
      },
    },
  }),
  tarhouse: kind({
    words: {
      verb: 'Tarring the house',
      go: 'Going home to tar the house',
      name: 'Tar the house',
      label: 'Tarring',
    },
    where: {
      at: ['house'],
      needs: HOUSE_NEEDS,
      gives: ['house'],
      anim: 'mallet',
      spot: onTile('tarring'),
    },
    work: {
      hours: TAR.tarHours,
      hands: 1,
      type: 'upkeep',
    },
    find: {
      available: (st: State, hh: Household, f: Farmstead, c, post) => {
        if (HOUSE_NEEDS.every((t) => Stores.heldOf(hh, t) >= 1) && warm(c) && houseDue(st, f))
          post(`tarhouse:h${hh.id}`, f.house, { farm: f });
      },
    },
    value: {
      urgency: () => TAR.urgency,
    },
    ends: {
      done: (st: State, j: Job, hh: Household) => {
        tarHouse(st, hh);
      },
    },
  }),
  tarboat: kind({
    words: {
      verb: 'Tarring the boat',
      go: 'Going to tar the boat',
      name: 'Tar the boat',
      label: 'Tarring',
    },
    where: {
      at: ['shore'],
      needs: ['tar', 'boat'],
      gives: ['boat'],
      anim: 'mallet',
      spot: onTile('site'),
    },
    work: {
      hours: TAR.tarHours,
      hands: 1,
      type: 'upkeep',
    },
    find: {
      available: (st: State, hh: Household, f: Farmstead, c, post) => {
        if (Stores.heldOf(hh, 'tar') >= 1 && warm(c) && Drying.boatDue(st, hh, f, TAR.lead))
          post(`tarboat:h${hh.id}`, hh.boat.tile, { farm: f });
      },
    },
    value: {
      urgency: () => TAR.urgency,
    },
    ends: {
      done: (st: State, j: Job, hh: Household) => {
        tarBoat(st, hh);
      },
    },
  }),
};
M_sim_methods.trip(KINDS.burntar, 'tar', {
  look: 'logs',
  words: 'Carrying the barrel of tar home',
  deliver: (st: State, j: Job, hh: Household, f: Farmstead, a: Agent) => {
    if (a.load === undefined) throw new Error('tar: the barrel carried home has no amount');
    Stores.put(st, hh, 'tar', a.load, 'tarburn');
  },
});
jobs('sim/tar', KINDS, {
  tarpit: 670,
  burntar: [680, ['farmAfterPlans', 290]],
  tarhouse: [690, ['farmAfterPlans', 300]],
  tarboat: [700, ['farmAfterPlans', 310]],
});
export {
  TAR,
  KINDS,
  pineTile,
  villageTar,
  pitOf,
  villagePit,
  mostHands,
  chargeStep,
  dueCount,
  houseDue,
  burnt,
  tarHouse,
  tarBoat,
};
VB.reviewStage({
  at: 1030,
  owner: 'sim/tar',
  body: ['village'],
  note: 'the tar pit charged to the household with the most working hands, while the village wants one',
  run: (st, { plan, actor }) => {
    if (actor !== null && actor !== undefined) chargeStep(st, st.villages[plan.holder.id], actor);
  },
});

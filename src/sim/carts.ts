// @sys sim/carts [material]: the household's carts (the distance review, Kim, 12 Nov): hand carts and ox carts as items that carry a larger load home,
//   wear with each trip and are mended; the head counts the loads that found no cart free and begins another through the verb project
//   (VB-678). Design: design.md, Carts. A pawn taking a load from the field (sheaves, hay, dug loads, felled wood) takes the household's
//   best free cart: an ox cart if its team is free, else a hand cart, else the load goes on the back (TRAVEL); one carting manure takes one
//   too, as do the water's barrel (sim/chores) and a dealer bound for the fair (sim/fair). Reads sim/herds (the team), sim/projects;
//   writes household.carts and household.cartMiss, and declares the cart's making and ends its project.
import type { JobKind } from './kinds.ts';
import * as Hand from './hand.ts';
import type { CartKind, Household, State, Agent, Farmstead, Job, ProjectPlan, LyingOf } from '../types.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import { TRAVEL, SEASON_DAYS, DAY, WORK } from './rules.ts';
import * as Goods from './goods.ts';
import { routeHours } from './routes.ts';
import { workRate } from './roles.ts';
import { tileHere } from './pose.ts';
import { lastsOf, structureWorn, STRUCTURE } from './belongings.ts';
import { tileRand } from './names.ts';
import * as M_sim_methods from './methods.ts';
import { on } from './events.ts';
import { log, atFarm, age } from './records.ts';
import * as Projects from './projects.ts';
import { declareMaking } from './makings.ts';
import { hasTeam } from './herds.ts';
import * as Lying from './lying.ts';
import { kind, jobs } from './tasks.ts';
// The household fields this module owns, declared beside their code (the shared record is src/types.ts's Household; TypeScript merges them).
declare module '../types.ts' {
  interface Household {
    carts: Cart[];
    cartMiss: number;
  }
  interface Job {
    loads?: number;
  }
}

export interface Cart {
  kind: CartKind;
  cond: number;
  /** its structure at game hour keptAt (sim/carts cartStructure, VB-2137) */
  structure?: number;
  keptAt?: number;
  built: number;
  /** the pawn that has it out with a load, or null */
  by: number | null;
  /** a cart left standing on the road where its carrier was released (VB-649) */
  at?: { tile: number; x: number; y: number; t: number; kept?: boolean };
  /** out at the fair with its dealer (VB-1478) */
  fair?: boolean;
}

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/carts', {
  cartBuilt: { keep: 'generation' }, // a household's new cart (VB-327)
  cartGone: { keep: 'generation' }, // a cart worn out (VB-327)
});

// The tunables (the distance review, Kim, 12 Nov): a load is `load` rations on the back, `hand` on a hand cart and `cart` on an ox
// cart (it was 90 with two oxen: Kim, 10 Nov; a back load is 25 to 30 kg, a hand cart's 100 to 150 kg on a track, an ox cart's 500 to
// 800 kg, halved here since sheaves and hay fill a cart before they weigh it down; from memory, unchecked). pace: a laden pawn's speed
// of an unladen one's. A cart is `hours` of work at the house and `timber` loads of the village's wood (a tree gives 3); each trip wears
// it by `wear`, it is mended (mendHours) below `mendAt`, and at 0 it is gone. A head whose household took `misses` loads on the back in
// a year, with no cart free and more waiting, has another built. What a load is, by what is carried: sheaves in rations; hay at
// TRAVEL.hay units a weight of load, an ox cart at most TRAVEL.hayCart (8.75 on the back, 28.75 on a hand cart,
// 146 on an ox cart: a meadow's 30 is four trips on the back; VB-394, units and scales 7 Dec); firewood a trip's cutting
// (ECON.woodPerTrip) a back load, so a cart lets a pawn stay and cut further loads while the pile is short and the day lasts;
// manure is carted `manure` times as fast with a cart (as the team's rate at the plough); day, the hours of digging or breaking stone
// a hand does at most before it wheels home what it got (VB-684; Proposed: a day's work less the way)
const CART = {
  hours: { hand: 12, ox: 30 },
  timber: { hand: 3, ox: 6 },
  wear: 0.02,
  mendAt: 0.5,
  mendHours: 3,
  misses: 6,
  manure: { hand: 1.5, ox: 2.5 },
  day: 9,
};

// @state household.carts[]: {kind ('hand' | 'ox'), cond (1 new; mended below CART.mendAt; gone at 0), structure (its long life at
//   keptAt, game hours: cartStructure; gone at 0), built (game hour), by (the pawn that has it out with a load, or null)}: the
//   household's carts, in the order they were made. Written only here.
// @state household.cartMiss: loads taken on the back because no cart was free while more waited, since the head's last yearly look at a
//   cart or the last cart begun (the head's count; VB-678). Written only here.
// @notstock household.cartMiss: land, buildings and their records (fields, meadows, a site's timber)
// A cart is out while the pawn named in `by` is at the job it took it for: carrying a load home, cutting a further load of firewood
// beside it, or carting dung; or on its way out with a cart taken at the house (the water's barrel, sim/chores: a load beyond the
// back's on the way to the work, VB-1586); a `by` left by a pawn that died or dropped the job is free again.
// @state household.carts[].at: absent, or {tile, x, y, t}: a cart left standing where its carrier was released on the road with a load
//   (VB-649: it dies or its household dissolves), until a hand of the household fetches it home (the lying load 'leftCart', sim/lying);
//   while it stands the cart is out, but the team that drew it counts as led home (oxOut; Kim, 25 Dec 2026). Written only here; it
//   stands until fetched (Kim, 20 Dec 2026: no longer lost at the frost); `kept`: a cart its household left standing at the landing
//   when its house moved (VB-1667).
// @notstock household.carts: land, buildings and their records (fields, meadows, a site's timber)
const out = (st: State, c: Cart) => {
  if (c.at || c.fair) return true; // standing on the road, or out with a dealer at the fair (VB-1478)
  const a = c.by === null ? null : st.agents[c.by];
  // out with its pawn on a task (a cart set out with, or fetched for a method's trip and walked empty: VB-1775)
  return !!a && !!a.job; // a cart out is with its task's hand, walking or at work (VB-1751)
};
const free = (st: State, hh: Household, kind: string) => hh.carts.find((c) => c.kind === kind && !out(st, c)) || null;
const cartOf = (st: State, hh: Household, id: number) =>
  hh.carts.find((c) => c.by === id && !c.at && out(st, c)) || null;
// The load pawn `id` of household hh may take now, and the cart it takes for it: `teamFree` says whether the team could draw the ox cart
// (sim/agents: the household has one, and it is at no plough and no other cart).
function take(st: State, hh: Household, id: number, teamFree: boolean) {
  const pick = (teamFree && free(st, hh, 'ox')) || free(st, hh, 'hand'),
    i = pick ? hh.carts.indexOf(pick) : -1;
  if (i < 0) return TRAVEL.load;
  const c = hh.carts[i];
  c.by = id;
  return c.kind === 'ox' ? TRAVEL.cart : TRAVEL.hand;
}
// The dealer `id` of household hh takes the cart it carries to the fair on (sim/fair): the same choice as `take`, out until `unlend`;
// what it holds, the back's with none.
function lend(st: State, hh: Household, id: number, teamFree: boolean) {
  const n = take(st, hh, id, teamFree);
  if (n === TRAVEL.load) return n;
  const c = hh.carts.find((q) => q.by === id && !q.at && !q.fair);
  if (!c) throw new Error(`lend: pawn ${id} has no cart out to take to the fair`);
  c.fair = true;
  return n;
}
// The dealer is home: the cart is free, worn by the trip (`worn` false: it never left).
function unlend(st: State, hh: Household, id: number, worn = true) {
  const c = hh.carts.find((q) => q.by === id && q.fair);
  if (!c) return;
  delete c.fair;
  if (worn) home(st, hh, id);
  else c.by = null;
}
// What the cart pawn `id` has out holds, or 0; and the pawn gives its cart up (a load that fits the back needs none).
const holds = (st: State, hh: Household, id: number) => {
  const c = cartOf(st, hh, id);
  return c ? (c.kind === 'ox' ? TRAVEL.cart : TRAVEL.hand) : 0;
};
// What household hh's best cart carries a trip and its pace, as its head reckons a task's trips (sim/estimate tripsOf; Kim, 14 Dec): an
// ox cart's TRAVEL.cart at the ox's pace, else a hand cart's TRAVEL.hand; {load: 0, pace: TRAVEL.pace.back} with none (a back load).
function bestCart(hh: Household) {
  const ox = hh.carts.some((c) => c.kind === 'ox');
  if (ox) return { load: TRAVEL.cart, pace: TRAVEL.pace.ox };
  return hh.carts.length ? { load: TRAVEL.hand, pace: TRAVEL.pace.hand } : { load: 0, pace: TRAVEL.pace.back };
}
// The pawn is released on the road with its load: the cart it has out stands where it is (tile, x, y) (VB-649);
// that cart, or null when it had none. Its fetching is the lying load the caller puts down.
type Stand = { tile: number; x: number; y: number };
function strand(st: State, hh: Household, id: number, { tile, x, y }: Stand) {
  const c = hh.carts.find((q) => q.by === id && !q.at && !q.fair && out(st, q));
  if (!c) return null;
  c.by = null;
  c.at = { tile, x, y, t: st.t };
  return c;
}
// The house of household hh moved from `from` (sim/camp's placing, VB-1667): each cart not out stands there (`kept`), with a lying
// leftCart, marked moving and kept, for its hands to fetch.
on('houseMoved', 'sim/carts', (st: State, { f, from, walk }) => {
  const hh = f.household === null ? null : st.households[f.household];
  if (!hh) return;
  for (const c of hh.carts)
    if (!out(st, c)) {
      const x = st.w.hx[from] - 10,
        y = st.w.hy[from] + 10;
      c.by = null;
      c.at = { tile: from, x, y, t: st.t, kept: true };
      Lying.leave(
        st,
        'leftCart',
        1,
        from,
        { type: 'household', id: hh.id },
        { x, y, of: { moving: true, kept: true, walk, cart: { kind: c.kind, built: c.built } } },
      );
    }
});
// Whether a lying cart's record (`of.cart`) is cart c; a cart named by its kind alone (a job's, lay's string) is none.
const lyingIs = (w: LyingOf['cart'], c: Cart) =>
  !!w && typeof w !== 'string' && w.kind === c.kind && w.built === c.built;
// The cart (kind, built) standing out is fetched home: it is free again (Kim, 20 Dec 2026: one left standing is no
// longer lost at the frost; it stands until fetched).
const standing = (hh: Household, kind: CartKind, built: number) =>
  hh.carts.find((c) => c.at && c.kind === kind && c.built === built) || null;
function fetched(st: State, hh: Household, kind: CartKind, built: number) {
  const c = standing(hh, kind, built);
  if (c) delete c.at;
  return c;
}
function leave(st: State, hh: Household, id: number, at: Stand | null = null) {
  if (at) return strand(st, hh, id, at);
  const i = hh.carts.findIndex((c) => c.by === id && !c.at && !c.fair); // a cart out at the fair is its dealer's until it is home
  if (i >= 0) {
    const c = hh.carts[i];
    c.by = null;
  }
}
// Carting dung (sim/agents, each step of the work): the rate with the cart the pawn has, or takes now; 1 with none.
function carting(st: State, hh: Household, id: number, teamFree: boolean) {
  let c = cartOf(st, hh, id);
  if (!c && take(st, hh, id, teamFree) > TRAVEL.load) c = cartOf(st, hh, id);
  return c ? CART.manure[c.kind] : 1;
}
// The same rate read only: with the cart the pawn has, or the one it would take now (teamFree as for `take`); 1 with none.
function cartingRate(st: State, hh: Household, id: number, teamFree: boolean) {
  const c = cartOf(st, hh, id) || (teamFree && free(st, hh, 'ox')) || free(st, hh, 'hand');
  return c ? CART.manure[c.kind] : 1;
}
// Whether cart c stands on the road with nobody at it: its lying cart lies there (a hand that has taken that up is leading it home).
const unmanned = (st: State, hh: Household, c: Cart) =>
  !!c.at &&
  (Lying.ownedPiles(st, { type: 'household', id: hh.id }) || []).some(
    (l) => l.kind === 'leftCart' && l.tile === c.at?.tile && lyingIs(l.of.cart, c),
  );
// A hand has the ox cart out, and the team with it. The oxen of one left standing count as led home (Kim, 25 Dec 2026).
const oxOut = (st: State, hh: Household) => hh.carts.some((c) => c.kind === 'ox' && out(st, c) && !unmanned(st, hh, c));
// How fast a laden pawn walks, of an unladen one's pace: with the load on its back, with a hand cart, or beside the oxen.
// A pawn's pace a walk (sim/legs): a cart it holds walks at the cart's pace, laden or not (the water's barrel out, VB-1586; a goal's cart
// fetched before its load, VB-1812); else a load in hand at the back's, and none at 1.
function pace(st: State, a: Agent) {
  const p = st.pawns[a.id],
    c = p.household !== null ? cartOf(st, st.households[p.household], a.id) : null;
  if (c) return TRAVEL.pace[c.kind];
  return Hand.held(a) > 0 ? TRAVEL.pace.back : 1;
}
// Cart c's structure now (VB-2137 part 3): c.structure at c.keptAt, worn since at the cart's `lasts` (sim/belongings, 15 years kept
// whole) times 1 + STRUCTURE.neglect (1 - cond); its cond stands still between a trip and the next, so the upkeep's area is cond times
// the hours. A cart of a save from before reads as whole at its building.
function cartStructure(st: State, c: Cart) {
  const hours = Math.max(0, st.t - (c.keptAt ?? c.built));
  return structureWorn(c.structure ?? 1, hours, c.cond * hours, lastsOf('cart'));
}
// Cart c's condition set to `cond` now, its structure carried to this hour first.
function keepCart(st: State, c: Cart, cond: number) {
  c.structure = cartStructure(st, c);
  c.keptAt = st.t;
  c.cond = cond;
}
// A new cart of `kind` (`structure`: a seeded one's, of an age of its own).
const newCart = (st: State, kind: CartKind, structure = 1): Cart => ({
  kind,
  cond: 1,
  structure,
  keptAt: st.t,
  built: st.t,
  by: null,
});
// A load is home: the cart it came on wears, and one worn out, or at the end of its structure, is gone.
function home(st: State, hh: Household, id: number) {
  const i = hh.carts.findIndex((c) => c.by === id && !c.at && !c.fair);
  if (i < 0) return;
  const c = hh.carts[i],
    f = st.farmsteads[hh.farmstead];
  c.by = null;
  keepCart(st, c, c.cond - CART.wear);
  if (c.cond > 1e-9 && (c.structure ?? 1) > 0) return;
  hh.carts.splice(i, 1);
  log(st, `${f.name}'s ${c.kind === 'ox' ? 'ox cart' : 'hand cart'} is worn out.`, {
    kind: 'cartGone',
    ...atFarm(f),
  });
}
// ---- the loads of a trip whose good is dug or broken out at its site (VB-684): one on the back; on a hand cart, as many as it bears
// @state job.loads @open: the back loads a digging, picking or quarrying trip is posted for, as its hand sets out those it is for with what
//   carries them (cartOut); the loads of dung a manuring carts (sim/fieldwork); absent, one. Its hours are theirs.
const loadsOf = (j: Job) => j.loads ?? 1;
// The back loads of `good` a trip of household hh is posted for, `hours` of work each, `want` of them wanted.
function loadsFor(hh: Household, good: string, hours: number, want: number) {
  if (!hh.carts.some((c) => c.kind === 'hand')) return 1;
  const most = Goods.bears(good, TRAVEL.hand) / Goods.bears(good);
  return Math.max(1, Math.floor(Math.min(Math.ceil(want), most, CART.day / hours) + 1e-9));
}
// Pawn a sets out on trip j, posted for j.loads: with the hand cart, for the loads the rest of the day has room for at its rate of work,
// with the way there and back; for one, on its back, where it sets out away from its house, no cart is free (a miss), or the day is too short.
function cartOut(st: State, a: Agent, j: Job) {
  const n = loadsOf(j);
  if (n <= 1 || j.hours === undefined) return;
  const hh = st.households[j.owner.id],
    each = j.hours / n,
    p = st.pawns[a.id],
    pace = workRate(p.role, age(st, p)),
    house = hh.farmstead === null ? -1 : st.farmsteads[hh.farmstead].house,
    way = house < 0 ? 0 : (2 * routeHours(st, house, j.site)) / TRAVEL.pace.hand,
    room = Math.min(n, Math.floor(((WORK[1] - (st.t % DAY) - way) * pace) / each)),
    home = p.household === hh.id && tileHere(st, a) === house;
  let loads = 1;
  if (home && room > 1) {
    if (take(st, hh, a.id, false) > TRAVEL.load) loads = room;
    else missed(st, hh);
  }
  j.loads = loads;
  j.hours = each * loads;
}
// A load went on the back while more waited and no cart was free.
function missed(st: State, hh: Household) {
  hh.cartMiss++;
}
// The cart, a making the head begins through the verb project (VB-678; sim/projects' declare): possible with no cart under way and a
// village wood to fell its timber in; args.kind 'hand' or 'ox', else an ox cart if the household keeps a team and has none, else a hand
// cart. The head weighs it once a year from the winter's start, counting the loads taken on the back since its last look with no cart
// free and more waiting, and wants one at CART.misses or more; the count starts again then, and when a cart is begun. A small
// construction, beside any other project and in a booth as in a house (VB-1414).
type CartArgs = { kind?: CartKind };
const kindOf = (st: State, hh: Household, args: CartArgs | null | undefined) =>
  (args && args.kind) || (hasTeam(st, hh) && !hh.carts.some((c) => c.kind === 'ox') ? 'ox' : 'hand');
declareMaking('cart', {
  small: true,
  why: (st: State, hh: Household, f: Farmstead, args) => {
    const v = st.villages[f.village];
    if (args && args.kind !== undefined && !Object.hasOwn(CART.hours, args.kind))
      return `there is no cart ${args.kind}`;
    if (Projects.underWay(st, hh.id, 'cart')) return `the household has a cart under way`;
    return v.wood.length ? null : `${v.name} has no wood to fell its timber in`;
  },
  begin: (st: State, hh: Household, f: Farmstead, args) => {
    const kind = kindOf(st, hh, args);
    hh.cartMiss = 0;
    return {
      cart: kind,
      steps: [{ kind: 'cart', place: f.house, hours: CART.hours[kind], wood: 0, timber: CART.timber[kind] }],
    };
  },
  look: {
    from: 3 * SEASON_DAYS,
    want: (st: State, hh: Household) => {
      const n = hh.cartMiss;
      hh.cartMiss = 0;
      return n >= CART.misses ? {} : null;
    },
  },
});
// The cart built: the household's.
function cartBuilt(st: State, j: Job, hh: Household, plan: ProjectPlan) {
  const f = st.farmsteads[hh.farmstead];
  if (plan.cart !== 'hand' && plan.cart !== 'ox') throw new Error(`cartBuilt: no cart kind ${plan.cart}`);
  hh.carts.push(newCart(st, plan.cart));
  log(st, `${f.name} has built ${plan.cart === 'ox' ? 'an ox cart' : 'a hand cart'}.`, {
    kind: 'cartBuilt',
    ...atFarm(f),
  });
}
// The carts a scenario's households start with: an ox cart where there is a team to draw it, and a hand cart on every farm that has
// stood for years (not the founders', who land with what they carry).
function seedCarts(st: State, standing: boolean) {
  if (!st.liveHouseholds) throw new Error('seedCarts: st.liveHouseholds is not set');
  for (const id of st.liveHouseholds) {
    const hh = st.households[id];
    const [s0, s1] = STRUCTURE.seed,
      aged = (k: number) => s0 + (s1 - s0) * tileRand(hh.id, 0x2137 + k)(); // of an age of its own, no draw (VB-2137)
    if (standing) hh.carts.push(newCart(st, 'hand', aged(1)));
    if (hasTeam(st, hh)) hh.carts.push(newCart(st, 'ox', aged(2)));
  }
}
// loads: the back loads a pawn brings home (firewood: one for each trip's cutting stacked on its cart).
const loads = (a: Agent | null) => Math.max(1, Math.round((a ? Hand.held(a) : 0) / TRAVEL.load));
// ---- the job kinds (sim/kinds registers them) ----
const atHouse = (st: State, a: Agent, j: Job) => [
  st.w.hx[j.farm.house] + 6 + a.ox * 0.3,
  st.w.hy[j.farm.house] + 4 + a.oy * 0.2,
];
const worst = (st: State, hh: Household) =>
  hh.carts.filter((c) => !out(st, c)).sort((a, b) => a.cond - b.cond)[0] || null;
const KINDS: Record<string, JobKind> = {
  // A cart left standing on the road (VB-649): a goal of the household's while one stands (sim/lying BRING, VB-1814), its lying carts
  // the stray method's. A hand walks to it, takes it up with the team and leads both home; it is free (and the team) once at the house.
  leftCart: kind({
    words: {
      verb: 'Taking up the cart',
      go: 'Going for a cart left standing',
      name: 'Fetch a cart left standing',
      label: 'Cart',
    },
    where: {
      at: ['road'],
      needs: [],
      gives: ['cart'],
    },
    work: {
      hours: 0.5,
      type: 'upkeep',
      hands: 1,
    },
    value: {
      urgency: (st: State, j, c, U) => U.haul,
    },
  }),
  cart: kind({
    words: {
      verb: 'Building a cart',
      go: 'Going to build the cart',
      name: 'Build a cart',
      label: 'Cart',
    },
    where: {
      at: ['farm'],
      needs: ['timber'],
      gives: ['cart'],
      anim: 'mallet',
      spot: atHouse,
    },
    work: {
      hours: CART.hours.hand,
      hands: 2,
      type: 'wood',
      craft: 'building', // VB-360
      project: true,
    },
    ends: {
      done: (st: State, j, hh: Household) => Projects.stepEnds(st, j, hh, cartBuilt),
    },
  }),
  mendcart: kind({
    words: {
      verb: 'Mending the cart',
      go: 'Going to mend the cart',
      name: 'Mend the cart',
      label: 'Cart',
    },
    where: {
      at: ['farm'],
      needs: ['cart'],
      gives: ['cart'],
      anim: 'mallet',
      spot: atHouse,
    },
    work: {
      hours: CART.mendHours,
      hands: 1,
      type: 'upkeep',
    },
    find: {
      available: (st: State, hh: Household, f: Farmstead, c, post) => {
        const w = f.household === hh.id ? worst(st, hh) : null;
        if (w && w.cond < CART.mendAt) post(`mendcart:f${f.id}`, f.house, { farm: f });
      },
    },
    value: {
      urgency: (st: State, j, c, U) => U.repair,
    },
    ends: {
      done: (st: State, j, hh: Household) => {
        const w = worst(st, hh),
          i = w ? hh.carts.indexOf(w) : -1,
          c = hh.carts[i];
        if (c && c.cond < CART.mendAt) keepCart(st, c, 1);
      },
    },
  }),
};
M_sim_methods.bring(KINDS.leftCart, 'leftCart', {
  look: 'sack',
  words: 'Leading the cart and its team home',
  deliver: (st: State, j, hh: Household) => fetched(st, hh, j.cart.kind, j.cart.built),
});
// Pawn `id` takes up a cart of household hh standing at `tile` for its goal there (VB-993: its hand released at the work; VB-1814: the
// goal's next hand, not a fetch home): out with it, its lying cart gone; its capacity, 0 when none stands there. A cart stands where its
// lying cart lies: one whose lying cart a hand has taken up is led away, though it is free (c.at cleared) only once home (VB-1814 review).
function takeUp(st: State, hh: Household, id: number, tile: number) {
  const l = Lying.pileAt(st, tile, 'leftCart', { type: 'household', id: hh.id }),
    w = l && l.of.cart;
  // a cart named by its kind alone (a job's, lay's string) matches no cart of the household's, as its kind and built read as nothing
  if (!w || typeof w === 'string') return 0;
  const c = hh.carts.find((q) => q.at && lyingIs(w, q));
  if (!c) return 0;
  Lying.take(st, l.id, 1);
  delete c.at;
  c.by = id;
  return c.kind === 'ox' ? TRAVEL.cart : TRAVEL.hand;
}
jobs('sim/carts', KINDS, { leftCart: 630, cart: 640, mendcart: [650, ['farmAfterPlans', 180]] });
export {
  loadsOf,
  loadsFor,
  cartOut,
  KINDS,
  CART,
  bestCart,
  takeUp,
  loads,
  take,
  lend,
  unlend,
  holds,
  leave,
  carting,
  cartingRate,
  pace,
  home,
  missed,
  oxOut,
  out,
  cartOf,
  seedCarts,
};

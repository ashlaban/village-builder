// @sys sim/doing [agency]: the game's view for sim/methods (VB-1775): the readers `next` asks of the world (where a pawn stands, what it carries,
import type { State, Household, Job, Agent, LyingOf, LyingLoad } from '../types.ts';
import * as VB from '../vb.ts';
import { TRAVEL } from './rules.ts';
import type { Goal, Leg } from './methods.ts';
import * as Methods from './methods.ts';
import { emit } from './events.ts';
import * as Hand from './hand.ts';
import * as Lying from './lying.ts';
import * as Stores from './stores.ts';
import * as Goods from './goods.ts';
import * as Carts from './carts.ts';
import { KINDS } from './kinds.ts';
import { afterLoad } from './registry.ts';
import { tileHere } from './pose.ts';
import { teamFree, retune } from './work.ts';
import { toRef } from './party.ts';
// The data of the events this module emits (sim/events), declared beside their emits (a field's type is the subscribers' contract).
declare module './events.ts' {
  interface EventData {
    timberHome: { household: number; tile: number; loads: number };
    yielded: { pawn: number; kind: string; farm: number | null; good: string | null; n: number };
  }
}
// the cart it holds, the piles with title of sim/lying, a household's store), a task's goal read from its job, and the effects of the
// steps that move goods (a cart taken, a load taken up from a pile, set down in its owner's store or where the pawn stands, a work leg's
// effect). Walking and the work legs, and the one switch between a kind with methods and one on its phases, are sim/agents'.

// The goods a method carries: the kind its piles lie as (sim/lying), its store, and the store's units a load of TRAVEL.load holds. A load
// in hand (sim/hand) is its task's owner's, in TRAVEL's units; what it is drawn as, the haul leg's words and its delivery
// are said by the method that carries it (sim/methods: its haul and unload steps, VB-1820). A good not named here is a trip's (sim/methods
// trip, VB-1749): named for its kind, it lies as that kind, is carried in the kind's units (sim/hand, as its `make` gives it), taken up
// whole as far as its weight goes, and set down in the store by the kind's delivery (its method's `deliver`), reading the task, or
// the pile's record it was taken from. A good with a `kind` is set down by that kind's delivery, not into a store:
// the building's timber (VB-1812), carried to its site and lying as `timber` when its carrier is cut.
// The goods left lying with no goal of their own (sim/lying BRING, VB-1814) and the hay are taken up a load at a time (`loads`: the
// cart's or the back's, hay by the rule of every load of hay), not whole as a trip's pile.
// A good's record: the kind its piles lie as; a store's key and its units per load (timber); the kind that sets it down, or a trip's.
type GoodSpec = {
  lying: string;
  store?: 'timber';
  per?: (st: State) => number;
  kind?: string;
  trip?: boolean;
  loads?: boolean;
  hay?: boolean;
};
const GOODS: Record<string, GoodSpec> = {
  timber: { lying: 'wood', store: 'timber', per: (st: State) => st.ECON.woodPerTrip },
  sitetimber: { lying: 'timber', kind: 'timber' },
  leftTimber: { lying: 'leftTimber', kind: 'leftTimber', loads: true },
  leftGrain: { lying: 'leftGrain', kind: 'leftGrain', loads: true },
  leftCart: { lying: 'leftCart', kind: 'leftCart', loads: true },
  leftGoods: { lying: 'leftGoods', kind: 'leftGoods' }, // in the good's own units, taken up whole
  hay: { lying: 'hay', kind: 'hay', loads: true, hay: true },
};
// A good named by what it is is a trip's pile by default (VB-1813: stone, fish, game, not the kind that made it): `trip`, set down and
// delivered by the kind of the task that carries it
const goodOf = (good: string): GoodSpec => GOODS[good] || { lying: good, trip: true };
// The good in the stores (sim/goods) of a trip's good that its methods name otherwise
const REAL: Record<string, string> = { wild: 'gathered', game: 'meat', wellstone: 'stone', churchstone: 'stone' };
const byKind = (good: string) => !!goodOf(good).trip || !!goodOf(good).kind;
const plans: ReturnType<typeof Methods.compile> = {};
afterLoad('sim/doing', 20, () => Object.assign(plans, Methods.compile(KINDS))); // once sim/kinds has joined the kinds
// A kind's plan, compiled on its first ask when the kind was added after load, or its record replaced (a test's kind, declared with its
// methods as a module's are; VB-1750): the plan is the record's, never a stale one of the same name
const planOf = (k: string) => {
  const K = KINDS[k];
  if (!K) return null;
  const P = plans[k];
  return P && P.kind === K ? P : Object.assign(plans, Methods.compile({ [k]: K }))[k];
};
// The good a load in hand for a task of kind k is: the one its methods take up (one a kind).
const loaded = (k: string) => {
  const P = planOf(k);
  return P && P.uses.length ? P.uses[0] : null;
};
// What kind k's methods say of a load of good (its first loaded good): {look, words, deliver}, or null (VB-1820).
const said = (k: string, good = loaded(k)) => {
  const P = planOf(k);
  return P && good !== null ? P.goods[good] || null : null;
};
// the load drawn and the haul leg's words of a load in hand for a task of kind k, or null
const lookOf = (k: string, good?: string | null) => (said(k, good) || {}).look ?? null;
const wordsOf = (k: string) => (said(k) || {}).words ?? null;
// where kind k's loads are set down (its method's first unload: 'store', a place of the kind's), or null for a kind that carries none
const carriesTo = (k: string) => {
  const P = KINDS[k] ? planOf(k) : null;
  return P ? P.to : null;
};
const hhOf = (st: State, owner: number | null | undefined): Household | null =>
  owner === null || owner === undefined ? null : st.households[owner];
const titled = (owner: number) => toRef('household', owner);
// A pile's title for a task: a village's task keeps its own (its timber, its well stone lie as the village's: title moves at once, design.md
// section 1), a household's, or one with no owner, the household's (VB-1812 revision)
const titleOf = (j: Job, owner: number) => (j && j.owner && j.owner.type !== 'household' ? j.owner : titled(owner));
// The goal of task j taken by pawn a: its kind, tile and owner (the household it is for: its own, or the pawn's for a village's).
const ownerOf = (st: State, j: Job, a: Agent) =>
  j.owner && j.owner.type === 'household' ? j.owner.id : a ? st.pawns[a.id].household : null;
const goalOf = (st: State, a: Agent, j: Job = a.job): Goal => ({
  kind: j.kind,
  at: j.site,
  owner: ownerOf(st, j, a),
  amount: 0,
  job: j,
});
const storeOf = (st: State, owner: number | null | undefined) => {
  const hh = hhOf(st, owner);
  return hh && !hh.dissolved && hh.farmstead !== null && st.farmsteads[hh.farmstead]
    ? st.farmsteads[hh.farmstead].house
    : null;
};
const cartHeld = (st: State, a: Agent) => {
  const hh = hhOf(st, st.pawns[a.id].household);
  return hh ? Carts.holds(st, hh, a.id) : 0;
};
// The loads (TRAVEL's units) the pawn takes up at once: its cart's, no more than its task still wants; else a back load.
function cap(st: State, a: Agent, good: string, l: LyingLoad | null = null) {
  const c = cartHeld(st, a),
    G = good ? goodOf(good) : null;
  if (G && G.loads) return G.hay ? Math.min(c || TRAVEL.load, TRAVEL.hayCart / TRAVEL.hay) : c || TRAVEL.load;
  if (G && (G.kind || G.trip)) {
    // a trip's pile, in the good's own units: whole, or as much of it as its weight lets the carrier bear (VB-684), a unit at least
    const id = (l && l.of.good) ?? REAL[good] ?? good;
    return Goods.GOODS.has(id) ? Math.max(1, Goods.bears(id, c || TRAVEL.load)) : Infinity;
  }
  if (!c || !a.job) return TRAVEL.load;
  const K = KINDS[a.job.kind];
  if (!K.need) return TRAVEL.load;
  return Math.max(TRAVEL.load, Math.min(c, K.need(st, a.job) * TRAVEL.load));
}
// a cart of the household not out, the ox cart only with its team free (sim/carts take)
const canTake = (st: State, hh: Household) => {
  const tf = teamFree(st, hh);
  return hh.carts.some((c) => !Carts.out(st, c) && (c.kind === 'hand' || tf));
};
// a cart of household hh standing at `tile`: its lying cart lies there (sim/carts takeUp; one a hand has taken up is led away)
const stands = (st: State, hh: Household, tile: number) => Lying.amountAt(st, tile, 'leftCart', titled(hh.id)) > 0;
const VIEW = {
  plans,
  // where the pawn stands: its tile (a spot never leaves its tile: the rule in world/grid)
  at: (st: State, a: Agent) => tileHere(st, a),
  hands: (st: State, a: Agent) => {
    const l = Hand.inHand(a);
    return l && a.job ? { good: l.good, n: l.n, owner: ownerOf(st, a.job, a) } : null;
  },
  held: (st: State, a: Agent) => (cartHeld(st, a) ? 'cart' : null),
  // a hand of the goal holds a load of it (sim/methods carry: the goal is not met while one is on its way)
  carrying: (st: State, g: Goal) => {
    const c = g.job.claims;
    for (let i = 0; i < c.length; i++) {
      const b = st.agents[c[i]];
      if (b && b.job === g.job && Hand.held(b) > 0) return true;
    }
    return false;
  },
  has: (st: State, a: Agent, thing: string | null) => thing === 'cart' && cartHeld(st, a) > 0,
  // one of the goal's owner's carts is free to fetch, for one of its own (a helper brings no cart of another household): at the house,
  // or standing at the goal's site, where a hand of it was released (VB-993; VB-1814: taken up by the goal's next hand)
  free: (st: State, g: Goal, a: Agent, thing: string | null) => {
    const hh = hhOf(st, g.owner);
    return (
      thing === 'cart' && !!hh && st.pawns[a.id].household === g.owner && (canTake(st, hh) || stands(st, hh, g.at))
    );
  },
  place: (st: State, g: Goal, a: Agent, name: string) => {
    if (name === 'cart') {
      // a cart standing at the goal's site first (VB-1814), else a cart not out at its house
      const hh = hhOf(st, g.owner);
      return hh && stands(st, hh, g.at) ? g.at : storeOf(st, g.owner);
    }
    const P = KINDS[g.kind].places;
    return P && P[name] ? P[name](st, g, VIEW) : null;
  },
  pile: (st: State, at: number, good: string, g: Goal) =>
    Lying.amountAt(st, at, goodOf(good).lying, titleOf(g.job, g.owner)),
  store: (st: State, owner: number | null, good: string) => {
    const hh = hhOf(st, owner),
      key = GOODS[good]?.store,
      n = hh && key ? Stores.heldOf(hh, key) : 0;
    return n > 1e-9 ? n : 0;
  },
  storeOf,
  cap: (st: State, a: Agent, good: string) => cap(st, a, good),
  stage: () => false,
  // a fetching held to one tile (sim/carryhome) finds its pile there or nowhere
  stray: (st: State, g: Goal, good: string, x: number, y: number) => {
    const title = titleOf(g.job, g.owner),
      kind = goodOf(good).lying,
      at = g.job.pile;
    if (at === undefined) return Lying.strayOf(st, title, kind, x, y);
    return Lying.strayAt(st, title, kind, at) ? at : null;
  },
};
VB.counter(
  'methodAsk',
  "A task's next leg read from the world, at each leg's end or cut (sim/methods next, through sim/doing; VB-1775)",
);
// The pawn's next leg toward its task (sim/methods next): a step, Methods.DONE, or {blocked}.
function ask(st: State, a: Agent, g: Goal = goalOf(st, a)) {
  VB.count.methodAsk++;
  if (!plans[g.kind]) planOf(g.kind);
  return Methods.next(st, g, a, VIEW);
}
// Where step s goes, or is done: a tile, or null (the cart's keeping place is its house).
const placeOf = (st: State, a: Agent, s: Leg, g: Goal = goalOf(st, a)) =>
  s.at === 'kept' ? storeOf(st, ownerOf(st, a.job, a)) : Methods.placeOf(st, s, g, a, VIEW);
// The cart fetched: the one standing where the pawn is (sim/carts takeUp, VB-1814), else one at the house (sim/carts take); its capacity,
// TRAVEL.load when none was free after all.
function takeCart(st: State, a: Agent) {
  const hh = hhOf(st, st.pawns[a.id].household);
  if (!hh) return TRAVEL.load;
  const cap = Carts.takeUp(st, hh, a.id, tileHere(st, a)) || Carts.take(st, hh, a.id, teamFree(st, hh));
  retune(st, hh); // the team is with the ox cart now, at no plough
  return cap;
}
// A cart left standing is taken up to be led home, or is home: the household's oxen are with it, or free of it.
const teamMoves = (st: State, good: string, owner: number | null) => {
  const hh = hhOf(st, owner);
  if (good === 'leftCart' && hh) retune(st, hh);
};
// A load taken up from the owner's pile where the pawn stands: what was taken.
function load(st: State, a: Agent, s: Leg, g: Goal = goalOf(st, a)) {
  if (s.good === undefined) throw new Error(`sim/doing: a load step of ${a.job.kind} names no good`);
  const more = wanted(st, a, g),
    G = goodOf(s.good),
    title = titleOf(g.job, g.owner),
    l = Lying.pileAt(st, VIEW.at(st, a), G.lying, title),
    of = l ? l.of : null,
    n = l ? Lying.takeAt(st, l.tile, G.lying, title, cap(st, a, s.good, l)) : 0;
  if (n > 0) {
    Hand.take(a, s.good, n, lookOf(a.job.kind, s.good), byKind(s.good) ? of : null);
    if (more) backLoad(st, a, g);
    teamMoves(st, s.good, g.owner);
  }
  return n;
}
// The task a trip's load is delivered for: the task, as the pile it was taken from recorded it (sim/lying fetchKind's reading).
const deliveredFor = (j: Job, of: LyingOf | null, kind: string) =>
  of ? { ...j, ...of, kind, site: of.src ?? j.site } : j.kind === kind ? j : { ...j, kind };
// The load in hand set down: in its owner's store (the store's units), or, its store gone or the pawn unable to walk on, as a pile with
// title where the pawn stands (at x, y).
function unload(st: State, a: Agent, s: Leg, x: number, y: number) {
  const l = Hand.inHand(a);
  if (!l) return;
  const { good, n, from } = l,
    G = goodOf(good),
    owner = ownerOf(st, a.job, a),
    at = VIEW.at(st, a);
  const drop = s === Methods.RULE.drop || storeOf(st, owner) === null;
  const K = KINDS[a.job.kind],
    S = said(a.job.kind, good);
  if (drop && S && S.setDown && at === a.job.site && S.setDown(st, a.job, a) !== false) {
    // set down at its site: back with the stooks or the cocks there (VB-1812; its load step's, VB-1821), unless they are no more
  } else if (drop && K.led) {
    // animals led, let go on the road (VB-1750 review, F1): they were never taken from the giver's herd (sim/exchange and sim/droving
    // move them at the door), so nothing lies, and the goal is unmet again: its next hand halters them anew
    a.job.made = Math.max(0, (a.job.made || 0) - 1);
  } else if (G.kind || G.trip) {
    // a trip's good: delivered by its kind, or set down where the pawn stands with what its delivery reads (sim/lying lay); a task's
    // owner kept (a village's timber is the village's, and lies as the village's), a pile's its title's
    // a good left lying with no goal of its own keeps its title (a village's grain to the village's store, VB-1814)
    const kind = G.kind || a.job.kind,
      j = {
        ...deliveredFor(a.job, from, kind),
        owner: K.strays ? titleOf(a.job, owner) : from || !a.job.owner ? titled(owner) : a.job.owner,
      };
    if (drop) Lying.lay(st, a, { ...j, owner: titleOf(a.job, owner) }, G.lying, at, x, y);
    else {
      const hh = hhOf(st, owner),
        D = said(kind, good)?.deliver; // its delivery: a trip's good has one
      if (D && !hh) throw new Error(`sim/doing: ${kind} is delivered to no household`);
      const got = D && hh ? D(st, j, hh, st.farmsteads[hh.farmstead], a) : undefined;
      teamMoves(st, good, owner);
      // the played pawn's sheet tells what the trip brought (sim/player, VB-1118), as sim/agents' deposit does
      if (st.player && st.player.pawn === a.id)
        emit(st, 'yielded', {
          pawn: a.id,
          kind,
          farm: a.job.farm ?? null,
          good: lookOf(a.job.kind, good),
          n: typeof got === 'number' ? got : n,
        });
    }
  } else if (drop) Lying.put(st, G.lying, n, at, titleOf(a.job, owner), { x, y, of: { src: at } });
  else {
    const hh = hhOf(st, owner);
    if (!hh || !G.store || !G.per) throw new Error(`sim/doing: ${good} has no store to be set down in`);
    Stores.put(st, hh, G.store, (n / TRAVEL.load) * G.per(st), 'felling');
    emit(st, 'timberHome', { household: owner, tile: a.job.site, loads: n / TRAVEL.load }); // in loads, not rounded
  }
  Hand.empty(a);
}
// The work leg of step s is done, at the tile where the pawn stands: its kind's effect (KINDS[kind].ops).
function work(st: State, a: Agent, s: Leg) {
  const j = a.job,
    g = goalOf(st, a),
    more = wanted(st, a, g),
    ops = KINDS[j.kind].ops;
  if (!ops || s.op === undefined) throw new Error(`sim/doing: ${j.kind} has no work leg op`);
  ops[s.op].run(st, j, g, VIEW.at(st, a), a, cartHeld(st, a) || TRAVEL.load);
  if (more) backLoad(st, a, g);
}
// A load that goes home on a cart (its cart's step says `miss`: sheaves, hay, timber), made or taken up on the back by a hand of its
// owner with no cart in hand while more waited (the kind's cartPays, read before): a miss the head counts (sim/carts missed; VB-1810).
// Whether a cart was wanted: the hand of the owner holds none and one pays.
function wanted(st: State, a: Agent, g: Goal) {
  const K = KINDS[a.job.kind];
  if (!Methods.says(K, 'miss') || !K.can || !K.can.cartPays || Hand.held(a) > 0) return false;
  return (
    st.pawns[a.id].household === g.owner && !!hhOf(st, g.owner) && !cartHeld(st, a) && !!K.can.cartPays(st, g, a, VIEW)
  );
}
const backLoad = (st: State, a: Agent, g: Goal) => {
  if (!Hand.held(a)) return;
  const hh = hhOf(st, g.owner);
  if (!hh) throw new Error(`sim/doing: a load missed by no household`);
  Carts.missed(st, hh);
};
// a work leg's hours: its op's, else the task's (a trip's hours as it was posted), else its kind's
const hoursOf = (j: Job, s: Leg) => {
  const K = KINDS[j.kind],
    ops = K.ops;
  if (!ops || s.op === undefined) throw new Error(`sim/doing: ${j.kind} has no work leg op`);
  return ops[s.op].hours ?? j.hours ?? K.hours;
};
export {
  VIEW,
  GOODS,
  planOf,
  said,
  loaded,
  lookOf,
  wordsOf,
  carriesTo,
  goalOf,
  ask,
  placeOf,
  takeCart,
  load,
  unload,
  work,
  hoursOf,
};

// @sys sim/agents [agency]: what a pawn does with its legs: a task's next leg read from the world (set out, arrive, a load home, done, released;
import type { Household, State, Agent, Farmstead, Job } from '../types.ts';
import type { Cal } from './rules.ts';
import * as VB from '../vb.ts';
import { cal, DAY, TICKS, WORK } from './rules.ts';
import * as Methods from './methods.ts';
import { spotOn } from '../world/grid.ts';
import { on, emit } from './events.ts';
import { register, issue } from './commands.ts';
import { islandOf, canCross, overHours } from './sea.ts';
import type { Over } from './sea.ts';
import * as M_sim_routes from './routes.ts';
import { soak } from './hunger.ts';
import { notLivingWhy, commanded, fullName } from './records.ts';
import * as Skills from './skills.ts';
import { workedTogether } from './relations.ts';
import { driveHome, homeBound, herdsOwed, leaveHerds } from './grazing.ts';
import * as Hand from './hand.ts';
import * as Lying from './lying.ts';
import * as M_sim_ironwork from './ironwork.ts';
import { workTick } from './progress.ts';
import { SETOUT, setOutStep } from './plandays.ts';
import * as Carts from './carts.ts';
import { isOpen, KINDS, carriedOn, wholeTrip } from './kinds.ts';
import type { JobKind } from './kinds.ts';
import * as Days from './days.ts';
import { eligible } from './eligibility.ts';
import {
  unbound,
  atWork,
  tileAt,
  tileHere,
  endTile,
  placeOf,
  travelling,
  stayOf,
  stayIn,
  fetched,
  bed,
  boatOf,
  bringsOf,
} from './pose.ts';
import {
  legsOf,
  setOutOver,
  waitLeg,
  roadWait,
  unleg,
  halt,
  begin,
  repace,
  setOut,
  sideTo,
  putAt,
  workAt,
  walked,
  dueLegs,
  restamp,
} from './legs.ts';
import { settle, rerate, retune, dequeue, teamKind, ownerKey, withOxen, dueWork } from './work.ts';
import * as Doing from './doing.ts';
import { assign, inHand, holds } from './assignments.ts';
// The data of the events this module emits (sim/events), declared beside their emits (a field's type is the subscribers' contract).
declare module './events.ts' {
  interface EventData {
    atBed: Agent;
    homeToPack: Agent;
    leaves: { a: Agent; to: number | null }; // a pawn at an occasion is sent elsewhere: the tile, or null (home, or to work)
    legDue: Agent;
    legEnd: Agent;
    noWayOn: Agent; // a journey's leg finds no route to where it goes: its pawn rests on the road
    moveOn: Agent;
    stillAway: Agent;
  }
}
// The agent fields this module owns, declared beside their code (the shared record is src/types.ts's Agent; TypeScript merges them).
declare module '../types.ts' {
  interface Agent {
    journey: string | null;
    job: any;
    inside: boolean;
    idleUntil: number;
    opener?: string;
    pace?: number;
    errand?: boolean;
    homeward?: boolean;
    calledTo?: any;
    sentHome?: boolean;
  }
}
// no phases, VB-1751), home placement, talks, death, a journey's walking, the step that takes the legs and tasks due, and the verbs;
// its legs are sim/legs', its work sim/work's (VB-422)

const { DONE } = Methods;

// The household of pawn a, which every pawn with a home has: read where it is known to have one.
function homeOf(st: State, a: Agent): Household {
  const hid = st.pawns[a.id].household;
  if (hid === null) throw new Error(`pawn ${a.id} has no household`);
  return st.households[hid];
}
// the spot by the door of the house on tile `house`, where pawn a would stand
const doorSpot = (st: State, a: Agent, house: number) => spotOn('door', st.w, a, house);
// By the door of pawn a's household's house, wherever it sleeps: where an indoor task is done, and a load for the door is brought.
const homeSpot = (st: State, a: Agent) => doorSpot(st, a, st.farmsteads[homeOf(st, a).farmstead].house);
// Where pawn a lies down: by the door of its bed (VB-783: its household's house, unless it is away).
const bedSpot = (st: State, a: Agent) => doorSpot(st, a, bed(st, a));
// @state agent.journey, inside, idleUntil: described with st.agents[] (sim/scenarios); written here
// @state agent.homeward: true while the pawn walks home to its bed (goHome) until it is in or bound elsewhere, else absent; written here
//   only; plain data, saved. agent.journey: 'walk' while a journey's pawn walks a leg, 'rest' before its first leg and between legs, when
//   it rests on the road and keeps its route (a.path, a.seg); null on no journey (sim/journeys, VB-287); written here only, saved.
// The pawn is bound for nothing (sim/pose unbound): no walk home, no journey.
const unbind = (a: Agent) => {
  a.journey = null;
  a.homeward = undefined;
};
function placeAtHome(st: State, a: Agent) {
  unleg(st, a);
  const [x, y] = bedSpot(st, a);
  putAt(st, a, x, y);
  a.inside = true;
  halt(st, a); // with no leg, its route is dropped
  unbind(a);
  M_sim_ironwork.homePole(st, a); // a fence pole carried out and not used goes back in the store (VB-121)
  a.job = null;
  Hand.empty(a);
}
// Dawn repositions an indoor pawn without clearing its movement or work state; one indoors at another house (moved at night, or waiting
// there for its journey's first leg; VB-287) stays where it is, and walks when its day starts.
function placeByDoor(st: State, a: Agent) {
  const [x, y] = bedSpot(st, a);
  if (travelling(a) || Math.hypot(a.x - x, a.y - y) > st.w.R) return;
  putAt(st, a, x, y);
}
// The pawn looks for nothing to do until game time `until`: a free pawn's wait is told again; one walking waits from its arrival.
function idle(st: State, a: Agent, until: number) {
  a.idleUntil = until;
  if (!a.path && unbound(a)) waitLeg(st, a);
}
// A talk stops only an idle pawn outdoors, not one on its way to an occasion (VB-126), and never shortens an existing pause: its walk is
// cut where it has come to, and it waits. Not a walk on an errand (VB-228; Kim, 18 Nov): an idle walk is a stroll towards company, so
// the talk is where it was going, and a walk let go of has nowhere left to go; a walk to a place the pawn chose is not broken off.
// @state agent.errand: true from the verb `walkTo` to a place (not a stroll, `near`) until the pawn's next walk or its release, else
//   absent: the walk is to somewhere of its own choosing. Written here only (walkTo, release); plain data, saved.
function haltForTalk(st: State, g: Agent, until: number) {
  if (g.path && g.errand) return;
  if (!g.inside && !g.job && unbound(g) && g.occasion === null) {
    if (g.path) halt(st, g);
    g.idleUntil = Math.max(g.idleUntil, until);
    waitLeg(st, g);
  }
}
function stillAtDeath(st: State, a: Agent) {
  a.moving = undefined;
  if (a.away !== undefined) emit(st, 'stillAway', a); // a pawn who dies away dies there (VB-287); a gift still to fetch stays where it lies
  release(st, a);
  halt(st, a); // where its walk had come to; its route dropped
  a.inside = true;
  unleg(st, a);
  const p = st.pawns[a.id];
  if (p.household !== null) driveHome(st, st.households[p.household], a.id); // its herds are left by the farm
  leaveHerds(st, a.id);
}
// The pawn walks to (x, y) in `tile`, outdoors, by the cheapest route (sim/legs setOut); `near`, an idle stroll to a neighbouring tile;
// `errand`: the verb's walk to a place.
// Whether the pawn has no way by land to tile `tile` (VB-329; the cache is asked, so a known pair costs a lookup): a stroll to a
// neighbouring tile is not asked.
// `keep`: the act itself, which keeps the route found in the cache; a verb's check does not (it changes no state).
function noWay(st: State, a: Agent, tile: number, near?: boolean, keep?: boolean) {
  const from = tileAt(st, a.x, a.y),
    R = M_sim_routes;
  if (near && from >= 0 && sideTo(st.w, from, tile) >= 0) return false;
  return from >= 0 && from !== tile && !(keep ? R.hasRoute(st, from, tile) : R.canWalk(st, from, tile));
}
function walkTo(st: State, a: Agent, tile: number, x: number, y: number, near?: boolean, errand?: boolean) {
  if (noWay(st, a, tile, near, true)) {
    // no route: the pawn stays where it is, idle, and the walk is counted (never a fallback's straight line over the sea)
    M_sim_routes.refused(st);
    halt(st, a);
    return;
  }
  if (errand) a.errand = true;
  else a.errand = undefined;
  a.inside = false;
  setOut(st, a, tile, x, y, near);
}
// Where on the site a pawn stands to do the job: as its kind says, else the middle of the tile.
const workSpot = (st: State, a: Agent, j: Job) => {
  const spot = KINDS[j.kind].spot;
  return spot ? spot(st, a, j) : [st.w.hx[j.site], st.w.hy[j.site]];
};
// The pawn joins the job's workers (j.claims) and sets out for it.
function start(st: State, a: Agent, j: Job) {
  settle(st, j);
  j.claims.push(a.id);
  a.job = j;
  a.homeward = undefined; // a task begun is no walk home
  // a task begun ends the pawn's wait (a pastime, an idle pause): a head's call to one at its own time would otherwise leave the wait
  // standing, and the pawn, its task done, waited it out against the rest of its day (founders seed 7, winter day 5: 2.5 h)
  if (a.idleUntil > st.t) a.idleUntil = st.t;
  assign(a);
  rerate(st, j);
  const setOut = Methods.says(KINDS[j.kind], 'setOut'); // its method's (VB-1821)
  if (setOut) setOut(st, a, j); // what it sets out with (a fence pole, the herd), not a load in hand
  onward(st, a); // its first leg read from the world (VB-1775; VB-1750: every kind a goal with methods)
}
function dropJob(st: State, j: Job) {
  dequeue(st, j);
  if (st.jobs.get(j.key) === j) st.jobs.delete(j.key);
  const s = j.owner && st.jobsBy.get(ownerKey(j.owner));
  if (s) s.delete(j);
  if (teamKind(j) && st.households[j.owner.id]) retune(st, st.households[j.owner.id]); // the ox team goes to the next task
}
// The cart pawn `a` has out stands at (at, x, y), with a lying `leftCart` for its household's hands to fetch (VB-649).
function standCart(st: State, a: Agent, at: number, x: number, y: number) {
  const hid = st.pawns[a.id].household,
    hh = hid !== null ? st.households[hid] : null,
    cart = hh && Carts.leave(st, hh, a.id, { tile: at, x, y });
  if (cart)
    Lying.leave(
      st,
      'leftCart',
      1,
      at,
      { type: 'household', id: hh.id },
      { x, y, of: { cart: { kind: cart.kind, built: cart.built } } },
    );
}
// The pawn leaves its job, which keeps its progress for whoever takes it up. `homeward`: it is let go to go home (the working day's end):
// a trip whose yield accrues, cut at its work, carries what it has home instead (tripHome), and the pawn keeps its task until it is in.
function release(st: State, a: Agent, homeward = false) {
  if (homeward && atWork(a) && KINDS[a.job.kind].accrues && tripHome(st, a)) return;
  // A load on its way home is not brought in from the road: a hand that can walk on is not released until it has (VB-581: `moved`
  // waits for the delivery, and the planner, the occasions, the orders and the working day's end find it on its way home and leave it).
  // One released here puts the load down where it stands: in its own field or meadow it goes back with the stooks or the mown hay;
  // elsewhere (its death on the road, its household dissolving) it lies there for the task's owner to fetch (VB-611, sim/lying). A task
  // that has no more loads to give is done with.
  let laid = null;
  if (Hand.held(a) > 0 && a.job) {
    const [x, y] = placeOf(st, a),
      at = tileAt(st, x, y);
    // a pile with title where it stands (VB-1775: it cannot walk on), or at its site back where its method took it up (VB-1821)
    Doing.unload(st, a, Methods.RULE.drop, x, y);
    standCart(st, a, at, x, y); // its cart stands where it was until a hand fetches it (VB-649)
    laid = a.job;
  }
  // a pawn released at its work (dung carted, firewood cut beside the cart) leaves the cart there too, away from the farm (VB-993)
  const hid = st.pawns[a.id].household;
  if (!laid && a.job && hid !== null) {
    const [x, y] = placeOf(st, a),
      at = tileAt(st, x, y),
      hh = st.households[hid];
    if (hh.farmstead !== null && at !== st.farmsteads[hh.farmstead].house) standCart(st, a, at, x, y);
  }
  const left = a.job;
  if (left) settle(st, left);
  if (left && atWork(a) && KINDS[left.kind].accrues) cutTrip(st, a, left);
  if (left) {
    const c = left.claims,
      i = c.indexOf(a.id);
    if (i >= 0) c.splice(i, 1);
    a.job = null;
  }
  a.errand = undefined;
  a.sentHome = undefined;
  a.calledTo = undefined;
  unbind(a);
  if (left) rerate(st, left); // a hand gone: the end is told again; the goal stays posted while it is wanted (VB-1812)
  a.basis = null;
  Hand.empty(a); // wood cut and stacked, not yet on its way, is left
  if (hid !== null) {
    Carts.leave(st, st.households[hid], a.id); // and its cart is free
    retune(st, st.households[hid]);
  }
  if (!a.path) waitLeg(st, a);
  else repace(st, a); // a walk goes on, at the pace of what it now carries
}
// A trip whose yield accrues with the work, cut at its work by the end of the working day (VB-1748; design.md section 7, A trip's yield
// accrues with the work): what its hours so far have yielded is made, and the pawn carries it home as at the work's end; nothing made
// (a hunt with no kill), the hours are spent, and the pawn is let go. Whether it went home with a load.
function tripHome(st: State, a: Agent) {
  const j = a.job,
    K = KINDS[j.kind];
  settle(st, j);
  const frac = Math.min(1, (j.done || 0) / (j.hours ?? K.hours));
  if (!(frac > 0)) return false;
  const n = made(st, a, j, frac);
  j.done = 0;
  if (!(n > 0)) {
    return false; // nothing made: the trip is not done, and the next hand takes it from none (VB-1749 review, F1)
  }
  j.made = (j.made || 0) + 1; // a trip's goal is its work done, a load made (sim/methods trip, VB-1749)
  freeHands(st, j, a.id);
  a.inside = false;
  unleg(st, a); // the work leg is over: its load in hand goes home by the methods (the rule for a load in hand)
  rerate(st, j);
  onward(st, a);
  return true;
}
// What `frac` of a trip of task j whose yield accrues (KINDS accrues) has yielded, made and in pawn a's hand: how much.
function made(st: State, a: Agent, j: Job, frac: number) {
  const K = KINDS[j.kind],
    good = Doing.loaded(j.kind);
  if (!K.make || good === null) throw new Error('a kind whose yield accrues makes it');
  return Hand.take(a, good, K.make(st, a, j, frac, workFor(st, a, j)), Doing.lookOf(j.kind));
}
// A trip whose yield accrues with the work (fishing, hunting, gathering; design.md section 7, The good is made where the work is done)
// cut at its work otherwise (a death, a call): what its hours so far have yielded is made, and lies where the pawn stands as a pile
// of the task's owner, fetched home by its fetch kind (sim/lying); the hours are the yield's, so the task begins again from none. Only
// the hours not yet worked are lost (VB-1748).
function cutTrip(st: State, a: Agent, j: Job) {
  const K = KINDS[j.kind],
    frac = Math.min(1, (j.done || 0) / (j.hours ?? K.hours));
  if (!(frac > 0)) return;
  if (made(st, a, j, frac) > 0) {
    const [x, y] = placeOf(st, a);
    // a goal's pile lies at its site, where its method looks for it (sim/doing's view: a spot by the water counts as the site)
    const P = Doing.planOf(j.kind); // a goal's kind has its plan
    if (P) Lying.lay(st, a, j, P.uses[0], Doing.VIEW.at(st, a), x, y);
  }
  Hand.empty(a);
  j.done = 0;
}
// The work is done: everyone working the job but the one who finished it stops, and looks for other work. (Over a copy: letting go takes
// the pawn out of j.claims, which skipped the next worker; VB-136.)
function freeHands(st: State, j: Job, finisher: number) {
  settle(st, j);
  const carts = new Set<Household>(); // the households of those who had a cart out: it is free as they stop
  for (const id of [...j.claims]) {
    if (id === finisher) continue;
    const b = st.agents[id];
    if (Hand.held(b) > 0) continue; // a load on the road stays the job's (VB-335)
    if (b.path) halt(st, b); // it stands where its walk had come to
    const hid = st.pawns[id].household;
    if (hid !== null && Carts.cartOf(st, st.households[hid], id)) carts.add(st.households[hid]);
    b.job = null;
    unbind(b);
    b.inside = false;
    waitLeg(st, b); // it looks for work at once
  }
  j.claims = j.claims.filter((id: number) => id === finisher || Hand.held(st.agents[id]) > 0);
  rerate(st, j);
  for (const hh of carts) retune(st, hh);
}
// The carrier a of a task that ends puts its load down where it stands, and stops there or makes the move it was told of on the road.
function putDownLoad(st: State, a: Agent) {
  release(st, a);
  if (a.moving)
    emit(st, 'moveOn', a); // sim/journeys' moved
  else standStill(st, a);
}
// Household hh is going (sim/heirs' extinct): the jobs it posted and those on its farm f go, and those working them stop, as freeHands
// stops them (a neighbour helping, VB-106, would finish a job of no household); a load on its way home, its own people's or a helper's,
// is put down first where its carrier stands (release), for the task's owner to fetch (VB-611; one of the household going rots at the frost).
function stopWorkFor(st: State, hh: Household, f: Farmstead) {
  const jobs = new Set(st.jobsBy.get(`household:${hh.id}`));
  for (const j of st.jobs.values()) if (j.farm === f) jobs.add(j);
  const carriers = new Set(hh.members);
  for (const j of jobs) for (const id of j.claims) carriers.add(id);
  for (const id of carriers) {
    const a = st.agents[id];
    if (!a || !(Hand.held(a) > 0) || !a.job || !st.pawns[id].alive) continue;
    putDownLoad(st, a);
  }
  for (const j of jobs) {
    freeHands(st, j, -1);
    dropJob(st, j);
  }
}
// The household a job is done for: the job's own, or the pawn's for a village's job (a helper works for another household, VB-106).
const workFor = (st: State, a: Agent, j: Job) =>
  st.households[j.owner && j.owner.type === 'household' ? j.owner.id : st.pawns[a.id].household];
// The work is done: those who finished it together know each other better (sim/relations); the job does what its kind says (sim/kinds:
// a plot's step finished through its kind's, sim/expansion plotted, VB-1821), for the household it was done for.
function complete(st: State, a: Agent) {
  const j = a.job,
    hh = workFor(st, a, j),
    K = KINDS[j.kind];
  if (j.claims.length > 1) workedTogether(st, j.claims);
  freeHands(st, j, a.id);
  if (K.done) K.done(st, j, hh, cal(st.t), a.id); // a.id: who finished it (a made piece's grade is its maker's, VB-761)
  if (st.player && st.player.pawn === a.id)
    emit(st, 'yielded', { pawn: a.id, kind: j.kind, farm: j.farm ?? null, good: null, n: 0 });
  dropJob(st, j);
}
const wantsWork = (st: State, a: Agent, c: Cal) =>
  !a.path && unbound(a) && c.hour >= WORK[0] && c.hour < WORK[1] && a.idleUntil <= st.t;
// A walk has ended where it was going (walkEnd): what the pawn went for begins. One left with nothing in hand waits, and looks for work
// at the next step.
function arrived(st: State, a: Agent) {
  if (a.job) {
    onward(st, a); // the next leg read from the world (VB-1775)
    const h = cal(st.t).hour;
    if ((h >= WORK[1] || h < WORK[0]) && !a.job && !a.path && !a.inside && unbound(a) && a.away === undefined)
      goHome(st, a);
  } else if (a.homeward && a.away === undefined && herdsOwed(st, a.id)) {
    // at the farm it tended the animals for: they are there, and the milk; past its hours it goes on home
    driveHome(st, herdsOwed(st, a.id)!, a.id, true);
    unbind(a);
    const h = cal(st.t).hour;
    if (h >= WORK[1] || h < WORK[0] || dayGiven(st, a)) goHome(st, a);
  } else if (a.homeward) {
    a.inside = true;
    unbind(a);
    if (a.away === undefined) {
      driveHome(st, homeOf(st, a), a.id, true); // the herds it brought home are by the farm (VB-136)
      if (a.packing) emit(st, 'homeToPack', a); // home to pack for a stay (sim/journeys, VB-1175)
    } else emit(st, 'atBed', a); // at the bed of its stay, or home from it (sim/journeys)
  } else if (a.journey === 'walk') emit(st, 'legEnd', a); // a journey's leg has arrived (sim/journeys)
  if (!a.leg && !a.path && unbound(a) && st.pawns[a.id].alive) waitLeg(st, a, st.tick + 1);
}
// The way of a pawn who lodges over the sea (its stay's boat) to its bed on the other island: null when there is no sea between, or the
// ice bears it over; 'waits' while the sea is shut, or the day too far gone to be over it by the end of work.
function overToBed(st: State, a: Agent, to: number): Over | 'waits' | null {
  const s = boatOf(st, a.id),
    at = tileAt(st, a.x, a.y);
  if (!s || islandOf(st.w, at) === islandOf(st.w, to) || M_sim_routes.canWalk(st, at, to)) return null;
  const over = canCross(st, s, at, to),
    h = st.t % DAY;
  return over && h >= WORK[0] && h + overHours(st, over) <= WORK[1] ? over : 'waits';
}
// Home; by the farm whose herds or milk it has with it, when those are another's (sim/grazing).
function goHome(st: State, a: Agent) {
  const other = a.away === undefined ? herdsOwed(st, a.id) : null;
  if (other) {
    const house = st.farmsteads[other.farmstead].house,
      [hx, hy] = doorSpot(st, a, house);
    walkTo(st, a, house, hx, hy);
    if (a.path) {
      a.homeward = true;
      return;
    }
    leaveHerds(st, a.id); // no way there
  }
  const to = bed(st, a),
    [x, y] = doorSpot(st, a, to),
    over = overToBed(st, a, to);
  if (over === 'waits') {
    if (a.path) halt(st, a);
    return;
  }
  if (over) {
    a.errand = undefined;
    a.inside = false;
    setOutOver(st, a, over, to, x, y);
    a.homeward = true;
    return;
  }
  wadeTo(st, a, to, x, y); // cut off by the thaw, it wades (Kim, 12 Dec 2026)
  if (a.path) a.homeward = true; // with no way home it stays where it is, idle (VB-329)
}
// Pawn a walks to (x, y) in tile `to`, wading where no dry way leads there: it then comes there cold in the cold seasons. The wading route
// is this walk's alone: the next to ask finds no way by land, and is soaked in its turn.
function wadeTo(st: State, a: Agent, to: number, x: number, y: number) {
  const from = tileAt(st, a.x, a.y),
    wet = M_sim_routes.wadeHome(st, from, to);
  walkTo(st, a, to, x, y);
  if (!wet) return;
  M_sim_routes.forgetWade(st, from, to);
  if (a.path) soak(st, st.pawns[a.id]);
}
// A work leg is done: its effect where the pawn stands, if it is still the step the world asks for, and on (VB-1775, VB-1750).
function ended(st: State, a: Agent) {
  const j = a.job,
    K = KINDS[j.kind];
  const s = Doing.ask(st, a),
    work = s !== DONE && !s.blocked && s.prim === 'work',
    ends = work && s.op !== undefined && !!K.ops?.[s.op].ends;
  if (work) {
    Doing.work(st, a, s);
    if (ends) {
      complete(st, a); // the work's end is the kind's (its `done`, a plot's step finished; VB-1750)
      // a completion that moved its pawn (a farm restored: it founds a household there) released it and set it out
      if (a.job !== j) return;
    }
  }
  settle(st, j);
  if (!ends) j.done = 0; // a task ended keeps its hours done as it is taken down
  if (atWork(a)) unleg(st, a); // the work leg is over (a hand walking when its task's end fell due walks on)
  rerate(st, j);
  onward(st, a);
}
// ---- a goal with methods (sim/methods, VB-1775; design.md section 7, The task as a plan): the one switch is in start, arrived, ended
// and release; every kind is one (VB-1750). At each leg's end or cut the pawn's next step is read from the world
// (sim/doing's view) and begun: a walk ('go' out, 'back' with a load), a work leg, or at once a cart taken, a load taken up or set down.
// Past the working day only a load in hand goes on home (A load in hand), and a task lived by (VB-1547); the rest waits for tomorrow.
const spotFor = (st: State, a: Agent, to: number, j: Job) =>
  to === j.site && KINDS[j.kind].spot
    ? workSpot(st, a, j)
    : [st.w.hx[to] + 7 + a.ox * 0.3, st.w.hy[to] + 16 + a.oy * 0.15];
// A pawn on a day owed whose hours are booked (sim/days given: no longer on duty) has given its working day: as at the day's end, only a
// load in hand goes on, to the creditor's store, and the pawn then goes home (VB-1749; design.md section 7, A load in hand).
const dayGiven = (st: State, a: Agent) => Days.given(st, a.id);
// Whether pawn id is out on a trip of a kind its plan's goal carries whole (sim/kinds wholeTrip): it is not left for the evening or the
// sleeping hours but goes on until the pawn is home, and the next trip waits for the morning (VB-1670: on a way of 7 hours each way, the
// walk out left at bedtime every evening had the move undone for 50 days, and the frost took the loads).
const onTrip = (st: State, id: number) => {
  const a = st.agents[id],
    c = st.pawns[id].control;
  if (!c || !c.queue.length || !a.job || !wholeTrip(a.job.kind)) return false;
  const q = c.queue[0];
  return q.begun !== null && q.plan?.from === 'task' && (!!a.path || tileHere(st, a) !== bed(st, a));
};
// Whether pawn id's controller has it go on past the work day's end (Kim, 30 Dec 2026: the played pawn stops at 18:00 like everyone
// else, so what its plan has it do does not): a command queued by hand, its plan's sleep, or a trip carried whole.
const ordered = (st: State, id: number) => {
  const c = st.pawns[id].control;
  return (!!c && c.queue.some((q) => !q.plan || q.plan.from === 'sleep')) || onTrip(st, id);
};
// The hours a pawn may work now: the working day, or past it a task lived by (VB-1547) or the player's own command, and never a day owed
// already given (VB-1813: one rule for the day's end and the day given).
const mayWork = (st: State, a: Agent, j: Job) => {
  if (dayGiven(st, a) || a.sentHome || a.calledTo) return false;
  const h = cal(st.t).hour;
  return (h >= WORK[0] && h < WORK[1]) || carriedOn(st, j) || ordered(st, a.id);
};
// A call answered (VB-1926; design.md, A load in hand): pawn a, called while it had a load in hand and the call not urgent, has brought
// the load in and let its task go; it now sets out for the task it was called to, if that is still open to it and the hours allow. Whether
// it did.
function answer(st: State, a: Agent, call: Agent['calledTo']) {
  if (!call || a.path || !st.pawns[a.id].alive || a.away !== undefined) return false;
  const j = st.jobs.get(call.key);
  if (!j || !mayWork(st, a, j)) return false;
  return issue(st, { actor: a.id, verb: 'work', target: call.key, source: 'planner' }) === true;
}
// Pawn a, its goal met, lets task j go, claim and all: a task no longer the one posted under its key (posted anew meanwhile) is not
// taken down and others may still work it, and a claim left on it would let a later freeHands of it stop whatever the pawn has taken up.
// Its being sent home goes too (read by onward first): left set, it would bar every task the pawn later takes (mayWork).
function finished(a: Agent, j: Job) {
  j.claims = j.claims.filter((id: number) => id !== a.id);
  a.job = null;
  a.sentHome = undefined;
}
// @state household.blocked @open (VB-1809): absent until a task of the household blocks, then {task key: {kind, site, why (the step's reason), t}};
//   written by onward, cleared when the task is done or posted again after its fact changed (a kind's rule, sim/wood); read by sim/reasons blockedOf
// @notstock household.blocked: land, buildings and their records (fields, meadows, a site's timber)
// Whether a free pawn whose goal is met goes in: past the working day (`late`), as one whose load came in does (arrived; VB-1812: a
// goal met at its work leg), or with the herds or their milk to bring home (VB-136; sim/grazing).
const goesIn = (st: State, a: Agent, late: boolean) =>
  (late || homeBound(st, a.id)) && !a.path && a.away === undefined && st.pawns[a.id].alive;
function onward(st: State, a: Agent, depth = 0) {
  const j = a.job,
    g = Doing.goalOf(st, a),
    s = Doing.ask(st, a, g),
    h = cal(st.t).hour,
    given = dayGiven(st, a) || !!a.sentHome; // sent home with its load in hand: the delivery done, it goes in (VB-1893)
  if (s === DONE) {
    // the goal met: its other hands stop, and it is taken down; the pawn looks for work
    freeHands(st, j, a.id);
    if (st.jobs.get(j.key) === j) dropJob(st, j);
    if (j.owner && j.owner.type === 'household' && st.households[j.owner.id]?.blocked)
      delete st.households[j.owner.id].blocked?.[j.key];
    finished(a, j);
    a.basis = null;
    const call = a.calledTo;
    a.calledTo = undefined;
    unbind(a);
    a.inside = false;
    if (answer(st, a, call)) return;
    if (goesIn(st, a, given || h >= WORK[1] || h < WORK[0])) goHome(st, a);
    else if (!a.path) waitLeg(st, a);
    return;
  }
  const carrying = s.rule || s.prim === 'haul' || s.prim === 'unload' || s.prim === 'return';
  if (a.moving && !carrying) {
    // told to move while on the road (VB-581): its load set down, it lets the goal go and moves on (sim/journeys's moved; VB-1812)
    release(st, a);
    emit(st, 'moveOn', a);
    return;
  }
  if (s.blocked || depth > 8 || (!carrying && !mayWork(st, a, j))) {
    // nothing it can do now (the reason is the step's), or the day is over: it lets the task go, which stays posted while wanted
    if (s.blocked && j.owner && j.owner.type === 'household' && st.households[j.owner.id]) {
      // the reason is kept for the card and the head (sim/reasons blockedOf), and the task is not posted again at its tile while the fact
      // that blocked it holds (a kind's `unblocked`, read where it is posted; VB-1809)
      const hh = st.households[j.owner.id];
      if (!hh.blocked) hh.blocked = {};
      hh.blocked[j.key] = { kind: j.kind, site: j.site, why: s.blocked, t: st.t };
    }
    if (s.blocked && st.jobs.get(j.key) === j && j.claims.length <= 1) dropJob(st, j);
    const call = a.calledTo;
    release(st, a);
    if (answer(st, a, call)) return;
    if (given && !a.path && !a.inside && unbound(a) && a.away === undefined) goHome(st, a); // its day given, home
    return;
  }
  const at = tileHere(st, a),
    to = Doing.placeOf(st, a, s, g);
  if (
    s.prim === 'load' ||
    s.prim === 'unload' ||
    (s.prim === 'fetch' && to === at) ||
    (s.prim === 'return' && to === at)
  ) {
    if (s.prim === 'load') Doing.load(st, a, s, g);
    else if (s.prim === 'unload') {
      const [x, y] = placeOf(st, a);
      Doing.unload(st, a, s, x, y);
    } else if (s.prim === 'fetch') {
      Doing.takeCart(st, a);
    } else {
      Carts.home(st, homeOf(st, a), a.id); // the cart is back where it is kept, and wears
      retune(st, homeOf(st, a));
    }
    onward(st, a, depth + 1);
    return;
  }
  if (s.prim === 'work') {
    settle(st, j);
    if (j.op !== s.op) {
      // the hours on the task are a work leg's of one kind (sim/progress), begun anew for another; a task's first leg keeps the hours it
      // was posted with (a stage's, kept on its record while its task is posted again: VB-1407, VB-1750)
      if (j.op !== undefined) j.done = 0;
      j.op = s.op;
    }
    j.hours = Doing.hoursOf(j, s);
    const K = KINDS[j.kind];
    a.inside = !!s.inside; // a step worked indoors (sim/methods labour)
    unleg(st, a); // a wait it had (begun from start) is over
    halt(st, a); // at work it walks nowhere: a route left from a walk its task cut is dropped (VB-1751)
    workAt(st, a);
    a.pace = Skills.workPace(st, a.id, K.type, K.craft);
    rerate(st, j);
    return;
  }
  if (to === null || to === undefined) {
    release(st, a);
    return;
  }
  const [x, y] = spotFor(st, a, to, j);
  rerate(st, j);
  walkTo(st, a, to, x, y);
  // no route to the step's place (walkTo refused the walk, VB-329): it lets the task go, as one with no place does, and never holds it
  // standing (VB-2088)
  if (!a.path) release(st, a);
}
// The pawn stops where it is: a walk in hand is cut there, and, with nothing in hand, it waits.
function standStill(st: State, a: Agent) {
  if (a.path) halt(st, a);
  if (unbound(a)) waitLeg(st, a);
}
// Walk leg l is due: the pawn arrives (every tile of the rest of the way trodden), or, on a journey, stops for the night where it has come
// to and rests there until 6:00.
function walkEnd(st: State, a: Agent, l: Agent['leg']) {
  if (walked(st, a, l)) {
    arrived(st, a);
    return;
  }
  a.journey = 'rest';
  roadWait(st, a);
}
VB.counter(
  'walkAwake',
  "Pawn records looked at by the working day's start, for those waiting for it, once a day (sim/agents dayStart; VB-473)",
);
// ---- the step (VB-205, VB-473): the legs due end, and nothing else is touched ----
// @state st.stepAt @cache: {moving, walked}, a cache owned here; null until the first step; derived, not saved (`sim/saves` DERIVED): the
//   tick whose legs have begun to be taken, and the tick whose legs have all been taken. Between steps both are the tick (a loaded run).
// The steps until pawn a's household sets out this morning (sim/plandays setOutStep), 0 or less once it has.
function turnLeft(st: State, a: Agent) {
  const since = (st.tick % (DAY * TICKS)) - WORK[0] * TICKS;
  return since < 0 || since >= SETOUT.steps ? 0 : setOutStep(st, st.pawns[a.id].household) - since;
}
// The working day's start (WORK[0]) is one event for those waiting for it: the free pawns with no leg look for work, or wait for their
// pause to end, or for their household's turn to set out (turnLeft). Once a day over the living, where the awake list walked them every hour.
function dayStart(st: State, c: Cal, offer: (a: Agent) => void) {
  for (const id of st.living ?? []) {
    VB.count.walkAwake++;
    const a = st.agents[id];
    if (a.leg || a.path || !unbound(a)) continue;
    const left = turnLeft(st, a);
    if (left > 0) waitLeg(st, a, st.tick + left);
    else if (wantsWork(st, a, c)) offer(a);
    else waitLeg(st, a, st.tick);
  }
}
// The tasks due end (dueWork); then the legs due: a walk arrives (or stops on the road for the night), a journey's rest ends and its
// next leg sets out, and a wait ends: a free pawn that wants work joins the list returned (in id order) for the planner (sim/clock),
// with those the working day's start finds waiting. A whole 6-minute step, always: the page draws the pawns between steps (VB-244).
function stepAgents(st: State, c: Cal) {
  if (!st.stepAt) st.stepAt = { moving: -1, walked: -1 };
  st.stepAt.moving = st.tick; // the step's work is done and its legs are being taken (workTick, walkTick)
  legsOf(st); // the queue, built at the first step
  const out: Agent[] = [],
    seen = new Set<number>(),
    offer = (a: Agent) => {
      if (!seen.has(a.id)) {
        seen.add(a.id);
        out.push(a);
      }
    };
  dueWork(st, ended, release);
  if (st.tick % (DAY * TICKS) === WORK[0] * TICKS) dayStart(st, c, offer);
  dueLegs(st, (st: State, a: Agent, l: Agent['leg']) => {
    if (l.kind === 'walk') walkEnd(st, a, l);
    else if (a.journey === 'rest')
      emit(st, 'legDue', a); // a journey's rest on the road is over (sim/journeys)
    else if (turnLeft(st, a) > 0) waitLeg(st, a, st.tick + turnLeft(st, a));
    else if (wantsWork(st, a, c)) offer(a);
    else waitLeg(st, a, st.tick + 1);
  });
  st.stepAt.walked = st.tick;
  return out.filter((a) => !a.leg && wantsWork(st, a, c)).sort((a, b) => a.id - b.id);
}
// After the planner (sim/clock): a pawn it was offered to and left free with nothing in hand (a
// command refused, the player's pawn) looks again at the next step, as the stepping did.
function rest(st: State, all: Agent[]) {
  for (const a of all) if (!a.leg && !a.path && unbound(a) && st.pawns[a.id].alive) waitLeg(st, a);
}
// A loaded run: a save is made between steps, so the step now has been worked and walked. A save made before VB-472 stepped its workers
// (agent.work, the rows; job.cast, VB-471): its tasks under work are reckoned from now. One made before VB-473 has no legs (an awake list,
// journeys with a due time): each pawn's leg is built from where it is and what it does.
// The kind an older save's fetch kind fetched for (until VB-1814: 'fetch' and the kind's name, its first letter raised), or undefined.
const fetchedFor = (kind: string) => {
  const k = kind.startsWith('fetch') && kind.length > 5 ? kind[5].toLowerCase() + kind.slice(6) : null;
  return k && KINDS[k] ? k : undefined;
};
function loaded(st: State) {
  st.stepAt = { moving: st.tick, walked: st.tick };
  for (const a of st.agents) if ('work' in a) delete a.work;
  for (const stay of st.away || []) delete stay.due; // lint-allow: owner a stay of sim/journeys in a save made before VB-473 loses its due
  legsOf(st);
  // a task of a kind this build has no more (VB-1775, VB-1814: the fetch kinds; their piles are the stray method's) is taken down, its hands
  // freed where they stand, a load in hand set down there as its owner's pile
  for (const j of [...st.jobs.values()]) {
    if (KINDS[j.kind]) continue;
    for (const id of j.claims) {
      const b = st.agents[id];
      if (!b || b.job !== j) continue;
      const [x, y] = placeOf(st, b),
        lying = fetchedFor(j.kind);
      // what its delivery reads kept with it (the grain's crops, a move's mark: VB-1814)
      if (Hand.held(b) > 0 && lying && j.owner) Lying.lay(st, b, j, lying, tileAt(st, x, y), x, y);
      if (b.path) halt(st, b);
      Hand.empty(b);
      Object.assign(b, { job: null, basis: null, inside: false });
      waitLeg(st, b);
    }
    dequeue(st, j);
    st.jobs.delete(j.key);
    const s = j.owner && st.jobsBy.get(ownerKey(j.owner));
    if (s) s.delete(j);
  }
  for (const j of st.jobs.values()) {
    delete j.cast;
    if ((j.at === undefined || j.at === null) && j.claims.length) rerate(st, j, false);
  }
}
// ---- away from home (VB-783; design.md, Sleeping away from home): the stays are sim/journeys's (st.away, agent.away); what is left here is
// the walking of a journey's legs (the bed, which every walk home reads, is sim/pose's). sim/journeys loads after this module, and hears
// by sim/events of a leg's end, a rest's end on the road, a death, a move made once a load is in, and an arrival at the bed of one
// away ----
// A journey's pawn rests on the road where it stands until its next leg, at the next 6:00.
function restOnRoad(st: State, a: Agent) {
  if (a.path) halt(st, a);
  a.journey = 'rest';
  roadWait(st, a);
}
// A journey's leg to tile `to`: the route is found at the first (a journey costs one search), and walked on from where the pawn stopped
// at the others. Its walk stops for the night at the last step before WORK[1] (begin), and its rest on the road ends at 6:00.
// One on another island than `to` goes by the boat its journey has (rowed).
function walkLeg(st: State, a: Agent, to: number) {
  a.journey = 'walk';
  if (rowed(st, a, to)) return;
  if (!a.path) {
    const [x, y] = doorSpot(st, a, to);
    if (cutOff(st, a))
      wadeTo(st, a, to, x, y); // cut off from home by the thaw: it wades on
    else walkTo(st, a, to, x, y);
    // no route from where it stands (VB-329: the ice gone, a ferry not running): it rests on the road and tries again at its next leg,
    // never stands on a walk with no leg (VB-2088: founders seed 42, year 27); one with a home to go back to may give it up (sim/journeys)
    if (!a.path) {
      restOnRoad(st, a);
      emit(st, 'noWayOn', a);
    }
  } else {
    a.inside = false;
    begin(st, a); // the walk goes on from where it stopped
  }
}
// The leg to tile `to` of one whose journey has a boat (st.away[].boat), where the sea lies between: walked and rowed in one (sim/legs
// setOutOver), found afresh each morning, since the sea may have frozen; while it is shut he waits where he is, unless the ice bears him
// home (walkLeg's route). False when he goes on foot.
function rowed(st: State, a: Agent, to: number) {
  const s = boatOf(st, a.id);
  if (!s) return false;
  if (a.path) halt(st, a);
  const at = tileAt(st, a.x, a.y);
  if (islandOf(st.w, at) === islandOf(st.w, to)) return false;
  const over = canCross(st, s, at, to),
    [x, y] = doorSpot(st, a, to);
  if (!over) return !M_sim_routes.hasRoute(st, at, to) && (restOnRoad(st, a), true);
  a.errand = undefined;
  a.inside = false;
  setOutOver(st, a, over, to, x, y);
  return true;
}
// Whether pawn a is cut off from its household's house by land (the ice gone under a journey: seed 2 of 12 Dec 2026, a carrier stood on
// an islet all spring with the grain it carried): then it may wade (Kim, 12 Dec 2026: only when cut off). False with no house.
function cutOff(st: State, a: Agent) {
  const hid = st.pawns[a.id].household,
    f = hid === null ? null : st.households[hid].farmstead,
    home = f === null || f === undefined ? -1 : st.farmsteads[f].house,
    at = tileAt(st, a.x, a.y); // where a walk sets out from (noWay)
  return home >= 0 && at !== home && !M_sim_routes.hasRoute(st, at, home);
}
// A journey's pawn turns for tile `to`: walking, from where its walk has come to; resting on the road, its next leg finds its way from
// where it stopped.
function turnTo(st: State, a: Agent, to: number) {
  if (a.journey === 'walk') {
    if (rowed(st, a, to)) return;
    const [x, y] = doorSpot(st, a, to);
    walkTo(st, a, to, x, y);
    if (!a.path) restOnRoad(st, a); // no route from where it has come to: it rests, as walkLeg's
  } else halt(st, a); // resting on the road: its route is dropped
}
// Pawn a lets go of what it has in hand (its task, a load of its own field) before it sets out.
function setDown(st: State, a: Agent) {
  release(st, a); // the load of a hand in its own field is set down by it
}
// A walk in hand ends where it has come to.
function stop(st: State, a: Agent) {
  if (a.path) halt(st, a);
}
// A pawn moved at night, or in its own house (sim/journeys' moved), stays where it is and walks when its day starts; in its own house
// (`same`) it is home already.
function waitIndoors(st: State, a: Agent, same: boolean) {
  if (a.path) halt(st, a);
  unbind(a);
  if (same) placeAtHome(st, a);
  waitLeg(st, a);
}
// A child born to a mother away from home (VB-425; no teleporting) is where she is, outdoors.
function standBy(st: State, a: Agent, m: Agent) {
  const [x, y] = placeOf(st, m);
  putAt(st, a, x, y);
  a.inside = false;
}
function describe(st: State, id: number) {
  const a = st.agents[id];
  if (a.job) {
    const J = KINDS[a.job.kind],
      K = J.words ? { ...J, ...J.words(st, a.job) } : J; // VB-1670: a kind whose words read the state (sim/byre fodder)
    if (Hand.held(a) > 0) return K.back ?? Doing.wordsOf(a.job.kind); // the haul leg's words: read from the state, else its method's
    if (!atWork(a)) return K.go;
    return withOxen(st, a) ? 'Ploughing with the oxen' : K.verb;
  }
  const s = a.away === undefined || travelling(a) ? null : stayOf(st, id); // a stay at a bed (VB-783)
  if (a.homeward) return s && !s.back ? 'Walking to where it sleeps away' : 'Walking home';
  if (travelling(a)) {
    const j = stayIn(st, id),
      g = j.gift; // a fetch of a gift (VB-461)
    if (fetched(g) && g.haul)
      return g.held > 0 ? 'Carrying grain to the store' : `Going for grain for the store at ${g.stops[0].name}`;
    if (fetched(g)) return g.held > 0 ? `Carrying grain home from ${g.from}` : `Going for grain at ${g.stops[0].name}`;
    if (j.sell && !j.back && j.sell.stops.length) {
      const f = st.farmsteads[st.households[j.sell.stops[0].household].farmstead];
      return `Out selling, on the way to ${f.name}`;
    }
    if (j.smith && !j.back)
      return `${j.smith.fetch ? 'Going for the mended tools at' : 'Taking the worn tools to'} ${st.farmsteads[j.smith.forge].name}`;
    // a suitor's visit (VB-289)
    if (j.why === 'visit' && j.village !== undefined && (j.guest || !j.back)) {
      const name = st.villages[j.village].name;
      return j.guest
        ? `A guest at ${name}`
        : a.journey === 'walk'
          ? `On the road to visit ${name}`
          : `Resting on the road to ${name}`;
    }
    if (j.why === 'ferry' && !j.back) {
      const q = bringsOf(st, id);
      return q === undefined ? 'Rowing one over the sea' : `Going for ${fullName(st.pawns[q])}`;
    }
    const f = st.farmsteads[homeOf(st, a).farmstead];
    return a.journey === 'walk' ? `On the road to ${f.name}` : `Resting on the road to ${f.name}`;
  }
  if (a.inside) return s ? 'Away from home' : 'At home';
  return a.path ? 'Strolling' : 'Resting';
}
// A pawn on a day owed has given its day's hours (sim/days step, VB-1749): its working day is over, as at the day's end (sim/clock): a
// trip cut at its work carries its yield home, a load in hand goes on to the creditor's store (onward, the rule for a load in hand), and
// one free goes home. sim/days sends nobody home itself.
on('dayGiven', 'sim/agents', (st: State, d) => {
  const a = st.agents[d.pawn];
  if (!a || !st.pawns[a.id].alive || Hand.held(a) > 0 || commanded(st, a.id) || travelling(a)) return;
  if (a.occasion !== null || a.homeward || a.away !== undefined) return;
  if (a.job) release(st, a, true);
  if (!a.inside && !(Hand.held(a) > 0)) goHome(st, a);
});
// Field fd passes to another farm (VB-034: an heir's field, as its house stands; sim/heirland), or from fallow to its next course
// (sim/fields rest): the tasks on it go, and those working them stop, a load in hand put down where its carrier stands, as at a
// household's end (stopWorkFor).
on('fieldPassing', 'sim/agents', (st: State, { field }) => {
  for (const j of [...st.jobs.values()]) {
    if (j.field !== field) continue;
    for (const id of [...j.claims]) {
      const a = st.agents[id];
      if (a && Hand.held(a) > 0 && a.job === j && st.pawns[id].alive) putDownLoad(st, a);
    }
    freeHands(st, j, -1);
    dropJob(st, j);
  }
});
// A command takes pawn a from the occasion it is at, if any (sim/occasions, whose field it is).
function leave(st: State, a: Agent, to: number | null) {
  if (a.occasion !== null) emit(st, 'leaves', { a, to });
}
// A living pawn not on a journey (VB-287): on the road it takes no work, walks nowhere else and goes to no occasion.
const free = (st: State, id: number) =>
  notLivingWhy(st, id) || (travelling(st.agents[id]) ? `pawn ${id} is on the road` : null);
// work(job): leave the job in hand, if any (it keeps its progress), and set out for the job with key `target`, which it takes in
// hand. Pending while the pawn holds that assignment ({slot, key, n}, sim/assignments): it ends when the pawn lets it go,
// whoever else works on, even if the same key is posted again or the pawn takes the job afresh. A command begun before VB-1405 kept no
// reference: it goes on while the pawn holds a job of that key.
// Why pawn `actor` may not take up the job of `key`, or null: there is one, with room, its to take, and reachable.
function workWhy(st: State, actor: number, key: string) {
  const j = st.jobs.get(key);
  if (!j) return `there is no job ${key}`;
  if (!isOpen(st, j)) return `job ${key} has no room`;
  if (!eligible(st, j, st.pawns[actor])) return `job ${key} is not pawn ${actor}'s to take`;
  return noWay(st, st.agents[actor], j.site) ? 'no way there' : null;
}
// The job of `key` a verb's check found.
function jobAt(st: State, key: string): Job {
  const j = st.jobs.get(key);
  if (!j) throw new Error(`there is no job ${key}`);
  return j;
}
// The arguments of this module's verbs (sim/commands), declared beside their handlers: rows of src/types.ts's VerbArgs.
declare module '../types.ts' {
  interface VerbArgs {
    goHome: { urgent?: any };
    haltForTalk: { until?: any };
    idle: { until?: any };
    walkTo: { near?: any; x?: any; y?: any };
    work: { by?: any; call?: any; urgent?: any };
  }
}
register('work', {
  name: 'Work',
  does: 'Take up a job and work at it.',
  check: (st, c) => free(st, c.actor) || workWhy(st, c.actor, c.target),
  run: (st, c) => {
    const a = st.agents[c.actor],
      j = jobAt(st, c.target);
    if (c.args && c.args.call && !c.args.urgent && a.job && a.job !== j && Hand.held(a) > 0 && !a.inside) {
      // a head's call that is not urgent, to a hand with a load of another task in hand (VB-1926; design.md, A load in hand): the load is
      // brought to its body's store first, by the rule, and the hand then sets out for the task called (answer), aiming to be there by
      // args.by. An urgent call, or one to a hand with nothing in hand, sends it now: a load is set down where it stands (release).
      // @state agent.calledTo (VB-1926): absent, or {key, by} of the head's call that waits for the load in hand to be brought in: the
      //   task called and the game time the hand aims to be at it. Written only here; cleared by release and when answered (onward).
      a.calledTo = { key: j.key, by: Number.isFinite(c.args.by) ? c.args.by : st.t };
      return { slot: 'call', key: j.key };
    } else {
      release(st, a);
      leave(st, a, null);
      // @state agent.opener (VB-1761): who opened the task in hand, 'head' (the planner's command: the head's allotment, call or duty)
      //   or 'pawn' (its own, or the player's); read only by its legs' `by` (sim/legs). Written only here.
      a.opener = c.source === 'planner' ? 'head' : 'pawn';
      start(st, a, j);
      a.basis = eligible(st, j, st.pawns[a.id]);
      restamp(st, a); // the leg it set out on, told its basis (sim/legs, VB-1761)
    }
    return { slot: 'full', key: j.key, n: a.assigned.full };
  },
  active: (st, c, ref) => {
    const a = st.agents[c.actor];
    if (ref && ref.slot === 'call') return !!a.calledTo && a.calledTo.key === ref.key; // the load first; then a work command of its own
    if (ref) return holds(a, ref);
    return inHand(a, c.target);
  },
});
// The pawn's walk, its way home and its idling last as the pawn's own state says (its walk, out of doors; the hour), whatever
// the reference: each pawn has one walk at a time.
// walkTo(tile): walk to the tile, to the spot args {x, y} in map units (the tile's centre if absent), by the cheapest route
register('walkTo', {
  name: 'Walk to',
  does: 'Walk to a tile or a spot.',
  // Not refused on a tile the walking rule closes: an idle walk to company may end on a river tile (twice in a founders year at seed 7),
  // and the walk goes ahead as it always has; refusing it would change behaviour (VB-168). A player's walk should offer open tiles only.
  check: (st, c) =>
    free(st, c.actor) ||
    (!(Number.isInteger(c.target) && c.target >= 0 && c.target < st.w.N) ? `there is no tile ${c.target}` : null) ||
    (noWay(st, st.agents[c.actor], c.target, !!(c.args && c.args.near)) ? 'no way there' : null),
  run: (st, c) => {
    const x = c.args && c.args.x !== undefined ? c.args.x : st.w.hx[c.target],
      y = c.args && c.args.y !== undefined ? c.args.y : st.w.hy[c.target];
    const near = !!(c.args && c.args.near);
    leave(st, st.agents[c.actor], c.target);
    walkTo(st, st.agents[c.actor], c.target, x, y, near, !near);
    return { walk: c.target };
  },
  active: (st, c) => !!st.agents[c.actor].path,
  frees: true,
});
// Why pawn a cannot go to its bed now, or null.
function homeWhy(st: State, a: Agent) {
  const to = bed(st, a),
    over = overToBed(st, a, to);
  if (over === 'waits') return 'the sea is shut, or the day too far gone to row over it';
  return !over && noWay(st, a, to) ? 'no way there' : null;
}
// goHome: walk home and go in (agent.homeward)
register('goHome', {
  name: 'Go home',
  does: 'Walk home and go in.',
  check: (st, c) =>
    free(st, c.actor) ||
    (st.pawns[c.actor].household === null ? `pawn ${c.actor} has no home` : null) ||
    homeWhy(st, st.agents[c.actor]),
  run: (st, c) => {
    // the job in hand is let go first, whoever sends it home (the queue, the day's end, a lent hand's hours given, its own time):
    // a hand on its way home works no task (VB-1565)
    const a = st.agents[c.actor];
    // except a load in hand on a call that is not urgent (design.md section 7, a load in hand; VB-1893): it is brought to its owner's
    // store first, by the rule, and the pawn goes in when it is down (a.sentHome, read by onward). Urgent, or a pawn that cannot walk
    // on (its caller says so, urgent): the load is put down where it stands, as release does.
    if (a.job && Hand.held(a) > 0 && !(c.args && c.args.urgent) && !a.inside) {
      a.sentHome = true;
      a.calledTo = undefined; // a call home after a call to a task stands in its place (VB-1926 review, F1)
      return { home: 'after the load' };
    }
    if (a.job) release(st, a);
    leave(st, a, null);
    goHome(st, a);
    return { home: true };
  },
  active: (st, c) => !st.agents[c.actor].inside && !!st.agents[c.actor].path,
  frees: true,
});
// idle(until): look for nothing to do until game time args.until
register('idle', {
  name: 'Wait',
  does: 'Look for nothing to do until an hour.',
  check: (st, c) =>
    free(st, c.actor) ||
    (!(c.args && c.args.until >= st.t) ? `idle until ${c.args && c.args.until}, which is past` : null),
  run: (st, c) => {
    idle(st, st.agents[c.actor], c.args.until);
    return { until: c.args.until };
  },
  active: (st, c) => st.t < c.args.until,
  frees: true,
});
// haltForTalk(until): pause an idle outdoor pawn until the talk ends, leaving work and indoor pawns alone
register('haltForTalk', {
  name: 'Stop to talk',
  does: 'An idle person outdoors stops until a talk ends.',
  check: (st, c) =>
    notLivingWhy(st, c.actor) ||
    (!(c.args && c.args.until >= st.t) ? `talk until ${c.args && c.args.until}, which is past` : null),
  run: (st, c) => haltForTalk(st, st.agents[c.actor], c.args.until),
});
VB.migration(150, loaded); // on load, the last: the step's agents have begun; older saves' work is reckoned from now (VB-472)
export {
  free,
  dropJob,
  homeSpot,
  placeAtHome,
  placeByDoor,
  idle,
  haltForTalk,
  stillAtDeath,
  walkTo,
  noWay,
  workSpot,
  start,
  release,
  freeHands,
  stopWorkFor,
  complete,
  wantsWork,
  arrived,
  goHome,
  standStill,
  loaded,
  stepAgents,
  rest,
  describe,
  restOnRoad,
  walkLeg,
  turnTo,
  setDown,
  stop,
  waitIndoors,
  standBy,
  onTrip,
  ordered,
};

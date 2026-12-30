// @sys sim/saltpan [material]: salt boiled at a salt spring (VB-700): a household's spring within reach, the boiling as a job kind (brine boiled
import type { JobKind } from './kinds.ts';
import * as Hand from './hand.ts';
import type { Household, State, World, Job, Agent, Farmstead, Stay } from '../types.ts';
import type { Cal } from './rules.ts';
import { onTile } from '../world/grid.ts';
import * as VB from '../vb.ts';
import { DEPOSIT } from '../world/geology.ts';
import { YEAR_DAYS, DAY, WORK, TRAVEL, SPEED } from './rules.ts';
import * as M_sim_methods from './methods.ts';
import * as Rules from './registry.ts';
import { bfs } from './hex.ts';
import { walkable, passable } from './walking.ts';
import { fellTree } from './forest.ts';
import * as Goods from './goods.ts';
import * as Stores from './stores.ts';
import * as Targets from './targets.ts';
import { mayDig } from './dig.ts';
import { isOutland } from './territory.ts';
import { route, routeCost } from './routes.ts';
import { issue } from './commands.ts';
import { emit } from './events.ts';
import { spareDays } from './hunger.ts';
import { leaves, age } from './records.ts';
import { kind, jobs } from './tasks.ts';
import { atLeast } from './ages.ts';
import type { Rests } from './rests.ts';
// The data of the events this module emits (sim/events), declared beside their emits (a field's type is the subscribers' contract).
declare module './events.ts' {
  interface EventData {
    carryAway: { stay: Stay; good: string; n: number };
  }
}
// The household fields this module owns, declared beside their code (the shared record is src/types.ts's Household; TypeScript merges them).
declare module '../types.ts' {
  interface Household {
    saltAt?: any;
  }
}
// in a pan over wood cut at the spring, the salt carried home), and salt as a made good and a good of the fair
// Design: design.md, Goods, production and animals (Goods of place; In the ground: salt springs, rare, inland on limestone or sandstone,
// which flow on); AGENTS.md, Deciding without Kim (7, 9, 16). Salt is boiled, never dug: brine from the spring is boiled down in an iron
// or clay pan over a fire, which needs neither a skill nor a facility (Kim, 16 Nov). The spring does not run out (gen/geology ENDLESS).
// Sea salt is not made: the island's shore is cold and its sea brackish (a Baltic of a few parts in a thousand against a spring's tens),
// so boiling sea water would take ten times the wood a measure, and the sun does not dry it in pans; the medieval north bought its
// salt or boiled it at springs (Lüneburg). The salt is used up by the salting (sim/byre); without it the meat is smoked and keeps less.

// @tunable SALT: the boiling at a salt spring (VB-700; Proposed, no source but the reckoning here, for the tuning run). reach: walking
// steps from the house to a spring a household boils at (DIG.reach's, a long half day there and back); hours: a boiling's work by one
// hand, the wood cut and the pan kept on the boil; yield: measures of salt a boiling gives (a measure weighs a ration of load: a pan
// of about 80 litres boils down some 10 litres of weak brine an hour, a measure from it); fuel: steps from the spring within which the
// boiling's wood is cut and carried to the pan (one tree a boiling, the nearest standing: a pan's day burns a tree's lop and top; 3, from 1
// on 6 Dec: a spring whose own wood is cut boils on); stock: the
// measures a household with animals keeps, by default (its head's target, VB-698): a boiling, which salts 100 rations of meat
// (HERD.saltPerRation), a household's year of slaughter at most; seasons: the seasons a household boils in (spring to autumn: the fire
// is kept outdoors); urgency: a side craft's (MATCH.urgency's scale), as digging's and tar's: done in the household's slack.
// The salt trip (Kim, 6 Dec: the village nearest the spring boils for the others; option a): a household whose spring lies beyond `reach`
// but within `far` walking hours of its house (four days' walk, TRAVEL.dayWalk a day) sends one pawn to stay there (sim/journeys's lodge,
// under a booth it raises), to boil until it carries `trip` measures (a back load is TRAVEL.load) or what its household wants, and
// carry them home at the stay's end. A trip sets out in `tripSeasons` (summer: the sowing done, the harvest not begun) from a household
// whose spare food covers `tripSpare` days or more (FISH.secondDays': a household short of food keeps its hands at home) and with no
// field ripe (the harvest first).
const SALT = {
  reach: 12,
  hours: 10,
  yield: 10,
  fuel: 3,
  stock: 10,
  seasons: [0, 1, 2],
  urgency: 0.5,
  far: 48,
  trip: 30,
  tripSeasons: [1],
  tripSpare: 12,
};
const today = (st: State) => Math.floor(st.t / DAY);
const isSpring = (w: World, t: number) => !!w.deposit && w.deposit[t] === DEPOSIT.SALT;
VB.counter(
  'saltGround',
  'Tiles within reach of a house searched for its salt spring, when its want opens, at most once a year (sim/saltpan; VB-700)',
);
// @state household.saltAt: {house, year, tile, far?, walk?, weighed?} or undefined: the household's salt spring, searched from its house
//   in the game year named,
//   the nearest spring tile it may use within SALT.reach walking steps (-1 with none). Searched when the want opens and kept (rule 4):
//   again only for a new house, a new year with none found, or a spring no longer the household's to use. far: the far spring of its salt
//   trip (-1 none) and walk the hours there, searched that year (farSpring); weighed: the game day it last weighed a salt trip (saltTrips).
function search(st: State, hh: Household, f: Farmstead) {
  const w = st.w,
    { dist } = bfs(w, f.house, SALT.reach, walkable(w)),
    at = { house: f.house, year: Math.floor(today(st) / YEAR_DAYS), tile: -1 };
  VB.count.saltGround += dist.size;
  for (const t of dist.keys())
    if (isSpring(w, t) && mayDig(st, hh, f, t)) {
      at.tile = t;
      break;
    }
  hh.saltAt = at;
  return at;
}
// The spring household hh boils at, or -1: as last searched, searched again when stale.
function springOf(st: State, hh: Household, f: Farmstead) {
  let at = hh.saltAt;
  const year = Math.floor(today(st) / YEAR_DAYS);
  if (!at || at.house !== f.house || (at.tile < 0 ? at.year !== year : !mayDig(st, hh, f, at.tile)))
    at = search(st, hh, f);
  return at.tile;
}
// ---- the salt trip ----
// The archipelago's springs (gen/geology lays one; a saved world keeps what it has): worked out once a world, not saved.
function springs(w: World) {
  if (w.saltSprings) return w.saltSprings;
  const out: number[] = [];
  for (let t = 0; t < w.N; t++) if (isSpring(w, t)) out.push(t);
  w.saltSprings = out; // lint-allow: owner derived from the generated world, the same on every load; never saved
  return out;
}
// The far spring household hh's salt trip goes to, and the walk there in hours: the nearest by route within SALT.far walking hours of
// its house, searched with its near spring (as hh.saltAt: far, walk) and kept as it is. {tile: -1} with none.
function farSpring(st: State, hh: Household, f: Farmstead) {
  const at = hh.saltAt;
  if (at && at.house === f.house && at.far !== undefined && at.year === Math.floor(today(st) / YEAR_DAYS))
    return { tile: at.far as number, walk: at.walk as number };
  let best = -1,
    walk = Infinity;
  for (const t of springs(st.w)) {
    if (!mayDig(st, hh, f, t)) continue; // anyone on unowned land, a villager on the village's, the household on its own (Kim, 7 Dec)
    const r = route(st, f.house, t);
    if (!r || r.length < 2) continue;
    const h = routeCost(st.w, r) / SPEED;
    if (h <= SALT.far && h < walk) {
      best = t;
      walk = h;
    }
  }
  if (at) {
    at.far = best;
    at.walk = best < 0 ? 0 : walk;
  }
  return { tile: best, walk: best < 0 ? 0 : walk };
}
// The household's pawn away on a salt trip: its stay, or null.
const tripOf = (st: State, hh: Household): Stay | null =>
  st.away.find((s) => s.why === 'salt' && s.from === hh.farmstead) || null;
// The salt the stay carries now.
const carried = (s: Stay) => (s.carry && s.carry.salt) || 0;
// What a salt trip brings home: the household's want (its target less what it holds), at most SALT.trip.
const tripWant = (st: State, hh: Household) => Math.min(SALT.trip, Targets.target(st, hh, 'salt') - held(hh));
VB.counter(
  'saltTrip',
  'Households weighing a salt trip to a far spring, once a day in the boiling seasons (sim/saltpan)',
);
// The salt trips set out (sim/clock, beside the sites' lodgers): in the first hours of the working day in the boiling seasons, a free
// pawn of working age of a household of two working hands or more that wants salt, has no spring in reach and a far one, and no one
// away for salt already, lodges at
// the far spring (the verb lodge, its pack for the walk there and back and the boilings) with the boiling there as its stay's task.
// Weighed once a day a household (saltAt.weighed). The pawns not set out. It rests (sim/rests) after each search and each setting out:
// the way to a far spring is among the longest there are, and on the boiling season's first day many households look for it at once.
function* saltTrips(st: State, idle: Agent[], c: Cal): Rests<Agent[]> {
  if (c.hour < WORK[0] || c.hour >= WORK[0] + 2 || !SALT.tripSeasons.includes(c.season)) return idle;
  const day = today(st);
  let out: Agent[] | null = null;
  for (let i = 0; i < idle.length; i++) {
    const a = idle[i],
      keep = () => out && out.push(a),
      p = st.pawns[a.id],
      hh = a.away === undefined && p && p.household !== null ? st.households[p.household] : null,
      f = hh && !hh.dissolved && hh.farmstead !== null ? st.farmsteads[hh.farmstead] : null;
    if (!hh || !f || (hh.saltAt && hh.saltAt.weighed === day)) {
      keep();
      continue;
    }
    if (!atLeast(st, p, 'youth') || atLeast(st, p, 'old')) {
      keep();
      continue;
    }
    VB.count.saltTrip++;
    const near = springOf(st, hh, f); // sets saltAt, searched at most once a year
    hh.saltAt.weighed = day;
    const want = near < 0 && wants(st, hh) ? tripWant(st, hh) : 0;
    // one hand goes while another stays to keep the farm: a household of one working hand sends nobody
    const far =
      want > 0 &&
      near < 0 &&
      !tripOf(st, hh) &&
      Targets.hands(st, hh) >= 2 &&
      spareDays(st, hh) >= SALT.tripSpare &&
      !f.fields.some((fd) => fd.stage === 'ripe') // the harvest first
        ? farSpring(st, hh, f)
        : { tile: -1, walk: 0 };
    yield;
    if (far.tile < 0 || fuelTile(st, hh, f, far.tile) < 0 || !leaves(st, a.id)) {
      keep();
      continue;
    }
    const walkDays = Math.ceil(far.walk / TRAVEL.dayWalk),
      days = 2 * walkDays + Math.ceil(want / SALT.yield) + 2, // the pack is AWAY.pack days at most (sim/journeys)
      args = { why: 'salt', days, jobs: [`boilaway:h${hh.id}`], walk: far.walk };
    // its bed at the spring, else beside it (another household's booth there is not its to sleep in: it raises its own)
    const beds = [
      far.tile,
      ...[0, 1, 2, 3, 4, 5].map((k) => st.w.nb[far.tile * 6 + k]).filter((t) => t >= 0 && passable(st.w, t)),
    ];
    if (beds.some((t) => issue(st, { actor: a.id, verb: 'lodge', target: t, args, source: 'planner' }) === true))
      out ||= idle.slice(0, i);
    else keep();
    yield;
  }
  return out || idle;
}
// The tile whose tree a boiling at spring s burns: the spring's, else the nearest (by steps, in the grid's order) within SALT.fuel steps
// with trees standing that the household may cut on (its wood carried to the pan); -1 with none (the spring is not boiled at until
// the wood grows back).
function fuelTile(st: State, hh: Household, f: Farmstead, s: number) {
  const w = st.w;
  if (w.trees[s] > 0) return s;
  let ring = [s];
  const seen = new Set(ring);
  for (let d = 1; d <= SALT.fuel; d++) {
    const next: number[] = [];
    for (const t of ring)
      for (let k = 0; k < 6; k++) {
        const j = w.nb[t * 6 + k];
        if (j < 0 || seen.has(j)) continue;
        seen.add(j);
        next.push(j);
        if (w.trees[j] > 0 && mayDig(st, hh, f, j)) return j;
      }
    ring = next;
  }
  return -1;
}
const held = (hh: Household) => Stores.heldOf(hh, 'salt');
// Whether household hh wants salt: it holds less than its head's target (by default SALT.stock while it keeps animals, none without).
const wants = (st: State, hh: Household) => held(hh) < Targets.target(st, hh, 'salt');
// Salt as a made good (VB-698): a household with animals keeps a boiling's worth; beyond that, what its spare hours boil, where it has a
// spring in reach (as last searched: the view reads no new search; a ground not yet searched is taken to have one).
Targets.made({
  good: 'salt',
  unit: 'measure',
  whole: false,
  need: (st: State, hh: Household) => (hh.herds.length ? SALT.stock : 0),
  // (a far spring as last searched: a trip's salt)
  most: (st: State, hh: Household, f: Farmstead, spare: number) =>
    !hh.saltAt || !f || hh.saltAt.house !== f.house || hh.saltAt.tile >= 0
      ? Math.floor(spare / SALT.hours) * SALT.yield
      : hh.saltAt.far >= 0
        ? SALT.trip
        : 0,
  held: (st: State, hh: Household) => held(hh),
});
// Salt as a good of the fair (design.md, Quanta and worth: a sack of 10 measures at the culture's worth; it keeps, and every household
// that slaughters can use it, so it is a keeping good). Not eaten: it gives no rations.
Goods.declareGood({
  id: 'salt',
  kind: 'salt',
  store: 'goods',
  class: 'wares',
  unit: 'measure',
  quantum: 10,
  lump: 'sack',
  rations: 0,
  weight: 1,
  perish: null,
  keeping: true,
});
// Salt's need term (the rule sim/foodneed declares): what a household lacks of its target (by default SALT.stock while it keeps animals)
// is worth the good's customary worth a measure, so a village with no spring takes salt at the fair (sim/fair) and as a gift; beyond the
// target it is a keeping good only (sim/exchange).
Rules.contribute({
  rule: 'need',
  source: 'sim/saltpan',
  key: 'salt',
  label: 'Salt, for the salting',
  tunables: ['SALT.stock'],
  value: Targets.lackWorth('salt', held),
});
// The job kind (sim/kinds registers it; its fields are described there): a boiling at the spring, its salt carried home in a basket.
const KINDS: Record<string, JobKind> = {
  boilsalt: kind({
    words: {
      verb: 'Boiling salt',
      go: 'Going to the salt spring',
      name: 'Boil salt at the spring',
      label: 'Salt',
    },
    where: {
      at: ['spring'],
      needs: ['firewood'],
      gives: ['salt'],
      anim: 'stir',
      spot: onTile('pit'),
    },
    work: {
      hours: SALT.hours,
      hands: 1,
      type: 'upkeep',
    },
    find: {
      // from spring to autumn, while the household wants salt and a spring in reach has wood beside it
      when: (st: State, hh: Household, c: Cal) => SALT.seasons.includes(c.season),
      available: (st: State, hh: Household, f: Farmstead, c: Cal, post) => {
        if (!wants(st, hh)) return;
        const s = springOf(st, hh, f);
        if (s < 0) return;
        const fuel = fuelTile(st, hh, f, s);
        if (fuel >= 0) post(`boilsalt:h${hh.id}`, s, { farm: f, fuel });
      },
    },
    value: {
      urgency: () => SALT.urgency,
      orders: () => ['salt'],
    },
    ends: {
      // the boiling done (VB-1748: made where the work is done): the tree its fire burnt is felled (none if it was cut meanwhile: the pan
      // was fed with brush), and its measures are the basket's
      make: (st: State, a: Agent, j: Job) => {
        if (j.fuel !== undefined && j.fuel >= 0 && st.w.trees[j.fuel] > 0) fellTree(st, j.fuel);
        return SALT.yield;
      },
    },
  }),
  // a boiling on a salt trip: as boilsalt, its salt kept by the pawn at the spring (its stay's carry) and brought home at the stay's end
  boilaway: kind({
    words: {
      verb: 'Boiling salt',
      go: 'Going to the salt spring',
      name: 'Boil salt on a salt trip',
      label: 'Salt',
    },
    where: {
      at: ['spring'],
      needs: ['firewood'],
      gives: ['salt'],
      anim: 'stir',
      spot: onTile('pit'),
    },
    work: {
      hours: SALT.hours,
      hands: 1,
      type: 'upkeep',
    },
    find: {
      // while a pawn of the household stays at the spring for salt and carries less than the trip's want; a tree beside it to burn
      available: (st: State, hh: Household, f: Farmstead, c: Cal, post) => {
        const s = tripOf(st, hh),
          spring = hh.saltAt ? hh.saltAt.far : -1;
        if (!s || s.back || spring === undefined || spring < 0 || carried(s) >= Math.max(SALT.yield, tripWant(st, hh)))
          return;
        const fuel = fuelTile(st, hh, f, spring);
        if (fuel >= 0) post(`boilaway:h${hh.id}`, spring, { farm: f, fuel });
      },
    },
    value: {
      urgency: () => SALT.urgency,
      orders: () => ['salt'],
    },
    ends: {
      done: (st: State, j: Job, hh: Household) => {
        if (j.fuel !== undefined && j.fuel >= 0 && st.w.trees[j.fuel] > 0) fellTree(st, j.fuel);
        const s = tripOf(st, hh);
        if (!s) return; // its boiler gone home or dead meanwhile: the salt is lost with the fire
        emit(st, 'carryAway', { stay: s, good: 'salt', n: SALT.yield }); // sim/journeys keeps it with the stay
      },
    },
  }),
};
M_sim_methods.labour(KINDS.boilaway);
// the trips that make their good at the work go on from the world (VB-1749: sim/methods trip)
M_sim_methods.trip(KINDS.boilsalt, 'salt', {
  look: 'basket',
  words: 'Carrying the salt home',
  // home with the salt: into the store
  deliver: (st: State, j: Job, hh: Household, f: Farmstead, a: Agent) => {
    return Stores.put(st, hh, 'salt', Hand.held(a), 'saltboil');
  },
});
jobs('sim/saltpan', KINDS, { boilsalt: [720, ['farmAfterPlans', 320]], boilaway: [730, ['farmAfterPlans', 330]] });
export { SALT, KINDS, isSpring, springs, springOf, wants, farSpring, saltTrips, tripOf };

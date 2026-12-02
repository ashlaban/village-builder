// @sys sim/saltpan [material]: salt boiled at a salt spring (VB-700): a household's spring within reach, the boiling as a job kind (brine boiled
import type { JobKind } from './kinds.ts';
import type { Household, State, World, Job, Agent, Farmstead } from '../types.ts';
import type { Cal } from './rules.ts';
import { onTile } from '../world/grid.ts';
import * as VB from '../vb.ts';
import { DEPOSIT } from '../world/geology.ts';
import { YEAR_DAYS, DAY } from './rules.ts';
import * as M_sim_methods from './methods.ts';
import * as Rules from './registry.ts';
import { bfs } from './hex.ts';
import { passable } from './walking.ts';
import { fellTree } from './forest.ts';
import * as Goods from './goods.ts';
import * as Stores from './stores.ts';
import * as Targets from './targets.ts';
import { mayDig } from './dig.ts';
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
// boiling's wood is cut (one tree a boiling, of the spring's tile or a neighbour's: a pan's day burns a tree's lop and top); stock: the
// measures a household with animals keeps, by default (its head's target, VB-698): a boiling, which salts 100 rations of meat
// (HERD.saltPerRation), a household's year of slaughter at most; seasons: the seasons a household boils in (spring to autumn: the fire
// is kept outdoors); urgency: a side craft's (MATCH.urgency's scale), as digging's and tar's: done in the household's slack.
const SALT = { reach: 12, hours: 10, yield: 10, fuel: 1, stock: 10, seasons: [0, 1, 2], urgency: 0.5 };
const today = (st: State) => Math.floor(st.t / DAY);
const isSpring = (w: World, t: number) => !!w.deposit && w.deposit[t] === DEPOSIT.SALT;
VB.counter(
  'saltGround',
  'Tiles within reach of a house searched for its salt spring, when its want opens, at most once a year (sim/saltpan; VB-700)',
);
// @state household.saltAt: {house, year, tile} or undefined: the household's salt spring, searched from its house in the game year named,
//   the nearest spring tile it may use within SALT.reach walking steps (-1 with none). Searched when the want opens and kept (rule 4):
//   again only for a new house, a new year with none found, or a spring no longer the household's to use.
function search(st: State, hh: Household, f: Farmstead) {
  const w = st.w,
    { dist } = bfs(w, f.house, SALT.reach, (j: number) => passable(w, j)),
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
// The tile whose tree a boiling at spring s burns: the spring's, else the first neighbour's (in the grid's order) with trees standing
// that the household may cut on; -1 with none (the spring is not boiled at until the wood grows back).
function fuelTile(st: State, hh: Household, f: Farmstead, s: number) {
  const w = st.w;
  if (w.trees[s] > 0) return s;
  for (let k = 0; k < 6; k++) {
    const j = w.nb[s * 6 + k];
    if (j >= 0 && w.trees[j] > 0 && mayDig(st, hh, f, j)) return j;
  }
  return -1;
}
const held = (hh: Household) => hh.salt || 0;
// Whether household hh wants salt: it holds less than its head's target (by default SALT.stock while it keeps animals, none without).
const wants = (st: State, hh: Household) => held(hh) < Targets.target(st, hh, 'salt');
// Salt as a made good (VB-698): a household with animals keeps a boiling's worth; beyond that, what its spare hours boil, where it has a
// spring in reach (as last searched: the view reads no new search; a ground not yet searched is taken to have one).
Targets.made({
  good: 'salt',
  unit: 'measure',
  whole: false,
  need: (st: State, hh: Household) => (hh.herds.length ? SALT.stock : 0),
  most: (st: State, hh: Household, f: Farmstead, spare: number) =>
    !hh.saltAt || !f || hh.saltAt.house !== f.house || hh.saltAt.tile >= 0
      ? Math.floor(spare / SALT.hours) * SALT.yield
      : 0,
  held: (st: State, hh: Household) => held(hh),
});
// Salt as a good of the fair (design.md, Quanta and worth: a sack of 10 measures at the culture's worth; it keeps, and every household
// that slaughters can use it, so it is a keeping good). Not eaten: it gives no rations.
Goods.declareGood({
  id: 'salt',
  kind: 'salt',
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
  boilsalt: {
    verb: 'Boiling salt',
    go: 'Going to the salt spring',
    name: 'Boil salt at the spring',
    at: ['spring'],
    needs: ['firewood'],
    gives: ['salt'],
    label: 'Salt',
    anim: 'axe',
    hours: SALT.hours,
    hands: 1,
    type: 'upkeep',
    spot: onTile('pit'),
    urgency: () => SALT.urgency,
    // the boiling done (VB-1748: made where the work is done): the tree its fire burnt is felled (none if it was cut meanwhile: the pan
    // was fed with brush), and its measures are the basket's
    make: (st: State, a: Agent, j: Job) => {
      if (j.fuel !== undefined && j.fuel >= 0 && st.w.trees[j.fuel] > 0) fellTree(st, j.fuel);
      a.load = SALT.yield;
    },
    // from spring to autumn, while the household wants salt and a spring in reach has wood beside it
    available: (st: State, hh: Household, f: Farmstead, c: Cal, post) => {
      if (!SALT.seasons.includes(c.season) || !wants(st, hh)) return;
      const s = springOf(st, hh, f);
      if (s < 0) return;
      const fuel = fuelTile(st, hh, f, s);
      if (fuel >= 0) post(`boilsalt:h${hh.id}`, s, { farm: f, fuel });
    },
  },
};
// the trips that make their good at the work go on from the world (VB-1749: sim/methods trip)
M_sim_methods.trip(KINDS.boilsalt, 'salt', {
  look: 'basket',
  words: 'Carrying the salt home',
  // home with the salt: into the store
  deliver: (st: State, j: Job, hh: Household, f: Farmstead, a: Agent) => {
    if (a.load === undefined) throw new Error('saltpan: the boiling carries no load to take home');
    return Stores.put(st, hh, 'salt', a.load, 'saltboil');
  },
});
export { SALT, KINDS, isSpring, springOf, wants };

// @sys sim/goalpath [agency]: the way to a goal (VB-2399; Proposed): from what a head would begin, back through what it needs and the
// acts that would give each, to the acts that may be done now. A read, made when it is asked; it chooses and changes nothing.
import type { Farmstead, Household, State } from '../types.ts';
import { decisionsOf, type Prereq } from './decisions.ts';
import { makingOf } from './makings.ts';
import { underWay } from './projects.ts';
import { woodTiles } from './forest.ts';
import { waysTo } from './ways.ts';
import { stoneSource } from './building.ts';
import * as Dig from './dig.ts';
import * as Iron from './ironwork.ts';
import * as Records from './facilityrecords.ts';
import * as Stores from './stores.ts';
import { buyable } from './trading.ts';
import { makerFor, makingFor } from './commission.ts';
import { toMake } from './workshops.ts';
import { goalWhy } from './goal.ts';
import { kindsOf } from './goods.ts';
import { HOMES, LAND, homeNeeds, homeState, homeWhy, landFor } from './homegoals.ts';
import { childNeeds, childOf, grantWhy, type ChildAct } from './childgoal.ts';
import { farmWay, millNeeds, yesWays, type MillAct } from './millgoal.ts';

// The search is backward chaining: a goal's needs (sim/makings needs), the acts that would meet one that is not met (WAYS_TO), and each such
// act's own needs, until an act is met that needs nothing more. Every need is read from the world now by the rule of the act itself, so what
// the search says and what the act's check says are one.

// An act: work of a job kind for n of a good at a tile, a making begun (the verb project), a building of the house or yard put in the plan
// (sim/ladder's `what`), land beside the yard offered for (sim/courtsale: household `from`, at `price` rations), a Decision taken (the
// verb choose), or n of a good ordered of household `from` for `price` rations (the verb buyGood; -1: ordered already), or made to order
// by it (the verb orderMade), a bloomery built for it first where it `builds`; or the head's act for a child to be settled (sim/childgoal), or for the
// village's mill (sim/millgoal)
export type Act =
  | ChildAct
  | MillAct
  | { do: 'work'; kind: string; good: string; n: number; tile: number }
  | { do: 'project'; what: string }
  | { do: 'build'; what: string }
  | { do: 'land'; from: number; price: number }
  | { do: 'decide'; key: string; args: object }
  | { do: 'buy'; good: string; n: number; from: number; price: number }
  | { do: 'order'; good: string; n: number; from: number; price: number; builds: boolean };
// An act on the way, and how it stands: `now`, it may be done; `later`, once its needs are met, and something would meet each; `held`, by
// `why`, or by a need no act meets (a trading party not long home, a building under way, an order not home yet);
// `never`, as the land lies. What nobody within a day's walk sells now has no way of buying at all.
export type Step = { act: Act; state: 'now' | 'later' | 'held' | 'never'; why: string | null; needs: Need[] };
// What an act needs, with the acts that would meet it while it is not met, each a way of its own
export type Need = Prereq & { ways: Step[] };
type At = { st: State; hh: Household; f: Farmstead };
// What the acts looked at so far would take of each good, so that no load is counted for two of them; and the things being looked for, so
// that nothing is sought by way of itself
type Path = { taken: Map<string, number>; seeking: readonly string[] };

const material = (k: string, have: number, need: number, unit = 'loads'): Prereq => ({
  k,
  sort: 'material',
  have,
  need,
  unit,
  met: need - have <= 1e-9,
});
const holds = ({ hh }: At, good: string, need: number, unit?: string) =>
  material(good, Stores.heldOf(hh, good), need, unit);
const never = (act: Act, why: string): Step => ({ act, state: 'never', why, needs: [] });

// The needs of an act, each with its ways. Those short whatever else is taken are looked at first: what they take on the way (a bloomery's
// stone) comes before the rest, which then count what is left.
function needsMet(at: At, asked: Prereq[], path: Path, takes: (k: string) => number): Need[] {
  const out = new Map<string, Need>();
  for (const short of [true, false])
    for (const p of asked) {
      if (p.met === short) continue;
      const need = p.need + (path.taken.get(p.k) ?? 0),
        met = need - p.have <= 1e-9;
      out.set(p.k, { ...p, need, met, ways: met ? [] : waysOf(at, p.k, need - p.have, path) });
      if (p.sort === 'material') path.taken.set(p.k, (path.taken.get(p.k) ?? 0) + takes(p.k));
    }
  return asked.map((p) => out.get(p.k)!);
}
// An act with needs, as it stands: `why`, what its own check says against it, or null
function stepOf(at: At, act: Act, asked: Prereq[], path: Path, why: string | null, takes?: (k: string) => number) {
  const needs = needsMet(at, asked, path, takes ?? ((k) => asked.find((p) => p.k === k)!.need)),
    short = needs.filter((p) => !p.met);
  const state: Step['state'] = !short.length
    ? why === null
      ? 'now'
      : 'held'
    : short.every((p) => p.ways.some((s) => s.state === 'now' || s.state === 'later'))
      ? 'later'
      : short.some((p) => p.ways.length && p.ways.every((s) => s.state === 'never'))
        ? 'never'
        : 'held';
  return { act, state, why, needs };
}

const UNDER_WAY = 'it is being built';
// A making begun (sim/makings): held by what its check says where all it needs is there (a building under way), or where it gives no needs
function begun(at: At, what: string, path: Path): Step {
  const { st, hh, f } = at;
  // one under way is waited for: its loads are its own work's to use, and none are gathered for a second
  if (underWay(st, hh.id, what)) return { act: { do: 'project', what }, state: 'held', why: UNDER_WAY, needs: [] };
  const M = makingOf(what)!,
    loads = Records.FACILITY[what]?.stages.map((s) => s.loads ?? {}) ?? [];
  return stepOf(at, { do: 'project', what }, M.needs?.(st, hh, f) ?? [], path, M.why(st, hh, f, {}), (k) =>
    loads.reduce((n, l) => n + (l[k] ?? 0), 0),
  );
}
// A building of the house or yard planned (sim/homegoals): held while it is planned or under way, or by what its own check says
function raised(at: At, key: string, path: Path): Step {
  const { st, hh, f } = at,
    what = HOMES.get(key)!,
    act: Act = { do: 'build', what },
    s = homeState(st, f, what);
  if (s === 'building' || s === 'planned')
    return { act, state: 'held', why: s === 'planned' ? 'it is in the plan' : UNDER_WAY, needs: [] };
  const why = hh.holder === null ? 'the farm has no head' : homeWhy(st, hh.holder, f, what);
  return stepOf(at, act, homeNeeds(st, f, key), path, why);
}
// The land beside the yard for a great house bought of a neighbour
function land({ st, hh, f }: At): Step {
  const x = landFor(st, hh, f);
  if (!x) return never({ do: 'land', from: -1, price: 0 }, 'there is no free land beside the yard, and none for sale');
  return {
    act: { do: 'land', from: x.from, price: x.price },
    state: x.why === null ? 'now' : 'held',
    why: x.why,
    needs: [],
  };
}
// Digging n loads of a good at the nearest tile: clay from as far as a workshop's is fetched (sim/dig distantClay); a rock ore's fire takes
// firewood
function dug(at: At, good: Dig.Good, n: number, path: Path): Step {
  const { st, hh, f } = at,
    near =
      Dig.nearestDig(st, hh, f, good) ?? (good === 'clay' ? Dig.nearestDig(st, hh, f, good, Dig.DIG.distant) : null),
    act: Act = { do: 'work', kind: 'dig', good, n, tile: near ? near.tile : -1 };
  if (!near) return never(act, `there is no ${good === 'clay' ? 'clay' : 'ore'} in reach`);
  const { wood } = Dig.cost(st, near.tile);
  return stepOf(at, act, wood > 0 ? [holds(at, 'wood', wood * n, 'units')] : [], path, null);
}
// Stone picked or broken where the household's own comes from
function stone({ st, f }: At, n: number, hew: ((rock: string) => boolean) | null = null): Step {
  const { tile, kind } = stoneSource(st, f, hew),
    act: Act = { do: 'work', kind: kind ?? 'pick', good: 'stone', n, tile };
  return kind ? { act, state: 'now', why: null, needs: [] } : never(act, 'there is no stone in reach');
}
// Charcoal burnt, or a tree felled, in the village's wood
function inWood({ st, f }: At, kind: string, good: string, n: number): Step {
  const tiles = woodTiles(st, st.villages[f.village]),
    act: Act = { do: 'work', kind, good, n, tile: tiles.length ? tiles[0] : -1 };
  return tiles.length
    ? { act, state: 'now', why: null, needs: [] }
    : never(act, 'the village has no tree left in its wood');
}
// Firewood cut at home of timber, by the amounts of the kind's own record (sim/ways)
function cut(at: At, n: number, path: Path): Step {
  const way = waysTo(at.st, 'firewood').find((w) => w.kind === 'firewood')!,
    times = Math.ceil(n / way.n - 1e-9);
  const asked = way.uses.map((u) => holds(at, u.good, u.n * times));
  return stepOf(at, { do: 'work', kind: 'firewood', good: 'wood', n, tile: at.f.house }, asked, path, null);
}
// The iron ore for n blooms: of a kind the household holds enough of, else of the one that lies nearest; null with none
function oreFor({ st, hh, f }: At, n: number) {
  const rows = Iron.IRON_ORES.map((kind) => {
    const good = `ore/${kind}` as const,
      loads = n * Iron.oreLoads(kind),
      home = Stores.heldOf(hh, good) >= loads;
    return { good, loads, steps: home ? -1 : (Dig.nearestDig(st, hh, f, good)?.steps ?? Infinity) };
  }).filter((r) => r.steps < Infinity);
  return rows.sort((a, b) => a.steps - b.steps)[0] ?? null;
}
// Iron smelted at home: a bloomery, the ore and the charcoal
function smelted(at: At, short: number, path: Path): Step {
  const n = Math.ceil(short - 1e-9),
    { st, f } = at,
    act: Act = { do: 'work', kind: 'smelt', good: 'metal/iron', n, tile: f.house },
    ore = oreFor(at, n),
    stands = Records.standing(st, f, BLOOMERY) ? 1 : 0;
  if (!ore) return never(act, 'there is no iron ore in reach');
  const asked: Prereq[] = [
    { k: BLOOMERY, sort: 'place', have: stands, need: 1, unit: 'building', met: stands === 1 },
    holds(at, ore.good, ore.loads),
    holds(at, 'charcoal', n * Iron.IRON.charcoal, 'sacks'),
  ];
  return stepOf(at, act, asked, path, null);
}
const BLOOMERY = 'furnace/bloomery';
// A good bought at a neighbour's door (sim/trading): one errand at a time, in the lot the seller spares, whatever is asked of it
function bought({ st, hh }: At, good: string): Step[] {
  const b = buyable(st, hh, good);
  if (!b) return [];
  const { from, n, price } = b.row ?? { from: -1, n: b.due, price: 0 };
  return [{ act: { do: 'buy', good, n, from, price }, state: b.why === null ? 'now' : 'held', why: b.why, needs: [] }];
}
// Iron a neighbour makes to order (sim/commission), where none sells it: the order out, by how far it is, else the one that would take it on
function madeFor({ st, hh }: At, n: number): Step[] {
  const out = makingFor(st, hh);
  if (out) return [{ act: { do: 'order', ...out.order }, state: 'held', why: out.stands, needs: [] }];
  const x = makerFor(st, hh, n);
  return x ? [{ act: { do: 'order', ...x }, state: 'now', why: null, needs: [] }] : [];
}
const ironOf = (at: At, n: number) => {
  const out = bought(at, 'metal/iron');
  return out.length ? out : madeFor(at, n);
};
// A metal sent for: the Decisions open to the head for a trading party for it, with what holds each back
const sentFor = ({ st, hh }: At, good: string): Step[] =>
  hh.holder === null
    ? []
    : decisionsOf(st, hh.holder)
        .filter((d) => d.key === 'tradeparty' && 'good' in d.args && d.args.good === good)
        .map((d) => ({
          act: { do: 'decide', key: d.key, args: d.args },
          state: d.band === 'ready' ? 'now' : 'held',
          why: null,
          needs: d.prereqs.map((p) => ({ ...p, ways: [] })),
        }));

// An act that needs nothing but its own check's yes
const opened = ({ act, why }: { act: Act; why: string | null }): Step => ({
  act,
  state: why === null ? 'now' : 'held',
  why,
  needs: [],
});

// What gives each thing, in the order the ways are shown: a good, or a building by its making's key. A thing with no line has no way.
const WAYS_TO: Record<string, ((at: At, n: number, path: Path) => Step[])[]> = {
  clay: [(at, n, path) => [dug(at, 'clay', n, path)]],
  'ore/bog': [(at, n, path) => [dug(at, 'ore/bog', n, path)]],
  'ore/iron': [(at, n, path) => [dug(at, 'ore/iron', n, path)]],
  stone: [(at, n) => [stone(at, n)]],
  charcoal: [(at, n) => [inWood(at, 'burncharcoal', 'charcoal', n)], (at) => bought(at, 'charcoal')],
  timber: [(at, n) => [inWood(at, 'wood', 'timber', n)], (at) => bought(at, 'timber')],
  wood: [(at, n, path) => [cut(at, n, path)], (at) => bought(at, 'wood')],
  'metal/iron': [(at, n, path) => [smelted(at, n, path)], ironOf, (at) => sentFor(at, 'metal/iron')],
  [BLOOMERY]: [(at, _n, path) => [begun(at, BLOOMERY, path)]],
  [LAND]: [(at) => [land(at)]],
  // for the village's mill: a pair of stones is hewn of one of their own rocks
  millstones: [(at, n) => [stone(at, n, (rock) => kindsOf('millstones').includes(rock))]],
  'mill/farms': [({ st, hh, f }) => [opened(farmWay(st, hh, f))]],
  'mill/yes': [({ st, hh, f }) => yesWays(st, hh, f).map(opened)],
};
for (const key of HOMES.keys()) WAYS_TO[key] = [(at, _n, path) => [raised(at, key, path)]];
// The ways to n more of thing k. Each is looked at by itself; what the first that is open takes stays taken for what comes after.
function waysOf(at: At, k: string, n: number, path: Path): Step[] {
  if (!WAYS_TO[k] || path.seeking.includes(k)) return [];
  const steps: Step[] = [];
  let first: Path['taken'] | null = null;
  for (const way of WAYS_TO[k]) {
    const own: Path = { taken: new Map(path.taken), seeking: [...path.seeking, k] },
      found = way(at, n, own);
    if (first === null && found.some((s) => s.state !== 'never')) first = own.taken;
    steps.push(...found);
  }
  if (first) path.taken = first;
  return steps;
}

// A child of the head settled (sim/childgoal): a farm granted to it, once it stands, the child is grown and has its match
function settled({ st, hh }: At, id: number): Step {
  const needs = childNeeds(st, hh, id).map(({ way, ...p }): Need => ({
      ...p,
      ways: way ? [opened(way)] : [],
    })),
    short = needs.filter((p) => !p.met),
    why = short.length ? null : grantWhy(st, hh, id);
  return {
    act: { do: 'child', act: 'grant', id },
    state: short.length
      ? short.every((p) => p.ways.some((s) => s.state === 'now'))
        ? 'later'
        : 'held'
      : why === null
        ? 'now'
        : 'held',
    why,
    needs,
  };
}

// The way to `what` for household hid, a making, a building of the house or yard (its key in HOMES), the village's mill or a child settled (its key in
// sim/childgoal): its beginning as a step, its needs with their ways, and theirs; null with no farm or no such thing
function goalPath(st: State, hid: number, what: string): Step | null {
  const hh = st.households[hid],
    f = !hh || hh.dissolved || hh.farmstead === null ? null : st.farmsteads[hh.farmstead];
  if (!f || f.household !== hid) return null;
  const kid = childOf(what);
  if (kid !== null) return goalWhy(st, hh, f, what) === null ? settled({ st, hh, f }, kid) : null;
  const at = { st, hh, f },
    path = { taken: new Map(), seeking: [what] };
  if (what === 'mill') {
    if (goalWhy(st, hh, f, what) !== null) return null;
    const { act, needs, next } = millNeeds(st, f); // the village's own work, so held by what the village does next once all is there
    const s = stepOf(at, act, needs, path, next);
    return s.state === 'never' ? { ...s, state: 'held' } : s; // a load the farm has no way to, another farm may bring
  }
  if (!(HOMES.has(what) || makingOf(what))) return null;
  return (HOMES.has(what) ? raised : begun)(at, what, path);
}
// The way to the iron a neighbour has ordered of household hid (sim/workshops commission): the smelting of what of it is not held yet, as a
// step; null with no order, or all of it made
function orderPath(st: State, hid: number): Step | null {
  const hh = st.households[hid],
    x = toMake(hh);
  if (!x || hh.farmstead === null) return null;
  return smelted({ st, hh, f: st.farmsteads[hh.farmstead] }, x.n, { taken: new Map(), seeking: ['metal/iron'] });
}
const same = (a: Act, b: Act) => {
  const key = (x: Act) => JSON.stringify(x.do === 'work' ? [x.kind, x.good, x.tile] : x);
  return key(a) === key(b);
};
// The acts on the way that may be done now, the first the one to begin with: what the longest wait hangs on comes first, as the needs are
// listed. One act asked twice is listed once, for the most that is asked of it.
function nextActs(step: Step): Act[] {
  if (step.state === 'now') return [step.act];
  if (step.state === 'never' || step.act.do === 'decide') return []; // no work is worth doing for what cannot be had
  const out: Act[] = [],
    short = step.needs.filter((p) => !p.met);
  for (const act of short.flatMap((p) => p.ways.flatMap(nextActs))) {
    const i = out.findIndex((x) => same(x, act));
    if (i < 0) out.push(act);
    else if (act.do === 'work') out[i] = { ...act, n: Math.max(act.n, (out[i] as typeof act).n) };
  }
  return out;
}

const X_PAGE = ['goalPath', 'orderPath', 'nextActs'] as const;
export { X_PAGE as PAGE, goalPath, orderPath, nextActs, WAYS_TO };

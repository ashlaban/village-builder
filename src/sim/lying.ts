// @sys sim/lying [material]: loads lying where their carrier fell (VB-611): a load on its way home whose carrier died on the road, or whose household
import type { State, Agent, Household, Village, LyingLoad, LyingOf, OwnerRef } from '../types.ts';
import type { Cal } from './rules.ts';
import * as Hand from './hand.ts';
import type { Post } from './kinds.ts';
import * as VB from '../vb.ts';
import { TRAVEL, LYING } from './rules.ts';
import { emit } from './events.ts';
import { log, atHousehold } from './records.ts';
import { sharedRule } from './tasks.ts';
import { spoilOn } from './weather.ts';
import { GOODS, goodOf, wordOf, dailyShare } from './goods.ts';
import { DAY } from './rules.ts';
// The data of the events this module emits (sim/events), declared beside their emits (a field's type is the subscribers' contract).
declare module './events.ts' {
  interface EventData {
    lyingSpoilt: { owner: any; good: string; n: number };
  }
}
// dissolved, is put down where it was, as a pile with title the stray method of the owner's goal that uses it fetches (sim/methods;
// the goods with no goal of their own, BRING, VB-1814) and carries home; one of food or fodder nobody fetches loses a share of itself each
// game day by the weather on its tile, and is gone under its quantum (decay, VB-1910; Kim 20 Dec 2026). A good made where the work is done (VB-1748: the catch,
// game, wild food, what is dug, salt, a basket of stone) lies so too, and the yield of a fishing, hunting or gathering trip cut at its
// work (sim/agents cutTrip). Writes st.lying; read by sim/doing
// (the piles of the goals' view), sim/kinds (the rule that posts the goals of BRING) and sim/agents (release lays a load down).

// The owner of a lying load: the household or village it was carried for (a pile's title).
export interface LyingOwner {
  type: string;
  id: number;
}
// An estate's goods (sim/lying, sim/heirs): a good's amount, the cloth's grades by grade, or a good's lots.
export type EstateGoods = Record<string, number | number[] | EstateLot[] | undefined>;
export interface EstateLot {
  n: number;
  kind?: string;
  until?: number;
}

// @state job.left: written here
// @state st.lying: absent, or [{id, kind, n, tile, x, y, t, owner, of}]: the loads lying where their carrier was released on the road,
//   in the order they were put down (id): `kind` the job kind that carried it (haul, hay, wood, wellstone; VB-1748 the kinds that make
//   their good where the work is done: fish, rackfish, hunt, gather, dig, boilsalt, pick, quarry), `n` the load in that kind's
//   units (sim/hand), `tile` and `x`, `y` where it lies, `t` the game hour it was put down, `owner` the task's owner ({type, id}: the
//   household or village it was carried for), `of` what the kind's delivery reads of the task (its field or meadow, farm, village,
//   common, dest, step, from, and `src`, the task's tile; VB-1697: kind `estate`, `of.goods`, a dead-out household's goods, below).
//   A small live list (Rules for cost 1): an entry leaves it when its last load
//   is taken (take) or once spoiling has worn it under LYING.quantum (decay; food and fodder, and ale by the half barrel); its amount `n` falls a day by
//   the weather (VB-1910; Kim 20 Dec 2026). Written only here; plain data, saved (with the sharing of
//   the fields and meadows it names); absent until the first and once empty.
// @state st.lyingSeq: the last lying load's id (ids are never reused); absent until the first.
// @state st.lyingBy @cache: a cache owned here, derived and not saved (sim/saves DERIVED, built at its first use): the loads lying by owner,
//   `type:id` to the entries of st.lying it owns, in their order; so a pile of an owner's is found without a scan (VB-1775).
const keyOf = (o: LyingOwner) => `${o.type}:${o.id}`;
function index(st: State): Map<string, LyingLoad[]> {
  if (st.lyingBy) return st.lyingBy;
  st.lyingBy = new Map<string, LyingLoad[]>();
  for (const l of st.lying || []) mine(st, keyOf(l.owner)).push(l);
  return st.lyingBy;
}
function mine(st: State, k: string) {
  let a = index(st).get(k);
  if (!a) index(st).set(k, (a = []));
  return a;
}
function add(st: State, l: LyingLoad) {
  index(st); // built before the entry joins the list, so that it is not counted twice
  if (!st.lying) st.lying = [];
  st.lying.push(l);
  mine(st, keyOf(l.owner)).push(l);
  return l;
}
// What a kind's delivery reads of its task, kept with the load.
// `parts` and `moving`: grain left lying (sim/building leftGrain), its crops and whether a house's move carried it (VB-312: a fetcher of
// it falling on the road left it with no crops, and its delivery failed)
// `good`: what a basket dug holds (sim/dig: clay, bog ore or peat; VB-1748), or the trade good left lying (leaveGoods), with its `grade`
// The task a load is carried for, as lay reads it: its owner, the site it was taken at, its crop, and what its kind's delivery reads.
type LyingTask = LyingOf & { owner: LyingOwner; site?: number; crop?: string };
// The keys of the task a load keeps, each where the task has it, in this order (a save compares them)
const OF = [
  'cart',
  'field',
  'meadow',
  'farm',
  'village',
  'common',
  'dest',
  'step',
  'from',
  'parts',
  'moving',
  'good',
  'grade', // the workmanship of a trade good left lying (leftGoods)
  'kept', // a cart its household left at its landing (VB-1667), and the way's hours from there (VB-1670), if it is laid again
  'walk',
] as const;
const keepKey = <K extends keyof LyingOf>(of: LyingOf, j: LyingOf, k: K) => {
  if (j[k] !== undefined) of[k] = j[k];
};
// Pawn a, released on its way home with its load of task j (sim/agents' release), puts the load down at (x, y) on `tile`; `kind` the
// kind that took it up (a fetch's, the kind it fetches for).
function lay(st: State, a: Agent, j: LyingTask, kind: string, tile: number, x: number, y: number) {
  const of: LyingOf = { src: j.src ?? j.site };
  for (const k of OF) keepKey(of, j, k);
  // the sheaves' crop and the day they were reaped, as they were: the field may be sown anew before they are fetched
  if (j.field) {
    of.crop = j.crop ?? j.field.crop; // the task's crop: its field may be on its next course (VB-350)
    const reaped = j.reaped ?? j.field.reaped;
    if (reaped !== undefined && reaped !== null) of.reaped = reaped;
  }
  st.lyingSeq = (st.lyingSeq || 0) + 1;
  return add(st, { id: st.lyingSeq, kind, n: Hand.held(a), tile, x, y, t: st.t, owner: { ...j.owner }, of });
}
// Timber carried to a building step at `tile` whose plan is given up (sim/plans' leftWood) is put down where it lies, `n` in a load's units:
// a load of the household's, fetched home as firewood (the kind leftTimber, sim/building); timber keeps.
// `at` {x, y, of}: where it lies, if not the tile's foot, and what its delivery reads (VB-850: the grain of a gift, `of.parts` by crop).
type LeaveAt = { x?: number; y?: number; of?: Partial<LyingOf> };
function leave(st: State, kind: string, n: number, tile: number, owner: LyingOwner, at: LeaveAt = {}) {
  st.lyingSeq = (st.lyingSeq || 0) + 1;
  return add(st, {
    id: st.lyingSeq,
    kind,
    n,
    tile,
    x: at.x ?? st.w.hx[tile] + 7,
    y: at.y ?? st.w.hy[tile] + 16,
    t: st.t,
    owner: { ...owner },
    of: { src: tile, ...at.of },
  });
}
// n units of a good put down at `tile` out of a pawn's load or a price (a carrier dead on the road, a store that is gone): grain by its
// crops as grain left lying, any other good under its own name and grade, on what already lies there of the same (Kim, 25 Dec 2026). Its
// `n` is in the good's own units, and one hand takes the pile up whole, as it was carried.
type Laid = { good?: string; grade?: number; parts?: Record<string, number> };
function leaveGoods(st: State, x: Laid, n: number, tile: number, owner: LyingOwner, at: LeaveAt = {}) {
  if (!(n > 0)) return null;
  const { good = 'grain', grade } = x;
  if (good === 'grain') return leave(st, 'leftGrain', n, tile, owner, { ...at, of: { parts: { ...x.parts } } });
  for (const l of ownedBy(st, owner) || [])
    if (l.kind === 'leftGoods' && l.tile === tile && l.of.good === good && l.of.grade === grade) {
      l.n += n;
      return l;
    }
  return leave(st, 'leftGoods', n, tile, owner, { ...at, of: grade === undefined ? { good } : { good, grade } });
}
const byId = (st: State, id: number) => (st.lying ? st.lying.find((l) => l.id === id) || null : null);
const drop = (st: State, l: LyingLoad) => {
  const list = st.lying;
  if (!list) throw new Error('sim/lying: a load dropped with no list');
  list.splice(list.indexOf(l), 1);
  const by = index(st),
    o = by.get(keyOf(l.owner)),
    i = o ? o.indexOf(l) : -1;
  if (!o || i < 0)
    st.lyingBy = undefined; // the list was written past the index (a test's state): built again at its next use
  else {
    o.splice(i, 1);
    if (!o.length) by.delete(keyOf(l.owner));
  }
  if (!list.length) st.lying = undefined;
};
// ---- piles with title (design.md section 7, Progress lives in the world; VB-1775): a lying load of kind `kind` is a pile of its
// owner's at its tile, found through the owner's index, never a scan of the list. `owner` {type, id}.
const ownedBy = (st: State, owner: LyingOwner) => (st.lying ? index(st).get(keyOf(owner)) : undefined);
function pileAt(st: State, tile: number, kind: string, owner: LyingOwner): LyingLoad | null {
  const o = ownedBy(st, owner);
  if (o) for (let i = 0; i < o.length; i++) if (o[i].tile === tile && o[i].kind === kind) return o[i];
  return null;
}
const amountAt = (st: State, tile: number, kind: string, owner: LyingOwner) => {
  const l = pileAt(st, tile, kind, owner);
  return l ? l.n : 0;
};
// The tile of a pile of the owner's of kind `kind` lying at neither tile a nor b (the stray method, sim/methods), or null.
// A pile kept for a task planned at its tile is no stray (VB-1931: the timber a cutting is planned on, sim/wood), by the rules the
// domains give (keep(fn), fn(st, l) true for a pile kept), read only for a pile otherwise taken up.
const KEPT: ((st: State, l: LyingLoad) => boolean)[] = [];
const keep = (fn: (st: State, l: LyingLoad) => boolean) => KEPT.push(fn);
const kept = (st: State, l: LyingLoad) => KEPT.some((fn) => fn(st, l));
// A pile of less than DUST is a rounding's leftover, not a load to fetch (seed 7, year 4: a fisher walked between its shore and a pile of
// 1e-9 fish without end, the load step blocked at the pile, the stray method sending it back there from the shore).
const DUST = 1e-6;
function strayOf(st: State, owner: LyingOwner, kind: string, a: number, b: number) {
  const o = ownedBy(st, owner);
  if (o)
    for (let i = 0; i < o.length; i++)
      if (o[i].kind === kind && o[i].n > DUST && o[i].tile !== a && o[i].tile !== b && !kept(st, o[i]))
        return o[i].tile;
  return null;
}
// Whether the owner has a pile of kind `kind` at `tile` that a hand may take up: no rounding's leftover, nor kept for a task there.
const strayAt = (st: State, owner: LyingOwner, kind: string, tile: number) =>
  (ownedBy(st, owner) || []).some((l) => l.tile === tile && l.kind === kind && l.n > DUST && !kept(st, l));
// The kinds of pile of the owner's at `tile` that are fetched by a goal of their own (BRING).
const fetchable = (st: State, owner: LyingOwner, tile: number) =>
  BRUNG.filter((kind) => strayAt(st, owner, kind, tile));
// `n` of the owner's put down at `tile`: on the pile already there, or a new one (at {x, y, of} as `leave`).
function put(st: State, kind: string, n: number, tile: number, owner: LyingOwner, at: LeaveAt = {}) {
  const l = pileAt(st, tile, kind, owner);
  if (!l) return leave(st, kind, n, tile, owner, at);
  l.n += n;
  return l;
}
VB.counter(
  'lyingAt',
  'Loads lying read for the timber at a tile a firewood task names off the house, at each read of the task (sim/lying pilesAt; VB-1931)',
);
// The loads lying at `tile`, whoever owns them (VB-1931: the timber a household may cut there, its own or nobody's, sim/wood): a read
// of the small live list, for a tile a played pawn names; the index by owner cannot say what lies of an owner not known.
function pilesAt(st: State, tile: number) {
  const out: LyingLoad[] = [];
  for (const l of st.lying || []) {
    VB.count.lyingAt++;
    if (l.tile === tile) out.push(l);
  }
  return out;
}
// At most `cap` taken up from the owner's pile of kind `kind` at `tile`: what was taken.
function takeAt(st: State, tile: number, kind: string, owner: LyingOwner, cap: number) {
  const l = pileAt(st, tile, kind, owner);
  return l ? takeFrom(st, l, cap) : 0;
}
// A load of at most `cap` is taken up from lying load `id`: what was taken (0 when it is gone); the load leaves the list with its last.
function take(st: State, id: number, cap: number) {
  const l = byId(st, id);
  return l ? takeFrom(st, l, cap) : 0;
}
// At most `cap` taken up from lying entry l (found by its owner's index, not by id: VB-1775); it leaves the list with its last.
function takeFrom(st: State, l: LyingLoad, cap: number) {
  const n = Math.min(cap, l.n);
  l.n -= n;
  if (l.n <= 1e-9) drop(st, l);
  return n;
}
const left = (st: State, id: number) => {
  const l = byId(st, id);
  return l ? l.n : 0;
};
// What a load of each kind is, in the words the player reads (VB-1670: named by what they bring, not all "a load"); the frost's log
// line names it the same.
const WHAT: Record<string, string> = {
  haul: 'sheaves',
  hay: 'hay',
  wood: 'timber',
  leftTimber: 'timber',
  cutpile: 'firewood', // cut where timber lay, on its way to the woodpile (sim/wood cutpile, VB-1931)
  timber: 'timber', // the building's, cut on its way to the site (VB-1812)
  leftGrain: 'grain',
  wellstone: 'stone',
  churchstone: 'stone',
  // the goods made where the work is done (VB-1748)
  // named by what they are, not by the kind that made them (VB-1813): a pile of stone is found by any goal that uses stone
  fish: 'fish',
  game: 'game',
  wild: 'wild food',
  earth: 'dug earth',
  salt: 'salt',
  ironload: 'ironware',
  poles: 'fence poles', // cut in the village's wood for the fence (VB-121, sim/ironwork)
  stone: 'stone',
  estate: 'household goods', // what a household that died out left in its stores (sim/heirs, VB-1697)
};
const whatOf = (l: LyingLoad) =>
  l.kind === 'leftCart' ? 'cart' : l.kind === 'leftGoods' && l.of.good ? wordOf(l.of.good) : WHAT[l.kind] || 'goods';
// ---- the goods left lying with no goal of their own (VB-1814; design.md section 7, A stray pile) ----
// The goal that brings each home, by the kind it lies as: the timber and the grain left lying (sim/building), a cart left standing
// (sim/carts), the trade goods (leaveGoods; sim/building), the hay (sim/meadows leftHay: the hay goal takes it up too while its
// meadow is mown). Each is a goal with the stray method alone (sim/methods bring), one an owner, posted at the owner's review while a
// pile of its lies; the piles themselves are found by the owner's index (Nothing searches) at each leg. Every other pile is the stray
// of the goal of the kind it lies as.
const BRING: Record<string, string> = {
    leftCart: 'leftCart',
    leftGrain: 'leftGrain',
    leftTimber: 'leftTimber',
    hay: 'leftHay',
    leftGoods: 'leftGoods',
  },
  BRUNG = Object.keys(BRING);
// The review's rule (sim/kinds' ASK, at the farm and the village): one goal of each kind of BRING for the piles of it the holder owns,
// at the tile of the first (`h` a household's key, `v` a village's).
function bringWork(st: State, holder: Household | Village, at: number, c: Cal, post: Post) {
  const owner: OwnerRef = { type: 'farmstead' in holder ? 'household' : 'village', id: holder.id },
    o = ownedBy(st, owner);
  if (!o) return;
  let seen = 0;
  for (const l of o) {
    const k = BRING[l.kind],
      bit = k ? 1 << BRUNG.indexOf(l.kind) : 0;
    if (!k || seen & bit || kept(st, l)) continue;
    seen |= bit;
    post(`${k}:${owner.type[0]}${owner.id}`, l.tile, {}, k, owner);
  }
}
// ---- what lies out spoils (VB-1910; Kim, 20 Dec 2026: only food and fodder, by wet and warmth all year; design.md, Goods and the
// farming year, Risk): a share of its amount each game day by the weather on its tile (sim/weather spoilOn: none in frost, more in warm
// and wet), and the pile is gone under LYING.quantum; nothing on the load but its amount. Timber, firewood, stone, earth, poles and salt
// keep. ----
// The kinds of load that spoil: food and fodder.
const PERISH = new Set(['haul', 'leftGrain', 'hay', 'fish', 'game', 'wild']);
const perishes = (kind: string) => PERISH.has(kind);
// A trade good left lying (leaveGoods) keeps `days` game days as it does in a store where a store loses a share of it a year (sim/goods:
// butter, salted and dried food, ale); any other food spoils by the weather, as all food lying out; the rest (pots, cloth) keeps.
function goodsKeep(st: State, l: LyingLoad, good: string, days: number) {
  const G = goodOf(good);
  return G.perish?.yearly ? (1 - dailyShare(st, G.id)) ** days : G.food ? keepToday(st, l.tile, days) : 1;
}
// The day's spoiling of it: gone under the quantum, or a good of whole pieces (a barrel of ale) once less than half of one is left.
function wearGoods(st: State, l: LyingLoad, days: number) {
  const { good } = l.of;
  if (good === undefined) throw new Error('sim/lying: goods left lying with no good');
  const keep = goodsKeep(st, l, good, days);
  if (!(keep < 1)) return;
  l.n *= keep;
  if (l.n >= (goodOf(good).whole ? 0.5 : LYING.quantum)) return;
  drop(st, l);
  lostTold(st, l);
}
// One quantity, one reckoning: what `n` lying out loses when `keep` of it is left (the product of each day's 1 - share); all of it once
// what is left is under the quantum. The day's loss (decay) and a head's estimate of it (sim/outlook, sim/weather keepExpected) are both
// this; so are the stooks' in the field and the mown hay's on the meadow (sim/fields stooksDecay, sim/meadows hayDecay; VB-2001), in the
// same units (rations; hay by TRAVEL.hay).
function lossOver(n: number, keep: number) {
  if (!(keep < 1) || !(n > 0)) return 0;
  const rest = n * Math.max(0, keep);
  return rest < LYING.quantum ? n : n - rest;
}
// What is left after `days` game days at today's spoiling on tile `tile` (sim/weather spoilOn): the day's keep, as each decay reads it.
const keepToday = (st: State, tile: number, days = 1) => (1 - spoilOn(st, tile, Math.floor(st.t / DAY))) ** days;
// A lying load's loss in its owner's store, as the stores book spoilage (event lyingSpoilt): the good, and its units a unit of load
// (the sheaves and grain in rations, the hay at TRAVEL.hay). The other goods lying are in no store's units, and are not booked.
const SPOILS: Record<string, [string, number]> = {
  haul: ['grain', 1],
  leftGrain: ['grain', 1],
  hay: ['hay', TRAVEL.hay],
};
VB.counter(
  'lyingDecay',
  "Loads lying out read by the day's spoiling, each day while any lies (sim/lying decay; VB-1910)",
);
// The game day's spoiling (sim/clock, each day; `days` over one: so many days at today's weather, as a test passing over them): each
// load of food or fodder loses lossOver of its amount, booked as spoilage; one worn under its quantum is lost, and told; an estate's
// food and fodder wear the same (wearEstate).
function decay(st: State, days = 1) {
  if (!st.lying) return;
  for (const l of st.lying.slice()) {
    VB.count.lyingDecay++;
    if (l.kind === 'estate') {
      wearEstate(st, l, keepToday(st, l.tile, days));
      continue;
    }
    if (l.kind === 'leftGoods') {
      wearGoods(st, l, days);
      continue;
    }
    if (!perishes(l.kind)) continue;
    const lost = lossOver(l.n, keepToday(st, l.tile, days)),
      sp = SPOILS[l.kind];
    if (sp && lost > 0) emit(st, 'lyingSpoilt', { owner: l.owner, good: sp[0], n: lost * sp[1] });
    if (lost < l.n - 1e-9) l.n -= lost;
    else {
      drop(st, l);
      lostTold(st, l);
    }
  }
}
// ---- an estate (VB-1697; sim/heirs): the goods a household that died out held in its stores, lying at its house as one pile owned by
// it until the farm's next household takes them up. `of.goods`: {[good]: n, cloth: [by grade], larder: [{kind, n, until}], ale:
// [{n, until}]}; its `n` the sum of their units, read by the list's rules (a load above 0); spoiling wears each food and fodder good in its
// own unit (wearEstate). ----
// A good an estate holds: its amount or its lots, never absent (a missing one fails the reading it is for, as before).
function present<T>(v: T | undefined): T {
  if (v === undefined) throw new Error('sim/lying: an estate good with no amount');
  return v;
}
// The cloth's grades are numbers, by grade; the other goods' lots are objects.
const isGrades = (v: number[] | EstateLot[]): v is number[] => typeof v[0] === 'number';
function estateSize(goods: EstateGoods) {
  let n = 0;
  for (const k in goods) {
    const v = present(goods[k]);
    if (typeof v === 'number') n += v;
    else for (const x of v) n += typeof x === 'number' ? x : x.n;
  }
  return n;
}
// An estate's food and fodder spoiled to `q` of themselves (the day's keep, keepToday): each such good and lot keeps q of itself, in
// its own unit, and is gone once under one of that unit (a barrel, a ration: ESTATE_LEAST); the other goods (cloth, tools, stone, wood)
// keep. Its `n` follows the sum. Never the sum's quantum (one quantity, one reckoning: LYING.quantum is argued in rations of weight).
// The pile goes with its last good, told as spoilt.
const ESTATE_LEAST = 1;
// Whether an estate's good `k` spoils: a food (sim/goods), the hay, meals, the fish by the rack (the larder's lots and the ale keep
// their own `until`).
const ESTATE_PERISH = new Set(['hay', 'meals', 'rackFish']);
const estatePerishes = (k: string) => ESTATE_PERISH.has(k) || !!GOODS.get(k)?.food;
function wearEstate(st: State, l: LyingLoad, q: number) {
  const keep = (n: number) => (n * q < ESTATE_LEAST ? 0 : n * q),
    out: EstateGoods = {},
    goods: EstateGoods = l.of.goods ?? {};
  for (const k in goods) {
    const v = present(goods[k]);
    if (!estatePerishes(k)) out[k] = v;
    else if (typeof v === 'number') {
      if (keep(v) > 0) out[k] = keep(v);
    } else if (isGrades(v)) {
      const g = v.map(keep);
      if (g.some((n: number) => n > 0)) out[k] = g;
    } else {
      const lots = v.map((x) => ({ ...x, n: keep(x.n) })).filter((x) => x.n > 0);
      if (lots.length) out[k] = lots;
    }
  }
  l.of.goods = out;
  l.n = estateSize(out);
  if (l.n > 0) return;
  drop(st, l);
  lostTold(st, l);
}
// The line for a load spoilt away: named by its owner's farm, by the farm its household held, or by its village.
function lostTold(st: State, l: LyingLoad) {
  const o = l.owner,
    hh = o.type === 'household' ? st.households[o.id] : null,
    what = whatOf(l);
  if (hh && !hh.dissolved)
    log(st, `A load of ${what} left lying for ${st.farmsteads[hh.farmstead].name} has spoilt.`, {
      kind: 'spoilt',
      ...atHousehold(st, hh),
    });
  else if (hh && hh.farmstead !== null && st.farmsteads[hh.farmstead]) {
    // its household gone: the place is named, the farm it held
    const f = st.farmsteads[hh.farmstead];
    log(st, `A load of ${what} left lying for ${f.name}, whose household is gone, has spoilt.`, {
      kind: 'spoilt',
      farm: f.id,
      village: f.village,
    });
  } else if (o.type === 'village' && st.villages[o.id])
    log(st, `A load of ${what} left lying for ${st.villages[o.id].name} has spoilt.`, {
      kind: 'spoilt',
      village: o.id,
    });
}
// What lies out of `owner`'s that is booked as `good` (SPOILS), in its store's units: {n, lost}, `lost` what lossOver takes of it when
// `keepAt(tile)` of a load on tile is left (a head's estimate, sim/outlook: its own goods, the normal weather, sim/weather keepExpected).
function lyingOut(st: State, owner: LyingOwner, good: string, keepAt: (tile: number) => number) {
  let n = 0,
    lost = 0;
  for (const l of ownedBy(st, owner) || []) {
    const sp = SPOILS[l.kind];
    if (!sp || sp[0] !== good) continue;
    n += l.n * sp[1];
    lost += lossOver(l.n, keepAt(l.tile)) * sp[1];
  }
  return { n, lost };
}
sharedRule('sim/lying', 'farmAfterPlans', 440, bringWork);
sharedRule('sim/lying', 'village', 50, bringWork);
export {
  lay,
  leave,
  leaveGoods,
  take,
  left,
  BRING,
  bringWork,
  ownedBy as ownedPiles,
  whatOf,
  pilesAt,
  keep,
  takeFrom,
  decay,
  perishes,
  keepToday,
  lossOver,
  estateSize,
  lyingOut,
  pileAt,
  amountAt,
  strayOf,
  strayAt,
  fetchable,
  put,
  takeAt,
};

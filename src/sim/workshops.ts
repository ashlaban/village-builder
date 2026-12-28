// @sys sim/workshops [material]: the workshops of a farm, and the one rule by which a head builds one: it repays its cost within a few years
import type { State, Household, Farmstead } from '../types.ts';
import * as VB from '../vb.ts';
import * as Rules from './registry.ts';
import * as Goods from './goods.ts';
import * as Stores from './stores.ts';
import * as Targets from './targets.ts';
import * as Norms from './norms.ts';
import * as Records from './facilityrecords.ts';
import * as Projects from './projects.ts';
import * as Workmanship from './workmanship.ts';
import type { Prereq } from './decisions.ts';
import { declareMaking } from './makings.ts';
import { emit } from './events.ts';
import { issue, register } from './commands.ts';
import { landRate } from './crops.ts';
import { DIG, distantClay } from './dig.ts';
import { atLeast } from './ages.ts';
import { stepsApart } from './farmways.ts';
// Design: design.md, Goods, production and animals (When a workshop is worth building: Kim, 24 Dec 2026). A smithy, a bloomery, a copper
// furnace and a pottery are one thing: a small building at the house, of hours and loads, that saves its household something a year and
// earns something of its neighbours. The module of each declares what it takes and what it would bring (declareWorkshop); whether it is
// worth it, who of several neighbours thinks of it, the gathering of its loads and its beginning are here, the same for all.

// The household fields this module owns (the shared record is src/types.ts's Household; TypeScript merges them).
declare module '../types.ts' {
  interface Household {
    workshops?: Record<string, number>;
    goal?: string;
    commission?: Commission;
  }
}
// @tunable WORKSHOP: repay, the years within which a workshop is to repay its cost (Kim, 24 Dec 2026: 3 for all); rivals, how many of
//   the best hands of a neighbourhood think of one that works for neighbours (Kim, 24 Dec 2026: 3), reach, that neighbourhood in walking
//   steps (a day's walk, as sim/ironwork SMITHY.reach).
const WORKSHOP = { repay: 3, rivals: 3, reach: 27 };
/** What a workshop would bring its household, in rations: `saves` and `paid` (by neighbours) a year, the `hours` of work a year they
 *  take, and `once`, what it brings once only (a lack met, a kettle made). */
export type Brings = { saves: number; paid: number; hours: number; once?: number };
/** A workshop: the making and the facility `what`, its name in words, the hours, loads (`takes`, by good) and timber of its one stage, what
 *  can be done there (its wear and upkeep: its row of sim/belongings); `craft`, that of its work for neighbours (absent: it serves its own
 *  farm first, and any head may think of one), with `rival`, whether neighbour o could take it up in household hh's stead; `kept`, what of
 *  a good the household keeps before it (the smithy's iron: its tools'); `ready`, whether the household has what is worked there (the ore
 *  of a smelting; absent: always); `brings`. */
export type Workshop = {
  what: string;
  name: string;
  hours: number;
  takes: Record<string, number>;
  timber?: number;
  can: string[];
  craft?: string;
  rival?(st: State, o: Household, hh: Household): boolean;
  kept?(st: State, hh: Household, good: string): number;
  ready?(st: State, hh: Household): boolean;
  brings(st: State, hh: Household, f: Farmstead): Brings;
};
/** Work a neighbour has ordered of a household (sim/commission): n units of a good for household `to`, at `price` rations in all, agreed at
 *  hour `made`; `what`, the workshop it is still to build for it, or null. */
export type Commission = { good: string; n: number; to: number; price: number; made: number; what: string | null };
// What neighbours ask for of a good and no maker has taken on, in units and in rations it pays: registered at load by sim/asks, which keeps
// the asks and is built on the workshops' goods
type Unserved = (st: State, hh: Household, good: string) => { n: number; pay: number };
let ASKED: Unserved = () => ({ n: 0, pay: 0 });
function readsAsks(fn: Unserved) {
  Rules.atLoad();
  ASKED = fn;
}
const unserved: Unserved = (st, hh, good) => ASKED(st, hh, good);
const SHOPS = new Map<string, Workshop>();
Rules.afterLoad('sim/workshops', 0, () => Rules.byName(SHOPS)); // in the order of the names, never the load order (VB-2123)
// The words of a load a workshop takes, one and many
const WORDS: Record<string, [string, string]> = {
  stone: ['load of stone', 'loads of stone'],
  clay: ['load of clay', 'loads of clay'],
  'metal/iron': ['bloom of iron', 'blooms of iron'],
};
function declareWorkshop(W: Workshop) {
  Rules.atLoad();
  if (SHOPS.has(W.what)) throw new Error('Duplicate workshop: ' + W.what);
  for (const good in W.takes) if (!WORDS[good]) throw new Error(`Workshop ${W.what}: no words for ${good}`);
  SHOPS.set(W.what, W);
  // a farm's own, as its barn and byre are (VB-1911): it goes with the farm to whoever holds it next, and one a farm
  Records.declareFacility(W.what, {
    name: W.name,
    farm: true,
    laid: true,
    may: () => null,
    stages: [{ hours: W.hours, loads: W.takes, timber: W.timber, name: `building the ${W.name}` }],
    can: W.can,
  });
  // begun through the verb project (sim/makings): a small construction at the house, beside any other project
  declareMaking(W.what, {
    small: true,
    why: (st: State, hh: Household, f: Farmstead) => whyNot(st, hh, f, W),
    needs: (st: State, hh: Household) => needsOf(st, hh, W),
    begin: (st: State, hh: Household, f: Farmstead) => Records.stepsOn(st, W.what, f),
    made: (st: State, hh: Household, f: Farmstead, plan) => Records.foundOn(st, W.what, f, plan),
  });
}
// ---- the means ----
const farmOf = (st: State, hh: Household) => {
  const f = hh.dissolved || hh.farmstead === null ? null : st.farmsteads[hh.farmstead];
  return f && f.household === hh.id ? f : null;
};
// How much of a good household hh is to hold for workshop W: its loads, and before them what the household holds back, what is a buyer's
// and what it keeps for itself first
const needed = (st: State, hh: Household, W: Workshop, good: string) =>
  W.takes[good] + (W.kept ? W.kept(st, hh, good) : 0) + Stores.reserved(st, hh, good) + Targets.heldFor(st, hh, good);
const short = (st: State, hh: Household, W: Workshop, good: string) =>
  needed(st, hh, W, good) - Stores.heldOf(hh, good);
// What workshop W needs of household hh's stores, as data (sim/makings needs), one a good it takes, `k` the good. What it lacks is said
// from this list, so the words and the rule are one.
const needsOf = (st: State, hh: Household, W: Workshop): Prereq[] =>
  Object.keys(W.takes).map((good) => ({
    k: good,
    sort: 'material',
    have: Stores.heldOf(hh, good),
    need: needed(st, hh, W, good),
    unit: WORDS[good][1].split(' ')[0], // loads, or blooms
    met: short(st, hh, W, good) <= 1e-9,
  }));
// What it lacks of all its loads, in words ("a smithy needs 3 more loads of stone and 1 more bloom of iron"), or null for nothing
function lacks(st: State, hh: Household, W: Workshop) {
  const out = needsOf(st, hh, W)
    .filter((p) => !p.met)
    .map((p) => {
      const k = Math.ceil(p.need - p.have - 1e-9);
      return `${k} more ${WORDS[p.k][k === 1 ? 0 : 1]}`;
    });
  return out.length ? `a ${W.name} needs ${out.join(' and ')}` : null;
}
const none = (st: State, hh: Household, f: Farmstead, what: string) =>
  !Records.standing(st, f, what) && !Projects.underWay(st, hh.id, what);
// Why household hh, holding farm f, may not begin workshop W now, or null
function whyNot(st: State, hh: Household, f: Farmstead, W: Workshop) {
  if (Records.standing(st, f, W.what)) return `${f.name} has a ${W.name}`;
  if (Projects.underWay(st, hh.id, W.what)) return `the household has a ${W.name} under way`;
  return lacks(st, hh, W);
}
// ---- the head's reckoning ----
// What a load or a bloom is worth, in rations: a dug or gathered load its digging's hours, a metal custom's worth
const loadCost = (good: string) =>
  good === 'stone' || good === 'clay' ? DIG.hours * landRate() : Norms.norm('worth', good);
// What a workshop costs, in rations: its hours at the food an hour of land work brings, and its loads and timber
function costOf(W: Workshop) {
  let n = W.hours * landRate() + (W.timber || 0) * Norms.norm('worth', 'timber');
  for (const good in W.takes) n += W.takes[good] * loadCost(good);
  return n;
}
// The hours a year household hh's hands have for a craft beside its fields (sim/targets TARGET.spareHours each)
const spareHours = (st: State, hh: Household) => Targets.hands(st, hh) * Targets.TARGET.spareHours;
// What workshop W would bring household hh a year, in rations: what it saves and what neighbours pay, and what comes once spread over the
// years it is to be repaid in. An hour of craft beside the fields costs nothing; one taken from them costs what land work brings (Kim, 24
// Dec 2026).
function gainOf(st: State, hh: Household, f: Farmstead, W: Workshop) {
  if (W.ready && !W.ready(st, hh)) return 0;
  const b = W.brings(st, hh, f),
    income = b.saves + b.paid + (b.once || 0) / WORKSHOP.repay;
  if (!(income > 0)) return 0;
  return income - Math.max(0, b.hours + (Records.FACILITY[W.what].upkeep ?? 0) - spareHours(st, hh)) * landRate();
}
// What a furnace smelting metal `good` brings (Workshop.brings): the units a year its household uses (`yearly`) and, once, what it lacks of
// its target now, at custom's worth, which is what buying them costs; and what neighbours would pay for those no maker has taken on, each
// year or (`lasts`) once; less the charcoal each unit burns (`charcoal`, sacks). `hours`: a unit's, its ore's digging with them.
function smelting(
  st: State,
  hh: Household,
  o: { good: string; yearly: number; charcoal: number; hours: number; lasts?: boolean },
): Brings {
  const burnt = (o.charcoal * Norms.norm('worth', 'charcoal')) / Goods.goodOf('charcoal').quantum,
    own = Norms.norm('worth', o.good) - burnt,
    lack = Math.max(0, Targets.target(st, hh, o.good) - Stores.heldOf(hh, o.good)),
    ask = unserved(st, hh, o.good),
    pay = Math.max(0, ask.pay - ask.n * burnt),
    once = lack + (o.lasts ? ask.n : 0),
    yearly = o.yearly + (o.lasts ? 0 : ask.n);
  return {
    saves: o.yearly * own,
    paid: o.lasts ? 0 : pay,
    once: lack * own + (o.lasts ? pay : 0),
    hours: (yearly + once / WORKSHOP.repay) * o.hours,
  };
}
const repays = (W: Workshop, gain: number) => gain * WORKSHOP.repay >= costOf(W) - 1e-9;
// The household's best hand at a craft, of its members who may work, or null
function bestAt(st: State, hh: Household, craft: string) {
  const ids = hh.members.filter(
    (id) => st.pawns[id].alive && !st.pawns[id].retired && atLeast(st, st.pawns[id], 'youth'),
  );
  return ids.length ? Workmanship.maker(st, ids, craft) : null;
}
// Whether household hh is one to think of workshop W: its best hand at the craft is among the WORKSHOP.rivals most skilled of its rivals
// (the lower id first of equals), and none of them has one under way. Its rivals: the households within WORKSHOP.reach of its farm f with
// none of their own, that could take it up in its stead.
function foremost(st: State, hh: Household, f: Farmstead, W: Workshop) {
  if (!W.craft) return true;
  const craft = W.craft,
    skill = (o: Household) => {
      const id = bestAt(st, o, craft);
      return id === null ? -1 : Workmanship.skillFor(st, id, craft);
    };
  const mine = skill(hh);
  if (mine < 0) return false;
  let ahead = 0;
  for (const id of st.liveHouseholds || []) {
    const o = st.households[id],
      g = o === hh || o.holder === null ? null : farmOf(st, o);
    if (!g || stepsApart(st, f, g) > WORKSHOP.reach || Records.standing(st, g, W.what)) continue;
    if (W.rival && !W.rival(st, o, hh)) continue;
    if (Projects.underWay(st, o.id, W.what)) return false;
    const s = skill(o);
    if ((s > mine + 1e-9 || (Math.abs(s - mine) <= 1e-9 && o.id < hh.id)) && ++ahead >= WORKSHOP.rivals) return false;
  }
  return true;
}
// What household hh's head reckons workshop `what` would bring it a year where it means to build one, else 0: none standing or under way
// on its own farm, repaid in time, and its hands among the foremost
function wantedNow(st: State, hh: Household, what: string) {
  const W = SHOPS.get(what)!,
    f = farmOf(st, hh);
  if (!f || hh.holder === null || !none(st, hh, f, what)) return 0;
  if ((W.ready && !W.ready(st, hh)) || !foremost(st, hh, f, W)) return 0; // before the gain, which is dearer to reckon
  const gain = gainOf(st, hh, f, W);
  return repays(W, gain) ? gain : 0;
}
// @state household.workshops: {[what]: rations a year}: the workshops its head means to build and what it reckons each brings, as of its
//   last planning day (the stage below), absent for none; written only here
// @notstock household.workshops: what the head expects a year, no quantity held
// Whether household hh means to build workshop `what`, as its head reckoned at its last planning day
const wanted = (hh: Household, what: string) => !!hh.workshops && hh.workshops[what] > 0;
// @state household.goal: the workshop its head has set as the household's goal (Kim, 28 Dec 2026: the player picks the goal), absent for
//   none; its loads are gathered as those of one the head means to build, and it is begun by the head's own act. Written only here: the verb
//   setGoal, and ended at a season's review once it stands or is under way.
// @notstock household.goal: what is aimed at, no quantity held
// The goal of household hh, or null: none set, or the workshop stands or is under way
function goalOf(st: State, hh: Household) {
  const f = hh.goal === undefined ? null : farmOf(st, hh);
  return f && none(st, hh, f, hh.goal!) ? hh.goal! : null;
}
// @state household.commission: Commission, the one order it has taken of a neighbour (Kim, 28 Dec 2026), absent for none: a goal handed to
//   it, so the workshop it takes is gathered for as its own goal's, and its good is made beyond its need and kept for the one who ordered
//   (sim/targets holds). Written only here (commission), as sim/commission asks: taken, brought up to date once a day, ended.
// @notstock household.commission: what is promised, no quantity held
const commission = (hh: Household, c: Commission | undefined) => {
  hh.commission = c;
};
const commissionOf = (hh: Household) => hh.commission ?? null;
// The units of a good household hh has promised a neighbour, and those of them it holds
const promised = (hh: Household, good: string) => (hh.commission?.good === good ? hh.commission.n : 0);
// Of the units a neighbour has ordered of household hh, those it does not hold yet: the good and how many, or null with none to make
const toMake = (hh: Household) => {
  const c = hh.commission,
    n = c ? c.n - Stores.heldOf(hh, c.good) : 0;
  return c && n > 1e-9 ? { good: c.good, n } : null;
};
// The units of a good a neighbour makes for household hh to order, not handed over yet
function dueTo(st: State, hh: Household, good: string) {
  let n = 0;
  for (const id of st.liveHouseholds || []) {
    const c = st.households[id].commission;
    if (c && c.to === hh.id && c.good === good) n += c.n;
  }
  return n;
}
Targets.holds((_st, hh, good) => {
  const n = promised(hh, good);
  return n > 0 ? Math.min(n, Stores.heldOf(hh, good)) : 0;
});
// The workshops household hh gathers for: those its head means to build, its goal, and what a neighbour's order takes
const meant = (hh: Household) => {
  const out = Object.keys(hh.workshops ?? {});
  for (const what of [hh.goal, hh.commission?.what]) if (what && !out.includes(what)) out.push(what);
  return out;
};
// The most of a good any workshop household hh gathers for still lacks: `beside` the loads it holds
function lacking(st: State, hh: Household, good: string) {
  let n = 0;
  for (const what of meant(hh))
    if (SHOPS.get(what)!.takes[good]) n = Math.max(n, short(st, hh, SHOPS.get(what)!, good));
  return n;
}
// What household hh lacks of a bought good for a workshop its head means to build: `n`, and `over`, the rations it could cost beyond custom's
// worth and the workshop still repay it; the one with the most to spare, or null
function lacksFor(st: State, hh: Household, good: string) {
  let best: { n: number; over: number } | null = null;
  for (const what in hh.workshops) {
    const W = SHOPS.get(what)!,
      n = W.takes[good] ? short(st, hh, W, good) : 0,
      over = hh.workshops[what] * WORKSHOP.repay - costOf(W);
    if (n > 1e-9 && over >= 0 && (!best || over > best.over)) best = { n, over };
  }
  return best;
}
// What of a good (a metal) household hh keeps for the workshops it means to build, beside its own use of it (sim/ironwork's need)
function keeps(hh: Household, good: string) {
  let n = 0;
  for (const what of meant(hh)) n += SHOPS.get(what)!.takes[good] || 0;
  return n;
}
// It gathers the stone it lacks (sim/building wantsStone), and with no clay in its digging ground fetches it from up to a day's walk
const wantsStone = (st: State, hh: Household) => lacking(st, hh, 'stone') > 1e-9;
// What of a good its goal still lacks: its work (a stone trip, a burning, a smelting) is given out for that alone, whatever the year's targets
// say (its stone the player orders by the load, sim/building stonesGoal)
const goalLacks = (st: State, hh: Household, good: string) => {
  const what = goalOf(st, hh);
  return what !== null && SHOPS.get(what)!.takes[good] ? Math.max(0, short(st, hh, SHOPS.get(what)!, good)) : 0;
};
distantClay((st: State, hh: Household) => {
  let n = 0;
  for (const what of meant(hh)) n = Math.max(n, SHOPS.get(what)!.takes.clay || 0);
  return n;
});
// The household's planning day: its head reckons each workshop, and begins those it means to build whose loads are free
VB.reviewStage({
  at: 41,
  owner: 'sim/workshops',
  on: ['season'],
  note: 'the workshops reckoned, and one begun where it repays and its loads are held',
  run: (st: State, d) => {
    if (d.plan.holder.type !== 'household') return;
    const hh = st.households[d.plan.holder.id];
    let out: Record<string, number> | undefined;
    for (const what of SHOPS.keys()) {
      const gain = wantedNow(st, hh, what);
      if (gain > 0) (out ||= {})[what] = gain;
    }
    if (out || hh.workshops) hh.workshops = out;
    if (hh.goal !== undefined && goalOf(st, hh) === null) hh.goal = undefined;
    const f = farmOf(st, hh);
    if (!out || !f) return;
    for (const what in out)
      if (Projects.mayBegin(st, hh, what) && !whyNot(st, hh, f, SHOPS.get(what)!))
        issue(st, { actor: hh.holder!, verb: 'project', target: hh.id, args: { what }, source: 'pawn' });
  },
});
declare module './events.ts' {
  interface EventData {
    goalSet: { actor: number }; // a head set its household's goal, or took it back
  }
}
// The verb: a head sets its household's goal, a workshop its farm has neither standing nor under way, or none (null)
declare module '../types.ts' {
  interface VerbArgs {
    setGoal: { what: string | null };
  }
}
register('setGoal', {
  name: 'Set a goal',
  does: 'Set the workshop the household works towards, or none.',
  check: (st, c) => {
    const p = st.pawns[c.actor],
      hh = p && p.alive && p.household !== null ? st.households[p.household] : null,
      f = hh && hh.holder === c.actor ? farmOf(st, hh) : null,
      what = c.args.what;
    if (!hh || !f) return 'only the head of a farm sets its goal';
    if (what === null) return null;
    if (!SHOPS.has(what)) return `there is no workshop ${what}`;
    return none(st, hh, f, what) ? null : whyNot(st, hh, f, SHOPS.get(what)!);
  },
  run: (st, c) => {
    st.households[st.pawns[c.actor].household!].goal = c.args.what ?? undefined;
    emit(st, 'goalSet', { actor: c.actor }); // its work is posted at once (sim/plans)
  },
});
// The workshops as the page reads them (page/ui2smith): for household hhId's farm, each it has neither standing nor under way, with what it
// takes, its hours, its cost and what it would bring a year (rations), whether that repays it, and what is lacking to begin it now
function workshopsView(st: State, hhId: number) {
  const hh = st.households[hhId],
    f = hh ? farmOf(st, hh) : null;
  if (!f) return [];
  return [...SHOPS.values()]
    .filter((W) => none(st, hh, f, W.what))
    .map((W) => {
      const gain = gainOf(st, hh, f, W);
      return {
        what: W.what,
        hours: W.hours,
        takes: { ...W.takes, ...(W.timber ? { timber: W.timber } : {}) } as Record<string, number>,
        cost: costOf(W),
        gain: Math.max(0, gain),
        repays: repays(W, gain),
        lacks: lacks(st, hh, W),
      };
    });
}
const X_PAGE = ['workshopsView', 'goalOf'] as const;
export {
  X_PAGE as PAGE,
  WORKSHOP,
  SHOPS,
  declareWorkshop,
  workshopsView,
  wantedNow,
  gainOf,
  costOf,
  wanted,
  keeps,
  lacksFor,
  dueTo,
  toMake,
  wantsStone,
  goalOf,
  goalLacks,
  commission,
  commissionOf,
  promised,
  bestAt,
  spareHours,
  readsAsks,
  smelting,
  unserved,
};

// @sys sim/terms [social]: a marriage's terms (VB-276; design.md, Marriage as a negotiation: Terms): the dowry (hemföljd) the bride's house gives
import type { Household, State, Offer } from '../types.ts';
import * as VB from '../vb.ts';
import * as Norms from './norms.ts';
import { SHARES, DAY } from './rules.ts';
import { emit, on } from './events.ts';
import { fieldsOwned } from './ownership.ts';
import {
  spouseOf,
  childrenOf,
  farmPractice,
  personEvent,
  fullName,
  holdingOf,
  atHousehold,
  log,
  headedBy,
  played,
} from './records.ts';
import { herdsOf } from './herds.ts';
import { keepBack } from './fodder.ts';
import { payInAnimals, animalsFor, animalWorth } from './droving.ts';
import { payable } from './spare.ts';
import { setApart } from './hunger.ts';
import * as Stores from './stores.ts';
import * as Heirlooms from './heirlooms.ts';
import { declareDecision, type Prereq, type Effect } from './decisions.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import { opinionOf } from './relations.ts';
import * as Traits from './traits.ts';
import { byLand } from './villagehours.ts';
import { foodReach } from './foodneed.ts';
// The pawn fields this module owns, declared beside their code (the shared record is src/types.ts's Pawn; TypeScript merges them).
declare module '../types.ts' {
  interface Pawn {
    morningGift?: number;
    advance?: any;
    portion?: { household: number; t: number };
    dower?: any;
    giftGoods?: Lots;
  }
}
//   the couple's home, an advance on her share of its estate, and the morning gift (morgongåva) the groom's side books to her, hers if she
//   is widowed; both in customary worth (sim/norms), valued once when a match is offered, the dowry led and laid at the close
// @state pawn.advance: absent, or {household, n, full?}: the dowry a woman was given by household `household`, in rations of customary worth;
//   or the worth of a torp granted to a child of either sex by its household (sim/torpgrant, through addAdvance);
//   subtracted from her share when that household's estate is next divided (sim/heirs transfer: advanceOf, settleAdvance), then gone;
//   `full` where its custom pays a child's lot in full as it leaves (lotPaid 'full', Kim, 8 Dec 2026): the child then takes no part in
//   the division
// @state pawn.portion: absent, or {household, t}: a grown child of household `household` who left it for new land at t (sim/settle) and
//   may still be given a portion by its head (the Decision endow, until PORTION.days have passed)
// @state pawn.morningGift: absent, or the rations of customary worth booked to a wife at her marriage (from the groom's side)
// @state pawn.giftGoods: absent, or the goods of her morning gift or dower set aside as hers in the household she lives in, by kind (grain in
//   rations, animals in head; Kim, 26 Dec 2026): the household may eat the grain and has the use of the beasts, but neither
//   gives, sells nor pays with them; they go with her where she moves, and are free again when the gift or dower ends
// @state pawn.dower: absent, or {household, n}: a widow's morning gift, hers, owed by the household `household` she was widowed in:
//   counted out of the division at her husband's death (sim/heirs transfer, dowerOf), paid to the household she moves to from that one
//   (what it cannot pay above its reserve lapses), paid to her in grain if it dissolves first (dissolving), and ended by her death

// @tunable TERMS: a marriage's terms (VB-276; VB-233's proposals, inside Kim's answer of 9 November): the dowry is dowryShare of the
// bride's share of her house's movable worth; the morning gift the lesser of giftCap (a cow's customary worth) and giftShare of the
// groom's house's movable worth. The terms may be bargained over (Kim, 26 Dec 2026; sim/bargain weighs them)
const TERMS = Object.freeze({
  dowryShare: 0.5,
  giftCap: Norms.norm('worth', 'cattle/cow'),
  giftShare: 0.1,
});
// Goods named in the terms, by kind: `grain` in rations, an animal kind (ewe, heifer, steer, cow, ox) in head, a hanging by its grade
// (`hanging/<grade>`, sim/heirlooms) in pieces
export type Lots = Record<string, number>;
export type TermKey = 'dowry' | 'gift';
// A marriage's terms: the dowry and the morning gift, each a whole number of rations of customary worth, and, where they were bargained
// over, the goods either was named in (sim/bargain); the worth is then those goods'. `piece`: the grade of the hanging she brings by custom,
// its worth counted in the dowry. `home`: the household the couple is to live in where that is another than custom's, the offer's own (Kim,
// 27 Dec 2026: where they live is part of the proposal)
export type Agreed = {
  dowry: number;
  gift: number;
  home?: number;
  goods?: Partial<Record<TermKey, Lots>>;
  piece?: number;
};
// Terms as a side may set them: either or both, as a worth in rations or as goods, and the home; what is left out stays as it was
export type SetTerms = Partial<Record<TermKey, number | Lots>> & { home?: number };
const KEYS: readonly TermKey[] = ['dowry', 'gift'];
const live = (st: State, id: number | null): id is number =>
  id !== null && Number.isInteger(id) && !!st.households[id] && !st.households[id].dissolved;
VB.counter(
  'termsValued',
  'Households valued for a match offered, its dowry and its morning gift: two an offer (sim/terms, VB-276)',
);
// The metals laid by in household hh's chest (sim/chest): whole pieces, no more than its store holds; [good, pieces, worth of one]
// @reads household.chest: sim/chest, which gives the metal out, is loaded after this module
const inChest = (hh: Household) =>
  Object.entries(hh.chest ?? {}).map(([good, n]): [string, number, number] => [
    good,
    Math.min(n, Math.floor(Stores.heldOf(hh, good) + 1e-9)),
    Norms.norm('worth', good),
  ]);
// The chest at customary worth: savings, counted in an estate and a dowry (Kim, 26 Dec 2026)
const chestWorth = (hh: Household) => inChest(hh).reduce((sum, [, n, each]) => sum + n * each, 0);
// The pieces of household hh's chest that come nearest n rations from below, by good, and what they are worth
function chestLots(hh: Household, n: number) {
  let best: { lots: Lots; worth: number } = { lots: {}, worth: 0 };
  const pick = ([x, ...rest]: [string, number, number][], lots: Lots, worth: number) => {
    if (!x) {
      if (worth > best.worth) best = { lots, worth };
      return;
    }
    const [good, have, each] = x;
    for (let k = Math.min(have, Math.floor((n - worth + 1e-9) / each)); k >= 0; k--)
      pick(rest, k ? { ...lots, [good]: k } : lots, worth + k * each);
  };
  pick(inChest(hh), {}, 0);
  return best;
}
// Of n rations household hh owes, what its chest can pay, `promised` rations of it left for others
const fromChest = (hh: Household, n: number, promised = 0) =>
  hh.chest ? chestLots(hh, Math.min(n, chestWorth(hh) - promised)).worth : 0;
// ---- the valuation: one a household (VB.count.termsValued) ----
// Household hh's estate as its inheritance divides it (sim/heirs transfer; one reckoning, VB-276): the fields it owns (sim/ownership,
// VB-311) and its grain at SHARES' rates, its livestock and the house's hangings at customary worth (Kim, 8 and 27 Dec 2026), less
// `less` (a widow's dower), never below nothing
function estateWorth(st: State, hh: Household, less = 0) {
  VB.count.termsValued++;
  return Math.max(
    0,
    fieldsOwned(st, hh.id) * SHARES.perField +
      Stores.grainOf(hh) * SHARES.perGrain +
      herdWorth(st, hh) +
      chestWorth(hh) +
      Heirlooms.freeWorth(st, hh) -
      less,
  );
}
// An heir's weight in a division under custom cu: a daughter's half where the custom halves it
const shareWeight = (st: State, cu: ReturnType<typeof farmPractice>, q: number) =>
  cu.daughterShare === 'half' && st.pawns[q].sex === 'f' ? 1 : 2;
// Household hh's movable worth in rations of customary worth: its grain (rations are the unit of account), its livestock by kind
// (a calf, with no worth in the table, counts nothing) and the house's hangings, what a dowry is paid in. Reads only.
function movableWorth(st: State, hh: Household) {
  VB.count.termsValued++;
  if (!hh || hh.dissolved) return 0;
  return Stores.grainOf(hh) + herdWorth(st, hh) + Heirlooms.freeWorth(st, hh);
}
// Household hh's livestock at its customary worth, by kind (a calf or a bull counts nothing); an estate counts it (Kim, 8 Dec 2026) as a
// dowry is paid in it. Reads only.
function herdWorth(st: State, hh: Household) {
  if (!hh || hh.dissolved) return 0;
  let n = 0;
  for (const hd of herdsOf(st, hh))
    if (hd.species === 'cattle') for (const h of hd.head) n += Norms.customWorth('cattle/' + h.kind) ?? 0;
    else if (hd.species === 'sheep') n += (hd.ewes + hd.rams + hd.lambs) * Norms.norm('worth', 'sheep');
  return n;
}
// The household pawn id lives in as a son or daughter of the house (a child of its holder, the holder's spouse or the holder's parent;
// not in service, not its holder), or null: the house that gives her dowry (sim/records spokesmanOf's rule, whoever makes the match)
function houseOf(st: State, id: number) {
  const p = st.pawns[id];
  if (p.household === null || p.servant || !live(st, p.household)) return null;
  const hh = st.households[p.household];
  return childOf(st, id, hh) ? hh : null;
}
// Whether pawn id is a son or daughter of household hh: a child of its holder, the holder's spouse or the holder's parent, not its holder
function childOf(st: State, id: number, hh: Household) {
  const p = st.pawns[id],
    h = hh.holder;
  if (h === null || h === id) return false;
  const hp = st.pawns[h],
    sp = spouseOf(st, h),
    of = (q: number | null) =>
      q !== null && q !== undefined && (q === h || q === sp || q === hp.father || q === hp.mother);
  return of(p.father) || of(p.mother);
}
// Pawn id's share of household hh's estate as its inheritance custom would divide it today (sim/heirs transfer: estateWorth, shareWeight)
// among the holder's living children (and id), nothing where one heir takes all
function shareOf(st: State, hh: Household, id: number) {
  const cu = farmPractice(st, st.farmsteads[hh.farmstead]);
  if (cu.heirCount === 'one') return 0;
  const kids = new Set(childrenOf(st, hh.holder).filter((q) => st.pawns[q].alive && !paidOut(st, q, hh)));
  kids.add(id);
  let total = 0;
  for (const q of kids) total += shareWeight(st, cu, q);
  return Math.round((estateWorth(st, hh, dowerOf(st, spouseOf(st, hh.holder), hh)) * shareWeight(st, cu, id)) / total);
}
// The part of a child's lot household hh gives as the child leaves, by its custom lotPaid (Kim, 8 Dec 2026): none where the lot waits
// for the parents' death, TERMS.dowryShare of it where part is paid as the child leaves, all of it where it is paid in full then
const leaving = (st: State, hh: Household) => {
  const paid = farmPractice(st, st.farmsteads[hh.farmstead]).lotPaid;
  return paid === 'death' ? 0 : paid === 'full' ? 1 : TERMS.dowryShare;
};
// Whether a child given by household hh as it leaves is paid out by that, its lot settled (the custom lotPaid 'full')
const paysOut = (st: State, hh: Household) => farmPractice(st, st.farmsteads[hh.farmstead]).lotPaid === 'full';
// The default terms of a match of man and woman to live in household `home`: {dowry, gift}, whole rations of customary worth. The
// dowry is given by her house, none where she has none or it is the home itself, and a hanging comes on top of it by custom
// (sim/heirlooms customary; Kim, 27 Dec 2026); the gift is booked by his (his house, the household he holds, else the home).
function defaults(st: State, man: number, woman: number, home: number): Agreed {
  const from = dowryHouse(st, woman, home),
    piece = from ? Heirlooms.customary(Heirlooms.freeOf(st, from), Infinity).indexOf(1) : -1,
    dowry = from ? shareOf(st, from, woman) * leaving(st, from) : 0,
    his = giftHouse(st, man, home),
    gift = his ? Math.min(TERMS.giftCap, movableWorth(st, his) * TERMS.giftShare) : 0;
  const t = { dowry: Math.round(dowry), gift: Math.round(gift) };
  return piece < 0 ? t : { ...t, dowry: t.dowry + Heirlooms.worthOf(piece), piece };
}
// The goods terms are named in, the most worth first, and one's customary worth
const ANIMALS = ['ox', 'cow', 'heifer', 'steer', 'ewe'];
const PIECES = [...Heirlooms.KEYS].reverse(); // the finest first
const NAMED = [...PIECES, ...ANIMALS, 'grain'];
const lotWorth = (good: string) =>
  good === 'grain' ? 1 : PIECES.includes(good) ? Heirlooms.worthOf(Heirlooms.gradeOf(good)) : animalWorth(good);
// The hangings among `lots`, by grade
const piecesIn = (lots: Lots = {}) => Heirlooms.KEYS.map((k) => lots[k] || 0);
const worthOf = (lots: Lots) => Object.entries(lots).reduce((n, [good, k]) => n + k * lotWorth(good), 0);
// Terms `t` with `set` written over them: a worth names no goods, goods set the worth
function withSet(t: Agreed, set: SetTerms): Agreed {
  const out: Agreed = { dowry: t.dowry, gift: t.gift, ...(t.home === undefined ? {} : { home: t.home }) },
    goods: Partial<Record<TermKey, Lots>> = { ...t.goods };
  for (const k of KEYS) {
    const v = set[k];
    if (v === undefined) continue;
    if (typeof v === 'number') {
      out[k] = Math.round(v);
      delete goods[k];
    } else {
      goods[k] = Object.fromEntries(NAMED.filter((g) => v[g] > 0).map((g) => [g, v[g]]));
      out[k] = worthOf(v);
    }
  }
  if (Object.keys(goods).length) out.goods = goods;
  if (t.piece !== undefined && set.dowry === undefined) out.piece = t.piece;
  return out;
}
// The household the couple of match offer o is to live in: the one its terms name, else custom's
const homeAt = (o: Pick<Offer, 'gives' | 'terms'>): number => o.terms?.home ?? o.gives.home;
// Terms `t` of match offer o with `set` written over them, and `norms`, what custom gives at the home they name: another home begins from
// its own defaults, what was named for the last one dropped (a dowry is led from another house, or none is)
function changed(st: State, o: Pick<Offer, 'gives' | 'wants' | 'norms'>, t: Agreed, set: SetTerms) {
  const to = set.home;
  if (to === undefined || to === (t.home ?? o.gives.home)) return { terms: withSet(t, set), norms: o.norms || t };
  const norms: Agreed = {
    ...defaults(st, o.gives.man, o.wants.woman, to),
    ...(to === o.gives.home ? {} : { home: to }),
  };
  return { terms: withSet(norms, set), norms };
}
// The terms of match offer o (its man, woman and home read), `set` the asking side's own terms, if any: {terms, norms (the defaults,
// only where the terms differ from them)}, or why not
function termsFor(st: State, o: Offer, set: SetTerms | null | undefined): string | { terms: Agreed; norms?: Agreed } {
  const why = setWhy(set);
  if (why) return why;
  const d = defaults(st, o.gives.man, o.wants.woman, o.gives.home);
  if (set === undefined || set === null) return { terms: d };
  const { terms: t, norms: n } = changed(st, o, d, set);
  return t.dowry === n.dowry && t.gift === n.gift && !t.goods ? { terms: n } : { terms: t, norms: n };
}
// Why `set` is not terms a side may set, or null; values nothing (the offer's check: sim/marriage matchWhy)
function setWhy(set: unknown) {
  if (set === undefined || set === null) return null;
  if (typeof set !== 'object') return `terms are not ${JSON.stringify(set)}`;
  for (const [k, v] of Object.entries(set)) {
    if (k === 'home') {
      if (!Number.isInteger(v)) return `a home cannot be ${JSON.stringify(v)}`;
      continue;
    }
    if (k !== 'dowry' && k !== 'gift') return `terms name no ${k}`;
    const word = k === 'dowry' ? 'dowry' : 'morning gift';
    if (typeof v === 'number') {
      if (!(Number.isFinite(v) && v >= 0)) return `a ${word} cannot be ${v}`;
    } else if (!v || typeof v !== 'object') return `a ${word} cannot be ${JSON.stringify(v)}`;
    else
      for (const [good, n] of Object.entries(v))
        if (!NAMED.includes(good) || !(Number.isInteger(n) && (n as number) >= 0))
          return `a ${word} cannot name ${n} ${good}`;
  }
  return null;
}
// The household that gives a match's dowry (null: none is given, nor over the sea, where nothing is led or borne with her yet)
// and the one its morning gift is booked by
const dowryHouse = (st: State, woman: number, home: number) => {
  const from = houseOf(st, woman);
  if (!from || from.id === home || !live(st, home)) return null;
  const village = (hh: Household) => st.farmsteads[hh.farmstead].village;
  return byLand(st, village(from), village(st.households[home])) ? from : null;
};
const giftHouse = (st: State, man: number, home: number) =>
  houseOf(st, man) || holdingOf(st, man) || (live(st, home) ? st.households[home] : null);
// What household `from` could name in the terms now: its grain above its floor and its animals, one cow kept (sim/droving's rule for what a
// household may give), and the house's hangings, less what is a wife's there. Animals must be such as `to` can lead home; `to` null: they stay where they are.
function spareOf(st: State, from: Household | null, to: Household | null): Lots {
  const out: Lots = {};
  if (!from || from.dissolved) return out;
  const can = to === null ? null : new Set(animalsFor(st, from, to, Infinity).map((a) => a.kind)),
    held: Lots = {};
  for (const hd of herdsOf(st, from))
    if (hd.species === 'cattle') for (const h of hd.head) held[h.kind] = (held[h.kind] || 0) + 1;
    else if (hd.species === 'sheep') held.ewe = (held.ewe || 0) + hd.ewes;
  for (const k of Object.keys(held)) held[k] -= Math.max(k === 'cow' ? 1 : 0, setAside(st, from, k));
  Heirlooms.freeOf(st, from).forEach((n, grade) => {
    if (n > 0) out[Heirlooms.KEYS[grade]] = n;
  });
  for (const k of ANIMALS) if (held[k] > 0 && (can === null || can.has(k))) out[k] = held[k];
  const g = payable(st, from);
  if (g > 0) out.grain = g;
  return out;
}
// `lots` with goods of worth `n` more named, from what is spare: grain first, then the animals that come nearest without falling short,
// then the hangings so, or all there is
function moreOf(lots: Lots, spare: Lots, n: number): Lots {
  const out = { ...lots },
    left = (g: string) => (spare[g] || 0) - (out[g] || 0),
    add = (g: string, k: number) => (out[g] = (out[g] || 0) + k);
  let due = Math.ceil(n);
  const g = Math.min(due, left('grain'));
  if (g > 0) {
    add('grain', g);
    due -= g;
  }
  while (due > 0) {
    const beasts = ANIMALS.filter((k) => left(k) > 0),
      kinds = beasts.length ? beasts : PIECES.filter((k) => left(k) > 0);
    if (!kinds.length) break;
    const enough = kinds.filter((k) => lotWorth(k) >= due),
      k = enough.length ? enough[enough.length - 1] : kinds[0]; // the least that covers it, else the most there is
    add(k, 1);
    due -= lotWorth(k);
  }
  return out;
}
// `lots` with goods of worth `n` less: grain first, then the least animals, a hanging last
function lessOf(lots: Lots, n: number): Lots {
  const out = { ...lots };
  let due = Math.ceil(n);
  for (const g of ['grain', ...NAMED.filter((k) => k !== 'grain').reverse()])
    while (due > 0 && out[g] > 0) {
      const k = g === 'grain' ? Math.min(due, out[g]) : 1;
      out[g] -= k;
      due -= k * lotWorth(g);
      if (!out[g]) delete out[g];
    }
  return out;
}
// The goods side `k` of terms `t` stands for: those named, or, for a worth alone, what it would be paid in (pay's order: the hanging a
// bride brings by custom, the animals of most worth, then grain; what the house could not spare counted as grain)
function namedIn(t: Agreed, k: TermKey, spare: Lots): Lots {
  const named = t.goods && t.goods[k];
  if (named) return { ...named };
  const out: Lots = k === 'dowry' ? broughtOf(spare, t.dowry) : {};
  let due = t[k] - worthOf(out);
  for (const g of [...ANIMALS, 'grain']) {
    const n =
      g === 'grain' ? Math.round(due) : g === 'ewe' ? 0 : Math.min(spare[g] || 0, Math.floor(due / lotWorth(g)));
    if (n > 0) {
      out[g] = n;
      due -= n * lotWorth(g);
    }
  }
  return out;
}
// The hanging a bride brings by custom, of a dowry worth `most`, from a house that can spare those in `spare`
function broughtOf(spare: Lots, most: number): Lots {
  const g = Heirlooms.customary(piecesIn(spare), most).indexOf(1);
  return g < 0 ? {} : { [Heirlooms.KEYS[g]]: 1 };
}
// ---- what moves, and only by a journey (Kim, 16 November: nothing teleports) ----
// Household `from` gives household `to` up to n rations of customary worth, from the cells of most worth first (Kim, 16 November,
// 13.5): an ox, a cow, a heifer, a steer, each left at `from`'s farm until one of `to` leads it home (sim/droving, VB-674: it keeps a
// cow and its winter's hay); then grain above its floor (its seed and some days' food), laid at `from`'s house and
// borne or fetched (sim/gifts layStart, VB-675) unless the two share a farmstead; then ewes. Returns the rations given. id: the woman
// it is hers by (the stores' reason, a share). `named`: the goods the terms named, their animals led first; `gone`: filled with what was given
function pay(st: State, from: Household, to: Household, n: number, id: number, named: Lots = {}, gone: Lots = {}) {
  let paid = 0;
  const lead = (kind: string, most: number) => {
      const got = payInAnimals(st, from, to, most, [kind]);
      if (got > 0) gone[kind] = (gone[kind] || 0) + Math.round(got / animalWorth(kind));
      paid += got;
    },
    bear = (most: number) => {
      const got = payGrain(st, from, to, most, id);
      if (got > 0) gone.grain = (gone.grain || 0) + got;
      paid += got;
    };
  for (const kind of ANIMALS) if (named[kind] > 0) lead(kind, Math.min(n - paid, named[kind] * animalWorth(kind)));
  if (named.grain > 0) bear(Math.min(n - paid, named.grain));
  paid += payChest(st, from, to, n - paid);
  for (const kind of ['ox', 'cow', 'heifer', 'steer']) lead(kind, n - paid);
  bear(n - paid);
  lead('ewe', n - paid);
  return paid;
}
// Of n rations, the part paid from `from`'s chest: the metal's part of what the house has to give from, to the nearest bloom (sim/chest
// gives the pieces)
function payChest(st: State, from: Household, to: Household, n: number) {
  const held = from.chest ? chestWorth(from) : 0;
  if (!(held > 0)) return 0;
  const part = (n * held) / (held + movableWorth(st, from)) + Norms.norm('worth', 'metal/iron') / 2,
    gave: number[] = [];
  emit(st, 'chestGiven', { from, to, most: Math.min(n, part), gave });
  return gave[0];
}
// Up to n rations of the grain `from` can pay with (sim/spare), laid at its house to be borne to `to`'s; returns the rations given
function payGrain(st: State, from: Household, to: Household, n: number, id: number) {
  const g = Math.min(Math.floor(n), payable(st, from));
  if (!(g > 0)) return 0;
  Stores.move(st, from, to, 'grain', g, { kind: 'share', pawn: id }); // an advance on a share, or a widow's own
  if (from.farmstead !== to.farmstead) emit(st, 'startLaid', { hh: to, piles: [[from.id, g]] });
  return g;
}
// ---- a wife's morning gift, set aside as hers (Kim, 26 Dec 2026: a promise costs what it names) ----
// What is hers of `good` in household hh: her gift's, a wife's or a widow's (few: a household has one or two)
function setAside(st: State, hh: Household, good: string) {
  let n = 0;
  for (const id of hh.members) {
    const g = st.pawns[id].giftGoods;
    if (g) n += g[good] || 0;
  }
  return n;
}
// Held back from all the household gives and pays (sim/hunger keptOf, sim/herds), but eaten as its own grain is: no more than it has left
setApart((st, hh) => {
  const n = setAside(st, hh, 'grain');
  return n > 0 ? Math.min(n, Stores.grainOf(hh)) : 0;
});
keepBack(setAside);
const plus = (a: Lots | undefined, b: Lots) => {
  const out: Lots = { ...a };
  for (const g of Object.keys(b)) out[g] = (out[g] || 0) + b[g];
  return out;
};
const none = (lots: Lots) => !Object.values(lots).some((n) => n > 0);
const BEASTS: Record<string, [string, string]> = {
  ox: ['an ox', 'oxen'],
  cow: ['a cow', 'cows'],
  heifer: ['a heifer', 'heifers'],
  steer: ['a steer', 'steers'],
  ewe: ['a ewe', 'ewes'],
};
const lotWord = (g: string, n: number) =>
  PIECES.includes(g)
    ? Heirlooms.wordOf(Heirlooms.gradeOf(g), n)
    : g === 'grain'
      ? `${n} rations of grain`
      : n === 1
        ? BEASTS[g][0]
        : `${n} ${BEASTS[g][1]}`;
const lotWords = (lots: Lots) =>
  NAMED.filter((g) => lots[g] > 0)
    .map((g) => lotWord(g, lots[g]))
    .join(', ');
// The gift of terms t set aside at the couple's home `to`: led and borne there by land from the groom's house `hisId` (giftHouse, before the
// wedding), or out of the home's own where that is it. What it cannot spare is not set aside, and stays a sum owed her as a widow. Returns
// the goods.
function giftAside(st: State, woman: number, t: Agreed, to: Household, hisId: number | null) {
  const out: Lots = {};
  if (!live(st, hisId)) return out;
  const his = st.households[hisId],
    here = his === to;
  if (!here && !byLandTo(st, his, to)) return out;
  const spare = spareOf(st, his, here ? null : to),
    named = namedIn(t, 'gift', spare);
  if (!here) pay(st, his, to, t.gift - worthOf(pieceLots(piecesIn(named))), woman, named, out);
  else for (const g of [...ANIMALS, 'grain']) if (named[g] > 0 && spare[g] > 0) out[g] = Math.min(named[g], spare[g]);
  const given = pieceLots(Heirlooms.giveNamed(st, his, woman, piecesIn(named))); // after the grain, which another fetches
  return { ...out, ...given };
}
const pieceLots = (n: Heirlooms.Pieces): Lots =>
  Object.fromEntries(Heirlooms.KEYS.flatMap((k, g) => (n[g] > 0 ? [[k, n[g]]] : [])));
const byLandTo = (st: State, a: Household, b: Household) =>
  byLand(st, st.farmsteads[a.farmstead].village, st.farmsteads[b.farmstead].village);
// ---- the close of a match (sim/marriage settleMatch): the terms `t` of the married match of man and woman, her house before the
// marriage `fromId`, and the one that gives the morning gift, `hisId` (giftHouse, read before it) ----
function settle(st: State, man: number, woman: number, t: Agreed, fromId: number | null, hisId: number | null = null) {
  const w = st.pawns[woman],
    to = live(st, w.household) ? st.households[w.household] : null;
  if (t.gift > 0) {
    const aside = to ? giftAside(st, woman, t, to, hisId) : {},
      goods = Object.fromEntries(Object.entries(aside).filter(([k]) => !PIECES.includes(k))),
      owed = t.gift - (worthOf(aside) - worthOf(goods)); // a hanging is hers outright (sim/heirlooms), the rest as a widow
    if (owed > 0) w.morningGift = (w.morningGift || 0) + owed;
    if (!none(goods)) w.giftGoods = plus(w.giftGoods, goods); // a widow wed again keeps what was hers
    const hers = none(aside) ? '' : `, set aside as hers: ${lotWords(aside)}`,
      text = `Was given a morning gift worth ${t.gift} by ${fullName(st.pawns[man])}${hers}`;
    personEvent(st, woman, 'share', text, { n: t.gift, other: man, ...(to ? atHousehold(st, to) : {}) });
  }
  if (!(t.dowry > 0) || !to || !live(st, fromId) || fromId === to.id) return;
  const from = st.households[fromId];
  // nothing is led or borne over the sea with her yet: she marries without one
  if (!byLandTo(st, from, to)) return;
  const free = Heirlooms.freeOf(st, from),
    named = (t.goods && t.goods.dowry) || broughtOf(pieceLots(free), t.dowry),
    has = piecesIn(named).map((n, g) => Math.min(n, free[g])),
    // the hanging of custom is owed as itself alone: one gone since the yes is not made good in grain
    due = t.dowry - (t.piece === undefined ? 0 : Heirlooms.worthOf(t.piece) - Heirlooms.total(has)),
    rest = pay(st, from, to, due - Heirlooms.total(has), woman, named),
    pieces = Heirlooms.giveNamed(st, from, woman, has), // after the grain, which another fetches: she bears these herself
    paid = rest + Heirlooms.total(pieces);
  if (!(paid > 0)) return;
  addAdvance(st, woman, fromId, paid);
  const name = st.farmsteads[from.farmstead].name;
  personEvent(
    st,
    woman,
    'share',
    `Was given a dowry worth ${paid} from ${name}${paid < t.dowry ? ` (of ${t.dowry} agreed)` : ''}, an advance on her share` +
      (none(pieceLots(pieces)) ? '' : `, with ${lotWords(pieceLots(pieces))}`),
    { n: paid, other: from.holder, ...atHousehold(st, to) },
  );
}
// ---- the inheritance's reads (sim/heirs transfer) ----
const advanceOf = (st: State, id: number, hh: Household) => {
  const a = st.pawns[id].advance;
  return a && a.household === hh.id ? a.n : 0;
};
// Household hh gives pawn id an advance of n rations on its share of hh's estate (a dowry paid, a torp granted: sim/torpgrant). An advance
// on another household's estate is replaced: a pawn carries one.
function addAdvance(st: State, id: number, hh: number, n: number) {
  const p = st.pawns[id],
    same = p.advance && p.advance.household === hh,
    full = paysOut(st, st.households[hh]) || (same && p.advance.full);
  p.advance = { household: hh, n: (same ? p.advance.n : 0) + n, ...(full ? { full: true } : {}) };
}
// Whether pawn id's lot of household hh's estate was paid in full as it left (the custom lotPaid 'full'): it takes no part in the division
const paidOut = (st: State, id: number, hh: Household) => {
  const a = st.pawns[id].advance;
  return !!a && a.household === hh.id && !!a.full;
};
// Of `kin` (the heir's siblings), those living who share in household hh's estate as it is divided: not one whose lot was paid in full
// as it left (the custom lotPaid 'full'), whose advance is spent by the division all the same
function sharers(st: State, hh: Household, kin: number[]) {
  const live = kin.filter((q) => st.pawns[q].alive),
    out = live.filter((q) => paidOut(st, q, hh));
  for (const q of out) settleAdvance(st, q, hh);
  return live.filter((q) => !out.includes(q));
}
// The advance of pawn id on household hh is spent: its estate has been divided
function settleAdvance(st: State, id: number, hh: Household) {
  if (advanceOf(st, id, hh) > 0) st.pawns[id].advance = undefined;
}
// The dower widow id is owed by household hh, or 0
const dowerOf = (st: State, id: number, hh: Household) => {
  const d = id === null || id === undefined ? null : st.pawns[id].dower;
  return d && hh && d.household === hh.id ? d.n : 0;
};
// A husband's death: his widow's morning gift is hers, owed by the household she is widowed in (before the union ends and the farm is
// divided). A widow's death ends her dower and a wife's her gift: what was hers lies in her household, which is her estate.
on('died', 'sim/terms', (st: State, e) => {
  const p = st.pawns[e.pawn];
  p.dower = undefined;
  p.morningGift = undefined;
  p.giftGoods = undefined;
  const sp = spouseOf(st, e.pawn),
    w = sp === null ? null : st.pawns[sp];
  if (!w || !w.alive || !((w.morningGift ?? 0) > 0) || !live(st, w.household)) return; // the goods set aside stay hers
  const hh = st.households[w.household];
  w.dower = { household: hh.id, n: dowerOf(st, sp, hh) + w.morningGift };
  w.morningGift = undefined;
});
// Household hh dissolves (sim/heirs, before its estate is taken): a widow of it holding her dower is paid it in its grain, into her
// own hands as a share is (what it lacks lapses), before she is placed elsewhere; so no later household owes it
function dissolving(st: State, hh: Household) {
  for (const id of hh.members) {
    const p = st.pawns[id],
      n = dowerOf(st, id, hh);
    p.giftGoods = undefined; // the house has nothing more to hold back
    if (!p.dower) continue;
    p.dower = undefined;
    const g = Math.min(n, Math.floor(Stores.grainOf(hh)));
    if (!(g > 0)) continue;
    Stores.move(st, hh, p, 'grain', g, { kind: 'share', pawn: id });
    personEvent(
      st,
      id,
      'share',
      `Took her morning gift, ${g} rations${g < n ? ` of ${n}` : ''}, as ${st.farmsteads[hh.farmstead].name} broke up`,
      {
        n: g,
        ...atHousehold(st, hh),
      },
    );
  }
}
// One who moves to another household takes her gift's goods with her, a widow her whole dower, paid by the one she leaves (after its
// journey is set out, so that she bears what is laid: sim/journeys subscribes first)
on('rehoused', 'sim/terms', (st: State, e) => {
  const p = st.pawns[e.a.id],
    n = e.old ? dowerOf(st, p.id, e.old) : 0,
    hers = p.giftGoods;
  if (e.old === e.hh) return;
  p.giftGoods = undefined;
  if (!e.old || e.old.dissolved || e.hh.dissolved) return;
  // a wife moving with her husband takes what was set aside for her, by land
  if (!(n > 0) && !(hers && p.morningGift && byLandTo(st, e.old, e.hh))) return;
  p.dower = undefined;
  const gone: Lots = {},
    paid = pay(st, e.old, e.hh, Math.max(n, hers ? worthOf(hers) : 0), p.id, hers, gone);
  if (p.morningGift && !none(gone)) p.giftGoods = gone;
  if (paid > 0 && n > 0)
    personEvent(
      st,
      p.id,
      'share',
      `Took her morning gift, worth ${paid}${paid < n ? ` of ${n}` : ''}, from ${st.farmsteads[e.old.farmstead].name}`,
      { n: paid, ...atHousehold(st, e.hh) },
    );
});
// ---- a portion for a child leaving for new land (the Decision endow; docs/plans/decisions.md; Kim, 8 Dec 2026) ----
// A grown son or daughter who leaves the household for new land (sim/settle's leave: a move for 'settle') may be given a portion by its
// head: the part of its lot its custom lotPaid pays as a child leaves (as a dowry is: none where the lot waits for the parents' death),
// in grain only (a settler leads no animals away), and only what the household can spare above its reserve; the rest is never owed. It
// is booked as an advance on the child's share (addAdvance). A head not played weighs it at its season review (VB-1793, sim/decisions)
// and takes it past DECIDE.take while the offer stands; a head with a controller (the player's) may give it for PORTION.days.

// @tunable PORTION (Kim, 11 Dec 2026): days, the hours after the child left in which its head may still give the portion (a year)
const PORTION = { days: 48 * DAY };
// @tunable GIVE (VB-1793; Kim's answers of 11 Dec pending): a head not played weighs a gift to its child (a torp granted, sim/torpgrant;
// a portion given) at base + opinion x its opinion of the child (-1 to 1) + generosity x its generosity (0 to 1); sim/decisions takes it
// from DECIDE.take. A portion that would leave the household short of food to the harvest weighs nothing.
const GIVE = { base: 0.4, opinion: 0.4, generosity: 0.2 };
const giftWeight = (st: State, head: number, child: number) =>
  GIVE.base + GIVE.opinion * opinionOf(st, head, child) + GIVE.generosity * Traits.of(st, head, 'generosity');
M_sim_eventkinds.eventKinds('sim/terms', {
  portionDue: { group: 'land' }, // the played head may give a portion to a child who left for new land
  portionGiven: { group: 'land' },
});
VB.counter(
  'portionsGiven',
  'Portions given by heads to a child leaving for new land, through the Decision endow (sim/terms)',
);
// What household hh owes pawn id as it leaves, in rations of customary worth: its lot's part paid at leaving, less what it was advanced
const lotDue = (st: State, hh: Household, id: number) =>
  Math.max(0, Math.round(shareOf(st, hh, id) * leaving(st, hh)) - advanceOf(st, id, hh));
// The children of head id and of its spouse, those a portion is for: not its brothers and sisters, whose share was theirs as it took over
const childrenOfHead = (st: State, id: number) => [
  ...new Set([...childrenOf(st, id), ...childrenOf(st, spouseOf(st, id) ?? id)]),
];
// The children who left head id's household for new land and may still be given a portion
const waiting = (st: State, id: number) => {
  const hh = headedBy(st, id);
  if (!hh) return [];
  return childrenOfHead(st, id).filter((q) => {
    const p = st.pawns[q].portion;
    return st.pawns[q].alive && !!p && p.household === hh.id && st.t - p.t <= PORTION.days;
  });
};
// The portion head id gives child `to` now: what is due, as far as the household can spare it
const portionOf = (st: State, id: number, to: number) => {
  const hh = headedBy(st, id);
  return hh ? Math.min(lotDue(st, hh, to), payable(st, hh)) : 0;
};
declareDecision('endow', {
  label: 'Give a portion',
  icon: 'grain',
  who: (st, id) => waiting(st, id).length > 0,
  options: (st, id) => waiting(st, id).map((to) => ({ to })),
  prereqs: (st, id, a: any) => {
    const can = Number.isInteger(a.to) && waiting(st, id).includes(a.to),
      n = can ? portionOf(st, id, a.to) : 0;
    const P: Prereq[] = [
      { k: 'left for new land', sort: 'position', have: can ? 1 : 0, need: 1, unit: '', met: can },
      { k: 'grain to spare', sort: 'material', have: n, need: 1, unit: 'rations', met: n >= 1 },
    ];
    return P;
  },
  weigh: (st, id, a: any) => {
    const hh = headedBy(st, id);
    if (!hh || !Number.isInteger(a.to)) return 0;
    const r = foodReach(st, hh);
    return r.held - portionOf(st, id, a.to) < r.reach ? 0 : giftWeight(st, id, a.to);
  },
  lapses: (st, id, a: any) => {
    const p = Number.isInteger(a.to) ? st.pawns[a.to].portion : null;
    return p ? p.t + PORTION.days : null;
  },
  preview: (st, id, a: any) => {
    if (!Number.isInteger(a.to)) return null;
    const to = a.to as number,
      n = portionOf(st, id, to),
      due = headedBy(st, id) ? lotDue(st, headedBy(st, id)!, to) : 0;
    const E: Effect[] = [
      { k: 'given', pawn: to, good: 'grain', n, ...(n < due ? { due } : {}) },
      { k: 'counted', pawn: to, n },
    ];
    return E;
  },
  take: (st, id, a: any) => {
    const hh = headedBy(st, id)!,
      to = a.to as number,
      p = st.pawns[to],
      n = portionOf(st, id, to);
    p.portion = undefined;
    const into = p.household !== null && live(st, p.household) ? st.households[p.household] : null;
    if (into && into !== hh) {
      Stores.move(st, hh, into, 'grain', n, { kind: 'share', pawn: to });
      if (hh.farmstead !== into.farmstead) emit(st, 'startLaid', { hh: into, piles: [[hh.id, n]] });
    } else Stores.move(st, hh, p, 'grain', n, { kind: 'share', pawn: to }); // into its own hands, as a share is
    addAdvance(st, to, hh.id, n);
    VB.count.portionsGiven++;
    personEvent(st, to, 'share', `Was given a portion of ${n} rations of grain, an advance on the share`, {
      n,
      other: id,
      ...atHousehold(st, hh),
    });
    log(st, `${fullName(st.pawns[id])} gives ${fullName(p)} a portion of ${n} rations for the new land.`, {
      kind: 'portionGiven',
      pawn: id,
      ...atHousehold(st, hh),
    });
    return `Gave ${fullName(p)} a portion of ${n} rations`;
  },
});
// A grown son or daughter leaves its household for new land (sim/heirs moveTo, the move for 'settle'): one with a part of its lot due
// waits for its head's portion: the played head is told; a head not played weighs it at its season review (sim/decisions).
on('rehoused', 'sim/terms', (st: State, e) => {
  const old: Household | null = e.old,
    id = e.a.id,
    p = st.pawns[id];
  if (e.carry || !old || old.dissolved || old === e.hh || old.holder === null || p.role === 'child') return;
  if (!childrenOfHead(st, old.holder).includes(id) || !(lotDue(st, old, id) > 0)) return;
  p.portion = { household: old.id, t: st.t };
  const head = old.holder;
  if (played(st, head))
    log(st, `${fullName(p)} leaves for new land: ${fullName(st.pawns[head])} may give a portion.`, {
      kind: 'portionDue',
      pawn: head,
      ...atHousehold(st, old),
    });
});
// At a household's season review: the portions its head let lapse are no longer offered (the rest is never owed)
on('seasonJudged', 'sim/terms', (st: State, d) => {
  if (d.hh.holder === null) return;
  for (const q of childrenOfHead(st, d.hh.holder)) {
    const p = st.pawns[q].portion;
    if (p && p.household === d.hh.id && st.t - p.t > PORTION.days) st.pawns[q].portion = undefined;
  }
});
export {
  chestWorth,
  chestLots,
  fromChest,
  TERMS,
  movableWorth,
  herdWorth,
  estateWorth,
  shareWeight,
  dissolving,
  defaults,
  termsFor,
  setWhy,
  withSet,
  homeAt,
  changed,
  worthOf,
  lotWord,
  dowryHouse,
  giftHouse,
  spareOf,
  setAside,
  moreOf,
  lessOf,
  namedIn,
  pay,
  settle,
  advanceOf,
  addAdvance,
  sharers,
  settleAdvance,
  dowerOf,
  giftWeight,
};

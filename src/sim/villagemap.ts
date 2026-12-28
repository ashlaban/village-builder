// @sys sim/villagemap [derived]: the archipelago at a glance (VB-2238; Kim, 23 Dec 2026): each village's living, the ties of family and friendship and
//   the goods between villages, and the groups that family and culture make of them. Reads only, nothing kept.
import type { State } from '../types.ts';
import * as VB from '../vb.ts';
import { YEAR_DAYS } from './rules.ts';
import * as Goods from './goods.ts';
import * as Norms from './norms.ts';
import { childrenOf, settlementIdOf } from './records.ts';
import { friendsOf } from './relations.ts';
import { gatherings } from './gathering.ts';
import * as Obligations from './obligations.ts';
import { refOf } from './party.ts';
import { DIMS, cultureAt, cultureEnv, customOf, inForce } from './customs.ts';
import { bondOf } from '../culture.ts';
import { dailyNeed } from './hunger.ts';
import { toHarvest } from './foodneed.ts';
import { foodOf } from './overview.ts';
import { hungryDaysOf } from './hunger.ts';
import { trafficOf } from './traffic.ts';
import * as Stores from './stores.ts';
import { spare } from './spare.ts';
import { lastYear } from './yields.ts';

// What a village lives by: the head's sources of food (sim/yields SOURCES), what is earned by dealing and by work for others as one.
// Gifts are no living.
const LIVINGS = ['fields', 'animals', 'fish', 'wild', 'made'] as const;
export type Living = (typeof LIVINGS)[number];
const LIVING_OF: Record<string, Living> = {
  fields: 'fields',
  animals: 'animals',
  fish: 'fish',
  wild: 'wild',
  deals: 'made',
  work: 'made',
};
/** Two villages (a < b) and the pairs of people that tie them. */
export interface Link {
  a: number;
  b: number;
  n: number;
}
/** What passed between two villages (a < b) this year and the last: its worth in rations both ways, and good by good what went from a to b
 *  less what came back (below 0: to a), in rations' worth, the most first. */
export interface GoodsLink extends Link {
  net: [string, number][];
}
export interface VillageGlance {
  id: number;
  people: number;
  culture: number;
  /** each living's share of its food last year, 0 to 1; all 0 before a first harvest */
  live: Record<Living, number>;
  /** the living it leans on most beside the average village */
  apart: Living;
  food: { days: number; hungry: number; short: boolean; plenty: boolean };
  /** what holds it to its culture: its tie to the centre (sim/society, 0 to 1; weak: so thin that the village breaks off if its customs stay
   *  apart; parting: they are), and its customs that differ from the culture's */
  hold: { centre: number; tie: number; weak: boolean; parting: boolean; differs: string[] };
}
/** What the households of two villages (a < b) owe each other on loans and rents: n rations in all, net what a's owe b's less b's a's. */
export interface DebtLink extends Link {
  net: number;
}
export interface VillageMap {
  villages: VillageGlance[];
  family: Link[];
  friends: Link[];
  goods: GoodsLink[];
  debts: DebtLink[];
  /** the winter's gatherings: the host and the villages that go there, the host among them */
  gatherings: { host: number; villages: number[] }[];
  /** villages bound by family within one culture; every village is in one, alone where no family binds it */
  groups: { culture: number; villages: number[] }[];
}
VB.counter('villageMap', "Pawns read for the map of the villages, a view of the page's (sim/villagemap, VB-2238)");

const key = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);
const linksOf = (by: Map<string, number>): Link[] =>
  [...by]
    .map(([k, n]) => {
      const [a, b] = k.split('-');
      return { a: +a, b: +b, n };
    })
    .sort((x, y) => y.n - x.n || x.a - y.a || x.b - y.b);
// The worth of n of a good, in rations; a good with no customary worth counts as nothing
function worth(good: string, n: number) {
  if (good === 'grain') return n;
  const w = Norms.customWorth(good);
  return w === undefined ? 0 : (n * w) / Goods.goodOf(good).quantum;
}
// Pairs of close family who live in different villages: a parent and a child, or two children of one parent (each pair once)
function familyLinks(st: State, at: Map<number, number>) {
  const pairs = new Set<string>(),
    by = new Map<string, number>(),
    pair = (p: number, q: number) => {
      const a = at.get(p),
        b = at.get(q);
      if (p === q || a === undefined || b === undefined || a === b || pairs.has(key(p, q))) return;
      pairs.add(key(p, q));
      by.set(key(a, b), (by.get(key(a, b)) || 0) + 1);
    },
    parents = new Set<number>();
  for (const id of at.keys())
    for (const q of [st.pawns[id].mother, st.pawns[id].father])
      if (q !== null && q !== undefined) {
        pair(id, q);
        parents.add(q);
      }
  for (const q of parents) {
    const kids = childrenOf(st, q).filter((k) => at.has(k));
    for (let i = 0; i < kids.length; i++) for (let j = 0; j < i; j++) pair(kids[i], kids[j]);
  }
  return linksOf(by);
}
function friendLinks(st: State, at: Map<number, number>) {
  const by = new Map<string, number>();
  for (const [p, a] of at)
    for (const q of friendsOf(st, p, (j) => p < j && at.has(j) && at.get(j) !== a)) {
      const k = key(a, at.get(q)!);
      by.set(k, (by.get(k) || 0) + 1);
    }
  return linksOf(by);
}
// What is owed between villages, in rations: the loans and the rents still to be paid by one's households to the other's, or to its store
function debtLinks(st: State): DebtLink[] {
  const by = new Map<string, { n: number; net: number }>();
  for (const hh of st.households) {
    if (hh.dissolved || hh.farmstead === null) continue;
    const from = st.farmsteads[hh.farmstead].village;
    for (const kind of ['loan', 'rent'])
      for (const o of Obligations.due(st, refOf(hh), 'debtor', kind)) {
        const c = o.creditor,
          lender = c.type === 'household' ? st.households[c.id].farmstead : null,
          to = c.type === 'village' ? c.id : lender === null ? null : st.farmsteads[lender].village,
          n = Obligations.left(o) * (o.each ?? 1);
        if (to === null || to === from || !(n > 0)) continue;
        const k = key(from, to),
          x = by.get(k) || { n: 0, net: 0 };
        x.n += n;
        x.net += from < to ? n : -n;
        by.set(k, x);
      }
  }
  return linksOf(new Map([...by].map(([k, x]) => [k, x.n]))).map((l) => ({ ...l, net: by.get(key(l.a, l.b))!.net }));
}
function goodsLinks(st: State): GoodsLink[] {
  const by = new Map<string, { n: number; net: Map<string, number> }>();
  for (const [from, to, goods] of trafficOf(st)) {
    const k = key(from, to),
      x = by.get(k) || { n: 0, net: new Map() };
    by.set(k, x);
    for (const good in goods) {
      const v = worth(good, goods[good]);
      x.n += v;
      x.net.set(good, (x.net.get(good) || 0) + (from < to ? v : -v));
    }
  }
  return linksOf(new Map([...by].map(([k, x]) => [k, x.n]))).map((l) => ({
    ...l,
    net: [...by.get(key(l.a, l.b))!.net]
      .filter(([, v]) => Math.abs(v) > 0.5)
      .sort((x, y) => Math.abs(y[1]) - Math.abs(x[1])),
  }));
}
// The groups (Kim, 23 Dec 2026: "family and culture"): villages of one culture, joined two groups at a time while more family ties the two
// than would by chance, were every village's ties strewn over all the others (greedy modularity). So a group holds together more than it
// does with the rest, whether the island is young with few ties or old with many, and no number has to be tuned.
function groupsOf(villages: { id: number; culture: number }[], family: Link[]) {
  const culture = new Map(villages.map((v) => [v.id, v.culture])),
    ties = family.filter((l) => culture.has(l.a) && culture.get(l.a) === culture.get(l.b)),
    all = 2 * ties.reduce((s, l) => s + l.n, 0),
    groups = villages.map((v) => ({ culture: v.culture, villages: [v.id], deg: 0 })),
    at = new Map(groups.map((g) => [g.villages[0], g]));
  for (const l of ties) {
    at.get(l.a)!.deg += l.n;
    at.get(l.b)!.deg += l.n;
  }
  for (;;) {
    let best = 1e-12,
      join: [(typeof groups)[number], (typeof groups)[number]] | null = null;
    const between = new Map<string, number>(),
      no = new Map(groups.map((g, k) => [g, k]));
    for (const l of ties) {
      const i = no.get(at.get(l.a)!)!,
        j = no.get(at.get(l.b)!)!;
      if (i !== j) between.set(key(i, j), (between.get(key(i, j)) || 0) + l.n);
    }
    for (const [k, n] of between) {
      const [i, j] = k.split('-').map(Number),
        gain = n / all - (groups[i].deg * groups[j].deg) / (all * all);
      if (gain > best) {
        best = gain;
        join = [groups[i], groups[j]];
      }
    }
    if (!join) break;
    const [g, h] = join;
    g.villages.push(...h.villages);
    g.deg += h.deg;
    for (const v of h.villages) at.set(v, g);
    groups.splice(groups.indexOf(h), 1);
  }
  return groups.map((g) => ({ culture: g.culture, villages: g.villages.sort((a, b) => a - b) }));
}
function livings(st: State, people: Map<number, number>) {
  const sum = new Map<number, Record<Living, number>>();
  for (const v of people.keys()) sum.set(v, { fields: 0, animals: 0, fish: 0, wild: 0, made: 0 });
  for (const hh of st.households) {
    if (hh.dissolved || hh.farmstead === null) continue;
    const s = sum.get(st.farmsteads[hh.farmstead].village);
    if (!s) continue;
    const y = lastYear(hh);
    for (const source in y) if (LIVING_OF[source]) s[LIVING_OF[source]] += y[source];
  }
  for (const s of sum.values()) {
    const all = LIVINGS.reduce((n, k) => n + s[k], 0);
    if (all > 0) for (const k of LIVINGS) s[k] /= all;
  }
  return sum;
}
// Each village's food: the days its households' stores and its own last at today's need, how many of them went hungry this last season, and
// whether it runs out before the next harvest, or lasts a year beyond it
function foods(st: State) {
  const sum = new Map<number, { rations: number; need: number; hungry: number }>(),
    of = (v: number) => sum.get(v) || sum.set(v, { rations: 0, need: 0, hungry: 0 }).get(v)!;
  for (const hh of st.households) {
    if (hh.dissolved || hh.farmstead === null) continue;
    const f = of(st.farmsteads[hh.farmstead].village);
    f.rations += foodOf(st, hh);
    f.need += dailyNeed(st, hh);
    if (hungryDaysOf(st, hh) > 0) f.hungry++;
  }
  for (const v of st.villages) {
    const f = of(v.id);
    f.rations += spare(st, v, 'eat');
  }
  return (v: number) => {
    const { rations, need, hungry } = of(v),
      days = need > 0 ? rations / need : 0;
    return { days, hungry, short: days < toHarvest(st.t), plenty: days >= toHarvest(st.t) + YEAR_DAYS };
  };
}
// The culture of village id: every village with people is of one once the map can be asked for
function cultureOf(st: State, id: number) {
  const c = cultureAt(st, id);
  if (!c) throw new Error(`village ${id} is of no culture`);
  return c;
}
function holdOf(st: State, id: number) {
  const s = cultureEnv(st).settlements[id],
    c = cultureOf(st, id);
  return {
    centre: c.centres[0],
    ...bondOf(s),
    differs: DIMS.filter((x) => inForce(st, x.key, id) !== customOf(st, x.key, c.id)).map((x) => x.label),
  };
}
// The living a village leans on most beside the average village; one under APART.least of its food, or under APART.beyond times the
// average, does not mark it, and it is a village of its fields, as most are
const APART = { least: 0.05, beyond: 1.25 };
function apartOf(live: Record<Living, number>, mean: Record<Living, number>): Living {
  let out: Living = 'fields',
    best = APART.beyond;
  for (const k of LIVINGS)
    if (live[k] >= APART.least && live[k] > best * mean[k]) {
      best = live[k] / mean[k];
      out = k;
    }
  return out;
}
// The archipelago's villages with anyone living in them, and what ties them. A walk of the living and their acquaintances: asked for when
// the lens is on, once a game day (page/ui2isles).
function villageMap(st: State): VillageMap {
  const at = new Map<number, number>(),
    people = new Map<number, number>();
  for (const id of st.living || []) {
    const v = settlementIdOf(st, st.pawns[id]);
    if (v === null) continue;
    at.set(id, v);
    people.set(v, (people.get(v) || 0) + 1);
  }
  VB.count.villageMap += at.size;
  const live = livings(st, people),
    food = foods(st),
    mean = Object.fromEntries(
      LIVINGS.map((k) => [k, [...live.values()].reduce((s, l) => s + l[k], 0) / Math.max(1, live.size)]),
    ) as Record<Living, number>,
    villages = [...people.keys()]
      .sort((a, b) => a - b)
      .map((id) => ({
        id,
        people: people.get(id)!,
        culture: cultureOf(st, id).id,
        live: live.get(id)!,
        apart: apartOf(live.get(id)!, mean),
        food: food(id),
        hold: holdOf(st, id),
      })),
    family = familyLinks(st, at);
  return {
    villages,
    family,
    friends: friendLinks(st, at),
    goods: goodsLinks(st),
    debts: debtLinks(st),
    gatherings: gatherings(st)
      .map((g) => ({ host: g.host, villages: g.villages.filter((v) => people.has(v)) }))
      .filter((g) => g.villages.length > 1),
    groups: groupsOf(villages, family),
  };
}
// what it gives the page through the Sim facade (src/sim.ts joins the lists, VB-1944)
const X_PAGE = ['villageMap', 'holdOf', 'LIVINGS'] as const;
export { X_PAGE as PAGE, villageMap, holdOf, groupsOf, LIVINGS };

// @sys sim/feast [agency]: what a host household lays out at an occasion at its farm (VB-458, VB-305; split from sim/occasions, VB-1270): the ale
import type { Household, State, Pawn, Farmstead } from '../types.ts';
import * as VB from '../vb.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import { DAY, BREW, YEAR_DAYS } from './rules.ts';
import * as Rules from './registry.ts';
import { emit } from './events.ts';
import { fullName, log, atFarm, age, played } from './records.ts';
import * as Traits from './traits.ts';
import { remember, book, opinionOf } from './relations.ts';
import * as Stores from './stores.ts';
import { dailyNeed } from './hunger.ts';
import { seen } from './finery.ts';
import { atLeast, rationOf } from './ages.ts';
// The data of the events this module emits (sim/events), declared beside their emits (a field's type is the subscribers' contract).
declare module './events.ts' {
  interface EventData {
    alePoured: { host: number; household: number; barrels: number; present: any };
  }
}
// The pawn fields this module owns, declared beside their code (the shared record is src/types.ts's Pawn; TypeScript merges them).
declare module '../types.ts' {
  interface Pawn {
    feast?: any;
  }
}
//   it pours and the guests' memory of it, the feast from its grain above the rule 'feast', and what each guest household owes for what it
//   ate and drank (the gift's booking between the holders)

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/feast', {
  feast: { keep: 'generation' }, // food laid out at a wedding or a funeral ale (VB-458)
});

// @tunable FEAST: what a host lays out at a feast, and when it is due (`notice`: the days ahead a harvest home is called, VB-459)
// The feast (VB-458; design.md, The gift: The feast, What a feast books; Kim, 13 Nov): at a wedding or a funeral ale at its farm, a
// household whose grain stands above its seed and `above` years of its need lays out food: `share` of what it holds beyond that (times its
// holder's generosity, TRAITS.acts.generosity.feast), and at most `perGuest` rations a ration of need of those who came (a day's food
// three times over, the ale poured counted at its grain). Those who ate have eaten the day's meal; guest households owe the host goodwill.
const FEAST = { above: 2, share: 0.25, perGuest: 3, notice: 3 };
// The host household pours its ale for those who came (VB-305; a barrel serves BREW.guests): as many barrels as it has for them, used up through
// sim/stores with the reason 'pour', at most `most` (an ale evening's one), for `dry` of them (at the fair, those no other host
// served). Each guest of another household remembers the host's holder
// for it (SOCIAL.memories.ale), and the host's standing is told to sim/society ('alePoured'). Returns the barrels poured.
function pourAle(st: State, f: Farmstead, present: number[], most = Infinity, dry = present.length) {
  if (f.household === null) return 0;
  const hh = st.households[f.household];
  if (hh.dissolved || hh.holder === null || !st.pawns[hh.holder].alive) return 0;
  const guests = present.filter((id) => st.pawns[id].household !== hh.id).length,
    barrels = Stores.pour(
      st,
      hh,
      Math.min(Stores.aleOf(st, hh), Math.ceil(dry / BREW.guests), most),
      Math.min(guests, dry),
    );
  if (!barrels) return 0;
  for (const id of present)
    if (id !== hh.holder && st.pawns[id].alive && st.pawns[id].household !== hh.id) remember(st, id, hh.holder, 'ale');
  emit(st, 'alePoured', { host: hh.holder, household: hh.id, barrels, present });
  return barrels;
}
// The host household's treasures (sim/finery: its hangings) are up at an occasion at its farm (VB-2288): each guest of another household
// remembers its holder for them (SOCIAL.memories.treasures), more the more they are worth; not that
// holder, who may live elsewhere. It costs nothing. Returns what each guest was shown (the opinion gained where nothing of it was
// remembered), 0 with none to show or none to see.
function showTreasures(st: State, hh: Household, present: number[]) {
  const by = hh.holder,
    gain = seen(st, hh);
  if (by === null || !st.pawns[by].alive || !(gain > 0)) return 0;
  let n = 0;
  for (const id of present)
    if (id !== by && st.pawns[id].alive && st.pawns[id].household !== hh.id) {
      remember(st, id, by, 'treasures', gain);
      n++;
    }
  return n ? gain : 0;
}
// What came of an act for the household that did it, kept on the act's event as `gains` and told by the page when it is over (Kim, 26 Dec
// 2026; page/ui2life lifeOutcomeRow), each part absent when nothing: what it cost (`barrels`, `food` in rations) and what it gave
// (`guests`, `goodwill` owed in rations' worth, `treasures`: what each guest thinks better of its holder for the hangings seen,
// `liked`: how many think better of the holder, `status`); `who`: the guests' ids, kept for the played household alone, as only its card
// lists them. Any act may write one.
export type Gains = {
  guests?: number;
  barrels?: number;
  food?: number;
  goodwill?: number;
  treasures?: number;
  liked?: number;
  status?: number;
  who?: number[];
};
// Host hh's guests among `present` before it pours: returns what closes the account after, given what was laid out and booked.
function warmth(st: State, hh: Household, present: number[]) {
  const by = hh.holder,
    guests = present.filter((id) => st.pawns[id].alive && st.pawns[id].household !== hh.id),
    was = by === null ? [] : guests.map((id) => opinionOf(st, id, by)),
    ale = Stores.aleStanding(st, hh);
  return (laid: { barrels: number; food: number; goodwill: number; treasures: number }): Gains => {
    const liked = by === null ? 0 : guests.filter((id, i) => opinionOf(st, id, by) > was[i] + 1e-9).length,
      all = { guests: guests.length, ...laid, liked, status: Stores.aleStanding(st, hh) - ale },
      out: Gains = {};
    for (const [k, v] of Object.entries(all)) if (v > 1e-9) out[k as Exclude<keyof Gains, 'who'>] = v;
    if (guests.length && hh.members.some((id) => played(st, id))) out.who = guests;
    return out;
  };
}
// ---- the feast (VB-458; design.md, The gift: The feast, What a feast books) ----
// The rule 'feast', with the context {hh}: the grain the household holds beyond its seed and FEAST.above years of its need, which it
// feasts from when above 0; the household's panel explains it (Sim.explainFeast). Allocates nothing.
type FeastCtx = { hh: Household };
Rules.declare({
  id: 'feast',
  owner: 'sim/feast',
  combine: 'sum',
  base: (st: State, c: FeastCtx) => Stores.grainOf(c.hh),
});
Rules.contribute({
  rule: 'feast',
  source: 'sim/feast',
  key: 'seed',
  label: 'Seed for its fields',
  tunables: [],
  value: (st: State, c: FeastCtx) => -Stores.reserved(st, c.hh, 'grain'),
});
Rules.contribute({
  rule: 'feast',
  source: 'sim/feast',
  key: 'keep',
  label: 'Years of food kept',
  tunables: ['FEAST.above'],
  value: (st: State, c: FeastCtx) => -FEAST.above * YEAR_DAYS * dailyNeed(st, c.hh),
});
const fctx: { hh: Household | null } = { hh: null }; // reused, so the rule's value allocates nothing
function surplus(st: State, hh: Household) {
  fctx.hh = hh;
  const v = Rules.value(st, 'feast', fctx);
  fctx.hh = null;
  return v;
}
const explainFeast = (st: State, hh: Household) => Rules.explain(st, 'feast', { hh });
// What a feast books (design.md, The gift): what pawn p ate and drank at household hh's is owed to the host's holder by p's household,
// when it has a living holder not the host's (that household, else null). bookAll books each sum of `owed` (household to worth) by the
// gift's booking between the two holders (relations' book) and returns the whole.
function owing(st: State, hh: Household, p: Pawn) {
  const g = p.household === null ? null : st.households[p.household];
  return !g || g === hh || g.holder === null || g.holder === hh.holder || !st.pawns[g.holder].alive ? null : g;
}
function bookAll(st: State, hh: Household, owed: Map<Household, number>) {
  let booked = 0;
  for (const [g, worth] of owed) {
    book(st, hh.holder, g.holder, worth); // the host's holder is owed the worth (What a feast books: the two holders)
    booked += worth;
  }
  return booked;
}
VB.counter(
  'feastServed',
  'Pawns served at a feast, each eating its portion and its household booked at most once (sim/occasions, VB-458)',
);
// The host household of farm f lays out food for those `present` (its own members too) after `barrels` of ale were poured, if its holder
// lives and its grain stands above the rule 'feast': its share of the surplus (FEAST.share, times the holder's generosity), at most
// FEAST.perGuest a ration of need of those who eat, less the ale's grain. A feast too small to make each a day's meal is not laid out.
// Each eats its part by its ration, and has eaten the day's meal (pawn.feast; sim/hunger feeds it no more that day); each guest
// household with a living holder owes the host's holder the worth of what its members ate and drank, ale at its grain (relations'
// book, the gift's rule). Returns {eaten, rations, booked} or null.
// @state pawn.feast: absent, or {t (game hour), n (rations it ate), host (the household that laid it out)}: the last feast the pawn ate
//   at; written only here, read by sim/hunger (the day's meal) and the invariants.
function feast(st: State, f: Farmstead, present: number[], barrels: number) {
  if (f.household === null) return null;
  const hh = st.households[f.household];
  if (hh.dissolved || hh.holder === null || !st.pawns[hh.holder].alive) return null;
  const excess = surplus(st, hh);
  if (!(excess > 0)) return null;
  const eaters = present.filter((id: number) => {
    const p = st.pawns[id];
    return p.alive && (p.feast === undefined || st.t - p.feast.t >= DAY); // one feast a day
  });
  let need = 0;
  for (const id of eaters) need += rationOf(st, st.pawns[id]);
  const ale = barrels * BREW.grain,
    offered = FEAST.share * Traits.act(st, hh.holder, 'generosity', 'feast') * excess,
    served = Math.min(offered, FEAST.perGuest * need - ale);
  if (!(need > 0) || served < need) return null;
  const keep = Stores.grainOf(hh) - excess,
    owed = new Map<Household, number>(),
    aleEach = ale / present.length;
  for (const id of eaters) {
    const p = st.pawns[id],
      n = (served * rationOf(st, p)) / need;
    VB.count.feastServed++;
    p.feast = { t: st.t, n, host: hh.id };
    const g = owing(st, hh, p);
    if (g) owed.set(g, (owed.get(g) || 0) + n + aleEach);
  }
  const booked = bookAll(st, hh, owed);
  const left = Stores.grainOf(hh) - served; // above keep, as served is a share of the excess (tests/lib/invariants.js)
  Stores.takeSpare(st, hh, served, { kind: 'feast', guests: eaters.length, booked, keep, left });
  const host = st.pawns[hh.holder];
  log(
    st,
    `${fullName(host)} laid out a feast at ${f.name}: ${eaters.length} ate, ${Math.round(served)} rations of food.`,
    { kind: 'feast', pawn: host.id, n: Math.round(served), ...atFarm(f) },
  );
  return { eaten: eaters.length, rations: served, booked };
}
// PAGE: what it gives the page through the Sim facade (src/sim.ts joins the lists, VB-1944)
const X_PAGE = ['explainFeast'] as const;
export { FEAST, pourAle, showTreasures, warmth, surplus, explainFeast, owing, bookAll, feast, X_PAGE as PAGE };

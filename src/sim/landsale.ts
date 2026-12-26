// @sys sim/landsale [agency]: a field sold to a neighbour for grain (a trial, off: LANDSALE.on; Kim, 25 and 26 Dec 2026)
import type { Farmstead, Field, Household, State } from '../types.ts';
import * as VB from '../vb.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import { SHARES, YEAR_DAYS } from './rules.ts';
import * as Own from './ownership.ts';
import * as Obligations from './obligations.ts';
import * as Traits from './traits.ts';
import * as Credit from './credit.ts';
import { avradOf } from './soil.ts';
import { dailyNeed } from './hunger.ts';
import { margin, payable } from './spare.ts';
import { fieldsWorkable } from './fieldplans.ts';
import { opinionOf } from './relations.ts';
import { withinDay } from './villagehours.ts';
import { log, atHousehold, headedBy, kinNear, unplanned } from './records.ts';
import { toRef } from './party.ts';
// Once a year, at its village's autumn meeting (a public act), after the year's rents are laid and before loans fall due, a household whose
// debts past due are more than it can pay offers a field for sale. The neighbours bid; its near kin may take it at the price reached. The
// price is set against what it owes the buyer, the rest is grain fetched from the buyer's house, and the seller farms on as its tenant at
// the avrad, as after a foreclosure (sim/enforcement). Heads played neither sell nor buy in the trial.

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/landsale', {
  landSold: { group: 'land' }, // a field, or a farm with its last field, sold to a neighbour or to kin
});
// @tunable LANDSALE (a trial): on; years, the years' rent a field is worth to the least and the most ambitious buyer, the least also the
// price below which none is sold (Kim, 26 Dec 2026: 500 to 700 rations; a rent of some 36 at 14 to 20 years); fixed, a price in rations in
// place of bids (null: bids); field and farm, the debt past due beyond what it can pay, in fields' worth (SHARES.perField), above which a
// household sells a field, or its last with the farm (where a neutral head gives one for debt, sim/fieldasked); keep, the years of its need
// a buyer keeps beyond its floor; kin, near kin come first; cap, none buys more than its own hands can till (the law of 1442).
const LANDSALE: {
  on: boolean;
  years: [number, number];
  fixed: number | null;
  field: number;
  farm: number;
  keep: number;
  kin: boolean;
  cap: boolean;
} = { on: false, years: [14, 20], fixed: null, field: 0.8, farm: 2, keep: 1, kin: true, cap: false };
VB.counter('landOffered', 'Fields offered for sale by households in debt (sim/landsale)');
VB.counter('landSold', 'Fields sold to a neighbour or kin (sim/landsale)');
VB.counter('landSoldKin', 'Fields sold that near kin took before a higher or equal bidder (sim/landsale)');
VB.counter('landSoldFor', 'The prices of the fields sold, in rations (sim/landsale)');
VB.counter('landPaidDebt', 'Rations of the prices of fields sold met by what the seller owed the buyer (sim/landsale)');
VB.counter('landBidders', 'Households weighed as the buyer of a field for sale (sim/landsale)');

const DEBTS = ['loan', 'rent'];
const worthLeft = (o: ReturnType<typeof Obligations.due>[number]) => Obligations.left(o) * (o.each ?? 1);
// What household hh owes on loans and rents, to `to` alone or to all; `late`: only what is past due
const owes = (st: State, hh: Household, late: boolean, to: Household | null = null) =>
  DEBTS.flatMap((k) => Obligations.due(st, toRef('household', hh.id), 'debtor', k))
    .filter((o) => (!late || o.status === 'overdue' || o.status === 'defaulted') && (!to || owedTo(o, to)))
    .sort((a, b) => a.due - b.due || a.id - b.id);
const owedTo = (o: { creditor: { type: string; id: number } }, to: Household) =>
  o.creditor.type === 'household' && o.creditor.id === to.id;
const sum = (os: ReturnType<typeof owes>) => os.reduce((n, o) => n + worthLeft(o), 0);

// The field household hh would sell: of those it owns and works on its farm, the one of least worth; `last` when the farm goes with it
function fieldToSell(st: State, hh: Household): { f: Farmstead; fd: Field; last: boolean } | null {
  const f = st.farmsteads[hh.farmstead],
    T = Own.titles(st),
    farm = T.get(f.house);
  if (Own.standsEmpty(st, hh.id) || (farm && farm.owner.id !== hh.id)) return null;
  const pool = f.fields.filter((fd) => !T.has(fd.tile) && Own.ownerOf(st, fd.tile)?.id === hh.id);
  pool.sort((a, b) => a.nutrients - b.nutrients || a.id - b.id);
  return pool.length ? { f, fd: pool[0], last: pool.length === 1 } : null;
}
type Bid = { hh: Household; most: number; kin: boolean };
// What each neighbour within a day's walk would give for a field of rent `rent` of household S: the years' rent it is worth to its head,
// at most the grain it holds beyond its floor and LANDSALE.keep years of its need, and what S owes it. The highest first.
function bids(st: State, S: Household, rent: number): Bid[] {
  const v = st.farmsteads[S.farmstead].village,
    near = new Set(kinNear(st, S.holder!)),
    out: Bid[] = [];
  for (const id of st.liveHouseholds ?? []) {
    const hh = st.households[id],
      by = hh.holder;
    if (hh.id === S.id || hh.dissolved || by === null || !st.pawns[by].alive || unplanned(st, by)) continue;
    if (Own.standsEmpty(st, hh.id) || !withinDay(st, v, st.farmsteads[hh.farmstead].village)) continue;
    VB.count.landBidders++;
    if (opinionOf(st, S.holder!, by) < Credit.LOAN.enmity) continue;
    if (LANDSALE.cap && Own.fieldsOwned(st, hh.id) + 1 > fieldsWorkable(st, hh)) continue;
    const [lo, hi] = LANDSALE.years,
      worth = LANDSALE.fixed ?? rent * (lo + (hi - lo) * Traits.of(st, by, 'ambition')),
      purse =
        Math.max(0, margin(st, hh, 'pay') - LANDSALE.keep * YEAR_DAYS * dailyNeed(st, hh)) +
        sum(owes(st, S, false, hh));
    out.push({
      hh,
      most: Math.floor(Math.min(worth, purse)),
      kin: near.has(by) || hh.members.some((m) => near.has(m)),
    });
  }
  return out.sort((a, b) => b.most - a.most || a.hh.id - b.hh.id);
}
// Household B has the field of S for `price`: what S owes it is met first, the rest paid in grain; S stays on it as B's tenant
function sell(st: State, S: Household, B: Household, what: { f: Farmstead; fd: Field; last: boolean }, price: number) {
  const { f, fd, last } = what,
    why = `bought for ${price}`,
    rent = avradOf(st, [fd]),
    key = last ? f.house : Own.split(st, f, fd, why);
  Own.transfer(st, key, 'own', toRef('household', B.id), 'bought', why);
  Own.grant(st, key, 'use', toRef('household', S.id), rent, why);
  st.farmDirty.add(f.id);
  let left = price;
  for (const o of owes(st, S, false, B)) {
    const n = Math.min(left / (o.each ?? 1), Obligations.left(o));
    if (!(n > 1e-9)) continue;
    left -= n * (o.each ?? 1);
    Obligations.fulfil(st, o.id, n, 'a field sold');
  }
  VB.count.landPaidDebt += price - left;
  if (left >= 1) Credit.settle(st, S, B, Math.floor(left));
  const to = st.farmsteads[B.farmstead].name;
  log(
    st,
    `${f.name} sells ${last ? 'its farm, with the last field,' : 'a field'} to ${to} for ${price} rations, and farms it as tenants.`,
    { kind: 'landSold', pawn: S.holder, other: B.holder, n: price, ...atHousehold(st, S) },
  );
}
// Village v's sales, at its meeting: each household of it in debt beyond its means offers one field
function sales(st: State, v: number) {
  if (!LANDSALE.on) return;
  for (const fid of [...st.villages[v].farmsteads]) {
    const id = st.farmsteads[fid].household,
      S = id === null ? null : st.households[id];
    if (!S || S.dissolved || S.holder === null || !st.pawns[S.holder].alive || unplanned(st, S.holder)) continue;
    if (!headedBy(st, S.holder)) continue;
    const short = (sum(owes(st, S, true)) - payable(st, S)) / SHARES.perField;
    if (short <= LANDSALE.field) continue;
    const what = fieldToSell(st, S);
    if (!what || (what.last && short <= LANDSALE.farm)) continue;
    VB.count.landOffered++;
    const rent = avradOf(st, [what.fd]),
      least = LANDSALE.fixed ?? Math.round(rent * LANDSALE.years[0]),
      able = bids(st, S, rent).filter((b) => b.most >= least);
    if (!able.length) continue;
    // the price reached is what the second would give; near kin able to pay it come first
    const price = Math.max(least, able.length > 1 ? able[1].most : least),
      kin = LANDSALE.kin ? able.find((b) => b.kin && b.most >= price) : undefined,
      B = kin ?? able[0];
    sell(st, S, B.hh, what, price);
    VB.count.landSold++;
    VB.count.landSoldFor += price;
    if (kin && kin !== able[0]) VB.count.landSoldKin++;
  }
}
export { LANDSALE, sales };

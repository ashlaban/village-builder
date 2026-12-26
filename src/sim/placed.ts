// @sys sim/placed [agency]: a cow placed out, the iron cow (Kim, 26 Dec 2026; design.md, Animals: A cow placed out). TRIAL, on a branch: a
// young cow, heifer or heifer calf the autumn count would send to slaughter for want of hay or room is placed instead with a farm that has
// both. The keeper has her milk and her calves, pays the owner PLACED.rent of her worth a year with its other rents, and owes a beast of
// that worth back, also if she dies. The claim is an obligation (kind `cow`): it eats no hay, does not age, and passes as any debt does.
import type { Beast, CattleHerd, Household, Obligation, State } from '../types.ts';
import * as VB from '../vb.ts';
import * as Obligations from './obligations.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import { HERD, YEAR } from './rules.ts';
import { animals, marginOf, wouldGo } from './byre.ts';
import { cowWanted } from './exchange.ts';
import { herdsOf, hayHeld, keepBack, kept, winterNeed, years } from './herds.ts';
import { cowsAway, leadable, leadAway } from './droving.ts';
import { LOAN, settle } from './credit.ts';
import { opinionOf } from './relations.ts';
import { spare } from './spare.ts';
import { log, atHousehold, unplanned } from './records.ts';
import { hexSteps } from './hex.ts';
import { toRef } from './party.ts';
import * as Norms from './norms.ts';
import * as M_sim_facilityrecords from './facilityrecords.ts';

// @tunable PLACED (Proposed but for the rent): on, whether beasts are placed at all; buy, whether a rich farm buys the beast from its
// owner and places her itself; early, whether a farm with two cows or more places one in spring with a farm that wants a cow and cannot
// pay for one (sim/exchange cowWanted), which then mows for her; spring, the day of the year it does; rent, the part of her worth paid a
// year (Kim: 4 rations for a cow of 40); day, the day of the year heads look (after the hay is in, HERD.want.leadAhead before the stall);
// term, the years before an owner with no cow asks for one back; tries, the farms weighed a beast.
const PLACED = { on: true, buy: false, early: false, rent: 0.1, day: 27, spring: 8, term: 3, tries: 12 };
M_sim_eventkinds.eventKinds('sim/placed', { cow: { keep: 'generation' } });
VB.counter('cowsPlaced', 'Beasts placed with a keeper instead of slaughtered (sim/placed)');
VB.counter('cowsEarly', 'Of those, placed in spring with a farm that wants a cow (sim/placed)');
VB.counter('cowsBought', 'Of those, bought by a rich farm to be placed (sim/placed)');
VB.counter('cowsReturned', 'Beasts asked back by an owner with no cow (sim/placed)');
VB.counter('cowsLost', 'Placed beasts whose keeper had none left, turned into a loan of their worth (sim/placed)');
VB.counter('cowRent', 'Rent laid for placed beasts, in rations (sim/placed)');
VB.counter('keepersWeighed', 'Farms weighed as keeper or buyer of a beast (sim/placed)');
VB.counter('placeNone', 'Beasts that would go and found no keeper (sim/placed)');

Obligations.kind('cow', { every: YEAR, term: (t: number) => (Math.floor(t / YEAR) + 1) * YEAR });
const claims = (st: State, hh: Household, as: 'debtor' | 'creditor') =>
  Obligations.due(st, toRef('household', hh.id), as, 'cow');
// A calf is reckoned as the heifer she is by spring
const classOf = (h: Beast) => (h.kind === 'cow' ? 'cattle/cow' : 'cattle/heifer');
const females = (st: State, hh: Household) => {
  const out: { herd: CattleHerd; head: Beast }[] = [];
  for (const herd of herdsOf(st, hh))
    if (herd.species === 'cattle') for (const head of herd.head) if (head.sex === 'f') out.push({ herd, head });
  return out;
};
// The keeper does not give, sell or lead away the cow it owes
keepBack((st, hh, kind) => (kind === 'cow' ? claims(st, hh, 'debtor').length : 0));

const village = (st: State, hh: Household) => st.farmsteads[hh.farmstead].village;
const house = (st: State, hh: Household) => st.farmsteads[hh.farmstead].house;
const heads = (st: State) =>
  (st.liveHouseholds ?? [])
    .map((id) => st.households[id])
    .filter((hh) => !hh.dissolved && hh.farmstead !== null && hh.holder !== null && st.pawns[hh.holder].alive);
// Hay for one more beast through the winter, by the margin of its village's custom, and a place in a standing byre
function hasRoom(st: State, hh: Household, hay: number) {
  if (!M_sim_facilityrecords.standing(st, st.farmsteads[hh.farmstead], 'byre')) return false;
  const margin = HERD.margins[marginOf(st, hh)],
    room = animals(st, hh).reduce((s, a) => s + a.room * a.n, 0);
  return room + 1 <= HERD.byre && hayHeld(st, hh) >= (winterNeed(st, hh) + hay * HERD.stallDays) * margin;
}
const enemies = (st: State, a: Household, b: Household) => opinionOf(st, a.holder!, b.holder!) < LOAN.enmity;

function lay(st: State, owner: Household, keeper: Household, h: Beast) {
  Obligations.create(st, {
    kind: 'cow',
    debtor: { type: 'household', id: keeper.id },
    creditor: { type: 'household', id: owner.id },
    owes: { goods: 1 },
    good: classOf(h),
    each: Norms.norm('worth', classOf(h)),
  });
}
// One beast of `from`: a keeper is sought in its village, then nearest first; a farm with no cow before one with, then the one with least grain
function place(st: State, from: Household, herd: CattleHerd, head: Beast, all: Household[], taken: Set<number>) {
  const v = village(st, from),
    at = house(st, from),
    near = (hh: Household) => (village(st, hh) === v ? 0 : hexSteps(st.w, at, house(st, hh))),
    cows = (hh: Household) => (females(st, hh).length ? 1 : 0),
    list = all
      .filter(
        (hh) => hh !== from && !taken.has(hh.id) && !unplanned(st, hh.holder!) && hasRoom(st, hh, HERD.hay[head.kind]),
      )
      .sort(
        (a, b) => near(a) - near(b) || cows(a) - cows(b) || spare(st, a, 'pay') - spare(st, b, 'pay') || a.id - b.id,
      );
  let keeper: Household | null = null,
    k = 0;
  for (const hh of list) {
    if (k++ >= PLACED.tries) break;
    VB.count.keepersWeighed++;
    if (!enemies(st, from, hh) && leadable(st, hh, at)) {
      keeper = hh;
      break;
    }
  }
  if (!keeper) {
    VB.count.placeNone++;
    return;
  }
  let owner = from;
  if (PLACED.buy) {
    const price = Norms.norm('worth', classOf(head)),
      rich = all
        .filter((hh) => hh !== from && hh !== keeper && near(hh) <= HERD.reach && !unplanned(st, hh.holder!))
        .map((hh) => ({ hh, n: spare(st, hh, 'sell') }))
        .filter((x) => x.n >= price)
        .sort((a, b) => b.n - a.n || a.hh.id - b.hh.id)
        .find((x) => leadable(st, from, house(st, x.hh)) && !enemies(st, from, x.hh));
    if (rich) {
      settle(st, from, rich.hh, price);
      owner = rich.hh;
      VB.count.cowsBought++;
    }
  }
  taken.add(keeper.id);
  handOver(st, from, owner, keeper, herd, head);
}
// The beast is the keeper's to lead home from `from`, and the keeper owes `owner` one of her worth
function handOver(st: State, from: Household, owner: Household, keeper: Household, herd: CattleHerd, head: Beast) {
  leadAway(st, from, keeper, herd, head.id);
  lay(st, owner, keeper, head);
  VB.count.cowsPlaced++;
  log(
    st,
    `${head.name} of ${st.farmsteads[from.farmstead].name} is placed with ${st.farmsteads[keeper.farmstead].name}.`,
    {
      kind: 'cow',
      n: 1,
      ...atHousehold(st, keeper),
    },
  );
}
// A keeper with fewer beasts than it owes: the worth of each one lost is owed as a loan (Kim: she is owed also if she dies)
function lost(st: State, keeper: Household) {
  const owed = claims(st, keeper, 'debtor');
  if (!owed.length) return;
  // one still on her way home counts
  const n = owed.length - females(st, keeper).length - cowsAway(st, keeper);
  for (const o of owed.slice(0, Math.max(0, n))) {
    Obligations.create(st, {
      kind: 'loan',
      debtor: o.debtor,
      creditor: o.creditor,
      owes: { rations: o.each ?? 0 },
      enforcer: { type: 'village', id: village(st, keeper) },
      lent: o.each ?? 0,
      source: 'credit',
    });
    Obligations.fulfil(st, o.id, 1, { kind: 'loan', id: o.id });
    VB.count.cowsLost++;
  }
}
// An owner with no cow, and hay and room for one, has one back after the term
function recall(st: State, owner: Household, taken: Set<number>) {
  if (females(st, owner).length || !hasRoom(st, owner, HERD.hay.cow)) return;
  const old = claims(st, owner, 'creditor').filter((o) => st.t - o.since >= PLACED.term * YEAR);
  for (const o of old) {
    const keeper = st.households[o.debtor.id],
      want = o.good === 'cattle/cow' ? 'cow' : 'heifer',
      beast = females(st, keeper)
        .filter((x) => x.head.kind === want && years(st, x.head) < HERD.old.cow - 2)
        .sort((a, b) => b.head.born - a.head.born || a.head.id - b.head.id)[0];
    if (!beast || !leadable(st, owner, house(st, keeper))) continue;
    leadAway(st, keeper, owner, beast.herd, beast.head.id);
    Obligations.fulfil(st, o.id, 1, { kind: 'loan', id: o.id });
    taken.add(owner.id);
    VB.count.cowsReturned++;
    return;
  }
}
// The heads' look, once a year on PLACED.day
function placeBeasts(st: State) {
  if (!PLACED.on) return;
  const all = heads(st),
    taken = new Set<number>();
  for (const hh of all) lost(st, hh);
  for (const hh of all) recall(st, hh, taken);
  for (const hh of all) {
    if (unplanned(st, hh.holder!) || !hh.herds.length) continue;
    const go = wouldGo(st, hh).filter((x) => x.head.sex === 'f' && years(st, x.head) < HERD.old.cow - 2);
    if (!go.length) continue;
    taken.add(hh.id); // short itself: no keeper
    let owes = claims(st, hh, 'debtor').length - (females(st, hh).length - go.length); // what it owes itself it does not place
    for (const { herd, head } of go) if (owes-- <= 0) place(st, hh, herd, head, all, taken);
  }
}
// In spring, before the haymaking: each farm that wants a cow and has a byre, the one with least grain first, is offered one by the nearest
// farm with two or more to spare from (its youngest grown), its own village's first
function placeInSpring(st: State) {
  if (!PLACED.on || !PLACED.early) return;
  const all = heads(st).filter((hh) => !unplanned(st, hh.holder!)),
    grown = (hh: Household) =>
      females(st, hh).filter((x) => x.head.kind === 'cow' && years(st, x.head) < HERD.old.cow - 2),
    wanting = all
      .filter(
        (hh) =>
          cowWanted(st, hh) &&
          !cowsAway(st, hh) &&
          M_sim_facilityrecords.standing(st, st.farmsteads[hh.farmstead], 'byre'),
      )
      .sort((a, b) => spare(st, a, 'pay') - spare(st, b, 'pay') || a.id - b.id);
  for (const keeper of wanting) {
    const v = village(st, keeper),
      at = house(st, keeper),
      near = (hh: Household) => (village(st, hh) === v ? 0 : hexSteps(st.w, at, house(st, hh))),
      owner = all
        .filter(
          (hh) => hh !== keeper && near(hh) <= HERD.reach && grown(hh).length >= Math.max(2, kept(st, hh, 'cow') + 1),
        )
        .sort((a, b) => near(a) - near(b) || grown(b).length - grown(a).length || a.id - b.id)
        .slice(0, PLACED.tries)
        .find((hh) => !enemies(st, hh, keeper) && leadable(st, keeper, house(st, hh)));
    if (!owner) continue;
    const { herd, head } = grown(owner).sort((a, b) => b.head.born - a.head.born || a.head.id - b.head.id)[0];
    handOver(st, owner, owner, keeper, herd, head);
    VB.count.cowsEarly++;
  }
}
// The rent of the year, laid with the rents of land (sim/reckoning) and paid as they are
function layCowRents(st: State) {
  for (const hh of heads(st))
    for (const o of claims(st, hh, 'debtor') as Obligation[]) {
      if (st.t - o.since < YEAR / 2) continue;
      const n = PLACED.rent * (o.each ?? 0);
      Obligations.create(st, { kind: 'rent', debtor: o.debtor, creditor: o.creditor, owes: { rations: n } });
      VB.count.cowRent += n;
    }
}
export { PLACED, placeBeasts, placeInSpring, layCowRents };

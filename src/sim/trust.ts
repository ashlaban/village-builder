// @sys sim/trust [agency]: a farm held in trust by kin (VB-309): a household nobody can come to goes to its nearest kin household, which works its
import type { Household, State, Farmstead, Trust, Source, CommandOf } from '../types.ts';
import * as VB from '../vb.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import { HOUSE, keepHouse, houseCondition } from './house.ts';
import { FACILITIES, conditionOf, mendBelow, offerUpkeep } from './facilities.ts';
import { onFarm } from './facilityrecords.ts';
import { on } from './events.ts';
import { issue, register } from './commands.ts';
import { trustOf, trustOfHolder, heldFarms } from './ownership.ts';
import {
  notLivingWhy,
  home,
  personEvent,
  log,
  fullName,
  spouseOf,
  childrenOf,
  isHolder,
  atHousehold,
  kinship,
} from './records.ts';
import { withinDay } from './villagehours.ts';
import { passHerds } from './droving.ts';
import * as Stores from './stores.ts';
import { kinHouseholds, shortOfPeople } from './help.ts';
import { freeHands, dropJob } from './agents.ts';
import { refreshRoles, handOn } from './heirs.ts';
import { ofAge } from './ages.ts';
// fields and takes their harvest while the owner, holder and line stay the same; the trust ends at the holder's marriage, a servant, a
// ward's coming of age, the trustee's end or the holder's death

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/trust', {
  moved: { group: 'land', skip: 'move' },
  heldWorn: { keep: 'short', group: 'land', notice: 'family' }, // a trustee told that a thing of the farm it holds needs mending (VB-2137)
});

// @state st.trusts: every farm ever held in trust (design.md, Households short of people: Held by kin when nobody can come), by id, never
//   reused: {id, household (the household whose farm is held; its holder, owner and line unchanged), trustee (the kin household that works
//   it), ward (its holder while a minor, else null), people (the members who went to the trustee), told (the things of the farm worn below
//   their upkeep mark that the trustee has been told of: 'house', or a facility's id as text; VB-2137), start, end (null while it holds), why
//   (how it ended: 'married', 'servant', 'of age', 'trustee gone', 'death', 'inherited')}; written only here; absent until the first.
// @state st.liveTrusts @cache: sorted ids of the live trusts in st.trusts (Rules for cost, 1): a cache owned here, read through sim/ownership.
const farmOf = (st: State, hh: Household) => st.farmsteads[hh.farmstead];
// The jobs household ownerId has posted, on farm f only when f is given: dropped, their hands freed.
function dropJobs(st: State, ownerId: number, f: Farmstead | null = null) {
  const mine = st.jobsBy.get(`household:${ownerId}`);
  if (!mine) return;
  for (const j of [...mine])
    if (f === null || j.farm === f) {
      if (j.claims.length) freeHands(st, j, -1);
      dropJob(st, j);
    }
}
// Whether household g lies within a day's walk of household hh (sim/villagehours withinDay: one village, or village greens TRAVEL.dayWalk
// walking hours apart or less; VB-685, it had read SERVICE.reach, which does not exist, so only one village was in reach).
const inReach = (st: State, g: Household, hh: Household) =>
  withinDay(st, farmOf(st, g).village, farmOf(st, hh).village);
// The kin households that could hold hh's farm in trust, in the order they are asked (VB-695: each one's head answers the `care` ask,
// sim/service): its kin households (sim/help's kinHouseholds: parents and children before siblings, then by id) within reach that are
// not themselves short of people nor held in trust. For an orphaned heir (`ward`) with none, the households of its grown kin within
// reach that are not short of people, by their nearest member's kinship, then that member the oldest, as the children of a farm that
// empties go to kin (sim/heirs, kinHomeFor).
const fit = (st: State, g: Household, hh: Household) =>
  !g.dissolved && !trustOf(st, g.id) && !shortOfPeople(st, g) && inReach(st, g, hh);
function trusteesFor(st: State, hh: Household, ward: number | null = null): number[] {
  const out = kinHouseholds(st, hh).filter((k) => fit(st, st.households[k], hh));
  if (out.length || ward === null) return out;
  const memo = new Map<string, number>(),
    best = new Map<number, [number, number]>(); // household id -> [kinship, born] of its nearest member
  if (!st.living) throw new Error('trusteesFor: st.living is not built yet');
  VB.count.takeInWeighed += st.living.length;
  for (const id of st.living) {
    const q = st.pawns[id];
    if (!q.alive || !ofAge(st, q) || q.household === null || q.household === hh.id) continue;
    const g = st.households[q.household];
    if (g.dissolved || shortOfPeople(st, g) || !inReach(st, g, hh)) continue;
    const k = kinship(st, ward, id, memo);
    if (k <= 0) continue;
    const b = best.get(g.id);
    if (!b || k > b[0] || (k === b[0] && q.born < b[1])) best.set(g.id, [k, q.born]);
  }
  return [...best].sort((a, b) => b[1][0] - a[1][0] || a[1][1] - b[1][1] || a[0] - b[0]).map((x) => x[0]);
}
// The first of them, or null
const trusteeFor = (st: State, hh: Household, ward: number | null = null) => {
  const list = trusteesFor(st, hh, ward);
  return list.length ? list[0] : null;
};
// Household hh (at most one grown member, nobody to come, or an orphaned heir with no guardian, `ward`) goes to its trusteeFor, which
// holds its farm in trust: its people move there with its grain and animals; its own tasks are taken down; the house stands empty, its
// condition worn from now as any house is (sim/house houseCondition); the trustee posts the farm's field work as its
// own (sim/jobs), and its harvest comes to the trustee's barn as any of its work's does. `why`: the end of the log line.
function holdInTrust(
  st: State,
  hh: Household,
  why: string,
  ward: number | null = null,
  trustee: number | null = trusteeFor(st, hh, ward),
): Trust {
  // a farm hh itself holds in trust goes back to its holder first, as when a trustee dies out (sim/heirs' extinct: the goBack verb,
  // 'trustee gone'); its people leave hh before hh's own go to kin
  for (const id of st.liveTrusts ? st.liveTrusts.slice() : []) {
    if (!st.trusts) throw new Error('holdInTrust: st.liveTrusts lists trusts, but st.trusts is not built');
    if (st.trusts[id].trustee === hh.id) goBack(st, st.trusts[id], 'trustee gone', 'trust');
  }
  if (trustee === null) throw new Error(`holdInTrust: no kin household can hold the farm of household ${hh.id}`);
  const f = farmOf(st, hh),
    k = st.households[trustee],
    holder = st.pawns[hh.holder];
  keepHouse(st, f);
  if (!st.trusts) st.trusts = [];
  if (!st.liveTrusts) st.liveTrusts = [];
  const t: Trust = {
    id: st.trusts.length,
    household: hh.id,
    trustee,
    ward: !ofAge(st, holder) ? holder.id : null,
    people: hh.members.filter((id) => st.pawns[id].alive),
    told: [],
    start: st.t,
    end: null,
    why: null,
  };
  st.trusts.push(t);
  st.liveTrusts.push(t.id); // ids rise, so the cache stays sorted
  dropJobs(st, hh.id);
  Stores.move(st, hh, k, 'grain', Stores.grainOf(hh), 'handingOn');
  passHerds(st, hh, trustee);
  const at = farmOf(st, k).name;
  const text = `Moved to kin at ${at}, who hold ${f.name} in trust`;
  for (const id of t.people)
    issue(st, { actor: id, verb: 'move', target: trustee, args: { reason: 'care', text }, source: 'trust' });
  log(st, `${fullName(holder)} of ${f.name} ${why}, and goes to kin at ${at}, who hold the farm in trust.`, {
    kind: 'moved',
    pawn: holder.id,
    other: k.holder,
    ...atHousehold(st, hh),
  });
  refreshRoles(st);
  st.visualDirty = true;
  return t;
}
// The trust ends, its people where they are: the record closed, the house wearing again from the condition it kept, the trustee's tasks
// on the farm taken down. Its own act at the holder's death (succession then as today); the return's first step.
function closeTrust(st: State, t: Trust, why: string) {
  const hh = st.households[t.household],
    f = farmOf(st, hh);
  t.end = st.t;
  t.why = why;
  if (!st.liveTrusts) throw new Error('closeTrust: st.liveTrusts is not built yet');
  st.liveTrusts = st.liveTrusts.filter((id) => id !== t.id);
  keepHouse(st, f);
  dropJobs(st, t.trustee, f);
  log(st, `${f.name} is no longer held in trust by kin at ${farmOf(st, st.households[t.trustee]).name} (${why}).`, {
    kind: 'moved',
    pawn: hh.holder,
    ...atHousehold(st, hh),
  });
}
// The holder goes back to the farm held in trust (the goBack command): with a spouse and minor children living with the trustee, and those
// of its people who went with it and still live there unmarried; with them, their part of the trustee's grain (its store by mouths). A
// spouse who holds a farm too, one held in trust there or the trustee's own, hands it on as a holder who marries onto another farm does
// (handOn): a populous game, seed 7, years 31 and 34, where it was taken along and its farm kept a holder who lived elsewhere.
function endTrust(st: State, t: Trust, why: string) {
  const hh = st.households[t.household],
    k = st.households[t.trustee],
    holder = hh.holder,
    sp = spouseOf(st, holder),
    spT = sp !== null && st.pawns[sp].household === k.id ? trustOfHolder(st, sp) : null;
  const minor = (id: number) => !ofAge(st, st.pawns[id]) && !isHolder(st, id);
  const going = [
    holder,
    ...(sp !== null && k.holder !== sp ? [sp] : []),
    ...childrenOf(st, holder).filter(minor),
    ...t.people.filter((id: number) => id !== holder && spouseOf(st, id) === null && !isHolder(st, id)),
  ].filter((id, i, a) => a.indexOf(id) === i && st.pawns[id].alive && st.pawns[id].household === k.id);
  const n = (Stores.grainOf(k) * going.length) / Math.max(1, k.members.length);
  closeTrust(st, t, why);
  if (n > 0) Stores.move(st, k, hh, 'grain', n, 'handingOn');
  const text = `Went back to ${farmOf(st, hh).name}`;
  for (const id of going)
    issue(st, { actor: id, verb: 'move', target: hh.id, args: { reason: 'home', text }, source: 'trust' });
  personEvent(st, holder, 'moved', `Went back to ${farmOf(st, hh).name}, held in trust by kin until then`, false); // below
  log(st, `${fullName(st.pawns[holder])} goes back to ${farmOf(st, hh).name}.`, {
    kind: 'moved',
    pawn: holder,
    ...atHousehold(st, hh),
  });
  if (sp !== null && spT) {
    closeTrust(st, spT, 'married');
    handOn(st, st.households[spT.household], sp, hh.id);
  } else if (sp !== null && k.holder === sp) handOn(st, k, sp, hh.id);
  refreshRoles(st);
  st.visualDirty = true;
}
const goBack = (st: State, t: Trust, why: string, src: Source) =>
  issue(st, {
    actor: st.households[t.household].holder,
    verb: 'goBack',
    target: t.household,
    args: { why },
    source: src,
  });
// Daily, with sim/heirs' comeOfAge: a ward of 18 goes back to the farm held for it.
function wardsOfAge(st: State) {
  if (!st.liveTrusts || !st.liveTrusts.length) return;
  if (!st.trusts) throw new Error('wardsOfAge: st.liveTrusts lists trusts, but st.trusts is not built');
  for (const id of st.liveTrusts.slice()) {
    const t = st.trusts[id];
    if (t.ward !== null && st.pawns[t.ward].alive && ofAge(st, st.pawns[t.ward])) goBack(st, t, 'of age', 'trust');
  }
}
// After a death or a retirement hands a farm on (sim/lifecycle): when the trustee's new holder is the holder of the farm it holds, that
// holder now keeps a farm where it lives, and hands the held one on as a holder who marries onto another farm does (handOn).
function inheritedHeld(st: State) {
  if (!st.liveTrusts || !st.liveTrusts.length) return;
  if (!st.trusts) throw new Error('inheritedHeld: st.liveTrusts lists trusts, but st.trusts is not built');
  for (const id of st.liveTrusts.slice()) {
    const t = st.trusts[id],
      hh = st.households[t.household],
      k = st.households[t.trustee];
    if (k.dissolved || k.holder !== hh.holder) continue;
    closeTrust(st, t, 'inherited');
    handOn(st, hh, hh.holder, k.id);
  }
}
// An heir who takes a larger farm hands its own place on (sim/heirs' transfer, VB-1141): a place held in trust stops being held first,
// so that whoever keeps it can live there, or it stands empty.
// A farm held in trust whose household is dissolved (a tenancy refused at its handover: sim/tenancy): the trust ends with it.
on('householdEnds', 'sim/trust', (st: State, d) => {
  const t = trustOf(st, d.household);
  if (t) closeTrust(st, t, 'its household is gone');
});
on('heirLeaves', 'sim/trust', (st: State, d) => {
  const t = trustOf(st, d.household);
  if (t) closeTrust(st, t, 'inherited');
});
// The arguments of this module's verbs (sim/commands), declared beside their handlers: rows of src/types.ts's VerbArgs.
declare module '../types.ts' {
  interface VerbArgs {
    goBack: { why?: any };
    goToKin: { after?: any; trustee?: any; ward?: any; why?: any };
  }
}
// ---- the moving round (source 'round'); what the round weighs to choose stays with it, the verbs check only what makes the act possible ----
// goBack(target, {why}): the actor, holder of household `target`'s farm held in trust by kin (VB-309, sim/trust), goes back to it with
// its people, and the trust ends: at its marriage, a servant at the round, its coming of age or the trustee's end (args.why)
register('goBack', {
  name: 'Go back',
  does: 'Go back to a farm held in trust by kin.',
  check: (st: State, c) =>
    notLivingWhy(st, c.actor) ||
    (!trustOf(st, c.target)
      ? `household ${c.target} is not held in trust`
      : st.households[c.target].holder !== c.actor
        ? `pawn ${c.actor} does not hold household ${c.target}`
        : null),
  run: (st: State, c) => {
    const t = trustOf(st, c.target);
    if (!t) throw new Error(`goBack: household ${c.target} is not held in trust`);
    endTrust(st, t, (c.args && c.args.why) || 'return');
  },
});
// goToKin(target, {why, ward, trustee, after}): the actor, holder of household `target`, which nobody can come to (sim/service: VB-308's search found
// nobody, or an orphaned heir with no guardian, args.ward), goes to the kin household that will hold its farm in trust (VB-309). Given
// args.trustee, the kin household whose head said yes (the basis care, sim/service; VB-695), it goes there; else it asks the head of
// each of trusteesFor in turn, nearest kin first (an offer on the basis care, kind trust, due at once), until one says yes (whose
// settling issues goToKin with args.trustee) or a played head has still to answer; where one kept it waiting and said no (args.after), of
// those after it.
const trusteeOf = (st: State, c: CommandOf<'goToKin'>) => {
  const hh = st.households[c.target],
    ward = (c.args && c.args.ward) ?? null,
    k = c.args && c.args.trustee;
  if (k === undefined || k === null) return trusteeFor(st, hh, ward);
  return trusteesFor(st, hh, ward).includes(k) ? k : null;
};
function askKin(st: State, c: CommandOf<'goToKin'>) {
  const hh = st.households[c.target],
    ward = (c.args && c.args.ward) ?? null,
    gives = { household: hh.id, kind: 'trust', why: c.args.why };
  const all = trusteesFor(st, hh, ward);
  for (const k of all.slice(all.findIndex((x) => st.households[x].holder === (c.args.after ?? -1)) + 1)) {
    const head = st.households[k].holder;
    if (head === null || head === c.actor) continue;
    issue(st, { actor: c.actor, verb: 'offer', target: head, args: { basis: 'care', gives }, source: c.source });
    if (trustOf(st, hh.id) || st.offers.some((o) => o.basis === 'care' && o.from === c.actor && o.to === head)) return;
  }
}
register('goToKin', {
  name: 'Go to kin',
  does: 'Ask kin to take one in, with what one brings.',
  check: (st: State, c) =>
    notLivingWhy(st, c.actor) ||
    (!home(st, c.target)
      ? `there is no household ${c.target}`
      : st.households[c.target].holder !== c.actor
        ? `pawn ${c.actor} does not hold household ${c.target}`
        : trustOf(st, c.target)
          ? `household ${c.target} is held in trust already`
          : trusteeOf(st, c) === null
            ? 'no kin household within reach can hold the farm'
            : null),
  run: (st: State, c) =>
    c.args.trustee === undefined || c.args.trustee === null
      ? askKin(st, c)
      : holdInTrust(st, st.households[c.target], c.args.why, c.args.ward ?? null, trusteeOf(st, c)),
});
// ---- the trustee keeps the farm (VB-2137; Kim, 1 Dec) ----
// On its planning day a trustee is told, once, of each thing of a farm it holds in trust that has worn below its upkeep mark (the house
// under HOUSE.mendBelow, an outbuilding under its kind's mendBelow), and it mends them only once they get really bad: the house's mending is
// posted under HOUSE.heldMendBelow (sim/building), the outbuildings' upkeep offered under FACILITIES.held.
VB.reviewStage({
  at: 250,
  owner: 'sim/trust',
  on: ['day'],
  note: 'a farm held in trust: its worn things noted and mended',
  run: (st: State, d) => {
    if (d.plan.holder.type !== 'household') return;
    const k = st.households[d.plan.holder.id];
    for (const g of heldFarms(st, k.id)) {
      const t = trustOf(st, g.household);
      if (!t) continue;
      const worn: string[] = [];
      if (g.rung !== 'shelter' && houseCondition(st, g) < HOUSE.mendBelow) worn.push('house');
      for (const id of st.facilities ? onFarm(st, g) : [])
        if (st.facilities[id].built !== null && conditionOf(st, st.facilities[id]) < mendBelow(st.facilities[id].kind))
          worn.push(String(id));
      for (const w of worn)
        if (!(t.told || []).includes(w)) {
          const what = w === 'house' ? 'house' : st.facilities[+w].kind;
          log(st, `The ${what} at ${g.name}, held in trust by ${farmOf(st, k).name}, wants mending.`, {
            kind: 'heldWorn',
            ...atHousehold(st, k),
          });
        }
      t.told = worn; // a thing mended above its mark is forgotten, told of again when it wears below
      if (k.holder !== null) offerUpkeep(st, g, k.holder, FACILITIES.held); // through the trustee's head (VB-2130)
    }
  },
});

export { trusteeFor, holdInTrust, closeTrust, endTrust, goBack, wardsOfAge, inheritedHeld };

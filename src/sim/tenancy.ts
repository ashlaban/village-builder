// @sys sim/tenancy [social]: tenancies over time (VB-317; design.md, Land and rights: Tenancy): a tenancy made by foreclosure passes with
import type { State, Household, Farmstead, Title, Field, Offer } from '../types.ts';
import * as VB from '../vb.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import * as M_sim_rules from './rules.ts';
import * as M_sim_events from './events.ts';
import { on } from './events.ts';
import * as Own from './ownership.ts';
import { log, fullName, atFarm, atHousehold, settlementIdOf, holdingOf, unplanned, headedBy } from './records.ts';
import { opinionOf } from './relations.ts';
import { fieldsWorkable, fieldsWanted, letGoWhy } from './fieldplans.ts';
import * as Offers from './offers.ts';
import { toRef } from './party.ts';
import { issue } from './commands.ts';
import { passField } from './fields.ts';
import * as FC from './farmclaims.ts';
import * as M_sim_heirs from './heirs.ts';
import { declareDecision } from './decisions.ts';
import { avradOf } from './soil.ts';
import * as Obligations from './obligations.ts';
// The data of the events this module emits (sim/events), declared beside their emits (a field's type is the subscribers' contract).
declare module './events.ts' {
  interface EventData {
    fieldPassing: { field: Field };
  }
}
// its household at the handover if the owner's holder agrees, ends when the tenant household dissolves or is refused, and the owner then
// works the field itself or lets it again; a vacant farm is let as an empty farm is claimed (sim/farmclaims), and is a home to marry onto

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/tenancy', {
  tenancyPassed: { group: 'land' }, // a tenancy passed with its household at a handover, the owner agreeing
  tenancyEnded: { group: 'land' }, // a tenancy ended: refused at a handover, or its household gone
  tenancyLet: { group: 'land' }, // a holding let again to a new tenant
});

const BASIS = 'foreclosed'; // sim/enforcement's basis of a holding taken by a ruling (read here without it: it sits a layer above)
const LET = 'let'; // the basis of a field its owner let by a tenancy proposed (Kim, 14 Dec 2026: Proposing a tenancy)
const BOUGHT = 'bought'; // sim/landsale's basis of a holding bought of the household that works it
const tenancyBasis = (b: string | null) => b === BASIS || b === LET || b === BOUGHT;
// @state st.tenancyEnds: Map of holding (a title's key, sim/ownership) to the end of its tenancy to come: 'refused' at a handover or by
//   notice (it ends at the moving round), 'vacant' a farm its tenants left (let by its owner as an empty farm is claimed); absent until the first.
const endOf = (st: State, key: number) => (st.tenancyEnds ? st.tenancyEnds.get(key) : undefined);
function setEnd(st: State, key: number, how: string | null) {
  if (how) (st.tenancyEnds || (st.tenancyEnds = new Map())).set(key, how);
  else if (st.tenancyEnds) st.tenancyEnds.delete(key);
}
// A title ended (sim/ownership end), whoever ended it: its tenancy's end to come goes with it (Extended checks 19 Dec 2026: small-y40
// day 1008, a field's title ended with the field while its tenancy's end was still kept)
on('titleEnded', 'sim/tenancy', (st: State, { key }) => setEnd(st, key, null));
const hhName = (st: State, hh: Household) => `the household of ${st.farmsteads[hh.farmstead].name}`;
const live = (st: State, id: number) => !!st.households[id] && !st.households[id].dissolved;
// Title t is a tenancy made by foreclosure whose owner is a live household (an owner household gone leaves it the village's, sim/heirs).
const isTenancy = (st: State, t: Title) =>
  tenancyBasis(t.basis) && t.owner.type === 'household' && live(st, t.owner.id);
// Title t is a field foreclosed off a farm that is itself foreclosed to the same owner: it is part of that farm's tenancy, passing, ending
// and let with it (a farm foreclosed whole is taken a field at a time, the house last; review F1).
function followsFarm(st: State, t: Title) {
  if (t.kind === 'farm') return false;
  const ht = Own.titles(st).get(st.farmsteads[t.farm].house);
  return !!ht && tenancyBasis(ht.basis) && ht.owner.type === t.owner.type && ht.owner.id === t.owner.id;
}
// The live holder of household id, or null.
const holderOf = (st: State, id: number) => {
  const h = st.households[id].holder;
  return h !== null && h !== undefined && st.pawns[h].alive ? h : null;
};
// ---- the handover (design.md: it passes with its household if the owner's holder agrees, unless its opinion of the heir is below 0) ----
VB.counter(
  'tenanciesPassed',
  'Tenancies passed with their household at a handover, the owner agreeing (sim/tenancy, VB-317)',
);
VB.counter(
  'tenanciesRefused',
  'Tenancies refused at a handover, to end at the next moving round (sim/tenancy, VB-317)',
);
VB.counter('tenanciesWeighedAtHandover', 'Titles weighed at a tenant household handover (sim/tenancy, VB-317)');
on('newHead', 'sim/tenancy', (st: State, { household }) => {
  const hh = st.households[household],
    heir = hh.holder;
  if (heir === null || heir === undefined || !st.pawns[heir].alive) return;
  for (const [key, t] of Own.titles(st)) {
    VB.count.tenanciesWeighedAtHandover++;
    if (t.user.type !== 'household' || t.user.id !== hh.id || !isTenancy(st, t) || t.owner.id === hh.id) continue;
    if (endOf(st, key) || followsFarm(st, t)) continue;
    const by = holderOf(st, t.owner.id),
      f = st.farmsteads[t.farm],
      what = t.kind === 'farm' ? `the farm ${f.name}` : `a field of ${f.name}`;
    if (by !== null && opinionOf(st, by, heir) < 0) {
      setEnd(st, key, 'refused');
      VB.count.tenanciesRefused++;
      log(
        st,
        `${fullName(st.pawns[by])} will not let ${what} to ${fullName(st.pawns[heir])}: the tenancy ends at the autumn moving day.`,
        {
          kind: 'tenancyEnded',
          pawn: by,
          other: heir,
          ...atHousehold(st, hh),
        },
      );
      continue;
    }
    VB.count.tenanciesPassed++;
    log(
      st,
      `${fullName(st.pawns[heir])} keeps the tenancy of ${what}` +
        `${by !== null ? `, ${fullName(st.pawns[by])} agreeing` : ''}.`,
      { kind: 'tenancyPassed', pawn: heir, other: by, ...atHousehold(st, hh) },
    );
  }
});
// ---- the end, at the moving round ----
// The fields household hh's hands can till beyond those of its farms (its own and those it holds in trust), FIELDS.perHand a hand.
const spare = (st: State, hh: Household) => fieldsWorkable(st, hh) - fieldsOf(st, hh);
function fieldsOf(st: State, hh: Household) {
  let n = 0;
  for (const g of [st.farmsteads[hh.farmstead], ...Own.heldFarms(st, hh.id)]) n += g.fields.length;
  return n;
}
VB.counter(
  'tenanciesEnded',
  'Tenancies ended: refused at a handover, or the tenant household gone (sim/tenancy, VB-317)',
);
VB.counter('tenanciesLet', 'Holdings let again to a new tenant after a tenancy ended (sim/tenancy, VB-317)');
VB.counter('tenancyLetWeighed', 'Households weighed as a field tenant at the end of a tenancy (sim/tenancy, VB-317)');
// The household of village `vid`, other than owner O's, with the most hands to spare, at least TENANCY.spare, among those `accepts` lets
// through (a household and its live holder) whose head wants another field (sim/fieldplans fieldsWanted; a head planned by its controller is
// asked, and says so itself); or null.
function mostSpare(st: State, vid: number, O: Household, accepts: (h: Household, head: number) => boolean) {
  let best: Household | null = null,
    most = 0;
  for (const fid of st.villages[vid].farmsteads) {
    const g = st.farmsteads[fid],
      h = g.household === null ? null : st.households[g.household];
    if (!h || h.dissolved || h.id === O.id) continue;
    const head = holderOf(st, h.id);
    if (head === null || !accepts(h, head)) continue;
    VB.count.tenancyLetWeighed++;
    if (!unplanned(st, head) && fieldsWanted(st, h) <= fieldsOf(st, h)) continue;
    const n = spare(st, h);
    if (n >= TENANCY.spare && n > most) [best, most] = [h, n];
  }
  return best;
}
// Field fd passes from farm `from` to household `to`'s farm, worked by it, whatever title it had ended (and its tenancy's end to come).
function passOver(st: State, from: Farmstead, fd: Field, to: Household, why: string) {
  M_sim_events.emit(st, 'fieldPassing', { field: fd }); // its work stops (sim/agents)
  Own.end(st, fd.tile, why);
  passField(st, from.id, fd, to.farmstead, M_sim_rules.cal(st.t));
  Own.setOwner(st, fd.tile, { type: 'household', id: to.id });
}
// Field fd of farm `from` is let by household O to household `to`: a holding of its own on to's farm, owned by O.
function handOver(
  st: State,
  from: Farmstead,
  fd: Field,
  O: Household,
  to: Household,
  basis: string,
  rent: number,
  why: string,
) {
  passOver(st, from, fd, to, why);
  Own.split(st, st.farmsteads[to.farmstead], fd, why);
  Own.transfer(st, fd.tile, 'own', { type: 'household', id: O.id }, basis, why);
  Own.grant(st, fd.tile, 'use', { type: 'household', id: to.id }, rent, why);
}
// Field `key` under tenancy t ends (`why`): it leaves its farm for its owner's, worked by the owner's household; where that lacks the hands
// for it, its head proposes the tenancy to another than the one it leaves (proposeField), who may refuse (Kim, 26 Dec 2026).
function endField(st: State, key: number, t: Title, why: string) {
  const from = st.farmsteads[t.farm],
    fd = from.fields.find((x) => x.tile === key),
    O = st.households[t.owner.id],
    was = t.user.type === 'household' ? t.user.id : null;
  VB.count.tenanciesEnded++;
  if (!fd) {
    // the field itself is gone (let go, or back to the land) and an older save kept its title: the title ends with it (VB-2118)
    Own.end(st, key, why);
    Own.setOwner(st, key, { type: 'village', id: from.village }); // wild or developed ground of its village, as a field let go
    setEnd(st, key, null);
    return;
  }
  const short = spare(st, O) < 1;
  passOver(st, from, fd, O, why);
  const owner = Own.ownerOf(st, key);
  // on a farm O rents itself, the field stays O's own, not its landlord's with the farm
  if (owner && !(owner.type === 'household' && owner.id === O.id)) {
    Own.split(st, st.farmsteads[O.farmstead], fd, why);
    Own.transfer(st, key, 'own', { type: 'household', id: O.id }, 'returned', why);
  }
  log(st, `A field of ${from.name} goes back to ${hhName(st, O)}: ${why}.`, {
    kind: 'tenancyEnded',
    pawn: holderOf(st, O.id),
    ...atHousehold(st, O),
  });
  if (short) proposeField(st, O, key, was);
}
// At the moving round, before empty farms are claimed (sim/round): each tenancy refused at a handover ends, and each whose household is
// gone or lives with the kin who hold its farm in trust (nobody lives on it; Kim, 25 Dec 2026). A field goes back to its owner,
// who may let it again (endField); a farm's refused household leaves it (sim/heirs extinct: its people go to their kin), and a farm left vacant is let
// by its owner as an empty farm is claimed (sim/farmclaims). A walk over the titles, tens.
VB.counter('tenanciesWeighedAtRound', 'Titles weighed at the moving round for a tenancy ended (sim/tenancy, VB-317)');
function endTenancies(st: State) {
  for (const [key, t] of [...Own.titles(st)]) {
    VB.count.tenanciesWeighedAtRound++;
    if (!Own.titles(st).has(key)) continue;
    if (!isTenancy(st, t) || followsFarm(st, t)) {
      setEnd(st, key, null); // its owner household gone (the village's, its tenants staying: sim/heirs), or a field of its farm's tenancy
      continue;
    }
    const f = st.farmsteads[t.farm],
      user = t.user.type === 'household' && live(st, t.user.id) ? st.households[t.user.id] : null;
    if (t.kind === 'farm') {
      if (endOf(st, key) === 'refused' && user && f.household === user.id && user.holder !== null) {
        const by = holderOf(st, t.owner.id);
        M_sim_heirs.extinct(
          st,
          user,
          `${by !== null ? fullName(st.pawns[by]) : hhName(st, st.households[t.owner.id])} would not let it to ` +
            `${fullName(st.pawns[user.holder])}`,
        );
        if (f.household === user.id) setEnd(st, key, null); // nobody by land could take its people in: it stays on (review F2)
      }
      // nobody lives on it: the tenancy ends, and the heir who went to kin has no claim on it (Kim, 25 Dec 2026)
      if (user && f.household === user.id && Own.standsEmpty(st, user.id))
        M_sim_heirs.extinct(st, user, 'its tenants have left it', false);
      if (f.household !== null && endOf(st, key) === 'vacant') letFarm(st, f, st.households[f.household]);
      if (f.household === null && endOf(st, key) !== 'vacant') {
        setEnd(st, key, 'vacant');
        VB.count.tenanciesEnded++;
        log(st, `The tenancy of ${f.name} has ended; ${hhName(st, st.households[t.owner.id])} will let it again.`, {
          kind: 'tenancyEnded',
          pawn: holderOf(st, t.owner.id),
          ...atFarm(f),
        });
      }
      continue;
    }
    if (t.kind !== 'field' || t.owner.id === (user && user.id)) continue;
    if (!user || Own.standsEmpty(st, user.id)) endField(st, key, t, 'its tenants are gone');
    else if (endOf(st, key) === 'refused') endField(st, key, t, `its owner would not let it on to ${hhName(st, user)}`);
  }
}
// ---- letting a vacant farm (its claimants: sim/farmclaims lettorOf; a home to marry onto: sim/matching) ----
// Farm f, a vacant tenancy, is let to household hh, founded on it (sim/farmclaims moveIn, the restoration's step done).
function letFarm(st: State, f: Farmstead, hh: Household) {
  const t = Own.titles(st).get(f.house);
  if (!t || endOf(st, f.house) !== 'vacant' || !hh || hh.dissolved || t.owner.id === hh.id) return;
  setEnd(st, f.house, null);
  const fds = fieldsOfHolding(st, f.house, t); // its avrad set as it is let: nothing for a farm with no field yet
  Own.grant(
    st,
    f.house,
    'use',
    { type: 'household', id: hh.id },
    fds.length ? avradOf(st, fds) : 0,
    'let again',
    fds.map((fd) => fd.tile),
  );
  VB.count.tenanciesLet++;
  const by = holderOf(st, t.owner.id);
  log(st, `${hhName(st, st.households[t.owner.id])} lets ${f.name} to ${fullName(st.pawns[hh.holder])}.`, {
    kind: 'tenancyLet',
    pawn: hh.holder,
    other: by,
    ...atHousehold(st, hh),
  });
}
// The empty farms household hh owns and may let (a vacant tenancy), and who is mending each to move in, or null
function emptyFarmsOf(st: State, hh: Household) {
  const out: { farm: Farmstead; by: number | null }[] = [];
  for (const [key, how] of st.tenancyEnds || []) {
    const t = how === 'vacant' ? Own.titles(st).get(key) : undefined,
      f = t && st.farmsteads[t.farm];
    if (!f || f.household !== null || t.owner.type !== 'household' || t.owner.id !== hh.id) continue;
    const c = FC.claimOn(st, f);
    out.push({ farm: f, by: c ? c.by : null });
  }
  return out;
}
on('stepDone', 'sim/tenancy', (st: State, { plan }) => {
  if (!plan || plan.what !== 'restore') return;
  const f = st.farmsteads[plan.farm];
  if (f.household !== null) letFarm(st, f, st.households[f.household]);
});
VB.counter(
  'tenantsWeighed',
  'Pawns weighed as the first tenant of a vacant farm, for a home to marry onto (sim/tenancy, VB-317)',
);
// The pawns first in line for a vacant tenancy of their village (sim/farmclaims claimants, by the custom), each farm's first: a home under
// "with the land" (sim/matching). Walks the vacant farms' villages' people, only while a farm stands vacant.
function firstTenants(st: State) {
  const out = new Set();
  for (const t of Own.titles(st).values()) {
    if (t.kind !== 'farm') continue;
    const f = st.farmsteads[t.farm];
    if (!FC.lettorOf(st, f) || !FC.claimable(st, f)) continue;
    const ids = [];
    for (const fid of st.villages[f.village].farmsteads) {
      const g = st.farmsteads[fid];
      if (g.household === null) continue;
      for (const id of st.households[g.household].members) {
        VB.count.tenantsWeighed++;
        if (st.pawns[id].alive && settlementIdOf(st, st.pawns[id]) === f.village) ids.push(id);
      }
    }
    const first = FC.claimants(st, f, ids).find((id) => !out.has(id));
    if (first !== undefined) out.add(first);
  }
  return out;
}
VB.counter('tenancyMarriages', 'Marriages made with a vacant tenancy as the home in prospect (sim/tenancy, VB-317)');
on('married', 'sim/tenancy', (st: State, { a, b }) => {
  const first = firstTenants(st);
  if (first.has(a) || first.has(b)) {
    VB.count.tenancyMarriages++;
  }
});
// ---- proposing a tenancy (VB-2205; design 06: Proposing a tenancy, Spare land is let; Kim, 14 Dec 2026) ----
// @tunable TENANCY (starting values): enmity, the opinion of the owner's holder below which a household refuses its tenancy; spare, the
// fields its hands could till beyond its own from which it says yes.
const TENANCY = { enmity: -0.25, spare: 1 };
VB.counter('tenanciesProposed', 'Tenancies of a field proposed by its owner and taken (sim/tenancy, VB-2205)');
// Field fd of household O's farm let to household `to` at its avrad.
function letField(st: State, O: Household, fd: Field, to: Household, why: string) {
  const from = st.farmsteads[O.farmstead],
    rent = avradOf(st, [fd]);
  handOver(st, from, fd, O, to, LET, rent, why);
  VB.count.tenanciesProposed++;
  log(st, `${hhName(st, O)} lets a field to ${hhName(st, to)} for ${Math.round(rent)} grain a year.`, {
    kind: 'tenancyLet',
    pawn: holderOf(st, O.id),
    other: holderOf(st, to.id),
    ...atHousehold(st, O),
  });
}
// Why household O may not propose a tenancy of its field `tile` to household `to`, or null: its own farm's field, idle (no crop, no
// sheaves, no task on it: sim/fieldplans letGoWhy), not let already; `to` another household with a farm in O's village.
function proposeWhy(st: State, O: Household, tile: number, to: Household | null) {
  if (O.farmstead === null || st.farmsteads[O.farmstead].household !== O.id)
    return 'the household has no farm of its own';
  const f = st.farmsteads[O.farmstead],
    fd = f.fields.find((x) => x.tile === tile);
  if (!fd) return `${f.name} has no field at ${tile}`;
  const t = Own.titles(st).get(tile);
  if (t && t.user.type === 'household' && t.user.id !== O.id) return 'the field is let already';
  const why = letGoWhy(st, f, fd);
  if (why) return why;
  if (!to || to.dissolved || to.id === O.id || to.farmstead === null)
    return 'a tenancy is proposed to another household with a farm';
  if (st.farmsteads[to.farmstead].village !== f.village) return 'a tenancy is proposed within the village';
  return null;
}
// The household of O's village that would take field fd: the one with the most hands to spare (at least TENANCY.spare), not in enmity
// with O's holder, and not household `but`; or null.
function tenantFor(st: State, O: Household, but: number | null = null) {
  const f = st.farmsteads[O.farmstead],
    by = holderOf(st, O.id);
  const willing = (h: Household, head: number) =>
    h.id !== but &&
    (by === null ||
      (opinionOf(st, head, by) >= TENANCY.enmity &&
        // nor a played one that said no lately
        !Offers.turnedDown(st, { basis: 'tenancy', from: by, to: head, gives: null, wants: null })));
  return mostSpare(st, f.village, O, willing);
}
// the basis `tenancy` (offer(target: the other household's holder, {basis: 'tenancy', gives: {field: tile}})): the owner's holder proposes
// a field let at its avrad; the other holder answers, yes while its household has hands to spare for it and no enmity (no tenant is
// ever forced); a yes lets it (letField). The player proposes through the same verb.
Offers.basis('tenancy', {
  books: 'a tenancy',
  memory: false,
  proposal: true,
  wait: () => Offers.PROPOSAL.days,
  check: (st: State, o: Offer) => {
    const O = holdingOf(st, o.from),
      to = typeof o.to === 'number' ? holdingOf(st, o.to) : null;
    if (!O || O.holder !== o.from) return 'a tenancy is proposed by the holder of a household';
    if (!to || to.holder !== o.to) return 'a tenancy is proposed to the holder of a household';
    const why = proposeWhy(st, O, o.gives && o.gives.field, to);
    if (why) return why;
    return { parties: { from: toRef('household', O.id), to: toRef('household', to.id) } };
  },
  answers: (st: State, o) => [{ key: 'to', by: o.to as number, yes: null }],
  weigh: (st: State, o: Offer) => {
    const { asked: to, asker: O } = Offers.sidesOf(st, o);
    if (!('farmstead' in to) || to.holder === null || O.holder === null) return false;
    return spare(st, to) >= TENANCY.spare && opinionOf(st, to.holder, O.holder) >= TENANCY.enmity;
  },
  what: (st: State, o: Offer) => `the tenancy of a field of ${st.farmsteads[holdingOf(st, o.from)!.farmstead].name}`,
  settle: (st: State, o: Offer) => {
    const { asked: to, asker: O } = Offers.sidesOf(st, o);
    if (!('farmstead' in to)) return 'a tenancy is let to a household';
    const why = proposeWhy(st, O, o.gives.field, to);
    if (why) return why;
    letField(
      st,
      O,
      st.farmsteads[O.farmstead].fields.find((x) => x.tile === o.gives.field)!,
      to,
      'a tenancy proposed and taken',
    );
    return true;
  },
});
// Field `tile` of household O proposed as a tenancy by its head to the household tenantFor finds (not `but`), when there is one; whether it
// was. A head that plans by hand proposes for itself.
function proposeField(st: State, O: Household, tile: number, but: number | null = null) {
  if (O.holder === null || unplanned(st, O.holder)) return false;
  const to = tenantFor(st, O, but);
  if (!to || to.holder === null) return false;
  return (
    issue(st, {
      actor: O.holder,
      verb: 'offer',
      target: to.holder,
      args: { basis: 'tenancy', gives: { field: tile } },
      source: 'pawn',
    }) === true
  );
}
// A field the head would let go (sim/plans, the spare field after the harvest): proposed as a tenancy to the household with the most
// hands to spare instead, when there is one (Kim, 14 Dec 2026: spare land is let, not given back to the village for nothing).
on('fieldSpare', 'sim/tenancy', (st: State, { household, field, proposed }) => {
  if (Offers.stands(st, 'tenancy', (g) => g.field === field.tile)) return proposed(); // a played pawn has still to answer
  const O = st.households[household];
  if (O && proposeField(st, O, field.tile)) proposed();
});
// ---- the lease (Kim, 7 Dec 2026: a tenancy runs 6 years and is renewed as a Decision) ----
// @tunable LEASE: `years`, the game years a lease runs from its letting or its last renewal; a head not played weighs renewing at base
// + opinion x its opinion of the tenant's holder (-1 to 1) - unpaid while its tenant owes it rent unpaid, and gives notice when that is
// below DECIDE.take (sim/decisions), weighing notice at 1 less it. Until the owner decides, the old terms hold. Starting values.
const LEASE = { years: 6, base: 0.6, opinion: 0.4, unpaid: 0.3 };
// The leases of household hh's tenancies run out and not yet renewed or ended: [key, title], one a farm's tenancy (its fields follow it)
function leasesOut(st: State, hh: Household): [number, Title][] {
  const out: [number, Title][] = [];
  for (const [key, t] of Own.titles(st)) {
    if (!isTenancy(st, t) || t.owner.id !== hh.id || followsFarm(st, t) || endOf(st, key)) continue;
    if (t.user.type !== 'household' || !live(st, t.user.id) || t.user.id === hh.id) continue;
    if (st.t >= t.since + LEASE.years * M_sim_rules.YEAR) out.push([key, t]);
  }
  return out;
}
// The holdings a lease covers: its own, and a farm's fields foreclosed to the same owner with it
function leaseKeys(st: State, key: number, t: Title) {
  const keys = [key];
  if (t.kind === 'farm')
    for (const [k, x] of Own.titles(st))
      if (k !== key && x.farm === t.farm && isTenancy(st, x) && followsFarm(st, x)) keys.push(k);
  return keys;
}
const fieldsOfHolding = (st: State, key: number, t: Title) => {
  const f = st.farmsteads[t.farm];
  return t.kind === 'farm'
    ? f.fields.filter((fd) => !Own.titles(st).has(fd.tile) || fd.tile === key)
    : f.fields.filter((fd) => fd.tile === key);
};
// The holdings household hh lets by a tenancy, one line each: the tenant household, the fields, the rent a year, the hour its lease runs
// out (a field that follows its farm's lease, that farm's), whether it is to end at the moving round (notice given, or refused), its
// title's key, that of the lease it follows (its own, or its farm's) and the rent it would be renewed at
function leasesOf(st: State, hh: Household) {
  const out: {
    tenant: number;
    fields: number;
    rent: number;
    ends: number;
    notice: boolean;
    key: number;
    lead: number;
    anew: number;
  }[] = [];
  for (const [key, t] of Own.titles(st)) {
    if (!isTenancy(st, t) || t.owner.id !== hh.id) continue;
    if (t.user.type !== 'household' || !live(st, t.user.id) || t.user.id === hh.id) continue;
    const house = st.farmsteads[t.farm].house,
      lead = followsFarm(st, t) ? house : key,
      fields = fieldsOfHolding(st, key, t);
    out.push({
      tenant: t.user.id,
      fields: fields.length,
      rent: t.rent,
      ends: Own.titles(st).get(lead)!.since + LEASE.years * M_sim_rules.YEAR,
      notice: endOf(st, lead) === 'refused',
      key,
      lead,
      anew: avradOf(st, fields),
    });
  }
  return out;
}
// The holdings household hh works for a rent, one line each: whom it rents of (a household, a village or an heir), the farm and the tile it
// is named by, its fields, the rent a year, the hour its lease runs out (null: no lease runs on it, as on a village's), and whether its
// owner has given notice
function leasesHeld(st: State, hh: Household) {
  const out: {
    owner: Title['owner'];
    farm: number;
    tile: number;
    fields: number;
    rent: number;
    ends: number | null;
    notice: boolean;
  }[] = [];
  for (const [key, t] of Own.titles(st)) {
    if (t.user.type !== 'household' || t.user.id !== hh.id) continue;
    if (t.owner.type === 'household' && (t.owner.id === hh.id || !live(st, t.owner.id))) continue;
    const lead = isTenancy(st, t) && followsFarm(st, t) ? st.farmsteads[t.farm].house : key;
    out.push({
      owner: t.owner,
      farm: t.farm,
      tile: key,
      fields: fieldsOfHolding(st, key, t).length,
      rent: t.rent,
      ends: isTenancy(st, t) ? Own.titles(st).get(lead)!.since + LEASE.years * M_sim_rules.YEAR : null,
      notice: endOf(st, lead) === 'refused',
    });
  }
  return out;
}
function leaseWeight(st: State, id: number, t: Title) {
  const th = holderOf(st, t.user.id),
    owes = Obligations.due(st, { type: 'household', id: t.owner.id }, 'creditor', 'rent').some(
      (o) => Obligations.isLive(o) && o.debtor.id === t.user.id,
    );
  return LEASE.base + LEASE.opinion * (th !== null ? opinionOf(st, id, th) : 0) - (owes ? LEASE.unpaid : 0);
}
const leaseTitle = (st: State, a: any) => {
  const t = Own.titles(st).get(a.key);
  if (!t) return 'the lease';
  const f = st.farmsteads[t.farm];
  return `${t.kind === 'farm' ? `the farm ${f.name}` : `a field of ${f.name}`} to ${hhName(st, st.households[t.user.id])}`;
};
const leasePrereqs = (st: State, id: number, a: any) => {
  const hh = headedBy(st, id),
    out = !!hh && leasesOut(st, hh).some(([k]) => k === a.key);
  return [{ k: 'lease run out', sort: 'position' as const, have: out ? 1 : 0, need: 1, unit: '', met: out }];
};
VB.counter('leasesRenewed', "Leases renewed by the owner's Decision (sim/tenancy; Kim, 7 Dec 2026)");
VB.counter('leasesEnded', "Leases ended by the owner's notice (sim/tenancy; Kim, 7 Dec 2026)");
declareDecision('renewLease', {
  label: 'Renew the lease',
  icon: 'land',
  title: (st, id, a) => `Renew the lease of ${leaseTitle(st, a)}`,
  who: (st, id) => {
    const hh = headedBy(st, id);
    return !!hh && leasesOut(st, hh).length > 0;
  },
  options: (st, id) => leasesOut(st, headedBy(st, id)!).map(([key]) => ({ key })),
  prereqs: leasePrereqs,
  weigh: (st, id, a: any) => leaseWeight(st, id, Own.titles(st).get(a.key)!),
  take: (st, id, a: any) => {
    const t = Own.titles(st).get(a.key)!,
      words = leaseTitle(st, a);
    for (const k of leaseKeys(st, a.key, t)) {
      const x = Own.titles(st).get(k)!,
        fds = fieldsOfHolding(st, k, x);
      Own.grant(
        st,
        k,
        'use',
        { type: 'household', id: x.user.id },
        fds.length ? avradOf(st, fds) : 0,
        'the lease renewed',
        x.kind === 'farm' ? fds.map((fd) => fd.tile) : null,
      );
    }
    VB.count.leasesRenewed++;
    log(st, `${fullName(st.pawns[id])} renews the lease of ${words}, for ${LEASE.years} years.`, {
      kind: 'tenancyPassed',
      pawn: id,
      other: holderOf(st, t.user.id),
      ...atHousehold(st, st.households[t.user.id]),
    });
    return `Renewed the lease of ${words}`;
  },
});
declareDecision('endLease', {
  label: 'Give notice',
  icon: 'land',
  title: (st, id, a) => `Give notice on ${leaseTitle(st, a)}`,
  who: (st, id) => {
    const hh = headedBy(st, id);
    return !!hh && leasesOut(st, hh).length > 0;
  },
  options: (st, id) => leasesOut(st, headedBy(st, id)!).map(([key]) => ({ key })),
  prereqs: leasePrereqs,
  weigh: (st, id, a: any) => 1 - leaseWeight(st, id, Own.titles(st).get(a.key)!),
  take: (st, id, a: any) => {
    const t = Own.titles(st).get(a.key)!,
      words = leaseTitle(st, a);
    setEnd(st, a.key, 'refused'); // it ends at the moving round, as a tenancy refused at a handover (endTenancies)
    VB.count.leasesEnded++;
    log(st, `${fullName(st.pawns[id])} gives notice on ${words}: the tenancy ends at the autumn moving day.`, {
      kind: 'tenancyEnded',
      pawn: id,
      other: holderOf(st, t.user.id),
      ...atHousehold(st, st.households[t.user.id]),
    });
    return `Gave notice on ${words}`;
  },
});
export {
  LEASE,
  TENANCY,
  isTenancy,
  endTenancies,
  firstTenants,
  leasesOut,
  leasesOf,
  leasesHeld,
  tenantFor,
  proposeWhy,
  emptyFarmsOf,
};

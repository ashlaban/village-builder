// @sys sim/tenancy [social]: tenancies over time (VB-317; design.md, Land and rights: Tenancy): a tenancy made by foreclosure passes with
import type { State, Household, Farmstead, Title, Field } from '../types.ts';
import * as VB from '../vb.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import * as M_sim_rules from './rules.ts';
import * as M_sim_events from './events.ts';
import { on } from './events.ts';
import * as Own from './ownership.ts';
import { log, fullName, atFarm, atHousehold, settlementIdOf } from './records.ts';
import { opinionOf } from './relations.ts';
import { fieldsWorkable } from './fieldplans.ts';
import { passField } from './fields.ts';
import * as FC from './farmclaims.ts';
import * as M_sim_heirs from './heirs.ts';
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
// @state st.tenancyEnds: Map of holding (a title's key, sim/ownership) to the end of its tenancy to come: 'refused' at a handover (it ends
//   at the moving round), 'vacant' a farm its tenants left (let by its owner as an empty farm is claimed); absent until the first.
const endOf = (st: State, key: number) => (st.tenancyEnds ? st.tenancyEnds.get(key) : undefined);
function setEnd(st: State, key: number, how: string | null) {
  if (how) (st.tenancyEnds || (st.tenancyEnds = new Map())).set(key, how);
  else if (st.tenancyEnds) st.tenancyEnds.delete(key);
}
const hhName = (st: State, hh: Household) => `the household of ${st.farmsteads[hh.farmstead].name}`;
const live = (st: State, id: number) => !!st.households[id] && !st.households[id].dissolved;
// Title t is a tenancy made by foreclosure whose owner is a live household (an owner household gone leaves it the village's, sim/heirs).
const isTenancy = (st: State, t: Title) => t.basis === BASIS && t.owner.type === 'household' && live(st, t.owner.id);
// Title t is a field foreclosed off a farm that is itself foreclosed to the same owner: it is part of that farm's tenancy, passing, ending
// and let with it (a farm foreclosed whole is taken a field at a time, the house last; review F1).
function followsFarm(st: State, t: Title) {
  if (t.kind === 'farm') return false;
  if (!st.titles) throw new Error('followsFarm: a field title with no st.titles');
  const ht = st.titles.get(st.farmsteads[t.farm].house);
  return !!ht && ht.basis === BASIS && ht.owner.type === t.owner.type && ht.owner.id === t.owner.id;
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
  if (!st.titles || !st.titles.size) return;
  const hh = st.households[household],
    heir = hh.holder;
  if (heir === null || heir === undefined || !st.pawns[heir].alive) return;
  for (const [key, t] of st.titles) {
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
        `${fullName(st.pawns[by])} will not let ${what} to ${fullName(st.pawns[heir])}: the tenancy ends at the moving round.`,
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
function spare(st: State, hh: Household) {
  let n = 0;
  for (const g of [st.farmsteads[hh.farmstead], ...Own.heldFarms(st, hh.id)]) n += g.fields.length;
  return fieldsWorkable(st, hh) - n;
}
VB.counter(
  'tenanciesEnded',
  'Tenancies ended: refused at a handover, or the tenant household gone (sim/tenancy, VB-317)',
);
VB.counter('tenanciesLet', 'Holdings let again to a new tenant after a tenancy ended (sim/tenancy, VB-317)');
VB.counter('tenancyLetWeighed', 'Households weighed as a field tenant at the end of a tenancy (sim/tenancy, VB-317)');
// Field `key` under tenancy t ends (`why`): it leaves its farm for its owner's, worked by the owner's household when its hands allow;
// else let to the household of its village with the most hands to spare (at the rent it bore); else the owner's, beyond its hands.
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
  const by = holderOf(st, O.id);
  let to = O;
  if (spare(st, O) < 1) {
    let best = null,
      most = 0;
    for (const fid of st.villages[from.village].farmsteads) {
      const g = st.farmsteads[fid],
        h = g.household === null ? null : st.households[g.household];
      if (!h || h.dissolved || h.id === O.id || h.id === was || holderOf(st, h.id) === null) continue;
      VB.count.tenancyLetWeighed++;
      const n = spare(st, h);
      if (n >= 1 && n > most) [best, most] = [h, n];
    }
    if (best) to = best;
  }
  const g = st.farmsteads[to.farmstead],
    rent = t.rent;
  M_sim_events.emit(st, 'fieldPassing', { field: fd }); // its work stops (sim/agents)
  Own.end(st, key, why);
  setEnd(st, key, null);
  passField(st, from.id, fd, g.id, M_sim_rules.cal(st.t));
  Own.setOwner(st, key, { type: 'household', id: to.id }); // a field of g's farm, worked by its household
  const at = { kind: 'tenancyEnded', pawn: by, ...atHousehold(st, O) };
  if (to === O) {
    log(st, `A field of ${from.name} goes back to ${hhName(st, O)}: ${why}.`, at);
    return;
  }
  Own.split(st, g, fd, why); // a holding of its own on g's farm, owned by O and let to g's household
  Own.transfer(st, key, 'own', { type: 'household', id: O.id }, BASIS, why);
  Own.grant(st, key, 'use', { type: 'household', id: to.id }, rent, why);
  VB.count.tenanciesLet++;
  log(st, `A field of ${from.name} goes back to ${hhName(st, O)}, ${why}, and is let to ${hhName(st, to)}.`, {
    ...at,
    kind: 'tenancyLet',
    other: holderOf(st, to.id),
  });
}
// At the moving round, before empty farms are claimed (sim/round): each tenancy refused at a handover ends, and each whose household is
// gone. A field goes back to its owner, or is let (endField); a farm's refused household leaves it (sim/heirs extinct: its people go to
// their kin), and a farm left vacant is let by its owner as an empty farm is claimed (sim/farmclaims). A walk over the titles, tens.
VB.counter('tenanciesWeighedAtRound', 'Titles weighed at the moving round for a tenancy ended (sim/tenancy, VB-317)');
function endTenancies(st: State) {
  if (!st.titles || !st.titles.size) return;
  for (const [key, t] of [...st.titles]) {
    VB.count.tenanciesWeighedAtRound++;
    if (!st.titles.has(key)) continue;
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
    if (!user) endField(st, key, t, 'its tenants are gone');
    else if (endOf(st, key) === 'refused') endField(st, key, t, `${hhName(st, user)} was refused it at the handover`);
  }
}
// ---- letting a vacant farm (its claimants: sim/farmclaims lettorOf; a home to marry onto: sim/matching) ----
// Farm f, a vacant tenancy, is let to household hh, founded on it (sim/farmclaims moveIn, the restoration's step done).
function letFarm(st: State, f: Farmstead, hh: Household) {
  const t = st.titles && st.titles.size ? st.titles.get(f.house) : null;
  if (!t || endOf(st, f.house) !== 'vacant' || !hh || hh.dissolved || t.owner.id === hh.id) return;
  setEnd(st, f.house, null);
  VB.count.tenanciesLet++;
  const by = holderOf(st, t.owner.id);
  log(st, `${hhName(st, st.households[t.owner.id])} lets ${f.name} to ${fullName(st.pawns[hh.holder])}.`, {
    kind: 'tenancyLet',
    pawn: hh.holder,
    other: by,
    ...atHousehold(st, hh),
  });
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
  if (!st.titles || !st.titles.size) return out;
  for (const t of st.titles.values()) {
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
on('wed', 'sim/tenancy', (st: State, { a, b }) => {
  if (!st.titles || !st.titles.size) return;
  const first = firstTenants(st);
  if (first.has(a) || first.has(b)) {
    VB.count.tenancyMarriages++;
  }
});
export { isTenancy, endTenancies, firstTenants };
